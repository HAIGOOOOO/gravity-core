// 圧（投げるほど熱くなりやすい）と、連鎖で冷える量の計算（2026-12-05 見直し）。
// simulation から切り出したのは、数の形を試験で確かめるため。

import {
  HEAT_CHAIN_COOL,
  HEAT_COOL_PER_SECOND,
  HEAT_RISE_PER_SECOND,
  PRESSURE_COOL_PER_STAGE,
  PRESSURE_MAX_STAGE,
  PRESSURE_RISE_PER_STAGE,
  PRESSURE_STEP_LAUNCHES,
} from './constants';

/** 撃った数から圧の段（0 から） */
export function pressureStage(launches: number): number {
  return Math.min(PRESSURE_MAX_STAGE, Math.floor(Math.max(0, launches) / PRESSURE_STEP_LAUNCHES));
}

/** 限界の判定から決まる熱量の変わり方（毎秒）。越えていれば正、越えていなければ負 */
export function heatRate(overLimit: boolean, stage: number): number {
  if (overLimit) return HEAT_RISE_PER_SECOND + PRESSURE_RISE_PER_STAGE * stage;
  // 冷え方は 0 にしない。圧が最大でも、山を下げれば必ず持ち直せるように
  return -Math.max(1, HEAT_COOL_PER_SECOND - PRESSURE_COOL_PER_STAGE * stage);
}

/** 連鎖 chain の合体で下がる熱量（正の数）。連鎖 1 は 0 */
export function chainCooling(chain: number): number {
  return HEAT_CHAIN_COOL * Math.max(0, chain - 1);
}
