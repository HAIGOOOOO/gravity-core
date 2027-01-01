// 見本ページ: 特殊天体（ブラックホール・虹の彗星・パルサー）と、盤面全体を走る波。
// ボタン 1 つで、決まった盤面から特殊天体を 1 個落とす。計算は本物（src/game/）。

import type { GameSnapshot, SimulationPort, SpecialKind, Tier } from '../contracts/game';
import { createAudioManager } from '../audio';
import { createEffectsLayer } from '../effects';
import { createTimeGovernor } from '../shared/time';
import { onCore, dropAt } from '../fixtures';
import { DT, MAX_FRAME_SECONDS } from '../game/constants';
import { createSimulation, type SimulationSetup } from '../game/simulation';
import { createBoardRenderer } from '../render';
import { addButton, addGroup, log } from './demo-kit';

const stage = document.getElementById('stage')!;
const renderer = createBoardRenderer(document.getElementById('board') as HTMLCanvasElement);
const effects = createEffectsLayer(document.getElementById('fx') as HTMLCanvasElement, stage);
const audio = createAudioManager();
const governor = createTimeGovernor();
const status = document.getElementById('status')!;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
effects.setReducedMotion(reducedMotion);
const UP = -Math.PI / 2;

type Scene = { label: string; setup: SimulationSetup; kind: SpecialKind | null; tier?: Tier; extra?: number };

const target = { bodies: [onCore(0, UP + 0.9), onCore(5, Math.PI / 2)], heat: 70 };
const SCENES: Scene[] = [
  { label: '3個で冷却', kind: 'blackHole', setup: target, extra: 2 },
  { label: '2個で閉じる', kind: 'blackHole', setup: target, extra: 1 },
  {
    label: 'ブラックホール',
    kind: 'blackHole',
    setup: { bodies: [onCore(0, UP), onCore(0, UP + 0.9), onCore(1, UP - 0.9), onCore(5, Math.PI / 2), onCore(3, 0.2)], heat: 30 },
  },
  { label: '虹の彗星', kind: 'comet', setup: { bodies: [onCore(5, UP), onCore(2, 0.4), onCore(3, 2.6)], heat: 20 } },
  { label: '彗星で超新星', kind: 'comet', setup: { bodies: [onCore(8, UP), onCore(4, 1.2)], heat: 40 } },
  {
    label: 'パルサー',
    kind: 'pulsar',
    setup: { bodies: [onCore(2, UP + 0.5), onCore(2, UP - 0.5), onCore(1, 0.6), onCore(1, 2.5), onCore(4, Math.PI / 2)], heat: 80 },
  },
  { label: '普通の合体（Tier 3）', kind: null, tier: 3, setup: { bodies: [onCore(3, UP), onCore(1, 1.4)], heat: 10 } },
  { label: '連鎖', kind: null, tier: 2, setup: { bodies: [onCore(2, UP), onCore(3, UP + 0.8), onCore(4, UP + 1.8), onCore(1, 1.5)], heat: 10 } },
];

let sim: SimulationPort = createSimulation(1, SCENES[0]!.setup);
let prev: GameSnapshot = sim.getSnapshot();
let acc = 0;
let time = 0;
let last = performance.now();
const drawMs: number[] = [];
(window as unknown as { __drawMs: number[] }).__drawMs = drawMs;

let remaining = 0;
let nextShot = 0;
let result = '';
function play(scene: Scene): void {
  audio.unlock();
  effects.clear();
  governor.reset();
  acc = 0;
  result = scene.extra ? '同じ穴に小天体を3個集める' : scene.label;
  remaining = 1 + (scene.extra ?? 0);
  nextShot = 30;
  const tier = scene.tier ?? 0;
  sim = createSimulation(1, { ...scene.setup, queue: [tier, 0, 1], queueKinds: [scene.kind, null, null] });
  prev = sim.getSnapshot();

}

function frame(now: number): void {
  const delta = Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
  last = now;
  time += delta;
  acc += delta * governor.apply(effects.timeScale?.() ?? 1, delta);
  while (acc >= DT) {
    prev = sim.getSnapshot();
    if (remaining && prev.tick >= nextShot) {
      if (sim.submitLaunch(dropAt(UP)).accepted) remaining--;
      nextShot += 65;
    }
    const events = sim.stepFixed();
    if (events.length) {
      renderer.handleEvents?.(events);
      effects.handleEvents(events, sim.getSnapshot());
      audio.handleEvents(events, sim.getSnapshot());
      for (const e of events) {
        if (e.specialPhase === 'swallow') result = `吸収 ${e.swallowed} / 3`;
        if (e.specialPhase === 'close') result = e.heatDelta ? `核熱 ${e.heatDelta}` : '冷却なし';
      }
      for (const e of events) if (e.kind !== 'land') log(`${e.kind}${e.specialPhase ? `:${e.specialPhase}` : ''} tier=${e.resultTier ?? '-'} chain=${e.chain ?? '-'}`);
    }
    acc -= DT;
  }
  effects.update(delta);
  if (status.textContent !== result) status.textContent = result;
  const t0 = performance.now();
  renderer.draw({ prev, curr: sim.getSnapshot(), alpha: acc / DT, timeSeconds: time, aim: null, reducedMotion, aimGuide: true, dimmed: false });
  effects.draw();
  // 描画 1 回の時間を残す（記録の「重さ」を測るため。画面には出さない）
  drawMs.push(performance.now() - t0);
  if (drawMs.length > 600) drawMs.shift();
  requestAnimationFrame(frame);
}

addGroup('特殊天体を落とす');
for (const s of SCENES) addButton(s.label, () => play(s));

function resize(): void {
  const top = document.getElementById('demo-controls')!.offsetHeight + 8;
  const size = Math.max(100, Math.min(720, window.innerWidth - 16, window.innerHeight - top - 40));
  stage.style.marginTop = `${top}px`;
  stage.style.width = stage.style.height = `${size}px`;
  renderer.resize(size);
  effects.resize(size);
}
window.addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
