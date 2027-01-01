import '../styles/tokens.css';
import '../styles/ranking.css';
import { SAMPLE_RECORDS } from '../fixtures';
import { createRankingStore, createSaveStore } from '../storage';
import { renderRanking } from '../ui/ranking-view';

// 本番の描画を、見本専用のメモリ保存で確かめる。
const save = createSaveStore(null);
const store = createRankingStore(save);
const root = document.querySelector<HTMLElement>('#ranking-root')!;
const controls = document.querySelector<HTMLElement>('#demo-controls')!;
const examples = [
  { label: '記録0件', records: [] },
  { label: '記録10件', records: SAMPLE_RECORDS },
  { label: '長い名前・大きな得点', records: SAMPLE_RECORDS.map((record, index) => ({
    ...record,
    name: index === 0 ? 'ABCDEFGHIJKL' : 'ながいなまえのひとです',
    score: 999_999_999 - index * 123_456,
  })) },
];

async function show(index: number): Promise<void> {
  const data = save.load();
  data.records = examples[index]!.records;
  data.lastRecordId = data.records[3]?.id ?? null;
  save.save(data);
  for (const [position, button] of Array.from(controls.children).entries()) {
    button.setAttribute('aria-pressed', String(position === index));
  }
  await renderRanking(root, store, data.lastRecordId, false);
  // 見本ページからも、本体と同じ相対位置へ戻る。
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a')) link.href = '../index.html';
}

for (const [index, example] of examples.entries()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = example.label;
  button.addEventListener('click', () => { void show(index); });
  controls.append(button);
}
const params = new URLSearchParams(location.search);
// 幅の比較では外側に切り替えボタンがあるため、内側は本番と同じ表示域にする。
if (params.get('embed') === '1') document.querySelector<HTMLElement>('#ranking-demo-tools')!.hidden = true;
void show(params.get('case') === 'large' ? 2 : 1);
