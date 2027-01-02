// アーケード版アプリのエントリ（sim と sound を引数で受け取り、後で本物にそのまま差し替えられる）。
import {
  ARCADE_TICK_HZ,
  type ArcadeEvent,
  type ArcadeInput,
  type ArcadeSim,
  type ArcadeSnapshot,
  type ArcadeSound,
  type CreateArcadeSim,
  type CreateArcadeSound,
} from './types';
import './view/arcade.css';
import { ArcadeBoardRenderer } from './view/board-renderer';
import { ArcadeEffects } from './view/effects';
import { createArcadeInput, triggerHaptic } from './view/input';
import { ArcadeUi, createArcadeStorage, type ArcadeStorage } from './view/ui';

const FIXED_DT = 1 / ARCADE_TICK_HZ;
const MAX_FRAME_DT = 0.05;
const MAX_TICKS_PER_FRAME = 8;

export type ArcadeAppOptions = Readonly<{
  createSim: CreateArcadeSim;
  createSound?: CreateArcadeSound;
  seed?: number;
  autoStart?: boolean;
  reducedMotion?: boolean;
  storage?: ArcadeStorage;
}>;

export type ArcadeAppHandle = Readonly<{
  start: (seed?: number) => void;
  sendInput: (input: ArcadeInput) => boolean;
  getSnapshot: () => ArcadeSnapshot;
  getRenderer: () => ArcadeBoardRenderer;
  getEffects: () => ArcadeEffects;
  getUi: () => ArcadeUi;
  dispose: () => void;
}>;

function createNoopSound(): ArcadeSound {
  return {
    unlock() {},
    setVolume() {},
    setMuted() {},
    handle() {},
    update() {},
    ui() {},
    suspend() {},
    resume() {},
  };
}

function detectReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function mountArcadeApp(host: HTMLElement, options: ArcadeAppOptions): ArcadeAppHandle {
  const storage = options.storage ?? createArcadeStorage();
  const sound: ArcadeSound = options.createSound ? options.createSound() : createNoopSound();
  let muted = false;
  let reducedMotion = options.reducedMotion ?? detectReducedMotion();
  let currentSeed = options.seed ?? (Date.now() & 0x7fffffff);
  let sim: ArcadeSim = options.createSim(currentSeed);
  let isTitle = !options.autoStart;
  let disposed = false;
  let accumulator = 0;
  let lastFrameMs = performance.now();
  let rafId = 0;

  let renderer: ArcadeBoardRenderer | null = null;
  const effects = new ArcadeEffects({
    onScoreArrive: () => ui.popScore(),
    onHaptic: (pattern) => triggerHaptic(pattern, reducedMotion),
    onHoleBounce: (amount) => renderer?.bounceHole(amount),
  });

  const ui = new ArcadeUi(
    host,
    {
      onStart: () => {
        sound.unlock();
        sound.ui('start');
        startRun(currentSeed);
      },
      onRetry: () => {
        sound.unlock();
        sound.ui('start');
        currentSeed = (currentSeed + 1013904223) & 0x7fffffff;
        startRun(currentSeed);
      },
      onTitle: () => {
        sound.ui('button');
        isTitle = true;
        input.resetAim();
        ui.showTitle();
      },
      onPickCard: (index) => {
        sound.ui('button');
        sendInput({ kind: 'pick', index });
      },
      onToggleMute: () => {
        muted = !muted;
        sound.setMuted(muted);
        ui.setMuted(muted);
        sound.ui('button');
      },
      onToggleReduced: () => {
        reducedMotion = !reducedMotion;
        applyReducedMotion();
        sound.ui('button');
      },
      onResize: (boardSize, layout) => {
        renderer?.resize(boardSize);
        if (layout === 'portrait') {
          effects.setScoreTarget(300, -455);
        } else if (layout === 'landscape') {
          effects.setScoreTarget(-460, -240);
        } else {
          effects.setScoreTarget(470, -320);
        }
      },
      onButtonHover: () => sound.ui('hover'),
    },
    storage,
  );

  renderer = new ArcadeBoardRenderer(ui.boardCanvas);
  const initialLayout = ui.getLayout();
  renderer.resize(initialLayout.boardSize);

  function applyReducedMotion(): void {
    effects.setReducedMotion(reducedMotion);
    renderer?.setReducedMotion(reducedMotion);
    ui.setReducedMotion(reducedMotion);
  }
  applyReducedMotion();

  function sendInput(cmd: ArcadeInput): boolean {
    if (isTitle) return false;
    sound.unlock();
    return sim.input(cmd);
  }

  function startRun(seed: number): void {
    currentSeed = seed;
    sim = options.createSim(seed);
    isTitle = false;
    accumulator = 0;
    effects.reset();
    renderer?.reset();
    input.resetAim();
    ui.hideTitle();
  }

  const input = createArcadeInput({
    boardCanvas: ui.boardCanvas,
    slamButton: ui.slamButton,
    getPhase: () => (isTitle ? 'title' : sim.snapshot().phase),
    canPickCards: () => ui.canPickCards(),
    getOfferCount: () => sim.snapshot().offers?.length ?? 0,
    sendInput,
    onStartOrRetry: () => {
      sound.unlock();
      sound.ui('start');
      if (isTitle) {
        startRun(currentSeed);
      } else if (sim.snapshot().phase === 'over') {
        currentSeed = (currentSeed + 1013904223) & 0x7fffffff;
        startRun(currentSeed);
      }
    },
  });

  if (options.autoStart) {
    ui.hideTitle();
  } else {
    ui.showTitle();
  }

  function onVisibilityChange(): void {
    if (document.hidden) {
      input.resetAim();
      sound.suspend();
    } else {
      lastFrameMs = performance.now();
      sound.resume();
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange);

  function tickFrame(nowMs: number): void {
    if (disposed) return;
    const rawDt = Math.min(MAX_FRAME_DT, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (!isTitle) {
      const preSnap = sim.snapshot();
      // カード選択中や締め中はヒットストップの影響を受けずスムーズに進める
      const timeScale = preSnap.phase === 'playing' ? effects.getSimTimeScale() : 1;
      accumulator += rawDt * timeScale;

      let steps = 0;
      const frameEvents: ArcadeEvent[] = [];
      while (accumulator >= FIXED_DT && steps < MAX_TICKS_PER_FRAME) {
        accumulator -= FIXED_DT;
        const evs = sim.step();
        for (let i = 0; i < evs.length; i++) frameEvents.push(evs[i]!);
        steps++;
      }

      const snap = sim.snapshot();
      if (frameEvents.length > 0) {
        effects.handleEvents(frameEvents, snap);
        sound.handle(frameEvents, snap);
      }
      effects.update(rawDt, snap);
      sound.update(snap, rawDt);
      renderer!.render(snap, effects, rawDt);
      ui.sync(snap, rawDt, false, nowMs);
    } else {
      ui.sync(sim.snapshot(), rawDt, true, nowMs);
    }

    rafId = requestAnimationFrame(tickFrame);
  }

  rafId = requestAnimationFrame(tickFrame);

  return {
    start: (seed?: number) => startRun(seed ?? currentSeed),
    sendInput,
    getSnapshot: () => sim.snapshot(),
    getRenderer: () => renderer!,
    getEffects: () => effects,
    getUi: () => ui,
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      input.dispose();
      ui.dispose();
    },
  };
}
