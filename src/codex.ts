import './styles/tokens.css';
import './meta/codex-view.css';
import './styles/codex-page.css';
import { createCodexStore, mountCodexWithReplays } from './meta';
import { createRunStore } from './storage';
import { STRINGS } from './ui/strings';

// 図鑑の部品（担当 B）を本体のページとして開く。開いた時に「見た」と記録する。
// 2周目: 発見と同じ記録 ID のプレイが残っていれば「初めて出会った場面を開く」から再生へ飛べる
document.title = `${STRINGS.codex} | ${STRINGS.title}`;

const root = document.getElementById('codex-root')!;
const back = document.createElement('a');
back.href = './';
back.className = 'codex-back';
back.textContent = STRINGS.backToTitle;
root.append(back);
const store = createCodexStore((() => { try { return window.localStorage; } catch { return null; } })());
const view = mountCodexWithReplays(root, { store, runs: createRunStore() });
store.markAllSeen(Date.now());
window.addEventListener('pageshow', (event) => { if (event.persisted) void view.refresh(); });
