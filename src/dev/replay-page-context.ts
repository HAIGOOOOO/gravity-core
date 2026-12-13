/** 到来元は表示だけに使う。記録と得点の検証は再生側で必ず行う。 */
export function readReplayPageContext(hash: string, search: string): {
  fromHistory: boolean; sample: boolean;
} {
  const parameters = new URLSearchParams(hash.replace(/^#/, ''));
  const query = new URLSearchParams(search);
  return {
    fromHistory: (parameters.get('from') ?? query.get('from')) === 'history',
    sample: parameters.get('sample') === '1',
  };
}

/** 履歴の表示値は描画に使わず、再計算した結果が保存時と一致するかだけを調べる。 */
export function matchesHistoryReplay(hash: string, record: {
  finalScore: number; initialHash: string; finalHash: string;
}): boolean {
  const parameters = new URLSearchParams(hash.replace(/^#/, ''));
  const score = parameters.get('score'), initial = parameters.get('initial'), final = parameters.get('final');
  // 到来元だけを付けた既存のリンクや、自動見本も開ける。
  if (score === null && initial === null && final === null) return true;
  return score === String(record.finalScore) && initial === record.initialHash && final === record.finalHash;
}
