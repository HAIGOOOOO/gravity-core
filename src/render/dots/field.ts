// 背景の格子（点の盤面の「空間」）。天体と核の重さで点が引き寄せられ、波の通る所で点が大きく明るくなる。
// ブラックホールが開いている間は、まわりの点が渦を巻いて吸い込まれ、パルサーの脈の後は盤面全体が核へ縮む。
import { BLACK_HOLE_RANGE, CORE_RADIUS } from '../../game/constants';
import { DUST, FIELD_PITCH, RAINBOW, TAU } from './palette';
import { type Wave, ringIntensity, waveRings } from './waves';

export type FieldMass = Readonly<{ x: number; y: number; radius: number }>;
export type FieldInput = Readonly<{
  masses: readonly FieldMass[];
  /** 開いているブラックホール（strength 0〜1 は開き具合） */
  holes: readonly Readonly<{ x: number; y: number; strength: number }>[];
  waves: readonly Wave[];
  now: number;
  /** 0〜1。盤面全体の点が一瞬だけ大きく明るくなる */
  flash: number;
  /** 0〜1。パルサーの脈で山が締まっている強さ */
  squeeze: number;
}>;

const HALF = 480;
const COUNT = Math.round((HALF * 2) / FIELD_PITCH);
const START = -HALF + FIELD_PITCH / 2;
/** 重さの引き寄せの最大（点の間隔に対する割合）。これより強く曲げると格子に見えなくなる */
const MAX_PULL = FIELD_PITCH * 0.6;
const CORE_MASS: FieldMass = { x: 0, y: 0, radius: CORE_RADIUS * 1.4 };
/** 波の点の大きさを何段に分けて描くか（段ごとに 1 回の fill） */
const WAVE_LEVELS = 5;

type Buckets = Map<string, number[]>;
function push(b: Buckets, key: string, x: number, y: number): void {
  const list = b.get(key);
  if (list) list.push(x, y);
  else b.set(key, [x, y]);
}

/** 格子の 1 点を、重さ・ブラックホール・締め付けで動かした位置 */
function warp(input: FieldInput, gx: number, gy: number): [number, number, number] {
  let dx = 0;
  let dy = 0;
  const pull = (m: FieldMass) => {
    const ex = m.x - gx;
    const ey = m.y - gy;
    const d2 = ex * ex + ey * ey;
    const reach = m.radius * 7;
    if (d2 > reach * reach || d2 < 1) return;
    const k = Math.min(0.4, ((m.radius * m.radius) / d2) * 0.22);
    dx += ex * k;
    dy += ey * k;
  };
  pull(CORE_MASS);
  for (const m of input.masses) pull(m);
  const len = Math.hypot(dx, dy);
  if (len > MAX_PULL) {
    dx *= MAX_PULL / len;
    dy *= MAX_PULL / len;
  }
  let x = gx + dx;
  let y = gy + dy;
  let bright = Math.min(1, len / MAX_PULL);
  for (const h of input.holes) {
    const ex = x - h.x;
    const ey = y - h.y;
    const d = Math.hypot(ex, ey);
    if (d >= BLACK_HOLE_RANGE || d < 0.5) continue;
    // 中心に近いほど強く回して縮める（渦）。回る速さは時間で進む
    const near = (1 - d / BLACK_HOLE_RANGE) ** 2 * h.strength;
    const turn = near * 2.2 + near * input.now * 1.6;
    const shrink = 1 - near * 0.55;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    x = h.x + (ex * c - ey * s) * shrink;
    y = h.y + (ex * s + ey * c) * shrink;
    bright = Math.max(bright, near * 1.6);
  }
  if (input.squeeze > 0) {
    const d = Math.hypot(x, y);
    const k = input.squeeze * 0.16 * Math.max(0, 1 - d / 900);
    x -= x * k;
    y -= y * k;
    bright = Math.max(bright, input.squeeze * 0.5);
  }
  return [x, y, bright];
}

function waveColorAt(w: Wave, x: number, y: number, now: number): string {
  if (w.color !== 'rainbow') return w.color;
  const a = (Math.atan2(y - w.y, x - w.x) + Math.PI) / TAU;
  return RAINBOW[Math.floor((a * RAINBOW.length + now * 3) % RAINBOW.length)]!;
}

const DUST_ALPHA = [0.2, 0.3, 0.42, 0.6];
const DUST_SIZE = [1.5, 1.7, 2, 2.4];

export function drawField(ctx: CanvasRenderingContext2D, input: FieldInput): void {
  // 明るさ 4 段のちり（四角で十分小さい）と、波に乗った点（段ごとの丸）に分けて、まとめて塗る
  const dust: number[][] = [[], [], [], []];
  const lit: Buckets = new Map();
  const flash = input.flash;
  const rings = waveRings(input.waves, input.now);
  for (let i = 0; i < COUNT; i++) {
    for (let j = 0; j < COUNT; j++) {
      const [x, y, bright] = warp(input, START + i * FIELD_PITCH, START + j * FIELD_PITCH);
      let best = 0;
      let bestWave: Wave | null = null;
      for (const r of rings) {
        const v = ringIntensity(r, x, y);
        if (v > best) {
          best = v;
          bestWave = r.wave;
        }
      }
      if (bestWave && best > 0.06) {
        const level = Math.min(WAVE_LEVELS - 1, Math.floor(best * WAVE_LEVELS));
        push(lit, `${waveColorAt(bestWave, x, y, input.now)}|${level}`, x, y);
        continue;
      }
      const level = Math.min(3, Math.floor(bright * 2.2 + flash * 3));
      dust[level]!.push(x, y);
    }
  }
  ctx.fillStyle = DUST;
  for (let level = 0; level < 4; level++) {
    const list = dust[level]!;
    if (!list.length) continue;
    const s = DUST_SIZE[level]! * (1 + flash * 0.8);
    ctx.globalAlpha = Math.min(1, DUST_ALPHA[level]! + flash * 0.25);
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 2) ctx.rect(list[k]! - s / 2, list[k + 1]! - s / 2, s, s);
    ctx.fill();
  }
  for (const [key, list] of lit) {
    const [color, levelText] = key.split('|');
    const level = Number(levelText);
    // いちばん強い所は、点が隣とつながる手前まで大きくなる
    const r = 1.1 + (level + 1) * 0.95;
    ctx.globalAlpha = 0.45 + level * 0.13;
    ctx.fillStyle = color!;
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 2) {
      ctx.moveTo(list[k]! + r, list[k + 1]!);
      ctx.arc(list[k]!, list[k + 1]!, r, 0, TAU);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
