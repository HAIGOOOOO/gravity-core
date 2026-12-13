import { describe, expect, it } from 'vitest';
import {
  HEAT_CHAIN_COOL,
  HEAT_COOL_PER_SECOND,
  HEAT_RISE_PER_SECOND,
  PRESSURE_MAX_STAGE,
  PRESSURE_STEP_LAUNCHES,
} from './constants';
import { chainCooling, heatRate, pressureStage } from './pressure';

describe('圧と連鎖の冷え', () => {
  it('最初の段は今までと同じ上がり方と冷え方', () => {
    expect(pressureStage(0)).toBe(0);
    expect(heatRate(true, 0)).toBe(HEAT_RISE_PER_SECOND);
    expect(heatRate(false, 0)).toBe(-HEAT_COOL_PER_SECOND);
  });
  it('投数で段が上がり、上限で止まる', () => {
    expect(pressureStage(PRESSURE_STEP_LAUNCHES - 1)).toBe(0);
    expect(pressureStage(PRESSURE_STEP_LAUNCHES)).toBe(1);
    expect(pressureStage(PRESSURE_STEP_LAUNCHES * 100)).toBe(PRESSURE_MAX_STAGE);
  });
  it('段が上がるほど上がり方は速く、冷え方は遅いが、冷え方は 0 にならない', () => {
    for (let s = 1; s <= PRESSURE_MAX_STAGE; s++) {
      expect(heatRate(true, s)).toBeGreaterThan(heatRate(true, s - 1));
      expect(heatRate(false, s)).toBeGreaterThanOrEqual(heatRate(false, s - 1));
      expect(heatRate(false, s)).toBeLessThan(0);
    }
  });
  it('連鎖 1 では冷えず、連鎖が深いほど冷える', () => {
    expect(chainCooling(1)).toBe(0);
    expect(chainCooling(2)).toBe(HEAT_CHAIN_COOL);
    expect(chainCooling(5)).toBe(HEAT_CHAIN_COOL * 4);
  });
});
