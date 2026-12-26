import { dailyComparison } from '../meta/daily-comparison';
import type { DailyChallenge } from '../meta/daily';

const labels = { 0: '今日', 1: '昨日', 7: '7日前' };
const status = { unknown: '確認できません', unfinished: '未完了', missing: '記録なし' };

export function showComparison(table: HTMLElement, daily: DailyChallenge, now: number,
  actions: ReadonlyMap<string, () => HTMLElement>) {
  const rows = dailyComparison(daily, now).map(result => {
    const row = document.createElement('tr');
    const day = document.createElement('th');
    day.scope = 'row';
    day.textContent = labels[result.daysAgo];
    const date = document.createElement('td');
    date.textContent = result.dateKey;
    const score = document.createElement('td');
    score.textContent = result.state === 'done'
      ? result.score!.toLocaleString('ja') + ' 点' : status[result.state];
    row.append(day, date, score);
    const action = result.state === 'done' && actions.get(result.dateKey)?.();
    if (action instanceof HTMLButtonElement) {
      const cell = document.createElement('td');
      cell.append(action);
      row.append(cell);
    } else {
      score.colSpan = 2;
      if (action) score.append(action);
    }
    return row;
  });
  table.replaceChildren(...rows);
}
