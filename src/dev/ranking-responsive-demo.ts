import '../styles/tokens.css';

const controls = document.querySelector<HTMLElement>('#demo-controls')!;
const results = document.querySelector<HTMLTableSectionElement>('#measurements tbody')!;
const preview = document.querySelector<HTMLElement>('#preview')!;
const cases = [
  { width: 390, height: 844, large: false },
  { width: 768, height: 900, large: true },
  { width: 1440, height: 900, large: true },
  { width: 390, height: 844, large: true },
];

// 枠内のレイアウトは実寸のまま。親画面に収まるように表示だけ縮める。
function fit(): void {
  const frame = preview.querySelector('iframe');
  if (!frame) return;
  const height = Number(frame.height);
  const width = Number(frame.width);
  const available = Math.max(380, window.innerHeight - preview.getBoundingClientRect().top - 12);
  const scale = Math.min(1, preview.clientWidth / width, available / height);
  frame.style.transform = `translateX(${(preview.clientWidth - width * scale) / 2}px) scale(${scale})`;
  preview.style.height = `${Math.ceil(height * scale)}px`;
}

function measure(doc: Document): string[] {
  const scores = doc.querySelectorAll<HTMLElement>('.record-score .score-value');
  if (!scores.length) return ['記録を読み込めませんでした'];
  let lines = 0;
  let height = 0;
  let overlaps = 0;
  for (const score of scores) {
    // ブロックの幅ではなく、実際の文字の各行の右端を天体の左端と比べる。
    const range = doc.createRange();
    range.selectNodeContents(score);
    const rects = Array.from(range.getClientRects());
    const tier = score.closest('tr')!.querySelector('.ranking-tier')!.getBoundingClientRect();
    if (rects.some(rect => rect.right > tier.left && rect.bottom > tier.top && rect.top < tier.bottom)) overlaps++;
    lines = Math.max(lines, new Set(rects.map(rect => rect.top)).size);
    height = Math.max(height, score.getBoundingClientRect().height);
  }
  const root = doc.documentElement;
  return [
    `${root.scrollWidth - root.clientWidth}px`,
    scores[0]!.textContent ?? '',
    `${lines}行 / ${Number(height.toFixed(1))}px`,
    `${overlaps}件`,
    `${doc.querySelectorAll('tbody .last-record').length}件`,
  ];
}

function select(index: number): void {
  const { width, height, large } = cases[index]!;
  const row = results.rows[index]!;
  for (const [i, button] of Array.from(controls.children).entries()) {
    button.setAttribute('aria-pressed', String(i === index));
    results.rows[i]!.setAttribute('aria-current', String(i === index));
  }
  const frame = document.createElement('iframe');
  frame.title = row.cells[0]!.textContent ?? '';
  frame.width = String(width);
  frame.height = String(height);
  frame.src = `./ranking-style.html?embed=1&case=${large ? 'large' : 'normal'}`;
  frame.addEventListener('load', async () => {
    const doc = frame.contentDocument;
    if (!doc) return;
    await doc.fonts.ready;
    if (!frame.isConnected) return;
    const values = measure(doc);
    for (let i = 1; i < row.cells.length; i++) row.cells[i]!.textContent = values[i - 1] ?? '—';
    fit();
  }, { once: true });
  preview.replaceChildren(frame);
  fit();
}

cases.forEach(({ width, large }, index) => {
  const label = `${width}幅 ${large ? '大得点' : '10件'}`;
  const button = document.createElement('button');
  button.textContent = label;
  button.addEventListener('click', () => select(index));
  controls.append(button);
  const row = results.insertRow();
  const heading = document.createElement('th');
  heading.scope = 'row';
  heading.textContent = label;
  row.append(heading);
  for (let i = 0; i < 5; i++) row.insertCell().textContent = '—';
});
window.addEventListener('resize', fit);
select(0);
