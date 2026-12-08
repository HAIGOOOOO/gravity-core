import './codex-demo.css';
import type { GameEvent } from '../contracts/game';
import { createAutoPlay } from '../fixtures';
import { TICK_HZ } from '../game/constants';
import { createCodexStore, mountCodexWithReplays } from '../meta';
import { createReplayRecord } from '../replay';
import { createRunRecorder, createRunStore, type RunStore } from '../storage';

const PREFIX = 'gravity-core:codex-replay-demo:';
const RUN_ID = 'codex-replay-demo-7';
const root = document.querySelector<HTMLElement>('#codex-root')!;
const status = document.querySelector<HTMLElement>('#demo-status')!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('#demo-controls button')];
const memory = new Map<string, string>();
let temporary = false, readBlocked = false, busy = false;
// 本番と別のsessionStorageキーだけを使う。読めない元保存を上書きしない。
const port = {
  getItem(key: string): string | null {
    if (readBlocked) return memory.get(key) ?? null;
    try { const value = sessionStorage.getItem(PREFIX + key); if (value !== null) memory.set(key, value); return value; }
    catch { readBlocked = true; temporary = true; return memory.get(key) ?? null; }
  },
  setItem(key: string, value: string): void {
    memory.set(key, value);
    if (readBlocked) return;
    try { sessionStorage.setItem(PREFIX + key, value); temporary = false; }
    catch { temporary = true; }
  },
};
let store = createCodexStore(port), runs = createRunStore(port);
let view = mountCodexWithReplays(root, { store, runs, demo: true, replayPath: './replay.html' });

function message(text: string): void {
  status.textContent = text + (temporary ? ' 保存を使えないため、このページ内で保持します。' : '');
}
async function show(targetStore = store, targetRuns = runs): Promise<void> {
  view.destroy();
  view = mountCodexWithReplays(root, { store: targetStore, runs: targetRuns, demo: true, replayPath: './replay.html' });
  await view.ready;
}
async function sample(): Promise<void> {
  if (busy) return;
  busy = true;
  const focused = document.activeElement;
  buttons.forEach(button => { button.disabled = true; });
  try {
    const auto = createAutoPlay(7), events: GameEvent[] = [], recorder = createRunRecorder();
    const meta = { runIndex: 1, nowMs: Date.now(), recordId: RUN_ID };
    for (let tick = 0; tick < 90 * TICK_HZ && auto.sim.getSnapshot().phase === 'active'; tick++) {
      const step = auto.step(); events.push(...step); recorder.feed(step);
      if (tick % (TICK_HZ * 2) === 0) {
        message('自動プレイ90秒を計算しています。');
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
    }
    const snapshot = auto.sim.getSnapshot();
    const detail = recorder.finish(snapshot, { id: RUN_ID, playedAt: new Date().toISOString(), gameVersion: 'codex-replay-demo' });
    const result = await runs.add({ record: { ...detail, name: '自動プレイの見本' }, detail,
      replay: createReplayRecord(auto.sim), final: snapshot, sample: true });
    if (!result.ok) throw new Error('sample save failed');
    // 同じ専用保存へ発見を流し、戻ってきても同じIDの場面を開けるようにする。
    store.feed([], createAutoPlay(7).sim.getSnapshot(), meta);
    store.feed(events, snapshot, meta);
    await show();
    message(`自動プレイ90秒 · ${snapshot.score.toLocaleString('ja-JP')}点。各天体の「初めて出会った場面を開く」から見返せます。`);
  } catch {
    message('見本を作れませんでした。もう一度試してください。');
  } finally {
    busy = false; buttons.forEach(button => { button.disabled = false; });
    if (document.activeElement === document.body && focused instanceof HTMLButtonElement) focused.focus({ preventScroll: true });
  }
}
document.querySelector('#sample')!.addEventListener('click', () => { void sample(); });
document.querySelector('#missing')!.addEventListener('click', () => {
  const target = createCodexStore();
  target.feed([], createAutoPlay(7).sim.getSnapshot(), { runIndex: 1, nowMs: Date.now(), recordId: 'not-saved' });
  void show(target, runs);
  message('記録が残っていない場合の検査です。通常の見本の保存は残っています。');
});
document.querySelector('#no-replay')!.addEventListener('click', () => {
  const noReplay: RunStore = { ...runs, replay: () => null, share: () => '' };
  void show(store, noReplay);
  message('再生だけが残っていない場合の検査です。元の再生は消していません。');
});
document.querySelector('#restore')!.addEventListener('click', () => {
  void show(); message('保存した自動プレイの見本へ戻しました。');
});
void view.ready.then(() => {
  if (busy) return;
  message(store.progress().categories.body.found > 0
    ? '保存した自動90秒の見本です。各天体から場面を開けます。'
    : '「発見と再生記録を作る」で、同じIDの発見と再生を用意します。');
  buttons.forEach(button => { button.disabled = false; });
});
