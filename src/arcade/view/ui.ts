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

/** カードの裏の印: この遊びの核（瞳） */
const EYE = `<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="24"/><path d="M30 9v10M30 41v10M9 30h10M41 30h10M15 15l7 7M38 38l7 7M45 15l-7 7M22 38l-7 7"/><circle class="p" cx="30" cy="30" r="7"/></svg>`;

type CardNode = {
  b: HTMLButtonElement; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; name: HTMLElement; desc: HTMLElement;
  foot: HTMLElement; pips: HTMLElement; mate: HTMLElement; word: HTMLElement; icons: [HTMLCanvasElement, HTMLCanvasElement]; plus: HTMLElement;
};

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
  private readonly gauge: HTMLElement;
  private readonly gaugeFly: HTMLElement;
  private readonly gaugeFill: HTMLElement;
  private readonly gaugeLeft: HTMLElement;
  private readonly combo: HTMLElement;
  private gaugeAt = { x: 0, y: 0 };
  private gaugeBump = 0;
  private gaugeShown = -1;
  private gaugeText = '';
  private comboChain = 0;
  private comboAge = 9;
  private comboBump = 0;
  private comboSum = false;
  private comboSize = 0.5;
  private nodes: CardNode[] = [];
  private nodesKind = '';
  private readonly ownNodes = new Map<AnyCardId, { box: HTMLElement; pips: HTMLElement }>();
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
  /** ブースの見せる遊びの上にかぶせる板。どこを押しても始まる */
  readonly demoLayer: HTMLElement;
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
        <div class="ac-gauge" aria-label="次のカードまで"><div class="ac-gauge-fly"><div class="ac-gauge-card"><i></i>${EYE}</div></div><p><span>あと</span><b>10</b></p></div>
        <div class="ac-scorebox"><div class="ac-score">0</div><div class="ac-best"></div></div>
        <div class="ac-time">3:00</div>
        <div class="ac-owned"></div>
        <div class="ac-count" aria-hidden="true"></div>
        <div class="ac-bank"></div>
        <div class="ac-mash">${HAND}<i></i></div>
        <div class="ac-combo" hidden><b class="ac-num"></b><b class="ac-unit"></b></div>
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
      <div class="ac-demo" hidden><p>押すと はじまる</p></div>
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
    this.gauge = this.q('.ac-gauge');
    this.gaugeFly = this.q('.ac-gauge-fly');
    this.gaugeFill = this.q('.ac-gauge-card i');
    this.gaugeLeft = this.q('.ac-gauge p b');
    this.combo = this.q('.ac-combo');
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
    this.demoLayer = this.q('.ac-demo');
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
    // カードが近づいて来る場所。PC と横は盤面の右、縦は盤面の上
    const size = kind === 'desktop' ? Math.min(168, (w - boardSize) * 0.34) : kind === 'landscape' ? 66 : 74;
    const top = kind === 'portrait' ? cy + boardSize * 0.5 + size * 0.84 : kind === 'landscape' ? h * 0.4 : h * 0.43;
    this.gaugeAt = { x: kind === 'portrait' ? w * 0.26 : kind === 'landscape' ? w - size * 1.1 - 26 : w - (w - boardSize) * 0.235, y: top };
    st.setProperty('--gx', `${this.gaugeAt.x}px`);
    st.setProperty('--gy', `${this.gaugeAt.y}px`);
    st.setProperty('--gw', `${size}px`);
  }

  /** カードの粒が飛んでいく先（CSS px） */
  gaugeTarget(): { x: number; y: number } {
    return this.gaugeAt;
  }
  /** カードの粒が着いた */
  bumpGauge(): void {
    this.gaugeBump = Math.min(1, this.gaugeBump + 0.35);
  }

  /** 連鎖の段。1 か所に居続け、いちばん長い連鎖だけを数える */
  setCombo(chain: number): void {
    if (chain < this.comboChain && this.comboAge < 0.9) return;
    if (this.comboSum && this.comboAge < 0.7 && chain < this.comboChain + 2) return;
    this.comboChain = chain;
    this.comboSum = false;
    this.comboAge = 0;
    this.comboBump = 1;
    this.paintCombo(String(chain), '連鎖');
  }
  endCombo(chain: number, points: number): void {
    if (chain < this.comboChain || chain < 4) return;
    const m = /^([0-9,.]+)(.*)$/.exec(shortPoints(points));
    this.comboSum = true;
    this.comboAge = 0;
    this.comboBump = 1;
    this.paintCombo(`+${m?.[1] ?? points}`, m?.[2] ?? '');
  }
  private paintCombo(num: string, unit: string): void {
    this.combo.children[0]!.textContent = num;
    this.combo.children[1]!.textContent = unit;
    const c = this.comboChain;
    this.combo.dataset.hot = c >= 12 ? '2' : c >= 5 ? '1' : '0';
    // 字の大きさは変えず、拡大だけで育てる（大きさごとに字を描き起こすと引っかかる）
    this.comboSize = 0.48 + 0.52 * Math.min(1, Math.max(0, (c - 3) / 15));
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
    this.demoLayer.hidden = true;
    this.refreshBest();
  }
  /** 見せる遊び: 画面は本番と同じで、上に「押すと はじまる」だけを置く */
  showDemo(): void {
    this.hideTitle();
    this.demoLayer.hidden = false;
  }
  hideTitle(): void {
    this.demoLayer.hidden = true;
    this.cardLayer.hidden = true;
    this.cardCanvases = [];
    this.endRehearsal();
    this.root.dataset.screen = 'play';
    this.titleLayer.hidden = true;
    this.resultLayer.hidden = true;
    this.resultOn = false;
    this.shown = 0;
    this.offerSig = '';
    this.lastSecond = -1;
    this.comboAge = 9;
    this.comboChain = 0;
    this.combo.hidden = true;
    this.gaugeShown = -1;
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

  sync(s: ArcadeSnapshot, dt: number, isTitle: boolean, toScreen: (x: number, y: number) => { x: number; y: number }, nowMs = performance.now(), launcher = -Math.PI / 2, coaching = false): void {
    if (isTitle) return;
    if (this.root.dataset.phase !== s.phase) this.root.dataset.phase = s.phase;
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
    if (this.scoreEl.textContent !== txt) {
      if (this.scoreEl.textContent!.length !== txt.length) this.scoreBox.style.setProperty('--len', String(txt.length));
      this.scoreEl.textContent = txt;
    }
    this.pop *= Math.exp(-dt * 9);
    this.scoreEl.style.transform = `scale(${(1 + this.pop * 0.13).toFixed(3)})`;
    this.scoreBox.dataset.record = String(this.bestScore > 0 && this.shown > this.bestScore);
    this.syncGauge(s, dt);
    this.comboAge += dt;
    this.comboBump *= Math.exp(-dt * 13);
    const showCombo = this.comboAge < (this.comboSum ? 0.95 : 0.8) && this.calloutLeft <= 0 && s.phase === 'playing' && s.holes.length === 0;
    if (this.combo.hidden === showCombo) this.combo.hidden = !showCombo;
    if (this.comboAge > 0.95) this.comboChain = 0;
    if (showCombo) {
      const out = Math.max(0, this.comboAge - 0.62) / 0.33;
      this.combo.style.transform = `translate(-50%, ${(-50 - out * 40).toFixed(1)}%) scale(${(this.comboSize * (1 + this.comboBump * 0.42)).toFixed(3)})`;
      this.combo.style.opacity = (1 - Math.min(1, out)).toFixed(2);
    }
    // 大技
    const ch = s.slam.max > 0 ? Math.min(1, s.slam.charge / s.slam.max) : 0;
    this.slamArc.style.strokeDashoffset = String(100 - ch * 100);
    const ready = ch >= 1 && s.phase === 'playing';
    if (this.slamButton.dataset.ready !== String(ready)) this.slamButton.dataset.ready = String(ready);
    // 持っている武器
    const sig = `${CARD_IDS.map((id) => s.levels[id]).join('')}|${s.evolutions.join()}`;
    if (sig !== this.ownedSig) {
      this.ownedSig = sig;
      this.syncOwned(s);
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
      this.bank.hidden = top.bank <= 0 || top.stage === 'collapsing' || this.calloutLeft > 0 || !this.cardLayer.hidden;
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
      const lost = s.phase === 'playing' && coaching;
      this.mash.hidden = !lost;
      if (lost) {
        const p = toScreen(Math.cos(launcher) * 425, Math.sin(launcher) * 425);
        this.mash.style.left = `${p.x}px`;
        this.mash.style.top = `${Math.min(window.innerHeight - 90, p.y)}px`;
        this.mash.dataset.calm = 'false';
      }
    }
    this.mash.dataset.slow = String(coaching && !eating);
    this.syncCards(s, dt, nowMs);
  }

  /** 満ちるほどカードが回りながら近づき、もうすぐの時は暴れ、満ちたら金になる */
  private syncGauge(s: ArcadeSnapshot, dt: number): void {
    const g = s.gauge;
    const k = g.ready ? 1 : g.need > 0 ? Math.min(1, g.value / g.need) : 0;
    this.gaugeShown = this.gaugeShown < 0 ? k : this.gaugeShown + (k - this.gaugeShown) * (1 - Math.exp(-dt * 7));
    this.gaugeBump *= Math.exp(-dt * 9);
    const q = this.gaugeShown;
    const hide = s.phase !== 'playing';
    const size = 0.3 + 0.7 * Math.pow(q, 1.25) + this.gaugeBump * 0.09;
    this.gaugeFly.style.transform = `rotate(${(-16 + q * 22).toFixed(1)}deg) scale(${(size * Math.cos((1 - q) * Math.PI * 4)).toFixed(3)}, ${size.toFixed(3)})`;
    this.gaugeFill.style.transform = `scaleY(${q.toFixed(3)})`;
    const state = hide ? 'off' : g.ready ? 'ready' : q > 0.78 ? 'near' : 'far';
    if (this.gauge.dataset.state !== state) this.gauge.dataset.state = state;
    const left = g.ready ? '来る！' : g.need - g.value <= 9 ? String(Math.max(1, Math.ceil(g.need - g.value))) : '';
    if (left !== this.gaugeText) {
      this.gaugeText = left;
      this.gaugeLeft.textContent = left;
      this.gaugeLeft.parentElement!.hidden = left === '';
    }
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
      this.cardCanvases = [];
    }, 460);
  }

  /** 札は先に 4 枚作っておき、中身だけ書き換える（開く瞬間に引っかからないように） */
  private makeNodes(): void {
    const wide = this.layout.kind === 'portrait';
    const px = Math.min(2, window.devicePixelRatio || 1);
    const key = `${wide}${px}`;
    if (this.nodesKind === key) return;
    this.nodesKind = key;
    this.nodes = [0, 1, 2, 3].map((i) => {
      const b = el('button', 'ac-card');
      b.type = 'button';
      b.style.setProperty('--i', String(i));
      b.style.setProperty('--tilt', `${[-1.6, 0.8, -0.7, 1.5][i % 4]}deg`);
      const art = el('canvas', 'ac-card-art');
      art.width = Math.round((wide ? 360 : 300) * px);
      art.height = Math.round((wide ? 150 : 430) * px);
      const ctx = art.getContext('2d')!;
      const txt = el('div', 'ac-card-txt');
      const name = el('b', 'ac-card-name');
      const desc = el('span', 'ac-card-desc');
      const foot = el('div', 'ac-card-foot');
      const pips = el('span', 'ac-pips');
      for (let k = 0; k < 3; k++) pips.append(el('i', ''));
      const mate = el('span', 'ac-mate');
      const word = el('em', '');
      const plus = el('i', 'ac-plus', '+');
      const icons = [el('canvas', 'ac-icon'), el('canvas', 'ac-icon')] as [HTMLCanvasElement, HTMLCanvasElement];
      for (const c of icons) c.width = c.height = 128;
      foot.append(pips, mate);
      txt.append(name, desc, foot);
      const back = el('div', 'ac-card-back');
      back.innerHTML = EYE;
      b.append(art, txt, el('kbd', '', String(i + 1)), back);
      b.addEventListener('click', () => {
        if (!this.canPickCards()) return;
        this.picked = i;
        this.cb.onPickCard(i);
      });
      b.addEventListener('pointerenter', () => this.cb.onButtonHover?.());
      return { b, canvas: art, ctx, name, desc, foot, pips, mate, word, icons, plus };
    });
    this.cardRow.replaceChildren(...this.nodes.map((n) => n.b));
  }

  private copyIcon(id: AnyCardId, to: HTMLCanvasElement): HTMLCanvasElement {
    const g = to.getContext('2d');
    g?.clearRect(0, 0, 128, 128);
    g?.drawImage(this.iconSource(id), 0, 0);
    return to;
  }

  private buildCards(offers: readonly CardOffer[], s: ArcadeSnapshot): void {
    this.makeNodes();
    this.cardCanvases = [];
    this.cardRow.dataset.n = String(offers.length);
    // 近づいて来ていたカードの場所から配る
    this.cardRow.style.setProperty('--fx', `${(this.gaugeAt.x - window.innerWidth / 2).toFixed(0)}px`);
    this.cardRow.style.setProperty('--fy', `${(this.gaugeAt.y - window.innerHeight / 2).toFixed(0)}px`);
    this.nodes.forEach((n, i) => {
      const o = offers[i];
      n.b.hidden = !o;
      delete n.b.dataset.out;
      if (!o) return;
      const meta = CARD_CATALOG[o.id];
      n.b.dataset.kind = o.kind;
      n.b.dataset.id = o.id;
      n.name.textContent = meta.name;
      n.desc.textContent = meta.levelDesc[o.nextLevel - 1] ?? meta.shortDesc;
      this.cardCanvases.push({ id: o.id, canvas: n.canvas, ctx: n.ctx });
      if (isEvolutionId(o.id) && meta.recipe) {
        n.pips.hidden = true;
        n.mate.hidden = false;
        n.mate.dataset.state = 'recipe';
        n.mate.replaceChildren(this.copyIcon(meta.recipe[0], n.icons[0]), n.plus, this.copyIcon(meta.recipe[1], n.icons[1]));
        return;
      }
      n.pips.hidden = false;
      [...n.pips.children].forEach((q, k) => ((q as HTMLElement).dataset.on = k + 1 < o.nextLevel ? 'had' : k + 1 === o.nextLevel ? 'new' : 'no'));
      const mate = o.partner ?? meta.partner;
      n.mate.hidden = !mate;
      if (mate) {
        n.mate.dataset.state = o.completesEvolution ? 'ready' : s.levels[mate] > 0 ? 'have' : 'no';
        n.word.textContent = o.completesEvolution ? '進化！' : '進化';
        n.mate.title = `${CARD_CATALOG[mate].name}と合わせると進化`;
        n.mate.replaceChildren(n.plus, this.copyIcon(mate, n.icons[0]), n.word);
      }
    });
    // 同じ札を使い回すので、配る動きを頭から
    this.cardRow.classList.toggle('ac-deal-b');
  }

  /** 始まる前に、札の板と、カード用の描き場所を 1 回使っておく。終わったら false */
  warmCards(paint: (id: AnyCardId, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => void): void {
    this.makeNodes();
    for (const n of this.nodes) paint('laser', n.canvas, n.ctx);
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
    // 進化の名は、出る大きさのままで先に描いておく（進化の瞬間に引っかからないように）
    const names = Object.keys(CARD_CATALOG).filter((id) => isEvolutionId(id as AnyCardId));
    for (const id of names) {
      const n = el('div', 'ac-say');
      n.dataset.tone = 'gold';
      n.style.setProperty('--size', '1.15');
      n.style.setProperty('--life', '1.5s');
      n.append(el('b', 'ac-word', CARD_CATALOG[id as AnyCardId].name));
      call.append(n);
    }
    // 札: 配る・選ぶ・落ちる・金の 4 つの状態
    const row = el('div', 'ac-cards-row');
    for (const out of ['', 'drop', 'pick', 'evolve']) {
      const c = el('div', 'ac-card');
      c.style.setProperty('--i', '0');
      c.dataset.kind = out === 'evolve' ? 'evolve' : 'grow';
      if (out === 'drop' || out === 'pick') c.dataset.out = out;
      const art = el('canvas', 'ac-card-art');
      art.width = 300;
      art.height = 430;
      art.getContext('2d')?.fillRect(0, 0, 300, 430);
      const txt = el('div', 'ac-card-txt');
      const foot = el('div', 'ac-card-foot');
      const pips = el('span', 'ac-pips');
      for (const on of ['had', 'new', 'no']) {
        const k = el('i', '');
        k.dataset.on = on;
        pips.append(k);
      }
      const mate = el('span', 'ac-mate');
      mate.dataset.state = 'ready';
      mate.append(el('i', 'ac-plus', '+'), el('em', '', '進化！'));
      foot.append(pips, mate);
      txt.append(el('b', 'ac-card-name', '重力機関砲'), el('span', 'ac-card-desc', '撃てば必ずくっつく'), foot);
      const back = el('div', 'ac-card-back');
      back.innerHTML = EYE;
      c.append(art, txt, el('kbd', '', '1234'), back);
      row.append(c);
    }
    // 大技が満ちた時・カードが来る時・残り 5 秒・連鎖・指
    const slam = this.slamButton.cloneNode(true) as HTMLElement;
    slam.dataset.ready = 'true';
    const gauges = ['near', 'ready'].map((st) => {
      const g = this.gauge.cloneNode(true) as HTMLElement;
      g.dataset.state = st;
      g.querySelector('p b')!.textContent = st === 'ready' ? '来る！' : '0123456789';
      return g;
    });
    const combo = el('div', 'ac-combo');
    combo.dataset.hot = '2';
    combo.append(el('b', 'ac-num', '+0123456789.'), el('b', 'ac-unit', '連鎖万億'));
    const count = el('div', 'ac-count');
    count.append(el('b', '', '5'), el('b', '', '4'), el('b', '', '3'), el('b', '', '2'), el('b', '', '1'));
    const bank = el('div', 'ac-bank', '+0123456789,');
    bank.style.setProperty('--k', '1');
    bank.style.left = '50%';
    bank.style.top = '50%';
    const mash = this.mash.cloneNode(true) as HTMLElement;
    mash.hidden = false;
    mash.style.left = '50%';
    mash.style.top = '50%';
    const head = this.cardLayer.querySelector('.ac-cards-head')!.cloneNode(true) as HTMLElement;
    box.append(call, row, head, slam, ...gauges, combo, count, bank, mash);
    this.root.append(box);
    // 重ね合わせの下ごしらえは「透けていない本物の面」でないと効かないので、同じ物を豆粒の大きさで「はじめる」の裏に置く
    const tiny = box.cloneNode(true) as HTMLElement;
    tiny.classList.add('ac-warm-tiny');
    const go = this.q('[data-role="start"]').getBoundingClientRect();
    tiny.style.left = `${go.left + go.width / 2}px`;
    tiny.style.top = `${go.top + go.height / 2}px`;
    this.root.insertBefore(tiny, this.titleLayer);
    window.setTimeout(() => {
      box.remove();
      tiny.remove();
    }, 2200);
    this.rehearse(go.left + go.width / 2, go.top + go.height / 2);
  }

  private rehearsal: number[] = [];
  /** 札を配る→選ぶ→配るを、豆粒の大きさで「はじめる」の裏で 1 回通しておく */
  private rehearse(x: number, y: number): void {
    const st = this.cardLayer.style;
    const none = { levels: Object.fromEntries(CARD_IDS.map((id) => [id, 1])) } as unknown as ArcadeSnapshot;
    const deal = (ids: readonly AnyCardId[]): void => {
      this.cardLayer.dataset.leaving = 'false';
      this.cardLayer.hidden = false;
      this.buildCards(ids.map((id) => ({ id, kind: CARD_CATALOG[id].kind, nextLevel: 2 as const, completesEvolution: id === 'rain' })), none);
      this.cardCanvases = [];
    };
    const leave = (k: number): void => {
      this.cardLayer.dataset.leaving = 'true';
      this.nodes.forEach((n, i) => (n.b.dataset.out = i === k ? 'pick' : 'drop'));
    };
    st.transformOrigin = '0 0';
    st.transform = `translate(${x - window.innerWidth * 0.015}px, ${y - window.innerHeight * 0.015}px) scale(0.03)`;
    const plan: readonly [number, () => void][] = [
      [60, () => deal(['rain', 'laser', 'rapid'])],
      [620, () => leave(1)],
      [1150, () => deal(['rain', 'laser', 'rapid', 'gatling'])],
      [1700, () => leave(3)],
      [2250, () => this.endRehearsal()],
    ];
    this.rehearsal = plan.map(([ms, fn]) => window.setTimeout(fn, ms));
  }
  private endRehearsal(): void {
    // すぐ始めた時に、豆粒が盤面に残らないようにする
    this.root.querySelectorAll('.ac-warm, .ac-warm-tiny').forEach((n) => n.remove());
    if (this.rehearsal.length === 0) return;
    for (const t of this.rehearsal) window.clearTimeout(t);
    this.rehearsal = [];
    this.cardLayer.hidden = true;
    this.cardLayer.style.transform = '';
  }

  /** 小さな絵を先に描いておく（カードが開く瞬間に引っかからないように）。全部終わったら false */
  warmIcons(): boolean {
    for (const id of Object.keys(CARD_CATALOG) as AnyCardId[]) {
      if (!this.iconCache.has(id)) {
        this.iconSource(id);
        return true;
      }
    }
    return false;
  }

  private iconSource(id: AnyCardId): HTMLCanvasElement {
    let src = this.iconCache.get(id);
    if (!src) {
      src = el('canvas', '');
      src.width = src.height = 128;
      const c = src.getContext('2d');
      if (c) this.paintIcon(id, c);
      this.iconCache.set(id, src);
      this.ownNode(id);
    }
    return src;
  }
  private icon(id: AnyCardId): HTMLCanvasElement {
    const out = el('canvas', 'ac-icon');
    out.width = out.height = 128;
    return this.copyIcon(id, out);
  }

  /** 左下の武器の並び。12 個を先に作っておき、見せるかどうかだけを変える */
  private ownNode(id: AnyCardId): { box: HTMLElement; pips: HTMLElement } {
    let n = this.ownNodes.get(id);
    if (!n) {
      const box = el('div', 'ac-own');
      box.title = CARD_CATALOG[id].name;
      box.dataset.evo = String(isEvolutionId(id));
      box.hidden = true;
      const pips = el('span', 'ac-pips');
      for (let k = 0; k < 3; k++) pips.append(el('i', ''));
      box.append(this.icon(id));
      if (!isEvolutionId(id)) box.append(pips);
      n = { box, pips };
      this.ownNodes.set(id, n);
      this.owned.append(box);
    }
    return n;
  }
  private syncOwned(s: ArcadeSnapshot): void {
    const used = new Set<AnyCardId>();
    for (const e of s.evolutions) for (const x of CARD_CATALOG[e].recipe ?? []) used.add(x);
    for (const id of Object.keys(CARD_CATALOG) as AnyCardId[]) {
      const evo = isEvolutionId(id);
      const lv = evo ? (s.evolutions.includes(id) ? 1 : 0) : s.levels[id];
      const on = lv > 0 && !used.has(id);
      const n = this.ownNode(id);
      if (n.box.hidden === on) n.box.hidden = !on;
      n.box.style.order = evo ? '0' : '1';
      if (on && !evo) [...n.pips.children].forEach((q, k) => ((q as HTMLElement).dataset.on = k < lv ? 'had' : 'no'));
    }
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
    const digits = s.score.toLocaleString('en-US').length;
    left.style.setProperty('--len', String(Math.max(7, digits)));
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
    left.append(act);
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

  finishResult(): void {
    const n = this.resultLayer.querySelector<HTMLElement>('.ac-res-score');
    if (n) n.dataset.done = 'true';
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
