import { describe, expect, it } from 'vitest';
import { TICK_HZ } from '../game/constants';
import type { ReplayHighlight } from '../replay';
import { groupReplayHighlights } from './replay-highlight-groups';

describe('見どころを表示秒ごとにまとめる', () => {
  const chain: ReplayHighlight = { kind: 'maxChain', tick: 5 * TICK_HZ, value: 4 };
  const tier: ReplayHighlight = { kind: 'bestTier', tick: 6 * TICK_HZ - 1, value: 5 };
  const ending: ReplayHighlight = { kind: 'beforeGameOver', tick: 5 * TICK_HZ, value: 2000 };
  it('同じ秒の異なる出来事を失わず1行にする', () => {
    expect(groupReplayHighlights([chain, tier])).toEqual([{ tick: chain.tick, highlights: [chain, tier] }]);
  });
  it('秒の境界を越えた出来事は別の行にする', () => {
    const next = { ...tier, tick: 6 * TICK_HZ };
    expect(groupReplayHighlights([chain, next])).toHaveLength(2);
  });
  it('履歴では終了前の重複入口だけ除き、同じ秒の他の出来事を残す', () => {
    expect(groupReplayHighlights([chain, ending, tier], true)).toEqual([{ tick: chain.tick, highlights: [chain, tier] }]);
  });
  it('見本では終了前の出来事も残す', () => {
    expect(groupReplayHighlights([ending])[0]?.highlights).toEqual([ending]);
  });
  it('入力の配列や出来事を書き換えず、時間順にまとめる', () => {
    const source = Object.freeze([tier, chain]);
    const result = groupReplayHighlights(source);
    expect(source).toEqual([tier, chain]);
    expect(result[0]?.tick).toBe(chain.tick);
    expect(result[0]?.highlights[0]).toBe(chain);
  });
  it('空と終了前だけの履歴は空の一覧にする', () => {
    expect(groupReplayHighlights([])).toEqual([]);
    expect(groupReplayHighlights([ending], true)).toEqual([]);
  });
  it('同じ表示秒の通常の見どころと特殊作用を、両方残して1行へまとめる', () => {
    const special: ReplayHighlight = { kind: 'blackHole', tick: chain.tick + 100, value: 1 };
    expect(groupReplayHighlights([special, chain], true)).toEqual([{ tick: chain.tick, highlights: [chain, special] }]);
  });
});
