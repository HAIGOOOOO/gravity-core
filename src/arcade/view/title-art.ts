// 題字の板。自作の書体 GC Mass で組み、CORE の O の場所を空けて、そこへ本物のブラックホールを置く。
export type TitleArt = Readonly<{ canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number; hx: number; hy: number; hr: number }>;

const FONT = 'GC Mass';

export async function buildTitleArt(vw: number, vh: number, dpr: number): Promise<TitleArt> {
  try {
    await document.fonts.load(`100px '${FONT}'`, 'GRAVITYCORE');
  } catch {
    // 読めない時は近い太字で組む
  }
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const fam = `'${FONT}', 'Arial Black', sans-serif`;
  const portrait = vh > vw;
  g.font = `100px ${fam}`;
  const wid = new Map(['GRAVITY', 'C', 'RE'].map((s) => [s, g.measureText(s).width / 100] as const));
  const m = (s: string): number => wid.get(s)!;
  const SLOT = 0.86; // O の代わりに空ける幅（字の大きさの倍数）
  const core = m('C') + SLOT + m('RE');
  if (portrait) {
    const s1 = (vw * 0.9) / m('GRAVITY');
    const s2 = (vw * 0.86) / core;
    const w = vw;
    const h = s1 * 0.86 + s2 * 0.98;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    g.scale(dpr, dpr);
    g.fillStyle = '#fff';
    g.textBaseline = 'alphabetic';
    g.font = `${s1}px ${fam}`;
    g.fillText('GRAVITY', vw * 0.05, s1 * 0.76);
    g.font = `${s2}px ${fam}`;
    const y2 = s1 * 0.86 + s2 * 0.76;
    const x2 = vw * 0.07;
    g.fillText('C', x2, y2);
    g.fillText('RE', x2 + (m('C') + SLOT) * s2, y2);
    const y = vh * 0.085;
    return { canvas: c, x: 0, y, w, h, hx: x2 + (m('C') + SLOT / 2) * s2, hy: y + y2 - s2 * 0.36, hr: s2 * 0.235 };
  }
  const gap = 0.24;
  const total = m('GRAVITY') + gap + core;
  const s = Math.min((vw * 0.9) / total, vh * 0.27);
  const w = total * s;
  const h = s * 1.02;
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  g.scale(dpr, dpr);
  g.fillStyle = '#fff';
  g.textBaseline = 'alphabetic';
  g.font = `${s}px ${fam}`;
  const base = s * 0.8;
  const cx = (m('GRAVITY') + gap) * s;
  g.fillText('GRAVITY', 0, base);
  g.fillText('C', cx, base);
  g.fillText('RE', cx + (m('C') + SLOT) * s, base);
  const x = (vw - w) / 2;
  const y = vh * 0.075;
  return { canvas: c, x, y, w, h, hx: x + cx + (m('C') + SLOT / 2) * s, hy: y + base - s * 0.36, hr: s * 0.235 };
}
