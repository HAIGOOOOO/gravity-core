import { asObject, type MetaStorage } from './storage';

export type DailyStatus = 'ready' | 'memory' | 'read' | 'write' | 'invalid' | 'future' | 'locked' | 'identity';
export type DailyAccess = {
  demo?: boolean;
  lock?: Pick<LockManager, 'request'> | null;
};
type Start = { reservationId: string; startedAtMs: number; recordId?: string };
type Done = { score: number; playedAtMs: number; recordId?: string };
type Ledger = { started: Record<string, Start>; official: Record<string, Done> };
type DayNumber = (day: string) => number | null;

export function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id);
}

function decode(raw: string, dayNumber: DayNumber, version: 1 | 2): Ledger | 'invalid' | 'future' {
  let data;
  try { data = asObject(JSON.parse(raw)); } catch { return 'invalid'; }
  if (typeof data.version === 'number' && data.version > version) return 'future';
  if (data.version !== version) return 'invalid';
  const starts = data.version === 1 ? {} : data.started;
  if ((data.version === 1 && data.started !== undefined)
    || asObject(data.official) !== data.official || asObject(starts) !== starts) return 'invalid';
  const ids = new Set<string>(), tokens = new Set<string>();
  const done = asObject(data.official);
  for (const [date, item] of Object.entries(done)) {
    const { score, playedAtMs, recordId } = asObject(item);
    if (dayNumber(date) === null || typeof score !== 'number' || !Number.isInteger(score)
      || score < 0 || !Number.isFinite(playedAtMs)) return 'invalid';
    if (recordId !== undefined) {
      if (version === 1) return 'invalid';
      if (!validId(recordId) || ids.has(recordId)) return 'invalid';
      ids.add(recordId);
    }
  }
  for (const [date, item] of Object.entries(asObject(starts))) {
    const { reservationId, startedAtMs, recordId } = asObject(item);
    if (!validId(reservationId) || tokens.has(reservationId) || done[date]
      || typeof startedAtMs !== 'number' || !Number.isSafeInteger(startedAtMs)
      || dayNumber(date) !== Math.floor((startedAtMs + 32_400_000) / 86_400_000)) return 'invalid';
    tokens.add(reservationId);
    if (recordId !== undefined) {
      if (!validId(recordId) || ids.has(recordId)) return 'invalid';
      ids.add(recordId);
    }
  }
  return { official: done, started: starts } as Ledger;
}

function trim(entries: Record<string, unknown>): void {
  for (const date of Object.keys(entries).sort().slice(0, -1100)) delete entries[date];
}

export function dailyLedger(storage: MetaStorage | null, options: DailyAccess, dayNumber: DayNumber) {
  // 旧版の読み書きが新しい予約を消さないよう、v1 は読み出しにだけ使う。
  const key = options.demo ? 'gravity-core:demo:daily:v2' : 'gravity-core:daily:v2';
  let data: Ledger = { official: {}, started: {} };
  let status: DailyStatus = 'memory';
  let memoryOnly = false;

  function refresh(): void {
    if (memoryOnly || !storage) return;
    let raw, legacy;
    try {
      raw = storage.getItem(key);
      legacy = options.demo ? null : storage.getItem('gravity-core:daily:v1');
    } catch { status = 'read'; return; }
    const next: Ledger | 'future' | 'invalid' = raw === null
      ? { official: {}, started: {} } : decode(raw, dayNumber, 2);
    if (typeof next === 'string') { status = next; return; }
    if (legacy !== null) {
      const old = decode(legacy, dayNumber, 1);
      if (typeof old === 'string') { status = old; return; }
      // 移行後に旧タブで完了した別の日も取り込む。同日の新版の予約・結果を優先。
      for (const [date, result] of Object.entries(old.official)) {
        if (!next.started[date] && !next.official[date]) next.official[date] = result;
      }
      if (raw !== null) trim(next.official);
    }
    data = next;
    status = 'ready';
  }

  function commit(next: Ledger, strict: boolean): boolean {
    if (next.started !== data.started) trim(next.started);
    next.official = { ...next.official };
    trim(next.official);
    if (storage && status === 'ready' && !memoryOnly) {
      const raw = JSON.stringify({ version: 2, ...next });
      try {
        storage.setItem(key, raw);
        if (storage.getItem(key) === raw) { data = next; return true; }
      } catch { /* 確認不能な書き込みも成功扱いしない */ }
      status = 'write';
    }
    if (strict) return false;
    // 旧 API のメモリ動作はこの実例だけ。後から永続層へ混ぜない。
    memoryOnly = true;
    data = next;
    return true;
  }

  async function exclusive<T>(fn: () => T, fallback: T): Promise<T> {
    try {
      const locks = options.lock === undefined ? globalThis.navigator?.locks : options.lock;
      if (locks) return await locks.request(key, fn);
    } catch { /* 排他を確保できない場合は同期版に落とさない */ }
    status = 'locked';
    return fallback;
  }

  refresh();
  function token(): string | null {
    try {
      const id = crypto.randomUUID();
      if (validId(id)) return id;
    } catch { /* 非対応・利用拒否 */ }
    status = 'identity';
    return null;
  }
  return { value: () => data, status: () => status, refresh, commit, exclusive, token };
}
