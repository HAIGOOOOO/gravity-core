import './codex-demo.css';
import '../meta/unlocks-view.css';
import { createAutoPlay } from '../fixtures';
import { TICK_HZ } from '../game/constants';
import type { GameEvent } from '../contracts/game';
import { createCodexStore } from '../meta/codex';
import { unlockContextFrom } from '../meta/unlocks';
import { mountUnlocks } from '../meta/unlocks-view';

const LIMIT_SECONDS = 180;
const root = document.querySelector<HTMLElement>('#unlock-root')!;
const status = document.querySelector<HTMLElement>('#demo-status')!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('#demo-controls button')];
let seed = 7, auto = createAutoPlay(seed), events: GameEvent[] = [], codex = createCodexStore(null);
let completedLaunches = 0, completedTicks = 0, busy = false;
const elapsed = () => (completedTicks + auto.sim.getSnapshot().tick) / TICK_HZ;
const context = () => unlockContextFrom({ completedLaunches, current: auto.sim.getSnapshot(), codex });
const view = mountUnlocks(root, context);

function feed(): void {
  codex.feed(events, auto.sim.getSnapshot(), { runIndex: seed - 6, nowMs: Date.now() });
}
function describe(): void {
  status.textContent = '実際の自動プレイ · ' + context().launches + '投 · 計算上のプレイ時間'
    + elapsed().toFixed(1) + '秒（実時間の待ち時間とは異なります）。保存は使いません。';
}
async function advance(done: () => boolean): Promise<void> {
  if (busy) return;
  const focused = document.activeElement;
  busy = true; buttons.forEach(button => { button.disabled = true; });
  try {
    while (!done() && elapsed() < LIMIT_SECONDS) {
      for (let tick = 0; tick < TICK_HZ * 2 && elapsed() < LIMIT_SECONDS; tick++) {
        const snapshot = auto.sim.getSnapshot();
        if (snapshot.phase !== 'active') {
          feed(); completedLaunches += snapshot.stats.launches; completedTicks += snapshot.tick;
          auto = createAutoPlay(++seed); events = [];
        }
        events.push(...auto.step());
      }
      feed(); view.refresh(); describe();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if (!done()) status.append(' 3分までに指定の天体には出会えませんでした。');
  } finally {
    busy = false; buttons.forEach(button => { button.disabled = false; });
    if (document.activeElement === document.body && focused instanceof HTMLButtonElement) focused.focus({ preventScroll: true });
  }
}
document.querySelector('#first')!.addEventListener('click', () => { void advance(() => codex.isFound('body-t2')); });
document.querySelector('#pulsar')!.addEventListener('click', () => { void advance(() => codex.isFound('body-special-pulsar')); });
document.querySelector('#three-minutes')!.addEventListener('click', () => { void advance(() => elapsed() >= LIMIT_SECONDS); });
document.querySelector('#reset')!.addEventListener('click', () => {
  seed = 7; auto = createAutoPlay(seed); completedLaunches = 0; completedTicks = 0;
  events = []; codex = createCodexStore(null); view.refresh(); describe();
});
feed(); describe();
