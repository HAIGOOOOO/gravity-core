import { describe, expect, it } from 'vitest';
import type { RunRecord } from '../contracts/app';
import { createSimulation } from '../game/simulation';
import { createReplayRecord, rulesVersion, serializeReplay } from '../replay/record';
import { createRunRecorder } from './recorder';
import { createRunStore, MAX_SAVED_REPLAYS, RUN_ARCHIVE_KEY } from './runs';
import { bestRunForRules } from './rule-scores';
import { defaultSaveData } from './data';
import { createSaveStore, SAVE_KEY } from './save';

function disk() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); } };
}
function fixture(id = 'new') {
  const sim = createSimulation(7), final = sim.getSnapshot();
  const detail = createRunRecorder().finish(final, { id, playedAt: '2026-12-05T00:00:00.000Z', gameVersion: 'test' });
  const record: RunRecord = { id, name: '比較の例', score: detail.score, bestTier: detail.bestTier,
    maxChain: detail.maxChain, seconds: detail.seconds, launches: detail.launches, merges: detail.merges,
    supernovas: detail.supernovas, seed: detail.seed, gameVersion: detail.gameVersion, playedAt: detail.playedAt };
  return { record, detail, replay: createReplayRecord(sim), final };
}
const base = fixture(), current = rulesVersion(), previous = 'r0.00000001';
function saved(id: string, version = current, order = 1) {
  return { id, record: { ...base.record, id }, detail: { ...base.detail, id },
    replay: serializeReplay({ ...base.replay, rulesVersion: version }), savedOrder: order, sample: false };
}
function put(port: ReturnType<typeof disk>, runs: unknown[]) {
  const raw = JSON.stringify({ version: 1, runs }); port.values.set(RUN_ARCHIVE_KEY, raw); return raw;
}

describe('再生の保持件数と独立したルールの版', () => {
  it('追加時に版を保存し、読み直しても同じルールの最高を返す', async () => {
    const port = disk(), store = createRunStore(port);
    expect((await store.add(base)).ok).toBe(true);
    expect(store.get('new')?.rulesVersion).toBe(current);
    expect(bestRunForRules(createRunStore(port).load().runs)?.id).toBe('new');
  });
  it('旧形式の再生から版を取り出すが、読むだけで原本を書き換えない', () => {
    const port = disk(), raw = put(port, [saved('old', previous)]), row = createRunStore(port).get('old');
    expect(row?.rulesVersion).toBe(previous);
    expect(port.values.get(RUN_ARCHIVE_KEY)).toBe(raw);
  });
  it('補助情報が食い違う時は、照合済みの再生側の版を使う', () => {
    const port = disk(); put(port, [{ ...saved('old', previous), rulesVersion: current }]);
    const rows = createRunStore(port).load().runs;
    expect(rows[0].rulesVersion).toBe(previous); expect(bestRunForRules(rows)).toBeNull();
  });
  it('100件を越えて再生が外れても版は残り、保存し直した後も分類できる', async () => {
    const port = disk(); put(port, Array.from({ length: MAX_SAVED_REPLAYS + 1 }, (_, index) =>
      saved(`run-${index}`, index === 0 ? previous : current, index + 1)));
    const store = createRunStore(port);
    expect(store.get('run-0')).toMatchObject({ replay: null, rulesVersion: previous });
    expect((await store.add(base)).ok).toBe(true);
    const reopened = createRunStore(port);
    expect(reopened.get('run-0')).toMatchObject({ replay: null, rulesVersion: previous });
    expect(bestRunForRules(reopened.load().runs, previous)?.id).toBe('run-0');
  });
  it('再生の無い行の既知の版を残し、不正/不明な版は推測せず、履歴も捨てない', () => {
    const port = disk(); put(port, [
      { ...saved('known'), replay: null, rulesVersion: current },
      { ...saved('unknown'), replay: null },
      { ...saved('bad'), replay: null, rulesVersion: 'x'.repeat(101) },
    ]);
    const rows = createRunStore(port).load().runs;
    expect(rows).toHaveLength(3); expect(bestRunForRules(rows)?.id).toBe('known');
    expect(rows.find(row => row.id === 'unknown')?.rulesVersion).toBeUndefined();
    expect(rows.find(row => row.id === 'bad')?.rulesVersion).toBeUndefined();
  });
  it('昔の全期間ベストや設定を同じルールの点で上書きしない', () => {
    const port = disk(), data = defaultSaveData(); data.bestScore = 2_000_000; data.settings.volume = 23;
    port.values.set(SAVE_KEY, JSON.stringify(data)); const raw = port.values.get(SAVE_KEY);
    put(port, [saved('current')]); bestRunForRules(createRunStore(port).load().runs);
    expect(port.values.get(SAVE_KEY)).toBe(raw);
    expect(createSaveStore(port).load()).toMatchObject({ bestScore: 2_000_000, settings: { volume: 23 } });
  });
});
