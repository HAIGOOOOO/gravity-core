import type { Tone, ToneFilter, ToneWave } from './types';
import { AUDIO } from './tuning';
import { guardedSample } from './output-guard';

export const OFFLINE_SAMPLE_RATE = 48000;

export type ToneBatch = Readonly<{
  atSeconds: number;
  tones: readonly Tone[];
}>;

type BiquadCoeffs = {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
};

const NOISE_BASE_SEED = 0x6d2b79f5;
const NOISE_STEP_MIX = 0x9e3779b1;
/** Float32 丸め上げ（0.85 -> 0.8500000238）でも厳密に < 0.85 を保つ上限 */
const MAX_GUARDED_FLOAT32 = Math.fround(0.84999996);

function clampFilterFrequency(frequency: number, sampleRate: number): number {
  const maxFreq = Math.max(20, sampleRate * 0.45);
  if (!Number.isFinite(frequency)) return Math.min(1000, maxFreq);
  return Math.min(maxFreq, Math.max(20, frequency));
}

function clampFilterQ(q: number | undefined): number {
  if (q === undefined || !Number.isFinite(q)) return 1;
  return Math.min(20, Math.max(0.2, q));
}

function computeBiquadCoeffs(
  type: ToneFilter['type'],
  frequency: number,
  q: number,
  sampleRate: number,
  target: BiquadCoeffs,
): void {
  const omega = (2 * Math.PI * frequency) / sampleRate;
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const alpha = sinW / (2 * q);
  const a0 = 1 + alpha;

  target.a1 = (-2 * cosW) / a0;
  target.a2 = (1 - alpha) / a0;

  switch (type) {
    case 'lowpass': {
      const b0 = ((1 - cosW) * 0.5) / a0;
      target.b0 = b0;
      target.b1 = (1 - cosW) / a0;
      target.b2 = b0;
      break;
    }
    case 'highpass': {
      const b0 = ((1 + cosW) * 0.5) / a0;
      target.b0 = b0;
      target.b1 = -(1 + cosW) / a0;
      target.b2 = b0;
      break;
    }
    case 'bandpass': {
      target.b0 = alpha / a0;
      target.b1 = 0;
      target.b2 = -alpha / a0;
      break;
    }
  }
}

function sampleWave(wave: Exclude<ToneWave, 'noise'>, phase: number): number {
  switch (wave) {
    case 'sine':
      return Math.sin(2 * Math.PI * phase);
    case 'triangle':
      if (phase < 0.25) return phase * 4;
      if (phase < 0.75) return 2 - phase * 4;
      return phase * 4 - 4;
    case 'sawtooth': {
      const shifted = phase < 0.5 ? phase + 0.5 : phase - 0.5;
      return 2 * shifted - 1;
    }
    case 'square':
      return phase < 0.5 ? 1 : -1;
    case 'custom':
      return Math.sin(2 * Math.PI * phase);
  }
}

function renderSingleTone(
  mix: Float64Array,
  tone: Tone,
  batchAtSeconds: number,
  sampleRate: number,
  toneIndex: number,
): void {
  const startSeconds = Math.max(0, batchAtSeconds) + Math.max(0, Number.isFinite(tone.delay) ? tone.delay : 0);
  const duration = Math.max(Number.isFinite(tone.seconds) ? tone.seconds : 0.002, 0.002);
  const requestedAttack = Math.max(
    0.0005,
    Number.isFinite(tone.attackSeconds) ? (tone.attackSeconds ?? AUDIO.attack) : AUDIO.attack,
  );
  const attack = Math.min(requestedAttack, duration * 0.9);
  const peakGain = Number.isFinite(tone.gain) ? Math.max(0, tone.gain) : 0;
  if (peakGain <= 0) return;

  const startSample = Math.round(startSeconds * sampleRate);
  if (startSample >= mix.length) return;

  const toneSamples = Math.max(2, Math.round(duration * sampleRate));
  const endSample = Math.min(mix.length, startSample + toneSamples);
  const lastIndex = toneSamples - 1;
  const attackSamples = Math.min(lastIndex - 1, Math.max(1, Math.round(attack * sampleRate)));
  const decaySamples = Math.max(1, lastIndex - attackSamples);

  const isNoise = tone.wave === 'noise';
  const startFreq = Math.max(1, Number.isFinite(tone.frequency) ? tone.frequency : 440);
  const endFreq = tone.endFrequency !== undefined && Number.isFinite(tone.endFrequency)
    ? Math.max(1, tone.endFrequency)
    : startFreq;
  const freqRatio = endFreq / startFreq;
  const sweepPitch = !isNoise && endFreq !== startFreq;

  const filterSpec = tone.filter;
  const filterStartFreq = filterSpec ? clampFilterFrequency(filterSpec.frequency, sampleRate) : 0;
  const filterEndFreq = filterSpec && filterSpec.endFrequency !== undefined
    ? clampFilterFrequency(filterSpec.endFrequency, sampleRate)
    : filterStartFreq;
  const filterQ = filterSpec ? clampFilterQ(filterSpec.q) : 1;
  const filterFreqRatio = filterSpec ? filterEndFreq / filterStartFreq : 1;
  const sweepFilter = filterSpec !== undefined && filterEndFreq !== filterStartFreq;

  const coeffs: BiquadCoeffs = { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  if (filterSpec) {
    computeBiquadCoeffs(filterSpec.type, filterStartFreq, filterQ, sampleRate, coeffs);
  }
  let z1 = 0;
  let z2 = 0;

  let phase = 0;
  let rngState = ((NOISE_BASE_SEED ^ Math.imul(toneIndex + 1, NOISE_STEP_MIX)) >>> 0) || 1;
  const useExpDecay = peakGain > AUDIO.floor;
  const floorRatio = useExpDecay ? AUDIO.floor / peakGain : 0;
  const expScale = useExpDecay ? 1 / (1 - floorRatio) : 0;

  for (let sampleOffset = startSample; sampleOffset < endSample; sampleOffset++) {
    const i = sampleOffset - startSample;
    const progress = lastIndex > 0 ? i / lastIndex : 1;

    let raw: number;
    if (isNoise) {
      rngState ^= rngState << 13;
      rngState ^= rngState >>> 17;
      rngState ^= rngState << 5;
      raw = ((rngState >>> 0) / 0x80000000) - 1;
    } else {
      raw = sampleWave(tone.wave as Exclude<ToneWave, 'noise'>, phase);
      const freq = sweepPitch ? startFreq * Math.pow(freqRatio, progress) : startFreq;
      phase += freq / sampleRate;
      if (phase >= 1) phase -= Math.floor(phase);
    }

    let shaped = raw;
    if (filterSpec) {
      if (sweepFilter) {
        const currentFilterFreq = clampFilterFrequency(
          filterStartFreq * Math.pow(filterFreqRatio, progress),
          sampleRate,
        );
        computeBiquadCoeffs(filterSpec.type, currentFilterFreq, filterQ, sampleRate, coeffs);
      }
      const filtered = coeffs.b0 * raw + z1;
      z1 = coeffs.b1 * raw - coeffs.a1 * filtered + z2;
      z2 = coeffs.b2 * raw - coeffs.a2 * filtered;
      shaped = filtered;
    }

    let env: number;
    if (i === 0 || i === lastIndex) {
      env = 0;
    } else if (i < attackSamples) {
      env = peakGain * (i / attackSamples);
    } else {
      const decayProgress = Math.min(1, (i - attackSamples) / decaySamples);
      if (useExpDecay) {
        const expVal = peakGain * Math.pow(floorRatio, decayProgress);
        env = Math.max(0, (expVal - AUDIO.floor) * expScale);
      } else {
        env = peakGain * (1 - decayProgress);
      }
    }

    mix[sampleOffset] += shaped * env;
  }
}

export function renderToneBatchesOffline(
  batches: readonly ToneBatch[],
  sampleRate = OFFLINE_SAMPLE_RATE,
  seconds?: number,
  masterGain = AUDIO.master,
): Float32Array<ArrayBuffer> {
  const safeRate = Math.max(1, Math.round(Number.isFinite(sampleRate) ? sampleRate : OFFLINE_SAMPLE_RATE));
  let totalSeconds: number;
  if (seconds !== undefined && Number.isFinite(seconds)) {
    totalSeconds = Math.max(0, seconds);
  } else {
    let maxEnd = 0;
    for (const batch of batches) {
      const base = Math.max(0, Number.isFinite(batch.atSeconds) ? batch.atSeconds : 0);
      for (const tone of batch.tones) {
        const delay = Math.max(0, Number.isFinite(tone.delay) ? tone.delay : 0);
        const dur = Math.max(0, Number.isFinite(tone.seconds) ? tone.seconds : 0);
        maxEnd = Math.max(maxEnd, base + delay + dur);
      }
    }
    totalSeconds = maxEnd;
  }

  const totalSamples = Math.ceil(totalSeconds * safeRate);
  if (totalSamples <= 0) return new Float32Array(0);

  const mix = new Float64Array(totalSamples);
  let toneOrder = 0;
  for (const batch of batches) {
    const atSeconds = Number.isFinite(batch.atSeconds) ? Math.max(0, batch.atSeconds) : 0;
    for (const tone of batch.tones) {
      renderSingleTone(mix, tone, atSeconds, safeRate, toneOrder++);
    }
  }

  const output = new Float32Array(totalSamples);
  const gain = Number.isFinite(masterGain) ? Math.max(0, masterGain) : 0;
  for (let i = 0; i < totalSamples; i++) {
    const guarded = guardedSample(mix[i] * gain);
    output[i] = Math.max(-MAX_GUARDED_FLOAT32, Math.min(MAX_GUARDED_FLOAT32, guarded));
  }
  return output;
}

export function renderTonesOffline(
  tones: readonly Tone[],
  sampleRate = OFFLINE_SAMPLE_RATE,
  seconds?: number,
  masterGain = AUDIO.master,
): Float32Array<ArrayBuffer> {
  return renderToneBatchesOffline([{ atSeconds: 0, tones }], sampleRate, seconds, masterGain);
}
