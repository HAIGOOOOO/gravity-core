import { CHAIN_MULT_MAX, CHAIN_STEP, TIER_RADIUS } from '../game/constants';
import { juiceEnvelope, type JuiceBurst } from './juice-model';

const MONO_FONT = 'ui-monospace, "Cascadia Mono", "Consolas", monospace';
const READOUT_BG = 'rgba(5, 6, 10, 0.78)';
const READOUT_HAIRLINE = 'rgba(236, 235, 230, 0.14)';
const INDICATOR_DOT_RADIUS = 2.6;
const FULL_TURN = Math.PI * 2;

export function juiceLabelPosition(burst: JuiceBurst) {
  const crest = burst.chain >= 2 || burst.supernova;
  const peak = burst.chain >= 5 || burst.supernova;
  return {
    x: crest ? (peak ? -190 : -250) : burst.x + TIER_RADIUS[burst.tier] + 20,
    y: crest ? (peak ? 350 : 365) : burst.y + TIER_RADIUS[burst.tier] + 38,
    crest,
    peak,
  };
}

/** 両端を半円で結ぶピル形状のパスを構築する */
function tracePillPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
): void {
  const radius = Math.min(height / 2, width / 2);
  const right = left + width;
  const centerY = top + height / 2;
  ctx.beginPath();
  ctx.arc(left + radius, centerY, radius, Math.PI * 0.5, Math.PI * 1.5);
  ctx.lineTo(right - radius, top);
  ctx.arc(right - radius, centerY, radius, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();
}

/** 観測計器風の等幅リードアウトピルを描く */
function drawReadoutPill(
  ctx: CanvasRenderingContext2D,
  leftAnchorX: number,
  centerY: number,
  label: string,
  fontSize: number,
  color: string,
  withDots: boolean,
  alpha: number,
): void {
  ctx.font = `600 ${fontSize}px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const measured = ctx.measureText(label).width;
  const dotGap = withDots ? 10 : 0;
  const padX = withDots ? 20 : 12;
  const padY = Math.max(5, Math.round(fontSize * 0.22));
  const pillWidth = measured + padX * 2 + dotGap * 2;
  const pillHeight = fontSize + padY * 2;
  const left = leftAnchorX - padX;
  const top = centerY - pillHeight / 2;
  const centerX = left + pillWidth / 2;

  ctx.globalAlpha = alpha;
  ctx.fillStyle = READOUT_BG;
  tracePillPath(ctx, left, top, pillWidth, pillHeight);
  ctx.fill();

  const lineInset = Math.min(pillHeight / 2, pillWidth * 0.25);
  ctx.beginPath();
  ctx.moveTo(left + lineInset, top + pillHeight - 0.5);
  ctx.lineTo(left + pillWidth - lineInset, top + pillHeight - 0.5);
  ctx.lineWidth = 1;
  if (withDots) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha * 0.32;
  } else {
    ctx.strokeStyle = READOUT_HAIRLINE;
    ctx.globalAlpha = alpha;
  }
  ctx.stroke();

  if (withDots) {
    const dotOffsetX = measured / 2 + dotGap;
    ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(centerX - dotOffsetX, centerY, INDICATOR_DOT_RADIUS, 0, FULL_TURN);
    ctx.moveTo(centerX + dotOffsetX + INDICATOR_DOT_RADIUS, centerY);
    ctx.arc(centerX + dotOffsetX, centerY, INDICATOR_DOT_RADIUS, 0, FULL_TURN);
    ctx.fill();
  }

  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillText(label, centerX, centerY);
}

/** 得点と連鎖数を観測計器風の等幅リードアウトとして描く */
export function drawJuiceLabels(
  ctx: CanvasRenderingContext2D,
  burst: JuiceBurst,
  age: number,
  reduced: boolean,
): void {
  const time = reduced ? 0.28 : age / (burst.direction === 'echo' ? 1.6 : burst.direction === 'jet' ? 0.82 : 1);
  const opacity = juiceEnvelope(time, 0.18, 0.25, 1.4) * (reduced ? Math.max(0, 1 - age / 0.9) : 1);
  if (opacity <= 0) return;

  const { x, y, crest: hasCrest, peak } = juiceLabelPosition(burst);
  ctx.save();
  const alpha = ctx.globalAlpha * opacity;

  const score = `+${burst.score.toLocaleString('en-US')}`;
  drawReadoutPill(ctx, x, y, score, 30, '#fff2d8', false, alpha);

  const multiplier = `×${Math.min(CHAIN_MULT_MAX, 1 + CHAIN_STEP * (burst.chain - 1)).toFixed(1)}`;
  drawReadoutPill(ctx, x, y + 38, multiplier, 20, '#f5ab42', false, alpha * 0.92);

  if (hasCrest) {
    const badgeLabel = burst.supernova ? 'SUPERNOVA' : `×${burst.chain} CHAIN`;
    const badgeColor = burst.supernova ? '#fff2d8' : '#f5ab42';
    const badgeSize = burst.supernova ? (peak ? 38 : 34) : (peak ? 34 : 30);
    drawReadoutPill(ctx, x, y - (peak ? 50 : 44), badgeLabel, badgeSize, badgeColor, true, alpha);
  }

  ctx.restore();
}
