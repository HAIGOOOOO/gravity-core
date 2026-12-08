import type { CodexDiscovery, CodexStore } from './codex';
import { CODEX_REPLAY_TEXT, type CodexReplayState } from './codex-replay';
import { drawBody } from '../render/bodies';
import { drawSpecialBody } from '../render/special-art';
import { TICK_HZ } from '../game/constants';

const TEXT = {
  title: '天体図鑑',
  rule: '盤面で出会うと、天体が点きます。待ち行列だけでは記録されません。',
  found: '発見',
  unknown: '未発見',
  when: '初めて出会ったプレイ',
} as const;
const ART_SIZE = 72;
const ART_RADIUS = 20;

/** 状態は保存側だけが持つ。feed の後と画面を開く時に refresh を呼ぶ。 */
export function mountCodex(root: HTMLElement, store: CodexStore, options: {
  replayFor?(discovery: CodexDiscovery): CodexReplayState;
} = {}): { refresh(): void; focus(id: string): void; destroy(): void } {
  const section = document.createElement('section');
  section.className = 'codex';
  const title = document.createElement('h1');
  title.textContent = TEXT.title;
  const count = document.createElement('p');
  count.className = 'codex-count';
  count.setAttribute('role', 'status');
  const rule = document.createElement('p');
  rule.textContent = TEXT.rule;
  rule.className = 'codex-rule';
  const list = document.createElement('ol');
  list.className = 'codex-list';
  section.append(title, count, rule, list);
  root.append(section);
  let rendered = '';

  function refresh(): void {
    const items = store.list().filter(item => item.category === 'body');
    const replays = items.map(item => item.discovery ? options.replayFor?.(item.discovery) : undefined);
    const signature = JSON.stringify({ items, replays });
    // feed は頻繁に来るが、発見が増えない間は12枚の天体を描き直さない。
    if (signature === rendered) return;
    rendered = signature;
    const focused = document.activeElement;
    const focusedId = focused instanceof HTMLAnchorElement && list.contains(focused)
      ? focused.closest<HTMLElement>('[data-entry]')?.dataset.entry : undefined;
    count.textContent = `${TEXT.found} ${items.filter(item => item.found).length} / ${items.length}`;
    list.replaceChildren();
    for (const [index, item] of items.entries()) {
      const row = document.createElement('li');
      row.dataset.entry = item.id;
      row.dataset.found = String(item.found);
      row.tabIndex = -1;
      const art = document.createElement('canvas');
      art.width = ART_SIZE * 2;
      art.height = ART_SIZE * 2;
      art.setAttribute('aria-hidden', 'true');
      const ctx = art.getContext('2d');
      if (ctx && item.found && item.art) {
        ctx.scale(2, 2);
        if ('tier' in item.art) drawBody(ctx, item.art.tier, ART_SIZE / 2, ART_SIZE / 2, ART_RADIUS);
        else drawSpecialBody(ctx, item.art.special, ART_SIZE / 2, ART_SIZE / 2, ART_RADIUS);
      }
      const info = document.createElement('div');
      const name = document.createElement('h2');
      name.textContent = item.name;
      const state = document.createElement('span');
      state.className = 'codex-state';
      state.textContent = item.found ? TEXT.found : TEXT.unknown;
      name.append(' ', state);
      const description = document.createElement('p');
      description.textContent = item.text;
      info.append(name, description);
      if (item.discovery) {
        const origin = document.createElement('p');
        origin.className = 'codex-origin';
        const date = new Date(item.discovery.foundAtMs);
        const day = Number.isFinite(date.getTime())
          ? new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo' }).format(date) : '';
        origin.textContent = `${day} · ${TEXT.when} ${item.discovery.runIndex} · ${(item.discovery.tick / TICK_HZ).toFixed(1)}秒`;
        info.append(origin);
      }
      const replay = replays[index];
      if (replay?.kind === 'ready') {
        const link = document.createElement('a');
        link.className = 'codex-replay'; link.href = replay.href;
        link.textContent = CODEX_REPLAY_TEXT.open;
        link.setAttribute('aria-label', `${item.name}の${CODEX_REPLAY_TEXT.open}`);
        info.append(link);
      } else if (replay?.kind === 'notice') {
        const notice = document.createElement('p');
        notice.className = 'codex-replay-notice'; notice.textContent = replay.text;
        info.append(notice);
      }
      row.append(art, info);
      list.append(row);
    }
    if (focusedId) {
      const row = [...list.children].find(node => (node as HTMLElement).dataset.entry === focusedId) as HTMLElement | undefined;
      const target = row?.querySelector<HTMLAnchorElement>('a') ?? row;
      target?.focus({ preventScroll: true });
    }
  }
  refresh();
  return { refresh, focus(id) {
    const row = [...list.children].find(node => (node as HTMLElement).dataset.entry === id) as HTMLElement | undefined;
    const target = row?.querySelector<HTMLElement>('a') ?? row;
    target?.focus();
  }, destroy: () => section.remove() };
}
