// 記録を最後まで流して、見どころと思われる瞬間を tick 付きで拾う。
// 拾う物（いまのルールに合わせた 8 種）:
//   maxChain       最大の連鎖が起きた瞬間（記録の中で一番大きい chain の最初の 1 回）
//   bestTier       そのプレイの最高 Tier が初めて生まれた瞬間
//   supernova      超新星（Tier 8 どうしの合体）全部
//   heatCritical   熱量が「臨界」（HEAT_STATE_LIMITS の上から 2 番目）を越えた最初の瞬間
//   beforeGameOver ゲームオーバーの 10 秒前（負けた理由の巻き戻しの入口）
//   blackHole / comet / pulsar それぞれ最初に作用した瞬間（発射や待機中ではない）

import type { Tick } from '../contracts/game';
import { TICK_HZ } from '../game/constants';
import { runReplay, type ReplayFailure, type ReplayRun } from './engine';
import type { ReplayRecord } from './record';

export type HighlightKind = 'maxChain' | 'bestTier' | 'supernova' | 'heatCritical' | 'beforeGameOver'
  | 'blackHole' | 'comet' | 'pulsar';

export type ReplayHighlight = Readonly<{
  kind: HighlightKind;
  tick: Tick;
  /** 連鎖数・Tier・熱量・何回目の超新星か。特殊天体は最初の作用なので1。 */
  value: number;
}>;

export type HighlightsResult = Readonly<{ ok: true; highlights: readonly ReplayHighlight[] }> | ReplayFailure;

/** ゲームオーバーの何秒前を「直前」とするか（題目の決まりは 10 秒）。 */
const BEFORE_GAME_OVER_SECONDS = 10;

export function findHighlights(record: ReplayRecord): HighlightsResult {
  const run = runReplay(record, { checkpointEvery: 0 });
  if (!run.ok) return run;
  return { ok: true, highlights: highlightsFromRun(run) };
}

/** 検証済みの計算を共有し、見どころのために物理を回し直さない。 */
export function highlightsFromRun(run: Pick<ReplayRun, 'checkpoints' | 'critical' | 'events'>): readonly ReplayHighlight[] {
  const highlights: ReplayHighlight[] = [];
  let maxChain = 0;
  let maxChainTick: Tick | null = null;
  // 「最高 Tier が初めて生まれた瞬間」だけを拾うため、開始時点で既に届いていた
  // 最高 Tier を下限にする。setup で高 Tier から始まる記録で、途中の合体を
  // 「最高 Tier 誕生」と誤って拾わないため（checkpoints[0] は tick 0 の盤面）。
  let bestTier: number = run.checkpoints[0]?.bestTierThisRun ?? -1;
  let bestTierTick: Tick | null = null;
  let supernovaCount = 0;
  let gameOverTick: Tick | null = null;
  const specialSeen = new Set<'blackHole' | 'comet' | 'pulsar'>();

  for (const { at, event } of run.events) {
    // 同じ種類の発射/予告や繰り返しで一覧を埋めず、実際に働いた最初だけを拾う。
    const special = event.kind === 'special' && event.special === 'blackHole' && event.specialPhase === 'open' ? 'blackHole'
      : (event.kind === 'merge' || event.kind === 'supernova') && event.special === 'comet' ? 'comet'
        : event.kind === 'special' && event.special === 'pulsar' && event.specialPhase === 'pulse' ? 'pulsar' : null;
    if (special !== null && !specialSeen.has(special)) {
      highlights.push({ kind: special, tick: at, value: 1 }); specialSeen.add(special);
    }
    switch (event.kind) {
      case 'merge':
      case 'supernova': {
        const chain = event.chain ?? 0;
        if (chain > maxChain) {
          maxChain = chain;
          maxChainTick = at;
        }
        break;
      }
      default:
        break;
    }
    if (event.kind === 'merge' && event.resultTier !== undefined && event.resultTier > bestTier) {
      bestTier = event.resultTier;
      bestTierTick = at;
    }
    if (event.kind === 'supernova') {
      supernovaCount++;
      highlights.push({ kind: 'supernova', tick: at, value: supernovaCount });
    }
    if (event.kind === 'gameOver') gameOverTick = at;
  }

  if (maxChainTick !== null) highlights.push({ kind: 'maxChain', tick: maxChainTick, value: maxChain });
  if (bestTierTick !== null) highlights.push({ kind: 'bestTier', tick: bestTierTick, value: bestTier });
  // value は「境目」ではなく越えた瞬間の実熱量（巻き戻し先の危険度として渡す）
  if (run.critical) highlights.push({ kind: 'heatCritical', tick: run.critical.tick, value: run.critical.heat });
  if (gameOverTick !== null) {
    highlights.push({
      kind: 'beforeGameOver',
      tick: Math.max(0, gameOverTick - BEFORE_GAME_OVER_SECONDS * TICK_HZ),
      value: gameOverTick,
    });
  }

  highlights.sort((a, b) => a.tick - b.tick);
  return highlights;
}
