import { describe, expect, it } from 'vitest';
import { BIRTH_POP_SECONDS, birthScale } from './index';

describe('合体で生まれた天体の弾み', () => {
  it('小さく出て、一度行き過ぎてから元の大きさに戻る', () => {
    expect(birthScale(0)).toBeCloseTo(0.75);
    expect(birthScale(0.12)).toBeGreaterThan(1.05);
    expect(birthScale(0.12)).toBeLessThan(1.15);
    expect(Math.abs(birthScale(0.38) - 1)).toBeLessThan(0.02);
    expect(birthScale(BIRTH_POP_SECONDS)).toBe(1);
    expect(birthScale(-0.1)).toBe(1);
  });
});
