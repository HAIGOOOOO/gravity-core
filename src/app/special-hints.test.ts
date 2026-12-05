import { describe, expect, it } from 'vitest';
import type { SpecialKind } from '../contracts/game';
import { createSpecialHints, newSpecialKinds, parseSeenKinds, SPECIAL_HINTS_KEY } from './special-hints';

describe('newSpecialKinds', () => {
  it('見ていない種類だけを、重複なしで返す', () => {
    expect(newSpecialKinds(new Set<SpecialKind>(['comet']), ['comet', 'pulsar', 'pulsar'])).toEqual(['pulsar']);
    expect(newSpecialKinds(new Set(), [null, 'blackHole', null])).toEqual(['blackHole']);
  });
  it('nextKinds が無い、または全部 null なら空', () => {
    expect(newSpecialKinds(new Set(), undefined)).toEqual([]);
    expect(newSpecialKinds(new Set(), [null, null, null])).toEqual([]);
  });
});

describe('parseSeenKinds', () => {
  it('壊れた保存値は空にする', () => {
    expect(parseSeenKinds(null).size).toBe(0);
    expect(parseSeenKinds('{').size).toBe(0);
    expect(parseSeenKinds('{"a":1}').size).toBe(0);
    expect([...parseSeenKinds('["comet","x",1]')]).toEqual(['comet']);
  });
});

describe('createSpecialHints', () => {
  function memory() {
    const data = new Map<string, string>();
    return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  }
  it('1 種類につき 1 回だけ返し、保存して次の起動でも出さない', () => {
    const storage = memory();
    const a = createSpecialHints(storage);
    expect(a.take(['pulsar', null, null])).toEqual(['pulsar']);
    expect(a.take(['pulsar', 'comet', null])).toEqual(['comet']);
    expect(a.take(['pulsar', 'comet', null])).toEqual([]);
    expect(storage.data.has(SPECIAL_HINTS_KEY)).toBe(true);
    expect(createSpecialHints(storage).take(['pulsar', 'comet', 'blackHole'])).toEqual(['blackHole']);
  });
  it('保存先が無い・例外を投げる時も落ちない', () => {
    expect(createSpecialHints(null).take(['comet', null, null])).toEqual(['comet']);
    const broken = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('y'); } };
    const hints = createSpecialHints(broken);
    expect(hints.take([null, 'pulsar', null])).toEqual(['pulsar']);
    expect(hints.take([null, 'pulsar', null])).toEqual([]);
  });
});
