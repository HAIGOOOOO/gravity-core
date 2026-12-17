// 結果画面の「もう一回」の材料を決める（見直し係・2026-12-05）。
// 負けた直後に「あと少しで届いた物」が見えると、次の 1 回を始めやすい。
// 前の記録（このプレイを足す前の保存）だけから決めるので、同じ入力なら同じ答えになる。

import type { ResultGoal, RunRecord } from '../contracts/app';
import { TIER_NAMES } from '../game/constants';

const TOP_TIER = TIER_NAMES.length - 1;

export function resultGoal(record: RunRecord, previousBestScore: number, previousRecords: readonly RunRecord[]): ResultGoal {
  const previousBest = previousBestScore > 0 ? previousBestScore : null;
  const bestDelta = previousBest === null ? null : record.score - previousBest;
  const all = [record, ...previousRecords];
  // 届いた最高の Tier の 1 つ上。今回届かなかった Tier でも、前に届いていればそこは越えた物として扱う
  const reached = Math.max(...all.map((r) => r.bestTier));
  if (reached < TOP_TIER) return { previousBest, bestDelta, next: { kind: 'tier', tier: reached + 1 } };
  if (!all.some((r) => r.supernovas > 0)) return { previousBest, bestDelta, next: { kind: 'supernova' } };
  return { previousBest, bestDelta, next: { kind: 'chain', chain: Math.max(...all.map((r) => r.maxChain)) + 1 } };
}
