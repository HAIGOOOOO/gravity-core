import type { RunStore } from '../storage';
import type { CodexStore } from './codex';
import { mountCodex } from './codex-view';
import { CODEX_REPLAY_TEXT, codexReplayState, type CodexSavedReplay } from './codex-replay';

const READ_WAIT_MS = 5000;
/** 本体と見本から同じ部品を使い、保存のIDでだけ初発見の記録を結ぶ。 */
export function mountCodexWithReplays(root: HTMLElement, options: {
  store: CodexStore; runs: RunStore; demo?: boolean; replayPath?: string;
}) {
  let loaded = false, failed = false, disposed = false, generation = 0, focused = false;
  const cache = new Map<string, CodexSavedReplay>();
  const view = mountCodex(root, options.store, {
    replayFor(discovery) {
      if (!discovery.recordId) return { kind: 'notice', text: CODEX_REPLAY_TEXT.noId };
      if (failed) return { kind: 'notice', text: CODEX_REPLAY_TEXT.unreadable };
      if (!loaded) return { kind: 'notice', text: CODEX_REPLAY_TEXT.loading };
      try {
        let saved = cache.get(discovery.recordId);
        if (!saved) {
          saved = { entry: options.runs.get(discovery.recordId), replay: options.runs.replay(discovery.recordId), code: options.runs.share(discovery.recordId) };
          cache.set(discovery.recordId, saved);
        }
        return codexReplayState(discovery, saved, options.runs.status(), options);
      } catch {
        return { kind: 'notice', text: CODEX_REPLAY_TEXT.unreadable };
      }
    },
  });
  async function refresh(): Promise<void> {
    const current = ++generation;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([options.runs.ready(), new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('read timeout')), READ_WAIT_MS);
      })]);
      if (disposed || current !== generation) return;
      failed = false; loaded = true;
    } catch {
      if (disposed || current !== generation) return;
      failed = true; loaded = true;
    } finally { clearTimeout(timer); }
    cache.clear(); view.refresh();
    if (!focused) {
      const id = new URLSearchParams(location.search).get('entry');
      if (id && options.store.isFound(id) && document.activeElement === document.body) view.focus(id);
      focused = true;
    }
  }
  const ready = refresh();
  return { ready, refresh, destroy() { disposed = true; generation++; view.destroy(); } };
}
