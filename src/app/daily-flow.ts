// 日替わり本番の確定手順（保存 → 照合 → 確定）。
// 記録と再生の保存を同じ runId で確認してから、日替わり台帳を確定する。

import type { DailyChallenge, DailyRun } from '../meta/daily';
import { DAILY_STATUS_MESSAGES } from '../meta/daily-replay';
import type { RunBundle, RunStore } from '../storage';

export type DailyFinishOutcome =
  | Readonly<{ kind: 'saved'; dateKey: string; message: string; streak: number; hasReplay: true }>
  | Readonly<{ kind: 'savedNoReplay'; dateKey: string; message: string; streak: number; hasReplay: false }>
  | Readonly<{ kind: 'unconfirmed'; dateKey: string; message: string }>
  | Readonly<{ kind: 'failed'; dateKey: string; message: string }>;

export async function confirmOfficialDailyRun(params: {
  daily: DailyChallenge;
  runStore: Pick<RunStore, 'add' | 'get' | 'replay'>;
  run: DailyRun;
  bundle: RunBundle;
  endedAtMs: number;
}): Promise<DailyFinishOutcome> {
  const { daily, runStore, run, bundle, endedAtMs } = params;
  const recordId = bundle.record.id;

  if (run.mode !== 'official' || !run.recordId || run.recordId !== recordId) {
    return {
      kind: 'failed',
      dateKey: run.dateKey,
      message: '本番の記録IDが一致しないため確定できませんでした。',
    };
  }

  let saved;
  try {
    saved = await runStore.add(bundle);
  } catch {
    return {
      kind: 'unconfirmed',
      dateKey: run.dateKey,
      message: '記録の保存中に問題が起きたため、本番の結果は未確定です。',
    };
  }

  const storedEntry = runStore.get(recordId);
  if (!saved.ok || !saved.persisted || !storedEntry || storedEntry.id !== recordId) {
    return {
      kind: 'unconfirmed',
      dateKey: run.dateKey,
      message: '記録の保存を確認できなかったため、本番の結果は未確定です。',
    };
  }

  const hasReplay = !saved.replayOmitted && runStore.replay(recordId) !== null;

  let finished = false;
  try {
    finished = await daily.finish(run, {
      score: bundle.record.score,
      endedAtMs,
      recordId,
    });
  } catch {
    finished = false;
  }

  if (!finished) {
    daily.refresh();
    const statusMessage = DAILY_STATUS_MESSAGES[daily.status()];
    return {
      kind: 'failed',
      dateKey: run.dateKey,
      message: statusMessage || '本番の結果を確定できませんでした。',
    };
  }

  const confirmed = daily.recordAt(run.dateKey);
  if (!confirmed || confirmed.recordId !== recordId) {
    return {
      kind: 'failed',
      dateKey: run.dateKey,
      message: '本番の記録を照合できませんでした。',
    };
  }

  const streak = daily.info(endedAtMs).streak;
  if (hasReplay) {
    return {
      kind: 'saved',
      dateKey: run.dateKey,
      message: `${run.dateKey} の本番得点と再生を保存しました。`,
      streak,
      hasReplay: true,
    };
  }

  const omitReason = saved.replayOmitted === 'capacity'
    ? '容量上限のため再生は省略されました。'
    : '再生は保存できませんでした。';
  return {
    kind: 'savedNoReplay',
    dateKey: run.dateKey,
    message: `${run.dateKey} の本番得点を保存しました（${omitReason}）`,
    streak,
    hasReplay: false,
  };
}
