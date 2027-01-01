import { describe, expect, it } from 'vitest';
import { createDailyChallenge, type DailyRun } from './daily';
import type { DailyAccess } from './daily-ledger';

const key = 'gravity-core:demo:daily:v2';
const time = Date.UTC(2026, 11, 20, 14, 59, 59, 999);
async function setup() {
  const map = new Map<string, string>();
  let denied = false;
  const store = {
    getItem(k: string) {
      if (denied) throw Error();
      return map.get(k) ?? null;
    },
    setItem(k: string, v: string) { map.set(k, v); },
  };
  let tail = Promise.resolve<unknown>(undefined);
  const serial = { request: (_name: string, fn: () => unknown) => tail = tail.then(fn) } as DailyAccess['lock'];
  const open = (lock: DailyAccess['lock'] = serial) => createDailyChallenge(store, { demo: true, lock });
  const api = open(), run = (await api.reserve(time, 'record-a'))!;
  const done = { endedAtMs: time + 1, recordId: run.recordId, score: 17 };
  const original = map.get(key)!;
  return { open, api, run, original, map, done, deny: (value: boolean) => { denied = value; } };
}

describe('保存された本番とタブの照合', () => {
  it('0時をまたいでも開始した日を照合し、次の日の予約を触らない', async () => {
    const { api, open, run, map } = await setup();
    const next = (await open().reserve(time + 1, 'record-b'))!;
    const raw = map.get(key);
    expect(await api.inspectReservation(run)).toBe('owned');
    expect(await api.inspectReservation(next)).toBe('owned');
    expect(await api.inspectReservation({ ...run, dateKey: next.dateKey, seed: next.seed })).toBe('lost');
    expect(map.get(key)).toBe(raw);
  });

  it.each(['reservationId', 'recordId'])('%sだけが更新されたら古いタブは保存できない', async field => {
    const { api, run, map, original, done } = await setup();
    const data = JSON.parse(original);
    data.started[run.dateKey][field] = 'another';
    const raw = JSON.stringify(data);
    map.set(key, raw);
    expect(await api.inspectReservation(run)).toBe('lost');
    expect(await api.finish(run, done)).toBe(false);
    expect(map.get(key)).toBe(raw);
  });

  it('日付・シード・練習・ID欠落を拒み、消えた予約を復元しない', async () => {
    const { api, run, map } = await setup();
    const wrong: DailyRun[] = [{ ...run, seed: run.seed + 1 }, { ...run, dateKey: '2026-12-32' },
      { ...run, mode: 'practice' }, { ...run, recordId: undefined }, { ...run, reservationId: undefined }];
    for (const changed of wrong) expect(await api.inspectReservation(changed)).toBe('lost');
    map.delete(key);
    expect(await api.inspectReservation(run)).toBe('lost');
    expect(map.has(key)).toBe(false);
  });

  it('別タブとの完了競合は1件。再送した記録と別の完了を区別', async () => {
    const { api, run, open, done, map } = await setup();
    const other = open();
    expect(await Promise.all([api.finish(run, done), other.finish(run, done)])).toEqual([true, false]);
    const raw = map.get(key);
    expect(await other.inspectReservation(run)).toBe('completed');
    expect(await api.inspectReservation({ ...run, recordId: 'other' })).toBe('otherCompleted');
    expect(await other.finish(run, { ...done, score: 88 })).toBe(false);
    expect(map.get(key)).toBe(raw);
  });

  it('読取・排他拒否の間は以前読めた予約を信用しない', async () => {
    const { api, run, open, deny, map, original } = await setup();
    expect(await api.inspectReservation(run)).toBe('owned');
    deny(true);
    expect(await api.inspectReservation(run)).toBe('unknown');
    expect(api.status()).toBe('read');
    deny(false);
    expect(await api.inspectReservation(run)).toBe('owned');
    expect(await open(null).inspectReservation(run)).toBe('unknown');
    expect(map.get(key)).toBe(original);
  });

  it.each(['{', '{"version":3}'])('読めない原文を変更しない %s', async raw => {
    const { api, run, map } = await setup();
    map.set(key, raw);
    expect(await api.inspectReservation(run)).toBe('unknown');
    expect(map.get(key)).toBe(raw);
  });

  it('ロック待機中の引数変更は無視し、取得時の台帳で照合する', async () => {
    const { api, open, run, done } = await setup();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const late = open({ request: (_name: string, fn: () => unknown) => gate.then(fn) } as DailyAccess['lock']);
    const mutable = { ...run }, result = late.inspectReservation(mutable);
    mutable.recordId = 'another';
    expect(await api.finish(run, done)).toBe(true);
    release();
    expect(await result).toBe('completed');
  });
});
