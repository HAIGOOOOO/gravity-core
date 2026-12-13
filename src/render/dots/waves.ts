// 盤面全体を走る波（合体・連鎖・超新星・特殊天体）。背景の格子の点が、波の通る所で大きく明るくなる。
// 状態はここに閉じる。ゲームの判定には使わない（受け取った GameEvent を絵にするだけ）。
import type { GameEvent } from '../../contracts/game';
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
export const MAX_WAVES = 10;

function wave(e: GameEvent, now: number, o: Partial<Wave> & Pick<Wave, 'speed' | 'width' | 'strength' | 'life' | 'color'>): Wave {
  return { x: e.x ?? 0, y: e.y ?? 0, born: now, startRadius: 0, ...o };
}

/** 出来事 1 つから、走らせる波を作る。強さは Tier と連鎖で上がる（小さい合体でも盤面の端まで届く） */
export function wavesFromEvent(e: GameEvent, now: number): Wave[] {
  switch (e.kind) {
    case 'merge': {
      const tier = e.resultTier ?? 1;
      const chain = e.chain ?? 1;
      const strength = Math.min(1, 0.42 + tier * 0.07 + (chain - 1) * 0.16);
      const color: WaveColor = e.special === 'comet' ? 'rainbow' : STELLAR[tier];
      const main = wave(e, now, { speed: 640, width: 14 + tier * 3, strength, life: 1.35 + tier * 0.08, color });
      if (chain < 2 && tier < 5 && e.special !== 'comet') return [main];
      // 連鎖と大きい合体は、少し遅れて 2 本目が追いかける
      return [main, wave(e, now + 0.13, { speed: 560, width: 10 + tier * 2, strength: strength * 0.6, life: 1.2, color: INK })];
    }
    case 'supernova':
      return [
        wave(e, now, { speed: 520, width: 48, strength: 1, life: 1.9, color: INK }),
        wave(e, now + 0.16, { speed: 470, width: 30, strength: 0.85, life: 1.9, color: e.special === 'comet' ? 'rainbow' : STELLAR[8] }),
        wave(e, now + 0.34, { speed: 420, width: 18, strength: 0.6, life: 1.9, color: STELLAR[4] }),
      ];
    case 'special':
      switch (e.specialPhase) {
        case 'open':
          // 吸い込みの範囲の外から中心へ縮む輪（どこまで吸うかが見える）
          return [
            wave(e, now, { speed: -BLACK_HOLE_RANGE / 0.7, startRadius: BLACK_HOLE_RANGE, width: 20, strength: 0.9, life: 0.7, color: STELLAR[2] }),
            wave(e, now, { speed: 700, width: 12, strength: 0.5, life: 1, color: STELLAR[1] }),
          ];
        case 'swallow':
          return [wave(e, now, { speed: -140, startRadius: 70, width: 12, strength: 0.8, life: 0.45, color: STELLAR[1] })];
        case 'close':
          return [wave(e, now, { speed: 520, width: 16, strength: 0.6, life: 0.9, color: STELLAR[3] })];
        case 'ignite':
          return [wave(e, now, { speed: 420, width: 8, strength: 0.5, life: 0.5, color: STELLAR[7] })];
        case 'pulse':
          return [
            wave(e, now, { speed: 980, width: 34, strength: 1, life: 1.1, color: STELLAR[8] }),
            wave(e, now + 0.1, { speed: 900, width: 18, strength: 0.7, life: 1.1, color: INK }),
          ];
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

/** 盤面全体が一瞬明るくなる強さ（0〜1）。超新星とパルサーの脈だけ */
export function flashFromEvent(e: GameEvent): number {
  if (e.kind === 'supernova') return 1;
  if (e.kind === 'special' && e.specialPhase === 'pulse') return 0.5;
  if (e.kind === 'merge' && (e.chain ?? 1) >= 3) return 0.35;
  return 0;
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

/** 1 コマの間は変わらない波の値。点ごとに同じ計算をしないように、コマの最初に 1 回だけ作る（12/5 読み直し: 波 10 本で 1 コマ約 7ms） */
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
