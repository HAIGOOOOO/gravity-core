// 宇宙の読み物ビューの保存状態メッセージと共通マウント（図鑑タブ・単体ページ共通）。

import type { CodexStore } from './codex';
import { evaluateUnlocks } from './unlocks';
import { createUnlockStore, type UnlockSaveStatus } from './unlocks-store';
import { mountUnlocks } from './unlocks-view';

export const UNLOCK_SAVE_MESSAGES: Readonly<Record<UnlockSaveStatus, string>> = {
  saved: '',
  read: '読み物の投数保存を読めません。この画面の間だけ表示します。',
  write: '読み物の投数を保存できません。環境をご確認のうえ再読み込みしてください。',
  locked: 'タブ間の同期を利用できません。画面内のみで計算しています。',
  invalid: '読み取れない保存データを保護しています。元の保存は上書きしません。',
  future: '新しい版の保存データを保護しています。元の保存は上書きしません。',
  reset: '別タブで初期化されました。再読み込みして最新の状態にしてください。',
};

export type ReadingsPanelHandle = Readonly<{
  refresh(): Promise<void>;
  count(): { unlocked: number; total: number };
  dispose(): void;
}>;

export function mountReadingsPanel(
  container: HTMLElement,
  codexStore: CodexStore,
  unlockStore = createUnlockStore(),
): ReadingsPanelHandle {
  const notice = document.createElement('p');
  notice.className = 'readings-save-notice';
  notice.setAttribute('role', 'status');
  notice.hidden = true;

  const host = document.createElement('div');
  container.append(notice, host);

  const view = mountUnlocks(host, () => unlockStore.context(codexStore));

  function syncNotice(): void {
    const status = unlockStore.status();
    const text = UNLOCK_SAVE_MESSAGES[status];
    notice.textContent = text;
    notice.hidden = text === '';
    notice.dataset.status = status;
  }

  function count(): { unlocked: number; total: number } {
    const summary = evaluateUnlocks(unlockStore.context(codexStore));
    return { unlocked: summary.unlockedCount, total: summary.total };
  }

  async function refresh(): Promise<void> {
    await unlockStore.refresh();
    view.refresh();
    syncNotice();
  }

  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === unlockStore.key) {
      void refresh();
    }
  };
  window.addEventListener('storage', onStorage);

  syncNotice();

  return {
    refresh,
    count,
    dispose() {
      window.removeEventListener('storage', onStorage);
      view.destroy();
      notice.remove();
      host.remove();
    },
  };
}
