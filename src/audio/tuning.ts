import { AUDIO_MASTER_GAIN, AUDIO_MAX_VOICES, LAND_SOUND_MAX, LAND_SOUND_WINDOW_SECONDS } from '../game/constants';

// 同時数・着地の間隔・全体倍率は constants.ts の値を使う。小さな山で鳴らし、重なっても耳に刺さらないようにする。
export const AUDIO = {
  maxVoices: AUDIO_MAX_VOICES, landWindow: LAND_SOUND_WINDOW_SECONDS, landCount: LAND_SOUND_MAX,
  attack: 0.005, floor: 0.0001, master: AUDIO_MASTER_GAIN, smoothing: 0.015,
  novaSilence: 0.15, criticalHz: 70, criticalSeconds: 0.12, criticalInterval: 1000,
};

/** 宇宙調ペンタトニック音階（半音オフセット：sus4 寄りの透明な響き） */
export const CHAIN_PENTATONIC_SEMITONES = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21, 24] as const;

const PENTATONIC_PER_OCTAVE = 5;
const REDUCED_MOTION_GAIN_SCALE = 0.6;

export function masterVolume(volume: number): number {
  return (Number.isFinite(volume) ? Math.min(100, Math.max(0, volume)) : 0) / 100 * AUDIO.master;
}

export function mergeFrequency(tier: number): number {
  return 523 * 2 ** (-tier / 6);
}

export function mergeDuration(tier: number): number { return 0.2 + 0.05 * tier; }

export function chainFrequency(tier: number, chain: number): number {
  return mergeFrequency(tier) * 2 * 2 ** (Math.max(0, chain - 1) / 6);
}

/** 連鎖段数に応じて宇宙調ペンタトニック音階に沿って厳密に単調上昇する周波数（Hz）を返す */
export function chainScaleFrequency(tier: number, chain: number): number {
  const step = Math.max(0, Math.floor(chain) - 1);
  const semitones = step < CHAIN_PENTATONIC_SEMITONES.length
    ? CHAIN_PENTATONIC_SEMITONES[step]
    : CHAIN_PENTATONIC_SEMITONES[step % PENTATONIC_PER_OCTAVE] + Math.floor(step / PENTATONIC_PER_OCTAVE) * 12;
  const base = mergeFrequency(tier) * 1.5;
  return base * 2 ** (semitones / 12);
}

/** 動きを減らす設定時に装飾・余韻ゲインを控えめに抑える */
export function reducedGain(gain: number, reducedMotion?: boolean): number {
  return reducedMotion ? gain * REDUCED_MOTION_GAIN_SCALE : gain;
}

export function createRateGate(limit: number, seconds: number) {
  const accepted = new Float64Array(limit).fill(-Infinity);
  let cursor = 0;
  return {
    accept(now: number): boolean {
      if (now - accepted[cursor] < seconds) return false;
      accepted[cursor] = now;
      cursor = (cursor + 1) % limit;
      return true;
    },
    reset(): void { accepted.fill(-Infinity); cursor = 0; },
  };
}
