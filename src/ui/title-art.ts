// 入口の絵: 盤面と同じ点の描き方で、核に天体が積もり、合体の波が空間を渡り、虹の彗星が回る。
// 遊ぶ前に「この世界はこう動く」を 1 枚で見せる（説明の文より先に目に入る所）。
// 描き方は盤面の部品をそのまま使う（絵柄を混ぜないため）。

import type { Tier } from '../contracts/game';
import { CORE_RADIUS, TIER_RADIUS } from '../game/constants';
import { drawBody } from '../render/bodies';
import { drawField, type FieldMass } from '../render/dots/field';
import { drawCore } from '../render/dots/guides';
import { BACKGROUND, RAINBOW } from '../render/dots/palette';
import { type Wave, waveAlive, wavesFromEvent } from '../render/dots/waves';
import { drawSpecialBody } from '../render/special-art';

/** 絵の縦に入れる盤面の論理の高さ。核と山がちょうど主役になる寄り方 */
const VIEW_HEIGHT = 270;
/** 核を絵の中心から右へずらす量（論理）。左は見出しの文字の側なので空ける */
const CORE_SHIFT = 70;
/** 縦長の絵（横向きのスマホで左の柱にした時）に横へ入れる論理の幅。山の両端が切れない幅 */
const NARROW_WIDTH = 300;
/** 合体の波を出す間隔（秒） */
const BEAT_SECONDS = 2.6;
/** 彗星の軌道（論理の楕円）と 1 周の秒数 */
const ORBIT = { rx: 230, ry: 96, tilt: -0.28, seconds: 7 } as const;
const TRAIL = 16;
/** 波の速さの倍率。絵は盤面より狭いので、盤面と同じ速さだと 0.4 秒で枠を抜けて見えない */
const WAVE_SLOW = 0.35;

/** 核に積もった山。角度（ラジアン）と Tier。核に触れて並ぶ */
const PILE: readonly (readonly [number, Tier])[] = [
  [-1.75, 4],
  [-0.55, 2],
  [0.3, 1],
  [1.25, 0],
  [2.6, 3],
  [-2.75, 1],
];

type Placed = Readonly<{ x: number; y: number; tier: Tier }>;

function pile(): Placed[] {
  return PILE.map(([a, tier]) => {
    const d = CORE_RADIUS + TIER_RADIUS[tier] + 1;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, tier };
  });
}

function orbitAt(t: number): [number, number] {
  const a = (t / ORBIT.seconds) * Math.PI * 2;
  const x = Math.cos(a) * ORBIT.rx;
  const y = Math.sin(a) * ORBIT.ry;
  const c = Math.cos(ORBIT.tilt);
  const s = Math.sin(ORBIT.tilt);
  return [x * c - y * s, x * s + y * c];
}

/** 合体の波。山の天体を順に鳴らす（同じ所ばかり光らない） */
function beatWaves(bodies: readonly Placed[], t: number): Wave[] {
  const waves: Wave[] = [];
  const last = Math.floor(t / BEAT_SECONDS);
  // 前の拍の波もまだ走っている間は残す（波は盤面の端まで 1.5 秒ほどかかる）
  for (let k = Math.max(0, last - 1); k <= last; k++) {
    const b = bodies[(k * 2 + 1) % bodies.length]!;
    const merge = { sequence: k, tick: 0, kind: 'merge' as const, x: b.x, y: b.y, resultTier: b.tier, chain: k % 3 === 2 ? 2 : 1 };
    for (const base of wavesFromEvent(merge, k * BEAT_SECONDS + 0.4)) {
      const w = { ...base, speed: base.speed * WAVE_SLOW };
      if (waveAlive(w, t)) waves.push(w);
    }
  }
  return waves;
}

function paint(canvas: HTMLCanvasElement, t: number, still: boolean): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, w, h);
  // 横長なら高さに合わせて核を右へ。縦長の柱なら、山が切れないよう幅にも合わせ、核を真ん中に置く
  const narrow = w < h * 1.4;
  const scale = narrow ? Math.min(h / VIEW_HEIGHT, w / NARROW_WIDTH) : h / VIEW_HEIGHT;
  ctx.setTransform(scale, 0, 0, scale, w / 2 + (narrow ? 0 : CORE_SHIFT) * scale, h / 2);

  const bodies = pile();
  const [cx, cy] = orbitAt(t);
  const masses: FieldMass[] = bodies.map((b) => ({ x: b.x, y: b.y, radius: TIER_RADIUS[b.tier] }));
  masses.push({ x: cx, y: cy, radius: TIER_RADIUS[0] });
  const waves = still ? [] : beatWaves(bodies, t);
  // 波が出た直後だけ、核が少し膨らむ
  const sinceBeat = (t - 0.4) % BEAT_SECONDS;
  const pulse = still || t < 0.4 ? 0 : Math.max(0, 1 - sinceBeat * 3);
  drawField(ctx, { masses, holes: [], waves, now: t, flash: 0, squeeze: 0 });
  drawCore(ctx, 18, t, pulse);
  for (const [i, b] of bodies.entries()) drawBody(ctx, b.tier, b.x, b.y, TIER_RADIUS[b.tier], { seed: i + 3, timeSeconds: t });

  // 彗星の尾: 軌道の少し前の位置を、虹の順に小さく薄く
  for (let i = TRAIL; i >= 1; i--) {
    const [x, y] = orbitAt(t - i * 0.045);
    const f = 1 - i / TRAIL;
    ctx.globalAlpha = 0.2 + f * 0.6;
    ctx.fillStyle = RAINBOW[i % RAINBOW.length]!;
    ctx.beginPath();
    ctx.arc(x, y, TIER_RADIUS[0] * (0.12 + f * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawSpecialBody(ctx, 'comet', cx, cy, TIER_RADIUS[0], t);
}

/** 入口の絵を作る。画面から外れたら自分で止まる。reducedMotion の時は 1 枚の静止画 */
export function titleArt(setting: boolean | null): HTMLCanvasElement {
  // 設定が「未選択」なら端末の設定に従う（盤面と同じ決め方）
  const reducedMotion = setting ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'title-art';
  canvas.setAttribute('aria-hidden', 'true');
  const start = performance.now();
  const fit = (): void => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(canvas.clientWidth * dpr);
    const ch = Math.round(canvas.clientHeight * dpr);
    if (cw > 0 && (canvas.width !== cw || canvas.height !== ch)) {
      canvas.width = cw;
      canvas.height = ch;
    }
  };
  const frame = (now: number): void => {
    // 付ける前の 1 コマ目は大きさが 0。外れた後は止まる
    if (!canvas.isConnected && now - start > 1000) return;
    fit();
    // 静止画でも、彗星が山の右上に来る見やすい時刻で止める
    paint(canvas, reducedMotion ? 2.2 : 1.2 + (now - start) / 1000, reducedMotion);
    if (!reducedMotion || canvas.width === 0) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return canvas;
}
