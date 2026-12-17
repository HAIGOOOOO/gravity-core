import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSimulation } from '../game/simulation';
import { createReplayRecord, serializeReplay } from '../replay/record';
import { createRunRecorder } from './recorder';
import { createRunStore, RUN_ARCHIVE_KEY, RUN_LEGACY_EXCLUSIONS_KEY } from './runs';
import type { RunDatabaseChange, RunDatabaseSnapshot } from './run-database';

const CORRUPT_KEY = 'gravity-core:runs:legacy-excluded:corrupt';
const db = vi.hoisted(() => ({ current: undefined as unknown, unavailable: false }));
vi.mock('./run-database', async original => {
  const actual = await original<typeof import('./run-database')>();
  return { ...actual, createRunDatabase: () => ({
    async read() { if (db.unavailable) throw new actual.RunDatabaseOpenError('unavailable'); return { current: db.current, backup: undefined }; },
    async update<T>(transform: (snapshot: RunDatabaseSnapshot) => RunDatabaseChange<T>): Promise<T> {
      if (db.unavailable) throw new actual.RunDatabaseOpenError('unavailable');
      const change = transform({ current: db.current, backup: undefined }); if (change.write !== undefined) db.current = change.write;
      return change.result;
    },
  }) };
});
const bundle = (id: string) => {
  const sim = createSimulation(7), final = sim.getSnapshot();
  const detail = createRunRecorder().finish(final, { id, playedAt: '2026-12-01T00:00:00.000Z', gameVersion: 'test' });
  return { record: { ...detail, name: 'TEST' }, detail, replay: createReplayRecord(sim), final };
};
const a = bundle('A'), b = bundle('B'), c = bundle('C');
type Mode = 'database' | 'local' | 'journal';
function setup(mode: Mode, raw = 'x') {
  const values = new Map<string, string>(), writes: string[] = [];
  const initial = JSON.stringify({ version: 1, runs: [{ id: 'A', record: a.record, detail: a.detail, replay: serializeReplay(a.replay), sample: false, savedOrder: 1 }] });
  db.unavailable = mode === 'journal'; db.current = initial;
  if (mode !== 'database') values.set(RUN_ARCHIVE_KEY, initial);
  values.set(RUN_LEGACY_EXCLUSIONS_KEY, raw);
  const fault = { read: '', write: '' };
  const port = { getItem(key: string) { if (fault.read === key) throw new Error('read denied'); return values.get(key) ?? null; },
    setItem(key: string, value: string) { if (fault.write === key) throw new Error('write denied'); writes.push(key); values.set(key, value); } };
  const options = mode === 'local' ? {} : { databaseName: `repair-${mode}`,
    ...(mode === 'journal' ? { localKeys: () => [...values.keys()], removeLocalKey: (key: string) => { values.delete(key); } } : {}) };
  return { values, writes, fault, port, options, store: createRunStore(port, options), initial };
}
beforeEach(() => { db.current = undefined; db.unavailable = false; vi.stubGlobal('indexedDB', {}); });
afterEach(() => vi.unstubAllGlobals());
describe('壊れた除外情報を読み取り拒否と分けて復旧する', () => {
  it.each(['database', 'local', 'journal'] as const)('%sでは読取時に空扱いし、次の保存で原文退避と正形への修復を行う', async mode => {
    const s = setup(mode); await s.store.ready();
    expect(s.store.status()).toBe('ready'); expect(s.store.get('A')).not.toBeNull();
    expect(s.writes).toEqual([]); expect(s.values.get(RUN_LEGACY_EXCLUSIONS_KEY)).toBe('x');
    expect(await s.store.add(b)).toEqual({ ok: true, persisted: true });
    expect(s.values.get(CORRUPT_KEY)).toBe('x'); expect(JSON.parse(s.values.get(RUN_LEGACY_EXCLUSIONS_KEY)!)).toEqual({ version: 1, ids: [] });
    const reload = createRunStore(s.port, s.options); await reload.ready();
    expect(reload.status()).toBe('ready'); expect(reload.load().runs.map(row => row.id)).toEqual(['A', 'B']);
  });
  it.each(['', 'null', '[]', '{"version":1,"ids":1}', '{"version":1,"ids":[1]}'])('壊れた形 %s も読み取りだけでは変更せず、原文そのままで退避する', async raw => {
    const s = setup('database', raw); await s.store.ready();
    expect(s.store.status()).toBe('ready'); expect(s.writes).toEqual([]);
    expect(await s.store.add(b)).toEqual({ ok: true, persisted: true }); expect(s.values.get(CORRUPT_KEY)).toBe(raw);
  });
  it('アクセス拒否は引き続きunreadableとし、拒否が解けた後に壊れた形だけを復旧する', async () => {
    const s = setup('database'); await s.store.ready(); s.fault.read = RUN_LEGACY_EXCLUSIONS_KEY;
    await s.store.ready(); expect(s.store.status()).toBe('unreadable'); expect(s.store.get('A')).not.toBeNull(); expect(s.writes).toEqual([]);
    expect(await s.store.add(b)).toEqual({ ok: true, persisted: true }); expect(s.writes).toEqual([]);
    s.fault.read = ''; await s.store.ready(); expect(s.store.status()).toBe('ready'); expect(s.values.get(RUN_LEGACY_EXCLUSIONS_KEY)).toBe('x');
  });
  it('壊れた形の修復待ちから未来版へ変わっても、古い修復待ちで上書きしない', async () => {
    const s = setup('database'); await s.store.ready(); const raw = '{"version":2,"ids":[]}';
    s.values.set(RUN_LEGACY_EXCLUSIONS_KEY, raw);
    expect(await s.store.add(b)).toEqual({ ok: true, persisted: true }); expect(s.store.status()).toBe('unreadable');
    expect(s.values.get(RUN_LEGACY_EXCLUSIONS_KEY)).toBe(raw); expect(s.values.has(CORRUPT_KEY)).toBe(false);
  });
  it.each(['database', 'local', 'journal'] as const)('%sで退避が拒否されたら原文を上書きせず、後の保存で修復を再試行する', async mode => {
    const s = setup(mode); await s.store.ready(); s.fault.write = CORRUPT_KEY;
    expect(await s.store.add(b)).toEqual({ ok: true, persisted: mode !== 'journal' });
    expect(s.values.get(RUN_LEGACY_EXCLUSIONS_KEY)).toBe('x'); expect(s.values.has(CORRUPT_KEY)).toBe(false);
    s.fault.write = ''; expect(await s.store.add(c)).toEqual({ ok: true, persisted: true });
    expect(s.values.get(CORRUPT_KEY)).toBe('x'); expect(s.store.status()).toBe('ready');
  });
  it('journalの正形への書換が拒否されたら原文を保ち、未保存の新規を次に再試行する', async () => {
    const s = setup('journal'); await s.store.ready(); s.fault.write = RUN_LEGACY_EXCLUSIONS_KEY;
    expect(await s.store.add(b)).toEqual({ ok: true, persisted: false }); expect(s.values.get(RUN_LEGACY_EXCLUSIONS_KEY)).toBe('x');
    expect(s.values.get(CORRUPT_KEY)).toBe('x');
    const reload = createRunStore(s.port, s.options); await reload.ready(); expect(reload.load().runs.map(row => row.id)).toEqual(['A']);
    s.fault.write = ''; expect(await s.store.add(b)).toEqual({ ok: true, persisted: true }); expect(s.store.load().runs.map(row => row.id)).toEqual(['A', 'B']);
  });
  it('未来版の除外情報は壊れたJSONと混同せず、既存の書込保護を保つ', async () => {
    const raw = '{"version":2,"ids":[]}', s = setup('journal', raw); await s.store.ready();
    expect(s.store.status()).toBe('unreadable'); expect(await s.store.add(b)).toEqual({ ok: true, persisted: false });
    expect(s.values.get(RUN_LEGACY_EXCLUSIONS_KEY)).toBe(raw); expect(s.values.has(CORRUPT_KEY)).toBe(false);
  });
});
