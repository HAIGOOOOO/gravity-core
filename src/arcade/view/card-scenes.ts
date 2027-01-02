// カードの絵。ゲーム本体と同じ星・光線・穴・爆発を使い、その武器がいちばん派手な瞬間を小さな舞台で見せる。
// 何も覚えない（時刻だけで決まる）ので、所持の一覧の小さな絵にもそのまま使う。
import type { AnyCardId } from './catalog';
import { type Batch, type Frame, SPRITE } from './gl/stage';
import { TAU, TIER_LIGHT } from './palette';
import { clamp01, dot, ease, hash, laser, lightning, line, missile, planet, turret } from './scene';

type Rgb = readonly [number, number, number];
const GOLD: Rgb = [2.6, 1.5, 0.3];
const ICE: Rgb = [0.34, 1.25, 2.7];
const FIRE: Rgb = [2.6, 0.9, 0.18];

/** 舞台の幅（高さは板の比で決まる） */
export const CARD_WORLD = 236;

function sparks(b: Batch, x: number, y: number, u: number, n: number, c: Rgb, speed: number, seed: number): void {
  if (u < 0 || u > 1) return;
  const k = (1 - u) * (1 - u);
  const d = speed * (1 - Math.pow(1 - u, 2.4));
  for (let i = 0; i < n; i++) {
    const a = hash(seed + i * 1.7) * TAU;
    const v = d * (0.35 + 0.65 * hash(seed + i * 4.1));
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    line(b, x + ca * v * 0.72, y + sa * v * 0.72, x + ca * v, y + sa * v, 3.2, c, k * 1.3, 1);
  }
}

function boom(f: Frame, x: number, y: number, r: number, u: number, seed: number): void {
  if (u < 0 || u > 1) return;
  const q = r * (0.35 + 0.65 * (1 - Math.pow(1 - u, 3)));
  f.over_.push(x, y, q, q, seed, SPRITE.fire, u, hash(seed), 1, 1, 1, 1);
  f.over_.push(x + r * 0.3, y - r * 0.24, q * 0.66, q * 0.66, seed + 2, SPRITE.fire, clamp01(u * 1.15), hash(seed + 3), 1, 1, 1, 1);
  const w = r * 1.7 * (1 - Math.pow(1 - u, 2));
  const k = (1 - u) * (1 - u);
  f.over_.push(x, y, w, w, 0, SPRITE.ring, 0.16, seed, FIRE[0] * k, FIRE[1] * k, FIRE[2] * k, 0);
  sparks(f.over_, x, y, u, 16, FIRE, r * 2.3, seed);
  for (let i = 0; i < 7; i++) {
    const a = hash(seed + i * 2.3) * TAU;
    const v = r * 1.9 * u * (0.5 + hash(seed + i * 5.7));
    f.over_.push(x + Math.cos(a) * v, y + Math.sin(a) * v, r * 0.13, r * 0.13, a + u * 7, SPRITE.shard, 1 - u, hash(seed + i), 0.7, 0.4, 0.3, clamp01((1 - u) * 3));
  }
}

function shot(f: Frame, x0: number, y0: number, x1: number, y1: number, u: number, r: number, tier: number, t: number, seed: number): void {
  const x = x0 + (x1 - x0) * u;
  const y = y0 + (y1 - y0) * u;
  const L = Math.hypot(x1 - x0, y1 - y0) || 1;
  const ux = (x1 - x0) / L;
  const uy = (y1 - y0) / L;
  const tail = Math.min(90, u * L);
  line(f.under, x - ux * tail, y - uy * tail, x, y, r * 0.95, TIER_LIGHT[tier]!, 0.85, 1);
  planet(f, x, y, r, tier, t * 0.3 + seed, { seed });
}

/** f は clear 済みで、核の位置と縮尺が入っている */
export function composeCard(f: Frame, id: AnyCardId, t: number, h: number): void {
  const H = h / 2;
  f.lights.push({ x: -60, y: -H * 1.1, z: 0.75, reach: 900, r: 1.25, g: 1.2, b: 1.15 });
  switch (id) {
    case 'rapid':
    case 'gatling': {
      const evo = id === 'gatling';
      const n = evo ? 9 : 6;
      const gy = H * 0.52;
      planet(f, 0, gy, 62, evo ? 5 : 3, t * 0.06, { seed: 2, white: 0.25 * Math.pow(0.5 + 0.5 * Math.sin(t * 40), 3) });
      for (let i = 0; i < n; i++) {
        const u = (t * (evo ? 1.5 : 1.25) + i / n) % 1;
        const x = evo ? Math.sin(i * 2.4 + Math.floor(t * 1.5 + i / n) * 1.9) * 95 : Math.sin(i * 9) * 7;
        shot(f, x, -H * 1.25, 0, gy - 58, u, 15, evo ? 5 : 3, t, i);
        if (evo && u > 0.4) lightning(f.over_, x * (1 - u), -H * 1.25 + (gy - 58 + H * 1.25) * u, 0, gy - 50, t, i, 4, GOLD);
      }
      for (let i = 0; i < 3; i++) sparks(f.over_, 0, gy - 56, (t * 3.4 + i / 3) % 1, 12, evo ? GOLD : TIER_LIGHT[3]!, 90, i + Math.floor(t * 3.4 + i / 3) * 7);
      dot(f.over_, 0, gy - 56, 46, evo ? GOLD : [0.5, 1.4, 2.8], 0.9);
      break;
    }
    case 'turret':
    case 'fortress': {
      const evo = id === 'fortress';
      const n = evo ? 6 : 3;
      const R = Math.min(118, H * 0.82);
      planet(f, 0, 0, evo ? 44 : 50, evo ? 5 : 2, t * 0.06, { seed: 4 });
      for (let i = 0; i < n; i++) {
        const a = t * (evo ? 0.5 : 0.32) + (i / n) * TAU;
        const ph = (t * 1.5 + i * 0.37) % 1;
        const x = Math.cos(a) * R;
        const y = Math.sin(a) * R;
        const u = ph * 1.5;
        if (u < 1) shot(f, x * 0.72, y * 0.72, x * 0.42, y * 0.42, u, 10, evo ? 5 : 2, t, i);
        else sparks(f.over_, x * 0.4, y * 0.4, (u - 1) * 2, 10, evo ? GOLD : TIER_LIGHT[2]!, 50, i + Math.floor(t * 1.5 + i * 0.37));
        turret(f.over_, x, y, a + Math.PI, evo ? 27 : 36, ph, evo ? GOLD : [2.4, 1.1, 0.2]);
      }
      if (evo) {
        for (let i = 0; i < 3; i++) {
          const u = (t * 0.55 + i / 3) % 1;
          const a = -u * TAU * 0.6 + i * 2.1;
          const r = 62 + u * 62;
          missile(f, Math.cos(a) * r, Math.sin(a) * r, a - Math.PI / 2 + 0.3, 12, t, i);
        }
      }
      break;
    }
    case 'multi':
    case 'starfan': {
      const evo = id === 'starfan';
      const by = H * 1.0;
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.3;
        const L = H * 2.15;
        const x1 = Math.cos(a) * L;
        const y1 = by + Math.sin(a) * L;
        if (evo) laser(f, a, 24, L * 1.1, 12 + 3 * Math.sin(t * 20 + i), GOLD, i * 0.31, 0, by);
        for (let k = 0; k < 2; k++) {
          const u = (t * 0.95 + k / 2 + Math.abs(i - 2) * -0.03 + 1) % 1;
          shot(f, 0, by, x1, y1, ease(u) * 0.3 + u * 0.7, 20, evo ? 5 : 1, t, i + k * 5);
        }
      }
      dot(f.over_, 0, by, 74, evo ? GOLD : [2.2, 1.5, 0.4], 0.9 + 0.5 * Math.sin(t * 12));
      break;
    }
    case 'rain': {
      for (let i = 0; i < 17; i++) {
        const u = (t * (0.62 + hash(i) * 0.35) + hash(i * 3.3)) % 1;
        const x = -130 + hash(i * 7.7) * 260;
        const ti = i % 4;
        shot(f, x + 85, -H * 1.25, x - 55, H * 1.25, u, 9 + hash(i * 1.9) * 9, ti, t, i);
      }
      break;
    }
    case 'laser': {
      const a = -0.62 + Math.sin(t * 1.5) * 0.42;
      const targets = [[62, -H * 0.62, 30, 3], [104, -H * 0.08, 22, 0], [-6, -H * 0.3, 24, 4], [84, H * 0.42, 26, 1]] as const;
      const ox = -135;
      const oy = H * 0.72;
      targets.forEach(([x, y, r, ti], i) => {
        const ta = Math.atan2(y - oy, x - ox);
        const near = clamp01(1 - Math.abs(ta - a) / 0.1);
        planet(f, x, y, r, ti, t * 0.1 + i, { seed: i, white: near * 0.8, k: 1 + near });
        if (near > 0) {
          sparks(f.over_, x, y, (t * 2.3 + i * 0.3) % 1, 14, FIRE, 80, i + Math.floor(t * 2.3 + i * 0.3) * 3);
          dot(f.over_, x, y, r * 2.2, ICE, near);
        }
      });
      laser(f, a, 10, 345, 19, ICE, 0.2, ox, oy);
      break;
    }
    case 'missile': {
      const u0 = (t * 0.62) % 1;
      const gx = 34;
      const gy = H * 0.34;
      planet(f, gx, gy, 48, 0, t * 0.05, { seed: 1, k: u0 > 0.72 ? 0.35 : 1, white: u0 > 0.7 && u0 < 0.78 ? 1 : 0 });
      for (let i = 0; i < 4; i++) {
        const sx = -150 + i * 62;
        const sy = -H * 1.2;
        const mx = -130 + i * 92;
        const my = H * 0.05 - i * 16;
        const at = (u: number): [number, number] => {
          const q = 1 - u;
          return [q * q * sx + 2 * q * u * mx + u * u * gx, q * q * sy + 2 * q * u * my + u * u * (gy - 34)];
        };
        const u = clamp01(u0 * 1.55 - i * 0.07);
        if (u > 0 && u < 1) {
          const [x, y] = at(u);
          const [x2, y2] = at(Math.min(1, u + 0.02));
          for (let k = 1; k < 9; k++) {
            const q = u - k * 0.035;
            if (q <= 0) break;
            const [px, py] = at(q);
            f.under.push(px, py, 9 + k * 1.6, 9 + k * 1.6, k, SPRITE.smoke, 0, hash(i + k), 0.3, 0.23, 0.2, 0.55 - k * 0.055);
          }
          missile(f, x, y, Math.atan2(y2 - y, x2 - x), 17, t, i);
        }
        boom(f, gx + (hash(i) - 0.5) * 50, gy - 20 + (hash(i * 3) - 0.5) * 50, 62, (u0 - 0.66 - i * 0.035) * 3, i * 1.3 + 1);
      }
      break;
    }
    case 'magnet': {
      const u = (t * 0.7) % 1;
      const pull = u < 0.62 ? Math.pow(u / 0.62, 2.6) : 1;
      const d = 92 - pull * 50;
      if (u < 0.62) {
        for (const s of [-1, 1]) planet(f, s * d, s * 10, 42, 4, t * 0.1, { seed: s + 2, sa: 0, sk: pull * 0.22 });
        for (let i = 0; i < 4; i++) lightning(f.over_, -d + 30, -10 + (i - 1.5) * 15, d - 30, 10 + (i - 1.5) * 15, t, i * 5, 6, i % 2 ? TIER_LIGHT[4]! : ICE);
      } else {
        const q = (u - 0.62) / 0.38;
        planet(f, 0, 0, 62 * (1 + 0.28 * Math.exp(-q * 7) * Math.cos(q * 15)), 5, t * 0.1, { seed: 2, white: Math.exp(-q * 5) });
        const w = 150 * (1 - Math.pow(1 - q, 3));
        const k = (1 - q) * (1 - q);
        f.over_.push(0, 0, w, w, 0, SPRITE.ring, 0.14, 0.4, 2.4 * k, 1.2 * k, 0.4 * k, 0);
        sparks(f.over_, 0, 0, q, 30, TIER_LIGHT[5]!, 190, Math.floor(t * 0.7));
      }
      break;
    }
    case 'hole':
    case 'devour': {
      const evo = id === 'devour';
      const R = evo ? 52 : 44;
      const n = evo ? 11 : 6;
      for (let i = 0; i < n; i++) {
        const u = (t * 0.42 + i / n) % 1;
        const r = 205 * Math.pow(1 - u, 0.72) + R * 0.5;
        const a = i * 2.4 + u * 3.6;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * 0.86;
        const s = (12 + hash(i) * 13) * (1 - u * 0.45);
        planet(f, x, y, s, i % 5, t * 0.2 + i, { seed: i, sa: a + Math.PI - 0.55, sk: u * u * 1.5 });
        const b = a - 0.35;
        const r2 = r * 1.13;
        line(f.under, Math.cos(b) * r2, Math.sin(b) * r2 * 0.86, x, y, s * 0.9, TIER_LIGHT[i % 5]!, 0.8, 1);
      }
      f.holes.push({ x: 0, y: 0, r: R * (1 + 0.03 * Math.sin(t * 9)), pull: 230, frenzy: evo ? 0.85 : 0.35, open: 1, crush: 0, seed: 1, gain: 1 });
      break;
    }
    default:
      break;
  }
}
