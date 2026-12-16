import { outputGuardCurve } from './output-guard';
import { AUDIO } from './tuning';

/** ダッキング（一時的な音量抑え込み）の動作パラメータ。 */
export type DuckingParams = Readonly<{
  amountDb: number;
  attackSec: number;
  holdSec: number;
  releaseSec: number;
}>;

/** 超新星・コアパルスなど主役音を際立たせる標準ダッキング設定。 */
export const DEFAULT_DUCKING: DuckingParams = {
  amountDb: -6,
  attackSec: 0.025,
  holdSec: 0.35,
  releaseSec: 0.85,
};

/** マスターバス生成オプション。 */
export type MasterBusOptions = Readonly<{
  reverbWet?: number;
  enableAnalyser?: boolean;
}>;

/** マスターバスと空間・ダッキング制御の公開インタフェース。 */
export type MasterBus = Readonly<{
  duckableBus: GainNode;
  priorityBus: GainNode;
  reverbSendBus: GainNode;
  masterGain: GainNode;
  reverbWetGain: GainNode;
  analyser: AnalyserNode | null;
  setVolume(gain: number): void;
  setReverbWet(wet: number): void;
  triggerDuck(params?: DuckingParams): void;
  currentDuckDb(): number;
  dispose(): void;
}>;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** 決定論的な擬似乱数生成器（Mulberry32）。オフライン検証でも同一波形を再現する。 */
function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** dB 値を線形ゲイン倍率へ変換する。 */
export function dbToLinear(db: number): number {
  return 10 ** (db / 20);
}

/** ダッキング開始からの経過秒数に応じた線形ゲイン（0〜1）を返す純粋関数。 */
export function duckingGainAt(
  elapsedSec: number,
  params: DuckingParams = DEFAULT_DUCKING,
): number {
  if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) return 1;
  const target = clamp(dbToLinear(params.amountDb), AUDIO.floor, 1);
  const attack = Math.max(0, params.attackSec);
  const hold = Math.max(0, params.holdSec);
  const release = Math.max(0, params.releaseSec);

  if (attack > 0 && elapsedSec < attack) {
    return 1 + (target - 1) * (elapsedSec / attack);
  }
  if (elapsedSec <= attack + hold) {
    return target;
  }
  const releaseElapsed = elapsedSec - attack - hold;
  if (release > 0 && releaseElapsed < release) {
    const t = releaseElapsed / release;
    const eased = t * t * (3 - 2 * t);
    return target + (1 - target) * eased;
  }
  return 1;
}

/**
 * 透明感のあるステレオ空間リバーブ用の決定論的インパルス応答を生成する。
 * 15ms の滑らかな立上りで金属的な初期反射を避け、1次ローパスで高域を穏やかに減衰させる。
 */
export function generateImpulseSamples(
  sampleRate: number,
  durationSec = 1.1,
  decay = 3.2,
): readonly [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const rate = Math.max(1, Math.round(sampleRate));
  const safeDuration = Math.max(0.05, durationSec);
  const length = Math.max(1, Math.round(rate * safeDuration));
  const fadeInSamples = Math.max(1, Math.round(rate * 0.015));

  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const randL = createPrng(0x51a7c3d1);
  const randR = createPrng(0xa3c59e2b);

  const alphaL = 0.28;
  const alphaR = 0.25;
  let lpL = 0;
  let lpR = 0;
  let peak = 0;

  for (let i = 0; i < length; i++) {
    const progress = i / length;
    const fadeIn = i < fadeInSamples
      ? 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeInSamples)
      : 1;
    const envelope = fadeIn * Math.exp(-decay * progress) * (1 - progress);

    const whiteL = randL() * 2 - 1;
    const whiteR = randR() * 2 - 1;
    lpL += alphaL * (whiteL - lpL);
    lpR += alphaR * (whiteR - lpR);

    const sampleL = lpL * envelope;
    const sampleR = lpR * envelope;
    left[i] = sampleL;
    right[i] = sampleR;
    peak = Math.max(peak, Math.abs(sampleL), Math.abs(sampleR));
  }

  if (peak > 0) {
    const scale = 0.8 / peak;
    for (let i = 0; i < length; i++) {
      left[i] *= scale;
      right[i] *= scale;
    }
  }

  return [left, right] as const;
}

/** 決定論的ステレオ IR を組み込んだ ConvolverNode を生成する。 */
export function createReverbNode(
  context: BaseAudioContext,
  durationSec = 1.1,
  decay = 3.2,
): ConvolverNode {
  const [left, right] = generateImpulseSamples(context.sampleRate, durationSec, decay);
  const buffer = context.createBuffer(2, left.length, context.sampleRate);
  buffer.getChannelData(0).set(left);
  buffer.getChannelData(1).set(right);

  const convolver = context.createConvolver();
  convolver.normalize = true;
  convolver.buffer = buffer;
  return convolver;
}

function safeDisconnect(node: AudioNode | null): void {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    /* 既に切断済み */
  }
}

/**
 * ダッキング対応ドライ系統・優先系統・空間リバーブ系統・出力ガードをまとめた
 * マスターバスを構築する。
 */
export function createMasterBus(
  context: BaseAudioContext,
  options: MasterBusOptions = {},
): MasterBus {
  const duckableBus = context.createGain();
  const dryBus = context.createGain();
  const priorityBus = context.createGain();
  const reverbSendBus = context.createGain();
  const reverb = createReverbNode(context);
  const reverbWetGain = context.createGain();
  const masterGain = context.createGain();
  const guard = context.createWaveShaper();

  guard.curve = outputGuardCurve();
  guard.oversample = 'none';

  duckableBus.gain.value = 1;
  dryBus.gain.value = 1;
  priorityBus.gain.value = 1;
  reverbSendBus.gain.value = 1;
  reverbWetGain.gain.value = clamp(options.reverbWet ?? 0.18, 0, 1);
  masterGain.gain.value = AUDIO.master;

  let analyser: AnalyserNode | null = null;
  if (options.enableAnalyser && typeof context.createAnalyser === 'function') {
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.72;
  }

  // ルーティング接続: duckable -> dry -> master, priority -> master, reverbSend -> reverb -> wet -> master
  duckableBus.connect(dryBus);
  dryBus.connect(masterGain);
  priorityBus.connect(masterGain);
  reverbSendBus.connect(reverb);
  reverb.connect(reverbWetGain);
  reverbWetGain.connect(masterGain);
  masterGain.connect(guard);

  if (analyser) {
    guard.connect(analyser);
    analyser.connect(context.destination);
  } else {
    guard.connect(context.destination);
  }

  let volumeInitialized = false;
  let lastDuckStart = -Infinity;
  let duckUntil = -Infinity;
  let activeDuckParams: DuckingParams = DEFAULT_DUCKING;

  function setVolume(gain: number): void {
    const clamped = clamp(gain, 0, 1);
    const now = context.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    if (!volumeInitialized) {
      masterGain.gain.setValueAtTime(clamped, now);
    } else {
      masterGain.gain.setTargetAtTime(clamped, now, AUDIO.smoothing);
    }
    volumeInitialized = true;
  }

  function setReverbWet(wet: number): void {
    const clamped = clamp(wet, 0, 1);
    const now = context.currentTime;
    reverbWetGain.gain.cancelScheduledValues(now);
    if (now === 0) {
      reverbWetGain.gain.setValueAtTime(clamped, now);
    } else {
      reverbWetGain.gain.setTargetAtTime(clamped, now, AUDIO.smoothing);
    }
  }

  function triggerDuck(params: DuckingParams = DEFAULT_DUCKING): void {
    const now = context.currentTime;
    const target = clamp(dbToLinear(params.amountDb), AUDIO.floor, 1);
    const attack = Math.max(0.001, params.attackSec);
    const hold = Math.max(0, params.holdSec);
    const release = Math.max(0.001, params.releaseSec);

    const currentGain = now < duckUntil
      ? duckingGainAt(now - lastDuckStart, activeDuckParams)
      : 1;

    duckableBus.gain.cancelScheduledValues(now);
    duckableBus.gain.setValueAtTime(currentGain, now);
    duckableBus.gain.linearRampToValueAtTime(target, now + attack);
    duckableBus.gain.setValueAtTime(target, now + attack + hold);
    duckableBus.gain.linearRampToValueAtTime(1, now + attack + hold + release);

    lastDuckStart = now;
    duckUntil = now + attack + hold + release;
    activeDuckParams = params;
  }

  function currentDuckDb(): number {
    const now = context.currentTime;
    if (now >= duckUntil || !Number.isFinite(lastDuckStart)) return 0;
    const gain = duckingGainAt(now - lastDuckStart, activeDuckParams);
    if (gain >= 0.9999) return 0;
    return 20 * Math.log10(Math.max(1e-6, gain));
  }

  function dispose(): void {
    safeDisconnect(duckableBus);
    safeDisconnect(dryBus);
    safeDisconnect(priorityBus);
    safeDisconnect(reverbSendBus);
    safeDisconnect(reverb);
    safeDisconnect(reverbWetGain);
    safeDisconnect(masterGain);
    safeDisconnect(guard);
    safeDisconnect(analyser);
  }

  return {
    duckableBus,
    priorityBus,
    reverbSendBus,
    masterGain,
    reverbWetGain,
    analyser,
    setVolume,
    setReverbWet,
    triggerDuck,
    currentDuckDb,
    dispose,
  };
}
