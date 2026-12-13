import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSimulation } from '../game/simulation';
import { createReplayRecord, serializeReplay } from '../replay/record';
import { createRunRecorder } from './recorder';
import { STATS_KEY } from './history';
import { RUN_JOURNAL_PREFIX } from './run-journal';
import { createRunStore, RUN_ARCHIVE_KEY, RUN_ARCHIVE_BACKUP_KEY, RUN_ARCHIVE_CORRUPT_KEY } from './runs';

function bundle(id: string) {
  const sim = createSimulation(7), final = sim.getSnapshot();
  const detail = createRunRecorder().finish(final, { id, playedAt: '2026-11-30T00:00:00.000Z', gameVersion: 'test' });
  return { record: { ...detail, name: 'TEST' }, detail, replay: createReplayRecord(sim), final };
}
const a = bundle('A'), b = bundle('B'), c = bundle('C');
function entry(source = a) {
  return { id: source.record.id, record: source.record, detail: source.detail, replay: serializeReplay(source.replay), sample: false };
}
const archive = (source = a) => JSON.stringify({ version: 1, runs: [entry(source)] });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function disk() {
  const values = new Map<string, string>();
  const fault = { key: '', keys: false };
  const writes: string[] = [];
  return { values, fault, writes,
    getItem(key: string) { if (fault.key === key) throw new Error('temporarily denied'); return values.get(key) ?? null; },
    setItem(key: string, value: string) { writes.push(key); values.set(key, value); },
    localKeys() { if (fault.keys) throw new Error('keys temporarily denied'); return [...values.keys()]; },
    removeLocalKey(key: string) { values.delete(key); },
  };
}

describe('一時的な読み込み拒否から同じRunStoreを復旧する', () => {
  it('開発用storage=deniedを通した時は実localStorageもDBも使わない', async () => {
    vi.stubEnv('DEV', true); const port = disk(), raw = archive(b); port.values.set(RUN_ARCHIVE_KEY, raw);
    let gets = 0, opens = 0;
    vi.stubGlobal('window', { location: { search: '?storage=denied' }, get localStorage() { gets++; return port; } });
    vi.stubGlobal('indexedDB', { open() { opens++; throw new Error('must not open'); } });
    const store = createRunStore(); await store.ready(); expect(store.status()).toBe('unreadable');
    expect(await store.add(a)).toEqual({ ok: true, persisted: false });
    expect(store.get('B')).toBeNull(); expect(gets).toBe(0); expect(opens).toBe(0);
    expect(port.writes).toEqual([]); expect(port.values.get(RUN_ARCHIVE_KEY)).toBe(raw);
  });
  it('初回にlocalStorageそのものを拒否されても、同じstoreの次のreadyで取り直す', async () => {
    const port = disk(), raw = archive(); port.values.set(RUN_ARCHIVE_KEY, raw); let blocked = true;
    vi.stubGlobal('window', { location: { search: '' }, get localStorage() { if (blocked) throw new Error('storage getter denied'); return port; } });
    const store = createRunStore(); await store.ready(); expect(store.status()).toBe('unreadable');
    blocked = false; await store.ready(); expect(store.status()).toBe('ready'); expect(store.get('A')).not.toBeNull();
    expect(store.replay('A')).toEqual(a.replay); expect(port.values.get(RUN_ARCHIVE_KEY)).toBe(raw); expect(port.writes).toEqual([]);
  });
  it('取得済みのlocalStorage getterが一時拒否されても前の表示を保ち、復旧できる', async () => {
    const port = disk(); port.values.set(RUN_ARCHIVE_KEY, archive()); let blocked = false;
    vi.stubGlobal('window', { location: { search: '' }, get localStorage() { if (blocked) throw new Error('storage getter denied'); return port; } });
    const store = createRunStore(); await store.ready(); expect(store.get('A')).not.toBeNull();
    blocked = true; await store.ready(); expect(store.status()).toBe('unreadable'); expect(store.get('A')).not.toBeNull();
    blocked = false; await store.ready(); expect(store.status()).toBe('ready'); expect(store.get('A')).not.toBeNull();
    expect(port.writes).toEqual([]);
  });
  it('明示的なnullは一時拒否と区別し、ブラウザの保存口を取得しない', async () => {
    let calls = 0;
    vi.stubGlobal('window', { get localStorage() { calls++; throw new Error('must not read'); } });
    const store = createRunStore(null); await store.ready(); expect(store.status()).toBe('ready');
    expect(store.load().runs).toEqual([]); expect(calls).toBe(0);
  });
  it('既読primaryの読込失敗を空の保存と扱わず、原文と前の表示を保つ', async () => {
    const port = disk(), raw = archive(); port.values.set(RUN_ARCHIVE_KEY, raw);
    const store = createRunStore(port); await store.ready(); expect(store.get('A')).not.toBeNull();
    port.fault.key = RUN_ARCHIVE_KEY; await store.ready();
    expect(store.status()).toBe('unreadable'); expect(store.get('A')?.replay).toBe(serializeReplay(a.replay));
    expect(port.values.get(RUN_ARCHIVE_KEY)).toBe(raw); expect(port.writes).toEqual([]);
  });
  it('初回の拒否後も同じstoreで再読込し、次の保存でA/Bを各1件残す', async () => {
    const port = disk(), raw = archive(); port.values.set(RUN_ARCHIVE_KEY, raw); port.fault.key = RUN_ARCHIVE_KEY;
    const store = createRunStore(port); await store.ready(); expect(store.status()).toBe('unreadable');
    port.fault.key = ''; await store.ready(); expect(store.status()).toBe('ready');
    expect(port.values.get(RUN_ARCHIVE_KEY)).toBe(raw); expect(port.writes).toEqual([]);
    expect(await store.add(b)).toEqual({ ok: true, persisted: true });
    expect(createRunStore(port).load().runs.map(run => run.id).sort()).toEqual(['A', 'B']);
  });
  it('primaryだけ新しく読めても旧キーの読込が失敗した時は、前の完全な表示を保つ', async () => {
    const port = disk(); port.values.set(RUN_ARCHIVE_KEY, archive());
    const store = createRunStore(port); await store.ready();
    const next = archive(b); port.values.set(RUN_ARCHIVE_KEY, next); port.fault.key = STATS_KEY;
    await store.ready(); expect(store.get('A')).not.toBeNull(); expect(store.get('B')).toBeNull();
    expect(store.status()).toBe('unreadable'); expect(port.values.get(RUN_ARCHIVE_KEY)).toBe(next);
    port.fault.key = ''; await store.ready(); expect(store.status()).toBe('ready');
    expect(store.get('A')).toBeNull(); expect(store.get('B')).not.toBeNull(); expect(port.writes).toEqual([]);
  });
  it('backupの拒否が直ればrecoveredへ戻り、明示した追加時だけ破損原文を退避する', async () => {
    const port = disk(), backup = archive(); port.values.set(RUN_ARCHIVE_KEY, '{broken'); port.values.set(RUN_ARCHIVE_BACKUP_KEY, backup);
    port.fault.key = RUN_ARCHIVE_BACKUP_KEY; const store = createRunStore(port); await store.ready();
    expect(store.status()).toBe('unreadable'); port.fault.key = ''; await store.ready();
    expect(store.status()).toBe('recovered'); expect(store.get('A')).not.toBeNull(); expect(port.writes).toEqual([]);
    expect(await store.add(b)).toEqual({ ok: true, persisted: true });
    expect(port.values.get(RUN_ARCHIVE_CORRUPT_KEY)).toBe('{broken');
    expect(port.values.get(RUN_ARCHIVE_BACKUP_KEY)).toBe(backup);
  });
  it('journal列挙の拒否中も既読Aと未保存Bを保ち、復旧後のC保存で各1件にする', async () => {
    const port = disk(), key = RUN_JOURNAL_PREFIX + 'A';
    const raw = JSON.stringify({ order: 1, value: entry() }); port.values.set(key, raw);
    const options = { localKeys: port.localKeys, removeLocalKey: port.removeLocalKey };
    const store = createRunStore(port, options); await store.ready(); expect(store.get('A')).not.toBeNull();
    port.fault.keys = true; await store.ready(); expect(store.get('A')).not.toBeNull();
    expect(await store.add(b)).toEqual({ ok: true, persisted: false });
    expect(port.values.get(key)).toBe(raw); expect(port.writes).toEqual([]);
    port.fault.keys = false; await store.ready(); expect(store.status()).toBe('unsaved');
    expect(await store.add(c)).toEqual({ ok: true, persisted: true });
    expect(createRunStore(port, options).load().runs.map(run => run.id).sort()).toEqual(['A', 'B', 'C']);
  });
  it('読めなかった後に未来版を読めた時も、その原文へ上書きしない', async () => {
    const port = disk(), raw = JSON.stringify({ version: 2, runs: [] }); port.values.set(RUN_ARCHIVE_KEY, raw);
    port.fault.key = RUN_ARCHIVE_KEY; const store = createRunStore(port); await store.ready();
    expect(await store.add(b)).toEqual({ ok: true, persisted: false });
    port.fault.key = ''; await store.ready(); expect(store.status()).toBe('future');
    expect(await store.add(c)).toEqual({ ok: false, reason: 'invalid' }); expect(port.values.get(RUN_ARCHIVE_KEY)).toBe(raw);
    expect(port.writes).toEqual([]);
  });
  it('本当に保存が無い時は復旧後に空のreadyとして読み、勝手にキーを作らない', async () => {
    const port = disk(); port.fault.key = RUN_ARCHIVE_KEY; const store = createRunStore(port);
    await store.ready(); expect(store.status()).toBe('unreadable');
    port.fault.key = ''; await store.ready(); expect(store.status()).toBe('ready'); expect(store.load().runs).toEqual([]);
    expect(port.values.size).toBe(0); expect(port.writes).toEqual([]);
  });
});
