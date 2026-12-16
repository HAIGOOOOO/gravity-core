import { describe, expect, it } from 'vitest';
import { measureSound } from './analysis';
import { DEFAULT_DUCKING, dbToLinear, duckingGainAt } from './dsp';
import {
  AUDIO_SLOTS,
  DEFAULT_MANIFEST,
  loadManifest,
  parseManifest,
  resolveAudioAssetUrl,
  type AudioSlot,
} from './manifest';
import { guardedSample, outputGuardCurve } from './output-guard';
import {
  MAX_SHIFT_SEMITONES,
  applyPitchJitter,
  selectMergeVoice,
  semitonesToRate,
  type MergeSlot,
} from './pentatonic';
import { createSampleEngine, runOfflineAudit } from './sampler';

type NodeFsModule = Readonly<{
  readFileSync: (path: URL, encoding: 'utf8') => string;
}>;

async function readUtf8FileViaNodeFs(fileUrl: URL): Promise<string> {
  const fsSpecifier: string = 'node:fs';
  const fsModule = (await import(fsSpecifier)) as NodeFsModule;
  return fsModule.readFileSync(fileUrl, 'utf8');
}

// ---------------------------------------------------------------------------
// Lightweight typed fake Web Audio API (zero `any`, deterministic clock)
// ---------------------------------------------------------------------------

type ParamEvent =
  | Readonly<{ kind: 'set'; value: number; time: number }>
  | Readonly<{ kind: 'linearRamp'; value: number; endTime: number }>
  | Readonly<{ kind: 'expRamp'; value: number; endTime: number }>
  | Readonly<{ kind: 'setTarget'; target: number; startTime: number; timeConstant: number }>
  | Readonly<{ kind: 'cancel'; cancelTime: number }>;

class MockAudioParam {
  value: number;
  readonly events: ParamEvent[] = [];

  constructor(initialValue = 0) {
    this.value = initialValue;
  }

  setValueAtTime(value: number, startTime: number): this {
    this.value = value;
    this.events.push({ kind: 'set', value, time: startTime });
    return this;
  }

  linearRampToValueAtTime(value: number, endTime: number): this {
    this.events.push({ kind: 'linearRamp', value, endTime });
    return this;
  }

  exponentialRampToValueAtTime(value: number, endTime: number): this {
    this.events.push({ kind: 'expRamp', value, endTime });
    return this;
  }

  setTargetAtTime(target: number, startTime: number, timeConstant: number): this {
    this.events.push({ kind: 'setTarget', target, startTime, timeConstant });
    return this;
  }

  cancelScheduledValues(cancelTime: number): this {
    this.events.push({ kind: 'cancel', cancelTime });
    return this;
  }
}

class MockAudioNode {
  readonly connections: MockAudioNode[] = [];
  disconnected = false;

  connect(destination: MockAudioNode): MockAudioNode {
    this.connections.push(destination);
    return destination;
  }

  disconnect(): void {
    this.disconnected = true;
    this.connections.length = 0;
  }
}

class MockGainNode extends MockAudioNode {
  readonly gain = new MockAudioParam(1);
}

class MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new MockAudioParam(350);
  readonly Q = new MockAudioParam(1);
}

class MockWaveShaperNode extends MockAudioNode {
  curve: Float32Array<ArrayBuffer> | null = null;
  oversample: OverSampleType = 'none';
}

class MockAudioBuffer {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  readonly duration: number;
  private readonly channels: Float32Array<ArrayBuffer>[];

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  getChannelData(channel: number): Float32Array<ArrayBuffer> {
    const data = this.channels[channel];
    if (!data) throw new RangeError(`Channel index ${channel} out of range`);
    return data;
  }
}

class MockConvolverNode extends MockAudioNode {
  normalize = true;
  buffer: MockAudioBuffer | null = null;
}

class MockOscillatorNode extends MockAudioNode {
  type: OscillatorType = 'sine';
  readonly frequency = new MockAudioParam(440);
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  ended = false;

  start(when = 0): void {
    this.startedAt = when;
  }

  stop(when = 0): void {
    this.stoppedAt = when;
  }

  triggerEndedIfDue(currentTime: number): void {
    if (!this.ended && this.stoppedAt !== null && this.stoppedAt <= currentTime) {
      this.ended = true;
      this.onended?.();
    }
  }
}

class MockAudioBufferSourceNode extends MockAudioNode {
  buffer: MockAudioBuffer | null = null;
  readonly playbackRate = new MockAudioParam(1);
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  startOffset = 0;
  stoppedAt: number | null = null;
  ended = false;

  start(when = 0, offset = 0): void {
    this.startedAt = when;
    this.startOffset = offset;
  }

  stop(when = 0): void {
    this.stoppedAt = when;
  }

  triggerEndedIfDue(currentTime: number): void {
    if (!this.ended && this.stoppedAt !== null && this.stoppedAt <= currentTime) {
      this.ended = true;
      this.onended?.();
    }
  }
}

class MockAudioContext {
  readonly sampleRate = 48000;
  currentTime = 0;
  readonly destination = new MockAudioNode();
  readonly gainNodes: MockGainNode[] = [];
  readonly oscillators: MockOscillatorNode[] = [];
  readonly bufferSources: MockAudioBufferSourceNode[] = [];
  readonly filters: MockBiquadFilterNode[] = [];
  readonly waveShapers: MockWaveShaperNode[] = [];
  readonly convolvers: MockConvolverNode[] = [];

  createGain(): MockGainNode {
    const node = new MockGainNode();
    this.gainNodes.push(node);
    return node;
  }

  createOscillator(): MockOscillatorNode {
    const node = new MockOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  createBiquadFilter(): MockBiquadFilterNode {
    const node = new MockBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  createBufferSource(): MockAudioBufferSourceNode {
    const node = new MockAudioBufferSourceNode();
    this.bufferSources.push(node);
    return node;
  }

  createWaveShaper(): MockWaveShaperNode {
    const node = new MockWaveShaperNode();
    this.waveShapers.push(node);
    return node;
  }

  createConvolver(): MockConvolverNode {
    const node = new MockConvolverNode();
    this.convolvers.push(node);
    return node;
  }

  createBuffer(numberOfChannels: number, length: number, sampleRate: number): MockAudioBuffer {
    return new MockAudioBuffer(numberOfChannels, length, sampleRate);
  }

  async decodeAudioData(audioData: ArrayBuffer): Promise<MockAudioBuffer> {
    const length = Math.max(256, audioData.byteLength);
    return new MockAudioBuffer(1, length, this.sampleRate);
  }

  advanceTime(deltaSec: number): void {
    this.currentTime += deltaSec;
    for (const osc of this.oscillators) osc.triggerEndedIfDue(this.currentTime);
    for (const src of this.bufferSources) src.triggerEndedIfDue(this.currentTime);
  }

  asBaseAudioContext(): BaseAudioContext {
    return this as unknown as BaseAudioContext;
  }
}

function makeFakeAudioBuffer(ctx: MockAudioContext, length = 4800): AudioBuffer {
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.sin((2 * Math.PI * 440 * i) / ctx.sampleRate) * 0.4;
  }
  return buf as unknown as AudioBuffer;
}

// ---------------------------------------------------------------------------
// 1. manifest.json loading & parsing
// ---------------------------------------------------------------------------

const REQUIRED_SLOTS: readonly AudioSlot[] = [
  'launch',
  'land',
  'merge_low',
  'merge_mid',
  'merge_high',
  'supernova',
  'bh_open',
  'bh_swallow',
  'bh_close',
  'comet',
  'pulsar_ignite',
  'pulsar_pulse',
  'core_ready',
  'core_activate',
  'core_resonance',
  'ui_click',
  'ui_best',
  'overheat',
];

describe('manifest.json loading & parsing', () => {
  it('parses public/audio/manifest.json with all 18 required slots intact', async () => {
    const manifestUrl = new URL('../../public/audio/manifest.json', import.meta.url);
    const rawJson: unknown = JSON.parse(await readUtf8FileViaNodeFs(manifestUrl));
    const parsed = parseManifest(rawJson);

    expect(AUDIO_SLOTS).toEqual(REQUIRED_SLOTS);
    expect(Object.keys(parsed.slots)).toHaveLength(18);
    expect(parsed.version).toBe(1);
    expect(parsed.basePath).toBe('audio');
    expect(parsed.fallbackMode).toBe('soft');
    expect(parsed.duckingDb).toBe(-6);

    for (const slotId of REQUIRED_SLOTS) {
      const slot = parsed.slots[slotId];
      expect(slot.id).toBe(slotId);
      expect(slot.files.length).toBeGreaterThan(0);
      expect(slot.maxPolyphony).toBeGreaterThanOrEqual(1);
      expect(slot.gain).toBeGreaterThan(0);
      expect(slot.gain).toBeLessThanOrEqual(1);
    }
    expect(parsed).toEqual(DEFAULT_MANIFEST);
  });

  it('loadManifest parses a valid HTTP 200 JSON response', async () => {
    const customPayload = {
      version: 2,
      basePath: 'audio',
      fallbackMode: 'mute',
      reverbWet: 0.25,
      duckingDb: -9,
      slots: {
        launch: { gain: 0.5, maxPolyphony: 4 },
      },
    };
    let requestedUrl = '';
    const fetchOk: typeof fetch = async (input) => {
      requestedUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      return new Response(JSON.stringify(customPayload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const manifest = await loadManifest(fetchOk, '/gravity-core/main/');
    expect(requestedUrl).toBe('/gravity-core/main/audio/manifest.json');
    expect(manifest.version).toBe(2);
    expect(manifest.fallbackMode).toBe('mute');
    expect(manifest.reverbWet).toBe(0.25);
    expect(manifest.duckingDb).toBe(-9);
    expect(manifest.slots.launch.gain).toBe(0.5);
    expect(manifest.slots.launch.maxPolyphony).toBe(4);
    expect(manifest.slots.supernova).toEqual(DEFAULT_MANIFEST.slots.supernova);
  });

  it('loadManifest falls back cleanly to DEFAULT_MANIFEST on HTTP 404 and network errors', async () => {
    const fetch404: typeof fetch = async () => new Response('Not Found', { status: 404 });
    const fetchNetworkErr: typeof fetch = async () => {
      throw new TypeError('Network failure');
    };
    const fetchInvalidJson: typeof fetch = async () => new Response('{bad json', { status: 200 });

    expect(await loadManifest(fetch404, '/')).toEqual(DEFAULT_MANIFEST);
    expect(await loadManifest(fetchNetworkErr, '/')).toEqual(DEFAULT_MANIFEST);
    expect(await loadManifest(fetchInvalidJson, '/')).toEqual(DEFAULT_MANIFEST);
  });
});

// ---------------------------------------------------------------------------
// 2. BASE_URL path resolution (resolveAudioAssetUrl)
// ---------------------------------------------------------------------------

describe('BASE_URL path resolution (resolveAudioAssetUrl)', () => {
  it('resolves root base "/" to "/audio/manifest.json"', () => {
    expect(resolveAudioAssetUrl('audio/manifest.json', '/')).toBe('/audio/manifest.json');
  });

  it('resolves GitHub Pages subpath "/gravity-core/main/" to "/gravity-core/main/audio/launch.ogg"', () => {
    expect(resolveAudioAssetUrl('audio/launch.ogg', '/gravity-core/main/')).toBe(
      '/gravity-core/main/audio/launch.ogg',
    );
  });

  it('resolves relative "./" on root pathname "/" to "./audio/launch.ogg"', () => {
    expect(resolveAudioAssetUrl('audio/launch.ogg', './', '/')).toBe('./audio/launch.ogg');
  });

  it('resolves relative "./" on dev preview pages to "../audio/launch.ogg"', () => {
    expect(resolveAudioAssetUrl('audio/launch.ogg', './', '/dev/sound.html')).toBe('../audio/launch.ogg');
    expect(resolveAudioAssetUrl('audio/launch.ogg', './', '/gravity-core/main/dev/sound.html')).toBe(
      '../audio/launch.ogg',
    );
  });
});

// ---------------------------------------------------------------------------
// 3. Pentatonic scale & pitch shift (selectMergeVoice, applyPitchJitter)
// ---------------------------------------------------------------------------

const MERGE_BAND_ANCHOR: Readonly<Record<MergeSlot, number>> = {
  merge_low: -7,
  merge_mid: 0,
  merge_high: 9,
};

describe('pentatonic scale & pitch shift', () => {
  it('keeps |semitones| <= 5 and selects a valid merge band for every tier 0..8 and chain 1..8', () => {
    const validSlots = new Set<MergeSlot>(['merge_low', 'merge_mid', 'merge_high']);
    for (let tier = 0; tier <= 8; tier++) {
      for (let chain = 1; chain <= 8; chain++) {
        const selection = selectMergeVoice(tier, chain);
        expect(validSlots.has(selection.slot)).toBe(true);
        expect(Math.abs(selection.semitones)).toBeLessThanOrEqual(MAX_SHIFT_SEMITONES);
        expect(selection.playbackRate).toBeCloseTo(semitonesToRate(selection.semitones), 10);
      }
    }
  });

  it('produces non-decreasing musical pitch across bands for ascending chain 1 -> 2 -> 3 -> 4 -> 5', () => {
    for (let tier = 0; tier <= 8; tier++) {
      let prevPitch = -Infinity;
      for (let chain = 1; chain <= 5; chain++) {
        const selection = selectMergeVoice(tier, chain);
        const absoluteSemitone = MERGE_BAND_ANCHOR[selection.slot] + selection.semitones;
        expect(absoluteSemitone).toBeGreaterThanOrEqual(prevPitch);
        prevPitch = absoluteSemitone;
      }
    }
  });

  it('applyPitchJitter(1, 0.03, rng) maps rng 0 -> 0.97, 0.5 -> 1.0, 1 -> 1.03 and stays within [0.97, 1.03]', () => {
    expect(applyPitchJitter(1, 0.03, () => 0)).toBeCloseTo(0.97, 10);
    expect(applyPitchJitter(1, 0.03, () => 0.5)).toBeCloseTo(1.0, 10);
    expect(applyPitchJitter(1, 0.03, () => 1)).toBeCloseTo(1.03, 10);

    for (let step = 0; step <= 20; step++) {
      const r = step / 20;
      const rate = applyPitchJitter(1, 0.03, () => r);
      expect(rate).toBeGreaterThanOrEqual(0.97 - 1e-12);
      expect(rate).toBeLessThanOrEqual(1.03 + 1e-12);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Polyphony limit & voice stealing
// ---------------------------------------------------------------------------

describe('polyphony limit & voice stealing', () => {
  it.each(['launch', 'land'] as const)(
    'caps active voices for "%s" at maxPolyphony (2) and fades/stops the oldest voices cleanly',
    (slot) => {
      const ctx = new MockAudioContext();
      const engine = createSampleEngine(ctx.asBaseAudioContext(), { autoPreload: false });

      // Trigger 4 times in rapid succession at t = 0
      const gainIndexBefore = ctx.gainNodes.length;
      for (let i = 0; i < 4; i++) {
        const result = engine.triggerSlot(slot, { rng: () => 0.5 });
        expect(result.played).toBe(true);
      }

      // Each fallback voice creates 2 oscillators (osc1, osc2) and 3 gain nodes (voiceGain, reverbGain, harmonicGain).
      // The first 2 voices (oldest) must have been stolen with a 12ms fade to 0 and early stop at 14ms.
      const voiceOsc1s = [ctx.oscillators[0], ctx.oscillators[2], ctx.oscillators[4], ctx.oscillators[6]];
      const voiceGains = [
        ctx.gainNodes[gainIndexBefore],
        ctx.gainNodes[gainIndexBefore + 3],
        ctx.gainNodes[gainIndexBefore + 6],
        ctx.gainNodes[gainIndexBefore + 9],
      ];

      // Oldest 2 voices were faded to 0 and scheduled to stop at ~0.014s
      for (const stolenIdx of [0, 1]) {
        const osc = voiceOsc1s[stolenIdx];
        const gain = voiceGains[stolenIdx];
        expect(osc?.stoppedAt).toBeCloseTo(0.014, 5);
        expect(
          gain?.gain.events.some((e) => e.kind === 'linearRamp' && e.value === 0 && Math.abs(e.endTime - 0.012) < 1e-6),
        ).toBe(true);
      }

      // Newest 2 voices remain scheduled for their full fallback duration (> 0.1s)
      for (const activeIdx of [2, 3]) {
        const osc = voiceOsc1s[activeIdx];
        expect(osc?.stoppedAt).toBeGreaterThan(0.1);
      }

      // Advance clock past steal fade (20ms) so stolen voices finish and unregister
      ctx.advanceTime(0.02);

      const status = engine.getSlotStatuses().find((s) => s.id === slot);
      expect(status?.maxPolyphony).toBe(2);
      expect(status?.activeVoices).toBe(2);
      expect(engine.getActiveVoiceCount()).toBe(2);

      engine.dispose();
    },
  );
});

// ---------------------------------------------------------------------------
// 5. Ducking (-6 dB fast drop, smooth recovery)
// ---------------------------------------------------------------------------

describe('ducking (-6 dB fast drop, smooth recovery)', () => {
  it('computes dbToLinear(-6) as ~0.5012', () => {
    expect(dbToLinear(-6)).toBeCloseTo(0.5012, 4);
  });

  it('duckingGainAt drops to ~0.5012 at attackSec, holds during holdSec, and recovers smoothly to 1', () => {
    const { attackSec, holdSec, releaseSec } = DEFAULT_DUCKING;
    const expectedDuck = dbToLinear(-6);

    expect(duckingGainAt(0)).toBe(1);
    expect(duckingGainAt(attackSec)).toBeCloseTo(expectedDuck, 4);
    expect(duckingGainAt(attackSec + holdSec * 0.5)).toBeCloseTo(expectedDuck, 4);
    expect(duckingGainAt(attackSec + holdSec)).toBeCloseTo(expectedDuck, 4);

    // Smooth monotonic recovery across release phase
    let prev = expectedDuck;
    for (let step = 1; step <= 10; step++) {
      const t = attackSec + holdSec + (releaseSec * step) / 10;
      const g = duckingGainAt(t);
      expect(g).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = g;
    }

    const midRelease = duckingGainAt(attackSec + holdSec + releaseSec * 0.5);
    expect(midRelease).toBeGreaterThan(expectedDuck);
    expect(midRelease).toBeLessThan(1);

    expect(duckingGainAt(attackSec + holdSec + releaseSec)).toBe(1);
    expect(duckingGainAt(attackSec + holdSec + releaseSec + 0.5)).toBe(1);
  });

  it.each(['supernova', 'core_activate'] as const)(
    'triggering "%s" returns ducked: true and schedules -6 dB ducking on the duckable bus',
    (slot) => {
      const ctx = new MockAudioContext();
      const engine = createSampleEngine(ctx.asBaseAudioContext(), { autoPreload: false });
      const duckableBus = ctx.gainNodes[0];

      // Non-ducking slot should not duck
      const launchRes = engine.triggerSlot('launch', { rng: () => 0.5 });
      expect(launchRes.ducked).toBe(false);
      expect(duckableBus.gain.events).toHaveLength(0);

      // Priority slot triggers ducking
      const result = engine.triggerSlot(slot);
      expect(result.played).toBe(true);
      expect(result.ducked).toBe(true);

      const expectedTarget = dbToLinear(-6);
      const { attackSec, holdSec, releaseSec } = DEFAULT_DUCKING;
      expect(
        duckableBus.gain.events.some(
          (e) =>
            e.kind === 'linearRamp' &&
            Math.abs(e.value - expectedTarget) < 1e-4 &&
            Math.abs(e.endTime - attackSec) < 1e-6,
        ),
      ).toBe(true);
      expect(
        duckableBus.gain.events.some(
          (e) =>
            e.kind === 'linearRamp' &&
            e.value === 1 &&
            Math.abs(e.endTime - (attackSec + holdSec + releaseSec)) < 1e-6,
        ),
      ).toBe(true);

      // Verify live ducking telemetry follows the envelope
      ctx.advanceTime(attackSec);
      expect(engine.getCurrentDuckDb()).toBeCloseTo(-6, 2);

      ctx.advanceTime(holdSec + releaseSec + 0.05);
      expect(engine.getCurrentDuckDb()).toBe(0);

      engine.dispose();
    },
  );
});

// ---------------------------------------------------------------------------
// 6. Output guard (0 clipping, peak <= 0.90)
// ---------------------------------------------------------------------------

describe('output guard (0 clipping, peak <= 0.90)', () => {
  it('outputGuardCurve keeps extreme overdrive inputs within peak < 0.85 (<= 0.90) and 0 clipped samples', () => {
    const curve = outputGuardCurve();
    const metrics = measureSound(curve, 48000);

    expect(metrics.clipped).toBe(0);
    expect(metrics.peak).toBeLessThan(0.85);
    expect(metrics.peak).toBeLessThanOrEqual(0.9);

    for (const overdrive of [-1000, -10, -2, -1, 1, 2, 10, 1000]) {
      const out = guardedSample(overdrive);
      expect(Math.abs(out)).toBeLessThanOrEqual(0.85 + Number.EPSILON);
      expect(Math.abs(out)).toBeLessThan(0.9);
    }
  });

  it('runOfflineAudit runs cleanly in Node with passed: true, totalClipped: 0, maxPeak <= 0.90', async () => {
    const report = await runOfflineAudit(DEFAULT_MANIFEST);

    expect(report.passed).toBe(true);
    expect(report.totalClipped).toBe(0);
    expect(report.stressClipped).toBe(0);
    expect(report.maxPeak).toBeLessThanOrEqual(0.9);
    expect(report.stressPeak).toBeLessThanOrEqual(0.9);
    expect(report.slots).toHaveLength(18);
    expect(report.slots.every((s) => s.passed && s.clipped === 0 && s.peak <= 0.9)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 7. Real sample vs safe fallback
// ---------------------------------------------------------------------------

describe('real sample vs safe fallback', () => {
  it('reports source: "fallback" on unplaced slots and respects mute (silent) vs soft fallback modes', () => {
    const ctx = new MockAudioContext();
    const engine = createSampleEngine(ctx.asBaseAudioContext(), { autoPreload: false });

    const initialStatuses = engine.getSlotStatuses();
    expect(initialStatuses).toHaveLength(18);
    expect(initialStatuses.every((s) => s.source === 'fallback' && s.fileName === null)).toBe(true);

    // Silent fallback mode ('mute') suppresses playback on unplaced slots
    engine.setFallbackMode('mute');
    const oscBeforeMute = ctx.oscillators.length;
    const silentRes = engine.triggerSlot('launch', { rng: () => 0.5 });
    expect(silentRes.played).toBe(false);
    expect(silentRes.source).toBe('silent');
    expect(ctx.oscillators.length).toBe(oscBeforeMute);
    expect(ctx.bufferSources.length).toBe(0);

    // Soft fallback mode plays synthesized fallback tone on unplaced slots
    engine.setFallbackMode('soft');
    const softRes = engine.triggerSlot('launch', { rng: () => 0.5 });
    expect(softRes.played).toBe(true);
    expect(softRes.source).toBe('fallback');
    expect(ctx.oscillators.length).toBeGreaterThan(oscBeforeMute);
    expect(ctx.bufferSources.length).toBe(0);

    engine.dispose();
  });

  it('uses 100% AudioBufferSourceNode (zero oscillator fallback) once a sample or custom buffer is loaded', async () => {
    const ctx = new MockAudioContext();
    const engine = createSampleEngine(ctx.asBaseAudioContext(), { autoPreload: false });

    // Load a real preloaded sample via setBufferForSlot
    engine.setBufferForSlot('launch', makeFakeAudioBuffer(ctx), 'launch.ogg');
    const sampleStatus = engine.getSlotStatuses().find((s) => s.id === 'launch');
    expect(sampleStatus?.source).toBe('sample');
    expect(sampleStatus?.fileName).toBe('launch.ogg');

    const oscBeforeSample = ctx.oscillators.length;
    const bufBeforeSample = ctx.bufferSources.length;
    const sampleRes = engine.triggerSlot('launch', { rng: () => 0.5 });
    expect(sampleRes.played).toBe(true);
    expect(sampleRes.source).toBe('sample');
    expect(ctx.bufferSources.length).toBe(bufBeforeSample + 1);
    expect(ctx.oscillators.length).toBe(oscBeforeSample);

    // Override with a custom sample via loadCustomSample
    await engine.loadCustomSample('launch', new ArrayBuffer(1024), 'my-launch.wav');
    const customStatus = engine.getSlotStatuses().find((s) => s.id === 'launch');
    expect(customStatus?.source).toBe('custom');
    expect(customStatus?.fileName).toBe('my-launch.wav');

    const oscBeforeCustom = ctx.oscillators.length;
    const bufBeforeCustom = ctx.bufferSources.length;
    const customRes = engine.triggerSlot('launch', { rng: () => 0.5 });
    expect(customRes.played).toBe(true);
    expect(customRes.source).toBe('custom');
    expect(ctx.bufferSources.length).toBe(bufBeforeCustom + 1);
    expect(ctx.oscillators.length).toBe(oscBeforeCustom);

    // Even when fallbackMode is 'mute', loaded real/custom samples still play
    engine.setFallbackMode('mute');
    const customMutedFallbackRes = engine.triggerSlot('launch', { rng: () => 0.5 });
    expect(customMutedFallbackRes.played).toBe(true);
    expect(customMutedFallbackRes.source).toBe('custom');

    engine.dispose();
  });
});
