import './codex-demo.css';
import type { GameEvent } from '../contracts/game';
import { createAutoPlay } from '../fixtures';
import { TICK_HZ } from '../game/constants';
import { createCodexStore } from '../meta/codex';
import { mountCodex } from '../meta/codex-view';

const root = document.querySelector<HTMLElement>('#codex-root')!;
const status = document.querySelector<HTMLElement>('#demo-status')!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('#demo-controls button')];
let auto = createAutoPlay(7), events: GameEvent[] = [], store = createCodexStore();
let view = mountCodex(root, store), busy = false;

function fresh(): void {
  auto = createAutoPlay(7); events = []; store = createCodexStore();
  view.destroy(); view = mountCodex(root, store);
}
async function play(seconds: number, reset: boolean): Promise<void> {
  if (busy) return;
  busy = true;
  const focused = document.activeElement;
  buttons.forEach(button => { button.disabled = true; });
  try {
    if (reset) fresh();
    store.feed(events, auto.sim.getSnapshot(), { runIndex: 1, nowMs: Date.now() });
    while (auto.sim.getSnapshot().tick < seconds * TICK_HZ && auto.sim.getSnapshot().phase === 'active') {
      for (let tick = 0; tick < TICK_HZ * 2 && auto.sim.getSnapshot().tick < seconds * TICK_HZ; tick++) events.push(...auto.step());
      status.textContent = '自動プレイを計算しています。';
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    const snapshot = auto.sim.getSnapshot();
    store.feed(events, snapshot, { runIndex: 1, nowMs: Date.now() });
    view.refresh();
    status.textContent = `自動プレイ${seconds}秒 · ${snapshot.score.toLocaleString('ja-JP')}点。` + (seconds === 70
      ? '「未発見」で、残りの手がかりだけを読めます。'
      : '発見が増えると未発見の数も更新されます。');
  } finally {
    busy = false; buttons.forEach(button => { button.disabled = false; });
    if (document.activeElement === document.body && focused instanceof HTMLButtonElement) focused.focus({ preventScroll: true });
  }
}
document.querySelector('#almost')!.addEventListener('click', () => { void play(70, true); });
document.querySelector('#finish')!.addEventListener('click', () => { void play(90, false); });
document.querySelector('#reset')!.addEventListener('click', () => {
  fresh(); status.textContent = '見本を空にしました。保存されている通常の発見は変更していません。';
});
status.textContent = '「あと1種の見本」で、70秒の実際の自動プレイを観測します。保存は使いません。';
buttons.forEach(button => { button.disabled = false; });
