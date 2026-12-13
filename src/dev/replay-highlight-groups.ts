import { TICK_HZ } from '../game/constants';
import type { ReplayHighlight } from '../replay';

export type ReplayHighlightGroup = Readonly<{ tick: number; highlights: readonly ReplayHighlight[] }>;

/** 同じ表示秒の出来事をまとめる。履歴の終了前ジャンプは専用の入口だけにする。 */
export function groupReplayHighlights(highlights: readonly ReplayHighlight[], omitEnding = false): readonly ReplayHighlightGroup[] {
  const groups: { tick: number; highlights: ReplayHighlight[] }[] = [];
  for (const highlight of [...highlights].sort((a, b) => a.tick - b.tick)) {
    if (omitEnding && highlight.kind === 'beforeGameOver') continue;
    const previous = groups[groups.length - 1];
    if (previous && Math.floor(previous.tick / TICK_HZ) === Math.floor(highlight.tick / TICK_HZ)) previous.highlights.push(highlight);
    else groups.push({ tick: highlight.tick, highlights: [highlight] });
  }
  return groups;
}
