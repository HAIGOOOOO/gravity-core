// アーケード版アプリのエントリ（sim と sound を引数で受け取り、本物にも見本にもそのまま差し替えられる）。
// 計算 → 演出 → 1 コマの絵 → 画面の文字、の順に 1 フレームを回す。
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
import { AttractPilot } from './view/attract';
import { CARD_WORLD, composeCard } from './view/card-scenes';
import { ArcadeEffects } from './view/effects';
import { Canvas2dStage } from './view/gl/fallback2d';
import { Frame, GlStage, SPRITE } from './view/gl/stage';
import { createArcadeInput, triggerHaptic } from './view/input';
import { BOARD_SIZE } from './view/palette';
import { type ComposeView, SceneComposer, clamp01, dot, ease, planet } from './view/scene';
import { RunStory, momentName } from './view/story';
import { buildTitleArt } from './view/title-art';
import type { AnyCardId } from './view/catalog';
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
  /** 速さを測る（getPerf） */
  perf?: boolean;
  /** 2D の控えで描く（確かめ用） */
  force2d?: boolean;
  /** 曲が鳴っているか。鳴り始めを拍の頭として、核と盤面の脈を曲に合わせる */
  isMusicPlaying?: () => boolean;
  /** ブースの置きっぱなし用: 放っておくと自動の遊びを見せ、題へ戻る */
  booth?: boolean;
}>;

/** 曲の速さ（sound の BGM と同じ） */
const BEAT_MS = 60_000 / 124;

export type ArcadePerf = Readonly<{ cpu: readonly number[]; gpu: readonly number[]; quality: number; px: number; gl: boolean }>;

export type ArcadeAppHandle = Readonly<{
  start: (seed?: number) => void;
  sendInput: (input: ArcadeInput) => boolean;
  getSnapshot: () => ArcadeSnapshot;
  getEffects: () => ArcadeEffects;
  getUi: () => ArcadeUi;
  getPerf: () => ArcadePerf;
  dispose: () => void;
}>;

type Stage = GlStage | Canvas2dStage;
type Screen = 'title' | 'play' | 'result' | 'demo';
/** ブース: 触られないまま何秒で次へ移るか、見せる遊びの長さ */
const BOOTH_IDLE = 20;
const BOOTH_DEMO = 27;

function createNoopSound(): ArcadeSound {
  return { unlock() {}, setVolume() {}, setMuted() {}, handle() {}, update() {}, ui() {}, suspend() {}, resume() {} };
}

function detectReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function mountArcadeApp(host: HTMLElement, options: ArcadeAppOptions): ArcadeAppHandle {
  const storage = options.storage ?? createArcadeStorage();
  const sound: ArcadeSound = options.createSound ? options.createSound() : createNoopSound();
  let muted = false;
  let reduced = options.reducedMotion ?? detectReducedMotion();
  let seed = options.seed ?? (Date.now() & 0x7fffffff);
  let sim: ArcadeSim = options.createSim(seed);
  let screen: Screen = options.autoStart ? 'play' : 'title';
  let disposed = false;
  let acc = 0;
  let last = performance.now();
  let raf = 0;
  let hover: number | null = null;

  const frame = new Frame();
  const mini = new Frame();
  const scene = new SceneComposer();
  const story = new RunStory();
  const attract = new AttractPilot(options.createSim);
  // 見せる遊びは、巨星が来る直前から
  const demo = new AttractPilot(options.createSim, { warmSeconds: 50, seed: 20270116, pickDelay: 1.3 });
  let idle = 0;
  const live = (): boolean => screen === 'play' || screen === 'demo';
  /** 次の回の計算を、題と結果の間に先に作っておく */
  let ready: { seed: number; sim: ArcadeSim } | null = null;
  const nextSeed = (): number => (seed + 1013904223) & 0x7fffffff;
  let photo: HTMLCanvasElement | null = null;
  const photoAt: { at: number }[] = [];
  let clock = 0;
  let warming = true;
  let overFor = 0;
  let quality = 1;
  let slowTime = 0;
  let resultTime = 0;
  let cheers = 0;
  let nextCheer = 0;
  let resultFlags: readonly { at: number; score: number; name: string; points: number; tier: number; big: boolean }[] = [];
  const cpu: number[] = [];
  const gpu: number[] = [];

  const effects: ArcadeEffects = new ArcadeEffects({
    onScoreArrive: (points) => ui.popScore(points > 0),
    onGaugeArrive: () => ui.bumpGauge(),
    onCombo: (chain) => {
      if (live()) ui.setCombo(chain);
    },
    onComboEnd: (chain, points) => {
      if (live()) ui.endCombo(chain, points);
    },
    onHaptic: (pattern) => {
      if (screen === 'play') triggerHaptic(pattern, reduced);
    },
    onCallout: (c) => {
      if (live()) ui.say(c);
    },
    onMoment: (kind, points, delay) => {
      if (screen === 'play' && story.add(kind, points, sim.snapshot())) photoAt.push({ at: clock + delay });
    },
  });

  let stage!: Stage;
  const ui: ArcadeUi = new ArcadeUi(
    host,
    {
      onStart: () => {
        sound.unlock();
        sound.ui('start');
        startRun(seed);
      },
      onRetry: () => again(),
      onTitle: () => {
        sound.ui('button');
        toTitle();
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
        reduced = !reduced;
        applyReduced();
        sound.ui('button');
      },
      onResize: () => fit(),
      onButtonHover: () => sound.ui('hover'),
    },
    storage,
    (id, ctx) => {
      // 所持の一覧の絵: カードと同じ場面を、中央を大きく切り取って 1 回だけ描く
      mini.clear();
      mini.time = 3.3;
      mini.board = 0;
      mini.coreShow = 0;
      mini.cx = 64;
      mini.cy = 64;
      mini.scale = 128 / 250;
      composeCard(mini, id, id === 'missile' ? 3.92 : 3.3, 250);
      stage.renderMini(mini, 128, 128, ctx);
    },
  );

  try {
    if (options.force2d) throw new Error('2d');
    stage = new GlStage(ui.canvas);
  } catch (e) {
    if (!options.force2d) console.warn('WebGL2 が使えないので 2D で描きます', e);
    // 一度 webgl2 を取った板からは 2d を取れないので、作り直す
    const c = ui.canvas.cloneNode() as HTMLCanvasElement;
    ui.canvas.replaceWith(c);
    (ui as { canvas: HTMLCanvasElement }).canvas = c;
    stage = new Canvas2dStage(c);
  }

  let titleSize = '';
  /** 点とカードの粒が飛んでいく先 */
  function aimTargets(k: number): void {
    const t = ui.scoreTarget();
    effects.setScoreTarget((t.x - ui.cx) / k, (t.y - ui.cy) / k);
    const g = ui.gaugeTarget();
    effects.setGaugeTarget((g.x - ui.cx) / k, (g.y - ui.cy) / k);
  }
  function fit(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // 細かさは画面の 2 倍まで。塗る広さに上限を置き、遅い時はさらに下げる
    let px = Math.min(2, window.devicePixelRatio || 1);
    px = Math.min(px, Math.sqrt(3_000_000 / (w * h))) * (0.45 + 0.55 * quality);
    stage.resize(w, h, px);
    const u = ui.getLayout();
    const k = u.boardSize / BOARD_SIZE;
    aimTargets(k);
    if (titleSize === `${w}x${h}`) return;
    titleSize = `${w}x${h}`;
    void buildTitleArt(w, h, Math.min(2, window.devicePixelRatio || 1)).then((a) => {
      if (disposed) return;
      stage.setTitleImage(a.canvas);
      ui.title = { x: a.x, y: a.y, w: a.w, h: a.h, hx: a.hx, hy: a.hy, hr: a.hr };
    });
  }
  fit();

  function applyReduced(): void {
    effects.setReducedMotion(reduced);
    ui.setReducedMotion(reduced);
  }
  applyReduced();

  function sendInput(cmd: ArcadeInput): boolean {
    if (screen !== 'play') return false;
    sound.unlock();
    return sim.input(cmd);
  }

  function startRun(next: number): void {
    seed = next;
    sim = ready && ready.seed === next ? ready.sim : options.createSim(next);
    ready = null;
    screen = 'play';
    acc = 0;
    effects.reset();
    scene.reset();
    story.reset();
    photo = null;
    photoAt.length = 0;
    input.resetAim();
    ui.hideTitle();
    aimTargets(ui.getLayout().boardSize / BOARD_SIZE);
  }

  function toTitle(): void {
    screen = 'title';
    idle = 0;
    input.resetAim();
    effects.reset();
    scene.reset();
    ui.showTitle();
  }

  // ── ブースの置きっぱなし ──
  let demoTime = 0;
  function toDemo(): void {
    screen = 'demo';
    demoTime = 0;
    effects.reset();
    scene.reset();
    ui.showDemo();
  }
  function touched(): void {
    idle = 0;
  }
  function startFromDemo(e: Event): void {
    if (screen !== 'demo') return;
    e.preventDefault();
    sound.unlock();
    sound.ui('start');
    startRun(seed);
  }
  function drawDemo(dt: number, now: number): void {
    demoTime += dt;
    const a = demo.step(dt, effects.getSimTimeScale());
    effects.handleEvents(a.events, a.snapshot);
    effects.update(dt, a.snapshot);
    setView(ui.cx, ui.cy, ui.getLayout().boardSize, false);
    view.hoverAngle = null;
    if (ui.cardCanvases.length > 0) drawCards();
    scene.compose(frame, a.snapshot, effects, dt, view);
    stage.render(frame);
    ui.sync(a.snapshot, dt, false, toScreen, now, scene.launcherAngle, false);
    // 札の途中では切らない
    if (demoTime > BOOTH_DEMO && a.snapshot.phase === 'playing') {
      demo.next();
      toTitle();
    }
  }
  function boothTick(dt: number): void {
    if (!options.booth || disposed) return;
    idle += dt;
    if (screen === 'title') {
      const ok = demo.prepare(idle > 3 ? 3 : 0);
      if (idle > BOOTH_IDLE && ok) toDemo();
    } else if (screen === 'result' && idle > BOOTH_IDLE) toTitle();
  }

  function again(): void {
    sound.unlock();
    sound.ui('start');
    startRun(nextSeed());
  }

  const input = createArcadeInput({
    boardCanvas: ui.board,
    surface: ui.canvas,
    slamButton: ui.slamButton,
    getPhase: () => (screen === 'title' || screen === 'demo' ? 'title' : sim.snapshot().phase),
    canPickCards: () => ui.canPickCards(),
    getOfferCount: () => sim.snapshot().offers?.length ?? 0,
    sendInput,
    onHover: (a) => {
      hover = a;
    },
    onStartOrRetry: () => {
      if (screen === 'title' || screen === 'demo') {
        sound.unlock();
        sound.ui('start');
        startRun(seed);
      } else if (sim.snapshot().phase === 'over') again();
    },
  });

  // 全部の描き方を 1 回ずつ使っておく（初めてのブラックホールやボスで引っかからないように）
  mini.clear();
  mini.cx = mini.cy = 64;
  mini.scale = 0.2;
  planet(mini, 0, 0, 50, 8, 0);
  for (let k = 0; k <= 15; k++) mini.over_.push(0, 0, 40, 40, 0, k, 0.5, 0.5, 1, 1, 1, 1);
  mini.boss = { x: 0, y: 0, r: 90, dmg: 0.5, hit: 0, warn: 0, breaking: 0, spin: 0, hx: 0, hy: 0 };
  mini.holes.push({ x: 0, y: 0, r: 40, pull: 160, frenzy: 0.5, open: 1, crush: 0, seed: 0, gain: 1 });
  const warmCtx = document.createElement('canvas').getContext('2d');
  if (warmCtx) stage.renderMini(mini, 128, 128, warmCtx);

  if (options.autoStart) ui.hideTitle();
  else ui.showTitle();

  function onVisibility(): void {
    if (document.hidden) {
      input.resetAim();
      sound.suspend();
    } else {
      if (beatFrom !== null) beatFrom += performance.now() - last;
      last = performance.now();
      sound.resume();
    }
  }
  document.addEventListener('visibilitychange', onVisibility);
  const TOUCH = ['pointerdown', 'pointermove', 'keydown'] as const;
  for (const t of TOUCH) window.addEventListener(t, touched);
  ui.demoLayer.addEventListener('pointerdown', startFromDemo);
  const onDemoKey = (e: KeyboardEvent): void => startFromDemo(e);
  window.addEventListener('keydown', onDemoKey);

  let beat: number | null = null;
  const view: ComposeView = { cx: 0, cy: 0, scale: 1, hoverAngle: null, quality: 1, reduced: false, attract: false };
  const setView = (cx: number, cy: number, size: number, isAttract: boolean): void => {
    view.cx = cx;
    view.cy = cy;
    view.scale = size / BOARD_SIZE;
    view.hoverAngle = isAttract ? null : hover;
    view.quality = quality;
    view.reduced = reduced;
    view.attract = isAttract;
    view.beat = isAttract ? null : beat;
    view.closeUp = ui.getLayout().kind !== 'portrait';
  };
  const toScreen = (x: number, y: number): { x: number; y: number } => ({ x: frame.cx + x * frame.scale, y: frame.cy + y * frame.scale });

  /** 題: 後ろで盤面が勝手に遊ばれ、題字の O がブラックホールになっている */
  function drawTitle(dt: number): void {
    const a = attract.step(dt);
    effects.handleEvents(a.events, a.snapshot);
    effects.update(dt, a.snapshot);
    const portrait = ui.getLayout().kind === 'portrait';
    const w = window.innerWidth;
    const h = window.innerHeight;
    setView(w / 2, h * (portrait ? 0.57 : 0.64), portrait ? w * 1.12 : h * 1.12, true);
    scene.compose(frame, a.snapshot, effects, dt, view);
    const t = ui.title;
    const sway = reduced ? 0 : Math.sin(scene.now * 0.6) * 4;
    frame.title = { x: t.x, y: t.y + sway, w: t.w, h: t.h, hx: t.hx, hy: t.hy + sway, hr: t.hr };
    const feed = Math.pow(0.5 + 0.5 * Math.sin(scene.now * 0.9), 8);
    frame.holes.push({
      x: (t.hx - frame.cx) / frame.scale, y: (t.hy + sway - frame.cy) / frame.scale, r: (t.hr / frame.scale) * (1 + feed * 0.08),
      pull: (t.hr / frame.scale) * 4.4, frenzy: 0.25 + feed * 0.45, open: 1, crush: 0, seed: 0.3, gain: 1,
    });
    frame.holes.splice(2);
    stage.render(frame);
  }

  /** 結果: 3 分の点の駆け上がりが、光る山になって画面いっぱいに伸びる */
  function drawResult(dt: number): void {
    const s = sim.snapshot();
    resultTime += dt;
    effects.update(dt, s);
    scene.idle(frame, dt, [1.25, 0.9, 0.72]);
    const w = window.innerWidth;
    const h = window.innerHeight;
    frame.cx = 0;
    frame.cy = 0;
    frame.scale = 1;
    const portrait = ui.getLayout().kind === 'portrait';
    const base = h * (portrait ? 0.845 : 0.97);
    const high = h * (portrait ? 0.15 : ui.getLayout().kind === 'landscape' ? 0.13 : 0.25);
    const x0 = portrait ? 16 : w * 0.045;
    const x1 = w - (portrait ? 26 : w * 0.05);
    const top = Math.max(1, s.score);
    const c = story.curve;
    const n = c.length;
    const at = (sec: number): number => {
      const q = Math.max(0, Math.min(n - 1, sec));
      const i = Math.floor(q);
      return c[i]! + ((c[i + 1] ?? c[i]!) - c[i]!) * (q - i);
    };
    const X = (sec: number): number => x0 + ((x1 - x0) * sec) / Math.max(1, n - 1);
    const Y = (v: number): number => base - Math.pow(Math.max(0, v) / top, 0.8) * high;
    const run = reduced ? 1 : ease(clamp01((resultTime - 0.6) / 1.9));
    const head = run * (n - 1);
    const steps = 110;
    let px = X(0);
    let py = Y(0);
    for (let i = 1; i <= steps; i++) {
      const sec = (i / steps) * (n - 1);
      if (sec > head + 0.001) break;
      const x = X(sec);
      const y = Y(at(sec));
      const u = sec / (n - 1);
      const col = [1.3 + u * 1.5, 0.42 + u * 0.95, 0.1 + u * 0.14] as const;
      const bw = (x1 - x0) / steps / 2;
      // 山の中身: 上ほど明るく燃える
      frame.under.push((px + x) / 2, (y + h) / 2, (h - y) / 2, bw, -Math.PI / 2, SPRITE.fill, 0, 0, col[0] * 0.3, col[1] * 0.22, col[2] * 0.2, 0);
      // 継ぎ目が玉に見えないよう、重なりを端のぼけの分だけにする
      const half = (Math.hypot(x - px, y - py) / 2) * 1.07;
      const tilt = Math.atan2(y - py, x - px);
      frame.over_.push((px + x) / 2, (py + y) / 2, half, 6, tilt, SPRITE.streak, 0, 0, col[0], col[1], col[2], 0);
      frame.over_.push((px + x) / 2, (py + y) / 2, half, 2.4, tilt, SPRITE.streak, 0, 0, 2.4, 2.1, 1.5, 0);
      px = x;
      py = y;
    }
    if (run < 1 && run > 0) dot(frame.top, px, py, 60, [3, 1.8, 0.6], 1.2);
    else dot(frame.top, px, py, 30 + 5 * Math.sin(scene.now * 3), [2.6, 1.5, 0.4], 0.8);
    frame.lights.push({ x: w * 0.3, y: 0, z: 0.8, reach: 3000, r: 1.2, g: 1.1, b: 1 });
    // 登り切ったら頂上で花火。その後も、ときどき上がる
    if (run >= 1 && cheers === 0) {
      effects.cheer(px, py, portrait ? 0.8 : 1.3);
      ui.finishResult();
      cheers = 1;
      nextCheer = resultTime + 0.35;
    } else if (cheers > 0 && resultTime > nextCheer) {
      const k = cheers < 4 ? 0.9 : 0.55;
      const r1 = Math.abs(Math.sin(cheers * 12.9898) * 43758.5453) % 1;
      const r2 = Math.abs(Math.sin(cheers * 78.233) * 12543.123) % 1;
      effects.cheer(w * (0.08 + r1 * 0.86), h * (portrait ? 0.62 + r2 * 0.12 : 0.56 + r2 * 0.2), k * (portrait ? 0.6 : 1));
      cheers++;
      nextCheer = resultTime + (cheers < 4 ? 0.3 : 1.7 + r1);
    }
    scene.sparks(frame, effects);
    const fl = effects.getFlash();
    frame.flash = fl.k;
    frame.flashRgb = [fl.rgb[0], fl.rgb[1], fl.rgb[2]];
    frame.flashX = w / 2;
    frame.flashY = h / 2;
    const flags = resultFlags.map((m) => {
      const x = X(m.at);
      const y = Y(at(m.at));
      const on = head >= m.at && run > 0;
      if (on) {
        const since = clamp01((head - m.at) / 14);
        const r = (m.big ? (portrait ? 17 : 27) : portrait ? 9 : 14) * (1 + 1.2 * Math.exp(-since * 9));
        planet(frame, x, y, r, m.tier, scene.now * 0.12, { seed: m.at, white: Math.exp(-since * 8) });
      }
      return { x: Math.max(50, Math.min(w - 60, x)), y: y - (m.big ? 40 : 24) * (portrait ? 0.7 : 1), name: m.name, points: m.points, on, big: m.big };
    });
    ui.setFlags(flags);
    ui.setResultScore(run >= 1 ? s.score : at(head));
    stage.render(frame);
  }

  function enterResult(s: ArcadeSnapshot): void {
    screen = 'result';
    resultTime = 0;
    cheers = 0;
    idle = 0;
    input.resetAim();
    const f = story.flags(ui.getLayout().kind === 'portrait' ? 3 : 5, ui.getLayout().kind === 'portrait' ? 46 : 20);
    const tiers: Record<string, number> = { supernova: 8, holeBurst: 5, bossBreak: 0, chainEnd: 3, evolve: 6 };
    resultFlags = f.map((m) => ({ at: m.at, score: m.score, name: momentName(m.kind), points: m.kind === 'evolve' ? 0 : m.points, tier: tiers[m.kind] ?? 4, big: m === story.best }));
    effects.reset();
    effects.dawn(window.innerWidth / 2, window.innerHeight / 2);
    ui.openResult(s, story, photo);
    ready = { seed: nextSeed(), sim: options.createSim(nextSeed()) };
  }

  /** いまの画面を写真にする（描いた直後だけ写せる）。板は使い回す */
  const photoBoard = document.createElement('canvas');
  photoBoard.width = 720;
  photoBoard.height = 480;
  const photoCtx = photoBoard.getContext('2d');
  function takePhoto(): void {
    if (!photoCtx) return;
    const px = stage.getPx();
    const size = Math.min(window.innerHeight, window.innerWidth) * (ui.getLayout().kind === 'portrait' ? 1 : 0.94) * px;
    const sw = ui.getLayout().kind === 'portrait' ? window.innerWidth * px : size * 1.5;
    const sh = sw / 1.5;
    photoCtx.drawImage(stage.canvas, ui.cx * px - sw / 2, Math.max(0, ui.cy * px - sh / 2), sw, sh, 0, 0, 720, 480);
    photo = photoBoard;
  }

  function paintCard(id: AnyCardId, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, t: number): void {
    const w = canvas.width;
    const h = canvas.height;
    const wide = w > h;
    mini.clear();
    mini.time = t;
    mini.board = 0;
    mini.coreShow = 0;
    const k = wide ? h / 225 : w / CARD_WORLD;
    mini.scale = k;
    mini.cx = wide ? w * 0.27 : w / 2;
    mini.cy = wide ? h / 2 : h * 0.37;
    mini.tint = [1.1, 1, 1];
    composeCard(mini, id, t, wide ? 225 : (h / k) * 0.76);
    stage.renderMini(mini, w, h, ctx);
  }

  function drawCards(): void {
    for (const q of ui.cardCanvases) paintCard(q.id, q.canvas, q.ctx, ui.cardTime + 2);
  }

  /** 題の間に、遊びの途中で初めて使う物を 1 コマに 1 つずつ済ませておく */
  let warmStep = 0;
  function warmOne(): boolean {
    if (ui.warmIcons()) return true;
    switch (warmStep++) {
      case 0:
        ui.warmCards((id, canvas, ctx) => paintCard(id, canvas, ctx, 2));
        return true;
      case 1:
        takePhoto();
        photo = null;
        return true;
      case 2:
        if (!ready && screen === 'title') ready = { seed, sim: options.createSim(seed) };
        return true;
      case 3:
        ui.warmDom();
        return true;
      case 4:
        // 音の読み込みと組み立て（約 0.1 秒）も、押される前に済ませる。鳴り出すのは最初に押した時
        sound.unlock();
        return true;
      default:
        return false;
    }
  }

  // 曲の拍。鳴り始めた瞬間を頭として数える
  let beatFrom: number | null = null;
  function beatPhase(now: number): number | null {
    if (!options.isMusicPlaying?.()) {
      beatFrom = null;
      return null;
    }
    beatFrom ??= now + 12;
    const p = (now - beatFrom) / BEAT_MS;
    return p < 0 ? 0 : p % 1;
  }

  // ── 速さ ──
  const gl = stage instanceof GlStage ? stage.gl : null;
  const timer = options.perf && gl ? (gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number } | null) : null;
  const queries: WebGLQuery[] = [];

  function tick(now: number): void {
    if (disposed) return;
    const raw = (now - last) / 1000;
    const dt = Math.min(MAX_FRAME_DT, Math.max(0, raw));
    last = now;
    clock += dt;
    const t0 = performance.now();

    // 遅い端末では、まず粒を減らし、画の細かさを下げる
    if (raw > 0.024 && raw < 0.3) slowTime += raw;
    else slowTime = Math.max(0, slowTime - raw * 0.7);
    if (slowTime > 1.1 && quality > 0.3) {
      quality = Math.max(0.3, quality - 0.18);
      slowTime = 0;
      effects.setQuality(quality);
      fit();
    }

    let query: WebGLQuery | null = null;
    if (timer && gl && queries.length < 8) {
      query = gl.createQuery();
      gl.beginQuery(timer.TIME_ELAPSED_EXT, query!);
    }

    if (warming) warming = warmOne();
    beat = beatPhase(now);
    boothTick(dt);
    if (screen === 'title') drawTitle(dt);
    else if (screen === 'demo') drawDemo(dt, now);
    else if (screen === 'result') drawResult(dt);
    else {
      const phase = sim.snapshot().phase;
      acc += dt * (phase === 'playing' ? effects.getSimTimeScale() : 1);
      const events: ArcadeEvent[] = [];
      let steps = 0;
      while (acc >= FIXED_DT && steps < MAX_TICKS_PER_FRAME) {
        acc -= FIXED_DT;
        for (const e of sim.step()) events.push(e);
        steps++;
      }
      const s = sim.snapshot();
      if (events.length > 0) {
        effects.handleEvents(events, s);
        sound.handle(events, s);
      }
      effects.update(dt, s);
      sound.update(s, dt);
      story.sample(s);
      const u = ui.getLayout();
      setView(ui.cx, ui.cy, u.boardSize, false);
      if (ui.cardCanvases.length > 0) drawCards();
      scene.compose(frame, s, effects, dt, view);
      stage.render(frame);
      if (photoAt.length > 0 && clock >= photoAt[0]!.at) {
        photoAt.length = 0;
        takePhoto();
      }
      ui.sync(s, dt, false, toScreen, now, scene.launcherAngle, scene.coaching);
      // 最後の爆発を見せてから結果へ
      if (s.phase === 'over') {
        overFor += dt;
        if (overFor > (reduced ? 0.1 : 0.85)) enterResult(s);
      } else overFor = 0;
    }

    if (query && timer && gl) {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      queries.push(query);
      while (queries.length > 0 && gl.getQueryParameter(queries[0]!, gl.QUERY_RESULT_AVAILABLE)) {
        const q = queries.shift()!;
        gpu.push((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6);
        gl.deleteQuery(q);
      }
      cpu.push(performance.now() - t0);
    }
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);

  return {
    start: (s?: number) => startRun(s ?? seed),
    sendInput,
    getSnapshot: () => sim.snapshot(),
    getEffects: () => effects,
    getUi: () => ui,
    getPerf: () => ({ cpu, gpu, quality, px: stage.getPx(), gl: gl !== null }),
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const t of TOUCH) window.removeEventListener(t, touched);
      window.removeEventListener('keydown', onDemoKey);
      input.dispose();
      ui.dispose();
      stage.dispose();
    },
  };
}
