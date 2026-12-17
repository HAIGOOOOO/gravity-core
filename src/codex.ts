// 図鑑ページのエントリポイント。
// 「天体図鑑」と「観測ミッション・実績」を点線アンダーラインタブで切り替える。

import './styles/tokens.css';
import './meta/codex-view.css';
import './meta/missions-view.css';
import './styles/codex-page.css';
import { createCodexStore, mountCodexWithReplays } from './meta';
import { createMissionStore } from './meta/missions';
import { mountMissionsView } from './meta/missions-view';
import { createRunStore } from './storage';
import { STRINGS } from './ui/strings';

type TabKey = 'codex' | 'missions';

const TAB_LABELS = {
  tablist: '図鑑とミッションの切り替え',
  codex: '天体図鑑',
  missions: '観測ミッション・実績',
} as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function readStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function initialTabFromHash(): TabKey {
  return window.location.hash === '#missions' ? 'missions' : 'codex';
}

document.title = `${STRINGS.codex} | ${STRINGS.title}`;

const root = document.getElementById('codex-root')!;

// ヘッダー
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

// 点線アンダーラインタブバー（DESIGN.md §6）
const tabBar = document.createElement('nav');
tabBar.className = 'codex-tabs';
tabBar.setAttribute('role', 'tablist');
tabBar.setAttribute('aria-label', TAB_LABELS.tablist);

const codexTab = document.createElement('button');
codexTab.type = 'button';
codexTab.className = 'codex-tab';
codexTab.id = 'tab-codex';
codexTab.setAttribute('role', 'tab');
codexTab.setAttribute('aria-controls', 'panel-codex');
codexTab.textContent = TAB_LABELS.codex;

const missionsTab = document.createElement('button');
missionsTab.type = 'button';
missionsTab.className = 'codex-tab';
missionsTab.id = 'tab-missions';
missionsTab.setAttribute('role', 'tab');
missionsTab.setAttribute('aria-controls', 'panel-missions');
const missionsLabel = document.createElement('span');
missionsLabel.textContent = TAB_LABELS.missions;
const missionsBadge = document.createElement('span');
missionsBadge.className = 'codex-tab-badge';
missionsTab.append(missionsLabel, missionsBadge);

const indicator = document.createElement('span');
indicator.className = 'codex-tab-indicator';
indicator.setAttribute('aria-hidden', 'true');

tabBar.append(codexTab, missionsTab, indicator);

// タブパネル
const codexPanel = document.createElement('div');
codexPanel.className = 'codex-panel';
codexPanel.id = 'panel-codex';
codexPanel.setAttribute('role', 'tabpanel');
codexPanel.setAttribute('aria-labelledby', codexTab.id);

const missionsPanel = document.createElement('div');
missionsPanel.className = 'codex-panel';
missionsPanel.id = 'panel-missions';
missionsPanel.setAttribute('role', 'tabpanel');
missionsPanel.setAttribute('aria-labelledby', missionsTab.id);

root.append(header, tabBar, codexPanel, missionsPanel);

// ストアとビューの初期化
const storage = readStorage();
const codexStore = createCodexStore(storage);
const missionStore = createMissionStore(storage);

const codexView = mountCodexWithReplays(codexPanel, { store: codexStore, runs: createRunStore() });
const missionsView = mountMissionsView(missionsPanel, missionStore);
codexStore.markAllSeen(Date.now());

function updateMissionsBadge(): void {
  const snapshot = missionStore.list();
  missionsBadge.textContent = `${pad2(snapshot.completedCount)}/${pad2(snapshot.totalCount)}`;
}

let activeTab: TabKey = initialTabFromHash();

function syncIndicator(): void {
  const target = activeTab === 'missions' ? missionsTab : codexTab;
  const left = target.offsetLeft;
  const width = target.offsetWidth;
  if (width > 0) {
    indicator.style.transform = `translateX(${left}px)`;
    indicator.style.width = `${width}px`;
    indicator.dataset.ready = 'true';
  }
}

function selectTab(next: TabKey, options: { updateHash?: boolean; focus?: boolean } = {}): void {
  activeTab = next;
  const isCodex = next === 'codex';

  codexTab.setAttribute('aria-selected', String(isCodex));
  codexTab.tabIndex = isCodex ? 0 : -1;
  missionsTab.setAttribute('aria-selected', String(!isCodex));
  missionsTab.tabIndex = isCodex ? -1 : 0;

  codexPanel.hidden = !isCodex;
  missionsPanel.hidden = isCodex;

  if (!isCodex) {
    missionsView.refresh();
    updateMissionsBadge();
  }

  if (options.updateHash) {
    const nextUrl = isCodex
      ? `${window.location.pathname}${window.location.search}`
      : `${window.location.pathname}${window.location.search}#missions`;
    try {
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // history 操作が制限される環境では無視する
    }
  }

  if (options.focus) {
    (isCodex ? codexTab : missionsTab).focus();
  }

  requestAnimationFrame(syncIndicator);
}

const tabs: readonly Readonly<{ key: TabKey; button: HTMLButtonElement }>[] = [
  { key: 'codex', button: codexTab },
  { key: 'missions', button: missionsTab },
];

codexTab.addEventListener('click', () => selectTab('codex', { updateHash: true }));
missionsTab.addEventListener('click', () => selectTab('missions', { updateHash: true }));

tabBar.addEventListener('keydown', (event: KeyboardEvent) => {
  const currentIndex = tabs.findIndex(item => item.key === activeTab);
  if (currentIndex < 0) return;

  let nextIndex: number | null = null;
  if (event.key === 'ArrowRight') {
    nextIndex = (currentIndex + 1) % tabs.length;
  } else if (event.key === 'ArrowLeft') {
    nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  } else if (event.key === 'Home') {
    nextIndex = 0;
  } else if (event.key === 'End') {
    nextIndex = tabs.length - 1;
  }

  if (nextIndex !== null) {
    event.preventDefault();
    const target = tabs[nextIndex];
    if (target) {
      selectTab(target.key, { updateHash: true, focus: true });
    }
  }
});

window.addEventListener('hashchange', () => {
  const next = initialTabFromHash();
  if (next !== activeTab) {
    selectTab(next);
  }
});

window.addEventListener('resize', syncIndicator);

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    void codexView.refresh();
    missionsView.refresh();
    updateMissionsBadge();
    syncIndicator();
  }
});

updateMissionsBadge();
selectTab(activeTab);
