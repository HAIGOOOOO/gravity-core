// 盤面 2D Canvas レンダラー。
// 星 80 個＋武器全部でも 1 コマ平均 8ms 以内（実測 1〜3ms 狙い）で描けるよう、
// 控えめな背景格子はオフスクリーンに焼き込み、天体はスプライトキャッシュ、
// ギミックは太線シェイプ、演出は 4 段プールで一気通貫に描画する。
import type { ArcadeBody, ArcadeSnapshot } from '../types';
import {
  ARCADE_COLORS,
  BOARD_SIZE,
  CORE_RADIUS,
  DPR_CAP,
  HALF_BOARD,
  LAUNCH_RADIUS,
  LIMIT_RADIUS,
  TAU,
  heatColor,
} from './palette';
import { drawArcadePlanet, drawRainbowComet } from './planets';
import {
  WeaponVisualState,
  drawAimAndLauncher,
  drawHoleFields,
  drawHolesForeground,
  drawLasers,
  drawMagnetLinks,
  drawMissiles,
  drawTurrets,
} from './weapons';
import type { ArcadeEffects } from './effects';

const GRID_PITCH = 24;

export class ArcadeBoardRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly weapons = new WeaponVisualState();
  private readonly bodyMap = new Map<number, ArcadeBody>();
  private gridCache: HTMLCanvasElement | null = null;
  private gridCachePx = 0;
  private cssSize = 480;
  private dpr = 1;
  private timeSec = 0;
  private reducedMotion = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D Canvas context is unavailable');
    this.ctx = ctx;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  reset(): void {
    this.weapons.reset();
    this.timeSec = 0;
  }

  bounceHole(amount = 0.85): void {
    this.weapons.bounceHole(undefined, amount);
  }

  resize(cssSize: number, dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1): void {
    const clampedDpr = Math.min(DPR_CAP, Math.max(1, dpr));
    const px = Math.max(120, Math.round(cssSize * clampedDpr));
    this.cssSize = cssSize;
    this.dpr = clampedDpr;
    if (this.canvas.width !== px || this.canvas.height !== px) {
      this.canvas.width = px;
      this.canvas.height = px;
      this.canvas.style.width = `${cssSize}px`;
      this.canvas.style.height = `${cssSize}px`;
      this.rebuildGridCache(px);
    }
  }

  getCssSize(): number {
    return this.cssSize;
  }

  /** 背景の控えめな点格子をオフスクリーンへ事前焼き込み（毎フレームの負荷をほぼ 0 に） */
  private rebuildGridCache(px: number): void {
    if (typeof document === 'undefined') return;
    if (this.gridCache && this.gridCachePx === px) return;
    const c = document.createElement('canvas');
    c.width = px;
    c.height = px;
    const g = c.getContext('2d', { alpha: false });
    if (!g) return;

    const scale = px / BOARD_SIZE;
    g.fillStyle = ARCADE_COLORS.bg;
    g.fillRect(0, 0, px, px);

    g.save();
    g.scale(scale, scale);
    g.translate(HALF_BOARD, HALF_BOARD);

    // 控えめな背景ドット格子（40×40 = 1600 点、低輝度）
    g.fillStyle = ARCADE_COLORS.dust;
    g.globalAlpha = 0.085;
    g.beginPath();
    const dotSize = 2.0;
    for (let x = -HALF_BOARD + GRID_PITCH / 2; x < HALF_BOARD; x += GRID_PITCH) {
      for (let y = -HALF_BOARD + GRID_PITCH / 2; y < HALF_BOARD; y += GRID_PITCH) {
        g.rect(x - dotSize * 0.5, y - dotSize * 0.5, dotSize, dotSize);
      }
    }
    g.fill();

    // 天文観測盤らしい極座標の極細ガイド（4 方位の短い目盛だけ。主張しすぎない）
    g.strokeStyle = 'rgba(200, 214, 240, 0.12)';
    g.lineWidth = 1.5;
    g.globalAlpha = 1;
    g.beginPath();
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * TAU;
      const r0 = a % 2 === 0 ? LIMIT_RADIUS + 14 : LAUNCH_RADIUS - 14;
      const r1 = LAUNCH_RADIUS + 12;
      g.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      g.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
    }
    g.stroke();

    // 外周射出リング（控えめな細実線）
    g.strokeStyle = ARCADE_COLORS.launchRing;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, LAUNCH_RADIUS, 0, TAU);
    g.stroke();

    g.restore();
    this.gridCache = c;
    this.gridCachePx = px;
  }

  render(snapshot: ArcadeSnapshot, effects: ArcadeEffects, dt: number): void {
    this.timeSec += dt;
    this.weapons.update(snapshot, dt);

    const ctx = this.ctx;
    const px = this.canvas.width;
    const scale = px / BOARD_SIZE;

    // 1. 背景格子を 1 回の blit で描く（超高速）
    if (this.gridCache) {
      ctx.drawImage(this.gridCache, 0, 0);
    } else {
      ctx.fillStyle = ARCADE_COLORS.bg;
      ctx.fillRect(0, 0, px, px);
    }

    const shake = effects.getShakeOffset();
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(HALF_BOARD + shake.x, HALF_BOARD + shake.y);

    // 2. 大技発動中の空間収縮グロー（背景をさりげなく輝かせる）
    const fieldFlash = effects.getFieldFlash();
    if (snapshot.slam.activeLeftSeconds > 0 || fieldFlash > 0.04) {
      const alpha = Math.min(0.28, fieldFlash * 0.22 + (snapshot.slam.activeLeftSeconds > 0 ? 0.14 : 0));
      ctx.fillStyle = snapshot.slam.activeLeftSeconds > 0 ? ARCADE_COLORS.reduce : '#ffffff';
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(0, 0, LAUNCH_RADIUS, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 3. 限界リング（太い実線！平常は明瞭な橙朱、超過中は真っ赤に脈打つ）
    this.drawLimitRing(ctx, snapshot);

    // 4. 下層演出（残り 10 秒巨大カウント・全画面衝撃波）
    effects.drawUnder(ctx);

    // 5. ブラックホールの吸引渦フィールド（星の下に敷く）
    drawHoleFields(ctx, snapshot, this.weapons, this.timeSec);

    // 6. bodyId → body 索引（再利用 Map でゼロ GC）
    this.bodyMap.clear();
    for (let i = 0; i < snapshot.bodies.length; i++) {
      const b = snapshot.bodies[i]!;
      this.bodyMap.set(b.id, b);
    }

    // 7. 磁石の引き寄せ線
    drawMagnetLinks(ctx, snapshot, this.bodyMap, this.timeSec);

    // 8. 中央の重力核（熱で色と脈が変わる＋大技チャージリング）
    this.drawCore(ctx, snapshot);

    // 9. 天体本体（穴に吸われている星・締めの星は伸びながら渦を巻く）
    this.drawBodies(ctx, snapshot);

    // 10. 回転光線・自動砲台・追尾弾（煙の尾）・照準
    drawLasers(ctx, snapshot, this.timeSec);
    drawTurrets(ctx, snapshot, this.timeSec);
    drawMissiles(ctx, snapshot, this.weapons, this.timeSec);
    drawAimAndLauncher(ctx, snapshot, this.timeSec);

    // 11. ブラックホール本体（盤面でいちばん黒く大きい渦＋跳ねる獲得点）
    drawHolesForeground(ctx, snapshot, this.weapons, this.timeSec, this.reducedMotion);

    // 12. 前景演出（連鎖線・星くず・スコア飛行・バナー・フラッシュ・色反転）
    effects.drawOver(ctx);

    ctx.restore();
  }

  private drawLimitRing(ctx: CanvasRenderingContext2D, snapshot: ArcadeSnapshot): void {
    const hot = snapshot.overLimit || snapshot.heat >= 75;
    const pulse = hot ? 0.55 + 0.45 * Math.sin(this.timeSec * 14) : 1;

    ctx.save();
    if (hot) {
      // 超過時の太い赤警告グロー
      ctx.strokeStyle = ARCADE_COLORS.limitHot;
      ctx.globalAlpha = 0.24 * pulse;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(0, 0, LIMIT_RADIUS, 0, TAU);
      ctx.stroke();
    }

    // 太い実線（これが「どこまで積むと危ないか」の絶対基準）
    ctx.strokeStyle = hot ? ARCADE_COLORS.limitHot : ARCADE_COLORS.limitCalm;
    ctx.globalAlpha = hot ? 0.95 : 0.78;
    ctx.lineWidth = hot ? 5 : 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, LIMIT_RADIUS, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  private drawCore(ctx: CanvasRenderingContext2D, snapshot: ArcadeSnapshot): void {
    const heat = snapshot.heat;
    const col = heatColor(heat);
    const slamRatio = snapshot.slam.max > 0 ? Math.min(1, snapshot.slam.charge / snapshot.slam.max) : 0;
    const slamReady = slamRatio >= 1;
    const beatSpeed = heat >= 75 ? 12 : heat >= 45 ? 6 : 2.6;
    const beatAmp = this.reducedMotion ? 0.02 : heat >= 75 ? 0.12 : heat >= 45 ? 0.06 : 0.025;
    const beat = 1 + beatAmp * Math.sin(this.timeSec * beatSpeed);
    const r = CORE_RADIUS * beat;

    ctx.save();

    // 熱量に応じた外コロナ
    if (heat >= 35 || snapshot.slam.activeLeftSeconds > 0) {
      ctx.fillStyle = snapshot.slam.activeLeftSeconds > 0 ? ARCADE_COLORS.reduce : col;
      ctx.globalAlpha = snapshot.slam.activeLeftSeconds > 0 ? 0.36 : 0.12 + (heat / 100) * 0.22;
      ctx.beginPath();
      ctx.arc(0, 0, r + 14 + (heat / 100) * 14, 0, TAU);
      ctx.fill();
    }

    // 核本体
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#090c14';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // 内側の熱色塗り（熱量が増えるほど核の奥から赤熱する）
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.24 + (heat / 100) * 0.56;
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.45 + 0.45 * (heat / 100)), 0, TAU);
    ctx.fill();

    // 核の外縁リング
    ctx.globalAlpha = 1;
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();

    // 中心の白い芯（脈打つ）
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(0, 0, 7 + (heat / 100) * 5, 0, TAU);
    ctx.fill();

    // 大技（重力崩壊）チャージリング（核の外周に一目で満タンが分かる太弧）
    const chargeR = CORE_RADIUS + 10;
    ctx.strokeStyle = 'rgba(238, 237, 232, 0.16)';
    ctx.lineWidth = 4;
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, 0, chargeR, 0, TAU);
    ctx.stroke();

    if (slamRatio > 0) {
      const readyPulse = slamReady ? 0.72 + 0.28 * Math.sin(this.timeSec * 10) : 0.92;
      ctx.strokeStyle = slamReady ? '#ffffff' : ARCADE_COLORS.reduce;
      ctx.globalAlpha = readyPulse;
      ctx.lineWidth = slamReady ? 6 : 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, chargeR, -Math.PI / 2, -Math.PI / 2 + TAU * slamRatio);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawBodies(ctx: CanvasRenderingContext2D, snapshot: ArcadeSnapshot): void {
    const bodies = snapshot.bodies;
    const holes = snapshot.holes;
    const isFinale = snapshot.phase === 'finale';

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;

      if (b.comet) {
        drawRainbowComet(ctx, b.x, b.y, b.vx, b.vy, b.radius, this.timeSec);
        continue;
      }

      // 穴の吸引圏内にいて吸える Tier なら、渦に沿って引き伸ばして吸い込まれる感じを強調
      let stretchAngle = 0;
      let stretchFactor = 0;
      if (holes.length > 0) {
        for (let hIdx = 0; hIdx < holes.length; hIdx++) {
          const h = holes[hIdx]!;
          if (b.tier > h.maxTier) continue;
          const dx = h.x - b.x;
          const dy = h.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1 && dist < h.pullRadius * 1.05) {
            const prox = 1 - dist / (h.pullRadius * 1.05);
            if (prox > stretchFactor) {
              stretchFactor = prox;
              // 穴方向＋接線渦角へ傾ける
              stretchAngle = Math.atan2(dy, dx) + 0.45 * prox;
            }
          }
        }
      } else if (isFinale) {
        const dist = Math.hypot(b.x, b.y);
        if (dist > 10) {
          stretchFactor = Math.min(0.65, 0.25 + (1 - Math.min(1, dist / 380)) * 0.45);
          stretchAngle = Math.atan2(-b.y, -b.x) + 0.35;
        }
      }

      const spin = ((b.id * 1.37) % TAU) + this.timeSec * (0.18 + (b.tier % 3) * 0.08);
      if (stretchFactor > 0.08 && !this.reducedMotion) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(stretchAngle);
        const sx = 1 + stretchFactor * 0.62;
        const sy = Math.max(0.55, 1 - stretchFactor * 0.34);
        ctx.scale(sx, sy);
        drawArcadePlanet(ctx, b.tier, 0, 0, b.radius, this.timeSec, spin - stretchAngle, b.overLimit);
        ctx.restore();
      } else {
        drawArcadePlanet(ctx, b.tier, b.x, b.y, b.radius, this.timeSec, spin, b.overLimit);
      }
    }
  }
}
