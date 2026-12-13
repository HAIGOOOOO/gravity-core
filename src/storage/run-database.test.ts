import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRunDatabase, RUN_DATABASE_OPEN_TIMEOUT_MS, RUN_DATABASE_TRANSACTION_TIMEOUT_MS, isRunDatabaseOpenError } from './run-database';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
function pendingOpen() {
  const close = vi.fn();
  const request = { result: { close, objectStoreNames: { contains: () => true } }, error: new Error('open failed'),
    onsuccess: null as (() => void) | null, onerror: null as (() => void) | null, onblocked: null as (() => void) | null };
  vi.stubGlobal('indexedDB', { open: vi.fn(() => request) });
  return { request, close };
}
describe('記録DBを開く失敗を区別する', () => {
  it.each(['read', 'update'] as const)('%sは無応答でも3秒でopen errorになり、遅い成功を閉じる', async (method) => {
    vi.useFakeTimers(); const { request, close } = pendingOpen();
    const db = createRunDatabase(`timeout-${method}`);
    let settled = false;
    const result = (method === 'read' ? db.read() : db.update(() => ({ result: true })))
      .then(() => { settled = true; return null; }, error => { settled = true; return error as unknown; });
    expect(RUN_DATABASE_OPEN_TIMEOUT_MS).toBe(3000);
    await vi.advanceTimersByTimeAsync(2999); expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1); expect(isRunDatabaseOpenError(await result)).toBe(true);
    request.onsuccess?.(); expect(close).toHaveBeenCalledOnce();
  });
  it.each(['throw', 'error', 'blocked'] as const)('%sはopen errorとして拒否する', async (failure) => {
    const { request } = pendingOpen();
    if (failure === 'throw') vi.stubGlobal('indexedDB', { open() { throw new Error('unavailable'); } });
    const result = createRunDatabase(failure).read().catch(error => error as unknown);
    if (failure === 'error') request.onerror?.();
    if (failure === 'blocked') request.onblocked?.();
    expect(isRunDatabaseOpenError(await result)).toBe(true);
  });
  it('開けた後のtransaction失敗はopen errorにしない', async () => {
    const { request } = pendingOpen();
    const failure = new Error('transaction denied');
    Object.assign(request.result, { transaction() { throw failure; } });
    const result = createRunDatabase('transaction').read().catch(error => error as unknown);
    request.onsuccess?.();
    expect(await result).toBe(failure);
    expect(isRunDatabaseOpenError(await result)).toBe(false);
  });
});

function pendingTransaction() {
  const requests = ['before', 'backup'].map(result => ({ result, onsuccess: null as (() => void) | null }));
  let index = 0;
  const put = vi.fn(), abort = vi.fn();
  const tx = { error: null, oncomplete: null as (() => void) | null, onabort: null as (() => void) | null,
    onerror: null as (() => void) | null, abort, objectStore: () => ({ get: () => requests[index++], put }) };
  const { request, close } = pendingOpen();
  Object.assign(request.result, { transaction: () => tx });
  return { request, close, tx, put, abort, requests };
}
describe('開いた後の読込と保存にも期限を付ける', () => {
  it.each(['read', 'update'] as const)('%sの読込が返らなければ3秒で中断し、遅い読込から書き込まない', async method => {
    vi.useFakeTimers(); const pending = pendingTransaction();
    const transform = vi.fn(() => ({ result: true, write: 'after', currentIsValid: true }));
    const database = createRunDatabase(method);
    let settled = false;
    const result = (method === 'read' ? database.read() : database.update(transform))
      .catch(error => { settled = true; return error as Error; });
    pending.request.onsuccess?.(); await vi.advanceTimersByTimeAsync(0);
    expect(RUN_DATABASE_TRANSACTION_TIMEOUT_MS).toBe(3000);
    await vi.advanceTimersByTimeAsync(2999); expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const failure = await result;
    expect(failure).toBeInstanceOf(Error); expect(isRunDatabaseOpenError(failure)).toBe(false);
    expect(pending.abort).toHaveBeenCalledOnce(); expect(pending.close).toHaveBeenCalledOnce();
    for (const request of pending.requests) request.onsuccess?.();
    pending.tx.oncomplete?.(); pending.tx.onabort?.();
    expect(transform).not.toHaveBeenCalled(); expect(pending.put).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('put後にcompleteもabortも来なくても期限で中断し、次の操作は新しい接続で行う', async () => {
    vi.useFakeTimers(); const pending = pendingTransaction(); const database = createRunDatabase('write');
    const result = database.update(() => ({ result: 'saved', write: 'after', currentIsValid: true })).catch(error => error as Error);
    pending.request.onsuccess?.(); await vi.advanceTimersByTimeAsync(0);
    pending.requests.forEach(request => request.onsuccess?.());
    expect(pending.put.mock.calls).toEqual([['before', 'backup'], ['after', 'current']]);
    await vi.advanceTimersByTimeAsync(3000); expect(await result).toBeInstanceOf(Error);
    expect(pending.abort).toHaveBeenCalledOnce(); expect(pending.close).toHaveBeenCalledOnce();
    pending.tx.oncomplete?.();
    const next = pendingTransaction(); const retry = database.read();
    next.request.onsuccess?.(); await vi.advanceTimersByTimeAsync(0);
    next.requests.forEach(request => request.onsuccess?.()); next.tx.oncomplete?.();
    expect(await retry).toEqual({ current: 'before', backup: 'backup' });
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(['complete', 'abort', 'transform'] as const)('%sの完了で期限を片づけ、後から接続を閉じない', async outcome => {
    vi.useFakeTimers(); const pending = pendingTransaction(); const database = createRunDatabase('clean');
    const result = database.update(() => { if (outcome === 'transform') throw new Error('transform'); return { result: true }; })
      .catch(error => error as Error);
    pending.request.onsuccess?.(); await vi.advanceTimersByTimeAsync(0);
    if (outcome === 'abort') pending.tx.onabort?.();
    else { pending.requests.forEach(request => request.onsuccess?.()); if (outcome === 'complete') pending.tx.oncomplete?.(); }
    expect(await result).toEqual(outcome === 'complete' ? true : expect.any(Error));
    await vi.advanceTimersByTimeAsync(3000); expect(pending.close).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
