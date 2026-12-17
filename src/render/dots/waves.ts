// 盤面全体を走る波（合体・連鎖・超新星・特殊天体・コアパルス）。背景の格子の点が、波の通る所で大きく明るくなる。
// 状態はここに閉じる。ゲームの判定には使わない（受け取った GameEvent を絵にするだけ）。
import type { GameEvent, Tier } from '../../contracts/game';
import { BLACK_HOLE_RANGE } from '../../game/constants';
import { DUST, INK, STELLAR } from './palette';

export type WaveColor = string | 'rainbow';
export type Wave = Readonly<{
  x: number;
  y: number;
  born: number;
  /** 論理 px/秒。負なら外から中心へ縮む */
  speed: number;
  startRadius: number;
  /** 波の帯の幅（論理 px） */
  width: number;
  /** 0〜1。格子の点の大きさと明るさの上がり方 */
  strength: number;
  life: number;
  color: WaveColor;
}>;

/** 同時に走る波の上限（古い物から捨てる）。格子 6400 点 × 波の数だけ計算が増える */
export const MAX_WAVES = 14;

function wave(e: GameEvent, now: number, o: Partial<Wave> & Pick<Wave, 'speed' | 'width' | 'strength' | 'life' | 'color'>): Wave {
  return { x: e.x ?? 0, y: e.y ?? 0, born: now, startRadius: 0, ...o };
}

/** 出来事 1 つから、走らせる波を作る。強さは Tier と連鎖で上がる（小さい合体でも盤面の端まで届く） */
export function wavesFromEvent(e: GameEvent, now: number): Wave[] {
  switch (e.kind) {
    case 'merge': {
      const tier: Tier = e.resultTier ?? 1;
      const chain = e.chain ?? 1;
      const nextTier = (tier < 8 ? tier + 1 : 8) as Tier;

      if (e.special === 'comet') {
        const waves: Wave[] = [
          wave(e, now, { speed: 760, width: 32 + tier * 2, strength: 1, life: 1.55, color: 'rainbow' }),
          wave(e, now + 0.1, { speed: 680, width: 24 + tier * 2, strength: 0.85, life: 1.5, color: INK }),
          wave(e, now + 0.21, { speed: 600, width: 20 + tier * 1.5, strength: 0.78, life: 1.45, color: 'rainbow' }),
        ];
        if (chain >= 2 || tier >= 4) {
          waves.push(wave(e, now + 0.33, { speed: 530, width: 16 + tier, strength: 0.62, life: 1.35, color: INK }));
        }
        return waves;
      }

      if (chain >= 4) {
        const boost = chain >= 5 ? 1 : 0;
        return [
          wave(e, now, { speed: 780 + boost * 60, width: 44 + boost * 6, strength: 1, life: 1.7 + boost * 0.15, color: STELLAR[tier] }),
          wave(e, now + 0.1, { speed: 700 + boost * 50, width: 38 + boost * 4, strength: 1, life: 1.65 + boost * 0.1, color: INK }),
          wave(e, now + 0.21, { speed: 620 + boost * 40, width: 34 + boost * 4, strength: 0.92, life: 1.6 + boost * 0.1, color: STELLAR[nextTier] }),
          wave(e, now + 0.33, { speed: 540 + boost * 30, width: 30 + boost * 2, strength: 0.78, life: 1.5, color: INK }),
        ];
      }

      if (chain >= 2) {
        const strength = Math.min(1, 0.56 + tier * 0.06 + (chain - 1) * 0.14);
        const waves: Wave[] = [
          wave(e, now, { speed: 700 + (chain - 2) * 40, width: 22 + tier * 3 + (chain - 2) * 4, strength, life: 1.5 + tier * 0.06, color: STELLAR[tier] }),
          wave(e, now + 0.11, { speed: 620 + (chain - 2) * 30, width: 16 + tier * 2 + (chain - 2) * 4, strength: Math.min(1, strength * 0.8), life: 1.4, color: INK }),
        ];
        if (tier >= 2) {
          waves.push(wave(e, now + 0.23, { speed: 550, width: 14 + tier * 2, strength: Math.min(1, strength * 0.68), life: 1.35, color: STELLAR[nextTier] }));
        }
        return waves;
      }

      const strength = Math.min(1, 0.45 + tier * 0.07);
      const main = wave(e, now, { speed: 640 + tier * 10, width: 15 + tier * 3, strength, life: 1.4 + tier * 0.08, color: STELLAR[tier] });
      if (tier < 3) return [main];
      return [main, wave(e, now + 0.12, { speed: 560 + tier * 8, width: 11 + tier * 2, strength: strength * 0.65, life: 1.3, color: INK })];
    }
    case 'supernova':
      return [
        wave(e, now, { speed: 600, width: 56, strength: 1, life: 2.1, color: INK }),
        wave(e, now + 0.12, { speed: 540, width: 46, strength: 1, life: 2.1, color: e.special === 'comet' ? 'rainbow' : STELLAR[8] }),
        wave(e, now + 0.25, { speed: 480, width: 36, strength: 0.9, life: 2.1, color: STELLAR[4] }),
        wave(e, now + 0.39, { speed: 430, width: 28, strength: 0.78, life: 2.1, color: STELLAR[2] }),
        wave(e, now + 0.54, { speed: 380, width: 20, strength: 0.65, life: 2.1, color: INK }),
      ];
    case 'special':
      switch (e.specialPhase) {
        case 'open': {
          // 吸い込みの範囲から中心へ縮む輪＋さらに外側からの大収束と衝撃波
          const outerRadius = BLACK_HOLE_RANGE * 1.35;
          return [
            wave(e, now, { speed: -BLACK_HOLE_RANGE / 0.65, startRadius: BLACK_HOLE_RANGE, width: 26, strength: 0.95, life: 0.65, color: STELLAR[2] }),
            wave(e, now, { speed: -outerRadius / 0.85, startRadius: outerRadius, width: 34, strength: 0.9, life: 0.85, color: STELLAR[2] }),
            wave(e, now + 0.06, { speed: 780, width: 22, strength: 0.78, life: 1.1, color: STELLAR[3] }),
          ];
        }
        case 'swallow':
          return [wave(e, now, { speed: -180, startRadius: 85, width: 14, strength: 0.85, life: 0.45, color: STELLAR[1] })];
        case 'close':
          return [
            wave(e, now, { speed: 620, width: 24, strength: 0.85, life: 1.05, color: STELLAR[3] }),
            wave(e, now + 0.1, { speed: 540, width: 16, strength: 0.65, life: 0.95, color: INK }),
          ];
        case 'ignite':
          return [wave(e, now, { speed: -340, startRadius: 150, width: 14, strength: 0.75, life: 0.42, color: STELLAR[7] })];
        case 'pulse':
          return [
            wave(e, now, { speed: 1080, width: 44, strength: 1, life: 1.15, color: STELLAR[8] }),
            wave(e, now + 0.09, { speed: 940, width: 28, strength: 0.88, life: 1.1, color: INK }),
            wave(e, now + 0.19, { speed: 800, width: 18, strength: 0.72, life: 1.05, color: STELLAR[7] }),
          ];
        default:
          return [];
      }
    case 'corePulse':
      switch (e.corePulsePhase) {
        case 'ready':
          return [wave(e, now, { x: 0, y: 0, speed: 520, width: 16, strength: 0.65, life: 1.35, color: STELLAR[7] })];
        case 'activate':
          return [
            wave(e, now, { x: 0, y: 0, speed: -1200, startRadius: 480, width: 44, strength: 1, life: 0.45, color: STELLAR[4] }),
            wave(e, now + 0.08, { x: 0, y: 0, speed: 960, width: 48, strength: 1, life: 1.45, color: INK }),
            wave(e, now + 0.18, { x: 0, y: 0, speed: 840, width: 36, strength: 0.92, life: 1.45, color: STELLAR[7] }),
            wave(e, now + 0.3, { x: 0, y: 0, speed: 720, width: 26, strength: 0.8, life: 1.4, color: STELLAR[4] }),
          ];
        case 'resonance':
          return [
            wave(e, now, { speed: 780, width: 24, strength: 0.88, life: 1.15, color: STELLAR[8] }),
            wave(e, now + 0.09, { speed: 680, width: 16, strength: 0.68, life: 1.05, color: INK }),
          ];
        case 'end':
          return [wave(e, now, { x: 0, y: 0, speed: 440, width: 14, strength: 0.35, life: 1.1, color: STELLAR[7] })];
        default:
          return [];
      }
    case 'land': {
      const strength = Math.min(0.32, (e.impactSpeed ?? 0) / 1600);
      return strength < 0.08 ? [] : [wave(e, now, { speed: 380, width: 8, strength, life: 0.45, color: DUST })];
    }
    case 'gameOver':
      return [wave(e, now, { speed: 260, width: 70, strength: 0.9, life: 3, color: STELLAR[0] })];
    default:
      return [];
  }
}

/** 盤面全体が一瞬明るくなる強さ（0〜1） */
export function flashFromEvent(e: GameEvent): number {
  switch (e.kind) {
    case 'supernova':
      return 1;
    case 'corePulse':
      if (e.corePulsePhase === 'activate') return 0.95;
      if (e.corePulsePhase === 'resonance') return 0.3;
      return 0;
    case 'special':
      if (e.specialPhase === 'pulse') return 0.85;
      if (e.specialPhase === 'open') return 0.55;
      if (e.specialPhase === 'close') return 0.45;
      return 0;
    case 'merge': {
      const chain = e.chain ?? 1;
      let flash = 0;
      if (chain >= 5) flash = 0.85;
      else if (chain === 4) flash = 0.65;
      else if (chain === 3) flash = 0.42;
      else if (chain === 2) flash = 0.22;
      if (e.special === 'comet') flash = Math.max(flash, 0.55);
      return flash;
    }
    default:
      return 0;
  }
}

export function waveAge(w: Wave, now: number): number {
  return now - w.born;
}

export function waveAlive(w: Wave, now: number): boolean {
  return waveAge(w, now) < w.life;
}

/** 点 (px, py) での波の強さ（0〜1）。波の帯の真ん中ほど強く、時間とともに弱まる */
export function waveIntensity(w: Wave, now: number, px: number, py: number): number {
  const age = waveAge(w, now);
  if (age < 0 || age >= w.life) return 0;
  const front = w.startRadius + w.speed * age;
  if (front < 0) return 0;
  const off = Math.abs(Math.hypot(px - w.x, py - w.y) - front);
  if (off >= w.width) return 0;
  const fade = (1 - age / w.life) ** 1.4;
  return w.strength * fade * (1 - off / w.width);
}

/** 1 コマの間は変わらない波の値。点ごとに同じ計算をしないように、コマの最初に 1 回だけ作る */
export type WaveRing = Readonly<{ wave: Wave; x: number; y: number; front: number; width: number; k: number; inner2: number; outer2: number }>;

/** 今の時刻で見える波だけを、前線の位置と強さを先に求めて返す。waveIntensity と同じ値になる */
export function waveRings(waves: readonly Wave[], now: number): WaveRing[] {
  const rings: WaveRing[] = [];
  for (const w of waves) {
    const age = waveAge(w, now);
    if (age < 0 || age >= w.life) continue;
    const front = w.startRadius + w.speed * age;
    if (front < 0) continue;
    const inner = front - w.width;
    rings.push({
      wave: w,
      x: w.x,
      y: w.y,
      front,
      width: w.width,
      k: w.strength * (1 - age / w.life) ** 1.4,
      inner2: inner > 0 ? inner * inner : -1,
      outer2: (front + w.width) * (front + w.width),
    });
  }
  return rings;
}

/** waveIntensity と同じ値。帯の外の点は平方根を取らずに 0 を返す */
export function ringIntensity(r: WaveRing, px: number, py: number): number {
  const dx = px - r.x;
  const dy = py - r.y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r.outer2 || d2 <= r.inner2) return 0;
  const off = Math.abs(Math.sqrt(d2) - r.front);
  if (off >= r.width) return 0;
  return r.k * (1 - off / r.width);
}
