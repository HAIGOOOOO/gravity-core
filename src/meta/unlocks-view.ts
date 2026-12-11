import { evaluateUnlocks, newlyUnlocked, unlockContextFrom, UNLOCKS, type UnlockContext } from './unlocks';

const TEXT = {
  title: '観測ノート',
  rule: '撃った数に応じて、短い観測ノートが読めます。遊び方や天体、記録の機能は最初から使えます。',
  total: '読めるノート',
  next: '次に読めるノート',
  done: 'すべての観測ノートが読めます。',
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
  const count = document.createElement('p'); count.className = 'unlocks-count';
  const next = document.createElement('p'); next.className = 'unlocks-next';
  const status = document.createElement('p'); status.className = 'unlocks-status';
  status.setAttribute('role', 'status');
  const openNew = document.createElement('button'); openNew.type = 'button';
  openNew.className = 'unlocks-open'; openNew.hidden = true;
  const list = document.createElement('ol'); list.className = 'unlocks-list';
  const rows = UNLOCKS.map(entry => {
    const row = document.createElement('li'); row.dataset.unlock = entry.id;
    const title = document.createElement('h2'); title.textContent = entry.name;
    const condition = document.createElement('p'); condition.textContent = entry.requirement;
    const progress = document.createElement('p'); progress.className = 'unlock-progress';
    const details = document.createElement('details');
    const summary = document.createElement('summary'); summary.textContent = TEXT.read;
    const content = document.createElement('p'); content.textContent = entry.description;
    details.append(summary, content); row.append(title, condition, progress, details); list.append(row);
    return { entry, row, progress, details, summary };
  });
  section.append(heading, count, rule, next, status, openNew, list); root.append(section);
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
    const ctx = unlockContextFrom({ completedLaunches: getContext().launches });
    const result = evaluateUnlocks(ctx);
    count.textContent = `${TEXT.total} ${result.unlockedCount} / ${result.total}`;
    const nearest = result.locked[0]?.entry, measure = nearest?.measure(ctx);
    next.textContent = nearest && measure
      ? `${TEXT.next}「${nearest.name}」まで あと${number(measure.target - measure.current)}投`
      : TEXT.done;
    const added = previous ? newlyUnlocked(previous, ctx) : [];
    if (added.length) {
      status.textContent = `${TEXT.opened}: ${added.map(entry => entry.name).join('、')}`;
      const latest = added.at(-1)!; latestId = latest.id;
      openNew.textContent = `「${latest.name}」${TEXT.readNew}`; openNew.hidden = false;
    } else if (previous && ctx.launches < previous.launches) {
      status.textContent = ''; latestId = undefined;
      if (document.activeElement === openNew) heading.focus({ preventScroll: true });
      openNew.hidden = true;
    }
    for (const { entry, row, progress, details } of rows) {
      const unlocked = entry.unlocked(ctx), measured = entry.measure(ctx);
      row.dataset.unlocked = String(unlocked);
      progress.textContent = `${number(measured.current)} / ${number(measured.target)}投` + (unlocked ? '' : ` · ${TEXT.locked}`);
      details.hidden = !unlocked;
      if (!unlocked) {
        if (details.contains(document.activeElement)) heading.focus({ preventScroll: true });
        details.open = false;
      }
    }
    // 呼出側が同じオブジェクトを更新しても差分判定を失わない。
    previous = { launches: ctx.launches };
  }
  refresh();
  return { refresh, destroy: () => section.remove() };
}
