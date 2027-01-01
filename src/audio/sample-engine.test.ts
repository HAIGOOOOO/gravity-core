import { describe, expect, it, vi } from 'vitest';
import type { GameEvent, Tier } from '../contracts/game';
import {
  ALL_STEMS,
  SOUND_SLOTS,
  SOUND_SLOT_MAP,
  resolveAudioBaseUrl,
} from './sample-catalog';
import {
  SampleAudioEngine,
  mergeSlotForChain,
  semitonesToPlaybackRate,
  tierWeightProfile,
} from './sample-engine';
import { createAudioManager, inspectAudio } from './index';

const audioSourceFiles = import.meta.glob('./*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sfxAssetFiles = import.meta.glob('../../public/audio/sfx/*.{ogg,m4a}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const creditsFiles = import.meta.glob('../../public/audio/CREDITS.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('本物録音オーディオ資産と禁止ルール', () => {
  it('本体（src/audio/）に発振器呼び出しが存在しない', () => {
    const forbidden = 'create' + 'Oscillator';
    const entries = Object.entries(audioSourceFiles).filter(([path]) => !path.endsWith('.test.ts'));
    expect(entries.length).toBeGreaterThan(5);
    for (const [path, body] of entries) {
      expect(body.includes(forbidden), `${path} に禁止APIが残っています`).toBe(false);
    }
  });

  it('全スロットの .ogg と .m4a が揃っている（全 76 ファイル）', () => {
    const keys = new Set(Object.keys(sfxAssetFiles));
    for (const stem of ALL_STEMS) {
      for (const ext of ['ogg', 'm4a'] as const) {
        const expected = `../../public/audio/sfx/${stem}.${ext}`;
        expect(keys.has(expected), `音声ファイル欠落: ${stem}.${ext}`).toBe(true);
      }
    }
    expect(keys.size).toBe(ALL_STEMS.length * 2);
  });

  it('public/audio/CREDITS.md に全スロットの出典が記載されている', () => {
    const md = creditsFiles['../../public/audio/CREDITS.md'];
    expect(typeof md).toBe('string');
    expect(md).toContain('CC0');
    for (const stem of ALL_STEMS) {
      expect(md, `CREDITS.md に ${stem} が見当たりません`).toContain(stem);
    }
  });

  it('ルート画面と dev/ 画面の両方で正しい audio/sfx URL を解決する', () => {
    expect(resolveAudioBaseUrl('https://example.com/gc/index.html', '/gc/index.html')).toBe(
      'https://example.com/gc/audio/sfx/',
    );
    expect(resolveAudioBaseUrl('https://example.com/gc/dev/sound.html', '/gc/dev/sound.html')).toBe(
      'https://example.com/gc/audio/sfx/',
    );
  });
});

describe('質量・連鎖マッピングと音量階層', () => {
  it('連鎖 1〜5 以上が対応する合体スロットへ割り当たる', () => {
    expect(mergeSlotForChain(1)).toBe('merge_c1');
    expect(mergeSlotForChain(3)).toBe('merge_c3');
    expect(mergeSlotForChain(5)).toBe('merge_c5');
    expect(mergeSlotForChain(9)).toBe('merge_c5');
  });

  it('大きい天体ほど低く重い設定になり、ピッチ変化は ±3 半音以内に収まる', () => {
    const small = tierWeightProfile(0, 'merge');
    const large = tierWeightProfile(8, 'merge');
    expect(large.rate).toBeLessThan(small.rate);
    expect(large.gainScale).toBeGreaterThan(small.gainScale);
    expect(semitonesToPlaybackRate(12)).toBeCloseTo(2 ** (3 / 12));
    expect(semitonesToPlaybackRate(-12)).toBeCloseTo(2 ** (-3 / 12));
  });

  it('合体が主役で、撃つ・着地・ボタンは控えめなゲイン階層になっている', () => {
    expect(SOUND_SLOT_MAP.merge_c1.gain).toBeGreaterThan(SOUND_SLOT_MAP.launch.gain);
    expect(SOUND_SLOT_MAP.merge_c1.gain).toBeGreaterThan(SOUND_SLOT_MAP.land.gain);
    expect(SOUND_SLOT_MAP.merge_c1.gain).toBeGreaterThan(SOUND_SLOT_MAP.button.gain);
    expect(SOUND_SLOTS.length).toBe(24);
  });
});

describe('SampleAudioEngine のライフサイクル・テイク回し・間引き・臨界警告', () => {
  function installFakeAudioContext() {
    let now = 1.0;
    const started: { bufferId: string; rate: number; at: number; gain: number }[] = [];
    const stopped: number[] = [];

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
      playbackRate = new FakeAudioParam();
      onended: (() => void) | null = null;
      private connectedGain: FakeGainNode | null = null;
      connect(node: FakeGainNode) {
        this.connectedGain = node;
        return node;
      }
      disconnect() {}
      start(at = 0) {
        started.push({
          bufferId: this.buffer?.id ?? '',
          rate: this.playbackRate.value,
          at,
          gain: this.connectedGain?.gain.value ?? 1,
        });
      }
      stop() {
        stopped.push(now);
        this.onended?.();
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
        const id = new TextDecoder().decode(buf);
        return { id, duration: 0.5, sampleRate: 44100 } as unknown as AudioBuffer;
      }
      async resume() {
        this.state = 'running';
      }
      async suspend() {
        this.state = 'suspended';
      }
    }

    vi.stubGlobal('AudioContext', FakeAudioContext);
    const fakeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const stem = url.split('/').pop()?.replace(/\.(ogg|m4a)$/, '') ?? 'unknown';
      const bytes = new TextEncoder().encode(stem).buffer;
      return {
        ok: true,
        arrayBuffer: async () => bytes,
      } as Response;
    });

    return {
      fakeFetch: fakeFetch as unknown as typeof fetch,
      started,
      stopped,
      advance: (sec: number) => {
        now += sec;
      },
    };
  }

  it('先読み→全イベント鳴動→別テイク回し→間引き→音量/消音/一時停止/臨界ループが正しく動く', async () => {
    vi.useFakeTimers();
    const env = installFakeAudioContext();
    try {
      const engine = new SampleAudioEngine({
        baseUrl: 'https://test.local/audio/sfx/',
        fetchFn: env.fakeFetch,
        exts: ['ogg', 'm4a'],
      });
      engine.unlock();
      const loaded = await engine.preloadAll();
      expect(loaded).toBe(ALL_STEMS.length);

      // 同じ合体段を3回連続で鳴らすと別テイク a → b → c が回る
      for (let i = 0; i < 3; i++) {
        env.advance(0.1);
        engine.handleEvents([{ kind: 'merge', sequence: i, tick: i * 12, sourceTier: 2 as Tier, chain: 1 }]);
      }
      expect(env.started.slice(0, 3).map((s) => s.bufferId)).toEqual(['merge_c1_a', 'merge_c1_b', 'merge_c1_c']);

      // 着地の連打は 0.25秒に 4 回まで間引かれる
      env.started.length = 0;
      for (let i = 0; i < 8; i++) {
        env.advance(0.03);
        engine.handleEvents([{ kind: 'land', sequence: 10 + i, tick: 100 + i, sourceTier: 1 as Tier, impactSpeed: 300 }]);
      }
      expect(env.started.length).toBeLessThanOrEqual(4);

      // 特殊天体・コアパルス・UI 音・終了音（前のモック再生を終了させてから全種類を確認）
      engine.stopAll();
      env.started.length = 0;
      env.advance(1.0);
      const events: GameEvent[] = [
        { kind: 'special', sequence: 20, tick: 200, special: 'blackHole', specialPhase: 'open' },
        { kind: 'special', sequence: 21, tick: 205, special: 'blackHole', specialPhase: 'swallow', swallowed: 1 },
        { kind: 'special', sequence: 22, tick: 210, special: 'blackHole', specialPhase: 'close', swallowed: 3, heatDelta: -18 },
        { kind: 'special', sequence: 23, tick: 220, special: 'pulsar', specialPhase: 'ignite' },
        { kind: 'special', sequence: 24, tick: 230, special: 'pulsar', specialPhase: 'pulse', heatDelta: -30 },
        { kind: 'corePulse', sequence: 25, tick: 240, corePulsePhase: 'ready' },
        { kind: 'corePulse', sequence: 26, tick: 250, corePulsePhase: 'activate', heatDelta: -35 },
        { kind: 'corePulse', sequence: 27, tick: 260, corePulsePhase: 'resonance', heatDelta: -4 },
        { kind: 'corePulse', sequence: 28, tick: 270, corePulsePhase: 'end' },
        { kind: 'overLimitStart', sequence: 29, tick: 280 },
        { kind: 'overLimitEnd', sequence: 30, tick: 290 },
      ];
      engine.handleEvents(events);
      engine.playUi('button');
      engine.playUi('bestScore');
      expect(env.started.map((s) => s.bufferId)).toEqual([
        'bh_open',
        'bh_swallow_a',
        'bh_close',
        'pulsar_ignite',
        'pulsar_pulse',
        'core_ready',
        'core_activate',
        'core_resonance',
        'core_end',
        'over_limit_start',
        'over_limit_end',
        'button_a',
        'best_score',
      ]);

      // 同時発音上限時は低優先度より高優先度の音（超新星・ベスト更新等）を守る
      engine.stopAll();
      env.started.length = 0;
      env.advance(1.0);
      for (let i = 0; i < 12; i++) {
        engine.playSlot('merge_c1', { bypassRateLimit: true });
      }
      expect(engine.playSlot('button', { bypassRateLimit: true })).toBe(false);
      expect(engine.playSlot('supernova', { bypassRateLimit: true })).toBe(true);
      engine.stopAll();

      // 臨界警告ループの開始・定期発音・一時停止・再開・終了
      env.started.length = 0;
      engine.setCritical(true);
      expect(env.started.map((s) => s.bufferId)).toEqual(['critical']);
      env.advance(1.1);
      vi.advanceTimersByTime(1100);
      expect(env.started.length).toBe(2);

      engine.suspend();
      env.advance(2.0);
      vi.advanceTimersByTime(2200);
      expect(env.started.length).toBe(2);

      engine.setSettings({ sfx: false, volume: 70 });
      engine.resume();
      await Promise.resolve();
      expect(engine.playUi('button')).toBe(false);

      engine.setCritical(false);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('createAudioManager と inspectAudio は AudioContext 不在の Node 環境でも安全に動く', () => {
    const manager = createAudioManager();
    manager.unlock();
    manager.setSettings({ sfx: true, volume: 80 });
    manager.setCritical(true);
    manager.play('button');
    manager.suspend();
    manager.resume();
    expect(inspectAudio(manager).state).toBe('locked');
  });
});
