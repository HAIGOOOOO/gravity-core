import { describe, expect, it } from 'vitest';
import type {
  CorePulseResult,
  CorePulseView,
  GameEvent,
  LaunchCommand,
  SimulationPort,
  Tier,
} from '../contracts/game';
import {
  BLACK_HOLE_RANGE,
  COMET_SHOCK_RADIUS,
  CORE_PULSE_COOL_PER_SECOND,
  CORE_PULSE_HEAT_DROP,
  CORE_PULSE_MAX_CHARGE,
  CORE_PULSE_PULL_RANGE,
  CORE_PULSE_RESONANCE_HEAT,
  CORE_PULSE_SECONDS,
  CORE_PULSE_SPECIAL_CHARGE,
  CORE_PULSE_SUPERNOVA_CHARGE,
  CORE_RADIUS,
  DROP_SPEED,
  HEAT_COOL_PER_SECOND,
  PULSAR_HEAT,
  PULSAR_KICK_RADIUS,
  TICK_HZ,
  TIER_RADIUS,
} from './constants';
import { createSimulation, restoreSimulation, type Simulation, type SimulationSetup } from './simulation';

const UP = -Math.PI / 2;
const DOWN = Math.PI / 2;

type SetupBody = NonNullable<SimulationSetup['bodies']>[number];

function drop(angle: number): LaunchCommand {
  return {
    originAngleRadians: angle,
    vx: -Math.cos(angle) * DROP_SPEED,
    vy: -Math.sin(angle) * DROP_SPEED,
  };
}

function run(sim: SimulationPort, ticks: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) all.push(...sim.stepFixed());
  return all;
}

function onCore(tier: Tier, angle: number, lift = 0): SetupBody {
  const r = CORE_RADIUS + TIER_RADIUS[tier] + lift;
  return { tier, x: r * Math.cos(angle), y: r * Math.sin(angle) };
}

function at(tier: Tier, r: number, angle: number): SetupBody {
  return { tier, x: r * Math.cos(angle), y: r * Math.sin(angle) };
}

function getCorePulse(sim: SimulationPort): CorePulseView {
  const cp = sim.getSnapshot().corePulse;
  expect(cp).toBeDefined();
  return cp!;
}

function triggerPulse(sim: SimulationPort): CorePulseResult {
  expect(sim.triggerCorePulse).toBeTypeOf('function');
  return sim.triggerCorePulse!();
}

/** 5-chain layout (1+2+3+4+5 = 15 raw charge, capped at CORE_PULSE_MAX_CHARGE) at UP. */
function fiveChainAtUp(): SetupBody[] {
  return [
    at(0, CORE_RADIUS + TIER_RADIUS[0], UP),
    at(0, CORE_RADIUS + TIER_RADIUS[0] * 3, UP),
    ...([1, 2, 3, 4] as const).map((tier, index) =>
      at(tier, CORE_RADIUS + TIER_RADIUS[tier] + 35, UP + (index % 2 ? -1 : 1) * 0.55 * (1 + index * 0.25)),
    ),
  ];
}

describe('Core Collapse Pulse (corePulse)', () => {
  describe('charge accumulation & ready emission', () => {
    it('adds +1 for a normal merge and does not mark ready before max', () => {
      const sim = createSimulation(1, {
        bodies: [at(0, CORE_RADIUS + TIER_RADIUS[0], UP), at(0, CORE_RADIUS + TIER_RADIUS[0] * 3, UP)],
        queue: [0, 0, 0],
      });
      expect(getCorePulse(sim).charge).toBe(0);
      expect(getCorePulse(sim).max).toBe(CORE_PULSE_MAX_CHARGE);
      expect(getCorePulse(sim).ready).toBe(false);

      const events = run(sim, TICK_HZ);
      expect(events.filter((e) => e.kind === 'merge')).toHaveLength(1);
      expect(getCorePulse(sim).charge).toBe(1);
      expect(getCorePulse(sim).ready).toBe(false);
      expect(events.some((e) => e.kind === 'corePulse' && e.corePulsePhase === 'ready')).toBe(false);
    });

    it('adds +n for a chain-n merge', () => {
      const sim = createSimulation(1, {
        bodies: [
          at(0, CORE_RADIUS + TIER_RADIUS[0], UP),
          at(0, CORE_RADIUS + TIER_RADIUS[0] * 3, UP),
          at(1, CORE_RADIUS + TIER_RADIUS[1] + 35, UP + 0.55),
        ],
        queue: [0, 0, 0],
      });
      const events = run(sim, TICK_HZ * 3);
      const chains = events.filter((e) => e.kind === 'merge').map((e) => e.chain);
      expect(chains).toEqual([1, 2]);
      expect(getCorePulse(sim).charge).toBe(3);
      expect(getCorePulse(sim).ready).toBe(false);
    });

    it('adds CORE_PULSE_SUPERNOVA_CHARGE (+5) for a supernova', () => {
      const sim = createSimulation(1, {
        bodies: [
          at(8, CORE_RADIUS + TIER_RADIUS[8], UP),
          at(8, CORE_RADIUS + TIER_RADIUS[8] * 3 - 2, UP),
        ],
        queue: [0, 0, 0],
      });
      const events = run(sim, TICK_HZ);
      expect(events.filter((e) => e.kind === 'supernova')).toHaveLength(1);
      expect(getCorePulse(sim).charge).toBe(CORE_PULSE_SUPERNOVA_CHARGE);
      expect(getCorePulse(sim).ready).toBe(false);
    });

    it('adds CORE_PULSE_SPECIAL_CHARGE (+2) when a special body activates', () => {
      const bhSim = createSimulation(1, {
        bodies: [],
        queue: [0, 0, 0],
        queueKinds: ['blackHole', null, null],
      });
      expect(bhSim.submitLaunch(drop(UP)).accepted).toBe(true);
      const bhEvents = run(bhSim, TICK_HZ * 2);
      expect(bhEvents.some((e) => e.kind === 'special' && e.specialPhase === 'open')).toBe(true);
      expect(getCorePulse(bhSim).charge).toBe(CORE_PULSE_SPECIAL_CHARGE);

      const pulsarSim = createSimulation(2, {
        bodies: [],
        heat: 50,
        queue: [0, 0, 0],
        queueKinds: ['pulsar', null, null],
      });
      expect(pulsarSim.submitLaunch(drop(UP)).accepted).toBe(true);
      const pulsarEvents = run(pulsarSim, TICK_HZ * 3);
      expect(pulsarEvents.some((e) => e.kind === 'special' && e.specialPhase === 'pulse')).toBe(true);
      expect(getCorePulse(pulsarSim).charge).toBe(CORE_PULSE_SPECIAL_CHARGE);
    });

    it('caps charge at CORE_PULSE_MAX_CHARGE (10) and emits corePulse:ready exactly once', () => {
      const sim = createSimulation(1, {
        bodies: fiveChainAtUp(),
        queue: [0, 0, 0],
      });
      const events = run(sim, TICK_HZ * 6);
      const merges = events.filter((e) => e.kind === 'merge');
      expect(merges.map((e) => e.chain)).toEqual([1, 2, 3, 4, 5]);
      // Raw sum = 1+2+3+4+5 = 15, must be capped at 10.
      const cp = getCorePulse(sim);
      expect(cp.charge).toBe(CORE_PULSE_MAX_CHARGE);
      expect(cp.ready).toBe(true);
      const readyEvents = events.filter((e) => e.kind === 'corePulse' && e.corePulsePhase === 'ready');
      expect(readyEvents).toHaveLength(1);
    });
  });

  describe('rejection cases', () => {
    it('rejects with noCharge when charge is below max', () => {
      const empty = createSimulation(1, { bodies: [], queue: [0, 0, 0] });
      expect(triggerPulse(empty)).toEqual({ accepted: false, reason: 'noCharge' });

      const partial = createSimulation(1, {
        bodies: [],
        corePulseCharge: CORE_PULSE_MAX_CHARGE - 1,
        queue: [0, 0, 0],
      });
      expect(getCorePulse(partial).charge).toBe(CORE_PULSE_MAX_CHARGE - 1);
      expect(triggerPulse(partial)).toEqual({ accepted: false, reason: 'noCharge' });
    });

    it('rejects with active when Core Pulse is already active', () => {
      const sim = createSimulation(1, {
        bodies: [onCore(1, UP)],
        heat: 80,
        corePulseCharge: CORE_PULSE_MAX_CHARGE,
        queue: [0, 0, 0],
      });
      expect(triggerPulse(sim)).toEqual({ accepted: true });
      expect(triggerPulse(sim)).toEqual({ accepted: false, reason: 'active' });
      run(sim, 20);
      expect(getCorePulse(sim).activeLeftSeconds).toBeGreaterThan(0);
      expect(triggerPulse(sim)).toEqual({ accepted: false, reason: 'active' });
    });

    it('rejects with gameOver when phase is over', () => {
      const sim = createSimulation(1, {
        heat: 99,
        corePulseCharge: CORE_PULSE_MAX_CHARGE,
        bodies: [
          { tier: 8, x: 0, y: -144 },
          { tier: 7, x: 0, y: -326 },
        ],
        queue: [0, 0, 0],
      });
      for (let i = 0; i < TICK_HZ * 5 && sim.getSnapshot().phase !== 'over'; i++) {
        sim.stepFixed();
      }
      expect(sim.getSnapshot().phase).toBe('over');
      expect(triggerPulse(sim)).toEqual({ accepted: false, reason: 'gameOver' });
    });
  });

  describe('activation effects, cooling & lifecycle', () => {
    it('immediately drops heat by CORE_PULSE_HEAT_DROP, resets charge, cools continuously, and emits activate + end', () => {
      const sim = createSimulation(1, {
        bodies: [onCore(1, UP), onCore(3, DOWN)],
        heat: 85,
        corePulseCharge: CORE_PULSE_MAX_CHARGE,
        queue: [0, 0, 0],
      });
      const heatBefore = sim.getSnapshot().heat;
      expect(heatBefore).toBe(85);

      expect(triggerPulse(sim)).toEqual({ accepted: true });

      const afterTrigger = sim.getSnapshot();
      const cpAfter = getCorePulse(sim);
      expect(cpAfter.charge).toBe(0);
      expect(cpAfter.ready).toBe(false);
      expect(cpAfter.activeLeftSeconds).toBeCloseTo(CORE_PULSE_SECONDS, 2);
      expect(afterTrigger.heat).toBeCloseTo(heatBefore - CORE_PULSE_HEAT_DROP, 2);

      // First tick emits corePulse:activate with heatDelta
      const firstEvents = run(sim, 1);
      const activate = firstEvents.find((e) => e.kind === 'corePulse' && e.corePulsePhase === 'activate');
      expect(activate).toBeDefined();
      expect(activate?.heatDelta).toBeCloseTo(-CORE_PULSE_HEAT_DROP, 2);

      // Continuous cooling during active window exceeds normal cooling alone
      const midHeatStart = sim.getSnapshot().heat;
      const sampleTicks = Math.floor(TICK_HZ * 0.5);
      const midEvents = run(sim, sampleTicks);
      const midHeatEnd = sim.getSnapshot().heat;
      const sampleSec = sampleTicks / TICK_HZ;
      expect(midHeatStart - midHeatEnd).toBeGreaterThanOrEqual(CORE_PULSE_COOL_PER_SECOND * sampleSec * 0.9);
      expect(midHeatStart - midHeatEnd).toBeGreaterThan(HEAT_COOL_PER_SECOND * sampleSec);

      // Run through end of active window
      const restEvents = run(sim, TICK_HZ * 2);
      const endEvents = [...firstEvents, ...midEvents, ...restEvents].filter(
        (e) => e.kind === 'corePulse' && e.corePulsePhase === 'end',
      );
      expect(endEvents).toHaveLength(1);
      expect(getCorePulse(sim).activeLeftSeconds).toBe(0);
    });

    it('clamps immediate heat drop to 0 when heat is below CORE_PULSE_HEAT_DROP', () => {
      const sim = createSimulation(1, {
        bodies: [onCore(1, UP)],
        heat: 20,
        corePulseCharge: CORE_PULSE_MAX_CHARGE,
        queue: [0, 0, 0],
      });
      expect(triggerPulse(sim)).toEqual({ accepted: true });
      expect(sim.getSnapshot().heat).toBe(0);

      const events = run(sim, 2);
      const activate = events.find((e) => e.kind === 'corePulse' && e.corePulsePhase === 'activate');
      expect(activate).toBeDefined();
      expect(activate?.heatDelta).toBeCloseTo(-20, 2);
      expect(sim.getSnapshot().heat).toBe(0);
    });
  });

  describe('domino chain induction & no charge during active window', () => {
    function createDominoSim(heat = 90): Simulation {
      // Two Tier 2 bodies separated by ~58px surface gap (< CORE_PULSE_PULL_RANGE = 175px)
      const gap = 2 * (CORE_RADIUS + TIER_RADIUS[2]) * Math.sin(0.9) - 2 * TIER_RADIUS[2];
      expect(gap).toBeGreaterThan(20);
      expect(gap).toBeLessThan(CORE_PULSE_PULL_RANGE);

      return createSimulation(7, {
        bodies: [
          onCore(2, DOWN - 0.9),
          onCore(2, DOWN + 0.9),
          onCore(4, UP),
        ],
        heat,
        corePulseCharge: CORE_PULSE_MAX_CHARGE,
        queue: [0, 0, 0],
      });
    }

    it('pulls separated same-tier bodies into merges with resonance events + extra cooling, while control does not merge', () => {
      // Control: without triggering Core Pulse, separated bodies never merge
      const control = createDominoSim();
      const controlEvents = run(control, Math.round(TICK_HZ * 2.5));
      expect(controlEvents.filter((e) => e.kind === 'merge' && e.sourceTier === 2)).toHaveLength(0);

      // Active Core Pulse: triggers domino merge + resonance event + cooling + zero charge gain while active
      const sim = createDominoSim();
      expect(triggerPulse(sim)).toEqual({ accepted: true });

      const pulseEvents = run(sim, Math.round(TICK_HZ * 2.5));
      const tier2Merges = pulseEvents.filter((e) => e.kind === 'merge' && e.sourceTier === 2);
      expect(tier2Merges.length).toBeGreaterThanOrEqual(1);

      const resonances = pulseEvents.filter((e) => e.kind === 'corePulse' && e.corePulsePhase === 'resonance');
      expect(resonances.length).toBeGreaterThanOrEqual(1);
      expect(resonances[0]!.heatDelta).toBe(-CORE_PULSE_RESONANCE_HEAT);

      // Must NOT gain charge while active (prevents infinite chaining)
      expect(getCorePulse(sim).activeLeftSeconds).toBe(0);
      expect(getCorePulse(sim).charge).toBe(0);
      expect(getCorePulse(sim).ready).toBe(false);
    });
  });

  describe('determinism & state serialization', () => {
    it('produces bit-identical state and event logs for identical seed, launches, and triggerCorePulse()', () => {
      const play = () => {
        const sim = createSimulation(42, {
          bodies: [onCore(2, DOWN - 0.9), onCore(2, DOWN + 0.9), onCore(4, UP)],
          heat: 90,
          corePulseCharge: CORE_PULSE_MAX_CHARGE,
          queue: [1, 0, 2],
        });
        const events: GameEvent[] = [];
        expect(triggerPulse(sim)).toEqual({ accepted: true });
        events.push(...run(sim, 60));
        sim.submitLaunch(drop(0.4));
        events.push(...run(sim, 240));
        return { state: sim.exportState(), events };
      };

      const a = play();
      const b = play();
      expect(b.events).toEqual(a.events);
      expect(b.state).toEqual(a.state);
      expect(a.events.some((e) => e.kind === 'corePulse' && e.corePulsePhase === 'activate')).toBe(true);
      expect(a.events.some((e) => e.kind === 'corePulse' && e.corePulsePhase === 'end')).toBe(true);
    });

    it('restores mid-pulse via exportState() -> restoreSimulation() with bit-identical remaining ticks, events, and final snapshot', () => {
      const original = createSimulation(99, {
        bodies: [onCore(2, DOWN - 0.9), onCore(2, DOWN + 0.9), onCore(4, UP)],
        heat: 95,
        corePulseCharge: CORE_PULSE_MAX_CHARGE,
        queue: [0, 1, 2],
      });
      expect(triggerPulse(original)).toEqual({ accepted: true });
      // Advance 25 ticks into active pulse window
      run(original, 25);
      expect(getCorePulse(original).activeLeftSeconds).toBeGreaterThan(0);

      const saved = original.exportState();
      const restored = restoreSimulation(saved);
      expect(restored.getSnapshot()).toEqual(original.getSnapshot());

      const origTail = run(original, TICK_HZ * 3);
      const restTail = run(restored, TICK_HZ * 3);

      expect(restTail).toEqual(origTail);
      expect(restored.getSnapshot()).toEqual(original.getSnapshot());
      expect(restored.exportState()).toEqual(original.exportState());
      expect(restTail.some((e) => e.kind === 'corePulse' && e.corePulsePhase === 'end')).toBe(true);
    });
  });
});

describe('Upgraded Special Bodies', () => {
  it('Black Hole swirl: induces tangential swirling motion while pulling in, swallows Tier 0-1, and stays anchored', () => {
    const sim = createSimulation(1, {
      bodies: [
        // Unobstructed Tier 0 on the left flank so it gets swallowed cleanly
        onCore(0, UP - 0.65),
        // Tier 2 on the right flank within BLACK_HOLE_RANGE (250) so it swirls without being swallowed
        at(2, CORE_RADIUS + TIER_RADIUS[2] + 95, UP + 0.55),
        onCore(5, DOWN),
      ],
      queue: [0, 0, 0],
      queueKinds: ['blackHole', null, null],
    });

    expect(sim.submitLaunch(drop(UP)).accepted).toBe(true);

    let anchorPos: { x: number; y: number } | null = null;
    let maxAnchorMove = 0;
    let maxTangentialSpeed = 0;
    const allEvents: GameEvent[] = [];

    for (let i = 0; i < TICK_HZ * 4; i++) {
      allEvents.push(...sim.stepFixed());
      const snap = sim.getSnapshot();
      const bh = snap.bodies.find((b) => b.kind === 'blackHole');
      if (bh && bh.specialLeftSeconds !== undefined) {
        if (!anchorPos) {
          anchorPos = { x: bh.x, y: bh.y };
        } else {
          maxAnchorMove = Math.max(maxAnchorMove, Math.hypot(bh.x - anchorPos.x, bh.y - anchorPos.y));
        }
        const orbiter = snap.bodies.find((b) => b.tier === 2 && !b.kind);
        if (orbiter) {
          const dx = orbiter.x - bh.x;
          const dy = orbiter.y - bh.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1 && dist < BLACK_HOLE_RANGE) {
            const tangential = Math.abs(dx * orbiter.vy - dy * orbiter.vx) / dist;
            maxTangentialSpeed = Math.max(maxTangentialSpeed, tangential);
          }
        }
      }
    }

    expect(anchorPos).not.toBeNull();
    expect(maxAnchorMove).toBeLessThan(0.01);
    expect(maxTangentialSpeed).toBeGreaterThan(5);
    expect(allEvents.some((e) => e.kind === 'special' && e.specialPhase === 'swallow')).toBe(true);
    expect(sim.getSnapshot().bodies.some((b) => b.tier === 0)).toBe(false);
  });

  it('Rainbow Comet shockwave: nudges nearby bodies within COMET_SHOCK_RADIUS on merge', () => {
    const target = onCore(5, UP);
    const bystander = onCore(2, UP + 0.85);
    const distBetween = Math.hypot(bystander.x - target.x, bystander.y - target.y);
    expect(distBetween).toBeLessThan(COMET_SHOCK_RADIUS);

    const sim = createSimulation(3, {
      bodies: [target, bystander],
      queue: [0, 0, 0],
      queueKinds: ['comet', null, null],
    });
    // Let initial bodies settle completely on core
    run(sim, TICK_HZ);

    expect(sim.submitLaunch(drop(UP)).accepted).toBe(true);

    let shockImpulse = 0;
    let cometMerged = false;

    for (let i = 0; i < TICK_HZ * 3; i++) {
      const before = sim.getSnapshot().bodies.find((b) => b.tier === 2 && !b.kind);
      const events = sim.stepFixed();
      const after = sim.getSnapshot().bodies.find((b) => b.tier === 2 && !b.kind);
      if (events.some((e) => e.kind === 'merge' && e.special === 'comet')) {
        cometMerged = true;
        if (before && after) {
          shockImpulse = Math.hypot(after.vx - before.vx, after.vy - before.vy);
        }
        break;
      }
    }

    expect(cometMerged).toBe(true);
    expect(shockImpulse).toBeGreaterThan(10);
  });

  it('Pulsar rhythmic kick + squeeze: drops heat by PULSAR_HEAT, jolts nearby bodies, and pulls same-tier bodies together', () => {
    const bystander = onCore(3, UP + 0.9);
    const sim = createSimulation(5, {
      bodies: [
        bystander,
        onCore(2, DOWN - 0.8),
        onCore(2, DOWN + 0.8),
      ],
      heat: 80,
      queue: [0, 0, 0],
      queueKinds: ['pulsar', null, null],
    });
    // Settle initial bodies
    run(sim, TICK_HZ);

    expect(sim.submitLaunch(drop(UP)).accepted).toBe(true);

    let pulseEvent: GameEvent | undefined;
    let kickImpulse = 0;
    const allEvents: GameEvent[] = [];

    for (let i = 0; i < TICK_HZ * 4; i++) {
      const before = sim.getSnapshot().bodies.find((b) => b.tier === 3 && !b.kind);
      const events = sim.stepFixed();
      allEvents.push(...events);
      const after = sim.getSnapshot().bodies.find((b) => b.tier === 3 && !b.kind);

      const pulse = events.find((e) => e.kind === 'special' && e.specialPhase === 'pulse');
      if (pulse) {
        pulseEvent = pulse;
        const distFromPulse =
          pulse.x !== undefined && pulse.y !== undefined && before
            ? Math.hypot(before.x - pulse.x, before.y - pulse.y)
            : 0;
        expect(distFromPulse).toBeLessThan(PULSAR_KICK_RADIUS);
        if (before && after) {
          kickImpulse = Math.hypot(after.vx - before.vx, after.vy - before.vy);
        }
      }
    }

    expect(pulseEvent).toBeDefined();
    expect(pulseEvent?.heatDelta).toBe(-PULSAR_HEAT);
    expect(kickImpulse).toBeGreaterThan(10);
    expect(allEvents.filter((e) => e.kind === 'merge' && e.sourceTier === 2).length).toBeGreaterThanOrEqual(1);
  });
});

describe('60fps Performance Smoke Check', () => {
  it('simulates a heavy board (20+ bodies + Black Hole + Pulsar + Core Pulse + merges) in < 2ms/tick average over 360 ticks', () => {
    const heavyBodies: SetupBody[] = [];
    // Inner ring: 10 bodies
    for (let i = 0; i < 10; i++) {
      const tier = (i % 3) as Tier;
      const angle = (i / 10) * Math.PI * 2;
      heavyBodies.push(onCore(tier, angle));
    }
    // Outer ring: 12 bodies (total 22 bodies)
    for (let i = 0; i < 12; i++) {
      const tier = ((i + 1) % 4) as Tier;
      const angle = (i / 12) * Math.PI * 2 + 0.15;
      heavyBodies.push(at(tier, 175 + (i % 2) * 35, angle));
    }

    const sim = createSimulation(77, {
      bodies: heavyBodies,
      heat: 70,
      corePulseCharge: CORE_PULSE_MAX_CHARGE,
      queue: [0, 1, 2],
      queueKinds: ['blackHole', 'pulsar', null],
    });

    // Launch Black Hole
    sim.submitLaunch(drop(UP));

    const totalTicks = 360;
    const t0 = performance.now();
    for (let tick = 0; tick < totalTicks; tick++) {
      if (tick === 60) sim.triggerCorePulse?.();
      if (tick === 120) sim.submitLaunch(drop(DOWN));
      if (tick === 220) sim.submitLaunch(drop(0.4));
      sim.stepFixed();
    }
    const elapsedMs = performance.now() - t0;
    const avgMsPerTick = elapsedMs / totalTicks;

    expect(avgMsPerTick).toBeLessThan(2);
  });
});
