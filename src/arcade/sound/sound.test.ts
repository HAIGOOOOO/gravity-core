import { describe, expect, it, vi } from 'vitest';
import { ARCADE_SECONDS, type ArcadeEvent, type ArcadeSnapshot } from '../types';
import {
  ALL_ARCADE_STEMS,
  ARCADE_SLOT_MAP,
  ARCADE_SOUND_SLOTS,
  BGM_LAYER_STEMS,
  MERGE_PROPOSALS,
  bgmLayerStatesForElapsed,
  createArcadeSound,
  createArcadeSoundWithOptions,
  getArcadeSoundEngine,
  inspectArcadeSound,
  makeOutputGuardCurve,
  mergeSlotId,
  mergeSubGainForTier,
  normalizeVolumeInput,
  resolveArcadeAudioBaseUrl,
  resolveBgmEnabledFromUrl,
  resolveMergeProposalFromUrl,
} from './index';

const soundSourceFiles = import.meta.glob('./*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const arcadeAssetFiles = import.meta.glob('../../../public/audio/arcade/*.{ogg,m4a}', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const arcadeCreditsFiles = import.meta.glob('../../../public/audio/arcade/CREDITS.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function makeSnapshot(overrides?: Partial<ArcadeSnapshot>): ArcadeSnapshot {
  return {
    tick: 120,
    phase: 'playing',
    seed: 1,
    timeLeftSeconds: ARCADE_SECONDS - 10,
    score: 1200,
    heat: 20,
    overLimit: false,
    bodies: [],
    next: [0, 1],
    nextIsComet: false,
    aimAngle: null,
    cooldownLeftSeconds: 0,
    gauge: { value: 2, need: 10, ready: false, picked: 0, assist: false },
    levels: { rapid: 0, turret: 0, multi: 0, rain: 0, laser: 0, missile: 0, magnet: 0, hole: 0 },
    evolutions: [],
    offers: null,
    chooseLeftSeconds: null,
    slam: { charge: 5, max: 25, activeLeftSeconds: 0 },
    turrets: [],
    lasers: [],
    missiles: [],
    magnetLinks: [],
    holes: [],
    stats: {
      shots: 0,
      autoShots: 0,
      merges: 0,
      destroyed: 0,
      maxChain: 0,
      supernovas: 0,
      slams: 0,
      holeBest: 0,
      overdrives: 0,
    },
    ...overrides,
  };
}

function installFakeWebAudio() {
  let now = 1.0;
  const started: { id: string; rate: number; at: number; gain: number; loop: boolean }[] = [];
  const filterFreqs: number[] = [];
  let stoppedCount = 0;

  class FakeAudioParam {
    value = 1;
    setValueAtTime(v: number) {
      this.value = v;
    }
    setTargetAtTime(v: number) {
      this.value = v;
    }
    linearRampToValueAtTime(v: number) {
      this.value = v;
    }
    exponentialRampToValueAtTime(v: number) {
      this.value = v;
    }
    cancelScheduledValues() {}
  }

  class FakeGainNode {
    gain = new FakeAudioParam();
    connect() {
      return this;
    }
    disconnect() {}
  }

  class FakeBiquadFilter {
    type = 'lowpass';
    Q = new FakeAudioParam();
    frequency = {
      _v: 20000,
      get value() {
        return this._v;
      },
      set value(v: number) {
        this._v = v;
        filterFreqs.push(v);
      },
      setTargetAtTime(v: number) {
        this._v = v;
        filterFreqs.push(v);
      },
    };
    connect() {
      return this;
    }
    disconnect() {}
  }

  class FakeWaveShaper {
    curve: Float32Array | null = null;
    oversample = 'none';
    connect() {
      return this;
    }
    disconnect() {}
  }

  class FakeCompressor {
    threshold = new FakeAudioParam();
    knee = new FakeAudioParam();
    ratio = new FakeAudioParam();
    attack = new FakeAudioParam();
    release = new FakeAudioParam();
    connect() {
      return this;
    }
  }

  class FakeAnalyser {
    fftSize = 2048;
    connect() {
      return this;
    }
  }

  class FakeBufferSource {
    buffer: { id: string } | null = null;
    loop = false;
    playbackRate = new FakeAudioParam();
    onended: (() => void) | null = null;
    private outGain: FakeGainNode | null = null;
    connect(node: FakeGainNode) {
      this.outGain = node;
      return node;
    }
    disconnect() {}
    start(at = 0) {
      started.push({
        id: this.buffer?.id ?? '',
        rate: this.playbackRate.value,
        at,
        gain: this.outGain?.gain.value ?? 1,
        loop: this.loop,
      });
    }
    stop() {
      stoppedCount += 1;
      if (this.onended) this.onended();
    }
  }

  class FakeAudioContext {
    state: AudioContextState = 'running';
    destination = {};
    get currentTime() {
      return now;
    }
    createGain() {
      return new FakeGainNode();
    }
    createBiquadFilter() {
      return new FakeBiquadFilter();
    }
    createWaveShaper() {
      return new FakeWaveShaper();
    }
    createDynamicsCompressor() {
      return new FakeCompressor();
    }
    createAnalyser() {
      return new FakeAnalyser();
    }
    createBufferSource() {
      return new FakeBufferSource();
    }
    async decodeAudioData(buf: ArrayBuffer) {
      const id = new TextDecoder().decode(new Uint8Array(buf));
      return { id, duration: 0.25, numberOfChannels: 2, sampleRate: 44100 } as unknown as AudioBuffer;
    }
    async resume() {
      this.state = 'running';
    }
    async suspend() {
      this.state = 'suspended';
    }
  }

  const prevCtx = (globalThis as unknown as { AudioContext?: unknown }).AudioContext;
  (globalThis as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;

  const fakeFetch = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    const stem = u.split('/').pop()?.replace(/\.(ogg|m4a)$/, '') ?? 'unknown';
    const bytes = new TextEncoder().encode(stem).buffer;
    return {
      ok: true,
      arrayBuffer: async () => bytes,
    } as Response;
  });

  return {
    started,
    filterFreqs,
    getStopped: () => stoppedCount,
    advance: (sec: number) => {
      now += sec;
    },
    fakeFetch,
    restore: () => {
      (globalThis as unknown as { AudioContext?: unknown }).AudioContext = prevCtx;
    },
  };
}

describe('アーケード音：本物録音ルールとアセット完備検査', () => {
  it('src/arcade/sound/ 内に発振器 API（合成音）が一切存在しない', () => {
    const forbidden = 'create' + 'Oscillator';
    const entries = Object.entries(soundSourceFiles).filter(([p]) => !p.endsWith('.test.ts'));
    expect(entries.length).toBeGreaterThanOrEqual(4);
    for (const [path, body] of entries) {
      expect(body.includes(forbidden), `${path} に禁止APIが含まれています`).toBe(false);
    }
  });

  it('全スロットの .ogg と .m4a が public/audio/arcade/ に揃っている', () => {
    const keys = new Set(Object.keys(arcadeAssetFiles));
    for (const stem of ALL_ARCADE_STEMS) {
      for (const ext of ['ogg', 'm4a'] as const) {
        const expected = `../../../public/audio/arcade/${stem}.${ext}`;
        expect(keys.has(expected), `欠落ファイル: ${stem}.${ext}`).toBe(true);
      }
    }
    expect(keys.size).toBe(ALL_ARCADE_STEMS.length * 2);
  });

  it('public/audio/arcade/CREDITS.md に CC0 と全 stem の出典が載っている', () => {
    const md = arcadeCreditsFiles['../../../public/audio/arcade/CREDITS.md'];
    expect(typeof md).toBe('string');
    expect(md).toContain('CC0');
    for (const stem of ALL_ARCADE_STEMS) {
      expect(md, `CREDITS.md に ${stem} がありません`).toContain(stem);
    }
  });

  it('URL パラメータ ?merge=a|b|c と ?bgm=0 および dev/ ルート URL を正しく解決する', () => {
    expect(resolveMergeProposalFromUrl('?merge=a')).toBe('a');
    expect(resolveMergeProposalFromUrl('?merge=b')).toBe('b');
    expect(resolveMergeProposalFromUrl('?merge=C')).toBe('c');
    expect(resolveMergeProposalFromUrl('?merge=unknown')).toBe('a');
    expect(resolveBgmEnabledFromUrl('?bgm=0')).toBe(false);
    expect(resolveBgmEnabledFromUrl('')).toBe(true);
    expect(resolveArcadeAudioBaseUrl('https://example.com/gc/index.html', '/gc/index.html')).toBe(
      'https://example.com/gc/audio/arcade/',
    );
    expect(resolveArcadeAudioBaseUrl('https://example.com/gc/dev/arcade-sound.html', '/gc/dev/arcade-sound.html')).toBe(
      'https://example.com/gc/audio/arcade/',
    );
  });
});

describe('アーケード音：合体3案・大星ドン・BGM4層・出力ガードの仕様', () => {
  it('合体音 3 案が 1〜8 連鎖まで揃い、大星は音程を下げず下にドンを足す', () => {
    expect(MERGE_PROPOSALS.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(mergeSlotId('a', 1)).toBe('merge_a_c1');
    expect(mergeSlotId('b', 8)).toBe('merge_b_c8');
    expect(mergeSlotId('c', 12)).toBe('merge_c_c8');
    expect(mergeSubGainForTier(0)).toBe(0);
    expect(mergeSubGainForTier(2)).toBe(0);
    expect(mergeSubGainForTier(3)).toBeGreaterThan(0);
    expect(mergeSubGainForTier(8)).toBeGreaterThan(mergeSubGainForTier(3));
  });

  it('BGM の 4 層が 0:00 / 0:45 / 1:30 / 2:30 で増える', () => {
    expect(bgmLayerStatesForElapsed(0)).toEqual([true, false, false, false]);
    expect(bgmLayerStatesForElapsed(44.9)).toEqual([true, false, false, false]);
    expect(bgmLayerStatesForElapsed(45)).toEqual([true, true, false, false]);
    expect(bgmLayerStatesForElapsed(90)).toEqual([true, true, true, false]);
    expect(bgmLayerStatesForElapsed(150)).toEqual([true, true, true, true]);
  });

  it('出力ガードカーブは絶対に ±1.0 を越えない（音割れ防止）', () => {
    const curve = makeOutputGuardCurve();
    for (let i = 0; i < curve.length; i++) {
      expect(Math.abs(curve[i]!)).toBeLessThan(1.0);
    }
    expect(normalizeVolumeInput(0.8)).toBeCloseTo(0.8);
    expect(normalizeVolumeInput(80)).toBeCloseTo(0.8);
    expect(normalizeVolumeInput(-5)).toBe(0);
    expect(ARCADE_SLOT_MAP.shot_auto.gain).toBeLessThan(ARCADE_SLOT_MAP.shot_hand.gain);
    expect(ARCADE_SLOT_MAP.shot_hand.gain).toBeLessThan(ARCADE_SLOT_MAP.merge_a_c1.gain);
    expect(ARCADE_SOUND_SLOTS.length).toBeGreaterThanOrEqual(55);
  });
});

describe('ArcadeSoundEngine：イベント処理・間引き・BGM 4層＆こもり・大星ドン', () => {
  it('合体音は 1〜8 連鎖で playbackRate=1.0 のまま鳴り、大きい星(Tier>=3)は merge_sub を重ねる', async () => {
    const env = installFakeWebAudio();
    try {
      const engine = createArcadeSoundWithOptions({
        baseUrl: '/audio/arcade/',
        fetchFn: env.fakeFetch as unknown as typeof fetch,
        exts: ['ogg', 'm4a'],
        initialProposal: 'b',
      });
      await engine.preloadAll();

      const snap = makeSnapshot();
      engine.handle(
        [{ tick: 10, kind: 'merge', weight: 1, tier: 1, resultTier: 2, chain: 1 }],
        snap,
      );
      env.advance(0.1);
      engine.handle(
        [{ tick: 20, kind: 'merge', weight: 2, tier: 5, resultTier: 6, chain: 7 }],
        snap,
      );

      const mergeB1 = env.started.find((s) => s.id.startsWith('merge_b_c1'));
      const mergeB7 = env.started.find((s) => s.id === 'merge_b_c7');
      const subHits = env.started.filter((s) => s.id.startsWith('merge_sub_'));
      expect(mergeB1?.rate).toBe(1.0);
      expect(mergeB7?.rate).toBe(1.0);
      expect(subHits.length).toBe(1);
    } finally {
      env.restore();
    }
  });

  it('穴の吸い込みと締めは数が増えるほど音程が上がり、連射はクールダウンと同時数上限で間引かれる', async () => {
    const env = installFakeWebAudio();
    try {
      const engine = createArcadeSoundWithOptions({
        baseUrl: '/audio/arcade/',
        fetchFn: env.fakeFetch as unknown as typeof fetch,
        exts: ['ogg', 'm4a'],
      });
      await engine.preloadAll();
      const snap = makeSnapshot();

      // 穴吸い込み 1 個目 vs 10 個目
      engine.handle([{ tick: 1, kind: 'holeEat', weight: 1, count: 1 }], snap);
      env.advance(0.1);
      engine.handle([{ tick: 2, kind: 'holeEat', weight: 1, count: 10 }], snap);
      const eats = env.started.filter((s) => s.id.startsWith('hole_eat'));
      expect(eats.length).toBe(2);
      expect(eats[1]!.rate).toBeGreaterThan(eats[0]!.rate);

      // 締め 1 個ずつ上昇
      engine.handle([{ tick: 3, kind: 'finaleStart', weight: 4 }], snap);
      for (let i = 0; i < 6; i++) {
        env.advance(0.06);
        engine.handle([{ tick: 4 + i, kind: 'finaleEat', weight: 1 }], snap);
      }
      const fin = env.started.filter((s) => s.id === 'finale_eat');
      expect(fin.length).toBe(6);
      expect(fin[fin.length - 1]!.rate).toBeGreaterThan(fin[0]!.rate);

      // 自動発射の高速スパムはクールダウンで間引かれる
      const beforeShots = env.started.filter((s) => s.id.startsWith('shot_auto')).length;
      for (let i = 0; i < 10; i++) {
        env.advance(0.01);
        engine.handle([{ tick: 50 + i, kind: 'shot', weight: 1, auto: true }], snap);
      }
      const afterShots = env.started.filter((s) => s.id.startsWith('shot_auto')).length;
      expect(afterShots - beforeShots).toBeLessThanOrEqual(2);
    } finally {
      env.restore();
    }
  });

  it('update() で BGM 4 層起動・カード選択時のこもり・追尾弾発射・危険警告パルス・カウントダウンが動く', async () => {
    const env = installFakeWebAudio();
    try {
      const sound = createArcadeSound();
      expect(getArcadeSoundEngine(sound)).not.toBeNull();
      expect(inspectArcadeSound(sound)?.total).toBe(ALL_ARCADE_STEMS.length);

      const engine = createArcadeSoundWithOptions({
        baseUrl: '/audio/arcade/',
        fetchFn: env.fakeFetch as unknown as typeof fetch,
        exts: ['ogg', 'm4a'],
        initialBgmEnabled: true,
      });
      await engine.preloadAll();

      // 0:50 経過（層 1+2）、追尾弾新規出現、限界超過＆残り 9 秒
      engine.update(
        makeSnapshot({
          tick: 6000,
          timeLeftSeconds: 9.2,
          overLimit: true,
          heat: 85,
          missiles: [{ id: 101, x: 10, y: 10, vx: 1, vy: 1, targetId: null }],
        }),
        0.1,
      );
      await Promise.resolve();
      await Promise.resolve();

      // BGM 4 層がループ開始している
      const bgmLoops = env.started.filter((s) => (BGM_LAYER_STEMS as readonly string[]).includes(s.id) && s.loop);
      expect(bgmLoops.length).toBe(4);
      expect(env.started.some((s) => s.id === 'missile_launch')).toBe(true);
      expect(env.started.some((s) => s.id === 'countdown_tick')).toBe(true);

      // 危険パルスが一定間隔で鳴る（dt 上限 0.25s を考慮して複数フレーム進める）
      for (let f = 0; f < 4; f++) {
        env.advance(0.2);
        engine.update(makeSnapshot({ tick: 6100 + f * 20, timeLeftSeconds: 8.4 - f * 0.2, overLimit: true, heat: 90 }), 0.2);
      }
      expect(env.started.some((s) => s.id === 'danger_pulse')).toBe(true);

      // カード選択中（choosing）は BGM ローパスフィルタがこもる（< 1000Hz）
      engine.update(makeSnapshot({ tick: 6100, phase: 'choosing', timeLeftSeconds: 8.4 }), 0.05);
      expect(env.filterFreqs.some((hz) => hz < 1000)).toBe(true);

      // ミュート・一時停止・再開・UI 呼び出しが安全に動く
      engine.ui('button');
      engine.setVolume(0.7, 0.4);
      engine.setMuted(true);
      engine.suspend();
      engine.resume();
      engine.setMuted(false);
    } finally {
      env.restore();
    }
  });
});
