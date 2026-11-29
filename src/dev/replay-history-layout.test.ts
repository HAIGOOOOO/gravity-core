import { describe, expect, it } from 'vitest';
import { readPlayedAt } from './replay-history-layout';

describe('履歴から渡されたプレイ日時', () => {
  it('UTCと時差つきの同じ瞬間を読み、うるう日の有効な日時も保つ', () => {
    expect(readPlayedAt('2026-11-30T01:00:00.000+09:00')?.toISOString()).toBe('2026-11-29T16:00:00.000Z');
    expect(readPlayedAt('2024-02-29T00:00:00Z')?.toISOString()).toBe('2024-02-29T00:00:00.000Z');
  });
  it('不明・日付だけ・実在しない日や時刻を別の日へ読み替えない', () => {
    for (const value of [null, '', '2026-11-30', '2026-02-29T00:00:00Z', '2026-04-31T00:00:00Z',
      '2026-11-30T24:00:00Z', '2026-11-30T00:60:00Z', 'x'.repeat(65)]) {
      expect(readPlayedAt(value)).toBeNull();
    }
  });
});
