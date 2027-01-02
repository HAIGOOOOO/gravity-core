import { describe, expect, it } from 'vitest';
import type { ArcadeEvent } from '../types';
import { type Callout, ArcadeEffects } from './effects';
import { createFakeArcadeSim } from './fake-sim';
import { shortPoints } from './palette';
import { RunStory } from './story';

const snap = (over = {}) => ({ ...createFakeArcadeSim(7, { mode: 'play' }).snapshot(), ...over });

describe('この回の物語', () => {
  it('いちばん大きい瞬間だけが写真になり、近い旗は大きい方だけ残る', () => {
    const s = new RunStory();
    expect(s.add('chainEnd', 50_000, snap({ timeLeftSeconds: 150 }))).toBe(true);
    expect(s.add('holeBurst', 900_000, snap({ timeLeftSeconds: 145 }))).toBe(true);
    expect(s.add('chainEnd', 80_000, snap({ timeLeftSeconds: 60 }))).toBe(false);
    expect(s.best?.kind).toBe('holeBurst');
    expect(s.flags().map((f) => f.points)).toEqual([900_000, 80_000]);
    expect(s.nickname(snap())).toBe('ブラックホールの主');
  });

  it('大きな点は万と億で短く読める', () => {
    expect(shortPoints(9_600)).toBe('9,600');
    expect(shortPoints(45_200)).toBe('4.5万');
    expect(shortPoints(1_227_400)).toBe('123万');
    expect(shortPoints(230_000_000)).toBe('2.3億');
  });
});

describe('大きな言葉は 1 つだけ', () => {
  const chain = (n: number): ArcadeEvent => ({ tick: 1, kind: 'merge', weight: 2, x: 0, y: 0, tier: 1, resultTier: 2, chain: n });

  it('連鎖の数字は大きな言葉に割り込まず、いつも決まった 1 か所で数える', () => {
    const said: Callout[] = [];
    const combo: number[] = [];
    const fx = new ArcadeEffects({ onCallout: (c) => said.push(c), onCombo: (n) => combo.push(n) });
    fx.handleEvents([{ tick: 1, kind: 'slam', weight: 3, x: 0, y: 0 }, chain(5)], snap());
    expect(said.map((c) => c.text)).toEqual(['重力崩壊']);
    for (let i = 0; i < 30; i++) fx.update(0.05, snap());
    fx.handleEvents([chain(6)], snap());
    expect(said.map((c) => c.text)).toEqual(['重力崩壊']);
    expect(combo).toEqual([5, 6]);
  });

  it('穴がある間は、穴の点だけを大きく見せる', () => {
    const said: Callout[] = [];
    const fx = new ArcadeEffects({ onCallout: (c) => said.push(c) });
    const hole = createFakeArcadeSim(1, { mode: 'stress' }).snapshot();
    fx.handleEvents([chain(6)], hole);
    expect(said).toHaveLength(0);
  });
});
