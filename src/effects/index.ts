import type { EffectsLayer } from '../contracts/app';
import type { GameEvent } from '../contracts/game';
import { BLACK_HOLE_COOL_COUNT, BOARD_SIZE, CORE_RADIUS } from '../game/constants';
import { applyLogicalTransform, fitCanvas } from '../shared/coords';
import { VISUAL } from './appearance';
import { drawDotJuice, drawTexts } from './draw';
import { createEventEffects } from './events';
import { createJuiceLayer } from './juice-layer';
import { REDUCED_RING_SECONDS, safeDelta } from './motion';
import { createEffectPool, type EffectPool } from './pool';
import { createPresentation } from './presentation';
import { readTheme } from './theme';

/** 得点の浮き文字の、画面の上での最低の高さ（CSS px）。390 幅のスマホで読める大きさ */
const MIN_TEXT_CSS_PX = 22;
/** スロー終了間際に 1.0 へ滑らかに戻す時間（秒） */
const SLOWMO_EASE_SECONDS = 0.2;
/** 飛散ドットが核 (0, 0) へゆるやかに曲がる重力加速度（論理 px/秒²） */
const PARTICLE_CORE_PULL = 95;

const pools = new WeakMap<HTMLCanvasElement, EffectPool>();

/** 見本ページの負荷確認用。ゲーム側の受け渡しの型は増やさない。 */
export function inspectEffects(canvas: HTMLCanvasElement) {
  const pool = pools.get(canvas);
  return {
    particles: pool?.particles.reduce((sum, p) => sum + Number(p.active), 0) ?? 0,
    rings: pool?.rings.reduce((sum, p) => sum + Number(p.active), 0) ?? 0,
    texts: pool?.texts.reduce((sum, p) => sum + Number(p.active), 0) ?? 0,
  };
}

/** 盤面の上に重ねる演出。ゲームの状態・物理の進行には触らない。 */
export function createEffectsLayer(canvas: HTMLCanvasElement, shakeTarget: HTMLElement): EffectsLayer {
  const ctx = canvas.getContext('2d');
  const pool = createEffectPool();
  pools.set(canvas, pool);
  const theme = readTheme(canvas);
  const events = createEventEffects(pool, theme);
  const presentation = createPresentation(shakeTarget, theme);
  const juice = createJuiceLayer();

  let reducedMotion = false;
  let hitstopLeft = 0;
  let slowmoLeft = 0;
  let slowmoDuration = 0;
  let slowmoScale = 1;

  function triggerHitstop(seconds: number): void {
    if (reducedMotion || seconds <= 0) return;
    // ヒットストップは足し算せず、常に最大値を取る（docs/手応え.md）
    hitstopLeft = Math.max(hitstopLeft, seconds);
  }

  function triggerSlowmo(duration: number, scale: number): void {
    if (reducedMotion || duration <= 0) return;
    const clampedScale = Math.max(0.1, Math.min(1, scale));
    if (slowmoLeft <= 0) {
      slowmoLeft = duration;
      slowmoDuration = duration;
      slowmoScale = clampedScale;
    } else {
      slowmoLeft = Math.max(slowmoLeft, duration);
      slowmoDuration = Math.max(slowmoDuration, slowmoLeft);
      slowmoScale = Math.min(slowmoScale, clampedScale);
    }
  }

  function resetTimeFx(): void {
    hitstopLeft = 0;
    slowmoLeft = 0;
    slowmoDuration = 0;
    slowmoScale = 1;
  }

  function handleTimeAndShake(event: GameEvent): void {
    switch (event.kind) {
      case 'merge': {
        const tier = event.resultTier ?? event.sourceTier ?? 0;
        const chain = event.chain ?? 1;
        if (event.special === 'comet') {
          // 虹の尾を一拍残す。連鎖・上位の停止は下の長い方が勝つ。
          triggerHitstop(0.033);
          triggerSlowmo(0.2, 0.68);
          presentation.shakeImpulse(6, 0.13);
        }
        if (tier >= 8 || chain >= 5) {
          triggerHitstop(0.065);
          triggerSlowmo(0.22, 0.55);
        } else if (tier >= 6 || chain >= 3) {
          triggerHitstop(0.045);
        } else if (tier >= 3) {
          triggerHitstop(0.025);
        }
        if (chain >= 2) {
          const chainPower = Math.min(11, 3.5 + (chain - 2) * 2.5);
          const chainSeconds = 0.12 + Math.min(3, chain - 2) * 0.025;
          presentation.shakeImpulse(chainPower, chainSeconds);
        } else {
          presentation.shake(event.sourceTier ?? 0, false);
        }
        break;
      }
      case 'supernova':
        triggerHitstop(0.085);
        triggerSlowmo(0.55, 0.38);
        presentation.shakeImpulse(14, 0.24);
        break;
      case 'special':
        if (event.special === 'blackHole') {
          if (event.specialPhase === 'open') {
            triggerHitstop(0.06);
            presentation.shakeImpulse(8, 0.16);
          } else if (event.specialPhase === 'swallow') {
            if (event.swallowed === BLACK_HOLE_COOL_COUNT) {
              triggerHitstop(0.033);
              presentation.shakeImpulse(5, 0.12);
            }
          } else if (event.specialPhase === 'close') {
            const cooled = (event.heatDelta ?? 0) < 0;
            triggerHitstop(cooled ? 0.05 : 0.017);
            if (cooled) triggerSlowmo(0.22, 0.58);
            presentation.shakeImpulse(cooled ? 8 : 3, 0.14);
          }
        } else if (event.special === 'pulsar' && event.specialPhase === 'pulse') {
          triggerHitstop(0.05);
          triggerSlowmo(0.28, 0.56);
          presentation.shakeImpulse(10, 0.18);
        }
        break;
      case 'corePulse':
        if (event.corePulsePhase === 'activate') {
          triggerHitstop(0.06);
          triggerSlowmo(0.65, 0.42);
          presentation.shakeImpulse(13, 0.22);
        } else if (event.corePulsePhase === 'resonance') {
          triggerHitstop(0.03);
        }
        break;
    }
  }

  return {
    resize(cssSize) {
      fitCanvas(canvas, cssSize);
      Object.assign(theme, readTheme(canvas));
    },
    handleEvents(batch, snapshot) {
      void snapshot;
      for (const event of batch) {
        events.handle(event);
        juice.handle(event);
        handleTimeAndShake(event);
      }
    },
    update(seconds) {
      const dt = safeDelta(seconds);
      if (hitstopLeft > 0) {
        const consumed = Math.min(hitstopLeft, dt);
        hitstopLeft -= consumed;
        const remainder = dt - consumed;
        if (remainder > 0 && slowmoLeft > 0) {
          slowmoLeft = Math.max(0, slowmoLeft - remainder);
          if (slowmoLeft === 0) { slowmoDuration = 0; slowmoScale = 1; }
        }
      } else if (slowmoLeft > 0) {
        slowmoLeft = Math.max(0, slowmoLeft - dt);
        if (slowmoLeft === 0) { slowmoDuration = 0; slowmoScale = 1; }
      }

      pool.update(dt);
      // 飛散ドットが核 (0, 0) へゆるやかに曲がる重力感
      if (dt > 0) {
        for (const p of pool.particles) {
          if (!p.active) continue;
          const dist = Math.hypot(p.x, p.y);
          if (dist > CORE_RADIUS) {
            const pull = (PARTICLE_CORE_PULL * dt) / dist;
            p.vx -= p.x * pull;
            p.vy -= p.y * pull;
          }
        }
      }
      events.update(dt);
      juice.update(dt);
      presentation.update(dt);
    },
    timeScale() {
      if (reducedMotion) return 1;
      if (hitstopLeft > 0) return 0;
      if (slowmoLeft > 0) {
        const easeWindow = Math.min(SLOWMO_EASE_SECONDS, slowmoDuration);
        if (easeWindow > 0 && slowmoLeft < easeWindow) {
          const t = 1 - slowmoLeft / easeWindow;
          const eased = t * t * (3 - 2 * t);
          return slowmoScale + (1 - slowmoScale) * eased;
        }
        return slowmoScale;
      }
      return 1;
    },
    draw() {
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // スマホの幅では論理 40 が画面で 16px ほどになり読みにくかった。画面の上で最低 MIN_TEXT_CSS_PX にする
      if (canvas.clientWidth > 0) pool.setTextScale((MIN_TEXT_CSS_PX * BOARD_SIZE) / canvas.clientWidth / VISUAL.textSize);
      ctx.save();
      applyLogicalTransform(ctx);
      drawDotJuice(ctx, pool, theme);
      events.drawFlashVeil(ctx);
      events.drawCharges(ctx);
      drawTexts(ctx, pool, theme);
      presentation.draw(ctx);
      ctx.restore();
    },
    playGameOver() { presentation.gameOver(); },
    setReducedMotion(on) {
      reducedMotion = on;
      events.setReduced(on);
      juice.setReduced(on);
      presentation.setReduced(on);
      if (!on) return;
      resetTimeFx();
      for (const particle of pool.particles) particle.active = false;
      for (const ring of pool.rings) {
        if (!ring.active) continue;
        ring.stationary = true;
        ring.age = 0;
        ring.lifetime = REDUCED_RING_SECONDS;
      }
    },
    clear() {
      resetTimeFx();
      events.clear();
      juice.clear();
      presentation.clear();
      pool.clear();
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    },
  };
}
