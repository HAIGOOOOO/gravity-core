import { describe, expect, it } from 'vitest';
import type { RunRecord } from '../contracts/app';
import { resultGoal } from '../app/result-goal';
import { rulesVersion } from '../replay/record';
import { detailFromRecord } from './archive';
import { bestRunForRules, bestRunsByRules, runRulesVersion, runsForRules } from './rule-scores';
import type { SavedRunEntry } from './runs';

const current = rulesVersion(), previous = 'r0.00000001';
function row(id: string, score: number, version?: string, order = 1): SavedRunEntry {
  const record: RunRecord = { id, name: '比較の例', score, bestTier: 3, maxChain: 2, seconds: 10,
    launches: 4, merges: 2, supernovas: 0, seed: 7, gameVersion: 'same-game-version', playedAt: '2026-12-05T00:00:00.000Z' };
  return { id, record, detail: detailFromRecord(record), replay: null, sample: false, savedOrder: order,
    ...(version !== undefined ? { rulesVersion: version } : {}) };
}

describe('同じルールの自己ベスト', () => {
  it('同じgameVersionでも、前のルールと版不明の高得点を混ぜない', () => {
    const rows = [row('unknown', 2_000_000), row('old', 1_670_000, previous), row('now', 1_030_000, current)];
    expect(bestRunForRules(rows)?.id).toBe('now');
    expect(bestRunForRules(rows, previous)?.id).toBe('old');
    expect(runsForRules(rows).map(run => run.id)).toEqual(['now']);
  });
  it('旧記録だけなら初回とし、0点の現行記録は記録として残す', () => {
    expect(bestRunForRules([row('old', 100, previous)])).toBeNull();
    expect(bestRunForRules([row('zero', 0, current)])?.id).toBe('zero');
    expect(bestRunForRules([])).toBeNull();
  });
  it('同点は保存順が新しい1件で、配列や日時を変更しない', () => {
    const rows = [row('new', 30, current, 10), row('old', 30, current, 1)], before = structuredClone(rows);
    expect(bestRunForRules(rows)?.id).toBe('new');
    expect(rows).toEqual(before);
    expect(bestRunForRules([...rows].reverse())?.id).toBe('new');
  });
  it('前のルールが複数でも、それぞれの最高を保持し、不明に最高印を付けない', () => {
    const rows = [row('old-low', 1, previous), row('old-high', 10, previous), row('other', 7, 'r0.00000002'), row('unknown', 999)];
    expect([...bestRunsByRules(rows).values()].map(run => run.id)).toEqual(['old-high', 'other']);
  });
  it('空/大きすぎる版情報を現行として扱わない', () => {
    expect(runRulesVersion(row('empty', 10, ''))).toBeNull();
    expect(runRulesVersion(row('huge', 10, 'x'.repeat(101)))).toBeNull();
  });
  it('リーダーの結果関数へ同じルールの点と記録を渡すと、差と次の目標にも旧記録が混ざらない', () => {
    const old = row('old', 1_670_000, previous), best = row('best', 1_030_000, current), now = row('now', 900_000, current);
    const powerfulOld = { ...old, record: { ...old.record!, bestTier: 8, supernovas: 9, maxChain: 50 } };
    const rows = [powerfulOld, best];
    const goal = resultGoal(now.record!, bestRunForRules(rows)?.detail.score ?? 0,
      runsForRules(rows).flatMap(run => run.record ? [run.record] : []));
    expect(goal).toEqual({ previousBest: 1_030_000, bestDelta: -130_000, next: { kind: 'tier', tier: 4 } });
    expect(resultGoal(now.record!, bestRunForRules([old])?.detail.score ?? 0, []).previousBest).toBeNull();
  });
});
