import { describe, expect, it, vi } from 'vitest';
import type { ArcadeEvent, ArcadeSnapshot } from '../types';
import { CARD_CATALOG, CARD_IDS, EVOLUTION_IDS } from './catalog';
import { ArcadeEffects } from './effects';
import { createFakeArcadeSim } from './fake-sim';
import { TIER_COLORS } from './palette';
import {
  ARCADE_BEST_STORAGE_KEY,
  CARD_PICK_GUARD_MS,
  buildHighlights,
  formatTimeLeft,
  measureArcadeLayout,
} from './ui';

function makeSnap(overrides: Partial<ArcadeSnapshot> = {}): ArcadeSnapshot {
  const base = createFakeArcadeSim(42, { mode: 'play' }).snapshot();
  return { ...base, ...overrides };
}

describe('catalog & palette', () => {
  it('全 8 カードと 4 進化のカタログが整合している', () => {
    expect(CARD_IDS.length).toBe(8);
    expect(EVOLUTION_IDS.length).toBe(4);
    for (const id of CARD_IDS) {
      const meta = CARD_CATALOG[id];
      expect(meta.name.length).toBeGreaterThan(0);
      expect(meta.levelDesc).toHaveLength(3);
      expect(meta.partner).toBeDefined();
      expect(CARD_CATALOG[meta.partner!].partner).toBe(id);
    }
    for (const evo of EVOLUTION_IDS) {
      const meta = CARD_CATALOG[evo];
      expect(meta.kind).toBe('evolve');
      expect(meta.recipe).toHaveLength(2);
    }
  });

  it('天体 9 段の色が重複せず、小さい 5 段がはっきり分かれている', () => {
    expect(TIER_COLORS).toHaveLength(9);
    expect(new Set(TIER_COLORS).size).toBe(9);
    expect(new Set(TIER_COLORS.slice(0, 5)).size).toBe(5);
  });
});

describe('ArcadeEffects 4 段演出', () => {
  it('段 1 の通常合体は揺れ・止まりを起こさない', () => {
    const fx = new ArcadeEffects();
    const snap = makeSnap();
    const ev: ArcadeEvent = { tick: 1, kind: 'merge', weight: 1, x: 40, y: -30, tier: 0, resultTier: 1, chain: 1 };
    fx.handleEvents([ev], snap);
    fx.update(0.016, snap);
    expect(fx.getSimTimeScale()).toBe(1);
    expect(fx.getShakeOffset().x).toBe(0);
    expect(fx.getActiveFullWaves()).toHaveLength(0);
  });

  it('段 2 の 3 連鎖は止まり 0.05s を起こし、chainEnd でスコア飛行が到着通知を呼ぶ', () => {
    const onScoreArrive = vi.fn();
    const fx = new ArcadeEffects({ onScoreArrive });
    const snap = makeSnap();
    fx.handleEvents(
      [
        {
          tick: 10,
          kind: 'merge',
          weight: 2,
          x: 20,
          y: -50,
          tier: 2,
          resultTier: 3,
          chain: 3,
          fromPoints: [
            { x: 0, y: -60 },
            { x: 40, y: -40 },
          ],
        },
        { tick: 20, kind: 'chainEnd', weight: 2, x: 20, y: -50, chain: 3, points: 14500 },
      ],
      snap,
    );
    expect(fx.getSimTimeScale()).toBe(0);
    // 0.06 秒後にヒットストップが明けてスローになる
    fx.update(0.06, snap);
    expect(fx.getSimTimeScale()).toBeGreaterThan(0);
    expect(fx.getSimTimeScale()).toBeLessThan(1);

    // 合計 0.8 秒進めるとスコア飛行が到着する
    for (let i = 0; i < 20; i++) fx.update(0.04, snap);
    expect(onScoreArrive).toHaveBeenCalledWith(14500);
  });

  it('段 3 の大技・穴爆発・進化は全画面波紋・止まり・揺れを起こす', () => {
    const fx = new ArcadeEffects();
    const snap = makeSnap();
    fx.handleEvents([{ tick: 30, kind: 'holeBurst', weight: 3, x: -80, y: -40, points: 32000, count: 9 }], snap);
    expect(fx.getSimTimeScale()).toBe(0);
    expect(fx.getActiveFullWaves().length).toBeGreaterThanOrEqual(2);
    fx.update(0.016, snap);
    expect(Math.hypot(fx.getShakeOffset().x, fx.getShakeOffset().y)).toBeGreaterThan(6);
  });

  it('段 4 の超新星はより長い止まりと大きい揺れを起こす', () => {
    const fx = new ArcadeEffects();
    const snap = makeSnap();
    fx.handleEvents([{ tick: 40, kind: 'supernova', weight: 4, x: 0, y: -60, tier: 8, points: 450000 }], snap);
    expect(fx.getSimTimeScale()).toBe(0);
    expect(fx.getActiveFullWaves().length).toBeGreaterThanOrEqual(3);
    fx.update(0.15, snap);
    // 0.20s 止まりなので 0.15s 時点でもまだ止まっている
    expect(fx.getSimTimeScale()).toBe(0);
  });

  it('reducedMotion 有効時は止まり・スローを止め、揺れを大幅に弱める', () => {
    const fx = new ArcadeEffects();
    fx.setReducedMotion(true);
    const snap = makeSnap();
    fx.handleEvents([{ tick: 40, kind: 'supernova', weight: 4, x: 0, y: 0, tier: 8, points: 450000 }], snap);
    expect(fx.getSimTimeScale()).toBe(1);
    fx.update(0.016, snap);
    expect(Math.hypot(fx.getShakeOffset().x, fx.getShakeOffset().y)).toBeLessThan(4.5);
  });
});

describe('UI レイアウト・フォーマット・見せ場', () => {
  it('390×844・844×390・1440×900 で正しいレイアウトと盤面寸法を返す', () => {
    const p = measureArcadeLayout(390, 844);
    expect(p.kind).toBe('portrait');
    expect(p.boardSize).toBeGreaterThanOrEqual(380);

    const l = measureArcadeLayout(844, 390);
    expect(l.kind).toBe('landscape');
    expect(l.boardSize).toBeGreaterThanOrEqual(320);

    const d = measureArcadeLayout(1440, 900);
    expect(d.kind).toBe('desktop');
    expect(d.boardSize).toBeGreaterThanOrEqual(760);
  });

  it('残り時間フォーマットと誤爆防止定数・保存鍵が仕様通り', () => {
    expect(formatTimeLeft(180)).toBe('3:00');
    expect(formatTimeLeft(65)).toBe('1:05');
    expect(formatTimeLeft(9.4)).toBe('0:09.4');
    expect(formatTimeLeft(0)).toBe('0:00');
    expect(CARD_PICK_GUARD_MS).toBe(350);
    expect(ARCADE_BEST_STORAGE_KEY).toBe('gravity_core_arcade_best_v1');
  });

  it('buildHighlights は見せ場 3 つを返す', () => {
    const snap = makeSnap({
      evolutions: ['gatling'],
      stats: {
        shots: 120,
        autoShots: 40,
        merges: 80,
        destroyed: 35,
        maxChain: 6,
        supernovas: 1,
        slams: 3,
        holeBest: 14,
        overdrives: 1,
      },
    });
    const list = buildHighlights(snap);
    expect(list).toHaveLength(3);
    expect(list.some((x) => x.label === '超新星爆発')).toBe(true);
  });
});
