import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../contracts/app';
import type { GameEvent, GameSnapshot, Tier } from '../contracts/game';
import { sampleEvent } from '../fixtures';
import { measureSound } from './analysis';
import { createAudioManager, inspectAudio } from './index';
import { mergeTones } from './merge-tones';
import {
  OFFLINE_SAMPLE_RATE,
  renderToneBatchesOffline,
  renderTonesOffline,
  type ToneBatch,
} from './offline-render';
import {
  blackHoleTones,
  cometTones,
  corePulseTones,
  criticalTones,
  pulsarTones,
  supernovaTones,
  uiTones,
} from './special-tones';
import { eventTones, type Tone } from './tones';
import { AUDIO, chainScaleFrequency } from './tuning';

const ALL_TIERS: readonly Tier[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];

type SoundCase = Readonly<{
  name: string;
  tones: readonly Tone[];
}>;

function createDummySnapshot(): GameSnapshot {
  return {
    tick: 120,
    phase: 'active',
    bodies: [],
    heat: 0,
    overLimit: false,
    score: 0,
    bestTierThisRun: 0,
    nextQueue: [0, 1, 2],
    launchCooldownLeftSeconds: 0,
    seed: 1,
    stats: { launches: 0, merges: 0, supernovas: 0, maxChain: 1 },
  };
}

function buildAllEventSoundCases(): readonly SoundCase[] {
  const cases: SoundCase[] = [
    // launch (Tier 0, 4, 8)
    { name: 'launch (Tier 0)', tones: eventTones(sampleEvent('launch', 0)) },
    { name: 'launch (Tier 4)', tones: eventTones(sampleEvent('launch', 4)) },
    { name: 'launch (Tier 8)', tones: eventTones(sampleEvent('launch', 8)) },

    // land (弱 / 強)
    { name: 'land (弱)', tones: eventTones({ ...sampleEvent('land', 2), impactSpeed: 100 }) },
    { name: 'land (強)', tones: eventTones({ ...sampleEvent('land', 2), impactSpeed: 650 }) },
  ];

  // merge (Tier 0〜8)
  for (const tier of ALL_TIERS) {
    cases.push({
      name: `merge (Tier ${tier})`,
      tones: eventTones(sampleEvent('merge', tier, 0, 0, 1)),
    });
  }

  // merge (連鎖 1〜6)
  for (let chain = 1; chain <= 6; chain++) {
    cases.push({
      name: `merge (連鎖 ${chain})`,
      tones: eventTones(sampleEvent('merge', 2, 0, 0, chain)),
    });
  }

  // supernova
  cases.push({ name: 'supernova', tones: eventTones(sampleEvent('supernova')) });

  // special:blackHole (open / swallow / close)
  for (const phase of ['open', 'swallow', 'close'] as const) {
    cases.push({
      name: `special:blackHole (${phase})`,
      tones: eventTones({
        ...sampleEvent('special'),
        special: 'blackHole',
        specialPhase: phase,
      }),
    });
  }

  // special:comet (launch / land / merge)
  cases.push(
    {
      name: 'special:comet (launch)',
      tones: eventTones({ ...sampleEvent('launch', 2), special: 'comet' }),
    },
    {
      name: 'special:comet (land)',
      tones: eventTones({ ...sampleEvent('land', 2), impactSpeed: 400, special: 'comet' }),
    },
    {
      name: 'special:comet (merge)',
      tones: eventTones({ ...sampleEvent('merge', 3, 0, 0, 2), special: 'comet' }),
    },
  );

  // special:pulsar (ignite / pulse)
  for (const phase of ['ignite', 'pulse'] as const) {
    cases.push({
      name: `special:pulsar (${phase})`,
      tones: eventTones({
        ...sampleEvent('special'),
        special: 'pulsar',
        specialPhase: phase,
      }),
    });
  }

  // corePulse (ready / activate / resonance / end)
  for (const phase of ['ready', 'activate', 'resonance', 'end'] as const) {
    cases.push({
      name: `corePulse (${phase})`,
      tones: eventTones({
        ...sampleEvent('corePulse'),
        corePulsePhase: phase,
        chain: phase === 'resonance' ? 3 : undefined,
      }),
    });
  }

  // overLimitStart / overLimitEnd / gameOver / ui / critical
  cases.push(
    { name: 'overLimitStart', tones: eventTones(sampleEvent('overLimitStart')) },
    { name: 'overLimitEnd', tones: eventTones(sampleEvent('overLimitEnd')) },
    { name: 'gameOver', tones: eventTones(sampleEvent('gameOver')) },
    { name: 'ui:button', tones: uiTones('button') },
    { name: 'ui:bestScore', tones: uiTones('bestScore') },
    { name: 'critical', tones: criticalTones() },
  );

  return cases;
}

// ───────── AudioManager 統合テスト用モック AudioContext ─────────

interface MockAudioParam {
  value: number;
  maxLinearTarget: number;
  setValueAtTime(value: number, startTime: number): MockAudioParam;
  linearRampToValueAtTime(value: number, endTime: number): MockAudioParam;
  exponentialRampToValueAtTime(value: number, endTime: number): MockAudioParam;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): MockAudioParam;
  cancelScheduledValues(cancelTime: number): MockAudioParam;
  cancelAndHoldAtTime(cancelTime: number): MockAudioParam;
}

function createMockAudioParam(initial = 0): MockAudioParam {
  const param: MockAudioParam = {
    value: initial,
    maxLinearTarget: 0,
    setValueAtTime(value: number) {
      param.value = value;
      return param;
    },
    linearRampToValueAtTime(value: number) {
      param.value = value;
      param.maxLinearTarget = Math.max(param.maxLinearTarget, value);
      return param;
    },
    exponentialRampToValueAtTime(value: number) {
      param.value = value;
      return param;
    },
    setTargetAtTime(target: number) {
      param.value = target;
      return param;
    },
    cancelScheduledValues() {
      return param;
    },
    cancelAndHoldAtTime() {
      return param;
    },
  };
  return param;
}

interface MockAudioNode {
  connect(destination: MockAudioNode): MockAudioNode;
  disconnect(): void;
}

function createMockNode(): MockAudioNode {
  return {
    connect(destination: MockAudioNode) {
      return destination;
    },
    disconnect() {},
  };
}

interface MockGainNode extends MockAudioNode {
  gain: MockAudioParam;
}

interface MockSourceNode extends MockAudioNode {
  onended: (() => void) | null;
  startedAt: number | null;
  stoppedAt: number | null;
  start(when?: number): void;
  stop(when?: number): void;
  triggerEnded(): void;
}

interface MockOscillatorNode extends MockSourceNode {
  type: OscillatorType;
  frequency: MockAudioParam;
}

interface MockBufferSourceNode extends MockSourceNode {
  buffer: MockAudioBuffer | null;
  loop: boolean;
}

interface MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType;
  frequency: MockAudioParam;
  Q: MockAudioParam;
}

interface MockWaveShaperNode extends MockAudioNode {
  curve: Float32Array | null;
  oversample: OverSampleType;
}

interface MockAnalyserNode extends MockAudioNode {
  fftSize: number;
  smoothingTimeConstant: number;
}

interface MockAudioBuffer {
  length: number;
  sampleRate: number;
  numberOfChannels: number;
  getChannelData(channel: number): Float32Array;
}

class MockAudioContext {
  state: AudioContextState = 'suspended';
  currentTime = 0;
  sampleRate = OFFLINE_SAMPLE_RATE;
  readonly destination: MockAudioNode = createMockNode();
  readonly createdSources: MockSourceNode[] = [];
  readonly createdEnvelopes: MockGainNode[] = [];
  private createdGainCount = 0;

  async resume(): Promise<void> {
    this.state = 'running';
  }

  async suspend(): Promise<void> {
    this.state = 'suspended';
  }

  finishAllSources(): void {
    for (const source of this.createdSources) {
      source.triggerEnded();
    }
  }

  createGain(): MockGainNode {
    const node: MockGainNode = {
      ...createMockNode(),
      gain: createMockAudioParam(1),
    };
    // 最初の 2 個は duckBus と master、3 個目以降が各ボイスのエンベロープ
    if (this.createdGainCount >= 2) {
      this.createdEnvelopes.push(node);
    }
    this.createdGainCount++;
    return node;
  }

  createWaveShaper(): MockWaveShaperNode {
    return {
      ...createMockNode(),
      curve: null,
      oversample: 'none',
    };
  }

  createAnalyser(): MockAnalyserNode {
    return {
      ...createMockNode(),
      fftSize: 2048,
      smoothingTimeConstant: 0.8,
    };
  }

  createBiquadFilter(): MockBiquadFilterNode {
    return {
      ...createMockNode(),
      type: 'lowpass',
      frequency: createMockAudioParam(350),
      Q: createMockAudioParam(1),
    };
  }

  createBuffer(numberOfChannels: number, length: number, sampleRate: number): MockAudioBuffer {
    const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    return {
      length,
      sampleRate,
      numberOfChannels,
      getChannelData(channel: number): Float32Array {
        return channels[channel] ?? new Float32Array(length);
      },
    };
  }

  createOscillator(): MockOscillatorNode {
    const node: MockOscillatorNode = {
      ...createMockNode(),
      type: 'sine',
      frequency: createMockAudioParam(440),
      onended: null,
      startedAt: null,
      stoppedAt: null,
      start(when = 0) {
        node.startedAt = when;
      },
      stop(when = 0) {
        node.stoppedAt = when;
      },
      triggerEnded() {
        node.onended?.();
      },
    };
    this.createdSources.push(node);
    return node;
  }

  createBufferSource(): MockBufferSourceNode {
    const node: MockBufferSourceNode = {
      ...createMockNode(),
      buffer: null,
      loop: false,
      onended: null,
      startedAt: null,
      stoppedAt: null,
      start(when = 0) {
        node.startedAt = when;
      },
      stop(when = 0) {
        node.stoppedAt = when;
      },
      triggerEnded() {
        node.onended?.();
      },
    };
    this.createdSources.push(node);
    return node;
  }
}

describe('4 層サウンド全面仕上げ 機械検品', () => {
  const originalAudioContext = globalThis.AudioContext;

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      writable: true,
      value: originalAudioContext,
    });
  });

  describe('全イベント音の波形・ピーク・クリップ・始終検品', () => {
    const cases = buildAllEventSoundCases();

    for (const testCase of cases) {
      it(`${testCase.name}: ピーク・クリップ 0・先頭無音・末尾減衰を満たす`, () => {
        expect(testCase.tones.length).toBeGreaterThan(0);
        const data = renderTonesOffline(testCase.tones, OFFLINE_SAMPLE_RATE);
        expect(data.length).toBeGreaterThan(0);

        const metrics = measureSound(data, OFFLINE_SAMPLE_RATE);
        expect(metrics.peak).toBeGreaterThan(0.01);
        expect(metrics.peak).toBeLessThanOrEqual(0.9);
        expect(metrics.clipped).toBe(0);
        expect(data[0]).toBe(0);
        expect(Math.abs(data[data.length - 1] ?? 1)).toBeLessThan(0.005);
      });
    }

    it('supernova は冒頭 AUDIO.novaSilence 秒間が完全に無音（最大振幅 0）', () => {
      const tones = eventTones(sampleEvent('supernova'));
      const data = renderTonesOffline(tones, OFFLINE_SAMPLE_RATE);
      const silentSamples = Math.floor(AUDIO.novaSilence * OFFLINE_SAMPLE_RATE);
      expect(silentSamples).toBeGreaterThan(0);

      let maxSilentAmp = 0;
      for (let i = 0; i < silentSamples; i++) {
        maxSilentAmp = Math.max(maxSilentAmp, Math.abs(data[i] ?? 0));
      }
      expect(maxSilentAmp).toBe(0);
    });
  });

  describe('連鎖音階の単調上昇', () => {
    it('全 Tier 0〜8 で chain 1→6 の chainScaleFrequency が厳密に単調増加する', () => {
      for (const tier of ALL_TIERS) {
        const freqs: number[] = [];
        for (let chain = 1; chain <= 6; chain++) {
          freqs.push(chainScaleFrequency(tier, chain));
        }
        for (let i = 1; i < freqs.length; i++) {
          expect(freqs[i]!).toBeGreaterThan(freqs[i - 1]!);
        }
      }
    });

    it('mergeTones(2, chain, 10) の detail 高域音階成分が連鎖 2→3→4→5 で単調上昇する', () => {
      const scaleFreqs: number[] = [];
      for (const chain of [2, 3, 4, 5]) {
        const tones = mergeTones(2, chain, 10);
        const chainDetailTone = tones.find((tone) => tone.layer === 'detail' && tone.priority === 3);
        expect(chainDetailTone).toBeDefined();
        expect(chainDetailTone!.frequency).toBeCloseTo(chainScaleFrequency(2, chain), 6);
        scaleFreqs.push(chainDetailTone!.frequency);
      }

      for (let i = 1; i < scaleFreqs.length; i++) {
        expect(scaleFreqs[i]!).toBeGreaterThan(scaleFreqs[i - 1]!);
      }
    });
  });

  describe('Tier 別厚みと倍音', () => {
    it('Tier 8 の合体音は Tier 0 より低域エネルギー比率と持続時間が大きく重厚である', () => {
      const tier0Tones = mergeTones(0, 1, 10);
      const tier8Tones = mergeTones(8, 1, 10);

      expect(tier0Tones.some((tone) => tone.layer === 'sub')).toBe(false);
      expect(tier8Tones.some((tone) => tone.layer === 'sub')).toBe(true);
      expect(tier8Tones.length).toBeGreaterThan(tier0Tones.length);

      const tier0Data = renderTonesOffline(tier0Tones, OFFLINE_SAMPLE_RATE);
      const tier8Data = renderTonesOffline(tier8Tones, OFFLINE_SAMPLE_RATE);
      const tier0Metrics = measureSound(tier0Data, OFFLINE_SAMPLE_RATE);
      const tier8Metrics = measureSound(tier8Data, OFFLINE_SAMPLE_RATE);

      expect(tier8Metrics.bands[0]).toBeGreaterThan(tier0Metrics.bands[0]);
      expect(tier8Metrics.audibleMs).toBeGreaterThan(tier0Metrics.audibleMs);
    });
  });

  describe('同時多重再生の出力ガード', () => {
    it('50 発同時発火（超新星＋5 連鎖合体＋特殊天体 3 種＋コアパルス発動）でも peak <= 0.85 かつ clipped === 0', () => {
      const heavySources: readonly (readonly Tone[])[] = [
        supernovaTones(),
        mergeTones(8, 5, 1),
        blackHoleTones('open', 2),
        cometTones('merge', 6, 5, 3),
        pulsarTones('pulse', 4),
        corePulseTones('activate'),
      ];

      const batches: ToneBatch[] = [];
      for (let i = 0; i < 50; i++) {
        batches.push({
          atSeconds: 0,
          tones: heavySources[i % heavySources.length]!,
        });
      }

      const data = renderToneBatchesOffline(batches, OFFLINE_SAMPLE_RATE);
      const metrics = measureSound(data, OFFLINE_SAMPLE_RATE);

      expect(metrics.peak).toBeGreaterThan(0.5);
      expect(metrics.peak).toBeLessThanOrEqual(0.85);
      expect(metrics.clipped).toBe(0);
    });
  });

  describe('AudioManager 統合動作（モック AudioContext）', () => {
    function installMockAudioContext(): { getLatest: () => MockAudioContext } {
      let latest: MockAudioContext | null = null;
      class TrackedMockAudioContext extends MockAudioContext {
        constructor() {
          super();
          latest = this;
        }
      }
      Object.defineProperty(globalThis, 'AudioContext', {
        configurable: true,
        writable: true,
        value: TrackedMockAudioContext,
      });
      return {
        getLatest() {
          if (!latest) throw new Error('MockAudioContext was not instantiated');
          return latest;
        },
      };
    }

    it('全イベント・UI 音・臨界警告・一時停止・再開・ミュート・最大ボイス上限が正しく動作する', async () => {
      vi.useFakeTimers();
      const { getLatest } = installMockAudioContext();
      const manager = createAudioManager();
      const snapshot = createDummySnapshot();

      const activeSettings: Settings = {
        sfx: true,
        volume: 80,
        reducedMotion: false,
        aimGuide: true,
      };

      manager.unlock();
      await Promise.resolve();
      manager.setSettings(activeSettings);

      const ctx = getLatest();
      expect(inspectAudio(manager).state).toBe('running');

      const events: readonly GameEvent[] = [
        { ...sampleEvent('special'), special: 'blackHole', specialPhase: 'open' },
        { ...sampleEvent('special'), special: 'blackHole', specialPhase: 'swallow' },
        { ...sampleEvent('special'), special: 'blackHole', specialPhase: 'close' },
        { ...sampleEvent('special'), special: 'pulsar', specialPhase: 'ignite' },
        { ...sampleEvent('special'), special: 'pulsar', specialPhase: 'pulse' },
        { ...sampleEvent('corePulse'), corePulsePhase: 'ready' },
        { ...sampleEvent('corePulse'), corePulsePhase: 'activate' },
        { ...sampleEvent('corePulse'), corePulsePhase: 'resonance', chain: 3 },
        { ...sampleEvent('corePulse'), corePulsePhase: 'end' },
        sampleEvent('launch', 4),
        { ...sampleEvent('launch', 2), special: 'comet' },
        { ...sampleEvent('land', 3), impactSpeed: 500 },
        { ...sampleEvent('land', 3), impactSpeed: 400, special: 'comet' },
        sampleEvent('merge', 6, 0, 0, 5),
        { ...sampleEvent('merge', 4, 0, 0, 3), special: 'comet' },
        sampleEvent('overLimitStart'),
        sampleEvent('overLimitEnd'),
        sampleEvent('supernova'),
      ];

      // 連続投入して同時発音数上限（AUDIO.maxVoices）を超えないことを検証
      for (const event of events) {
        ctx.currentTime += 0.2;
        manager.handleEvents([event], snapshot);
        expect(inspectAudio(manager).voices).toBeLessThanOrEqual(AUDIO.maxVoices);
      }

      // 超新星の無音区間を抜けたあとに大量同時投入しても maxVoices を超えない
      ctx.currentTime += 0.5;
      for (let i = 0; i < 12; i++) {
        manager.handleEvents([sampleEvent('merge', 8, 0, 0, 6)], snapshot);
        expect(inspectAudio(manager).voices).toBeLessThanOrEqual(AUDIO.maxVoices);
      }
      expect(inspectAudio(manager).voices).toBe(AUDIO.maxVoices);

      // 再生完了後のボイス解放を確認
      ctx.finishAllSources();
      expect(inspectAudio(manager).voices).toBe(0);

      // UI 音
      manager.play('button');
      manager.play('bestScore');
      expect(inspectAudio(manager).voices).toBeGreaterThan(0);
      expect(inspectAudio(manager).voices).toBeLessThanOrEqual(AUDIO.maxVoices);

      // 臨界警告 ON / OFF
      const sourcesBeforeCritical = ctx.createdSources.length;
      manager.setCritical(true);
      expect(ctx.createdSources.length).toBeGreaterThan(sourcesBeforeCritical);
      const sourcesAfterFirstPulse = ctx.createdSources.length;
      vi.advanceTimersByTime(AUDIO.criticalInterval);
      expect(ctx.createdSources.length).toBeGreaterThan(sourcesAfterFirstPulse);
      manager.setCritical(false);
      const sourcesAfterCriticalOff = ctx.createdSources.length;
      vi.advanceTimersByTime(AUDIO.criticalInterval * 3);
      expect(ctx.createdSources.length).toBe(sourcesAfterCriticalOff);

      // gameOver イベントでもエラーなく動作し、臨界警告が止まる
      manager.setCritical(true);
      manager.handleEvents([sampleEvent('gameOver')], snapshot);
      const sourcesAfterGameOver = ctx.createdSources.length;
      vi.advanceTimersByTime(AUDIO.criticalInterval * 2);
      expect(ctx.createdSources.length).toBe(sourcesAfterGameOver);

      // suspend / resume
      manager.suspend();
      await Promise.resolve();
      expect(inspectAudio(manager).state).toBe('suspended');
      expect(inspectAudio(manager).voices).toBe(0);

      const sourcesWhileSuspended = ctx.createdSources.length;
      manager.play('button');
      expect(ctx.createdSources.length).toBe(sourcesWhileSuspended);

      manager.resume();
      await Promise.resolve();
      expect(inspectAudio(manager).state).toBe('running');
      manager.play('button');
      expect(ctx.createdSources.length).toBeGreaterThan(sourcesWhileSuspended);

      // ミュート（sfx: false）
      const mutedSettings: Settings = {
        ...activeSettings,
        sfx: false,
      };
      manager.setSettings(mutedSettings);
      expect(inspectAudio(manager).sfx).toBe(false);
      expect(inspectAudio(manager).volume).toBe(0);
      expect(inspectAudio(manager).voices).toBe(0);

      const sourcesWhileMuted = ctx.createdSources.length;
      manager.play('bestScore');
      manager.handleEvents([sampleEvent('merge', 5, 0, 0, 2)], snapshot);
      expect(ctx.createdSources.length).toBe(sourcesWhileMuted);
    });

    it('reducedMotion: true 時に装飾・余韻のゲインや発音数・長さが抑えられる', async () => {
      // トーン定義レベルの検証
      const normalMerge = mergeTones(6, 5, 10, { reducedMotion: false });
      const reducedMerge = mergeTones(6, 5, 10, { reducedMotion: true });
      const normalMergeTailGain = normalMerge
        .filter((t) => t.layer === 'tail')
        .reduce((sum, t) => sum + t.gain, 0);
      const reducedMergeTailGain = reducedMerge
        .filter((t) => t.layer === 'tail')
        .reduce((sum, t) => sum + t.gain, 0);
      const normalMergeTailMaxSec = Math.max(
        ...normalMerge.filter((t) => t.layer === 'tail').map((t) => t.seconds),
      );
      const reducedMergeTailMaxSec = Math.max(
        ...reducedMerge.filter((t) => t.layer === 'tail').map((t) => t.seconds),
      );
      expect(reducedMergeTailGain).toBeLessThan(normalMergeTailGain);
      expect(reducedMergeTailMaxSec).toBeLessThan(normalMergeTailMaxSec);

      const normalPulsar = pulsarTones('pulse', 1, { reducedMotion: false });
      const reducedPulsar = pulsarTones('pulse', 1, { reducedMotion: true });
      expect(reducedPulsar.length).toBeLessThan(normalPulsar.length);

      // AudioManager 経由の検証（reducedMotion: false vs true でエンベロープピーク合計が抑えられる）
      const { getLatest } = installMockAudioContext();
      const snapshot = createDummySnapshot();

      const normalManager = createAudioManager();
      normalManager.unlock();
      await Promise.resolve();
      const normalSettings: Settings = {
        sfx: true,
        volume: 80,
        reducedMotion: false,
        aimGuide: true,
      };
      normalManager.setSettings(normalSettings);
      const normalCtx = getLatest();
      normalManager.handleEvents([sampleEvent('supernova')], snapshot);
      const normalPeakSum = normalCtx.createdEnvelopes.reduce((sum, env) => sum + env.gain.maxLinearTarget, 0);

      const reducedManager = createAudioManager();
      reducedManager.unlock();
      await Promise.resolve();
      const reducedSettings: Settings = {
        sfx: true,
        volume: 80,
        reducedMotion: true,
        aimGuide: true,
      };
      reducedManager.setSettings(reducedSettings);
      const reducedCtx = getLatest();
      reducedManager.handleEvents([sampleEvent('supernova')], snapshot);
      const reducedPeakSum = reducedCtx.createdEnvelopes.reduce((sum, env) => sum + env.gain.maxLinearTarget, 0);

      expect(reducedPeakSum).toBeLessThan(normalPeakSum);
    });
  });
});
