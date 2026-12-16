import './history.css';
import { rulesVersion } from '../replay/record';
import { bestRunsByRules, runRulesVersion, type RunStore } from '../storage';
import { compareRunOrder } from '../storage/run-order';
import { DEFAULT_HISTORY_TEXT, type HistoryText } from './history-text';
import { historyElement as element, historyRow } from './history-row';

export type { HistoryText } from './history-text';
export type HistoryOptions = Readonly<{
  store: RunStore;
  onReplay(id: string, context?: Readonly<{ expanded: boolean }>): void | Promise<void>;
  onClose(): void;
  /** 旧接続の互換用。版の無い全期間最高は、同じルールの最高判定に使わない。 */
  bestScore?: number;
  text?: Partial<HistoryText>;
  /** 再生から戻った時、残っている同じIDのページと詳細を開く。 */
  initialRecordId?: string;
  initialExpanded?: boolean;
}>;
export type HistoryHandle = Readonly<{ ready: Promise<void>; refresh(): Promise<void>; dispose(): void }>;
const PAGE_SIZE = 20, READ_WAIT_MS = 5000;
let instance = 0;

/** 自分のsectionだけを追加/削除する。再生と画面を閉じる処理は進行役へ返す。 */
export function mountHistory(root: HTMLElement, options: HistoryOptions): HistoryHandle {
  const t = { ...DEFAULT_HISTORY_TEXT, ...options.text }, prefix = `gc-history-${++instance}`;
  const section = element('section', '', 'gc-history');
  const header = element('header', '', 'gc-history-header');
  const heading = element('h2', t.title); heading.id = `${prefix}-title`; heading.tabIndex = -1;
  section.setAttribute('aria-labelledby', heading.id);
  const refreshButton = element('button', t.refresh, 'gc-history-refresh');
  const closeButton = element('button', t.close, 'gc-history-close');
  refreshButton.type = closeButton.type = 'button'; header.append(heading, refreshButton, closeButton);
  const status = element('p', '', 'gc-history-status'); status.setAttribute('role', 'status');
  const playStatus = element('p', '', 'gc-history-status gc-history-play-status'); playStatus.setAttribute('role', 'status'); playStatus.hidden = true;
  const retry = element('button', t.retry, 'gc-history-retry'); retry.type = 'button'; retry.hidden = true;
  const list = element('div', '', 'gc-history-list');
  const pages = element('nav', '', 'gc-history-pages'); pages.setAttribute('aria-label', t.title);
  const previous = element('button', t.previous), next = element('button', t.next), pageLabel = element('span', '', 'gc-history-page-label');
  previous.type = next.type = 'button'; pages.append(previous, pageLabel, next); pages.hidden = true;
  section.append(header, status, playStatus, retry, list, pages); root.append(section);
  let disposed = false, generation = 0, page = 0, replaying = false;
  let cancelRead: (() => void) | null = null;
  const date = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric' });
  const time = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', hour12: false });
  const expanded = new Set<string>(options.initialRecordId && options.initialExpanded ? [options.initialRecordId] : []);
  let returnRecord = options.initialRecordId ?? null;
  function dispose(): void {
    if (disposed) return;
    disposed = true; generation++; cancelRead?.(); cancelRead = null; section.remove();
  }
  function close(): void { if (!disposed) { dispose(); options.onClose(); } }
  closeButton.addEventListener('click', close);
  section.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); close(); } });
  function enableReplay(on: boolean): void {
    section.querySelectorAll<HTMLButtonElement>('.gc-history-replay').forEach(button => { button.disabled = !on; });
  }
  function replay(id: string): void {
    if (disposed || replaying) return;
    const started = generation;
    let failedCurrent = false;
    replaying = true; enableReplay(false);
    playStatus.textContent = t.replayLoading; playStatus.hidden = false;
    const failed = () => { if (!disposed && generation === started) { failedCurrent = true; playStatus.textContent = t.replayError; } };
    const done = () => { replaying = false; if (!disposed) { enableReplay(true); if (!failedCurrent) playStatus.hidden = true; } };
    // ユーザー操作の直後に呼ぶ。別タブを開く進行役の権限をmicrotaskで失わせない。
    try { void Promise.resolve(options.onReplay(id, { expanded: expanded.has(id) })).catch(failed).finally(done); }
    catch { failed(); done(); }
  }
  async function refresh(moveFocus = false): Promise<void> {
    if (disposed) return;
    const current = ++generation;
    const initiator = document.activeElement instanceof HTMLElement && section.contains(document.activeElement) ? document.activeElement : null;
    cancelRead?.();
    let waitTimer: number | undefined;
    if (!replaying) playStatus.hidden = true;
    list.setAttribute('aria-busy', 'true'); status.textContent = t.loading; retry.hidden = true;
    refreshButton.disabled = previous.disabled = next.disabled = true;
    try {
      // storeの期限が未整備でも閉じる操作を止めず、古い完了で画面を書き換えない。
      await new Promise<void>((resolve, reject) => {
        cancelRead = () => reject(new Error('history read cancelled'));
        waitTimer = window.setTimeout(() => reject(new Error('history read timeout')), READ_WAIT_MS);
        void options.store.ready().then(resolve, reject);
      });
      if (disposed || current !== generation) return;
      window.clearTimeout(waitTimer);
      const active = document.activeElement;
      const activeRow = active instanceof HTMLElement ? active.closest<HTMLElement>('.gc-history-row') : null;
      const focusId = activeRow && list.contains(activeRow) ? activeRow.dataset.id : null;
      const focusKind = active instanceof HTMLElement && active.classList.contains('gc-history-expand') ? '.gc-history-expand'
        : active instanceof HTMLElement && active.classList.contains('gc-history-replay') ? '.gc-history-replay' : '';
      let state = options.store.status();
      const archive = state === 'future' ? null : options.store.load();
      state = options.store.status();
      if (state === 'future') {
        list.replaceChildren(); status.textContent = t.future; pages.hidden = true;
        if (focusId) heading.focus({ preventScroll: true });
        return;
      }
      const entries = [...(archive?.runs ?? [])].sort((a, b) => compareRunOrder(b, a));
      const returnId = returnRecord, returnIndex = returnId ? entries.findIndex(entry => entry.id === returnId) : -1;
      if (returnIndex >= 0) page = Math.floor(returnIndex / PAGE_SIZE);
      returnRecord = null;
      const currentRules = rulesVersion(), best = bestRunsByRules(entries);
      const maxScore = entries.reduce((max, entry) => Math.max(max, entry.detail.score), 0);
      page = Math.max(0, Math.min(page, Math.max(0, Math.ceil(entries.length / PAGE_SIZE) - 1)));
      list.replaceChildren();
      const first = entries.length ? page * PAGE_SIZE + 1 : 0, last = Math.min((page + 1) * PAGE_SIZE, entries.length);
      const note = state === 'unreadable' ? entries.length ? t.unreadable : t.unreadableEmpty : state === 'unsaved' ? t.unsaved : state === 'recovered' ? t.recovered : '';
      retry.hidden = state !== 'unreadable';
      const count = entries.length ? t.count(entries.length, first, last) : state === 'unreadable' ? '' : t.empty;
      status.textContent = [count, note].filter(Boolean).join('　');
      for (const [index, entry] of entries.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).entries()) {
        const source = entry.replay ? options.store.replay(entry.id) : null;
        const version = runRulesVersion(entry);
        const incompatible = source !== null && source.rulesVersion !== currentRules;
        list.append(historyRow(entry, {
          text: t, date, time,
          highest: version !== null && entry.id === best.get(version)?.id,
          rules: version === null ? 'unknown' : version === currentRules ? 'current' : 'previous',
          replayable: source !== null && !incompatible, incompatible, busy: replaying,
          panelId: `${prefix}-detail-${index}`, expanded: expanded.has(entry.id),
          maxScore,
          onReplay: () => replay(entry.id),
          onExpand: open => { if (open) expanded.add(entry.id); else expanded.delete(entry.id); },
        }));
      }
      pages.hidden = entries.length <= PAGE_SIZE;
      previous.disabled = page === 0; next.disabled = last >= entries.length;
      pageLabel.textContent = `${page + 1} / ${Math.max(1, Math.ceil(entries.length / PAGE_SIZE))}`;
      if (moveFocus) { heading.focus({ preventScroll: true }); section.scrollIntoView({ block: 'start' }); }
      else if (returnIndex >= 0 && (active === document.body || active === null)) {
        const row = [...list.querySelectorAll<HTMLElement>('.gc-history-row')].find(item => item.dataset.id === returnId);
        const target = row?.querySelector<HTMLElement>(options.initialExpanded ? '.gc-history-expand' : '.gc-history-replay')
          ?? row?.querySelector<HTMLElement>('.gc-history-expand') ?? heading;
        target.focus({ preventScroll: true }); row?.scrollIntoView({ block: 'nearest' });
      }
      else if (focusId) {
        const row = [...list.querySelectorAll<HTMLElement>('.gc-history-row')].find(item => item.dataset.id === focusId);
        const target = (focusKind ? row?.querySelector<HTMLElement>(focusKind) : row) ?? row ?? heading;
        target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'nearest' });
      }
    } catch {
      if (!disposed && current === generation) {
        status.textContent = t.loadError; retry.hidden = false;
        if (initiator && document.activeElement === document.body) retry.focus({ preventScroll: true });
      }
    } finally {
      window.clearTimeout(waitTimer);
      if (!disposed && current === generation) {
        cancelRead = null; list.setAttribute('aria-busy', 'false'); refreshButton.disabled = false;
        if (initiator?.isConnected && document.activeElement === document.body) initiator.focus({ preventScroll: true });
      }
    }
  }
  refreshButton.addEventListener('click', () => { void refresh(); });
  retry.addEventListener('click', () => { void refresh(true); });
  previous.addEventListener('click', () => { page--; void refresh(true); });
  next.addEventListener('click', () => { page++; void refresh(true); });
  const ready = refresh();
  return { ready, refresh: () => refresh(), dispose };
}
