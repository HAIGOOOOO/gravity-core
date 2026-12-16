// 見本ページ: T2 新ギミック（重力崩壊コア・パルス）＋特殊天体強化＋ジュース演出の再現・比較ページ。
// ボタン 1 つ、または URL クエリ `?scene=<id>`（任意で `&steps=<N>`）で決定的に各シーンを再現する。
// Playwright からは `window.__t2Demo.runScene(id, stepCount)` と `getMetrics()` で検証できる。

import type { CorePulseView, GameEvent, GameSnapshot, SpecialKind, Tier } from '../contracts/game';
import { createEffectsLayer, inspectEffects } from '../effects';
import { at, dropAt, onCore } from '../fixtures';
import {
  CORE_PULSE_MAX_CHARGE,
  CORE_PULSE_TAP_RADIUS,
  CORE_RADIUS,
  DT,
  MAX_FRAME_SECONDS,
  MAX_STEPS_PER_FRAME,
  TIER_RADIUS,
} from '../game/constants';
import { createSimulation, type Simulation, type SimulationSetup } from '../game/simulation';
import { createBoardRenderer } from '../render';
import { clientToLogical } from '../shared/coords';
import { createTimeGovernor } from '../shared/time';
import { addButton, addGroup, addToggle, log } from './demo-kit';

export type T2DemoSceneId =
  | 'idle'
  | 'merge'
  | 'chain5'
  | 'blackHole'
  | 'comet'
  | 'pulsar'
  | 'corePulseReady'
  | 'corePulseActive';

export type T2DemoMetrics = Readonly<{
  scene: T2DemoSceneId;
  tick: number;
  paused: boolean;
  fps: number;
  drawMs: Readonly<{ last: number; avg: number; max: number; samples: number }>;
  effects: Readonly<{ particles: number; rings: number; texts: number }>;
  bodies: number;
  heat: number;
  score: number;
  maxChain: number;
  timeScale: number;
  corePulse: CorePulseView | null;
  eventCounts: Readonly<Record<string, number>>;
}>;

export interface T2DemoHandle {
  runScene(id: T2DemoSceneId, stepCount?: number): T2DemoMetrics;
  getMetrics(): T2DemoMetrics;
  step(count?: number): T2DemoMetrics;
  triggerCorePulse(): boolean;
  setPaused(paused: boolean): void;
}

declare global {
  interface Window {
    __t2Demo?: T2DemoHandle;
  }
}

type SceneSpec = Readonly<{
  id: T2DemoSceneId;
  label: string;
  build: () => { sim: Simulation; initialLaunchAngle?: number; autoTriggerPulse?: boolean };
}>;

const UP = -Math.PI / 2;
const DOWN = Math.PI / 2;

function makeQueue(tier: Tier, kind: SpecialKind | null): Pick<SimulationSetup, 'queue' | 'queueKinds'> {
  return {
    queue: [tier, 0, 1],
    queueKinds: [kind, null, null],
  };
}

const SCENES: readonly SceneSpec[] = [
  {
    id: 'idle',
    label: '1. 静かな通常盤面',
    build: () => ({
      sim: createSimulation(1, {
        bodies: [
          onCore(0, UP),
          onCore(1, UP + 1.05),
          onCore(2, UP + 2.15),
          onCore(3, DOWN),
          onCore(4, UP - 2.1),
          onCore(5, UP - 1.0),
        ],
        heat: 12,
        ...makeQueue(0, null),
      }),
    }),
  },
  {
    id: 'merge',
    label: '2. 合体（Tier 3）',
    build: () => ({
      sim: createSimulation(2, {
        bodies: [onCore(3, UP), onCore(1, 1.3), onCore(2, -0.3), onCore(4, 2.5)],
        heat: 18,
        ...makeQueue(3, null),
      }),
      initialLaunchAngle: UP,
    }),
  },
  {
    id: 'chain5',
    label: '3. 多連鎖カスケード',
    build: () => ({
      sim: createSimulation(3, {
        bodies: [
          onCore(0, UP),
          onCore(1, UP + 0.36),
          onCore(2, UP - 0.52),
          onCore(3, UP + 0.96),
          onCore(4, UP - 1.25),
        ],
        heat: 30,
        ...makeQueue(0, null),
      }),
      initialLaunchAngle: UP,
    }),
  },
  {
    id: 'blackHole',
    label: '4. ブラックホール渦',
    build: () => ({
      sim: createSimulation(4, {
        bodies: [
          onCore(0, UP - 0.65),
          onCore(1, UP - 1.25),
          at(2, CORE_RADIUS + TIER_RADIUS[2] + 85, UP + 0.55),
          onCore(5, DOWN),
          onCore(3, 0.25),
        ],
        heat: 35,
        ...makeQueue(2, 'blackHole'),
      }),
      initialLaunchAngle: UP,
    }),
  },
  {
    id: 'comet',
    label: '5. 虹の彗星＋衝撃波',
    build: () => ({
      sim: createSimulation(5, {
        bodies: [
          onCore(5, UP),
          onCore(2, UP + 0.8),
          onCore(2, UP - 0.85),
          onCore(3, 2.4),
          onCore(1, 0.7),
        ],
        heat: 25,
        ...makeQueue(0, 'comet'),
      }),
      initialLaunchAngle: UP,
    }),
  },
  {
    id: 'pulsar',
    label: '6. パルサー点火＆脈動',
    build: () => ({
      sim: createSimulation(6, {
        bodies: [
          onCore(3, UP + 0.9),
          onCore(2, DOWN - 0.8),
          onCore(2, DOWN + 0.8),
          onCore(1, 0.45),
          onCore(1, 2.65),
          onCore(4, DOWN),
        ],
        heat: 82,
        ...makeQueue(1, 'pulsar'),
      }),
      initialLaunchAngle: UP,
    }),
  },
  {
    id: 'corePulseReady',
    label: `7. コア・パルス満タン (${CORE_PULSE_MAX_CHARGE}/${CORE_PULSE_MAX_CHARGE})`,
    build: () => ({
      sim: createSimulation(7, {
        bodies: [
          onCore(0, UP),
          onCore(1, DOWN - 0.85),
          onCore(2, DOWN + 0.85),
          onCore(3, 0.15),
          onCore(4, -2.5),
          onCore(5, Math.PI - 0.2),
        ],
        heat: 65,
        corePulseCharge: CORE_PULSE_MAX_CHARGE,
        ...makeQueue(0, null),
      }),
    }),
  },
  {
    id: 'corePulseActive',
    label: '8. コア・パルス発動（ドミノ連鎖）',
    build: () => ({
      sim: createSimulation(8, {
        bodies: [
          onCore(2, DOWN - 0.9),
          onCore(2, DOWN + 0.9),
          onCore(1, UP - 0.75),
          onCore(1, UP + 0.75),
          onCore(3, 0.05),
          onCore(4, Math.PI - 0.05),
        ],
        heat: 85,
        corePulseCharge: CORE_PULSE_MAX_CHARGE,
        ...makeQueue(0, null),
      }),
      autoTriggerPulse: true,
    }),
  },
];

const SCENE_MAP = new Map<T2DemoSceneId, SceneSpec>(SCENES.map((s) => [s.id, s]));

const stage = document.getElementById('stage') as HTMLElement;
const boardCanvas = document.getElementById('board') as HTMLCanvasElement;
const effectsCanvas = document.getElementById('effects') as HTMLCanvasElement;

const renderer = createBoardRenderer(boardCanvas);
const effects = createEffectsLayer(effectsCanvas, stage);
const timeGovernor = createTimeGovernor();

let currentSceneId: T2DemoSceneId = 'idle';
let sim: Simulation = SCENES[0]!.build().sim;
let prev: GameSnapshot = sim.getSnapshot();
let acc = 0;
let timeSeconds = 0;
let lastFrameTime = performance.now();
let currentScale = 1;
let paused = false;
let reducedMotion = false;

const drawMsSamples: number[] = [];
const frameMsSamples: number[] = [];
let eventCounts: Record<string, number> = {};

function recordEvents(batch: readonly GameEvent[]): void {
  for (const e of batch) {
    const key = e.corePulsePhase
      ? `${e.kind}:${e.corePulsePhase}`
      : e.specialPhase
        ? `${e.kind}:${e.specialPhase}`
        : e.kind;
    eventCounts[key] = (eventCounts[key] ?? 0) + 1;
    if (e.kind !== 'land') {
      const extra = [
        e.resultTier !== undefined ? `tier=${e.resultTier}` : '',
        e.chain !== undefined ? `chain=${e.chain}` : '',
        e.heatDelta !== undefined ? `heat=${e.heatDelta}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      log(`[t=${e.tick}] ${key}${extra ? ` ${extra}` : ''}`);
    }
  }
}

function stepOneTick(): void {
  prev = sim.getSnapshot();
  const events = sim.stepFixed();
  const curr = sim.getSnapshot();
  if (events.length > 0) {
    renderer.handleEvents?.(events);
    effects.handleEvents(events, curr);
    recordEvents(events);
  }
}

function drawFrame(alpha: number): void {
  const curr = sim.getSnapshot();
  const t0 = performance.now();
  renderer.draw({
    prev,
    curr,
    alpha,
    timeSeconds,
    aim: null,
    reducedMotion,
    aimGuide: true,
    dimmed: false,
  });
  effects.draw();
  const elapsed = performance.now() - t0;
  drawMsSamples.push(elapsed);
  if (drawMsSamples.length > 300) drawMsSamples.shift();
}

function computeMetrics(): T2DemoMetrics {
  const curr = sim.getSnapshot();
  const samples = drawMsSamples.length;
  const last = samples > 0 ? drawMsSamples[samples - 1]! : 0;
  const avg = samples > 0 ? drawMsSamples.reduce((a, b) => a + b, 0) / samples : 0;
  const max = samples > 0 ? Math.max(...drawMsSamples) : 0;
  const avgFrameMs =
    frameMsSamples.length > 0 ? frameMsSamples.reduce((a, b) => a + b, 0) / frameMsSamples.length : 1000 / 60;
  const fps = avgFrameMs > 0 ? Math.min(240, 1000 / avgFrameMs) : 60;

  return {
    scene: currentSceneId,
    tick: curr.tick,
    paused,
    fps: Math.round(fps * 10) / 10,
    drawMs: {
      last: Math.round(last * 1000) / 1000,
      avg: Math.round(avg * 1000) / 1000,
      max: Math.round(max * 1000) / 1000,
      samples,
    },
    effects: inspectEffects(effectsCanvas),
    bodies: curr.bodies.length,
    heat: Math.round(curr.heat * 10) / 10,
    score: curr.score,
    maxChain: curr.stats.maxChain,
    timeScale: Math.round(currentScale * 1000) / 1000,
    corePulse: curr.corePulse ?? null,
    eventCounts: { ...eventCounts },
  };
}

function triggerCorePulseNow(): boolean {
  const fn = sim.triggerCorePulse;
  if (!fn) {
    log('Core Pulse: triggerCorePulse 未実装');
    return false;
  }
  const result = fn();
  if (result.accepted) {
    log(`Core Pulse: 発動 (heat=${Math.round(sim.getSnapshot().heat)})`);
    return true;
  }
  log(`Core Pulse: 却下 (${result.reason})`);
  return false;
}

function advanceDeterministic(stepCount: number): void {
  for (let i = 0; i < stepCount; i++) {
    const scale = timeGovernor.apply(effects.timeScale?.() ?? 1, DT);
    currentScale = scale;
    timeSeconds += DT * scale;
    stepOneTick();
    effects.update(DT);
  }
  drawFrame(1);
}

function runScene(id: T2DemoSceneId, stepCount?: number): T2DemoMetrics {
  const spec = SCENE_MAP.get(id) ?? SCENES[0]!;
  currentSceneId = spec.id;

  effects.clear();
  timeGovernor.reset();
  drawMsSamples.length = 0;
  frameMsSamples.length = 0;
  eventCounts = {};
  acc = 0;
  timeSeconds = 0;
  currentScale = 1;

  const built = spec.build();
  sim = built.sim;
  prev = sim.getSnapshot();

  log(`--- Scene: ${spec.label} (${spec.id}) ---`);

  if (built.initialLaunchAngle !== undefined) {
    const res = sim.submitLaunch(dropAt(built.initialLaunchAngle));
    log(`発射: ${res.accepted ? 'OK' : res.reason}`);
  }
  if (built.autoTriggerPulse) {
    triggerCorePulseNow();
  }

  if (stepCount !== undefined) {
    paused = true;
    advanceDeterministic(Math.max(0, Math.floor(stepCount)));
  } else {
    paused = false;
    drawFrame(1);
  }
  return computeMetrics();
}

function frame(now: number): void {
  const rawDelta = Math.max(0, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  if (rawDelta > 0 && rawDelta < 0.25) {
    frameMsSamples.push(rawDelta * 1000);
    if (frameMsSamples.length > 120) frameMsSamples.shift();
  }

  if (!paused) {
    const delta = Math.min(rawDelta, MAX_FRAME_SECONDS);
    const scale = timeGovernor.apply(effects.timeScale?.() ?? 1, delta);
    currentScale = scale;
    timeSeconds += delta * scale;
    acc += delta * scale;

    let steps = 0;
    while (acc >= DT && steps < MAX_STEPS_PER_FRAME) {
      stepOneTick();
      acc -= DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) acc = 0;
    effects.update(delta);
    drawFrame(Math.min(1, acc / DT));
  }

  requestAnimationFrame(frame);
}

// Interactive controls: buttons for all 8 scenes + Core Pulse trigger + pause/reducedMotion toggles
addGroup('T2 シーン');
for (const scene of SCENES) {
  addButton(scene.label, () => {
    runScene(scene.id);
  });
}

addGroup('操作');
addButton('コア・パルス発動 (Space)', () => {
  triggerCorePulseNow();
});
addToggle('一時停止', false, (on) => {
  paused = on;
});
addToggle('動きを減らす', false, (on) => {
  reducedMotion = on;
  effects.setReducedMotion(on);
  drawFrame(1);
});

// One-tap core click on #board triggers Core Pulse
boardCanvas.addEventListener('pointerdown', (e) => {
  const pos = clientToLogical(boardCanvas, e.clientX, e.clientY);
  if (Math.hypot(pos.x, pos.y) <= CORE_PULSE_TAP_RADIUS) {
    triggerCorePulseNow();
  }
});

// Space key triggers Core Pulse
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    triggerCorePulseNow();
  }
});

// Expose deterministic Playwright hook
window.__t2Demo = {
  runScene,
  getMetrics: computeMetrics,
  step(count = 1) {
    paused = true;
    advanceDeterministic(Math.max(1, Math.floor(count)));
    return computeMetrics();
  },
  triggerCorePulse: triggerCorePulseNow,
  setPaused(nextPaused: boolean) {
    paused = nextPaused;
  },
};

function resizeStage(): void {
  const size = Math.min(720, window.innerWidth - 16, window.innerHeight - 140);
  stage.style.width = `${size}px`;
  stage.style.height = `${size}px`;
  renderer.resize(size);
  effects.resize(size);
  drawFrame(1);
}

resizeStage();
window.addEventListener('resize', resizeStage);

// Support `?scene=<id>` and optional `&steps=<N>` for automated capture
const params = new URLSearchParams(window.location.search);
const sceneParam = params.get('scene') as T2DemoSceneId | null;
const stepsParam = params.get('steps');
const initialScene: T2DemoSceneId = sceneParam && SCENE_MAP.has(sceneParam) ? sceneParam : 'idle';
const initialSteps = stepsParam !== null && /^\d+$/.test(stepsParam) ? Number(stepsParam) : undefined;

runScene(initialScene, initialSteps);
requestAnimationFrame(frame);
