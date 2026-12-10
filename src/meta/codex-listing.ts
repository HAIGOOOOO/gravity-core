import type { CodexItemView } from './codex';

export type CodexFilter = 'all' | 'unfound';
/** 絞り込んでも全体の発見数を変えず、項目の表の順を保つ。 */
export function codexBodyListing(items: readonly CodexItemView[], filter: CodexFilter) {
  const bodies = items.filter(item => item.category === 'body');
  const missing = bodies.filter(item => !item.found);
  return { total: bodies.length, found: bodies.length - missing.length, missing: missing.length,
    items: filter === 'unfound' ? missing : bodies };
}
