import './daily-demo.css';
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
let snap = createAutoPlay(daily.info(Date.now()).seed).sim.getSnapshot();
let label = '今日の盤面';

function draw(next: GameSnapshot, title: string) {
  snap = next;
  label = title;
  board.draw({ prev: snap, curr: snap, alpha: 1, timeSeconds: snap.tick / TICK_HZ,
    aim: null, reducedMotion: true, aimGuide: false, dimmed: false });
  byId('caption').textContent = title + '　' + Math.floor(snap.tick / TICK_HZ) + '秒　' + snap.score.toLocaleString('ja') + ' 点';
}
new ResizeObserver(() => {
  board.resize(byId('frame').clientWidth);
  draw(snap, label);
}).observe(byId('frame'));

function render(note = '') {
  const info = daily.info(Date.now());
  displayedDay = info.dateKey;
  const problem = failure[daily.status()];
  byId('date').textContent = info.dateKey + '　JST';
  byId('state').textContent = active ? '本番プレイ中' : problem ? '本番を確認できません'
    : info.officialDone ? '本番を終えました' : info.officialStarted ? '本番は開始済みです' : '今日の本番は1回';
  byId('guide').textContent = active ? active.dateKey + ' の本番です。閉じると続きからは遊べません。'
    : problem ? 'この状態では練習だけ遊べます。' : info.officialDone ? '今日の結果は ' + info.official!.score.toLocaleString('ja') + ' 点です。'
    : info.officialStarted ? '結果は未記録です。今日は練習で楽しめます。' : '途中で閉じても本番は戻りません。最後まで遊ぶと得点と連続日数が残ります。';
  start.hidden = !!active || info.officialStarted || !!problem;
  finish.hidden = !active;
  practice.hidden = !!active;
  byId('notice').textContent = [problem, note].filter(Boolean).join(' ');
  byId('streak').textContent = '本番完了　' + info.streak + ' 日連続';
  const history = byId('history');
  const focused = document.activeElement;
  const previous = focused instanceof HTMLButtonElement && history.contains(focused)
    ? focused.dataset.replay : undefined;
  let restore: HTMLButtonElement | undefined;
  history.replaceChildren();
  for (const entry of daily.history().slice(0, RECENT_RESULTS)) {
    const row = document.createElement('div');
    row.className = 'row';
    row.textContent = entry.dateKey + '　' + entry.score.toLocaleString('ja') + ' 点';
    const replayState = replays.read(entry).state;
    if (replayState !== 'ready') {
      const missing = document.createElement('small');
      missing.textContent = reason[replayState];
      row.append(missing);
    } else {
      const replay = document.createElement('button');
      replay.textContent = '再生';
      replay.dataset.replay = entry.dateKey + '/' + entry.recordId;
      if (replay.dataset.replay === previous) restore = replay;
      replay.ariaLabel = entry.dateKey + ' の本番を再生';
      replay.onclick = () => void work(() => replayEntry(entry));
      row.append(replay);
    }
    history.append(row);
  }
  if (!history.childElementCount) history.textContent = '完了した本番はありません。';
  if (previous) {
    const fallback = active ? finish : start.hidden ? practice : start;
    (restore ?? history.querySelector('button') ?? fallback).focus();
  }
}

async function work(action: () => Promise<string>) {
  if (busy) return;
  busy = true;
  player = null;
  slider.hidden = true;
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  let note;
  try { note = await action(); }
  catch { note = '処理できませんでした。記録と保存の設定をご確認ください。'; }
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
  return '開始を保存しました。';
});

async function simulate(run: DailyRun) {
  const auto = createAutoPlay(run.seed);
  const official = run.mode === 'official';
  byId('notice').textContent = '自動プレイ中…';
  while (auto.sim.getSnapshot().phase !== 'over') {
    for (let i = 0; i < TICK_HZ * 4; i++) {
      if (auto.step().some(e => e.kind === 'gameOver')) break;
    }
    draw(auto.sim.getSnapshot(), official ? '本番' : '練習');
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  if (!official || !run.recordId) return '練習の得点は本番には残りません。';
  const record = createReplayRecord(auto.sim);
  if (!await daily.finish(run, { recordId: run.recordId, score: record.finalScore, endedAtMs: Date.now() })) {
    if (daily.recordAt(run.dateKey)) active = null;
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
finish.onclick = () => { if (active) void work(() => simulate(active!)); };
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
  player = check.player;
  slider.max = String(player.endTick);
  slider.value = String(player.endTick);
  slider.hidden = false;
  draw(player.seek(player.endTick), '再生');
  return entry.dateKey + ' の再生です。つまみで見たい場面へ移動できます。';
}
slider.oninput = () => { if (player) draw(player.seek(slider.valueAsNumber), '再生'); };
function refresh() {
  if (busy) { changed = true; return; }
  daily.refresh();
  render();
}
window.addEventListener('storage', ({ key }) => {
  if (key === null || key === DEMO_LEDGER || key.startsWith(DEMO_REPLAY)) refresh();
});
setInterval(() => {
  if (!busy && displayedDay !== daily.info(Date.now()).dateKey) refresh();
}, 1000);
render();
