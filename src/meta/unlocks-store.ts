import type { GameSnapshot } from '../contracts/game';
import type { CodexStore } from './codex';
import type { MetaStorage } from './storage';
import { unlockContextFrom, UNLOCKS, type UnlockContext } from './unlocks';

// 最後の投数条件を越えたら、過去のプレイIDを持つ必要はない。
export const UNLOCK_LIMIT = Math.max(...UNLOCKS.map(({ condition }) =>
  condition.kind === 'launches' ? condition.target : 0));
const KEYS = { game: 'gravity-core:readings:v1', demo: 'gravity-core:demo:readings:v1' };
type Ledger = { version: 1; generation: number; full: boolean; runs: [string, number][]; found: string[] };
type Update = { id: string; count: number; found: readonly string[] };
export type UnlockSaveStatus = 'saved' | 'read' | 'write' | 'locked' | 'invalid' | 'future' | 'reset';
export type UnlockLock = (name: string, action: () => void) => Promise<void>;
type Options = { scope?: keyof typeof KEYS; storage?: MetaStorage | null; lock?: UnlockLock | null };
type Source = Pick<CodexStore, 'isFound'>;
type Snapshot = { stats: Pick<GameSnapshot['stats'], 'launches'> };

const empty = (generation = 0): Ledger => ({ version: 1, generation, full: false, runs: [], found: [] });
const idOK = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
const total = (data: Ledger) => data.full ? UNLOCK_LIMIT : data.runs.reduce((sum, [, n]) => sum + n, 0);
const known = new Set(UNLOCKS.flatMap(({ condition }) => condition.kind === 'codex' ? [condition.id] : []));

// 読めない場合と空の場合を区別し、未知の保存を空のデータで上書きしない。
function read(storage: MetaStorage | null, key: string): Ledger | UnlockSaveStatus {
  if (!storage) return 'read';
  let raw: string | null;
  try { raw = storage.getItem(key); } catch { return 'read'; }
  if (raw === null) return empty();
  try {
    const data: Ledger = JSON.parse(raw);
    if (typeof data?.version === 'number' && data.version > 1) return 'future';
    if (data?.version !== 1 || !Number.isSafeInteger(data.generation) || data.generation < 0
      || typeof data.full !== 'boolean' || !Array.isArray(data.runs) || !Array.isArray(data.found)
      || data.runs.length >= UNLOCK_LIMIT || (data.full && data.runs.length > 0)
      || data.found.length > known.size || data.found.some(id => !known.has(id))
      || new Set(data.found).size !== data.found.length) return 'invalid';
    const seen = new Set<string>();
    for (const row of data.runs) {
      if (!Array.isArray(row) || row.length !== 2 || !idOK(row[0]) || seen.has(row[0])
        || !Number.isSafeInteger(row[1]) || row[1] < 1 || row[1] >= UNLOCK_LIMIT) return 'invalid';
      seen.add(row[0]);
    }
    return !data.full && total(data) >= UNLOCK_LIMIT ? 'invalid' : data;
  } catch { return 'invalid'; }
}

function apply(data: Ledger, update: Update): boolean {
  let changed = false;
  for (const id of update.found) {
    if (!data.found.includes(id)) { data.found.push(id); changed = true; }
  }
  if (data.full || update.count === 0) return changed;
  const row = data.runs.find(([id]) => id === update.id);
  if (row && row[1] >= update.count) return changed;
  if (row) row[1] = update.count;
  else data.runs.push([update.id, update.count]);
  if (total(data) >= UNLOCK_LIMIT) { data.full = true; data.runs = []; }
  return true;
}

function browserStorage(): MetaStorage | null {
  try { return window.localStorage; } catch { return null; }
}
function browserLock(): UnlockLock | null {
  try {
    const locks = navigator.locks;
    return locks ? (name, action) => locks.request(name, action) : null;
  } catch { return null; }
}

/** 本体は既存の図鑑を参照する。見本だけ、通常の図鑑を汚さずに4条件を同じ鍵に残す。 */
export function createUnlockStore(options: Options = {}) {
  const { scope = 'game', storage = browserStorage(), lock = browserLock() } = options;
  const key = KEYS[scope];
  const first = read(storage, key);
  let status: UnlockSaveStatus = typeof first === 'string' ? first : lock ? 'saved' : 'locked';
  let data = typeof first === 'string' ? empty() : first;
  let queue = Promise.resolve();
  let epoch = 0;
  const context = (codex?: Source): UnlockContext =>
    unlockContextFrom({ completedLaunches: total(data), foundIds: data.found, codex });

  function enqueue(input?: Update | 'reset'): Promise<void> {
    queue = queue.then(async () => {
      // 別タブでの初期化を知った古い接続は、再作成されるまで書かない。
      if (status === 'reset') return;
      const change = (): boolean => {
        if (input === 'reset') {
          if (data.generation === Number.MAX_SAFE_INTEGER) { status = 'invalid'; return false; }
          data = empty(data.generation + 1);
          return true;
        }
        return input ? apply(data, input) : false;
      };
      if (status !== 'saved' || !lock) { change(); return; }
      try {
        await lock(key, () => {
          const latest = read(storage, key);
          if (typeof latest === 'string') { status = latest; change(); return; }
          const stale = latest.generation !== data.generation;
          data = latest;
          if (stale) { status = 'reset'; return; }
          if (!change()) return;
          try { storage!.setItem(key, JSON.stringify(data)); } catch { status = 'write'; }
        });
      } catch {
        status = 'locked';
        change();
      }
    });
    return queue;
  }

  return {
    key, context, status: (): UnlockSaveStatus => status,
    refresh: () => enqueue(),
    reset() {
      // 自分で初期化した場合も、前のプレイの遅れた通知を無効にする。
      epoch++;
      return enqueue('reset');
    },
    connect(id: string, codex?: Source) {
      const started = epoch;
      return (snapshot: Snapshot): Promise<void> => {
        const count = snapshot.stats.launches;
        if (started !== epoch || !idOK(id) || !Number.isSafeInteger(count) || count < 0) return queue;
        // 非同期処理の前に値を写す。結果の再送も進行中と同じ入口を通す。
        const found = scope === 'demo' && codex ? [...known].filter(key => codex.isFound(key)) : [];
        return enqueue({ id, count: Math.min(count, UNLOCK_LIMIT), found });
      };
    },
  };
}
