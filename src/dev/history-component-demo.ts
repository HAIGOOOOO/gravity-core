import './history-component-demo.css';
import { mountHistory, type HistoryHandle } from '../meta/history';
import { bestRunForRules, type RunStore } from '../storage';
import type { RecordSample } from './records.worker';
import { historySamples } from './history-samples';
import { ruleScoreSamples } from './rule-score-samples';

const root = document.getElementById('history-component-root')!;
const preparing = document.getElementById('component-preparing')!;
const retry = document.getElementById('component-retry') as HTMLButtonElement;
const open = document.getElementById('component-open') as HTMLButtonElement;
const restoreRead = document.querySelector<HTMLButtonElement>('[data-read-restore]')!;
const ruleSummary = document.getElementById('rule-score-summary')!;
let handle: HistoryHandle | null = null, short: RecordSample | null = null, long: RecordSample | null = null;
const query = new URLSearchParams(location.search);
let mode = query.get('case') === 'rules' ? 'rules' : query.get('count') === '1000' ? '1000' : '12';
let readBlocked = false;
function show(selected = mode): void {
  if (!short || !long) return;
  mode = selected; readBlocked = false; handle?.dispose(); open.hidden = true; root.hidden = false;
  restoreRead.disabled = true;
  document.querySelectorAll<HTMLButtonElement>('[data-case]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.case === selected)));
  const base = selected === 'rules' ? ruleScoreSamples(short, () => readBlocked)
    : historySamples(short, selected === 'empty' ? 0 : selected === '1000' ? 1000 : 12, long, () => readBlocked);
  const store: RunStore = selected === 'error' ? { ...base, ready: () => Promise.reject(new Error('preview unreadable')) } : base;
  ruleSummary.hidden = selected !== 'rules';
  const best = selected === 'rules' ? bestRunForRules(store.load().runs) : null;
  ruleSummary.textContent = best ? `点数を調整した比較の見本です。今のルールの自己ベスト ${best.detail.score.toLocaleString('ja-JP')} 点。前のルールと版不明の点は比較に含めません。` : '';
  handle = mountHistory(root, { store,
    onReplay(id, context) {
      const entry = store.get(id), code = store.share(id);
      const replay = store.replay(id);
      if (!entry || !code || !replay) throw new Error('replay unavailable');
      const parameters = new URLSearchParams({ code, from: 'history', sample: '1', record: id, autoplay: '1', score: String(entry.detail.score),
        initial: replay.initialHash, final: replay.finalHash, playedAt: entry.detail.playedAt });
      if (context?.expanded) parameters.set('details', '1');
      window.open(`./replay.html#${parameters}`, '_blank', 'noopener');
    },
    onClose() { root.hidden = true; open.hidden = false; open.focus(); },
  });
}
document.querySelectorAll<HTMLButtonElement>('[data-case]').forEach(button => button.addEventListener('click', () => { show(button.dataset.case); }));
document.querySelector<HTMLButtonElement>('[data-reset]')!.addEventListener('click', () => { show('12'); });
document.querySelector<HTMLButtonElement>('[data-read-failure]')!.addEventListener('click', () => { void (async () => {
  if (mode === 'error' || root.hidden) { show('12'); await handle?.ready; }
  readBlocked = true; restoreRead.disabled = false; await handle?.refresh();
})(); });
restoreRead.addEventListener('click', () => {
  readBlocked = false; restoreRead.disabled = true; void handle?.refresh();
});
open.addEventListener('click', () => { show(); });
let worker: Worker | null = null, timer: number | undefined;
function stop(): void { worker?.terminate(); worker = null; window.clearTimeout(timer); }
function fail(): void { stop(); preparing.hidden = false; preparing.textContent = '見本を準備できませんでした。もう一度お試しください。'; retry.hidden = false; }
function prepare(): void {
  stop(); short = long = null; retry.hidden = true; preparing.hidden = false;
  preparing.textContent = '自動の見本を準備しています。';
  try {
    const current = new Worker(new URL('./records.worker.ts', import.meta.url), { type: 'module' });
    worker = current; timer = window.setTimeout(fail, 10000);
    current.onmessage = (event: MessageEvent<RecordSample>) => {
      if (worker !== current) return;
      if (!short) { short = event.data; current.postMessage(120); return; }
      long = event.data; stop(); preparing.hidden = true;
      document.querySelectorAll<HTMLButtonElement>('#demo-controls button').forEach(button => { button.disabled = false; }); show();
    };
    current.onerror = current.onmessageerror = fail; current.postMessage(30);
  } catch { fail(); }
}
retry.addEventListener('click', prepare); prepare();
window.addEventListener('pagehide', () => { stop(); handle?.dispose(); });
