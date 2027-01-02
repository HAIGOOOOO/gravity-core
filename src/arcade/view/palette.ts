import type { Tier } from '../types';

export const BOARD_SIZE = 960;
export const HALF_BOARD = BOARD_SIZE / 2;
export const CORE_RADIUS = 44;
export const LIMIT_RADIUS = 320;
export const LAUNCH_RADIUS = 425;
export const AIM_MIN_RADIUS = 54;
export const DPR_CAP = 2;
export const TAU = Math.PI * 2;

/**
 * 画面の色。宇宙の黒の上で、色は 3 つの意味だけに使う。
 * 点とごほうび = 金 / 熱と危険 = 赤 / 減らす力（重力・大技）= 青白い光
 */
export const ARCADE_COLORS = {
  bg: '#04050a',
  ink: '#f1ede2',
  sub: '#a9a699',
  gold: '#ffc531',
  danger: '#ff3a1e',
  warn: '#ff8a2b',
  grow: '#ffb13d',
  reduce: '#7fd6ff',
  evolve: '#ffc531',
  cool: '#7fb4ff',
} as const;

/** Tier 0〜8 の天体色（画面の文字・2D の控え用）。小さい 5 段は色相だけで見分けられる */
export const TIER_COLORS: readonly string[] = [
  '#f0412a', // 0 溶けた岩
  '#ffd23a', // 1 硫黄の月
  '#3ddc74', // 2 緑の星
  '#2fa4ff', // 3 氷の海
  '#ff6ba8', // 4 桃色のガスの星
  '#ff9440', // 5 輪のある大きな縞の星
  '#b06bff', // 6 紫の恒星
  '#4fe8e4', // 7 青緑の巨星
  '#ffe08a', // 8 金の巨星
] as const;

/** 光として使う時の色（HDR の線形値） */
export const TIER_LIGHT: readonly (readonly [number, number, number])[] = [
  [2.0, 0.34, 0.12],
  [1.9, 1.25, 0.16],
  [0.28, 1.7, 0.52],
  [0.16, 0.86, 2.1],
  [1.9, 0.42, 1.0],
  [2.1, 0.86, 0.2],
  [1.25, 0.42, 2.5],
  [0.3, 1.9, 2.1],
  [2.9, 1.8, 0.6],
] as const;

/** 砕けた時の岩の色 */
export const TIER_ROCK: readonly (readonly [number, number, number])[] = [
  [0.62, 0.14, 0.09],
  [0.92, 0.72, 0.2],
  [0.16, 0.66, 0.32],
  [0.2, 0.55, 0.95],
  [0.92, 0.42, 0.66],
  [0.95, 0.52, 0.2],
  [0.62, 0.3, 1.2],
  [0.25, 1.0, 1.1],
  [1.7, 1.2, 0.5],
] as const;

export const TIER_RADII: readonly number[] = [14, 19, 25, 32, 41, 52, 66, 82, 100] as const;

export const TIER_NAMES: readonly string[] = [
  '小粒子',
  '隕石',
  '小惑星',
  '衛星',
  '小型惑星',
  '惑星',
  '巨大惑星',
  '恒星前駆体',
  '恒星級天体',
] as const;

export const RAINBOW_COLORS = [
  '#ff4d4d',
  '#ffa63b',
  '#ffe64d',
  '#45ec8a',
  '#3fd4ff',
  '#6ea4ff',
  '#ff6ec7',
] as const;

export const RAINBOW_LIGHT: readonly (readonly [number, number, number])[] = [
  [2.4, 0.3, 0.25],
  [2.4, 0.95, 0.15],
  [2.2, 1.7, 0.2],
  [0.3, 2.0, 0.6],
  [0.2, 1.3, 2.4],
  [0.6, 0.8, 2.6],
  [2.2, 0.45, 1.5],
] as const;

export function tierColor(tier: Tier): string {
  return TIER_COLORS[tier] ?? TIER_COLORS[0]!;
}

export function tierRadius(tier: Tier): number {
  return TIER_RADII[tier] ?? TIER_RADII[0]!;
}

/** 熱量 0〜100 に応じた核の色 */
export function heatColor(heat: number): string {
  if (heat >= 75) return ARCADE_COLORS.danger;
  if (heat >= 45) return ARCADE_COLORS.warn;
  if (heat >= 20) return ARCADE_COLORS.gold;
  return ARCADE_COLORS.cool;
}

/** 大きな点を一目で読める形にする（1,227,400 → 122万） */
export function shortPoints(points: number): string {
  const p = Math.max(0, Math.round(points));
  if (p >= 100_000_000) return `${(p / 100_000_000).toFixed(1)}億`;
  if (p >= 1_000_000) return `${Math.round(p / 10_000).toLocaleString('en-US')}万`;
  if (p >= 10_000) return `${(Math.round(p / 1000) / 10).toFixed(1).replace(/\.0$/, '')}万`;
  return p.toLocaleString('en-US');
}
