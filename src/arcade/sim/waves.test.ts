import { describe, expect, it } from 'vitest';
import type { ArcadeEvent, ArcadeInput, ArcadeSim, ArcadeSnapshot, CardId, CardLevel } from '../types';
import { ARCADE_SECONDS, ARCADE_TICK_HZ } from '../types';
import { buildCardOffers } from './cards';
import { buildSchedule } from './director';
import { createArcadeSim } from './index';
import { createRng } from './rng';
import { OUTER_BOUNDARY } from './tuning';

type Play = (sim: ArcadeSim, snap: ArcadeSnapshot, tick: number) => void;

/** 同じ星（ボスがいればボス）を狙って撃ち、たまったら大技も押す人 */
const aimer: Play = (sim, snap, t) => {
  if (snap.slam.charge >= snap.slam.max && snap.bodies.length >= 25) sim.input({ kind: 'slam' });
  if (t % 20 === 9) sim.input({ kind: 'aim', angle: null });
  if (t % 20 !== 0) return;
  const boss = snap.boss?.stage === 'active' ? snap.boss : null;
  let target: { x: number; y: number } | null = boss;
  if (!target) {
    let far = -1;
    for (const b of snap.bodies) {
      const r = Math.hypot(b.x, b.y);
      if (b.tier === snap.next[0] && r > far) {
        far = r;
        target = b;
      }
    }
  }
  sim.input({ kind: 'aim', angle: target ? Math.atan2(target.y, target.x) : 0 });
  sim.input({ kind: 'tap' });
};
const nobody: Play = () => {};

interface Run {
  sim: ArcadeSim;
  events: ArcadeEvent[];
  perTick: number;
  bodiesAt: number[];
}

function run(seed: number, play: Play, seconds = ARCADE_SECONDS + 10, onTick?: (snap: ArcadeSnapshot) => void): Run {
  const sim = createArcadeSim(seed);
  const events: ArcadeEvent[] = [];
  const bodiesAt: number[] = [];
  let perTick = 0;
  let snap = sim.snapshot();
  for (let t = 0; t < ARCADE_TICK_HZ * 260 && snap.phase !== 'over'; t++) {
    const played = ARCADE_SECONDS - snap.timeLeftSeconds;
    if (played >= seconds) break;
    if (snap.phase === 'choosing') sim.input({ kind: 'pick', index: (seed + snap.gauge.picked) % snap.offers!.length });
    else if (snap.phase === 'playing') play(sim, snap, t);
    const now = sim.step();
    perTick = Math.max(perTick, now.filter((e) => e.weight === 1).length);
    events.push(...now);
    snap = sim.snapshot();
    if (played >= bodiesAt.length) bodiesAt.push(snap.bodies.length);
    onTick?.(snap);
  }
  return { sim, events, perTick, bodiesAt };
}

const LONG = 60_000;

describe('arcade sim: 大群', () => {
  it('予告 → 一斉に降る → 終わり、が 4 回来て、前より星がずっと増え、後ろほど多い', () => {
    const peaks: number[] = [];
    let before = 0;
    let peak = 0;
    let watching = false;
    const gains: number[] = [];
    const { events } = run(11, aimer, undefined, (snap) => {
      const active = snap.swarm?.stage === 'active';
      if (active && !watching) {
        before = snap.bodies.length;
        peak = before;
      }
      if (active) peak = Math.max(peak, snap.bodies.length);
      if (!active && watching) {
        peaks.push(peak);
        gains.push(peak - before);
      }
      watching = active;
    });
    const kinds = events.filter((e) => e.kind.startsWith('swarm')).map((e) => e.kind);
    expect(kinds).toEqual(Array.from({ length: 4 }, () => ['swarmWarn', 'swarmStart', 'swarmEnd']).flat());
    expect(peaks.length).toBe(4);
    for (const g of gains) expect(g).toBeGreaterThanOrEqual(15);
    expect(Math.max(...peaks.slice(1))).toBeGreaterThan(peaks[0]!);
  }, LONG);

  it('大群の間の連打は受け付けられ、星がはじける。大群も穴もボスも無い時の連打は効かない', () => {
    const sim = createArcadeSim(21);
    expect(sim.input({ kind: 'tap' })).toBe(false);
    let accepted = 0;
    let popped = 0;
    for (let t = 0; t < ARCADE_TICK_HZ * 60; t++) {
      const snap = sim.snapshot();
      if (snap.phase === 'choosing') sim.input({ kind: 'pick', index: 0 });
      const tap = snap.swarm?.stage === 'active' && snap.holes.length === 0 && t % 20 === 0;
      if (tap && sim.input({ kind: 'tap' })) accepted++;
      for (const e of sim.step()) if (accepted > 0 && e.kind === 'destroy' && e.by === undefined) popped++;
      if (accepted > 0 && snap.swarm === null) break;
    }
    expect(accepted).toBeGreaterThan(5);
    expect(popped).toBeGreaterThanOrEqual(accepted);
  }, LONG);

  it('0:00 まで降り続け、締めで平均 40 個以上が点になる', () => {
    const eaten = [1, 2, 3, 4, 5].map((seed) => run(seed, aimer).events.filter((e) => e.kind === 'finaleEat').length);
    expect(eaten.reduce((a, b) => a + b, 0) / eaten.length).toBeGreaterThanOrEqual(40);
  }, LONG);

  it('種によって来る向き・並び・時刻が違い、同じ種なら同じ', () => {
    expect(buildSchedule(5)).toEqual(buildSchedule(5));
    const kinds = new Set(Array.from({ length: 30 }, (_, i) => buildSchedule(i).swarms.map((s) => s.pattern).join()));
    expect(kinds.size).toBeGreaterThan(10);
  });
});

describe('arcade sim: ボス星', () => {
  it('狙って撃てば割れ、削れた割合が下がり続け、ためた点が全部入って周りを巻き込む', () => {
    let before = 0;
    let jump = 0;
    const { events, sim } = run(31, aimer, 80, (snap) => {
      if (snap.stats.bosses === 0) before = snap.score;
      else if (jump === 0) jump = snap.score - before;
      if (snap.boss) {
        expect(snap.boss.index).toBe(1);
        expect(snap.boss.hp).toBeLessThanOrEqual(snap.boss.maxHp);
      }
    });
    const order = events.filter((e) => e.kind.startsWith('boss') && e.kind !== 'bossHit').map((e) => e.kind);
    expect(order).toEqual(['bossWarn', 'bossAppear', 'bossBreak']);
    const ratios = events.filter((e) => e.kind === 'bossHit').map((e) => e.ratio!);
    expect(ratios.length).toBeGreaterThan(5);
    for (let i = 1; i < ratios.length; i++) expect(ratios[i]!).toBeLessThanOrEqual(ratios[i - 1]!);
    const broke = events.find((e) => e.kind === 'bossBreak')!;
    expect(broke.weight).toBe(4);
    expect(jump).toBeGreaterThan(0);
    expect(jump).toBeLessThanOrEqual(broke.points! + 1);
    expect(sim.snapshot().stats.bosses).toBe(1);
  }, LONG);

  it('何もしないと割れずに去り、熱が上がる', () => {
    let heatBefore = -1;
    let heatAfter = -1;
    const { events } = run(32, nobody, 90, (snap) => {
      if (snap.boss) heatBefore = snap.heat;
      else if (heatBefore >= 0 && heatAfter < 0) heatAfter = snap.heat;
    });
    expect(events.some((e) => e.kind === 'bossEscape')).toBe(true);
    expect(events.some((e) => e.kind === 'bossBreak')).toBe(false);
    expect(heatAfter).toBeGreaterThan(heatBefore + 15);
  }, LONG);

  it('ボスと星がめり込まず、星は外壁の外へ出ない', () => {
    let deep = 0;
    let out = 0;
    run(33, aimer, 78, (snap) => {
      for (const b of snap.bodies) {
        if (Math.hypot(b.x, b.y) > OUTER_BOUNDARY + 5) out++;
        if (snap.boss?.stage === 'active') {
          const gap = Math.hypot(b.x - snap.boss.x, b.y - snap.boss.y) - b.radius - snap.boss.radius;
          if (gap < -14) deep++;
        }
      }
    });
    expect(out).toBe(0);
    expect(deep).toBe(0);
  }, LONG);
});

describe('arcade sim: 手応え', () => {
  it('10 秒までに 1 度、画面がはじける（weight 3 の explosion）', () => {
    for (const seed of [41, 42, 43, 44]) {
      const { events } = run(seed, aimer, 10);
      expect(events.some((e) => e.kind === 'explosion' && e.weight === 3)).toBe(true);
    }
  });

  it('連打する人は押しっぱなしの人より多く撃てる', () => {
    const shots = (play: Play) => run(51, play, 8).sim.snapshot().stats.shots;
    const hold: Play = (sim, _snap, t) => {
      if (t === 0) sim.input({ kind: 'aim', angle: 1 });
    };
    const mash: Play = (sim, _snap, t) => {
      if (t % 17 === 0) sim.input({ kind: 'aim', angle: 1 });
      if (t % 17 === 8) sim.input({ kind: 'aim', angle: null });
    };
    expect(shots(mash)).toBeGreaterThan(shots(hold) * 1.4);
  });

  it('大技を押すと、盤面の星が半分以下になる', () => {
    let before = 0;
    let lowest = Infinity;
    let since = -1;
    const play: Play = (sim, snap, t) => {
      if (since < 0 && snap.slam.charge >= snap.slam.max && snap.bodies.length >= 32) {
        before = snap.bodies.length;
        since = 0;
        sim.input({ kind: 'slam' });
      } else if (since < 0) {
        if (t % 24 === 0) sim.input({ kind: 'aim', angle: (t * 0.37) % 6.28 });
        if (t % 24 === 10) sim.input({ kind: 'aim', angle: null });
      }
    };
    run(61, play, 170, (snap) => {
      if (since >= 0 && since < ARCADE_TICK_HZ * 2) {
        since++;
        lowest = Math.min(lowest, snap.bodies.length);
      }
    });
    expect(before).toBeGreaterThanOrEqual(32);
    expect(lowest).toBeLessThanOrEqual(before / 2);
  }, LONG);

  it('穴の出来事は、開いてから爆発まで同じ holeId を持つ', () => {
    const { events } = run(71, aimer, 120);
    const ids = new Map<number, string[]>();
    for (const e of events) {
      if (!e.kind.startsWith('hole')) continue;
      expect(e.holeId).toBeDefined();
      ids.set(e.holeId!, [...(ids.get(e.holeId!) ?? []), e.kind]);
    }
    expect(ids.size).toBeGreaterThan(0);
    const done = [...ids.values()].filter((k) => k.includes('holeBurst'));
    expect(done.length).toBeGreaterThan(0);
    for (const k of done) {
      expect(k[0]).toBe('holeOpen');
      expect(k[k.length - 1]).toBe('holeBurst');
      expect(k[k.length - 2]).toBe('holeCollapse');
    }
  }, LONG);

  it('1 tick の小さい出来事は 24 個まで。3 分の記録からの再生は完全に同じ', () => {
    const first = run(81, aimer);
    expect(first.perTick).toBeLessThanOrEqual(24);
    // 触らない人は星が 90 個近く残る。それでも締めは 1 個ずつ
    expect(run(82, nobody).perTick).toBeLessThanOrEqual(24);

    const log = first.sim.log();
    const replay = createArcadeSim(81);
    const replayed: ArcadeEvent[] = [];
    let li = 0;
    while (replay.snapshot().phase !== 'over') {
      while (li < log.length && log[li]!.tick === replay.snapshot().tick) {
        expect(replay.input(log[li]!.input as ArcadeInput)).toBe(true);
        li++;
      }
      replayed.push(...replay.step());
    }
    expect(replayed).toEqual(first.events);
    expect(replay.snapshot()).toEqual(first.sim.snapshot());
  }, LONG);

  it('1 回の遊びで、ほとんどの種類の武器の札が 1 度は出る', () => {
    let total = 0;
    const games = 12;
    for (let k = 0; k < games; k++) {
      const levels: Record<CardId, CardLevel> = { rapid: 0, turret: 0, multi: 0, rain: 0, laser: 0, missile: 0, magnet: 0, hole: 0 };
      const seen = new Set<CardId>();
      const rng = createRng(500 + k);
      for (let n = 0; n < 9; n++) {
        const normal = buildCardOffers(levels, [], n, 20, rng, seen).filter((o) => o.kind !== 'evolve');
        for (const o of normal) seen.add(o.id as CardId);
        const pick = normal[n % normal.length]!;
        levels[pick.id as CardId] = pick.nextLevel as CardLevel;
      }
      total += seen.size;
    }
    expect(total / games).toBeGreaterThanOrEqual(7);
  });
});
