// 点の天体レンダラー（高速スプライトキャッシュ付き）。
// 既存のドット天体の魅力を保ちつつ、Tier 0〜4 の色と内部模様をくっきり分離し、
// Tier 6〜8 には外輪（1〜3 本）と Tier 7 の周回衛星粒を加えて高段位を一目で分からせる。
import type { Tier } from '../types';
import { ARCADE_COLORS, RAINBOW_COLORS, TAU, TIER_RADII, tierColor } from './palette';

function planetSteps(tier: Tier): number {
  const baseR = TIER_RADII[tier] ?? 14;
  return Math.max(3.4, baseR / 11.5);
}

/** 階級ごとの内部ドット模様（色覚に頼らず識別可能） */
function isTierPattern(tier: Tier, x: number, y: number, r: number, size: number, pitch: number): boolean {
  const half = pitch * 0.54;
  switch (tier) {
    case 0:
      // 詰まった芯＋明るい十字
      return r <= pitch * 1.45 && (Math.abs(x) < half || Math.abs(y) < half);
    case 1:
      // 中空リング（中央を大きく抜く）
      return false;
    case 2:
      // くっきり斜め赤道帯
      return Math.abs(x * 0.52 + y * 0.85) < pitch * 0.72;
    case 3:
      // 平行 2 本帯（赤道ギャップあり）
      return Math.abs(Math.abs(y) - pitch * 1.1) < pitch * 0.48;
    case 4:
      // 同心二重リング＋中心核
      return r < half * 1.1 || Math.abs(r - size * 0.52) < pitch * 0.44;
    case 5:
      // 太い十字クロスヘア
      return Math.abs(x) < half * 1.15 || Math.abs(y) < half * 1.15;
    case 6:
      // 斜め X スター
      return Math.abs(Math.abs(x) - Math.abs(y)) < half * 1.1;
    case 7: {
      // 2 本腕の螺旋
      if (r < pitch * 0.9) return true;
      const diff = 2 * Math.atan2(y, x) - (r / size) * 4.5;
      const arm = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) * 0.5;
      return r * arm < pitch * 0.65;
    }
    case 8:
      // 8 方向スターバースト＋内輪ハロー
      return (
        Math.abs(x) < half ||
        Math.abs(y) < half ||
        Math.abs(Math.abs(x) - Math.abs(y)) < half ||
        Math.abs(r - size * 0.5) < pitch * 0.52
      );
  }
}

export function paintArcadePlanet(ctx: CanvasRenderingContext2D, tier: Tier, size: number, color: string): void {
  const pitch = size / planetSteps(tier);
  const steps = Math.floor(size / pitch);

  // 濃い黒縁で密集時の境界をくっきり分離
  ctx.globalAlpha = 1;
  ctx.fillStyle = ARCADE_COLORS.bg;
  ctx.beginPath();
  ctx.arc(0, 0, size + pitch * 0.48, 0, TAU);
  ctx.fill();

  // 下地に薄い色円を敷き、点と合わせて一目で色相が分かるように
  ctx.globalAlpha = tier === 1 ? 0.1 : 0.18;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.96, 0, TAU);
  ctx.fill();

  ctx.fillStyle = color;
  const xs: [number[], number[], number[], number[]] = [[], [], [], []];
  const ys: [number[], number[], number[], number[]] = [[], [], [], []];
  const rimCut = size - pitch * 1.05;
  const moatCut = size - pitch * 1.85;

  for (let row = -steps; row <= steps; row++) {
    const y = row * pitch;
    for (let col = -steps; col <= steps; col++) {
      const x = col * pitch;
      const r = Math.hypot(x, y);
      if (r > size) continue;

      let level: 0 | 1 | 2 | 3;
      if (r >= rimCut) {
        level = 0;
      } else if (isTierPattern(tier, x, y, r, size, pitch)) {
        level = 1;
      } else if (tier === 1) {
        level = 3;
      } else if (tier === 0 && r <= pitch * 1.55) {
        level = 2;
      } else if (tier === 3 && Math.abs(y) < pitch * 0.55) {
        level = 3;
      } else if (r >= moatCut) {
        level = 3;
      } else {
        const facing = (-x - y * 0.55) / size;
        level = facing > 0.1 ? 2 : 3;
      }
      xs[level].push(x);
      ys[level].push(y);
    }
  }

  const alphas = [1, 0.98, 0.64, 0.22] as const;
  const radii = [pitch * 0.44, pitch * 0.38, pitch * 0.24, pitch * 0.16] as const;
  for (let level = 0; level < 4; level++) {
    const lx = xs[level]!;
    if (!lx.length) continue;
    const ly = ys[level]!;
    const rr = radii[level]!;
    ctx.globalAlpha = alphas[level]!;
    ctx.beginPath();
    for (let i = 0; i < lx.length; i++) {
      const px = lx[i]!;
      const py = ly[i]!;
      ctx.moveTo(px + rr, py);
      ctx.arc(px, py, rr, 0, TAU);
    }
    ctx.fill();
  }

  // Tier 0〜4 の輪郭視認性をさらに上げる薄い内線リング
  if (tier === 1) {
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, pitch * 0.36);
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.84, 0, TAU);
    ctx.stroke();
  }

  // Tier 6〜8 は中心白熱核＋外輪で上位天体であることを一目で示す
  if (tier >= 6) {
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = ARCADE_COLORS.ink;
    ctx.beginPath();
    ctx.arc(0, 0, pitch * (tier === 8 ? 0.58 : 0.42), 0, TAU);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
}

type CachedSprite = { canvas: HTMLCanvasElement; half: number; px: number };
const spriteCache = new Map<string, CachedSprite>();
const CACHE_LIMIT = 240;

function getSprite(tier: Tier, devicePx: number, color: string): CachedSprite | null {
  if (typeof document === 'undefined') return null;
  // バケットを 4px 刻みに丸めてキャッシュヒット率を最大化（毎フレーム再生成を防ぐ）
  const bucket = Math.max(6, Math.round(devicePx / 4) * 4);
  const key = `${tier}:${bucket}:${color}`;
  let s = spriteCache.get(key);
  if (s) return s;
  if (spriteCache.size > CACHE_LIMIT) spriteCache.clear();

  const canvas = document.createElement('canvas');
  const pitch = bucket / planetSteps(tier);
  const half = Math.ceil(bucket + pitch * 0.7) + 2;
  canvas.width = canvas.height = half * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.translate(half, half);
  paintArcadePlanet(ctx, tier, bucket, color);
  s = { canvas, half, px: bucket };
  spriteCache.set(key, s);
  return s;
}

/** 現在のスケールから論理→物理ピクセル倍率を求める */
export function currentScale(ctx: CanvasRenderingContext2D): number {
  const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  return m ? Math.hypot(m.a, m.b) || 1 : 1;
}

/**
 * 盤面またはアイコン上にドット天体を 1 個描く。
 * Tier 6/7/8 は外輪（1/2/3 本）、Tier 7 は 1 秒 1 周の衛星粒、Tier 8 は白熱コロナを付与。
 */
export function drawArcadePlanet(
  ctx: CanvasRenderingContext2D,
  tier: Tier,
  x: number,
  y: number,
  radius: number,
  timeSec: number,
  angle = 0,
  overLimit = false,
): void {
  if (radius <= 0.5) return;
  const color = tierColor(tier);
  const scale = currentScale(ctx);
  const px = Math.max(6, radius * scale);
  const s = getSprite(tier, px, color);

  ctx.save();
  ctx.translate(x, y);

  // Tier 6〜8 の外輪と周回粒（回転・脈動）
  if (tier >= 6) {
    const ringCount = tier - 5; // 6→1本, 7→2本, 8→3本
    ctx.strokeStyle = color;
    for (let r = 0; r < ringCount; r++) {
      const rr = radius + 4.5 + r * 5.2;
      ctx.globalAlpha = 0.72 - r * 0.16;
      ctx.lineWidth = tier === 8 && r === 0 ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, TAU);
      ctx.stroke();
    }
    if (tier === 7) {
      // 1 秒で 1 周する周回粒（「あと 1 段で超新星」の目印）
      const orbA = timeSec * TAU;
      const orbR = radius + 10;
      const ox = Math.cos(orbA) * orbR;
      const oy = Math.sin(orbA) * orbR;
      ctx.globalAlpha = 1;
      ctx.fillStyle = ARCADE_COLORS.ink;
      ctx.beginPath();
      ctx.arc(ox, oy, 4.2, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ox, oy, 7.5, 0, TAU);
      ctx.fill();
    } else if (tier === 8) {
      // 恒星級の眩い白熱パルス
      const pulse = 0.25 + 0.15 * Math.sin(timeSec * 8);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 18, 0, TAU);
      ctx.fill();
    }
  }

  // スプライト本体
  ctx.globalAlpha = 1;
  if (angle !== 0) ctx.rotate(angle);
  if (s) {
    const k = radius / s.px;
    ctx.scale(k, k);
    ctx.drawImage(s.canvas, -s.half, -s.half);
  } else {
    paintArcadePlanet(ctx, tier, radius, color);
  }
  ctx.restore();

  // 限界リング超過中の赤い点滅リング
  if (overLimit) {
    const blink = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * 16));
    ctx.save();
    ctx.strokeStyle = ARCADE_COLORS.danger;
    ctx.globalAlpha = blink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(x, y, radius + 4, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}

/** 虹の彗星を描く（Tier 2 相当の大きめサイズ＋長い虹の尾） */
export function drawRainbowComet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vx: number,
  vy: number,
  radius: number,
  timeSec: number,
): void {
  const r = Math.max(radius, 24);
  const speed = Math.hypot(vx, vy);
  const tailAngle = speed > 10 ? Math.atan2(-vy, -vx) : Math.atan2(y, x);
  const tailLen = Math.min(130, 56 + speed * 0.14);

  ctx.save();
  ctx.translate(x, y);

  // 長い虹のストリーク尾（7 色帯）
  ctx.save();
  ctx.rotate(tailAngle);
  for (let i = 0; i < RAINBOW_COLORS.length; i++) {
    const off = (i - 3) * (r * 0.24);
    const len = tailLen * (1 - Math.abs(i - 3) * 0.11);
    ctx.strokeStyle = RAINBOW_COLORS[i]!;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = Math.max(2.6, r * 0.19);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, off * 0.45);
    ctx.lineTo(len, off);
    ctx.stroke();
  }
  ctx.restore();

  // 濃い縁＋白熱核＋回転する虹リング
  ctx.globalAlpha = 1;
  ctx.fillStyle = ARCADE_COLORS.bg;
  ctx.beginPath();
  ctx.arc(0, 0, r + 3, 0, TAU);
  ctx.fill();

  const seg = RAINBOW_COLORS.length;
  for (let i = 0; i < seg; i++) {
    const a0 = timeSec * 4.5 + (i / seg) * TAU;
    const a1 = a0 + TAU / seg + 0.08;
    ctx.strokeStyle = RAINBOW_COLORS[i]!;
    ctx.lineWidth = r * 0.34;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, a0, a1);
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.48, 0, TAU);
  ctx.fill();

  ctx.restore();
}
