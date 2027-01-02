/**
 * マスター出力のソフトクリッパー・ブリックウォール安全段・音量正規化ユーティリティ。
 * 発振器は一切使わず、実録音サンプルが大量に重なっても真のピーク -1 dBTP 以下（音割れゼロ）を保つ。
 */

/** ソフトクリッパー用 WaveShaper カーブ（-0.80〜+0.80 ≈ -1.94 dBFS へ滑らかに丸める）。 */
export function makeOutputGuardCurve(samples = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = 1.75;
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = (Math.tanh(k * x) / norm) * 0.80;
  }
  return curve;
}

/**
 * 最終段ブリックウォール安全カーブ（4x オーバーサンプリング WaveShaper 用）。
 * コンプレッサー後の瞬間的な突き抜けでも ±0.835（約 -1.56 dBFS）を超えず、
 * インターサンプルを含めた真のピークを余裕を持って -1.0 dBTP 以下に抑え込む。
 */
export function makeBrickwallCurve(samples = 1024, ceiling = 0.835): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const c = Math.max(0.5, Math.min(0.89, ceiling));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    if (Math.abs(x) <= c * 0.92) {
      curve[i] = x;
    } else {
      const sign = x < 0 ? -1 : 1;
      const excess = (Math.abs(x) - c * 0.92) / (1 - c * 0.92);
      curve[i] = sign * (c * 0.92 + Math.tanh(excess * 1.8) * (c * 0.08));
    }
  }
  return curve;
}

/**
 * 0〜1（または 0〜100 入力）を安全に 0〜1 のリニア係数へ正規化する。
 * 音楽的な聴感のため、0〜1 を緩やかなカーブ（x^1.35）でスケールする。
 */
export function normalizeVolumeInput(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const unit = value > 1 ? Math.min(1, value / 100) : Math.min(1, value);
  return unit;
}

export function volumeToGain(unit: number): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(unit) ? unit : 0));
  if (clamped <= 0) return 0;
  return clamped ** 1.35;
}

/** 半音差を playbackRate へ変換する（範囲を安全に制限）。 */
export function semitonesToRate(semitones: number, minSt = -6, maxSt = 14): number {
  const s = Math.max(minSt, Math.min(maxSt, Number.isFinite(semitones) ? semitones : 0));
  return 2 ** (s / 12);
}

/** C メジャー・ペンタトニックの上昇半音テーブル（0 から最大 14 半音付近まで）。 */
const PENTA_SEMITONES = [0, 2, 4, 7, 9, 12, 14] as const;

export function pentatonicStepSemitones(stepIndex: number): number {
  const idx = Math.max(0, Math.floor(Number.isFinite(stepIndex) ? stepIndex : 0));
  if (idx < PENTA_SEMITONES.length) return PENTA_SEMITONES[idx]!;
  return PENTA_SEMITONES[PENTA_SEMITONES.length - 1]!;
}
