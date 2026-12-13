import { describe, expect, it } from 'vitest';
import { FLOAT_TEXT_CAP, PARTICLE_CAP, TIER_COLOR } from '../game/constants';
import { FLOAT_SECONDS } from './motion';
import { createEffectPool, insideX, RING_CAP, textWidth } from './pool';

const COLOR = TIER_COLOR[0];

describe('演出の固定枠', () => {
  it('上限に達したら新規を断り、既存の枠や演出を置き換えない', () => {
    const pool = createEffectPool();
    for (let i = 0; i < PARTICLE_CAP; i++) expect(pool.particle(i, 0, 100, 0, 2, COLOR, 0.5)).toBe(true);
    for (let i = 0; i < RING_CAP; i++) expect(pool.ring(i, 0, 12, 90, 3, COLOR, 0.5)).toBe(true);
    for (let i = 0; i < FLOAT_TEXT_CAP; i++) expect(pool.text(i, 0, `＋${i}`, COLOR)).toBe(true);
    expect(pool.particle(999, 0, 0, 0, 2, COLOR, 0.5)).toBe(false);
    expect(pool.ring(999, 0, 12, 90, 3, COLOR, 0.5)).toBe(false);
    expect(pool.text(999, 0, '上限超過', COLOR)).toBe(false);
    expect(pool.particles[0].x).toBe(0);
    expect(pool.texts[0].text).toBe('＋0');
  });

  it('毎秒 100 回を 10 秒流しても、上限を守って終了後に全枠が空く', () => {
    const pool = createEffectPool();
    const particles = [...pool.particles];
    const rings = [...pool.rings];
    const texts = [...pool.texts];
    let droppedParticles = 0;
    let droppedTexts = 0;
    for (let event = 0; event < 1000; event++) {
      for (let i = 0; i < 14; i++) {
        if (!pool.particle(0, 0, 300, -200, 2, COLOR, 0.7)) droppedParticles++;
      }
      pool.ring(0, 0, 12, 90, 3, COLOR, 0.5);
      if (!pool.text(0, 0, '＋480', COLOR)) droppedTexts++;
      pool.update(0.01);
      expect(pool.particles.filter((p) => p.active).length).toBeLessThanOrEqual(PARTICLE_CAP);
      expect(pool.rings.filter((p) => p.active).length).toBeLessThanOrEqual(RING_CAP);
      expect(pool.texts.filter((p) => p.active).length).toBeLessThanOrEqual(FLOAT_TEXT_CAP);
    }
    expect(droppedParticles).toBeGreaterThan(0);
    expect(droppedTexts).toBeGreaterThan(0);
    pool.update(FLOAT_SECONDS);
    expect(pool.particles.some((p) => p.active)).toBe(false);
    expect(pool.rings.some((p) => p.active)).toBe(false);
    expect(pool.texts.some((p) => p.active)).toBe(false);
    for (let i = 0; i < PARTICLE_CAP; i++) expect(pool.particles[i]).toBe(particles[i]);
    for (let i = 0; i < RING_CAP; i++) expect(pool.rings[i]).toBe(rings[i]);
    for (let i = 0; i < FLOAT_TEXT_CAP; i++) expect(pool.texts[i]).toBe(texts[i]);
  });

  it('寿命が切れた枠を初期位置・寿命から再利用する', () => {
    const pool = createEffectPool();
    const particle = pool.particles[0];
    pool.particle(1, 2, 300, -100, 2, COLOR, 0.5);
    pool.update(0.5);
    expect(particle.active).toBe(false);
    pool.particle(30, 40, 0, 0, 4, TIER_COLOR[7], 0.8);
    expect(pool.particles[0]).toBe(particle);
    expect(particle).toMatchObject({ active: true, age: 0, lifetime: 0.8, x: 30, y: 40, vx: 0, vy: 0 });
  });

  it('clear は 3 種類を消し、浮き文字も同じ枠でやり直せる', () => {
    const pool = createEffectPool();
    const text = pool.texts[0];
    pool.particle(0, 0, 100, 0, 2, COLOR, 0.5);
    pool.ring(0, 0, 12, 90, 3, COLOR, 0.5);
    pool.text(0, 0, '＋480', COLOR);
    pool.update(0.4);
    pool.clear();
    expect(pool.particles.some((p) => p.active)).toBe(false);
    expect(pool.rings.some((p) => p.active)).toBe(false);
    expect(pool.texts.some((p) => p.active)).toBe(false);
    pool.text(5, 6, '＋100', COLOR);
    expect(pool.texts[0]).toBe(text);
    expect(text).toMatchObject({ active: true, age: 0, x: 5, y: 6, text: '＋100' });
    pool.update(1.19);
    expect(text.active).toBe(true);
    pool.update(0.02);
    expect(text.active).toBe(false);
  });

  it('同じ所に続けて出した浮き文字は、前の文字に重ならないよう上へ積む', () => {
    const pool = createEffectPool();
    pool.text(0, 0, '＋960', COLOR, 40);
    pool.text(10, 0, '＋720', COLOR, 40);
    pool.text(0, 0, '＋220', COLOR, 40);
    const ys = pool.texts.filter((t) => t.active).map((t) => t.y);
    expect(ys[0]).toBe(0);
    expect(ys[1]).toBeLessThanOrEqual(-44);
    expect(ys[2]).toBeLessThanOrEqual(ys[1]! - 44);
    // 横に十分離れていれば動かさない
    pool.text(400, 0, '＋100', COLOR, 40);
    expect(pool.texts.filter((t) => t.active)[3]!.y).toBe(0);
  });

  it('上の端に近い所では、上へ積まずに下へ積む（端から切れない）', () => {
    const pool = createEffectPool();
    pool.text(0, -380, '＋960', COLOR, 40);
    pool.text(0, -380, '＋720', COLOR, 40);
    const [a, b] = pool.texts.filter((t) => t.active);
    expect(a!.y).toBeGreaterThanOrEqual(-480 + 90);
    expect(b!.y).toBeGreaterThan(a!.y + 40);
  });

  it('小さく映る画面では浮き文字を大きくし、積む間もその大きさで測る（1 より小さくはしない）', () => {
    const pool = createEffectPool();
    pool.setTextScale(1.5);
    pool.text(0, 0, '＋100', COLOR, 40);
    pool.text(0, 0, '＋200', COLOR, 40);
    const [a, b] = pool.texts.filter((t) => t.active);
    expect(a!.size).toBe(60);
    expect(a!.y - b!.y).toBeGreaterThanOrEqual(60);
    pool.setTextScale(0.5);
    pool.text(300, 0, '＋300', COLOR, 40);
    expect(pool.texts.filter((t) => t.active)[2]!.size).toBe(40);
  });

  it('左右の端の合体でも、文字の端が盤面から出ないよう内側へ寄せる', () => {
    const pool = createEffectPool();
    pool.setTextScale(1.4);
    pool.text(460, 0, '連鎖 ×3', COLOR, 40);
    pool.text(-460, 100, '＋2,000', COLOR, 40);
    for (const t of pool.texts.filter((p) => p.active)) {
      expect(Math.abs(t.x) + textWidth(t.text, t.size) / 2).toBeLessThanOrEqual(480);
    }
    expect(insideX(100, '＋10', 40)).toBe(100);
    expect(insideX(300, 'あ'.repeat(30), 40)).toBe(0);
  });
});
