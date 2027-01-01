import { describe, expect, it } from 'vitest';
import { createAutoPlay } from '../fixtures';
import { TICK_HZ } from '../game/constants';
import type { GameEvent } from '../contracts/game';
import { createCodexStore } from './codex';
import { evaluateUnlocks, newlyUnlocked, unlockContextFrom, UNLOCKS } from './unlocks';

const eventNotes = UNLOCKS.filter(entry => entry.condition.kind === 'codex');
const countNotes = UNLOCKS.filter(entry => entry.condition.kind === 'launches');

describe('出会いで読める宇宙のノート', () => {
  it('6冊に絵と出典があり、4冊は図鑑の発見、2冊は累計で開く', () => {
    expect(UNLOCKS).toHaveLength(6); expect(eventNotes).toHaveLength(4); expect(countNotes).toHaveLength(2);
    expect(new Set(UNLOCKS.map(entry => entry.id)).size).toBe(6);
    expect(evaluateUnlocks({ launches: 0 }).unlockedCount).toBe(0);
    for (const entry of UNLOCKS) {
      expect(entry.art).toBeDefined(); expect(entry.source.url.startsWith('https://science.nasa.gov/')).toBe(true);
      expect(entry.description).not.toMatch(/核熱量|限界リング|待ち行列|ゲームオーバー/);
    }
  });

  it.each(eventNotes)('$name は対応する発見だけで開く。投数だけでは開かない', entry => {
    if (entry.condition.kind !== 'codex') throw new Error('試験対象');
    const id = entry.condition.id;
    const before = unlockContextFrom({ completedLaunches: 6000 });
    const after = unlockContextFrom({ completedLaunches: 0, codex: { isFound: key => key === id } });
    expect(entry.unlocked(before)).toBe(false); expect(entry.measure(before)).toEqual({ current: 0, target: 1 });
    expect(entry.unlocked(after)).toBe(true); expect(entry.progress(after)).toBe(1);
    expect(newlyUnlocked(before, after).map(item => item.id)).toEqual([entry.id]);
  });

  it.each(countNotes)('$name の1投前・一致・後で条件と表示が一致する', entry => {
    const target = entry.measure({ launches: 0 }).target;
    for (const launches of [target - 1, target, target + 1]) {
      const ctx = { launches }, measure = entry.measure(ctx);
      expect(entry.unlocked(ctx)).toBe(launches >= target);
      expect(entry.progress(ctx) === 1).toBe(entry.unlocked(ctx));
      expect(measure.current >= measure.target).toBe(entry.unlocked(ctx));
    }
  });

  it('保存済み発見を読み取ったcontextは、元のstoreの更新で変わらない', () => {
    const found = new Set<string>(), codex = { isFound: (id: string) => found.has(id) };
    const before = unlockContextFrom({ completedLaunches: 0, codex });
    found.add('feat-chain-5');
    const after = unlockContextFrom({ completedLaunches: 0, codex });
    expect(before.foundIds).toEqual([]); expect(after.foundIds).toEqual(['feat-chain-5']);
    expect(newlyUnlocked(before, after).map(entry => entry.id)).toEqual(['note-cluster']);
    expect(newlyUnlocked(after, after)).toEqual([]);
  });

  it('待ち行列・最高階級だけで天体の発見を補わない', () => {
    const original = createAutoPlay(7).sim.getSnapshot(), codex = createCodexStore(null);
    const current = { ...original, bestTierThisRun: 7 as const,
      nextKinds: ['pulsar', null, null] as const };
    codex.feed([], current, { runIndex: 1, nowMs: 0 });
    const ctx = unlockContextFrom({ completedLaunches: 0, current, codex });
    expect(ctx.foundIds).toEqual([]); expect(evaluateUnlocks(ctx).unlockedCount).toBe(0);
  });

  it('最大連鎖の統計が証拠として残る場合も、既存の図鑑と同じ判定を使う', () => {
    const original = createAutoPlay(7).sim.getSnapshot(), codex = createCodexStore(null);
    const current = { ...original, stats: { ...original.stats, maxChain: 5 } };
    codex.feed([], current, { runIndex: 1, nowMs: 0 });
    const ctx = unlockContextFrom({ completedLaunches: 0, current, codex });
    expect(ctx.foundIds).toEqual(['feat-chain-5']);
    expect(evaluateUnlocks(ctx).unlocked.map(entry => entry.id)).toEqual(['note-cluster']);
  });

  it('実際の90秒の発見を使い、通常の図鑑と同じ判定になる', () => {
    const auto = createAutoPlay(7), events: GameEvent[] = [], codex = createCodexStore(null);
    for (let tick = 0; tick < TICK_HZ * 90; tick++) events.push(...auto.step());
    const current = auto.sim.getSnapshot(); codex.feed(events, current, { runIndex: 1, nowMs: 0 });
    const saved = JSON.stringify(codex.list());
    const ctx = unlockContextFrom({ completedLaunches: 0, current, codex });
    expect(evaluateUnlocks(ctx).unlocked.map(entry => entry.id))
      .toEqual(expect.arrayContaining(['note-asteroid', 'note-protostar', 'note-pulsar']));
    for (const entry of eventNotes) if (entry.condition.kind === 'codex')
      expect(entry.unlocked(ctx)).toBe(codex.isFound(entry.condition.id));
    expect(JSON.stringify(codex.list())).toBe(saved);
  });

  it('同じsnapshotの再評価や完了分への移管で射出を二重計上しない', () => {
    const stats = createAutoPlay(7).sim.getSnapshot().stats;
    const sources = { completedLaunches: 570, current: { stats: { ...stats, launches: 30 } } };
    const before = structuredClone(sources);
    expect(unlockContextFrom(sources)).toEqual({ launches: 600, foundIds: [] });
    expect(unlockContextFrom(sources)).toEqual({ launches: 600, foundIds: [] });
    expect(unlockContextFrom({ completedLaunches: 600 })).toEqual({ launches: 600, foundIds: [] });
    expect(sources).toEqual(before);
  });

  it('不正な数値は0、未知/重複の発見IDは条件に混ぜない', () => {
    for (const launches of [NaN, Infinity, -Infinity, -5]) {
      const ctx = unlockContextFrom({ completedLaunches: launches });
      expect(ctx.launches).toBe(0); expect(evaluateUnlocks(ctx).unlockedCount).toBe(0);
    }
    const ctx = unlockContextFrom({ completedLaunches: 0, foundIds: ['body-t2', 'body-t2', 'unknown'] });
    expect(ctx.foundIds).toEqual(['body-t2']); expect(evaluateUnlocks(ctx).unlockedCount).toBe(1);
  });
});
