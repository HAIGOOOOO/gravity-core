import { describe, expect, it } from 'vitest';
import { createDailyChallenge, dailySeed, jstDateKey } from './daily';
import type { DailyAccess } from './daily-ledger';
import { DEMO_LEDGER, DEMO_REPLAY, REPLAY_BUDGET, demoReplays } from './daily-demo-replays';
import { createReplayRecord, serializeReplay } from '../replay/record';
import { createSimulation } from '../game/simulation';

const normal = ['gravity-core:daily:v1', 'gravity-core:daily:v2', 'gravity-core:runs:v1', 'gravity-core:demo:daily:other'];
const now = Date.UTC(2026, 11, 1);
const day = (i: number) => now + i * 86400000;
const id = (i: number) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const key = (i: number) => DEMO_REPLAY + id(i);
function sample(i: number) {
  const dateKey = jstDateKey(day(i));
  const result = { dateKey, score: i, playedAtMs: day(i), recordId: id(i) };
  // 保管の境界を調べる検査用データ。実際の終了と再計算は見本の通し検査で確認する。
  const record = { ...createReplayRecord(createSimulation(dailySeed(dateKey))), finalScore: i, phase: 'over' as const };
  return { result, record, raw: serializeReplay(record) };
}

async function fixture(count = 1) {
  const data = new Map(normal.map(k => [k, '保護']));
  let tail = Promise.resolve<unknown>(undefined);
  const lock = { request: (name: string, action: () => unknown) => {
    expect(name).toBe(DEMO_LEDGER);
    return tail = tail.then(action, action);
  } } as DailyAccess['lock'];
  const port = {
    keys: () => [...data.keys()],
    getItem: (k: string) => data.get(k) ?? null,
    removeItem: (k: string) => { data.delete(k); },
    setItem: (k: string, value: string) => { data.set(k, value); },
  };
  const daily = createDailyChallenge(port, { demo: true, lock });
  const finish = async (i: number) => {
    const run = await daily.reserve(day(i), id(i));
    expect(await daily.finish(run!, { recordId: id(i), score: i, endedAtMs: day(i) })).toBe(true);
  };
  for (let i = 0; i < count; i++) await finish(i);
  const open = () => demoReplays(port, lock);
  return { port, data, daily, finish, open, shelf: open() };
}

describe('日替わり見本の再生保管', () => {
  it('旧見本から30日分を読み、先週の同じ曜日まで8件を残す。予約と通常保存を変更しない', async () => {
    const { data, daily, shelf } = await fixture(30);
    for (let i = 0; i < 30; i++) data.set(key(i), sample(i).raw);
    await daily.reserve(day(30), id(30));
    data.set(key(30), sample(30).raw);
    data.set(key(31), sample(31).raw);
    const before = data.get(DEMO_LEDGER);
    expect(await shelf.tidy()).toBe(true);
    expect(data.get(DEMO_LEDGER)).toBe(before);
    expect([...data.keys()].filter(k => k.startsWith(DEMO_REPLAY))).toEqual([22,23,24,25,26,27,28,29,30].map(key));
    expect(shelf.read(sample(22).result).state).toBe('ready');
    expect(normal.every(k => data.get(k) === '保護')).toBe(true);
  });

  it('2タブが同じ結果を再送しても1件。別の内容、時刻、ID、得点は拒む', async () => {
    const { data, shelf, open } = await fixture();
    const { result, record } = sample(0);
    expect(await Promise.all([shelf.save(result, record), open().save(result, record)])).toEqual([true, true]);
    const saved = data.get(key(0));
    expect(JSON.parse(saved!).recordId).toBe(id(0));
    expect(await shelf.save(result, { ...record, finalHash: 'another' })).toBe(false);
    expect(await shelf.save({ ...result, playedAtMs: now + 1 }, record)).toBe(false);
    expect(await shelf.save({ ...result, recordId: id(1) }, record)).toBe(false);
    expect(await shelf.save(result, { ...record, finalScore: 123 })).toBe(false);
    expect(data.get(key(0))).toBe(saved);
  });

  it('見本を開いた後に届いた結果は台帳を読み直して判定。遅れた9件目は得点だけ', async () => {
    const { daily, shelf, finish } = await fixture(0);
    const late = await daily.reserve(now, id(0));
    for (let i = 1; i <= 8; i++) await finish(i);
    expect(await daily.finish(late!, { recordId: id(0), score: 0, endedAtMs: day(9) })).toBe(true);
    expect(await shelf.save(sample(0).result, sample(0).record)).toBe(false);
    expect(await shelf.save(daily.recordAt(jstDateKey(now))!, sample(0).record)).toBe(false);
    expect(daily.history()).toHaveLength(9);
    expect(await shelf.save(sample(8).result, sample(8).record)).toBe(true);
  });

  it.each(['{', '{"version":3}', null])('台帳が壊れた・未来版・消去済みなら整理しない %j', async raw => {
    const { shelf, data } = await fixture();
    if (raw === null) data.delete(DEMO_LEDGER); else data.set(DEMO_LEDGER, raw);
    data.set(key(1), sample(1).raw);
    const before = new Map(data);
    expect(await shelf.tidy()).toBe(false);
    expect(await shelf.save(sample(0).result, sample(0).record)).toBe(false);
    expect(data).toEqual(before);
  });

  it('破損・未来形式・不明項目・記録ID違いの原文は整理でも新規保存でも触らない', async () => {
    const { shelf, data } = await fixture();
    const { result, record } = sample(0);
    for (const raw of ['{', JSON.stringify({ ...record, format: 7 }), JSON.stringify({ ...record, extra: 1 }),
      JSON.stringify({ ...record, recordId: id(4) })]) {
      data.set(key(0), raw); data.set(key(1), raw);
      expect(shelf.read(result).state).toBe('invalid');
      expect(await shelf.save(result, record)).toBe(false);
      expect(await shelf.tidy()).toBe(true);
      expect([data.get(key(0)), data.get(key(1))]).toEqual([raw, raw]);
    }
  });

  it('旧UUIDの孤立再生でも統計に未知の項目があれば原文を残す', async () => {
    const { data, shelf } = await fixture();
    const { record } = sample(1);
    const future = { ...record, stats: { ...record.stats, futureField: { keep: 'original' } } };
    const raw = serializeReplay(future);
    const orphan = DEMO_REPLAY + 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    expect(raw).toContain('futureField');
    data.set(orphan, raw);
    data.set(key(2), sample(2).raw);
    expect(await shelf.tidy()).toBe(true);
    expect(data.get(orphan)).toBe(raw);
    expect(data.has(key(2))).toBe(false);
  });

  it('未圧縮の入力に未知の項目がある場合も整理で落とさない', async () => {
    const { data, shelf } = await fixture();
    const input = { tick: 0, originAngleRadians: 0, vx: 1, vy: 0, future: { keep: true } };
    const raw = JSON.stringify({ ...sample(1).record, inputs: [input] });
    data.set(key(1), raw);
    expect(await shelf.tidy()).toBe(true);
    expect(data.get(key(1))).toBe(raw);
  });

  it('欠落、旧ルール、別の日の再生、読み取り拒否を区別する', async () => {
    const { shelf, data, port } = await fixture();
    const { result, record } = sample(0);
    expect(shelf.read(result).state).toBe('missing');
    data.set(key(0), serializeReplay({ ...record, rulesVersion: 'old' }));
    expect(shelf.read(result).state).toBe('rules');
    data.set(key(0), sample(1).raw);
    expect(shelf.read(result).state).toBe('invalid');
    port.getItem = () => { throw Error(); };
    expect(shelf.read(result).state).toBe('read');
  });

  it.each(['read', 'write', 'ignored', 'verify', 'lock'])('拒否されても以前の再生と今回の得点を守る %s', async failure => {
    const { port, data, shelf } = await fixture(9);
    for (let i = 0; i < 8; i++) data.set(key(i), sample(i).raw);
    const before = new Map(data);
    const { result, record } = sample(8);
    port.getItem = k => {
      if ((failure === 'read' && k === key(7)) || (failure === 'verify' && k === key(8) && data.has(k))) throw Error();
      return data.get(k) ?? null;
    };
    if (failure === 'ignored') port.setItem = () => {};
    if (failure === 'write') port.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); };
    expect(await (failure === 'lock' ? demoReplays(port, null) : shelf).save(result, record)).toBe(false);
    for (const [k,v] of before) expect(data.get(k)).toBe(v);
    expect(data.has(key(8))).toBe(failure === 'verify');
  });

  it('削除拒否のまま増やし続けず、回復後に整理できる', async () => {
    const { data, port, shelf, finish } = await fixture(9);
    for (let i = 0; i < 8; i++) data.set(key(i), sample(i).raw);
    const remove = port.removeItem;
    port.removeItem = () => {};
    expect(await shelf.save(sample(8).result, sample(8).record)).toBe(false);
    await finish(9);
    expect(await shelf.save(sample(9).result, sample(9).record)).toBe(false);
    expect(data.has(key(9))).toBe(false);
    port.removeItem = remove;
    expect(await shelf.tidy()).toBe(true);
    expect(await shelf.save(sample(9).result, sample(9).record)).toBe(true);
    expect([...data.keys()].filter(k => k.startsWith(DEMO_REPLAY))).toHaveLength(8);
  });

  it.each([0, 1])('キーと値の合計が上限ちょうど、または1文字超過 +%i', async extra => {
    const { data, shelf } = await fixture();
    const { result, record } = sample(0);
    const tagged = { ...record, recordId: result.recordId };
    const length = REPLAY_BUDGET - key(0).length - key(1).length - serializeReplay(tagged).length + extra;
    data.set(key(1), 'x'.repeat(length));
    expect(await shelf.save(result, record)).toBe(extra === 0);
    expect(data.get(key(1))?.length).toBe(length);
  });
});
