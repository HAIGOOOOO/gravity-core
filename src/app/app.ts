// アプリの進行役（リーダー担当）。状態の切り替え、時間の管理、各担当の部品の受け渡しをする。
// ルールは src/game/、見た目は各担当の部品が持つ。ここでは判定や描画をしない。

import type {
  AimView,
  AppState,
  DailyOverlaySummary,
  GameMode,
  HudMeta,
  OverlayData,
  ResultView,
  RunRecord,
  SaveDataV1,
  UiIntent,
} from '../contracts/app';
import type { GameEvent, GameSnapshot, LaunchCommand, SimulationPort } from '../contracts/game';
import { createAudioManager } from '../audio';
import { createEffectsLayer } from '../effects';
import {
  CORE_PULSE_TAP_RADIUS,
  DT,
  GAMEOVER_SECONDS,
  HEAT_STATE_LIMITS,
  MAX_FRAME_SECONDS,
  MAX_STEPS_PER_FRAME,
  TICK_HZ,
  TIER_NAMES,
} from '../game/constants';
import {
  SPRINT_DURATION_SECONDS,
  isSprintTimeUp,
  normalizeGameMode,
  sprintTimeLeftSeconds,
} from '../game/modes';
import { chainMultiplier, createSimulation } from '../game/simulation';
import { clientToLogical } from '../shared/coords';
import { createTimeGovernor } from '../shared/time';
import { createPointerInput } from '../input';
import { createBoardRenderer } from '../render';
import { createReplayCapture, type CapturedReplay, type ReplayRecord } from '../replay';
import { encodeReplayShare } from '../share';
import { createSpecialHints } from './special-hints';
import { bestRunForRules, createRankingStore, createRunRecorder, createRunStore, createSaveStore, runsForRules } from '../storage';
import { createHud, createLayout, createOverlays } from '../ui';
import { SPECIAL_HINTS, STRINGS, resultText } from '../ui/strings';
import { resultGoal } from './result-goal';
import { createCodexStore } from '../meta/codex';
import { createDailyChallenge, type DailyRun } from '../meta/daily';
import { createMissionStore } from '../meta/missions';

const GAME_VERSION = '0.1.0';

function newSeed(): number {
  const fromUrl = new URLSearchParams(location.search).get('seed');
  if (fromUrl !== null && /^\d+$/.test(fromUrl)) return Number(fromUrl) >>> 0;
  return (Date.now() ^ (performance.now() * 1000)) >>> 0;
}

/** startApp が外へ見せる口。再生・共有の画面（担当 B）はここから最後のプレイを受け取る。 */
export type AppHandle = {
  /** いちばん最近終わったプレイの再生の記録（シードと入力ログ）。まだ 1 回も終わっていなければ null */
  lastReplay(): ReplayRecord | null;
  /** 同じプレイの見どころ・負けた原因と、再計算なしの再生（docs/review/B.md の 0）。まだ無ければ null */
  lastCapture(): CapturedReplay | null;
};

export function startApp(): AppHandle {
  const appRoot = document.getElementById('app')!;
  const boardWrap = document.getElementById('board-wrap')!;
  const boardCanvas = document.getElementById('board') as HTMLCanvasElement;
  const effectsCanvas = document.getElementById('effects') as HTMLCanvasElement;

  const saveStore = createSaveStore();
  const ranking = createRankingStore(saveStore);
  let save: SaveDataV1 = saveStore.load();

  const renderer = createBoardRenderer(boardCanvas);
  const effects = createEffectsLayer(effectsCanvas, boardWrap);
  const audio = createAudioManager();
  const hud = createHud(document.getElementById('hud')!, onIntent);
  const overlays = createOverlays(document.getElementById('overlay-root')!, onIntent);

  const metaStorage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();

  let state: AppState = 'title';
  let selectedMode: GameMode = 'classic';
  let activeDailyRun: DailyRun | null = null;
  let sim: SimulationPort = createSimulation(newSeed());
  let prev: GameSnapshot = sim.getSnapshot();
  // 終わったプレイの入力ログを捨てずに持つ（保存の形は docs/review/B.md の 11 で決める。今はメモリの中だけ）
  let lastReplay: ReplayRecord | null = null;
  // 遊んでいる間に出来事と保存点を貯め、結果の時に物理を回し直さない（担当 B の createReplayCapture）
  let capture: ReturnType<typeof createReplayCapture> | null = null;
  // 担当 B の記録 11: 履歴・詳しい統計・再生を同じ ID で 1 件に保存する。終了の直後に 1 回だけ add する
  const runStore = createRunStore();
  const dailyChallenge = createDailyChallenge(metaStorage);
  const missionStore = createMissionStore(metaStorage);

  // 方針 版12 ⓪: 自己ベストと次の目標は今のルールの記録だけで比べる（担当 B の rule-scores）。
  // 全期間の save.bestScore と過去の記録は書き換えない。読み込み前は null で、0 点と決めつけない
  let ruleBest: { score: number; records: RunRecord[] } | null = null;
  function refreshRuleBest(): void {
    const runs = runStore.load().runs;
    ruleBest = {
      score: bestRunForRules(runs)?.detail.score ?? 0,
      records: runsForRules(runs).flatMap((entry) => (entry.record ? [entry.record] : [])),
    };
  }
  void runStore.ready().then(refreshRuleBest, refreshRuleBest).then(() => {
    // 入口が出ていればその「最高」だけ書き直す（遊び方や設定を開いている時は閉じない）
    if (overlays.current() === 'title') overlays.show('title', overlayData());
  }).catch(() => undefined);

  /** 指定モードの記録一覧を返す */
  function recordsForMode(mode: GameMode): RunRecord[] {
    const source = ruleBest ? ruleBest.records : save.records;
    return source.filter((entry) => normalizeGameMode(entry.mode) === mode);
  }

  /** 指定モードの最高スコアを返す（classic は読み込み前のみ save.bestScore で補完） */
  function bestScoreForMode(mode: GameMode): number {
    const records = recordsForMode(mode);
    let best = records.reduce((max, entry) => Math.max(max, entry.score), 0);
    if (mode === 'classic' && !ruleBest) {
      best = Math.max(best, save.bestScore);
    } else if (mode === 'daily') {
      for (const entry of dailyChallenge.history()) {
        if (entry.score > best) best = entry.score;
      }
    }
    return best;
  }

  function modeBestScores(): Record<GameMode, number> {
    return {
      classic: bestScoreForMode('classic'),
      sprint: bestScoreForMode('sprint'),
      daily: bestScoreForMode('daily'),
    };
  }

  function dailySummary(): DailyOverlaySummary {
    const info = dailyChallenge.info(Date.now());
    return {
      dateKey: info.dateKey,
      streak: info.streak,
      officialDone: info.officialDone,
      todayScore: info.official?.score ?? null,
    };
  }

  const shownBest = (): number => bestScoreForMode(selectedMode);
  const runRecorder = createRunRecorder();
  // 図鑑（担当 B の題目 3）: 1 プレイの出来事をためて、盤面と一緒に渡す。
  // 発見の tick は出来事の tick なので、渡すのは 0.5 秒ごとと終わりの時でよい
  const codex = createCodexStore(metaStorage);
  let codexEvents: GameEvent[] = [];
  let codexFedTick = -Infinity;
  // 図鑑の「初めて出会ったプレイ」と、結果の記録 ID を同じにする（再生へ飛ぶ入口に使う）
  let runId = '';
  let runIndex = 1;
  function feedCodex(force: boolean, announce = true): void {
    const snap = sim.getSnapshot();
    if (!force && snap.tick - codexFedTick < TICK_HZ / 2) return;
    codexFedTick = snap.tick;
    const found = codex.feed(codexEvents, snap, { runIndex, nowMs: Date.now(), recordId: runId });
    const bodies = found.filter((entry) => entry.category === 'body');
    if (announce && bodies.length > 0) hud.showToast(STRINGS.codexFound(bodies.map((entry) => entry.name).join('・')), 3);
  }
  let lastCapture: CapturedReplay | null = null;
  let acc = 0;
  // 特殊天体の説明は種類ごとに 1 回だけ（担当 B の save.hints とは別の保存）
  const specialHints = createSpecialHints();
  const timeGovernor = createTimeGovernor();
  let last = performance.now();
  let timeSeconds = 0;
  let aim: AimView | null = null;
  let pendingLaunch: LaunchCommand | null = null;
  let endingLeft = 0;
  let result: ResultView | undefined;

  const reducedMotion = () =>
    save.settings.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const overlayData = (): OverlayData => ({
    bestScore: shownBest(),
    settings: save.settings,
    playerName: save.playerName,
    mode: selectedMode,
    modeBestScores: modeBestScores(),
    daily: dailySummary(),
    ...(result ? { result } : {}),
  });

  function persist(): void {
    saveStore.save(save);
  }

  function applySettings(): void {
    audio.setSettings(save.settings);
    effects.setReducedMotion(reducedMotion());
    hud.setSfxOn(save.settings.sfx);
  }

  const input = createPointerInput(boardCanvas, {
    getSnapshot: () => sim.getSnapshot(),
    predict: (command) => sim.predict(command),
    onAim(next) {
      aim = next;
    },
    onLaunch(command) {
      if (state !== 'playing') return;
      const res = sim.submitLaunch(command);
      // 待ち時間中に離した場合は、待ち時間が明けた瞬間に撃つ（先行入力は 1 件まで）
      if (!res.accepted && res.reason === 'cooldown') pendingLaunch = command;
    },
  });

  // 核タップで重力崩壊コア・パルスを発動（CORE_PULSE_TAP_RADIUS < AIM_MIN_RADIUS のため照準と競合しない）
  boardCanvas.addEventListener('pointerdown', (e) => {
    if (state !== 'playing' || e.button !== 0) return;
    const p = clientToLogical(boardCanvas, e.clientX, e.clientY);
    if (Math.hypot(p.x, p.y) <= CORE_PULSE_TAP_RADIUS) {
      sim.triggerCorePulse?.();
    }
  });

  createLayout(appRoot, (size) => {
    input.cancel();
    renderer.resize(size);
    effects.resize(size);
  });

  function setState(next: AppState): void {
    state = next;
    input.setEnabled(next === 'playing');
    if (next === 'playing') {
      overlays.show(null, overlayData());
      audio.resume();
      last = performance.now();
      acc = 0;
    } else if (next === 'paused') {
      audio.suspend();
      overlays.show('paused', overlayData());
    } else if (next === 'title') {
      overlays.show('title', overlayData());
    } else if (next === 'result') {
      overlays.show('result', overlayData());
    }
  }

  function startRun(): void {
    // モードに応じたシードを決定（DAILY は日替わり固定シード）
    let seed: number;
    if (selectedMode === 'daily') {
      activeDailyRun = dailyChallenge.begin(Date.now());
      seed = activeDailyRun.seed;
    } else {
      activeDailyRun = null;
      seed = newSeed();
    }
    capture = createReplayCapture(seed);
    runRecorder.reset();
    sim = capture.simulation;
    runId = crypto.randomUUID();
    runIndex = runStore.load().runs.filter((entry) => !entry.sample).length + 1;
    codexEvents = [];
    codexFedTick = -Infinity;
    // 始まりの盤面（小さい天体）は知らせない。始め方の案内と重ねない
    feedCodex(true, false);
    prev = sim.getSnapshot();
    aim = null;
    pendingLaunch = null;
    result = undefined;
    effects.clear();
    timeGovernor.reset();
    audio.setCritical(false);
    setState('playing');
    if (!save.hints.firstMergeDone) hud.showToast(STRINGS.hintStart, 6);
  }

  function finishRun(sprintCompleted = false): void {
    const snap = sim.getSnapshot();
    const nowMs = Date.now();
    const record: RunRecord = {
      id: runId || crypto.randomUUID(),
      name: save.playerName,
      score: snap.score,
      bestTier: snap.bestTierThisRun,
      maxChain: snap.stats.maxChain,
      seconds: snap.tick / TICK_HZ,
      launches: snap.stats.launches,
      merges: snap.stats.merges,
      supernovas: snap.stats.supernovas,
      seed: snap.seed,
      playedAt: new Date(nowMs).toISOString(),
      gameVersion: GAME_VERSION,
      mode: selectedMode,
    };
    // 今回の分を足す前の、同じモードの最高と記録で比べる
    const beforeScore = bestScoreForMode(selectedMode);
    const beforeRecords = recordsForMode(selectedMode);
    const isBest = record.score > beforeScore;

    if (selectedMode === 'daily' && activeDailyRun) {
      dailyChallenge.completeOfficial(activeDailyRun, { score: record.score, endedAtMs: nowMs });
    }

    feedCodex(true, false);
    // 終了時のミッション判定（SPRINT 完走・DAILY 完了・連続日数など）
    const dailyInfo = selectedMode === 'daily' ? dailyChallenge.info(nowMs) : null;
    const unlockedEnd = missionStore.feed({
      mode: selectedMode,
      snapshot: snap,
      events: [],
      runEnded: true,
      sprintCompleted,
      dailyCompleted: selectedMode === 'daily',
      dailyStreak: dailyInfo?.streak ?? 0,
      nowMs,
    });
    for (const mission of unlockedEnd) {
      hud.showMissionToast?.(mission.code, mission.title, mission.accentTier);
    }

    result = {
      record,
      isBest,
      rank: null,
      goal: resultGoal(record, beforeScore, beforeRecords),
      ...(sprintCompleted ? { sprintCompleted: true } : {}),
    };
    lastCapture = capture ? capture.finish() : null;
    lastReplay = lastCapture ? lastCapture.record : null;
    if (lastReplay) {
      const detail = runRecorder.finish(snap, { id: record.id, playedAt: record.playedAt, gameVersion: record.gameVersion });
      // 保存に失敗しても遊びは止めない（store は失敗をページ内に持ち、次の保存で書き直す）
      void runStore.add({ record, detail, replay: lastReplay, final: snap })
        .then(() => { if (ruleBest) refreshRuleBest(); })
        .catch(() => undefined);
    }
    void ranking.submit(record, sim.getInputLog()).then(({ rank }) => {
      const hints = save.hints;
      save = saveStore.load();
      save.hints = hints;
      persist();
      if (result) result = { ...result, rank };
      if (state === 'result') overlays.show('result', overlayData());
    });
    if (isBest) audio.play('bestScore');
  }

  function handleEvents(events: readonly GameEvent[], before: GameSnapshot): void {
    if (events.length === 0) return;
    const snap = sim.getSnapshot();
    effects.handleEvents(events, snap);
    renderer.handleEvents?.(events);
    audio.handleEvents(events, snap);

    // プレイ中イベントから観測ミッションを判定し、新規達成のみ計器トーストを出す
    const unlocked = missionStore.feed({
      mode: selectedMode,
      snapshot: snap,
      events,
      nowMs: Date.now(),
    });
    for (const mission of unlocked) {
      hud.showMissionToast?.(mission.code, mission.title, mission.accentTier);
    }

    for (const e of events) {
      if (e.kind === 'merge' || e.kind === 'supernova') {
        if (!save.hints.firstMergeDone) {
          save.hints.firstMergeDone = true;
          persist();
        } else if (!save.hints.throwShown && snap.stats.merges >= 3) {
          save.hints.throwShown = true;
          persist();
          hud.showToast(STRINGS.hintThrow, 5);
        }
        if ((e.chain ?? 1) >= 2) {
          hud.showChain(e.chain!);
          if (!save.hints.chainShown) {
            save.hints.chainShown = true;
            persist();
            hud.showToast(STRINGS.hintChain, 4);
          }
        }
      } else if (e.kind === 'overLimitStart' && !save.hints.limitShown) {
        save.hints.limitShown = true;
        persist();
        hud.showToast(STRINGS.hintLimit, 5);
      } else if (e.kind === 'gameOver') {
        input.setEnabled(false);
        state = 'ending';
        endingLeft = reducedMotion() ? 0 : GAMEOVER_SECONDS;
        effects.playGameOver();
        audio.setCritical(false);
        finishRun(false);
      }
    }
    if (before.heat < HEAT_STATE_LIMITS[1] && snap.heat >= HEAT_STATE_LIMITS[1]) hud.showToast(STRINGS.hintOverheat);
    if (state === 'playing') audio.setCritical(snap.heat >= HEAT_STATE_LIMITS[2]);
  }

  function currentHudMeta(snap: GameSnapshot): HudMeta {
    if (selectedMode === 'sprint') {
      return {
        mode: 'sprint',
        timeLeftSeconds: sprintTimeLeftSeconds(snap.tick),
        timeLimitSeconds: SPRINT_DURATION_SECONDS,
      };
    }
    if (selectedMode === 'daily') {
      return {
        mode: 'daily',
        dailyDateKey: activeDailyRun?.dateKey ?? dailyChallenge.info(Date.now()).dateKey,
      };
    }
    return { mode: 'classic' };
  }

  function frame(now: number): void {
    const delta = Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
    last = now;

    if (state === 'playing' || state === 'title') {
      // ヒットストップとスロー: 演出が頼んだ速さを、上限をかけてから計算の時間に掛ける
      const scale = state === 'playing' ? timeGovernor.apply(effects.timeScale?.() ?? 1, delta) : 1;
      timeSeconds += delta * scale;
      acc += delta * scale;
      let steps = 0;
      while (acc >= DT && steps < MAX_STEPS_PER_FRAME && (state === 'playing' || state === 'title')) {
        if (state === 'playing' && pendingLaunch && sim.getSnapshot().launchCooldownLeftSeconds <= 0) {
          sim.submitLaunch(pendingLaunch);
          pendingLaunch = null;
        }
        prev = sim.getSnapshot();
        const events = sim.stepFixed();
        // タイトルの後ろで動かしている盤面は見せるだけ（演出も記録もしない）
        if (state === 'playing') {
          // 終了の出来事は handleEvents の中で finishRun を呼ぶので、先に数えておく
          runRecorder.feed(events);
          for (const event of events) codexEvents.push(event);
          handleEvents(events, prev);
          // SPRINT 90s の制限時間到達で完走終了へ遷移する
          if (state === 'playing' && selectedMode === 'sprint' && isSprintTimeUp(sim.getSnapshot().tick)) {
            input.setEnabled(false);
            state = 'ending';
            endingLeft = reducedMotion() ? 0 : GAMEOVER_SECONDS;
            audio.setCritical(false);
            finishRun(true);
          }
        }
        acc -= DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) acc = 0;
      if (state === 'playing') {
        effects.update(delta);
        feedCodex(false);
      }
    } else if (state === 'ending') {
      timeSeconds += delta;
      effects.update(delta);
      endingLeft -= delta;
      if (endingLeft <= 0) setState('result');
    }

    const curr = sim.getSnapshot();
    if (state === 'playing') {
      const fresh = specialHints.take(curr.nextKinds);
      if (fresh.length > 0) hud.showToast(fresh.map((kind) => SPECIAL_HINTS[kind]).join('　'), 5);
      if (specialHints.takeCorePulseReady(curr.corePulse?.ready === true)) {
        hud.showToast('核タップ / Space で重力崩壊パルス', 4.5);
      }
    }
    renderer.draw({
      prev,
      curr,
      alpha: state === 'playing' || state === 'title' ? Math.min(1, acc / DT) : 1,
      timeSeconds,
      aim: state === 'playing' ? aim : null,
      reducedMotion: reducedMotion(),
      aimGuide: save.settings.aimGuide,
      dimmed: state === 'paused' || state === 'result',
    });
    effects.draw();
    hud.update(curr, shownBest(), currentHudMeta(curr));
    requestAnimationFrame(frame);
  }

  function onIntent(intent: UiIntent): void {
    if (intent.kind !== 'settingsChanged' && intent.kind !== 'rename') audio.play('button');
    switch (intent.kind) {
      case 'start':
        audio.unlock();
        startRun();
        break;
      case 'selectMode':
        selectedMode = intent.mode;
        if (overlays.current() === 'title') {
          overlays.show('title', overlayData());
        }
        break;
      case 'restart':
        startRun();
        break;
      case 'pause':
        if (state === 'playing') setState('paused');
        break;
      case 'resume':
        if (state === 'paused') setState('playing');
        break;
      case 'backToTitle':
        activeDailyRun = null;
        sim = createSimulation(newSeed());
        prev = sim.getSnapshot();
        result = undefined;
        effects.clear();
        audio.setCritical(false);
        setState('title');
        break;
      case 'openRanking':
        location.href = state === 'result' ? 'ranking.html?from=result' : 'ranking.html';
        break;
      case 'openHistory':
        // 担当 B の履歴の部品（src/meta/history.ts）を別ページで開く。終了直後の保存は add の中で順に待たれる
        location.href = 'history.html';
        break;
      case 'openCodex':
        location.href = 'codex.html';
        break;
      case 'toggleSfx':
        save.settings = { ...save.settings, sfx: !save.settings.sfx };
        persist();
        applySettings();
        break;
      case 'settingsChanged':
        save.settings = intent.settings;
        persist();
        applySettings();
        break;
      case 'rename': {
        const name = intent.name.trim().slice(0, 12) || 'PLAYER';
        save.playerName = name;
        persist();
        if (result) {
          result = { ...result, record: { ...result.record, name } };
          void ranking.rename(result.record.id, name);
        }
        break;
      }
      case 'clearRecords':
        void ranking.clear().then(() => {
          const hints = save.hints;
          save = saveStore.load();
          save.hints = hints;
          if (overlays.current()) overlays.show(overlays.current(), overlayData());
        });
        break;
      case 'copyResult':
        if (result) {
          const r = result.record;
          // 同じプレイを再現できる受け取りページ（担当 B の dev/share.html）のリンクを添える。
          const code = lastReplay ? encodeReplayShare(lastReplay) : '';
          const link = code ? `
${new URL(`./dev/share.html#code=${code}`, location.href).href}` : '';
          navigator.clipboard?.writeText(resultText(r.score, TIER_NAMES[r.bestTier]!, r.maxChain) + link).catch(() => {});
        }
        break;
    }
  }

  window.addEventListener('keydown', (e) => {
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (typing) return;
    if (e.key === 'Escape') {
      if (aim) input.cancel();
      else if (state === 'playing') onIntent({ kind: 'pause' });
      else if (state === 'paused' && overlays.current() === 'paused') onIntent({ kind: 'resume' });
    } else if (e.key === 'p' || e.key === 'P') {
      if (state === 'playing') onIntent({ kind: 'pause' });
      else if (state === 'paused') onIntent({ kind: 'resume' });
    } else if (e.key === 'm' || e.key === 'M') {
      onIntent({ kind: 'toggleSfx' });
    } else if (e.key === ' ' && state === 'playing' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      sim.triggerCorePulse?.();
    } else if ((e.key === ' ' || e.key === 'Enter') && !(e.target instanceof HTMLButtonElement)) {
      if (state === 'paused') onIntent({ kind: 'resume' });
      else if (state === 'result') onIntent({ kind: 'restart' });
    }
  });

  const autoPause = () => {
    if (state === 'playing') setState('paused');
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) autoPause();
  });
  window.addEventListener('blur', autoPause);
  boardCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  applySettings();
  setState('title');
  requestAnimationFrame(frame);
  return { lastReplay: () => lastReplay, lastCapture: () => lastCapture };
}

// 連鎖の倍率は HUD（担当 D）からも使えるように出しておく
export { chainMultiplier };
