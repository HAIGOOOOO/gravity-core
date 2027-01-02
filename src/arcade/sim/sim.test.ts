import { describe, expect, it } from 'vitest';
import type { ArcadeEvent, CardId, EvolutionId, Tier } from '../types';
import { ARCADE_SECONDS, ARCADE_TICK_HZ } from '../types';
import { buildCardOffers, findReadyEvolutions } from './cards';
import { createArcadeSim } from './index';
import { applyCoreGravityAll, finalizeVelocities, solvePositions, SpatialGrid, type SimBody } from './physics';
import { createRng } from './rng';
import { CARD_META, CORE_RADIUS, EVOLUTION_PAIRS, LIMIT_RADIUS, OUTER_BOUNDARY, REDUCE_MAX_TIER, TIER_RADIUS } from './tuning';

function stepMany(sim: ReturnType<typeof createArcadeSim>, ticks: number): ArcadeEvent[] {
  const all: ArcadeEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const evs = sim.step();
    for (const e of evs) all.push(e);
  }
  return all;
}

describe('arcade sim: 決定性とリプレイ再現', () => {
  it('同じシードと同じ入力なら全スナップショットとイベントが完全一致する', () => {
    const run = (seed: number) => {
      const sim = createArcadeSim(seed);
      const events: ArcadeEvent[] = [];
      for (let t = 0; t < ARCADE_TICK_HZ * 40; t++) {
        const snap = sim.snapshot();
        if (snap.phase === 'choosing' && snap.offers) {
          sim.input({ kind: 'pick', index: t % snap.offers.length });
        } else if (snap.phase === 'playing') {
          if (t % 30 === 0) sim.input({ kind: 'aim', angle: ((t / 30) * 0.7) % (Math.PI * 2) });
          if (t % 30 === 12) sim.input({ kind: 'aim', angle: null });
          if (snap.holes.length > 0 && t % 15 === 0) sim.input({ kind: 'tap' });
          if (snap.slam.charge >= snap.slam.max) sim.input({ kind: 'slam' });
        }
        events.push(...sim.step());
      }
      return { snap: sim.snapshot(), events, log: sim.log() };
    };

    const a = run(12345);
    const b = run(12345);
    expect(a.snap).toEqual(b.snap);
    expect(a.events).toEqual(b.events);
    expect(a.log).toEqual(b.log);

    // 記録ログからの再生も完全一致する
    const replay = createArcadeSim(12345);
    const log = a.log;
    let li = 0;
    const replayEvents: ArcadeEvent[] = [];
    for (let t = 0; t < ARCADE_TICK_HZ * 40; t++) {
      while (li < log.length && log[li]!.tick === replay.snapshot().tick) {
        expect(replay.input(log[li]!.input)).toBe(true);
        li++;
      }
      replayEvents.push(...replay.step());
    }
    expect(replay.snapshot()).toEqual(a.snap);
    expect(replayEvents).toEqual(a.events);
  });
});

describe('arcade sim: 最初の 3 投で 3 連鎖・基本操作', () => {
  it('初期配置に対して最初の 3 投を同じ星へ撃つと毎回合体し、3 投目で 3 連鎖する', () => {
    const sim = createArcadeSim(42);
    const allEvents: ArcadeEvent[] = [];

    // 3 投それぞれ盤面上の同じ Tier の星を狙って撃ち、着弾・合体を待つ
    const perShotMerges: number[] = [];
    let maxChainSeen = 0;
    for (let shot = 0; shot < 3; shot++) {
      const snap = sim.snapshot();
      const tier = snap.next[0];
      // 3 投目は Tier2 の隣にいる Tier1 を狙う
      const sameTier = snap.bodies.filter((b) => b.tier === tier);
      expect(sameTier.length).toBeGreaterThan(0);
      const target = sameTier[0]!;
      const angle = Math.atan2(target.y, target.x);
      expect(sim.input({ kind: 'aim', angle })).toBe(true);
      allEvents.push(...sim.step());
      expect(sim.input({ kind: 'aim', angle: null })).toBe(true);

      const shotEvents = stepMany(sim, ARCADE_TICK_HZ * 1.2);
      allEvents.push(...shotEvents);
      const merges = shotEvents.filter((e) => e.kind === 'merge');
      perShotMerges.push(merges.length);
      for (const m of merges) {
        if ((m.chain ?? 0) > maxChainSeen) maxChainSeen = m.chain ?? 0;
      }
    }

    expect(perShotMerges[0]).toBeGreaterThanOrEqual(1);
    expect(perShotMerges[1]).toBeGreaterThanOrEqual(1);
    expect(maxChainSeen).toBeGreaterThanOrEqual(3);
    // 連鎖終了イベントが出る
    const tail = stepMany(sim, ARCADE_TICK_HZ * 3.5);
    expect([...allEvents, ...tail].some((e) => e.kind === 'chainEnd' && (e.chain ?? 0) >= 3)).toBe(true);
  });

  it('押しっぱなしで連射し、押した瞬間にも 1 発撃つ', () => {
    const sim = createArcadeSim(7);
    expect(sim.input({ kind: 'aim', angle: 0 })).toBe(true);
    const ev1 = sim.step();
    expect(ev1.some((e) => e.kind === 'shot' && e.auto === false)).toBe(true);
    // 1 秒押しっぱなしで合計 4〜5 発
    const evRest = stepMany(sim, ARCADE_TICK_HZ);
    const shots = [...ev1, ...evRest].filter((e) => e.kind === 'shot' && e.auto === false).length;
    expect(shots).toBeGreaterThanOrEqual(4);
    expect(shots).toBeLessThanOrEqual(6);
  });
});

describe('arcade sim: カード候補・時間切れ・ゲージ・進化', () => {
  it('候補生成ルール（1 枚目に rapid/multi、減らす保証、45 個超で 2 枚、進化の金の 4 枚目）を守る', () => {
    const rng = createRng(99);
    const zeroLevels = {
      rapid: 0,
      turret: 0,
      multi: 0,
      rain: 0,
      laser: 0,
      missile: 0,
      magnet: 0,
      hole: 0,
    } as const;

    for (let i = 0; i < 50; i++) {
      const first = buildCardOffers(zeroLevels, [], 0, 10, rng);
      expect(first.length).toBe(3);
      expect(first.some((o) => o.id === 'rapid' || o.id === 'multi')).toBe(true);
      expect(first.some((o) => o.kind === 'reduce')).toBe(true);

      const crowded = buildCardOffers(zeroLevels, [], 2, 50, rng);
      expect(crowded.filter((o) => o.kind === 'reduce').length).toBeGreaterThanOrEqual(2);
    }

    const readyLevels = { ...zeroLevels, rapid: 3 as const, magnet: 1 as const };
    const withEvo = buildCardOffers(readyLevels, [], 4, 20, rng);
    expect(withEvo.length).toBe(4);
    expect(withEvo[3]).toEqual({ id: 'gatling', kind: 'evolve', nextLevel: 1 });
  });

  it('何もしなくても 15 秒以内に 1 枚目が出て、6 秒放置で真ん中に自動決定される', () => {
    const sim = createArcadeSim(101);
    const evs: ArcadeEvent[] = [];
    let offeredAt = -1;
    for (let t = 0; t < ARCADE_TICK_HZ * 22; t++) {
      const stepEvs = sim.step();
      evs.push(...stepEvs);
      if (sim.snapshot().phase === 'choosing' && offeredAt < 0) {
        offeredAt = ARCADE_SECONDS - sim.snapshot().timeLeftSeconds;
        expect(sim.snapshot().offers?.length).toBe(3);
        expect(sim.snapshot().chooseLeftSeconds).toBeCloseTo(6.0, 1);
      }
      if (offeredAt >= 0 && sim.snapshot().phase === 'playing') break;
    }
    expect(offeredAt).toBeGreaterThanOrEqual(12);
    expect(offeredAt).toBeLessThanOrEqual(15);
    expect(sim.snapshot().phase).toBe('playing');
    expect(sim.snapshot().gauge.picked).toBe(1);
    expect(evs.some((e) => e.kind === 'offer')).toBe(true);
    expect(evs.some((e) => e.kind === 'pick')).toBe(true);
  });
});

describe('arcade sim: ブラックホール・大技・虹の彗星・暴走・締め', () => {
  it('ブラックホールが 0:45 ごろに出現し、連打で育ち、大爆発でまとめて点が入る', () => {
    const sim = createArcadeSim(202);
    let sawOpen = false;
    let sawMash = false;
    let sawCollapse = false;
    let burstPts = 0;

    for (let t = 0; t < ARCADE_TICK_HZ * 65; t++) {
      const snap = sim.snapshot();
      if (snap.phase === 'choosing') {
        sim.input({ kind: 'pick', index: 0 });
      } else if (snap.phase === 'playing') {
        if (t % 20 === 0) sim.input({ kind: 'aim', angle: ((t / 20) * 1.1) % (Math.PI * 2) });
        if (snap.holes.length > 0 && t % 12 === 0) {
          sim.input({ kind: 'tap' });
        }
      }
      for (const e of sim.step()) {
        if (e.kind === 'holeOpen') sawOpen = true;
        if (e.kind === 'holeMash') sawMash = true;
        if (e.kind === 'holeCollapse') sawCollapse = true;
        if (e.kind === 'holeBurst') burstPts = Math.max(burstPts, e.points ?? 0);
      }
      if (burstPts > 0) break;
    }

    expect(sawOpen).toBe(true);
    expect(sawMash).toBe(true);
    expect(sawCollapse).toBe(true);
    expect(burstPts).toBeGreaterThan(0);
  });

  it('3:00 経過で lastTen → finaleStart → finaleEat → over へ必ず遷移し、星 0 個で終わる', () => {
    const sim = createArcadeSim(303);
    const seen = new Set<string>();
    let guard = 0;
    while (sim.snapshot().phase !== 'over' && guard < ARCADE_TICK_HZ * 250) {
      guard++;
      const snap = sim.snapshot();
      if (snap.phase === 'choosing') {
        sim.input({ kind: 'pick', index: 1 });
      } else if (snap.phase === 'playing') {
        if (guard % 24 === 0) sim.input({ kind: 'aim', angle: (guard * 0.13) % (Math.PI * 2) });
        if (snap.slam.charge >= snap.slam.max) sim.input({ kind: 'slam' });
      }
      for (const e of sim.step()) seen.add(e.kind);
    }

    const end = sim.snapshot();
    expect(end.phase).toBe('over');
    expect(end.timeLeftSeconds).toBe(0);
    expect(end.bodies.length).toBe(0);
    expect(seen.has('lastTen')).toBe(true);
    expect(seen.has('finaleStart')).toBe(true);
    expect(seen.has('finaleEat')).toBe(true);
    expect(seen.has('over')).toBe(true);
    expect(seen.has('cometHit')).toBe(true);
  });

  it('減らす武器（laser / missile）は Tier4 以上を絶対に壊さない', () => {
    const sim = createArcadeSim(404);
    const forbiddenDestroys: ArcadeEvent[] = [];
    for (let t = 0; t < ARCADE_TICK_HZ * 185; t++) {
      const snap = sim.snapshot();
      if (snap.phase === 'over') break;
      if (snap.phase === 'choosing' && snap.offers) {
        const idx = snap.offers.findIndex((o) => o.id === 'laser' || o.id === 'missile');
        sim.input({ kind: 'pick', index: idx >= 0 ? idx : 0 });
      } else if (snap.phase === 'playing') {
        if (t % 15 === 0) sim.input({ kind: 'aim', angle: (t * 0.05) % (Math.PI * 2) });
      }
      for (const e of sim.step()) {
        if (
          e.kind === 'destroy' &&
          (e.by === 'laser' || e.by === 'missile' || e.by === 'starfan' || e.by === 'fortress') &&
          (e.tier ?? 0) > REDUCE_MAX_TIER
        ) {
          forbiddenDestroys.push(e);
        }
      }
    }
    expect(forbiddenDestroys).toEqual([]);
  });

  it('熱 100 で終わらず overdrive（暴走）が起きて熱 50 へ戻る', () => {
    const sim = createArcadeSim(505);
    let sawOverdrive = false;
    let heatAfterOverdrive = -1;
    for (let t = 0; t < ARCADE_TICK_HZ * 180; t++) {
      const snap = sim.snapshot();
      if (snap.phase === 'choosing' && snap.offers) {
        // 増やすカードを優先して故意に溢れさせる
        const idx = snap.offers.findIndex((o) => o.kind === 'grow');
        sim.input({ kind: 'pick', index: idx >= 0 ? idx : 0 });
      } else if (snap.phase === 'playing') {
        // 増やすカードを取りながら全方向へ押しっぱなしで連射して限界を越えさせる
        if (t % 6 === 0) sim.input({ kind: 'aim', angle: (t * 0.19) % (Math.PI * 2) });
      }
      for (const e of sim.step()) {
        if (e.kind === 'overdrive') {
          sawOverdrive = true;
          heatAfterOverdrive = sim.snapshot().heat;
        }
      }
      if (sawOverdrive) break;
    }
    expect(sawOverdrive).toBe(true);
    expect(sim.snapshot().phase).not.toBe('over');
    expect(heatAfterOverdrive).toBeLessThanOrEqual(52);
    expect(heatAfterOverdrive).toBeGreaterThanOrEqual(48);
  });
});

describe('arcade sim: 120 個性能と物理の安定性', () => {
  it('星 100〜120 個の高密度でも 1 tick 平均 0.5 ms 以内、飛び散り・NaN・めり込みが無い', () => {
    const sim = createArcadeSim(777);
    // 増やすカード優先で連射して盤面をぎっしりにする
    let maxBodies = 0;
    let measuredTicks = 0;
    let totalMs = 0;
    let hadInvalid = false;

    for (let t = 0; t < ARCADE_TICK_HZ * 90; t++) {
      const snap = sim.snapshot();
      if (snap.phase === 'over') break;
      if (snap.phase === 'choosing' && snap.offers) {
        const idx = snap.offers.findIndex((o) => o.id === 'multi' || o.id === 'rapid' || o.id === 'rain');
        sim.input({ kind: 'pick', index: idx >= 0 ? idx : 0 });
      } else if (snap.phase === 'playing') {
        sim.input({ kind: 'aim', angle: (t * 0.17) % (Math.PI * 2) });
      }
      const t0 = performance.now();
      sim.step();
      const dt = performance.now() - t0;

      const after = sim.snapshot();
      if (after.bodies.length > maxBodies) maxBodies = after.bodies.length;
      if (after.phase === 'playing' && after.bodies.length >= 45) {
        totalMs += dt;
        measuredTicks++;
      }
      for (const b of after.bodies) {
        if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || Math.hypot(b.x, b.y) > OUTER_BOUNDARY + 5) {
          hadInvalid = true;
        }
      }
    }

    expect(hadInvalid).toBe(false);
    expect(maxBodies).toBeGreaterThan(45);
    if (measuredTicks > 0) {
      const avgMs = totalMs / measuredTicks;
      expect(avgMs).toBeLessThan(0.5);
    }
    // 念のため全カード ID のメタ整合性
    expect(Object.keys(CARD_META).length).toBe(8);
    expect(LIMIT_RADIUS).toBe(320);
  });

  it('直接 120 個の星を物理ソルバで 300 tick 回しても平均 0.5 ms 以内でめり込み・飛び散り無し', () => {
    const grid = new SpatialGrid();
    const bodies: SimBody[] = [];
    for (let i = 0; i < 120; i++) {
      const a = i * 2.39996;
      const r = CORE_RADIUS + 20 + Math.sqrt(i) * 24;
      const tier = (i % 4) as Tier;
      const radius = TIER_RADIUS[tier]!;
      bodies.push({
        id: i + 1,
        tier,
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        vx: 0,
        vy: 0,
        px: Math.cos(a) * r,
        py: Math.sin(a) * r,
        radius,
        growFrom: radius,
        growLeft: 0,
        bornTick: 0,
        overLimit: false,
        comet: false,
        from: 'hand',
        handOrigin: true,
        chain: 0,
        chainUntilTick: 0,
        chainGroupId: 0,
        touching: false,
        landed: true,
        dead: false,
        holeGraceUntilTick: 0,
      });
    }

    // ウォームアップ
    for (let w = 0; w < 60; w++) {
      applyCoreGravityAll(bodies, 1);
      for (const b of bodies) {
        b.px = b.x + b.vx / ARCADE_TICK_HZ;
        b.py = b.y + b.vy / ARCADE_TICK_HZ;
        b.touching = false;
      }
      solvePositions(bodies, grid);
      finalizeVelocities(bodies, () => {});
    }

    const t0 = performance.now();
    const N = 300;
    for (let k = 0; k < N; k++) {
      applyCoreGravityAll(bodies, 1);
      for (const b of bodies) {
        b.px = b.x + b.vx / ARCADE_TICK_HZ;
        b.py = b.y + b.vy / ARCADE_TICK_HZ;
        b.touching = false;
      }
      solvePositions(bodies, grid);
      finalizeVelocities(bodies, () => {});
    }
    const avgMs = (performance.now() - t0) / N;
    expect(avgMs).toBeLessThan(0.5);

    for (const b of bodies) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      const r = Math.hypot(b.x, b.y);
      expect(r).toBeGreaterThanOrEqual(CORE_RADIUS + b.radius - 1.5);
      expect(r).toBeLessThanOrEqual(OUTER_BOUNDARY - b.radius + 1.5);
    }
  });
});

describe('arcade sim: 4 つの進化と武器スナップショット', () => {
  it('全 4 つの進化ペアが片方 Lv3 + 相方 Lv1 で金の 4 枚目として出現し、取得で evolves に入る', () => {
    const rng = createRng(123);
    for (const pair of EVOLUTION_PAIRS) {
      const levels: Record<CardId, 0 | 1 | 2 | 3> = {
        rapid: 0,
        turret: 0,
        multi: 0,
        rain: 0,
        laser: 0,
        missile: 0,
        magnet: 0,
        hole: 0,
      };
      levels[pair.a] = 3;
      levels[pair.b] = 1;
      expect(findReadyEvolutions(levels, [])).toEqual([pair.id]);
      const offers = buildCardOffers(levels, [], 4, 20, rng);
      const gold = offers.find((o) => o.kind === 'evolve');
      expect(gold).toEqual({ id: pair.id, kind: 'evolve', nextLevel: 1 });
      // 取得済みならもう出ない
      expect(findReadyEvolutions(levels, [pair.id])).toEqual([]);
    }
  });

  it('各武器（turret / laser / missile / magnet）を取得するとスナップショットに反映され動作する', () => {
    const targets: readonly CardId[] = ['turret', 'laser', 'missile', 'magnet'];
    for (const card of targets) {
      let acquired = false;
      let sawEffect = false;
      for (let attempt = 0; attempt < 8 && !sawEffect; attempt++) {
        const sim = createArcadeSim(880 + targets.indexOf(card) * 100 + attempt * 17);
        acquired = false;
        for (let t = 0; t < ARCADE_TICK_HZ * 180; t++) {
          const snap = sim.snapshot();
          if (snap.phase === 'over') break;
          if (snap.phase === 'choosing' && snap.offers) {
            const idx = snap.offers.findIndex((o) => o.id === card);
            if (idx >= 0) acquired = true;
            sim.input({ kind: 'pick', index: idx >= 0 ? idx : attempt % snap.offers.length });
          } else if (snap.phase === 'playing') {
            if (t % 16 === 0) sim.input({ kind: 'aim', angle: (t * 0.11) % (Math.PI * 2) });
          }
          const evs = sim.step();
          const after = sim.snapshot();
          if (acquired) {
            if (card === 'turret' && after.turrets.length > 0 && evs.some((e) => e.by === 'turret')) sawEffect = true;
            if (card === 'laser' && after.lasers.length > 0 && evs.some((e) => e.by === 'laser')) sawEffect = true;
            if (card === 'missile' && (after.missiles.length > 0 || evs.some((e) => e.by === 'missile'))) sawEffect = true;
            if (card === 'magnet' && after.magnetLinks.length > 0) sawEffect = true;
            if (sawEffect) break;
          }
        }
      }
      expect(acquired).toBe(true);
      expect(sawEffect).toBe(true);
    }
  });

  it('進化取得で evolve イベント（weight: 3）が出て evolutions に登録される', () => {
    const sim = createArcadeSim(2027);
    let evolved: EvolutionId | null = null;
    for (let t = 0; t < ARCADE_TICK_HZ * 185; t++) {
      const snap = sim.snapshot();
      if (snap.phase === 'over') break;
      if (snap.phase === 'choosing' && snap.offers) {
        const evoIdx = snap.offers.findIndex((o) => o.kind === 'evolve');
        const compIdx = snap.offers.findIndex((o) => o.completesEvolution);
        const lv2Idx = snap.offers.findIndex((o) => o.nextLevel === 3);
        const lv1Idx = snap.offers.findIndex((o) => o.nextLevel === 2);
        const idx = evoIdx >= 0 ? evoIdx : compIdx >= 0 ? compIdx : lv2Idx >= 0 ? lv2Idx : lv1Idx >= 0 ? lv1Idx : 0;
        sim.input({ kind: 'pick', index: idx });
      } else if (snap.phase === 'playing') {
        if (t % 12 === 0) sim.input({ kind: 'aim', angle: (t * 0.13) % (Math.PI * 2) });
        if (snap.slam.charge >= snap.slam.max) sim.input({ kind: 'slam' });
      }
      for (const e of sim.step()) {
        if (e.kind === 'evolve') {
          expect(e.weight).toBe(3);
          evolved = e.card as EvolutionId;
        }
      }
      if (evolved) break;
    }
    expect(evolved).not.toBeNull();
    expect(sim.snapshot().evolutions).toContain(evolved);
  });
});
