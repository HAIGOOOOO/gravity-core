import { describe, expect, it } from 'vitest';
import { BLACK_HOLE_SECONDS } from '../game/constants';
import { holeOpenness } from './index';

describe('ブラックホールの開き具合', () => {
  it('開いた瞬間は 0、0.25 秒で開ききり、閉じる時に 0 へ戻る', () => {
    expect(holeOpenness(BLACK_HOLE_SECONDS)).toBe(0);
    expect(holeOpenness(BLACK_HOLE_SECONDS - 0.125)).toBeCloseTo(0.5);
    expect(holeOpenness(BLACK_HOLE_SECONDS / 2)).toBe(1);
    expect(holeOpenness(0.1)).toBeCloseTo(0.4);
    expect(holeOpenness(0)).toBe(0);
    expect(holeOpenness(-1)).toBe(0);
  });
});
