import { VISUAL } from './appearance';
import { fade, floatOffset, lifeProgress, ringRadius, textAlpha, textScale } from './motion';
import type { EffectPool } from './pool';
import { DEFAULT_MONO_FONT, type EffectTheme } from './theme';

const WAKE_STEP_1 = 0.018;
const WAKE_STEP_2 = 0.036;
const WAKE_MIN_SPEED_SQ = 900;
const READOUT_BG = 'rgba(5, 6, 10, 0.78)';
const READOUT_HAIRLINE = 'rgba(236, 235, 230, 0.14)';
const INDICATOR_DOT_RADIUS = 2.6;
const ACCENT_LABEL_PATTERN = /[A-Z]/;

function drawDottedCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  dotRadius: number,
  count: number,
  phaseOffset: number,
): void {
  const step = VISUAL.turn / count;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const angle = phaseOffset + i * step;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    ctx.moveTo(px + dotRadius, py);
    ctx.arc(px, py, dotRadius, 0, VISUAL.turn);
  }
  ctx.fill();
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

/**
 * 本番用の丸い点・加算合成の演出レイヤー。
 * 線や四角は描かず、すべて丸い点（arc）で衝撃波のドット輪と発光ドット粒子を描く。
 */
export function drawDotJuice(ctx: CanvasRenderingContext2D, pool: EffectPool, theme: EffectTheme): void {
  ctx.globalCompositeOperation = 'lighter';

  // 1. 衝撃波リング: 実線ではなく、円周上に並んだ丸い発光ドットの輪
  for (const ring of pool.rings) {
    if (!ring.active) continue;
    const p = lifeProgress(ring.age, ring.lifetime);
    const opacity = fade(ring.age, ring.lifetime);
    if (opacity <= 0.005) continue;
    const radius = ring.stationary
      ? ring.endRadius
      : ringRadius(ring.startRadius, ring.endRadius, p);
    if (radius <= 0.5) continue;

    const spacing = Math.max(10, ring.width * 2.1);
    const count = Math.max(12, Math.min(72, Math.round((VISUAL.turn * radius) / spacing)));
    const dotRadius = Math.max(1.4, ring.width * 0.42 * (1 - p * 0.35));
    const phase = ring.stationary ? 0 : p * 0.35;

    // 外側の柔らかい加算ブルーム
    ctx.fillStyle = ring.color;
    ctx.globalAlpha = opacity * 0.3;
    drawDottedCircle(ctx, ring.x, ring.y, radius, dotRadius * 2.15, count, phase);

    // 本体ドット
    ctx.globalAlpha = opacity * 0.88;
    drawDottedCircle(ctx, ring.x, ring.y, radius, dotRadius, count, phase);

    // 白熱コア
    ctx.fillStyle = theme.text;
    ctx.globalAlpha = opacity * 0.65;
    drawDottedCircle(ctx, ring.x, ring.y, radius, Math.max(0.8, dotRadius * 0.46), count, phase);

    // 大きな衝撃波には内側の補助ドット輪を重ねて厚みを出す
    if (ring.width >= 6 && radius > 24) {
      const innerRadius = radius * 0.86;
      const innerCount = Math.max(10, Math.round(count * 0.75));
      const innerDot = Math.max(1.1, dotRadius * 0.58);
      ctx.fillStyle = ring.color;
      ctx.globalAlpha = opacity * 0.45;
      drawDottedCircle(ctx, ring.x, ring.y, innerRadius, innerDot, innerCount, phase + VISUAL.turn / (innerCount * 2));
    }
  }

  // 2. 粒子: 丸い発光ドット＋白熱コア＋速度の後ろに淡く尾を引くマイクロドット
  for (const particle of pool.particles) {
    if (!particle.active) continue;
    const opacity = fade(particle.age, particle.lifetime);
    if (opacity <= 0.005) continue;
    const p = lifeProgress(particle.age, particle.lifetime);
    const r = Math.max(1.2, particle.size * 0.55 * (1 - p * 0.35));

    // 速度が十分な粒子だけ、進行方向の後ろに 1〜2 粒のマイクロドット尾を描く
    const speedSq = particle.vx * particle.vx + particle.vy * particle.vy;
    if (speedSq > WAKE_MIN_SPEED_SQ) {
      ctx.fillStyle = particle.color;
      ctx.globalAlpha = opacity * 0.45;
      ctx.beginPath();
      ctx.arc(particle.x - particle.vx * WAKE_STEP_1, particle.y - particle.vy * WAKE_STEP_1, r * 0.68, 0, VISUAL.turn);
      ctx.fill();

      ctx.globalAlpha = opacity * 0.22;
      ctx.beginPath();
      ctx.arc(particle.x - particle.vx * WAKE_STEP_2, particle.y - particle.vy * WAKE_STEP_2, r * 0.42, 0, VISUAL.turn);
      ctx.fill();
    }

    // 柔らかい外光ハロー
    ctx.fillStyle = particle.color;
    ctx.globalAlpha = opacity * 0.28;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, r * 2.2, 0, VISUAL.turn);
    ctx.fill();

    // メイン発光ドット
    ctx.globalAlpha = opacity * 0.92;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, r, 0, VISUAL.turn);
    ctx.fill();

    // 白熱センタードット
    ctx.fillStyle = theme.text;
    ctx.globalAlpha = opacity * 0.85;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, Math.max(0.9, r * 0.46), 0, VISUAL.turn);
    ctx.fill();
  }

  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

export function drawPool(ctx: CanvasRenderingContext2D, pool: EffectPool, theme: EffectTheme): void {
  ctx.lineCap = 'round';
  for (const ring of pool.rings) {
    if (!ring.active) continue;
    const opacity = fade(ring.age, ring.lifetime);
    const radius = ring.stationary ? ring.endRadius
      : ringRadius(ring.startRadius, ring.endRadius, lifeProgress(ring.age, ring.lifetime));
    ctx.strokeStyle = ring.color;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, radius, 0, VISUAL.turn);
    ctx.lineWidth = ring.width * 3;
    ctx.globalAlpha = opacity * 0.15;
    ctx.stroke();
    ctx.lineWidth = ring.width;
    ctx.globalAlpha = opacity;
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const particle of pool.particles) {
    if (!particle.active) continue;
    ctx.globalAlpha = fade(particle.age, particle.lifetime);
    ctx.strokeStyle = particle.color;
    ctx.lineWidth = particle.size;
    ctx.beginPath();
    ctx.moveTo(particle.x - particle.vx * VISUAL.tailSeconds, particle.y - particle.vy * VISUAL.tailSeconds);
    ctx.lineTo(particle.x, particle.y);
    ctx.stroke();
    ctx.fillStyle = theme.text;
    ctx.fillRect(particle.x - 1, particle.y - 1, 2, 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  drawTexts(ctx, pool, theme);
}

/** 盤面のイベント表記を観測計器風の等幅リードアウトとして描く */
export function drawTexts(ctx: CanvasRenderingContext2D, pool: EffectPool, theme: EffectTheme): void {
  const monoFont = theme.monoFont ?? DEFAULT_MONO_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const text of pool.texts) {
    if (!text.active) continue;
    const alpha = textAlpha(text.age, text.lifetime);
    if (alpha <= 0.005) continue;

    const fontSize = Math.round(text.size * textScale(text.age));
    ctx.font = `600 ${fontSize}px ${monoFont}`;
    const y = text.y + floatOffset(text.age);
    const measured = ctx.measureText(text.text).width;
    const isAccent = ACCENT_LABEL_PATTERN.test(text.text);
    const dotGap = isAccent ? 10 : 0;
    const padX = isAccent ? 20 : 12;
    const padY = Math.max(5, Math.round(fontSize * 0.22));
    const pillWidth = measured + padX * 2 + dotGap * 2;
    const pillHeight = fontSize + padY * 2;
    const left = text.x - pillWidth / 2;
    const top = y - pillHeight / 2;

    // 低プロファイルな半透明の宇宙背景ピル
    ctx.globalAlpha = alpha;
    ctx.fillStyle = READOUT_BG;
    tracePillPath(ctx, left, top, pillWidth, pillHeight);
    ctx.fill();

    // 1px の水平ヘアラインで計器フレームの輪郭を整える
    const lineInset = Math.min(pillHeight / 2, pillWidth * 0.25);
    ctx.beginPath();
    ctx.moveTo(left + lineInset, top + pillHeight - 0.5);
    ctx.lineTo(left + pillWidth - lineInset, top + pillHeight - 0.5);
    ctx.lineWidth = 1;
    if (isAccent) {
      ctx.strokeStyle = text.color;
      ctx.globalAlpha = alpha * 0.32;
    } else {
      ctx.strokeStyle = READOUT_HAIRLINE;
      ctx.globalAlpha = alpha;
    }
    ctx.stroke();

    // 連鎖・超新星・冷却・コアパルスには左右のドットインジケータを添える
    if (isAccent) {
      const dotOffsetX = measured / 2 + dotGap;
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = text.color;
      ctx.beginPath();
      ctx.arc(text.x - dotOffsetX, y, INDICATOR_DOT_RADIUS, 0, VISUAL.turn);
      ctx.moveTo(text.x + dotOffsetX + INDICATOR_DOT_RADIUS, y);
      ctx.arc(text.x + dotOffsetX, y, INDICATOR_DOT_RADIUS, 0, VISUAL.turn);
      ctx.fill();
    }

    ctx.globalAlpha = alpha;
    ctx.fillStyle = text.color;
    ctx.fillText(text.text, text.x, y);
  }

  ctx.globalAlpha = 1;
}
