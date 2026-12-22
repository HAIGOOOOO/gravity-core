import type { GameMode, OverlayData, OverlayScreen, Overlays, UiIntent } from '../contracts/app';
import { GAME_MODES, MODE_SPECS, normalizeGameMode } from '../game/modes';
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

function formatModeMeta(data: OverlayData): string {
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

export function createOverlays(root: HTMLElement, onIntent: (intent: UiIntent) => void): Overlays {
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

  function send(intent: UiIntent): void {
    if (intent.kind === 'start' || intent.kind === 'restart' || intent.kind === 'backToTitle') {
      for (const node of root.parentElement?.querySelectorAll('.chain-notice,.toast') ?? []) node.textContent = '';
      for (const node of root.parentElement?.querySelectorAll<HTMLElement>('.mission-toast') ?? []) node.hidden = true;
    }
    onIntent(intent);
  }

  function syncTitleMode(data: OverlayData): void {
    const active = normalizeGameMode(data.mode);
    for (const tab of modeTabs) {
      const selected = tab.dataset.mode === active;
      tab.setAttribute('aria-selected', String(selected));
      tab.dataset.active = selected ? 'true' : 'false';
    }
    if (modeMeta) {
      modeMeta.textContent = formatModeMeta(data);
    }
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
      syncTitleMode(data);

      const cta = element('div', 'title-cta');
      cta.append(action(STRINGS.start, () => send({ kind: 'start' }), 'primary'));
      const nav = element('nav', 'title-nav');
      nav.setAttribute('aria-label', 'メニュー');
      nav.append(
        action(STRINGS.howto, () => openLocal('howto'), 'nav-link-btn'),
        action(STRINGS.ranking, () => send({ kind: 'openRanking' }), 'nav-link-btn'),
        action(STRINGS.history, () => send({ kind: 'openHistory' }), 'nav-link-btn'),
        action(STRINGS.codex, () => send({ kind: 'openCodex' }), 'nav-link-btn'),
        action(STRINGS.settings, () => openLocal('settings'), 'nav-link-btn'),
      );
      content.append(eyebrow, heading, modeSelector, modeMeta, cta, nav);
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
      card.append(heading, action(STRINGS.resume, () => send({ kind: 'resume' }), 'primary'), subActions);
    } else {
      card.append(heading);
      resultId = data.result?.record.id;
      updateResult = appendResult(card, data, send);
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
      else if (shown === 'paused') send({ kind: 'resume' });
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
