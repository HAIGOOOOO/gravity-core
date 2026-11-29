import type { SavedRunEntry } from './runs';

/** 日付は表示用。新しい保存の保持順は、時計と独立した番号で決める。 */
export function compareRunOrder(a: SavedRunEntry, b: SavedRunEntry): number {
  if (a.savedOrder !== undefined || b.savedOrder !== undefined) {
    if (a.savedOrder === undefined) return -1;
    if (b.savedOrder === undefined) return 1;
    if (a.savedOrder !== b.savedOrder) return a.savedOrder - b.savedOrder;
  }
  return Date.parse(a.detail.playedAt) - Date.parse(b.detail.playedAt) || a.id.localeCompare(b.id);
}

/** 確定済みの保存を基準に、未確定の追加だけへ順番を割り当てる。 */
export function appendRunOrder(stored: readonly SavedRunEntry[], pending: readonly SavedRunEntry[]): SavedRunEntry[] {
  let rows = new Map(stored.map(run => [run.id, run]));
  let latest = [...rows.values()].reduce((max, run) => Math.max(max, run.savedOrder ?? 0), 0);
  for (const run of pending) {
    let order = rows.get(run.id)?.savedOrder;
    if (order === undefined) {
      if (latest === Number.MAX_SAFE_INTEGER) {
        // 外から読んだ極端な番号でも、新しい1件の番号を壊さない。
        rows = new Map([...rows.values()].sort(compareRunOrder).map((row, index) =>
          [row.id, { ...row, savedOrder: index + 1 }]));
        latest = rows.size;
      }
      order = ++latest;
    }
    rows.set(run.id, { ...run, savedOrder: order });
  }
  return [...rows.values()];
}
