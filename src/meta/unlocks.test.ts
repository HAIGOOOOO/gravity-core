import { describe, expect, it } from 'vitest';
import { createAutoPlay } from '../fixtures';
import { evaluateUnlocks, newlyUnlocked, unlockContextFrom, UNLOCKS } from './unlocks';

describe('観測ノートの解放', () => {
  it('入口や遊びの機能を条件にせず、6冊の読み物だけを増やす', () => {
    expect(UNLOCKS).toHaveLength(6);
    expect(UNLOCKS.every(entry => entry.id.startsWith('note-'))).toBe(true);
    expect(new Set(UNLOCKS.map(entry => entry.id)).size).toBe(UNLOCKS.length);
    expect(evaluateUnlocks({ launches: 0 }).unlockedCount).toBe(0);
  });

  it.each(UNLOCKS)('$name の1投前・ちょうど・後で条件と内訳が一致する', entry => {
    const target = entry.measure({ launches: 0 }).target;
    for (const launches of [target - 1, target, target + 1]) {
      const ctx = { launches }, measure = entry.measure(ctx);
      expect(entry.unlocked(ctx)).toBe(launches >= target);
      expect(entry.progress(ctx) === 1).toBe(entry.unlocked(ctx));
      expect(measure.current >= measure.target).toBe(entry.unlocked(ctx));
    }
  });

  it('不正な値を達成扱いにせず、有限の内訳を返す', () => {
    for (const launches of [NaN, Infinity, -Infinity, -5, 0]) {
      const ctx = { launches };
      expect(evaluateUnlocks(ctx).unlockedCount).toBe(0);
      for (const entry of UNLOCKS) expect(entry.measure(ctx).current).toBe(0);
    }
    expect(evaluateUnlocks({ launches: 99.9 }).unlockedCount).toBe(2);
    expect(evaluateUnlocks({ launches: Number.MAX_VALUE }).unlockedCount).toBe(6);
  });

  it('差分は新しいノートだけを定義順に返す。同じ入力は再通知しない', () => {
    expect(newlyUnlocked({ launches: 29 }, { launches: 100 }).map(entry => entry.id))
      .toEqual(['note-merge', 'note-queue']);
    expect(newlyUnlocked({ launches: 100 }, { launches: 100 })).toEqual([]);
    expect(newlyUnlocked({ launches: 100 }, { launches: 0 })).toEqual([]);
  });

  it('実際の盤面の受理数を使い、繰り返し評価しても加算しない', () => {
    const auto = createAutoPlay(7);
    while (auto.sim.getSnapshot().stats.launches < 30) auto.step();
    const sources = { completedLaunches: 70, current: auto.sim.getSnapshot() };
    const before = structuredClone(sources);
    expect(unlockContextFrom(sources)).toEqual({ launches: 100 });
    expect(unlockContextFrom(sources)).toEqual({ launches: 100 });
    expect(sources).toEqual(before);
    expect(unlockContextFrom({ completedLaunches: 100 })).toEqual({ launches: 100 });
  });

  it('完了分や現在分が不正でも、正常な片方だけを数える', () => {
    const stats = createAutoPlay(7).sim.getSnapshot().stats;
    expect(unlockContextFrom({ completedLaunches: NaN, current: { stats: { ...stats, launches: 10 } } }))
      .toEqual({ launches: 10 });
    expect(unlockContextFrom({ completedLaunches: 10, current: { stats: { ...stats, launches: Infinity } } }))
      .toEqual({ launches: 10 });
  });
});
