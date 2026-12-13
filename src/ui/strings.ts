// 画面の文字はすべてここに集める。担当 D が管理する。
// 既にあるキーはアプリ（src/app/）が使っているので、名前を変えたり消したりしないこと。足すのは自由。
import type { ResultGoal } from '../contracts/app';
import type { SpecialKind } from '../contracts/game';

export const STRINGS = {
  title: 'GRAVITY CORE',
  tagline: '核のまわりに天体を積み、同じ天体を合体させよう。',
  start: 'はじめる',
  howto: '遊び方',
  ranking: 'ランキング',
  history: '記録',
  codex: '図鑑',
  /** 遊んでいる間に図鑑へ新しい天体が載った時の短い知らせ */
  codexFound: (names: string) => `図鑑に記録: ${names}`,
  settings: '設定',
  close: '閉じる',
  resume: 'つづける',
  restart: '最初から',
  retry: 'もう一度',
  backToTitle: 'タイトルへ',
  seeRanking: 'ランキングを見る',
  copyResult: '結果をコピー',
  paused: '一時停止中',
  gameOver: '核が限界に達した',
  bestUpdated: 'ベスト更新！',
  confirmDiscard: 'このプレイは記録されません。よろしいですか？',

  score: 'スコア',
  best: 'ベスト',
  heat: '核熱量',
  next: '次の天体',
  sound: '効果音',
  pause: '一時停止',
  soundOn: '効果音を切る',
  soundOff: '効果音を入れる',
  observatory: '重力観測室',
  titleNote: 'ひとつ落とす。ふたつが出会う。小さな天体から、星を育てる。',
  // 「/」は折ってよい所。日本語の自動の区切りは環境で外れる（「その方|角」）ので、文の側で決める
  howtoSteps: [
    '盤面を押して/離すと、/その方角から/天体が落ちる。',
    '同じ天体が/触れると合体。/引っぱって離すと、/曲げて投げられる。',
    '山が限界リングを/越えると/核熱量が上がる。/100 で終了。',
    '点線の輪の天体は/特殊天体。/吸い込む・/何とでも合体・/熱を下げる、/のどれかが 1 回。',
  ],
  volume: '音量',
  reducedMotion: '動きを減らす',
  deviceDefault: '端末に合わせる',
  on: '入',
  off: '切',
  aimGuide: '予測線',
  playerName: '名前',
  nameHelp: '12文字まで。空欄は PLAYER として記録します。',
  clearRecords: '記録を消す',
  confirmClear: 'この端末のランキングとベストスコアを消します。よろしいですか？',
  cancel: 'やめる',
  confirm: '確定する',
  bestTier: '最高 Tier',
  maxChain: '最大連鎖',
  playTime: 'プレイ時間',
  launches: '射出数',
  merges: '合体数',
  resultReason: '積もった山が限界リングを越え、核熱量が100に達しました。',
  rankingNote: 'この端末の上位10件',
  emptyRanking: 'まだ記録がありません。最初の記録を作ろう。',
  backToGame: 'ゲームへ戻る',
  startGame: 'ゲームをはじめる',
  rank: '順位',
  date: '日付',
  latestRecord: '直前のプレイ',

  hintStart: '盤面を押すと、その方角から玉が落ちる。同じ玉に当てて合体させよう。',
  hintThrow: '押したまま横に引っぱると、曲げて投げられます',
  hintChain: '連鎖！生まれた天体がすぐ合体すると得点が増えます',
  hintLimit: '山が限界リングを越えています。越えている間、核の熱量が上がります',
  hintOverheat: '核が過熱しています',

  // 盤面の上に出る演出の文字（担当 C が使う）
  effectChain: '連鎖',
  effectSupernova: '超新星反応',
  effectHeat: '核熱量',
} as const;

export function rankLabel(rank: number): string { return `この端末で ${rank} 位`; }

/** 「連鎖 ×3（2.0 倍）」 */
export function chainLabel(chain: number, multiplier: number): string {
  return `連鎖 ×${chain}（${multiplier.toFixed(1)} 倍）`;
}

/** 結果画面: 自己ベストとの差（2026-12-05 見直し係。文の形は D が直してよい） */
export function bestGapLabel(delta: number): string {
  return delta > 0 ? `自己ベストを ${delta.toLocaleString('ja-JP')} 更新` : delta === 0 ? '自己ベストと同点' : `自己ベストまで あと ${(-delta).toLocaleString('ja-JP')}`;
}

/** 結果画面: 次に狙う物 */
export function nextGoalLabel(next: ResultGoal['next'], tierName: (tier: number) => string): string {
  if (next.kind === 'tier') return `次の目標: ${tierName(next.tier)}に届く`;
  if (next.kind === 'supernova') return '次の目標: 恒星級天体どうしで超新星を起こす';
  return `次の目標: 連鎖 ×${next.chain}`;
}

/** 結果のコピー用の 1 行 */
export function resultText(score: number, tierName: string, maxChain: number): string {
  return `GRAVITY CORE スコア ${score.toLocaleString('ja-JP')}／最高 ${tierName}／最大連鎖 ${maxChain}`;
}

/** 特殊天体の名前（待ち行列のアイコンの読み上げにも使う） */
export const SPECIAL_NAMES: Readonly<Record<SpecialKind, string>> = {
  blackHole: 'ブラックホール',
  comet: '虹の彗星',
  pulsar: 'パルサー',
};

/** 初めて待ち行列に出た時の 1 行説明。効き目と代償の両方を書く（数値は constants.ts と RULES.md に合わせる） */
export const SPECIAL_HINTS: Readonly<Record<SpecialKind, string>> = {
  blackHole: 'ブラックホール: 着いた所で周りを吸い込む。飲み込んだ小さい天体は点にならない',
  comet: '虹の彗星: 触れた天体の 1 つ上になる。小さい天体に触れても使い切る',
  pulsar: 'パルサー: 着いて少し後に熱を下げ、山を締める。その間は撃てない',
};
