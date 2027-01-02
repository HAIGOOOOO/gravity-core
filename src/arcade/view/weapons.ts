// ギミック描画（点の絵をやめ、大きな形・1 色＋白芯・太い線で 1 秒で分かる造形）。
// 砲台・回転光線・追尾弾（煙の尾）・重力磁石の引く線・ブラックホール（盤面最大最黒の渦＋跳ねる数字）・照準。
import type { ArcadeBody, ArcadeSnapshot, HoleView } from '../types';
import { ARCADE_COLORS, LAUNCH_RADIUS, TAU, tierColor } from './palette';
import { drawArcadePlanet, drawRainbowComet } from './planets';

type TrailPoint = { x: number; y: number };

export class WeaponVisualState {
  /** ミサイルごとの煙の尾の座標履歴 */
  private readonly missileTrails = new Map<number, TrailPoint[]>();
  /** ブラックホールごとの跳ねアニメ（連打・吸収で > 0 に跳ねる） */
  private readonly holeBounces = new Map<number, number>();
  /** 最後に見た各穴の bank 値（増えていたら跳ねさせる） */
  private readonly lastHoleBanks = new Map<number, number>();

  reset(): void {
    this.missileTrails.clear();
    this.holeBounces.clear();
    this.lastHoleBanks.clear();
  }

  /** 連打・吸収イベントで穴と数字を跳ねさせる */
  bounceHole(holeId?: number, amount = 1): void {
    if (holeId !== undefined) {
      this.holeBounces.set(holeId, Math.min(1.5, (this.holeBounces.get(holeId) ?? 0) + amount));
      return;
    }
    for (const id of this.holeBounces.keys()) {
      this.holeBounces.set(id, Math.min(1.5, (this.holeBounces.get(id) ?? 0) + amount));
    }
  }

  update(snapshot: ArcadeSnapshot, dt: number): void {
    // ミサイル履歴を更新し、消えた ID を掃除
    const activeMissiles = new Set<number>();
    for (let i = 0; i < snapshot.missiles.length; i++) {
      const m = snapshot.missiles[i]!;
      activeMissiles.add(m.id);
      let trail = this.missileTrails.get(m.id);
      if (!trail) {
        trail = [];
        this.missileTrails.set(m.id, trail);
      }
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(m.x - last.x, m.y - last.y) >= 4) {
        trail.push({ x: m.x, y: m.y });
        if (trail.length > 18) trail.shift();
      }
    }
    for (const id of this.missileTrails.keys()) {
      if (!activeMissiles.has(id)) this.missileTrails.delete(id);
    }

    // ブラックホールの跳ね減衰＋bank 増加検知
    const activeHoles = new Set<number>();
    for (let i = 0; i < snapshot.holes.length; i++) {
      const h = snapshot.holes[i]!;
      activeHoles.add(h.id);
      const prevBank = this.lastHoleBanks.get(h.id) ?? 0;
      const curBounce = this.holeBounces.get(h.id) ?? 0;
      let nextBounce = Math.max(0, curBounce - dt * 5.2);
      if (h.bank > prevBank) {
        nextBounce = Math.min(1.4, nextBounce + 0.65);
      }
      this.lastHoleBanks.set(h.id, h.bank);
      this.holeBounces.set(h.id, nextBounce);
    }
    for (const id of this.holeBounces.keys()) {
      if (!activeHoles.has(id)) {
        this.holeBounces.delete(id);
        this.lastHoleBanks.delete(id);
      }
    }
  }

  getTrail(missileId: number): readonly TrailPoint[] | undefined {
    return this.missileTrails.get(missileId);
  }

  getHoleBounce(holeId: number): number {
    return this.holeBounces.get(holeId) ?? 0;
  }
}

/** 重力磁石: 同じ Tier どうしを引き寄せる太い電磁気アーク */
export function drawMagnetLinks(
  ctx: CanvasRenderingContext2D,
  snapshot: ArcadeSnapshot,
  bodyMap: ReadonlyMap<number, ArcadeBody>,
  timeSec: number,
): void {
  const links = snapshot.magnetLinks;
  if (!links.length) return;
  const hasGatling = snapshot.evolutions.includes('gatling');
  const mainColor = hasGatling ? ARCADE_COLORS.evolve : ARCADE_COLORS.reduce;

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < links.length; i++) {
    const link = links[i]!;
    const a = bodyMap.get(link.a);
    const b = bodyMap.get(link.b);
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) continue;
    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5;

    // 外側の太い色帯
    ctx.strokeStyle = mainColor;
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // 中心のくっきりした引き線
    ctx.globalAlpha = 0.92;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // 中央へ吸い込まれる流れの矢羽（引き寄せ方向が一目で分かる）
    const phase = (timeSec * 2.8) % 1;
    const chevDist = (1 - phase) * (dist * 0.42);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.95;
    for (const dir of [-1, 1]) {
      const cx = mx + ux * chevDist * dir;
      const cy = my + uy * chevDist * dir;
      const tipX = cx - ux * 7 * dir;
      const tipY = cy - uy * 7 * dir;
      ctx.beginPath();
      ctx.moveTo(cx + nx * 7, cy + ny * 7);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(cx - nx * 7, cy - ny * 7);
      ctx.stroke();
    }

    // 中央に小さな集束ダイヤ
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(mx, my, 3.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** 回転光線: 核から伸びる太い光の棒（1 色外鞘＋白芯＋先端スパー） */
export function drawLasers(
  ctx: CanvasRenderingContext2D,
  snapshot: ArcadeSnapshot,
  timeSec: number,
): void {
  const lasers = snapshot.lasers;
  if (!lasers.length) return;
  const gold = snapshot.levels.laser >= 3 || snapshot.evolutions.includes('starfan');
  const beamColor = gold ? ARCADE_COLORS.evolve : ARCADE_COLORS.reduce;
  const pulse = 1 + 0.1 * Math.sin(timeSec * 24);

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < lasers.length; i++) {
    const l = lasers[i]!;
    const cos = Math.cos(l.angle);
    const sin = Math.sin(l.angle);
    const x0 = cos * l.inner;
    const y0 = sin * l.inner;
    const x1 = cos * l.outer;
    const y1 = sin * l.outer;
    const w = Math.max(10, l.width) * pulse;

    // 1. 広い発光外鞘
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = beamColor;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = w * 2.25;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // 2. 太い主色ビーム
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = beamColor;
    ctx.globalAlpha = 0.94;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // 3. 白熱コア芯
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = Math.max(3.5, w * 0.4);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // 4. 先端・根元のキャップ（切断面をくっきり見せる）
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(x1, y1, w * 0.62, 0, TAU);
    ctx.fill();
    ctx.fillStyle = beamColor;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(x1, y1, w * 1.15, 0, TAU);
    ctx.fill();

    // 内端エミッター印
    ctx.fillStyle = beamColor;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(x0, y0, w * 0.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** 自動砲台: 外周リング上の実体ある砲塔＋狙う砲身＋装填ゲージ */
export function drawTurrets(
  ctx: CanvasRenderingContext2D,
  snapshot: ArcadeSnapshot,
  timeSec: number,
): void {
  const turrets = snapshot.turrets;
  if (!turrets.length) return;
  const isFortress = snapshot.evolutions.includes('fortress');
  const mainColor = isFortress ? ARCADE_COLORS.evolve : ARCADE_COLORS.grow;

  ctx.save();
  for (let i = 0; i < turrets.length; i++) {
    const t = turrets[i]!;
    const tx = Math.cos(t.angle) * LAUNCH_RADIUS;
    const ty = Math.sin(t.angle) * LAUNCH_RADIUS;
    const charge = Math.max(0, Math.min(1, t.chargedRatio));

    ctx.save();
    ctx.translate(tx, ty);

    // リングに沿う台座マウント
    ctx.save();
    ctx.rotate(t.angle + Math.PI / 2);
    ctx.fillStyle = '#121622';
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.rect(-20, -9, 40, 18);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 照準向きへ回転する砲塔・砲身
    ctx.save();
    ctx.rotate(t.aim);

    if (isFortress) {
      // 衛星要塞: 連装砲身
      ctx.fillStyle = '#151a28';
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2.6;
      ctx.fillRect(6, -11, 28, 7);
      ctx.strokeRect(6, -11, 28, 7);
      ctx.fillRect(6, 4, 28, 7);
      ctx.strokeRect(6, 4, 28, 7);
    } else {
      // 通常砲台: 太い単装砲身
      ctx.fillStyle = '#151a28';
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 3;
      ctx.fillRect(6, -6, 28, 12);
      ctx.strokeRect(6, -6, 28, 12);
    }

    // 砲身内の装填光バー（満ちると白く閃く）
    ctx.fillStyle = charge > 0.88 ? '#ffffff' : mainColor;
    ctx.globalAlpha = 0.45 + charge * 0.55;
    ctx.fillRect(8, -2.5, Math.max(2, 24 * charge), 5);
    ctx.globalAlpha = 1;

    // 砲塔ドーム
    ctx.fillStyle = '#090c14';
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // 中央コア灯（発射直前に点滅）
    const glow = charge > 0.85 ? 0.65 + 0.35 * Math.sin(timeSec * 36) : 0.3 + charge * 0.7;
    ctx.fillStyle = charge > 0.9 ? '#ffffff' : mainColor;
    ctx.globalAlpha = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, TAU);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }
  ctx.restore();
}

/** 追尾弾: 煙の尾を引いて飛ぶ大きなミサイル */
export function drawMissiles(
  ctx: CanvasRenderingContext2D,
  snapshot: ArcadeSnapshot,
  visual: WeaponVisualState,
  timeSec: number,
): void {
  const missiles = snapshot.missiles;
  if (!missiles.length) return;
  const isLv3 = snapshot.levels.missile >= 3 || snapshot.evolutions.includes('fortress');
  const bodyColor = isLv3 ? ARCADE_COLORS.evolve : ARCADE_COLORS.reduce;

  ctx.save();
  for (let i = 0; i < missiles.length; i++) {
    const m = missiles[i]!;
    const trail = visual.getTrail(m.id);

    // 1. もくもく広がる煙の尾（太い線＋丸い煙玉）
    if (trail && trail.length > 1) {
      for (let j = 0; j < trail.length - 1; j++) {
        const pt = trail[j]!;
        const f = j / (trail.length - 1);
        const puffR = 3.5 + (1 - f) * 7.5;
        ctx.fillStyle = f > 0.72 ? bodyColor : '#d6dff0';
        ctx.globalAlpha = f * 0.42;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, puffR, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = bodyColor;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(trail[0]!.x, trail[0]!.y);
      for (let j = 1; j < trail.length; j++) {
        ctx.lineTo(trail[j]!.x, trail[j]!.y);
      }
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    }

    // 2. 弾体本体（進行方向を向くくっきりした鋭角ミサイル）
    const heading = Math.atan2(m.vy, m.vx);
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(heading);
    ctx.globalAlpha = 1;

    // 噴射炎
    const flameLen = 11 + 5 * Math.sin(timeSec * 50 + m.id);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-10, -4);
    ctx.lineTo(-10 - flameLen, 0);
    ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fill();

    // 尾翼と弾頭
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-4, -8);
    ctx.lineTo(-11, -10);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-11, 10);
    ctx.lineTo(-4, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 弾頭ハイライト
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(4, 0, 3.2, 0, TAU);
    ctx.fill();

    ctx.restore();
  }
  ctx.restore();
}

/** ブラックホールの背景吸引フィールド（天体の下に描く渦の引力圏） */
export function drawHoleFields(
  ctx: CanvasRenderingContext2D,
  snapshot: ArcadeSnapshot,
  visual: WeaponVisualState,
  timeSec: number,
): void {
  const holes = snapshot.holes;
  if (!holes.length) return;
  const isDevour = snapshot.evolutions.includes('devour');
  const rimAccent = isDevour ? ARCADE_COLORS.evolve : ARCADE_COLORS.warn;

  ctx.save();
  for (let i = 0; i < holes.length; i++) {
    const h = holes[i]!;
    const bounce = visual.getHoleBounce(h.id);
    const openScale = h.stage === 'opening' ? 0.55 + 0.45 * Math.min(1, 1 - h.leftSeconds / 0.4) : 1;
    const pullR = h.pullRadius * openScale * (1 + bounce * 0.06);

    ctx.save();
    ctx.translate(h.x, h.y);

    // 吸引圏の外周リング（点線でなく太く切れた弧 4 本が回転）
    const rot = timeSec * (2.2 + h.frenzy * 3.5);
    ctx.strokeStyle = rimAccent;
    ctx.globalAlpha = 0.24 + h.frenzy * 0.28;
    ctx.lineWidth = 3;
    for (let s = 0; s < 4; s++) {
      const a0 = rot + (s * TAU) / 4;
      ctx.beginPath();
      ctx.arc(0, 0, pullR, a0, a0 + 0.95);
      ctx.stroke();
    }

    // 4 本の太い螺旋吸い込みストリーム（回転しながら中心へ落ちる線）
    const arms = 6;
    for (let arm = 0; arm < arms; arm++) {
      const baseA = -rot * 1.4 + (arm / arms) * TAU;
      ctx.strokeStyle = arm % 2 === 0 ? rimAccent : '#ffffff';
      ctx.globalAlpha = (arm % 2 === 0 ? 0.45 : 0.22) + h.frenzy * 0.25;
      ctx.lineWidth = arm % 2 === 0 ? 3.5 : 2;
      ctx.beginPath();
      const segs = 14;
      for (let k = 0; k <= segs; k++) {
        const f = k / segs;
        const r = h.radius * 0.9 + (pullR - h.radius * 0.9) * (1 - f);
        const a = baseA + f * 2.55;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    ctx.restore();
  }
  ctx.restore();
}

/**
 * ブラックホール本体と、上に膨らんで跳ねる獲得スコア表示（天体の上に描く）。
 * 盤面でいちばん黒くて大きい渦。連打のたびに穴と数字が跳ねる！
 */
export function drawHolesForeground(
  ctx: CanvasRenderingContext2D,
  snapshot: ArcadeSnapshot,
  visual: WeaponVisualState,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const holes = snapshot.holes;
  if (!holes.length) return;
  const isDevour = snapshot.evolutions.includes('devour');
  const hotColor = isDevour ? ARCADE_COLORS.evolve : '#ff7b38';

  ctx.save();
  for (let i = 0; i < holes.length; i++) {
    const h = holes[i]!;
    drawSingleHole(ctx, h, visual.getHoleBounce(h.id), timeSec, hotColor, isDevour, reducedMotion);
  }
  ctx.restore();
}

function drawSingleHole(
  ctx: CanvasRenderingContext2D,
  h: HoleView,
  bounce: number,
  timeSec: number,
  hotColor: string,
  isDevour: boolean,
  reducedMotion: boolean,
): void {
  const collapsing = h.stage === 'collapsing';
  const opening = h.stage === 'opening';
  const stageScale = opening
    ? 0.4 + 0.6 * Math.min(1, 1 - h.leftSeconds / 0.4)
    : collapsing
      ? Math.max(0.28, h.leftSeconds / 0.3)
      : 1;
  const bounceScale = 1 + bounce * (reducedMotion ? 0.05 : 0.16) + h.frenzy * 0.08;
  const r = Math.max(26, h.radius) * stageScale * bounceScale;

  // collapsing 時の振動
  const jitter = collapsing && !reducedMotion ? 5 : 0;
  const jx = jitter ? Math.sin(timeSec * 90 + h.id) * jitter : 0;
  const jy = jitter ? Math.cos(timeSec * 110 + h.id) * jitter : 0;

  ctx.save();
  ctx.translate(h.x + jx, h.y + jy);

  // 0. 穴の周囲を暗く沈める深い重力井戸影（明るい星の上でも一番暗い渦に見せる）
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.arc(0, 0, r + 18, 0, TAU);
  ctx.fill();

  // 1. 降着リング外側の太い光輪（黒を極端に際立たせる）
  ctx.strokeStyle = collapsing ? '#ffffff' : hotColor;
  ctx.globalAlpha = collapsing ? 0.95 : 0.55 + h.frenzy * 0.4;
  ctx.lineWidth = collapsing ? 12 : 8 + h.frenzy * 5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 6, 0, TAU);
  ctx.stroke();

  // 2. 高速回転する降着アーク 3 本
  const spin = timeSec * (4.5 + h.frenzy * 6 + (collapsing ? 10 : 0));
  ctx.lineCap = 'round';
  for (let a = 0; a < 3; a++) {
    const start = spin + (a * TAU) / 3;
    ctx.strokeStyle = a === 0 ? '#ffffff' : isDevour ? ARCADE_COLORS.evolve : '#ffd25a';
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 3, start, start + 1.15);
    ctx.stroke();
  }

  // 3. 盤面でいちばん真っ黒な事象の地平
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();

  // 内側の白い極細光子リング
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = collapsing ? 1 : 0.85;
  ctx.lineWidth = collapsing ? 4 : 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, r - 1.5, 0, TAU);
  ctx.stroke();

  // 4. 残り時間リング（食べる時間を見せる）
  if (h.stage === 'eating') {
    const ratio = Math.max(0, Math.min(1, h.leftSeconds / 4.2));
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, r + 14, -Math.PI / 2, -Math.PI / 2 + TAU * ratio);
    ctx.stroke();
  }

  // 5. 穴の中央に「連打で拡大！」または吸引倍率ラベル
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mult = Math.min(4, 1 + h.eaten * 0.1);
  if (collapsing) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px ui-monospace, Consolas, monospace';
    ctx.fillText('BOOM!', 0, 0);
  } else {
    ctx.fillStyle = hotColor;
    ctx.font = '700 15px "Yu Gothic UI", "Hiragino Sans", sans-serif';
    ctx.fillText('連打で拡大', 0, -7);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 14px ui-monospace, Consolas, monospace';
    ctx.fillText(`×${mult.toFixed(1)}`, 0, 12);
  }

  // 6. 穴の真上に膨らんで跳ねる獲得スコア（吸う・連打でぐんぐん大きくなる！）
  const bankScale = (1 + Math.min(0.65, h.eaten * 0.045) + bounce * 0.32) * (collapsing ? 1.25 : 1);
  const labelY = -(r + 34 + bounce * 10);
  ctx.save();
  ctx.translate(0, labelY);
  ctx.scale(bankScale, bankScale);

  const bankText = h.bank > 0 ? `+${Math.round(h.bank).toLocaleString('en-US')}` : 'SUCKING';
  ctx.font = '800 30px ui-monospace, "Cascadia Mono", Consolas, monospace';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#05060a';
  ctx.strokeText(bankText, 0, 0);
  ctx.fillStyle = collapsing ? '#ffffff' : h.bank > 0 ? ARCADE_COLORS.evolve : '#eeede8';
  ctx.fillText(bankText, 0, 0);

  if (h.eaten > 0) {
    ctx.font = '700 13px "Yu Gothic UI", "Hiragino Sans", sans-serif';
    const sub = `${h.eaten}個吸収  Tier${h.maxTier}まで`;
    ctx.lineWidth = 4;
    ctx.strokeText(sub, 0, 22);
    ctx.fillStyle = '#eeede8';
    ctx.fillText(sub, 0, 22);
  }
  ctx.restore();

  ctx.restore();
}

/**
 * 照準と射出キャリッジ（長い予測線は出さず、押している向きに短い太矢印＋次の天体を表示）
 */
export function drawAimAndLauncher(
  ctx: CanvasRenderingContext2D,
  snapshot: ArcadeSnapshot,
  timeSec: number,
): void {
  if (snapshot.phase !== 'playing') return;
  const angle = snapshot.aimAngle;
  if (angle === null) return;

  const lx = Math.cos(angle) * LAUNCH_RADIUS;
  const ly = Math.sin(angle) * LAUNCH_RADIUS;
  const nextTier = snapshot.next[0];
  const color = snapshot.nextIsComet ? '#ffffff' : tierColor(nextTier);

  ctx.save();

  // 核へ向かう短い照準矢印（70px だけ。画面を散らかさない）
  const ix = -Math.cos(angle);
  const iy = -Math.sin(angle);
  const tipX = lx + ix * 78;
  const tipY = ly + iy * 78;
  const perpX = -iy;
  const perpY = ix;

  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lx + ix * 24, ly + iy * 24);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // 矢尻
  ctx.beginPath();
  ctx.moveTo(tipX - ix * 12 + perpX * 10, tipY - iy * 12 + perpY * 10);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(tipX - ix * 12 - perpX * 10, tipY - iy * 12 - perpY * 10);
  ctx.stroke();

  // 三方弾所持時は扇のガイド短線を追加
  const multiLv = snapshot.levels.multi;
  if (multiLv > 0) {
    const count = 2 + multiLv; // 3, 4, 5
    const spread = 0.24;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * spread;
      if (Math.abs(off) < 0.01) continue;
      const ca = angle + off;
      const sx = Math.cos(ca) * LAUNCH_RADIUS;
      const sy = Math.sin(ca) * LAUNCH_RADIUS;
      ctx.beginPath();
      ctx.moveTo(sx - Math.cos(ca) * 18, sy - Math.sin(ca) * 18);
      ctx.lineTo(sx - Math.cos(ca) * 52, sy - Math.sin(ca) * 52);
      ctx.stroke();
    }
  }

  // 発射位置に次の天体（または虹の彗星）を描画
  ctx.globalAlpha = snapshot.cooldownLeftSeconds > 0.03 ? 0.6 : 0.96;
  if (snapshot.nextIsComet) {
    drawRainbowComet(ctx, lx, ly, ix * 180, iy * 180, 24, timeSec);
  } else {
    drawArcadePlanet(ctx, nextTier, lx, ly, Math.min(28, 15 + nextTier * 2.5), timeSec, 0, false);
  }

  // 外周の発射リングマーカー
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(lx, ly, 26, 0, TAU);
  ctx.stroke();

  ctx.restore();
}
