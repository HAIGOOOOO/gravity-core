import './replay-demo.css';
import type { GameEvent, GameSnapshot } from '../contracts/game';
import { BOARD_SIZE, HEAT_MAX, TICK_HZ, TIER_NAMES } from '../game/constants';
import { at, createAutoPlay } from '../fixtures';
import { createSimulation, type SimulationSetup } from '../game/simulation';
import { createBoardRenderer } from '../render';
import { annotateCause, annotateMerge } from './replay-annotations';
import { createReplaySavePanel } from './replay-save-panel';
import { LONG_REPLAY_TEXT } from './replay-long-sample';
import { shareToReplayAsync } from '../share/async';
import { readReplayHandoff } from './replay-handoff';
import { matchesHistoryReplay, readReplayPageContext } from './replay-page-context';
import { encodeReplayShare } from '../share/verify';
import { arrangeHistoryReplay } from './replay-history-layout';
import { historyReturnHref } from '../meta/history-navigation';
import { CODEX_ENTRIES } from '../meta/codex';
import { codexEncounterTick, codexReturnHref, readCodexReplayRequest } from '../meta/codex-replay';
import { replayTimelineKey } from './replay-timeline-key';
import { groupReplayHighlights, type ReplayHighlightGroup } from './replay-highlight-groups';
import {
  createReplayPlayerAsync, createReplayRecord, parseReplay,
  type ReplayPlayer, type ReplayRecord, type ReplayHighlight,
} from '../replay';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ZERO_RECORD_TEXT = '0秒の記録なので、盤面は動きません。';
const canvas = element<HTMLCanvasElement>('board');
const renderer = createBoardRenderer(canvas);
const timeline = element<HTMLInputElement>('timeline');
const status = element('status');
const historyView = readReplayPageContext(location.hash, location.search).fromHistory;
document.querySelectorAll<HTMLElement>('[data-demo-only]').forEach((node) => { node.hidden = historyView; });
document.querySelectorAll<HTMLElement>('[data-history-only]').forEach((node) => { node.hidden = !historyView; });
if (historyView) element('demo-controls').setAttribute('aria-label', '記録の再生操作');
let player: ReplayPlayer | null = null;
let playing = false;
let speed = 1;
let chosenSpeed = 1;
let fractionalTicks = 0;
let lastTime = performance.now();
let showingCause = false;
let causeStop: number | null = null;
let previousSnapshot: GameSnapshot | null = null;
let mergeEvents: readonly GameEvent[] = [];
let preparation: AbortController | null = null;
let selectedHighlight: ReplayHighlight | null = null;
let highlightGroups: readonly ReplayHighlightGroup[] = [];
let zoomed = false;
function renderMarkers(): void {
  const track = element('timeline-markers'); track.replaceChildren();
  if (!player || historyView) return;
  const min = Number(timeline.min), max = Number(timeline.max);
  const groups: ReplayHighlight[][] = [];
  for (const h of player.highlights.filter((h) => h.tick >= min && h.tick <= max)) {
    const group = groups[groups.length - 1];
    if (group && (h.tick - group[0]!.tick) / Math.max(1, max - min) * canvas.clientWidth < 44) group.push(h);
    else groups.push([h]);
  }
  for (const group of groups) {
    const h = group[0]!;
    const marker = document.createElement('button'); marker.type = 'button';
    marker.textContent = group.length > 1 ? `${group.length}件` : clock(h.tick);
    marker.style.left = `${(h.tick - min) / Math.max(1, max - min) * 100}%`;
    marker.setAttribute('aria-label', group.map((h) => `${clock(h.tick)} ${highlightLabel(h)}`).join('、') + 'の周辺へ移動して拡大');
    marker.addEventListener('click', () => zoomAt(h.tick, true)); track.append(marker);
  }
}
function zoomAt(tick: number, move = false): void {
  if (!player) return;
  timeline.min = String(Math.max(0, tick - 5 * TICK_HZ));
  timeline.max = String(Math.min(player.endTick, tick + 5 * TICK_HZ));
  zoomed = true; playing = false;
  setPlaybackSpeed(chosenSpeed);
  if (move) { showingCause = false; causeStop = null; seek(tick); }
  else { causeStop = null; showPausedStatus(); draw(); }
  renderMarkers();
  element('timeline-window').textContent = `拡大範囲 ${clock(Number(timeline.min))} 〜 ${clock(Number(timeline.max))}`;
  zoomButton.textContent = '時間軸を全体に戻す';
}
function resetRange(): void {
  if (!player) return;
  zoomed = false; timeline.min = '0'; timeline.max = String(player.endTick);
  zoomButton.textContent = '再生位置の周辺を拡大';
  element('timeline-window').textContent = `全体 0:00 〜 ${clock(player.endTick)}`; renderMarkers();
}
const disabledBefore = new Map<HTMLInputElement | HTMLButtonElement | HTMLSelectElement, boolean>();
function busy(on: boolean, name = ''): void {
  const returnFocus = historyView && !on && document.activeElement === cancelButton;
  document.querySelector('.replay-layout')!.setAttribute('aria-busy', String(on));
  cancelButton.style.visibility = on ? 'visible' : 'hidden';
  if (historyView) element('preparation-controls').hidden = !on;
  if (returnFocus) document.querySelector<HTMLAnchorElement>('[data-history-only]')?.focus();
  element('preparation-note').textContent = on ? `${name}を準備しています。${player ? '盤面は前の記録です。' : ''}` : historyView ? '' : '準備完了。再生できます。';
  if (on && disabledBefore.size === 0) {
    document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>('#record-jumps button, #highlight-nav button, #transport button, #save-controls button, #export-controls button, #import-controls button, #import-record, #record-file, #timeline, #history-speed').forEach((control) => {
      disabledBefore.set(control, control.disabled); control.disabled = true;
    });
  } else if (!on) {
    for (const [control, disabled] of disabledBefore) control.disabled = disabled;
    disabledBefore.clear();
  }
}

function button(parent: string, label: string, action: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', action);
  element(parent).append(b);
  return b;
}
const clock = (tick: number) => {
  const seconds = Math.floor(tick / TICK_HZ);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
function showPausedStatus(): void {
  if (player) status.textContent = player.endTick === 0 ? ZERO_RECORD_TEXT : `${clock(player.tick)} で一時停止しています。`;
}
function revealPlayback(): void {
  if (!historyView) return;
  // 下の入口を押した直後に、盤面と停止操作を同じ画面へ戻す。
  playButton.focus({ preventScroll: true });
  canvas.scrollIntoView({ behavior: 'instant', block: 'start', inline: 'nearest' });
}
function groupLabel(group: ReplayHighlightGroup): string {
  return [...new Set(group.highlights.map(highlightLabel))].join('・');
}
function highlightLabel(h: ReplayHighlight): string {
  switch (h.kind) {
    case 'maxChain': return `${h.value} 連鎖`;
    case 'bestTier': return `${TIER_NAMES[h.value]}が生まれた`;
    case 'supernova': return `超新星 ${h.value} 回目`;
    case 'heatCritical': return '臨界に達した瞬間';
    case 'beforeGameOver': return '終了する前から見る';
    case 'blackHole': return '初めてブラックホールが開いた';
    case 'comet': return '初めて虹の彗星が効いた';
    case 'pulsar': return '初めてパルサーが脈打った';
  }
}
function draw(): void {
  if (!player) return;
  const snap = player.snapshot();
  previousHighlightButton.disabled = preparation !== null || !adjacentHighlight(-1);
  nextHighlightButton.disabled = preparation !== null || !adjacentHighlight(1);
  if (zoomed && (snap.tick < Number(timeline.min) || snap.tick > Number(timeline.max))) resetRange();
  renderer.draw({ prev: snap, curr: snap, alpha: 1, timeSeconds: snap.tick / TICK_HZ,
    aim: null, reducedMotion: true, aimGuide: false, dimmed: false });
  if (showingCause && player.cause) annotateCause(canvas, snap, player.cause, !historyView);
  element('event-context').textContent = showingCause ? '' : annotateMerge(canvas, snap, previousSnapshot ?? snap, mergeEvents, !historyView);
  element('time').textContent = `${clock(snap.tick)} / ${clock(player.endTick)}`;
  timeline.value = String(snap.tick);
  timeline.setAttribute('aria-valuetext', `${clock(snap.tick)} / ${clock(player.endTick)}`);
  element('score').textContent = `${historyView ? '現在の得点 ' : ''}${snap.score.toLocaleString()} 点`;
  element('heat').textContent = `核熱量 ${snap.heat.toFixed(0)} / ${HEAT_MAX}`;
  element('cause-context').textContent = showingCause && player.cause
    ? (snap.tick < player.cause.heatRiseTick ? '熱が上がる直前です。白い矢印の天体が限界線へ向かいます。' : '白い矢印の天体が限界線を越え、核熱量が上がり始めました。') : '';
  if (playing) status.textContent = `${clock(snap.tick)} を再生中（${speed} 倍）`;
  playButton.textContent = playing ? '一時停止' : snap.tick === player.endTick && player.endTick > 0 ? 'もう一度再生' : '再生';
  historyLayout?.setAtEnd(!playing && snap.tick === player.endTick);
}
function seek(tick: number, preserveHighlight = false): void {
  if (!player) return;
  if (!preserveHighlight) { selectedHighlight = null; element('selected-highlight').textContent = ''; }
  fractionalTicks = 0;
  const started = performance.now();
  previousSnapshot = null;
  player.seek(tick);
  mergeEvents = player.events;
  status.dataset.seekMs = (performance.now() - started).toFixed(1);
  status.textContent = player.endTick === 0 ? ZERO_RECORD_TEXT : `${clock(player.tick)} を表示しています。`;
  draw();
}
async function openRecord(source: ReplayRecord | string, name: string): Promise<boolean | null> {
  const started = performance.now();
  preparation?.abort();
  const replacingLink = historyView || typeof source === 'string';
  const requestHash = location.hash;
  if (replacingLink) clearRecord();
  const controller = new AbortController(); preparation = controller;
  playing = false; busy(true, name);
  status.textContent = historyView ? '' : '記録を準備しています。待たずに中止したり、別の記録を選べます。';
  const shared = typeof source === 'string' ? await shareToReplayAsync(source, controller.signal)
    : { ok: true as const, record: source };
  const result = shared.ok ? await createReplayPlayerAsync(shared.record, { signal: controller.signal }) : shared;
  if (preparation !== controller) return null;
  preparation = null; busy(false);
  if (!result.ok) {
    if (historyLayout) {
      const message = result.reason === 'cancelled' ? '準備を中止しました。記録へ戻って、もう一度開けます。'
        : result.reason === 'rulesMismatch' ? '今のルールと違うため、この記録は再生できません。'
          : result.reason === 'unavailable' ? '再生の準備を開始できません。ブラウザを再読み込みしてから試してください。'
            : '記録を再現できません。記録へ戻って、別のプレイを選んでください。';
      historyLayout.showError(new URLSearchParams(requestHash.slice(1)).has('codex')
        ? message.replaceAll('記録へ戻って', '図鑑へ戻って') : message);
      return result.reason === 'cancelled' ? null : false;
    }
    element('preparation-note').textContent = result.reason === 'cancelled' ? '準備を中止しました。' : 'この記録の準備はできませんでした。';
    if (result.reason === 'cancelled') { status.textContent = '準備を中止しました。前の記録と保存はそのままです。'; return null; }
    status.textContent = result.reason === 'rulesMismatch' ? '今のルールと違うため、この記録は再生できません。'
      : result.reason === 'unavailable' ? '再生の準備を開始できません。ブラウザを再読み込みしてから試してください。'
      : '記録を再現できません。元の記録を確認してください。';
    return false;
  }
  if (historyView && !matchesHistoryReplay(requestHash, result.player.record)) {
    const back = new URLSearchParams(requestHash.slice(1)).has('codex') ? '図鑑' : '記録';
    historyLayout?.showError(`保存された記録と再生の結果が一致しません。${back}へ戻って、別のプレイを選んでください。`);
    return false;
  }
  player = result.player;
  setPlaybackSpeed(chosenSpeed);
  replayControls().forEach((control) => { control.disabled = false; });
  selectedHighlight = null;
  playing = false; showingCause = false; fractionalTicks = 0; causeStop = null; mergeEvents = []; previousSnapshot = null;
  resetRange();
  element('sample-name').textContent = name;
  historyLayout?.setSummary(result.player.record.finalScore, new URLSearchParams(requestHash.slice(1)).get('playedAt'));
  element('highlights').replaceChildren();
  selectedHighlight = null;
  element('selected-highlight').textContent = '';
  highlightGroups = groupReplayHighlights(player.highlights, historyView);
  for (const group of highlightGroups) button('highlights', `${clock(group.tick)}　${groupLabel(group)}`, () => playHighlight(group.highlights[0]!));
  renderMarkers();
  document.querySelectorAll<HTMLButtonElement>('#sample-controls button').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.recordName === name));
  });
  if (highlightGroups.length === 0) element('highlights').textContent = 'この記録には、見どころはありません。';
  const cause = player.cause;
  element('cause').textContent = cause
    ? `${clock(cause.heatRiseTick)} に限界リングを越え、熱量が上がりました。白い輪と矢印でその時の天体を示します。`
    : 'この記録は、ゲームが終わる前までのプレイです。';
  causeButton.disabled = !cause;
  element('cause-availability').textContent = cause ? '' : 'ゲーム終了前の記録なので、負けた原因の表示はありません。';
  savePanel?.refresh();
  status.dataset.openMs = (performance.now() - started).toFixed(0);
  status.textContent = historyView && player.endTick === 0
    ? `記録を開きました。${ZERO_RECORD_TEXT}`
    : '記録を開きました。再生を押すと始まります。';
  if (historyView && new URLSearchParams(requestHash.slice(1)).get('autoplay') === '1' && player.endTick > 0 && !document.hidden) {
    playing = true; lastTime = performance.now();
  }
  draw();
  if (historyView && new URLSearchParams(requestHash.slice(1)).has('codex')) {
    const request = readCodexReplayRequest(requestHash);
    const target = request ? codexEncounterTick(request, player.eventIndex, player.seek(0), player.endTick) : null;
    playing = false;
    if (target === null || !request) {
      seek(0); status.textContent = '図鑑の場面を確認できないため、最初から開きました。図鑑へ戻って選び直せます。';
    } else {
      seek(target);
      const entry = CODEX_ENTRIES.find(item => item.id === request.entryId)!;
      status.textContent = `図鑑: ${entry.name}に初めて出会った場面です。一時停止しています。`;
    }
  }
  return true;
}
function sample(defeat: boolean): void {
  if (!defeat) {
    const auto = createAutoPlay(7);
    for (let i = 0; i < 30 * TICK_HZ && auto.sim.getSnapshot().phase === 'active'; i++) auto.step();
    openRecord(createReplayRecord(auto.sim), '見本：30 秒の合体');
    return;
  }
  const setup: SimulationSetup = { bodies: [at(7, 130, 0), at(6, 280, 0), at(5, 400, 0)], heat: 50, bestTier: 8 };
  const sim = createSimulation(1, setup);
  for (let i = 0; i < 20 * TICK_HZ && sim.getSnapshot().phase === 'active'; i++) sim.stepFixed();
  openRecord(createReplayRecord(sim, { setup }), '見本：山が限界を越えたプレイ');
}
const shortButton = button('sample-controls', '合体の記録', () => sample(false));
shortButton.dataset.recordName = '見本：30 秒の合体';
const longButton = button('sample-controls', '10分の記録', () => {
  const record = parseReplay(LONG_REPLAY_TEXT);
  if (record) void openRecord(record, '見本：10分の記録（最初の30秒のみ投入）');
  else status.textContent = 'この見本は現在の記録形式に対応していません。';
});
longButton.dataset.recordName = '見本：10分の記録（最初の30秒のみ投入）';
const defeatButton = button('sample-controls', '負けた記録', () => sample(true));
defeatButton.dataset.recordName = '見本：山が限界を越えたプレイ';
const cancelButton = button('preparation-controls', '準備を中止', () => preparation?.abort());
cancelButton.style.visibility = 'hidden';
const causeButton = button('record-jumps', '熱が上がった場所へ', () => {
  if (!player?.cause) return;
  showingCause = true;
  seek(Math.max(0, player.cause.heatRiseTick - TICK_HZ));
  setPlaybackSpeed(.5, true);
  causeStop = Math.min(player.endTick, player.cause.heatRiseTick + TICK_HZ);
  playing = true; lastTime = performance.now(); draw(); revealPlayback();
});
button('record-jumps', '最後の10秒を再生', () => {
  if (!player) return;
  if (player.endTick === 0) { status.textContent = ZERO_RECORD_TEXT; revealPlayback(); return; }
  showingCause = false; causeStop = null; playing = true;
  setPlaybackSpeed(chosenSpeed);
  seek(Math.max(0, player.endTick - 10 * TICK_HZ));
  lastTime = performance.now(); revealPlayback();
});
function playHighlight(h: ReplayHighlight): void {
  selectedHighlight = h; showingCause = false; playing = true;
  const group = highlightGroups.find(item => item.highlights.includes(h));
  seek(Math.max(0, h.tick - (h.kind === 'beforeGameOver' ? 0 : 2 * TICK_HZ)), true);
  if (h.kind === 'beforeGameOver') { setPlaybackSpeed(chosenSpeed); causeStop = null; }
  else {
    setPlaybackSpeed(.5, true);
    causeStop = Math.min(player!.endTick, (group?.highlights.at(-1)?.tick ?? h.tick) + 2 * TICK_HZ);
  }
  const suffix = group === highlightGroups.at(-1) ? '（最後の見どころ）' : '';
  element('selected-highlight').textContent = `${clock(h.tick)} 「${group ? groupLabel(group) : highlightLabel(h)}」の直前から再生 ${suffix}`;
  lastTime = performance.now(); draw(); revealPlayback();
}
function adjacentHighlight(direction: -1 | 1): ReplayHighlight | undefined {
  if (!player) return undefined;
  const choices = highlightGroups.map(group => group.highlights[0]!);
  const index = selectedHighlight ? choices.indexOf(selectedHighlight) : -1;
  const next = index >= 0 ? choices[index + direction]
    : direction > 0 ? choices.find((h) => h.tick > player!.tick)
    : [...choices].reverse().find((h) => h.tick < player!.tick);
  return next;
}
const playButton = button('transport', '再生', () => {
  if (!player) return;
  if (player.endTick === 0) { status.textContent = ZERO_RECORD_TEXT; return; }
  if (player.tick === player.endTick) seek(0);
  causeStop = null; playing = !playing; lastTime = performance.now();
  setPlaybackSpeed(chosenSpeed);
  if (!playing) showPausedStatus();
  draw();
});
const zoomButton = button('transport', '再生位置の周辺を拡大', () => {
  if (!player) return;
  if (zoomed) resetRange(); else zoomAt(player.tick);
});
button('transport', '先頭', () => { playing = false; showingCause = false; causeStop = null; setPlaybackSpeed(chosenSpeed); seek(0); });
const previousHighlightButton = button('highlight-nav', '前の見どころを再生', () => { const h = adjacentHighlight(-1); if (h) playHighlight(h); });
const nextHighlightButton = button('highlight-nav', '次の見どころを再生', () => { const h = adjacentHighlight(1); if (h) playHighlight(h); });
button('transport', '5 秒戻る', () => { playing = false; showingCause = false; causeStop = null; setPlaybackSpeed(chosenSpeed); seek((player?.tick ?? 0) - 5 * TICK_HZ); });
const speedButtons = [.5, 1, 2, 4, 8].map((value) => {
  const b = button('transport', `${value} 倍`, () => {
    setPlaybackSpeed(value);
  });
  b.dataset.demoOnly = ''; b.hidden = historyView;
  b.setAttribute('aria-pressed', String(value === speed));
  return { value, button: b };
});
const historyLayout = historyView ? arrangeHistoryReplay(playButton, speedButtons.map(entry => entry.button)) : null;
function setPlaybackSpeed(value: number, temporary = false): void {
  if (!temporary) chosenSpeed = value;
  speed = value;
  for (const entry of speedButtons) entry.button.setAttribute('aria-pressed', String(entry.value === chosenSpeed));
  if (historyLayout) historyLayout.speedSelect.value = String(chosenSpeed);
}
historyLayout?.speedSelect.addEventListener('change', () => {
  const value = Number(historyLayout.speedSelect.value);
  if ([.5, 1, 2, 4, 8].includes(value)) setPlaybackSpeed(value);
});
timeline.addEventListener('input', () => { selectedHighlight = null; element('selected-highlight').textContent = ''; playing = false; showingCause = false; causeStop = null; setPlaybackSpeed(chosenSpeed); seek(Number(timeline.value)); });
timeline.title = '矢印キーで1秒、PageUp・PageDownで10秒移動。スペースキーで再生・一時停止。';
timeline.setAttribute('aria-description', timeline.title);
timeline.setAttribute('aria-keyshortcuts', 'Space ArrowLeft ArrowRight ArrowUp ArrowDown PageUp PageDown Home End');
timeline.addEventListener('keydown', event => {
  if (!player || event.defaultPrevented) return;
  const action = replayTimelineKey(event, player.tick, Number(timeline.min), Number(timeline.max));
  if (!action) return;
  event.preventDefault();
  if (action.kind === 'toggle') { if (!event.repeat) playButton.click(); }
  else {
    timeline.value = String(action.tick);
    timeline.dispatchEvent(new Event('input', { bubbles: true }));
  }
});
// 本体の履歴では、見本用の別保存を読み書きする操作を作らない。
const savePanel = historyView ? null : createReplaySavePanel({ getPlayer: () => player, openRecord });
button('history-preview-controls', '記録からの再生を見る（自動見本）', () => {
  if (preparation) return;
  const auto = createAutoPlay(7);
  for (let i = 0; i < 30 * TICK_HZ && auto.sim.getSnapshot().phase === 'active'; i++) auto.step();
  const code = encodeReplayShare(createReplayRecord(auto.sim));
  if (!code) return;
  location.href = `./replay.html?from=history#${new URLSearchParams({ code, sample: '1' })}`;
});
function replayControls(): NodeListOf<HTMLInputElement | HTMLButtonElement | HTMLSelectElement> {
  return document.querySelectorAll('#record-jumps button, #highlight-nav button, #transport button, #timeline, #history-speed');
}
function clearRecord(): void {
  historyLayout?.clearSummary();
  player = null; playing = false; previousSnapshot = null; mergeEvents = []; causeStop = null; highlightGroups = [];
  canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  for (const id of ['score', 'heat', 'time', 'event-context', 'cause-context', 'cause', 'highlights', 'timeline-markers', 'timeline-window', 'selected-highlight', 'cause-availability', 'sample-name', 'record-size']) element(id).replaceChildren();
  timeline.min = '0'; timeline.max = '0'; timeline.value = '0'; timeline.removeAttribute('aria-valuetext');
  replayControls().forEach((control) => { control.disabled = true; });
  playButton.textContent = '再生';
}
// Canvas 自身を監視すると、枠線を引いた幅で縮み続けるため親の幅で決める。
let boardWidth = 0;
new ResizeObserver(() => {
  const width = canvas.parentElement!.clientWidth;
  if (width === boardWidth) return;
  boardWidth = width;
  renderer.resize(width); draw();
}).observe(canvas.parentElement!);
function frame(now: number): void {
  if (player && playing) {
    fractionalTicks += Math.min((now - lastTime) / 1000, .1) * TICK_HZ * speed;
    const ticks = Math.floor(fractionalTicks);
    fractionalTicks -= ticks;
    if (ticks) {
      const before = player.snapshot();
      player.step(causeStop === null ? ticks : Math.min(ticks, causeStop - player.tick));
      if (player.events.some((event) => event.kind === 'merge' || event.kind === 'supernova')) {
        previousSnapshot = before; mergeEvents = player.events;
      }
      if (causeStop !== null && player.tick >= causeStop) { playing = false; causeStop = null; setPlaybackSpeed(chosenSpeed); status.textContent = showingCause ? '熱が上がり始めた直後です。' : '見どころの直後です。'; }
      if (player.tick === player.endTick) { playing = false; setPlaybackSpeed(chosenSpeed); status.textContent = '記録の最後です。もう一度再生できます。'; }
      draw();
    }
  }
  lastTime = now;
  requestAnimationFrame(frame);
}
// 非表示のタブで時間を飛ばさず、帰ってきた時も同じ場所から再生する。
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) { playing = false; causeStop = null; setPlaybackSpeed(chosenSpeed); showPausedStatus(); draw(); }
});
renderer.resize(Math.min(620, BOARD_SIZE));
function openSharedLink(): boolean {
  if (historyView) {
    const codex = new URLSearchParams(location.hash.slice(1)).has('codex');
    const href = codex ? codexReturnHref(location.hash) : historyReturnHref(location.hash);
    document.querySelectorAll<HTMLAnchorElement>('[data-history-only]').forEach(link => {
      link.href = href; link.textContent = codex ? '図鑑へ戻る' : '記録へ戻る';
    });
  }
  const parameters = new URLSearchParams(location.hash.slice(1));
  const code = parameters.get('code');
  if (code === null) {
    if (!historyView) return false;
    preparation?.abort(); preparation = null; busy(false); clearRecord();
    historyLayout?.showError('再生する記録がありません。記録へ戻って、もう一度開いてください。');
    return true;
  }
  void openRecord(code, parameters.get('sample') === '1' ? '自動で遊んだ見本のプレイ' : historyView ? '記録したプレイ' : '共有コードで受け取ったプレイ');
  return true;
}
window.addEventListener('hashchange', () => {
  // 同じページ内の履歴リンクでも、保存操作を持たない入口から初期化し直す。
  if (readReplayPageContext(location.hash, location.search).fromHistory !== historyView) { location.reload(); return; }
  if (!openSharedLink()) sample(false);
});
const handoff = readReplayHandoff();
const sharedLink = openSharedLink();
if (!sharedLink && handoff) {
  void openRecord(handoff.record, '結果から開いたプレイ').then((opened) => {
    if (!opened || !player) return;
    if (new URLSearchParams(location.search).get('cause') === '1' && player.cause) { causeButton.click(); return; }
    const h = player.highlights.find((item) => item.tick === handoff.tick);
    if (h) playHighlight(h); else seek(handoff.tick);
  });
} else if (!sharedLink) {
  if (new URLSearchParams(location.search).get('from') === 'result') {
    status.textContent = '記録を引き継げませんでした。結果のページからもう一度開いてください。';
  } else sample(false);
}
requestAnimationFrame(frame);
