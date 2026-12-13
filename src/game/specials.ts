// 特殊天体（ブラックホール・虹の彗星・パルサー）の抽選と、働く力。
// 状態は持たない。simulation.ts が天体と時間を持ち、ここの関数を呼ぶ。

import type { SpecialKind } from '../contracts/game';
import {
  BLACK_HOLE_ACCEL,
  BLACK_HOLE_EDGE_FACTOR,
  BLACK_HOLE_RANGE,
  DT,
  GRAVITY,
  PULSAR_PULL_ACCEL,
  PULSAR_PULL_RANGE,
  PULSAR_SQUEEZE_GRAVITY,
  SPECIAL_CHANCE,
  SPECIAL_FIRST_DRAW,
  SPECIAL_MIN_GAP,
  SPECIAL_PULSAR_HOT_FACTOR,
  SPECIAL_PULSAR_HOT_HEAT,
  SPECIAL_WEIGHTS,
} from './constants';
import type { Rng } from './rng';

export type SpecialDraw = Readonly<{
  /** それまでに撃った数 */
  launches: number;
  /** 前の特殊天体の後に足した普通の天体の数 */
  sinceSpecial: number;
  /** 大きい連鎖のごほうびが待っている */
  reward: boolean;
  heat: number;
}>;

/**
 * 待ち行列の最後に足す物を特殊天体にするか決める。しないなら null。
 * 乱数は、出せる時だけ引く（出せない間は、普通の天体の抽選の並びが今までと変わらない）。
 */
export function rollSpecial(rng: Rng, draw: SpecialDraw): SpecialKind | null {
  if (draw.launches < SPECIAL_FIRST_DRAW || draw.sinceSpecial < SPECIAL_MIN_GAP) return null;
  const roll = rng();
  if (!draw.reward && roll >= SPECIAL_CHANCE) return null;
  return pickSpecialKind(rng(), draw.heat);
}

/** 0〜1 の値から種類を選ぶ。熱い時はパルサーが出やすい（熱を下げる手段を渡すため） */
export function pickSpecialKind(x: number, heat: number): SpecialKind {
  const pulsar = SPECIAL_WEIGHTS.pulsar * (heat >= SPECIAL_PULSAR_HOT_HEAT ? SPECIAL_PULSAR_HOT_FACTOR : 1);
  const total = SPECIAL_WEIGHTS.blackHole + SPECIAL_WEIGHTS.comet + pulsar;
  let v = x * total;
  if (v < SPECIAL_WEIGHTS.blackHole) return 'blackHole';
  v -= SPECIAL_WEIGHTS.blackHole;
  if (v < SPECIAL_WEIGHTS.comet) return 'comet';
  return 'pulsar';
}

type Moving = { x: number; y: number; vx: number; vy: number };

/** 開いたブラックホール (hx, hy) へ吸い寄せる。中心に近いほど強い */
export function pullToBlackHole(b: Moving, hx: number, hy: number): void {
  const dx = hx - b.x;
  const dy = hy - b.y;
  const d = Math.hypot(dx, dy);
  if (d >= BLACK_HOLE_RANGE || d < 1e-6) return;
  const near = 1 - d / BLACK_HOLE_RANGE;
  const accel = BLACK_HOLE_ACCEL * (BLACK_HOLE_EDGE_FACTOR + (1 - BLACK_HOLE_EDGE_FACTOR) * near);
  b.vx += (dx / d) * accel * DT;
  b.vy += (dy / d) * accel * DT;
}

/** パルサーの脈で締まっている間に足す、核への重力（普段の重力に上乗せする分） */
export function squeezeTowardCore(b: Moving): void {
  const r = Math.hypot(b.x, b.y);
  if (r < 1e-6) return;
  const extra = GRAVITY * (PULSAR_SQUEEZE_GRAVITY - 1);
  b.vx -= (extra * b.x * DT) / r;
  b.vy -= (extra * b.y * DT) / r;
}

type Pullable = Moving & { radius: number; tier: number };

/** 締まっている間、同じ Tier どうしを隙間 PULSAR_PULL_RANGE まで引き合わせる（合体を起こす） */
export function pullSameTier(a: Pullable, b: Pullable): void {
  if (a.tier !== b.tier) return;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6 || d - a.radius - b.radius > PULSAR_PULL_RANGE) return;
  const ux = dx / d;
  const uy = dy / d;
  const dv = PULSAR_PULL_ACCEL * DT;
  a.vx += ux * dv;
  a.vy += uy * dv;
  b.vx -= ux * dv;
  b.vy -= uy * dv;
}
