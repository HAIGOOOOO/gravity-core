import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSimulation } from '../game/simulation';
import { createReplayRecord } from '../replay/record';
import { createRunRecorder } from './recorder';
import { createRunStore } from './runs';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function database() {
  const values = new Map<string, unknown>();
  const behavior = { readStalls: false, writeStalls: false };
  const abort = vi.fn(), close = vi.fn();
  vi.stubGlobal('indexedDB', { open() {
    const request = { onsuccess: null as (() => void) | null,
      result: { objectStoreNames: { contains: () => true }, close,
        transaction(_store: string, mode: string) {
          const stalled = mode === 'readonly' ? behavior.readStalls : behavior.writeStalls;
          let reads = 0, aborted = false;
          const writes = new Map<string, unknown>();
          const tx = { oncomplete: null as (() => void) | null, onabort: null as (() => void) | null,
            error: null, abort() { aborted = true; abort(); writes.clear(); tx.onabort?.(); },
            objectStore: () => ({
              get(key: string) {
                const record = { result: values.get(key), onsuccess: null as (() => void) | null };
                queueMicrotask(() => {
                  if (aborted) return;
                  record.onsuccess?.();
                  if (++reads === 2 && !stalled) queueMicrotask(() => {
                    if (aborted) return;
                    for (const [name, value] of writes) values.set(name, value);
                    tx.oncomplete?.();
                  });
                });
                return record;
              },
              put(value: unknown, key: string) { writes.set(key, value); },
            }),
          };
          return tx;
        },
      },
    };
    queueMicrotask(() => request.onsuccess?.());
    return request;
  } });
  return { behavior, values, abort, close };
}

function fixture(id: string) {
  const sim = createSimulation(7), recorder = createRunRecorder();
  const final = sim.getSnapshot();
  const detail = recorder.finish(final, { id, playedAt: '2026-11-30T00:00:00.000Z', gameVersion: 'test' });
  return { record: { ...detail, name: 'TEST' }, detail, replay: createReplayRecord(sim), final };
}
function port() {
  const values = new Map([['gravity-core:v1', 'keep-settings']]);
  return { values, getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => { values.set(key, value); }) };
}

describe('RunStoreは実際のDB待機の時間切れ後も再試行できる', () => {
  it('readのcompleteが来なければ3秒で読込不可となり、次のreadyで再接続する', async () => {
    vi.useFakeTimers(); const db = database(); db.behavior.readStalls = true;
    const disk = port(), store = createRunStore(disk, { databaseName: 'read-timeout' });
    const pending = store.ready(); await vi.advanceTimersByTimeAsync(3000); await pending;
    expect(store.status()).toBe('unreadable'); expect(db.abort).toHaveBeenCalledOnce();
    expect(db.close).toHaveBeenCalledOnce(); expect(disk.setItem).not.toHaveBeenCalled();
    db.behavior.readStalls = false;
    await store.ready(); expect(store.status()).toBe('ready');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('addのcompleteが来なければ未保存を返し、DB原文と設定を保ち、次の保存でA/Bを各1件残す', async () => {
    vi.useFakeTimers(); const db = database(), disk = port();
    const store = createRunStore(disk, { databaseName: 'write-timeout' }); await store.ready();
    const a = fixture('A'), b = fixture('B'); db.behavior.writeStalls = true;
    const pending = store.add(a); await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toEqual({ ok: true, persisted: false });
    expect(store.status()).toBe('unsaved'); expect(store.replay('A')).toEqual(a.replay);
    expect(db.values.size).toBe(0); expect(db.abort).toHaveBeenCalledOnce();
    expect(disk.setItem).not.toHaveBeenCalled(); expect(disk.values.get('gravity-core:v1')).toBe('keep-settings');
    db.behavior.writeStalls = false;
    expect(await store.add(b)).toEqual({ ok: true, persisted: true });
    const reopened = createRunStore(disk, { databaseName: 'write-timeout' }); await reopened.ready();
    expect(reopened.load().runs.map(row => row.id)).toEqual(['A', 'B']);
    expect(reopened.replay('A')).toEqual(a.replay); expect(reopened.replay('B')).toEqual(b.replay);
    expect(vi.getTimerCount()).toBe(0);
  });
});
