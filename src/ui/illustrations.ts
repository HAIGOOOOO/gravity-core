import type { SpecialKind } from '../contracts/game';
import { drawBody } from '../render/bodies';
import { BACKGROUND, INK, STELLAR, TAU } from '../render/dots/palette';
import { drawSpecialBody } from '../render/special-art';

const ART_WIDTH = 240;
const ART_HEIGHT = 120;
const GRID_STEP = 8;
const GRID_COLOR = 'rgba(200, 210, 235, 0.08)';
const RING_COLOR = 'rgba(200, 210, 235, 0.34)';
const SPECIAL_RING_COLOR = 'rgba(200, 210, 235, 0.48)';

function drawBackdrop(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);
  ctx.fillStyle = GRID_COLOR;
  ctx.beginPath();
  for (let y = GRID_STEP / 2; y < ART_HEIGHT; y += GRID_STEP) {
    for (let x = GRID_STEP / 2; x < ART_WIDTH; x += GRID_STEP) {
      ctx.moveTo(x + 0.9, y);
      ctx.arc(x, y, 0.9, 0, TAU);
    }
  }
  ctx.fill();
}

function drawDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawDottedRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  count: number,
  dotRadius: number,
  color: string,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU - Math.PI / 2;
    const x = cx + Math.cos(a) * radius;
    const y = cy + Math.sin(a) * radius;
    ctx.moveTo(x + dotRadius, y);
    ctx.arc(x, y, dotRadius, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

function drawCore(ctx: CanvasRenderingContext2D, cx: number, cy: number, hot = false): void {
  const outerColor = hot ? STELLAR[0] : STELLAR[2];
  const midColor = hot ? STELLAR[1] : STELLAR[3];
  const centerColor = hot ? STELLAR[4] : INK;
  drawDottedRing(ctx, cx, cy, 9, 12, 1.35, outerColor, 0.85);
  drawDottedRing(ctx, cx, cy, 4.8, 6, 1.45, midColor, 0.95);
  drawDot(ctx, cx, cy, 2.2, centerColor, 1);
}

export function illustration(step: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ART_WIDTH;
  canvas.height = ART_HEIGHT;
  canvas.className = 'howto-art';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  drawBackdrop(ctx);

  if (step === 3) {
    const kinds: SpecialKind[] = ['blackHole', 'comet', 'pulsar'];
    kinds.forEach((kind, i) => {
      const x = 48 + i * 72;
      drawSpecialBody(ctx, kind, x, 60, 18, 0.4, { reach: 1.25 });
      drawDottedRing(ctx, x, 60, 29, 32, 0.95, SPECIAL_RING_COLOR, 1);
    });
    return canvas;
  }

  const cx = 120;
  const cy = 60;
  const ringRadius = 49;

  if (step === 0) {
    drawDottedRing(ctx, cx, cy, ringRadius, 44, 1.1, RING_COLOR, 1);
    drawCore(ctx, cx, cy);
    drawBody(ctx, 0, cx, 14, 7.5, { seed: 0 });

    // 上から核へ向かう点の軌跡
    const trailSteps = 5;
    for (let i = 0; i < trailSteps; i++) {
      const t = i / (trailSteps - 1);
      const y = 25 + t * 18;
      const color = t > 0.6 ? STELLAR[4] : STELLAR[3];
      drawDot(ctx, cx, y, 1.2 + t * 0.7, color, 0.45 + t * 0.5);
    }
    // 進行方向を示す先端の点列
    drawDot(ctx, cx - 4, 39, 1.3, STELLAR[4], 0.85);
    drawDot(ctx, cx + 4, 39, 1.3, STELLAR[4], 0.85);
    drawDot(ctx, cx - 7.5, 35.5, 1.0, STELLAR[3], 0.55);
    drawDot(ctx, cx + 7.5, 35.5, 1.0, STELLAR[3], 0.55);
  } else if (step === 1) {
    drawDottedRing(ctx, cx, cy, ringRadius, 44, 1.0, RING_COLOR, 0.55);
    drawCore(ctx, cx, cy);
    drawBody(ctx, 0, 42, 56, 8, { seed: 1 });
    drawBody(ctx, 0, 60, 56, 8, { seed: 2 });
    drawBody(ctx, 1, 188, 56, 13.5, { seed: 3 });

    // 合体から進化先へ弧を描く点の軌道
    const p0x = 72;
    const p0y = 48;
    const p1x = 122;
    const p1y = 10;
    const p2x = 166;
    const p2y = 44;
    const arcDots = 13;
    for (let i = 0; i < arcDots; i++) {
      const t = i / (arcDots - 1);
      const u = 1 - t;
      const x = u * u * p0x + 2 * u * t * p1x + t * t * p2x;
      const y = u * u * p0y + 2 * u * t * p1y + t * t * p2y;
      const color = t < 0.35 ? STELLAR[0] : t < 0.7 ? STELLAR[1] : STELLAR[2];
      drawDot(ctx, x, y, 1.15 + t * 0.85, color, 0.4 + t * 0.58);
    }
    // 弧の終端を示す点
    drawDot(ctx, 160.5, 44.5, 1.35, STELLAR[2], 0.9);
    drawDot(ctx, 164.5, 38.5, 1.35, STELLAR[2], 0.9);
  } else {
    drawCore(ctx, cx, cy, true);
    for (let i = 0; i < 6; i++) {
      drawBody(ctx, 2, cx + Math.cos(i * 1.1) * 27, cy + Math.sin(i * 1.1) * 27, 13.5, { seed: i + 10 });
    }
    drawBody(ctx, 3, cx, 14, 16, { seed: 20 });

    // 限界リング: 超過箇所のみ #ff5a3c で強く点灯
    const ringDots = 48;
    for (let i = 0; i < ringDots; i++) {
      const a = (i / ringDots) * TAU - Math.PI;
      const x = cx + Math.cos(a) * ringRadius;
      const y = cy + Math.sin(a) * ringRadius;
      const isHotArc = a >= -2.2 && a <= -0.94;
      if (isHotArc) {
        drawDot(ctx, x, y, 4.0, STELLAR[0], 0.28);
        drawDot(ctx, x, y, 2.2, STELLAR[0], 1);
      } else {
        drawDot(ctx, x, y, 1.1, RING_COLOR, 1);
      }
    }
  }

  return canvas;
}
