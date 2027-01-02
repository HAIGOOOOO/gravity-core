// アーケード版 UI コントローラ（レイアウト計算・HUD・タイトル・動くカード選び・結果画面）。
import type { ArcadeSnapshot, CardOffer, Tier } from '../types';
import { CARD_CATALOG, CARD_IDS, cardKindLabel, isEvolutionId } from './catalog';
import { drawCardArt, drawCardMiniIcon } from './card-art';
import { ARCADE_COLORS, TAU, TIER_COLORS, heatColor } from './palette';
import { drawArcadePlanet, drawRainbowComet } from './planets';

export const ARCADE_BEST_STORAGE_KEY = 'gravity_core_arcade_best_v1';
/** 連打中の押し間違いを防ぐガード時間（ms） */
export const CARD_PICK_GUARD_MS = 350;

export type ArcadeLayoutKind = 'desktop' | 'portrait' | 'landscape';

export function measureArcadeLayout(width: number, height: number): { kind: ArcadeLayoutKind; boardSize: number } {
  if (width > height && height < 520) {
    // スマホ横（844×390 など）
    const avail = Math.min(height - 44, width - 384);
    return { kind: 'landscape', boardSize: Math.max(220, Math.floor(avail)) };
  }
  if (width >= 900 && height >= 520) {
    // デスクトップ（1440×900 など）
    const avail = Math.min(height - 76, width - 380);
    return { kind: 'desktop', boardSize: Math.max(360, Math.floor(avail)) };
  }
  // スマホ縦（390×844 など）: 盤面を幅いっぱいに広げる
  const avail = Math.min(width - 2, height - 210);
  return { kind: 'portrait', boardSize: Math.max(240, Math.floor(avail)) };
}

export type HighlightItem = Readonly<{
  label: string;
  value: string;
  tone: 'grow' | 'reduce' | 'evolve';
}>;

/** 結果画面の見せ場 3 つを戦績から自動選出する */
export function buildHighlights(snapshot: ArcadeSnapshot): readonly [HighlightItem, HighlightItem, HighlightItem] {
  const s = snapshot.stats;
  const candidates: Array<{ priority: number; item: HighlightItem }> = [
    {
      priority: s.holeBest > 0 ? 100 + s.holeBest : 10,
      item: { label: '穴の最高吸収', value: `${s.holeBest}個`, tone: 'reduce' },
    },
    {
      priority: s.maxChain >= 2 ? 95 + s.maxChain * 5 : 20,
      item: { label: '最大連鎖', value: `${s.maxChain} CHAIN`, tone: 'grow' },
    },
    {
      priority: snapshot.evolutions.length > 0 ? 120 + snapshot.evolutions.length * 10 : 5,
      item: {
        label: '武装進化',
        value:
          snapshot.evolutions.length > 0
            ? snapshot.evolutions.map((id) => CARD_CATALOG[id].name).join(' / ')
            : '0件',
        tone: 'evolve',
      },
    },
    {
      priority: s.supernovas > 0 ? 130 + s.supernovas * 10 : 0,
      item: { label: '超新星爆発', value: `${s.supernovas}回`, tone: 'evolve' },
    },
    {
      priority: s.slams > 0 ? 80 + s.slams * 4 : 15,
      item: { label: '重力崩壊', value: `${s.slams}回`, tone: 'reduce' },
    },
    {
      priority: 40 + Math.min(30, s.merges / 5),
      item: { label: '合計合体', value: `${s.merges}回`, tone: 'grow' },
    },
  ];
  candidates.sort((a, b) => b.priority - a.priority);
  return [candidates[0]!.item, candidates[1]!.item, candidates[2]!.item];
}

export function formatTimeLeft(seconds: number): string {
  const clamped = Math.max(0, seconds);
  if (clamped < 10 && clamped > 0) {
    return `0:0${clamped.toFixed(1)}`;
  }
  const total = Math.ceil(clamped);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export type ArcadeStorage = Readonly<{
  getBest(): number;
  saveBest(score: number): { best: number; isNew: boolean };
}>;

export function createArcadeStorage(key = ARCADE_BEST_STORAGE_KEY): ArcadeStorage {
  return {
    getBest(): number {
      try {
        const raw = localStorage.getItem(key);
        const n = raw ? Number(raw) : 0;
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      } catch {
        return 0;
      }
    },
    saveBest(score: number): { best: number; isNew: boolean } {
      const clean = Math.max(0, Math.floor(score));
      const prev = this.getBest();
      if (clean > prev) {
        try {
          localStorage.setItem(key, String(clean));
        } catch {
          // プライベートモード等は無視
        }
        return { best: clean, isNew: true };
      }
      return { best: prev, isNew: false };
    },
  };
}

export type ArcadeUiCallbacks = Readonly<{
  onStart: () => void;
  onRetry: () => void;
  onTitle: () => void;
  onPickCard: (index: number) => void;
  onToggleMute: () => void;
  onToggleReduced: () => void;
  onResize: (boardSize: number, layout: ArcadeLayoutKind) => void;
  onButtonHover?: () => void;
}>;

type CardCanvasEntry = { id: CardOffer['id']; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

export class ArcadeUi {
  readonly root: HTMLElement;
  readonly boardCanvas: HTMLCanvasElement;
  readonly slamButton: HTMLButtonElement;

  private readonly callbacks: ArcadeUiCallbacks;
  private readonly storage: ArcadeStorage;

  private readonly gaugeWrap: HTMLElement;
  private readonly gaugeStatus: HTMLElement;
  private readonly gaugeFill: HTMLElement;
  private readonly timeEls: HTMLElement[] = [];
  private readonly scoreEls: HTMLElement[] = [];
  private readonly bestEls: HTMLElement[] = [];
  private readonly heatFills: HTMLElement[] = [];
  private readonly heatVals: HTMLElement[] = [];
  private readonly nextMainCanvas: HTMLCanvasElement;
  private readonly nextSubCanvas: HTMLCanvasElement;
  private readonly ownedList: HTMLElement;
  private readonly slamCircle: SVGCircleElement;
  private readonly slamTitle: HTMLElement;
  private readonly slamPct: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly reducedBtn: HTMLButtonElement;

  private readonly titleOverlay: HTMLElement;
  private readonly titleBgCanvas: HTMLCanvasElement;
  private readonly titleBestEl: HTMLElement;
  private readonly cardOverlay: HTMLElement;
  private readonly cardModal: HTMLElement;
  private readonly cardGrid: HTMLElement;
  private readonly cardTimerText: HTMLElement;
  private readonly cardTimerFill: HTMLElement;
  private readonly resultOverlay: HTMLElement;
  private readonly resultScoreEl: HTMLElement;
  private readonly resultBestEl: HTMLElement;
  private readonly resultNewEl: HTMLElement;
  private readonly resultHighlightsEl: HTMLElement;
  private readonly resultOwnedEl: HTMLElement;

  private layout: ArcadeLayoutKind = 'desktop';
  private boardSize = 480;
  private lastGaugeValue = -1;
  private gaugeFlashTimer = 0;
  private scorePopTimer = 0;
  private lastOwnedSignature = '';
  private lastNextSignature = '';
  private lastOffersSignature = '';
  private offerShownAtMs = 0;
  private cardCanvases: CardCanvasEntry[] = [];
  private cardAnimTime = 0;
  private titleAnimTime = 0;
  private reducedMotion = false;
  private resultShownForSeedTick = '';
  private readonly resizeHandler: () => void;

  constructor(host: HTMLElement, callbacks: ArcadeUiCallbacks, storage: ArcadeStorage = createArcadeStorage()) {
    this.callbacks = callbacks;
    this.storage = storage;

    host.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'ac-root';
    root.dataset.layout = 'desktop';
    root.dataset.reduced = 'false';
    this.root = root;

    // 1. モバイル用上部ヘッダー（時間・熱・スコア）
    const topMobile = document.createElement('div');
    topMobile.className = 'ac-top-mobile';
    topMobile.innerHTML = `
      <div class="ac-metric">
        <span class="ac-label">残り時間</span>
        <span class="ac-time" data-role="time">3:00</span>
      </div>
      <div class="ac-metric">
        <span class="ac-label">核熱量</span>
        <div class="ac-heat-bar">
          <div class="ac-heat-track"><div class="ac-heat-fill" data-role="heat-fill"></div></div>
          <span class="ac-heat-val" data-role="heat-val">0</span>
        </div>
      </div>
      <div class="ac-metric">
        <span class="ac-label" style="text-align:right">スコア</span>
        <span class="ac-score" data-role="score">0</span>
      </div>
    `;

    // 2. 強化カードゲージ（盤面の真上に太く長く配置）
    const gaugeWrap = document.createElement('div');
    gaugeWrap.className = 'ac-gauge-bar';
    gaugeWrap.dataset.ready = 'false';
    gaugeWrap.dataset.assist = 'false';
    gaugeWrap.dataset.flash = 'false';
    gaugeWrap.innerHTML = `
      <div class="ac-gauge-head">
        <span>強化ゲージ</span>
        <span class="ac-gauge-status" data-role="gauge-status">0%</span>
      </div>
      <div class="ac-gauge-track">
        <div class="ac-gauge-fill" data-role="gauge-fill"></div>
      </div>
    `;
    this.gaugeWrap = gaugeWrap;
    this.gaugeStatus = gaugeWrap.querySelector('[data-role="gauge-status"]')!;
    this.gaugeFill = gaugeWrap.querySelector('[data-role="gauge-fill"]')!;

    // 3. 盤面ステージ
    const stage = document.createElement('div');
    stage.className = 'ac-stage';
    const boardCanvas = document.createElement('canvas');
    boardCanvas.className = 'ac-board';
    boardCanvas.setAttribute('aria-label', 'GRAVITY CORE 盤面');
    stage.append(boardCanvas);
    this.boardCanvas = boardCanvas;

    // 4. サイド / 下部計器パネル
    const side = document.createElement('aside');
    side.className = 'ac-side';
    side.innerHTML = `
      <div class="ac-desktop-only ac-desktop-metrics">
        <div class="ac-metric">
          <span class="ac-label">残り時間</span>
          <span class="ac-time" data-role="time">3:00</span>
        </div>
        <div class="ac-metric">
          <span class="ac-label">スコア</span>
          <span class="ac-score" data-role="score">0</span>
          <span class="ac-best-line" data-role="best">BEST 0</span>
        </div>
        <div class="ac-metric">
          <span class="ac-label">核熱量</span>
          <div class="ac-heat-bar">
            <div class="ac-heat-track"><div class="ac-heat-fill" data-role="heat-fill"></div></div>
            <span class="ac-heat-val" data-role="heat-val">0</span>
          </div>
        </div>
      </div>
      <div class="ac-next-block">
        <span class="ac-label">次</span>
        <div class="ac-next-row">
          <canvas class="ac-next-main" width="112" height="112"></canvas>
          <canvas class="ac-next-sub" width="64" height="64"></canvas>
        </div>
      </div>
      <div class="ac-owned-block">
        <span class="ac-label">所持武装</span>
        <div class="ac-owned-list" data-role="owned"></div>
      </div>
      <div class="ac-slam-wrap">
        <button type="button" class="ac-slam-btn" data-role="slam" data-ready="false" aria-label="大技 重力崩壊">
          <svg class="ac-slam-ring" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(238,237,232,0.14)" stroke-width="6"></circle>
            <circle data-role="slam-arc" cx="50" cy="50" r="44" fill="none" stroke="#42d8ff" stroke-width="6"
              stroke-dasharray="276.46" stroke-dashoffset="276.46" transform="rotate(-90 50 50)"></circle>
          </svg>
          <span class="ac-slam-text">
            <span class="ac-slam-title" data-role="slam-title">重力崩壊</span>
            <span class="ac-slam-pct" data-role="slam-pct">0%</span>
          </span>
        </button>
        <span class="ac-slam-hint">SPACEで発動</span>
      </div>
      <div class="ac-util-row ac-desktop-only">
        <button type="button" class="ac-util-btn" data-role="mute" aria-pressed="false">音:ON</button>
        <button type="button" class="ac-util-btn" data-role="reduced" aria-pressed="false">動き標準</button>
      </div>
    `;

    this.nextMainCanvas = side.querySelector('.ac-next-main')!;
    this.nextSubCanvas = side.querySelector('.ac-next-sub')!;
    this.ownedList = side.querySelector('[data-role="owned"]')!;
    this.slamButton = side.querySelector('[data-role="slam"]')!;
    this.slamCircle = side.querySelector('[data-role="slam-arc"]')!;
    this.slamTitle = side.querySelector('[data-role="slam-title"]')!;
    this.slamPct = side.querySelector('[data-role="slam-pct"]')!;
    this.muteBtn = side.querySelector('[data-role="mute"]')!;
    this.reducedBtn = side.querySelector('[data-role="reduced"]')!;

    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.reducedBtn.addEventListener('click', () => this.callbacks.onToggleReduced());

    root.append(topMobile, gaugeWrap, stage, side);

    this.timeEls.push(...Array.from(root.querySelectorAll<HTMLElement>('[data-role="time"]')));
    this.scoreEls.push(...Array.from(root.querySelectorAll<HTMLElement>('[data-role="score"]')));
    this.bestEls.push(...Array.from(root.querySelectorAll<HTMLElement>('[data-role="best"]')));
    this.heatFills.push(...Array.from(root.querySelectorAll<HTMLElement>('[data-role="heat-fill"]')));
    this.heatVals.push(...Array.from(root.querySelectorAll<HTMLElement>('[data-role="heat-val"]')));

    // 5. タイトルオーバーレイ（「はじめる」1 つが主役）
    const titleOverlay = document.createElement('div');
    titleOverlay.className = 'ac-overlay';
    titleOverlay.style.padding = '0';
    titleOverlay.innerHTML = `
      <div class="ac-title-screen">
        <canvas class="ac-title-bg"></canvas>
        <section class="ac-title-panel">
          <h1 class="ac-title-heading">GRAVITY CORE</h1>
          <p class="ac-title-lead">3分アーケード。押して撃ち、武装を重ね、宇宙を爆発させろ。</p>
          <div class="ac-title-best" data-role="title-best"></div>
          <button type="button" class="ac-primary-btn" data-role="start">はじめる</button>
          <div class="ac-title-controls">
            <span>押した向きへ連射</span>
            <span>Space・右下で大技</span>
          </div>
        </section>
      </div>
    `;
    this.titleOverlay = titleOverlay;
    this.titleBgCanvas = titleOverlay.querySelector('.ac-title-bg')!;
    this.titleBestEl = titleOverlay.querySelector('[data-role="title-best"]')!;
    const startBtn = titleOverlay.querySelector<HTMLButtonElement>('[data-role="start"]')!;
    startBtn.addEventListener('click', () => this.callbacks.onStart());
    startBtn.addEventListener('pointerenter', () => this.callbacks.onButtonHover?.());

    // 6. カード選びオーバーレイ
    const cardOverlay = document.createElement('div');
    cardOverlay.className = 'ac-overlay';
    cardOverlay.hidden = true;
    cardOverlay.innerHTML = `
      <section class="ac-card-modal" data-guarded="true" role="dialog" aria-label="強化カード選択">
        <header class="ac-card-header">
          <h2 class="ac-card-heading">武装を選択</h2>
          <div class="ac-card-timer">
            <span data-role="card-timer-text">6.0s</span>
            <div class="ac-card-timer-track">
              <div class="ac-card-timer-fill" data-role="card-timer-fill"></div>
            </div>
          </div>
        </header>
        <div class="ac-card-grid" data-role="card-grid"></div>
      </section>
    `;
    this.cardOverlay = cardOverlay;
    this.cardModal = cardOverlay.querySelector('.ac-card-modal')!;
    this.cardGrid = cardOverlay.querySelector('[data-role="card-grid"]')!;
    this.cardTimerText = cardOverlay.querySelector('[data-role="card-timer-text"]')!;
    this.cardTimerFill = cardOverlay.querySelector('[data-role="card-timer-fill"]')!;

    // 7. 結果オーバーレイ（名前入力なし・見せ場 3 つ・大きな「もう一度」）
    const resultOverlay = document.createElement('div');
    resultOverlay.className = 'ac-overlay';
    resultOverlay.hidden = true;
    resultOverlay.innerHTML = `
      <section class="ac-result-panel" role="dialog" aria-label="プレイ結果">
        <header class="ac-result-head">
          <span class="ac-result-kicker">3分終了</span>
          <span class="ac-result-new" data-role="result-new" hidden>記録更新</span>
        </header>
        <div class="ac-result-score-wrap">
          <div class="ac-result-score" data-role="result-score">0</div>
          <div class="ac-result-best" data-role="result-best">BEST 0</div>
        </div>
        <div class="ac-highlights" data-role="result-highlights"></div>
        <div class="ac-owned-list" data-role="result-owned"></div>
        <div class="ac-result-actions">
          <button type="button" class="ac-primary-btn" data-role="retry">もう一度</button>
          <button type="button" class="ac-sub-btn" data-role="to-title">タイトルへ</button>
        </div>
      </section>
    `;
    this.resultOverlay = resultOverlay;
    this.resultScoreEl = resultOverlay.querySelector('[data-role="result-score"]')!;
    this.resultBestEl = resultOverlay.querySelector('[data-role="result-best"]')!;
    this.resultNewEl = resultOverlay.querySelector('[data-role="result-new"]')!;
    this.resultHighlightsEl = resultOverlay.querySelector('[data-role="result-highlights"]')!;
    this.resultOwnedEl = resultOverlay.querySelector('[data-role="result-owned"]')!;
    resultOverlay.querySelector('[data-role="retry"]')!.addEventListener('click', () => this.callbacks.onRetry());
    resultOverlay.querySelector('[data-role="to-title"]')!.addEventListener('click', () => this.callbacks.onTitle());

    root.append(titleOverlay, cardOverlay, resultOverlay);
    host.append(root);

    this.updateBestDisplays();

    this.resizeHandler = () => this.measure();
    window.addEventListener('resize', this.resizeHandler);
    window.addEventListener('orientationchange', this.resizeHandler);
    this.measure();
  }

  measure(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const next = measureArcadeLayout(w, h);
    this.layout = next.kind;
    this.boardSize = next.boardSize;
    this.root.dataset.layout = next.kind;
    this.root.style.setProperty('--ac-board-size', `${next.boardSize}px`);
    this.callbacks.onResize(next.boardSize, next.kind);
  }

  getLayout(): { kind: ArcadeLayoutKind; boardSize: number } {
    return { kind: this.layout, boardSize: this.boardSize };
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.root.dataset.reduced = String(reduced);
    this.reducedBtn.setAttribute('aria-pressed', String(reduced));
    this.reducedBtn.textContent = reduced ? '動き控えめ' : '動き標準';
  }

  setMuted(muted: boolean): void {
    this.muteBtn.setAttribute('aria-pressed', String(muted));
    this.muteBtn.textContent = muted ? '音:OFF' : '音:ON';
  }

  showTitle(): void {
    this.titleOverlay.hidden = false;
    this.cardOverlay.hidden = true;
    this.resultOverlay.hidden = true;
    this.lastOffersSignature = '';
    this.resultShownForSeedTick = '';
    this.updateBestDisplays();
  }

  hideTitle(): void {
    this.titleOverlay.hidden = true;
  }

  /** スコア飛行が到着した時の跳ね演出 */
  popScore(): void {
    this.scorePopTimer = 0.16;
    for (const el of this.scoreEls) el.dataset.pop = 'true';
  }

  /** 連打誤爆防止の 0.35 秒ガードが解けたか */
  canPickCards(nowMs = performance.now()): boolean {
    if (this.cardOverlay.hidden) return false;
    return nowMs - this.offerShownAtMs >= CARD_PICK_GUARD_MS;
  }

  private updateBestDisplays(): void {
    const best = this.storage.getBest();
    const txt = `BEST ${best.toLocaleString('en-US')}`;
    for (const el of this.bestEls) el.textContent = txt;
    this.titleBestEl.textContent = best > 0 ? `最高記録 ${best.toLocaleString('en-US')}` : '初挑戦・3分でどこまで伸ばせるか';
  }

  /** 毎フレーム UI を最新スナップショットへ同期し、タイトル背景・カードイラストを動かす */
  sync(snapshot: ArcadeSnapshot, dt: number, isTitle: boolean, nowMs = performance.now()): void {
    if (this.scorePopTimer > 0) {
      this.scorePopTimer = Math.max(0, this.scorePopTimer - dt);
      if (this.scorePopTimer === 0) {
        for (const el of this.scoreEls) el.dataset.pop = 'false';
      }
    }

    if (this.gaugeFlashTimer > 0) {
      this.gaugeFlashTimer = Math.max(0, this.gaugeFlashTimer - dt);
      if (this.gaugeFlashTimer === 0) this.gaugeWrap.dataset.flash = 'false';
    }

    if (isTitle) {
      this.titleAnimTime += dt;
      this.drawTitleBackground();
      return;
    }

    // 時間・スコア・熱
    const timeText = formatTimeLeft(snapshot.timeLeftSeconds);
    const urgent = snapshot.timeLeftSeconds > 0 && snapshot.timeLeftSeconds <= 10;
    for (const el of this.timeEls) {
      el.textContent = timeText;
      el.dataset.urgent = String(urgent);
    }

    const scoreText = Math.floor(snapshot.score).toLocaleString('en-US');
    for (const el of this.scoreEls) el.textContent = scoreText;

    const heat = Math.max(0, Math.min(100, snapshot.heat));
    const hCol = heatColor(heat);
    for (const fill of this.heatFills) {
      fill.style.width = `${heat}%`;
      fill.style.backgroundColor = hCol;
    }
    for (const val of this.heatVals) {
      val.textContent = String(Math.round(heat));
      val.style.color = heat >= 50 ? hCol : ARCADE_COLORS.sub;
    }

    // 強化カードゲージ
    const gRatio = snapshot.gauge.need > 0 ? Math.min(1, snapshot.gauge.value / snapshot.gauge.need) : 0;
    if (this.lastGaugeValue >= 0 && snapshot.gauge.value > this.lastGaugeValue) {
      this.gaugeWrap.dataset.flash = 'true';
      this.gaugeFlashTimer = 0.22;
    }
    this.lastGaugeValue = snapshot.gauge.value;
    this.gaugeWrap.dataset.ready = String(snapshot.gauge.ready);
    this.gaugeWrap.dataset.assist = String(snapshot.gauge.assist);
    this.gaugeFill.style.width = `${(gRatio * 100).toFixed(1)}%`;
    this.gaugeStatus.textContent = snapshot.gauge.ready
      ? 'READY — 合体で開放'
      : snapshot.gauge.assist
        ? `アシスト充電 ${Math.round(gRatio * 100)}%`
        : `${Math.round(gRatio * 100)}%`;

    // 大技ボタン（重力崩壊）
    const slamRatio = snapshot.slam.max > 0 ? Math.min(1, snapshot.slam.charge / snapshot.slam.max) : 0;
    const slamReady = slamRatio >= 1 && snapshot.phase === 'playing';
    const circum = 276.46;
    this.slamCircle.setAttribute('stroke-dashoffset', String((circum * (1 - slamRatio)).toFixed(2)));
    this.slamCircle.setAttribute('stroke', slamReady ? '#ffffff' : ARCADE_COLORS.reduce);
    this.slamButton.dataset.ready = String(slamReady);
    this.slamTitle.textContent = slamReady ? '発動!' : '重力崩壊';
    this.slamPct.textContent = slamReady ? 'MAX' : `${Math.floor(slamRatio * 100)}%`;

    // 次の天体（変わったら再描画）
    const nextSig = `${snapshot.next[0]}:${snapshot.next[1]}:${snapshot.nextIsComet ? 1 : 0}`;
    if (nextSig !== this.lastNextSignature) {
      this.lastNextSignature = nextSig;
      this.renderNextPreview(snapshot.next[0], snapshot.next[1], snapshot.nextIsComet);
    }

    // 所持武装一覧（変わったら再描画）
    const ownedSig =
      CARD_IDS.map((id) => snapshot.levels[id]).join(',') + '|' + snapshot.evolutions.join(',');
    if (ownedSig !== this.lastOwnedSignature) {
      this.lastOwnedSignature = ownedSig;
      this.renderOwnedStrip(this.ownedList, snapshot);
    }

    // カード選びオーバーレイ制御
    if (snapshot.phase === 'choosing' && snapshot.offers && snapshot.offers.length > 0) {
      this.cardOverlay.hidden = false;
      const offerSig = snapshot.offers.map((o) => `${o.id}:${o.nextLevel}`).join('|');
      if (offerSig !== this.lastOffersSignature) {
        this.lastOffersSignature = offerSig;
        this.offerShownAtMs = nowMs;
        this.cardAnimTime = 0;
        this.buildCardOfferGrid(snapshot.offers, snapshot);
      }
      const guarded = !this.canPickCards(nowMs);
      this.cardModal.dataset.guarded = String(guarded);

      const left = Math.max(0, snapshot.chooseLeftSeconds ?? 0);
      this.cardTimerText.textContent = `${left.toFixed(1)}s`;
      this.cardTimerFill.style.width = `${Math.min(100, (left / 6) * 100).toFixed(1)}%`;

      // カードのイラストを毎フレーム動かす
      this.cardAnimTime += this.reducedMotion ? dt * 0.2 : dt;
      for (let i = 0; i < this.cardCanvases.length; i++) {
        const entry = this.cardCanvases[i]!;
        drawCardArt(entry.ctx, entry.id, entry.canvas.width, entry.canvas.height, this.cardAnimTime);
      }
    } else {
      if (!this.cardOverlay.hidden) {
        this.cardOverlay.hidden = true;
        this.lastOffersSignature = '';
        this.cardCanvases = [];
      }
    }

    // 結果オーバーレイ制御
    if (snapshot.phase === 'over') {
      const key = `${snapshot.seed}:${snapshot.tick}`;
      if (this.resultShownForSeedTick !== key) {
        this.resultShownForSeedTick = key;
        this.openResult(snapshot);
      }
    } else if (!this.resultOverlay.hidden) {
      this.resultOverlay.hidden = true;
    }
  }

  private renderNextPreview(first: Tier, second: Tier, isComet: boolean): void {
    const c1 = this.nextMainCanvas.getContext('2d');
    if (c1) {
      c1.clearRect(0, 0, 112, 112);
      if (isComet) {
        drawRainbowComet(c1, 56, 56, 80, 0, 26, 0.5);
      } else {
        drawArcadePlanet(c1, first, 56, 56, 36, 0.5, 0, false);
      }
    }
    const c2 = this.nextSubCanvas.getContext('2d');
    if (c2) {
      c2.clearRect(0, 0, 64, 64);
      drawArcadePlanet(c2, second, 32, 32, 20, 0.5, 0, false);
    }
  }

  private renderOwnedStrip(container: HTMLElement, snapshot: ArcadeSnapshot): void {
    container.innerHTML = '';
    for (const evoId of snapshot.evolutions) {
      container.append(this.makeOwnedChip(evoId, 3, true));
    }
    for (const id of CARD_IDS) {
      const lv = snapshot.levels[id];
      if (lv > 0) container.append(this.makeOwnedChip(id, lv, false));
    }
  }

  private makeOwnedChip(id: CardOffer['id'], level: number, isEvo: boolean): HTMLElement {
    const meta = CARD_CATALOG[id];
    const chip = document.createElement('div');
    chip.className = 'ac-owned-chip';
    chip.dataset.kind = isEvo ? 'evolve' : meta.kind;
    chip.title = `${meta.name} ${isEvo ? '進化' : `Lv${level}`}`;

    const cvs = document.createElement('canvas');
    cvs.width = 48;
    cvs.height = 48;
    const ctx = cvs.getContext('2d');
    if (ctx) drawCardMiniIcon(ctx, id, 48);

    const name = document.createElement('span');
    name.className = 'ac-owned-name';
    name.textContent = meta.name;

    chip.append(cvs, name);
    if (!isEvo) {
      const pips = document.createElement('span');
      pips.className = 'ac-owned-pips';
      for (let k = 1; k <= 3; k++) {
        const pip = document.createElement('span');
        pip.className = 'ac-owned-pip';
        pip.dataset.on = String(k <= level);
        pips.append(pip);
      }
      chip.append(pips);
    }
    return chip;
  }

  private buildCardOfferGrid(offers: readonly CardOffer[], snapshot: ArcadeSnapshot): void {
    this.cardGrid.innerHTML = '';
    this.cardGrid.style.setProperty('--ac-offer-count', String(offers.length));
    this.cardCanvases = [];

    offers.forEach((offer, index) => {
      const meta = CARD_CATALOG[offer.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ac-card-btn';
      btn.dataset.kind = offer.kind;
      btn.dataset.index = String(index);
      btn.style.setProperty('--ac-idx', String(index));

      // 上部バー（種類＋キーボード番号）
      const top = document.createElement('div');
      top.className = 'ac-card-top';
      const kindSpan = document.createElement('span');
      kindSpan.textContent = offer.kind === 'evolve' ? '金カード・進化' : cardKindLabel(offer.kind);
      const keySpan = document.createElement('span');
      keySpan.className = 'ac-card-key';
      keySpan.textContent = String(index + 1);
      top.append(kindSpan, keySpan);

      // 動くイラストキャンバス
      const artWrap = document.createElement('div');
      artWrap.className = 'ac-card-art-wrap';
      const artCanvas = document.createElement('canvas');
      artCanvas.className = 'ac-card-art';
      artCanvas.width = 320;
      artCanvas.height = 200;
      artWrap.append(artCanvas);
      const artCtx = artCanvas.getContext('2d');
      if (artCtx) {
        drawCardArt(artCtx, offer.id, artCanvas.width, artCanvas.height, 0);
        this.cardCanvases.push({ id: offer.id, canvas: artCanvas, ctx: artCtx });
      }

      // テキスト本体（名前・Lv・一言・進化相方）
      const body = document.createElement('div');
      body.className = 'ac-card-body';

      const titleRow = document.createElement('div');
      titleRow.className = 'ac-card-title-row';
      const nameEl = document.createElement('span');
      nameEl.className = 'ac-card-name';
      nameEl.textContent = meta.name;

      const lvEl = document.createElement('span');
      lvEl.className = 'ac-card-lv';
      if (offer.kind === 'evolve') {
        lvEl.textContent = 'EVO';
      } else {
        const curLv = offer.nextLevel - 1;
        for (let k = 1; k <= 3; k++) {
          const pip = document.createElement('span');
          pip.className = 'ac-lv-pip';
          pip.dataset.state = k <= curLv ? 'owned' : k === offer.nextLevel ? 'next' : 'empty';
          lvEl.append(pip);
        }
        const lvTxt = document.createElement('span');
        lvTxt.textContent = `Lv${offer.nextLevel}`;
        lvEl.append(lvTxt);
      }
      titleRow.append(nameEl, lvEl);

      const descEl = document.createElement('p');
      descEl.className = 'ac-card-desc';
      descEl.textContent = meta.levelDesc[offer.nextLevel - 1] ?? meta.shortDesc;

      body.append(titleRow, descEl);

      // 進化相方バッジ（通常カード）または進化元レシピ（金カード）
      const partnerId = offer.partner ?? meta.partner;
      if (isEvolutionId(offer.id) && meta.recipe) {
        const partnerRow = document.createElement('div');
        partnerRow.className = 'ac-card-partner';
        partnerRow.dataset.ready = 'true';
        for (const rId of meta.recipe) {
          const pCvs = document.createElement('canvas');
          pCvs.width = 48;
          pCvs.height = 48;
          const pCtx = pCvs.getContext('2d');
          if (pCtx) drawCardMiniIcon(pCtx, rId, 48);
          partnerRow.append(pCvs);
        }
        const txt = document.createElement('span');
        txt.textContent = `${CARD_CATALOG[meta.recipe[0]].name}＋${CARD_CATALOG[meta.recipe[1]].name}`;
        partnerRow.append(txt);
        body.append(partnerRow);
      } else if (partnerId) {
        const partnerRow = document.createElement('div');
        partnerRow.className = 'ac-card-partner';
        const partnerOwned = snapshot.levels[partnerId] > 0;
        const ready = Boolean(offer.completesEvolution);
        partnerRow.dataset.ready = String(ready);
        const pCvs = document.createElement('canvas');
        pCvs.width = 48;
        pCvs.height = 48;
        const pCtx = pCvs.getContext('2d');
        if (pCtx) drawCardMiniIcon(pCtx, partnerId, 48);
        const txt = document.createElement('span');
        txt.textContent = ready
          ? `進化OK・相方:${CARD_CATALOG[partnerId].name}`
          : partnerOwned
            ? `相方:${CARD_CATALOG[partnerId].name}(所持)`
            : `相方:${CARD_CATALOG[partnerId].name}`;
        partnerRow.append(pCvs, txt);
        body.append(partnerRow);
      }

      btn.append(top, artWrap, body);
      btn.addEventListener('click', () => {
        if (!this.canPickCards()) return;
        btn.dataset.picked = 'true';
        this.callbacks.onPickCard(index);
      });
      btn.addEventListener('pointerenter', () => this.callbacks.onButtonHover?.());

      this.cardGrid.append(btn);
    });
  }

  private openResult(snapshot: ArcadeSnapshot): void {
    const saved = this.storage.saveBest(snapshot.score);
    this.updateBestDisplays();

    this.resultScoreEl.textContent = Math.floor(snapshot.score).toLocaleString('en-US');
    this.resultBestEl.textContent = `BEST ${saved.best.toLocaleString('en-US')}`;
    this.resultNewEl.hidden = !saved.isNew;

    this.resultHighlightsEl.innerHTML = '';
    for (const h of buildHighlights(snapshot)) {
      const row = document.createElement('div');
      row.className = 'ac-highlight-row';
      row.dataset.tone = h.tone;
      row.innerHTML = `
        <span class="ac-highlight-label"><span class="ac-highlight-dot"></span>${h.label}</span>
        <span class="ac-highlight-value">${h.value}</span>
      `;
      this.resultHighlightsEl.append(row);
    }

    this.renderOwnedStrip(this.resultOwnedEl, snapshot);
    this.resultOverlay.hidden = false;
  }

  private drawTitleBackground(): void {
    const canvas = this.titleBgCanvas;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const t = this.reducedMotion ? 0.5 : this.titleAnimTime;
    ctx.fillStyle = ARCADE_COLORS.bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const minSide = Math.min(w, h);

    // 極細同心リング
    ctx.strokeStyle = 'rgba(200, 214, 240, 0.1)';
    ctx.lineWidth = 1.5;
    for (const frac of [0.22, 0.36, 0.5]) {
      ctx.beginPath();
      ctx.arc(cx, cy, minSide * frac, 0, TAU);
      ctx.stroke();
    }

    // 軌道上をゆっくり回るドット天体群
    const orbits = [
      { tier: 0 as Tier, r: 0.22, speed: 0.45, offset: 0.3, size: 15 },
      { tier: 2 as Tier, r: 0.22, speed: 0.45, offset: 3.4, size: 22 },
      { tier: 3 as Tier, r: 0.36, speed: -0.28, offset: 1.1, size: 28 },
      { tier: 5 as Tier, r: 0.36, speed: -0.28, offset: 4.3, size: 36 },
      { tier: 7 as Tier, r: 0.5, speed: 0.16, offset: 2.1, size: 46 },
    ];
    for (const o of orbits) {
      const a = t * o.speed + o.offset;
      const ox = cx + Math.cos(a) * minSide * o.r;
      const oy = cy + Math.sin(a) * minSide * o.r;
      drawArcadePlanet(ctx, o.tier, ox, oy, o.size, t, a, false);
    }

    // 控えめな周回光線 1 本
    const beamA = t * 0.55;
    ctx.strokeStyle = TIER_COLORS[3]!;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(beamA) * minSide * 0.12, cy + Math.sin(beamA) * minSide * 0.12);
    ctx.lineTo(cx + Math.cos(beamA) * minSide * 0.48, cy + Math.sin(beamA) * minSide * 0.48);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  dispose(): void {
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('orientationchange', this.resizeHandler);
    this.root.remove();
  }
}
