import { describe, expect, it } from 'vitest';
import { ARCADE_TICK_HZ, type ArcadeEvent } from '../types';
import { createFakeArcadeSim } from './fake-sim';

describe('createFakeArcadeSim', () => {
  it('showcase モードで全主要イベント（連鎖・穴・カード・進化・大技・超新星・締め・終了）が一通り起きる', () => {
    const sim = createFakeArcadeSim(20270102, { mode: 'showcase' });
    const seen = new Set<ArcadeEvent['kind']>();

    for (let i = 0; i < ARCADE_TICK_HZ * 26; i++) {
      const evs = sim.step();
      for (const e of evs) seen.add(e.kind);
      if (sim.snapshot().phase === 'over') break;
    }

    expect(sim.snapshot().phase).toBe('over');
    expect(seen.has('merge')).toBe(true);
    expect(seen.has('chainEnd')).toBe(true);
    expect(seen.has('holeOpen')).toBe(true);
    expect(seen.has('holeMash')).toBe(true);
    expect(seen.has('holeBurst')).toBe(true);
    expect(seen.has('offer')).toBe(true);
    expect(seen.has('evolve')).toBe(true);
    expect(seen.has('slam')).toBe(true);
    expect(seen.has('supernova')).toBe(true);
    expect(seen.has('finaleStart')).toBe(true);
    expect(seen.has('finaleEat')).toBe(true);
    expect(seen.has('over')).toBe(true);
  });

  it('stress モードは星 80 個と全武器（砲台・光線・追尾弾・磁石・穴 2 つ）を維持する', () => {
    const sim = createFakeArcadeSim(1, { mode: 'stress' });
    for (let i = 0; i < 30; i++) sim.step();
    const snap = sim.snapshot();
    expect(snap.bodies.length).toBe(80);
    expect(snap.turrets.length).toBe(6);
    expect(snap.lasers.length).toBe(4);
    expect(snap.missiles.length).toBe(4);
    expect(snap.holes.length).toBe(2);
    expect(snap.magnetLinks.length).toBeGreaterThan(0);
  });

  it('play モードで aim 入力による発射と入力ログ記録が動く', () => {
    const sim = createFakeArcadeSim(99, { mode: 'play' });
    expect(sim.input({ kind: 'aim', angle: -Math.PI / 2 })).toBe(true);
    expect(sim.input({ kind: 'tap' })).toBe(true);
    const events: ArcadeEvent[] = [];
    for (let i = 0; i < 60; i++) events.push(...sim.step());
    expect(events.some((e) => e.kind === 'shot')).toBe(true);
    expect(sim.log().length).toBe(2);
  });
});
