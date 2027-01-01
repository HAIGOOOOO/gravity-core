// プレイ記録 ID の生成。crypto.randomUUID が使えない環境でも安全に扱う。
// 日替わり本番は厳密に UUID を要求し、それ以外（通常・練習）はフォールバック ID を使う。

const VALID_RUN_ID = /^[a-zA-Z0-9_-]{1,64}$/;
let fallbackSerial = 0;

/** crypto.randomUUID による厳密な ID 生成。利用不可・拒否時は null を返す。 */
export function tryCreateCryptoRunId(uuidFn?: (() => string) | null): string | null {
  try {
    const fn = uuidFn === undefined ? globalThis.crypto?.randomUUID?.bind(globalThis.crypto) : uuidFn;
    if (!fn) return null;
    const id = fn();
    return typeof id === 'string' && VALID_RUN_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** プレイ記録用の ID を生成する。crypto.randomUUID が使えない場合は一意なローカル ID にフォールバックする。 */
export function createSafeRunId(uuidFn?: (() => string) | null): string {
  const strict = tryCreateCryptoRunId(uuidFn);
  if (strict) return strict;
  fallbackSerial += 1;
  const stamp = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0x100000).toString(36);
  return `local-${stamp}-${fallbackSerial}-${rand}`;
}
