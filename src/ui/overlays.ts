import type { GameMode, OverlayData, OverlayScreen, Overlays, UiIntent } from '../contracts/app';
import { GAME_MODES, MODE_SPECS, normalizeGameMode } from '../game/modes';
import { DAILY_COMPARISON_TEXT } from '../meta/daily-replay';
import type { DailyTitlePanelState, OverlayExtras } from './daily-ui';
import { element, action } from './dom';
import { STRINGS } from './strings';
import { illustration } from './illustrations';
import { titleArt } from './title-art';
import { appendSettings } from './settings';
import { appendResult } from './result';

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]';

const MODE_LABELS: Readonly<Record<GameMode, string>> = {
  classic: STRINGS.modeClassic,
  sprint: STRINGS.modeSprint,
  daily: STRINGS.modeDaily,
};

function formatModeMeta(data: OverlayData, dailyPanel?: DailyTitlePanelState): string {
  const mode = normalizeGameMode(data.mode);
  const best = data.modeBestScores?.[mode] ?? (mode === 'classic' ? data.bestScore : 0);
  if (mode === 'classic') {
    return best > 0 ? `BEST ${best.toLocaleString('ja-JP')}` : MODE_SPECS.classic.tagline;
  }
  if (mode === 'sprint') {
    return best > 0
      ? `90s · BEST ${best.toLocaleString('ja-JP')}`
      : `90s · ${MODE_SPECS.sprint.tagline}`;
  }
  if (dailyPanel) {
    const parts: string[] = [`${dailyPanel.dateKey} JST`];
    if (dailyPanel.status !== 'ready') {
      parts.push(DAILY_COMPARISON_TEXT.unknown);
    } else if (dailyPanel.officialDone) {
      parts.push(
        dailyPanel.todayScore !== null
          ? `${STRINGS.dailyDone} ${dailyPanel.todayScore.toLocaleString('ja-JP')}`
          : STRINGS.dailyDone,
      );
    } else if (dailyPanel.officialStarted) {
      parts.push(STRINGS.dailyStartedUnfinished);
    } else {
      parts.push('今日の本番 1回');
    }
    if (dailyPanel.status === 'ready' && dailyPanel.streak > 0) {
      parts.push(STRINGS.dailyStreak(dailyPanel.streak));
    }
    return parts.join(' · ');
  }
  if (data.daily) {
    const parts: string[] = [data.daily.dateKey];
    if (data.daily.officialDone) {
      parts.push(
        data.daily.todayScore !== null
          ? `${STRINGS.dailyDone} ${data.daily.todayScore.toLocaleString('ja-JP')}`
          : STRINGS.dailyDone,
      );
    } else {
      parts.push('固定シード');
    }
    if (data.daily.streak > 0) {
      parts.push(STRINGS.dailyStreak(data.daily.streak));
    }
    return parts.join(' · ');
  }
  return best > 0 ? `固定シード · BEST ${best.toLocaleString('ja-JP')}` : '固定シード';
}

function headingText(screen: OverlayScreen, data: OverlayData): string {
  if (screen === 'title') return STRINGS.title;
  if (screen === 'howto') return STRINGS.howto;
  if (screen === 'settings') return STRINGS.settings;
  if (screen === 'paused') return STRINGS.paused;
  return data.result?.sprintCompleted ? STRINGS.sprintComplete : STRINGS.gameOver;
}

export function createOverlays(
  root: HTMLElement,
  onIntent: (intent: UiIntent) => void,
  extras?: OverlayExtras,
): Overlays {
  let shown: OverlayScreen | null = null;
  let latest: OverlayData;
  let previous: OverlayScreen | null = null;
  let returnFocus: HTMLElement | null = null;
  let card: HTMLElement | null = null;
  let headingEl: HTMLElement | null = null;
  let confirmation: HTMLElement | null = null;
  let updateResult: ((data: OverlayData) => void) | null = null;
  let resultId: string | undefined;
  let modeTabs: HTMLButtonElement[] = [];
  let modeMeta: HTMLElement | null = null;
  let startButton: HTMLButtonElement | null = null;
  let dailyPracticeButton: HTMLButtonElement | null = null;
  let dailyNoticeEl: HTMLElement | null = null;
  let dailyCompareSection: HTMLElement | null = null;
  let dailyCompareBody: HTMLElement | null = null;
  let pausedNoticeEl: HTMLElement | null = null;
  let pausedPrimaryBtn: HTMLButtonElement | null = null;

  function send(intent: UiIntent): void {
    if (intent.kind === 'start' || intent.kind === 'restart' || intent.kind === 'backToTitle') {
      for (const node of root.parentElement?.querySelectorAll('.chain-notice,.toast') ?? []) node.textContent = '';
      for (const node of root.parentElement?.querySelectorAll<HTMLElement>('.mission-toast') ?? []) node.hidden = true;
    }
    onIntent(intent);
  }

  function renderDailyComparison(panel: DailyTitlePanelState): void {
    if (!dailyCompareBody) return;
    const rows = panel.comparison.map((item) => {
      const tr = document.createElement('tr');
      const dayCell = document.createElement('th');
      dayCell.scope = 'row';
      dayCell.textContent = item.label;
      const dateCell = document.createElement('td');
      dateCell.className = 'daily-compare-date';
      dateCell.textContent = item.dateKey.slice(5);
      dateCell.title = item.dateKey;
      const scoreCell = document.createElement('td');
      scoreCell.className = 'daily-compare-score';
      if (item.state === 'done' && item.score !== null) {
        scoreCell.textContent = `${item.score.toLocaleString('ja-JP')} 点`;
      } else if (item.state === 'unfinished') {
        scoreCell.textContent = DAILY_COMPARISON_TEXT.unfinished;
      } else if (item.state === 'unknown') {
        scoreCell.textContent = DAILY_COMPARISON_TEXT.unknown;
      } else {
        scoreCell.textContent = DAILY_COMPARISON_TEXT.missing;
      }
      const actionCell = document.createElement('td');
      actionCell.className = 'daily-compare-action';
      if (item.replay?.kind === 'ready') {
        const link = document.createElement('a');
        link.className = 'daily-replay-link';
        link.href = item.replay.href;
        link.textContent = DAILY_COMPARISON_TEXT.replay;
        link.setAttribute('aria-label', `${item.dateKey} の本番を再生`);
        actionCell.append(link);
      } else if (item.replay?.kind === 'reason') {
        const reason = document.createElement('span');
        reason.className = 'daily-replay-reason';
        reason.textContent = item.replay.text;
        actionCell.append(reason);
      }
      tr.append(dayCell, dateCell, scoreCell, actionCell);
      return tr;
    });
    dailyCompareBody.replaceChildren(...rows);
  }

  function syncTitleMode(data: OverlayData): void {
    const active = normalizeGameMode(data.mode);
    for (const tab of modeTabs) {
      const selected = tab.dataset.mode === active;
      tab.setAttribute('aria-selected', String(selected));
      tab.dataset.active = selected ? 'true' : 'false';
    }
    const dailyPanel = active === 'daily' ? extras?.getDailyTitle?.() : undefined;
    if (modeMeta) {
      modeMeta.textContent = formatModeMeta(data, dailyPanel);
    }
    if (dailyNoticeEl) {
      const noticeText = dailyPanel
        ? [dailyPanel.statusMessage, dailyPanel.notice].filter(Boolean).join(' ')
        : '';
      dailyNoticeEl.textContent = noticeText;
      dailyNoticeEl.hidden = noticeText === '';
      dailyNoticeEl.dataset.tone = dailyPanel && dailyPanel.status !== 'ready' ? 'error' : 'info';
    }
    if (startButton) {
      if (active === 'daily' && dailyPanel) {
        const canOfficial = dailyPanel.status === 'ready' && !dailyPanel.officialStarted;
        startButton.textContent = canOfficial ? STRINGS.dailyStartOfficial : STRINGS.dailyStartPractice;
        startButton.disabled = dailyPanel.starting;
        if (dailyPracticeButton) {
          dailyPracticeButton.hidden = !canOfficial;
          dailyPracticeButton.disabled = dailyPanel.starting;
        }
      } else {
        startButton.textContent = STRINGS.start;
        startButton.disabled = false;
        if (dailyPracticeButton) dailyPracticeButton.hidden = true;
      }
    }
    if (dailyCompareSection) {
      const showCompare = active === 'daily' && !!dailyPanel;
      dailyCompareSection.hidden = !showCompare;
      if (showCompare && dailyPanel) renderDailyComparison(dailyPanel);
    }
  }

  function syncPaused(): void {
    if (!pausedPrimaryBtn) return;
    const uncertain = extras?.isDailyUncertain?.() === true;
    const notice = extras?.getPausedNotice?.() ?? '';
    if (pausedNoticeEl) {
      pausedNoticeEl.textContent = notice;
      pausedNoticeEl.hidden = notice === '';
    }
    pausedPrimaryBtn.textContent = uncertain ? STRINGS.dailyReverify : STRINGS.resume;
  }

  function confirm(message: string, handler: () => void): void {
    if (!card || confirmation) return;
    const focus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    confirmation = element('section', 'confirmation');
    confirmation.setAttribute('role', 'alertdialog');
    confirmation.setAttribute('aria-label', message);
    const close = () => {
      confirmation?.remove();
      confirmation = null;
      focus?.focus();
    };
    const cancel = action(STRINGS.cancel, close);
    confirmation.append(
      element('p', '', message),
      cancel,
      action(
        STRINGS.confirm,
        () => {
          close();
          handler();
        },
        'primary',
      ),
    );
    card.append(confirmation);
    cancel.focus();
  }

  function openLocal(screen: 'settings' | 'howto'): void {
    previous = shown;
    show(screen, latest);
  }

  function closeLocal(): void {
    const next = previous ?? 'title';
    previous = null;
    show(next, latest);
  }

  function show(screen: OverlayScreen | null, data: OverlayData): void {
    document.documentElement.dataset.reducedMotion = String(data.settings.reducedMotion);
    if (screen !== null && screen === shown && card && (screen !== 'result' || data.result?.record.id === resultId)) {
      latest = { ...data, playerName: latest.playerName };
      if (headingEl) headingEl.textContent = headingText(screen, data);
      updateResult?.(data);
      if (screen === 'title') syncTitleMode(data);
      if (screen === 'paused') syncPaused();
      return;
    }
    if (shown === null && screen !== null) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    shown = screen;
    latest = { ...data, settings: { ...data.settings } };
    root.replaceChildren();
    root.hidden = screen === null;
    card = null;
    headingEl = null;
    confirmation = null;
    updateResult = null;
    modeTabs = [];
    modeMeta = null;
    startButton = null;
    dailyPracticeButton = null;
    dailyNoticeEl = null;
    dailyCompareSection = null;
    dailyCompareBody = null;
    pausedNoticeEl = null;
    pausedPrimaryBtn = null;
    if (screen === null) {
      previous = null;
      root.parentElement?.querySelectorAll<HTMLElement>('#board-wrap,#hud').forEach((node) => {
        node.inert = false;
      });
      returnFocus?.focus();
      return;
    }
    root.parentElement?.querySelectorAll<HTMLElement>('#board-wrap,#hud').forEach((node) => {
      node.inert = true;
    });
    card = element('section', `card screen-${screen}`);
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'overlay-heading');

    const heading = element('h1');
    heading.id = 'overlay-heading';
    heading.textContent = headingText(screen, data);
    headingEl = heading;

    if (screen === 'title') {
      const content = element('div', 'title-content');
      const eyebrow = element('p', 'eyebrow', STRINGS.observatory);

      // 3モード切替（テキスト＋下端ドット線、選択中のみ点灯）
      const modeSelector = element('div', 'mode-selector');
      modeSelector.setAttribute('role', 'tablist');
      modeSelector.setAttribute('aria-label', 'ゲームモード');
      for (const mode of GAME_MODES) {
        const tab = action(MODE_LABELS[mode], () => send({ kind: 'selectMode', mode }), 'mode-tab');
        tab.setAttribute('role', 'tab');
        tab.dataset.mode = mode;
        modeTabs.push(tab);
        modeSelector.append(tab);
      }
      modeMeta = element('p', 'mode-meta');
      dailyNoticeEl = element('p', 'daily-notice');
      dailyNoticeEl.setAttribute('role', 'status');
      dailyNoticeEl.hidden = true;

      const cta = element('div', 'title-cta');
      startButton = action(STRINGS.start, () => {
        const activeMode = normalizeGameMode(latest.mode);
        const dailyPanel = activeMode === 'daily' ? extras?.getDailyTitle?.() : undefined;
        if (activeMode === 'daily' && dailyPanel && (dailyPanel.status !== 'ready' || dailyPanel.officialStarted)) {
          if (extras?.onStartDailyPractice) {
            extras.onStartDailyPractice();
            return;
          }
        }
        send({ kind: 'start' });
      }, 'primary');
      dailyPracticeButton = action(STRINGS.dailyPracticeSub, () => {
        if (extras?.onStartDailyPractice) extras.onStartDailyPractice();
        else send({ kind: 'start' });
      }, 'daily-practice-btn');
      dailyPracticeButton.hidden = true;
      cta.append(startButton, dailyPracticeButton);

      dailyCompareSection = element('div', 'daily-comparison');
      dailyCompareSection.hidden = true;
      const compareTable = document.createElement('table');
      compareTable.className = 'daily-compare-table';
      const compareCaption = document.createElement('caption');
      compareCaption.className = 'sr-only';
      compareCaption.textContent = '日替わり本番の比較（今日・昨日・7日前）';
      dailyCompareBody = document.createElement('tbody');
      compareTable.append(compareCaption, dailyCompareBody);
      const compareNote = element('p', 'daily-compare-note', DAILY_COMPARISON_TEXT.note);
      dailyCompareSection.append(compareTable, compareNote);

      syncTitleMode(data);

      const nav = element('nav', 'title-nav');
      nav.setAttribute('aria-label', 'メニュー');
      nav.append(
        action(STRINGS.howto, () => openLocal('howto'), 'nav-link-btn'),
        action(STRINGS.ranking, () => send({ kind: 'openRanking' }), 'nav-link-btn'),
        action(STRINGS.history, () => send({ kind: 'openHistory' }), 'nav-link-btn'),
        action(STRINGS.codex, () => send({ kind: 'openCodex' }), 'nav-link-btn'),
        action(STRINGS.settings, () => openLocal('settings'), 'nav-link-btn'),
      );
      content.append(eyebrow, heading, modeSelector, modeMeta, dailyNoticeEl, cta, dailyCompareSection, nav);
      card.append(titleArt(data.settings.reducedMotion), content);
    } else if (screen === 'howto') {
      card.append(heading);
      STRINGS.howtoSteps.forEach((text, i) => {
        const index = element('span', 'step-index', String(i + 1).padStart(2, '0'));
        const line = element('p');
        line.append(...text.split('/').map((phrase) => element('span', 'phrase', phrase)));
        const step = element('div', 'howto-step');
        step.append(index, illustration(i), line);
        card!.append(step);
      });
      card.append(action(STRINGS.close, closeLocal, 'primary'));
    } else if (screen === 'settings') {
      card.append(heading);
      appendSettings(card, latest, onIntent, confirm, closeLocal);
    } else if (screen === 'paused') {
      pausedNoticeEl = element('p', 'paused-notice');
      pausedNoticeEl.setAttribute('role', 'status');
      pausedNoticeEl.hidden = true;
      pausedPrimaryBtn = action(STRINGS.resume, () => {
        if (extras?.isDailyUncertain?.() && extras.onReverifyDaily) {
          extras.onReverifyDaily();
        } else {
          send({ kind: 'resume' });
        }
      }, 'primary');
      const subActions = element('div', 'paused-sub-actions');
      subActions.append(
        action(STRINGS.restart, () => confirm(STRINGS.confirmDiscard, () => send({ kind: 'restart' })), 'nav-link-btn'),
        action(STRINGS.settings, () => openLocal('settings'), 'nav-link-btn'),
        action(
          STRINGS.backToTitle,
          () => confirm(STRINGS.confirmDiscard, () => send({ kind: 'backToTitle' })),
          'nav-link-btn',
        ),
      );
      card.append(heading, pausedNoticeEl, pausedPrimaryBtn, subActions);
      syncPaused();
    } else {
      card.append(heading);
      resultId = data.result?.record.id;
      updateResult = appendResult(card, data, send, extras?.getDailyResult);
    }
    root.append(card);
    if (screen === 'title') {
      // タイトル初期表示で開始ボタンに二重フォーカス枠が出ないよう、カード自体にフォーカスを移す
      card.tabIndex = -1;
      card.focus({ preventScroll: true });
    } else {
      (card.querySelector<HTMLElement>('button.primary') ?? card.querySelector<HTMLElement>(FOCUSABLE))?.focus({
        preventScroll: true,
      });
    }
  }

  root.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (confirmation) {
        confirmation.querySelector<HTMLButtonElement>('button')?.click();
        return;
      }
      if (shown === 'howto' || shown === 'settings') closeLocal();
      else if (shown === 'paused' && !extras?.isDailyUncertain?.()) send({ kind: 'resume' });
    }
    if (event.key !== 'Tab') return;
    const nodes = Array.from((confirmation ?? card)?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
      (node) => !node.hidden,
    );
    const first = nodes[0];
    const last = nodes.at(-1);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === card)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });

  return { show, current: () => shown };
}
