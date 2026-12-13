import { describe, expect, it } from 'vitest';
import type { GameEvent, SpecialKind, Tier } from '../contracts/game';
import { CORE_RADIUS, DROP_SPEED, TIER_RADIUS } from '../game/constants';
import { createSimulation, type SimulationSetup } from '../game/simulation';
import { parseReplay, createReplayRecord, serializeReplay, snapshotHash } from './record';
import { highlightsFromRun, findHighlights } from './highlights';
import { runReplay, type IndexedEvent } from './engine';
import { createReplayPlayer } from './player';

const specials = new Set(['blackHole', 'comet', 'pulsar']);
const indexed = (at: number, event: Omit<GameEvent, 'sequence' | 'tick'>): IndexedEvent =>
  ({ at, event: { sequence: at, tick: at - 1, ...event } });
const scan = (events: IndexedEvent[]) => highlightsFromRun({ events, checkpoints: [], critical: null });

describe('特殊天体が最初に働いた場面', () => {
  it('発射・着地・予告・終了を入口にせず、3種の最初の作用を時刻順に残す', () => {
    const events = [
      indexed(1, { kind: 'launch', special: 'blackHole' }),
      indexed(2, { kind: 'land', special: 'pulsar' }),
      indexed(3, { kind: 'special', special: 'pulsar', specialPhase: 'ignite' }),
      indexed(4, { kind: 'special', special: 'blackHole', specialPhase: 'swallow' }),
      indexed(5, { kind: 'special', special: 'blackHole', specialPhase: 'close' }),
      indexed(10, { kind: 'merge', special: 'comet' }),
      indexed(20, { kind: 'special', special: 'blackHole', specialPhase: 'open' }),
      indexed(30, { kind: 'special', special: 'pulsar', specialPhase: 'pulse' }),
      indexed(40, { kind: 'special', special: 'blackHole', specialPhase: 'open' }),
      indexed(50, { kind: 'supernova', special: 'comet' }),
      indexed(60, { kind: 'special', special: 'pulsar', specialPhase: 'pulse' }),
    ];
    const before = structuredClone(events), result = scan(events);
    expect(result.filter(h => specials.has(h.kind))).toEqual([
      { kind: 'comet', tick: 10, value: 1 }, { kind: 'blackHole', tick: 20, value: 1 }, { kind: 'pulsar', tick: 30, value: 1 },
    ]);
    expect(result).toContainEqual({ kind: 'supernova', tick: 50, value: 1 });
    expect(events).toEqual(before);
  });
  it('特殊の発射/着地しか無い記録と空の記録には追加しない', () => {
    expect(scan([indexed(1, { kind: 'launch', special: 'comet' }), indexed(2, { kind: 'land', special: 'comet' })])).toEqual([]);
    expect(scan([])).toEqual([]);
  });
});

const up = -Math.PI / 2;
function actual(kind: SpecialKind, tier: Tier = 5) {
  const radius = CORE_RADIUS + TIER_RADIUS[tier];
  const setup: SimulationSetup = { bodies: [{ tier, x: radius * Math.cos(up), y: radius * Math.sin(up) }],
    queue: [0, 0, 0], queueKinds: [kind, null, null], heat: kind === 'pulsar' ? 80 : 0 };
  const sim = createSimulation(1, setup);
  expect(sim.submitLaunch({ originAngleRadians: up, vx: -Math.cos(up) * DROP_SPEED, vy: -Math.sin(up) * DROP_SPEED }).accepted).toBe(true);
  for (let tick = 0; tick < 480; tick++) sim.stepFixed();
  const record = createReplayRecord(sim, { setup }), roundTrip = parseReplay(serializeReplay(record));
  expect(roundTrip).not.toBeNull();
  return { record: roundTrip!, final: sim.getSnapshot() };
}

describe('実際の特殊作用と再生の往復', () => {
  it.each(['blackHole', 'comet', 'pulsar'] as const)('%sの入口が実際の作用tickを指し、往復しても最後が一致する', kind => {
    const { record, final } = actual(kind), run = runReplay(record);
    expect(run.ok).toBe(true); if (!run.ok) return;
    const event = run.events.find(({ event }) => kind === 'comet'
      ? (event.kind === 'merge' || event.kind === 'supernova') && event.special === kind
      : event.kind === 'special' && event.special === kind && event.specialPhase === (kind === 'blackHole' ? 'open' : 'pulse'));
    expect(event).toBeDefined();
    const found = findHighlights(record); expect(found.ok).toBe(true); if (!found.ok) return;
    const highlight = found.highlights.find(h => h.kind === kind); expect(highlight?.tick).toBe(event!.at);
    const start = createReplayPlayer(record); expect(start.ok).toBe(true); if (!start.ok) return;
    const p = start.player; p.seek(highlight!.tick - 1); p.step(1);
    expect(p.events).toContainEqual(event!.event);
    const once = p.snapshot(); p.seek(0); p.seek(highlight!.tick); expect(p.snapshot()).toEqual(once);
    expect(p.seek(record.endTick)).toEqual(final); expect(snapshotHash(p.snapshot())).toBe(record.finalHash);
  });
  it('最初の彗星がTier8へ当たる場合、彗星と通常の超新星の両入口を失わない', () => {
    const { record } = actual('comet', 8), result = findHighlights(record);
    expect(result.ok).toBe(true); if (!result.ok) return;
    const comet = result.highlights.find(h => h.kind === 'comet'), nova = result.highlights.find(h => h.kind === 'supernova');
    expect(comet).toBeDefined(); expect(nova?.tick).toBe(comet?.tick);
  });
});
