import { describe, expect, it } from 'vitest';
import type { RunRecord } from '../contracts/app';
import { TICK_HZ } from '../game/constants';
import { createSimulation } from '../game/simulation';
import { aimVelocity } from '../shared/launch';
import { createDailyChallenge } from '../meta/daily';
import { createReplayRecord } from '../replay/record';
import { createRunRecorder, createRunStore, type RunBundle, type RunStore } from '../storage';
import type { StoragePort } from '../storage/save';
import { confirmOfficialDailyRun } from './daily-flow';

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

const simCache = new Map<number, { snap: ReturnType<ReturnType<typeof createSimulation>['getSnapshot']>; replay: ReturnType<typeof createReplayRecord>; recorder: ReturnType<typeof createRunRecorder> }>();

function buildBundle(seed: number, id: string, playedAtMs: number): RunBundle {
  let cached = simCache.get(seed);
  if (!cached) {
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
    cached = { snap: sim.getSnapshot(), replay: createReplayRecord(sim), recorder };
    simCache.set(seed, cached);
  }
  const { snap, replay, recorder } = cached;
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

describe('日替わり本番の保存→確定フロー', () => {
  const startMs = Date.UTC(2027, 0, 2, 3, 0, 0);

  it('予約と同じ runId で記録と再生を保存した後に本番を確定する（見本キーは作らない）', async () => {
    const ledgerMem = memoryStorage();
    const daily = createDailyChallenge(ledgerMem, { lock: immediateLock });
    const runs = createRunStore(memoryStorage());

    const runId = 'official-run-001';
    const run = await daily.reserve(startMs, runId);
    expect(run).not.toBeNull();

    const bundle = buildBundle(run!.seed, runId, startMs + 30_000);
    const outcome = await confirmOfficialDailyRun({
      daily,
      runStore: runs,
      run: run!,
      bundle,
      endedAtMs: startMs + 30_000,
    });

    expect(outcome.kind).toBe('saved');
    if (outcome.kind === 'saved') {
      expect(outcome.hasReplay).toBe(true);
      expect(outcome.streak).toBe(1);
    }
    expect(daily.recordAt('2027-01-02')?.recordId).toBe(runId);
    expect(daily.recordAt('2027-01-02')?.score).toBe(bundle.record.score);
    expect([...ledgerMem.map.keys()].some((k) => k.includes(':demo:'))).toBe(false);
  });

  it('再生が容量制限で省略されても、記録が同じIDで永続化済みなら本番得点を確定する', async () => {
    const daily = createDailyChallenge(memoryStorage(), { lock: immediateLock });
    const runId = 'official-run-no-replay';
    const run = await daily.reserve(startMs, runId);
    const bundle = buildBundle(run!.seed, runId, startMs + 30_000);

    const omittedStore: Pick<RunStore, 'add' | 'get' | 'replay'> = {
      async add() {
        return { ok: true, persisted: true, replayOmitted: 'capacity' };
      },
      get: (id) => id === runId
        ? { id, record: bundle.record, detail: bundle.detail, replay: null, replayOmitted: 'capacity', sample: false }
        : null,
      replay: () => null,
    };

    const outcome = await confirmOfficialDailyRun({
      daily,
      runStore: omittedStore,
      run: run!,
      bundle,
      endedAtMs: startMs + 30_000,
    });

    expect(outcome.kind).toBe('savedNoReplay');
    if (outcome.kind === 'savedNoReplay') {
      expect(outcome.hasReplay).toBe(false);
      expect(outcome.message).toContain('容量上限');
      expect(outcome.streak).toBe(1);
    }
    expect(daily.recordAt('2027-01-02')?.recordId).toBe(runId);
  });

  it('記録の永続化を確認できない時は本番を確定せず未確定を返す', async () => {
    const daily = createDailyChallenge(memoryStorage(), { lock: immediateLock });
    const runId = 'official-run-unsaved';
    const run = await daily.reserve(startMs, runId);
    const bundle = buildBundle(run!.seed, runId, startMs + 30_000);

    const failingStore: Pick<RunStore, 'add' | 'get' | 'replay'> = {
      async add() {
        return { ok: true, persisted: false };
      },
      get: () => null,
      replay: () => null,
    };

    const outcome = await confirmOfficialDailyRun({
      daily,
      runStore: failingStore,
      run: run!,
      bundle,
      endedAtMs: startMs + 30_000,
    });

    expect(outcome.kind).toBe('unconfirmed');
    expect(daily.recordAt('2027-01-02')).toBeNull();
    expect(daily.info(startMs).officialStarted).toBe(true);
    expect(daily.info(startMs).officialDone).toBe(false);
  });

  it('別タブで予約が書き換わった後は finish に失敗し、成功扱いにしない', async () => {
    const mem = memoryStorage();
    const daily = createDailyChallenge(mem, { lock: immediateLock });
    const runs = createRunStore(memoryStorage());
    const runId = 'official-run-replaced';
    const run = await daily.reserve(startMs, runId);
    const bundle = buildBundle(run!.seed, runId, startMs + 30_000);

    // 別タブが予約を書き換えた状況を再現
    const raw = JSON.parse(mem.map.get('gravity-core:daily:v2')!);
    raw.started['2027-01-02'].reservationId = 'other-tab-reservation';
    raw.started['2027-01-02'].recordId = 'other-tab-record';
    mem.map.set('gravity-core:daily:v2', JSON.stringify(raw));

    const outcome = await confirmOfficialDailyRun({
      daily,
      runStore: runs,
      run: run!,
      bundle,
      endedAtMs: startMs + 30_000,
    });

    expect(outcome.kind).toBe('failed');
    expect(daily.recordAt('2027-01-02')).toBeNull();
  });
});
