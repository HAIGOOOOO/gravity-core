import './daily-demo.css';
import { showComparison } from './daily-comparison';
import type { GameSnapshot } from '../contracts/game';
import { TICK_HZ } from '../game/constants';
import { createAutoPlay } from '../fixtures';
import { createBoardRenderer } from '../render';
import { createReplayPlayerAsync, createReplayRecord, type ReplayPlayer } from '../replay';
import { createDailyChallenge, type DailyRecord, type DailyRun } from '../meta/daily';
import type { DailyStatus } from '../meta/daily-ledger';
import { DEMO_LEDGER, DEMO_REPLAY, RECENT_RESULTS, demoReplays } from '../meta/daily-demo-replays';

const byId = (id: string) => document.getElementById(id)!;
const start = byId('start') as HTMLButtonElement, finish = byId('finish') as HTMLButtonElement;
const practice = byId('practice') as HTMLButtonElement, slider = byId('timeline') as HTMLInputElement;
const board = createBoardRenderer(document.querySelector('canvas')!);
const daily = createDailyChallenge({
  getItem: key => localStorage.getItem(key),
  setItem: (key, text) => localStorage.setItem(key, text),
}, { demo: true });
const failure: Record<DailyStatus, string> = {
  ready: '', memory: '保存先がありません。', read: '記録を読めません。', write: '記録を保存できません。',
  future: '新しい版の記録を保護しています。', invalid: '読み取れない記録を保護しています。',
  locked: 'タブ間で開始を確認できません。', identity: 'プレイの番号を作れません。',
};
const replays = demoReplays({
  getItem: key => localStorage.getItem(key),
  setItem: (key, text) => localStorage.setItem(key, text),
  keys: () => Object.keys(localStorage),
  removeItem: key => localStorage.removeItem(key),
});
const reason = {
  missing: '再生なし', rules: '以前のルールのため再生できません',
  invalid: '再生データが記録と合いません', read: '再生を読み取れません',
};
let active: DailyRun | null = null, player: ReplayPlayer | null = null;
let busy = false, changed = false, displayedDay = '';
let uncertain = false, stopped = '';
const playLabel = finish.textContent;
let snap = createAutoPlay(daily.info(Date.now()).seed).sim.getSnapshot();
let label = '今日の盤面';

function draw(next: GameSnapshot, title: string) {
  snap = next;
  label = title;
  board.draw({ prev: snap, curr: snap, alpha: 1, timeSeconds: snap.tick / TICK_HZ,
    aim: null, reducedMotion: true, aimGuide: false, dimmed: false });
  const seconds = Math.floor(snap.tick / TICK_HZ);
  byId('caption').textContent = title + '　' + seconds + '秒　' + snap.score.toLocaleString('ja') + ' 点';
  if (player) slider.setAttribute('aria-valuetext', seconds + '秒 / 全' + Math.floor(player.endTick / TICK_HZ) + '秒');
}
new ResizeObserver(() => {
  board.resize(byId('frame').clientWidth);
  draw(snap, label);
}).observe(byId('frame'));

// work と refresh のどちらからも、ほかの操作を始めない間だけ呼ぶ。
// 照合を待つ間に通知が来た場合は、古い応答を画面へ出す前に保存先を読み直す。
async function inspectActive(): Promise<string> {
  if (!active) return '';
  const run = active;
  byId('state').textContent = '本番の予約を確認中';
  byId('guide').textContent = 'このタブで続けられるか確認しています。';
  let state;
  do {
    changed = false;
    state = await daily.inspectReservation(run);
  } while (changed);
  uncertain = state === 'unknown';
  if (uncertain) {
    // 予約の状態は通知で伝え、別の日の再生を表示中なら盤面の説明を変えない。
    if (!player) draw(snap, '確認待ち');
    return '本番の予約を確認できるまで、このプレイは中断します。';
  }
  if (state === 'owned') {
    byId('state').textContent = '本番プレイ中';
    byId('guide').textContent = run.dateKey + ' の本番です。閉じると続きからは遊べません。';
    if (label === '確認待ち') draw(snap, '本番');
    return '';
  }
  active = null;
  stopped = state === 'completed' ? 'この本番はすでに記録されています。'
    : state === 'otherCompleted' ? 'この日の本番は別の記録で完了しました。'
    : run.dateKey + ' の本番を中断しました。このタブの予約がなくなりました。';
  if (!player) draw(snap, '中断');
  return stopped;
}

function render(note = '') {
  const now = Date.now();
  const info = daily.info(now);
  const comparison = byId('comparison');
  displayedDay = info.dateKey;
  const problem = failure[daily.status()];
  const wasFinish = document.activeElement === finish;
  byId('date').textContent = info.dateKey + '　JST';
  byId('state').textContent = uncertain ? '本番を確認できません' : active ? '本番プレイ中' : problem ? '本番を確認できません'
    : info.officialDone ? '本番を終えました' : info.officialStarted ? '本番は開始済みです' : '今日の本番は1回';
  byId('guide').textContent = uncertain ? '保存先を確認してから、予約をもう一度確認してください。'
    : active ? active.dateKey + ' の本番です。閉じると続きからは遊べません。'
    : problem ? 'この状態では練習だけ遊べます。' : info.officialDone ? '今日の結果は ' + info.official!.score.toLocaleString('ja') + ' 点です。'
    : info.officialStarted ? '結果は未記録です。今日は練習で楽しめます。' : '途中で閉じても本番は戻りません。最後まで遊ぶと得点と連続日数が残ります。';
  start.hidden = !!active || info.officialStarted || !!problem;
  finish.hidden = !active;
  finish.textContent = uncertain ? '予約を再確認する' : playLabel;
  practice.hidden = !!active;
  byId('notice').textContent = [problem, note || stopped].filter(Boolean).join(' ');
  byId('streak').textContent = problem ? '' : '本番完了　' + info.streak + ' 日連続';
  const history = byId('history');
  const focused = document.activeElement;
  const origin = comparison.contains(focused) ? comparison : history;
  const previous = focused instanceof HTMLButtonElement && origin.contains(focused)
    ? focused.dataset.replay : undefined;
  // 同じ台帳の直近8回だけを一度読み、比較表にも同じ結果と入口を渡す。
  const actions = new Map<string, () => HTMLElement>();
  history.replaceChildren();
  for (const entry of problem ? [] : daily.history().slice(0, RECENT_RESULTS)) {
    const row = document.createElement('div');
    row.className = 'row';
    row.textContent = entry.dateKey + '　' + entry.score.toLocaleString('ja') + ' 点';
    const replayState = replays.read(entry).state;
    const action = () => {
      if (replayState !== 'ready') {
        const missing = document.createElement('small');
        missing.textContent = reason[replayState];
        return missing;
      }
      const replay = document.createElement('button');
      replay.textContent = '再生';
      replay.dataset.replay = entry.dateKey + '/' + entry.recordId;
      replay.ariaLabel = entry.dateKey + ' の本番を再生';
      replay.onclick = () => void work(() => replayEntry(entry));
      return replay;
    };
    actions.set(entry.dateKey, action);
    row.append(action());
    history.append(row);
  }
  showComparison(comparison, daily, now, actions);
  if (!history.childElementCount) history.textContent = problem ? '記録を確認できません。' : '完了した本番はありません。';
  if (wasFinish && finish.hidden) (start.hidden ? practice : start).focus();
  if (previous) {
    const fallback = active ? finish : start.hidden ? practice : start;
    const find = (area: HTMLElement) => Array.from(area.querySelectorAll('button'))
      .find(button => button.dataset.replay === previous);
    (find(origin) ?? find(history) ?? origin.querySelector('button') ?? history.querySelector('button') ?? fallback).focus();
  }
}

async function work(action: () => Promise<string>) {
  if (busy) return;
  busy = true;
  stopped = '';
  player = null;
  slider.hidden = true;
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  let note;
  try { note = await action(); }
  catch { note = '処理できませんでした。記録と保存の設定をご確認ください。'; }
  if (active && (!uncertain || changed)) note = await inspectActive() || note;
  busy = false;
  if (changed) { daily.refresh(); changed = false; }
  render(note);
  document.querySelectorAll('button').forEach(b => b.disabled = false);
  if (!slider.hidden) slider.focus();
  else if (active) finish.focus();
  else if (!start.hidden) start.focus();
  else (document.querySelector<HTMLButtonElement>('.row button') ?? practice).focus();
}

start.onclick = () => void work(async () => {
  let id;
  try { id = crypto.randomUUID(); } catch { return '番号を作れないため、練習をご利用ください。'; }
  await replays.tidy();
  active = await daily.reserve(Date.now(), id);
  if (!active) return daily.status() === 'ready' ? '本番はすでに始まっています。' : '';
  draw(createAutoPlay(active.seed).sim.getSnapshot(), '本番');
  // 通知が届かなかった場合にも、開始処理が一段落したところで同じ予約だけを再確認する。
  const run = active;
  setTimeout(() => { if (active === run && !uncertain) void refresh(); }, 300);
  return '開始を保存しました。';
});

async function simulate(run: DailyRun) {
  if (run.mode === 'official') {
    const issue = await inspectActive();
    if (issue) return issue;
  }
  const auto = createAutoPlay(run.seed);
  const official = run.mode === 'official';
  byId('notice').textContent = '自動プレイ中…';
  while (auto.sim.getSnapshot().phase !== 'over') {
    for (let i = 0; i < TICK_HZ * 4; i++) {
      if (auto.step().some(e => e.kind === 'gameOver')) break;
    }
    draw(auto.sim.getSnapshot(), official ? '本番' : '練習');
    await new Promise(resolve => setTimeout(resolve, 0));
    if (official && changed) {
      const issue = await inspectActive();
      if (issue) return issue;
    }
  }
  if (!official || !run.recordId) return '練習の得点は本番には残りません。';
  const record = createReplayRecord(auto.sim);
  if (!await daily.finish(run, { recordId: run.recordId, score: record.finalScore, endedAtMs: Date.now() })) {
    return '今回の結果を確定できませんでした。';
  }
  active = null;
  const entry = daily.recordAt(run.dateKey);
  if (!entry || entry.recordId !== run.recordId) return '今回の結果を確認できませんでした。';
  if (!await replays.save(entry, record)) {
    return run.dateKey + ' の得点は保存しました。' + (replays.read(entry).state === 'missing'
      ? '再生は保存できませんでした。' : '再生の保存・整理は確認できません。');
  }
  return run.dateKey + ' の得点と再生を保存しました。';
}
finish.onclick = () => {
  const run = active;
  if (run) void work(async () => {
    if (!uncertain) return simulate(run);
    uncertain = false;
    return '予約を再確認しました。';
  });
};
practice.onclick = () => void work(() => simulate(daily.beginPractice(Date.now())));

async function replayEntry(entry: DailyRecord) {
  byId('notice').textContent = '再生を照合中…';
  const source = replays.read(entry);
  if (source.state !== 'ready') return reason[source.state] + '。得点は残っています。';
  const check = await createReplayPlayerAsync(source.record);
  if (!check.ok) return '再生の計算結果が記録と合いません。得点は残っています。';
  daily.refresh();
  const latest = daily.recordAt(entry.dateKey);
  if (daily.status() !== 'ready' || latest?.recordId !== entry.recordId || latest?.score !== entry.score
    || latest.playedAtMs !== entry.playedAtMs) return '記録が変わりました。もう一度お選びください。';
  // 照合中に別タブが再生だけを削除・差し替えた場合も、古い計算結果を開かない。
  const current = replays.read(latest);
  if (current.state !== 'ready') return reason[current.state] + '。得点は残っています。';
  if (current.raw !== source.raw) return '再生データが変わりました。もう一度お選びください。';
  player = check.player;
  slider.max = String(player.endTick);
  slider.value = String(player.endTick);
  slider.hidden = false;
  // 別タブからの更新で通知が消えても、盤面には再生元の開始日を残す。
  draw(player.seek(player.endTick), entry.dateKey + ' の再生');
  return entry.dateKey + ' の再生です。つまみで見たい場面へ移動できます。';
}
slider.oninput = () => { if (player) draw(player.seek(slider.valueAsNumber), label); };
async function refresh() {
  if (busy) { changed = true; return; }
  if (!active) {
    daily.refresh();
    render();
    return;
  }
  busy = true;
  finish.setAttribute('aria-disabled', 'true');
  const note = await inspectActive();
  finish.removeAttribute('aria-disabled');
  busy = false;
  render(note);
}
window.addEventListener('focus', () => {
  if (active || daily.status() !== 'ready') void refresh();
});
window.addEventListener('pageshow', event => { if (event.persisted) void refresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
window.addEventListener('storage', ({ key }) => {
  if (key === null || key === DEMO_LEDGER || key.startsWith(DEMO_REPLAY)) refresh();
});
setInterval(() => {
  if (!busy && displayedDay !== daily.info(Date.now()).dateKey) refresh();
}, 1000);
render();
