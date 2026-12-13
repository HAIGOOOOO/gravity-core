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
  it('後から旧キーで見つかった行を日時の位置へ入れ、表示と保持の番号をそろえる', () => {
    const stored = [row('a', '2026-01-01', 10), row('b', '2026-01-02'), row('c', '2026-01-03', 20)];
    const next = appendRunOrder(stored, []).sort(compareRunOrder);
    expect(next.map(run => run.id)).toEqual(['a', 'b', 'c']);
    expect(next.map(run => run.savedOrder)).toEqual([1, 2, 3]);
    expect(appendRunOrder(next, []).sort(compareRunOrder)).toEqual(next);
    expect(stored[1]?.savedOrder).toBeUndefined();
  });
  it('時計が戻った番号付きの相対順は保ち、旧行は最後の日時の足場へ入れる', () => {
    const next = appendRunOrder([row('a', '2026-01-03', 1), row('rollback', '2026-01-01', 2), row('legacy', '2026-01-02')], []);
    expect(next.sort(compareRunOrder).map(run => run.id)).toEqual(['a', 'rollback', 'legacy']);
  });
  it('同時刻の旧行はidで位置を決め、同じidの正の記録と再試行の位置を保つ', () => {
    const next = appendRunOrder([row('b', '2026-01-01'), row('a', '2026-01-01', 9), row('c', '2026-01-01')], []);
    expect(next.sort(compareRunOrder).map(run => run.id)).toEqual(['a', 'b', 'c']);
    expect(appendRunOrder(next, [row('b', '1970-01-01')]).find(run => run.id === 'b')?.savedOrder).toBe(2);
  });
  it('旧キーに同じidがあっても、後から渡された正の日時と順番を使う', () => {
    const next = appendRunOrder([row('same', '2030-01-01'), row('old', '2020-01-01', 1),
      row('same', '2026-01-01', 2), row('legacy', '2021-01-01')], []).sort(compareRunOrder);
    expect(next.map(run => run.id)).toEqual(['old', 'legacy', 'same']);
    expect(next.at(-1)?.detail.playedAt).toBe('2026-01-01');
  });
  it('全件に番号があって最大整数に達した時も、順番を保って新規を残す', () => {
    const source = [row('a', '2026-01-01', Number.MAX_SAFE_INTEGER), row('b', '2026-01-02', Number.MAX_SAFE_INTEGER - 1)];
    const next = appendRunOrder(source, [row('c', '1970-01-01')]).sort(compareRunOrder);
    expect(next.map(run => run.id)).toEqual(['b', 'a', 'c']);
    expect(next.map(run => run.savedOrder)).toEqual([1, 2, 3]);
    expect(source[0]?.savedOrder).toBe(Number.MAX_SAFE_INTEGER);
  });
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
    expect(next.map(run => run.id)).toEqual(['a', 'b', 'c']);
    expect(next.map(run => run.savedOrder)).toEqual([1, 2, 3]);
    expect(stored[0]?.savedOrder).toBe(Number.MAX_SAFE_INTEGER);
  });
});
