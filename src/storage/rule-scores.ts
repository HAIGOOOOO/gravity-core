import { parseReplay, rulesVersion } from '../replay/record';
import { compareRunOrder } from './run-order';
import type { SavedRunEntry } from './runs';

/** 再生を外しても残せる、小さい版情報だけを扱う。大きい不正値を複製しない。 */
export function readRulesVersion(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 100 ? value : null;
}

/** storeが照合済みの版を使う。旧形式/独自の読取口だけ再生から補う。不明を現行と推測しない。 */
export function runRulesVersion(entry: SavedRunEntry): string | null {
  return readRulesVersion(entry.rulesVersion)
    ?? (entry.replay ? readRulesVersion(parseReplay(entry.replay)?.rulesVersion) : null);
}

/** 同点なら保存順が新しい1件。入力や一覧の順番は変更しない。 */
export function bestRunsByRules(entries: readonly SavedRunEntry[]): ReadonlyMap<string, SavedRunEntry> {
  const best = new Map<string, SavedRunEntry>();
  for (const entry of entries) {
    const version = runRulesVersion(entry);
    if (version === null) continue;
    const previous = best.get(version);
    if (!previous || entry.detail.score > previous.detail.score
      || (entry.detail.score === previous.detail.score && compareRunOrder(entry, previous) > 0)) best.set(version, entry);
  }
  return best;
}

/** 結果へ渡す前の記録から呼ぶ。過去のルール/版不明の点は混ぜない。0点の記録も返す。 */
export function bestRunForRules(entries: readonly SavedRunEntry[], version = rulesVersion()): SavedRunEntry | null {
  return bestRunsByRules(entries).get(version) ?? null;
}

/** 次の目標に使う記録も、得点と同じルールへそろえる。 */
export function runsForRules(entries: readonly SavedRunEntry[], version = rulesVersion()): SavedRunEntry[] {
  return entries.filter(entry => runRulesVersion(entry) === version);
}
