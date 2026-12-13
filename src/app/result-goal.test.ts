import { describe, expect, it } from 'vitest';
import type { RunRecord } from '../contracts/app';
import { resultGoal } from './result-goal';

function run(over: Partial<RunRecord>): RunRecord {
  return {
    id: 'x', name: '', score: 1000, bestTier: 3, maxChain: 2, seconds: 60, launches: 40, merges: 20,
    supernovas: 0, seed: 1, playedAt: '2026-12-05T00:00:00.000Z', gameVersion: 't', ...over,
  };
}

describe('結果画面の次の目標', () => {
  it('初めてのプレイは差を出さず、届いた次の Tier を狙う', () => {
    expect(resultGoal(run({ bestTier: 4 }), 0, [])).toEqual({ previousBest: null, bestDelta: null, next: { kind: 'tier', tier: 5 } });
  });
  it('ベストに届かなかった時は足りない分が負で出る', () => {
    const g = resultGoal(run({ score: 7000 }), 10000, [run({ score: 10000 })]);
    expect(g.previousBest).toBe(10000);
    expect(g.bestDelta).toBe(-3000);
  });
  it('更新した時は越えた分が正で出る', () => {
    expect(resultGoal(run({ score: 12500 }), 10000, []).bestDelta).toBe(2500);
  });
  it('ベストと同じ点なら差は 0', () => {
    expect(resultGoal(run({ score: 10000 }), 10000, []).bestDelta).toBe(0);
  });
  it('前に届いた Tier は越えた物として、その 1 つ上を狙う', () => {
    expect(resultGoal(run({ bestTier: 3 }), 5000, [run({ bestTier: 6 })]).next).toEqual({ kind: 'tier', tier: 7 });
  });
  it('最上位に届いて超新星がまだなら超新星', () => {
    expect(resultGoal(run({ bestTier: 8 }), 5000, []).next).toEqual({ kind: 'supernova' });
  });
  it('超新星も済んでいれば連鎖の記録を 1 つ上げる', () => {
    const g = resultGoal(run({ bestTier: 8, maxChain: 4 }), 5000, [run({ bestTier: 8, supernovas: 1, maxChain: 6 })]);
    expect(g.next).toEqual({ kind: 'chain', chain: 7 });
  });
});
