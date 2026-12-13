import { describe, expect, it } from 'vitest';
import { historyReturnHref, readHistoryReturn } from './history-navigation';

describe('見返した記録へ戻るURL', () => {
  it('記号と日本語を含むIDを壊さず、詳細の開いた状態だけを引き継ぐ', () => {
    const recordId = 'b #?&/日本', hash = new URLSearchParams({ record: recordId, details: '1', code: 'ignored' });
    const href = historyReturnHref(`#${hash}`);
    expect(readHistoryReturn(new URL(href, 'https://example.test/dev/').search)).toEqual({ recordId, expanded: true });
    expect(href).not.toContain('code=');
  });
  it.each(['', '?record=', `?record=${'a'.repeat(257)}`])('IDが使えない時は通常の履歴へ戻す: %s', search => {
    expect(readHistoryReturn(search)).toBeNull(); expect(historyReturnHref(search)).toBe('../history.html');
  });
  it('詳細の指定がない時は閉じた状態とし、外から渡された戻り先は使わない', () => {
    expect(readHistoryReturn('?record=A&details=true')).toEqual({ recordId: 'A', expanded: false });
    expect(historyReturnHref('#record=A&return=https://example.test/elsewhere')).toBe('../history.html?record=A');
  });
});
