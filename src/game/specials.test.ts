import { describe, expect, it } from 'vitest';
import type { GameEvent, LaunchCommand, SimulationPort, Tier } from '../contracts/game';
import {
  CORE_RADIUS,
  DROP_SPEED,
  PULSAR_HEAT,
  SPECIAL_CHANCE,
  SPECIAL_FIRST_DRAW,
  SPECIAL_MIN_GAP,
  TIER_BASE_SCORE,
  TIER_RADIUS,
} from './constants';
import { createRng } from './rng';
import { createSimulation, restoreSimulation } from './simulation';
import { pickSpecialKind, rollSpecial } from './specials';

const UP = -Math.PI / 2;
const DOWN = Math.PI / 2;

function drop(angle: number): LaunchCommand {
  return { originAngleRadians: angle, vx: -Math.cos(angle) * DROP_SPEED, vy: -Math.sin(angle) * DROP_SPEED };
}

function run(sim: SimulationPort, ticks: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) all.push(...sim.stepFixed());
  return all;
}

/** 核の表面に乗せる */
function onCore(tier: Tier, angle: number) {
  const r = CORE_RADIUS + TIER_RADIUS[tier];
  return { tier, x: r * Math.cos(angle), y: r * Math.sin(angle) };
}

describe('特殊天体の抽選', () => {
  it('最初の数投と、前の特殊天体のすぐ後は出ない（乱数も引かない）', () => {
    const a = createRng(7);
    const b = createRng(7);
    expect(rollSpecial(a, { launches: SPECIAL_FIRST_DRAW - 1, sinceSpecial: 99, reward: true, heat: 0 })).toBeNull();
    expect(rollSpecial(a, { launches: 99, sinceSpecial: SPECIAL_MIN_GAP - 1, reward: true, heat: 0 })).toBeNull();
    expect(a.state()).toBe(b.state());
  });

  it('大きい連鎖のごほうびがあれば、出せる時に必ず出る', () => {
    const rng = createRng(1);
    for (let i = 0; i < 50; i++) {
      expect(rollSpecial(rng, { launches: 20, sinceSpecial: SPECIAL_MIN_GAP, reward: true, heat: 0 })).not.toBeNull();
    }
  });

  it('出せる時の出る割合は SPECIAL_CHANCE 前後', () => {
    const rng = createRng(3);
    let hits = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      if (rollSpecial(rng, { launches: 20, sinceSpecial: SPECIAL_MIN_GAP, reward: false, heat: 0 })) hits++;
    }
    expect(hits / n).toBeGreaterThan(SPECIAL_CHANCE * 0.9);
    expect(hits / n).toBeLessThan(SPECIAL_CHANCE * 1.1);
  });

  it('熱い時はパルサーが出やすい', () => {
    const count = (heat: number) => {
      let n = 0;
      for (let i = 0; i < 1000; i++) if (pickSpecialKind(i / 1000, heat) === 'pulsar') n++;
      return n;
    };
    expect(count(80)).toBeGreaterThan(count(0) * 1.5);
  });

  it('普通に遊ぶと、待ち行列に特殊天体が混ざってくる', () => {
    const sim = createSimulation(11);
    const seen = new Set<string>();
    for (let i = 0; i < 120 && sim.getSnapshot().phase === 'active'; i++) {
      const k = sim.getSnapshot().nextKinds?.[2];
      if (k) seen.add(k);
      // 撃ちっぱなしにせず、毎回 0.6 秒進める（向きを回して山を偏らせない）
      sim.submitLaunch(drop(UP + i * 2.4));
      run(sim, 72);
    }
    expect(seen.size).toBeGreaterThan(0);
  });
});

describe('ブラックホール', () => {
  function setup() {
    return createSimulation(1, {
      bodies: [onCore(0, UP + 0.9), onCore(5, DOWN)],
      queue: [0, 0, 0],
      queueKinds: ['blackHole', null, null],
    });
  }

  it('着いた所で開き、小さい天体を飲み込み、時間で閉じる', () => {
    const sim = setup();
    expect(sim.submitLaunch(drop(UP)).accepted).toBe(true);
    const events = run(sim, 120 * 4);
    const phases = events.filter((e) => e.kind === 'special').map((e) => e.specialPhase);
    expect(phases).toContain('open');
    expect(phases).toContain('swallow');
    expect(phases[phases.length - 1]).toBe('close');
    const s = sim.getSnapshot();
    // 残るのは大きい Tier 5 だけ。ブラックホールも消えている
    expect(s.bodies.map((b) => b.tier)).toEqual([5]);
  });

  it.each([2, 3, 4])('%i 個を同じ穴へ撃ち込み、3 個以上なら閉じる時に一度だけ冷却する', (count) => {
    const sim = createSimulation(1, {
      bodies: [onCore(0, UP + 0.9)], heat: 60, queue: [0, 0, 1], queueKinds: ['blackHole', null, null],
    });
    const events: GameEvent[] = [];
    for (let i = 0; i < count; i++) {
      expect(sim.submitLaunch(drop(UP)).accepted).toBe(true);
      events.push(...run(sim, 65));
    }
    const copy = restoreSimulation(sim.exportState());
    const tail = run(sim, 360);
    expect(run(copy, 360)).toEqual(tail);
    events.push(...tail);
    expect(events.filter(e => e.specialPhase === 'swallow').map(e => e.swallowed))
      .toEqual(Array.from({ length: count }, (_, i) => i + 1));
    expect(events.filter(e => e.specialPhase === 'close')).toEqual([
      expect.objectContaining({ swallowed: count, heatDelta: count >= 3 ? -18 : 0 }),
    ]);
    expect(sim.getSnapshot().score).toBe(0);
    expect(copy.getSnapshot()).toEqual(sim.getSnapshot());
  });

  it('代償: 飲み込んだ天体は点にならない', () => {
    const sim = setup();
    sim.submitLaunch(drop(UP));
    run(sim, 120 * 4);
    expect(sim.getSnapshot().score).toBe(0);
  });

  it('開いている間、残り秒数が見え、限界には数えない', () => {
    const sim = setup();
    sim.submitLaunch(drop(UP));
    let seen = false;
    for (let i = 0; i < 120 * 2; i++) {
      sim.stepFixed();
      const h = sim.getSnapshot().bodies.find((b) => b.kind === 'blackHole');
      if (h?.specialLeftSeconds !== undefined) {
        seen = true;
        expect(h.overLimit).toBe(false);
      }
    }
    expect(seen).toBe(true);
  });

  it('開いている間は、その場から動かない（核へ沈まない）', () => {
    const sim = setup();
    sim.submitLaunch(drop(UP));
    let first: { x: number; y: number } | null = null;
    let maxMove = 0;
    for (let i = 0; i < 120 * 3; i++) {
      sim.stepFixed();
      const h = sim.getSnapshot().bodies.find((b) => b.kind === 'blackHole');
      if (h?.specialLeftSeconds === undefined) continue;
      if (!first) first = { x: h.x, y: h.y };
      else maxMove = Math.max(maxMove, Math.hypot(h.x - first.x, h.y - first.y));
    }
    expect(first).not.toBeNull();
    expect(maxMove).toBeLessThan(0.01);
  });
});

describe('虹の彗星', () => {
  it('階級に関係なく、触れた天体の 1 つ上になる', () => {
    const sim = createSimulation(1, { bodies: [onCore(5, UP)], queue: [0, 0, 0], queueKinds: ['comet', null, null] });
    sim.submitLaunch(drop(UP));
    const merges = run(sim, 240).filter((e) => e.kind === 'merge');
    expect(merges).toHaveLength(1);
    expect(merges[0]!.special).toBe('comet');
    expect(merges[0]!.resultTier).toBe(6);
    expect(merges[0]!.scoreDelta).toBe(TIER_BASE_SCORE[5]);
    expect(sim.getSnapshot().bodies.map((b) => b.tier)).toEqual([6]);
  });

  it('代償: 小さい天体に触れると、そこで使い切る', () => {
    const sim = createSimulation(1, {
      bodies: [onCore(0, UP), onCore(6, DOWN)],
      queue: [0, 0, 0],
      queueKinds: ['comet', null, null],
    });
    sim.submitLaunch(drop(UP));
    const merges = run(sim, 240).filter((e) => e.kind === 'merge');
    expect(merges).toHaveLength(1);
    expect(merges[0]!.resultTier).toBe(1);
    expect(sim.getSnapshot().bodies.map((b) => b.tier).sort()).toEqual([1, 6]);
  });

  it('Tier 8 に触れると超新星になる', () => {
    const sim = createSimulation(1, { bodies: [onCore(8, UP)], queue: [0, 0, 0], queueKinds: ['comet', null, null] });
    sim.submitLaunch(drop(UP));
    const events = run(sim, 240);
    expect(events.some((e) => e.kind === 'supernova' && e.special === 'comet')).toBe(true);
    expect(sim.getSnapshot().bodies).toHaveLength(0);
  });
});

describe('パルサー', () => {
  function setup(withPulsar: boolean) {
    return createSimulation(1, {
      bodies: [onCore(2, DOWN - 0.8), onCore(2, DOWN + 0.8)],
      heat: 80,
      queue: [0, 0, 0],
      queueKinds: [withPulsar ? 'pulsar' : null, null, null],
    });
  }

  it('着いて少し後に脈を打ち、熱を下げる', () => {
    const sim = setup(true);
    sim.submitLaunch(drop(UP));
    const pulse = run(sim, 240).find((e) => e.kind === 'special' && e.specialPhase === 'pulse');
    expect(pulse?.heatDelta).toBe(-PULSAR_HEAT);
  });

  it('締めている間に、離れていた同じ天体どうしが合体する', () => {
    const control = setup(false);
    control.submitLaunch(drop(UP));
    expect(run(control, 360).filter((e) => e.kind === 'merge' && e.sourceTier === 2)).toHaveLength(0);

    const sim = setup(true);
    sim.submitLaunch(drop(UP));
    expect(run(sim, 360).filter((e) => e.kind === 'merge' && e.sourceTier === 2)).toHaveLength(1);
  });

  it('代償: 締めている間は撃てない', () => {
    const sim = setup(true);
    sim.submitLaunch(drop(UP));
    for (let i = 0; i < 240; i++) {
      if (sim.stepFixed().some((e) => e.specialPhase === 'pulse')) break;
    }
    expect(sim.getSnapshot().squeezeLeftSeconds).toBeGreaterThan(0);
    expect(sim.submitLaunch(drop(UP))).toEqual({ accepted: false, reason: 'cooldown' });
  });
});

describe('決定性', () => {
  it('同じ種と同じ入力なら、特殊天体を含めて全く同じ結果になる', () => {
    const play = () => {
      const sim = createSimulation(42, {
        bodies: [onCore(0, UP + 0.9), onCore(2, DOWN - 0.8), onCore(2, DOWN + 0.8), onCore(5, 0)],
        heat: 60,
        queue: [0, 0, 0],
        queueKinds: ['blackHole', 'comet', 'pulsar'],
      });
      const log: GameEvent[] = [];
      for (let i = 0; i < 40 && sim.getSnapshot().phase === 'active'; i++) {
        sim.submitLaunch(drop(UP + i * 1.7));
        log.push(...run(sim, 90));
      }
      return { state: sim.exportState(), log };
    };
    const a = play();
    const b = play();
    expect(b.log).toEqual(a.log);
    expect(b.state).toEqual(a.state);
    expect(a.log.filter((e) => e.kind === 'special').length).toBeGreaterThan(0);
  });
});
