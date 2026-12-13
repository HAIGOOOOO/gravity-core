// 特殊天体の絵（盤面と待ち行列の両方で使う）。普通の天体と同じく、点だけで描く。
// 普通の天体と一目で分かるよう、3 種とも「天体の外に動く物」を持つ（渦・虹の輪・光の筋）。
import type { SpecialKind } from '../contracts/game';
import { BACKGROUND, INK, RAINBOW, STELLAR, TAU } from './dots/palette';

export type SpecialArtOptions = {
  /** 天体の外の飾り（渦・光の筋）が半径の何倍まで伸びるか。待ち行列の小さな枠では 1.5 */
  reach?: number;
  /** 0〜1。ブラックホールの開いている残り / パルサーの導火線の残り。付かなければ待機中 */
  left?: number;
};

/** 呼び出し側の薄さ（照準の幽霊など）。中の濃さはこれに掛ける */
let base = 1;
function alpha(ctx: CanvasRenderingContext2D, v: number): void {
  ctx.globalAlpha = base * v;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, TAU);
}

/** 円盤の中を点で埋める（色は呼び出し側で決める） */
function discDots(ctx: CanvasRenderingContext2D, radius: number, steps: number, r: number, filter: (x: number, y: number, d: number) => boolean): void {
  const pitch = radius / steps;
  const n = Math.floor(steps);
  ctx.beginPath();
  for (let row = -n; row <= n; row++) {
    for (let col = -n; col <= n; col++) {
      const x = col * pitch;
      const y = row * pitch;
      const d = Math.hypot(x, y);
      if (d <= radius && filter(x, y, d)) dot(ctx, x, y, pitch * r);
    }
  }
  ctx.fill();
}

function blackHole(ctx: CanvasRenderingContext2D, radius: number, t: number, reach: number, left: number | undefined): void {
  const open = left !== undefined;
  const spin = t * (open ? 2.6 : 0.9);
  // 降着円盤: 2 本の腕の渦。内側ほど熱い色で速い
  const outer = radius * reach;
  const arms = 2;
  const perArm = open ? 15 : 10;
  for (let arm = 0; arm < arms; arm++) {
    for (let i = 0; i < perArm; i++) {
      const f = i / (perArm - 1);
      const r = radius * 1.08 + (outer - radius * 1.08) * f;
      const a = spin * (1.6 - f) + arm * Math.PI + f * 3.4;
      alpha(ctx, (1 - f) * 0.9 + 0.1);
      ctx.fillStyle = STELLAR[Math.min(4, 1 + Math.floor((1 - f) * 4))]!;
      ctx.beginPath();
      dot(ctx, Math.cos(a) * r, Math.sin(a) * r, radius * (0.13 - f * 0.07));
      ctx.fill();
    }
  }
  // 事象の地平: 真っ暗な円と、縁に並ぶ熱い点
  alpha(ctx, 1);
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();
  const rim = 18;
  ctx.fillStyle = STELLAR[3];
  ctx.beginPath();
  for (let i = 0; i < rim; i++) {
    const a = (i / rim) * TAU - spin * 1.4;
    dot(ctx, Math.cos(a) * radius, Math.sin(a) * radius, radius * (i % 3 === 0 ? 0.11 : 0.07));
  }
  ctx.fill();
}

function comet(ctx: CanvasRenderingContext2D, radius: number, t: number): void {
  alpha(ctx, 1);
  ctx.fillStyle = BACKGROUND;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.1, 0, TAU);
  ctx.fill();
  // 白い芯
  ctx.fillStyle = INK;
  discDots(ctx, radius * 0.62, 2.6, 0.34, () => true);
  // 外の虹の輪。色が回る
  const n = 21;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + t * 1.2;
    ctx.fillStyle = RAINBOW[Math.floor((i / n) * RAINBOW.length)]!;
    ctx.beginPath();
    dot(ctx, Math.cos(a) * radius * 0.9, Math.sin(a) * radius * 0.9, radius * 0.13);
    ctx.fill();
  }
}

function pulsar(ctx: CanvasRenderingContext2D, radius: number, t: number, reach: number, left: number | undefined): void {
  // 導火線が短くなるほど速く回る（脈が近いのが見て分かる）
  const urgency = left === undefined ? 0 : 1 - left;
  const angle = t * (1.4 + urgency * 9);
  const outer = radius * reach;
  // 2 本の光の筋（灯台）
  for (const side of [0, Math.PI]) {
    const a = angle + side;
    const n = Math.max(4, Math.round((outer - radius) / (radius * 0.42)));
    for (let i = 0; i < n; i++) {
      const f = (i + 1) / n;
      const r = radius + (outer - radius) * f;
      alpha(ctx, (1 - f) * 0.85 + 0.15);
      ctx.fillStyle = f < 0.4 ? INK : STELLAR[7];
      ctx.beginPath();
      dot(ctx, Math.cos(a) * r, Math.sin(a) * r, radius * (0.16 - f * 0.08));
      ctx.fill();
    }
  }
  alpha(ctx, 1);
  ctx.fillStyle = BACKGROUND;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.08, 0, TAU);
  ctx.fill();
  // 青白い星。芯が明るく、縁は鼓動に合わせて大きくなる
  const beat = 0.5 + 0.5 * Math.sin(t * (5 + urgency * 20));
  ctx.fillStyle = STELLAR[8];
  discDots(ctx, radius, 3.25, 0.22, (_x, _y, d) => d > radius * 0.5);
  ctx.fillStyle = INK;
  discDots(ctx, radius, 3.25, 0.3 + beat * 0.08, (_x, _y, d) => d <= radius * 0.5);
}

/** 特殊天体を 1 個描く。座標と半径は、呼び出し側の ctx の座標系のまま */
export function drawSpecialBody(
  ctx: CanvasRenderingContext2D,
  kind: SpecialKind,
  x: number,
  y: number,
  radius: number,
  timeSeconds = 0,
  options: SpecialArtOptions = {},
): void {
  const reach = options.reach ?? 1.5;
  base = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'blackHole') blackHole(ctx, radius, timeSeconds, reach, options.left);
  else if (kind === 'comet') comet(ctx, radius, timeSeconds);
  else pulsar(ctx, radius, timeSeconds, reach, options.left);
  ctx.restore();
}
