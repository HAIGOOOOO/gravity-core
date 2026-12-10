import { describe, expect, it } from 'vitest';
import type { CodexItemView } from './codex';
import { codexBodyListing } from './codex-listing';
const item = (id: string, found: boolean, category: CodexItemView['category'] = 'body'): CodexItemView => ({
  id, category, found, name: found ? id : '？？？', text: '次の手がかり', isNew: false, discovery: null,
});

describe('図鑑の未発見への絞り込み', () => {
  it('発見済みが多くても、残る天体だけを表の順で返し、全体数を維持する', () => {
    const data = [item('t0', true), item('t1', false), item('event', false, 'event'), item('t2', true), item('special', false)];
    const all = codexBodyListing(data, 'all'), remaining = codexBodyListing(data, 'unfound');
    expect(all.items.map(row => row.id)).toEqual(['t0', 't1', 't2', 'special']);
    expect(remaining.items.map(row => row.id)).toEqual(['t1', 'special']);
    for (const view of [all, remaining]) expect({ total: view.total, found: view.found, missing: view.missing }).toEqual({ total: 4, found: 2, missing: 2 });
    expect(remaining.items[0]?.name).toBe('？？？');
    expect(remaining.items[0]?.text).toBe('次の手がかり');
  });
  it('最後の1種を見つけると、未発見が0になっても発見数は全体数になる', () => {
    const data = Array.from({ length: 12 }, (_, index) => item(`body-${index}`, index < 11));
    expect(codexBodyListing(data, 'unfound').items.map(row => row.id)).toEqual(['body-11']);
    const completed = codexBodyListing(data.map(row => ({ ...row, found: true })), 'unfound');
    expect(completed).toMatchObject({ total: 12, found: 12, missing: 0, items: [] });
  });
  it('項目が増えた場合も件数を固定せず、入力や隠した名前を変更しない', () => {
    const data = Object.freeze(Array.from({ length: 13 }, (_, index) => Object.freeze(item(String(index), false))));
    const view = codexBodyListing(data, 'unfound');
    expect(view.total).toBe(13); expect(view.missing).toBe(13);
    expect(view.items.map(row => row.id)).toEqual(data.map(row => row.id));
    expect(data.every(row => row.name === '？？？')).toBe(true);
  });
  it('天体が未定義の一覧を、発見済みの一覧と混同しない', () => {
    expect(codexBodyListing([item('feat', true, 'feat')], 'unfound'))
      .toEqual({ total: 0, found: 0, missing: 0, items: [] });
  });
});
