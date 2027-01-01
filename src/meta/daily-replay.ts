// 日替わり本番の比較・再生照合・状態メッセージ（本体用）。
// 見本専用の保存キーは一切使わず、本体の DailyChallenge と RunStore だけで照合する。

import { rulesVersion } from '../replay/record';
import type { RunStore } from '../storage';
import { dailySeed, type DailyChallenge, type DailyRecord } from './daily';
import { dailyComparison } from './daily-comparison';
import type { DailyStatus } from './daily-ledger';

export const DAILY_LEDGER_KEY = 'gravity-core:daily:v2';
export const DAILY_LEGACY_KEY = 'gravity-core:daily:v1';

export const DAILY_DAY_LABELS: Readonly<Record<0 | 1 | 7, string>> = {
  0: '今日',
  1: '昨日',
  7: '7日前',
};

export const DAILY_COMPARISON_TEXT = {
  unfinished: '未完了',
  missing: '記録なし',
  unknown: '確認できません',
  note: '日によって盤面は変わります。',
  replay: '再生',
} as const;

export const DAILY_STATUS_MESSAGES: Readonly<Record<DailyStatus, string>> = {
  ready: '',
  memory: '保存先がありません。練習だけ遊べます。',
  read: '日替わり記録を読めません。練習だけ遊べます。',
  write: '日替わり記録を保存できません。練習だけ遊べます。',
  future: '新しい版の日替わり記録を保護しています。練習だけ遊べます。',
  invalid: '読み取れない日替わり記録を保護しています。練習だけ遊べます。',
  locked: 'タブ間で開始を確認できません。練習だけ遊べます。',
  identity: 'プレイの番号を作れません。練習だけ遊べます。',
};

export const DAILY_REPLAY_REASON = {
  missing: '再生なし',
  rules: '以前のルールのため再生できません',
  invalid: '再生データが記録と合いません',
  unreadable: '確認できません',
  omitted: '容量上限のため再生なし',
} as const;

export type DailyReplayLink =
  | Readonly<{ kind: 'ready'; href: string; recordId: string }>
  | Readonly<{ kind: 'reason'; text: string }>;

export type DailyComparisonRow = Readonly<{
  daysAgo: 0 | 1 | 7;
  label: string;
  dateKey: string;
  state: 'done' | 'unfinished' | 'missing' | 'unknown';
  score: number | null;
  replay: DailyReplayLink | null;
}>;

/**
 * 日替わり本番の完了記録に対応する再生 URL を、履歴と同じ照合条件で解決する。
 * 開始日のシード・記録 ID・得点・ルール版がすべて一致した時だけ再生を許可する。
 */
export function resolveDailyReplay(
  dateKey: string,
  record: DailyRecord | null,
  runStore: Pick<RunStore, 'status' | 'get' | 'replay' | 'share'>,
  options: { replayPath?: string; booth?: boolean } = {},
): DailyReplayLink {
  const storeStatus = runStore.status();
  if (storeStatus === 'unreadable' || storeStatus === 'future') {
    return { kind: 'reason', text: DAILY_REPLAY_REASON.unreadable };
  }
  if (!record?.recordId) {
    return { kind: 'reason', text: DAILY_REPLAY_REASON.missing };
  }
  const id = record.recordId;
  const entry = runStore.get(id);
  if (!entry || entry.id !== id) {
    return { kind: 'reason', text: DAILY_REPLAY_REASON.missing };
  }
  if (entry.detail.score !== record.score) {
    return { kind: 'reason', text: DAILY_REPLAY_REASON.invalid };
  }
  if (!entry.replay) {
    return {
      kind: 'reason',
      text: entry.replayOmitted === 'capacity' ? DAILY_REPLAY_REASON.omitted : DAILY_REPLAY_REASON.missing,
    };
  }
  const replay = runStore.replay(id);
  if (!replay) {
    return { kind: 'reason', text: DAILY_REPLAY_REASON.invalid };
  }
  if (replay.rulesVersion !== rulesVersion()) {
    return { kind: 'reason', text: DAILY_REPLAY_REASON.rules };
  }
  if (replay.seed !== dailySeed(dateKey) || replay.finalScore !== record.score) {
    return { kind: 'reason', text: DAILY_REPLAY_REASON.invalid };
  }
  const code = runStore.share(id);
  if (!code) {
    return { kind: 'reason', text: DAILY_REPLAY_REASON.missing };
  }

  const parameters = new URLSearchParams({
    code,
    from: 'history',
    record: id,
    autoplay: '1',
    score: String(entry.detail.score),
    initial: replay.initialHash,
    final: replay.finalHash,
    playedAt: entry.detail.playedAt,
    dailyDate: dateKey,
  });
  if (entry.sample) parameters.set('sample', '1');
  const basePath = options.replayPath ?? './dev/replay.html';
  const query = options.booth ? '?booth=1' : '';
  return { kind: 'ready', href: `${basePath}${query}#${parameters}`, recordId: id };
}

/**
 * 今日・昨日・7日前の比較行を作る。画面の日付表示と同じ nowMs を渡すこと。
 */
export function buildDailyComparisonRows(
  daily: DailyChallenge,
  runStore: Pick<RunStore, 'status' | 'get' | 'replay' | 'share'>,
  nowMs: number,
  options: { replayPath?: string; booth?: boolean } = {},
): readonly DailyComparisonRow[] {
  return dailyComparison(daily, nowMs).map((item) => {
    const replay = item.state === 'done'
      ? resolveDailyReplay(item.dateKey, daily.recordAt(item.dateKey), runStore, options)
      : null;
    return {
      daysAgo: item.daysAgo,
      label: DAILY_DAY_LABELS[item.daysAgo],
      dateKey: item.dateKey,
      state: item.state,
      score: item.score,
      replay,
    };
  });
}
