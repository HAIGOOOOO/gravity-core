import { describe, expect, it } from 'vitest';
import type { GameMode } from '../contracts/app';
import type { GameEvent, GameSnapshot, RunStats, Tier } from '../contracts/game';
import { createMissionStore, MISSIONS, type MissionFeedContext } from './missions';
import type { MetaStorage } from './storage';

const STORAGE_KEY = 'gravity-core:missions:v1';

function memoryStorage(
  initial?: Record<string, string>,
): MetaStorage & { values: Map<string, string> } {
  const values = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

function makeSnapshot(
  partial: Partial<Omit<GameSnapshot, 'stats'>> & { stats?: Partial<RunStats> } = {},
): GameSnapshot {
  const { stats, ...rest } = partial;
  return {
    tick: 10,
    phase: 'active',
    bodies: [],
    heat: 0,
    overLimit: false,
    score: 0,
    bestTierThisRun: 0,
    nextQueue: [0, 0, 0],
    launchCooldownLeftSeconds: 0,
    seed: 100,
    ...rest,
    stats: {
      launches: 0,
      merges: 0,
      supernovas: 0,
      maxChain: 0,
      ...stats,
    },
  };
}

let nextSeq = 1;
function makeEvent(partial: Omit<GameEvent, 'sequence' | 'tick'> & { tick?: number }): GameEvent {
  return {
    sequence: nextSeq++,
    tick: partial.tick ?? 10,
    ...partial,
  };
}

function makeCtx(
  overrides: Partial<MissionFeedContext> & {
    mode?: GameMode;
    snapshot?: GameSnapshot;
    events?: readonly GameEvent[];
  } = {},
): MissionFeedContext {
  return {
    mode: overrides.mode ?? 'classic',
    snapshot: overrides.snapshot ?? makeSnapshot(),
    events: overrides.events ?? [],
    runEnded: overrides.runEnded,
    sprintCompleted: overrides.sprintCompleted,
    dailyCompleted: overrides.dailyCompleted,
    dailyStreak: overrides.dailyStreak,
    nowMs: overrides.nowMs ?? 1_700_000_000_000,
  };
}

describe('観測ミッション定義', () => {
  it('14件の固有なミッションと観測ノートが定義されている', () => {
    expect(MISSIONS).toHaveLength(14);
    expect(new Set(MISSIONS.map(m => m.id)).size).toBe(14);
    expect(new Set(MISSIONS.map(m => m.code)).size).toBe(14);
    expect(new Set(MISSIONS.map(m => m.artKind)).size).toBe(14);
    for (const mission of MISSIONS) {
      expect(mission.noteTitle.trim().length).toBeGreaterThan(0);
      expect(mission.noteBody.trim().length).toBeGreaterThan(0);
      expect(mission.target).toBeGreaterThan(0);
    }
  });
});

describe('全14ミッションの達成判定', () => {
  it('OBS-01 chain_3 と OBS-02 chain_5 を連鎖数で段階的に達成する', () => {
    const store = createMissionStore(memoryStorage());

    const r1 = store.feed(makeCtx({ snapshot: makeSnapshot({ stats: { maxChain: 2 } }) }));
    expect(r1).toHaveLength(0);
    expect(store.list().entries.find(e => e.id === 'chain_3')?.current).toBe(2);

    const r2 = store.feed(makeCtx({ snapshot: makeSnapshot({ stats: { maxChain: 3 } }) }));
    expect(r2.map(m => m.id)).toEqual(['chain_3']);

    const r3 = store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 20, stats: { maxChain: 3 } }),
        events: [makeEvent({ kind: 'merge', chain: 5 })],
      }),
    );
    expect(r3.map(m => m.id)).toEqual(['chain_5']);
  });

  it('OBS-03 core_pulse をコアパルス発動イベントで達成する', () => {
    const store = createMissionStore(memoryStorage());

    // ready だけでは未達成
    expect(
      store.feed(makeCtx({ events: [makeEvent({ kind: 'corePulse', corePulsePhase: 'ready' })] })),
    ).toHaveLength(0);

    const unlocked = store.feed(
      makeCtx({ events: [makeEvent({ kind: 'corePulse', corePulsePhase: 'activate' })] }),
    );
    expect(unlocked.map(m => m.id)).toEqual(['core_pulse']);
  });

  it('OBS-04 bh_swallow_5 を1回のブラックホールで5体吸収したときに達成する', () => {
    const store = createMissionStore(memoryStorage());

    const events: GameEvent[] = [
      makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'open' }),
      makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
      makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
      makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
      makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
      makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
    ];

    const unlocked = store.feed(makeCtx({ events }));
    expect(unlocked.map(m => m.id)).toEqual(['bh_swallow_5']);
  });

  it('OBS-05 comet_merge を虹の彗星の合体イベントで達成する', () => {
    const store = createMissionStore(memoryStorage());

    // 通常の合体や彗星射出では未達成
    expect(
      store.feed(
        makeCtx({
          events: [
            makeEvent({ kind: 'launch', special: 'comet' }),
            makeEvent({ kind: 'merge', sourceTier: 1, resultTier: 2 }),
          ],
        }),
      ),
    ).toHaveLength(0);

    const unlocked = store.feed(
      makeCtx({
        events: [makeEvent({ kind: 'merge', special: 'comet', sourceTier: 2, resultTier: 3 })],
      }),
    );
    expect(unlocked.map(m => m.id)).toEqual(['comet_merge']);
  });

  it('OBS-06 pulsar_pulse をパルサーの脈動イベントで達成する', () => {
    const store = createMissionStore(memoryStorage());

    // 点火だけでは未達成
    expect(
      store.feed(
        makeCtx({
          events: [makeEvent({ kind: 'special', special: 'pulsar', specialPhase: 'ignite' })],
        }),
      ),
    ).toHaveLength(0);

    const unlocked = store.feed(
      makeCtx({
        events: [makeEvent({ kind: 'special', special: 'pulsar', specialPhase: 'pulse' })],
      }),
    );
    expect(unlocked.map(m => m.id)).toEqual(['pulsar_pulse']);
  });

  it('OBS-07 tier_6 と OBS-08 tier_8 を到達 Tier で達成する', () => {
    const store = createMissionStore(memoryStorage());

    expect(
      store.feed(makeCtx({ snapshot: makeSnapshot({ bestTierThisRun: 5 as Tier }) })),
    ).toHaveLength(0);

    const r6 = store.feed(
      makeCtx({ snapshot: makeSnapshot({ tick: 20, bestTierThisRun: 6 as Tier }) }),
    );
    expect(r6.map(m => m.id)).toEqual(['tier_6']);

    const r8 = store.feed(
      makeCtx({ snapshot: makeSnapshot({ tick: 30, bestTierThisRun: 8 as Tier }) }),
    );
    expect(r8.map(m => m.id)).toEqual(['tier_8']);
  });

  it('OBS-09 supernova を超新星イベントまたは統計で達成する', () => {
    const store = createMissionStore(memoryStorage());

    const unlocked = store.feed(
      makeCtx({
        snapshot: makeSnapshot({ stats: { supernovas: 1 } }),
        events: [makeEvent({ kind: 'supernova' })],
      }),
    );
    expect(unlocked.map(m => m.id)).toEqual(['supernova']);
  });

  it('OBS-10 sprint_clear を SPRINT 完走時のみ達成する', () => {
    const store = createMissionStore(memoryStorage());

    // 完走フラグなし、または他モードでは未達成
    expect(store.feed(makeCtx({ mode: 'sprint', runEnded: true }))).toHaveLength(0);
    expect(
      store.feed(makeCtx({ mode: 'classic', sprintCompleted: true, runEnded: true })),
    ).toHaveLength(0);

    const unlocked = store.feed(
      makeCtx({ mode: 'sprint', sprintCompleted: true, runEnded: true }),
    );
    expect(unlocked.map(m => m.id)).toEqual(['sprint_clear']);
  });

  it('OBS-11 sprint_15k を SPRINT モードのスコアでのみ達成する', () => {
    const store = createMissionStore(memoryStorage());

    // CLASSIC で 20,000 点でも未達成
    expect(
      store.feed(makeCtx({ mode: 'classic', snapshot: makeSnapshot({ score: 20000 }) })),
    ).toHaveLength(0);

    // SPRINT で 12,000 点は進捗のみ記録
    expect(
      store.feed(makeCtx({ mode: 'sprint', snapshot: makeSnapshot({ tick: 20, score: 12000 }) })),
    ).toHaveLength(0);
    expect(store.list().entries.find(e => e.id === 'sprint_15k')?.current).toBe(12000);

    const unlocked = store.feed(
      makeCtx({ mode: 'sprint', snapshot: makeSnapshot({ tick: 30, score: 15000 }) }),
    );
    expect(unlocked.map(m => m.id)).toEqual(['sprint_15k']);
  });

  it('OBS-12 daily_clear を DAILY 完了時に達成する', () => {
    const store = createMissionStore(memoryStorage());

    expect(
      store.feed(makeCtx({ mode: 'daily', dailyCompleted: false, runEnded: true })),
    ).toHaveLength(0);

    const unlocked = store.feed(
      makeCtx({ mode: 'daily', dailyCompleted: true, runEnded: true }),
    );
    expect(unlocked.map(m => m.id)).toEqual(['daily_clear']);
  });

  it('OBS-13 daily_streak_3 を 3日連続記録で達成する', () => {
    const store = createMissionStore(memoryStorage());

    expect(store.feed(makeCtx({ mode: 'daily', dailyStreak: 2 }))).toHaveLength(0);
    expect(store.list().entries.find(e => e.id === 'daily_streak_3')?.current).toBe(2);

    const unlocked = store.feed(makeCtx({ mode: 'daily', dailyStreak: 3 }));
    expect(unlocked.map(m => m.id)).toEqual(['daily_streak_3']);
  });

  it('OBS-14 launches_100 を 1プレイ 100回射出で達成する', () => {
    const store = createMissionStore(memoryStorage());

    expect(
      store.feed(makeCtx({ snapshot: makeSnapshot({ stats: { launches: 99 } }) })),
    ).toHaveLength(0);
    expect(store.list().entries.find(e => e.id === 'launches_100')?.current).toBe(99);

    const unlocked = store.feed(
      makeCtx({ snapshot: makeSnapshot({ tick: 20, stats: { launches: 100 } }) }),
    );
    expect(unlocked.map(m => m.id)).toEqual(['launches_100']);
  });
});

describe('ブラックホールの1回あたり吸収カウント', () => {
  it('別々のブラックホール開放を合算せず、同じ開放内の継続吸収だけ数える', () => {
    const store = createMissionStore(memoryStorage());

    // 1回目の開放で 3 体吸収
    store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 10, seed: 1 }),
        events: [
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'open' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
        ],
      }),
    );
    expect(store.list().entries.find(e => e.id === 'bh_swallow_5')?.current).toBe(3);

    // 2回目の開放で 2 体吸収（通算 5 体だが 1 回あたり 2 体なので未達成）
    const r2 = store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 20, seed: 1 }),
        events: [
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'open' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
        ],
      }),
    );
    expect(r2).toHaveLength(0);
    expect(store.list().entries.find(e => e.id === 'bh_swallow_5')?.completed).toBe(false);
    expect(store.list().entries.find(e => e.id === 'bh_swallow_5')?.current).toBe(3);

    // 同じ 2 回目の開放のまま追加で 3 体吸収（計 5 体）で達成
    const r3 = store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 30, seed: 1 }),
        events: [
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'close' }),
        ],
      }),
    );
    expect(r3.map(m => m.id)).toEqual(['bh_swallow_5']);
  });

  it('tick の巻き戻り（新しいラン）で吸収カウンタをリセットする', () => {
    const store = createMissionStore(memoryStorage());

    store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 50, seed: 7 }),
        events: [
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'open' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
        ],
      }),
    );

    // tick が小さくなったので別ラン扱いとなり、さらに 2 体吸収しても 5 にはならない
    const r2 = store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 5, seed: 7 }),
        events: [
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
        ],
      }),
    );
    expect(r2).toHaveLength(0);
    expect(store.list().entries.find(e => e.id === 'bh_swallow_5')?.completed).toBe(false);
  });

  it('seed の変化（新しいラン）で吸収カウンタをリセットする', () => {
    const store = createMissionStore(memoryStorage());

    store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 50, seed: 7 }),
        events: [
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'open' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
          makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
        ],
      }),
    );

    // seed が変わったので別ラン扱いとなり、1 体吸収しても 5 にはならない
    const r2 = store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 60, seed: 8 }),
        events: [makeEvent({ kind: 'special', special: 'blackHole', specialPhase: 'swallow' })],
      }),
    );
    expect(r2).toHaveLength(0);
    expect(store.list().entries.find(e => e.id === 'bh_swallow_5')?.completed).toBe(false);
  });
});

describe('重複解除防止・単調増加・永続化・復旧・リセット', () => {
  it('一度達成したミッションは二度と feed() から返されない', () => {
    const store = createMissionStore(memoryStorage());

    const first = store.feed(
      makeCtx({
        snapshot: makeSnapshot({ stats: { maxChain: 3 } }),
        nowMs: 1_700_000_001_000,
      }),
    );
    expect(first.map(m => m.id)).toEqual(['chain_3']);

    const second = store.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 20, stats: { maxChain: 4 } }),
        nowMs: 1_700_000_002_000,
      }),
    );
    expect(second).toHaveLength(0);

    // unlockedAtMs も初回のまま保持される
    const view = store.list().entries.find(e => e.id === 'chain_3');
    expect(view?.completed).toBe(true);
    expect(view?.unlockedAtMs).toBe(1_700_000_001_000);
  });

  it('進捗は単調増加し、別のストアインスタンスへ永続化・復元される', () => {
    const storage = memoryStorage();
    const store1 = createMissionStore(storage);

    store1.feed(
      makeCtx({
        snapshot: makeSnapshot({ stats: { launches: 60, maxChain: 3 } }),
        nowMs: 1_700_000_010_000,
      }),
    );
    // 低い値が流れても減らない
    store1.feed(
      makeCtx({
        snapshot: makeSnapshot({ tick: 5, seed: 200, stats: { launches: 10, maxChain: 1 } }),
      }),
    );

    expect(storage.values.has(STORAGE_KEY)).toBe(true);

    const store2 = createMissionStore(storage);
    const snap = store2.list();
    expect(snap.completedCount).toBe(1);
    expect(snap.totalCount).toBe(14);
    expect(snap.entries.find(e => e.id === 'chain_3')?.completed).toBe(true);
    expect(snap.entries.find(e => e.id === 'chain_3')?.unlockedAtMs).toBe(1_700_000_010_000);
    expect(snap.entries.find(e => e.id === 'launches_100')?.current).toBe(60);

    // 再読込後も達成済みミッションは再通知されない
    const again = store2.feed(
      makeCtx({ snapshot: makeSnapshot({ stats: { maxChain: 3 } }) }),
    );
    expect(again).toHaveLength(0);
  });

  it('破損したストレージデータから安全に復旧する', () => {
    const brokenCases = [
      'not-json{{{',
      'null',
      '[]',
      JSON.stringify({ version: 99, missions: {} }),
      JSON.stringify({
        version: 1,
        missions: {
          chain_3: { completed: 'yes', current: -5, unlockedAtMs: 'bad' },
          tier_6: { completed: false, current: 999, unlockedAtMs: null },
          unknown_id: { completed: true, current: 1, unlockedAtMs: 123 },
        },
      }),
    ];

    for (const raw of brokenCases) {
      const store = createMissionStore(memoryStorage({ [STORAGE_KEY]: raw }));
      const snap = store.list();
      expect(snap.totalCount).toBe(14);
      expect(snap.entries).toHaveLength(14);
    }

    // 個別の部分破損ケース: tier_6 は target 以上なら completed 扱い、chain_3 は 0 に丸められる
    const partialBroken = createMissionStore(
      memoryStorage({
        [STORAGE_KEY]: brokenCases[4],
      }),
    );
    const partialSnap = partialBroken.list();
    expect(partialSnap.entries.find(e => e.id === 'chain_3')).toMatchObject({
      completed: false,
      current: 0,
      unlockedAtMs: null,
    });
    expect(partialSnap.entries.find(e => e.id === 'tier_6')).toMatchObject({
      completed: true,
      current: 6,
      unlockedAtMs: null,
    });
  });

  it('reset() ですべての進捗と永続化データを初期化する', () => {
    const storage = memoryStorage();
    const store = createMissionStore(storage);

    store.feed(
      makeCtx({
        mode: 'sprint',
        snapshot: makeSnapshot({ score: 16000, stats: { maxChain: 5, launches: 100 } }),
        sprintCompleted: true,
      }),
    );
    expect(store.list().completedCount).toBeGreaterThanOrEqual(4);

    store.reset();

    const afterReset = store.list();
    expect(afterReset.completedCount).toBe(0);
    expect(afterReset.entries.every(e => !e.completed && e.current === 0 && e.unlockedAtMs === null)).toBe(
      true,
    );

    // 永続化側も初期化されている
    const reloaded = createMissionStore(storage);
    expect(reloaded.list().completedCount).toBe(0);
  });
});
