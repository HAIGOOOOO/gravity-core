// 起きた事（ArcadeEvent）を、止まり・揺れ・爆発・破片・点の粒・大きな言葉へ変える。
// 描き方は知らない（scene.ts が WebGL、fallback2d.ts が 2D で読む）。
// 大きな言葉は同時に 1 つだけ。優先順位 pri の高い方が場所を取る。
import type { ArcadeEvent, ArcadeSnapshot, Tier } from '../types';
import { CARD_CATALOG } from './catalog';
import { RAINBOW_LIGHT, TAU, TIER_LIGHT, TIER_RADII, TIER_ROCK, shortPoints } from './palette';

export const PK = { spark: 0, ember: 1, shard: 2, smoke: 3, mote: 4, casing: 5, xp: 6 } as const;
export const MAX_PARTICLES = 2600;
const F = 14;
type Rgb = readonly [number, number, number];

const GOLD: Rgb = [2.6, 1.3, 0.2];
const WHITE: Rgb = [2.6, 2.4, 2.1];
const FIRE: Rgb = [2.6, 0.85, 0.16];
const RED: Rgb = [2.8, 0.3, 0.06];
const ICE: Rgb = [0.6, 1.7, 2.8];

export type Wave = { x: number; y: number; r0: number; r1: number; age: number; life: number; width: number; rgb: Rgb; full: boolean };
export type Blast = { x: number; y: number; r0: number; r1: number; age: number; life: number; seed: number; shell: boolean; rgb: Rgb };
export type Bolt = { x0: number; y0: number; x1: number; y1: number; age: number; life: number; width: number; rgb: Rgb; star?: boolean };
export type FxLight = { x: number; y: number; age: number; life: number; power: number; reach: number; rgb: Rgb };
export type CalloutTone = 'plain' | 'gold' | 'danger' | 'ice';
export type Callout = Readonly<{ text: string; sub: string; tone: CalloutTone; pri: number; life: number; size: number }>;

export type EffectsCallbacks = Readonly<{
  /** 点の粒・合計が HUD のスコアへ着いた */
  onScoreArrive?: (points: number) => void;
  onHaptic?: (ms: number | readonly number[]) => void;
  /** 画面に大きく 1 つだけ出す言葉 */
  onCallout?: (c: Callout) => void;
  /** この回の見せ場になりうる瞬間（写真を撮る） */
  onMoment?: (kind: ArcadeEvent['kind'], points: number, delay: number) => void;
  /** 続いている連鎖の段（大きな言葉とは別の、1 か所に居続ける数字） */
  onCombo?: (chain: number) => void;
  /** 連鎖が終わり、点がまとまった */
  onComboEnd?: (chain: number, points: number) => void;
  /** カードの粒が着いた */
  onGaugeArrive?: () => void;
}>;

export class ArcadeEffects {
  /** 粒: x y vx vy 残り 寿命 大きさ r g b 抵抗 種類 種 向き */
  readonly p = new Float32Array(MAX_PARTICLES * F);
  static readonly STRIDE = F;
  readonly waves: Wave[] = [];
  readonly blasts: Blast[] = [];
  readonly bolts: Bolt[] = [];
  readonly lights: FxLight[] = [];

  private head = 0;
  private alive = 0;
  private quality = 1;
  private hitstop = 0;
  private slowLeft = 0;
  private slowScale = 1;
  private shakeAmp = 0;
  private shakeX = 0;
  private shakeY = 0;
  private punch = 0;
  private punchV = 0;
  private flashK = 0;
  private lastFlash = -9;
  private flashRgb: Rgb = WHITE;
  private flashX = 0;
  private flashY = 0;
  private hush = 0;
  private hushTarget = 0;
  private caK = 0;
  private coreKick = 0;
  private time = 0;
  private reduced = false;
  private rng = 0x51a7c3d1;
  private targetX = -560;
  private targetY = -400;
  private sayPri = 0;
  private sayLeft = 0;
  private sayAge = 9;
  private readonly timers: { at: number; fn: () => void }[] = [];
  private readonly deliveries: { at: number; points: number }[] = [];
  bossHit = 0;
  bossHitX = 0;
  bossHitY = -1;
  private tornCarry = 0;

  /** 大技・爆発の間だけ上がる。画面の明るさの上限をゆるめる */
  private peak = 0;
  private gaugeX = 560;
  private gaugeY = 0;
  private mergeLoad = 0;
  private lastChainStop = -9;
  private lastBurst = -9;
  private bossQuiet = false;
  private bossX = 0;
  private bossY = 0;
  private bossR = 0;

  constructor(private readonly cb: EffectsCallbacks = {}) {}

  setReducedMotion(on: boolean): void {
    this.reduced = on;
  }
  setQuality(q: number): void {
    this.quality = q;
  }
  setScoreTarget(x: number, y: number): void {
    this.targetX = x;
    this.targetY = y;
  }

  /** カードのたまり具合を見せる場所（論理 px） */
  setGaugeTarget(x: number, y: number): void {
    this.gaugeX = x;
    this.gaugeY = y;
  }
  getPeak(): number {
    return this.peak;
  }

  reset(): void {
    this.peak = this.mergeLoad = 0;
    this.lastChainStop = this.lastBurst = -9;
    this.bossQuiet = false;
    this.p.fill(0);
    this.waves.length = 0;
    this.blasts.length = 0;
    this.bolts.length = 0;
    this.lights.length = 0;
    this.timers.length = 0;
    this.deliveries.length = 0;
    this.hitstop = this.slowLeft = this.shakeAmp = this.shakeX = this.shakeY = 0;
    this.punch = this.punchV = this.flashK = this.hush = this.hushTarget = this.caK = this.coreKick = 0;
    this.slowScale = 1;
    this.sayPri = this.sayLeft = 0;
    this.bossHit = 0;
    this.alive = 0;
  }

  // ── 読み取り ──
  getSimTimeScale(): number {
    if (this.reduced) return 1;
    if (this.hitstop > 0) return 0;
    // ボスが割れる直前は、時間ごと息を止める
    if (this.bossQuiet) return 0.5;
    return this.slowLeft > 0 ? this.slowScale : 1;
  }
  getShakeOffset(): Readonly<{ x: number; y: number }> {
    return { x: this.shakeX, y: this.shakeY };
  }
  getActiveFullWaves(): readonly Readonly<{ x: number; y: number; r: number; alpha: number }>[] {
    return this.waves
      .filter((w) => w.full)
      .map((w) => ({ x: w.x, y: w.y, r: ArcadeEffects.waveRadius(w), alpha: 1 - Math.max(0, w.age) / w.life }));
  }
  static waveRadius(w: Wave): number {
    const t = Math.min(1, Math.max(0, w.age) / w.life);
    return w.r0 + (w.r1 - w.r0) * (1 - (1 - t) * (1 - t) * (1 - t));
  }
  getZoom(): number {
    return 1 + this.punch;
  }
  getHush(): number {
    return this.hush;
  }
  getCa(): number {
    return this.caK;
  }
  getCoreKick(): number {
    return this.coreKick;
  }
  getFlash(): Readonly<{ k: number; rgb: Rgb; x: number; y: number }> {
    return { k: this.flashK, rgb: this.flashRgb, x: this.flashX, y: this.flashY };
  }
  getAlive(): number {
    return this.alive;
  }

  // ── 道具 ──
  private rand(): number {
    let x = this.rng | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x;
    return (x >>> 0) / 4294967296;
  }

  emit(kind: number, x: number, y: number, vx: number, vy: number, life: number, size: number, c: Rgb, drag: number, k = 1): void {
    const o = this.head * F;
    this.head = (this.head + 1) % MAX_PARTICLES;
    const p = this.p;
    // 点の粒は途中で消さない（着くまでが気持ちよさ）
    if (p[o + 4]! > 0 && p[o + 11]! >= PK.mote && p[o + 11] !== PK.casing && kind !== PK.mote && kind !== PK.xp) return;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = vx;
    p[o + 3] = vy;
    p[o + 4] = life;
    p[o + 5] = life;
    p[o + 6] = size;
    p[o + 7] = c[0] * k;
    p[o + 8] = c[1] * k;
    p[o + 9] = c[2] * k;
    p[o + 10] = drag;
    p[o + 11] = kind;
    p[o + 12] = this.rand();
    p[o + 13] = this.rand() * TAU;
  }

  private n(count: number): number {
    const load = this.alive / MAX_PARTICLES;
    return Math.ceil(count * this.quality * (this.reduced ? 0.4 : 1) * (load > 0.5 ? 1.5 - load : 1));
  }

  burst(kind: number, x: number, y: number, count: number, c: Rgb, v0: number, v1: number, s0: number, s1: number, l0: number, l1: number, drag: number, k = 1): void {
    for (let i = this.n(count); i > 0; i--) {
      const a = this.rand() * TAU;
      const v = v0 + (v1 - v0) * Math.pow(this.rand(), 1.4);
      const jr = this.rand() * 8;
      this.emit(kind, x + Math.cos(a) * jr, y + Math.sin(a) * jr, Math.cos(a) * v, Math.sin(a) * v, l0 + (l1 - l0) * this.rand(), s0 + (s1 - s0) * this.rand(), c, drag, k);
    }
  }

  /** 点の粒。はじけて、少し漂い、スコアへ吸い込まれる */
  motes(x: number, y: number, count: number, spread: number, c: Rgb = GOLD, hang = 0): void {
    for (let i = this.n(count); i > 0; i--) {
      const a = this.rand() * TAU;
      const v = spread * (0.35 + 0.65 * this.rand());
      this.emit(PK.mote, x, y, Math.cos(a) * v, Math.sin(a) * v, 2.6 + hang * (0.4 + 0.6 * this.rand()), 5.5 + this.rand() * 4, c, hang > 0 ? 2.6 : 4.2);
    }
  }

  private wave(x: number, y: number, r0: number, r1: number, life: number, width: number, rgb: Rgb, full = false, delay = 0): void {
    if (this.waves.length > 40) this.waves.shift();
    this.waves.push({ x, y, r0, r1, age: -delay, life, width, rgb, full });
  }
  blast(x: number, y: number, r0: number, r1: number, life: number, rgb: Rgb = [1, 1, 1], shell = false, delay = 0): void {
    if (this.blasts.length > 46) this.blasts.shift();
    this.blasts.push({ x, y, r0, r1, age: -delay, life, seed: this.rand(), shell, rgb });
  }
  private light(x: number, y: number, power: number, reach: number, life: number, rgb: Rgb): void {
    if (this.lights.length > 10) this.lights.shift();
    this.lights.push({ x, y, age: 0, life, power, reach, rgb });
  }
  private stop(sec: number): void {
    if (!this.reduced) this.hitstop = Math.max(this.hitstop, sec);
  }
  private slow(scale: number, sec: number): void {
    if (this.reduced) return;
    this.slowScale = this.slowLeft > 0 ? Math.min(this.slowScale, scale) : scale;
    this.slowLeft = Math.max(this.slowLeft, sec);
  }
  private shake(px: number): void {
    this.shakeAmp = Math.max(this.shakeAmp, px * (this.reduced ? 0.18 : 1));
  }
  private kick(v: number): void {
    if (!this.reduced) this.punchV += v;
  }
  /** 強い光は 0.34 秒に 1 回まで（1 秒 3 回を越えない） */
  private flash(k: number, rgb: Rgb, x: number, y: number): void {
    const near = this.time - this.lastFlash < 0.34;
    if (k > 0.3 && !near) this.lastFlash = this.time;
    const v = k * (this.reduced ? 0.25 : 1) * (near && k > 0.3 ? 0.3 : 1);
    if (v < this.flashK) return;
    this.flashK = v;
    this.flashRgb = rgb;
    this.flashX = x;
    this.flashY = y;
  }
  private later(sec: number, fn: () => void): void {
    this.timers.push({ at: this.time + sec, fn });
  }
  private deliver(points: number, sec = 0.66): void {
    if (points > 0) this.deliveries.push({ at: this.time + sec, points });
  }
  private say(text: string, sub: string, tone: CalloutTone, pri: number, life: number, size = 1): void {
    if (this.sayLeft > 0 && pri < this.sayPri) return;
    if (this.sayLeft > 0 && pri === this.sayPri && this.sayAge < 0.12) return;
    this.sayPri = pri;
    this.sayLeft = life;
    this.sayAge = 0;
    this.cb.onCallout?.({ text, sub, tone, pri, life, size });
  }

  // ── 出来事 ──
  handleEvents(events: readonly ArcadeEvent[], snapshot: ArcadeSnapshot): void {
    for (const e of events) this.one(e, snapshot);
  }

  private shatter(x: number, y: number, tier: Tier, motes: number): void {
    const rock = TIER_ROCK[tier]!;
    const glow = TIER_LIGHT[tier]!;
    const R = TIER_RADII[tier]!;
    this.burst(PK.shard, x, y, 5 + tier * 3, rock, 70, 330, R * 0.16, R * 0.42, 0.35, 0.85, 2.4);
    this.burst(PK.spark, x, y, 8 + tier * 3, glow, 160, 560, 2.2, 4.6, 0.16, 0.42, 3.4);
    this.blast(x, y, R * 0.7, R * 2.1, 0.42);
    this.motes(x, y, motes, 260 + tier * 40);
  }

  private bigBoom(x: number, y: number, k: number, rgb: Rgb, alt: Rgb): void {
    // k = 1 で盤面の半分、2 で画面いっぱい
    for (let i = 0; i < 4 + k * 3; i++) {
      const a = this.rand() * TAU;
      const d = this.rand() * 95 * k;
      this.blast(x + Math.cos(a) * d, y + Math.sin(a) * d, 30 * k, (95 + this.rand() * 110) * k, 0.55 + this.rand() * 0.55 * k, [1, 1, 1], false, this.rand() * 0.12);
    }
    this.blast(x, y, 40, 330 * k, 1.0 + k * 0.5, rgb, true);
    this.blast(x, y, 20, 230 * k, 0.9 + k * 0.35, alt, true, 0.05);
    this.burst(PK.spark, x, y, 90 * k, rgb, 260, 1250 * Math.sqrt(k), 3, 7.5, 0.35, 1.05, 2.1);
    this.burst(PK.spark, x, y, 40 * k, WHITE, 400, 1500 * Math.sqrt(k), 2.4, 5, 0.25, 0.7, 2.3);
    this.burst(PK.shard, x, y, 20 * k, [0.34, 0.25, 0.2], 130, 620 * Math.sqrt(k), 7, 24, 0.7, 1.6, 1.3);
    this.burst(PK.smoke, x, y, 9 * k, [0.16, 0.10, 0.08], 30, 190 * k, 46 * k, 92 * k, 0.9, 1.8, 1.8);
    this.light(x, y, 5.5 * k, 360 * k, 0.9 + k * 0.3, rgb);
  }

  private one(ev: ArcadeEvent, snap: ArcadeSnapshot): void {
    const x = ev.x ?? 0;
    const y = ev.y ?? 0;
    const tier = (ev.tier ?? 0) as Tier;
    const busyHole = snap.holes.length > 0;
    switch (ev.kind) {
      case 'shot': {
        const a = Math.atan2(-y, -x);
        const c = TIER_LIGHT[tier]!;
        const cnt = ev.auto ? 4 : 6;
        for (let i = this.n(cnt); i > 0; i--) {
          const b = a + (this.rand() - 0.5) * 0.9;
          const v = 120 + this.rand() * 380;
          this.emit(PK.spark, x, y, Math.cos(b) * v, Math.sin(b) * v, 0.1 + this.rand() * 0.14, 2.6, c, 3);
        }
        this.wave(x, y, 10, ev.auto ? 26 : 34, 0.16, 5, c);
        if (ev.auto) {
          const s = a + Math.PI / 2;
          this.emit(PK.casing, x, y, Math.cos(s) * 130 - Math.cos(a) * 70, Math.sin(s) * 130 - Math.sin(a) * 70, 0.75, 4.2, [1.1, 0.72, 0.22], 1.2);
        }
        break;
      }
      case 'land':
        this.burst(PK.ember, x, y, 3, [0.5, 0.48, 0.44], 30, 120, 2, 4, 0.15, 0.3, 4);
        break;
      case 'merge': {
        const res = (ev.resultTier ?? tier) as Tier;
        const c = TIER_LIGHT[res]!;
        const R = TIER_RADII[res]!;
        const chain = ev.chain ?? 1;
        const big = ev.weight >= 2 || chain >= 2;
        // 同時に合体が重なるほど、1 つずつの光を小さくする（白い塊にしない）
        this.mergeLoad += 1;
        const q = 1 / (1 + this.mergeLoad * 0.34);
        if (ev.by === 'slam' && ev.fromPoints) {
          // 引き合った 2 つを、青白い線で結ぶ
          for (const f of ev.fromPoints) this.bolts.push({ x0: f.x, y0: f.y, x1: x, y1: y, age: 0, life: 0.26, width: 10, rgb: ICE });
        } else if (ev.fromPoints && big) {
          for (const f of ev.fromPoints) this.bolts.push({ x0: f.x, y0: f.y, x1: x, y1: y, age: 0, life: 0.32, width: 9 + chain * 2, rgb: c });
        }
        this.wave(x, y, R * 0.9, Math.min(R * (big ? 2.6 : 1.9), R + 105), big ? 0.38 : 0.26, (big ? 8 : 6) * (0.45 + 0.55 * q), c);
        this.burst(PK.spark, x, y, ((big ? 12 + Math.min(8, chain) * 3 : 7) + res) * (0.4 + 0.6 * q), c, 120, big ? 620 : 340, 2.2, big ? 5.5 : 4, 0.16, big ? 0.55 : 0.34, 3);
        this.burst(PK.ember, x, y, 3 + res, c, 30, 160, 3, 7, 0.25, 0.6, 2.4, 0.7);
        this.light(x, y, (0.9 + Math.min(4, res) * 0.15 + (big ? 0.4 : 0)) * q, 110 + Math.min(5, res) * 20, 0.32, c);
        this.motes(x, y, big ? 3 + Math.min(9, chain) : 2, 200);
        // カードの粒。手で起こした合体ほど多い
        if (!snap.gauge.ready) this.xp(x, y, ev.auto ? 1 : Math.min(4, 1 + chain));
        if (res >= 6) {
          this.blast(x, y, R * 0.9, R * 2.3, 0.6, [c[0] * 0.45, c[1] * 0.45, c[2] * 0.45], true);
          this.shake(5);
        }
        if (chain >= 3) {
          // 止まりは見せ場の合図。続けて起きても 1 秒に 1 回まで（遊びの流れを止めない）
          if (this.time - this.lastChainStop > 1) {
            this.lastChainStop = this.time;
            this.stop(0.05);
            this.slow(0.8, 0.16);
          }
          this.shake(Math.min(7, 2 + chain * 0.5));
          this.kick((0.12 + Math.min(10, chain) * 0.03) * (0.3 + 0.7 * q));
          this.cb.onHaptic?.(22);
          this.cb.onCombo?.(chain);
        } else this.cb.onHaptic?.(big ? 15 : 10);
        break;
      }
      case 'chainEnd': {
        const pts = ev.points ?? 0;
        const chain = ev.chain ?? 1;
        if (pts > 0 && chain >= 2) {
          this.deliver(pts);
          this.motes(x, y, 6 + chain * 3, 300);
          if (chain >= 3) this.cb.onComboEnd?.(chain, pts);
          if (chain >= 4) this.cb.onMoment?.('chainEnd', pts, 0.05);
        }
        break;
      }
      case 'destroy': {
        const gun = ev.by === 'laser' || ev.by === 'starfan';
        this.shatter(x, y, tier, 4 + tier * 2);
        this.wave(x, y, 8, TIER_RADII[tier]! * 2.4, 0.24, 8, gun ? ICE : FIRE);
        this.light(x, y, 1.6, 120, 0.22, gun ? ICE : FIRE);
        this.deliver(ev.points ?? 0, 0.55);
        if (!gun) this.shake(1.6);
        break;
      }
      case 'explosion': {
        const n = ev.count ?? 1;
        if (ev.by === 'starfan' && ev.weight === 1) {
          // 扇: 核から、撃った向きへ金の光が走り抜ける
          const a = Math.atan2(y, x);
          for (let i = -2; i <= 2; i++) {
            const b = a + i * 0.13;
            const L = 500 - Math.abs(i) * 46;
            this.bolts.push({ x0: Math.cos(b) * 56, y0: Math.sin(b) * 56, x1: Math.cos(b) * L, y1: Math.sin(b) * L, age: -Math.abs(i) * 0.02, life: 0.3, width: 26 - Math.abs(i) * 5, rgb: GOLD });
          }
          for (let i = this.n(16 + Math.min(14, n * 2)); i > 0; i--) {
            const b = a + (this.rand() - 0.5) * 0.7;
            const q = 80 + this.rand() * 360;
            const v = 300 + this.rand() * 700;
            this.emit(PK.spark, Math.cos(b) * q, Math.sin(b) * q, Math.cos(b) * v, Math.sin(b) * v, 0.18 + this.rand() * 0.3, 4.2, GOLD, 2);
          }
          this.light(x, y, 1.6, 260, 0.3, GOLD);
          this.shake(3);
          break;
        }
        if (ev.weight === 3) {
          // 最初のはじけ: ここから降り出す
          this.peak = Math.max(this.peak, 0.6);
          this.stop(0.06);
          this.wave(x, y, 16, 760, 0.8, 30, GOLD, true);
          this.bigBoom(x, y, 0.8, [2.6, 1.05, 0.2], [0.9, 1.3, 2.4]);
          this.flash(0.5, [1.7, 1.1, 0.45], x, y);
          this.motes(x, y, 40, 620, GOLD, 0.4);
          this.deliver(ev.points ?? 0, 0.9);
          this.shake(10);
          this.kick(0.7);
          break;
        }
        if (ev.by === 'slam') {
          // 大技の押しつぶし: 星が核の側へ薄くつぶれて砕ける
          const r0 = Math.hypot(x, y) || 1;
          this.wave(x, y, 130, 8, 0.2, 22, ICE);
          this.wave(x, y, 12, 190, 0.4, 16, [1.3, 2.1, 2.8], false, 0.16);
          for (let i = this.n(26); i > 0; i--) {
            const v = 260 + this.rand() * 760;
            const s = (this.rand() - 0.5) * 520;
            this.emit(PK.spark, x, y, (-x / r0) * v - (y / r0) * s, (-y / r0) * v + (x / r0) * s, 0.25 + this.rand() * 0.35, 5, ICE, 1.6);
          }
          this.light(x, y, 2.4, 220, 0.35, ICE);
          this.shake(6);
          break;
        }
        if (ev.weight === 2) {
          // 誘爆のまとめ: 巻き込んだ数だけ、輪と点の雨が大きくなる
          const k = Math.min(1, n / 14);
          this.blast(x, y, 30, 150 + k * 130, 0.75, [2.4, 0.85, 0.16], true);
          this.wave(x, y, 30, 230 + k * 240, 0.5, 18 + k * 10, FIRE, k > 0.6);
          this.burst(PK.spark, x, y, 20 + k * 34, FIRE, 260, 900, 2.8, 6.4, 0.25, 0.6, 2.4);
          this.motes(x, y, 8 + k * 22, 480, GOLD, 0.25);
          this.light(x, y, 2 + k, 260, 0.4, FIRE);
          this.shake(5 + k * 5);
          this.kick(0.15 + k * 0.3);
          this.cb.onHaptic?.(22);
          break;
        }
        this.blast(x, y, 24, 105, 0.5);
        this.blast(x + 22, y - 16, 14, 66, 0.42, [1, 1, 1], false, 0.05);
        this.blast(x - 20, y + 18, 14, 60, 0.46, [1, 1, 1], false, 0.09);
        this.wave(x, y, 14, 150, 0.34, 16, FIRE);
        this.burst(PK.spark, x, y, 24, FIRE, 200, 720, 2.6, 6, 0.2, 0.5, 2.8);
        this.burst(PK.smoke, x, y, 3, [0.1, 0.085, 0.08], 20, 90, 24, 42, 0.6, 1.1, 2);
        this.light(x, y, 3, 190, 0.4, FIRE);
        this.shake(5);
        this.cb.onHaptic?.(18);
        break;
      }
      case 'cometHit': {
        ev.fromPoints?.forEach((f, i) => this.bolts.push({ x0: f.x, y0: f.y, x1: x, y1: y, age: 0, life: 0.5, width: 20, rgb: RAINBOW_LIGHT[i % 7]! }));
        RAINBOW_LIGHT.forEach((c, i) => {
          this.burst(PK.spark, x, y, 9, c, 220, 900, 3, 7, 0.3, 0.75, 2.4);
          if (i % 3 === 0) this.wave(x, y, 16, 110 + i * 34, 0.4 + i * 0.05, 11, c);
        });
        this.light(x, y, 4, 260, 0.5, WHITE);
        this.stop(0.055);
        this.shake(7);
        this.kick(0.3);
        this.flash(0.12, WHITE, x, y);
        this.motes(x, y, 22, 420);
        this.deliver(ev.points ?? 0);
        if ((ev.points ?? 0) >= 40000 && !busyHole) this.say(`+${shortPoints(ev.points ?? 0)}`, '虹の彗星', 'gold', 2, 0.9, 0.95);
        this.cb.onHaptic?.(25);
        break;
      }
      case 'holeOpen':
        this.wave(x, y, 260, 20, 0.45, 16, FIRE);
        this.burst(PK.spark, x, y, 26, FIRE, 90, 420, 2.4, 5, 0.25, 0.55, 2.4);
        this.shake(6);
        this.kick(-0.35);
        this.caK = Math.max(this.caK, 0.006);
        break;
      case 'holeEat': {
        const c = TIER_LIGHT[tier]!;
        this.burst(PK.spark, x, y, 8 + tier * 2, c, 180, 620, 2.4, 5.4, 0.16, 0.4, 2.6);
        this.wave(x, y, 130 + tier * 12, 26, 0.22, 9, c);
        this.shake(1.5 + tier * 1.1);
        this.kick(0.05 + tier * 0.03);
        break;
      }
      case 'holeMash':
        this.wave(x, y, 36, 210, 0.3, 14, [1.9, 0.9, 0.3]);
        this.burst(PK.spark, x, y, 12, [2.4, 1.3, 0.5], 260, 820, 2.4, 5.4, 0.14, 0.34, 2.4);
        this.shake(4.5);
        this.kick(0.16);
        this.caK = Math.max(this.caK, 0.004);
        this.cb.onHaptic?.(14);
        break;
      case 'holeCollapse':
        // ため: 0.15 秒で点までつぶれ、0.15 秒だけ何も無くなる（音の無音と同じ所）
        this.wave(x, y, 420, 8, 0.16, 22, WHITE);
        this.hitstop = this.slowLeft = 0;
        this.kick(-0.5);
        this.later(0.15, () => {
          this.hushTarget = 1;
        });
        this.later(0.7, () => {
          this.hushTarget = 0;
        });
        break;
      case 'holeBurst': {
        const pts = ev.points ?? 0;
        const twin = this.time - this.lastBurst < 0.25;
        this.lastBurst = this.time;
        const k = Math.min(1.7, 1 + (ev.count ?? 0) * 0.03) * (twin ? 0.6 : 1);
        this.peak = 1;
        this.hushTarget = 0;
        this.hush = 0;
        this.stop(0.12);
        this.slow(0.5, 0.42);
        this.shake(14);
        this.kick(1.1);
        this.caK = 0.016;
        this.flash(1.1, [1.7, 1.25, 0.75], x, y);
        this.wave(x, y, 20, 900, 0.95, 34, GOLD, true);
        this.wave(x, y, 10, 560, 0.7, 18, WHITE, true, 0.05);
        this.wave(x, y, 10, 420, 0.8, 12, FIRE, false, 0.14);
        this.bigBoom(x, y, k, [2.6, 1.05, 0.2], [0.9, 1.3, 2.4]);
        // 点の雨: ためた点が噴き上がってスコアへ流れ込む
        for (let i = 0; i < 6; i++) this.later(0.05 + i * 0.09, () => this.motes(x, y, 30 + (ev.count ?? 0) * 2, 760 - i * 60, GOLD, 0.5));
        this.deliver(pts, 1.15);
        if (pts > 0) this.say(`+${shortPoints(pts)}`, '', 'gold', 3, 1.5, 1.55);
        this.cb.onMoment?.('holeBurst', pts, 0.2);
        this.cb.onHaptic?.([35, 25, 50]);
        break;
      }
      case 'slam':
        this.stop(0.12);
        this.slow(0.45, 0.42);
        this.shake(13);
        this.kick(-0.9);
        this.caK = 0.013;
        this.wave(0, 0, 760, 44, 0.27, 40, ICE, true);
        this.wave(0, 0, 560, 40, 0.25, 18, ICE);
        this.wave(0, 0, 44, 700, 0.6, 30, [1.4, 2.2, 2.9], true, 0.26);
        this.later(0.26, () => {
          this.peak = Math.max(this.peak, 0.6);
          this.flash(0.34, [0.5, 1.2, 2.0], 0, 0);
          this.burst(PK.spark, 0, 0, 70, ICE, 300, 1300, 3, 7, 0.3, 0.8, 2);
        });
        for (const b of snap.bodies) {
          const d = Math.hypot(b.x, b.y) || 1;
          for (let i = this.n(3); i > 0; i--) this.emit(PK.spark, b.x, b.y, (-b.x / d) * (300 + this.rand() * 700), (-b.y / d) * (300 + this.rand() * 700), 0.2 + this.rand() * 0.25, 4, ICE, 0.5);
        }
        this.light(0, 0, 6, 420, 0.8, ICE);
        this.later(0.26, () => this.kick(1.2));
        this.say('重力崩壊', '', 'ice', 3, 0.95, 1);
        this.cb.onHaptic?.([40, 20, 45]);
        break;
      case 'offer':
        // 札が台に叩きつけられる瞬間（音の山と同じ 0.15 秒後）
        this.later(0.15, () => {
          this.shake(9);
          this.kick(-0.5);
          this.cb.onHaptic?.(25);
        });
        break;
      case 'evolve': {
        this.stop(0.12);
        this.peak = 0.8;
        this.shake(13);
        this.kick(1.1);
        this.caK = 0.014;
        this.flash(1.0, [2.0, 1.35, 0.35], 0, 0);
        this.wave(0, 0, 30, 900, 0.9, 40, GOLD, true);
        this.wave(0, 0, 20, 620, 0.7, 20, WHITE, true, 0.08);
        this.blast(0, 0, 40, 620, 1.5, [2.7, 0.9, 0.12], true);
        for (let i = 0; i < 5; i++) this.later(i * 0.1, () => this.burst(PK.spark, 0, 0, 46, GOLD, 300, 1500, 3, 7, 0.5, 1.2, 1.5));
        this.light(0, 0, 7, 600, 1.2, GOLD);
        this.say(ev.card ? CARD_CATALOG[ev.card].name : '進化', '', 'gold', 4, 1.5, 1.15);
        this.cb.onMoment?.('evolve', 250000, 0.25);
        this.cb.onHaptic?.([30, 30, 60]);
        break;
      }
      case 'overdrive':
        this.stop(0.14);
        this.peak = 0.7;
        this.slow(0.5, 0.4);
        this.shake(16);
        this.kick(1.2);
        this.caK = 0.016;
        this.flash(0.9, [2.2, 0.5, 0.12], 0, 0);
        this.wave(0, 0, 44, 900, 0.85, 40, RED, true);
        this.wave(0, 0, 30, 640, 0.6, 20, WHITE, true, 0.07);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU + this.rand() * 0.3;
          const d = 270 + this.rand() * 150;
          this.blast(Math.cos(a) * d, Math.sin(a) * d, 20, 55 + this.rand() * this.rand() * 170, 0.7, [1, 1, 1], false, 0.06 + this.rand() * 0.16);
        }
        this.burst(PK.spark, 0, 0, 150, RED, 400, 1500, 3, 7, 0.4, 0.9, 1.5);
        this.light(0, 0, 7, 500, 0.9, RED);
        this.say('暴走', '', 'danger', 3, 1.1, 1.35);
        this.cb.onHaptic?.(45);
        break;
      case 'supernova': {
        const pts = ev.points ?? 0;
        // 音の頭と同じ瞬間に爆発し、残骸の殻が残る
        this.peak = 1;
        this.stop(0.2);
        this.slow(0.32, 0.95);
        this.shake(20);
        this.caK = 0.02;
        this.wave(x, y, 10, 1150, 1.25, 46, WHITE, true, 0);
        this.wave(x, y, 10, 820, 1.05, 30, GOLD, true, 0.1);
        this.wave(x, y, 10, 560, 0.95, 22, ICE, true, 0.2);
        this.light(x, y, 9, 700, 1.9, [2.4, 2.0, 1.5]);
        this.star(x, y, 1);
        this.later(0, () => {
          this.flash(1.3, [2.1, 1.5, 0.85], x, y);
          this.kick(1.7);
          this.bigBoom(x, y, 2, [2.7, 1.2, 0.3], [0.5, 1.2, 2.8]);
          this.blast(x, y, 60, 760, 2.5, [2.2, 0.55, 0.9], true, 0.1);
        });
        for (let i = 0; i < 7; i++) this.later(0.3 + i * 0.1, () => this.motes(x, y, 42, 900 - i * 60, GOLD, 0.7));
        this.deliver(pts, 1.5);
        this.later(0.16, () => this.say('超新星', pts > 0 ? `+${shortPoints(pts)}` : '', 'gold', 4, 1.9, 1.3));
        this.cb.onMoment?.('supernova', pts, 0.42);
        this.cb.onHaptic?.([60, 30, 80]);
        break;
      }
      case 'overLimitStart':
        this.wave(0, 0, 300, 380, 0.5, 16, RED);
        this.shake(3);
        break;
      case 'swarmWarn':
        this.shake(7);
        this.say('大群', '', 'danger', 3, 1.3, 1.25);
        this.cb.onHaptic?.([20, 40, 20, 40, 30]);
        break;
      case 'swarmStart':
        this.shake(10);
        this.kick(-0.5);
        break;
      case 'bossWarn':
        this.shake(8);
        this.say('巨星、来る', '', 'danger', 4, 1.5, 1);
        this.cb.onHaptic?.([60, 60, 60]);
        break;
      case 'bossAppear':
        this.shake(14);
        this.kick(-0.9);
        this.wave(x, y, 60, 700, 0.9, 34, RED, true);
        break;
      case 'bossHit': {
        const b = snap.boss;
        const bx = b?.x ?? x;
        const by = b?.y ?? y;
        const d = Math.hypot(x - bx, y - by) || 1;
        const nx = (x - bx) / d;
        const ny = (y - by) / d;
        this.bossHit = Math.max(this.bossHit, 0.75);
        if (this.bossR > 0) {
          this.bossHitX = (x - this.bossX) / this.bossR;
          this.bossHitY = (y - this.bossY) / this.bossR;
        } else {
          this.bossHitX = nx;
          this.bossHitY = ny;
        }
        for (let i = this.n(7); i > 0; i--) {
          const a = Math.atan2(ny, nx) + (this.rand() - 0.5) * 1.7;
          const v = 160 + this.rand() * 560;
          this.emit(PK.spark, x, y, Math.cos(a) * v, Math.sin(a) * v, 0.2 + this.rand() * 0.35, 4.4, FIRE, 2.2);
          if (i % 3 === 0) this.emit(PK.shard, x, y, Math.cos(a) * v * 0.6, Math.sin(a) * v * 0.6, 0.6 + this.rand() * 0.5, 5 + this.rand() * 10, [0.26, 0.2, 0.18], 1.4);
        }
        this.blast(x, y, 10, 44 + this.rand() * 22, 0.34);
        this.light(x, y, 1.9, 150, 0.2, FIRE);
        this.shake(3);
        break;
      }
      case 'bossBreak': {
        const pts = ev.points ?? 0;
        const bx = this.bossR > 0 ? (this.bossX + x) / 2 : x;
        const by = this.bossR > 0 ? (this.bossY + y) / 2 : y;
        this.bossQuiet = false;
        this.hush = this.hushTarget = 0;
        this.peak = 1;
        this.stop(0.2);
        this.slow(0.3, 1.0);
        this.shake(26);
        this.caK = 0.026;
        this.star(bx, by, 1.5);
        this.wave(bx, by, 10, 1400, 1.3, 60, WHITE, true, 0);
        this.wave(bx, by, 10, 1000, 1.2, 40, FIRE, true, 0.12);
        this.wave(bx, by, 10, 700, 1.1, 30, GOLD, true, 0.26);
        this.light(bx, by, 9, 900, 2.0, [2.6, 1.5, 0.6]);
        this.flash(1.25, [1.9, 1.15, 0.5], bx, by);
        this.kick(2.1);
        this.bigBoom(bx, by, 2.4, [2.9, 0.95, 0.16], [2.6, 1.5, 0.5]);
        // 殻が大きな塊のまま飛び散る
        const R = this.bossR || 200;
        for (let i = this.n(34); i > 0; i--) {
          const a = this.rand() * TAU;
          const d = R * Math.sqrt(this.rand());
          const v = 160 + this.rand() * 620;
          this.emit(PK.shard, this.bossX + Math.cos(a) * d, this.bossY + Math.sin(a) * d, Math.cos(a) * v, Math.sin(a) * v, 1.3 + this.rand() * 1.5, 22 + this.rand() * this.rand() * 74, [0.3, 0.21, 0.17], 0.7);
        }
        this.burst(PK.shard, bx, by, 70, [0.36, 0.26, 0.21], 180, 1250, 8, 30, 1.0, 2.3, 0.8);
        this.blast(bx, by, 80, 950, 2.8, [2.6, 0.7, 0.16], true, 0.06);
        for (let i = 0; i < 10; i++) this.later(0.12 + i * 0.1, () => this.motes(bx, by, 52, 1150 - i * 80, GOLD, 1.0));
        this.deliver(pts, 1.9);
        this.later(0.16, () => this.say('粉砕', pts > 0 ? `+${shortPoints(pts)}` : '', 'gold', 5, 2.1, 1.6));
        this.cb.onMoment?.('bossBreak', pts * 1.5, 0.3);
        this.cb.onHaptic?.([80, 40, 120]);
        break;
      }
      case 'bossEscape':
        this.shake(12);
        this.flash(0.4, [1.6, 0.2, 0.05], 0, 0);
        this.say('逃げられた', '', 'danger', 3, 1.2, 0.9);
        break;
      case 'finaleStart':
        this.stop(0.14);
        this.shake(14);
        this.kick(-0.8);
        this.wave(0, 0, 900, 44, 0.8, 40, GOLD, true);
        this.caK = 0.01;
        this.say('そこまで', '', 'plain', 4, 1.2, 1.1);
        break;
      case 'finaleEat': {
        const c = TIER_LIGHT[tier]!;
        this.coreKick = Math.min(1.2, this.coreKick + 0.3);
        // 1 個ごとの輪は出さない（重なると的のような縞になる）。飛び散る光の筋と、点の粒で数を見せる
        this.burst(PK.spark, 0, 0, 12 + tier * 5, c, 420, 1250, 3, 7.5, 0.25, 0.65, 2);
        if (tier >= 5) this.wave(0, 0, 60, 420 + tier * 30, 0.5, 20, c);
        this.motes(0, 0, 4 + tier * 2, 620);
        this.light(0, 0, 2.0, 300, 0.25, c);
        this.shake(2 + tier * 0.8);
        break;
      }
      case 'over':
        this.peak = 1;
        this.hush = this.hushTarget = 0;
        this.shake(18);
        this.kick(1.6);
        this.flash(1.0, [1.9, 1.35, 0.6], 0, 0);
        this.star(0, 0, 1.3);
        this.wave(0, 0, 30, 1300, 1.1, 50, WHITE, true);
        this.wave(0, 0, 20, 900, 1.1, 36, GOLD, true, 0.1);
        this.bigBoom(0, 0, 2, GOLD, [2.6, 0.9, 0.2]);
        for (let i = 0; i < 6; i++) this.later(0.05 + i * 0.1, () => this.burst(PK.ember, 0, 0, 40, GOLD, 200, 1400, 4, 9, 0.8, 1.6, 1));
        break;
      default:
        break;
    }
  }

  /** 結果の画面の祝い。座標は画面の px */
  cheer(x: number, y: number, k: number): void {
    const c = [GOLD, [2.6, 0.7, 0.16], [2.3, 2.1, 1.6]] as const;
    this.burst(PK.spark, x, y, 60 * k, c[0], 200, 980 * k, 2.6, 6, 0.4, 1.1, 2.2);
    this.burst(PK.spark, x, y, 34 * k, c[1], 160, 760 * k, 2.6, 6, 0.4, 1.2, 2.2);
    this.burst(PK.ember, x, y, 24 * k, c[2], 90, 420 * k, 2, 5, 0.6, 1.5, 1.6);
    this.wave(x, y, 12, 240 * k, 0.6, 16 * k, GOLD);
    this.blast(x, y, 16, 120 * k, 0.7, [2.2, 0.8, 0.15], true);
  }

  /** 爆発の金の光が引いて、結果の画面が現れる */
  dawn(x: number, y: number): void {
    this.lastFlash = -9;
    this.flash(0.95, [1.9, 1.25, 0.45], x, y);
  }

  /** カードへ飛ぶ粒 */
  private xp(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = this.rand() * TAU;
      const v = 130 + this.rand() * 190;
      this.emit(PK.xp, x, y, Math.cos(a) * v, Math.sin(a) * v, 2.6, 6 + this.rand() * 2.5, [1.5, 1.42, 1.2], 4.2);
    }
  }

  /** 見えているボスの大きさと場所（計算の当たりより大きく、外側へそびえる） */
  setBossBody(x: number, y: number, r: number): void {
    this.bossX = x;
    this.bossY = y;
    this.bossR = r;
  }

  /** 十字の光。爆発と同時に 1 回だけ */
  private star(x: number, y: number, k: number): void {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI + 0.12;
      const L = (i % 2 === 0 ? 620 : 300) * k;
      this.bolts.push({ x0: x - Math.cos(a) * L, y0: y - Math.sin(a) * L, x1: x + Math.cos(a) * L, y1: y + Math.sin(a) * L, age: 0, life: 0.4, width: 46 * k, rgb: [3.4, 2.9, 2.2], star: true });
    }
  }

  // ── 時間 ──
  update(dt: number, snap: ArcadeSnapshot): void {
    this.time += dt;
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i]!;
      if (this.time >= t.at) {
        this.timers.splice(i, 1);
        t.fn();
      }
    }
    for (let i = this.deliveries.length - 1; i >= 0; i--) {
      const d = this.deliveries[i]!;
      if (this.time >= d.at) {
        this.deliveries.splice(i, 1);
        this.cb.onScoreArrive?.(d.points);
      }
    }
    this.mergeLoad *= Math.exp(-dt * 7);
    this.peak *= Math.exp(-dt * 1.9);
    const quiet = snap.boss?.stage === 'breaking';
    if (quiet && !this.bossQuiet) {
      this.stop(0.1);
      this.kick(-0.9);
      this.hushTarget = 0.72;
    }
    if (!quiet && this.bossQuiet) this.hushTarget = 0;
    // 締めの最後: 全部食べ終えたら、はじけるまで静まる
    if (snap.phase === 'finale') this.hushTarget = snap.bodies.length === 0 ? 0.6 : 0;
    this.bossQuiet = quiet;
    let rest = dt;
    if (this.hitstop > 0) {
      const used = Math.min(this.hitstop, rest);
      this.hitstop -= used;
      if (this.hitstop < 1e-6) this.hitstop = 0;
      rest -= used;
    }
    if (this.slowLeft > 0) this.slowLeft = Math.max(0, this.slowLeft - rest);
    this.sayAge += dt;
    if (this.sayLeft > 0) this.sayLeft = Math.max(0, this.sayLeft - dt);

    // 揺れ
    let rumble = 0;
    for (const h of snap.holes) rumble = Math.max(rumble, h.stage === 'eating' ? 0.8 + h.frenzy * 5.5 : 0);
    if (snap.swarm) rumble = Math.max(rumble, snap.swarm.stage === 'warning' ? 3.2 : 2.2);
    if (this.bossQuiet) rumble = Math.max(rumble, 3.5);
    if (snap.heat > 80) rumble = Math.max(rumble, (snap.heat - 80) * 0.12);
    if (this.reduced) rumble *= 0.15;
    const amp = this.shakeAmp + (snap.phase === 'playing' ? rumble : 0);
    if (amp > 0.05) {
      const a = this.rand() * TAU;
      this.shakeX = Math.cos(a) * amp;
      this.shakeY = Math.sin(a) * amp;
    } else this.shakeX = this.shakeY = 0;
    this.shakeAmp *= Math.exp(-dt * 7);
    if (this.shakeAmp < 0.05) this.shakeAmp = 0;

    this.punchV += (-this.punch * 190 - this.punchV * 17) * Math.min(dt, 0.03);
    this.punch += this.punchV * Math.min(dt, 0.03);
    this.flashK *= Math.exp(-dt * 5.2);
    if (this.flashK < 0.003) this.flashK = 0;
    this.caK *= Math.exp(-dt * 5);
    this.hush += (this.hushTarget - this.hush) * Math.min(1, dt * 26);
    this.coreKick *= Math.exp(-dt * 5);
    this.bossHit *= Math.exp(-dt * 11);

    const age = <T extends { age: number; life: number }>(l: T[]): void => {
      let w = 0;
      for (let i = 0; i < l.length; i++) {
        const e = l[i]!;
        e.age += dt;
        if (e.age < e.life) l[w++] = e;
      }
      l.length = w;
    };
    age(this.waves);
    age(this.blasts);
    age(this.bolts);
    age(this.lights);

    this.tear(dt, snap);
    this.step(dt, snap);
  }

  /** 穴に引かれる星から、ちぎれた粒が流れ込む */
  private tear(dt: number, snap: ArcadeSnapshot): void {
    if (snap.holes.length === 0 && snap.phase !== 'finale') return;
    this.tornCarry += dt * 60;
    if (this.tornCarry < 1) return;
    this.tornCarry = 0;
    if (snap.phase === 'finale') {
      for (const b of snap.bodies) {
        if (this.rand() > 0.5 * this.quality) continue;
        this.emit(PK.ember, b.x, b.y, -b.x * 1.6 + b.y * 0.9, -b.y * 1.6 - b.x * 0.9, 0.4, 5, TIER_LIGHT[b.tier]!, 0.4, 0.7);
      }
      return;
    }
    for (const h of snap.holes) {
      if (h.stage !== 'eating') continue;
      for (const b of snap.bodies) {
        if (b.tier > h.maxTier) continue;
        const dx = h.x - b.x;
        const dy = h.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d > h.pullRadius || d < 1) continue;
        const near = 1 - d / h.pullRadius;
        if (this.rand() > (0.25 + near) * this.quality) continue;
        const ux = dx / d;
        const uy = dy / d;
        const v = 190 + near * 420 + h.frenzy * 260;
        const sx = b.x + ux * b.radius * 0.8 + (this.rand() - 0.5) * b.radius;
        const sy = b.y + uy * b.radius * 0.8 + (this.rand() - 0.5) * b.radius;
        this.emit(PK.spark, sx, sy, ux * v - uy * v * 0.55, uy * v + ux * v * 0.55, 0.18 + Math.min(0.4, d / v), 4 + near * 3, TIER_LIGHT[b.tier]!, 0);
      }
    }
  }

  private step(dt: number, snap: ArcadeSnapshot): void {
    const p = this.p;
    let alive = 0;
    let arrived = 0;
    for (let o = 0; o < p.length; o += F) {
      const life = p[o + 4]!;
      if (life <= 0) continue;
      alive++;
      const nl = life - dt;
      p[o + 4] = nl;
      if (nl <= 0) continue;
      const kind = p[o + 11]!;
      let vx = p[o + 2]!;
      let vy = p[o + 3]!;
      const k = Math.exp(-p[o + 10]! * dt);
      vx *= k;
      vy *= k;
      if (kind === PK.mote || kind === PK.xp) {
        const tx = kind === PK.xp ? this.gaugeX : this.targetX;
        const ty = kind === PK.xp ? this.gaugeY : this.targetY;
        const age = p[o + 5]! - nl;
        const wait = p[o + 5]! - 2.6 + 0.16 + p[o + 12]! * 0.34;
        if (age > wait) {
          const dx = tx - p[o]!;
          const dy = ty - p[o + 1]!;
          const d = Math.hypot(dx, dy) || 1;
          const v = 260 + (age - wait) * 3400;
          const m = Math.min(1, dt * (5 + (age - wait) * 26));
          vx += ((dx / d) * v - vx) * m;
          vy += ((dy / d) * v - vy) * m;
          if (d < Math.max(26, v * dt * 1.2)) {
            p[o + 4] = 0;
            if (kind === PK.xp) this.cb.onGaugeArrive?.();
            else arrived++;
            continue;
          }
        }
      } else if (kind === PK.spark || kind === PK.ember) {
        for (const h of snap.holes) {
          if (h.stage !== 'eating') continue;
          const dx = h.x - p[o]!;
          const dy = h.y - p[o + 1]!;
          const d2 = dx * dx + dy * dy;
          if (d2 > h.pullRadius * h.pullRadius) continue;
          if (d2 < h.radius * h.radius * 0.8) {
            p[o + 4] = 0;
            break;
          }
          const d = Math.sqrt(d2);
          const g = (2600 * dt) / d;
          vx += dx * g;
          vy += dy * g;
        }
      }
      p[o + 2] = vx;
      p[o + 3] = vy;
      p[o] = p[o]! + vx * dt;
      p[o + 1] = p[o + 1]! + vy * dt;
      p[o + 13] = p[o + 13]! + dt * (p[o + 12]! - 0.5) * 16;
    }
    this.alive = alive;
    if (arrived > 0) this.cb.onScoreArrive?.(0);
  }
}
