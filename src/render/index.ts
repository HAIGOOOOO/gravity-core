// 盤面の描画（docs/DESIGN.md の「点の盤面」）。背景の格子・目印・核・天体・照準を、すべて点で描く。
// 合体・連鎖・超新星・特殊天体の出来事は handleEvents で受け取り、盤面全体を走る波にする。
// 関数名と引数は変えないこと（見本ページ・共有画像・音の見本もこの関数を使う）。

import type { BoardFrame, BoardRenderer } from '../contracts/app';
import type { BodyView, GameEvent } from '../contracts/game';
import {
  BLACK_HOLE_RANGE,
  BLACK_HOLE_SECONDS,
  CORE_PULSE_SECONDS,
  LAUNCH_RADIUS,
  PULSAR_FUSE_SECONDS,
  PULSAR_PULL_RANGE,
  PULSAR_SQUEEZE_SECONDS,
  TIER_RADIUS,
} from '../game/constants';
import { applyLogicalTransform, fitCanvas } from '../shared/coords';
import { drawBody } from './bodies';
import { drawField, type FieldMass } from './dots/field';
import { drawAimPath, drawCore, drawLimitRing, dottedRing } from './dots/guides';
import { BACKGROUND, INK, RAINBOW, STELLAR, TAU } from './dots/palette';
import { flashFromEvent, MAX_WAVES, type Wave, waveAlive, wavesFromEvent } from './dots/waves';
import { drawSpecialBody } from './special-art';

/** 彗星の尾に残す位置の数（1 コマに 1 つ） */
const TRAIL_LENGTH = 26;
/** 高速移動・圧縮時の残像リングに残すコマ数 */
const AFTERIMAGE_FRAMES = 3;
/** 通常時に残像を出す速さのしきい値（論理 px/秒） */
const AFTERIMAGE_SPEED = 260;
/** コアパルス・パルサー圧縮中に残像を出す速さのしきい値 */
const SQUEEZE_AFTERIMAGE_SPEED = 45;

type Placed = { body: BodyView; x: number; y: number };

/** ブラックホールの開き具合（0〜1）。開いて 0.25 秒で開ききり、閉じる前の 0.25 秒で閉じる */
export function holeOpenness(leftSeconds: number): number {
  return Math.max(0, Math.min(1, (BLACK_HOLE_SECONDS - leftSeconds) * 4, leftSeconds * 4));
}

/** 合体で生まれた天体の弾み。この秒数で元の大きさに落ち着く */
export const BIRTH_POP_SECONDS = 0.4;

/** 合体で生まれた天体の大きさの倍率。0.75 倍で出て、1.1 倍ほどまで行き過ぎてから戻る（2 つが 1 つに詰まる感じ） */
export function birthScale(age: number): number {
  if (age < 0 || age >= BIRTH_POP_SECONDS) return 1;
  return 1 - 0.25 * Math.cos((age / 0.24) * Math.PI * 2) * Math.exp(-8 * age);
}

export function createBoardRenderer(canvas: HTMLCanvasElement): BoardRenderer {
  const ctx = canvas.getContext('2d')!;
  let waves: Wave[] = [];
  let flash = 0;
  let corePulse = 0;
  let lastTime = 0;
  let lastDrawTime = 0;
  let lastTick = 0;
  let reduced = false;
  const trails = new Map<number, number[]>();
  const afterimages = new Map<number, number[]>();
  /** 合体で生まれた天体の番号と、生まれた時刻 */
  const births = new Map<number, number>();

  function handleEvents(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.kind === 'merge') corePulse = Math.min(1, corePulse + 0.5);
      else if (e.kind === 'supernova') corePulse = Math.max(corePulse, 1.0);
      else if (e.kind === 'corePulse') {
        if (e.corePulsePhase === 'activate') corePulse = Math.max(corePulse, 1.0);
        else if (e.corePulsePhase === 'ready') corePulse = Math.max(corePulse, 0.65);
      } else if (e.kind === 'special') {
        if (e.specialPhase === 'pulse') corePulse = Math.max(corePulse, 0.85);
        else if (e.specialPhase === 'open') corePulse = Math.max(corePulse, 0.7);
      }
      if (reduced) continue;
      // 合体の出来事の 3 つ目の番号が、生まれた天体
      const child = e.kind === 'merge' ? e.bodyIds?.[2] : undefined;
      if (child !== undefined) births.set(child, lastTime);
      waves.push(...wavesFromEvent(e, lastTime));
      flash = Math.max(flash, flashFromEvent(e));
    }
    if (waves.length > MAX_WAVES) waves = waves.slice(waves.length - MAX_WAVES);
  }

  function place(frame: BoardFrame): Placed[] {
    const before = new Map(frame.prev.bodies.map((b) => [b.id, b]));
    return frame.curr.bodies.map((b) => {
      const p = before.get(b.id);
      return { body: b, x: p ? p.x + (b.x - p.x) * frame.alpha : b.x, y: p ? p.y + (b.y - p.y) * frame.alpha : b.y };
    });
  }

  function updateTrails(placed: Placed[]): void {
    if (reduced) {
      trails.clear();
      return;
    }
    const alive = new Set<number>();
    for (const { body, x, y } of placed) {
      if (body.kind !== 'comet') continue;
      alive.add(body.id);
      const list = trails.get(body.id) ?? [];
      list.push(x, y);
      if (list.length > TRAIL_LENGTH * 2) list.splice(0, list.length - TRAIL_LENGTH * 2);
      trails.set(body.id, list);
    }
    for (const id of trails.keys()) if (!alive.has(id)) trails.delete(id);
  }

  function updateAfterimages(placed: Placed[], squeezing: boolean): void {
    if (reduced) {
      afterimages.clear();
      return;
    }
    const alive = new Set<number>();
    for (const { body, x, y } of placed) {
      alive.add(body.id);
      const speed = Math.hypot(body.vx, body.vy);
      const active = speed > AFTERIMAGE_SPEED || (squeezing && speed > SQUEEZE_AFTERIMAGE_SPEED);
      const list = afterimages.get(body.id);
      if (active) {
        const next = list ?? [];
        next.push(x, y);
        if (next.length > AFTERIMAGE_FRAMES * 2) next.splice(0, next.length - AFTERIMAGE_FRAMES * 2);
        afterimages.set(body.id, next);
      } else if (list) {
        list.splice(0, 2);
        if (list.length <= 2) afterimages.delete(body.id);
      }
    }
    for (const id of afterimages.keys()) if (!alive.has(id)) afterimages.delete(id);
  }

  /** 虹の彗星の尾: 中心の大きな点流 + 法線方向へ散る温度 9 段＆虹の微粒子 + 先頭の加算発光 */
  function drawTrail(list: number[], radius: number): void {
    const n = list.length / 2;
    if (n < 2) return;
    for (let i = 0; i < n - 1; i++) {
      const f = i / (n - 1);
      const x = list[i * 2]!;
      const y = list[i * 2 + 1]!;
      const nx = list[(i + 1) * 2]!;
      const ny = list[(i + 1) * 2 + 1]!;
      const dx = nx - x;
      const dy = ny - y;
      const len = Math.hypot(dx, dy);

      // 中心の太い尾（虹の粒）
      ctx.globalAlpha = 0.2 + f * 0.72;
      ctx.fillStyle = RAINBOW[(n - 1 - i) % RAINBOW.length]!;
      ctx.beginPath();
      ctx.arc(x, y, radius * (0.1 + f * 0.34), 0, TAU);
      ctx.fill();

      // 進行方向に垂直な両脇の微粒子（温度 9 段グラデーション）
      if (len > 0.2) {
        const px = -dy / len;
        const py = dx / len;
        const spread = radius * (0.28 + (1 - f) * 0.62) * (0.75 + 0.25 * Math.sin(i * 1.9));
        const microR = radius * (0.065 + f * 0.115);
        const tempIndex = Math.min(STELLAR.length - 1, Math.floor(f * STELLAR.length));
        ctx.globalAlpha = 0.16 + f * 0.54;
        ctx.fillStyle = STELLAR[tempIndex]!;
        ctx.beginPath();
        ctx.arc(x + px * spread, y + py * spread, microR, 0, TAU);
        ctx.moveTo(x - px * spread + microR, y - py * spread);
        ctx.arc(x - px * spread, y - py * spread, microR, 0, TAU);
        ctx.fill();
      }
    }

    // 先頭付近の最も明るい点へほのかな加算発光を重ねる
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const headStart = Math.max(0, n - 6);
    for (let i = headStart; i < n - 1; i++) {
      const f = (i - headStart + 1) / Math.max(1, n - 1 - headStart);
      ctx.globalAlpha = f * 0.42;
      ctx.fillStyle = f > 0.6 ? INK : STELLAR[4];
      ctx.beginPath();
      ctx.arc(list[i * 2]!, list[i * 2 + 1]!, radius * (0.24 + f * 0.22), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawAfterimages(placedById: Map<number, Placed>): void {
    for (const [id, list] of afterimages) {
      const p = placedById.get(id);
      if (!p) continue;
      const count = list.length / 2;
      if (count < 2) continue;
      const { body } = p;
      const gap = Math.max(8, body.radius * 0.48);
      for (let i = 0; i < count - 1; i++) {
        const f = (i + 1) / count;
        ctx.globalAlpha = 0.1 + f * 0.18;
        ctx.fillStyle = body.kind === 'comet' ? RAINBOW[i % RAINBOW.length]! : STELLAR[body.tier]!;
        dottedRing(ctx, list[i * 2]!, list[i * 2 + 1]!, body.radius * (0.88 + f * 0.1), gap, 1.4 + f * 0.6);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 特殊天体の「効く範囲と残り時間」を、点の輪で見せる */
  function drawSpecialReach(p: Placed, t: number): void {
    const { body, x, y } = p;
    const left = body.specialLeftSeconds;
    if (left === undefined) return;
    if (body.kind === 'blackHole') {
      // 輪の点のうち、残り時間の分だけ明るい（時計のように減る）
      const ratio = Math.max(0, Math.min(1, left / BLACK_HOLE_SECONDS));
      const n = 64;
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i / n) * TAU + t * 0.4;
        const on = i / n < ratio;
        ctx.globalAlpha = on ? 0.85 : 0.18;
        ctx.fillStyle = on ? STELLAR[2] : STELLAR[1];
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * BLACK_HOLE_RANGE, y + Math.sin(a) * BLACK_HOLE_RANGE, on ? 3 : 2, 0, TAU);
        ctx.fill();
      }
      // 吸い込み範囲の内側へ向かって流れる点の目印
      const spokes = 12;
      const innerStart = body.radius * 1.8;
      const span = Math.max(10, BLACK_HOLE_RANGE - innerStart);
      for (let s = 0; s < spokes; s++) {
        const baseAngle = (s / spokes) * TAU;
        const dotsPerSpoke = reduced ? 1 : 2;
        for (let k = 0; k < dotsPerSpoke; k++) {
          const phase = reduced ? 0.5 : (t * 0.95 + k * 0.5 + (s % 3) * 0.17) % 1;
          const dist = BLACK_HOLE_RANGE - span * phase;
          const a = baseAngle + phase * 0.45 + (reduced ? 0 : t * 0.25);
          const fade = reduced ? 0.45 : Math.sin(phase * Math.PI) * 0.72;
          ctx.globalAlpha = fade;
          ctx.fillStyle = phase > 0.55 ? STELLAR[3] : STELLAR[2];
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * dist, y + Math.sin(a) * dist, 1.5 + (1 - phase) * 1.1, 0, TAU);
          ctx.fill();
        }
      }
    } else if (body.kind === 'pulsar') {
      // 導火線: 引き寄せる範囲の二重予兆リングが、脈の瞬間へ向けて脈打ちながら縮む
      const ratio = Math.max(0, Math.min(1, left / PULSAR_FUSE_SECONDS));
      const beat = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 22);
      const outerR = body.radius + (PULSAR_PULL_RANGE - body.radius) * ratio;
      const innerR = body.radius + (outerR - body.radius) * 0.58;
      ctx.globalAlpha = reduced ? 0.85 : 0.68 + beat * 0.32;
      ctx.fillStyle = STELLAR[7];
      dottedRing(ctx, x, y, outerR, 12, reduced ? 2.6 : 2.3 + beat * 1.1, reduced ? 0 : t * 3.4);
      ctx.globalAlpha = reduced ? 0.6 : 0.5 + (1 - beat) * 0.4;
      ctx.fillStyle = INK;
      dottedRing(ctx, x, y, innerR, 14, reduced ? 2.0 : 1.8 + (1 - beat) * 0.9, reduced ? 0 : -t * 4.8);
    }
    ctx.globalAlpha = 1;
  }

  function draw(frame: BoardFrame): void {
    const { curr, aim } = frame;
    const t = frame.timeSeconds;
    reduced = frame.reducedMotion;
    // 新しいプレイなどで時間か盤面の tick が巻き戻ったら、走っている波と光を捨てる。
    // 本体の時計はプレイをまたいで進み続けるので、時間だけでは「もう一度」を見分けられない（12/5 読み直し）
    if (t < lastTime - 0.5 || curr.tick < lastTick) {
      waves = [];
      trails.clear();
      afterimages.clear();
      births.clear();
      flash = 0;
      corePulse = 0;
    }
    lastTick = curr.tick;
    const dt = Math.max(0, Math.min(0.1, t - lastDrawTime));
    lastDrawTime = t;
    lastTime = t;
    flash *= Math.exp(-dt * 7);
    corePulse *= Math.exp(-dt * 5);
    waves = waves.filter((w) => waveAlive(w, t));
    for (const [id, born] of births) if (t - born >= BIRTH_POP_SECONDS) births.delete(id);
    if (reduced) {
      waves = [];
      flash = 0;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    applyLogicalTransform(ctx);

    const placed = place(frame);
    const placedById = new Map(placed.map((p) => [p.body.id, p]));
    const squeeze = Math.min(1, (curr.squeezeLeftSeconds ?? 0) / PULSAR_SQUEEZE_SECONDS);
    const corePulseField = Math.min(1, (curr.corePulse?.activeLeftSeconds ?? 0) / CORE_PULSE_SECONDS);
    updateTrails(placed);
    updateAfterimages(placed, squeeze > 0 || corePulseField > 0);

    const masses: FieldMass[] = placed.map((p) => ({ x: p.x, y: p.y, radius: p.body.radius }));
    const holes = placed
      .filter((p) => p.body.kind === 'blackHole' && p.body.specialLeftSeconds !== undefined)
      .map((p) => ({ x: p.x, y: p.y, strength: holeOpenness(p.body.specialLeftSeconds ?? 0) }));
    const fieldInput = { masses, holes, waves, now: reduced ? 0 : t, flash, squeeze, corePulse: corePulseField };
    drawField(ctx, fieldInput);

    drawLimitRing(ctx, curr.overLimit, reduced ? 0 : t);
    drawCore(ctx, curr.heat, reduced ? 0 : t, corePulse, curr.corePulse, reduced);

    for (const p of placed) drawSpecialReach(p, reduced ? 0 : t);
    for (const [id, list] of trails) {
      const b = placedById.get(id);
      if (b) drawTrail(list, b.body.radius);
    }
    drawAfterimages(placedById);
    for (const { body, x, y } of placed) {
      const time = reduced ? 0 : t;
      if (body.kind) {
        const left = body.specialLeftSeconds;
        const span = body.kind === 'blackHole' ? BLACK_HOLE_SECONDS : PULSAR_FUSE_SECONDS;
        // 開いたブラックホールは、穴を最大 1.5 倍に見せる。スマホ幅では穴が直径 20px ほどで、吸い込みの主役に見えなかった。
        // 当たりの大きさは変えない（触れた天体は飲まれるか、穴の縁に吸い付くので、絵が大きくても食い違わない）
        const grow = body.kind === 'blackHole' && left !== undefined ? 1 + 0.5 * holeOpenness(left) : 1;
        drawSpecialBody(ctx, body.kind, x, y, body.radius * grow, time, {
          reach: body.kind === 'pulsar' ? (left === undefined ? 2.2 : 3.6) : left === undefined ? 1.6 : 3,
          left: left === undefined ? undefined : left / span,
        });
      } else {
        const born = births.get(body.id);
        const r = born === undefined ? body.radius : body.radius * birthScale(t - born);
        drawBody(ctx, body.tier, x, y, r, { seed: body.id, timeSeconds: time });
      }
      if (body.overLimit) {
        // 密集した山の中でも越境天体がすぐ判別できるよう、暗い縁取りの上に点滅リングを重ねる
        const beat = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 10);
        const warnR = body.radius + 6;
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = BACKGROUND;
        dottedRing(ctx, x, y, warnR, 9, 4.0);
        ctx.globalAlpha = reduced ? 0.92 : 0.75 + 0.25 * beat;
        ctx.fillStyle = STELLAR[0];
        dottedRing(ctx, x, y, warnR, 9, reduced ? 2.4 : 2.2 + beat * 0.7);
        ctx.globalAlpha = 1;
      }
    }

    if (aim) {
      const ox = LAUNCH_RADIUS * Math.cos(aim.originAngleRadians);
      const oy = LAUNCH_RADIUS * Math.sin(aim.originAngleRadians);
      const kind = curr.nextKinds?.[0] ?? null;
      if (frame.aimGuide) drawAimPath(ctx, aim, reduced ? 0 : t);
      ctx.globalAlpha = 0.7;
      if (kind) drawSpecialBody(ctx, kind, ox, oy, TIER_RADIUS[aim.tier], reduced ? 0 : t);
      else drawBody(ctx, aim.tier, ox, oy, TIER_RADIUS[aim.tier], { alpha: 1 });
      ctx.globalAlpha = 1;
    }

    if (frame.dimmed) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(5, 6, 10, 0.58)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  return {
    resize: (cssSize) => void fitCanvas(canvas, cssSize),
    draw,
    handleEvents,
  };
}
