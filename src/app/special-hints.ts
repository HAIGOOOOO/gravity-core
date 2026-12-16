// 特殊天体の説明を、種類ごとに 1 回だけ出す。保存先は担当 B の save.hints とは別にしている。
import type { GameSnapshot, SpecialKind } from '../contracts/game';

export const SPECIAL_HINTS_KEY = 'gravity-core:special-hints-v1';
export const CORE_PULSE_HINT_KEY = 'gravity-core:core-pulse-hint-v1';
const KINDS: readonly SpecialKind[] = ['blackHole', 'comet', 'pulsar'];

/** 待ち行列にいる種類のうち、まだ見ていない物（並びは固定） */
export function newSpecialKinds(
  seen: ReadonlySet<SpecialKind>,
  nextKinds: GameSnapshot['nextKinds'],
): SpecialKind[] {
  if (!nextKinds) return [];
  const found: SpecialKind[] = [];
  for (const kind of nextKinds) {
    if (kind && !seen.has(kind) && !found.includes(kind)) found.push(kind);
  }
  return found;
}

/** 保存された文字列を集合に戻す。壊れていたら空 */
export function parseSeenKinds(raw: string | null): Set<SpecialKind> {
  if (!raw) return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return new Set();
    return new Set(KINDS.filter((kind) => value.includes(kind)));
  } catch {
    return new Set();
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // プライベートモードなどでアクセスだけで例外になる場合
  }
}

/** 見た種類を覚える入れ物。保存できない時もメモリ上で動く（その回の間は 1 回だけ） */
export function createSpecialHints(storage: StorageLike | null = defaultStorage()) {
  let seen = new Set<SpecialKind>();
  try { seen = parseSeenKinds(storage?.getItem(SPECIAL_HINTS_KEY) ?? null); } catch { /* 読めなくても続ける */ }
  let corePulseSeen = false;
  try { corePulseSeen = storage?.getItem(CORE_PULSE_HINT_KEY) === '1'; } catch { /* 読めなくても続ける */ }
  return {
    /** 初めて見る種類を返し、見た事にして保存する */
    take(nextKinds: GameSnapshot['nextKinds']): SpecialKind[] {
      const fresh = newSpecialKinds(seen, nextKinds);
      if (fresh.length === 0) return fresh;
      fresh.forEach((kind) => seen.add(kind));
      try { storage?.setItem(SPECIAL_HINTS_KEY, JSON.stringify([...seen])); } catch { /* 保存できなくても落とさない */ }
      return fresh;
    },
    /** コア・パルスが初めて発動可能（ready）になった 1 回だけ true を返し、保存する */
    takeCorePulseReady(ready: boolean): boolean {
      if (!ready || corePulseSeen) return false;
      corePulseSeen = true;
      try { storage?.setItem(CORE_PULSE_HINT_KEY, '1'); } catch { /* 保存できなくても落とさない */ }
      return true;
    },
  };
}
