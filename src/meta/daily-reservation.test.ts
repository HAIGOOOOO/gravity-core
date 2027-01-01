import { describe, expect, it, vi } from 'vitest';
import { createAutoPlay } from '../fixtures';
import { createDailyChallenge, dailySeed, type DailyRun } from './daily';
import type { DailyAccess } from './daily-ledger';

const midnight = Date.UTC(2026, 11, 19, 15);
const day = midnight - 1;
const key = 'gravity-core:daily:v2', legacy = 'gravity-core:daily:v1';
function fixture(raw: string | null = null) {
  const entries = new Map<string, string>();
  if (raw !== null) entries.set(key, raw);
  const store = {
    getItem: (k: string) => entries.get(k) ?? null,
    setItem: (k: string, value: string) => { entries.set(k, value); },
  };
  let tail = Promise.resolve<unknown>(undefined);
  const lock = { request: (_name: string, callback: () => unknown) => tail = tail.then(callback) } as DailyAccess['lock'];
  return { store, entries, open: () => createDailyChallenge(store, { lock }) };
}

describe('開始時に使う日替わり枠', () => {
  it('同期の本体で開始直後に閉じても翌日まで練習。0点完了とは別', () => {
    const { open } = fixture();
    const run = open().begin(day);
    const again = open();
    expect(run.mode).toBe('official');
    expect(again.begin(day).mode).toBe('practice');
    expect(again.info(day)).toMatchObject({ officialStarted: true, officialDone: false, streak: 0, official: null });
    expect(again.history()).toHaveLength(0);
    expect(again.completeOfficial(run, { score: 0, endedAtMs: midnight })).toBe(true);
    expect(open().info(midnight)).toMatchObject({ officialStarted: false, streak: 1 });
  });

  it('同じ日の初期キューとシードは別の保存先でも同じ', async () => {
    const a = (await fixture().open().reserve(day, 'one'))!;
    const b = (await fixture().open().reserve(day - 80_000_000, 'two'))!;
    expect(a.seed).toBe(dailySeed('2026-12-19'));
    expect(b.seed).toBe(a.seed);
    const queue = (run: DailyRun) => createAutoPlay(run.seed).sim.getSnapshot().nextQueue;
    expect(queue(a)).toEqual(queue(b));
  });

  it('同時開始は一方のみ。翌日を先に完了しても遅着結果を開始日に結ぶ', async () => {
    const { open } = fixture();
    const a = open(), b = open();
    const [run, refused] = await Promise.all([a.reserve(day, 'one'), b.reserve(day, 'two')]);
    expect(refused).toBeNull();
    expect(run!.recordId).toBe('one');
    expect(await b.reserve(midnight, 'one')).toBeNull();
    const next = await b.reserve(midnight, 'two');
    expect(await b.finish(next!, { score: 90, endedAtMs: midnight + 1, recordId: 'two' })).toBe(true);
    expect(b.info(midnight).streak).toBe(1);
    const end = { score: 50, endedAtMs: midnight + 2, recordId: 'one' };
    expect(await Promise.all([a.finish(run!, end), b.finish(run!, end)])).toEqual([true, false]);
    expect(open().history().map(r => [r.dateKey, r.recordId, r.score])).toEqual([
      ['2026-12-20', 'two', 90], ['2026-12-19', 'one', 50],
    ]);
    expect(open().info(midnight).streak).toBe(2);
  });

  it('同日・同seedでも別予約、練習、別記録、時刻逆行、負点を受けない', async () => {
    const { open } = fixture(), daily = open();
    const run = (await daily.reserve(day, 'a'))!;
    const end = { score: 1, endedAtMs: day, recordId: 'a' };
    expect(await daily.finish({ ...run, reservationId: 'other' }, end)).toBe(false);
    expect(await daily.finish({ ...run, seed: run.seed + 1 }, end)).toBe(false);
    expect(await daily.finish(daily.beginPractice(day), end)).toBe(false);
    expect(daily.completeOfficial(run, { ...end, recordId: undefined })).toBe(false);
    for (const bad of [{ recordId: 'other' }, { endedAtMs: day - 1 }, { score: -1 }, { score: NaN }]) {
      expect(await daily.finish(run, { ...end, ...bad })).toBe(false);
    }
    expect(open().history()).toEqual([]);
    expect(await daily.finish(run, end)).toBe(true);
  });

  it('v1完了はIDを捏造せず保持し、次の日の開始時だけ移行', async () => {
    const raw = JSON.stringify({ version: 1, official: { '2026-12-19': { score: 9, playedAtMs: day } } });
    const { entries, open } = fixture();
    entries.set(legacy, raw);
    const daily = open();
    expect(await daily.reserve(day, 'rejected')).toBeNull();
    expect(entries.get(legacy)).toBe(raw);
    expect(entries.has(key)).toBe(false);
    expect(await daily.reserve(midnight, 'new')).not.toBeNull();
    expect(JSON.parse(entries.get(key)!).version).toBe(2);
    expect(entries.get(legacy)).toBe(raw);
    expect(open().recordAt('2026-12-19')).toEqual({ dateKey: '2026-12-19', score: 9, playedAtMs: day });
  });

  it('旧タブが後で書いた別の日だけを取り込み、新しい予約・結果を残す', async () => {
    const { entries, open } = fixture();
    const run = (await open().reserve(midnight, 'new'))!;
    const v2 = entries.get(key);
    const raw = JSON.stringify({ version: 1, official: {
      '2026-12-19': { score: 30, playedAtMs: day },
      '2026-12-20': { score: 99, playedAtMs: midnight },
    } });
    entries.set(legacy, raw);
    expect(open().info(midnight)).toMatchObject({ officialStarted: true, officialDone: false, streak: 1 });
    expect(entries.get(key)).toBe(v2);
    expect(await open().finish(run, { recordId: 'new', endedAtMs: midnight, score: 50 })).toBe(true);
    expect(open().history().map(r => r.score)).toEqual([50, 30]);
    expect(entries.get(legacy)).toBe(raw);
  });

  it.each(['{', '{"version":4}', '{"version":2,"official":{},"started":{"2026-12-19":{}}}'])(
    '読めない保存 %s を書き換えない', async raw => {
      const { open, entries } = fixture(raw);
      expect(await open().reserve(day, 'id')).toBeNull();
      expect(entries.get(key)).toBe(raw);
    });

  it('読込・書込拒否なら開始を返さず、回復後は保存済みの日付から判断する', async () => {
    const { open, store, entries } = fixture(), daily = open();
    const { getItem, setItem } = store;
    store.getItem = () => { throw Error(); };
    expect(await daily.reserve(day, 'a')).toBeNull();
    expect(daily.status()).toBe('read');
    store.getItem = getItem;
    store.setItem = () => { throw Error(); };
    expect(await daily.reserve(day, 'b')).toBeNull();
    expect(daily.status()).toBe('write');
    expect(entries.size).toBe(0);
    store.setItem = setItem;
    const run = await daily.reserve(day, 'c');
    const raw = entries.get(key), end = { score: 6, endedAtMs: day, recordId: 'c' };
    store.setItem = () => {};
    expect(await daily.finish(run!, end)).toBe(false);
    expect(entries.get(key)).toBe(raw);
    store.setItem = setItem;
    expect(open().begin(day).mode).toBe('practice');
    expect(await daily.finish(run!, end)).toBe(true);
  });

  it('Web Locks が無い、または拒否された時に同期へ落とさない', async () => {
    const { store, entries } = fixture();
    for (const lock of [null, { request: async () => { throw Error(); } }]) {
      const daily = createDailyChallenge(store, { lock });
      expect(await daily.reserve(day, 'id')).toBeNull();
      expect(daily.status()).toBe('locked');
    }
    expect(entries.size).toBe(0);
  });

  it('番号生成が使えない端末では例外を投げず本番を消費しない', async () => {
    const { open, entries } = fixture(), daily = open();
    try {
      for (const crypto of [{}, { randomUUID() { throw Error(); } }]) {
        vi.stubGlobal('crypto', crypto);
        expect(daily.begin(day).mode).toBe('practice');
        expect(await daily.reserve(day, 'a')).toBeNull();
        expect(daily.status()).toBe('identity');
      }
      expect(entries.size).toBe(0);
    } finally { vi.unstubAllGlobals(); }
  });
});
