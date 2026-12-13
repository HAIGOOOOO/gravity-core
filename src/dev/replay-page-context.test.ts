import { describe, expect, it } from 'vitest';
import { matchesHistoryReplay, readReplayPageContext } from './replay-page-context';

describe('再生ページの到来元', () => {
  it('履歴はhashまたはqueryで明示された時だけ扱う', () => {
    expect(readReplayPageContext('#code=test&from=history', '').fromHistory).toBe(true);
    expect(readReplayPageContext('#code=test', '?from=history').fromHistory).toBe(true);
    for (const search of ['', '?from=result', '?from=history-other']) {
      expect(readReplayPageContext('#code=from%3Dhistory', search).fromHistory).toBe(false);
    }
  });
  it('hashの指定をqueryより優先し、見本の表示は履歴の到来元と別に保つ', () => {
    expect(readReplayPageContext('#from=share', '?from=history').fromHistory).toBe(false);
    expect(readReplayPageContext('#from=history&sample=1', '?from=result'))
      .toEqual({ fromHistory: true, sample: true });
    expect(readReplayPageContext('#from=history', '').sample).toBe(false);
  });
});

describe('履歴の保存値と再計算したプレイの照合', () => {
  const record = { finalScore: 11850, initialHash: 'initial-hash', finalHash: 'final-hash' };
  const hash = '#score=11850&initial=initial-hash&final=final-hash';
  it('得点と開始・終了の盤面がすべて一致する場合だけ開く', () => {
    expect(matchesHistoryReplay(hash, record)).toBe(true);
    expect(matchesHistoryReplay(hash, { ...record, finalScore: 3140 })).toBe(false);
    expect(matchesHistoryReplay(hash, { ...record, initialHash: 'changed' })).toBe(false);
    expect(matchesHistoryReplay(hash, { ...record, finalHash: 'changed' })).toBe(false);
  });
  it('照合値の一部だけを持つリンクは拒み、照合値の無い旧リンクは維持する', () => {
    for (const suffix of ['score=11850', 'initial=initial-hash', 'final=final-hash', 'score=0&initial=&final=']) {
      expect(matchesHistoryReplay(`#${suffix}`, record)).toBe(false);
    }
    expect(matchesHistoryReplay('#code=example&from=history', record)).toBe(true);
    expect(matchesHistoryReplay('#score=0&initial=i&final=f', { finalScore: 0, initialHash: 'i', finalHash: 'f' })).toBe(true);
  });
});
