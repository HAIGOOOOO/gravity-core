// 盤面の目印（限界リング・射出リング・核・照準の道すじ）。線は引かず、点を並べて描く。
import type { AimView } from '../../contracts/app';
import { CORE_RADIUS, LAUNCH_RADIUS, LIMIT_RADIUS, TIER_RADIUS } from '../../game/constants';
import { BACKGROUND, DUST, INK, STELLAR, TAU } from './palette';

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, TAU);
}

/** 点の輪。gap は点と点の間（論理 px）、turn で並びが回る */
export function dottedRing(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, gap: number, r: number, turn = 0): void {
  const n = Math.max(6, Math.round((TAU * radius) / gap));
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + turn;
    dot(ctx, x + Math.cos(a) * radius, y + Math.sin(a) * radius, r);
  }
  ctx.fill();
}

/** 限界リング。越えている間は赤く、点が脈を打つ */
export function drawLimitRing(ctx: CanvasRenderingContext2D, over: boolean, t: number): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  dottedRing(ctx, 0, 0, LIMIT_RADIUS, 24, 5.5);
  const beat = over ? 0.5 + 0.5 * Math.sin(t * 9) : 0;
  ctx.fillStyle = over ? STELLAR[0] : DUST;
  // 負ける線なので、盤面でいちばん目立つ「線」にする（点の間を詰める）
  ctx.globalAlpha = over ? 0.75 + beat * 0.25 : 0.8;
  dottedRing(ctx, 0, 0, LIMIT_RADIUS, 13, over ? 2.8 + beat * 1.4 : 2.3);
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = DUST;
  dottedRing(ctx, 0, 0, LAUNCH_RADIUS, 16, 1.6);
  ctx.globalAlpha = 1;
}

/**
 * 核: 点で描いた星。熱が上がるほど、中心から赤い点が広がる（熱の量が面積で読める）。
 * pulse は合体のたびに少し膨らむ量（0〜1）。
 */
export function drawCore(ctx: CanvasRenderingContext2D, heat: number, t: number, pulse: number): void {
  const R = CORE_RADIUS;
  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  ctx.beginPath();
  ctx.arc(0, 0, R + 3, 0, TAU);
  ctx.fill();
  const pitch = 5.5;
  const n = Math.floor(R / pitch);
  const hot = R * Math.sqrt(Math.max(0, Math.min(100, heat)) / 100);
  const hotColor = heat >= 80 ? STELLAR[0] : heat >= 50 ? STELLAR[1] : STELLAR[2];
  const breathe = 1 + 0.06 * Math.sin(t * 2.1) + pulse * 0.25;
  // 核は盤面の主役。熱が無くても中身の詰まった星に見えるよう、内側も明るく塗る
  const groups: [string, number, number[]][] = [
    [hotColor, 1, []],
    [STELLAR[4], 1, []],
    [STELLAR[3], 0.72, []],
  ];
  for (let row = -n; row <= n; row++) {
    for (let col = -n; col <= n; col++) {
      const x = col * pitch;
      const y = row * pitch;
      const d = Math.hypot(x, y);
      if (d > R) continue;
      const g = d < hot ? 0 : d > R - pitch * 1.1 ? 1 : 2;
      groups[g]![2].push(x, y);
    }
  }
  for (const [color, a, list] of groups) {
    ctx.globalAlpha = a;
    ctx.fillStyle = color;
    ctx.beginPath();
    const r = (color === STELLAR[3] ? 1.65 : 2) * breathe;
    for (let k = 0; k < list.length; k += 2) dot(ctx, list[k]!, list[k + 1]!, r);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** 照準の道すじを等間隔の点で描き、着く所に撃つ天体の大きさの点の輪を出す */
export function drawAimPath(ctx: CanvasRenderingContext2D, aim: AimView, t: number): void {
  const p = aim.prediction;
  if (!p || p.points.length < 2) return;
  const color = aim.invalid ? STELLAR[0] : p.willMerge ? STELLAR[7] : INK;
  const gap = 15;
  // 点が射出点から着く所へ流れる（どちらへ飛ぶかが止まっていても分かる）
  let carry = gap - ((t * 40) % gap);
  const pts: number[] = [];
  for (let i = 1; i < p.points.length; i++) {
    const a = p.points[i - 1]!;
    const b = p.points[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    let s = carry;
    while (s <= len) {
      pts.push(a.x + ((b.x - a.x) * s) / len, a.y + ((b.y - a.y) * s) / len);
      s += gap;
    }
    carry = s - len;
  }
  ctx.fillStyle = color;
  const total = pts.length / 2;
  for (let k = 0; k < pts.length; k += 2) {
    // 先へ行くほど少し小さく薄く（手前が今の向き、先は予想）
    const f = k / 2 / Math.max(1, total);
    ctx.globalAlpha = 0.95 - f * 0.45;
    ctx.beginPath();
    dot(ctx, pts[k]!, pts[k + 1]!, 2.8 - f * 1.1);
    ctx.fill();
  }
  const last = p.points[p.points.length - 1]!;
  ctx.globalAlpha = 0.9;
  dottedRing(ctx, last.x, last.y, TIER_RADIUS[aim.tier] + 4, 9, 2, t * 1.5);
  ctx.globalAlpha = 1;
}
