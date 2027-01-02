// 画面の文字と部品（HTML）。盤面・カードの絵・背景は WebGL 側。
// 決まり: 枠や箱で囲まない。数字は自作の書体 GC Mass、点は金、危険は赤。大きな言葉は同時に 1 つ。
import type { ArcadeSnapshot, CardId, CardOffer } from '../types';
import { CARD_CATALOG, CARD_IDS, type AnyCardId, isEvolutionId } from './catalog';
import type { Callout } from './effects';
import { shortPoints } from './palette';
import { type RunStory, momentName } from './story';

export const ARCADE_BEST_STORAGE_KEY = 'gravity_core_arcade_best_v1';
/** 連打中の押し間違いを防ぐガード時間（ms） */
export const CARD_PICK_GUARD_MS = 350;

export type ArcadeLayoutKind = 'desktop' | 'portrait' | 'landscape';

export function measureArcadeLayout(width: number, height: number): { kind: ArcadeLayoutKind; boardSize: number; cx: number; cy: number } {
  if (width > height && height < 520) {
    return { kind: 'landscape', boardSize: Math.max(220, Math.floor(Math.min(height * 1.02, width - 300))), cx: width / 2, cy: height * 0.51 };
  }
  if (width >= 900 && height >= 520) {
    return { kind: 'desktop', boardSize: Math.max(360, Math.floor(Math.min(height * 1.0, width * 0.74))), cx: width / 2, cy: height * 0.512 };
  }
  // スマホ縦: 盤面を幅いっぱい、画面のまん中へ。下は親指の大技と武器
  return { kind: 'portrait', boardSize: Math.max(240, Math.floor(Math.min(width * 1.07, height * 0.66))), cx: width / 2, cy: height * 0.465 };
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
      priority: s.holeBest > 0 ? 110 : 10,
      item: { label: '穴の大爆発', value: `+${shortPoints(s.holeBest)}`, tone: 'reduce' },
    },
    {
      priority: s.maxChain >= 2 ? 95 + s.maxChain * 5 : 20,
      item: { label: '最大連鎖', value: `${s.maxChain}連鎖`, tone: 'grow' },
    },
    {
      priority: snapshot.evolutions.length > 0 ? 120 + snapshot.evolutions.length * 10 : 5,
      item: {
        label: '進化',
        value:
          snapshot.evolutions.length > 0
            ? snapshot.evolutions.map((id) => CARD_CATALOG[id].name).join(' / ')
            : 'なし',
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
  onResize: () => void;
  onButtonHover?: () => void;
}>;

export type CardCanvas = { id: AnyCardId; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
/** 所持の一覧の小さな絵。WebGL 側が 1 回だけ描いて返す */
export type IconPainter = (id: AnyCardId, ctx: CanvasRenderingContext2D) => void;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text) n.textContent = text;
  return n;
};

const HAND = `<svg viewBox="0 0 64 80" aria-hidden="true"><path d="M22 74c-3-9-12-17-16-26-2-5 4-8 8-4l6 7V12c0-8 11-8 11 0v22c1-6 10-5 10 1v3c1-5 9-4 9 1v4c2-4 8-2 8 2v11c0 8-3 12-5 18z" fill="#f1ede2" stroke="#120c08" stroke-width="4" stroke-linejoin="round"/></svg>`;

export class ArcadeUi {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  /** 盤面の四角（押した場所 → 向きの計算にだけ使う） */
  readonly board: HTMLElement;
  readonly slamButton: HTMLButtonElement;
  cardCanvases: CardCanvas[] = [];
  cardTime = 0;
  /** 題字の中の穴の場所（CSS px） */
  title = { x: 0, y: 0, w: 1, h: 1, hx: 0, hy: 0, hr: 30 };
  cx = 0;
  cy = 0;

  private readonly q: <T extends Element = HTMLElement>(s: string) => T;
  private readonly hud: HTMLElement;
  private readonly timeEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly scoreBox: HTMLElement;
  private readonly bestEl: HTMLElement;
  private readonly xpFill: HTMLElement;
  private readonly xp: HTMLElement;
  private readonly owned: HTMLElement;
  private readonly slamArc: SVGCircleElement;
  private readonly callout: HTMLElement;
  private readonly bank: HTMLElement;
  private readonly mash: HTMLElement;
  private readonly count: HTMLElement;
  private readonly titleLayer: HTMLElement;
  private readonly cardLayer: HTMLElement;
  private readonly cardRow: HTMLElement;
  private readonly cardTimer: HTMLElement;
  private readonly resultLayer: HTMLElement;
  private readonly muteBtns: HTMLButtonElement[];
  private readonly reducedBtns: HTMLButtonElement[];

  private layout = measureArcadeLayout(1440, 900);
  private shown = 0;
  private bestScore = 0;
  private pop = 0;
  private offerSig = '';
  private offerAt = 0;
  private picked = -1;
  private ownedSig = '';
  private lastSecond = -1;
  private calloutLeft = 0;
  private bankShown = 0;
  private resultOn = false;
  private iconCache = new Map<AnyCardId, HTMLCanvasElement>();
  private readonly onResizeWin = (): void => this.measure();

  constructor(
    host: HTMLElement,
    private readonly cb: ArcadeUiCallbacks,
    private readonly storage: ArcadeStorage,
    private readonly paintIcon: IconPainter,
  ) {
    const root = el('div', 'ac-root');
    this.root = root;
    root.innerHTML = `
      <canvas class="ac-gl" aria-label="GRAVITY CORE 盤面"></canvas>
      <div class="ac-board"></div>
      <div class="ac-hud">
        <div class="ac-xp" aria-label="次のカードまで"><div class="ac-xp-fill"></div><i class="ac-xp-card"></i></div>
        <div class="ac-scorebox"><div class="ac-score">0</div><div class="ac-best"></div></div>
        <div class="ac-time">3:00</div>
        <div class="ac-owned"></div>
        <div class="ac-count" aria-hidden="true"></div>
        <div class="ac-bank"></div>
        <div class="ac-mash">${HAND}<i></i></div>
        <div class="ac-callout" aria-live="off"></div>
        <button type="button" class="ac-slam" data-ready="false" aria-label="大技 重力崩壊">
          <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="bg" cx="50" cy="50" r="44"/><circle class="arc" cx="50" cy="50" r="44" pathLength="100" transform="rotate(-90 50 50)"/></svg>
          <span class="ac-slam-name">重力<br>崩壊</span><kbd>SPACE</kbd>
        </button>
      </div>
      <div class="ac-cards" hidden role="dialog" aria-label="カードを選ぶ">
        <div class="ac-cards-head"><h2>選べ！</h2><div class="ac-cards-timer"><i></i></div></div>
        <div class="ac-cards-row"></div>
      </div>
      <div class="ac-result" hidden role="dialog" aria-label="結果"></div>
      <div class="ac-title">
        <h1 class="ac-sr">GRAVITY CORE</h1>
        <div class="ac-title-foot">
          <p class="ac-title-line">押すだけ。3分で、宇宙をつぶせ。</p>
          <button type="button" class="ac-go" data-role="start">はじめる</button>
          <p class="ac-title-best"></p>
        </div>
      </div>
      <div class="ac-util"><button type="button" data-role="mute" aria-pressed="false">音 あり</button><button type="button" data-role="reduced" aria-pressed="false">動き 大</button></div>`;
    this.q = <T extends Element>(s: string): T => root.querySelector<T>(s)!;
    this.canvas = this.q('.ac-gl');
    this.board = this.q('.ac-board');
    this.hud = this.q('.ac-hud');
    this.timeEl = this.q('.ac-time');
    this.scoreEl = this.q('.ac-score');
    this.scoreBox = this.q('.ac-scorebox');
    this.bestEl = this.q('.ac-best');
    this.xp = this.q('.ac-xp');
    this.xpFill = this.q('.ac-xp-fill');
    this.owned = this.q('.ac-owned');
    this.slamButton = this.q('.ac-slam');
    this.slamArc = this.q('.ac-slam .arc');
    this.callout = this.q('.ac-callout');
    this.bank = this.q('.ac-bank');
    this.mash = this.q('.ac-mash');
    this.count = this.q('.ac-count');
    this.titleLayer = this.q('.ac-title');
    this.cardLayer = this.q('.ac-cards');
    this.cardRow = this.q('.ac-cards-row');
    this.cardTimer = this.q('.ac-cards-timer i');
    this.resultLayer = this.q('.ac-result');
    this.muteBtns = [this.q('[data-role="mute"]')];
    this.reducedBtns = [this.q('[data-role="reduced"]')];
    this.muteBtns[0]!.addEventListener('click', () => cb.onToggleMute());
    this.reducedBtns[0]!.addEventListener('click', () => cb.onToggleReduced());
    const go = this.q<HTMLButtonElement>('[data-role="start"]');
    go.addEventListener('click', () => cb.onStart());
    go.addEventListener('pointerenter', () => cb.onButtonHover?.());
    host.innerHTML = '';
    host.append(root);
    window.addEventListener('resize', this.onResizeWin);
    window.addEventListener('orientationchange', this.onResizeWin);
    this.place();
    this.refreshBest();
  }

  private place(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.layout = measureArcadeLayout(w, h);
    const { kind, boardSize, cx, cy } = this.layout;
    this.cx = cx;
    this.cy = cy;
    this.root.dataset.layout = kind;
    const st = this.root.style;
    st.setProperty('--b', `${boardSize}px`);
    st.setProperty('--cx', `${cx}px`);
    st.setProperty('--cy', `${cy}px`);
  }

  measure(): void {
    this.place();
    this.cb.onResize();
  }

  getLayout(): { kind: ArcadeLayoutKind; boardSize: number } {
    return { kind: this.layout.kind, boardSize: this.layout.boardSize };
  }

  /** スコアの数字の場所（CSS px） */
  scoreTarget(): { x: number; y: number } {
    const r = this.scoreBox.getBoundingClientRect();
    return this.layout.kind === 'portrait' ? { x: r.right - r.width * 0.4, y: r.top + r.height * 0.4 } : { x: r.left + Math.min(150, r.width * 0.5), y: r.top + r.height * 0.4 };
  }

  setReducedMotion(on: boolean): void {
    this.root.dataset.reduced = String(on);
    for (const b of this.reducedBtns) {
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? '動き 小' : '動き 大';
    }
  }
  setMuted(on: boolean): void {
    for (const b of this.muteBtns) {
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? '音 なし' : '音 あり';
    }
  }

  private refreshBest(): void {
    this.bestScore = this.storage.getBest();
    this.q('.ac-title-best').textContent = this.bestScore > 0 ? `最高 ${this.bestScore.toLocaleString('en-US')}` : '';
    this.bestEl.textContent = this.bestScore > 0 ? `最高 ${shortPoints(this.bestScore)}` : '';
  }

  showTitle(): void {
    this.root.dataset.screen = 'title';
    this.titleLayer.hidden = false;
    this.cardLayer.hidden = true;
    this.resultLayer.hidden = true;
    this.resultOn = false;
    this.refreshBest();
  }
  hideTitle(): void {
    this.root.dataset.screen = 'play';
    this.titleLayer.hidden = true;
    this.resultLayer.hidden = true;
    this.resultOn = false;
    this.shown = 0;
    this.offerSig = '';
    this.lastSecond = -1;
    this.callout.replaceChildren();
    this.calloutLeft = 0;
    this.refreshBest();
  }
  isResult(): boolean {
    return this.resultOn;
  }

  /** 点の粒・合計がスコアへ着いた */
  popScore(big = false): void {
    this.pop = Math.min(1.4, this.pop + (big ? 1 : 0.28));
  }

  /** 大きな言葉。前の物は消えて、必ず 1 つになる */
  say(c: Callout): void {
    const n = el('div', 'ac-say');
    n.dataset.tone = c.tone;
    n.style.setProperty('--size', String(c.size));
    n.style.setProperty('--life', `${c.life}s`);
    const num = /^[+0-9,.]+/.exec(c.text)?.[0] ?? '';
    if (num) {
      n.append(el('b', 'ac-num', num));
      const rest = c.text.slice(num.length);
      if (rest) n.append(el('b', 'ac-unit', rest));
      else if (c.sub) n.append(el('b', 'ac-unit', c.sub));
      if (rest && c.sub) n.append(el('small', '', c.sub));
    } else {
      n.append(el('b', 'ac-word', c.text));
      if (c.sub) {
        const m = /^[+0-9,.]+/.exec(c.sub)?.[0] ?? '';
        const s = el('small', 'ac-subnum');
        if (m) s.append(el('b', 'ac-num', m), el('b', 'ac-unit', c.sub.slice(m.length)));
        else s.textContent = c.sub;
        n.append(s);
      }
    }
    this.callout.replaceChildren(n);
    this.calloutLeft = c.life;
  }

  canPickCards(nowMs = performance.now()): boolean {
    return !this.cardLayer.hidden && this.picked < 0 && nowMs - this.offerAt >= CARD_PICK_GUARD_MS;
  }

  sync(s: ArcadeSnapshot, dt: number, isTitle: boolean, toScreen: (x: number, y: number) => { x: number; y: number }, nowMs = performance.now(), launcher = -Math.PI / 2): void {
    if (isTitle) return;
    if (this.calloutLeft > 0) {
      this.calloutLeft -= dt;
      if (this.calloutLeft <= 0) this.callout.replaceChildren();
    }
    // 時間
    const sec = Math.ceil(s.timeLeftSeconds);
    const last = s.phase === 'playing' && s.timeLeftSeconds <= 10;
    if (sec !== this.lastSecond) {
      this.lastSecond = sec;
      this.timeEl.textContent = formatTimeLeft(sec);
      this.timeEl.dataset.urgent = String(last);
      if (sec <= 5 && sec > 0 && last) this.count.replaceChildren(el('b', '', String(sec)));
      else this.count.replaceChildren();
    }
    // 点。数字は回りながら追いつく
    this.shown += (s.score - this.shown) * (1 - Math.exp(-dt * 8));
    if (Math.abs(s.score - this.shown) < 60) this.shown = s.score;
    const txt = Math.floor(this.shown).toLocaleString('en-US');
    if (this.scoreEl.textContent !== txt) this.scoreEl.textContent = txt;
    this.pop *= Math.exp(-dt * 9);
    this.scoreEl.style.transform = `scale(${(1 + this.pop * 0.13).toFixed(3)})`;
    this.scoreBox.dataset.record = String(this.bestScore > 0 && this.shown > this.bestScore);
    // カードまで
    const g = s.gauge;
    this.xpFill.style.transform = `scaleX(${(g.need > 0 ? Math.min(1, g.value / g.need) : 0).toFixed(4)})`;
    this.xp.dataset.ready = String(g.ready);
    // 大技
    const ch = s.slam.max > 0 ? Math.min(1, s.slam.charge / s.slam.max) : 0;
    this.slamArc.style.strokeDashoffset = String(100 - ch * 100);
    const ready = ch >= 1 && s.phase === 'playing';
    if (this.slamButton.dataset.ready !== String(ready)) this.slamButton.dataset.ready = String(ready);
    // 持っている武器
    const sig = `${CARD_IDS.map((id) => s.levels[id]).join('')}|${s.evolutions.join()}`;
    if (sig !== this.ownedSig) {
      this.ownedSig = sig;
      this.fillOwned(this.owned, s);
    }
    // ブラックホール: たまっていく点と、連打の指
    let top = s.holes[0];
    for (const h of s.holes) if (top && h.bank > top.bank) top = h;
    const eating = top && top.stage !== 'opening' && s.phase === 'playing';
    if (top && eating) {
      this.bankShown += (top.bank - this.bankShown) * (1 - Math.exp(-dt * 12));
      const p = toScreen(top.x, top.y);
      const r = (top.radius * this.layout.boardSize) / 960;
      const H = window.innerHeight;
      const up = p.y - r * 1.5 > H * 0.2;
      // 大きな言葉が出ている間は、穴の点を引っ込める（重ねない）
      this.bank.hidden = top.bank <= 0 || top.stage === 'collapsing' || this.calloutLeft > 0;
      const b = Math.floor(this.bankShown);
      this.bank.textContent = `+${b.toLocaleString('en-US')}`;
      const k = Math.min(1, Math.log10(Math.max(1, b / 1500)) / 2.5);
      this.bank.style.setProperty('--k', k.toFixed(3));
      const W = window.innerWidth;
      const half = Math.min(W * 0.46, 40 + k * 190);
      this.bank.style.left = `${Math.max(half, Math.min(W - half, p.x))}px`;
      this.bank.style.top = `${up ? p.y - r * 1.75 : p.y + r * 1.75}px`;
      this.bank.dataset.below = String(!up);
      this.mash.hidden = top.stage === 'collapsing';
      this.mash.style.left = `${Math.min(W - 60, p.x + r * 1.15)}px`;
      this.mash.style.top = `${p.y + r * 0.75}px`;
      this.mash.dataset.calm = String(top.frenzy > 0.55);
    } else {
      this.bankShown = 0;
      this.bank.hidden = true;
      // まだ 1 度も撃っていない人には、発射台を押す指を見せる
      const lost = s.phase === 'playing' && s.stats.shots === 0;
      this.mash.hidden = !lost;
      if (lost) {
        const p = toScreen(Math.cos(launcher) * 425, Math.sin(launcher) * 425);
        this.mash.style.left = `${p.x}px`;
        this.mash.style.top = `${Math.min(window.innerHeight - 90, p.y)}px`;
        this.mash.dataset.calm = 'false';
      }
    }
    this.mash.dataset.slow = String(s.stats.shots === 0);
    this.syncCards(s, dt, nowMs);
  }

  // ── カード ──
  private syncCards(s: ArcadeSnapshot, dt: number, nowMs: number): void {
    if (s.phase === 'choosing' && s.offers && s.offers.length > 0) {
      const sig = `${s.gauge.picked}:${s.offers.map((o) => o.id + o.nextLevel).join('|')}`;
      if (sig !== this.offerSig) {
        this.offerSig = sig;
        this.offerAt = nowMs;
        this.picked = -1;
        this.cardTime = 0;
        this.cardLayer.hidden = false;
        this.callout.replaceChildren();
        this.cardLayer.dataset.leaving = 'false';
        this.buildCards(s.offers, s);
      }
      this.cardTime += dt;
      const left = Math.max(0, s.chooseLeftSeconds ?? 0);
      this.cardTimer.style.transform = `scaleX(${Math.min(1, left / 6).toFixed(3)})`;
      return;
    }
    if (this.cardLayer.hidden || this.cardLayer.dataset.leaving === 'true') {
      if (!this.cardLayer.hidden) this.cardTime += dt;
      return;
    }
    // 選んだ 1 枚が前へ飛び出し、残りは落ちる
    this.cardLayer.dataset.leaving = 'true';
    const btns = [...this.cardRow.children] as HTMLElement[];
    if (this.picked < 0) {
      const own = btns.findIndex((b) => b.dataset.kind === 'evolve' && s.evolutions.includes(b.dataset.id as never));
      this.picked = own >= 0 ? own : Math.floor(btns.length / 2);
    }
    btns.forEach((b, i) => (b.dataset.out = i === this.picked ? 'pick' : 'drop'));
    const sig = this.offerSig;
    window.setTimeout(() => {
      if (this.offerSig !== sig) return;
      this.cardLayer.hidden = true;
      this.cardRow.replaceChildren();
      this.cardCanvases = [];
    }, 460);
  }

  private buildCards(offers: readonly CardOffer[], s: ArcadeSnapshot): void {
    this.cardRow.replaceChildren();
    this.cardCanvases = [];
    this.cardRow.dataset.n = String(offers.length);
    const wide = this.layout.kind === 'portrait';
    offers.forEach((o, i) => {
      const meta = CARD_CATALOG[o.id];
      const b = el('button', 'ac-card');
      b.type = 'button';
      b.dataset.kind = o.kind;
      b.dataset.id = o.id;
      b.style.setProperty('--i', String(i));
      b.style.setProperty('--tilt', `${[-1.6, 0.8, -0.7, 1.5][i % 4]}deg`);
      const art = el('canvas', 'ac-card-art');
      const px = Math.min(2, window.devicePixelRatio || 1);
      art.width = Math.round((wide ? 360 : 300) * px);
      art.height = Math.round((wide ? 150 : 430) * px);
      const ctx = art.getContext('2d');
      if (ctx) this.cardCanvases.push({ id: o.id, canvas: art, ctx });
      const txt = el('div', 'ac-card-txt');
      txt.append(el('b', 'ac-card-name', meta.name), el('span', 'ac-card-desc', meta.levelDesc[o.nextLevel - 1] ?? meta.shortDesc));
      const foot = el('div', 'ac-card-foot');
      if (isEvolutionId(o.id) && meta.recipe) {
        foot.append(this.icon(meta.recipe[0]), el('i', 'ac-plus', '+'), this.icon(meta.recipe[1]));
      } else {
        const pips = el('span', 'ac-pips');
        for (let k = 1; k <= 3; k++) {
          const p = el('i', '');
          p.dataset.on = k < o.nextLevel ? 'had' : k === o.nextLevel ? 'new' : 'no';
          pips.append(p);
        }
        foot.append(pips);
        const mate = o.partner ?? meta.partner;
        if (mate) {
          const m = el('span', 'ac-mate');
          const have = s.levels[mate] > 0;
          m.dataset.state = o.completesEvolution ? 'ready' : have ? 'have' : 'no';
          m.append(el('i', 'ac-plus', '+'), this.icon(mate), el('em', '', o.completesEvolution ? '進化！' : '進化'));
          m.title = `${CARD_CATALOG[mate].name}と合わせると進化`;
          foot.append(m);
        }
      }
      txt.append(foot);
      b.append(art, txt, el('kbd', '', String(i + 1)));
      b.addEventListener('click', () => {
        if (!this.canPickCards()) return;
        this.picked = i;
        this.cb.onPickCard(i);
      });
      b.addEventListener('pointerenter', () => this.cb.onButtonHover?.());
      this.cardRow.append(b);
    });
  }

  /** 大きな言葉と札を、見えない薄さで 1 回ずつ描かせておく */
  warmDom(): void {
    const box = el('div', 'ac-warm');
    box.setAttribute('aria-hidden', 'true');
    const call = el('div', 'ac-callout');
    for (const tone of ['plain', 'gold', 'danger', 'ice']) {
      const n = el('div', 'ac-say');
      n.dataset.tone = tone;
      n.style.setProperty('--size', '1.5');
      n.style.setProperty('--life', '1.6s');
      n.append(el('b', 'ac-num', '+0123456789,.'), el('b', 'ac-unit', '万億連鎖'), el('b', 'ac-word', '超新星重力崩壊暴走大群巨星、来る粉砕逃げられたそこまで'));
      call.append(n);
    }
    const row = el('div', 'ac-cards-row');
    for (const kind of ['grow', 'evolve']) {
      const c = el('div', 'ac-card');
      c.dataset.kind = kind;
      c.dataset.out = kind === 'grow' ? 'drop' : 'pick';
      const art = el('canvas', 'ac-card-art');
      art.width = 300;
      art.height = 430;
      art.getContext('2d')?.fillRect(0, 0, 300, 430);
      const txt = el('div', 'ac-card-txt');
      txt.append(el('b', 'ac-card-name', '重力機関砲'), el('span', 'ac-card-desc', '撃てば必ずくっつく'));
      c.append(art, txt);
      row.append(c);
    }
    box.append(call, row);
    this.root.append(box);
    window.setTimeout(() => box.remove(), 2200);
  }

  /** 小さな絵を先に描いておく（カードが開く瞬間に引っかからないように）。全部終わったら false */
  warmIcons(): boolean {
    for (const id of Object.keys(CARD_CATALOG) as AnyCardId[]) {
      if (!this.iconCache.has(id)) {
        this.icon(id);
        return true;
      }
    }
    return false;
  }

  private icon(id: AnyCardId): HTMLCanvasElement {
    let src = this.iconCache.get(id);
    if (!src) {
      src = el('canvas', '');
      src.width = src.height = 128;
      const c = src.getContext('2d');
      if (c) this.paintIcon(id, c);
      this.iconCache.set(id, src);
    }
    const out = el('canvas', 'ac-icon');
    out.width = out.height = 128;
    out.getContext('2d')?.drawImage(src, 0, 0);
    return out;
  }

  private fillOwned(box: HTMLElement, s: ArcadeSnapshot): void {
    const list: { id: AnyCardId; lv: number }[] = s.evolutions.map((id) => ({ id, lv: 0 }));
    const used = new Set<CardId>();
    for (const e of s.evolutions) for (const r of CARD_CATALOG[e].recipe ?? []) used.add(r);
    for (const id of CARD_IDS) if (s.levels[id] > 0 && !used.has(id)) list.push({ id, lv: s.levels[id] });
    box.replaceChildren(
      ...list.map(({ id, lv }) => {
        const d = el('div', 'ac-own');
        d.dataset.evo = String(lv === 0);
        d.title = CARD_CATALOG[id].name;
        d.append(this.icon(id));
        if (lv > 0) {
          const p = el('span', 'ac-pips');
          for (let k = 1; k <= 3; k++) {
            const i = el('i', '');
            i.dataset.on = k <= lv ? 'had' : 'no';
            p.append(i);
          }
          d.append(p);
        }
        return d;
      }),
    );
  }

  // ── 結果 ──
  openResult(s: ArcadeSnapshot, story: RunStory, photo: HTMLCanvasElement | null): void {
    const before = this.storage.getBest();
    const saved = this.storage.saveBest(s.score);
    this.resultOn = true;
    this.root.dataset.screen = 'result';
    const box = this.resultLayer;
    box.replaceChildren();
    const left = el('div', 'ac-res-main');
    left.append(el('p', 'ac-res-nick', story.nickname(s)), el('div', 'ac-res-score', '0'));
    const diff = s.score - before;
    left.append(el('p', 'ac-res-best', before <= 0 ? '最初の記録' : saved.isNew ? `自己新　前より +${shortPoints(diff)}` : `最高まで あと ${shortPoints(-diff)}`));
    left.lastElementChild!.setAttribute('data-new', String(saved.isNew && before > 0));
    const own = el('div', 'ac-owned ac-res-own');
    this.fillOwned(own, s);
    left.append(own);
    box.append(left);
    const best = story.best;
    if (best && photo) {
      const fig = el('figure', 'ac-photo');
      const cap = el('figcaption', '');
      cap.append(el('span', '', `残り ${formatTimeLeft(Math.ceil(Math.max(0, 180 - best.at)))}　${momentName(best.kind)}`));
      if (best.kind !== 'evolve') cap.append(el('b', '', `+${shortPoints(best.points)}`));
      fig.append(photo, cap);
      box.append(fig);
    }
    const flags = el('div', 'ac-res-flags');
    box.append(flags);
    const act = el('div', 'ac-res-act');
    const again = el('button', 'ac-go', 'もう一度');
    again.type = 'button';
    again.dataset.role = 'retry';
    again.addEventListener('click', () => this.cb.onRetry());
    again.addEventListener('pointerenter', () => this.cb.onButtonHover?.());
    const back = el('button', 'ac-back', 'タイトルへ');
    back.type = 'button';
    back.addEventListener('click', () => this.cb.onTitle());
    act.append(again, back);
    box.append(act);
    box.hidden = false;
  }

  /** 山の絵の上の旗（場所は描く側が決める） */
  setFlags(list: readonly { x: number; y: number; name: string; points: number; on: boolean; big: boolean }[]): void {
    const box = this.resultLayer.querySelector('.ac-res-flags');
    if (!box) return;
    while (box.children.length < list.length) {
      const f = el('div', 'ac-flag');
      f.append(el('span', ''), el('b', ''));
      box.append(f);
    }
    list.forEach((m, i) => {
      const f = box.children[i] as HTMLElement;
      f.style.left = `${m.x.toFixed(1)}px`;
      f.style.top = `${m.y.toFixed(1)}px`;
      f.dataset.on = String(m.on);
      f.dataset.big = String(m.big);
      if (!f.children[0]!.textContent) {
        f.children[0]!.textContent = m.name;
        f.children[1]!.textContent = m.points > 0 ? `+${shortPoints(m.points)}` : '';
      }
    });
  }

  setResultScore(v: number): void {
    const n = this.resultLayer.querySelector('.ac-res-score');
    if (n) n.textContent = Math.floor(v).toLocaleString('en-US');
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResizeWin);
    window.removeEventListener('orientationchange', this.onResizeWin);
    this.root.remove();
  }
}
