import './codex-demo.css';
import type { GameEvent } from '../contracts/game';
import { createAutoPlay, dropAt, setupAllTiers } from '../fixtures';
import { LAUNCH_COOLDOWN, TICK_HZ } from '../game/constants';
import { createSimulation } from '../game/simulation';
import { createCodexStore, type MetaStorage } from '../meta';
import { mountCodex } from '../meta/codex-view';

const DEMO_KEY = 'gravity-core:codex-demo:cycle1';
const LIMIT_TICKS = 600 * TICK_HZ;
const root = document.querySelector<HTMLElement>('#codex-root')!;
const status = document.querySelector<HTMLElement>('#demo-status')!;
const controls = [...document.querySelectorAll<HTMLButtonElement>('#demo-controls button')];
let memory: string | null = null;
let memoryOnly = false;
let readBlocked = false;
const storage: MetaStorage = {
  getItem: () => {
    if (memoryOnly) return memory;
    try { return localStorage.getItem(DEMO_KEY) ?? memory; }
    catch { readBlocked = true; memoryOnly = true; return memory; }
  },
  setItem: (_key, value) => {
    memory = value;
    if (readBlocked) return;
    try { localStorage.setItem(DEMO_KEY, value); memoryOnly = false; }
    catch { memoryOnly = true; }
  },
};
let store = createCodexStore(storage);
let view = mountCodex(root, store);
let auto = createAutoPlay(7);
let events: GameEvent[] = [];
let busy = false;
let viewingTest = false;

function message(text: string): void {
  const notice = readBlocked
    ? ' 保存を読めないため、元の記録を上書きせず、このページ内で保持しています。アクセスが戻ったらページを再読込してください。'
    : memoryOnly ? ' 保存できないため、このページを開いている間だけ保持します。' : '';
  status.textContent = text + notice;
}

function show(target = store): void {
  viewingTest = target !== store;
  view.destroy();
  view = mountCodex(root, target);
}

function fresh(): void {
  auto = createAutoPlay(7);
  events = [];
  memory = null;
  try { localStorage.removeItem(DEMO_KEY); } catch { memoryOnly = true; }
  // 空の保存も同じ専用キーへ書き、本番の発見履歴には触れない。
  store = createCodexStore(storage);
  show();
}

function observe(): readonly string[] {
  const added = store.feed(events, auto.sim.getSnapshot(), { runIndex: 1, nowMs: Date.now() });
  view.refresh();
  return added.filter(entry => entry.category === 'body').map(entry => entry.name);
}

async function play(toEnd: boolean): Promise<void> {
  if (busy) return;
  if (viewingTest) show();
  busy = true;
  const focusBefore = document.activeElement;
  controls.forEach(button => { button.disabled = true; });
  try {
    const added = new Set(observe());
    while ((toEnd || added.size === 0) && auto.sim.getSnapshot().phase === 'active'
      && auto.sim.getSnapshot().tick < LIMIT_TICKS) {
      for (let i = 0; i < TICK_HZ * 2 && auto.sim.getSnapshot().phase === 'active'; i++) {
        events.push(...auto.step());
      }
      observe().forEach(name => added.add(name));
      const snapshot = auto.sim.getSnapshot();
      message(`自動プレイを計算中 · ${(snapshot.tick / TICK_HZ).toFixed(1)}秒 · ${snapshot.score.toLocaleString('ja-JP')}点`);
      await new Promise<void>(resolve => setTimeout(resolve, 20));
    }
    const snapshot = auto.sim.getSnapshot();
    const ending = snapshot.phase === 'over' ? '終了まで観測' : snapshot.tick >= LIMIT_TICKS ? '600秒で検査を打ち切り' : '次の発見で停止';
    const names = added.size > 0 ? ` 今回の発見: ${[...added].join('、')}。` : ' 今回の新しい発見はありません。';
    message(`自動プレイ · ${ending} · ${(snapshot.tick / TICK_HZ).toFixed(1)}秒 · ${snapshot.score.toLocaleString('ja-JP')}点。${names}`);
  } finally {
    busy = false;
    controls.forEach(button => { button.disabled = false; });
    // 操作の完了後もキーボードで続けられるようにする。別のリンクへ移った焦点は奪わない。
    if (document.activeElement === document.body && focusBefore instanceof HTMLButtonElement
      && controls.includes(focusBefore)) focusBefore.focus({ preventScroll: true });
  }
}

document.querySelector('#observe')!.addEventListener('click', () => { void play(false); });
document.querySelector('#finish')!.addEventListener('click', () => { void play(true); });
document.querySelector('#queue')!.addEventListener('click', () => {
  const testStore = createCodexStore();
  const snapshot = auto.sim.getSnapshot();
  // 待ち行列の入力だけを切り出す境界検査。実プレイの発見としては保存しない。
  testStore.feed([], { ...snapshot, bodies: [], nextKinds: ['blackHole', 'comet', 'pulsar'] }, { runIndex: 1, nowMs: Date.now() });
  show(testStore);
  message('境界検査 · 待ち行列だけでは発見は0です。通常の見本の保存は残っています。「図鑑を再読込」で戻れます。');
});
document.querySelector('#restore')!.addEventListener('click', () => {
  store = createCodexStore(storage);
  show();
  message('見本専用の保存から読み直しました。');
});
document.querySelector('#reset')!.addEventListener('click', () => {
  fresh();
  message('見本の発見を空にしました。次の発見まで進めると、実際の自動プレイを観測します。');
});
document.querySelector('#all')!.addEventListener('click', () => {
  const setup = setupAllTiers();
  const sim = createSimulation(7, { ...setup, queueKinds: ['blackHole', 'comet', 'pulsar'] });
  const testStore = createCodexStore();
  // 通常9種は初期配置、特殊3種は本物の計算へ射出。通常の達成記録と分ける。
  testStore.feed([], sim.getSnapshot(), { runIndex: 1, nowMs: Date.now() });
  const placedEvents: GameEvent[] = [];
  for (const angle of [0, 2, 4]) {
    sim.submitLaunch(dropAt(angle));
    for (let i = 0; i <= Math.ceil(LAUNCH_COOLDOWN * TICK_HZ); i++) placedEvents.push(...sim.stepFixed());
    testStore.feed(placedEvents, sim.getSnapshot(), { runIndex: 1, nowMs: Date.now() });
  }
  show(testStore);
  message('12種の配置検査 · 通常9種の初期配置＋特殊3種の射出です。通常の達成記録ではなく、保存もしません。「図鑑を再読込」で戻れます。');
});
message('未発見の項目には、次に狙うための手がかりを表示します。自動プレイは計算を早送りします。');
