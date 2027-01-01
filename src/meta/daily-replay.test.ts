import { describe, expect, it } from 'vitest';
import type { RunRecord } from '../contracts/app';
import { TICK_HZ } from '../game/constants';
import { createSimulation } from '../game/simulation';
import { aimVelocity } from '../shared/launch';
import { createReplayRecord, rulesVersion } from '../replay/record';
import { createRunRecorder, createRunStore } from '../storage';
import type { StoragePort } from '../storage/save';
import { createDailyChallenge, dailySeed } from './daily';
import {
  buildDailyComparisonRows,
  DAILY_REPLAY_REASON,
  resolveDailyReplay,
} from './daily-replay';

function memoryStorage(): StoragePort & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
  };
}

const immediateLock = {
  async request<T>(_name: string, fn: () => T | Promise<T>): Promise<T> {
    return await fn();
  },
} as Pick<LockManager, 'request'>;

function finishFastRun(seed: number, id: string, playedAtMs: number) {
  const sim = createSimulation(seed);
  const recorder = createRunRecorder();
  let angle = 0.35;
  while (sim.getSnapshot().phase !== 'over') {
    if (sim.getSnapshot().launchCooldownLeftSeconds <= 0) {
      const { vx, vy } = aimVelocity(angle, 0, 0);
      const res = sim.submitLaunch({ originAngleRadians: angle, vx, vy });
      if (!res.accepted && res.reason === 'overlap') angle += 0.12;
    }
    recorder.feed(sim.stepFixed());
  }
  const snap = sim.getSnapshot();
  const replay = createReplayRecord(sim);
  const playedAt = new Date(playedAtMs).toISOString();
  const record: RunRecord = {
    id,
    name: 'PLAYER',
    score: snap.score,
    bestTier: snap.bestTierThisRun,
    maxChain: snap.stats.maxChain,
    seconds: snap.tick / TICK_HZ,
    launches: snap.stats.launches,
    merges: snap.stats.merges,
    supernovas: snap.stats.supernovas,
    seed: snap.seed,
    playedAt,
    gameVersion: '0.1.0',
    mode: 'daily',
  };
  const detail = recorder.finish(snap, { id, playedAt, gameVersion: '0.1.0' });
  return { record, detail, replay, final: snap };
}

describe('日替わり比較と再生照合', () => {
  const DAY_MS = 86_400_000;
  // 2027-01-02 12:00:00 JST
  const todayMs = Date.UTC(2027, 0, 2, 3, 0, 0);

  it('今日・昨日・7日前の状態と、照合が一致した日の再生リンクを返す', async () => {
    const storeMem = memoryStorage();
    const daily = createDailyChallenge(storeMem, { lock: immediateLock });
    const runs = createRunStore(memoryStorage());

    // 7日前 (2026-12-26) を完了
    const weekAgoMs = todayMs - 7 * DAY_MS;
    const weekRun = await daily.reserve(weekAgoMs, 'run-week-ago');
    expect(weekRun).not.toBeNull();
    const weekBundle = finishFastRun(weekRun!.seed, 'run-week-ago', weekAgoMs + 60_000);
    expect((await runs.add(weekBundle)).ok).toBe(true);
    expect(await daily.finish(weekRun!, {
      score: weekBundle.record.score,
      endedAtMs: weekAgoMs + 60_000,
      recordId: 'run-week-ago',
    })).toBe(true);

    // 昨日 (2027-01-01) は予約のみ（未完了）
    const yesterdayMs = todayMs - DAY_MS;
    expect(await daily.reserve(yesterdayMs, 'run-yesterday')).not.toBeNull();

    // 今日 (2027-01-02) は未開始（記録なし）
    const rows = buildDailyComparisonRows(daily, runs, todayMs);
    expect(rows.map((r) => [r.label, r.dateKey, r.state])).toEqual([
      ['今日', '2027-01-02', 'missing'],
      ['昨日', '2027-01-01', 'unfinished'],
      ['7日前', '2026-12-26', 'done'],
    ]);
    expect(rows[0]!.replay).toBeNull();
    expect(rows[1]!.replay).toBeNull();
    expect(rows[2]!.score).toBe(weekBundle.record.score);
    expect(rows[2]!.replay?.kind).toBe('ready');
    if (rows[2]!.replay?.kind === 'ready') {
      expect(rows[2]!.replay.href).toContain('./dev/replay.html#');
      expect(rows[2]!.replay.href).toContain('from=history');
      expect(rows[2]!.replay.href).toContain('record=run-week-ago');
      expect(rows[2]!.replay.href).toContain(`score=${weekBundle.record.score}`);
      expect(rows[2]!.replay.href).not.toContain('booth=1');
    }

    // booth=1 の時だけクエリを引き継ぐ
    const boothRows = buildDailyComparisonRows(daily, runs, todayMs, { booth: true });
    expect(boothRows[2]!.replay?.kind).toBe('ready');
    if (boothRows[2]!.replay?.kind === 'ready') {
      expect(boothRows[2]!.replay.href).toContain('./dev/replay.html?booth=1#');
    }
  });

  it('別日のシード・得点不一致・旧ルール・読取不能では再生を許可しない', async () => {
    const runs = createRunStore(memoryStorage());
    const dateKey = '2027-01-02';
    const rightBundle = finishFastRun(dailySeed(dateKey), 'right-seed-run', todayMs);
    await runs.add(rightBundle);

    // シードが開始日と違う（別の日付として照合する）
    const wrongSeed = resolveDailyReplay(
      '2027-01-01',
      { dateKey: '2027-01-01', score: rightBundle.record.score, playedAtMs: todayMs, recordId: 'right-seed-run' },
      runs,
    );
    expect(wrongSeed).toEqual({ kind: 'reason', text: DAILY_REPLAY_REASON.invalid });

    // 得点が一致しない
    const wrongScore = resolveDailyReplay(
      dateKey,
      { dateKey, score: rightBundle.record.score + 1, playedAtMs: todayMs, recordId: 'right-seed-run' },
      runs,
    );
    expect(wrongScore).toEqual({ kind: 'reason', text: DAILY_REPLAY_REASON.invalid });

    // 旧ルール版
    const oldRulesStore = {
      status: () => 'ready' as const,
      get: () => runs.get('right-seed-run'),
      replay: () => ({ ...rightBundle.replay, rulesVersion: `${rulesVersion()}-old` }),
      share: () => runs.share('right-seed-run'),
    };
    const oldRules = resolveDailyReplay(
      dateKey,
      { dateKey, score: rightBundle.record.score, playedAtMs: todayMs, recordId: 'right-seed-run' },
      oldRulesStore,
    );
    expect(oldRules).toEqual({ kind: 'reason', text: DAILY_REPLAY_REASON.rules });

    // 読取不能
    const unreadableStore = {
      status: () => 'unreadable' as const,
      get: () => null,
      replay: () => null,
      share: () => '',
    };
    const unreadable = resolveDailyReplay(
      dateKey,
      { dateKey, score: rightBundle.record.score, playedAtMs: todayMs, recordId: 'right-seed-run' },
      unreadableStore,
    );
    expect(unreadable).toEqual({ kind: 'reason', text: DAILY_REPLAY_REASON.unreadable });
  });
});
