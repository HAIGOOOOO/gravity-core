import { describe, expect, it } from 'vitest';
import { createUnlockStore, UNLOCK_LIMIT, type UnlockLock } from './unlocks-store';
import { evaluateUnlocks } from './unlocks';

const snapshot = (launches: number) => ({ stats: { launches } });
const discovery = { isFound: (id: string) => id === 'feat-chain-5' };
function setup() {
  const rows = new Map<string, string>();
  let tail = Promise.resolve();
  const lock: UnlockLock = (_, action) => (tail = tail.then(action));
  const state = { read: true, write: true, writes: 0 };
  const storage = {
    getItem(key: string) {
      if (!state.read) throw Error();
      return rows.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (!state.write) throw Error();
      state.writes++;
      rows.set(key, value);
    },
  };
  const open = (scope: 'game' | 'demo' = 'game') => createUnlockStore({ scope, storage, lock });
  return { rows, open, state, storage };
}

describe('読み物の投数保存', () => {
  it('開始・進行・中断・終了・再接続で同じIDは最大値だけを残す', async () => {
    const { open, state } = setup();
    const a = open();
    for (const n of [0, 1, 1, 8, 2, 8]) await a.connect('a')(snapshot(n));
    const b = open();
    await b.connect('b')(snapshot(591));
    await b.connect('a')(snapshot(8));
    expect(b.context().launches).toBe(599);
    await b.connect('a')(snapshot(9));
    expect(open().context().launches).toBe(600);
    expect(evaluateUnlocks(b.context()).unlocked.map(x => x.id)).toEqual(['note-comet']);
    expect(state.writes).toBe(4);
  });

  it('2接続が別IDと同じIDを同時に送っても上書きしない', async () => {
    const { open } = setup();
    const a = open(), b = open();
    await Promise.all([a.connect('a')(snapshot(5)), b.connect('a')(snapshot(3)),
      a.connect('b')(snapshot(10)), b.connect('a')(snapshot(6))]);
    await a.refresh();
    expect(a.context().launches).toBe(16);
    expect(open().context().launches).toBe(16);
  });

  it('非同期処理が始まる前の投数を使い、入力の書き換えに影響されない', async () => {
    const a = setup().open(), s = snapshot(4);
    const result = a.connect('a')(s);
    s.stats.launches = 100;
    await result;
    expect(a.context().launches).toBe(4);
  });

  it('初期化した接続自身も、以前の結果が遅れて届いても戻さない', async () => {
    const { open } = setup(), a = open();
    const old = a.connect('old');
    const pending = old(snapshot(42));
    const reset = a.reset();
    await Promise.all([pending, reset, old(snapshot(45)), a.connect('new')(snapshot(1))]);
    await old(snapshot(50));
    expect(open().context().launches).toBe(1);
  });

  it('初期化後は別タブの古い接続からの再送を受け付けない', async () => {
    const { open } = setup();
    const a = open(), b = open();
    await a.connect('a')(snapshot(42));
    await b.reset();
    await b.connect('new')(snapshot(3));
    await a.connect('a')(snapshot(42));
    await a.reset();
    expect(a.status()).toBe('reset');
    expect(open().context().launches).toBe(3);
  });

  it('通常は図鑑を参照だけし、見本だけ別の鍵に発見を残す', async () => {
    const { open, rows } = setup(), game = open(), demo = open('demo');
    rows.set('gravity-core:codex:v1', '  untouched  ');
    await game.connect('game', discovery)(snapshot(12));
    expect(game.context(discovery).foundIds).toEqual(['feat-chain-5']);
    expect(game.context().foundIds).toEqual([]);
    await demo.connect('demo', discovery)(snapshot(600));
    expect(open('demo').context()).toEqual({ launches: 600, foundIds: ['feat-chain-5'] });
    await demo.reset();
    expect(open().context().launches).toBe(12);
    expect(rows.get('gravity-core:codex:v1')).toBe('  untouched  ');
  });

  it('上限を越えるとIDを畳み、再起動後も新しい発見は残す', async () => {
    const { open, rows } = setup(), demo = open('demo');
    await demo.connect('a')(snapshot(UNLOCK_LIMIT - 1));
    expect(open('demo').context().launches).toBe(5999);
    await demo.connect('b')(snapshot(12));
    await open('demo').connect('c', discovery)(snapshot(1));
    expect(open('demo').context()).toEqual({ launches: 6000, foundIds: ['feat-chain-5'] });
    expect(JSON.parse(rows.get(demo.key)!).runs).toEqual([]);
  });

  it('不正なIDや投数では保存しない', async () => {
    const { state, open } = setup(), a = open();
    for (const n of [NaN, -1, 1.5, Infinity, 2 ** 53]) await a.connect('a')(snapshot(n));
    for (const id of ['', 'a b', 'x'.repeat(65)]) await a.connect(id)(snapshot(8));
    expect(state.writes).toBe(0);
  });

  it.each(['{', 'null', '{"version":2}', '{"version":1,"generation":0,"full":false,"runs":[["a",3],["a",2]],"found":[]}'])
    ('壊れた保存や将来の版を上書きしない %s', async raw => {
      const { open, rows } = setup(), key = open().key;
      rows.set(key, raw);
      const a = open();
      expect(a.status()).toBe(raw.includes('"version":2') ? 'future' : 'invalid');
      await a.connect('a')(snapshot(5)); await a.connect('a')(snapshot(5));
      expect(a.context().launches).toBe(5);
      await a.reset();
      expect(rows.get(key)).toBe(raw);
    });

  it.each(['read', 'write'] as const)('途中の%s拒否では直前の合計を保ち、以後は画面内だけ進める', async kind => {
    const { state, open } = setup(), a = open();
    await a.connect('a')(snapshot(3));
    state[kind] = false;
    await a.connect('a')(snapshot(4));
    state[kind] = true;
    await a.connect('a')(snapshot(4));
    await a.connect('b')(snapshot(6));
    expect(a.status()).toBe(kind);
    expect(a.context().launches).toBe(10);
    expect(open().context().launches).toBe(3);
  });

  it('排他が使えない場合に永続化せず、同一IDの重複を除く', async () => {
    const { storage, state } = setup();
    for (const lock of [null, async () => { throw Error(); }]) {
      const a = createUnlockStore({ storage, lock });
      await a.connect('a')(snapshot(9));
      await a.connect('a')(snapshot(9));
      expect(a.context().launches).toBe(9);
      expect(a.status()).toBe('locked');
    }
    expect(state.writes).toBe(0);
  });
});
