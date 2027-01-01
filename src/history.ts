import './styles/tokens.css';
import './styles/history-page.css';
import { createBoothIdleGuard, isBoothMode, withBoothParam } from './app/booth-idle';
import { mountHistory } from './meta/history';
import { createRunStore, createSaveStore } from './storage';
import { STRINGS } from './ui/strings';
import { readHistoryReturn } from './meta/history-navigation';

const boothMode = isBoothMode(location.search);
document.title = `${STRINGS.history} | ${STRINGS.title}`;

const root = document.getElementById('history-root')!;
const header = document.createElement('header');
header.className = 'history-header';
const logo = document.createElement('span');
logo.className = 'history-logo';
logo.textContent = STRINGS.title;
const back = document.createElement('a');
back.href = withBoothParam('./', boothMode);
back.className = 'history-back';
back.textContent = STRINGS.backToTitle;
header.append(logo, back);
root.append(header);

const store = createRunStore();
const returnContext = readHistoryReturn(location.search);
const handle = mountHistory(root, {
  store,
  initialRecordId: returnContext?.recordId,
  initialExpanded: returnContext?.expanded,
  text: { close: STRINGS.backToTitle },
  bestScore: createSaveStore().load().bestScore,
  onReplay(id, context) {
    const code = store.share(id);
    const entry = store.get(id), replay = store.replay(id);
    if (!code || !entry || !replay) throw new Error('replay unavailable');
    const parameters = new URLSearchParams({
      code, from: 'history', record: id, autoplay: '1', score: String(entry.detail.score),
      initial: replay.initialHash, final: replay.finalHash, playedAt: entry.detail.playedAt,
    });
    if (context?.expanded) parameters.set('details', '1');
    if (entry.sample) parameters.set('sample', '1');
    const returnUrl = new URL(location.href);
    returnUrl.searchParams.set('record', id);
    if (context?.expanded) returnUrl.searchParams.set('details', '1');
    else returnUrl.searchParams.delete('details');
    history.replaceState(null, '', returnUrl);
    location.href = `./dev/replay.html#${parameters}`;
  },
  onClose() { location.href = withBoothParam('./', boothMode); },
});
window.addEventListener('pageshow', (event) => { if (event.persisted) void handle.refresh(); });

createBoothIdleGuard({
  enabled: boothMode,
  shouldReset: () => true,
  onIdle: () => {
    location.href = withBoothParam('./', true);
  },
});
