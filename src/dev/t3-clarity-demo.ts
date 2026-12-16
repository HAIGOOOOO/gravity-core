// 見本ページ: T3 視認性改善・イベント文字統一・モード HUD・観測ミッショントースト・Tier 0〜8 識別パターンの 1 クリック検証。
// プレイ操作不要で、上部コントロールバーからすべての T3 改善を即座に確認できる。

import '../styles/game.css';
import type { AimView, GameMode, HudMeta } from '../contracts/app';
import type { GameEvent, GameSnapshot, Tier } from '../contracts/game';
import { createEffectsLayer, inspectEffects } from '../effects';
import { at, dropAt, onCore } from '../fixtures';
import {
  CORE_PULSE_HEAT_DROP,
  CORE_PULSE_MAX_CHARGE,
  DROP_SPEED,
  LIMIT_RADIUS,
  MAX_FRAME_SECONDS,
  TIER_COUNT,
  TIER_NAMES,
  TIER_RADIUS,
} from '../game/constants';
import { formatSprintClock, MODE_SPECS, SPRINT_DURATION_SECONDS } from '../game/modes';
import { createSimulation } from '../game/simulation';
import { jstDateKey } from '../meta/daily';
import { MISSIONS, type MissionEntry } from '../meta/missions';
import { createBoardRenderer } from '../render';
import { drawBody } from '../render/bodies';
import { STELLAR } from '../render/dots/palette';
import { createHud } from '../ui/hud';
import { addButton, addGroup, addToggle, log } from './demo-kit';

export type T3DemoState = Readonly<{
  mode: GameMode;
  overLimitDanger: boolean;
  sprintTimeLeft: number;
  dailyDateKey: string;
  score: number;
  heat: number;
  willMerge: boolean;
  bodyCount: number;
  tiersPresent: readonly number[];
  effects: Readonly<{ particles: number; rings: number; texts: number }>;
  lastMissionCode: string | null;
}>;

export interface T3DemoHandle {
  showDenseBoard(overLimit?: boolean): T3DemoState;
  setOverLimit(danger: boolean): T3DemoState;
  playEventSequence(): void;
  showNextMissionToast(): string;
  setMode(mode: GameMode, sprintSeconds?: number): T3DemoState;
  getState(): T3DemoState;
}

declare global {
  interface Window {
    __t3Demo?: T3DemoHandle;
  }
}

const DEMO_BEST_SCORE = 64_000;
const BASE_SCORE = 48_200;
const TARGET_AIM_TIER: Tier = 3;
const SPRINT_URGENT_SECONDS = 9;
const MISSION_CODES = ['OBS-01', 'OBS-03', 'OBS-04', 'OBS-09'] as const;

const MISSION_SHOWCASE: readonly MissionEntry[] = MISSION_CODES
  .map((code) => MISSIONS.find((entry) => entry.code === code))
  .filter((entry): entry is MissionEntry => entry !== undefined);

const mainEl = document.getElementById('t3-main') as HTMLElement;
const controlsBar = document.getElementById('demo-controls') as HTMLElement;
const boardWrap = document.getElementById('board-wrap') as HTMLElement;
const boardCanvas = document.getElementById('board') as HTMLCanvasElement;
const effectsCanvas = document.getElementById('effects') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud') as HTMLElement;
const tierStripEl = document.getElementById('tier-strip') as HTMLElement;

const renderer = createBoardRenderer(boardCanvas);
const effects = createEffectsLayer(effectsCanvas, boardWrap);
const hud = createHud(hudRoot, (intent) => {
  if (intent.kind === 'toggleSfx') {
    sfxOn = !sfxOn;
    hud.setSfxOn(sfxOn);
    log(`HUD: 効果音 ${sfxOn ? 'ON' : 'OFF'}`);
    return;
  }
  log(`HUD intent: ${intent.kind}`);
});

let sfxOn = true;
let activeMode: GameMode = 'classic';
let overLimitDanger = false;
let reducedMotion = false;
let sprintTimeLeft = SPRINT_DURATION_SECONDS;
let sprintPresetUrgent = false;
let sprintResetHold = 0;
let demoScore = BASE_SCORE;
let demoHeat = 42;
let sequenceCounter = 900_000;
let missionCursor = 0;
let lastMissionCode: string | null = null;
let timeSeconds = 0;
let lastFrameTime = performance.now();
let currentSnapshot: GameSnapshot;
let currentAim: AimView | null = null;
const scheduledTimers: number[] = [];

const dailyDateKey = jstDateKey(Date.now());

type TierCardRef = Readonly<{
  tier: Tier;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
}>;
const tierCards: TierCardRef[] = [];

function clearScheduledTimers(): void {
  while (scheduledTimers.length > 0) {
    const id = scheduledTimers.pop();
    if (id !== undefined) window.clearTimeout(id);
  }
}

function buildDenseSnapshotAndAim(danger: boolean): { snapshot: GameSnapshot; aim: AimView | null } {
  // 全 Tier 0〜8 を中心核まわりに高密度配置（同じ Tier 同士が接触して消えない配置）
  const baseBodies = [
    onCore(8, -2.28),
    onCore(7, 0.34),
    onCore(6, 2.34),
    at(5, 198, -0.58),
    at(4, 214, 1.38),
    at(4, 226, 3.04),
    at(3, 214, -1.32),
    at(3, 266, -0.18),
    at(2, 268, 0.96),
    at(2, 264, -2.74),
    at(1, 276, 1.92),
    at(1, 274, -0.92),
    at(0, 286, -1.72),
    at(0, 284, 2.66),
  ];

  const dangerBodies = danger
    ? [
        at(3, 306, -1.04),
        at(2, 314, 0.68),
        at(4, 302, 2.76),
      ]
    : [];

  const sim = createSimulation(303, {
    bodies: [...baseBodies, ...dangerBodies],
    heat: danger ? 82 : 42,
    queue: [TARGET_AIM_TIER, 1, 2],
    queueKinds: [null, 'comet', 'pulsar'],
    bestTier: 8,
    corePulseCharge: CORE_PULSE_MAX_CHARGE,
  });

  // 軽く落ち着かせて自然な密着状態にする
  for (let i = 0; i < 16; i += 1) {
    sim.stepFixed();
  }

  const settled = sim.getSnapshot();

  // 照準予測（willMerge: true）を実際の sim.predict で計算する
  const aimTargets = settled.bodies
    .filter((b) => b.tier === TARGET_AIM_TIER)
    .sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));

  let chosenAim: AimView | null = null;
  for (const target of aimTargets) {
    const baseAngle = Math.atan2(target.y, target.x);
    for (const offset of [0, 0.03, -0.03, 0.06, -0.06, 0.1, -0.1]) {
      const angle = baseAngle + offset;
      const cmd = dropAt(angle);
      const prediction = sim.predict(cmd);
      if (prediction.valid && prediction.willMerge) {
        chosenAim = {
          originAngleRadians: angle,
          tier: TARGET_AIM_TIER,
          dragPx: 0,
          vx: cmd.vx,
          vy: cmd.vy,
          speed: DROP_SPEED,
          straight: true,
          prediction,
          invalid: false,
        };
        break;
      }
    }
    if (chosenAim) break;
  }

  // 万一角度がずれても必ず有効な予測線を確保する
  if (!chosenAim) {
    const fallbackAngle = -0.18;
    const cmd = dropAt(fallbackAngle);
    const prediction = sim.predict(cmd);
    chosenAim = {
      originAngleRadians: fallbackAngle,
      tier: TARGET_AIM_TIER,
      dragPx: 0,
      vx: cmd.vx,
      vy: cmd.vy,
      speed: DROP_SPEED,
      straight: true,
      prediction,
      invalid: !prediction.valid,
    };
  }

  // 限界超過トグル時は外周天体の overLimit を確実に点灯させ、視認性を安定確認できるようにする
  const bodies = settled.bodies.map((b) => {
    const exceeds = danger && Math.hypot(b.x, b.y) + b.radius > LIMIT_RADIUS - 4;
    return exceeds ? { ...b, overLimit: true } : { ...b, overLimit: false };
  });

  const snapshot: GameSnapshot = {
    ...settled,
    score: demoScore,
    heat: danger ? 82 : demoHeat,
    overLimit: danger,
    bestTierThisRun: 8,
    bodies,
  };

  return { snapshot, aim: chosenAim };
}

function buildHudMeta(): HudMeta {
  if (activeMode === 'sprint') {
    return {
      mode: 'sprint',
      timeLeftSeconds: sprintTimeLeft,
      timeLimitSeconds: SPRINT_DURATION_SECONDS,
    };
  }
  if (activeMode === 'daily') {
    return {
      mode: 'daily',
      dailyDateKey,
    };
  }
  return { mode: 'classic' };
}

function syncHud(): void {
  const view: GameSnapshot = {
    ...currentSnapshot,
    score: demoScore,
    heat: overLimitDanger ? Math.max(78, demoHeat) : demoHeat,
    overLimit: overLimitDanger,
  };
  currentSnapshot = view;
  hud.update(view, DEMO_BEST_SCORE, buildHudMeta());
}

function showDenseBoard(danger = overLimitDanger): T3DemoState {
  overLimitDanger = danger;
  demoHeat = danger ? 82 : 42;
  const built = buildDenseSnapshotAndAim(danger);
  currentSnapshot = built.snapshot;
  currentAim = built.aim;
  syncHud();
  drawBoard();
  log(`密集盤面: 全9階級 / willMerge=${String(currentAim?.prediction?.willMerge ?? false)} / 限界超過=${danger ? 'ON' : 'OFF'}`);
  return getState();
}

function setOverLimit(danger: boolean): T3DemoState {
  const changed = overLimitDanger !== danger;
  overLimitDanger = danger;
  demoHeat = danger ? 82 : 42;
  const built = buildDenseSnapshotAndAim(danger);
  currentSnapshot = built.snapshot;
  currentAim = built.aim;
  if (changed) {
    const ev: GameEvent = {
      sequence: sequenceCounter++,
      tick: currentSnapshot.tick,
      kind: danger ? 'overLimitStart' : 'overLimitEnd',
    };
    renderer.handleEvents?.([ev]);
    effects.handleEvents([ev], currentSnapshot);
  }
  syncHud();
  drawBoard();
  log(`限界超過モード: ${danger ? 'ON (警告表示)' : 'OFF (安定)'}`);
  return getState();
}

type SequenceStep = Readonly<{
  delayMs: number;
  label: string;
  event: () => GameEvent;
}>;

const EVENT_SEQUENCE: readonly SequenceStep[] = [
  {
    delayMs: 0,
    label: '+1,200 MERGE',
    event: () => ({
      sequence: sequenceCounter++,
      tick: currentSnapshot.tick,
      kind: 'merge',
      x: -135,
      y: -115,
      sourceTier: 3,
      resultTier: 4,
      scoreDelta: 1200,
      chain: 1,
    }),
  },
  {
    delayMs: 820,
    label: '×2 CHAIN +2,400',
    event: () => ({
      sequence: sequenceCounter++,
      tick: currentSnapshot.tick,
      kind: 'merge',
      x: 138,
      y: -92,
      sourceTier: 4,
      resultTier: 5,
      scoreDelta: 2400,
      heatDelta: -4,
      chain: 2,
    }),
  },
  {
    delayMs: 1680,
    label: '×3 CHAIN +4,400 HEAT -8',
    event: () => ({
      sequence: sequenceCounter++,
      tick: currentSnapshot.tick,
      kind: 'merge',
      x: -118,
      y: 120,
      sourceTier: 5,
      resultTier: 6,
      scoreDelta: 4400,
      heatDelta: -8,
      chain: 3,
    }),
  },
  {
    delayMs: 2580,
    label: 'PULSAR HEAT -30',
    event: () => ({
      sequence: sequenceCounter++,
      tick: currentSnapshot.tick,
      kind: 'special',
      special: 'pulsar',
      specialPhase: 'pulse',
      x: 126,
      y: 112,
      sourceTier: 1,
      heatDelta: -30,
    }),
  },
  {
    delayMs: 3500,
    label: '×5 CHAIN SUPERNOVA +45,000',
    event: () => ({
      sequence: sequenceCounter++,
      tick: currentSnapshot.tick,
      kind: 'supernova',
      x: 0,
      y: -108,
      sourceTier: 8,
      resultTier: 8,
      scoreDelta: 45_000,
      heatDelta: -40,
      chain: 5,
    }),
  },
  {
    delayMs: 4550,
    label: 'CORE PULSE HEAT -35',
    event: () => ({
      sequence: sequenceCounter++,
      tick: currentSnapshot.tick,
      kind: 'corePulse',
      corePulsePhase: 'activate',
      x: 0,
      y: 0,
      heatDelta: -CORE_PULSE_HEAT_DROP,
    }),
  },
];

function dispatchDemoEvent(ev: GameEvent, label: string): void {
  if (ev.scoreDelta) {
    demoScore += ev.scoreDelta;
  }
  if (ev.heatDelta && !overLimitDanger) {
    demoHeat = Math.max(8, Math.min(95, demoHeat + ev.heatDelta));
  }
  renderer.handleEvents?.([ev]);
  effects.handleEvents([ev], currentSnapshot);
  if ((ev.chain ?? 1) >= 2) {
    hud.showChain(ev.chain!);
  }
  syncHud();
  log(`演出: ${label}`);
}

function playEventSequence(): void {
  clearScheduledTimers();
  effects.clear();
  log('--- イベント文字 連続再生 開始 ---');
  for (const step of EVENT_SEQUENCE) {
    const id = window.setTimeout(() => {
      dispatchDemoEvent(step.event(), step.label);
    }, step.delayMs);
    scheduledTimers.push(id);
  }
}

function playInitialBurst(): void {
  clearScheduledTimers();
  const id1 = window.setTimeout(() => {
    dispatchDemoEvent(EVENT_SEQUENCE[0]!.event(), EVENT_SEQUENCE[0]!.label);
  }, 260);
  const id2 = window.setTimeout(() => {
    dispatchDemoEvent(EVENT_SEQUENCE[1]!.event(), EVENT_SEQUENCE[1]!.label);
  }, 980);
  scheduledTimers.push(id1, id2);
}

function showNextMissionToast(): string {
  const entry = MISSION_SHOWCASE[missionCursor % MISSION_SHOWCASE.length] ?? MISSIONS[0]!;
  missionCursor = (missionCursor + 1) % MISSION_SHOWCASE.length;
  lastMissionCode = entry.code;
  if (hud.showMissionToast) {
    hud.showMissionToast(entry.code, entry.title, entry.accentTier);
  } else {
    hud.showToast(`${entry.code} ${entry.title}`, 3.5);
  }
  log(`ミッション達成トースト: ${entry.code} ${entry.title} (T${entry.accentTier})`);
  return entry.code;
}

const modeButtons = new Map<GameMode, HTMLButtonElement>();

function updateModeButtons(): void {
  for (const [mode, btn] of modeButtons) {
    btn.classList.toggle('is-active', mode === activeMode);
  }
  const sprintBtn = modeButtons.get('sprint');
  if (sprintBtn) {
    sprintBtn.textContent =
      activeMode === 'sprint' && sprintPresetUrgent ? 'SPRINT 0:09' : MODE_SPECS.sprint.label;
  }
}

function setMode(mode: GameMode, sprintSeconds?: number): T3DemoState {
  if (mode === 'sprint') {
    if (sprintSeconds !== undefined) {
      sprintTimeLeft = Math.max(0, Math.min(SPRINT_DURATION_SECONDS, sprintSeconds));
      sprintPresetUrgent = sprintTimeLeft <= 10;
    } else if (activeMode === 'sprint') {
      sprintPresetUrgent = !sprintPresetUrgent;
      sprintTimeLeft = sprintPresetUrgent ? SPRINT_URGENT_SECONDS : SPRINT_DURATION_SECONDS;
    } else {
      sprintPresetUrgent = false;
      sprintTimeLeft = SPRINT_DURATION_SECONDS;
    }
    sprintResetHold = 0;
  }
  activeMode = mode;
  updateModeButtons();
  syncHud();
  const detail =
    mode === 'sprint'
      ? ` (${formatSprintClock(sprintTimeLeft)})`
      : mode === 'daily'
        ? ` (${dailyDateKey})`
        : '';
  log(`モード HUD: ${MODE_SPECS[mode].label}${detail}`);
  return getState();
}

function buildTierStrip(): void {
  tierStripEl.replaceChildren();
  tierCards.length = 0;

  for (let i = 0; i < TIER_COUNT; i += 1) {
    const tier = i as Tier;
    const card = document.createElement('div');
    card.className = 't3-tier-card';
    card.dataset.tier = String(tier);

    const canvas = document.createElement('canvas');
    canvas.className = 't3-tier-canvas';
    canvas.setAttribute('aria-label', `Tier ${tier} ${TIER_NAMES[tier]}`);

    const code = document.createElement('span');
    code.className = 't3-tier-code';
    code.textContent = `T${tier}`;
    code.style.color = STELLAR[tier];

    const name = document.createElement('span');
    name.className = 't3-tier-name';
    name.textContent = TIER_NAMES[tier];

    card.append(canvas, code, name);
    tierStripEl.append(card);
    tierCards.push({ tier, canvas, ctx: canvas.getContext('2d') });
  }
}

function drawTierStrip(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const ref of tierCards) {
    const cssSize = Math.max(56, Math.round(ref.canvas.clientWidth || 72));
    const pxSize = Math.round(cssSize * dpr);
    if (ref.canvas.width !== pxSize || ref.canvas.height !== pxSize) {
      ref.canvas.width = pxSize;
      ref.canvas.height = pxSize;
    }
    const ctx = ref.ctx;
    if (!ctx) continue;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);

    // Tier 0 でも模様がはっきり見える大きめの基準スケール（段階的なサイズ差も維持）
    const ratio = (TIER_RADIUS[ref.tier] - TIER_RADIUS[0]) / (TIER_RADIUS[8] - TIER_RADIUS[0]);
    const radius = cssSize * (0.24 + ratio * 0.2);
    drawBody(ctx, ref.tier, cssSize / 2, cssSize / 2, radius, {
      timeSeconds: reducedMotion ? 0 : timeSeconds,
      seed: ref.tier + 1,
    });
  }
}

function drawBoard(): void {
  renderer.draw({
    prev: currentSnapshot,
    curr: currentSnapshot,
    alpha: 1,
    timeSeconds: reducedMotion ? 0 : timeSeconds,
    aim: currentAim,
    reducedMotion,
    aimGuide: true,
    dimmed: false,
  });
  effects.draw();
}

function getState(): T3DemoState {
  const tiers = Array.from(new Set(currentSnapshot.bodies.map((b) => b.tier))).sort((a, b) => a - b);
  return {
    mode: activeMode,
    overLimitDanger,
    sprintTimeLeft: Math.round(sprintTimeLeft * 10) / 10,
    dailyDateKey,
    score: demoScore,
    heat: currentSnapshot.heat,
    willMerge: Boolean(currentAim?.prediction?.willMerge),
    bodyCount: currentSnapshot.bodies.length,
    tiersPresent: tiers,
    effects: inspectEffects(effectsCanvas),
    lastMissionCode,
  };
}

function syncLayoutMetrics(): void {
  const barHeight = Math.ceil(controlsBar.getBoundingClientRect().height);
  mainEl.style.paddingTop = `${barHeight + 14}px`;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isStacked = vw < 768;
  const horizontalBudget = isStacked ? vw - 24 : vw - 340;
  const verticalBudget = isStacked ? vh - barHeight - 260 : vh - barHeight - 200;
  const boardSize = Math.max(260, Math.min(540, Math.floor(Math.min(horizontalBudget, verticalBudget))));

  boardWrap.style.width = `${boardSize}px`;
  boardWrap.style.height = `${boardSize}px`;
  renderer.resize(boardSize);
  effects.resize(boardSize);
  drawBoard();
  drawTierStrip();
}

// ── コントロールバー構築（すべて 1 クリック）──
addGroup('視認性');
addButton('密集盤面（視認性）', () => {
  showDenseBoard(overLimitDanger);
});
addToggle('限界超過', false, (on) => {
  setOverLimit(on);
});

addGroup('演出');
addButton('イベント文字 連続再生', () => {
  playEventSequence();
});
addButton('ミッション達成トースト', () => {
  showNextMissionToast();
});

addGroup('モード HUD');
for (const mode of ['classic', 'sprint', 'daily'] as const) {
  const btn = addButton(MODE_SPECS[mode].label, () => {
    setMode(mode);
  });
  modeButtons.set(mode, btn);
}

addGroup('表示');
addToggle('動きを減らす', false, (on) => {
  reducedMotion = on;
  effects.setReducedMotion(on);
  drawBoard();
  drawTierStrip();
});

// ── 自動フレーム更新 ──
let lastSprintTickLabel = '';
function frame(now: number): void {
  const delta = Math.min(Math.max(0, (now - lastFrameTime) / 1000), MAX_FRAME_SECONDS);
  lastFrameTime = now;

  if (!reducedMotion) {
    timeSeconds += delta;
  }

  if (activeMode === 'sprint') {
    if (sprintTimeLeft > 0) {
      sprintTimeLeft = Math.max(0, sprintTimeLeft - delta);
    } else {
      sprintResetHold += delta;
      if (sprintResetHold >= 1.4) {
        sprintResetHold = 0;
        sprintTimeLeft = sprintPresetUrgent ? SPRINT_URGENT_SECONDS : SPRINT_DURATION_SECONDS;
      }
    }
    const label = formatSprintClock(sprintTimeLeft);
    if (label !== lastSprintTickLabel) {
      lastSprintTickLabel = label;
      syncHud();
    }
  }

  effects.update(delta);
  drawBoard();
  if (!reducedMotion) {
    drawTierStrip();
  }

  requestAnimationFrame(frame);
}

// ── 自動検証フック ──
window.__t3Demo = {
  showDenseBoard,
  setOverLimit,
  playEventSequence,
  showNextMissionToast,
  setMode,
  getState,
};

// ── 初期化（ページを開いた瞬間に密集盤面＋穏やかな初期演出を表示）──
buildTierStrip();
const initial = buildDenseSnapshotAndAim(false);
currentSnapshot = initial.snapshot;
currentAim = initial.aim;
updateModeButtons();
syncHud();
syncLayoutMetrics();
window.addEventListener('resize', syncLayoutMetrics);
playInitialBurst();
requestAnimationFrame(frame);
