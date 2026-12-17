import { TIER_COLOR } from '../game/constants';

export const DEFAULT_MONO_FONT = 'ui-monospace, "Cascadia Mono", "Consolas", monospace';

export function readTheme(canvas: HTMLCanvasElement) {
  const style = getComputedStyle(canvas);
  return {
    bg: style.getPropertyValue('--bg').trim() || '#05060a',
    text: style.getPropertyValue('--text').trim() || TIER_COLOR[8],
    chain: style.getPropertyValue('--chain').trim() || TIER_COLOR[3],
    danger: style.getPropertyValue('--danger').trim() || TIER_COLOR[4],
    cool: style.getPropertyValue('--cool').trim() || TIER_COLOR[0],
    font: style.getPropertyValue('--font').trim() || style.fontFamily,
    monoFont: style.getPropertyValue('--font-mono').trim() || DEFAULT_MONO_FONT,
  };
}

// 既存テストのテーマ定義との互換性を保つため monoFont は省略可能にする
export type EffectTheme = Omit<ReturnType<typeof readTheme>, 'monoFont'> & {
  monoFont?: string;
};
