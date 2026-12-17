// タイトル画面のフルブリード背景アート:
// 盤面と同じ点の描画部品を使い、呼吸する中心核・天体群・歪む点格子・合体の衝撃波・虹の彗星を描く。

import type { Tier } from '../contracts/game';
import { CORE_RADIUS, TIER_RADIUS } from '../game/constants';
import { drawBody } from '../render/bodies';
import { drawField, type FieldMass } from '../render/dots/field';
import { drawCore } from '../render/dots/guides';
import { BACKGROUND, RAINBOW } from '../render/dots/palette';
import { type Wave, waveAlive, wavesFromEvent } from '../render/dots/waves';
import { drawSpecialBody } from '../render/special-art';

/** drawField の格子が確実に覆う論理半径（HALF=480, START=-474） */
const FIELD_COVER_HALF = 472;
/** 横長・縦長レイアウトを切り替えるアスペクト比の境界 */
const LANDSCAPE_ASPECT = 1.15;
/** 合体の衝撃波を発生させる間隔（秒） */
const BEAT_SECONDS = 3.0;
/** 衝撃波の速度倍率と寿命倍率（全画面の点格子を端までゆったり渡り切る調整） */
const WAVE_SPEED_SCALE = 0.48;
const WAVE_LIFE_SCALE = 1.85;
/** 静止画（reducedMotion 時）で最も構図が整う時刻（秒） */
const STILL_TIME = 2.35;
/** 虹の彗星の点の尾の本数 */
const TRAIL_COUNT = 20;

type BodySpec = Readonly<{
  angle: number;
  tier: Tier;
  /** 核からの基準距離（0 なら核に接する位置を自動計算） */
  distance: number;
  /** 呼吸・軌道揺らぎの位相（ラジアン） */
  phase: number;
  /** 半径方向の呼吸振幅（論理 px） */
  radialAmp: number;
  /** 角度方向の微小揺らぎ振幅（ラジアン） */
  angleAmp: number;
}>;

/** 核の周囲に配置する天体群（内周 6 体＋外周の谷間に 2 体。互いに重ならない間隔を確保） */
const CLUSTER: readonly BodySpec[] = [
  { angle: -1.72, tier: 4, distance: 0, phase: 0.0, radialAmp: 3.0, angleAmp: 0.028 },
  { angle: -0.58, tier: 2, distance: 0, phase: 1.1, radialAmp: 3.6, angleAmp: 0.036 },
  { angle: 0.28, tier: 1, distance: 0, phase: 2.2, radialAmp: 3.8, angleAmp: 0.042 },
  { angle: 1.18, tier: 3, distance: 0, phase: 3.1, radialAmp: 3.2, angleAmp: 0.03 },
  { angle: 2.48, tier: 2, distance: 0, phase: 4.3, radialAmp: 3.5, angleAmp: 0.035 },
  { angle: -2.85, tier: 1, distance: 0, phase: 5.2, radialAmp: 3.8, angleAmp: 0.04 },
  { angle: -1.05, tier: 0, distance: 126, phase: 0.7, radialAmp: 4.5, angleAmp: 0.055 },
  { angle: 1.88, tier: 0, distance: 118, phase: 3.8, radialAmp: 4.5, angleAmp: 0.055 },
];

type Placed = Readonly<{ x: number; y: number; tier: Tier }>;

function placeCluster(t: number, still: boolean): Placed[] {
  // 全体の呼吸（核と同期する穏やかな膨張・収縮）
  const globalBreath = still ? 0 : Math.sin(t * 0.85) * 2.4;
  return CLUSTER.map((spec) => {
    const baseDist = spec.distance > 0 ? spec.distance : CORE_RADIUS + TIER_RADIUS[spec.tier] + 2;
    const radialOffset = still ? 0 : globalBreath + Math.sin(t * 1.1 + spec.phase) * spec.radialAmp;
    const angleOffset = still ? 0 : Math.sin(t * 0.52 + spec.phase * 1.3) * spec.angleAmp;
    const d = baseDist + radialOffset;
    const a = spec.angle + angleOffset;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, tier: spec.tier };
  });
}

function cometOrbitAt(t: number, landscape: boolean): readonly [number, number] {
  const rx = landscape ? 320 : 152;
  const ry = landscape ? 124 : 102;
  const tilt = landscape ? -0.26 : -0.32;
  const period = landscape ? 9.5 : 8.5;
  const a = (t / period) * Math.PI * 2;
  const x = Math.cos(a) * rx;
  const y = Math.sin(a) * ry;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  return [x * c - y * s, x * s + y * c];
}

/** 約 3 秒ごとに合体の衝撃波を発生させ、全画面の点格子へ波紋を広げる */
function beatWaves(bodies: readonly Placed[], t: number): Wave[] {
  const waves: Wave[] = [];
  const last = Math.floor(t / BEAT_SECONDS);
  for (let k = Math.max(0, last - 1); k <= last; k++) {
    const b = bodies[(k * 2 + 1) % bodies.length]!;
    const merge = {
      sequence: k,
      tick: 0,
      kind: 'merge' as const,
      x: b.x,
      y: b.y,
      resultTier: b.tier,
      chain: k % 3 === 2 ? 2 : 1,
    };
    for (const base of wavesFromEvent(merge, k * BEAT_SECONDS + 0.45)) {
      const scaled: Wave = {
        ...base,
        speed: base.speed * WAVE_SPEED_SCALE,
        life: base.life * WAVE_LIFE_SCALE,
      };
      if (waveAlive(scaled, t)) waves.push(scaled);
    }
  }
  return waves;
}

function paint(canvas: HTMLCanvasElement, t: number, still: boolean): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, w, h);

  // レスポンシブ構図: 横長は右寄り 62%・中央、縦長は中央・やや上寄り 34% に核を配置
  const landscape = w >= h * LANDSCAPE_ASPECT;
  const originX = landscape ? w * 0.62 : w * 0.5;
  const originY = landscape ? h * 0.5 : h * 0.34;
  // 点格子 [-472, 472] が画面の四辺すべてを途切れなく覆うスケールを算出
  const maxExtent = Math.max(originX, w - originX, originY, h - originY);
  const scale = maxExtent / FIELD_COVER_HALF;
  ctx.setTransform(scale, 0, 0, scale, originX, originY);

  const bodies = placeCluster(t, still);
  const [cx, cy] = cometOrbitAt(t, landscape);
  const masses: FieldMass[] = bodies.map((b) => ({ x: b.x, y: b.y, radius: TIER_RADIUS[b.tier] }));
  masses.push({ x: cx, y: cy, radius: TIER_RADIUS[0] });

  const waves = still ? [] : beatWaves(bodies, t);
  // 穏やかな呼吸の脈動に、合体波の発生直後の小さな鼓動を重ねる
  const breath = still ? 0 : 0.14 * (0.5 + 0.5 * Math.sin(t * 1.4));
  const sinceBeat = (t - 0.45 + BEAT_SECONDS) % BEAT_SECONDS;
  const beatPulse = still || t < 0.45 ? 0 : Math.max(0, 1 - sinceBeat * 2.6) * 0.65;
  const pulse = Math.min(1, breath + beatPulse);
  const coreHeat = still ? 22 : 20 + 6 * Math.sin(t * 0.65);

  drawField(ctx, { masses, holes: [], waves, now: t, flash: 0, squeeze: 0 });
  drawCore(ctx, coreHeat, t, pulse, undefined, still);
  for (const [i, b] of bodies.entries()) {
    drawBody(ctx, b.tier, b.x, b.y, TIER_RADIUS[b.tier], { seed: i + 3, timeSeconds: t });
  }

  // 虹の彗星の点の尾: 軌道の直前を虹の順に小さく薄く並べる
  for (let i = TRAIL_COUNT; i >= 1; i--) {
    const [x, y] = cometOrbitAt(t - i * 0.042, landscape);
    const f = 1 - i / TRAIL_COUNT;
    ctx.globalAlpha = 0.16 + f * 0.64;
    ctx.fillStyle = RAINBOW[i % RAINBOW.length]!;
    ctx.beginPath();
    ctx.arc(x, y, TIER_RADIUS[0] * (0.1 + f * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawSpecialBody(ctx, 'comet', cx, cy, TIER_RADIUS[0], t);
}

/** タイトル画面のフルブリード重力場アートを生成する。画面から外れると自動で停止する */
export function titleArt(setting: boolean | null): HTMLCanvasElement {
  const reducedMotion =
    setting ?? (typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false);
  const canvas = document.createElement('canvas');
  canvas.className = 'title-art';
  canvas.setAttribute('aria-hidden', 'true');

  const start = performance.now();
  let observer: ResizeObserver | null = null;
  let rafId = 0;

  const fit = (): boolean => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(canvas.clientWidth * dpr);
    const ch = Math.round(canvas.clientHeight * dpr);
    if (cw <= 0 || ch <= 0) return false;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    return true;
  };

  const cleanup = (): void => {
    observer?.disconnect();
    observer = null;
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const paintStill = (): void => {
    if (!fit()) return;
    paint(canvas, STILL_TIME, true);
  };

  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => {
      if (!canvas.isConnected) {
        cleanup();
        return;
      }
      if (reducedMotion) paintStill();
      else fit();
    });
    observer.observe(canvas);
  }

  const frame = (now: number): void => {
    rafId = 0;
    if (!canvas.isConnected && now - start > 1000) {
      cleanup();
      return;
    }
    const ready = fit();
    if (reducedMotion) {
      if (ready) {
        paint(canvas, STILL_TIME, true);
        return;
      }
      rafId = requestAnimationFrame(frame);
      return;
    }
    if (ready) {
      paint(canvas, 1.2 + (now - start) / 1000, false);
    }
    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);
  return canvas;
}
