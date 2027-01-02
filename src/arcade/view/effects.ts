// 4 段演出エンジン（weight 1: 合体 / 2: 連鎖 / 3: 大技・穴爆発・進化・暴走 / 4: 超新星・締め）。
// ヒットストップ・時間スロー・画面揺れ・色反転フラッシュ・多層衝撃波・光の連鎖線・
// 連鎖合計のスコア飛行・締め吸い込みリボンをゼロアロケーションのプールで高速描画する。
import type { ArcadeEvent, ArcadeSnapshot } from '../types';
import { ARCADE_COLORS, LAUNCH_RADIUS, RAINBOW_COLORS, TAU, tierColor } from './palette';

type Particle = {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  streak: boolean;
};

type ShockRing = {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  maxLife: number;
  width: number;
  color: string;
  fullScreen: boolean;
};

type ChainBeam = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
};

type FlyingScore = {
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  points: number;
  chain: number;
  label: string;
  color: string;
  age: number;
  holdSeconds: number;
  flySeconds: number;
  scale: number;
  delivered: boolean;
};

type CenterBanner = {
  title: string;
  subtitle: string;
  color: string;
  age: number;
  maxLife: number;
  scale: number;
};

type FinaleRibbon = {
  x0: number;
  y0: number;
  color: string;
  age: number;
  maxLife: number;
};

const MAX_PARTICLES = 360;

export type EffectsCallbacks = Readonly<{
  /** スコア飛行が HUD スコアへ到着した時に呼ばれる（スコア跳ね＋加算演出） */
  onScoreArrive?: (points: number) => void;
  /** 振動（スマホ実機など） */
  onHaptic?: (ms: number | readonly number[]) => void;
  /** 穴の連打・吸収で穴を跳ねさせる */
  onHoleBounce?: (amount: number) => void;
}>;

export class ArcadeEffects {
  private readonly particles: Particle[] = [];
  private readonly rings: ShockRing[] = [];
  private readonly beams: ChainBeam[] = [];
  private readonly flyingScores: FlyingScore[] = [];
  private readonly finaleRibbons: FinaleRibbon[] = [];
  private banner: CenterBanner | null = null;
  private chainCallout: { chain: number; age: number; maxLife: number } | null = null;

  private hitstopLeft = 0;
  private slowmoLeft = 0;
  private slowmoScale = 1;
  private shakeAmp = 0;
  private shakeX = 0;
  private shakeY = 0;
  private flashAlpha = 0;
  private flashColor = '#ffffff';
  private invertLeft = 0;
  private lastTenNum = 0;
  private lastTenAge = 1;
  private timeSec = 0;
  private reducedMotion = false;
  private rng = 0x51a7c3d1;

  /** スコア表示位置の論理座標（右上方向へ飛ばす） */
  private scoreTargetX = 360;
  private scoreTargetY = -420;

  private readonly callbacks: EffectsCallbacks;

  constructor(callbacks: EffectsCallbacks = {}) {
    this.callbacks = callbacks;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 3,
        color: '#ffffff',
        streak: false,
      });
    }
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  setScoreTarget(logicalX: number, logicalY: number): void {
    this.scoreTargetX = logicalX;
    this.scoreTargetY = logicalY;
  }

  reset(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles[i]!.active = false;
    this.rings.length = 0;
    this.beams.length = 0;
    this.flyingScores.length = 0;
    this.finaleRibbons.length = 0;
    this.banner = null;
    this.chainCallout = null;
    this.hitstopLeft = 0;
    this.slowmoLeft = 0;
    this.slowmoScale = 1;
    this.shakeAmp = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.flashAlpha = 0;
    this.invertLeft = 0;
    this.lastTenNum = 0;
    this.lastTenAge = 1;
  }

  /** 今のフレームで sim を進める時間倍率（0 = ヒットストップ中、0.32〜0.8 = スロー） */
  getSimTimeScale(): number {
    if (this.reducedMotion) return 1;
    if (this.hitstopLeft > 0) return 0;
    if (this.slowmoLeft > 0) return this.slowmoScale;
    return 1;
  }

  getShakeOffset(): Readonly<{ x: number; y: number }> {
    return { x: this.shakeX, y: this.shakeY };
  }

  /** 背景格子の軽い閃光量（0〜1） */
  getFieldFlash(): number {
    return Math.min(1, this.flashAlpha * 1.4);
  }

  /** 今の強い波紋の中心（背景格子の歪み演出用） */
  getActiveFullWaves(): readonly Readonly<{ x: number; y: number; r: number; alpha: number; color: string }>[] {
    const out: { x: number; y: number; r: number; alpha: number; color: string }[] = [];
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i]!;
      if (!ring.fullScreen) continue;
      const t = 1 - ring.life / ring.maxLife;
      const ease = 1 - (1 - t) * (1 - t);
      out.push({
        x: ring.x,
        y: ring.y,
        r: ring.r0 + (ring.r1 - ring.r0) * ease,
        alpha: ring.life / ring.maxLife,
        color: ring.color,
      });
    }
    return out;
  }

  private rand(): number {
    // 高速 xorshift32（Math.random より軽く再現性あり）
    let x = this.rng | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x;
    return ((x >>> 0) % 10000) / 10000;
  }

  private spawnParticles(
    x: number,
    y: number,
    count: number,
    color: string,
    speedMin: number,
    speedMax: number,
    sizeMin: number,
    sizeMax: number,
    lifeMin: number,
    lifeMax: number,
    streak = false,
  ): void {
    const actualCount = this.reducedMotion ? Math.ceil(count * 0.4) : count;
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < actualCount; i++) {
      const p = this.particles[i]!;
      if (p.active) continue;
      const a = this.rand() * TAU;
      const spd = speedMin + this.rand() * (speedMax - speedMin);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.maxLife = lifeMin + this.rand() * (lifeMax - lifeMin);
      p.life = p.maxLife;
      p.size = sizeMin + this.rand() * (sizeMax - sizeMin);
      p.color = color;
      p.streak = streak;
      spawned++;
    }
  }

  private pushRing(
    x: number,
    y: number,
    r0: number,
    r1: number,
    maxLife: number,
    width: number,
    color: string,
    fullScreen: boolean,
  ): void {
    if (this.rings.length > 36) this.rings.shift();
    this.rings.push({ x, y, r0, r1, life: maxLife, maxLife, width, color, fullScreen });
  }

  private triggerHitstop(sec: number): void {
    if (this.reducedMotion) return;
    this.hitstopLeft = Math.max(this.hitstopLeft, sec);
  }

  private triggerSlowmo(scale: number, sec: number): void {
    if (this.reducedMotion) return;
    this.slowmoScale = Math.min(this.slowmoScale, scale);
    this.slowmoLeft = Math.max(this.slowmoLeft, sec);
  }

  private triggerShake(px: number): void {
    const mult = this.reducedMotion ? 0.18 : 1;
    this.shakeAmp = Math.max(this.shakeAmp, px * mult);
  }

  private triggerFlash(alpha: number, color = '#ffffff', invertSec = 0): void {
    const mult = this.reducedMotion ? 0.25 : 1;
    this.flashAlpha = Math.max(this.flashAlpha, alpha * mult);
    this.flashColor = color;
    if (!this.reducedMotion && invertSec > 0) {
      this.invertLeft = Math.max(this.invertLeft, invertSec);
    }
  }

  private spawnFlyingScore(
    x: number,
    y: number,
    points: number,
    chain: number,
    label: string,
    color: string,
    scale = 1,
  ): void {
    if (points <= 0) return;
    if (this.flyingScores.length > 8) {
      const oldest = this.flyingScores.shift()!;
      if (!oldest.delivered) this.callbacks.onScoreArrive?.(oldest.points);
    }
    const ctrlX = (x + this.scoreTargetX) * 0.5 - 60;
    const ctrlY = Math.min(y, this.scoreTargetY) - 80;
    this.flyingScores.push({
      startX: x,
      startY: y,
      ctrlX,
      ctrlY,
      points,
      chain,
      label,
      color,
      age: 0,
      holdSeconds: 0.26,
      flySeconds: 0.42,
      scale,
      delivered: false,
    });
  }

  handleEvents(events: readonly ArcadeEvent[], snapshot: ArcadeSnapshot): void {
    for (let i = 0; i < events.length; i++) {
      this.handleOne(events[i]!, snapshot);
    }
  }

  private handleOne(ev: ArcadeEvent, snapshot: ArcadeSnapshot): void {
    const x = ev.x ?? 0;
    const y = ev.y ?? 0;

    switch (ev.kind) {
      case 'shot': {
        // 発射口の小フラッシュ（控えめに）
        this.spawnParticles(x, y, ev.auto ? 3 : 5, ev.auto ? ARCADE_COLORS.grow : '#ffffff', 60, 180, 2, 3.5, 0.1, 0.18);
        break;
      }

      case 'land': {
        this.spawnParticles(x, y, 4, '#c8d4f0', 40, 120, 1.8, 3, 0.12, 0.22);
        break;
      }

      case 'merge': {
        const resTier = ev.resultTier ?? ev.tier ?? 0;
        const col = tierColor(resTier);
        const chain = ev.chain ?? 1;
        const weight = ev.weight;

        // 合体した 2 星をつなぐ光の線（weight 2 以上・または連鎖 2 以上）
        if (ev.fromPoints && ev.fromPoints.length >= 2 && (chain >= 2 || weight >= 2)) {
          for (let j = 0; j < ev.fromPoints.length; j++) {
            const fp = ev.fromPoints[j]!;
            this.beams.push({
              x0: fp.x,
              y0: fp.y,
              x1: x,
              y1: y,
              life: 0.24,
              maxLife: 0.24,
              color: chain >= 4 ? ARCADE_COLORS.evolve : col,
              width: 3.5 + Math.min(4, chain),
            });
          }
        }

        if (weight <= 1 && chain <= 1) {
          // 段 1: 星の近くだけ。揺れ・止まり・数字は一切無し
          const baseR = 16 + resTier * 7;
          this.pushRing(x, y, baseR * 0.6, baseR * 2.1, 0.24, 3.2, col, false);
          this.spawnParticles(x, y, 8 + resTier, col, 90, 240, 2.2, 4.4, 0.16, 0.34, false);
          this.callbacks.onHaptic?.(12);
        } else {
          // 段 2: 連鎖（3 連鎖から止まり 0.05s + 軽いスロー + 中央大表示）
          const baseR = 22 + resTier * 9;
          const chainCol = chain >= 5 ? RAINBOW_COLORS[chain % RAINBOW_COLORS.length]! : chain >= 3 ? ARCADE_COLORS.evolve : ARCADE_COLORS.reduce;
          this.pushRing(x, y, baseR * 0.6, Math.min(260, baseR * (2.6 + chain * 0.35)), 0.34, 4.8, chainCol, false);
          this.spawnParticles(x, y, 16 + chain * 4, chainCol, 140, 380, 2.6, 5.6, 0.2, 0.45, true);
          this.spawnParticles(x, y, 8, '#ffffff', 120, 320, 2, 4, 0.15, 0.3, true);

          if (chain >= 2) {
            this.chainCallout = { chain, age: 0, maxLife: 0.85 };
          }
          if (chain >= 3) {
            this.triggerHitstop(0.05);
            this.triggerSlowmo(0.8, 0.22);
            this.triggerShake(Math.min(7, 2.5 + chain * 0.9));
            this.triggerFlash(0.16, chainCol);
            this.callbacks.onHaptic?.(22);
          } else {
            this.callbacks.onHaptic?.(15);
          }
        }
        break;
      }

      case 'chainEnd': {
        const pts = ev.points ?? 0;
        const chain = ev.chain ?? 1;
        if (pts > 0 && chain >= 2) {
          const col = chain >= 5 ? ARCADE_COLORS.evolve : chain >= 3 ? '#fff1a0' : '#ffffff';
          this.spawnFlyingScore(
            x,
            y,
            pts,
            chain,
            chain >= 3 ? `${chain} CHAIN` : '',
            col,
            Math.min(1.55, 1 + (chain - 2) * 0.16),
          );
        }
        break;
      }

      case 'destroy': {
        // 減らす武器で星を点に変えた（爽快な刈り取りフラッシュ）
        const col = ev.by === 'laser' || ev.by === 'starfan' ? ARCADE_COLORS.reduce : ARCADE_COLORS.evolve;
        this.pushRing(x, y, 8, 42, 0.2, 3, col, false);
        this.spawnParticles(x, y, 10, col, 120, 310, 2.4, 4.8, 0.14, 0.3, true);
        if (ev.points && ev.points >= 400) {
          this.callbacks.onScoreArrive?.(ev.points);
        }
        break;
      }

      case 'explosion': {
        const col = ARCADE_COLORS.warn;
        this.pushRing(x, y, 14, 115, 0.34, 6.5, col, false);
        this.pushRing(x, y, 8, 86, 0.24, 3.5, '#ffffff', false);
        this.spawnParticles(x, y, 26, col, 160, 440, 3, 6.5, 0.22, 0.48, true);
        this.spawnParticles(x, y, 12, '#ffffff', 140, 360, 2, 4, 0.16, 0.32, true);
        this.triggerShake(4.5);
        this.callbacks.onHaptic?.(18);
        break;
      }

      case 'cometHit': {
        // 虹の彗星: まとめて合体する虹の閃光線
        if (ev.fromPoints) {
          for (let j = 0; j < ev.fromPoints.length; j++) {
            const fp = ev.fromPoints[j]!;
            this.beams.push({
              x0: fp.x,
              y0: fp.y,
              x1: x,
              y1: y,
              life: 0.36,
              maxLife: 0.36,
              color: RAINBOW_COLORS[j % RAINBOW_COLORS.length]!,
              width: 6,
            });
          }
        }
        for (let r = 0; r < 3; r++) {
          this.pushRing(x, y, 16, 170 + r * 45, 0.36 + r * 0.08, 5.5 - r, RAINBOW_COLORS[(r * 2) % RAINBOW_COLORS.length]!, false);
        }
        for (let c = 0; c < RAINBOW_COLORS.length; c++) {
          this.spawnParticles(x, y, 5, RAINBOW_COLORS[c]!, 160, 460, 3, 6.5, 0.24, 0.52, true);
        }
        this.triggerHitstop(0.055);
        this.triggerShake(6);
        this.triggerFlash(0.24, '#ffffff');
        if (ev.points) this.spawnFlyingScore(x, y, ev.points, 3, 'COMET!', '#ffffff', 1.25);
        this.callbacks.onHaptic?.(25);
        break;
      }

      case 'holeOpen': {
        this.pushRing(x, y, 140, 24, 0.38, 6, ARCADE_COLORS.warn, false);
        this.spawnParticles(x, y, 22, ARCADE_COLORS.warn, 90, 260, 2.5, 5, 0.22, 0.45, true);
        this.triggerShake(4);
        break;
      }

      case 'holeEat': {
        this.callbacks.onHoleBounce?.(0.65);
        const col = ev.tier !== undefined ? tierColor(ev.tier) : ARCADE_COLORS.evolve;
        this.spawnParticles(x, y, 10, col, 120, 300, 2.5, 5, 0.16, 0.32, true);
        this.pushRing(x, y, 48, 12, 0.18, 3.2, col, false);
        break;
      }

      case 'holeMash': {
        this.callbacks.onHoleBounce?.(0.9);
        this.pushRing(x, y, 28, 110, 0.22, 4.5, ARCADE_COLORS.evolve, false);
        this.spawnParticles(x, y, 10, '#ffffff', 160, 340, 2.2, 4.5, 0.12, 0.24, true);
        this.triggerShake(2.5);
        this.callbacks.onHaptic?.(14);
        break;
      }

      case 'holeCollapse': {
        this.pushRing(x, y, 220, 12, 0.28, 8, '#ffffff', false);
        this.triggerShake(5);
        break;
      }

      case 'holeBurst': {
        // 段 3: 穴の大爆発！全画面波紋・0.12s 止まり・12px 揺れ・白金フラッシュ・大スコア飛行
        this.triggerHitstop(0.12);
        this.triggerSlowmo(0.55, 0.32);
        this.triggerShake(12);
        this.triggerFlash(0.62, '#fff5d0', 0.05);
        this.pushRing(x, y, 24, 560, 0.62, 12, ARCADE_COLORS.evolve, true);
        this.pushRing(x, y, 18, 440, 0.48, 7, '#ffffff', true);
        this.pushRing(x, y, 12, 320, 0.36, 5, ARCADE_COLORS.warn, true);
        this.spawnParticles(x, y, 64, ARCADE_COLORS.evolve, 220, 680, 3.5, 8, 0.35, 0.85, true);
        this.spawnParticles(x, y, 36, '#ffffff', 280, 740, 2.5, 6, 0.25, 0.62, true);
        const pts = ev.points ?? 0;
        const cnt = ev.count ?? 0;
        this.banner = {
          title: 'HOLE BURST!',
          subtitle: cnt > 0 ? `${cnt}個吸収  +${pts.toLocaleString('en-US')}` : `+${pts.toLocaleString('en-US')}`,
          color: ARCADE_COLORS.evolve,
          age: 0,
          maxLife: 1.15,
          scale: 1.1,
        };
        if (pts > 0) this.spawnFlyingScore(x, y, pts, 5, 'HOLE BURST', ARCADE_COLORS.evolve, 1.5);
        this.callbacks.onHaptic?.([35, 25, 50]);
        break;
      }

      case 'slam': {
        // 段 3: 重力崩壊大技！全画面波紋・0.12s 止まり・12px 揺れ・一瞬の反転
        this.triggerHitstop(0.12);
        this.triggerSlowmo(0.5, 0.38);
        this.triggerShake(12);
        this.triggerFlash(0.58, ARCADE_COLORS.reduce, 0.055);
        this.pushRing(0, 0, 48, 560, 0.58, 12, ARCADE_COLORS.reduce, true);
        this.pushRing(0, 0, 36, 460, 0.45, 7, '#ffffff', true);
        this.pushRing(0, 0, 460, 44, 0.34, 8, ARCADE_COLORS.evolve, true);
        this.spawnParticles(0, 0, 68, ARCADE_COLORS.reduce, 240, 700, 3.2, 7.5, 0.32, 0.78, true);
        this.spawnParticles(0, 0, 32, '#ffffff', 200, 620, 2.5, 5.5, 0.22, 0.55, true);
        this.banner = {
          title: '重力崩壊',
          subtitle: '同じ星を一斉圧縮',
          color: ARCADE_COLORS.reduce,
          age: 0,
          maxLife: 1.05,
          scale: 1.1,
        };
        this.callbacks.onHaptic?.([40, 20, 45]);
        break;
      }

      case 'evolve': {
        // 段 3: 進化達成！鍛造ゴールドの全画面フラッシュと放射波紋
        this.triggerHitstop(0.12);
        this.triggerShake(12);
        this.triggerFlash(0.65, ARCADE_COLORS.evolve, 0.05);
        this.pushRing(0, 0, 30, 560, 0.65, 13, ARCADE_COLORS.evolve, true);
        this.pushRing(0, 0, 20, 440, 0.5, 7, '#ffffff', true);
        this.spawnParticles(0, 0, 75, ARCADE_COLORS.evolve, 200, 680, 3.5, 8, 0.38, 0.9, true);
        this.banner = {
          title: '武装進化',
          subtitle: ev.card ? `${ev.card.toUpperCase()} UNLOCKED` : 'EVOLUTION',
          color: ARCADE_COLORS.evolve,
          age: 0,
          maxLife: 1.25,
          scale: 1.15,
        };
        this.callbacks.onHaptic?.([30, 30, 60]);
        break;
      }

      case 'overdrive': {
        // 段 3: 熱 100 暴走（外側の星を吹き飛ばして点にし、熱 50 へ）
        this.triggerHitstop(0.12);
        this.triggerShake(12);
        this.triggerFlash(0.55, ARCADE_COLORS.danger, 0.045);
        this.pushRing(0, 0, 44, 540, 0.55, 12, ARCADE_COLORS.danger, true);
        this.pushRing(0, 0, 32, 420, 0.42, 6, '#ffffff', true);
        this.spawnParticles(0, 0, 60, ARCADE_COLORS.danger, 240, 660, 3.2, 7.5, 0.3, 0.72, true);
        this.banner = {
          title: '核暴走',
          subtitle: '外周の星を吹き飛ばして冷却',
          color: ARCADE_COLORS.danger,
          age: 0,
          maxLife: 1.1,
          scale: 1.05,
        };
        this.callbacks.onHaptic?.(45);
        break;
      }

      case 'supernova': {
        // 段 4: 超新星！0.20s 止まり・スロー・20px 揺れ・色反転・4 重全画面波紋・星くず大噴射
        this.triggerHitstop(0.2);
        this.triggerSlowmo(0.32, 0.95);
        this.triggerShake(20);
        this.triggerFlash(0.9, '#ffffff', 0.085);
        this.pushRing(x, y, 20, 640, 0.95, 18, '#ffffff', true);
        this.pushRing(x, y, 16, 580, 0.78, 12, ARCADE_COLORS.evolve, true);
        this.pushRing(x, y, 12, 500, 0.62, 8, ARCADE_COLORS.reduce, true);
        this.pushRing(x, y, 10, 420, 0.48, 5, ARCADE_COLORS.danger, true);
        this.spawnParticles(x, y, 90, ARCADE_COLORS.evolve, 260, 820, 4, 9.5, 0.45, 1.15, true);
        this.spawnParticles(x, y, 50, '#ffffff', 300, 900, 3, 7, 0.35, 0.9, true);
        const pts = ev.points ?? 0;
        this.banner = {
          title: 'SUPERNOVA!',
          subtitle: pts > 0 ? `+${pts.toLocaleString('en-US')}` : '超新星爆発',
          color: '#ffffff',
          age: 0,
          maxLife: 1.5,
          scale: 1.32,
        };
        if (pts > 0) this.spawnFlyingScore(x, y, pts, 8, 'SUPERNOVA', '#ffffff', 1.75);
        this.callbacks.onHaptic?.([60, 30, 80]);
        break;
      }

      case 'lastTen': {
        this.lastTenNum = Math.max(1, Math.min(10, Math.ceil(snapshot.timeLeftSeconds)));
        this.lastTenAge = 0;
        this.pushRing(0, 0, LAUNCH_RADIUS, 44, 0.5, 4, ARCADE_COLORS.warn, false);
        break;
      }

      case 'finaleStart': {
        // 段 4: 0:00 締め開始
        this.triggerHitstop(0.14);
        this.triggerShake(14);
        this.triggerFlash(0.7, ARCADE_COLORS.evolve, 0.06);
        this.pushRing(0, 0, 520, 44, 0.72, 12, ARCADE_COLORS.evolve, true);
        this.pushRing(0, 0, 44, 540, 0.65, 8, '#ffffff', true);
        this.banner = {
          title: 'TIME UP',
          subtitle: '全天体 核へ回収',
          color: ARCADE_COLORS.evolve,
          age: 0,
          maxLife: 1.15,
          scale: 1.15,
        };
        this.callbacks.onHaptic?.([40, 20, 40]);
        break;
      }

      case 'finaleEat': {
        const col = ev.tier !== undefined ? tierColor(ev.tier) : ARCADE_COLORS.evolve;
        this.finaleRibbons.push({ x0: x, y0: y, color: col, age: 0, maxLife: 0.34 });
        this.pushRing(0, 0, 36, 95, 0.2, 4, col, false);
        this.spawnParticles(0, 0, 12, col, 140, 380, 2.5, 5.5, 0.16, 0.36, true);
        this.triggerShake(3.2);
        if (ev.points) this.callbacks.onScoreArrive?.(ev.points);
        this.callbacks.onHaptic?.(10);
        break;
      }

      case 'over': {
        this.triggerFlash(0.75, '#ffffff', 0.05);
        this.triggerShake(16);
        this.pushRing(0, 0, 30, 580, 0.8, 14, ARCADE_COLORS.evolve, true);
        this.spawnParticles(0, 0, 80, ARCADE_COLORS.evolve, 220, 720, 3.5, 8, 0.4, 0.95, true);
        break;
      }

      case 'slamReady': {
        this.pushRing(0, 0, 44, 175, 0.45, 6, ARCADE_COLORS.reduce, false);
        this.spawnParticles(0, 0, 24, ARCADE_COLORS.reduce, 140, 340, 2.5, 5, 0.2, 0.45, true);
        break;
      }

      case 'gaugeReady':
      case 'offer':
      case 'pick':
      case 'overLimitStart':
      case 'overLimitEnd':
        break;
    }
  }

  update(realDt: number, snapshot: ArcadeSnapshot): void {
    const dt = Math.min(0.05, Math.max(0, realDt));
    this.timeSec += dt;

    if (this.hitstopLeft > 0) this.hitstopLeft = Math.max(0, this.hitstopLeft - dt);
    if (this.slowmoLeft > 0) {
      this.slowmoLeft = Math.max(0, this.slowmoLeft - dt);
      if (this.slowmoLeft === 0) this.slowmoScale = 1;
    }

    if (this.shakeAmp > 0.1) {
      this.shakeAmp *= Math.exp(-16 * dt);
      const a = this.timeSec * 68;
      this.shakeX = Math.cos(a) * this.shakeAmp;
      this.shakeY = Math.sin(a * 1.37) * this.shakeAmp;
    } else {
      this.shakeAmp = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.flashAlpha > 0.005) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.6);
    } else {
      this.flashAlpha = 0;
    }

    if (this.invertLeft > 0) {
      this.invertLeft = Math.max(0, this.invertLeft - dt);
    }

    // 残り 10 秒カウントの自動追従
    if (snapshot.phase === 'playing' && snapshot.timeLeftSeconds > 0 && snapshot.timeLeftSeconds <= 10) {
      const sec = Math.ceil(snapshot.timeLeftSeconds);
      if (sec !== this.lastTenNum) {
        this.lastTenNum = sec;
        this.lastTenAge = 0;
      }
      this.lastTenAge += dt;
    } else {
      this.lastTenNum = 0;
    }

    // 粒子更新
    const drag = Math.exp(-3.2 * dt);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
    }

    // 衝撃波リング更新
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    // 連鎖線更新
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]!;
      b.life -= dt;
      if (b.life <= 0) this.beams.splice(i, 1);
    }

    // 締めリボン更新
    for (let i = this.finaleRibbons.length - 1; i >= 0; i--) {
      const f = this.finaleRibbons[i]!;
      f.age += dt;
      if (f.age >= f.maxLife) this.finaleRibbons.splice(i, 1);
    }

    // スコア飛行更新
    for (let i = this.flyingScores.length - 1; i >= 0; i--) {
      const fs = this.flyingScores[i]!;
      fs.age += dt;
      const total = fs.holdSeconds + fs.flySeconds;
      if (fs.age >= total) {
        if (!fs.delivered) {
          fs.delivered = true;
          this.callbacks.onScoreArrive?.(fs.points);
        }
        this.flyingScores.splice(i, 1);
      }
    }

    // 連鎖コールアウト更新
    if (this.chainCallout) {
      this.chainCallout.age += dt;
      if (this.chainCallout.age >= this.chainCallout.maxLife) this.chainCallout = null;
    }

    // 中央バナー更新
    if (this.banner) {
      this.banner.age += dt;
      if (this.banner.age >= this.banner.maxLife) this.banner = null;
    }
  }

  /** 天体の下に描く層（全画面リング・残り10秒カウントダウン） */
  drawUnder(ctx: CanvasRenderingContext2D): void {
    // 残り 10 秒の巨大透かしカウント
    if (this.lastTenNum > 0) {
      const t = Math.min(1, this.lastTenAge / 0.35);
      const scale = 1.35 - 0.35 * (1 - (1 - t) * (1 - t));
      const alpha = Math.max(0.12, 0.38 - this.lastTenAge * 0.25);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = this.lastTenNum <= 3 ? ARCADE_COLORS.danger : ARCADE_COLORS.evolve;
      ctx.font = '800 220px ui-monospace, "Cascadia Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.scale(scale, scale);
      ctx.fillText(String(this.lastTenNum), 0, 8);
      ctx.restore();
    }

    // 全画面衝撃波（下地）
    ctx.save();
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i]!;
      if (!ring.fullScreen) continue;
      const t = 1 - ring.life / ring.maxLife;
      const ease = 1 - (1 - t) * (1 - t);
      const r = ring.r0 + (ring.r1 - ring.r0) * ease;
      const alpha = ring.life / ring.maxLife;

      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = Math.max(1.5, ring.width * (1 - t * 0.55));
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, Math.max(1, r), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 天体・ギミックの上に描く前景演出（連鎖線・局所波紋・星くず・スコア飛行・バナー・フラッシュ・反転） */
  drawOver(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // 1. 締め吸い込みリボン
    for (let i = 0; i < this.finaleRibbons.length; i++) {
      const f = this.finaleRibbons[i]!;
      const t = f.age / f.maxLife;
      const head = Math.min(1, t * 1.4);
      const tail = Math.max(0, t * 1.4 - 0.55);
      const hx = f.x0 * (1 - head);
      const hy = f.y0 * (1 - head);
      const tx = f.x0 * (1 - tail);
      const ty = f.y0 * (1 - tail);

      ctx.strokeStyle = f.color;
      ctx.globalAlpha = (1 - t) * 0.95;
      ctx.lineWidth = 7 * (1 - t * 0.5);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();
    }

    // 2. 連鎖の光の線
    ctx.lineCap = 'round';
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i]!;
      const a = b.life / b.maxLife;
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = a * 0.55;
      ctx.lineWidth = b.width * 2.4;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      ctx.lineTo(b.x1, b.y1);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = a;
      ctx.lineWidth = b.width * 0.65;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      ctx.lineTo(b.x1, b.y1);
      ctx.stroke();
    }

    // 3. 局所リング（weight 1・2）
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i]!;
      if (ring.fullScreen) continue;
      const t = 1 - ring.life / ring.maxLife;
      const ease = 1 - (1 - t) * (1 - t);
      const r = ring.r0 + (ring.r1 - ring.r0) * ease;
      const alpha = ring.life / ring.maxLife;
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = alpha * 0.92;
      ctx.lineWidth = Math.max(1.2, ring.width * (1 - t * 0.6));
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, Math.max(1, r), 0, TAU);
      ctx.stroke();
    }

    // 4. 星くず・火花粒子
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      const a = p.life / p.maxLife;
      ctx.globalAlpha = a;
      if (p.streak) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * a;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        const rr = Math.max(1, p.size * a);
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';

    // 5. 連鎖コールアウト（中央上部に大きく「3 CHAIN!」）
    if (this.chainCallout) {
      const cc = this.chainCallout;
      const t = cc.age / cc.maxLife;
      const pop = t < 0.16 ? 0.6 + (t / 0.16) * 0.55 : 1.15 - Math.min(0.15, (t - 0.16) * 0.4);
      const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
      const scale = Math.min(1.85, 0.95 + (cc.chain - 2) * 0.18) * pop;
      const col =
        cc.chain >= 5
          ? RAINBOW_COLORS[Math.floor(this.timeSec * 12) % RAINBOW_COLORS.length]!
          : cc.chain >= 3
            ? ARCADE_COLORS.evolve
            : ARCADE_COLORS.reduce;

      ctx.save();
      ctx.translate(0, -258);
      ctx.scale(scale, scale);
      ctx.globalAlpha = fade;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 44px ui-monospace, "Cascadia Mono", Consolas, monospace';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#05060a';
      const txt = `${cc.chain} CHAIN!`;
      ctx.strokeText(txt, 0, 0);
      ctx.fillStyle = col;
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }

    // 6. 大技・穴爆発・進化・超新星バナー
    if (this.banner) {
      const b = this.banner;
      const t = b.age / b.maxLife;
      const enter = Math.min(1, t / 0.12);
      const exit = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
      const sc = b.scale * (0.72 + 0.28 * (1 - (1 - enter) * (1 - enter)));

      ctx.save();
      ctx.translate(0, -210);
      ctx.scale(sc, sc);
      ctx.globalAlpha = exit;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 48px "Yu Gothic UI", "Hiragino Sans", ui-monospace, sans-serif';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#05060a';
      ctx.strokeText(b.title, 0, 0);
      ctx.fillStyle = b.color;
      ctx.fillText(b.title, 0, 0);

      if (b.subtitle) {
        ctx.font = '700 20px "Yu Gothic UI", "Hiragino Sans", ui-monospace, sans-serif';
        ctx.lineWidth = 6;
        ctx.strokeText(b.subtitle, 0, 38);
        ctx.fillStyle = '#eeede8';
        ctx.fillText(b.subtitle, 0, 38);
      }
      ctx.restore();
    }

    // 7. 連鎖合計スコアの飛行（大きく 1 つ出してスコアへ飛ばす！）
    for (let i = 0; i < this.flyingScores.length; i++) {
      const fs = this.flyingScores[i]!;
      let px = fs.startX;
      let py = fs.startY;
      let sc = fs.scale;
      let alpha = 1;
      if (fs.age < fs.holdSeconds) {
        const p = fs.age / fs.holdSeconds;
        sc *= 0.7 + 0.45 * Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5);
        py -= p * 18;
      } else {
        const p = Math.min(1, (fs.age - fs.holdSeconds) / fs.flySeconds);
        const e = p * p * (3 - 2 * p);
        const inv = 1 - e;
        px = inv * inv * fs.startX + 2 * inv * e * fs.ctrlX + e * e * this.scoreTargetX;
        py = inv * inv * (fs.startY - 18) + 2 * inv * e * fs.ctrlY + e * e * this.scoreTargetY;
        sc *= 1.15 - e * 0.55;
        alpha = p > 0.85 ? 1 - (p - 0.85) / 0.15 : 1;
      }

      ctx.save();
      ctx.translate(px, py);
      ctx.scale(sc, sc);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const txt = `+${Math.round(fs.points).toLocaleString('en-US')}`;
      ctx.font = '800 38px ui-monospace, "Cascadia Mono", Consolas, monospace';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#05060a';
      ctx.strokeText(txt, 0, 0);
      ctx.fillStyle = fs.color;
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }

    // 8. 全画面フラッシュ・一瞬の色反転（weight 3・4 のクライマックス）
    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flashAlpha * 0.42;
      ctx.fillRect(-520, -520, 1040, 1040);
    }

    if (this.invertLeft > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.88;
      ctx.fillRect(-520, -520, 1040, 1040);
      ctx.restore();
    }

    ctx.restore();
  }
}
