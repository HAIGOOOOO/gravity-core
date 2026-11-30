import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSimulation } from '../game/simulation';
import { createReplayRecord, serializeReplay } from '../replay/record';
import { createRunRecorder } from './recorder';
import { createRunStore, RUN_ARCHIVE_KEY, MAX_SAVED_REPLAYS, RUN_LEGACY_EXCLUSIONS_KEY } from './runs';
import { SAVE_KEY } from './save';
import { defaultSaveData } from './data';
import { MAX_STATS_RUNS } from './stats';
import { compareRunOrder } from './run-order';
import type { RunDatabaseChange, RunDatabaseSnapshot } from './run-database';

const db = vi.hoisted(() => ({ current: undefined as unknown, blocked: false, unavailable: false }));
vi.mock('./run-database', async original => {
  const actual = await original<typeof import('./run-database')>();
  return { ...actual, createRunDatabase: () => ({
    async read() { if (db.unavailable) throw new actual.RunDatabaseOpenError('open denied'); if (db.blocked) throw new Error('read denied'); return { current: db.current, backup: undefined }; },
    async update<T>(change: (snapshot: RunDatabaseSnapshot) => RunDatabaseChange<T>): Promise<T> {
      if (db.unavailable) throw new actual.RunDatabaseOpenError('open denied'); if (db.blocked) throw new Error('write denied');
      const next = change({ current: db.current, backup: undefined });
      if (next.write !== undefined) db.current = next.write;
      return next.result;
    },
  }) };
});
function bundle(id: string, playedAt: string) {
  const sim = createSimulation(7), final = sim.getSnapshot();
  const detail = createRunRecorder().finish(final, { id, playedAt, gameVersion: 'test' });
  return { record: { ...detail, name: 'TEST' }, detail, replay: createReplayRecord(sim), final };
}
const a = bundle('A', '2026-11-29T00:00:00.000Z'), b = bundle('B', '2026-11-30T00:00:00.000Z');
const c = bundle('C', '2026-12-01T00:00:00.000Z');
const entry = (source = a, savedOrder = 1) => ({ id: source.record.id, record: source.record, detail: source.detail,
  replay: serializeReplay(source.replay), sample: false, savedOrder });
const ids = (store: ReturnType<typeof createRunStore>) => store.load().runs.sort(compareRunOrder).map(run => run.id);
function disk() {
  const values = new Map<string, string>(); let blocked = false;
  return { values, set blocked(value: boolean) { blocked = value; },
    getItem(key: string) { if (blocked) throw new Error('local denied'); return values.get(key) ?? null; },
    setItem(key: string, raw: string) { if (blocked) throw new Error('local denied'); values.set(key, raw); } };
}
beforeEach(() => { db.current = JSON.stringify({ version: 1, runs: [entry()] }); db.blocked = db.unavailable = false; vi.stubGlobal('indexedDB', {}); });
afterEach(() => vi.unstubAllGlobals());
describe('拒否中に旧キーへ残った記録の並びと保持', () => {
  it('journalの除外情報を書けない時は既存の原文を整理せず、未保存を次に再試行する', async () => {
    db.unavailable = true;
    const rows = Array.from({ length: MAX_STATS_RUNS }, (_, i) => entry(bundle(i ? `after-${i}` : 'A', i ? '1970-01-01T00:00:00.000Z' : a.detail.playedAt), i + 1));
    const port = disk(); port.values.set(RUN_ARCHIVE_KEY, JSON.stringify({ version: 1, runs: rows }));
    port.values.set(SAVE_KEY, JSON.stringify({ ...defaultSaveData(), records: [rows[0].record] }));
    const before = new Map(port.values), set = port.setItem;
    port.setItem = (key, raw) => { if (key === RUN_LEGACY_EXCLUSIONS_KEY) throw new Error('metadata refused'); set(key, raw); };
    const options = { databaseName: 'metadata-refused', localKeys: () => [...port.values.keys()], removeLocalKey: (key: string) => { port.values.delete(key); } };
    const store = createRunStore(port, options); await store.ready();
    expect(await store.add(b)).toEqual({ ok: true, persisted: false });
    expect(port.values).toEqual(before); expect(store.get('B')).not.toBeNull();
    port.setItem = set; expect(await store.add(b)).toEqual({ ok: true, persisted: true });
    const reload = createRunStore(port, options); await reload.ready();
    expect(reload.get('A')).toBeNull(); expect(ids(reload).at(-1)).toBe('B');
  });
  it.each(['database', 'local', 'journal'] as const)('%sでも上限から外した古い旧行を再読込で復活させない', async mode => {
    const oldDate = '1970-01-01T00:00:00.000Z';
    const rows = Array.from({ length: MAX_STATS_RUNS }, (_, i) => entry(bundle(i ? `after-${i}` : 'A', i ? oldDate : a.detail.playedAt), i + 1));
    const original = JSON.stringify({ ...defaultSaveData(), records: [rows[0].record] });
    const port = disk(); port.values.set(SAVE_KEY, original);
    const archive = JSON.stringify({ version: 1, runs: rows });
    const options = mode === 'local' ? {} : { databaseName: `no-resurrection-${mode}`,
      ...(mode === 'journal' ? { localKeys: () => [...port.values.keys()], removeLocalKey: (key: string) => { port.values.delete(key); } } : {}) };
    if (mode === 'database') db.current = archive;
    else { port.values.set(RUN_ARCHIVE_KEY, archive); db.unavailable = true; }
    const store = createRunStore(port, options); await store.ready();
    expect(await store.add(b)).toEqual({ ok: true, persisted: true });
    expect(store.get('A')).toBeNull(); await store.ready(); expect(store.get('A')).toBeNull();
    expect(store.get('after-1')).not.toBeNull();
    expect(await store.add(c)).toEqual({ ok: true, persisted: true });
    const reload = createRunStore(port, options); await reload.ready();
    expect(reload.get('A')).toBeNull(); expect(reload.get('after-1')).toBeNull();
    expect(ids(reload).slice(-2)).toEqual(['B', 'C']); expect(port.values.get(SAVE_KEY)).toBe(original);
    expect(reload.load().runs).toHaveLength(MAX_STATS_RUNS);
    if (mode === 'journal') expect(port.values.get(RUN_LEGACY_EXCLUSIONS_KEY)).toContain('A');
  });
  it('混在した旧アーカイブも、再生100件を選ぶ前に新しい番号なし行の位置を補う', async () => {
    const runs = Array.from({ length: MAX_STATS_RUNS - 1 }, (_, i) => entry(bundle(`old-${i}`, a.detail.playedAt), i + 1));
    const legacy = { id: b.record.id, record: b.record, detail: b.detail, replay: serializeReplay(b.replay), sample: false };
    const original = JSON.stringify({ version: 1, runs: [...runs, legacy] }); db.current = original;
    const store = createRunStore(disk(), { databaseName: 'legacy-replay-capacity' }); await store.ready();
    expect(ids(store).at(-1)).toBe('B'); expect(store.replay('B')).toEqual(b.replay);
    expect(store.load().runs.filter(run => run.replay !== null)).toHaveLength(MAX_SAVED_REPLAYS);
    expect(String(db.current)).toBe(original);
  });
  it('既読A→保存拒否→旧キーのB→解除→C保存→再読込でもA/B/Cの順で1件ずつ残す', async () => {
    const port = disk(), store = createRunStore(port, { databaseName: 'legacy-recovery' });
    await store.ready(); expect(ids(store)).toEqual(['A']);
    const original = String(db.current); port.blocked = db.blocked = true;
    await store.ready(); expect(store.status()).toBe('unreadable'); expect(ids(store)).toEqual(['A']);
    port.blocked = db.blocked = false;
    const legacy = JSON.stringify({ ...defaultSaveData(), records: [b.record] }); port.values.set(SAVE_KEY, legacy);
    await store.ready(); expect(ids(store)).toEqual(['A', 'B']);
    expect(store.get('B')?.savedOrder).toBeGreaterThan(store.get('A')?.savedOrder ?? 0);
    expect(store.get('B')?.replay).toBeNull(); expect(String(db.current)).toBe(original);
    expect(await store.add(c)).toEqual({ ok: true, persisted: true });
    const reload = createRunStore(port, { databaseName: 'legacy-recovery' }); await reload.ready();
    expect(ids(reload)).toEqual(['A', 'B', 'C']); expect(port.values.get(SAVE_KEY)).toBe(legacy);
    expect(port.values.has(RUN_ARCHIVE_KEY)).toBe(false);
  });
  it('上限1000件でも新しく拾った旧行と巻戻りした新規を残し、古い2件から外す', async () => {
    const runs = Array.from({ length: MAX_STATS_RUNS }, (_, i) => entry(bundle(`old-${i}`, a.detail.playedAt), i + 1));
    db.current = JSON.stringify({ version: 1, runs });
    const port = disk(); port.values.set(SAVE_KEY, JSON.stringify({ ...defaultSaveData(), records: [b.record] }));
    const store = createRunStore(port, { databaseName: 'legacy-at-capacity' }); await store.ready();
    expect(store.load().runs).toHaveLength(MAX_STATS_RUNS); expect(store.get('old-0')).toBeNull();
    expect(ids(store).at(-1)).toBe('B');
    const rollback = bundle('C', '1970-01-01T00:00:00.000Z');
    expect(await store.add(rollback)).toEqual({ ok: true, persisted: true });
    const reload = createRunStore(port, { databaseName: 'legacy-at-capacity' }); await reload.ready();
    expect(reload.load().runs).toHaveLength(MAX_STATS_RUNS); expect(ids(reload).slice(-2)).toEqual(['B', 'C']);
    expect(reload.get('old-0')).toBeNull(); expect(reload.get('old-1')).toBeNull();
    expect(reload.load().runs.filter(run => run.replay !== null)).toHaveLength(MAX_SAVED_REPLAYS);
    expect(reload.get('C')?.detail.playedAt).toBe(rollback.detail.playedAt);
  });
});
