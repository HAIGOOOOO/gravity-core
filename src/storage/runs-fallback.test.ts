import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunRecord } from '../contracts/app';
import { createSimulation } from '../game/simulation';
import { aimVelocity } from '../shared/launch';
import { createReplayRecord, serializeReplay } from '../replay/record';
import { createRunRecorder } from './recorder';
import { createSaveStore, SAVE_KEY } from './save';
import { MAX_RUN_JOURNAL_CHARS, RUN_JOURNAL_PREFIX } from './run-journal';
import { defaultSaveData } from './data';
import { createRunStore, RUN_ARCHIVE_KEY } from './runs';
import { MAX_STATS_RUNS } from './stats';
import type { RunDatabaseChange, RunDatabaseSnapshot } from './run-database';

const mock = vi.hoisted(() => ({ mode: 'success', current: undefined as unknown }));
vi.mock('./run-database', async importOriginal => {
  const actual = await importOriginal<typeof import('./run-database')>();
  return { ...actual, createRunDatabase: () => ({
    async read() {
      if (mock.mode === 'open') throw new actual.RunDatabaseOpenError('open unavailable');
      return { current: mock.current, backup: undefined };
    },
    async update<T>(transform: (snapshot: RunDatabaseSnapshot) => RunDatabaseChange<T>): Promise<T> {
      if (mock.mode === 'open') throw new actual.RunDatabaseOpenError('open unavailable');
      if (mock.mode === 'transaction') throw new Error('put failed');
      const change = transform({ current: mock.current, backup: undefined });
      if (change.write !== undefined) mock.current = change.write;
      return change.result;
    },
  }) };
});
function fixture() {
  const sim = createSimulation(7); const recorder = createRunRecorder(); const angle = -Math.PI / 2;
  sim.submitLaunch({ originAngleRadians: angle, ...aimVelocity(angle, 0, 0) });
  for (let tick = 0; tick < 180; tick++) recorder.feed(sim.stepFixed());
  const final = sim.getSnapshot();
  const detail = recorder.finish(final, { id: 'fallback-run', playedAt: '2026-11-24T00:00:00.000Z', gameVersion: '0.1.0' });
  const record: RunRecord = { id: detail.id, name: 'PLAYER', playedAt: detail.playedAt, gameVersion: detail.gameVersion,
    seed: detail.seed, score: detail.score, bestTier: detail.bestTier, seconds: detail.seconds,
    launches: detail.launches, merges: detail.merges, supernovas: detail.supernovas, maxChain: detail.maxChain };
  return { record, detail, replay: createReplayRecord(sim), final };
}
const bundle = fixture();
function quotaStorage() {
  const values = new Map<string, string>(); const maxBytes = 5 * 1024 * 1024;
  return { values, getItem: (key: string) => values.get(key) ?? null,
    setItem(key: string, value: string) {
      const next = new Map(values); next.set(key, value);
      const bytes = [...next].reduce((sum, [k, v]) => sum + 2 * (k.length + v.length), 0);
      if (bytes > maxBytes) throw new Error('QuotaExceededError');
      values.set(key, value);
    }, maxBytes };
}
beforeEach(() => { mock.mode = 'success'; mock.current = undefined; vi.stubGlobal('indexedDB', {}); });
afterEach(() => vi.unstubAllGlobals());
describe('DBのopen失敗だけ端末保存へ切り替える', () => {
  it('journal列挙が一時失敗しても既読の記録をDB再読込で消さず、同じstoreで復帰する', async () => {
    const disk = quotaStorage(); let blocked = false;
    const source = { id: bundle.record.id, record: bundle.record, detail: bundle.detail, replay: serializeReplay(bundle.replay), sample: false };
    const key = RUN_JOURNAL_PREFIX + 'temporary', raw = JSON.stringify({ order: 1, value: source }); disk.values.set(key, raw);
    mock.current = JSON.stringify({ version: 1, runs: [] });
    const store = createRunStore(disk, { databaseName: 'read-recovery', localKeys() {
      if (blocked) throw new Error('temporarily denied'); return [...disk.values.keys()];
    }, removeLocalKey: name => { disk.values.delete(name); } });
    await store.ready(); expect(store.replay(bundle.record.id)).toEqual(bundle.replay);
    blocked = true; await store.ready(); expect(store.status()).toBe('unreadable');
    expect(store.replay(bundle.record.id)).toEqual(bundle.replay); expect(disk.values.get(key)).toBe(raw);
    blocked = false; await store.ready(); expect(store.status()).toBe('ready'); expect(disk.values.get(key)).toBe(raw);
    const id = 'after-recovery'; expect(await store.add({ ...bundle, record: { ...bundle.record, id }, detail: { ...bundle.detail, id } }))
      .toEqual({ ok: true, persisted: true });
    expect(JSON.parse(String(mock.current)).runs.map((run: { id: string }) => run.id).sort()).toEqual([bundle.record.id, id].sort());
    expect(disk.values.has(key)).toBe(false);
  });
  it('local読取が一時失敗中でも正常DBには既読記録と新規を残し、読み取りの注意は消さない', async () => {
    const disk = quotaStorage(); let blocked = false;
    const source = { id: bundle.record.id, record: bundle.record, detail: bundle.detail, replay: serializeReplay(bundle.replay), sample: false };
    const key = RUN_JOURNAL_PREFIX + 'read-denied', raw = JSON.stringify({ order: 1, value: source }); disk.values.set(key, raw);
    mock.current = JSON.stringify({ version: 1, runs: [] });
    const store = createRunStore(disk, { databaseName: 'db-still-writable', localKeys() {
      if (blocked) throw new Error('temporarily denied'); return [...disk.values.keys()];
    }, removeLocalKey: name => { disk.values.delete(name); } });
    await store.ready(); blocked = true;
    const id = 'saved-to-db'; expect(await store.add({ ...bundle, record: { ...bundle.record, id }, detail: { ...bundle.detail, id } }))
      .toEqual({ ok: true, persisted: true });
    expect(store.status()).toBe('unreadable'); expect(disk.values.get(key)).toBe(raw);
    expect(JSON.parse(String(mock.current)).runs.map((run: { id: string }) => run.id).sort()).toEqual([bundle.record.id, id].sort());
    blocked = false; await store.ready(); expect(store.status()).toBe('ready');
    expect(store.load().runs).toHaveLength(2);
  });
  it('時計が戻ったjournalの1件も満杯のDBへ復帰する時に再生ごと残す', async () => {
    const disk = quotaStorage();
    const replay = serializeReplay(bundle.replay);
    mock.current = JSON.stringify({ version: 1, runs: Array.from({ length: MAX_STATS_RUNS }, (_, index) => {
      const id = `db-${index}`;
      return { id, record: { ...bundle.record, id }, detail: { ...bundle.detail, id },
        replay: index >= MAX_STATS_RUNS - 100 ? replay : null, sample: false, savedOrder: index + 1 };
    }) });
    const playedAt = '1970-01-01T00:00:00.000Z', id = 'rollback-journal';
    const options = { databaseName: 'clock-recovery', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    mock.mode = 'open';
    const fallback = createRunStore(disk, options); await fallback.ready();
    expect(await fallback.add({ ...bundle, record: { ...bundle.record, id, playedAt }, detail: { ...bundle.detail, id, playedAt } }))
      .toEqual({ ok: true, persisted: true });
    mock.mode = 'success';
    const restored = createRunStore(disk, options); await restored.ready();
    expect(restored.load().runs).toHaveLength(MAX_STATS_RUNS);
    expect(restored.load().runs.at(-1)?.id).toBe(id);
    expect(restored.replay(id)).toEqual(bundle.replay);
    expect(restored.get('db-0')).toBeNull();
    expect(await restored.add({ ...bundle, record: { ...bundle.record, id: 'next' }, detail: { ...bundle.detail, id: 'next' } }))
      .toEqual({ ok: true, persisted: true });
    const reopened = createRunStore(disk, options); await reopened.ready();
    expect(reopened.get(id)?.detail.playedAt).toBe(playedAt); expect(reopened.replay(id)).toEqual(bundle.replay);
    expect(reopened.load().runs.filter(row => row.id === id)).toHaveLength(1);
  });
  it('未保存A/Bの途中でBだけ失敗しても、次の再試行と読み戻しでは同じIDが1件になる', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    const options = { databaseName: 'partial-retry', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    const store = createRunStore(disk, options); await store.ready();
    const original = disk.setItem;
    const named = (id: string) => ({ ...bundle, record: { ...bundle.record, id }, detail: { ...bundle.detail, id } });
    disk.setItem = () => { throw new Error('denied'); };
    expect(await store.add(named('A'))).toEqual({ ok: true, persisted: false });
    disk.setItem = (key, value) => {
      if (JSON.parse(value).value?.id === 'B') throw new Error('B denied');
      original(key, value);
    };
    expect(await store.add(named('B'))).toEqual({ ok: true, persisted: false });
    expect([...disk.values.keys()].filter(key => key.startsWith(RUN_JOURNAL_PREFIX))).toHaveLength(1);
    disk.setItem = original;
    expect(await store.add(named('C'))).toEqual({ ok: true, persisted: true });
    const reload = createRunStore(disk, options); await reload.ready();
    expect(reload.load().runs.map(row => row.id)).toEqual(['A', 'B', 'C']);
    const rows = [...disk.values].filter(([key]) => key.startsWith(RUN_JOURNAL_PREFIX));
    expect(rows).toHaveLength(3);
    expect(rows.map(([, raw]) => JSON.parse(raw).value.id).sort()).toEqual(['A', 'B', 'C']);
  });

  it('一度未保存になったAも、次のBの保存成功後に読み戻せる', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    const options = { databaseName: 'retry-unsaved', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    const store = createRunStore(disk, options); await store.ready();
    const original = disk.setItem; disk.setItem = () => { throw new Error('temporarily denied'); };
    expect(await store.add(bundle)).toEqual({ ok: true, persisted: false });
    disk.setItem = original;
    const id = 'next-B';
    expect(await store.add({ ...bundle, record: { ...bundle.record, id }, detail: { ...bundle.detail, id } }))
      .toEqual({ ok: true, persisted: true });
    const reload = createRunStore(disk, options); await reload.ready();
    expect(reload.load().runs.map(row => row.id).sort()).toEqual([bundle.record.id, id].sort());
  });

  it('大きい再生の追加だけ拒否された時、予算内に戻せる既存再生は復元する', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    const options = { databaseName: 'restore-old-replay', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    const store = createRunStore(disk, options); await store.ready();
    const large = { ...bundle, replay: { ...bundle.replay, rulesVersion: 'v'.repeat(600_000) } };
    expect(await store.add(large)).toEqual({ ok: true, persisted: true });
    const before = new Map(disk.values), original = disk.setItem;
    disk.setItem = (key, value) => {
      if (!before.has(key) && disk.values.has(key)) throw new Error('replay write denied');
      original(key, value);
    };
    const id = 'new-summary';
    expect(await store.add({ ...large, record: { ...bundle.record, id }, detail: { ...bundle.detail, id } }))
      .toEqual({ ok: true, persisted: true, replayOmitted: 'unavailable' });
    for (const [key, raw] of before) expect(disk.values.get(key)).toBe(raw);
    const reload = createRunStore(disk, options); await reload.ready();
    expect(reload.load().runs).toHaveLength(2);
    expect(reload.replay(bundle.record.id)?.rulesVersion).toBe(large.replay.rulesVersion);
    expect(reload.get(id)).toMatchObject({ replay: null, replayOmitted: 'unavailable' });
  });

  it('新規キーが拒否された時は容量整理前の既存再生と原文を残す', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    const options = { databaseName: 'new-key-rejected', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    const store = createRunStore(disk, options); await store.ready();
    const large = { ...bundle, replay: { ...bundle.replay, rulesVersion: 'v'.repeat(600_000) } };
    expect(await store.add(large)).toEqual({ ok: true, persisted: true });
    const before = new Map(disk.values);
    const original = disk.setItem;
    disk.setItem = (key, value) => { if (!before.has(key)) throw new Error('QuotaExceededError'); original(key, value); };
    const id = 'new-rejected';
    expect(await store.add({ ...large, record: { ...bundle.record, id }, detail: { ...bundle.detail, id } }))
      .toEqual({ ok: true, persisted: false });
    expect(disk.values).toEqual(before);
    expect(store.status()).toBe('unsaved');
    expect(store.get(id)?.detail.id).toBe(id);
  });

  it('履歴の確保後に再生の追加が拒否されても、履歴と理由は読み戻せる', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    const original = disk.setItem;
    disk.setItem = (key, value) => {
      if (key.startsWith(RUN_JOURNAL_PREFIX) && disk.values.has(key)) throw new Error('write denied');
      original(key, value);
    };
    const options = { databaseName: 'replay-write-rejected', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    const store = createRunStore(disk, options); await store.ready();
    expect(await store.add(bundle)).toEqual({ ok: true, persisted: true, replayOmitted: 'unavailable' });
    const reload = createRunStore(disk, options); await reload.ready();
    expect(reload.get(bundle.record.id)).toMatchObject({ record: bundle.record, detail: bundle.detail, replay: null, replayOmitted: 'unavailable' });
  });

  it('journal満杯でも古い再生から外し、得点・設定と全件の統計を保存できる', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    disk.setItem(RUN_ARCHIVE_KEY, JSON.stringify({ version: 1, runs: [] }));
    disk.setItem('old-backup', 'keep-original');
    disk.setItem('other-feature', 'x'.repeat(1_500_000));
    const options = { databaseName: 'bounded-journal', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    const store = createRunStore(disk, options); await store.ready();
    // 形が正しい大きな再生。実際に長時間遊んだ記録という主張には使わない。
    for (let i = 0; i < 6; i++) {
      const id = `large-${i}`, playedAt = new Date(Date.UTC(2026, 10, 24, 0, i)).toISOString();
      expect(await store.add({ ...bundle, record: { ...bundle.record, id, playedAt },
        detail: { ...bundle.detail, id, playedAt }, replay: { ...bundle.replay, rulesVersion: 'v'.repeat(400_000) } }))
        .toEqual({ ok: true, persisted: true });
      const chars = [...disk.values].filter(([key]) => key.startsWith(RUN_JOURNAL_PREFIX))
        .reduce((sum, [key, value]) => sum + key.length + value.length, 0);
      expect(chars).toBeLessThanOrEqual(MAX_RUN_JOURNAL_CHARS);
      const data = defaultSaveData(); data.bestScore = 987654 + i; data.settings.volume = 33 + i;
      createSaveStore(disk).save(data);
      expect(createSaveStore(disk).load()).toMatchObject({ bestScore: 987654 + i, settings: { volume: 33 + i } });
    }
    const reloaded = createRunStore(disk, options); await reloaded.ready();
    expect(reloaded.load().runs).toHaveLength(6);
    expect(reloaded.get('large-0')).toMatchObject({ replay: null, replayOmitted: 'capacity', detail: { ...bundle.detail, id: 'large-0' } });
    expect(reloaded.replay('large-5')).not.toBeNull();
    expect(disk.values.get('old-backup')).toBe('keep-original');
    expect(disk.values.get(RUN_ARCHIVE_KEY)).toBe(JSON.stringify({ version: 1, runs: [] }));
  });

  it('再生1件だけでjournal上限を超えても履歴を残し、再生を外した理由を返す', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    const options = { databaseName: 'one-large-replay', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    const store = createRunStore(disk, options); await store.ready();
    expect(await store.add({ ...bundle, replay: { ...bundle.replay, rulesVersion: 'v'.repeat(1_010_000) } }))
      .toEqual({ ok: true, persisted: true, replayOmitted: 'capacity' });
    const reload = createRunStore(disk, options); await reload.ready();
    expect(reload.get(bundle.record.id)).toMatchObject({ replay: null, replayOmitted: 'capacity', record: bundle.record, detail: bundle.detail });
  });

  it('読めない原文だけで上限を超えている時は原文を残し、新しい記録は未保存にする', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    const key = RUN_JOURNAL_PREFIX + 'broken-original', raw = 'x'.repeat(MAX_RUN_JOURNAL_CHARS);
    disk.setItem(key, raw);
    const store = createRunStore(disk, { databaseName: 'full-corrupt', localKeys: () => [...disk.values.keys()],
      removeLocalKey: key => { disk.values.delete(key); } });
    await store.ready();
    expect(await store.add(bundle)).toEqual({ ok: true, persisted: false });
    expect(store.get(bundle.record.id)?.detail).toEqual(bundle.detail);
    expect(store.status()).toBe('unsaved'); expect(disk.values.get(key)).toBe(raw);
    expect([...disk.values.keys()].filter(key => key.startsWith(RUN_JOURNAL_PREFIX))).toEqual([key]);
  });

  it('読めないjournal原文は正常DB保存が成功しても削除しない', async () => {
    const disk = quotaStorage(); const key = RUN_JOURNAL_PREFIX + 'unreadable-nonce';
    const raw = JSON.stringify({ order: 1, value: { broken: true } }); disk.values.set(key, raw);
    const store = createRunStore(disk, { databaseName: 'keep-unreadable',
      localKeys: () => [...disk.values.keys()], removeLocalKey: key => { disk.values.delete(key); } });
    await store.ready();
    expect(await store.add(bundle)).toEqual({ ok: true, persisted: true });
    expect(disk.values.get(key)).toBe(raw);
    expect(JSON.parse(String(mock.current)).runs).toHaveLength(1);
  });

  it('DB既存Aとopen失敗中のBを復旧時に統合し、次のC保存でDBへまとめる', async () => {
    const disk = quotaStorage();
    const named = (id: string) => ({ ...bundle, record: { ...bundle.record, id }, detail: { ...bundle.detail, id } });
    const a = named('A'), b = named('B'), c = named('C');
    const initial = createRunStore(disk, { databaseName: 'recover' });
    await initial.ready(); expect(await initial.add(a)).toEqual({ ok: true, persisted: true });
    const masterA = mock.current;
    mock.mode = 'open';
    const fallback = createRunStore(disk, { databaseName: 'recover' });
    await fallback.ready(); expect(await fallback.add(b)).toEqual({ ok: true, persisted: true });
    expect(mock.current).toBe(masterA);
    mock.mode = 'success';
    const restored = createRunStore(disk, { databaseName: 'recover' }); await restored.ready();
    expect(restored.load().runs.map(row => row.id).sort()).toEqual(['A', 'B']);
    expect(await restored.add(c)).toEqual({ ok: true, persisted: true });
    expect(JSON.parse(String(mock.current)).runs.map((row: { id: string }) => row.id).sort()).toEqual(['A', 'B', 'C']);
  });
  it('列挙可能portの同時fallback追記を両方残し、DB保存成功後だけjournalを消す', async () => {
    const disk = quotaStorage();
    const prior = JSON.stringify({ version: 1, runs: [] }); disk.values.set(RUN_ARCHIVE_KEY, prior);
    disk.values.set('unrelated-old-key', 'keep');
    const options = { databaseName: 'journal-recover', localKeys: () => [...disk.values.keys()],
      removeLocalKey: (key: string) => { disk.values.delete(key); } };
    const named = (id: string) => ({ ...bundle, record: { ...bundle.record, id }, detail: { ...bundle.detail, id } });
    mock.mode = 'open'; const first = createRunStore(disk, options), second = createRunStore(disk, options);
    await Promise.all([first.ready(), second.ready()]); first.load(); second.load();
    expect(await Promise.all([first.add(named('journal-A')), second.add(named('journal-B'))]))
      .toEqual([{ ok: true, persisted: true }, { ok: true, persisted: true }]);
    expect(disk.values.get(RUN_ARCHIVE_KEY)).toBe(prior);
    const pending = [...disk.values.keys()].filter(key => key.startsWith(RUN_JOURNAL_PREFIX));
    expect(pending).toHaveLength(2);
    const reload = createRunStore(disk, options); await reload.ready();
    expect(reload.load().runs.map(row => row.id).sort()).toEqual(['journal-A', 'journal-B']);
    mock.mode = 'success'; const restored = createRunStore(disk, options); await restored.ready();
    expect(restored.load().runs).toHaveLength(2);
    expect([...disk.values.keys()].filter(key => key.startsWith(RUN_JOURNAL_PREFIX))).toHaveLength(2);
    expect(await restored.add(named('journal-C'))).toEqual({ ok: true, persisted: true });
    expect(JSON.parse(String(mock.current)).runs.map((row: { id: string }) => row.id).sort())
      .toEqual(['journal-A', 'journal-B', 'journal-C']);
    expect([...disk.values.keys()].filter(key => key.startsWith(RUN_JOURNAL_PREFIX))).toEqual([]);
    expect(disk.values.get(RUN_ARCHIVE_KEY)).toBe(prior);
    expect(disk.values.get('unrelated-old-key')).toBe('keep');
  });

  it('open error時はlocalへ保存し、新しいstoreから読み戻せる', async () => {
    mock.mode = 'open'; const disk = quotaStorage();
    const store = createRunStore(disk, { databaseName: 'open-fallback' });
    await store.ready(); expect(await store.add(bundle)).toEqual({ ok: true, persisted: true });
    expect(disk.values.has(RUN_ARCHIVE_KEY)).toBe(true);
    const reloaded = createRunStore(disk, { databaseName: 'open-fallback' });
    await reloaded.ready(); expect(reloaded.replay(bundle.record.id)).toEqual(bundle.replay);
  });
  it('transaction失敗はlocal主キーを書かず、メモリとunsaved状態を残す', async () => {
    mock.mode = 'transaction'; const disk = quotaStorage();
    const store = createRunStore(disk, { databaseName: 'put-failed' }); await store.ready();
    expect(await store.add(bundle)).toEqual({ ok: true, persisted: false });
    expect(store.get(bundle.record.id)?.detail).toEqual(bundle.detail);
    expect(store.status()).toBe('unsaved'); expect(disk.values.has(RUN_ARCHIVE_KEY)).toBe(false);
  });
  it('DB成功時はlocal mirrorを作らず、最高点と設定用の保存容量を残す', async () => {
    const disk = quotaStorage();
    const mirror = JSON.stringify({ version: 1, runs: [{ id: bundle.record.id, record: bundle.record,
      detail: bundle.detail, replay: serializeReplay(bundle.replay), sample: false }] });
    // 旧mirrorがあると空きが8byteになる容量。mirrorが無ければ通常保存が収まる。
    const padding = 'p';
    const paddingChars = Math.floor(disk.maxBytes / 2) - padding.length - RUN_ARCHIVE_KEY.length - mirror.length - 4;
    disk.setItem(padding, 'x'.repeat(paddingChars));
    const store = createRunStore(disk, { databaseName: 'no-mirror' }); await store.ready();
    expect(await store.add(bundle)).toEqual({ ok: true, persisted: true });
    expect(mock.current).toBeDefined(); expect(disk.values.has(RUN_ARCHIVE_KEY)).toBe(false);
    const data = defaultSaveData(); data.bestScore = 98765; data.settings.volume = 23; data.settings.sfx = false;
    createSaveStore(disk).save(data);
    expect(disk.values.has(SAVE_KEY)).toBe(true);
    const reloaded = createSaveStore(disk).load();
    expect(reloaded.bestScore).toBe(98765); expect(reloaded.settings).toMatchObject({ volume: 23, sfx: false });
  });
});
