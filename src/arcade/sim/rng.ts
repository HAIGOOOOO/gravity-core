// シード付き乱数（mulberry32）。Math.random() は一切使わない。

export type Rng = () => number;

/** 同じシードから常に同じ 0〜1 未満の乱数列を作る */
export function createRng(seed: number): Rng {
  let s = (seed >>> 0) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
