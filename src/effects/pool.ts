import { BOARD_SIZE, FLOAT_TEXT_CAP, PARTICLE_CAP } from '../game/constants';

/** 盤面の上の端に空ける高さ（論理）。上には連鎖の倍率の帯が出るので、浮き文字を入れない */
const TOP_SPACE = 90;
/** 文字が浮き上がる分も見込んで、上の端から離す */
const TOP_LIMIT = -BOARD_SIZE / 2 + TOP_SPACE;
const BOTTOM_LIMIT = BOARD_SIZE / 2 - 30;
/** 左右の端に空ける幅（論理） */
const SIDE_SPACE = 12;
import { dampedTravel, dampedVelocity, FLOAT_SECONDS, floatOffset, safeDelta } from './motion';

export const RING_CAP = FLOAT_TEXT_CAP * 2;

type Lifetime = { active: boolean; age: number; lifetime: number };
export type Particle = Lifetime & {
  x: number; y: number; vx: number; vy: number; size: number; color: string;
};
export type Ring = Lifetime & {
  x: number; y: number; startRadius: number; endRadius: number;
  width: number; color: string; stationary: boolean;
};
export type FloatText = Lifetime & {
  x: number; y: number; text: string; color: string; size: number;
};

function unused<T extends Lifetime>(slots: T[]): T | undefined {
  for (const slot of slots) if (!slot.active) return slot;
  return undefined;
}

/** 文字の幅の見積もり（論理）。全角は 1 字が文字の大きさ、半角はその 0.6 */
export function textWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) w += (ch.codePointAt(0) ?? 0) > 0xff ? size : size * 0.6;
  return w;
}

/**
 * 新しい浮き文字が、いま見えている文字に重ならない高さを返す。
 * 連鎖で同じ所に得点が続くと「+960+720」のように数字がくっついて読めなかったので、上へ積む。
 */
export function clearSpot(texts: readonly FloatText[], x: number, y: number, text: string, size: number): number {
  const half = textWidth(text, size) / 2;
  const min = TOP_LIMIT + size / 2;
  const max = BOTTOM_LIMIT - size / 2;
  // 上へ積む。盤面の上の端を越えるなら、下へ積み直す（端から切れて読めなかった）
  const up = stack(texts, x, Math.min(max, Math.max(min, y)), half, size, -1);
  if (up >= min) return up;
  return Math.min(max, stack(texts, x, Math.max(min, y), half, size, 1));
}

/** 盤面の左右の端で文字が切れないよう、中心を内側へ寄せる。盤面より広い文字は真ん中に置く */
export function insideX(x: number, text: string, size: number): number {
  const room = BOARD_SIZE / 2 - SIDE_SPACE - textWidth(text, size) / 2;
  return room <= 0 ? 0 : Math.max(-room, Math.min(room, x));
}

function stack(texts: readonly FloatText[], x: number, y: number, half: number, size: number, dir: -1 | 1): number {
  let top = y;
  for (let pass = 0; pass < texts.length; pass++) {
    let moved = false;
    for (const other of texts) {
      if (!other.active) continue;
      const oy = other.y + floatOffset(other.age);
      const gapY = (other.size + size) / 2 + 4;
      const gapX = textWidth(other.text, other.size) / 2 + half;
      if (Math.abs(other.x - x) < gapX && Math.abs(oy - top) < gapY) {
        top = oy + dir * gapY;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return top;
}

export function createEffectPool() {
  // 出来事が重なっても配列や描画用の物を増やさず、空いた枠だけ使う。
  const particles: Particle[] = Array.from({ length: PARTICLE_CAP }, () => ({
    active: false, age: 0, lifetime: 0, x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '',
  }));
  const rings: Ring[] = Array.from({ length: RING_CAP }, () => ({
    active: false, age: 0, lifetime: 0, x: 0, y: 0, startRadius: 0, endRadius: 0,
    width: 0, color: '', stationary: false,
  }));
  const texts: FloatText[] = Array.from({ length: FLOAT_TEXT_CAP }, () => ({
    active: false, age: 0, lifetime: FLOAT_SECONDS, x: 0, y: 0, text: '', color: '', size: 24,
  }));

  function advanceLifetimes(slots: Lifetime[], dt: number): void {
    for (const slot of slots) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.lifetime) slot.active = false;
    }
  }

  // 盤面が小さく映る画面（スマホ）では、浮き文字を論理の大きさより大きく出す。積む間も同じ大きさで測る
  let textScale = 1;

  return {
    particles, rings, texts,
    setTextScale(scale: number): void {
      textScale = Number.isFinite(scale) ? Math.max(1, scale) : 1;
    },
    particle(x: number, y: number, vx: number, vy: number, size: number, color: string, lifetime: number): boolean {
      const slot = unused(particles);
      if (!slot) return false;
      slot.active = true; slot.age = 0; slot.lifetime = lifetime;
      slot.x = x; slot.y = y; slot.vx = vx; slot.vy = vy;
      slot.size = size; slot.color = color;
      return true;
    },
    ring(x: number, y: number, start: number, end: number, width: number, color: string, lifetime: number, stationary = false): boolean {
      const slot = unused(rings);
      if (!slot) return false;
      slot.active = true; slot.age = 0; slot.lifetime = lifetime;
      slot.x = x; slot.y = y; slot.startRadius = start; slot.endRadius = end;
      slot.width = width; slot.color = color; slot.stationary = stationary;
      return true;
    },
    text(x: number, y: number, text: string, color: string, size = 24): boolean {
      const slot = unused(texts);
      if (!slot) return false;
      const shown = size * textScale;
      const cx = insideX(x, text, shown);
      const top = clearSpot(texts, cx, y, text, shown);
      slot.active = true; slot.age = 0; slot.x = cx; slot.y = top;
      slot.text = text; slot.color = color; slot.size = shown;
      return true;
    },
    update(seconds: number): void {
      const dt = safeDelta(seconds);
      for (const slot of particles) {
        if (!slot.active) continue;
        const travelSeconds = Math.min(dt, slot.lifetime - slot.age);
        slot.x += dampedTravel(slot.vx, travelSeconds);
        slot.y += dampedTravel(slot.vy, travelSeconds);
        slot.vx = dampedVelocity(slot.vx, travelSeconds);
        slot.vy = dampedVelocity(slot.vy, travelSeconds);
        slot.age += dt;
        if (slot.age >= slot.lifetime) slot.active = false;
      }
      advanceLifetimes(rings, dt);
      advanceLifetimes(texts, dt);
    },
    clear(): void {
      for (const slot of particles) slot.active = false;
      for (const slot of rings) slot.active = false;
      for (const slot of texts) slot.active = false;
    },
  };
}

export type EffectPool = ReturnType<typeof createEffectPool>;
