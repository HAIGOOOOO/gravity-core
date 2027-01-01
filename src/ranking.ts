import './styles/tokens.css';
import './styles/ranking.css';
import { createBoothIdleGuard, isBoothMode, withBoothParam } from './app/booth-idle';
import { createRankingStore, createSaveStore } from './storage';
import { renderRanking } from './ui/ranking-view';
import { STRINGS } from './ui/strings';

const boothMode = isBoothMode(location.search);
document.title = `${STRINGS.ranking} | ${STRINGS.title}`;

const save = createSaveStore();
void renderRanking(
  document.getElementById('ranking-root')!,
  createRankingStore(save),
  save.load().lastRecordId,
  new URLSearchParams(location.search).get('from') === 'result',
  { backHref: withBoothParam('./', boothMode) },
);

createBoothIdleGuard({
  enabled: boothMode,
  shouldReset: () => true,
  onIdle: () => {
    location.href = withBoothParam('./', true);
  },
});
