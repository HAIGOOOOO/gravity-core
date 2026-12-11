import './codex-demo.css';
import '../meta/unlocks-view.css';
import { createAutoPlay } from '../fixtures';
import { TICK_HZ } from '../game/constants';
import { unlockContextFrom } from '../meta/unlocks';
import { mountUnlocks } from '../meta/unlocks-view';

const root = document.querySelector<HTMLElement>('#unlock-root')!;
const status = document.querySelector<HTMLElement>('#demo-status')!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('#demo-controls button')];
let seed = 7, auto = createAutoPlay(seed), completedLaunches = 0, completedTicks = 0, busy = false;
const context = () => unlockContextFrom({ completedLaunches, current: auto.sim.getSnapshot() });
const view = mountUnlocks(root, context);

function describe(): void {
  const elapsed = (completedTicks + auto.sim.getSnapshot().tick) / TICK_HZ;
  status.textContent = `実際の自動プレイ · ${context().launches}投 · 計算上のプレイ時間${elapsed.toFixed(1)}秒（実時間の待ち時間とは異なります）。保存は使いません。`;
}

async function advance(target: number): Promise<void> {
  if (busy) return;
  busy = true; buttons.forEach(button => { button.disabled = true; });
  const focused = document.activeElement;
  try {
    while (context().launches < target) {
      for (let tick = 0; tick < TICK_HZ * 2 && context().launches < target; tick++) {
        const snapshot = auto.sim.getSnapshot();
        if (snapshot.phase !== 'active') {
          completedLaunches += snapshot.stats.launches; completedTicks += snapshot.tick;
          auto = createAutoPlay(++seed);
        }
        auto.step();
      }
      view.refresh(); describe();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  } finally {
    busy = false; buttons.forEach(button => { button.disabled = false; });
    if (document.activeElement === document.body && focused instanceof HTMLButtonElement) focused.focus({ preventScroll: true });
  }
}
document.querySelector('#first')!.addEventListener('click', () => { void advance(1); });
document.querySelector('#almost')!.addEventListener('click', () => { void advance(99); });
document.querySelector('#next')!.addEventListener('click', () => { void advance(context().launches + 1); });
document.querySelector('#reset')!.addEventListener('click', () => {
  seed = 7; auto = createAutoPlay(seed); completedLaunches = 0; completedTicks = 0;
  view.refresh(); describe();
});
describe();
