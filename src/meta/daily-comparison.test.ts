import { describe, expect, it } from 'vitest';
import { createDailyChallenge } from './daily';
import { dailyComparison } from './daily-comparison';

const key = 'gravity-core:demo:daily:v2';
const midnight = (day: string) => Date.parse(day + 'T00:00:00+09:00');

function fixture() {
  const values = new Map<string, string>();
  let fail = false;
  const daily = createDailyChallenge({
    getItem(name) {
      if (fail) throw new Error('read');
      return values.get(name) ?? null;
    },
    setItem(name, value) { values.set(name, value); },
  }, { demo: true });
  return { daily, values, block: (value: boolean) => { fail = value; } };
}

describe('本番の開始日で並べる比較', () => {
  it.each([
    ['2027-01-01', '2026-12-31', '2026-12-25'],
    ['2024-03-01', '2024-02-29', '2024-02-23'],
    ['2025-03-01', '2025-02-28', '2025-02-22'],
    ['2026-05-01', '2026-04-30', '2026-04-24'],
  ])('%s の日本時間0時で切り替える', (today, yesterday, week) => {
    const { daily } = fixture();
    const now = midnight(today);
    expect(dailyComparison(daily, now - 1)[0].dateKey).toBe(yesterday);
    expect(dailyComparison(daily, now).map(row => row.dateKey)).toEqual([today, yesterday, week]);
  });

  it('年をまたいで終了しても開始日に残す。0点・未完了・欠測を分ける', () => {
    const { daily, values } = fixture();
    const now = midnight('2027-01-01');
    const run = daily.beginOfficial(now - 1)!;
    expect(dailyComparison(daily, now)[1].state).toBe('unfinished');
    expect(daily.completeOfficial(run, { endedAtMs: now + 10, score: 0 })).toBe(true);
    expect(daily.beginOfficial(now + 20)).toBeTruthy();
    const raw = values.get(key);
    expect(dailyComparison(daily, now + 21)).toEqual([
      { daysAgo: 0, dateKey: '2027-01-01', state: 'unfinished', score: null },
      { daysAgo: 1, dateKey: '2026-12-31', state: 'done', score: 0 },
      { daysAgo: 7, dateKey: '2026-12-25', state: 'missing', score: null },
    ]);
    expect(values.get(key)).toBe(raw);
  });

  it('昨日が空なら一昨日の結果で埋めない。読取失敗中は前の点も出さない', () => {
    const { daily, values, block } = fixture();
    const now = midnight('2026-12-21');
    const raw = JSON.stringify({ version: 2, started: {}, official: {
      '2026-12-19': { score: 42, playedAtMs: midnight('2026-12-19') },
      '2026-12-14': { score: 55, playedAtMs: midnight('2026-12-14'), extra: { keep: true } },
    } });
    values.set(key, raw);
    daily.refresh();
    expect(dailyComparison(daily, now).map(r => r.score)).toEqual([null, null, 55]);
    block(true);
    daily.refresh();
    expect(dailyComparison(daily, now).every(r => r.state === 'unknown' && r.score === null)).toBe(true);
    block(false);
    daily.refresh();
    expect(dailyComparison(daily, now)[2].score).toBe(55);
    expect(values.get(key)).toBe(raw);
  });
});
