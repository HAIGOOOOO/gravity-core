import './styles/tokens.css';
import './meta/codex-view.css';
import './styles/codex-page.css';
import { createCodexStore, mountCodex } from './meta';
import { STRINGS } from './ui/strings';

// 図鑑の部品（担当 B）を本体のページとして開く。開いた時に「見た」と記録する
document.title = `${STRINGS.codex} | ${STRINGS.title}`;

const root = document.getElementById('codex-root')!;
const back = document.createElement('a');
back.href = './';
back.className = 'codex-back';
back.textContent = STRINGS.backToTitle;
root.append(back);
const store = createCodexStore((() => { try { return window.localStorage; } catch { return null; } })());
const view = mountCodex(root, store);
store.markAllSeen(Date.now());
window.addEventListener('pageshow', (event) => { if (event.persisted) view.refresh(); });
