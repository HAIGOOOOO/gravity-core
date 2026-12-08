import { beforeAll, describe, expect, it } from 'vitest';
import { createAutoPlay, dropAt } from '../fixtures';
import { TICK_HZ } from '../game/constants';
import { createSimulation } from '../game/simulation';
import { createReplayPlayer, createReplayRecord, type ReplayPlayer } from '../replay';
import { createRunRecorder, createRunStore, type RunStore } from '../storage';
import { matchesHistoryReplay } from '../dev/replay-page-context';
import { createCodexStore, type CodexDiscovery } from './codex';
import { CODEX_REPLAY_TEXT, codexEncounterTick, codexReplayState, codexReturnHref, readCodexReplayRequest } from './codex-replay';

let player: ReplayPlayer, runs: RunStore;
const codex = createCodexStore();
beforeAll(async () => {
  const auto = createAutoPlay(7), events = [], recorder = createRunRecorder();
  const meta = { runIndex: 4, nowMs: 1000, recordId: 'first-run' };
  codex.feed([], auto.sim.getSnapshot(), meta);
  for (let i = 0; i < 90 * TICK_HZ; i++) { const step = auto.step(); events.push(...step); recorder.feed(step); }
  const snapshot = auto.sim.getSnapshot(), record = createReplayRecord(auto.sim);
  codex.feed(events, snapshot, meta);
  const start = createReplayPlayer(record);
  if (!start.ok) throw new Error(start.reason);
  player = start.player;
  const detail = recorder.finish(snapshot, { id: 'first-run', playedAt: new Date(1000).toISOString(), gameVersion: 'codex-test' });
  runs = createRunStore(null);
  expect((await runs.add({ record: { ...detail, name: '自動の試験' }, detail, replay: record, final: snapshot })).ok).toBe(true);
});
const discovery = (id: string): CodexDiscovery => codex.discovery(id)!;
const saved = () => ({ entry: runs.get('first-run'), replay: runs.replay('first-run'), code: runs.share('first-run') });

describe('図鑑から同じプレイの場面を開く', () => {
  it.each(['black-hole', 'comet', 'pulsar'])('特殊%sの射出は、入力直前ではなく反映後のtickを選ぶ', kind => {
    const d = discovery(`body-special-${kind}`), request = { entryId: d.id, tick: d.tick, demo: false };
    const launch = player.eventIndex.find(({ event }) => event.kind === 'launch' && event.tick === d.tick)!;
    expect(launch).toBeDefined();
    expect(launch.at).toBe(d.tick + 1);
    expect(codexEncounterTick(request, player.eventIndex, player.seek(0), player.endTick)).toBe(launch.at);
    expect(player.eventIndex).toContain(launch);
  });
  it('最初の通常天体は0、合体で生まれた天体はそのstepの時刻になる', () => {
    const initial = player.seek(0);
    expect(codexEncounterTick({ entryId: 'body-t0', tick: 0, demo: false }, player.eventIndex, initial, player.endTick)).toBe(0);
    const d = discovery('body-t1'), merge = player.eventIndex.find(({ event }) => event.kind === 'merge' && event.tick === d.tick)!;
    expect(merge.event.resultTier).toBe(1);
    expect(codexEncounterTick({ entryId: d.id, tick: d.tick, demo: false }, player.eventIndex, initial, player.endTick)).toBe(d.tick);
  });
  it('tick0の特殊射出を、初期配置だと取り違えない', () => {
    const sim = createSimulation(7, { bodies: [], queueKinds: ['blackHole', null, null] });
    sim.submitLaunch(dropAt(0)); sim.stepFixed();
    const start = createReplayPlayer(createReplayRecord(sim, { setup: { bodies: [], queueKinds: ['blackHole', null, null] } }));
    if (!start.ok) throw new Error(start.reason);
    expect(codexEncounterTick({ entryId: 'body-special-black-hole', tick: 0, demo: false }, start.player.eventIndex, start.player.seek(0), 1)).toBe(1);
  });
  it('存在しない時刻や別の天体を、近い場面へ丸めて成功にしない', () => {
    for (const request of [
      { entryId: 'body-t8', tick: 1, demo: false },
      { entryId: 'unknown', tick: 0, demo: false },
      { entryId: 'body-t0', tick: player.endTick + 1, demo: false },
    ]) expect(codexEncounterTick(request, player.eventIndex, player.seek(0), player.endTick)).toBeNull();
  });
  it('後の同じ天体の着地や射出を、初めての場面だと表示しない', () => {
    const later = player.eventIndex.find(({ event }) => event.special === 'blackHole' && event.kind === 'land')!;
    expect(later).toBeDefined();
    expect(codexEncounterTick({ entryId: 'body-special-black-hole', tick: later.event.tick, demo: false },
      player.eventIndex, player.seek(0), player.endTick)).toBeNull();
    expect(codexEncounterTick({ entryId: 'body-t0', tick: 59, demo: false },
      player.eventIndex, player.seek(0), player.endTick)).toBeNull();
  });
  it('同じIDの記録と照合値を持ち、自動再生せず場面指定を渡す', () => {
    const d = discovery('body-special-comet'), result = codexReplayState(d, saved(), 'ready');
    expect(result.kind).toBe('ready'); if (result.kind !== 'ready') return;
    const url = new URL(result.href, 'https://example.test/codex.html');
    expect(url.pathname).toBe('/dev/replay.html');
    expect(readCodexReplayRequest(url.hash)).toEqual({ entryId: d.id, tick: d.tick, demo: false });
    expect(new URLSearchParams(url.hash.slice(1)).has('autoplay')).toBe(false);
    expect(matchesHistoryReplay(url.hash, player.record)).toBe(true);
    expect(matchesHistoryReplay(url.hash, { ...player.record, finalScore: player.record.finalScore + 1 })).toBe(false);
  });
  it('runIndexが同じでも別のIDの記録へ結ばない', () => {
    const d = { ...discovery('body-t0'), recordId: 'other-run' };
    expect(codexReplayState(d, saved(), 'ready')).toEqual({ kind: 'notice', text: CODEX_REPLAY_TEXT.missing });
  });
  it('IDなし・記録なし・再生なし・前のルール・読取拒否を区別する', () => {
    const d = discovery('body-t0'), source = saved();
    expect(codexReplayState({ ...d, recordId: undefined }, source, 'ready')).toEqual({ kind: 'notice', text: CODEX_REPLAY_TEXT.noId });
    expect(codexReplayState(d, { ...source, entry: null }, 'ready')).toEqual({ kind: 'notice', text: CODEX_REPLAY_TEXT.missing });
    expect(codexReplayState(d, { ...source, replay: null }, 'ready')).toEqual({ kind: 'notice', text: CODEX_REPLAY_TEXT.noReplay });
    expect(codexReplayState(d, { ...source, replay: { ...player.record, rulesVersion: 'old' } }, 'ready')).toEqual({ kind: 'notice', text: CODEX_REPLAY_TEXT.old });
    expect(codexReplayState(d, source, 'unreadable')).toEqual({ kind: 'notice', text: CODEX_REPLAY_TEXT.unreadable });
    expect(codexReplayState(d, source, 'future')).toEqual({ kind: 'notice', text: CODEX_REPLAY_TEXT.future });
  });
  it('戻り先を本体と見本に限定し、同じ天体のIDを保つ', () => {
    const hash = '#from=history&codex=body-special-comet&foundTick=1';
    expect(codexReturnHref(hash)).toBe('../codex.html?entry=body-special-comet');
    expect(codexReturnHref(hash + '&codexDemo=1&return=https://evil.test')).toBe('./codex-replay.html?entry=body-special-comet');
    expect(codexReturnHref('#return=https://evil.test')).toBe('../codex.html');
  });
  it('場面の時刻が壊れていても、元の見本と同じ天体へ戻せる', () => {
    for (const tick of ['-1', '2589.5', 'NaN']) {
      const hash = `#from=history&codex=body-special-black-hole&codexDemo=1&foundTick=${tick}`;
      expect(readCodexReplayRequest(hash)).toBeNull();
      expect(codexReturnHref(hash)).toBe('./codex-replay.html?entry=body-special-black-hole');
    }
  });
  it.each(['-1', '1.5', 'NaN', 'Infinity', '9007199254740993', '999999999999', ''])('壊れた時刻%sは使わない', value => {
    expect(readCodexReplayRequest('#from=history&codex=body-t0&foundTick=' + value)).toBeNull();
  });
});
