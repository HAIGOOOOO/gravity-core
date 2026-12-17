// 盤面の目印（限界リング・射出リング・核・照準の道すじ）。線は引かず、点を並べて描く。
import type { AimView } from '../../contracts/app';
import type { CorePulseView } from '../../contracts/game';
import { CORE_PULSE_SECONDS, CORE_RADIUS, LAUNCH_RADIUS, LIMIT_RADIUS, TIER_RADIUS } from '../../game/constants';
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

/** 限界リング。安全時は澄んだ点線境界、越えている間は赤く脈打ち外周警告ティックを出す */
export function drawLimitRing(ctx: CanvasRenderingContext2D, over: boolean, t: number): void {
  const beat = over ? 0.5 + 0.5 * Math.sin(t * 9) : 0;

  // 各境界点の真裏に宇宙黒の縁取りを敷き、天体や格子の上でも境界線をくっきり分離する
  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  dottedRing(ctx, 0, 0, LIMIT_RADIUS, 13, over ? 5.2 + beat * 1.4 : 4.4);

  if (over) {
    // 越境警告: 大きく脈打つ赤い点リング＋外側の警告ティック点
    ctx.fillStyle = STELLAR[0];
    ctx.globalAlpha = 0.82 + beat * 0.18;
    dottedRing(ctx, 0, 0, LIMIT_RADIUS, 13, 3.1 + beat * 1.6);

    const tickRadius = LIMIT_RADIUS + 11;
    const tickTurn = t * 0.45;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = BACKGROUND;
    dottedRing(ctx, 0, 0, tickRadius, 26, 3.6 + beat * 0.8, tickTurn);
    ctx.fillStyle = STELLAR[0];
    ctx.globalAlpha = 0.58 + beat * 0.42;
    dottedRing(ctx, 0, 0, tickRadius, 26, 1.9 + beat * 0.95, tickTurn);
  } else {
    ctx.fillStyle = DUST;
    ctx.globalAlpha = 0.65;
    dottedRing(ctx, 0, 0, LIMIT_RADIUS, 13, 2.3);
  }

  ctx.globalAlpha = 0.26;
  ctx.fillStyle = DUST;
  dottedRing(ctx, 0, 0, LAUNCH_RADIUS, 16, 1.5);
  ctx.globalAlpha = 1;
}

const GAUGE_SLOTS = 24;
const GAUGE_RADIUS = CORE_RADIUS + 10;
const CROWN_SLOTS = 16;
const CROWN_RADIUS = CORE_RADIUS + 18;

/** 満タン時の鼓動（0〜1）。2 拍の心拍リズムでタップ可能であることを文字なしで伝える */
function readyHeartbeat(t: number): number {
  const phase = (t * 1.35) % 1;
  const d1 = (phase - 0.14) * 13;
  const d2 = (phase - 0.34) * 15;
  const p1 = Math.exp(-d1 * d1);
  const p2 = 0.65 * Math.exp(-d2 * d2);
  return Math.min(1, p1 + p2);
}

/** チャージゲージ輪（満タン時は鼓動する光輪と回転冠、発動中は収束する渦リング） */
function drawCorePulseRing(ctx: CanvasRenderingContext2D, corePulse: CorePulseView, t: number, heartbeat: number, reduced: boolean): void {
  const active = corePulse.activeLeftSeconds > 0;
  if (active) {
    const leftRatio = Math.max(0, Math.min(1, corePulse.activeLeftSeconds / CORE_PULSE_SECONDS));
    // 発動中の減っていく明るい円弧（残り時間を直感で読む）
    for (let i = 0; i < GAUGE_SLOTS; i++) {
      const a = -Math.PI / 2 + (i / GAUGE_SLOTS) * TAU;
      const x = Math.cos(a) * GAUGE_RADIUS;
      const y = Math.sin(a) * GAUGE_RADIUS;
      const on = i / GAUGE_SLOTS < leftRatio;
      ctx.globalAlpha = on ? 0.96 : 0.12;
      ctx.fillStyle = on ? (i % 2 === 0 ? INK : STELLAR[4]) : DUST;
      ctx.beginPath();
      dot(ctx, x, y, on ? 2.7 : 1.3);
      ctx.fill();
    }
    if (reduced) {
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = STELLAR[4];
      dottedRing(ctx, 0, 0, CORE_RADIUS + 16, 14, 1.9);
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = STELLAR[7];
      dottedRing(ctx, 0, 0, CORE_RADIUS + 24, 18, 1.5);
      ctx.globalAlpha = 1;
      return;
    }
    // 中心 (0, 0) へ引き込まれる同心円の収束渦リング
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const phase = (t * 2.5 + k / 3) % 1;
      const ringR = CORE_RADIUS + 34 - phase * 30;
      const fade = Math.sin(phase * Math.PI);
      ctx.globalAlpha = fade * 0.82;
      ctx.fillStyle = phase > 0.55 ? INK : phase > 0.25 ? STELLAR[4] : STELLAR[7];
      dottedRing(ctx, 0, 0, ringR, 14, 1.4 + (1 - phase) * 1.4, -t * 3.4 + k * 0.9);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    return;
  }

  if (corePulse.ready) {
    if (reduced) {
      // 動きを減らす設定: 点滅なしのくっきりした二重リング
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = INK;
      ctx.beginPath();
      for (let i = 0; i < GAUGE_SLOTS; i++) {
        const a = -Math.PI / 2 + (i / GAUGE_SLOTS) * TAU;
        dot(ctx, Math.cos(a) * GAUGE_RADIUS, Math.sin(a) * GAUGE_RADIUS, 2.6);
      }
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = STELLAR[7];
      ctx.beginPath();
      for (let i = 0; i < CROWN_SLOTS; i++) {
        const a = -Math.PI / 2 + (i / CROWN_SLOTS) * TAU;
        dot(ctx, Math.cos(a) * CROWN_RADIUS, Math.sin(a) * CROWN_RADIUS, 2.2);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }

    // 満タン状態: 加算発光ハロー + 外側回転冠リング + 呼吸する波紋リング
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.34 + heartbeat * 0.3;
    ctx.fillStyle = STELLAR[4];
    ctx.beginPath();
    for (let i = 0; i < GAUGE_SLOTS; i++) {
      const a = -Math.PI / 2 + (i / GAUGE_SLOTS) * TAU;
      dot(ctx, Math.cos(a) * GAUGE_RADIUS, Math.sin(a) * GAUGE_RADIUS, 4.1 + heartbeat * 1.5);
    }
    ctx.fill();
    ctx.globalAlpha = 0.88 + heartbeat * 0.12;
    ctx.fillStyle = INK;
    ctx.beginPath();
    for (let i = 0; i < GAUGE_SLOTS; i++) {
      const a = -Math.PI / 2 + (i / GAUGE_SLOTS) * TAU;
      dot(ctx, Math.cos(a) * GAUGE_RADIUS, Math.sin(a) * GAUGE_RADIUS, 2.3 + heartbeat * 0.7);
    }
    ctx.fill();
    ctx.restore();

    // 外側の回転する点冠リング（16 点）
    const crownTurn = t * 1.25;
    for (let i = 0; i < CROWN_SLOTS; i++) {
      const a = -Math.PI / 2 + (i / CROWN_SLOTS) * TAU + crownTurn;
      const major = i % 2 === 0;
      ctx.globalAlpha = (major ? 0.92 : 0.72) * (0.78 + heartbeat * 0.22);
      ctx.fillStyle = major ? INK : STELLAR[7];
      ctx.beginPath();
      dot(ctx, Math.cos(a) * CROWN_RADIUS, Math.sin(a) * CROWN_RADIUS, (major ? 2.5 : 1.9) + heartbeat * 0.95);
      ctx.fill();
    }

    // 穏やかに外へ広がる呼吸リング
    const wavePhase = (t * 0.95) % 1;
    const waveR = GAUGE_RADIUS + 4 + wavePhase * 18;
    ctx.globalAlpha = (1 - wavePhase) * 0.45;
    ctx.fillStyle = STELLAR[7];
    dottedRing(ctx, 0, 0, waveR, 15, 1.7 - wavePhase * 0.6, -t * 0.45);
    ctx.globalAlpha = 1;
    return;
  }

  // 通常チャージ中: 24 スロットの点ゲージ（-PI/2 から時計回りに点灯）
  const ratio = corePulse.max > 0 ? Math.max(0, Math.min(1, corePulse.charge / corePulse.max)) : 0;
  for (let i = 0; i < GAUGE_SLOTS; i++) {
    const a = -Math.PI / 2 + (i / GAUGE_SLOTS) * TAU;
    const x = Math.cos(a) * GAUGE_RADIUS;
    const y = Math.sin(a) * GAUGE_RADIUS;
    const charged = i / GAUGE_SLOTS < ratio;
    ctx.globalAlpha = charged ? 0.9 : 0.14;
    ctx.fillStyle = charged ? (i % 2 === 0 ? STELLAR[7] : STELLAR[8]) : DUST;
    ctx.beginPath();
    dot(ctx, x, y, charged ? 2.3 : 1.4);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * 核: 点で描いた星。熱が上がるほど、中心から赤い点が広がる（熱の量が面積で読める）。
 * pulse は合体のたびに少し膨らむ量（0〜1）。
 * corePulse が渡されたときは、核のすぐ外にチャージゲージ／満タン光輪／発動渦を描く。
 */
export function drawCore(
  ctx: CanvasRenderingContext2D,
  heat: number,
  t: number,
  pulse: number,
  corePulse?: CorePulseView,
  reduced = false,
): void {
  const R = CORE_RADIUS;
  const ready = corePulse?.ready === true;
  const active = corePulse !== undefined && corePulse.activeLeftSeconds > 0;
  const heartbeat = ready && !reduced ? readyHeartbeat(t) : 0;

  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  ctx.beginPath();
  ctx.arc(0, 0, R + 3, 0, TAU);
  ctx.fill();

  const pitch = 5.5;
  const n = Math.floor(R / pitch);
  const hot = R * Math.sqrt(Math.max(0, Math.min(100, heat)) / 100);
  const hotColor = heat >= 80 ? STELLAR[0] : heat >= 50 ? STELLAR[1] : STELLAR[2];
  const idleBreathe = reduced ? 0 : 0.06 * Math.sin(t * 2.1);
  const activeBoost = active ? (reduced ? 0.12 : 0.14 + 0.06 * Math.sin(t * 18)) : 0;
  const breathe = 1 + idleBreathe + pulse * 0.25 + heartbeat * 0.18 + activeBoost;

  // 核は盤面の主役。熱が無くても中身の詰まった星に見えるよう、内側も明るく塗る
  const groups: [string, number, number[]][] = [
    [hotColor, 1, []],
    [active ? INK : STELLAR[4], 1, []],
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

  if (corePulse) drawCorePulseRing(ctx, corePulse, t, heartbeat, reduced);
  ctx.globalAlpha = 1;
}

/** 照準の道すじを等間隔の点で描き、着く所に撃つ天体の大きさの点の輪を出す */
export function drawAimPath(ctx: CanvasRenderingContext2D, aim: AimView, t: number): void {
  const p = aim.prediction;
  if (!p || p.points.length < 2) return;
  const willMerge = p.willMerge && !aim.invalid;
  const color = aim.invalid ? STELLAR[0] : willMerge ? STELLAR[7] : INK;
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

  const total = pts.length / 2;
  // 明るい天体の上でも軌道が埋もれないよう、各点の裏に暗い縁取りを敷く
  ctx.fillStyle = BACKGROUND;
  for (let k = 0; k < pts.length; k += 2) {
    const f = k / 2 / Math.max(1, total);
    ctx.globalAlpha = 0.82 - f * 0.35;
    ctx.beginPath();
    dot(ctx, pts[k]!, pts[k + 1]!, 4.5 - f * 1.2);
    ctx.fill();
  }

  ctx.fillStyle = color;
  for (let k = 0; k < pts.length; k += 2) {
    // 先へ行くほど少し小さく薄く（手前が今の向き、先は予想）
    const f = k / 2 / Math.max(1, total);
    ctx.globalAlpha = 0.96 - f * 0.42;
    ctx.beginPath();
    dot(ctx, pts[k]!, pts[k + 1]!, 2.8 - f * 1.1);
    ctx.fill();
  }

  const last = p.points[p.points.length - 1]!;
  const ringR = TIER_RADIUS[aim.tier] + 4;
  const turn = t * 1.5;

  // 着弾予測リングの裏にも暗い縁取りを敷いて視認性を確保
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = BACKGROUND;
  dottedRing(ctx, last.x, last.y, ringR, 9, 3.8, turn);

  ctx.globalAlpha = 0.95;
  ctx.fillStyle = color;
  dottedRing(ctx, last.x, last.y, ringR, 9, 2.2, turn);

  // 合体予測時は STELLAR[7] の二重ターゲット脈動リングで即座に知らせる
  if (willMerge) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 10);
    const outerR = ringR + 6 + pulse * 3;
    const outerTurn = -t * 1.8;
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = BACKGROUND;
    dottedRing(ctx, last.x, last.y, outerR, 12, 3.4 + pulse * 0.7, outerTurn);
    ctx.globalAlpha = 0.72 + pulse * 0.28;
    ctx.fillStyle = STELLAR[7];
    dottedRing(ctx, last.x, last.y, outerR, 12, 1.8 + pulse * 0.9, outerTurn);
  }
  ctx.globalAlpha = 1;
}
