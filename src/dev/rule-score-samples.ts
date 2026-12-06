import { serializeReplay } from '../replay';
import { RUN_ARCHIVE_KEY, createRunStore, type RunStore, type SavedRunEntry } from '../storage';
import type { RecordSample } from './records.worker';

/** 比較専用の点数例。実プレイの得点/再生とは扱わず、端末の通常保存も変更しない。 */
export function ruleScoreSamples(sample: RecordSample, readBlocked?: () => boolean): RunStore {
  const cases = [
    { id: 'unknown', score: 2_000_000 },
    { id: 'old-best', score: 1_670_000, rules: 'r0.00000001' },
    { id: 'old-other', score: 1_200_000, rules: 'r0.00000001' },
    { id: 'current-best', score: 1_030_000, rules: sample.record.rulesVersion },
    { id: 'current-other', score: 900_000, rules: sample.record.rulesVersion },
  ];
  const runs: SavedRunEntry[] = cases.map((item, index) => {
    const playedAt = new Date(Date.UTC(2026, 11, 5, 12, index)).toISOString();
    const detail = { ...sample.detail, id: item.id, score: item.score, playedAt };
    const { id, score, bestTier, maxChain, seconds, launches, merges, supernovas, seed, gameVersion } = detail;
    return { id, detail, record: { id, name: '比較の見本', score, bestTier, maxChain, seconds, launches, merges,
      supernovas, seed, gameVersion, playedAt }, replay: item.rules?.startsWith('r0.')
      ? serializeReplay({ ...sample.record, rulesVersion: item.rules, finalScore: score }) : null,
    ...(item.rules ? { rulesVersion: item.rules } : {}), savedOrder: index + 1, sample: true };
  });
  const raw = JSON.stringify({ version: 1, runs });
  return createRunStore({ getItem: key => {
    if (readBlocked?.()) throw new Error('comparison temporarily unreadable');
    return key === RUN_ARCHIVE_KEY ? raw : null;
  },
    setItem() { throw new Error('read-only comparison'); } });
}
