// 本体接続時は担当Dのstringsから渡せる。見本も同じ文言を使う。
export const DEFAULT_HISTORY_TEXT = {
  title: 'プレイの記録', close: '閉じる', refresh: '再読込', retry: 'もう一度読む',
  loading: '記録を読み込んでいます。', loadError: '記録を読み込めませんでした。もう一度お試しください。',
  empty: 'まだ記録はありません。', future: '新しい版の記録があり、この版では開けません。',
  recovered: '退避した記録から表示しています。',
  unreadable: '保存を読み取れません。前に読み込んだ記録がある場合は表示しています。',
  unreadableEmpty: '保存を読み取れません。',
  unsaved: '端末に保存できていない記録があります。',
  highest: '自己ベスト', highestHint: '今のルールの中の最高記録', points: '点', replay: '再生',
  currentRules: '今のルール', previousRules: '前のルール', unknownRules: 'ルール不明',
  previousHighest: '前のルールの最高', previousHighestHint: '同じルールの中の最高記録',
  noReplay: '再生なし（得点と記録は残っています）', incompatible: '今のルールでは再生できません',
  replayLoading: '再生を開いています。', replayError: '再生を開けませんでした。もう一度お試しください。',
  details: '詳しい記録', launches: '投げた回数', merges: '合体', lands: '着地',
  overLimit: '限界を超えた時間', unknown: '不明', times: '回', throws: '投', seconds: '秒', lessThanTenth: '0.1秒未満',
  previous: '前の20件', next: '次の20件',
  count: (total: number, first: number, last: number) => `全${total}件 ／ ${first}〜${last}件`,
  compact: (tier: string, chain: number, clock: string) => `${tier}まで・${chain}連鎖・${clock}`,
};
export type HistoryText = typeof DEFAULT_HISTORY_TEXT;
