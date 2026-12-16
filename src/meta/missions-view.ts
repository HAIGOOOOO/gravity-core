// 観測ミッション・実績ビュー（DESIGN.md 準拠）。
// 点のメーター・44×44 ドット紋章・8 ドット進捗バー・宇宙観測ノートを描画する。

import type {
  MissionArtKind,
  MissionCategory,
  MissionItemView,
  MissionStore,
} from './missions';
import { DUST, INK, STELLAR, TAU } from '../render/dots/palette';

type FilterKey = 'all' | MissionCategory;

const FILTER_TABS: readonly Readonly<{ key: FilterKey; label: string }>[] = [
  { key: 'all', label: 'ALL' },
  { key: 'chain', label: '連鎖' },
  { key: 'special', label: '特殊' },
  { key: 'tier', label: '天体' },
  { key: 'mode', label: 'モード' },
];

const TEXT = {
  title: '観測ミッション・実績',
  rule: '条件を満たすと宇宙観測ノートが解放されます。',
  filtersLabel: 'ミッションの分類',
  done: 'DONE',
  lockedNote: 'LOCKED · 観測ノート未解放',
  empty: '該当するミッションはありません。',
} as const;

const EMBLEM_SIZE = 44;
const PROGRESS_DOTS = 8;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function accentColorFor(tier: number): string {
  return STELLAR[tier] ?? INK;
}

function drawDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/** 44×44 論理座標に各ミッション固有の丸ドット紋章を描く */
function drawMissionEmblem(
  ctx: CanvasRenderingContext2D,
  kind: MissionArtKind,
  accentTier: number,
  completed: boolean,
): void {
  ctx.clearRect(0, 0, EMBLEM_SIZE, EMBLEM_SIZE);
  ctx.save();

  const color = completed ? accentColorFor(accentTier) : DUST;
  const hi = completed ? 1.0 : 0.22;
  const mid = completed ? 0.62 : 0.16;
  const lo = completed ? 0.32 : 0.11;
  const hotColor = completed ? INK : DUST;
  const cx = EMBLEM_SIZE / 2;
  const cy = EMBLEM_SIZE / 2;

  switch (kind) {
    case 'chain3': {
      // 3段階の上昇カスケード
      drawDot(ctx, 10, 33, 3.0, color, mid);
      drawDot(ctx, 16, 27.5, 1.4, color, lo);
      drawDot(ctx, 22, 22, 3.5, color, hi);
      drawDot(ctx, 28, 16.5, 1.4, color, mid);
      drawDot(ctx, 34, 11, 4.0, color, hi);
      drawDot(ctx, 34, 11, 1.5, hotColor, hi);
      drawDot(ctx, 27, 9, 1.2, color, lo);
      drawDot(ctx, 36, 18, 1.2, color, lo);
      break;
    }

    case 'chain5': {
      // 5方向へ弾ける大共鳴バースト
      drawDot(ctx, cx, cy, 3.4, color, hi);
      drawDot(ctx, cx, cy, 1.4, hotColor, hi);
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * TAU) / 5;
        drawDot(ctx, cx + Math.cos(a) * 8.5, cy + Math.sin(a) * 8.5, 1.7, color, mid);
        drawDot(ctx, cx + Math.cos(a) * 15.5, cy + Math.sin(a) * 15.5, 2.7, color, hi);
      }
      break;
    }

    case 'corePulse': {
      // 同心円状に広がる中心核パルス
      drawDot(ctx, cx, cy, 3.3, color, hi);
      drawDot(ctx, cx, cy, 1.4, hotColor, hi);
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        drawDot(ctx, cx + Math.cos(a) * 8.5, cy + Math.sin(a) * 8.5, 1.8, color, mid);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12;
        drawDot(ctx, cx + Math.cos(a) * 15.5, cy + Math.sin(a) * 15.5, 1.5, color, hi);
      }
      break;
    }

    case 'blackHole': {
      // 中心の虚無へ巻き込む渦ドット
      for (let arm = 0; arm < 3; arm++) {
        const base = (arm * TAU) / 3;
        for (let step = 0; step < 6; step++) {
          const t = step / 5;
          const dist = 16.5 - t * 9.5;
          const angle = base + t * 1.65;
          const r = 2.2 - t * 1.0;
          const alpha = step < 2 ? hi : step < 4 ? mid : lo;
          drawDot(ctx, cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, r, color, alpha);
        }
      }
      break;
    }

    case 'comet': {
      // 斜めに尾を引く彗星
      drawDot(ctx, 32, 12, 3.6, color, hi);
      drawDot(ctx, 32, 12, 1.5, hotColor, hi);
      const trail: readonly [number, number, number, number][] = [
        [26, 17, 2.4, hi],
        [21, 22, 2.0, mid],
        [16, 27, 1.7, mid],
        [11, 32, 1.3, lo],
        [24, 12, 1.5, mid],
        [18, 17, 1.3, lo],
        [12, 22, 1.1, lo],
        [31, 19, 1.5, mid],
        [26, 25, 1.3, lo],
        [20, 31, 1.1, lo],
      ];
      for (const [x, y, r, alpha] of trail) {
        drawDot(ctx, x, y, r, color, alpha);
      }
      break;
    }

    case 'pulsar': {
      // 脈動リングと両極ジェット
      drawDot(ctx, cx, cy, 3.0, color, hi);
      drawDot(ctx, cx, cy, 1.2, hotColor, hi);
      for (let i = 0; i < 10; i++) {
        const a = (i * TAU) / 10;
        drawDot(ctx, cx + Math.cos(a) * 10.5, cy + Math.sin(a) * 10.5, 1.5, color, mid);
      }
      for (let k = 1; k <= 3; k++) {
        const d = 10 + k * 3.8;
        const r = 2.1 - k * 0.35;
        drawDot(ctx, cx + d * 0.707, cy - d * 0.707, r, color, hi);
        drawDot(ctx, cx - d * 0.707, cy + d * 0.707, r, color, hi);
      }
      break;
    }

    case 'tier6': {
      // 青白巨星の密なドット球と大気リング
      drawDot(ctx, cx, cy, 2.3, hotColor, hi);
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        drawDot(ctx, cx + Math.cos(a) * 5.6, cy + Math.sin(a) * 5.6, 2.0, color, hi);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12 + Math.PI / 12;
        drawDot(ctx, cx + Math.cos(a) * 11.0, cy + Math.sin(a) * 11.0, 1.8, color, mid);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12;
        drawDot(ctx, cx + Math.cos(a) * 16.5, cy + Math.sin(a) * 16.5, 1.1, color, lo);
      }
      break;
    }

    case 'tier8': {
      // 極星の核・光輪・四方ビーコン
      drawDot(ctx, cx, cy, 2.8, hotColor, hi);
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        drawDot(ctx, cx + Math.cos(a) * 5.8, cy + Math.sin(a) * 5.8, 2.1, color, hi);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12;
        drawDot(ctx, cx + Math.cos(a) * 11.5, cy + Math.sin(a) * 11.5, 1.7, color, mid);
      }
      const beacons: readonly [number, number][] = [
        [cx, 5],
        [39, cy],
        [cx, 39],
        [5, cy],
      ];
      for (const [x, y] of beacons) {
        drawDot(ctx, x, y, 2.0, color, hi);
      }
      break;
    }

    case 'supernova': {
      // 8方向へ炸裂する超新星スターバースト
      drawDot(ctx, cx, cy, 3.4, hotColor, hi);
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8;
        const isCardinal = i % 2 === 0;
        const steps = isCardinal ? [7.5, 12.5, 17.5] : [8.0, 13.5];
        for (let s = 0; s < steps.length; s++) {
          const dist = steps[s]!;
          const r = 2.2 - s * 0.45;
          const alpha = s === 0 ? hi : s === 1 ? mid : lo;
          drawDot(ctx, cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, r, color, alpha);
        }
      }
      break;
    }

    case 'sprintClear': {
      // 90秒タイマーの円弧ダイヤル
      for (let i = 0; i < 12; i++) {
        const a = -Math.PI / 2 + (i * TAU) / 12;
        const lit = i <= 8;
        drawDot(
          ctx,
          cx + Math.cos(a) * 15.5,
          cy + Math.sin(a) * 15.5,
          lit ? 1.9 : 1.3,
          color,
          lit ? hi : lo,
        );
      }
      drawDot(ctx, cx, cy, 2.2, hotColor, hi);
      drawDot(ctx, cx, cy - 5.5, 1.5, color, hi);
      drawDot(ctx, cx, cy - 10.5, 1.4, color, mid);
      drawDot(ctx, cx + 5.5, cy, 1.5, color, hi);
      break;
    }

    case 'sprintScore': {
      // 記録突破を表す上昇ドット列
      const cols: readonly [number, number][] = [
        [10, 2],
        [18, 3],
        [26, 4],
        [34, 5],
      ];
      for (const [x, count] of cols) {
        for (let row = 0; row < count; row++) {
          const y = 35 - row * 5.8;
          const isTop = row === count - 1;
          drawDot(ctx, x, y, isTop ? 2.3 : 1.7, color, isTop ? hi : mid);
        }
      }
      drawDot(ctx, 34, 6.5, 1.5, hotColor, hi);
      break;
    }

    case 'dailyClear': {
      // 3×3 日次カレンダーマトリクス
      for (const x of [13, 22, 31]) {
        drawDot(ctx, x, 8, 1.4, color, lo);
      }
      const highlight = new Set(['0,1', '1,2', '2,0', '2,1']);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const x = 12 + c * 10;
          const y = 16 + r * 9;
          const isMark = highlight.has(`${r},${c}`);
          drawDot(ctx, x, y, isMark ? 2.6 : 1.6, color, isMark ? hi : lo);
        }
      }
      break;
    }

    case 'dailyStreak': {
      // 3日連続の定点観測ノード列
      const xs = [9, 22, 35];
      for (const x of xs) {
        drawDot(ctx, x, cy, 3.0, color, hi);
        drawDot(ctx, x, cy - 7.5, 1.3, color, lo);
        drawDot(ctx, x, cy + 7.5, 1.3, color, lo);
      }
      drawDot(ctx, 15.5, cy, 1.5, color, mid);
      drawDot(ctx, 28.5, cy, 1.5, color, mid);
      drawDot(ctx, 35, cy, 1.2, hotColor, hi);
      break;
    }

    case 'launches100': {
      // 中心核へ向かう放物線軌跡
      drawDot(ctx, 33, 29, 3.6, color, hi);
      drawDot(ctx, 33, 29, 1.4, hotColor, hi);
      const arcPoints: readonly [number, number, number][] = [
        [7, 34, 1.4],
        [9, 27, 1.5],
        [12, 20, 1.7],
        [16, 14, 1.9],
        [21, 11, 2.0],
        [26, 11.5, 2.0],
        [30, 15, 1.9],
        [32, 20.5, 1.7],
      ];
      for (let i = 0; i < arcPoints.length; i++) {
        const [x, y, r] = arcPoints[i]!;
        drawDot(ctx, x, y, r, color, i >= 4 ? hi : mid);
      }
      break;
    }
  }

  ctx.restore();
}

function filledProgressDots(item: MissionItemView): number {
  if (item.completed) return PROGRESS_DOTS;
  if (item.target <= 0 || item.current <= 0) return 0;
  const ratio = Math.min(1, item.current / item.target);
  return Math.max(1, Math.min(PROGRESS_DOTS - 1, Math.round(ratio * PROGRESS_DOTS)));
}

function formatProgressReadout(item: MissionItemView): string {
  if (item.completed) return TEXT.done;
  return `${item.current.toLocaleString('ja-JP')} / ${item.target.toLocaleString('ja-JP')}`;
}

/** 観測ミッション・実績ビューをコンテナへマウントする */
export function mountMissionsView(
  container: HTMLElement,
  store: MissionStore,
): { refresh(): void; dispose(): void } {
  const section = document.createElement('section');
  section.className = 'missions';

  const title = document.createElement('h1');
  title.textContent = TEXT.title;

  const summary = document.createElement('div');
  summary.className = 'missions-summary';

  const count = document.createElement('p');
  count.className = 'missions-count';
  count.setAttribute('role', 'status');

  const meter = document.createElement('div');
  meter.className = 'missions-meter';
  meter.setAttribute('aria-hidden', 'true');

  summary.append(count, meter);

  const rule = document.createElement('p');
  rule.className = 'missions-rule';
  rule.textContent = TEXT.rule;

  const filters = document.createElement('div');
  filters.className = 'missions-filters';
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', TEXT.filtersLabel);

  const filterButtons = new Map<FilterKey, { button: HTMLButtonElement; badge: HTMLSpanElement }>();
  let activeFilter: FilterKey = 'all';
  let renderedSignature = '';

  const onFilterClick = (key: FilterKey): void => {
    if (activeFilter === key) return;
    activeFilter = key;
    refresh();
  };

  for (const tab of FILTER_TABS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'missions-filter-btn';
    button.dataset.filter = tab.key;
    button.append(tab.label, ' ');
    const badge = document.createElement('span');
    badge.className = 'missions-filter-count';
    button.append(badge);
    button.addEventListener('click', () => onFilterClick(tab.key));
    filters.append(button);
    filterButtons.set(tab.key, { button, badge });
  }

  const list = document.createElement('ol');
  list.className = 'missions-list';

  const empty = document.createElement('p');
  empty.className = 'missions-empty';
  empty.setAttribute('role', 'status');
  empty.textContent = TEXT.empty;
  empty.hidden = true;

  section.append(title, summary, rule, filters, list, empty);
  container.append(section);

  function refresh(): void {
    const snapshot = store.list();
    const visible =
      activeFilter === 'all'
        ? snapshot.entries
        : snapshot.entries.filter(entry => entry.category === activeFilter);

    const signature = JSON.stringify({
      filter: activeFilter,
      completedCount: snapshot.completedCount,
      totalCount: snapshot.totalCount,
      items: snapshot.entries.map(item => [item.id, item.completed, item.current]),
    });
    if (signature === renderedSignature) return;
    renderedSignature = signature;

    // 上部サマリー（達成率 + 14 ドットメーター）
    count.textContent = `${pad2(snapshot.completedCount)} / ${pad2(snapshot.totalCount)}`;
    meter.replaceChildren();
    for (const entry of snapshot.entries) {
      const dot = document.createElement('span');
      dot.className = 'missions-meter-dot';
      if (entry.completed) {
        dot.dataset.done = 'true';
        dot.style.backgroundColor = accentColorFor(entry.accentTier);
      }
      meter.append(dot);
    }

    // カテゴリフィルタの件数・選択状態を更新
    for (const tab of FILTER_TABS) {
      const ref = filterButtons.get(tab.key);
      if (!ref) continue;
      ref.button.setAttribute('aria-pressed', String(activeFilter === tab.key));
      if (tab.key === 'all') {
        ref.badge.textContent = `${snapshot.completedCount}/${snapshot.totalCount}`;
      } else {
        let done = 0;
        let total = 0;
        for (const entry of snapshot.entries) {
          if (entry.category === tab.key) {
            total += 1;
            if (entry.completed) done += 1;
          }
        }
        ref.badge.textContent = `${done}/${total}`;
      }
    }

    // ミッション一覧を描画
    empty.hidden = visible.length > 0;
    list.replaceChildren();

    for (const item of visible) {
      const row = document.createElement('li');
      row.className = 'missions-item';
      row.dataset.mission = item.id;
      row.dataset.completed = String(item.completed);
      row.style.setProperty('--mission-accent', `var(--tier-${item.accentTier})`);

      // 左: 44×44 ドット紋章 Canvas
      const emblem = document.createElement('canvas');
      emblem.className = 'missions-emblem';
      emblem.width = EMBLEM_SIZE * 2;
      emblem.height = EMBLEM_SIZE * 2;
      emblem.setAttribute('aria-hidden', 'true');
      const ctx = emblem.getContext('2d');
      if (ctx) {
        ctx.scale(2, 2);
        drawMissionEmblem(ctx, item.artKind, item.accentTier, item.completed);
      }

      // 右: コード・タイトル・条件・8 ドット進捗・観測ノート
      const body = document.createElement('div');
      body.className = 'missions-body';

      const head = document.createElement('div');
      head.className = 'missions-head';

      const code = document.createElement('span');
      code.className = 'missions-code';
      code.textContent = item.code;

      const heading = document.createElement('h2');
      heading.className = 'missions-title';
      heading.textContent = item.title;

      head.append(code, heading);

      const condition = document.createElement('p');
      condition.className = 'missions-condition';
      condition.textContent = item.condition;

      // 8 ドット進捗バー + コンパクト数値
      const progressRow = document.createElement('div');
      progressRow.className = 'missions-progress';

      const bar = document.createElement('div');
      bar.className = 'missions-progress-dots';
      bar.setAttribute('aria-hidden', 'true');
      const litCount = filledProgressDots(item);
      const dotColor = accentColorFor(item.accentTier);
      for (let i = 0; i < PROGRESS_DOTS; i++) {
        const pDot = document.createElement('span');
        pDot.className = 'missions-progress-dot';
        if (i < litCount) {
          pDot.dataset.lit = 'true';
          pDot.style.backgroundColor = dotColor;
        }
        bar.append(pDot);
      }

      const readout = document.createElement('span');
      readout.className = 'missions-readout';
      readout.textContent = formatProgressReadout(item);

      progressRow.append(bar, readout);

      body.append(head, condition, progressRow);

      // 宇宙観測ノート（解放済みのみ本文を表示、未解放は最小 1 行）
      if (item.completed) {
        const note = document.createElement('div');
        note.className = 'missions-note';

        const noteTitle = document.createElement('p');
        noteTitle.className = 'missions-note-title';
        noteTitle.textContent = item.noteTitle;

        const noteBody = document.createElement('p');
        noteBody.className = 'missions-note-body';
        noteBody.textContent = item.noteBody;

        note.append(noteTitle, noteBody);
        body.append(note);
      } else {
        const locked = document.createElement('p');
        locked.className = 'missions-locked';
        locked.textContent = TEXT.lockedNote;
        body.append(locked);
      }

      row.append(emblem, body);
      list.append(row);
    }
  }

  refresh();

  return {
    refresh,
    dispose() {
      section.remove();
    },
  };
}
