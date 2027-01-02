// 3 分の流れ: いつ・どんな大群とボスが来るか。種だけで決まり、遊ぶたびに少しずつ違う。

import type { Tier } from '../types';
import { createRng, type Rng } from './rng';
import {
  BOSS_TIME_JITTER,
  BOSS_TIMES,
  CORE_RADIUS,
  PACKING,
  SWARM_TIME_JITTER,
  SWARM_TIMES,
  type Curve,
} from './tuning';

/** ring = ぐるり全部 / arc = 一方向からなだれ込む / spiral = 回りながら降る / twins = 同じ星が 2 個ずつ並んで降る（はじけやすい） */
export type SwarmPattern = 'ring' | 'arc' | 'spiral' | 'twins';

export interface SwarmPlan {
  /** 降り始める秒 */
  at: number;
  pattern: SwarmPattern;
  angle: number;
  spin: 1 | -1;
}

export interface BossPlan {
  /** 予告が始まる秒 */
  at: number;
  angle: number;
  /** 回り込む向き */
  drift: 1 | -1;
}

const PATTERNS: readonly SwarmPattern[] = ['ring', 'arc', 'spiral', 'twins'];
const TWO_PI = Math.PI * 2;

export function buildSchedule(seed: number): { swarms: SwarmPlan[]; bosses: BossPlan[] } {
  const rng = createRng((seed ^ 0x5bd1e995) >>> 0);
  const order = [...PATTERNS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = order[i]!;
    order[i] = order[j]!;
    order[j] = t;
  }
  const swarms = SWARM_TIMES.map((at, i): SwarmPlan => {
    const last = i === SWARM_TIMES.length - 1;
    const jitter = (rng() * 2 - 1) * SWARM_TIME_JITTER;
    return {
      at: last ? at : at + jitter,
      // 最後の大群は一方向だと片側だけ崩れるので、ぐるりか回転だけ
      pattern: last ? (rng() < 0.5 ? 'ring' : 'spiral') : order[i % order.length]!,
      angle: rng() * TWO_PI,
      spin: rng() < 0.5 ? 1 : -1,
    };
  });
  const bosses = BOSS_TIMES.map(
    (at): BossPlan => ({
      at: at + (rng() * 2 - 1) * BOSS_TIME_JITTER,
      angle: rng() * TWO_PI,
      drift: rng() < 0.5 ? 1 : -1,
    }),
  );
  return { swarms, bosses };
}

/** 折れ線の値 */
export function curveAt(curve: Curve, t: number): number {
  const first = curve[0]!;
  if (t <= first[0]) return first[1];
  for (let i = 1; i < curve.length; i++) {
    const b = curve[i]!;
    if (t <= b[0]) {
      const a = curve[i - 1]!;
      return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
    }
  }
  return curve[curve.length - 1]![1];
}

export function pickWeighted(weights: readonly number[], rng: Rng): Tier {
  let x = rng();
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i]!;
    if (x < 0) return i as Tier;
  }
  return 0;
}

/** 今の星を核のまわりに詰めた時の、だいたいの半径（px） */
export function fillRadius(bodies: readonly { radius: number; dead: boolean }[]): number {
  let area = CORE_RADIUS * CORE_RADIUS;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]!;
    if (!b.dead) area += (b.radius * b.radius) / PACKING;
  }
  return Math.sqrt(area);
}
