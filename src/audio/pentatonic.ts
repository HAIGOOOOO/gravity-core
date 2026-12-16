// 合体サウンド用のペンタトニック音階マッピングおよびピッチジッター計算

export type MergeSlot = 'merge_low' | 'merge_mid' | 'merge_high';

export type MergePitchSelection = Readonly<{
  slot: MergeSlot;
  semitones: number;
  playbackRate: number;
  scaleDegree: number;
}>;

// Cメジャーペンタトニック（2オクターブ分）の半音オフセット表
export const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21] as const;

// 電子的な音質劣化（チップマンク化）を防ぐための最大ピッチシフト幅（半音）
export const MAX_SHIFT_SEMITONES = 5;

const BAND_ANCHORS: ReadonlyArray<Readonly<{ slot: MergeSlot; anchor: number }>> = [
  { slot: 'merge_low', anchor: -7 },
  { slot: 'merge_mid', anchor: 0 },
  { slot: 'merge_high', anchor: 9 },
];

const OCTAVE_DEGREES = 5;
const MIN_PLAYBACK_RATE = 0.25;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// 任意のペンタトニック度数（負数含む）を基準音からの半音数に変換する
function degreeToSemitone(degree: number): number {
  if (degree >= 0 && degree < PENTATONIC_SEMITONES.length) {
    return PENTATONIC_SEMITONES[degree];
  }
  const octave = Math.floor(degree / OCTAVE_DEGREES);
  const index = ((degree % OCTAVE_DEGREES) + OCTAVE_DEGREES) % OCTAVE_DEGREES;
  return octave * 12 + PENTATONIC_SEMITONES[index];
}

// 半音差を Web Audio の playbackRate 倍率へ変換する
export function semitonesToRate(semitones: number): number {
  const safeSemitones = Number.isFinite(semitones) ? semitones : 0;
  return 2 ** (safeSemitones / 12);
}

// ティア（質量感）とチェイン数（上昇メロディ）から最適な合体帯域とピッチシフトを選定する
export function selectMergeVoice(tier: number, chain = 1): MergePitchSelection {
  const safeTier = clamp(Math.floor(Number.isFinite(tier) ? tier : 0), 0, 8);
  const safeChain = Math.max(1, Math.floor(Number.isFinite(chain) ? chain : 1));

  // 高ティアほど低い開始音域（重量感）を取り、チェインが進むごとに1音ずつペンタトニックを上昇する
  const baseDegree = -Math.floor(safeTier / 2);
  const scaleDegree = baseDegree + (safeChain - 1);
  const targetSemitone = degreeToSemitone(scaleDegree);

  // 目標半音に最も近いアンカー帯域を選択し、シフト幅を [-5, +5] 半音に収める
  let bestBand = BAND_ANCHORS[1];
  let bestDistance = Math.abs(targetSemitone - bestBand.anchor);
  for (const candidate of BAND_ANCHORS) {
    const distance = Math.abs(targetSemitone - candidate.anchor);
    if (distance < bestDistance) {
      bestBand = candidate;
      bestDistance = distance;
    }
  }

  const semitones = clamp(targetSemitone - bestBand.anchor, -MAX_SHIFT_SEMITONES, MAX_SHIFT_SEMITONES);
  return {
    slot: bestBand.slot,
    semitones,
    playbackRate: semitonesToRate(semitones),
    scaleDegree,
  };
}

// 再生レートに自然な微小ピッチ揺らぎ（ジッター）を加える
export function applyPitchJitter(baseRate: number, jitterRatio: number, rng?: () => number): number {
  const safeBase = Number.isFinite(baseRate) && baseRate > 0 ? baseRate : 1;
  const safeJitter = Number.isFinite(jitterRatio) ? clamp(jitterRatio, 0, 0.5) : 0;
  const rawRandom = rng ? rng() : Math.random();
  const clampedRandom = Number.isFinite(rawRandom) ? clamp(rawRandom, 0, 1) : 0.5;
  const jittered = safeBase * (1 + (clampedRandom * 2 - 1) * safeJitter);
  return Math.max(MIN_PLAYBACK_RATE, Number.isFinite(jittered) ? jittered : safeBase);
}
