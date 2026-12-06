import { TIER_NAMES } from '../game/constants';
import type { SavedRunEntry } from '../storage';
import type { HistoryText } from './history-text';

export function historyElement<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); node.textContent = text; node.className = className; return node;
}
export function historyRow(entry: SavedRunEntry, options: {
  text: HistoryText; highest: boolean; date: Intl.DateTimeFormat; time: Intl.DateTimeFormat;
  rules: 'current' | 'previous' | 'unknown';
  replayable: boolean; incompatible: boolean; busy: boolean; panelId: string; expanded: boolean;
  onReplay(button: HTMLButtonElement): void; onExpand(open: boolean): void;
}): HTMLElement {
  const t = options.text, row = historyElement('article', '', 'gc-history-row');
  row.dataset.id = entry.id; row.tabIndex = -1;
  row.dataset.rules = options.rules;
  const date = new Date(entry.detail.playedAt);
  const stamp = `${options.date.format(date)} ${options.time.format(date)}`;
  const when = historyElement('time', stamp); when.dateTime = entry.detail.playedAt;
  const top = historyElement('div', '', 'gc-history-when'); top.append(when);
  const label = options.rules === 'unknown' ? t.unknownRules : options.rules === 'previous'
    ? options.highest ? t.previousHighest : t.previousRules : options.highest ? t.highest : t.currentRules;
  const mark = historyElement('span', label, options.highest ? 'gc-history-best' : 'gc-history-rule');
  mark.title = options.highest ? options.rules === 'current' ? t.highestHint : t.previousHighestHint : label;
  top.append(mark);
  const line = historyElement('div', '', 'gc-history-line');
  const score = historyElement('h3', entry.detail.score.toLocaleString('ja-JP'), 'gc-history-score');
  score.append(historyElement('small', t.points));
  const seconds = Math.floor(entry.detail.seconds);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  line.append(score, historyElement('p', t.compact(TIER_NAMES[entry.detail.bestTier], entry.detail.maxChain, clock), 'gc-history-metrics'));
  const actions = historyElement('div', '', 'gc-history-actions');
  if (options.replayable) {
    const button = historyElement('button', t.replay, 'gc-history-replay'); button.type = 'button';
    button.setAttribute('aria-label', `${stamp} ${entry.detail.score.toLocaleString('ja-JP')}${t.points} ${t.replay}`);
    button.disabled = options.busy; button.addEventListener('click', () => options.onReplay(button)); actions.append(button);
  } else actions.append(historyElement('p', options.incompatible ? t.incompatible : t.noReplay, 'gc-history-note'));
  const expand = historyElement('button', t.details, 'gc-history-expand'); expand.type = 'button';
  expand.setAttribute('aria-label', `${stamp} ${entry.detail.score.toLocaleString('ja-JP')}${t.points} ${t.details}`);
  expand.setAttribute('aria-expanded', String(options.expanded)); expand.setAttribute('aria-controls', options.panelId);
  const panel = historyElement('dl', '', 'gc-history-detail'); panel.id = options.panelId; panel.hidden = !options.expanded;
  for (const [label, value] of [
    [t.launches, `${entry.detail.launches}${t.throws}`], [t.merges, `${entry.detail.merges}${t.times}`],
    [t.lands, entry.detail.lands === null ? t.unknown : `${entry.detail.lands}${t.times}`],
    [t.overLimit, entry.detail.overLimitSeconds === null ? t.unknown
      : entry.detail.overLimitSeconds > 0 && entry.detail.overLimitSeconds < 0.1 ? t.lessThanTenth
        : `${entry.detail.overLimitSeconds.toFixed(1)}${t.seconds}`],
  ]) panel.append(historyElement('dt', label), historyElement('dd', value));
  expand.addEventListener('click', () => {
    panel.hidden = !panel.hidden; expand.setAttribute('aria-expanded', String(!panel.hidden)); options.onExpand(!panel.hidden);
  });
  actions.append(expand); row.append(top, line, actions, panel); return row;
}
