// 天体の描き方は 1 つだけ（盤面・待ち行列・演出・音の見本が全部ここを通る）。
// 2026-12-05: 仮の丸をやめ、点の天体（src/render/dots/planet.ts）にした。
// 関数名と引数は変えないこと（担当 C・D もこの関数で天体を描く）。

import type { DrawBodyOptions } from '../contracts/app';
import type { Tier } from '../contracts/game';
import { drawDotPlanet } from './dots/planet';

/** 天体ごとの模様の向き。seed が同じなら同じ向きで、ゆっくり回る */
export function bodyAngle(seed: number, timeSeconds: number): number {
  return Math.sin(seed * 1.9) * 1.4 + timeSeconds * 0.17;
}

/**
 * 天体を 1 個描く。座標と半径は、呼び出し側の ctx の座標系のまま使う
 * （盤面では論理座標、HUD の「次の天体」では CSS px）。
 */
export function drawBody(
  ctx: CanvasRenderingContext2D,
  tier: Tier,
  x: number,
  y: number,
  radius: number,
  options: DrawBodyOptions = {},
): void {
  ctx.save();
  ctx.globalAlpha *= options.alpha ?? 1;
  drawDotPlanet(ctx, tier, x, y, radius, bodyAngle(options.seed ?? tier, options.timeSeconds ?? 0));
  ctx.restore();
}
