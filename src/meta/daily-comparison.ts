import type { DailyChallenge } from './daily';

const DAY_MS = 86_400_000;

// JST には夏時間がない。完了時刻や履歴の並び順を使わず、各開始日の予約も調べる。
export function dailyComparison(daily: DailyChallenge, nowMs: number) {
  const readable = daily.status() === 'ready';
  return ([0, 1, 7] as const).map(daysAgo => {
    const { dateKey, officialStarted, official } = daily.info(nowMs - daysAgo * DAY_MS);
    const state = !readable ? 'unknown' : official ? 'done' : officialStarted ? 'unfinished' : 'missing';
    return { daysAgo, dateKey, state, score: readable && official ? official.score : null } as const;
  });
}
