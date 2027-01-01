import type { CodexArt } from './codex';
import { drawBody } from '../render/bodies';
import { drawSpecialBody } from '../render/special-art';

const SIZE = 72, RADIUS = 20;
/** 図鑑と同じ点の描画を静止画で使う。実際の天体の写真ではない。 */
export function unlockArt(art: CodexArt): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.className = 'unlocks-art';
  canvas.width = SIZE * 2; canvas.height = SIZE * 2; canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(2, 2);
    if ('tier' in art) drawBody(ctx, art.tier, SIZE / 2, SIZE / 2, RADIUS);
    else drawSpecialBody(ctx, art.special, SIZE / 2, SIZE / 2, RADIUS);
  }
  return canvas;
}
