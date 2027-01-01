// アプリの進行役（リーダー担当）。状態の切り替え、時間の管理、各担当の部品の受け渡しをする。
// ルールは src/game/、見た目は各担当の部品が持つ。ここでは判定や描画をしない。

import type {
  AimView,
  AppState,
  DailyOverlaySummary,
  GameMode,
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
import { createBoothIdleGuard, isBoothMode, withBoothParam } from './booth-idle';
import { confirmOfficialDailyRun } from './daily-flow';
import { createSafeRunId, tryCreateCryptoRunId } from './run-id';
import { createSpecialHints } from './special-hints';
import { bestRunForRules, createRankingStore, createRunRecorder, createRunStore, createSaveStore, runsForRules } from '../storage';
import { createHud, createLayout, createOverlays } from '../ui';
import type { AppHudMeta, DailyResultBanner, DailyTitlePanelState } from '../ui/daily-ui';
import { SPECIAL_HINTS, STRINGS, resultText } from '../ui/strings';
import { resultGoal } from './result-goal';
import { createCodexStore } from '../meta/codex';
import { createDailyChallenge, type DailyRun } from '../meta/daily';
import {
  buildDailyComparisonRows,
  DAILY_LEDGER_KEY,
  DAILY_LEGACY_KEY,
  DAILY_STATUS_MESSAGES,
} from '../meta/daily-replay';
import { createMissionStore } from '../meta/missions';
import { createUnlockStore } from '../meta/unlocks-store';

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
  const boothMode = isBoothMode(location.search);

  const saveStore = createSaveStore();
  const ranking = createRankingStore(saveStore);
  let save: SaveDataV1 = saveStore.load();

  const metaStorage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();

  const renderer = createBoardRenderer(boardCanvas);
  const effects = createEffectsLayer(effectsCanvas, boardWrap);
  const audio = createAudioManager();
  const hud = createHud(document.getElementById('hud')!, onIntent);

  let state: AppState = 'title';
  let selectedMode: GameMode = 'classic';
  let activeDailyRun: DailyRun | null = null;
  let isStartingRun = false;
  let dailyTitleNotice = '';
  let dailyUncertain = false;
  let pausedNotice = '';
  let dailyResultBanner: DailyResultBanner | null = null;
  let displayedDailyDateKey = '';
  let inspectingDaily = false;
  let dailyChangedWhileBusy = false;

  let sim: SimulationPort = createSimulation(newSeed());
  let prev: GameSnapshot = sim.getSnapshot();
  let lastReplay: ReplayRecord | null = null;
  let capture: ReturnType<typeof createReplayCapture> | null = null;
  const runStore = createRunStore();
  const dailyChallenge = createDailyChallenge(metaStorage);
  const missionStore = createMissionStore(metaStorage);
  const unlockStore = createUnlockStore();

  // 方針 版12 ⓪: 自己ベストと次の目標は今のルールの記録だけで比べる（担当 B の rule-scores）。
  let ruleBest: { score: number; records: RunRecord[] } | null = null;
  function refreshRuleBest(): void {
    const runs = runStore.load().runs;
    ruleBest = {
      score: bestRunForRules(runs)?.detail.score ?? 0,
      records: runsForRules(runs).flatMap((entry) => (entry.record ? [entry.record] : [])),
    };
  }
  void runStore.ready().then(refreshRuleBest, refreshRuleBest).then(() => {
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

  function dailySummary(nowMs = Date.now()): DailyOverlaySummary {
    const info = dailyChallenge.info(nowMs);
    return {
      dateKey: info.dateKey,
      streak: info.streak,
      officialDone: info.officialDone,
      todayScore: info.official?.score ?? null,
    };
  }

  function buildDailyTitlePanel(): DailyTitlePanelState {
    const nowMs = Date.now();
    const info = dailyChallenge.info(nowMs);
    displayedDailyDateKey = info.dateKey;
    const status = dailyChallenge.status();
    return {
      dateKey: info.dateKey,
      status,
      statusMessage: DAILY_STATUS_MESSAGES[status],
      notice: dailyTitleNotice,
      officialStarted: info.officialStarted,
      officialDone: info.officialDone,
      todayScore: info.official?.score ?? null,
      streak: info.streak,
      starting: isStartingRun,
      comparison: buildDailyComparisonRows(dailyChallenge, runStore, nowMs, { booth: boothMode }),
    };
  }

  const overlays = createOverlays(document.getElementById('overlay-root')!, onIntent, {
    getDailyTitle: buildDailyTitlePanel,
    getDailyResult: () => dailyResultBanner,
    isDailyUncertain: () => dailyUncertain,
    getPausedNotice: () => pausedNotice,
    onStartDailyPractice: () => {
      audio.play('button');
      audio.unlock();
      void startRun({ dailyPractice: true });
    },
    onReverifyDaily: () => {
      audio.play('button');
      void reverifyActiveDaily();
    },
  });

  const shownBest = (): number => bestScoreForMode(selectedMode);
  const runRecorder = createRunRecorder();
  const codex = createCodexStore(metaStorage);
  let codexEvents: GameEvent[] = [];
  let codexFedTick = -Infinity;
  let runId = '';
  let runIndex = 1;
  let sendUnlock: ((snapshot: GameSnapshot) => Promise<void>) | null = null;

  function flushUnlocks(snap: GameSnapshot = sim.getSnapshot()): void {
    const sender = sendUnlock;
    if (!sender) return;
    void sender(snap);
  }

  function feedCodex(force: boolean, announce = true): void {
    const snap = sim.getSnapshot();
    if (!force && snap.tick - codexFedTick < TICK_HZ / 2) return;
    codexFedTick = snap.tick;
    const found = codex.feed(codexEvents, snap, { runIndex, nowMs: Date.now(), recordId: runId });
    const bodies = found.filter((entry) => entry.category === 'body');
    if (announce && bodies.length > 0) hud.showToast(STRINGS.codexFound(bodies.map((entry) => entry.name).join('・')), 3);
    // 読み物の投数も図鑑と同じ 0.5 秒間隔と強制更新時に送る
    flushUnlocks(snap);
  }

  let lastCapture: CapturedReplay | null = null;
  let acc = 0;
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
      if (res.accepted) {
        flushUnlocks(sim.getSnapshot());
      } else if (res.reason === 'cooldown') {
        // 待ち時間中に離した場合は、待ち時間が明けた瞬間に撃つ（先行入力は 1 件まで）
        pendingLaunch = command;
      }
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
      flushUnlocks();
      audio.suspend();
      overlays.show('paused', overlayData());
    } else if (next === 'title') {
      overlays.show('title', overlayData());
    } else if (next === 'result') {
      overlays.show('result', overlayData());
    }
  }

  function interruptOfficialToTitle(reasonMessage: string): void {
    flushUnlocks();
    sendUnlock = null;
    activeDailyRun = null;
    dailyUncertain = false;
    pausedNotice = '';
    dailyTitleNotice = reasonMessage;
    selectedMode = 'daily';
    sim = createSimulation(newSeed());
    prev = sim.getSnapshot();
    aim = null;
    pendingLaunch = null;
    result = undefined;
    dailyResultBanner = null;
    effects.clear();
    audio.setCritical(false);
    setState('title');
  }

  async function inspectActiveDaily(): Promise<void> {
    if (!activeDailyRun || activeDailyRun.mode !== 'official') return;
    if (state !== 'playing' && state !== 'paused') return;
    if (inspectingDaily) {
      dailyChangedWhileBusy = true;
      return;
    }
    inspectingDaily = true;
    const run = activeDailyRun;
    try {
      let reservationState;
      do {
        dailyChangedWhileBusy = false;
        reservationState = await dailyChallenge.inspectReservation(run);
      } while (dailyChangedWhileBusy && activeDailyRun === run);

      if (activeDailyRun !== run || (state !== 'playing' && state !== 'paused')) return;

      if (reservationState === 'owned') {
        if (dailyUncertain) {
          dailyUncertain = false;
          pausedNotice = '本番の予約を確認しました。続けられます。';
          if (state === 'paused' && overlays.current() === 'paused') {
            overlays.show('paused', overlayData());
          }
        }
        return;
      }

      if (reservationState === 'unknown') {
        dailyUncertain = true;
        pausedNotice = '本番の予約を確認できません。保存先を確認してから「予約を再確認する」を押してください。';
        if (state === 'playing') {
          setState('paused');
        } else if (state === 'paused' && overlays.current() === 'paused') {
          overlays.show('paused', overlayData());
        }
        return;
      }

      const reason =
        reservationState === 'completed'
          ? 'この本番はすでに記録されています。'
          : reservationState === 'otherCompleted'
            ? 'この日の本番は別の記録で完了しました。'
            : `${run.dateKey} の本番を中断しました。別のタブで予約が変わりました。`;
      interruptOfficialToTitle(reason);
    } finally {
      inspectingDaily = false;
      if (dailyChangedWhileBusy && activeDailyRun?.mode === 'official') {
        dailyChangedWhileBusy = false;
        void inspectActiveDaily();
      }
    }
  }

  async function reverifyActiveDaily(): Promise<void> {
    if (!activeDailyRun || activeDailyRun.mode !== 'official') {
      dailyUncertain = false;
      pausedNotice = '';
      if (state === 'paused') setState('playing');
      return;
    }
    pausedNotice = '本番の予約を確認しています…';
    if (overlays.current() === 'paused') overlays.show('paused', overlayData());
    await inspectActiveDaily();
    if (!dailyUncertain && activeDailyRun && state === 'paused') {
      pausedNotice = '';
      setState('playing');
    }
  }

  async function handleDailyExternalChange(): Promise<void> {
    if (activeDailyRun?.mode === 'official' && (state === 'playing' || state === 'paused')) {
      await inspectActiveDaily();
      return;
    }
    dailyChallenge.refresh();
    await runStore.ready().catch(() => undefined);
    refreshRuleBest();
    if (overlays.current() === 'title') {
      overlays.show('title', overlayData());
    }
  }

  async function startRun(options: { dailyPractice?: boolean } = {}): Promise<void> {
    if (isStartingRun) return;
    const requestedMode = selectedMode;
    const startNowMs = Date.now();
    dailyTitleNotice = '';
    dailyUncertain = false;
    pausedNotice = '';
    dailyResultBanner = null;

    let seed: number;
    let nextRunId: string;
    let nextDailyRun: DailyRun | null = null;

    if (requestedMode === 'daily') {
      dailyChallenge.refresh();
      const info = dailyChallenge.info(startNowMs);
      const wantOfficial = !options.dailyPractice && dailyChallenge.status() === 'ready' && !info.officialStarted;

      if (wantOfficial) {
        const strictId = tryCreateCryptoRunId();
        if (!strictId) {
          dailyTitleNotice = DAILY_STATUS_MESSAGES.identity;
          if (overlays.current() === 'title') overlays.show('title', overlayData());
          return;
        }
        isStartingRun = true;
        if (overlays.current() === 'title') overlays.show('title', overlayData());
        try {
          const reserved = await dailyChallenge.reserve(startNowMs, strictId);
          if (!reserved) {
            dailyChallenge.refresh();
            dailyTitleNotice = dailyChallenge.status() === 'ready'
              ? '今日の本番はすでに始まっています。練習で遊べます。'
              : DAILY_STATUS_MESSAGES[dailyChallenge.status()];
            if (overlays.current() === 'title') overlays.show('title', overlayData());
            return;
          }
          nextDailyRun = reserved;
          nextRunId = strictId;
          seed = reserved.seed;
        } finally {
          isStartingRun = false;
        }
      } else {
        nextDailyRun = dailyChallenge.beginPractice(startNowMs);
        nextRunId = createSafeRunId();
        seed = nextDailyRun.seed;
      }
    } else {
      nextRunId = createSafeRunId();
      seed = newSeed();
    }

    // 前のプレイがあれば最新投数を送ってから切り替える
    if (state === 'playing' || state === 'paused') flushUnlocks();

    activeDailyRun = nextDailyRun;
    runId = nextRunId;
    capture = createReplayCapture(seed);
    runRecorder.reset();
    sim = capture.simulation;
    runIndex = runStore.load().runs.filter((entry) => !entry.sample).length + 1;
    sendUnlock = unlockStore.connect(runId);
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

    if (!save.hints.firstMergeDone) {
      // 最初の合体が起きるまで案内を残し、10 秒以内に迷わず 1 投目を撃てるようにする
      hud.showToast(STRINGS.hintStart, 0);
    }

    // 日替わり本番の直後にも一度だけ予約を再確認する（別タブ通知が届かなかった場合の保険）
    if (nextDailyRun?.mode === 'official') {
      const reservedRun = nextDailyRun;
      window.setTimeout(() => {
        if (activeDailyRun === reservedRun && !dailyUncertain && (state === 'playing' || state === 'paused')) {
          void inspectActiveDaily();
        }
      }, 300);
    }
  }

  function finishRun(sprintCompleted = false): void {
    const snap = sim.getSnapshot();
    const nowMs = Date.now();
    const finishedMode = selectedMode;
    const finishedDailyRun = activeDailyRun;
    const finishedRunId = runId || createSafeRunId();
    const finishedUnlockSender = sendUnlock;
    sendUnlock = null;

    const record: RunRecord = {
      id: finishedRunId,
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
      mode: finishedMode,
    };

    const beforeScore = bestScoreForMode(finishedMode);
    const beforeRecords = recordsForMode(finishedMode);
    const isBest = record.score > beforeScore;

    feedCodex(true, false);
    if (finishedUnlockSender) void finishedUnlockSender(snap);

    const isDailyOfficial = finishedMode === 'daily' && finishedDailyRun?.mode === 'official';
    const isDailyPractice = finishedMode === 'daily' && finishedDailyRun?.mode === 'practice';

    if (isDailyOfficial && finishedDailyRun) {
      dailyResultBanner = {
        runMode: 'official',
        dateKey: finishedDailyRun.dateKey,
        tone: 'saving',
        message: '本番の記録を保存しています…',
      };
    } else if (isDailyPractice && finishedDailyRun) {
      dailyResultBanner = {
        runMode: 'practice',
        dateKey: finishedDailyRun.dateKey,
        tone: 'practice',
        message: '練習プレイです。本番記録・連続日数には残りません。',
      };
      activeDailyRun = null;
    } else {
      dailyResultBanner = null;
      activeDailyRun = null;
    }

    // 終了時のミッション判定（DAILY 本番は確定後に別途反映し、練習は本番完了に含めない）
    const unlockedEnd = missionStore.feed({
      mode: finishedMode,
      snapshot: snap,
      events: [],
      runEnded: true,
      sprintCompleted,
      dailyCompleted: false,
      dailyStreak: 0,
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
      const detail = runRecorder.finish(snap, {
        id: record.id,
        playedAt: record.playedAt,
        gameVersion: record.gameVersion,
      });
      const bundle = { record, detail, replay: lastReplay, final: snap };

      if (isDailyOfficial && finishedDailyRun) {
        // 記録と再生を同じ ID で保存確認してから、日替わり本番を確定する
        void confirmOfficialDailyRun({
          daily: dailyChallenge,
          runStore,
          run: finishedDailyRun,
          bundle,
          endedAtMs: nowMs,
        }).then((outcome) => {
          if (outcome.kind === 'saved' || outcome.kind === 'savedNoReplay') {
            if (activeDailyRun === finishedDailyRun) activeDailyRun = null;
            refreshRuleBest();
            const streakSuffix = outcome.streak > 0 ? ` · ${STRINGS.dailyStreak(outcome.streak)}` : '';
            if (result && result.record.id === record.id) {
              dailyResultBanner = {
                runMode: 'official',
                dateKey: outcome.dateKey,
                tone: outcome.kind === 'saved' ? 'ok' : 'warn',
                message: `${outcome.message}${streakSuffix}`,
              };
            }
            const dailyMissions = missionStore.feed({
              mode: 'daily',
              snapshot: snap,
              events: [],
              runEnded: true,
              dailyCompleted: true,
              dailyStreak: outcome.streak,
              nowMs,
            });
            for (const mission of dailyMissions) {
              hud.showMissionToast?.(mission.code, mission.title, mission.accentTier);
            }
          } else {
            if (activeDailyRun === finishedDailyRun) activeDailyRun = null;
            if (result && result.record.id === record.id) {
              dailyResultBanner = {
                runMode: 'official',
                dateKey: outcome.dateKey,
                tone: 'error',
                message: outcome.message,
              };
            }
          }
          if (state === 'result' && result?.record.id === record.id) {
            overlays.show('result', overlayData());
          } else if (overlays.current() === 'title') {
            overlays.show('title', overlayData());
          }
        });
      } else {
        // 通常・SPRINT・DAILY 練習の保存（保存に失敗しても遊びは止めない）
        void runStore.add(bundle)
          .then(() => { if (ruleBest) refreshRuleBest(); })
          .catch(() => undefined);
      }
    } else if (isDailyOfficial && finishedDailyRun) {
      if (activeDailyRun === finishedDailyRun) activeDailyRun = null;
      dailyResultBanner = {
        runMode: 'official',
        dateKey: finishedDailyRun.dateKey,
        tone: 'error',
        message: 'プレイ記録を取得できなかったため、本番の結果は未確定です。',
      };
    }

    void ranking.submit(record, sim.getInputLog()).then(({ rank }) => {
      const hints = save.hints;
      const settings = save.settings;
      const playerName = save.playerName;
      save = saveStore.load();
      save.hints = hints;
      save.settings = settings;
      save.playerName = playerName;
      persist();
      if (result && result.record.id === record.id) {
        result = { ...result, rank };
        if (state === 'result') overlays.show('result', overlayData());
      }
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
          // 最初の合体が起きたら開始案内を消す
          hud.showToast('', 0);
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

  function currentHudMeta(snap: GameSnapshot): AppHudMeta {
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
        dailyDateKey: activeDailyRun?.dateKey ?? dailyResultBanner?.dateKey ?? dailyChallenge.info(Date.now()).dateKey,
        dailyRunMode: activeDailyRun?.mode ?? dailyResultBanner?.runMode,
      };
    }
    return { mode: 'classic' };
  }

  function frame(now: number): void {
    const delta = Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
    last = now;

    if (state === 'playing' || state === 'title') {
      const scale = state === 'playing' ? timeGovernor.apply(effects.timeScale?.() ?? 1, delta) : 1;
      timeSeconds += delta * scale;
      acc += delta * scale;
      let steps = 0;
      while (acc >= DT && steps < MAX_STEPS_PER_FRAME && (state === 'playing' || state === 'title')) {
        if (state === 'playing' && pendingLaunch && sim.getSnapshot().launchCooldownLeftSeconds <= 0) {
          const pendingRes = sim.submitLaunch(pendingLaunch);
          pendingLaunch = null;
          if (pendingRes.accepted) flushUnlocks(sim.getSnapshot());
        }
        prev = sim.getSnapshot();
        const events = sim.stepFixed();
        if (state === 'playing') {
          runRecorder.feed(events);
          for (const event of events) codexEvents.push(event);
          handleEvents(events, prev);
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

  function resetToTitle(): void {
    if (state === 'playing' || state === 'paused') flushUnlocks();
    sendUnlock = null;
    activeDailyRun = null;
    dailyUncertain = false;
    pausedNotice = '';
    dailyResultBanner = null;
    sim = createSimulation(newSeed());
    prev = sim.getSnapshot();
    aim = null;
    pendingLaunch = null;
    result = undefined;
    effects.clear();
    audio.setCritical(false);
    dailyChallenge.refresh();
    setState('title');
  }

  function onIntent(intent: UiIntent): void {
    if (intent.kind !== 'settingsChanged' && intent.kind !== 'rename') audio.play('button');
    switch (intent.kind) {
      case 'start':
        audio.unlock();
        void startRun();
        break;
      case 'selectMode':
        selectedMode = intent.mode;
        dailyTitleNotice = '';
        if (intent.mode === 'daily') dailyChallenge.refresh();
        if (overlays.current() === 'title') {
          overlays.show('title', overlayData());
        }
        break;
      case 'restart':
        audio.unlock();
        void startRun({ dailyPractice: selectedMode === 'daily' });
        break;
      case 'pause':
        if (state === 'playing') setState('paused');
        break;
      case 'resume':
        if (state === 'paused' && !dailyUncertain) setState('playing');
        break;
      case 'backToTitle':
        dailyTitleNotice = '';
        resetToTitle();
        break;
      case 'openRanking':
        location.href = withBoothParam(
          state === 'result' ? 'ranking.html?from=result' : 'ranking.html',
          boothMode,
        );
        break;
      case 'openHistory':
        location.href = withBoothParam('history.html', boothMode);
        break;
      case 'openCodex':
        location.href = withBoothParam('codex.html', boothMode);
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
      else if (state === 'paused' && overlays.current() === 'paused' && !dailyUncertain) onIntent({ kind: 'resume' });
    } else if (e.key === 'p' || e.key === 'P') {
      if (state === 'playing') onIntent({ kind: 'pause' });
      else if (state === 'paused' && !dailyUncertain) onIntent({ kind: 'resume' });
    } else if (e.key === 'm' || e.key === 'M') {
      onIntent({ kind: 'toggleSfx' });
    } else if (e.key === ' ' && state === 'playing' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      sim.triggerCorePulse?.();
    } else if ((e.key === ' ' || e.key === 'Enter') && !(e.target instanceof HTMLButtonElement)) {
      if (state === 'paused' && !dailyUncertain) onIntent({ kind: 'resume' });
      else if (state === 'result') onIntent({ kind: 'restart' });
    }
  });

  const autoPause = () => {
    if (state === 'playing') setState('paused');
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flushUnlocks();
      autoPause();
    } else {
      void handleDailyExternalChange();
    }
  });
  window.addEventListener('blur', () => {
    flushUnlocks();
    autoPause();
  });
  window.addEventListener('focus', () => {
    if (activeDailyRun?.mode === 'official' || dailyChallenge.status() !== 'ready' || overlays.current() === 'title') {
      void handleDailyExternalChange();
    }
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void handleDailyExternalChange();
  });
  window.addEventListener('pagehide', () => {
    flushUnlocks();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === DAILY_LEDGER_KEY || event.key === DAILY_LEGACY_KEY) {
      void handleDailyExternalChange();
    }
    if (event.key === null || event.key === unlockStore.key) {
      void unlockStore.refresh();
    }
  });
  // 日本時間の日付変更をタイトル表示へ反映する
  window.setInterval(() => {
    if (overlays.current() === 'title' && selectedMode === 'daily') {
      const today = dailyChallenge.info(Date.now()).dateKey;
      if (displayedDailyDateKey !== today) {
        overlays.show('title', overlayData());
      }
    }
  }, 1000);

  // 展示ブース用（?booth=1 の時だけ 60 秒無操作で入口へ戻す）
  createBoothIdleGuard({
    enabled: boothMode,
    shouldReset: () => state !== 'title' || overlays.current() !== 'title',
    onIdle: () => {
      dailyTitleNotice = '';
      selectedMode = 'classic';
      resetToTitle();
    },
  });

  boardCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  applySettings();
  setState('title');
  requestAnimationFrame(frame);
  return { lastReplay: () => lastReplay, lastCapture: () => lastCapture };
}

// 連鎖の倍率は HUD（担当 D）からも使えるように出しておく
export { chainMultiplier };
