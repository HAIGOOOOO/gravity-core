import { dailySeed, dayNumberOf, type DailyRecord } from './daily';
import { dailyLedger, validId, type DailyAccess } from './daily-ledger';
import { parseReplay, rulesVersion, serializeReplay, type ReplayRecord } from '../replay/record';
import type { MetaStorage } from './storage';

export const DEMO_LEDGER = 'gravity-core:demo:daily:v2';
export const DEMO_REPLAY = 'gravity-core:demo:daily:replay:';
export const RECENT_RESULTS = 8; // 今日と、毎日遊んだ場合の先週の同じ曜日まで
export const REPLAY_BUDGET = 256 * 1024; // キーと値の合計。UTF-16 のコード単位

type Port = MetaStorage & { keys(): string[]; removeItem(key: string): void };
type ReplayRead = { state: 'ready'; record: ReplayRecord; raw: string }
  | { state: 'missing' | 'invalid' | 'rules' | 'read' };

const fields = new Set(['format', 'rulesVersion', 'seed', 'inputs', 'endTick', 'finalScore', 'finalBodyCount',
  'initialHash', 'finalHash', 'phase', 'stats', 'createdAt', 'recordId']);

function decode(raw: string, id: string) {
  const record = parseReplay(raw);
  if (!record || Object.keys(record).some(key => !fields.has(key)) || record.phase !== 'over' || record.setup) return null;
  // 旧見本ではキーだけにIDがあった。新版では内容にも記して取り違えを拒む。
  if ('recordId' in record && record.recordId !== id) return null;
  return record;
}

const statsFields = new Set(['launches', 'merges', 'supernovas', 'maxChain']);

function canDiscard(record: ReplayRecord, id: string, raw: string) {
  if (!('recordId' in record) && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return false;
  // 読み取れる形式より削除対象を狭める。統計は圧縮せずそのまま出力されるため別に点検。
  if (Object.keys(record.stats).some(key => !statsFields.has(key))) return false;
  // 見本が書いた圧縮形式に完全に戻る物だけ。未圧縮の入力や失われる拡張情報は残す。
  return serializeReplay(record) === raw;
}

function matches(record: ReplayRecord, result: DailyRecord) {
  return record.seed === dailySeed(result.dateKey) && record.finalScore === result.score;
}

export function demoReplays(port: Port, lock?: DailyAccess['lock']) {
  const ledger = dailyLedger(port, { demo: true, lock }, dayNumberOf);

  function read(entry: DailyRecord): ReplayRead {
    if (!validId(entry.recordId)) return { state: 'missing' };
    try {
      const raw = port.getItem(DEMO_REPLAY + entry.recordId);
      if (raw === null) return { state: 'missing' };
      const record = decode(raw, entry.recordId);
      if (!record || !matches(record, entry)) return { state: 'invalid' };
      if (record.rulesVersion !== rulesVersion()) return { state: 'rules' };
      return { state: 'ready', record, raw };
    } catch { return { state: 'read' }; }
  }

  // 本番の開始・完了と同じロックで最新の台帳を読み、見本の再生だけを整理する。
  // 読めないキーが1つでもあれば、削除を始めない。未完了の旧タブの書き込みも残す。
  function update(entry?: DailyRecord, text?: string): boolean {
    ledger.refresh();
    if (ledger.status() !== 'ready' || port.getItem(DEMO_LEDGER) === null) return false;
    const { official, started } = ledger.value();
    const dates = Object.keys(official).sort().reverse();
    const recent = new Set(dates.slice(0, RECENT_RESULTS));
    const pending = new Set(Object.values(started).map(item => item.recordId));
    const byId = new Map(dates.map(dateKey => [official[dateKey].recordId, { ...official[dateKey], dateKey }]));
    const target = entry && byId.get(entry.recordId);
    if (entry && (!validId(entry.recordId) || !target || target.dateKey !== entry.dateKey
      || target.score !== entry.score || target.playedAtMs !== entry.playedAtMs)) return false;

    let used = 0, held = 0;
    const expired = new Map<string, string>();
    const keyToSave = entry && DEMO_REPLAY + entry.recordId;
    const oldValue = keyToSave ? port.getItem(keyToSave) : null;
    if (entry && (!text || !recent.has(entry.dateKey) || (oldValue !== null && oldValue !== text))) return false;
    for (const key of port.keys()) {
      if (!key.startsWith(DEMO_REPLAY)) continue;
      const id = key.slice(DEMO_REPLAY.length);
      if (!validId(id)) continue;
      const raw = port.getItem(key);
      if (raw === null) continue;
      const result = byId.get(id);
      const record = decode(raw, id);
      if (result && record && matches(record, result)) held++;
      if (!pending.has(id) && record && (!result || (!recent.has(result.dateKey) && matches(record, result)))
        && canDiscard(record, id, raw)) {
        expired.set(key, raw);
      } else used += key.length + raw.length;
    }
    // 容量拒否で以前の再生まで失わないよう、新しい書き込みの確認を先に済ませる。
    if (keyToSave && text && oldValue === null) {
      // 削除拒否のまま翌日以降も際限なく追加しない。
      if (held > RECENT_RESULTS || used + keyToSave.length + text.length > REPLAY_BUDGET || port.getItem(keyToSave) !== null) return false;
      port.setItem(keyToSave, text);
      if (port.getItem(keyToSave) !== text) return false;
    }
    for (const [key, raw] of expired) {
      if (port.getItem(key) !== raw) return false;
      port.removeItem(key);
      if (port.getItem(key) !== null) return false;
    }
    return true;
  }

  function save(entry: DailyRecord, record: ReplayRecord) {
    const result = { ...entry };
    return ledger.exclusive(() => {
      if (!validId(result.recordId) || !matches(record, result) || record.rulesVersion !== rulesVersion()) return false;
      const tagged = { ...record, recordId: result.recordId };
      const text = serializeReplay(tagged);
      if (!decode(text, result.recordId)) return false;
      return update(result, text);
    }, false);
  }

  return { read, save, tidy: () => ledger.exclusive(() => update(), false) };
}
