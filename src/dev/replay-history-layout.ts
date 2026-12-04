/** 履歴から開いた時だけ、既存の操作を決められた順に並べる。 */
export function arrangeHistoryReplay(play: HTMLButtonElement, speeds: readonly HTMLButtonElement[]) {
  const node = (id: string) => document.getElementById(id)!;
  const main = document.querySelector<HTMLElement>('.replay-page')!;
  main.classList.add('history-replay');
  const returns = main.querySelectorAll<HTMLAnchorElement>('a[data-history-only]');
  returns.forEach((link, index) => { if (index > 0) link.remove(); });
  node('timeline-markers').hidden = true;
  const markerHeading = node('timeline-markers').previousElementSibling;
  if (markerHeading instanceof HTMLElement) markerHeading.hidden = true;
  node('highlight-nav').hidden = true;

  const summary = document.createElement('section');
  summary.id = 'history-summary'; summary.hidden = true; summary.setAttribute('aria-label', '記録の得点と日時');
  const score = document.createElement('p'); score.id = 'history-summary-score';
  const scoreNumber = document.createElement('span'); scoreNumber.id = 'history-final-score-number';
  const when = document.createElement('p'); when.id = 'history-played-at';
  summary.append(score, when, node('sample-name'));
  main.querySelector('header')!.after(summary);
  const layout = document.querySelector<HTMLElement>('.replay-layout')!;
  const controls = node('demo-controls');
  layout.hidden = true;

  const timeline = document.querySelector<HTMLLabelElement>('.timeline')!;
  const transport = node('transport');
  node('board').after(timeline); timeline.after(transport);
  const readout = document.querySelector<HTMLElement>('.readout')!;
  transport.after(readout);
  const jumps = node('record-jumps').parentElement!;
  jumps.querySelector<HTMLElement>('.control-label')?.setAttribute('hidden', '');
  document.querySelector('aside h2')!.after(jumps);

  const primary = document.createElement('div'); primary.id = 'history-primary-controls';
  const secondary = document.createElement('div'); secondary.id = 'history-secondary-controls';
  const label = document.createElement('label'); label.textContent = '通常の再生速度';
  const speedSelect = document.createElement('select'); speedSelect.id = 'history-speed'; speedSelect.disabled = true;
  for (const value of [.5, 1, 2, 4, 8]) {
    const option = document.createElement('option'); option.value = String(value); option.textContent = `${value}倍`;
    speedSelect.append(option);
  }
  speedSelect.value = '1'; label.append(speedSelect); primary.append(play, label);
  const nextPlay = document.createElement('div'); nextPlay.id = 'history-next-play'; nextPlay.hidden = true;
  const nextLabel = document.createElement('span'); nextLabel.id = 'history-next-play-label'; nextLabel.textContent = '次のプレイ';
  const titleLink = document.createElement('a'); titleLink.href = '../'; titleLink.textContent = 'タイトルへ';
  titleLink.setAttribute('aria-describedby', nextLabel.id); nextPlay.append(nextLabel, titleLink);
  for (const button of [...transport.querySelectorAll('button')]) {
    if (speeds.includes(button)) { button.dataset.demoOnly = ''; button.hidden = true; }
    else secondary.append(button);
  }
  transport.prepend(primary, nextPlay, secondary);
  const dateFormat = new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  });
  return {
    speedSelect,
    setAtEnd(atEnd: boolean): void { nextPlay.hidden = !atEnd; },
    setSummary(finalScore: number, playedAt: string | null): void {
      scoreNumber.textContent = finalScore.toLocaleString('ja-JP');
      score.replaceChildren('最終得点 ', scoreNumber, '点');
      const date = readPlayedAt(playedAt);
      when.textContent = date ? dateFormat.format(date) : '日時不明';
      summary.hidden = false; layout.hidden = false; controls.hidden = false;
    },
    clearSummary(): void {
      nextPlay.hidden = true;
      summary.hidden = true; score.textContent = ''; when.textContent = '';
      layout.hidden = true; controls.hidden = false;
    },
    showError(message: string): void {
      nextPlay.hidden = true;
      summary.hidden = true; layout.hidden = true; controls.hidden = true;
      node('preparation-note').textContent = message; node('status').textContent = '';
    },
  };
}

// URLにある日時だけを使い、再生を作成した日時で補わない。
export function readPlayedAt(value: string | null): Date | null {
  if (!value || value.length > 64) return null;
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!parts) return null;
  const [, year, month, day, hour, minute, second] = parts.map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1] || hour > 23 || minute > 59 || second > 59) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}
