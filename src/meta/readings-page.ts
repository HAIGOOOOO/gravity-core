// 「宇宙の読み物」単体ページのエントリポイント（readings.html）。

import '../styles/tokens.css';
import './unlocks-view.css';
import '../styles/codex-page.css';
import { createBoothIdleGuard, isBoothMode, withBoothParam } from '../app/booth-idle';
import { createCodexStore } from './codex';
import { mountReadingsPanel } from './readings-panel';
import { STRINGS } from '../ui/strings';

function readStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const boothMode = isBoothMode(location.search);
document.title = `${STRINGS.codexTabReadings} | ${STRINGS.title}`;

const root = document.getElementById('readings-root')!;

const header = document.createElement('header');
header.className = 'codex-header';
const logo = document.createElement('span');
logo.className = 'codex-logo';
logo.textContent = STRINGS.title;
const actions = document.createElement('div');
actions.className = 'codex-header-actions';
const toCodex = document.createElement('a');
toCodex.href = withBoothParam('./codex.html', boothMode);
toCodex.className = 'codex-back';
toCodex.textContent = STRINGS.codex;
const back = document.createElement('a');
back.href = withBoothParam('./', boothMode);
back.className = 'codex-back';
back.textContent = STRINGS.backToTitle;
actions.append(toCodex, back);
header.append(logo, actions);

const body = document.createElement('div');
body.className = 'codex-panel';
root.append(header, body);

const codexStore = createCodexStore(readStorage());
const panel = mountReadingsPanel(body, codexStore);

window.addEventListener('pageshow', (event) => {
  if (event.persisted) void panel.refresh();
});

createBoothIdleGuard({
  enabled: boothMode,
  shouldReset: () => true,
  onIdle: () => {
    location.href = withBoothParam('./', true);
  },
});
