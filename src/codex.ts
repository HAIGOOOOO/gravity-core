// 図鑑ページのエントリポイント。
// 「天体図鑑」「観測ミッション」「宇宙の読み物」を点線アンダーラインタブで切り替える。
// 観測ミッション（14件）と宇宙の読み物（6冊）の数は混ぜずに別々に表示する。

import './styles/tokens.css';
import './meta/codex-view.css';
import './meta/missions-view.css';
import './meta/unlocks-view.css';
import './styles/codex-page.css';
import { createBoothIdleGuard, isBoothMode, withBoothParam } from './app/booth-idle';
import { createCodexStore, mountCodexWithReplays } from './meta';
import { createMissionStore } from './meta/missions';
import { mountMissionsView } from './meta/missions-view';
import { mountReadingsPanel } from './meta/readings-panel';
import { createUnlockStore } from './meta/unlocks-store';
import { createRunStore } from './storage';
import { STRINGS } from './ui/strings';

type TabKey = 'codex' | 'missions' | 'readings';

const TAB_LABELS = {
  tablist: '図鑑・ミッション・読み物の切り替え',
  codex: STRINGS.codexTabBodies,
  missions: STRINGS.codexTabMissions,
  readings: STRINGS.codexTabReadings,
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
  if (window.location.hash === '#missions') return 'missions';
  if (window.location.hash === '#readings') return 'readings';
  return 'codex';
}

const boothMode = isBoothMode(location.search);
document.title = `${STRINGS.codex} | ${STRINGS.title}`;

const root = document.getElementById('codex-root')!;

// ヘッダー
const header = document.createElement('header');
header.className = 'codex-header';
const logo = document.createElement('span');
logo.className = 'codex-logo';
logo.textContent = STRINGS.title;
const back = document.createElement('a');
back.href = withBoothParam('./', boothMode);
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

const readingsTab = document.createElement('button');
readingsTab.type = 'button';
readingsTab.className = 'codex-tab';
readingsTab.id = 'tab-readings';
readingsTab.setAttribute('role', 'tab');
readingsTab.setAttribute('aria-controls', 'panel-readings');
const readingsLabel = document.createElement('span');
readingsLabel.textContent = TAB_LABELS.readings;
const readingsBadge = document.createElement('span');
readingsBadge.className = 'codex-tab-badge';
readingsTab.append(readingsLabel, readingsBadge);

const indicator = document.createElement('span');
indicator.className = 'codex-tab-indicator';
indicator.setAttribute('aria-hidden', 'true');

tabBar.append(codexTab, missionsTab, readingsTab, indicator);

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

const readingsPanel = document.createElement('div');
readingsPanel.className = 'codex-panel';
readingsPanel.id = 'panel-readings';
readingsPanel.setAttribute('role', 'tabpanel');
readingsPanel.setAttribute('aria-labelledby', readingsTab.id);

root.append(header, tabBar, codexPanel, missionsPanel, readingsPanel);

// ストアとビューの初期化
const storage = readStorage();
const codexStore = createCodexStore(storage);
const missionStore = createMissionStore(storage);
const unlockStore = createUnlockStore();

const codexView = mountCodexWithReplays(codexPanel, { store: codexStore, runs: createRunStore() });
const missionsView = mountMissionsView(missionsPanel, missionStore);
const readingsView = mountReadingsPanel(readingsPanel, codexStore, unlockStore);
codexStore.markAllSeen(Date.now());

function updateMissionsBadge(): void {
  const snapshot = missionStore.list();
  missionsBadge.textContent = `${pad2(snapshot.completedCount)}/${pad2(snapshot.totalCount)}`;
  syncIndicator();
}

function updateReadingsBadge(): void {
  const { unlocked, total } = readingsView.count();
  readingsBadge.textContent = `${unlocked}/${total}`;
  syncIndicator();
}

let activeTab: TabKey = initialTabFromHash();

const tabs: readonly Readonly<{ key: TabKey; button: HTMLButtonElement; panel: HTMLElement; hash: string }>[] = [
  { key: 'codex', button: codexTab, panel: codexPanel, hash: '' },
  { key: 'missions', button: missionsTab, panel: missionsPanel, hash: '#missions' },
  { key: 'readings', button: readingsTab, panel: readingsPanel, hash: '#readings' },
];

function syncIndicator(): void {
  const current = tabs.find(item => item.key === activeTab) ?? tabs[0]!;
  const left = current.button.offsetLeft;
  const width = current.button.offsetWidth;
  if (width > 0) {
    indicator.style.transform = `translateX(${left}px)`;
    indicator.style.width = `${width}px`;
    indicator.dataset.ready = 'true';
  }
}

function selectTab(next: TabKey, options: { updateHash?: boolean; focus?: boolean } = {}): void {
  activeTab = next;
  const current = tabs.find(item => item.key === next) ?? tabs[0]!;

  for (const tab of tabs) {
    const selected = tab.key === next;
    tab.button.setAttribute('aria-selected', String(selected));
    tab.button.tabIndex = selected ? 0 : -1;
    tab.panel.hidden = !selected;
  }

  if (next === 'missions') {
    missionsView.refresh();
    updateMissionsBadge();
  } else if (next === 'readings') {
    void readingsView.refresh().then(updateReadingsBadge);
  }

  if (options.updateHash) {
    const nextUrl = `${window.location.pathname}${window.location.search}${current.hash}`;
    try {
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // history 操作が制限される環境では無視する
    }
  }

  if (options.focus) {
    current.button.focus();
  }

  requestAnimationFrame(syncIndicator);
}

for (const tab of tabs) {
  tab.button.addEventListener('click', () => selectTab(tab.key, { updateHash: true }));
}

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

window.addEventListener('storage', (event) => {
  if (event.key === null || event.key === unlockStore.key) {
    void readingsView.refresh().then(updateReadingsBadge);
  }
});

window.addEventListener('resize', syncIndicator);
document.fonts?.ready.then(syncIndicator).catch(() => undefined);

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    void codexView.refresh();
    missionsView.refresh();
    updateMissionsBadge();
    void readingsView.refresh().then(updateReadingsBadge);
    syncIndicator();
  }
});

createBoothIdleGuard({
  enabled: boothMode,
  shouldReset: () => true,
  onIdle: () => {
    location.href = withBoothParam('./', true);
  },
});

updateMissionsBadge();
updateReadingsBadge();
selectTab(activeTab);
