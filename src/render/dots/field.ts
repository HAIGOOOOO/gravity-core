// 背景の格子（点の盤面の「空間」）。天体と核の重さで点が引き寄せられ、波の通る所で点が大きく明るくなる。
// ブラックホールが開いている間は、まわりの点が渦を巻いて吸い込まれ、パルサーの脈やコアパルスで盤面全体が核へ縮む。
import { BLACK_HOLE_RANGE, CORE_RADIUS } from '../../game/constants';
import { DUST, FIELD_PITCH, RAINBOW, STELLAR, TAU } from './palette';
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
  /** 0〜1。重力崩壊コア・パルスの発動強さ */
  corePulse?: number;
}>;

const HALF = 480;
const COUNT = Math.round((HALF * 2) / FIELD_PITCH);
const START = -HALF + FIELD_PITCH / 2;
/** 重さの引き寄せの最大（点の間隔に対する割合）。これより強く曲げると格子に見えなくなる */
const MAX_PULL = FIELD_PITCH * 0.6;
const CORE_REACH = CORE_RADIUS * 1.4 * 7;
const CORE_REACH2 = CORE_REACH * CORE_REACH;
const CORE_R2K = (CORE_RADIUS * 1.4) ** 2 * 0.22;
/** ブラックホールの視覚的な渦の届く半径（吸い込み範囲より一回り広い） */
const HOLE_VISUAL_RANGE = BLACK_HOLE_RANGE * 1.45;
const HOLE_VISUAL_RANGE2 = HOLE_VISUAL_RANGE * HOLE_VISUAL_RANGE;
/** 波の点の大きさを何段に分けて描くか（段ごとに 1 回の fill） */
const WAVE_LEVELS = 6;
const WAVE_RADIUS = [2.0, 2.9, 3.8, 4.7, 5.7, 6.8] as const;
const WAVE_ALPHA = [0.42, 0.56, 0.7, 0.84, 0.94, 1.0] as const;
/** 平常時の背景ちり格子は控えめに抑え、天体とイベント波のコントラストを際立たせる */
const DUST_ALPHA = [0.09, 0.15, 0.23, 0.34] as const;
const DUST_SIZE = [1.3, 1.5, 1.8, 2.2] as const;

type LevelBuckets = Map<string, number[][]>;

function pushLit(buckets: LevelBuckets, color: string, level: number, x: number, y: number): void {
  let byLevel = buckets.get(color);
  if (!byLevel) {
    byLevel = [[], [], [], [], [], []];
    buckets.set(color, byLevel);
  }
  byLevel[level]!.push(x, y);
}

function waveColorAt(w: Wave, x: number, y: number, now: number): string {
  if (w.color !== 'rainbow') return w.color;
  const a = (Math.atan2(y - w.y, x - w.x) + Math.PI) / TAU;
  return RAINBOW[Math.floor((a * RAINBOW.length + now * 3) % RAINBOW.length)]!;
}

export function drawField(ctx: CanvasRenderingContext2D, input: FieldInput): void {
  // 明るさ 4 段のちり（四角で十分小さい）と、波・渦・コアパルスで光る点（段ごとの丸）に分けて、まとめて塗る
  const dust: number[][] = [[], [], [], []];
  const lit: LevelBuckets = new Map();
  const flash = input.flash;
  const squeeze = input.squeeze;
  const corePulse = input.corePulse ?? 0;
  const now = input.now;
  const masses = input.masses;
  const holes = input.holes;
  const massCount = masses.length;
  const holeCount = holes.length;
  const rings = waveRings(input.waves, now);
  const ringCount = rings.length;
  const squeezeBreath = squeeze > 0 ? squeeze * 0.16 * (1 + 0.25 * Math.sin(now * 28)) : 0;
  const pulseSwirlMod = corePulse > 0 ? 1 + 0.15 * Math.sin(now * 16) : 0;

  for (let i = 0; i < COUNT; i++) {
    const gx = START + i * FIELD_PITCH;
    for (let j = 0; j < COUNT; j++) {
      const gy = START + j * FIELD_PITCH;

      // 核と天体の重さによる引き寄せ（オブジェクト生成なしで計算）
      let dx = 0;
      let dy = 0;
      {
        const ex = -gx;
        const ey = -gy;
        const d2 = ex * ex + ey * ey;
        if (d2 <= CORE_REACH2 && d2 >= 1) {
          const k = Math.min(0.4, CORE_R2K / d2);
          dx += ex * k;
          dy += ey * k;
        }
      }
      for (let mIdx = 0; mIdx < massCount; mIdx++) {
        const m = masses[mIdx]!;
        const ex = m.x - gx;
        const ey = m.y - gy;
        const d2 = ex * ex + ey * ey;
        const reach = m.radius * 7;
        if (d2 > reach * reach || d2 < 1) continue;
        const k = Math.min(0.4, ((m.radius * m.radius) / d2) * 0.22);
        dx += ex * k;
        dy += ey * k;
      }
      const len = Math.hypot(dx, dy);
      if (len > MAX_PULL) {
        const scale = MAX_PULL / len;
        dx *= scale;
        dy *= scale;
      }
      let x = gx + dx;
      let y = gy + dy;
      let bright = Math.min(1, len / MAX_PULL);

      // ブラックホールの渦歪み（中心近くは降着円盤の高温色で丸く光る）
      let vortexNear = 0;
      for (let hIdx = 0; hIdx < holeCount; hIdx++) {
        const h = holes[hIdx]!;
        const ex = x - h.x;
        const ey = y - h.y;
        const d2 = ex * ex + ey * ey;
        if (d2 >= HOLE_VISUAL_RANGE2 || d2 < 0.25) continue;
        const d = Math.sqrt(d2);
        const t = 1 - d / HOLE_VISUAL_RANGE;
        const near = t * t * h.strength;
        const turn = near * 3.8 + near * now * 2.8;
        const shrink = 1 - near * 0.68;
        const c = Math.cos(turn);
        const s = Math.sin(turn);
        x = h.x + (ex * c - ey * s) * shrink;
        y = h.y + (ex * s + ey * c) * shrink;
        bright = Math.max(bright, near * 1.8);
        if (near > vortexNear) vortexNear = near;
      }

      // パルサーの脈による高周波リズム付きの締め付け
      if (squeeze > 0) {
        const d = Math.hypot(x, y);
        const k = squeezeBreath * Math.max(0, 1 - d / 900);
        x -= x * k;
        y -= y * k;
        bright = Math.max(bright, squeeze * 0.55);
      }

      // 重力崩壊コア・パルスによる盤面全体の核への収束と渦
      let pulseGlow = 0;
      if (corePulse > 0) {
        const d = Math.hypot(x, y);
        if (d > 0.5) {
          const prox = Math.max(0, 1 - d / 680);
          const shrink = 1 - corePulse * (0.14 + 0.14 * prox);
          const swirl = corePulse * (0.18 + 0.28 * prox) * pulseSwirlMod;
          const c = Math.cos(swirl);
          const s = Math.sin(swirl);
          const nx = (x * c - y * s) * shrink;
          const ny = (x * s + y * c) * shrink;
          x = nx;
          y = ny;
          bright = Math.max(bright, corePulse * (0.45 + 0.85 * prox));
          pulseGlow = corePulse * (0.25 + 0.75 * prox);
        }
      }

      // 波の重なりを評価（最も強い波を採用）
      let best = 0;
      let bestWave: Wave | null = null;
      for (let rIdx = 0; rIdx < ringCount; rIdx++) {
        const r = rings[rIdx]!;
        const v = ringIntensity(r, x, y);
        if (v > best) {
          best = v;
          bestWave = r.wave;
        }
      }
      if (bestWave && best > 0.06) {
        const level = Math.min(WAVE_LEVELS - 1, Math.floor(best * WAVE_LEVELS));
        pushLit(lit, waveColorAt(bestWave, x, y, now), level, x, y);
        continue;
      }

      // ブラックホール内周の降着高温色（STELLAR[1..3]）
      if (vortexNear > 0.25) {
        const color = vortexNear > 0.65 ? STELLAR[3] : vortexNear > 0.42 ? STELLAR[2] : STELLAR[1];
        const level = Math.min(3, Math.floor((vortexNear - 0.25) * 5.2));
        pushLit(lit, color, level, x, y);
        continue;
      }

      // コアパルス発動中の恒星ゴールド／青白グロー（STELLAR[4] / STELLAR[7]）
      if (pulseGlow > 0.32) {
        const color = pulseGlow > 0.62 ? STELLAR[7] : STELLAR[4];
        const level = Math.min(3, Math.floor((pulseGlow - 0.22) * 4.2));
        pushLit(lit, color, level, x, y);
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
    const s = DUST_SIZE[level]! * (1 + flash * 0.85);
    ctx.globalAlpha = Math.min(1, DUST_ALPHA[level]! + flash * 0.48);
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 2) ctx.rect(list[k]! - s / 2, list[k + 1]! - s / 2, s, s);
    ctx.fill();
  }

  // 波・渦・コアパルスの丸い点（最上位ピーク段のみ加算合成 'lighter' で盤面全体を発光させる）
  for (let level = 0; level < WAVE_LEVELS; level++) {
    const r = WAVE_RADIUS[level]!;
    ctx.globalCompositeOperation = level === WAVE_LEVELS - 1 ? 'lighter' : 'source-over';
    ctx.globalAlpha = WAVE_ALPHA[level]!;
    for (const [color, byLevel] of lit) {
      const list = byLevel[level]!;
      if (!list.length) continue;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let k = 0; k < list.length; k += 2) {
        ctx.moveTo(list[k]! + r, list[k + 1]!);
        ctx.arc(list[k]!, list[k + 1]!, r, 0, TAU);
      }
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}
