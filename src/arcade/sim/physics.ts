// 高速・安定した 2D 円物理（広域ペア抽出＋フラット配列ソルバで 120 個でも 0.1ms/tick 以下）。
// src/game/simulation.ts の位置ベース制約（PBD）の感触を受け継ぐ。

import type { Tier } from '../types';
import {
  AIR_DAMPING,
  CONTACT_DAMPING,
  CONTACT_SLOP,
  CORE_RADIUS,
  DT,
  GRAVITY,
  GRID_CELL_SIZE,
  GRID_HALF_CELLS,
  MAX_FLY_SPEED,
  MAX_PILE_SPEED,
  MAX_PUSH_PER_ITER,
  OUTER_BOUNDARY,
  SLEEP_SPEED,
  SOLVER_ITERATIONS,
  SWARM_CHAIN_REACH,
} from './tuning';

export interface SimBody {
  id: number;
  tier: Tier;
  x: number;
  y: number;
  vx: number;
  vy: number;
  px: number;
  py: number;
  radius: number;
  growFrom: number;
  growLeft: number;
  bornTick: number;
  overLimit: boolean;
  comet: boolean;
  from: 'hand' | 'auto' | 'merge' | 'start';
  /** 手の発射から連なる系譜か（連鎖とゲージに使う） */
  handOrigin: boolean;
  /** 現在の連鎖段数 */
  chain: number;
  /** 連鎖が続く期限 tick */
  chainUntilTick: number;
  /** 属している連鎖グループ ID（0 = 無し） */
  chainGroupId: number;
  /** この tick で何かに触れたか */
  touching: boolean;
  /** 一度でも核か星に触れたか */
  landed: boolean;
  /** 削除予定フラグ */
  dead: boolean;
  /** 進化「重力機関砲」の誘導弾か */
  homing?: boolean;
  /** ブラックホールに吸い寄せられた後の限界猶予期限 tick */
  holeGraceUntilTick: number;
  /** 大群・小雨の星か（誘爆し、連打ではじける。合体すると普通の星になる） */
  volatile?: boolean;
  /** 手の狙いの弾で、まだ何にも触れていない */
  aimed?: boolean;
  /** この tick までは次の合体をしない（連鎖の間合い） */
  mergeAfterTick?: number;
  /** この tick までは、眠っている大群の星どうしでは合体しない */
  sleepUntilTick?: number;
  /** この tick にはじける予約（誘爆・暴走・ボスの大爆発） */
  doomTick?: number | undefined;
  /** はじける時の親の武器と、残りの誘爆の深さ・まとめの番号 */
  doomBy?:
    | 'laser'
    | 'missile'
    | 'starfan'
    | 'fortress'
    | 'hole'
    | 'overdrive'
    | 'slam'
    | 'hand'
    | 'supernova'
    | 'boss'
    | undefined;
  doomDepth?: number | undefined;
  doomGroup?: number | undefined;
}

/**
 * 星を 1 個作る。全部の星がいつも同じ並びの項目を持つようにする
 * （後から項目を足すと、押し戻しの計算が何倍も遅くなるため。消す時も delete でなく undefined を入れる）。
 */
export function createBody(
  spec: Pick<SimBody, 'id' | 'tier' | 'x' | 'y' | 'vx' | 'vy' | 'radius' | 'bornTick' | 'from'> & Partial<SimBody>,
): SimBody {
  return {
    id: spec.id,
    tier: spec.tier,
    x: spec.x,
    y: spec.y,
    vx: spec.vx,
    vy: spec.vy,
    px: spec.x,
    py: spec.y,
    radius: spec.radius,
    growFrom: spec.growFrom ?? spec.radius,
    growLeft: spec.growLeft ?? 0,
    bornTick: spec.bornTick,
    overLimit: false,
    comet: spec.comet ?? false,
    from: spec.from,
    handOrigin: spec.handOrigin ?? spec.from === 'hand',
    chain: spec.chain ?? 0,
    chainUntilTick: spec.chainUntilTick ?? 0,
    chainGroupId: spec.chainGroupId ?? 0,
    touching: false,
    landed: spec.landed ?? false,
    dead: false,
    homing: spec.homing ?? false,
    holeGraceUntilTick: spec.holeGraceUntilTick ?? 0,
    volatile: spec.volatile ?? false,
    aimed: spec.aimed ?? false,
    mergeAfterTick: spec.mergeAfterTick ?? 0,
    sleepUntilTick: spec.sleepUntilTick ?? 0,
    doomTick: undefined,
    doomBy: undefined,
    doomDepth: undefined,
    doomGroup: undefined,
  };
}

/** 動かない大きな円（ボス星）。星を押しのける */
export interface Obstacle {
  x: number;
  y: number;
  radius: number;
}

/** 広域ペア抽出の余裕距離（8 反復の間に近づくペアを取りこぼさない幅、px） */
const BROADPHASE_MARGIN = 14;

/**
 * ゼロアロケーションの二層空間ハッシュ＋近接ペアバッファ。
 * 1 tick に 1 回だけ近接ペアをフラット配列へ抽出し、8 回の押し戻し反復はそのペアだけを高速に解く。
 */
export class SpatialGrid {
  readonly gridSide: number;
  readonly gridHalf: number;
  readonly invCell: number;
  readonly largeThreshold: number;
  readonly head: Int32Array;
  next = new Int32Array(256);
  cellX = new Int32Array(256);
  cellY = new Int32Array(256);
  largeIdx = new Int32Array(64);
  largeCount = 0;
  pairA = new Int32Array(2048);
  pairB = new Int32Array(2048);
  pairCount = 0;

  // Tier 別バケット（再利用して GC ゼロ）
  readonly tierList = new Int32Array(256);
  readonly tierHead = new Int32Array(9);

  constructor() {
    this.gridHalf = GRID_HALF_CELLS;
    this.gridSide = GRID_HALF_CELLS * 2 + 1;
    this.invCell = 1 / GRID_CELL_SIZE;
    this.largeThreshold = (GRID_CELL_SIZE - BROADPHASE_MARGIN) * 0.5;
    this.head = new Int32Array(this.gridSide * this.gridSide);
  }

  private pushPair(i: number, j: number): void {
    const idx = this.pairCount;
    if (idx >= this.pairA.length) {
      const nextCap = this.pairA.length * 2;
      const na = new Int32Array(nextCap);
      const nb = new Int32Array(nextCap);
      na.set(this.pairA);
      nb.set(this.pairB);
      this.pairA = na;
      this.pairB = nb;
    }
    this.pairA[idx] = i;
    this.pairB[idx] = j;
    this.pairCount = idx + 1;
  }

  /** 近接ペアを 1 回で抽出して pairA / pairB に詰める */
  collectPairs(bodies: readonly SimBody[]): void {
    const n = bodies.length;
    if (n > this.next.length) {
      const cap = Math.max(n * 2, 256);
      this.next = new Int32Array(cap);
      this.cellX = new Int32Array(cap);
      this.cellY = new Int32Array(cap);
    }
    if (n > this.largeIdx.length) {
      this.largeIdx = new Int32Array(Math.max(n, 64));
    }

    const head = this.head;
    const next = this.next;
    const cellX = this.cellX;
    const cellY = this.cellY;
    const gridSide = this.gridSide;
    const gridHalf = this.gridHalf;
    const invCell = this.invCell;
    const largeThreshold = this.largeThreshold;

    head.fill(-1);
    let largeCount = 0;

    for (let i = 0; i < n; i++) {
      const b = bodies[i]!;
      if (b.dead) continue;
      if (b.radius > largeThreshold) {
        this.largeIdx[largeCount++] = i;
      }
      let cx = Math.floor(b.px * invCell) + gridHalf;
      let cy = Math.floor(b.py * invCell) + gridHalf;
      if (cx < 0) cx = 0;
      else if (cx >= gridSide) cx = gridSide - 1;
      if (cy < 0) cy = 0;
      else if (cy >= gridSide) cy = gridSide - 1;
      cellX[i] = cx;
      cellY[i] = cy;
      const cell = cy * gridSide + cx;
      next[i] = head[cell]!;
      head[cell] = i;
    }
    this.largeCount = largeCount;
    this.pairCount = 0;

    // 1. 小星どうし（3×3 セルで BROADPHASE_MARGIN 込みの全候補を網羅）
    for (let i = 0; i < n; i++) {
      const a = bodies[i]!;
      if (a.dead || a.radius > largeThreshold) continue;
      const ax = a.px;
      const ay = a.py;
      const ar = a.radius + BROADPHASE_MARGIN;
      const cx = cellX[i]!;
      const cy = cellY[i]!;
      const minX = cx > 0 ? cx - 1 : 0;
      const maxX = cx + 1 < gridSide ? cx + 1 : gridSide - 1;
      const minY = cy > 0 ? cy - 1 : 0;
      const maxY = cy + 1 < gridSide ? cy + 1 : gridSide - 1;

      for (let gy = minY; gy <= maxY; gy++) {
        const row = gy * gridSide;
        for (let gx = minX; gx <= maxX; gx++) {
          let j = head[row + gx]!;
          while (j !== -1) {
            if (j > i) {
              const b = bodies[j]!;
              if (b.radius <= largeThreshold) {
                const dx = b.px - ax;
                const dy = b.py - ay;
                const r = ar + b.radius;
                if (dx * dx + dy * dy <= r * r) {
                  this.pushPair(i, j);
                }
              }
            }
            j = next[j]!;
          }
        }
      }
    }

    // 2. 大星（少数）と全天体
    const largeIdx = this.largeIdx;
    for (let li = 0; li < largeCount; li++) {
      const i = largeIdx[li]!;
      const a = bodies[i]!;
      const ax = a.px;
      const ay = a.py;
      const ar = a.radius + BROADPHASE_MARGIN;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const b = bodies[j]!;
        if (b.dead) continue;
        if (b.radius > largeThreshold && j < i) continue;
        const dx = b.px - ax;
        const dy = b.py - ay;
        const r = ar + b.radius;
        if (dx * dx + dy * dy <= r * r) {
          this.pushPair(i, j);
        }
      }
    }
  }
}

/** 核へ向かう重力と空気抵抗を全天体へ一括反映する */
export function applyCoreGravityAll(bodies: readonly SimBody[], gravityMult: number): void {
  const gDt = GRAVITY * gravityMult * DT;
  const keep = 1 - AIR_DAMPING * DT;
  const n = bodies.length;
  for (let i = 0; i < n; i++) {
    const b = bodies[i]!;
    if (b.dead) continue;
    const x = b.x;
    const y = b.y;
    const r2 = x * x + y * y;
    if (r2 > 1e-12) {
      const k = gDt / Math.sqrt(r2);
      b.vx -= x * k;
      b.vy -= y * k;
    }
    b.vx *= keep;
    b.vy *= keep;
  }
}

/** 単体版（後方互換・テスト用） */
export function applyCoreGravity(body: SimBody, gravityMult: number): void {
  const r2 = body.x * body.x + body.y * body.y;
  if (r2 > 1e-12) {
    const k = (GRAVITY * gravityMult * DT) / Math.sqrt(r2);
    body.vx -= body.x * k;
    body.vy -= body.y * k;
  }
  const keep = 1 - AIR_DAMPING * DT;
  body.vx *= keep;
  body.vy *= keep;
}

/** 中心 (cx, cy) から半径 radius 以内の星を外向きに押し出す */
export function applyRadialShock(
  bodies: readonly SimBody[],
  cx: number,
  cy: number,
  radius: number,
  impulse: number,
): void {
  const r2 = radius * radius;
  const invRad = 1 / radius;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]!;
    if (b.dead) continue;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r2 || d2 < 1e-10) continue;
    const d = Math.sqrt(d2);
    const dv = (impulse * (1 - d * invRad)) / d;
    b.vx += dx * dv;
    b.vy += dy * dv;
  }
}

/** 同じ Tier どうしを隙間 maxGap 以内で引き寄せる（Tier ごとにバケット分けして O(N) で処理） */
export function applySameTierPull(
  bodies: readonly SimBody[],
  maxGap: number,
  accel: number,
  linksOut: { a: number; b: number; dist2: number }[] | null,
): void {
  if (maxGap <= 0 || accel <= 0) return;
  const dv = accel * DT;
  const buckets: number[][] = [[], [], [], [], [], [], [], [], []];
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]!;
    if (b.dead || b.comet) continue;
    buckets[b.tier]!.push(i);
  }
  for (let t = 0; t < 9; t++) {
    const list = buckets[t]!;
    const m = list.length;
    if (m < 2) continue;
    for (let u = 0; u < m; u++) {
      const a = bodies[list[u]!]!;
      for (let v = u + 1; v < m; v++) {
        const b = bodies[list[v]!]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const reach = a.radius + b.radius + maxGap;
        const d2 = dx * dx + dy * dy;
        if (d2 > reach * reach || d2 < 1e-10) continue;
        const k = dv / Math.sqrt(d2);
        const fx = dx * k;
        const fy = dy * k;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
        if (linksOut) {
          linksOut.push({ a: a.id, b: b.id, dist2: d2 });
        }
      }
    }
  }
}

/** 眠っている星を起こせる星か（撃ったばかりの手の星・続いている連鎖の星） */
function isActive(b: SimBody, tick: number): boolean {
  return b.from === 'hand' || (b.chain > 0 && b.chain <= SWARM_CHAIN_REACH && tick <= b.chainUntilTick);
}

/** 接触している同 Tier ペアを高速に列挙して合体処理へ渡す */
export function findMergePairs(
  bodies: readonly SimBody[],
  onPair: (a: SimBody, b: SimBody) => void,
  /** この tick より先まで眠っている星は、起こせる星としか合体しない */
  tick = Infinity,
): void {
  const slop = CONTACT_SLOP;
  const buckets: number[][] = [[], [], [], [], [], [], [], [], []];
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]!;
    if (b.dead || b.comet || b.doomTick !== undefined) continue;
    buckets[b.tier]!.push(i);
  }
  for (let t = 0; t < 9; t++) {
    const list = buckets[t]!;
    const m = list.length;
    if (m < 2) continue;
    for (let u = 0; u < m; u++) {
      const a = bodies[list[u]!]!;
      if (a.dead || (a.mergeAfterTick !== undefined && a.mergeAfterTick > tick)) continue;
      const aSleeps = a.sleepUntilTick !== undefined && a.sleepUntilTick > tick;
      for (let v = u + 1; v < m; v++) {
        const b = bodies[list[v]!]!;
        if (b.dead || (b.mergeAfterTick !== undefined && b.mergeAfterTick > tick)) continue;
        const bSleeps = b.sleepUntilTick !== undefined && b.sleepUntilTick > tick;
        // 眠っている大群の星は、手の星か続いている連鎖としか合体しない
        if (aSleeps && (bSleeps || !isActive(b, tick))) continue;
        if (bSleeps && !isActive(a, tick)) continue;
        const reach = a.radius + b.radius + slop;
        const dx = b.px - a.px;
        const dy = b.py - a.py;
        if (dx * dx + dy * dy > reach * reach) continue;
        onPair(a, b);
        if (a.dead) break;
      }
    }
  }
}

/** 押し戻しソルバ（1 回だけ広域ペア抽出し、8 反復はローカル定数＋フラット配列だけで超高速に回す） */
export function solvePositions(bodies: readonly SimBody[], grid: SpatialGrid, obstacle: Obstacle | null = null): void {
  const n = bodies.length;
  if (n === 0) return;

  const iters = SOLVER_ITERATIONS;
  const slop = CONTACT_SLOP;
  const maxPush = MAX_PUSH_PER_ITER;
  const coreR = CORE_RADIUS;
  const outerR = OUTER_BOUNDARY;

  grid.collectPairs(bodies);
  const pairA = grid.pairA;
  const pairB = grid.pairB;
  const pairCount = grid.pairCount;

  for (let it = 0; it < iters; it++) {
    for (let p = 0; p < pairCount; p++) {
      const a = bodies[pairA[p]!]!;
      const b = bodies[pairB[p]!]!;
      const dx = b.px - a.px;
      const dy = b.py - a.py;
      const reach = a.radius + b.radius;
      const slopReach = reach + slop;
      const d2 = dx * dx + dy * dy;
      if (d2 >= slopReach * slopReach) continue;
      a.touching = true;
      b.touching = true;
      if (d2 >= reach * reach) continue;
      const d = d2 > 1e-12 ? Math.sqrt(d2) : 1e-6;
      const rawOverlap = reach - d;
      const overlap = rawOverlap > maxPush ? maxPush : rawOverlap;
      const ra2 = a.radius * a.radius;
      const rb2 = b.radius * b.radius;
      const invSum = overlap / ((ra2 + rb2) * d);
      const pa = rb2 * invSum;
      const pb = ra2 * invSum;
      a.px -= dx * pa;
      a.py -= dy * pa;
      b.px += dx * pb;
      b.py += dy * pb;
    }

    for (let i = 0; i < n; i++) {
      const b = bodies[i]!;
      if (b.dead) continue;
      if (obstacle) {
        const ox = b.px - obstacle.x;
        const oy = b.py - obstacle.y;
        const reach = obstacle.radius + b.radius;
        const od2 = ox * ox + oy * oy;
        if (od2 < reach * reach) {
          const od = od2 > 1e-12 ? Math.sqrt(od2) : 1e-6;
          const push = Math.min(maxPush, reach - od) / od;
          b.px += ox * push;
          b.py += oy * push;
          b.touching = true;
        }
      }
      const px = b.px;
      const py = b.py;
      const r2 = px * px + py * py;
      const min = coreR + b.radius;
      const minSlop = min + slop;
      if (r2 < minSlop * minSlop) {
        b.touching = true;
        if (r2 < min * min) {
          if (r2 > 1e-12) {
            const k = min / Math.sqrt(r2);
            b.px = px * k;
            b.py = py * k;
          } else {
            b.px = 0;
            b.py = -min;
          }
        }
      } else {
        const maxR = outerR - b.radius;
        if (r2 > maxR * maxR) {
          const k = maxR / Math.sqrt(r2);
          b.px = px * k;
          b.py = py * k;
        }
      }
    }
  }
}

/** 位置変化から速度を確定し、着地コールバック・減衰・速度上限を適用する */
export function finalizeVelocities(
  bodies: readonly SimBody[],
  onLand: (b: SimBody, impactSpeed: number) => void,
): void {
  const dt = DT;
  const keep = 1 - CONTACT_DAMPING * dt;
  const sleep2 = SLEEP_SPEED * SLEEP_SPEED;
  const invDt = 1 / dt;
  const pileCap = MAX_PILE_SPEED;
  const flyCap = MAX_FLY_SPEED;
  const n = bodies.length;

  for (let i = 0; i < n; i++) {
    const b = bodies[i]!;
    if (b.dead) continue;
    const beforeSpeed2 = b.vx * b.vx + b.vy * b.vy;
    let vx = (b.px - b.x) * invDt;
    let vy = (b.py - b.y) * invDt;
    b.x = b.px;
    b.y = b.py;

    if (b.touching) {
      if (!b.landed) {
        b.landed = true;
        b.homing = false;
        onLand(b, Math.sqrt(beforeSpeed2));
      }
      vx *= keep;
      vy *= keep;
      if (vx * vx + vy * vy < sleep2) {
        vx = 0;
        vy = 0;
      }
    }

    const speed2 = vx * vx + vy * vy;
    const cap = b.landed ? pileCap : flyCap;
    if (speed2 > cap * cap) {
      const s = cap / Math.sqrt(speed2);
      vx *= s;
      vy *= s;
    }
    b.vx = vx;
    b.vy = vy;
  }
}
