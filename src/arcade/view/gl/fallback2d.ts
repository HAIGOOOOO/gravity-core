// WebGL2 が使えない端末の控え。同じ Frame を 2D Canvas で簡単に描く（遊べる事が目的）。
import { TIER_COLORS, TAU } from '../palette';
import { type Batch, type Frame, SPRITE } from './stage';

const STRIDE = 12;
const cache = new Map<number, HTMLCanvasElement>();

function sprite(tier: number): HTMLCanvasElement {
  let c = cache.get(tier);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 160;
  const g = c.getContext('2d')!;
  const col = TIER_COLORS[tier] ?? '#ffffff';
  const star = tier >= 6;
  if (star) {
    const h = g.createRadialGradient(80, 80, 50, 80, 80, 80);
    h.addColorStop(0, col);
    h.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.5;
    g.fillStyle = h;
    g.fillRect(0, 0, 160, 160);
    g.globalAlpha = 1;
  }
  const r = g.createRadialGradient(62, 60, 4, 80, 80, 62);
  r.addColorStop(0, '#ffffff');
  r.addColorStop(star ? 0.5 : 0.28, col);
  r.addColorStop(1, star ? col : '#14100f');
  g.fillStyle = r;
  g.beginPath();
  g.arc(80, 80, 60, 0, TAU);
  g.fill();
  if (tier >= 4 && tier < 6) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(255,255,255,.22)';
    for (let i = 0; i < 4; i++) g.fillRect(0, 34 + i * 26, 160, 8);
  }
  cache.set(tier, c);
  return c;
}

const rgb = (r: number, g: number, b: number): string => {
  const m = Math.max(1, r, g, b);
  return `rgb(${Math.round((r / m) * 255)},${Math.round((g / m) * 255)},${Math.round((b / m) * 255)})`;
};

export class Canvas2dStage {
  private readonly ctx: CanvasRenderingContext2D;
  private px = 1;
  private title: CanvasImageSource | null = null;
  lost = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D Canvas context is unavailable');
    this.ctx = ctx;
  }

  resize(cssW: number, cssH: number, px: number): void {
    this.px = Math.min(1.5, px);
    this.canvas.width = Math.round(cssW * this.px);
    this.canvas.height = Math.round(cssH * this.px);
  }
  getPx(): number {
    return this.px;
  }
  setTitleImage(src: CanvasImageSource): void {
    this.title = src;
  }

  renderMini(f: Frame, w: number, h: number, out: CanvasRenderingContext2D): void {
    out.fillStyle = '#05060c';
    out.fillRect(0, 0, w, h);
    this.paint(out, f, 1);
  }

  render(f: Frame): void {
    const c = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = '#05060c';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#8f9bb5';
    for (let i = 0; i < 90; i++) c.fillRect((i * 7919) % w, (i * 104729) % h, 1.5, 1.5);
    this.paint(c, f, this.px);
    if (f.title && this.title) c.drawImage(this.title, f.title.x * this.px, f.title.y * this.px, f.title.w * this.px, f.title.h * this.px);
    if (f.curtain > 0) {
      c.globalAlpha = f.curtain * 0.75;
      c.fillStyle = '#04050a';
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    if (f.flash > 0.02) {
      c.globalAlpha = Math.min(0.6, f.flash * 0.5);
      c.fillStyle = rgb(...f.flashRgb);
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
  }

  private paint(c: CanvasRenderingContext2D, f: Frame, px: number): void {
    c.save();
    c.translate(f.cx * px, f.cy * px);
    c.rotate(f.rot);
    c.scale(f.scale * px, f.scale * px);
    if (f.board > 0) {
      c.fillStyle = 'rgba(60,40,34,.28)';
      c.beginPath();
      c.arc(0, 0, 320, 0, TAU);
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = '#b8764c';
      c.stroke();
      c.lineWidth = 8;
      c.strokeStyle = '#ff3a1e';
      c.beginPath();
      c.arc(0, 0, 320, -Math.PI / 2, -Math.PI / 2 + TAU * f.heat);
      c.stroke();
      c.lineWidth = 1;
      c.strokeStyle = 'rgba(200,210,230,.35)';
      c.beginPath();
      c.arc(0, 0, 425, 0, TAU);
      c.stroke();
    }
    this.batch(c, f.under);
    if (f.coreShow > 0) {
      const r = f.coreR * f.coreShow * (1 + f.coreBeat * 0.07);
      const g = c.createRadialGradient(0, 0, 2, 0, 0, r * 1.7);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, f.heat > 0.5 ? '#ff5a22' : f.heat > 0.2 ? '#ffb13d' : '#6fa8ff');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, r * 1.7, 0, TAU);
      c.fill();
    }
    const d = f.planets.data;
    for (let i = 0, o = 0; i < f.planets.count; i++, o += STRIDE) {
      const r = d[o + 2]!;
      const s = (r * 160) / 120;
      c.drawImage(sprite(d[o + 3]!), d[o]! - s, d[o + 1]! - s, s * 2, s * 2);
      if (d[o + 6]! > 0) {
        c.strokeStyle = '#ff3a1e';
        c.lineWidth = 4;
        c.beginPath();
        c.arc(d[o]!, d[o + 1]!, r + 2, 0, TAU);
        c.stroke();
      }
    }
    const b = f.boss;
    if (b) {
      c.fillStyle = '#2c2422';
      c.beginPath();
      c.arc(b.x, b.y, b.r, 0, TAU);
      c.fill();
      c.lineWidth = 3 + b.dmg * 12;
      c.strokeStyle = '#ff7a2a';
      c.stroke();
    }
    this.batch(c, f.over_);
    for (const h of f.holes) {
      c.lineWidth = h.r * 0.5;
      c.strokeStyle = '#ff9a3a';
      c.beginPath();
      c.ellipse(h.x, h.y, h.r * 2, h.r * 0.62, -0.34, 0, TAU);
      c.stroke();
      c.fillStyle = '#000';
      c.beginPath();
      c.arc(h.x, h.y, h.r, 0, TAU);
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = '#fff0d0';
      c.stroke();
    }
    this.batch(c, f.top);
    c.restore();
  }

  private batch(c: CanvasRenderingContext2D, b: Batch): void {
    const d = b.data;
    const step = b.count > 900 ? 2 : 1;
    for (let i = 0; i < b.count; i += step) {
      const o = i * STRIDE;
      const k = d[o + 5]!;
      const w = d[o + 2]!;
      const h = d[o + 3]!;
      const r = d[o + 8]!;
      const g = d[o + 9]!;
      const u = d[o + 10]!;
      if (k === SPRITE.smoke || r + g + u < 0.06) continue;
      c.save();
      c.translate(d[o]!, d[o + 1]!);
      c.rotate(d[o + 4]!);
      const col = rgb(r, g, u);
      c.globalAlpha = Math.min(1, Math.max(r, g, u) * 0.7);
      c.fillStyle = col;
      c.strokeStyle = col;
      if (k === SPRITE.ring || k === SPRITE.arc) {
        c.lineWidth = Math.max(1.5, (k === SPRITE.arc ? d[o + 11]! * 2 : d[o + 6]!) * w * 0.7);
        c.beginPath();
        if (k === SPRITE.arc) c.arc(0, 0, w * 0.96, d[o + 6]!, d[o + 6]! + TAU * d[o + 7]!);
        else c.arc(0, 0, w * 0.9, 0, TAU);
        c.stroke();
      } else if (k === SPRITE.fire || k === SPRITE.shell) {
        c.globalAlpha = (1 - d[o + 6]!) * (k === SPRITE.fire ? 0.8 : 0.25);
        c.fillStyle = k === SPRITE.fire ? '#ff9a3a' : col;
        c.beginPath();
        c.arc(0, 0, w * 0.7, 0, TAU);
        c.fill();
      } else if (k === SPRITE.dot || k === SPRITE.glint) {
        c.beginPath();
        c.arc(0, 0, w * 0.35, 0, TAU);
        c.fill();
      } else if (k === SPRITE.cradle) {
        c.lineWidth = 3;
        c.beginPath();
        c.arc(0, 0, w * 0.8, 0.62, TAU - 0.62);
        c.stroke();
      } else if (k === SPRITE.dash) {
        c.lineWidth = 2.5;
        c.setLineDash([7, 9]);
        c.beginPath();
        c.moveTo(-w, 0);
        c.lineTo(w, 0);
        c.stroke();
      } else if (k === SPRITE.fill) {
        c.globalAlpha = 0.25;
        c.fillRect(-w, -h, w * 2, h * 2);
      } else {
        const q = k === SPRITE.laser ? h * 0.3 : h * 0.6;
        if (k === SPRITE.streak && d[o + 6]! > 0) {
          // 尾を引く三角
          c.globalAlpha *= 0.6;
          c.beginPath();
          c.moveTo(w, -q);
          c.lineTo(w, q);
          c.lineTo(-w, 0);
          c.fill();
        } else c.fillRect(-w, -q, w * 2, q * 2);
      }
      c.restore();
    }
  }

  dispose(): void {
    this.title = null;
  }
}
