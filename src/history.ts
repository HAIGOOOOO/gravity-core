import './styles/tokens.css';
import './styles/history-page.css';
import { mountHistory } from './meta/history';
import { createRunStore, createSaveStore } from './storage';
import { STRINGS } from './ui/strings';

// 履歴の部品（担当 B）を本体のページとして開く。再生は担当 B の再生ページへ共有コードで渡す
document.title = `${STRINGS.history} | ${STRINGS.title}`;

const store = createRunStore();
const handle = mountHistory(document.getElementById('history-root')!, {
  store,
  bestScore: createSaveStore().load().bestScore,
  onReplay(id) {
    const code = store.share(id);
    const entry = store.get(id), replay = store.replay(id);
    if (!code || !entry || !replay) throw new Error('replay unavailable');
    const parameters = new URLSearchParams({ code, from: 'history', score: String(entry.detail.score),
      initial: replay.initialHash, final: replay.finalHash, playedAt: entry.detail.playedAt });
    if (entry.sample) parameters.set('sample', '1');
    location.href = `./dev/replay.html#${parameters}`;
  },
  onClose() { location.href = './'; },
});
window.addEventListener('pageshow', (event) => { if (event.persisted) void handle.refresh(); });
