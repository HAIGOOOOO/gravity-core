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
  const spin = t * (open ? 2.9 : 0.95);
  const outer = radius * reach;
  // 降着円盤: 3 本の密な螺旋腕（STELLAR[1..4]）。内側ほど熱い色で速く回る
  const arms = 3;
  const perArm = open ? 18 : 12;
  for (let arm = 0; arm < arms; arm++) {
    const armOffset = (arm / arms) * TAU;
    for (let i = 0; i < perArm; i++) {
      const f = i / (perArm - 1);
      const r = radius * 1.06 + (outer - radius * 1.06) * f;
      const a = spin * (1.75 - f * 0.9) + armOffset + f * 3.8;
      alpha(ctx, (1 - f) * 0.88 + 0.12);
      ctx.fillStyle = STELLAR[Math.min(4, 1 + Math.floor((1 - f) * 4))]!;
      ctx.beginPath();
      dot(ctx, Math.cos(a) * r, Math.sin(a) * r, radius * (0.135 - f * 0.075));
      ctx.fill();
    }
  }

  // 開いている間は、外から事象の地平へ吸い込まれる螺旋流の点を重ねる
  if (open) {
    const streams = 9;
    for (let s = 0; s < streams; s++) {
      const p = (t * 1.85 + s * 0.37) % 1;
      const r = outer * 1.04 - (outer * 1.04 - radius * 1.02) * p;
      const a = (s / streams) * TAU + p * 2.4 + spin * 0.55;
      const fade = Math.sin(p * Math.PI);
      alpha(ctx, fade * 0.92);
      ctx.fillStyle = p > 0.6 ? STELLAR[4] : p > 0.3 ? STELLAR[3] : STELLAR[2];
      ctx.beginPath();
      dot(ctx, Math.cos(a) * r, Math.sin(a) * r, radius * (0.06 + (1 - p) * 0.06));
      ctx.fill();
    }
  }

  // 事象の地平: 真っ暗な円と、脈打つ熱い光子リングの点
  alpha(ctx, 1);
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();

  const rim = 24;
  const pulseSpeed = open ? 10 : 4;
  for (let i = 0; i < rim; i++) {
    const a = (i / rim) * TAU - spin * 1.55;
    const beat = 0.5 + 0.5 * Math.sin(t * pulseSpeed + i * 0.75);
    const hot = i % 4 === 0;
    alpha(ctx, hot ? 0.82 + beat * 0.18 : 0.65 + beat * 0.3);
    ctx.fillStyle = hot ? INK : i % 2 === 0 ? STELLAR[4] : STELLAR[3];
    ctx.beginPath();
    dot(ctx, Math.cos(a) * radius * 1.02, Math.sin(a) * radius * 1.02, radius * (hot ? 0.11 + beat * 0.035 : 0.075 + beat * 0.02));
    ctx.fill();
  }
  if (open) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    alpha(ctx, 0.32 + 0.18 * Math.sin(t * 9));
    ctx.fillStyle = STELLAR[4];
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU - spin * 1.55;
      dot(ctx, Math.cos(a) * radius * 1.03, Math.sin(a) * radius * 1.03, radius * 0.13);
    }
    ctx.fill();
    ctx.restore();
  }
}

function comet(ctx: CanvasRenderingContext2D, radius: number, t: number): void {
  alpha(ctx, 1);
  ctx.fillStyle = BACKGROUND;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.12, 0, TAU);
  ctx.fill();

  // 白熱する点の核
  ctx.fillStyle = INK;
  discDots(ctx, radius * 0.58, 2.8, 0.35, () => true);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  alpha(ctx, 0.45);
  ctx.fillStyle = STELLAR[4];
  ctx.beginPath();
  dot(ctx, 0, 0, radius * 0.34);
  ctx.fill();
  ctx.restore();

  // 内側の逆回転する高温コロナ（STELLAR[4] / STELLAR[7]）
  const innerCount = 14;
  for (let i = 0; i < innerCount; i++) {
    const a = (i / innerCount) * TAU - t * 2.1;
    alpha(ctx, 0.85);
    ctx.fillStyle = i % 2 === 0 ? STELLAR[4] : STELLAR[7];
    ctx.beginPath();
    dot(ctx, Math.cos(a) * radius * 0.76, Math.sin(a) * radius * 0.76, radius * 0.105);
    ctx.fill();
  }

  // 外側の順回転する虹コロナ（RAINBOW）
  const outerCount = 21;
  for (let i = 0; i < outerCount; i++) {
    const a = (i / outerCount) * TAU + t * 1.45;
    const twinkle = 1 + 0.14 * Math.sin(t * 7 + i * 1.1);
    alpha(ctx, 0.95);
    ctx.fillStyle = RAINBOW[Math.floor((i / outerCount) * RAINBOW.length)]!;
    ctx.beginPath();
    dot(ctx, Math.cos(a) * radius * 0.96, Math.sin(a) * radius * 0.96, radius * 0.13 * twinkle);
    ctx.fill();
  }
}

function pulsar(ctx: CanvasRenderingContext2D, radius: number, t: number, reach: number, left: number | undefined): void {
  const ignited = left !== undefined;
  // 導火線が短くなるほど急激にスピンアップする（脈の瞬間が近いのが一目で分かる）
  const urgency = ignited ? Math.max(0, Math.min(1, 1 - left)) : 0;
  const angle = t * (1.5 + urgency * 13 + urgency * urgency * 12);
  const outer = radius * reach;

  // 高コントラストな 2 本の灯台ビーム（芯の白点 + 青白の広がり）
  for (const side of [0, Math.PI]) {
    const a = angle + side;
    const perp = a + Math.PI / 2;
    const n = Math.max(5, Math.round((outer - radius) / (radius * 0.36)));
    for (let i = 0; i < n; i++) {
      const f = (i + 1) / n;
      const r = radius + (outer - radius) * f;
      const cx = Math.cos(a) * r;
      const cy = Math.sin(a) * r;
      alpha(ctx, (1 - f) * 0.88 + 0.12);
      ctx.fillStyle = f < 0.38 ? INK : f < 0.72 ? STELLAR[7] : STELLAR[8];
      ctx.beginPath();
      dot(ctx, cx, cy, radius * (0.17 - f * 0.085));
      ctx.fill();
      // 点火時はビームの縁に細い脇点を添えて灯台の輪郭を強める
      if (ignited && f < 0.65 && i % 2 === 0) {
        const offset = radius * (0.2 + f * 0.14);
        alpha(ctx, (1 - f) * 0.55);
        ctx.fillStyle = STELLAR[7];
        ctx.beginPath();
        dot(ctx, cx + Math.cos(perp) * offset, cy + Math.sin(perp) * offset, radius * 0.07);
        dot(ctx, cx - Math.cos(perp) * offset, cy - Math.sin(perp) * offset, radius * 0.07);
        ctx.fill();
      }
    }
  }

  // 点火中の予兆リング: 脈の直前に向けて締まりながら周回する点輪
  if (ignited) {
    const ringCount = 14;
    const ringR = radius * (1.26 + (1 - urgency) * 0.28);
    const orbit = -angle * 0.75;
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * TAU + orbit;
      alpha(ctx, 0.72 + urgency * 0.28);
      ctx.fillStyle = i % 2 === 0 ? INK : STELLAR[7];
      ctx.beginPath();
      dot(ctx, Math.cos(a) * ringR, Math.sin(a) * ringR, radius * (0.08 + urgency * 0.04));
      ctx.fill();
    }
  }

  alpha(ctx, 1);
  ctx.fillStyle = BACKGROUND;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.08, 0, TAU);
  ctx.fill();

  // 脈打つ青白い星（外殻 STELLAR[8]、中層 STELLAR[7]、白熱芯 INK）
  const beat = 0.5 + 0.5 * Math.sin(t * (5.5 + urgency * 24));
  ctx.fillStyle = STELLAR[8];
  discDots(ctx, radius, 3.25, 0.22, (_x, _y, d) => d > radius * 0.55);
  ctx.fillStyle = STELLAR[7];
  discDots(ctx, radius, 3.25, 0.25 + beat * 0.04, (_x, _y, d) => d > radius * 0.36 && d <= radius * 0.55);
  ctx.fillStyle = INK;
  discDots(ctx, radius, 3.25, 0.31 + beat * 0.09, (_x, _y, d) => d <= radius * 0.36);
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
