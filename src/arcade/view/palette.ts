import type { Tier } from '../types';

export const BOARD_SIZE = 960;
export const HALF_BOARD = BOARD_SIZE / 2;
export const CORE_RADIUS = 44;
export const LIMIT_RADIUS = 320;
export const LAUNCH_RADIUS = 425;
export const AIM_MIN_RADIUS = 54;
export const DPR_CAP = 2;
export const TAU = Math.PI * 2;

/** 盤面・UI 共通色（宇宙の黒・意味で結んだ 3 色） */
export const ARCADE_COLORS = {
  bg: '#05060a',
  panel: '#0b0e16',
  ink: '#eeede8',
  sub: '#a6a59d',
  dim: '#6c6b65',
  dust: '#c8d4f0',
  /** 増やす系 */
  grow: '#ffb84d',
  growSoft: 'rgba(255, 184, 77, 0.16)',
  /** 減らす系 */
  reduce: '#42d8ff',
  reduceSoft: 'rgba(66, 216, 255, 0.16)',
  /** 進化（金） */
  evolve: '#ffe052',
  evolveSoft: 'rgba(255, 224, 82, 0.22)',
  /** 危険・限界・暴走 */
  danger: '#ff4238',
  warn: '#ff9638',
  cool: '#58b4ff',
  /** 限界リング（平常 / 超過） */
  limitCalm: 'rgba(255, 138, 92, 0.62)',
  limitHot: '#ff4238',
  /** 射出リング */
  launchRing: 'rgba(200, 214, 240, 0.24)',
} as const;

/**
 * Tier 0〜8 の天体色。
 * 小さい 5 段（Tier 0〜4）を色相と内部模様の両方で一目で識別できるように分離し、
 * 大きい 4 段（Tier 5〜8）は高温恒星＋外輪本数（1〜3 本）＋周回粒で差別化する。
 */
export const TIER_COLORS: readonly string[] = [
  '#ff4a3d', // 0: 朱赤
  '#ffd83b', // 1: 鮮黄
  '#36e68a', // 2: 翠緑
  '#38d0ff', // 3: 空水色
  '#ff6eb8', // 4: 鮮桃紅
  '#ff9638', // 5: 橙金
  '#f2f6ff', // 6: 白銀巨星（外輪 1）
  '#8ac4ff', // 7: 青白巨星（外輪 2 + 周回粒）
  '#fff4aa', // 8: 恒星級（外輪 3 + 白熱コロナ）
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
  if (heat >= 20) return ARCADE_COLORS.evolve;
  return ARCADE_COLORS.cool;
}
