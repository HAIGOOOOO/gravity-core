import { describe, expect, it } from 'vitest';
import type { GameEvent, GameSnapshot, SpecialKind, Tier } from '../contracts/game';
import { dropAt } from '../fixtures';
import { LAUNCH_COOLDOWN, SPECIAL_TIER, TICK_HZ } from '../game/constants';
import { createSimulation } from '../game/simulation';
import { CODEX_ENTRIES, createCodexStore, evaluateCodex } from './codex';

const empty = (): GameSnapshot => createSimulation(7, { bodies: [] }).getSnapshot();
const bodiesFound = (events: readonly GameEvent[], snapshot = empty()) =>
  evaluateCodex({ events, snapshot }).filter(entry => entry.category === 'body').map(entry => entry.id);
const event = (partial: Partial<GameEvent>): GameEvent => ({ sequence: 1, tick: 30, kind: 'launch', ...partial });
const id = (kind: SpecialKind) => `body-special-${kind === 'blackHole' ? 'black-hole' : kind}`;

describe('盤面で出会う天体12種', () => {
  it('通常9種と特殊3種は別項目で、待ち行列と最高Tierだけでは点かない', () => {
    const entries = CODEX_ENTRIES.filter(entry => entry.category === 'body');
    expect(entries).toHaveLength(12);
    expect(entries.every(entry => entry.art !== undefined)).toBe(true);
    expect(bodiesFound([], { ...empty(), bestTierThisRun: 8,
      nextKinds: ['blackHole', 'comet', 'pulsar'] })).toEqual([]);
  });

  it.each(['blackHole', 'comet', 'pulsar'] as const)('%sを本物の計算へ撃つと、その種類だけ発見する', kind => {
    const sim = createSimulation(7, { bodies: [], queueKinds: [kind, null, null] });
    expect(bodiesFound([], sim.getSnapshot())).toEqual([]);
    expect(sim.submitLaunch(dropAt(0)).accepted).toBe(true);
    const events = sim.stepFixed();
    expect(bodiesFound(events, sim.getSnapshot())).toEqual([id(kind)]);
    expect(bodiesFound([], sim.getSnapshot())).toEqual([id(kind)]);
    // 特殊の仮のTierは、通常天体の発見にはならない。
    expect(bodiesFound([event({ kind: 'land', sourceTier: SPECIAL_TIER[kind], special: kind })])).toEqual([id(kind)]);
  });

  it('消えた特殊天体も出来事から復元し、最初の出会いを保存する', () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); } };
    const store = createCodexStore(storage);
    store.feed([event({ special: 'comet', tick: 20 }), event({ special: 'comet', tick: 50 })], empty(),
      { runIndex: 4, nowMs: 1000, recordId: 'real-run' });
    store.feed([event({ special: 'comet', tick: 1 })], empty(), { runIndex: 5, nowMs: 2000 });
    expect(createCodexStore(storage).discovery(id('comet'))).toEqual({
      id: id('comet'), foundAtMs: 1000, runIndex: 4, tick: 20, recordId: 'real-run',
    });
  });

  it('彗星の合体と超新星、吸い込まれた通常天体も取りこぼさない', () => {
    expect(bodiesFound([event({ kind: 'merge', special: 'comet', sourceTier: 5, resultTier: 6 })]))
      .toEqual(['body-t5', 'body-t6', id('comet')]);
    expect(bodiesFound([event({ kind: 'supernova', special: 'comet', sourceTier: 8 })]))
      .toEqual(['body-t8', id('comet')]);
    expect(bodiesFound([event({ kind: 'special', special: 'blackHole', specialPhase: 'swallow', sourceTier: 2 })]))
      .toEqual(['body-t2', id('blackHole')]);
  });

  it('通常天体を飛び級で見ても、下位の階級を推測で埋めない', () => {
    expect(bodiesFound([event({ kind: 'merge', sourceTier: 6, resultTier: 7 })], { ...empty(), bestTierThisRun: 7 }))
      .toEqual(['body-t6', 'body-t7']);
    const body = { id: 1, tier: 5 as Tier, x: 0, y: 0, vx: 0, vy: 0, radius: 1,
      bornTick: 9, chain: 0, chainUntilTick: 0, overLimit: false };
    const store = createCodexStore();
    store.feed([], { ...empty(), tick: 90, bodies: [body] }, { runIndex: 1, nowMs: 100 });
    expect(store.discovery('body-t5')?.tick).toBe(9);
    expect(store.isFound('body-t4')).toBe(false);
  });

  it('イベントの無い再観測でも、特殊天体のbornTickを残す', () => {
    const sim = createSimulation(7, { bodies: [], queueKinds: ['pulsar', null, null] });
    sim.submitLaunch(dropAt(0));
    for (let i = 0; i < LAUNCH_COOLDOWN * TICK_HZ; i++) sim.stepFixed();
    const snapshot = sim.getSnapshot();
    const born = snapshot.bodies.find(body => body.kind === 'pulsar')!.bornTick;
    const store = createCodexStore();
    store.feed([], snapshot, { runIndex: 1, nowMs: 100 });
    expect(store.discovery(id('pulsar'))?.tick).toBe(born);
  });

  it('保存の読取だけが拒否されても、読めなかった既存の発見を上書きしない', () => {
    let raw = JSON.stringify({ version: 1, found: {
      'body-t8': { id: 'body-t8', foundAtMs: 10, runIndex: 1, tick: 9 },
    }, seenMs: 0 });
    const original = raw;
    let denied = true;
    const storage = {
      getItem: () => { if (denied) throw new Error('read denied'); return raw; },
      setItem: (_key: string, value: string) => { raw = value; },
    };
    const blocked = createCodexStore(storage);
    blocked.feed([event({ sourceTier: 0 })], empty(), { runIndex: 2, nowMs: 20 });
    expect(blocked.isFound('body-t0')).toBe(true);
    blocked.markAllSeen(30);
    expect(raw).toBe(original);
    denied = false;
    blocked.feed([event({ sourceTier: 1 })], empty(), { runIndex: 2, nowMs: 40 });
    expect(raw).toBe(original); // 読取が戻っても空から始めたstoreは書かない。
    const restored = createCodexStore(storage);
    expect(restored.isFound('body-t8')).toBe(true);
    restored.feed([event({ sourceTier: 0 })], empty(), { runIndex: 3, nowMs: 50 });
    const reopened = createCodexStore(storage);
    expect(reopened.isFound('body-t8')).toBe(true);
    expect(reopened.isFound('body-t0')).toBe(true);
  });
});
