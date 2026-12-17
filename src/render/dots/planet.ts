// 天体を点の集まりで描く（宇宙の黒 × 丸い点の格子 × 恒星温度 9 段）。
// 1 体ずつ点を打つと重いので、Tier と画面上の大きさごとにスプライトを作って使い回す。
import type { Tier } from '../../contracts/game';
import { TIER_RADIUS } from '../../game/constants';
import { BACKGROUND, INK, STELLAR, TAU } from './palette';

/** 半径の中に点が何段入るか。小さい Tier でも直径に 7 点入り、大きい Tier ほど細かい */
export function planetSteps(tier: Tier): number {
  return Math.max(3.25, TIER_RADIUS[tier] / 12);
}

/** 階級（Tier 0〜8）ごとの内部ドット模様に該当するか判定する（色覚に頼らず識別可能にする） */
function isTierPattern(tier: Tier, x: number, y: number, r: number, size: number, pitch: number): boolean {
  const halfPitch = pitch * 0.5;
  switch (tier) {
    case 0:
      // コンパクトな芯＋中央の明るい十字（+）
      return r <= pitch * 1.5 && (Math.abs(x) < halfPitch || Math.abs(y) < halfPitch);
    case 1:
      // 中空コアリング（内側を暗く抜き、外縁リングだけを際立たせる）
      return false;
    case 2:
      // くっきりした斜め赤道の 1 本帯
      return Math.abs(x * 0.45 + y * 0.89) < pitch * 0.72;
    case 3:
      // 平行な 2 本の緯度帯（赤道の暗い隙間で分離）
      return Math.abs(Math.abs(y) - pitch * 1.15) < pitch * 0.45;
    case 4:
      // 同心二重リング（中央の点＋暗い堀を挟んだ中間リング）
      return r < halfPitch || Math.abs(r - size * 0.52) < pitch * 0.42;
    case 5:
      // くっきりした十字クロスヘア（+ 軸＋中央点）
      return Math.abs(x) < halfPitch || Math.abs(y) < halfPitch;
    case 6:
      // 斜めクロス星（×）
      return Math.abs(Math.abs(x) - Math.abs(y)) < halfPitch;
    case 7: {
      // 中心から縁へ伸びる 2 本腕の渦巻き（スパイラル）
      if (r < pitch * 0.8) return true;
      const diff = 2 * Math.atan2(y, x) - (r / size) * 4.6;
      const armAngle = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) * 0.5;
      return r * armAngle < pitch * 0.62;
    }
    case 8:
      // 放射 8 方向スターバースト＋同心内輪ハロー
      return (
        Math.abs(x) < halfPitch ||
        Math.abs(y) < halfPitch ||
        Math.abs(Math.abs(x) - Math.abs(y)) < halfPitch ||
        Math.abs(r - size * 0.48) < pitch * 0.52
      );
  }
}

/** 原点を中心に、半径 size の天体の点を打つ（ctx の座標系のまま） */
export function paintPlanetDots(ctx: CanvasRenderingContext2D, tier: Tier, size: number, color: string = STELLAR[tier]): void {
  const pitch = size / planetSteps(tier);
  const steps = Math.floor(size / pitch);

  // 濃い宇宙黒の分離ハローで、密集・接触した天体どうしの境界をくっきり分ける
  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  ctx.beginPath();
  ctx.arc(0, 0, size + pitch * 0.42, 0, TAU);
  ctx.fill();

  ctx.fillStyle = color;
  // 0: 外縁リング 1: 階級模様の明るい点 2: 光の当たる面 3: 影・縁内側の暗い堀
  const xs: [number[], number[], number[], number[]] = [[], [], [], []];
  const ys: [number[], number[], number[], number[]] = [[], [], [], []];
  const rimCut = size - pitch * 1.04;
  const moatCut = size - pitch * 1.9;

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
        // Tier 1 は中空コアを強調するため内側をすべて暗く抑える
        level = 3;
      } else if (tier === 0 && r <= pitch * 1.5) {
        // Tier 0 はコンパクトな芯の四隅も明るく保つ
        level = 2;
      } else if (tier === 3 && Math.abs(y) < pitch * 0.55) {
        // Tier 3 は 2 本帯の間の赤道ギャップを暗く保つ
        level = 3;
      } else if (r >= moatCut) {
        // 外縁リングのすぐ内側に暗い堀を作り、輪郭のエッジを際立たせる
        level = 3;
      } else {
        const facing = (-x - y * 0.56) / size;
        level = facing > 0.12 ? 2 : 3;
      }
      xs[level].push(x);
      ys[level].push(y);
    }
  }

  const alphas = [1, 0.96, 0.62, 0.2] as const;
  const radii = [pitch * 0.42, pitch * 0.36, pitch * 0.22, pitch * 0.16] as const;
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

  // Tier 8 は中心に白熱コアの点を置いて最高階級の輝きを示す
  if (tier === 8) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0, pitch * 0.44, 0, TAU);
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
  const pitch = devicePx / planetSteps(tier);
  const half = Math.ceil(devicePx + pitch * 0.5) + 2;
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
