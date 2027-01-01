import type { OverlayData, UiIntent } from '../contracts/app';
import type { Tier } from '../contracts/game';
import { TIER_NAMES } from '../game/constants';
import { MODE_SPECS, normalizeGameMode } from '../game/modes';
import { STELLAR } from '../render/dots/palette';
import { bodyIcon, paintBodyIcon } from './body-icon';
import type { DailyResultBanner } from './daily-ui';
import { element, action } from './dom';
import { STRINGS, bestGapLabel, nextGoalLabel, rankLabel } from './strings';
import { durationLabel } from './format';

const METER_DOTS = 12;
const TIER_COUNT = 9;

export function appendResult(
  card: HTMLElement,
  data: OverlayData,
  onIntent: (intent: UiIntent) => void,
  getDailyResult?: () => DailyResultBanner | null,
): (next: OverlayData) => void {
  const hero = element('div', 'result-hero');
  const score = element('strong', 'result-score');
  const meta = element('div', 'result-meta');
  const modePill = element('span', 'result-mode');
  const best = element('span', 'result-best', STRINGS.bestUpdated);
  const rank = element('span', 'result-rank');
  rank.setAttribute('aria-live', 'polite');
  const gap = element('span', 'result-gap');
  meta.append(modePill, best, rank, gap);

  const meter = element('div', 'result-best-meter');
  meter.setAttribute('aria-hidden', 'true');
  const meterDots: HTMLSpanElement[] = [];
  for (let i = 0; i < METER_DOTS; i++) {
    const dot = element('span', 'meter-dot');
    meterDots.push(dot);
    meter.append(dot);
  }
  const dailyNote = element('p', 'result-daily-note');
  dailyNote.setAttribute('role', 'status');
  dailyNote.hidden = true;
  hero.append(score, meta, meter, dailyNote);

  const tier = element('div', 'result-tier');
  const body = bodyIcon(0);
  const tierInfo = element('div', 'result-tier-info');
  const tierName = element('span', 'result-tier-name');
  const tierStrip = element('div', 'tier-strip');
  tierStrip.setAttribute('aria-hidden', 'true');
  const tierDots: HTMLSpanElement[] = [];
  for (let i = 0; i < TIER_COUNT; i++) {
    const dot = element('span', 'tier-dot');
    tierDots.push(dot);
    tierStrip.append(dot);
  }
  const goal = element('p', 'result-goal');
  tierInfo.append(tierName, tierStrip, goal);
  tier.append(body, tierInfo);

  const stats = element('dl', 'result-stats');
  const fields = new Map<string, HTMLElement>();
  for (const statLabel of [STRINGS.maxChain, STRINGS.playTime, STRINGS.launches, STRINGS.merges]) {
    const value = element('dd');
    fields.set(statLabel, value);
    const group = element('div');
    group.append(element('dt', '', statLabel), value);
    stats.append(group);
  }

  const label = element('label', 'name-field', STRINGS.playerName);
  const name = element('input');
  name.type = 'text';
  name.maxLength = 12;
  name.value = data.playerName;
  name.placeholder = 'PLAYER';
  name.setAttribute('autocomplete', 'nickname');
  name.setAttribute('aria-label', STRINGS.playerName);
  name.addEventListener('input', () => onIntent({ kind: 'rename', name: name.value }));
  label.append(name);

  const actions = element('div', 'result-actions');
  const retryButton = action(STRINGS.retry, () => onIntent({ kind: 'restart' }), 'primary');
  actions.append(retryButton);
  const subActions = element('div', 'result-sub-actions');
  for (const [text, intent] of [
    [STRINGS.seeRanking, 'openRanking'],
    [STRINGS.history, 'openHistory'],
    [STRINGS.copyResult, 'copyResult'],
    [STRINGS.backToTitle, 'backToTitle'],
  ] as const) {
    subActions.append(action(text, () => onIntent({ kind: intent }), 'nav-link-btn'));
  }
  actions.append(subActions);

  card.append(hero, tier, stats, label, actions);

  function update(next: OverlayData): void {
    if (!next.result) return;
    const { record, isBest, rank: position } = next.result;
    score.textContent = record.score.toLocaleString('ja-JP');

    // プレイしたモードのラベルを結果メタ行に表示する
    const mode = normalizeGameMode(record.mode);
    const dailyBanner = mode === 'daily' ? (getDailyResult?.() ?? null) : null;
    if (mode === 'daily' && dailyBanner) {
      const kind = dailyBanner.runMode === 'practice' ? STRINGS.dailyPractice : STRINGS.dailyOfficial;
      modePill.textContent = `${MODE_SPECS.daily.label} ${kind}`;
      modePill.dataset.mode = dailyBanner.runMode === 'practice' ? 'daily-practice' : 'daily';
      dailyNote.textContent = dailyBanner.message;
      dailyNote.dataset.tone = dailyBanner.tone;
      dailyNote.hidden = dailyBanner.message === '';
      retryButton.textContent = STRINGS.dailyRetryPractice;
    } else {
      modePill.textContent = MODE_SPECS[mode].label;
      modePill.dataset.mode = mode;
      dailyNote.textContent = '';
      dailyNote.hidden = true;
      retryButton.textContent = STRINGS.retry;
    }

    const g = next.result.goal;
    const delta = g ? g.bestDelta : null;
    best.textContent = STRINGS.bestUpdated;
    best.hidden = !isBest;
    rank.textContent = position === null ? '' : rankLabel(position);
    rank.hidden = position === null;
    gap.textContent = delta !== null ? bestGapLabel(delta) : '';
    gap.hidden = gap.textContent === '';

    const previousBest = g?.previousBest ?? null;
    if (previousBest !== null && previousBest > 0) {
      meter.hidden = false;
      const ratio = Math.min(1, Math.max(0, record.score / previousBest));
      const exceeded = isBest || record.score > previousBest;
      const litCount = exceeded ? METER_DOTS : Math.round(ratio * METER_DOTS);
      meter.dataset.exceeded = exceeded ? 'true' : 'false';
      meterDots.forEach((dot, i) => {
        dot.dataset.lit = i < litCount ? 'true' : 'false';
      });
    } else {
      meter.hidden = true;
      meter.dataset.exceeded = 'false';
    }

    paintBodyIcon(body, record.bestTier as Tier);
    tierName.textContent = TIER_NAMES[record.bestTier] ?? '';
    tierDots.forEach((dot, i) => {
      const reached = i <= record.bestTier;
      dot.dataset.reached = reached ? 'true' : 'false';
      dot.dataset.current = i === record.bestTier ? 'true' : 'false';
      dot.style.backgroundColor = reached ? `var(--tier-${i}, ${STELLAR[i]})` : '';
    });
    goal.textContent = g ? nextGoalLabel(g.next, (t) => TIER_NAMES[t] ?? '') : '';
    goal.hidden = goal.textContent === '';

    const values = [String(record.maxChain), durationLabel(record.seconds), String(record.launches), String(record.merges)];
    Array.from(fields.values()).forEach((field, i) => {
      field.textContent = values[i]!;
    });
  }

  update(data);
  return update;
}
