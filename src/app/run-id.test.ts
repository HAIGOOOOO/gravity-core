import { describe, expect, it } from 'vitest';
import { createSafeRunId, tryCreateCryptoRunId } from './run-id';

describe('runId の安全な生成', () => {
  it('crypto.randomUUID が正常ならその ID を返す', () => {
    const uuid = '12345678-1234-4123-8123-123456789abc';
    expect(tryCreateCryptoRunId(() => uuid)).toBe(uuid);
    expect(createSafeRunId(() => uuid)).toBe(uuid);
  });

  it('UUID が利用不可・例外のとき strict は null、通常用は有効な一意 ID へフォールバックする', () => {
    const throwing = () => { throw new Error('blocked'); };
    expect(tryCreateCryptoRunId(null)).toBeNull();
    expect(tryCreateCryptoRunId(throwing)).toBeNull();

    const a = createSafeRunId(null);
    const b = createSafeRunId(throwing);
    expect(a).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    expect(b).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    expect(a).not.toBe(b);
  });
});
