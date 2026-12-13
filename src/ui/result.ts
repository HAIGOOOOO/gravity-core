import type { OverlayData, UiIntent } from '../contracts/app';
import type { Tier } from '../contracts/game';
import { TIER_NAMES } from '../game/constants';
import { bodyIcon, paintBodyIcon } from './body-icon';
import { element, action } from './dom';
import { STRINGS, bestGapLabel, nextGoalLabel, rankLabel } from './strings';
import { durationLabel } from './format';

export function appendResult(card: HTMLElement, data: OverlayData, onIntent: (intent: UiIntent) => void): (next: OverlayData) => void {
  const score = element('strong', 'result-score');
  const best = element('p', 'result-best', STRINGS.bestUpdated);
  const rank = element('p', 'result-rank'); rank.setAttribute('aria-live', 'polite');
  // 「もう一回」の材料（2026-12-05 見直し係）。見た目は既存の result-rank に合わせ、CSS は足さない
  const gap = element('p', 'result-rank');
  const goal = element('p', 'result-rank');
  const body = bodyIcon(0);
  const tierName = element('span');
  const tier = element('div', 'result-tier'); tier.append(body, tierName);
  const stats = element('dl', 'result-stats');
  const fields = new Map<string, HTMLElement>();
  for (const label of [STRINGS.maxChain, STRINGS.playTime, STRINGS.launches, STRINGS.merges]) {
    const value = element('dd'); fields.set(label, value);
    const group = element('div'); group.append(element('dt', '', label), value); stats.append(group);
  }
  const label = element('label', 'name-field', STRINGS.playerName);
  const name = element('input'); name.type = 'text'; name.maxLength = 12; name.value = data.playerName; name.setAttribute('autocomplete', 'nickname');
  name.setAttribute('aria-label', STRINGS.playerName);
  name.addEventListener('input', () => onIntent({ kind: 'rename', name: name.value }));
  label.append(name, element('small', '', STRINGS.nameHelp));
  const buttons = element('div', 'overlay-actions');
  for (const [text, intent] of [[STRINGS.retry, 'restart'], [STRINGS.seeRanking, 'openRanking'], [STRINGS.history, 'openHistory'], [STRINGS.copyResult, 'copyResult'], [STRINGS.backToTitle, 'backToTitle']] as const) {
    buttons.append(action(text, () => onIntent({ kind: intent }), intent === 'restart' ? 'primary' : ''));
  }
  card.append(score, best, rank, gap, goal, tier, stats, element('p', 'result-reason', STRINGS.resultReason), label, buttons);
  function update(next: OverlayData): void {
    if (!next.result) return;
    const { record, isBest, rank: position } = next.result;
    score.textContent = record.score.toLocaleString('ja-JP');
    const g = next.result.goal;
    const delta = g ? g.bestDelta : null;
    // 更新した時は強調の行に越えた分を入れ、「更新」の行を 2 つ並べない
    const raised = isBest && delta !== null && delta > 0;
    best.textContent = raised ? bestGapLabel(delta) : STRINGS.bestUpdated;
    best.hidden = !isBest;
    rank.textContent = position === null ? '' : rankLabel(position);
    rank.hidden = position === null;
    gap.textContent = delta !== null && !raised ? bestGapLabel(delta) : '';
    gap.hidden = gap.textContent === '';
    goal.textContent = g ? nextGoalLabel(g.next, (t) => TIER_NAMES[t] ?? '') : '';
    goal.hidden = goal.textContent === '';
    paintBodyIcon(body, record.bestTier as Tier);
    tierName.textContent = `${STRINGS.bestTier} · ${TIER_NAMES[record.bestTier]}`;
    const values = [String(record.maxChain), durationLabel(record.seconds), String(record.launches), String(record.merges)];
    Array.from(fields.values()).forEach((field, i) => { field.textContent = values[i]!; });
  }
  update(data);
  return update;
}
