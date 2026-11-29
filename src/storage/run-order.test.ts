import { describe, expect, it } from 'vitest';
import { appendRunOrder, compareRunOrder } from './run-order';
import type { SavedRunEntry } from './runs';

// 並びの計算だけに必要な形。保存値の検証はRunStoreの試験で行う。
const row = (id: string, playedAt: string, savedOrder?: number): SavedRunEntry => ({
  id, record: null, replay: null, sample: false,
  detail: { id, playedAt, gameVersion: 'test', seed: 1, score: 0, bestTier: 0,
    maxChain: 0, seconds: 0, launches: 0, merges: 0, supernovas: 0, lands: null,
    maxImpactSpeed: null, overLimitSeconds: null, overLimitEntries: null, maxSingleScore: null,
    scorePerLaunch: 0, mergesByTier: null },
  ...(savedOrder === undefined ? {} : { savedOrder }),
});
describe('時計から独立した保持順', () => {
  it('旧履歴は元の日付順、新しい追加は過去の日付でも最後にする', () => {
    const legacy = [row('b', '2026-02-01'), row('a', '2026-01-01')].sort(compareRunOrder);
    expect(legacy.map(run => run.id)).toEqual(['a', 'b']);
    const next = appendRunOrder(legacy, [row('rollback', '1970-01-01')]).sort(compareRunOrder);
    expect(next.map(run => run.id)).toEqual(['a', 'b', 'rollback']);
    expect(next.at(-1)?.detail.playedAt).toBe('1970-01-01');
  });
  it('未確定の記録は確定済みの最大番号の後へ割り当て、同じidの再試行は位置を保つ', () => {
    const next = appendRunOrder([row('db', '2026-01-01', 1000)], [row('pending', '1970-01-01', 1)]);
    expect(next.at(-1)?.savedOrder).toBe(1001);
    expect(appendRunOrder(next, [row('pending', '1970-01-01', 1)]).at(-1)?.savedOrder).toBe(1001);
  });
  it('安全な整数の上限を読んでも全件を順序のまま振り直し、新しい追加を残す', () => {
    const stored = [row('a', '2026-01-01', Number.MAX_SAFE_INTEGER), row('b', '2026-01-02')];
    const next = appendRunOrder(stored, [row('c', '1970-01-01')]).sort(compareRunOrder);
    expect(next.map(run => run.id)).toEqual(['b', 'a', 'c']);
    expect(next.map(run => run.savedOrder)).toEqual([1, 2, 3]);
    expect(stored[0]?.savedOrder).toBe(Number.MAX_SAFE_INTEGER);
  });
});
