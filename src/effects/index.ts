import type { EffectsLayer } from '../contracts/app';
import { BOARD_SIZE } from '../game/constants';
import { applyLogicalTransform, fitCanvas } from '../shared/coords';
import { VISUAL } from './appearance';
import { drawTexts } from './draw';
import { createEventEffects } from './events';
import { createJuiceLayer } from './juice-layer';
import { REDUCED_RING_SECONDS } from './motion';
import { createEffectPool, type EffectPool } from './pool';
import { createPresentation } from './presentation';
import { readTheme } from './theme';

/** 得点の浮き文字の、画面の上での最低の高さ（CSS px）。390 幅のスマホで読める大きさ */
const MIN_TEXT_CSS_PX = 22;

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
        if (event.kind === 'merge' || event.kind === 'supernova') {
          presentation.shake(event.sourceTier ?? 0, event.kind === 'supernova');
        }
      }
    },
    update(seconds) {
      pool.update(seconds);
      events.update(seconds);
      juice.update(seconds);
      presentation.update(seconds);
    },
    draw() {
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // スマホの幅では論理 40 が画面で 16px ほどになり読みにくかった。画面の上で最低 MIN_TEXT_CSS_PX にする
      if (canvas.clientWidth > 0) pool.setTextScale((MIN_TEXT_CSS_PX * BOARD_SIZE) / canvas.clientWidth / VISUAL.textSize);
      ctx.save();
      applyLogicalTransform(ctx);
      // 2026-12-05 盤面を点の絵にした。合体の手応えは盤面全体を走る点の波（src/render/dots/waves.ts）が持つ。
      // 線の輪・火花・裂ける破片を重ねると絵柄が混ざるので、本番では得点の文字と終わりの暗転だけを描く。
      // 見本ページ（dev/effects.html）で数を数えられるよう、溜める側（pool・juice）はそのまま動かす。
      drawTexts(ctx, pool, theme);
      presentation.draw(ctx);
      ctx.restore();
    },
    playGameOver() { presentation.gameOver(); },
    setReducedMotion(on) {
      events.setReduced(on);
      juice.setReduced(on);
      presentation.setReduced(on);
      if (!on) return;
      for (const particle of pool.particles) particle.active = false;
      for (const ring of pool.rings) {
        if (!ring.active) continue;
        ring.stationary = true;
        ring.age = 0;
        ring.lifetime = REDUCED_RING_SECONDS;
      }
    },
    clear() {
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
