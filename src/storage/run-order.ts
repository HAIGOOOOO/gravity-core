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

/** 番号のある行の相対順を守り、後から拾った旧行を日時の位置へ入れる。 */
function restoreStoredOrder(rows: Map<string, SavedRunEntry>, beforeAppend: boolean): Map<string, SavedRunEntry> {
  const values = [...rows.values()], legacy = values.filter(run => run.savedOrder === undefined);
  if (legacy.length === 0) return rows;
  const numbered = values.filter(run => run.savedOrder !== undefined).sort(compareRunOrder);
  // 読むだけの旧行には仮の番号を付けない。新規を足す時は先に旧行の順番を確定する。
  if (numbered.length === 0) return beforeAppend
    ? new Map(legacy.sort(compareRunOrder).map((run, index) => [run.id, { ...run, savedOrder: index + 1 }])) : rows;
  const stamp = (run: SavedRunEntry) => { const time = Date.parse(run.detail.playedAt); return Number.isFinite(time) ? time : -Infinity; };
  const anchors = numbered.map((run, index) => ({ time: stamp(run), id: run.id, index }))
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  const last: number[] = [];
  anchors.forEach((anchor, index) => { last.push(Math.max(anchor.index, last[index - 1] ?? -1)); });
  const slots: SavedRunEntry[][] = Array.from({ length: numbered.length + 1 }, () => []);
  for (const run of legacy.sort(compareRunOrder)) {
    const time = stamp(run);
    let low = 0, high = anchors.length;
    // 時計が戻った番号付きの並びも壊さず、最後の日時の足場の後へ置く。
    while (low < high) {
      const mid = Math.floor((low + high) / 2), anchor = anchors[mid];
      if (anchor.time < time || (anchor.time === time && anchor.id.localeCompare(run.id) <= 0)) low = mid + 1;
      else high = mid;
    }
    slots[(low ? last[low - 1] : -1) + 1].push(run);
  }
  const ordered = [...slots[0]];
  numbered.forEach((run, index) => { ordered.push(run, ...slots[index + 1]); });
  return new Map(ordered.map((run, index) => [run.id, { ...run, savedOrder: index + 1 }]));
}

/** 既読の旧行を移し替えた後、未確定の追加を末尾へ割り当てる。 */
export function appendRunOrder(stored: readonly SavedRunEntry[], pending: readonly SavedRunEntry[]): SavedRunEntry[] {
  let rows = restoreStoredOrder(new Map(stored.map(run => [run.id, run])), pending.length > 0);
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
