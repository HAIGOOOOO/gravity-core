import './codex-demo.css';
import '../meta/unlocks-view.css';
import { createAutoPlay } from '../fixtures';
import { TICK_HZ } from '../game/constants';
import type { GameEvent } from '../contracts/game';
import { createCodexStore } from '../meta/codex';
import { createUnlockStore, UNLOCK_LIMIT } from '../meta/unlocks-store';
import { mountUnlocks } from '../meta/unlocks-view';

const LIMIT_SECONDS = 180;
const messages = {
  saved: '見本専用の保存を使用中。再読み込みで新しいプレイを始めても、合計と発見は残ります。',
  read: '保存を読めません。この画面の間だけ数えます。',
  write: '書き込めません。以降の変更はこの画面だけに残ります。',
  locked: 'タブ間の調整ができません。変更はこの画面だけに残ります。',
  invalid: '保存の形式が壊れています。元の保存を保護し、この画面の間だけ数えます。',
  future: '新しい版の保存を保護しています。この画面の間だけ数えます。',
  reset: '別のタブで初期化されました。再読み込みしてから続けてください。',
};
const root = document.querySelector<HTMLElement>('#unlock-root')!;
const status = document.querySelector<HTMLElement>('#demo-status')!;
const save = document.querySelector<HTMLElement>('#demo-save')!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('#demo-controls button')];
const book = createUnlockStore({ scope: 'demo' });
const view = mountUnlocks(root, () => book.context());
// 非セキュア環境では永続化せず、この画面の中だけでIDを分ける。
let serial = 0;
const newId = () => crypto.randomUUID?.() ?? 'local-' + ++serial;
let seed = 7, auto = createAutoPlay(seed), codex = createCodexStore(null);
let send = book.connect(newId(), codex);
let completedTicks = 0, busy = false;
const elapsed = () => (completedTicks + auto.sim.getSnapshot().tick) / TICK_HZ;

function render(message = ''): void {
  const count = book.context().launches;
  const total = count === UNLOCK_LIMIT ? count.toLocaleString('ja-JP') + '投以上' : count + '投';
  status.textContent = '合計 ' + total + ' · 今回の計算時間 ' + elapsed().toFixed(1) + '秒。' + message;
  save.textContent = messages[book.status()];
  buttons.forEach(button => { button.disabled = busy || book.status() === 'reset'; });
  view.refresh();
}

async function feed(events: GameEvent[]): Promise<void> {
  const snapshot = auto.sim.getSnapshot();
  codex.feed(events, snapshot, { runIndex: seed - 6, nowMs: Date.now() });
  await send(snapshot);
}

async function advance(done: () => boolean): Promise<void> {
  while (!done() && elapsed() < LIMIT_SECONDS && book.status() !== 'reset') {
    let events: GameEvent[] = [];
    for (let tick = 0; tick < TICK_HZ * 2 && elapsed() < LIMIT_SECONDS; tick++) {
      const snapshot = auto.sim.getSnapshot();
      if (snapshot.phase !== 'active') {
        await feed(events);
        completedTicks += snapshot.tick;
        auto = createAutoPlay(++seed);
        send = book.connect(newId(), codex);
        events = [];
      }
      events.push(...auto.step());
    }
    await feed(events);
    render();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
}

async function operate(action: string): Promise<void> {
  if (busy || book.status() === 'reset') return;
  const focused = document.activeElement;
  busy = true;
  render();
  let message = '';
  try {
    if (action === 'reset') {
      await book.reset();
      seed = 7; auto = createAutoPlay(seed); completedTicks = 0;
      codex = createCodexStore(null); send = book.connect(newId(), codex);
    } else if (action === 'repeat') {
      await feed([]);
      message = '同じプレイの投数を再送しました。';
    } else {
      const done = action === 'first' ? () => codex.isFound('body-t2')
        : action === 'pulsar' ? () => codex.isFound('body-special-pulsar')
          : () => elapsed() >= LIMIT_SECONDS;
      await advance(done);
      if (!done() && book.status() !== 'reset') message = '3分までに指定の天体に出会えませんでした。';
    }
  } finally {
    busy = false;
    render(message);
    if (document.activeElement === document.body && focused instanceof HTMLButtonElement)
      focused.focus({ preventScroll: true });
  }
}
buttons.forEach(button => button.addEventListener('click', () => { void operate(button.id); }));
window.addEventListener('storage', event => {
  if (event.key === book.key || event.key === null) void book.refresh().then(() => render());
});
render();
