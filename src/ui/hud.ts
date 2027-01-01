import type { GameMode, Hud, UiIntent } from '../contracts/app';
import type { Tier } from '../contracts/game';
import type { DailyMode } from '../meta/daily';
import { HEAT_MAX, CHAIN_STEP, CHAIN_MULT_MAX, TIER_NAMES } from '../game/constants';
import { SPRINT_DURATION_SECONDS, formatSprintClock } from '../game/modes';
import { HEAT_STATE_LABEL, HEAT_STATE_COLOR_VAR, heatState } from '../shared/heat';
import type { AppHudMeta } from './daily-ui';
import { element, action } from './dom';
import { STRINGS } from './strings';
import { bodyIcon, paintBodyIcon } from './body-icon';

const COUNT_MS = 300;
const CHAIN_MS = 2000;
const MISSION_TOAST_MS = 3600;
const BEST_DOT_COUNT = 10;
const HEAT_DOT_COUNT = 20;
const SPRINT_DOT_COUNT = 18;
const CHAIN_PIP_MAX = 6;
const TIER_COUNT = TIER_NAMES.length;

type QueuedMission = {
  code: string;
  title: string;
  accentTier?: Tier;
};

function modeBadgeText(mode: GameMode, dailyDateKey?: string, dailyRunMode?: DailyMode): string {
  if (mode === 'sprint') return STRINGS.modeSprint;
  if (mode === 'daily') {
    const shortDate = dailyDateKey && dailyDateKey.length >= 10 ? dailyDateKey.slice(5) : '';
    const kind = dailyRunMode === 'practice' ? STRINGS.dailyPractice : dailyRunMode === 'official' ? STRINGS.dailyOfficial : '';
    const head = kind ? `${STRINGS.modeDaily} ${kind}` : STRINGS.modeDaily;
    return shortDate ? `${head} · ${shortDate}` : head;
  }
  return STRINGS.modeClassic;
}

export function createHud(root: HTMLElement, onIntent: (intent: UiIntent) => void): Hud {
  const logo = element('div', 'hud-logo', STRINGS.title);

  // スコア＋モード表示
  const scoreHead = element('div', 'hud-score-head');
  const modeBadge = element('span', 'hud-mode', STRINGS.modeClassic);
  modeBadge.dataset.mode = 'classic';
  scoreHead.append(element('span', 'label', STRINGS.score), modeBadge);

  const score = element('strong', 'score-value', '0');
  const bestBar = element('div', 'best-bar');
  bestBar.setAttribute('aria-hidden', 'true');
  bestBar.hidden = true;
  const bestDots: HTMLSpanElement[] = [];
  for (let i = 0; i < BEST_DOT_COUNT; i += 1) {
    const dot = element('span', 'best-dot');
    dot.dataset.lit = 'false';
    bestDots.push(dot);
    bestBar.append(dot);
  }
  const best = element('span', 'best-value');
  best.hidden = true;
  const scoreBlock = element('section', 'hud-score');
  scoreBlock.append(scoreHead, score, bestBar, best);

  // SPRINT 90s カウントダウンバー（sprint モード時のみ表示）
  const sprintBlock = element('section', 'hud-sprint');
  sprintBlock.hidden = true;
  sprintBlock.dataset.urgent = 'false';
  sprintBlock.setAttribute('role', 'timer');
  sprintBlock.setAttribute('aria-label', STRINGS.sprintTime);
  const sprintHead = element('div', 'hud-sprint-head');
  const sprintClock = element('span', 'sprint-clock', formatSprintClock(SPRINT_DURATION_SECONDS));
  sprintHead.append(element('span', 'label', STRINGS.sprintTime), sprintClock);
  const sprintDotsWrap = element('div', 'sprint-dots');
  sprintDotsWrap.setAttribute('aria-hidden', 'true');
  const sprintDots: HTMLSpanElement[] = [];
  for (let i = 0; i < SPRINT_DOT_COUNT; i += 1) {
    const dot = element('span', 'sprint-dot');
    dot.dataset.lit = 'true';
    sprintDots.push(dot);
    sprintDotsWrap.append(dot);
  }
  sprintBlock.append(sprintHead, sprintDotsWrap);

  // 核熱量ドットメータ
  const heat = element('span', 'heat-value');
  heat.setAttribute('aria-live', 'polite');
  heat.setAttribute('aria-atomic', 'true');
  const meter = element('div', 'heat-meter');
  meter.setAttribute('role', 'meter');
  meter.setAttribute('aria-label', STRINGS.heat);
  meter.setAttribute('aria-valuemin', '0');
  meter.setAttribute('aria-valuemax', String(HEAT_MAX));
  const heatDotsWrap = element('div', 'heat-dots');
  heatDotsWrap.setAttribute('aria-hidden', 'true');
  const heatDots: HTMLSpanElement[] = [];
  for (let i = 0; i < HEAT_DOT_COUNT; i += 1) {
    const dot = element('span', 'heat-dot');
    dot.dataset.lit = 'false';
    heatDots.push(dot);
    heatDotsWrap.append(dot);
  }
  const fill = element('div', 'heat-fill');
  meter.append(heatDotsWrap, fill);
  const heatBlock = element('section', 'hud-heat');
  heatBlock.append(element('span', 'label', STRINGS.heat), meter, heat);

  // 進化ストリップ（Tier 0〜8 常時表示）
  const evoBlock = element('section', 'hud-evo');
  const evoStrip = element('div', 'evo-strip');
  evoStrip.setAttribute('role', 'img');
  evoStrip.setAttribute('aria-label', `${STRINGS.evolution} Tier 0 / ${TIER_COUNT - 1}`);
  const evoDots: HTMLSpanElement[] = [];
  for (let i = 0; i < TIER_COUNT; i += 1) {
    const dot = element('span', 'evo-dot');
    dot.dataset.tier = String(i);
    dot.dataset.reached = i === 0 ? 'true' : 'false';
    dot.dataset.present = 'false';
    evoDots.push(dot);
    evoStrip.append(dot);
  }
  evoBlock.append(element('span', 'label', STRINGS.evolution), evoStrip);

  // 次の天体キュー
  const queue = element('div', 'queue-values');
  const icons = [bodyIcon(0), bodyIcon(0), bodyIcon(0)];
  queue.append(...icons);
  const next = element('section', 'hud-next');
  next.append(element('span', 'label', STRINGS.next), queue);

  // 操作ボタン
  const controls = element('div', 'hud-controls');
  const pause = action('Ⅱ', () => onIntent({ kind: 'pause' }));
  pause.setAttribute('aria-label', STRINGS.pause);
  const sound = action('♪', () => onIntent({ kind: 'toggleSfx' }));
  controls.append(pause, sound, action(STRINGS.ranking, () => onIntent({ kind: 'openRanking' }), 'hud-ranking'));

  // 盤面上の通知（連鎖・ヒント・ミッション達成）
  const toast = element('div', 'toast');
  toast.setAttribute('role', 'status');
  const chain = element('div', 'chain-notice');
  const missionToast = element('div', 'mission-toast');
  missionToast.setAttribute('role', 'status');
  missionToast.setAttribute('aria-live', 'polite');
  missionToast.hidden = true;
  const missionDot = element('span', 'mission-toast-dot');
  missionDot.setAttribute('aria-hidden', 'true');
  const missionCode = element('span', 'mission-toast-code');
  const missionTitle = element('span', 'mission-toast-title');
  missionToast.append(missionDot, missionCode, missionTitle);

  root.replaceChildren(logo, scoreBlock, sprintBlock, heatBlock, evoBlock, next, controls);
  // 盤面を基準に置くので、横の情報パネルを覆わない。
  (root.parentElement?.querySelector('#board-wrap') ?? root).append(chain, missionToast, toast);

  let timer = 0;
  let chainTimer = 0;
  let missionTimer = 0;
  const missionQueue: QueuedMission[] = [];
  let frame = 0;
  let displayed = 0;
  let target = -1;
  let lastBest = -1;
  let lastHeat = -1;
  let lastQueue = '';
  let lastTick = 0;
  let lastModeKey = '';
  let lastSprintKey = '';
  let lastEvoKey = '';

  function clearMissionToast(): void {
    window.clearTimeout(missionTimer);
    missionTimer = 0;
    missionQueue.length = 0;
    missionToast.hidden = true;
  }

  function pumpMissionToast(): void {
    if (missionTimer !== 0) return;
    const item = missionQueue.shift();
    if (!item) {
      missionToast.hidden = true;
      return;
    }
    missionCode.textContent = item.code || STRINGS.missionCleared;
    missionTitle.textContent = item.title;
    const accent = item.accentTier !== undefined ? `var(--tier-${item.accentTier})` : 'var(--cool)';
    missionToast.style.setProperty('--mission-accent', accent);
    missionToast.hidden = false;
    missionTimer = window.setTimeout(() => {
      missionTimer = 0;
      if (missionQueue.length > 0) {
        pumpMissionToast();
      } else {
        missionToast.hidden = true;
      }
    }, MISSION_TOAST_MS);
  }

  function setScore(value: number): void {
    const text = Math.round(value).toLocaleString('ja-JP');
    if (score.textContent !== text) score.textContent = text;
    displayed = value;
  }

  function updateBestBar(currentScore: number, bestScore: number): void {
    if (bestScore <= 0) {
      bestBar.hidden = true;
      bestBar.dataset.exceeded = 'false';
      for (const dot of bestDots) dot.dataset.lit = 'false';
      return;
    }
    bestBar.hidden = false;
    const exceeded = currentScore >= bestScore;
    bestBar.dataset.exceeded = exceeded ? 'true' : 'false';
    const litCount = exceeded
      ? BEST_DOT_COUNT
      : Math.min(BEST_DOT_COUNT - 1, Math.floor((Math.max(0, currentScore) / bestScore) * BEST_DOT_COUNT));
    for (let i = 0; i < BEST_DOT_COUNT; i += 1) {
      bestDots[i]!.dataset.lit = i < litCount ? 'true' : 'false';
    }
  }

  function updateModeAndSprint(meta?: AppHudMeta): void {
    const mode: GameMode = meta?.mode ?? 'classic';
    const modeKey = `${mode}|${meta?.dailyDateKey ?? ''}|${meta?.dailyRunMode ?? ''}`;
    if (modeKey !== lastModeKey) {
      modeBadge.dataset.mode = mode;
      if (meta?.dailyRunMode) modeBadge.dataset.dailyMode = meta.dailyRunMode;
      else delete modeBadge.dataset.dailyMode;
      modeBadge.textContent = modeBadgeText(mode, meta?.dailyDateKey, meta?.dailyRunMode);
      lastModeKey = modeKey;
    }

    const isSprint = mode === 'sprint';
    sprintBlock.hidden = !isSprint;
    if (!isSprint) {
      lastSprintKey = '';
      return;
    }
    const limit = meta?.timeLimitSeconds && meta.timeLimitSeconds > 0
      ? meta.timeLimitSeconds
      : SPRINT_DURATION_SECONDS;
    const left = Math.max(0, Math.min(limit, meta?.timeLeftSeconds ?? limit));
    const clockText = formatSprintClock(left);
    const urgent = left < 10;
    const litCount = left <= 0
      ? 0
      : Math.max(1, Math.min(SPRINT_DOT_COUNT, Math.ceil((left / limit) * SPRINT_DOT_COUNT)));
    const sprintKey = `${clockText}|${urgent ? 1 : 0}|${litCount}`;
    if (sprintKey !== lastSprintKey) {
      sprintClock.textContent = clockText;
      sprintBlock.dataset.urgent = urgent ? 'true' : 'false';
      for (let i = 0; i < SPRINT_DOT_COUNT; i += 1) {
        sprintDots[i]!.dataset.lit = i < litCount ? 'true' : 'false';
      }
      lastSprintKey = sprintKey;
    }
  }

  function countTo(value: number): void {
    cancelAnimationFrame(frame);
    const start = performance.now();
    const from = displayed;
    const reduced = document.documentElement.dataset.reducedMotion === 'true'
      || (document.documentElement.dataset.reducedMotion !== 'false' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (value < target || target < 0 || reduced) { setScore(value); target = value; return; }
    target = value;
    function tick(now: number): void {
      const fraction = Math.min(1, (now - start) / COUNT_MS);
      setScore(from + (value - from) * (1 - (1 - fraction) ** 3));
      if (fraction < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  const hud: Hud & { update(snapshot: Parameters<Hud['update']>[0], bestScore: number, meta?: AppHudMeta): void } = {
    update(snapshot, bestScore, meta?: AppHudMeta) {
      if (snapshot.tick < lastTick) {
        chain.replaceChildren();
        // 開始の案内はアプリがすでに出しているので、消さない。
        clearTimeout(chainTimer);
        clearMissionToast();
      }
      lastTick = snapshot.tick;

      updateModeAndSprint(meta);

      const scoreChanged = snapshot.score !== target;
      if (scoreChanged) countTo(snapshot.score);
      const bestChanged = bestScore !== lastBest;
      if (bestChanged) {
        best.textContent = `${STRINGS.best} ${bestScore.toLocaleString('ja-JP')}`;
        // 記録が無いうちの「ベスト 0」は読む意味が無いので出さない（入口と同じ）
        best.hidden = bestScore <= 0;
        lastBest = bestScore;
      }
      if (scoreChanged || bestChanged) {
        updateBestBar(snapshot.score, bestScore);
      }

      const value = Math.floor(Math.max(0, Math.min(HEAT_MAX, snapshot.heat)));
      if (value !== lastHeat) {
        const state = heatState(value);
        heat.textContent = `${value} / ${HEAT_MAX}`;
        meter.setAttribute('aria-valuenow', String(value));
        meter.setAttribute('aria-valuetext', `${value} / ${HEAT_MAX} ${HEAT_STATE_LABEL[state]}`);
        heatBlock.dataset.state = state;
        heatBlock.style.setProperty('--heat-color', `var(${HEAT_STATE_COLOR_VAR[state]})`);
        fill.style.width = `${(value / HEAT_MAX) * 100}%`;
        const litCount = value <= 0
          ? 0
          : Math.max(1, Math.min(HEAT_DOT_COUNT, Math.round((value / HEAT_MAX) * HEAT_DOT_COUNT)));
        for (let i = 0; i < HEAT_DOT_COUNT; i += 1) {
          heatDots[i]!.dataset.lit = i < litCount ? 'true' : 'false';
        }
        lastHeat = value;
      }

      // 進化ストリップ（到達 Tier と盤面に存在する Tier を反映）
      let presentMask = 0;
      for (const body of snapshot.bodies) {
        if (!body.kind) presentMask |= 1 << body.tier;
      }
      const evoKey = `${snapshot.bestTierThisRun}:${presentMask}`;
      if (evoKey !== lastEvoKey) {
        for (let i = 0; i < TIER_COUNT; i += 1) {
          const dot = evoDots[i]!;
          dot.dataset.reached = i <= snapshot.bestTierThisRun ? 'true' : 'false';
          dot.dataset.present = (presentMask & (1 << i)) !== 0 ? 'true' : 'false';
        }
        evoStrip.setAttribute('aria-label', `${STRINGS.evolution} Tier ${snapshot.bestTierThisRun} / ${TIER_COUNT - 1}`);
        lastEvoKey = evoKey;
      }

      const kinds = snapshot.nextKinds;
      const key = `${snapshot.nextQueue.join(',')}|${kinds ? kinds.map((k) => k ?? '-').join(',') : ''}`;
      if (key !== lastQueue) {
        snapshot.nextQueue.forEach((tier, index) => {
          const kind = kinds?.[index] ?? null;
          const icon = icons[index]!;
          paintBodyIcon(icon, tier, kind);
          icon.classList.toggle('is-special', kind !== null);
          if (kind) icon.dataset.kind = kind;
          else delete icon.dataset.kind;
        });
        lastQueue = key;
      }
    },
    showToast(text, seconds = 3) {
      toast.textContent = text;
      window.clearTimeout(timer);
      timer = 0;
      if (seconds > 0 && text !== '') {
        timer = window.setTimeout(() => { toast.textContent = ''; }, seconds * 1000);
      }
    },
    showChain(value) {
      const mult = Math.min(CHAIN_MULT_MAX, 1 + CHAIN_STEP * (value - 1));
      const pips = element('span', 'chain-pips');
      pips.setAttribute('aria-hidden', 'true');
      const pipCount = Math.max(0, Math.min(value, CHAIN_PIP_MAX));
      for (let i = 0; i < pipCount; i += 1) {
        pips.append(element('span', 'chain-pip'));
      }
      const text = element('span', 'chain-text', `×${value} · ${mult.toFixed(1)}x`);
      chain.replaceChildren(pips, text);
      clearTimeout(chainTimer);
      chainTimer = window.setTimeout(() => { chain.replaceChildren(); }, CHAIN_MS);
    },
    showMissionToast(code, title, accentTier) {
      missionQueue.push({ code, title, accentTier });
      pumpMissionToast();
    },
    setSfxOn(on) {
      sound.textContent = on ? '♪' : '♪ ×';
      sound.setAttribute('aria-label', on ? STRINGS.soundOn : STRINGS.soundOff);
      sound.setAttribute('aria-pressed', String(on));
    },
  };
  hud.setSfxOn(true);
  return hud;
}
