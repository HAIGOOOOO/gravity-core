import './styles/tokens.css';
import './meta/codex-view.css';
import './styles/codex-page.css';
import { createCodexStore, mountCodexWithReplays } from './meta';
import { createRunStore } from './storage';
import { STRINGS } from './ui/strings';

document.title = `${STRINGS.codex} | ${STRINGS.title}`;

const root = document.getElementById('codex-root')!;
const header = document.createElement('header');
header.className = 'codex-header';
const logo = document.createElement('span');
logo.className = 'codex-logo';
logo.textContent = STRINGS.title;
const back = document.createElement('a');
back.href = './';
back.className = 'codex-back';
back.textContent = STRINGS.backToTitle;
header.append(logo, back);
root.append(header);

const store = createCodexStore((() => { try { return window.localStorage; } catch { return null; } })());
const view = mountCodexWithReplays(root, { store, runs: createRunStore() });
store.markAllSeen(Date.now());
window.addEventListener('pageshow', (event) => { if (event.persisted) void view.refresh(); });
