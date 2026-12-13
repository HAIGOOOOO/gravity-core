// 天体を点の集まりで描く（担当 D の案 3「点の盤面」の c: 帯と縁が明るい）。
// 1 体ずつ点を打つと重いので、Tier と画面上の大きさごとに絵を作って使い回す。
import type { Tier } from '../../contracts/game';
import { TIER_RADIUS } from '../../game/constants';
import { BACKGROUND, STELLAR, TAU } from './palette';

/** 半径の中に点が何段入るか。小さい Tier でも直径に 7 点入り、大きい Tier ほど細かい */
export function planetSteps(tier: Tier): number {
  return Math.max(3.25, TIER_RADIUS[tier] / 12);
}

/** 原点を中心に、半径 size の天体の点を打つ（ctx の座標系のまま） */
export function paintPlanetDots(ctx: CanvasRenderingContext2D, tier: Tier, size: number, color: string = STELLAR[tier]): void {
  const pitch = size / planetSteps(tier);
  const steps = Math.floor(size / pitch);
  // 暗い縁取りで、重なった天体どうしを分ける
  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  ctx.beginPath();
  ctx.arc(0, 0, size + pitch * 0.3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = color;
  // 明るさ 4 段を、段ごとに 1 回の fill でまとめる
  const levels: [number, number][][] = [[], [], [], []];
  const radii: number[][] = [[], [], [], []];
  for (let row = -steps; row <= steps; row++) {
    for (let col = -steps; col <= steps; col++) {
      const x = col * pitch;
      const y = row * pitch;
      const r = Math.hypot(x, y);
      if (r > size) continue;
      const rim = r >= size - pitch * 1.04;
      const belt = Math.abs(x * 0.42 + y * 0.91) / size < 0.19;
      const facing = (-x - y * 0.56) / size;
      // 0: 縁と帯（いちばん明るく大きい） 1: 光の当たる側 2: 影 3: 小さい Tier の十字
      const level = rim || belt ? 0 : tier === 0 && (row === 0 || col === 0) ? 0 : facing > 0.14 ? 1 : 2;
      levels[level]!.push([x, y]);
      radii[level]!.push(pitch * (level === 0 ? 0.38 : 0.2));
    }
  }
  const alpha = [1, 0.8, 0.28];
  for (let level = 0; level < 3; level++) {
    const list = levels[level]!;
    if (!list.length) continue;
    ctx.globalAlpha = alpha[level]!;
    ctx.beginPath();
    list.forEach(([x, y], i) => {
      const rr = radii[level]![i]!;
      ctx.moveTo(x + rr, y);
      ctx.arc(x, y, rr, 0, TAU);
    });
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

type Sprite = { canvas: HTMLCanvasElement; half: number };
const sprites = new Map<string, Sprite>();
const SPRITE_LIMIT = 600;

function sprite(tier: Tier, devicePx: number, color: string): Sprite | null {
  if (typeof document === 'undefined') return null;
  const key = `${tier}:${devicePx}:${color}`;
  let s = sprites.get(key);
  if (s) return s;
  if (sprites.size > SPRITE_LIMIT) sprites.clear();
  const canvas = document.createElement('canvas');
  const half = devicePx + Math.ceil(devicePx / 6) + 2;
  canvas.width = canvas.height = half * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.translate(half, half);
  paintPlanetDots(ctx, tier, devicePx, color);
  s = { canvas, half };
  sprites.set(key, s);
  return s;
}

/** ctx の今の拡大率（論理 → 画面の画素） */
export function deviceScale(ctx: CanvasRenderingContext2D): number {
  const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  return m ? Math.hypot(m.a, m.b) || 1 : 1;
}

/** 天体を 1 体描く。angle で模様が回る（光の向きも少し回るが、ゆっくりなので目立たない） */
export function drawDotPlanet(
  ctx: CanvasRenderingContext2D,
  tier: Tier,
  x: number,
  y: number,
  radius: number,
  angle = 0,
  color: string = STELLAR[tier],
): void {
  if (radius <= 0.5) return;
  const scale = deviceScale(ctx);
  const px = Math.max(3, Math.round(radius * scale));
  const s = sprite(tier, px, color);
  ctx.save();
  ctx.translate(x, y);
  if (angle) ctx.rotate(angle);
  if (s) {
    const k = radius / px;
    ctx.scale(k, k);
    ctx.drawImage(s.canvas, -s.half, -s.half);
  } else {
    paintPlanetDots(ctx, tier, radius, color);
  }
  ctx.restore();
}
