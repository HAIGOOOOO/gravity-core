// この回の物語。点の駆け上がり・山場・いちばんの瞬間の写真を覚えておき、結果の画面で見せる。
import type { ArcadeEvent, ArcadeSnapshot } from '../types';

export type Moment = Readonly<{ kind: ArcadeEvent['kind']; points: number; at: number; score: number }>;

const NAME: Partial<Record<ArcadeEvent['kind'], string>> = {
  holeBurst: '大爆発',
  supernova: '超新星',
  bossBreak: '巨星粉砕',
  chainEnd: '大連鎖',
  evolve: '進化',
};

export function momentName(kind: ArcadeEvent['kind']): string {
  return NAME[kind] ?? '大当たり';
}

export class RunStory {
  /** 1 秒ごとの点（0 秒から） */
  readonly curve: number[] = [0];
  readonly moments: Moment[] = [];
  best: Moment | null = null;

  reset(): void {
    this.curve.length = 0;
    this.curve.push(0);
    this.moments.length = 0;
    this.best = null;
  }

  sample(s: ArcadeSnapshot): void {
    const sec = Math.floor(180 - s.timeLeftSeconds) + (s.phase === 'finale' || s.phase === 'over' ? 3 : 0);
    while (this.curve.length <= sec) this.curve.push(s.score);
    this.curve[this.curve.length - 1] = s.score;
  }

  /** 新しい一番なら true（写真を撮る） */
  add(kind: ArcadeEvent['kind'], points: number, s: ArcadeSnapshot): boolean {
    const m: Moment = { kind, points, at: Math.max(0, 180 - s.timeLeftSeconds), score: s.score };
    this.moments.push(m);
    if (this.best && this.best.points >= points) return false;
    this.best = m;
    return true;
  }

  /** 山の絵に立てる旗。近すぎる物は大きい方だけ残す */
  flags(max = 5, gap = 16): readonly Moment[] {
    const out: Moment[] = [];
    for (const m of [...this.moments].sort((a, b) => b.points - a.points)) {
      if (out.length >= max) break;
      if (out.every((o) => Math.abs(o.at - m.at) > gap)) out.push(m);
    }
    return out.sort((a, b) => a.at - b.at);
  }

  /** この回の呼び名。いちばん点を稼いだやり方で決まる */
  nickname(s: ArcadeSnapshot): string {
    const sum = new Map<string, number>();
    for (const m of this.moments) sum.set(m.kind, (sum.get(m.kind) ?? 0) + m.points);
    let top = '';
    let v = 0;
    for (const [k, p] of sum) {
      if (k === 'evolve') continue;
      if (p > v) {
        v = p;
        top = k;
      }
    }
    if (top === 'bossBreak') return '巨星殺し';
    if (top === 'supernova') return (s.stats.supernovas ?? 0) >= 2 ? '超新星の親玉' : '超新星を見た人';
    if (top === 'holeBurst') return 'ブラックホールの主';
    if (top === 'chainEnd') return s.stats.maxChain >= 6 ? '連鎖の鬼' : '連鎖の職人';
    return '星を積む人';
  }
}
