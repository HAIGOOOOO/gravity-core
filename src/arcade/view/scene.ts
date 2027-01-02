// 盤面のスナップショット → 1 コマの板の並び（Frame）。見た目の決まりはここに集める。
// 光は核・恒星・穴の円盤・武器・爆発から。星の影は核と反対側へ伸びる。
import type { ArcadeBody, ArcadeSnapshot, Tier } from '../types';
import { ArcadeEffects, MAX_PARTICLES, PK } from './effects';
import { Batch, SPRITE, type Frame } from './gl/stage';
import { CORE_RADIUS, LAUNCH_RADIUS, LIMIT_RADIUS, RAINBOW_LIGHT, TAU, TIER_LIGHT, TIER_RADII } from './palette';

type Rgb = readonly [number, number, number];
const ICE: Rgb = [0.34, 1.25, 2.7];
const GOLD: Rgb = [2.5, 1.45, 0.3];
/** 大群と巨星が来るころ（始まってからの秒） */
const OMENS = [34, 57, 80, 110, 128, 150, 158, 168] as const;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const ease = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
/** 決まった揺らぎ（0〜1） */
export const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function line(b: Batch, x0: number, y0: number, x1: number, y1: number, w: number, c: Rgb, k = 1, taper = 0, alpha = 0): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;
  b.push((x0 + x1) / 2, (y0 + y1) / 2, len / 2 + w * 0.2, w, Math.atan2(dy, dx), SPRITE.streak, taper, 0, c[0] * k, c[1] * k, c[2] * k, alpha);
}

export function dot(b: Batch, x: number, y: number, r: number, c: Rgb, k = 1): void {
  b.push(x, y, r, r, 0, SPRITE.dot, 0, 0, c[0] * k, c[1] * k, c[2] * k, 0);
}

export function planet(f: Frame, x: number, y: number, r: number, tier: number, spin: number, o: { white?: number; over?: number; seed?: number; sa?: number; sk?: number; k?: number } = {}): void {
  f.planets.push(x, y, r, tier, spin, o.white ?? 0, o.over ?? 0, o.seed ?? 0, o.sa ?? 0, o.sk ?? 0, o.k ?? 1, 0);
}

export function laser(f: Frame, angle: number, inner: number, outer: number, width: number, c: Rgb, seed: number, x = 0, y = 0): void {
  const m = (inner + outer) / 2;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  f.over_.push(x + ca * m, y + sa * m, (outer - inner) / 2, width * 2.5, angle, SPRITE.laser, 0, seed, c[0], c[1], c[2], 1);
  dot(f.over_, x + ca * inner, y + sa * inner, width * 1.9, c, 0.6);
  dot(f.over_, x + ca * outer, y + sa * outer, width * 2.8, [2.6, 1.1, 0.3], 0.55);
}

/** 折れる稲妻。12 分の 1 秒ごとに形が変わる */
export function lightning(b: Batch, x0: number, y0: number, x1: number, y1: number, t: number, seed: number, w: number, c: Rgb): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const n = Math.max(3, Math.min(8, Math.round(len / 18)));
  const s = Math.floor(t * 13) * 7.3 + seed;
  let px = x0;
  let py = y0;
  for (let i = 1; i <= n; i++) {
    const u = i / n;
    const j = i === n ? 0 : (hash(s + i * 3.1) - 0.5) * Math.min(38, len * 0.42);
    const x = x0 + dx * u + nx * j;
    const y = y0 + dy * u + ny * j;
    line(b, px, py, x, y, w * 2.4, c, 0.42);
    line(b, px, py, x, y, w * 0.8, [3.2, 3.6, 4.2], 1);
    px = x;
    py = y;
  }
}

export function missile(f: Frame, x: number, y: number, a: number, size: number, t: number, seed: number): void {
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const fl = 2.4 + hash(Math.floor(t * 40) + seed) * 1.5;
  line(f.over_, x - ca * size * (1 + fl * 1.3), y - sa * size * (1 + fl * 1.3), x - ca * size * 0.8, y - sa * size * 0.8, size * 0.72, [3.2, 1.25, 0.26], 1, 1);
  dot(f.over_, x - ca * size, y - sa * size, size * 1.9, [2.6, 1.0, 0.2], 0.7);
  f.over_.push(x, y, size * 1.25, size * 0.66, a, SPRITE.missile, 0, 0, 1.5, 0.22, 0.06, 1);
}

export function turret(b: Batch, x: number, y: number, aim: number, size: number, charged: number, c: Rgb): void {
  const kick = Math.exp(-charged * 9);
  b.push(x, y, size * 1.28, size * 0.86, aim, SPRITE.turret, kick, charged, c[0], c[1], c[2], 1);
  if (kick > 0.25) {
    const mx = x + Math.cos(aim) * size * 1.25;
    const my = y + Math.sin(aim) * size * 1.25;
    dot(b, mx, my, size * 1.1 * kick, [3, 1.7, 0.5], kick);
  }
}

export type ComposeView = {
  /** 画面の CSS px での核の位置と 1 論理 px の長さ */
  cx: number;
  cy: number;
  scale: number;
  hoverAngle: number | null;
  quality: number;
  reduced: boolean;
  /** 題の後ろで勝手に遊ばれている時 */
  attract: boolean;
  /** 曲の拍（進み 0〜1）。曲が鳴っていない時は null */
  beat?: number | null;
  /** カメラの寄り引きを許すか（縦の画面は発射の輪が幅いっぱいなので寄らない） */
  closeUp?: boolean;
};

/** ボスの見える体。当たりの円より大きく、核に向いた面をそろえて外側へそびえさせる */
export function bossBody(b: { x: number; y: number; radius: number; index: number; stage: string; leftSeconds: number }): { x: number; y: number; r: number } {
  const d = Math.hypot(b.x, b.y) || 1;
  const r = b.index >= 2 ? 350 : 280;
  const late = b.stage === 'warning' ? clamp01(b.leftSeconds / 2) : 0;
  const k = (d + (r - b.radius) + 260 * late * late) / d;
  return { x: b.x * k, y: b.y * k, r };
}

export class SceneComposer {
  private time = 0;
  private aim = -Math.PI / 2;
  private order: ArcadeBody[] = [];
  private readonly map = new Map<number, ArcadeBody>();
  private readonly trail = new Map<number, { x: number; y: number }>();
  private readonly holeR = new Map<number, { r: number; v: number }>();
  private heat = 0;
  private swarmK = 0;
  private swarmAngle = 0;
  private swarmFull = 0;
  private breaking = 0;
  private slamK = 0;
  private curtain = 0;
  private aimK = 0;
  private emitCarry = 0;
  private cam = 1;
  private pile = 200;
  private warnK = 0;
  private idleFor = 0;
  private ate = 0;
  private seenFinale = 0;

  reset(): void {
    this.time = this.time % 500;
    this.cam = 1;
    this.pile = 200;
    this.idleFor = this.ate = this.seenFinale = 0;
    this.heat = this.swarmK = this.breaking = this.slamK = this.curtain = 0;
    this.trail.clear();
    this.holeR.clear();
  }

  compose(f: Frame, s: ArcadeSnapshot, fx: ArcadeEffects, dt: number, v: ComposeView): void {
    this.time += dt;
    const t = this.time;
    f.clear();
    f.time = t;
    const shake = fx.getShakeOffset();
    // カメラ: 山が小さい時は寄り、大群とボスの時は引いて外まで見せる
    let far = 60;
    for (const q of s.bodies) {
      const d = Math.hypot(q.x, q.y) + q.radius;
      if (d < 330 && d > far) far = d;
    }
    this.pile += (far - this.pile) * Math.min(1, dt * 1.5);
    let want = v.closeUp === true ? 1 + 0.05 * ease((250 - this.pile) / 120) : 1;
    if (s.swarm) want = s.swarm.stage === 'warning' ? 0.93 : 0.96;
    if (s.boss) want = 0.94;
    if (s.phase === 'finale') want = 1.16;
    if (v.reduced || v.attract) want = 1;
    this.cam += (want - this.cam) * Math.min(1, dt * 2.6);
    f.scale = v.scale * this.cam * fx.getZoom();
    f.cx = v.cx + shake.x * v.scale;
    f.cy = v.cy + shake.y * v.scale;
    f.rot = v.reduced ? 0 : shake.x * 0.0009;
    this.heat += (clamp01(s.heat / 100) - this.heat) * Math.min(1, dt * 7);
    f.heat = this.heat;
    f.over = s.overLimit ? 1 : 0;
    f.board = 1;
    f.coreShow = 1;
    this.slamK += ((s.slam.activeLeftSeconds > 0 ? 1 : 0) - this.slamK) * Math.min(1, dt * 9);
    f.slam = this.slamK;
    const hz = 1.1 + this.heat * 3.2;
    const beat = Math.pow(0.5 + 0.5 * Math.sin(t * TAU * hz), 6);
    const music = v.beat ?? null;
    const thump = music === null ? beat : Math.exp(-music * 5.5);
    f.beat = music ?? 0;
    f.beatK = music === null || v.reduced ? 0 : 0.55 + this.heat * 0.45;
    // 締め: 星を食べるほど核がふくれ、最後に点まで縮んで、はじける
    f.coreR = 44;
    if (s.phase === 'finale') {
      this.seenFinale = Math.max(this.seenFinale, s.bodies.length);
      const full = 1 - s.bodies.length / Math.max(1, this.seenFinale);
      const goal = s.bodies.length === 0 ? 0.28 : 1 + full * 1.5;
      this.ate += (goal - this.ate) * Math.min(1, dt * (goal < 1 ? 11 : 7));
      if (this.ate <= 0) this.ate = 1;
      f.coreR = 44 * Math.max(0.28, this.ate);
      f.heat = Math.max(f.heat, 0.3 + full * 0.25);
    } else this.ate = s.phase === 'over' ? this.ate : 1;
    f.coreBeat = (v.reduced ? 0.15 : 0.3 + this.heat * 0.7) * thump + fx.getCoreKick();
    // 3 分で空の色が変わる: 青い静けさ → 琥珀 → 赤
    const p = clamp01(1 - s.timeLeftSeconds / 180);
    const a = ease((p - 0.22) / 0.25);
    const b = ease((p - 0.62) / 0.25);
    f.tint = [0.86 + 0.34 * a + 0.5 * b, 0.96 + 0.02 * a - 0.2 * b, 1.2 - 0.3 * a - 0.28 * b];
    const fl = fx.getFlash();
    f.flash = fl.k;
    f.flashRgb = [fl.rgb[0], fl.rgb[1], fl.rgb[2]];
    f.flashX = fl.x;
    f.flashY = fl.y;
    f.bgFlash = fl.k;
    f.exposure = (v.attract ? 0.9 : 1) * (1 - 0.8 * fx.getHush());
    f.ca = v.reduced ? 0 : fx.getCa();
    f.bloom = 1;
    f.peak = fx.getPeak();
    this.curtain += ((s.phase === 'choosing' ? 1 : 0) - this.curtain) * Math.min(1, dt * 11);
    f.curtain = this.curtain < 0.01 ? 0 : this.curtain;

    this.map.clear();
    for (const q of s.bodies) this.map.set(q.id, q);

    this.belt(f, v.quality);
    if (!v.attract) this.omen(f, s, v.quality);
    this.lights(f, s, fx);
    this.bodies(f, s, v);
    this.weapons(f, s, fx, dt, v);
    this.holes(f, s, dt);
    this.events(f, s, dt, fx, v);
    this.fx(f, fx);
    if (s.phase === 'playing') this.launcher(f, s, v, dt);
  }

  /** 限界の輪の外を回り続ける小さな岩の帯。星が少ない時も盤面が生きて見える */
  private belt(f: Frame, quality: number): void {
    const t = this.time;
    const n = Math.floor(150 * quality);
    const h = this.heat;
    for (let i = 0; i < n; i++) {
      const q = hash(i * 2.7);
      const r = i % 5 === 0 ? 445 + q * 330 : 338 + q * 74;
      const a = hash(i * 9.3) * TAU + (t * 21) / r * (1 + hash(i * 4.4) * 0.5);
      const z = 1.6 + Math.pow(hash(i * 6.1), 3) * 7;
      const k = (r > 440 ? 0.45 : 0.8) * (0.55 + 0.45 * hash(i * 1.1));
      f.under.push(Math.cos(a) * r, Math.sin(a) * r * 1, z, z, a * 3 + i, SPRITE.shard, h * 0.5, hash(i * 3.3), (0.5 + h * 0.5) * k, (0.46 - h * 0.1) * k, (0.5 - h * 0.25) * k, 0.95);
    }
  }

  /**
   * 次の大群・巨星の気配。予告が出るより前の 10 秒、遠い空に赤い火の粉がにじみ、近づくほど増える。
   * 時刻は docs/arcade.md の目安（計算の側は数秒ゆらぐので、本番の予告とは別の「遠い景色」として置く）
   */
  private omen(f: Frame, s: ArcadeSnapshot, quality: number): void {
    if (s.swarm || s.boss || s.phase !== 'playing') return;
    const at = 180 - s.timeLeftSeconds;
    let k = 0;
    for (const o of OMENS) if (at < o + 2 && at > o - 10) k = Math.max(k, clamp01((at - o + 10) / 10));
    if (k <= 0) return;
    const t = this.time;
    const n = Math.floor(90 * k * quality);
    for (let i = 0; i < n; i++) {
      const u = (t * (0.05 + hash(i * 3.1) * 0.06) + hash(i * 8.7)) % 1;
      const a = hash(i * 5.9) * TAU + u * 0.12;
      const r = 980 - u * 330;
      const z = 1.6 + hash(i * 2.2) * 3.2;
      const g = Math.min(1, u * 5) * Math.min(1, (1 - u) * 4) * k * (0.6 + 0.4 * Math.sin(t * 5 + i));
      line(f.under, Math.cos(a) * (r + z * 7), Math.sin(a) * (r + z * 7), Math.cos(a) * r, Math.sin(a) * r, z, [2.2, 0.5, 0.08], g, 1);
    }
  }

  private lights(f: Frame, s: ArcadeSnapshot, fx: ArcadeEffects): void {
    const h = this.heat;
    const k = 1.25 + f.coreBeat * 0.16 + h * 0.25;
    f.lights.push({ x: 0, y: 0, z: 0.46, reach: 560, r: (0.98 + h * 0.5) * k, g: (1.0 - h * 0.3) * k, b: (1.12 - h * 0.72) * k });
    const L = [...fx.lights].sort((p, q) => q.power * (1 - q.age / q.life) - p.power * (1 - p.age / p.life));
    for (const l of L) {
      if (f.lights.length >= 3) break;
      const q = l.power * (1 - l.age / l.life) * 0.5;
      f.lights.push({ x: l.x, y: l.y, z: 0.5, reach: l.reach * 0.6, r: l.rgb[0] * q, g: l.rgb[1] * q, b: l.rgb[2] * q });
    }
    for (const o of s.holes) {
      if (f.lights.length >= 4) break;
      f.lights.push({ x: o.x, y: o.y, z: 0.4, reach: o.radius * 2.2, r: 1.9 + o.frenzy, g: 0.8 + o.frenzy * 0.4, b: 0.25 });
    }
    let n = 0;
    for (const q of s.bodies) {
      if (q.tier < 6 || n >= 2 || f.lights.length >= 6) continue;
      const c = TIER_LIGHT[q.tier]!;
      f.lights.push({ x: q.x, y: q.y, z: 0.3, reach: q.radius * 1.25, r: c[0] * 0.3, g: c[1] * 0.3, b: c[2] * 0.3 });
      n++;
    }
  }

  private bodies(f: Frame, s: ArcadeSnapshot, v: ComposeView): void {
    const t = this.time;
    this.order.length = 0;
    for (const q of s.bodies) this.order.push(q);
    this.order.sort((a, b) => b.tier - a.tier || a.id - b.id);
    for (const q of this.order) {
      const age = (s.tick - q.bornTick) / 120;
      const c = TIER_LIGHT[q.tier]!;
      const sp = Math.hypot(q.vx, q.vy);
      const d = Math.hypot(q.x, q.y) || 1;
      let r = q.radius;
      let white = 0;
      if (q.from === 'merge' && age < 1.2) {
        white = Math.exp(-age * 12) * 0.8;
        r *= 1 + 0.3 * Math.exp(-age * 9) * Math.cos(age * 26);
      }
      let sa = 0;
      let sk = 0;
      for (const h of s.holes) {
        if (q.tier > h.maxTier || h.stage === 'opening') continue;
        const dx = h.x - q.x;
        const dy = h.y - q.y;
        const dist = Math.hypot(dx, dy);
        const k = Math.pow(clamp01(1 - dist / h.pullRadius), 1.5) * 1.5;
        if (k > sk) {
          sk = k;
          sa = Math.atan2(dy, dx) + 0.5 * k;
        }
      }
      if (s.phase === 'finale') {
        sk = clamp01(1 - d / 420) * 0.9;
        sa = Math.atan2(-q.y, -q.x) + 0.5;
      }
      if (v.reduced) sk *= 0.3;
      if (sp > 150 && sk < 0.1) {
        const len = Math.min(190, sp * 0.24) + r;
        const ux = q.vx / sp;
        const uy = q.vy / sp;
        line(f.under, q.x - ux * len, q.y - uy * len, q.x + ux * r * 0.5, q.y + uy * r * 0.5, r * 0.95, c, 0.5, 1);
        if (s.swarm?.stage === 'active' && d > 200 && q.from === 'auto') {
          const L = len * 1.9;
          const wob = Math.sin(t * 31 + q.id * 5) * 0.06;
          line(f.under, q.x - (ux - uy * wob) * L, q.y - (uy + ux * wob) * L, q.x + ux * r, q.y + uy * r, r * 1.7, [2.3, 0.62, 0.1], 0.62, 1);
          f.under.push(q.x + ux * r * 0.3, q.y + uy * r * 0.3, r * 1.9, r * 1.9, 0, SPRITE.dot, 0, 0, 1.5, 0.42, 0.06, 0);
        }
      }
      if (q.comet) {
        const ux = sp > 1 ? q.vx / sp : 0;
        const uy = sp > 1 ? q.vy / sp : 1;
        for (let i = 0; i < 7; i++) {
          const o = (i - 3) * 6.5;
          const w = 230 + Math.sin(t * 9 + i) * 40;
          line(f.under, q.x - ux * w - uy * o * 2.3, q.y - uy * w + ux * o * 2.3, q.x - uy * o, q.y + ux * o, 12, RAINBOW_LIGHT[i]!, 1.2, 1);
        }
        dot(f.over_, q.x, q.y, r * 2.6, [1.8, 1.7, 1.9], 0.8);
        planet(f, q.x, q.y, r, 6, t * 0.5, { seed: q.id, white: 0.5 });
        continue;
      }
      // 核の光でできる影（塵の円盤の上に落ちる）
      if (q.tier < 6 && d > 60) {
        const ux = q.x / d;
        const uy = q.y / d;
        f.under.push(q.x + ux * r * 1.5, q.y + uy * r * 1.5, r * 1.7, r * 1.1, Math.atan2(-uy, -ux), SPRITE.streak, 1, 0, 0, 0, 0, 0.78);
      }
      planet(f, q.x, q.y, r, q.tier, hash(q.id) + t * (0.02 + hash(q.id + 9) * 0.035), { white, over: q.overLimit ? 1 : 0, seed: q.id % 97, sa, sk });
    }
  }

  private weapons(f: Frame, s: ArcadeSnapshot, fx: ArcadeEffects, dt: number, v: ComposeView): void {
    const t = this.time;
    this.emitCarry += dt * 60 * v.quality;
    const pulses = Math.floor(this.emitCarry);
    this.emitCarry -= pulses;
    const fan = s.evolutions.includes('starfan');
    const lc = fan ? GOLD : ICE;
    s.lasers.forEach((l, i) => {
      laser(f, l.angle, l.inner, l.outer, l.width, lc, i * 0.37);
      if (i < 4) {
        f.laserAngles.push(l.angle);
        f.laserInner = l.inner;
        f.laserOuter = l.outer;
      }
      for (let k = 0; k < pulses; k++) {
        const r = l.inner + (l.outer - l.inner) * (0.25 + 0.75 * hash(t * 91 + i * 3 + k));
        const q = l.angle + Math.PI / 2 + (hash(t * 57 + i + k) - 0.5) * 2.2;
        const sp = 90 + hash(t * 33 + k) * 240;
        fx.emit(PK.spark, Math.cos(l.angle) * r, Math.sin(l.angle) * r, Math.cos(q) * sp, Math.sin(q) * sp, 0.16 + hash(t + k) * 0.25, 3.4, [2.6, 1.2, 0.3], 2);
      }
    });

    for (const m of s.magnetLinks) {
      const a = this.map.get(m.a);
      const b = this.map.get(m.b);
      if (!a || !b) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / d;
      const uy = (b.y - a.y) / d;
      lightning(f.over_, a.x + ux * a.radius * 0.7, a.y + uy * a.radius * 0.7, b.x - ux * b.radius * 0.7, b.y - uy * b.radius * 0.7, t, m.a * 1.7 + m.b, 5, TIER_LIGHT[a.tier]!);
    }

    const fort = s.evolutions.includes('fortress');
    for (const q of s.turrets) {
      const x = Math.cos(q.angle) * LAUNCH_RADIUS;
      const y = Math.sin(q.angle) * LAUNCH_RADIUS;
      turret(f.over_, x, y, q.aim, fort ? 30 : 27, q.chargedRatio, fort ? GOLD : [2.2, 1.0, 0.2]);
    }

    for (const m of s.missiles) {
      const a = Math.atan2(m.vy, m.vx);
      missile(f, m.x, m.y, a, 15, t, m.id);
      for (let k = 0; k < pulses; k++) {
        const bx = m.x - Math.cos(a) * 20;
        const by = m.y - Math.sin(a) * 20;
        fx.emit(PK.smoke, bx, by, -m.vx * 0.08 + (hash(t * 70 + m.id) - 0.5) * 50, -m.vy * 0.08 + (hash(t * 90 + m.id) - 0.5) * 50, 0.55, 8 + hash(t + m.id) * 5, [0.2, 0.16, 0.14], 2);
        if (k === 0) fx.emit(PK.ember, bx, by, -m.vx * 0.2, -m.vy * 0.2, 0.25, 5, [2.6, 0.9, 0.2], 2);
      }
      const g = m.targetId === null ? undefined : this.map.get(m.targetId);
      if (g) {
        // 狙われた星に十字の照準
        const q = g.radius * (1.45 + 0.1 * Math.sin(t * 12));
        for (let i = 0; i < 4; i++) {
          const e = (i / 4) * TAU + Math.PI / 4;
          line(f.over_, g.x + Math.cos(e) * q, g.y + Math.sin(e) * q, g.x + Math.cos(e) * q * 1.35, g.y + Math.sin(e) * q * 1.35, 2.6, [2.6, 0.5, 0.12], 1);
        }
      }
    }
  }

  private holes(f: Frame, s: ArcadeSnapshot, dt: number): void {
    for (const h of s.holes) {
      let st = this.holeR.get(h.id);
      if (!st) {
        st = { r: h.radius * 0.1, v: 0 };
        this.holeR.set(h.id, st);
      }
      const q = Math.min(dt, 0.03);
      st.v += ((h.radius - st.r) * 420 - st.v * 19) * q;
      st.r = Math.max(4, st.r + st.v * q);
      const open = h.stage === 'opening' ? ease(1 - h.leftSeconds / 0.4) : 1;
      const crush = h.stage === 'collapsing' ? ease(1 - h.leftSeconds / 0.3) : 0;
      f.holes.push({
        x: h.x, y: h.y, r: st.r * (1 - crush * 0.72) * (0.3 + 0.7 * open), pull: h.pullRadius,
        frenzy: clamp01(h.frenzy), open, crush, seed: h.id * 0.37, gain: 1 - crush * 0.7,
      });
    }
    if (s.holes.length === 0) this.holeR.clear();
  }

  private events(f: Frame, s: ArcadeSnapshot, dt: number, fx: ArcadeEffects, v: ComposeView): void {
    const t = this.time;
    const sw = s.swarm ?? null;
    if (sw) {
      this.swarmAngle = sw.angle ?? 0;
      this.swarmFull = sw.angle === null ? 1 : 0;
    }
    const warn = sw?.stage === 'warning';
    this.swarmK += ((sw ? (warn ? 1 : 0.8) : 0) - this.swarmK) * Math.min(1, dt * (sw ? 7 : 2.5));
    this.warnK += ((warn ? 1 : 0) - this.warnK) * Math.min(1, dt * 5);
    if (this.swarmK > 0.01) {
      f.swarmK = this.swarmK;
      f.swarmAngle = this.swarmAngle;
      f.swarmFull = this.swarmFull;
      f.swarmWarn = this.warnK;
      this.meteors(f, v.quality, warn ? 1 - clamp01((sw?.leftSeconds ?? 0) / 1.5) : 1);
    }
    const b = s.boss ?? null;
    if (!b) {
      this.breaking = 0;
      return;
    }
    this.breaking = b.stage === 'breaking' ? Math.min(1, this.breaking + dt * 1.7) : 0;
    const dmg = clamp01(1 - b.hp / Math.max(1, b.maxHp));
    const o = bossBody(b);
    fx.setBossBody(o.x, o.y, o.r);
    const R = o.r * (1 - 0.05 * ease(this.breaking));
    const jit = this.breaking > 0 ? Math.sin(t * 90) * 4 * this.breaking : 0;
    f.boss = { x: o.x + jit, y: o.y, r: R, dmg, hit: 0, warn: b.stage === 'warning' ? 1 : 0, breaking: this.breaking, spin: t * 0.012, hx: 0, hy: -1 };
    // 大きな影が盤面へ落ちる
    f.under.push(o.x, o.y, R * 1.75, R * 1.75, 0, SPRITE.smoke, 0, 0.3, 0, 0, 0, 1);
    f.lights.splice(4);
    f.lights.push({ x: o.x, y: o.y, z: 0.35, reach: R * 1.1, r: 0.5 + dmg * 1.5, g: 0.1 + dmg * 0.55, b: 0.03 + dmg * 0.14 });
    if (b.stage === 'active') {
      // 残りの体力: 核に向いた面の外側に沿う弧。両端から縮む
      const left = clamp01(b.hp / Math.max(1, b.maxHp));
      const span = 0.24;
      const face = Math.atan2(-o.y, -o.x);
      const A = R * 1.07;
      f.top.push(o.x, o.y, A, A, 0, SPRITE.arc, face - (span * TAU) / 2, span, 0.16, 0.04, 0.02, 0.022);
      f.top.push(o.x, o.y, A, A, 0, SPRITE.arc, face - (span * left * TAU) / 2, span * left, 2.5, 0.5, 0.08, 0.022);
    }
  }

  /** 大群の遠景: 本物の星の向こうを、燃える石が何十も流れこむ。限界の輪の手前で燃えつきる */
  private meteors(f: Frame, quality: number, near: number): void {
    const t = this.time;
    const n = Math.floor(120 * quality);
    for (let i = 0; i < n; i++) {
      const sp = 0.5 + hash(i * 1.3) * 0.75;
      const ph = t * sp + hash(i * 7.1);
      const u = ph % 1;
      const c = Math.floor(ph);
      const a = this.swarmFull > 0.5 ? hash(i * 3.7 + c * 1.9) * TAU : this.swarmAngle + (hash(i * 3.7 + c * 1.9) - 0.5) * 1.5;
      const r0 = 1150 - u * 800;
      if (r0 < 1150 - 800 * near) continue;
      const k = Math.min(1, u * 4) * clamp01((r0 - 335) / 130) * this.swarmK;
      if (k < 0.02) continue;
      const z = 2.5 + hash(i * 5.3) * 6.5;
      const L = z * (9 + sp * 8);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const heat = 0.5 + hash(i * 9.1) * 0.9;
      line(f.under, ca * (r0 + L), sa * (r0 + L), ca * r0, sa * r0, z, [2.2, 0.55, 0.09], k * heat, 1);
    }
  }

  private fx(f: Frame, fx: ArcadeEffects): void {
    if (f.boss) {
      f.boss.hit = fx.bossHit;
      f.boss.hx = fx.bossHitX;
      f.boss.hy = fx.bossHitY;
    }
    for (const w of fx.waves) {
      if (w.age < 0) continue;
      const u = w.age / w.life;
      const r = ArcadeEffects.waveRadius(w);
      if (r < 2) continue;
      const k = (1 - u) * (1 - u);
      if (w.full && f.shocks.length < 4) f.shocks.push({ x: w.x, y: w.y, r, k: w.width * (1 - u) * 1.15 });
      const th = Math.min(0.9, (w.width * (0.6 + u)) / r);
      f.over_.push(w.x, w.y, r, r, 0, SPRITE.ring, th, hash(w.r1 + w.life), w.rgb[0] * k, w.rgb[1] * k, w.rgb[2] * k, 0);
    }
    for (const b of fx.blasts) {
      if (b.age < 0) continue;
      const u = b.age / b.life;
      const r = b.r0 + (b.r1 - b.r0) * (1 - Math.pow(1 - u, 3));
      f.over_.push(b.x, b.y, r, r, b.seed * 6, b.shell ? SPRITE.shell : SPRITE.fire, u, b.seed, b.rgb[0], b.rgb[1], b.rgb[2], 1);
    }
    for (const b of fx.bolts) {
      if (b.age < 0) continue;
      const k = Math.pow(1 - b.age / b.life, 1.5);
      line(f.top, b.x0, b.y0, b.x1, b.y1, b.width * (0.4 + k * 0.6), b.rgb, k * 1.2, b.star ? -1 : 0);
      line(f.top, b.x0, b.y0, b.x1, b.y1, b.width * 0.3, [3.2, 3, 2.6], k, b.star ? -1 : 0);
    }
    const p = fx.p;
    const S = ArcadeEffects.STRIDE;
    for (let i = 0, o = 0; i < MAX_PARTICLES; i++, o += S) {
      const life = p[o + 4]!;
      if (life <= 0) continue;
      const u = life / p[o + 5]!;
      const x = p[o]!;
      const y = p[o + 1]!;
      const vx = p[o + 2]!;
      const vy = p[o + 3]!;
      const z = p[o + 6]!;
      const r = p[o + 7]!;
      const g = p[o + 8]!;
      const b = p[o + 9]!;
      switch (p[o + 11]) {
        case PK.spark: {
          const sp = Math.hypot(vx, vy);
          const L = Math.min(64, Math.max(z, sp * 0.032));
          f.over_.push(x, y, L, z * 0.8, Math.atan2(vy, vx), SPRITE.streak, 1, 0, r * u, g * u, b * u, 0);
          break;
        }
        case PK.ember:
          f.over_.push(x, y, z * (0.5 + u), z * (0.5 + u), 0, SPRITE.dot, 0, 0, r * u, g * u, b * u, 0);
          break;
        case PK.shard:
          f.over_.push(x, y, z, z, p[o + 13]!, SPRITE.shard, Math.max(0, u * 1.5 - 0.5), p[o + 12]!, r, g, b, Math.min(1, u * 2.5));
          break;
        case PK.smoke: {
          const q = z * (1.9 - u * 0.9);
          f.over_.push(x, y, q, q, p[o + 13]!, SPRITE.smoke, 0, p[o + 12]!, r * u, g * u, b * u, u * 0.55);
          break;
        }
        case PK.mote: {
          const sp = Math.hypot(vx, vy);
          if (sp > 700) f.top.push(x, y, Math.min(58, sp * 0.02), z * 0.62, Math.atan2(vy, vx), SPRITE.streak, 1, 0, r * 1.15, g * 1.15, b * 1.15, 0);
          const tw = z * (1.15 + 0.35 * Math.sin(life * 30 + p[o + 13]!));
          f.top.push(x, y, tw, tw, 0, SPRITE.glint, 0, 0, r, g, b, 0);
          break;
        }
        default:
          f.over_.push(x, y, z * 1.7, z, p[o + 13]!, SPRITE.casing, 0, 0, r, g, b, Math.min(1, u * 3));
      }
    }
  }

  /** 発射台・狙い・次の星。どんな爆発の中でも一番手前 */
  private launcher(f: Frame, s: ArcadeSnapshot, v: ComposeView, dt: number): void {
    // 押していない人（始めた直後・止まってしまった人）には、次の星と同じ星へ飛ぶ見本を見せ続ける
    this.idleFor = s.aimAngle === null ? this.idleFor + dt : 0;
    const coach = !v.attract && (s.stats.shots === 0 || (this.idleFor > 3.5 && s.stats.merges < 12));
    this.coaching = coach;
    if (coach) this.coach(f, s);
    if (s.aimAngle !== null) this.aim = s.aimAngle;
    else if (coach) this.aim = this.coachAngle;
    else if (v.hoverAngle !== null) this.aim = v.hoverAngle;
    this.aimK += ((s.aimAngle !== null ? 1 : 0.55) - this.aimK) * Math.min(1, dt * 12);
    const a = this.aim;
    const t = this.time;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const x = ca * LAUNCH_RADIUS;
    const y = sa * LAUNCH_RADIUS;
    const tier: Tier = s.next[0];
    const R = s.nextIsComet ? TIER_RADII[2]! : TIER_RADII[tier]!;
    const c = s.nextIsComet ? RAINBOW_LIGHT[Math.floor(t * 9) % 7]! : TIER_LIGHT[tier]!;
    const load = clamp01(1 - s.cooldownLeftSeconds / 0.14);
    const n = s.levels.multi > 0 ? s.levels.multi + 2 : 1;
    for (let i = 0; i < n; i++) {
      const o = a + (n === 1 ? 0 : (i - (n - 1) / 2) * 0.22);
      const mid = n === 1 || i === (n - 1) / 2 || (n % 2 === 0 && (i === n / 2 || i === n / 2 - 1));
      const ux = Math.cos(o);
      const uy = Math.sin(o);
      let hit = CORE_RADIUS + R;
      let same = false;
      for (const q of s.bodies) {
        const along = q.x * ux + q.y * uy;
        if (along <= 0) continue;
        const per = Math.abs(q.x * uy - q.y * ux);
        const sum = q.radius + R;
        if (per >= sum) continue;
        const h = along + Math.sqrt(sum * sum - per * per);
        if (h > hit && h < LAUNCH_RADIUS - R) {
          hit = h;
          same = q.tier === tier;
        }
      }
      const k = this.aimK * (mid ? 1 : 0.45);
      const from = LAUNCH_RADIUS - R - 16;
      if (from > hit + 8) {
        const m = (from + hit) / 2;
        f.top.push(ux * m, uy * m, (from - hit) / 2, 3.4, o + Math.PI, SPRITE.dash, 0, 0, 1.5 * k, 1.45 * k, 1.3 * k, 0.8 * k);
      }
      // 落ちる所。同じ星なら金の輪
      const rr = R + 2 + (same ? 3 + Math.sin(t * 14) * 2 : 0);
      const gc: Rgb = same ? [2.8, 1.8, 0.35] : [1.1, 1.08, 1.0];
      if (mid) f.top.push(ux * hit, uy * hit, rr, rr, 0, SPRITE.arc, 0, 1, gc[0] * k, gc[1] * k, gc[2] * k, same ? 0.08 : 0.055);
    }
    const q = Math.max(33, R + 18);
    f.top.push(x, y, q, q, a + Math.PI, SPRITE.cradle, 0, 0, 1.9, 1.8, 1.55, 1);
    dot(f.under, x, y, q * 1.9, c, 0.32 * this.aimK);
    const grow = 0.45 + 0.55 * (1 - Math.pow(1 - load, 3));
    planet(f, x, y, R * grow, s.nextIsComet ? 6 : tier, t * 0.08, { seed: 3, k: 1.25, white: s.nextIsComet ? 0.5 : 0 });
    // その次の星は、後ろで順番を待つ
    const b = a + (q + 30) / LAUNCH_RADIUS;
    const r2 = TIER_RADII[s.next[1]]! * 0.62;
    planet(f, Math.cos(b) * (LAUNCH_RADIUS + 4), Math.sin(b) * (LAUNCH_RADIUS + 4), r2, s.next[1], t * 0.05, { seed: 5, k: 0.85 });
  }

  /** 見本を見せている間 true（画面側は発射台の所に押す指を出す） */
  coaching = false;
  private coachAngle = -Math.PI / 2;
  private coach(f: Frame, s: ArcadeSnapshot): void {
    const t = this.time;
    const tier = s.next[0];
    let hit: ArcadeBody | null = null;
    let best = -1;
    for (const q of s.bodies) {
      if (q.tier !== tier) continue;
      const d = Math.hypot(q.x, q.y);
      // 今の向きに近い物を選び続ける（見本が飛び回らない）
      const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(q.y, q.x) - this.coachAngle), Math.cos(Math.atan2(q.y, q.x) - this.coachAngle)));
      const k = d * 0.2 - turn * 60 + 400;
      if (k > best) {
        best = k;
        hit = q;
      }
    }
    if (!hit) return;
    const want = Math.atan2(hit.y, hit.x);
    this.coachAngle += Math.atan2(Math.sin(want - this.coachAngle), Math.cos(want - this.coachAngle)) * 0.2;
    const R = TIER_RADII[tier]!;
    const c = TIER_LIGHT[tier]!;
    const u = (t % 1.1) / 1.1;
    const end = Math.hypot(hit.x, hit.y) + hit.radius + R;
    const ca = Math.cos(this.coachAngle);
    const sa = Math.sin(this.coachAngle);
    if (u < 0.6) {
      const r = LAUNCH_RADIUS - (LAUNCH_RADIUS - end) * ease(u / 0.6);
      line(f.under, ca * (r + 70), sa * (r + 70), ca * r, sa * r, R, c, 0.8, 1);
      planet(f, ca * r, sa * r, R, tier, t * 0.2, { seed: 3, k: 1.1 });
    }
    // 当たる相手を金の輪で示す
    const p = u < 0.6 ? 0 : (u - 0.6) / 0.4;
    const w = hit.radius + 7 + p * 26;
    f.top.push(hit.x, hit.y, w, w, 0, SPRITE.arc, 0, 1, 2.8 * (1 - p), 1.8 * (1 - p), 0.35 * (1 - p), 0.1);
  }

  /** 結果の画面でも、祝いの粒と輪だけを描く */
  sparks(f: Frame, fx: ArcadeEffects): void {
    this.fx(f, fx);
  }

  /** ゲームの外（題・結果）で使う暗い空だけの 1 コマ */
  idle(f: Frame, dt: number, tint: [number, number, number]): void {
    this.time += dt;
    f.clear();
    f.time = this.time;
    f.board = 0;
    f.coreShow = 0;
    f.coreR = 44;
    f.peak = 0;
    f.beatK = 0;
    f.heat = 0;
    f.over = 0;
    f.slam = 0;
    f.curtain = 0;
    f.flash = 0;
    f.bgFlash = 0;
    f.exposure = 1;
    f.ca = 0;
    f.rot = 0;
    f.tint = tint;
  }

  /** いま発射台がある向き */
  get launcherAngle(): number {
    return this.aim;
  }

  get now(): number {
    return this.time;
  }
}

export const BOARD_EDGE = LIMIT_RADIUS;
