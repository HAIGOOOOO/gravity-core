// 履歴・詳しい統計・再生の共通保存。共有文字列は再生から作り、重複して持たない。
import type { RunRecord } from '../contracts/app';
import type { GameSnapshot } from '../contracts/game';
import { TICK_HZ } from '../game/constants';
import { parseReplay, serializeReplay, snapshotHash, type ReplayRecord } from '../replay/record';
import { encodeReplayShare } from '../share/verify';
import { detailFromRecord, migrateStatsArchive, readRunDetail } from './archive';
import { readRecord } from './data';
import { STATS_KEY } from './history';
import { browserStorageAccess, SAVE_KEY, type StoragePort } from './save';
import { MAX_STATS_RUNS, type StoredRunDetail } from './stats';
import { createRunDatabase, isRunDatabaseOpenError, type RunDatabaseSnapshot } from './run-database';
import { createRunJournal, type RunJournalItem } from './run-journal';
import { withRunJournalLock } from './run-journal-lock';
import { appendRunOrder, compareRunOrder } from './run-order';
import { readRulesVersion } from './rule-scores';

export const RUN_ARCHIVE_KEY = 'gravity-core:runs:v1';
export const RUN_ARCHIVE_BACKUP_KEY = 'gravity-core:runs:backup';
export const RUN_ARCHIVE_CORRUPT_KEY = 'gravity-core:runs:corrupt';
export const RUN_LEGACY_EXCLUSIONS_KEY = 'gravity-core:runs:legacy-excluded:v1';
export const RUN_LEGACY_EXCLUSIONS_CORRUPT_KEY = 'gravity-core:runs:legacy-excluded:corrupt';
export const MAX_SAVED_REPLAYS = 100;
// UTF-16なら約3MB。旧保存などと併存するので、保存拒否も呼出元へ返す。
export const MAX_RUN_ARCHIVE_CHARS = 1_500_000;
const MAX_READ_CHARS = 4_000_000;
const VERSION = 1;

export type SavedRunEntry = Readonly<{
  id: string;
  /** 旧統計だけが残っている時は、名前を推測しない。 */
  record: RunRecord | null;
  detail: StoredRunDetail;
  /** serializeReplayの可逆圧縮。古い履歴には再生が無い場合がある。 */
  replay: string | null;
  /** 再生の容量制限で版まで失わない。無い旧記録は版不明として残す。 */
  rulesVersion?: string;
  /** 再生だけを外した理由。履歴と統計は残る。 */
  replayOmitted?: 'capacity' | 'unavailable';
  sample: boolean;
  /** 保持用の追加順。旧形式には無い。playedAtは実際に受け取った日時を保つ。 */
  savedOrder?: number;
}>;
export type RunArchive = Readonly<{ version: 1; runs: SavedRunEntry[]; excludedLegacyIds?: readonly string[] }>;
export type RunBundle = Readonly<{
  record: RunRecord; detail: StoredRunDetail; replay: ReplayRecord; final: GameSnapshot; sample?: boolean;
}>;
export type RunStoreStatus = 'ready' | 'recovered' | 'future' | 'unreadable' | 'unsaved';
export type RunStoreOptions = Readonly<{
  databaseName?: string;
  /** 独自の保存口を使う時は、その口のキーだけを列挙・削除する。 */
  localKeys?: () => readonly string[];
  removeLocalKey?: (key: string) => void;
}>;
export type SaveRunResult = { ok: true; persisted: boolean; replayOmitted?: 'capacity' | 'unavailable' }
  | { ok: false; reason: 'invalid' | 'mismatch' | 'tooLarge' };
export interface RunStore {
  /** 履歴を表示するたびに待つ。別タブの確定済み保存も読み直す。addも内部で待つ。 */
  ready(): Promise<void>;
  load(): RunArchive;
  get(id: string): SavedRunEntry | null;
  replay(id: string): ReplayRecord | null;
  share(id: string): string;
  status(): RunStoreStatus;
  add(bundle: RunBundle): Promise<SaveRunResult>;
}

// 同一実行元の試験用StoragePortでも書込順を保つ。
let writeQueue: Promise<unknown> = Promise.resolve();

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const empty = (): RunArchive => ({ version: VERSION, runs: [] });
const bounded = (v: { id: string; playedAt: string; gameVersion: string }): boolean =>
  v.id.length <= 256 && v.playedAt.length <= 64 && v.gameVersion.length <= 100;
const close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
function matchesDetail(record: RunRecord, detail: StoredRunDetail): boolean {
  return record.id === detail.id && record.seed === detail.seed && record.score === detail.score
    && close(record.seconds, detail.seconds) && record.playedAt === detail.playedAt
    && record.gameVersion === detail.gameVersion && record.bestTier === detail.bestTier
    && record.launches === detail.launches && record.merges === detail.merges
    && record.supernovas === detail.supernovas && record.maxChain === detail.maxChain;
}
function matchesReplay(detail: StoredRunDetail, replay: ReplayRecord): boolean {
  return detail.seed === replay.seed && detail.score === replay.finalScore
    && close(detail.seconds, replay.endTick / TICK_HZ)
    && detail.launches === replay.stats.launches && detail.merges === replay.stats.merges
    && detail.supernovas === replay.stats.supernovas && detail.maxChain === replay.stats.maxChain;
}
function readEntry(value: unknown): SavedRunEntry | null {
  if (!object(value)) return null;
  const detail = readRunDetail(value.detail);
  if (!detail || !bounded(detail) || value.id !== detail.id) return null;
  const record = value.record === null ? null : readRecord(value.record);
  if (value.record !== null && (!record || !bounded(record) || !matchesDetail(record, detail))) return null;
  // 壊れた再生だけを外し、元の履歴と不明項目は残す。
  const replay = typeof value.replay === 'string' ? parseReplay(value.replay) : null;
  const matchingReplay = replay && matchesReplay(detail, replay) ? replay : null;
  // 再生が残る時は照合済みの再生を正とし、食い違う補助情報で現行に見せない。
  const version = readRulesVersion(matchingReplay ? matchingReplay.rulesVersion : value.rulesVersion);
  return { id: detail.id, record, detail,
    replay: matchingReplay ? value.replay as string : null,
    ...(version !== null ? { rulesVersion: version } : {}),
    sample: value.sample === true,
    ...(typeof value.savedOrder === 'number' && Number.isSafeInteger(value.savedOrder) && value.savedOrder > 0
      ? { savedOrder: value.savedOrder } : {}),
    ...(!replay && (value.replayOmitted === 'capacity' || value.replayOmitted === 'unavailable')
      ? { replayOmitted: value.replayOmitted } : {}) };
}

function normalize(values: readonly SavedRunEntry[], excludedLegacyIds: readonly string[] = []): RunArchive {
  // 件数と再生を減らす前に同じ順へそろえ、新しく拾った旧行を先に外さない。
  const runs = appendRunOrder(values, []).sort(compareRunOrder).slice(-MAX_STATS_RUNS);
  const result = runs.map(run => ({ ...run, replay: null as string | null }));
  // JSON全体を再生1件ごとに作り直さず、追加する文字列の正確な差分で予算を測る。
  const extra = excludedLegacyIds.length ? { excludedLegacyIds } : {};
  let chars = JSON.stringify({ version: VERSION, runs: result, ...extra }).length;
  let count = 0;
  for (let i = runs.length - 1; i >= 0; i--) {
    const replay = runs[i].replay;
    if (!replay || count >= MAX_SAVED_REPLAYS) continue;
    const extra = JSON.stringify(replay).length - 4; // nullの4文字との差
    if (chars + extra > MAX_RUN_ARCHIVE_CHARS) continue;
    result[i].replay = replay; chars += extra; count++;
  }
  return { version: VERSION, runs: result, ...extra };
}

/** 旧キーは消さない。IDが無い旧再生は、似た得点の履歴へ推測で結び付けない。 */
function legacyRuns(read: (key: string) => string | null): RunArchive {
  const decode = (key: string): unknown => {
    try { const raw = read(key); return raw && raw.length <= MAX_READ_CHARS ? JSON.parse(raw) as unknown : null; }
    catch { return null; }
  };
  const details = migrateStatsArchive(decode(STATS_KEY)).runs;
  const entries = new Map<string, SavedRunEntry>();
  for (const detail of details) if (bounded(detail)) entries.set(detail.id, { id: detail.id, record: null, detail, replay: null, sample: false });
  const saved = decode(SAVE_KEY);
  if (object(saved) && saved.version === 1 && Array.isArray(saved.records)) {
    for (const value of saved.records) {
      const record = readRecord(value);
      if (!record || !bounded(record)) continue;
      const prior = entries.get(record.id);
      if (!prior) entries.set(record.id, { id: record.id, record, detail: detailFromRecord(record), replay: null, sample: false });
      else if (matchesDetail(record, prior.detail)) entries.set(record.id, { ...prior, record });
      // 同じIDでも数字が食い違う旧情報を、同じ内容だった事にしない。原本は旧キーに残る。
    }
  }
  return { version: VERSION, runs: [...entries.values()] };
}

export function createRunStore(storage: StoragePort | null | undefined = undefined, options: RunStoreOptions = {}): RunStore {
  const useBrowserStorage = storage === undefined;
  let initialAccess = useBrowserStorage ? browserStorageAccess() : null;
  if (initialAccess) storage = initialAccess.port;
  storage ??= null;
  let memory = empty(), initialized = false, readFailed = false;
  let readGeneration = 0;
  let state: RunStoreStatus = 'ready';
  let currentRaw: string | null | undefined;
  let localArchive: RunArchive | null = null;
  let pendingBackup: { key: string; raw: string } | null = null;
  let excludedLegacyIds = new Set<string>(), legacyIds = new Set<string>();
  let exclusionRaw: string | null = null;
  let pendingExclusionBackup: string | null = null;
  const unsaved = new Map<string, SavedRunEntry>();
  let nativeStorage = initialAccess?.native ?? false;
  if (!useBrowserStorage && storage !== null) {
    try { nativeStorage = typeof window !== 'undefined' && storage === window.localStorage; } catch { /* 明示したportはそのまま使う。 */ }
  }
  let database = nativeStorage || options.databaseName ? createRunDatabase(options.databaseName ?? 'gravity-core:runs') : null;
  const readChecked = (key: string): string | null => {
    try { return storage?.getItem(key) ?? null; } catch (error) { readFailed = true; throw error; }
  };
  const read = (key: string): string | null => { try { return readChecked(key); } catch { return null; } };
  const write = (key: string, value: string): boolean => { try { if (!storage) return false; storage.setItem(key, value); return true; } catch { return false; } };
  const journalKeys = options.localKeys ?? (nativeStorage ? () => Object.keys(window.localStorage) : null);
  const removeLocalKey = options.removeLocalKey ?? (nativeStorage ? (key: string) => window.localStorage.removeItem(key) : undefined);
  const journal = journalKeys ? createRunJournal({
    keys: () => { try { return journalKeys(); } catch (error) { readFailed = true; throw error; } },
    read: readChecked, write, remove: removeLocalKey,
  }, readEntry) : null;
  let pendingItems: RunJournalItem[] = [];
  let journalIds = new Set<string>();
  function journalRuns(): SavedRunEntry[] {
    pendingItems = journal?.read() ?? [];
    const rows = pendingItems.map(item => readEntry(item.value)).filter((entry): entry is SavedRunEntry => entry !== null);
    journalIds = new Set(rows.map(row => row.id));
    return rows;
  }
  function decode(raw: string | null): unknown {
    try { return raw && raw.length <= MAX_READ_CHARS ? JSON.parse(raw) as unknown : null; }
    catch { return null; }
  }
  function archive(value: unknown): RunArchive | null {
    if (!object(value) || value.version !== VERSION || !Array.isArray(value.runs)) return null;
    const excluded = Array.isArray(value.excludedLegacyIds) ? value.excludedLegacyIds.slice(0, MAX_STATS_RUNS * 2)
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 256) : [];
    return normalize(value.runs.map(readEntry).filter((entry): entry is SavedRunEntry => entry !== null), excluded);
  }
  function legacyRows(): SavedRunEntry[] {
    const raw = read(RUN_LEGACY_EXCLUSIONS_KEY), meta = decode(raw);
    if (!readFailed) {
      exclusionRaw = raw;
      if (raw !== null) {
        if (object(meta) && typeof meta.version === 'number' && meta.version > VERSION) readFailed = true;
        else if (!object(meta) || meta.version !== VERSION || !Array.isArray(meta.ids) || meta.ids.length > MAX_STATS_RUNS * 2
          || meta.ids.some(id => typeof id !== 'string' || id.length === 0 || id.length > 256)) pendingExclusionBackup = raw;
        else { excludedLegacyIds = new Set([...excludedLegacyIds, ...meta.ids as string[]]); pendingExclusionBackup = null; }
      } else pendingExclusionBackup = null;
    }
    const rows = legacyRuns(read).runs;
    if (!readFailed) legacyIds = new Set(rows.map(row => row.id));
    return rows.filter(row => !excludedLegacyIds.has(row.id));
  }
  function merge(stored: readonly SavedRunEntry[], pending: readonly SavedRunEntry[] = []): RunArchive {
    const durable = new Set(pending.filter(row => journalIds.has(row.id)).map(row => row.id));
    // 同じIDのjournalは保存済み。旧キーの日時で仮採番する前に、保存順のある方へ任せる。
    const rows = appendRunOrder(stored.filter(row => row.savedOrder !== undefined || !durable.has(row.id)), pending);
    if (!readFailed) {
      const retained = new Set([...rows].sort(compareRunOrder).slice(-MAX_STATS_RUNS).map(row => row.id));
      // 旧原文は消さず、上限で外した旧行だけを再導入しない。現在の旧キーのID分に限る。
      excludedLegacyIds = new Set([...excludedLegacyIds].filter(id => legacyIds.has(id)));
      for (const row of rows) if (legacyIds.has(row.id) && !retained.has(row.id)) excludedLegacyIds.add(row.id);
    }
    return normalize(rows, [...excludedLegacyIds].sort());
  }
  function refresh(): void {
    // 読めなかった値を「保存なし」として確定せず、この試行全体を読み直せるようにする。
    const previous = { memory, localArchive, pendingBackup, pendingItems, journalIds, excludedLegacyIds, legacyIds, exclusionRaw, pendingExclusionBackup };
    readFailed = false; initialized = true;
    try {
      if (useBrowserStorage) {
        const access = initialAccess ?? browserStorageAccess(); initialAccess = null;
        storage = access.port;
        if (access.unavailable) { readFailed = true; return; }
      }
      const raw = read(RUN_ARCHIVE_KEY);
      if (raw !== currentRaw) {
        currentRaw = raw; pendingBackup = null; state = 'ready';
        const decoded = decode(raw);
        if (object(decoded) && typeof decoded.version === 'number' && decoded.version > VERSION) {
          state = 'future'; return;
        }
        const primary = archive(decoded);
        localArchive = primary;
        if (raw === null) memory = empty();
        else if (primary) memory = primary;
        else {
          const recovered = archive(decode(read(RUN_ARCHIVE_BACKUP_KEY)));
          memory = recovered ?? empty();
          state = recovered ? 'recovered' : 'unreadable';
        }
        if (raw !== null && (!primary || JSON.stringify(primary) !== raw)) {
          const backup = archive(decode(read(RUN_ARCHIVE_BACKUP_KEY)));
          pendingBackup = { key: backup ? RUN_ARCHIVE_CORRUPT_KEY : RUN_ARCHIVE_BACKUP_KEY, raw };
        }
      }
      if (state === 'future') return;
      excludedLegacyIds = new Set([...excludedLegacyIds, ...(memory.excludedLegacyIds ?? [])]);
      // 本体が旧キーへ書く期間も、新しく増えたIDを見失わない。新形式の同IDが優先。
      memory = merge([...legacyRows(), ...memory.runs], [...journalRuns(), ...unsaved.values()]);
    } finally {
      if (readFailed) {
        memory = previous.memory; localArchive = previous.localArchive;
        pendingBackup = previous.pendingBackup; pendingItems = previous.pendingItems;
        journalIds = previous.journalIds;
        excludedLegacyIds = previous.excludedLegacyIds; legacyIds = previous.legacyIds;
        exclusionRaw = previous.exclusionRaw;
        pendingExclusionBackup = previous.pendingExclusionBackup;
        currentRaw = undefined; state = 'unreadable';
      } else if (state !== 'future' && state !== 'unreadable' && unsaved.size) state = 'unsaved';
    }
  }
  function initialize(): void { if (!initialized) refresh(); }
  function fromDatabase(snapshot: RunDatabaseSnapshot): boolean {
    const decoded = typeof snapshot.current === 'string' ? decode(snapshot.current) : snapshot.current;
    if (object(decoded) && typeof decoded.version === 'number' && decoded.version > VERSION) { state = 'future'; return false; }
    if (state === 'future') return false;
    const primary = typeof snapshot.current === 'string' && snapshot.current === currentRaw
      ? localArchive : archive(decoded);
    const backup = primary ? null : archive(typeof snapshot.backup === 'string' ? decode(snapshot.backup) : snapshot.backup);
    if (primary || backup) {
      excludedLegacyIds = new Set([...excludedLegacyIds, ...((primary ?? backup)?.excludedLegacyIds ?? [])]);
      const legacy = legacyRows(), pending = [...journalRuns(), ...unsaved.values()];
      const known = readFailed ? memory.runs : [];
      memory = merge([...known, ...legacy, ...(localArchive?.runs ?? []), ...(primary ?? backup)!.runs], pending);
      state = readFailed ? 'unreadable' : unsaved.size ? 'unsaved' : primary ? 'ready' : 'recovered';
    } else if (snapshot.current !== undefined) state = 'unreadable';
    else if (!readFailed) state = unsaved.size ? 'unsaved' : 'ready';
    return Boolean(primary);
  }
  async function ready(): Promise<void> {
    const generation = ++readGeneration, known = memory.runs;
    if (!database) { refresh(); return; }
    refresh();
    if (state === 'future') return;
    try {
      const snapshot = await database.read();
      if (generation === readGeneration) fromDatabase(snapshot);
    }
    catch (error) {
      if (generation !== readGeneration) return;
      if (isRunDatabaseOpenError(error)) { database = null; refresh(); }
      else state = 'unreadable';
      memory = merge([...known, ...memory.runs], [...unsaved.values()]);
    }
  }
  function mirror(raw: string): boolean {
    if (readFailed) return false;
    if (pendingBackup !== null) {
      if (!write(pendingBackup.key, pendingBackup.raw)) return false;
      pendingBackup = null;
    }
    if (!write(RUN_ARCHIVE_KEY, raw)) return false;
    currentRaw = raw;
    localArchive = memory;
    return true;
  }
  function writeExclusions(raw: string): boolean {
    // 読めたが壊れていた原文は、次の保存時に退避ができてから置き換える。
    if (pendingExclusionBackup !== null && !write(RUN_LEGACY_EXCLUSIONS_CORRUPT_KEY, pendingExclusionBackup)) return false;
    if (!write(RUN_LEGACY_EXCLUSIONS_KEY, raw)) return false;
    exclusionRaw = raw; pendingExclusionBackup = null;
    return true;
  }
  function repairExclusions(): void {
    if (!readFailed && pendingExclusionBackup !== null) writeExclusions(JSON.stringify({ version: VERSION, ids: [...excludedLegacyIds].sort() }));
  }
  function saveLocal(raw: string): boolean {
    if (!journal) {
      const persisted = mirror(raw);
      if (persisted) repairExclusions();
      return persisted;
    }
    if (readFailed) return false;
    // 前に失敗した分も保存する。今回の1件だけを書いて全件を保存済みにしない。
    const entries = [...unsaved.values()].map(pending => memory.runs.find(run => run.id === pending.id) ?? pending);
    const excluded = JSON.stringify({ version: VERSION, ids: [...excludedLegacyIds].sort() });
    if ((excludedLegacyIds.size || exclusionRaw !== null) && excluded !== exclusionRaw) {
      // 新規行が全て確保できた後に除外を確定し、どちらかが拒否されたら今回分を戻す。
      if (!journal.appendBatch(entries, () => writeExclusions(excluded))) return false;
    } else for (const entry of entries) if (!journal.append(entry)) return false;
    // 古い履歴の原本とbackupは消さない。追記口だけを保持上限へそろえる。
    const rows = journal.read();
    const readable = rows.map(item => readEntry(item.value)).filter((value): value is SavedRunEntry => value !== null);
    memory = merge([...memory.runs, ...readable]);
    const latest = new Map<string, RunJournalItem>();
    for (const item of rows) { const value = readEntry(item.value); if (value) latest.set(value.id, item); }
    const retained = new Map(memory.runs.map(value => [value.id, value]));
    // 版の補完で原文を更新する前に重複を外す。更新後では原文一致の削除ができない。
    journal.acknowledge(rows.filter(item => {
      const value = readEntry(item.value); return value && latest.get(value.id)?.key !== item.key;
    }));
    journal.retain(rows, value => {
      const clean = readEntry(value);
      if (!clean) return value;
      const target = retained.get(clean.id);
      if (!target) return null;
      return target.replay === null ? { ...clean, replay: null } : clean;
    });
    return true;
  }
  function replay(id: string): ReplayRecord | null {
    initialize(); const text = memory.runs.find(run => run.id === id)?.replay;
    return text ? parseReplay(text) : null;
  }
  return {
    ready,
    load() { if (database) initialize(); else refresh(); return structuredClone(memory); },
    get(id) { initialize(); return structuredClone(memory.runs.find(run => run.id === id) ?? null); },
    replay,
    share(id) { const source = replay(id); return source ? encodeReplayShare(source) : ''; },
    status() { initialize(); return state; },
    async add(bundle) {
      // 古い読込の完了/失敗で、この後の保存結果を巻き戻さない。
      readGeneration++;
      let proposed = '', included = new Map<string, SavedRunEntry>();
      const commit = (persist: boolean, refreshFirst: boolean): SaveRunResult => {
        if (refreshFirst) refresh();
        if (state === 'future' || !object(bundle)) return { ok: false, reason: 'invalid' };
        let source: ReplayRecord | null;
        try { source = parseReplay(JSON.stringify(bundle.replay)); } catch { source = null; }
        const record = readRecord(bundle.record), detail = readRunDetail(bundle.detail);
        if (!record || !detail || !bounded(record) || !bounded(detail) || !source
          || !object(bundle.final) || !object(bundle.final.stats)
          || (bundle.sample !== undefined && typeof bundle.sample !== 'boolean')) return { ok: false, reason: 'invalid' };
        if (!matchesDetail(record, detail) || !matchesReplay(detail, source)) return { ok: false, reason: 'mismatch' };
        const final = bundle.final;
        if (snapshotHash(final) !== source.finalHash || final.bestTierThisRun !== detail.bestTier
          || final.bodies.length !== source.finalBodyCount
          || final.seed !== detail.seed || final.score !== detail.score || final.tick !== source.endTick
          || final.phase !== source.phase || final.stats.launches !== detail.launches
          || final.stats.merges !== detail.merges || final.stats.supernovas !== detail.supernovas
          || final.stats.maxChain !== detail.maxChain) return { ok: false, reason: 'mismatch' };
        const text = serializeReplay(source);
        if (!text) return { ok: false, reason: 'invalid' };
        const version = readRulesVersion(source.rulesVersion);
        const entry: SavedRunEntry = { id: record.id, record, detail, replay: text,
          ...(version !== null ? { rulesVersion: version } : {}), sample: bundle.sample === true };
        const next = merge(memory.runs, [entry]);
        const saved = next.runs.find(run => run.id === entry.id);
        if (!saved?.replay) return { ok: false, reason: 'tooLarge' };
        const raw = JSON.stringify(next);
        if (raw.length > MAX_RUN_ARCHIVE_CHARS) return { ok: false, reason: 'tooLarge' };
        memory = next;
        unsaved.set(entry.id, saved);
        const retained = new Map(next.runs.map(run => [run.id, run]));
        for (const id of unsaved.keys()) {
          const row = retained.get(id);
          if (row) unsaved.set(id, row); else unsaved.delete(id);
        }
        proposed = raw; included = new Map(unsaved);
        const persisted = persist && saveLocal(raw);
        if (persisted) unsaved.clear();
        state = readFailed ? 'unreadable' : persisted ? 'ready' : 'unsaved';
        const replayOmitted = memory.runs.find(run => run.id === entry.id)?.replayOmitted;
        return { ok: true, persisted, ...(persisted && replayOmitted ? { replayOmitted } : {}) };
      };
      const guarded = (persist = true, refreshFirst = true): SaveRunResult => {
        try { return commit(persist, refreshFirst); } catch { return { ok: false, reason: 'invalid' }; }
      };
      if (database) {
        let result: SaveRunResult = { ok: false, reason: 'invalid' };
        let imported: RunJournalItem[] = [];
        try {
          result = await database.update(snapshot => {
            refresh();
            const currentIsValid = fromDatabase(snapshot);
            imported = pendingItems.filter(item => readEntry(item.value) !== null);
            result = guarded(false, false);
            return { result, ...(result.ok ? { write: proposed, currentIsValid } : {}) };
          });
          if (result.ok) {
            // 正はDBに確定済み。localStorageへ複製して最高点・設定の空きを奪わない。
            for (const [id, value] of included) if (unsaved.get(id) === value) unsaved.delete(id);
            repairExclusions();
            journal?.acknowledge(imported);
            state = readFailed ? 'unreadable' : 'ready';
            return { ok: true, persisted: true };
          }
          return result;
        } catch (error) {
          if (isRunDatabaseOpenError(error)) database = null;
          else {
            // 開けたDBのtransaction失敗を、別の保存口で成功扱いにしない。
            const fallback = result.ok ? { ok: true as const, persisted: false } : guarded(false);
            if (fallback.ok && !readFailed) state = 'unsaved';
            return fallback;
          }
        }
      }
      const local = () => journal
        ? withRunJournalLock(`${options.databaseName ?? 'gravity-core:runs'}:journal`, () => guarded(), () => guarded(false), typeof window !== 'undefined')
        : guarded();
      const pending = writeQueue.then(local, local);
      writeQueue = pending;
      return pending;
    },
  };
}
