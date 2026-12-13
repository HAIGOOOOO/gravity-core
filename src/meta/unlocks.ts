import type { GameSnapshot } from '../contracts/game';

/** 完了分と進行中の分を一度ずつ含めた、実際に受理された射出数。 */
export type UnlockContext = Readonly<{ launches: number }>;
export type UnlockMeasure = Readonly<{ current: number; target: number }>;
export type UnlockEntry = Readonly<{
  id: string;
  name: string;
  description: string;
  requirement: string;
  unlocked(ctx: UnlockContext): boolean;
  progress(ctx: UnlockContext): number;
  measure(ctx: UnlockContext): UnlockMeasure;
}>;

const count = (value: number): number => Number.isFinite(value)
  ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value))) : 0;
const number = (value: number): string => value.toLocaleString('ja-JP');

const note = (id: string, name: string, description: string, target: number): UnlockEntry => ({
  id, name, description,
  requirement: `合計${number(target)}投で読む`,
  unlocked: ctx => count(ctx.launches) >= target,
  progress: ctx => Math.min(1, count(ctx.launches) / target),
  measure: ctx => ({ current: Math.min(target, count(ctx.launches)), target }),
});

/** 褒美は読み物だけ。遊び方・記録・図鑑・再生などの利用可否には使わない。 */
export const UNLOCKS: readonly UnlockEntry[] = [
  note('note-core', '核へ向かう', '離した天体は、中央の核へ引かれます。核に着いた天体も消えず、次の天体を受け止めます。', 1),
  note('note-merge', '重なって育つ', '同じ階級の普通の天体どうしが触れると、ひとつ大きな天体になります。大きくなった天体は、まわりを押しのけます。', 30),
  note('note-queue', '次の一投', '待ち行列には、次に撃つ天体が並んでいます。今の一投が落ち着く前でも、次に重ねたい場所を探せます。', 100),
  note('note-limit', '山の外側', '限界リングを越えた山は核の熱量を上げます。合体で山の形が変わり、リングの内側へ戻ると熱量は下がります。', 600),
  note('note-special', '特殊天体の番', 'ブラックホールは小さな天体を飲み込み、彗星は最初に触れた普通の天体と合体します。パルサーは熱を下げ、山を締めます。', 2400),
  note('note-return', 'もう一度の軌跡', '天体の並びが同じでも、投げる場所と時刻で山の形は変わります。記録の再生で、次の一投につながった場面を見返せます。', 6000),
];

export type LockedView = Readonly<{ entry: UnlockEntry; progress: number }>;
export type UnlockSummary = Readonly<{
  unlocked: readonly UnlockEntry[];
  locked: readonly LockedView[];
  unlockedCount: number;
  total: number;
}>;

export function evaluateUnlocks(ctx: UnlockContext): UnlockSummary {
  const unlocked = UNLOCKS.filter(entry => entry.unlocked(ctx));
  const locked = UNLOCKS.filter(entry => !entry.unlocked(ctx))
    .map(entry => ({ entry, progress: entry.progress(ctx) }));
  return { unlocked, locked, unlockedCount: unlocked.length, total: UNLOCKS.length };
}

/**
 * 完了分は呼出側の累計を受け取る。上限付きの履歴を足し直す用途ではない。
 * 現在のプレイを完了分へ移した後は current を渡さず、二重計上しない。
 */
export function unlockContextFrom(sources: {
  completedLaunches: number;
  current?: Pick<GameSnapshot, 'stats'>;
}): UnlockContext {
  return { launches: count(count(sources.completedLaunches) + count(sources.current?.stats.launches ?? 0)) };
}

export function newlyUnlocked(before: UnlockContext, after: UnlockContext): readonly UnlockEntry[] {
  return UNLOCKS.filter(entry => !entry.unlocked(before) && entry.unlocked(after));
}
