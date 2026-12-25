import { evaluateUnlocks, newlyUnlocked, unlockContextFrom, UNLOCKS, type UnlockContext } from './unlocks';
import { unlockArt } from './unlocks-art';
import { STRINGS } from '../ui/strings';

const TEXT = {
  title: '宇宙の読み物',
  rule: '図鑑の発見や投数で開く、NASAの資料に基づいた6冊です。絵はゲーム内の天体です。',
  howto: '遊び方（最初から読めます）',
  achieved: '達成',
  notYet: '未達成',
  source: '出典',
  newTab: '新しいタブ',
  total: '読めるノート',
  next: 'まだ読めない一冊',
  done: 'すべての読み物が開きました。',
  opened: '読めるようになりました',
  read: 'ノートを読む',
  readNew: 'を読む',
  locked: 'まだ読めません',
} as const;
const number = (value: number): string => value.toLocaleString('ja-JP');

/** 入力値の表示だけを行う。保存と機能の利用可否を変更しない。 */
export function mountUnlocks(root: HTMLElement, getContext: () => UnlockContext): {
  refresh(): void; destroy(): void;
} {
  const section = document.createElement('section'); section.className = 'unlocks';
  const heading = document.createElement('h1'); heading.textContent = TEXT.title; heading.tabIndex = -1;
  const rule = document.createElement('p'); rule.textContent = TEXT.rule;
  const guide = document.createElement('details'); guide.className = 'unlocks-guide';
  const guideTitle = document.createElement('summary'); guideTitle.textContent = TEXT.howto;
  const steps = document.createElement('ol');
  for (const step of STRINGS.howtoSteps) {
    const line = document.createElement('li'); line.textContent = step.replaceAll('/', ''); steps.append(line);
  }
  guide.append(guideTitle, steps);
  const count = document.createElement('p'); count.className = 'unlocks-count';
  const next = document.createElement('p'); next.className = 'unlocks-next';
  const status = document.createElement('p'); status.className = 'unlocks-status';
  status.setAttribute('role', 'status');
  const openNew = document.createElement('button'); openNew.type = 'button';
  openNew.className = 'unlocks-open'; openNew.hidden = true;
  const list = document.createElement('ol'); list.className = 'unlocks-list';
  const rows = UNLOCKS.map(entry => {
    const row = document.createElement('li'); row.dataset.unlock = entry.id;
    const header = document.createElement('div'); header.className = 'unlocks-note-header';
    const info = document.createElement('div');
    const title = document.createElement('h2'); title.textContent = entry.name;
    const condition = document.createElement('p'); condition.textContent = entry.requirement;
    const progress = document.createElement('p'); progress.className = 'unlock-progress';
    const details = document.createElement('details');
    const summary = document.createElement('summary'); summary.textContent = TEXT.read;
    summary.setAttribute('aria-label', `${entry.name}の${TEXT.read}`);
    const content = document.createElement('p'); content.textContent = entry.description;
    const source = document.createElement('a'); source.href = entry.source.url; source.target = '_blank';
    source.rel = 'noopener noreferrer'; source.className = 'unlocks-source';
    source.textContent = `${TEXT.source}: ${entry.source.name}（${TEXT.newTab}）`;
    info.append(title, condition, progress); header.append(unlockArt(entry.art), info);
    details.append(summary, content, source); row.append(header, details); list.append(row);
    return { entry, row, progress, details, summary };
  });
  section.append(heading, count, rule, guide, next, status, openNew, list); root.append(section);
  let previous: UnlockContext | undefined;
  let latestId: string | undefined;
  openNew.addEventListener('click', () => {
    const target = rows.find(item => item.entry.id === latestId);
    if (!target || target.details.hidden) return;
    target.details.open = true;
    target.row.scrollIntoView({ block: 'start' });
    target.summary.focus({ preventScroll: true });
  });

  function refresh(): void {
    const raw = getContext();
    const ctx = unlockContextFrom({ completedLaunches: raw.launches, foundIds: raw.foundIds });
    const result = evaluateUnlocks(ctx);
    count.textContent = `${TEXT.total} ${result.unlockedCount} / ${result.total}`;
    const nearest = result.locked[0]?.entry, measure = nearest?.measure(ctx);
    next.textContent = nearest && measure ? nearest.condition.kind === 'launches'
      ? `${TEXT.next}「${nearest.name}」まで あと${number(measure.target - measure.current)}投`
      : `${TEXT.next}「${nearest.name}」: ${nearest.requirement}` : TEXT.done;
    const added = previous ? newlyUnlocked(previous, ctx) : [];
    if (added.length) {
      status.textContent = `${TEXT.opened}: ${added.map(entry => entry.name).join('、')}`;
      const latest = added.at(-1)!; latestId = latest.id;
      openNew.textContent = `「${latest.name}」${TEXT.readNew}`; openNew.hidden = false;
    } else if (previous && (ctx.launches < previous.launches
      || UNLOCKS.some(entry => entry.unlocked(previous!) && !entry.unlocked(ctx)))) {
      status.textContent = ''; latestId = undefined;
      if (document.activeElement === openNew) heading.focus();
      openNew.hidden = true;
    }
    for (const { entry, row, progress, details } of rows) {
      const unlocked = entry.unlocked(ctx), measured = entry.measure(ctx);
      row.dataset.unlocked = String(unlocked);
      progress.textContent = entry.condition.kind === 'launches'
        ? `${number(measured.current)} / ${number(measured.target)}投` + (unlocked ? '' : ` · ${TEXT.locked}`)
        : unlocked ? TEXT.achieved : TEXT.notYet;
      details.hidden = !unlocked;
      if (!unlocked) {
        if (details.contains(document.activeElement)) heading.focus();
        details.open = false;
      }
    }
    // 呼出側が同じオブジェクトを更新しても差分判定を失わない。
    previous = { launches: ctx.launches, foundIds: [...(ctx.foundIds ?? [])] };
  }
  refresh();
  return { refresh, destroy: () => section.remove() };
}
