import type { SpecialKind, Tier } from '../contracts/game';
import { TIER_NAMES } from '../game/constants';
import { drawBody } from '../render/bodies';
import { drawSpecialBody } from '../render/special-art';
import { SPECIAL_NAMES } from './strings';

const ICON_PIXELS = 128;
const ICON_RADIUS = 42;
export function bodyIcon(tier: Tier, kind?: SpecialKind | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_PIXELS;
  canvas.className = 'body-icon';
  paintBodyIcon(canvas, tier, kind);
  return canvas;
}

export function paintBodyIcon(canvas: HTMLCanvasElement, tier: Tier, kind?: SpecialKind | null): void {
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', kind ? SPECIAL_NAMES[kind] : TIER_NAMES[tier]);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, ICON_PIXELS, ICON_PIXELS);
  if (kind) drawSpecialBody(ctx, kind, ICON_PIXELS / 2, ICON_PIXELS / 2, ICON_RADIUS, 0);
  else drawBody(ctx, tier, ICON_PIXELS / 2, ICON_PIXELS / 2, ICON_RADIUS, { seed: tier });
}
