// 画面に表示する文言の定義。既存キーおよびエクスポート関数の名前・シグネチャは維持する。
import type { ResultGoal } from '../contracts/app';
import type { SpecialKind } from '../contracts/game';

export const STRINGS = {
  title: 'GRAVITY CORE',
  tagline: '同じ天体を合体させ、核のまわりで星を育てる。',
  start: 'はじめる',
  howto: '遊び方',
  ranking: 'ランキング',
  history: '記録',
  codex: '図鑑',
  /** プレイ中に図鑑へ新しい天体が記録されたときの通知 */
  codexFound: (names: string) => `図鑑に記録: ${names}`,
  settings: '設定',
  close: '閉じる',
  resume: 'つづける',
  restart: '最初から',
  retry: 'もう一度',
  backToTitle: 'タイトルへ',
  seeRanking: 'ランキング',
  copyResult: 'コピー',
  paused: '一時停止中',
  gameOver: '核が限界に達した',
  sprintComplete: '90秒観測完了',
  sprintTime: '残り時間',
  evolution: '進化',
  missionCleared: 'MISSION',
  modeClassic: 'CLASSIC',
  modeSprint: 'SPRINT 90s',
  modeDaily: 'DAILY',
  dailyDone: '本日完了',
  dailyStartedUnfinished: '開始済み・未完了',
  dailyOfficial: '本番',
  dailyPractice: '練習',
  dailyStartOfficial: '本番をはじめる',
  dailyStartPractice: '練習をはじめる',
  dailyPracticeSub: '練習する',
  dailyRetryPractice: '練習でもう一度',
  dailyReverify: '予約を再確認する',
  dailyStreak: (n: number) => `${n}日連続`,
  codexTabBodies: '天体図鑑',
  codexTabMissions: '観測ミッション',
  codexTabReadings: '宇宙の読み物',
  bestUpdated: 'BEST 更新',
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
  // 「/」は折り返し位置の区切り
  howtoSteps: [
    '押して離すと、/その方角から落下',
    '同じ天体で合体。/引っぱると曲げて投げられる',
    '限界リング超過で過熱。/100 で終了',
    '点線枠は特殊天体。/吸収・進化・冷却の 1 回効果',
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
  playTime: '時間',
  launches: '射出',
  merges: '合体',
  resultReason: '積もった山が限界リングを越え、核熱量が100に達しました。',
  rankingNote: 'この端末の上位10件',
  emptyRanking: 'まだ記録がありません。最初の記録を作ろう。',
  backToGame: 'ゲームへ戻る',
  startGame: 'ゲームをはじめる',
  rank: '順位',
  date: '日付',
  latestRecord: '直前のプレイ',

  hintStart: '上の星を押して離すと落下・同じ星で合体',
  hintThrow: '押したまま横に引っぱると、曲げて投げられる',
  hintChain: '連鎖発生。連続合体で得点アップ',
  hintLimit: '限界リング超過中。核熱量が上昇',
  hintOverheat: '核が過熱中',

  // 盤面上の演出ラベル
  effectChain: '連鎖',
  effectSupernova: '超新星反応',
  effectHeat: '核熱量',
} as const;

export function rankLabel(rank: number): string {
  return `#${rank}`;
}

/** 連鎖表示: 「連鎖 ×3（2.0 倍）」 */
export function chainLabel(chain: number, multiplier: number): string {
  return `連鎖 ×${chain}（${multiplier.toFixed(1)} 倍）`;
}

/** 結果画面: 自己ベストとの差 */
export function bestGapLabel(delta: number): string {
  return delta > 0
    ? `+${delta.toLocaleString('ja-JP')} BEST`
    : delta === 0
      ? '±0 BEST'
      : `-${(-delta).toLocaleString('ja-JP')} BEST`;
}

/** 結果画面: 次に狙う目標 */
export function nextGoalLabel(next: ResultGoal['next'], tierName: (tier: number) => string): string {
  if (next.kind === 'tier') return `次: ${tierName(next.tier)}`;
  if (next.kind === 'supernova') return '次: 超新星';
  return `次: ×${next.chain} 連鎖`;
}

/** 結果コピー用の 1 行テキスト */
export function resultText(score: number, tierName: string, maxChain: number): string {
  return `GRAVITY CORE スコア ${score.toLocaleString('ja-JP')}／最高 ${tierName}／最大連鎖 ${maxChain}`;
}

/** 特殊天体の名前 */
export const SPECIAL_NAMES: Readonly<Record<SpecialKind, string>> = {
  blackHole: 'ブラックホール',
  comet: '虹の彗星',
  pulsar: 'パルサー',
};

/** 特殊天体の簡潔な 1 行説明（効果と代償） */
export const SPECIAL_HINTS: Readonly<Record<SpecialKind, string>> = {
  blackHole: 'ブラックホール: 周囲を吸収。飲み込んだ小天体は無得点',
  comet: '虹の彗星: 触れた天体を 1 段階進化。小天体でも消費',
  pulsar: 'パルサー: 少し後に核熱を下げ山を締める。発動中は射出不可',
};
