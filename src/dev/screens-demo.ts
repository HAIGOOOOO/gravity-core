// 見本ページ: 画面（担当 D が自由に書き足してよい）。
// レイアウト、HUD、重ねて出す画面、保存を、ゲームを動かさずに確かめる。
// 押したボタンの意図（UiIntent）は右下に出るだけで、実際の画面遷移は起きない。

import '../styles/game.css';
import type { OverlayData, OverlayScreen, ResultView, Settings } from '../contracts/app';
import type { GameSnapshot, SimulationPort } from '../contracts/game';
import { SAMPLE_RECORDS, SAMPLE_RESULT, SAMPLE_RESULT_BEST, createAutoPlay } from '../fixtures';
import { DT } from '../game/constants';
import { createBoardRenderer } from '../render';
import { createRankingStore, createSaveStore } from '../storage';
import { createHud, createLayout, createOverlays } from '../ui';
import { addButton, addGroup, addSlider, log } from './demo-kit';

const saveStore = createSaveStore();
const ranking = createRankingStore(saveStore);
void ranking.list(10).then(records => log(`読み込み済みの記録: ${records.length} 件`));
const renderer = createBoardRenderer(document.getElementById('board') as HTMLCanvasElement);
const hud = createHud(document.getElementById('hud')!, (intent) => log(`意図: ${JSON.stringify(intent)}`));

let settings: Settings = saveStore.load().settings;
hud.setSfxOn(settings.sfx);
document.documentElement.dataset.reducedMotion = String(settings.reducedMotion);
let result: ResultView | undefined;
let resultName = 'PLAYER';
const data = (): OverlayData => ({
  bestScore: saveStore.load().bestScore,
  settings,
  playerName: saveStore.load().playerName,
  ...(result ? { result } : {}),
});

const overlays = createOverlays(document.getElementById('overlay-root')!, (intent) => {
  log(`意図: ${JSON.stringify(intent)}`);
  if (intent.kind === 'settingsChanged') {
    settings = intent.settings;
    const saved = saveStore.load(); saved.settings = settings; saveStore.save(saved);
    hud.setSfxOn(settings.sfx);
  }
  if (intent.kind === 'rename') {
    // 結果見本での入力が本体の次のプレイに残らないようにする。
    if (overlays.current() === 'result') {
      resultName = intent.name;
      return;
    }
    const saved = saveStore.load(); saved.playerName = intent.name; saveStore.save(saved);
  }
  if (intent.kind === 'clearRecords') void ranking.clear();
});

createLayout(document.getElementById('app')!, (size) => {
  renderer.resize(size);
  log(`盤面の一辺: ${size}px`);
});

let auto = createAutoPlay(3, undefined, 60);
let sim: SimulationPort = auto.sim;
let prev: GameSnapshot = sim.getSnapshot();
let heatOverride: number | null = null;
let acc = 0;
let last = performance.now();

function frame(now: number): void {
  const delta = Math.min((now - last) / 1000, 0.05);
  last = now;
  acc += delta;
  while (acc >= DT) {
    prev = sim.getSnapshot();
    for (const e of auto.step()) if ((e.chain ?? 1) >= 2) hud.showChain(e.chain!);
    acc -= DT;
  }
  const snap = sim.getSnapshot();
  const shown = heatOverride === null ? snap : { ...snap, heat: heatOverride };
  renderer.draw({ prev, curr: shown, alpha: acc / DT, timeSeconds: now / 1000, aim: null,
    reducedMotion: settings.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    aimGuide: settings.aimGuide, dimmed: overlays.current() !== null });
  hud.update(shown, saveStore.load().bestScore);
  requestAnimationFrame(frame);
}

addGroup('重ねる画面');
const screens: [string, OverlayScreen | null][] = [
  ['閉じる', null],
  ['タイトル', 'title'],
  ['遊び方', 'howto'],
  ['設定', 'settings'],
  ['一時停止', 'paused'],
];
for (const [label, screen] of screens) addButton(label, () => overlays.show(screen, data()));
function showResult(playerName = resultName): void {
  overlays.show('result', { ...data(), playerName });
}
addButton('結果', () => {
  result = SAMPLE_RESULT;
  showResult();
});
addButton('結果（ベスト更新）', () => {
  result = SAMPLE_RESULT_BEST;
  showResult();
});
// 見本の値を渡すだけで、端末の記録や名前を書き換えない。
addButton('結果（0点・順位待ち）', () => {
  result = {
    record: { ...SAMPLE_RESULT.record, id: 'zero', score: 0, maxChain: 0, merges: 0, bestTier: 0 },
    rank: null, isBest: false,
    goal: { previousBest: 999_999_999, bestDelta: -999_999_999, next: { kind: 'tier', tier: 1 } },
  };
  showResult();
});
addButton('結果（大きな得点・長い名前）', () => {
  const name = 'ながいなまえのひとです';
  result = {
    record: { ...SAMPLE_RESULT_BEST.record, id: 'large', name, score: 999_999_999, bestTier: 8 },
    rank: 1, isBest: true,
    goal: { previousBest: 1, bestDelta: 999_999_998, next: { kind: 'supernova' } },
  };
  showResult(name);
});
addButton('順位を後から表示', () => {
  if (!result) result = SAMPLE_RESULT;
  result = { ...result, rank: 3 };
  showResult();
});

addGroup('HUD');
addSlider('熱量', 0, 100, 0, (v) => (heatOverride = v));
addButton('熱量を自動に戻す', () => (heatOverride = null));
addButton('ヒント', () => hud.showToast('押したまま横に引っぱると、曲げて投げられます'));
addButton('連鎖 ×3', () => hud.showChain(3));
addButton('盤面をやり直す', () => {
  auto = createAutoPlay(Date.now() % 1000, undefined, 60);
  sim = auto.sim;
  prev = sim.getSnapshot();
});

addGroup('記録');
addButton('見本の記録を 10 件入れる', async () => {
  await ranking.clear();
  for (const r of SAMPLE_RECORDS) await ranking.submit(r, []);
  log('見本の記録を入れた');
});
addButton('記録を全部消す', () => void ranking.clear());
addButton('ランキングページを開く', () => (location.href = '../ranking.html?from=result'));

// 自動撮影ではページを離れず、必要なときだけ別のタブで確認する。
const storageCheck = document.createElement('a');
storageCheck.href = '../index.html?seed=3&storage=denied';
storageCheck.target = '_blank'; storageCheck.rel = 'noopener';
storageCheck.textContent = '保存不可でゲームを試す（開発用）';
document.getElementById('demo-controls')!.append(storageCheck);

requestAnimationFrame(frame);
