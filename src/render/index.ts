// 盤面の描画（docs/DESIGN.md の「点の盤面」）。背景の格子・目印・核・天体・照準を、すべて点で描く。
// 合体・連鎖・超新星・特殊天体の出来事は handleEvents で受け取り、盤面全体を走る波にする。
// 関数名と引数は変えないこと（見本ページ・共有画像・音の見本もこの関数を使う）。

import type { BoardFrame, BoardRenderer } from '../contracts/app';
import type { BodyView, GameEvent } from '../contracts/game';
import { BLACK_HOLE_RANGE, BLACK_HOLE_SECONDS, LAUNCH_RADIUS, PULSAR_FUSE_SECONDS, PULSAR_PULL_RANGE, PULSAR_SQUEEZE_SECONDS, TIER_RADIUS } from '../game/constants';
import { applyLogicalTransform, fitCanvas } from '../shared/coords';
import { drawBody } from './bodies';
import { drawField, type FieldMass } from './dots/field';
import { drawAimPath, drawCore, drawLimitRing, dottedRing } from './dots/guides';
import { BACKGROUND, RAINBOW, STELLAR } from './dots/palette';
import { flashFromEvent, MAX_WAVES, type Wave, waveAlive, wavesFromEvent } from './dots/waves';
import { drawSpecialBody } from './special-art';

/** 彗星の尾に残す位置の数（1 コマに 1 つ） */
const TRAIL_LENGTH = 16;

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
  /** 合体で生まれた天体の番号と、生まれた時刻 */
  const births = new Map<number, number>();

  function handleEvents(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.kind === 'merge' || e.kind === 'supernova') corePulse = Math.min(1, corePulse + 0.5);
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

  function drawTrail(list: number[], radius: number): void {
    const n = list.length / 2;
    for (let i = 0; i < n - 1; i++) {
      const f = i / n;
      ctx.globalAlpha = 0.25 + f * 0.65;
      ctx.fillStyle = RAINBOW[(n - 1 - i) % RAINBOW.length]!;
      ctx.beginPath();
      const r = radius * (0.12 + f * 0.3);
      ctx.arc(list[i * 2]!, list[i * 2 + 1]!, r, 0, Math.PI * 2);
      ctx.fill();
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
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + t * 0.4;
        const on = i / n < ratio;
        ctx.globalAlpha = on ? 0.85 : 0.18;
        ctx.fillStyle = on ? STELLAR[2] : STELLAR[1];
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * BLACK_HOLE_RANGE, y + Math.sin(a) * BLACK_HOLE_RANGE, on ? 3 : 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (body.kind === 'pulsar') {
      // 導火線: 引き寄せる範囲の輪が、脈の瞬間へ向けて縮む
      const ratio = Math.max(0, Math.min(1, left / PULSAR_FUSE_SECONDS));
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = STELLAR[7];
      dottedRing(ctx, x, y, body.radius + (PULSAR_PULL_RANGE - body.radius) * ratio, 12, 2.6, t * 3);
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
    updateTrails(placed);
    const masses: FieldMass[] = placed.map((p) => ({ x: p.x, y: p.y, radius: p.body.radius }));
    const holes = placed
      .filter((p) => p.body.kind === 'blackHole' && p.body.specialLeftSeconds !== undefined)
      .map((p) => ({ x: p.x, y: p.y, strength: holeOpenness(p.body.specialLeftSeconds ?? 0) }));
    const squeeze = Math.min(1, (curr.squeezeLeftSeconds ?? 0) / PULSAR_SQUEEZE_SECONDS);
    drawField(ctx, { masses, holes, waves, now: reduced ? 0 : t, flash, squeeze });

    drawLimitRing(ctx, curr.overLimit, reduced ? 0 : t);
    drawCore(ctx, curr.heat, reduced ? 0 : t, corePulse);

    for (const p of placed) drawSpecialReach(p, reduced ? 0 : t);
    for (const [id, list] of trails) {
      const b = placed.find((p) => p.body.id === id);
      if (b) drawTrail(list, b.body.radius);
    }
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
        ctx.globalAlpha = reduced ? 0.85 : 0.6 + 0.4 * Math.sin(t * 9);
        ctx.fillStyle = STELLAR[0];
        dottedRing(ctx, x, y, body.radius + 6, 9, 2.2);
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
