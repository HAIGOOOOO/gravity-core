import type { RankingStore, RunRecord } from '../contracts/app';
import type { Tier } from '../contracts/game';
import { TIER_NAMES } from '../game/constants';
import { bodyIcon } from './body-icon';
import { element } from './dom';
import { durationLabel } from './format';
import { STRINGS } from './strings';

const METER_DOTS = 10;

export async function renderRanking(
  root: HTMLElement,
  store: RankingStore,
  lastRecordId: string | null,
  fromResult: boolean,
  options: { backHref?: string } = {},
): Promise<void> {
  const backHref = options.backHref ?? 'index.html';
  const header = element('header', 'ranking-header');
  const logo = element('span', 'ranking-logo', STRINGS.title);
  const back = element('a', 'back-link', STRINGS.backToGame);
  back.href = backHref;
  header.append(logo, back);

  const heading = element('div', 'ranking-heading');
  heading.append(element('h1', '', STRINGS.ranking), element('span', 'ranking-sub', 'TOP 10'));
  root.replaceChildren(header, heading);

  const records = await store.list(10);
  if (records.length === 0) {
    const empty = element('section', 'ranking-empty');
    const start = element('a', 'start-link', STRINGS.startGame);
    start.href = backHref;
    empty.append(element('p', '', STRINGS.emptyRanking), start);
    root.append(empty);
    return;
  }

  const topScore = Math.max(1, records[0]?.score ?? 1);
  const table = element('table', 'ranking-table');
  table.append(element('caption', 'sr-only', STRINGS.rankingNote));
  const head = element('thead');
  const headings = element('tr');
  [STRINGS.rank, STRINGS.playerName, STRINGS.score, STRINGS.bestTier, STRINGS.maxChain, STRINGS.playTime, STRINGS.date].forEach((text, index) => {
    const cell = element('th', index > 3 ? 'extra-column' : '', text);
    cell.scope = 'col';
    headings.append(cell);
  });
  head.append(headings);
  table.append(head);

  const body = element('tbody');
  let latest: HTMLTableRowElement | null = null;

  function createMeter(scoreValue: number, rankIndex: number): HTMLElement {
    const meter = element('div', 'rank-meter');
    meter.setAttribute('aria-hidden', 'true');
    if (rankIndex < 3) meter.dataset.rank = String(rankIndex + 1);
    const lit = scoreValue <= 0 ? 0 : Math.max(1, Math.min(METER_DOTS, Math.round((scoreValue / topScore) * METER_DOTS)));
    for (let i = 0; i < METER_DOTS; i++) {
      const dot = element('span', 'rank-dot');
      if (i < lit) dot.dataset.lit = 'true';
      meter.append(dot);
    }
    return meter;
  }

  function row(record: RunRecord, index: number): HTMLTableRowElement {
    const node = element('tr');
    const position = element('th', index < 3 ? 'rank-number medal' : 'rank-number', String(index + 1));
    position.scope = 'row';
    if (index < 3) position.dataset.rank = String(index + 1);

    const name = element('td', 'record-name');
    const nameText = element('span', 'record-name-text', record.name);
    name.append(nameText);
    if (record.id === lastRecordId) {
      node.className = 'last-record';
      latest = node;
      name.append(element('small', 'latest-label', STRINGS.latestRecord));
    }

    const score = element('td', 'record-score');
    score.append(element('span', 'score-value', record.score.toLocaleString('ja-JP')), createMeter(record.score, index));

    const tier = element('td');
    const tierContent = element('div', 'ranking-tier');
    tierContent.append(bodyIcon(record.bestTier as Tier), element('span', '', TIER_NAMES[record.bestTier]));
    tier.append(tierContent);

    node.append(
      position,
      name,
      score,
      tier,
      element('td', 'extra-column mono-cell', String(record.maxChain)),
      element('td', 'extra-column mono-cell', durationLabel(record.seconds)),
      element('td', 'extra-column record-date mono-cell', new Date(record.playedAt).toLocaleDateString('ja-JP')),
    );
    return node;
  }

  records.forEach((record, index) => body.append(row(record, index)));
  table.append(body);
  root.append(table);

  if (fromResult && latest !== null) {
    const target: HTMLElement = latest;
    requestAnimationFrame(() => target.scrollIntoView({ block: 'nearest' }));
  }
}
