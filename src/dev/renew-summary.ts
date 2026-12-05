// ボットの結果を、前後で比べられる表にまとめる（見直し係・2026-12-05）。

import type { GameMetrics } from './renew-bot';

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]!;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** 「中央値（下 10%〜上 10%）」の形 */
function spread(values: number[]): string {
  return `${fmt(quantile(values, 0.5))}（${fmt(quantile(values, 0.1))}〜${fmt(quantile(values, 0.9))}）`;
}

function rate(games: GameMetrics[], ok: (g: GameMetrics) => boolean): string {
  return `${Math.round((games.filter(ok).length * 100) / Math.max(1, games.length))}%`;
}

/** 1 つのボットの結果を 1 列の行に畳む。キーは表の行の名前 */
export function summarize(games: GameMetrics[]): [string, string][] {
  const totalMerges = games.reduce((a, g) => a + g.merges + g.supernovas, 0);
  const hist = [0, 0, 0, 0, 0];
  for (const g of games) g.chainHist.forEach((v, i) => (hist[i]! += v));
  const chainShare = hist.map((v) => `${Math.round((v * 100) / Math.max(1, totalMerges))}`).join('/');
  const specials = games.reduce((a, g) => a + g.specials.blackHole + g.specials.comet + g.specials.pulsar, 0);
  const reach = (t: number) => games.map((g) => g.tierReachLaunch[t]).filter((v): v is number => v !== null);
  return [
    ['ゲーム数', String(games.length)],
    ['熱量で終わった割合', rate(games, (g) => g.endedBy === 'heat')],
    ['1ゲームの投数', spread(games.map((g) => g.launches))],
    ['1ゲームの秒', spread(games.map((g) => g.seconds))],
    ['最初の合体までの投数', spread(games.map((g) => g.firstMergeLaunch ?? g.launches))],
    ['合体の回数', spread(games.map((g) => g.merges))],
    ['1投あたりの合体', spread(games.map((g) => (g.merges + g.supernovas) / Math.max(1, g.launches)))],
    ['連鎖の段の割合 1/2/3/4/5+ (%)', chainShare],
    ['2段以上の合体のうち撃った直後の天体が相手 (%)', `${Math.round((games.reduce((a, g) => a + g.shotChains, 0) * 100) / Math.max(1, games.reduce((a, g) => a + g.chains2, 0)))}`],
    ['最大連鎖', spread(games.map((g) => g.maxChain))],
    ['3連鎖以上が出た割合', rate(games, (g) => g.maxChain >= 3)],
    ['30秒の最高Tier', spread(games.map((g) => g.tierAt30))],
    ['最高Tier', spread(games.map((g) => g.bestTier))],
    ['Tier6に届いた割合', rate(games, (g) => g.bestTier >= 6)],
    ['Tier8に届いた割合', rate(games, (g) => g.bestTier >= 8)],
    ['超新星を起こした割合', rate(games, (g) => g.supernovas > 0)],
    ['Tier5に届いた投数', reach(5).length ? spread(reach(5)) : '-'],
    ['Tier7に届いた投数', reach(7).length ? spread(reach(7)) : '-'],
    ['点数', spread(games.map((g) => g.score))],
    ['60秒の点数', spread(games.map((g) => g.scoreAt60))],
    ['特殊天体/ゲーム', fmt(specials / Math.max(1, games.length))],
    ['最初に限界を越えた秒', spread(games.map((g) => g.firstOverSecond ?? g.seconds))],
    ['限界を越えていた秒の割合 (%)', spread(games.map((g) => (g.secondsOverLimit * 100) / Math.max(1, g.seconds)))],
    ['逆転（熱70→30未満）の回数', spread(games.map((g) => g.comebacks))],
    ['ピンチ（熱70以上）に入った回数', spread(games.map((g) => g.dangers))],
    ['逆転が1回以上あった割合', rate(games, (g) => g.comebacks > 0)],
    ['合体の無い投げの最長', spread(games.map((g) => g.longestDry))],
    ['終わった時の天体の数', spread(games.map((g) => g.bodiesAtEnd))],
  ];
}

/** ボットごとの列を並べた markdown の表 */
export function tableOf(columns: { name: string; games: GameMetrics[] }[]): string {
  const rows = columns.map((c) => summarize(c.games));
  const head = `| 項目 | ${columns.map((c) => c.name).join(' | ')} |`;
  const sep = `|---|${columns.map(() => '---').join('|')}|`;
  const body = rows[0]!.map(([k], i) => `| ${k} | ${rows.map((r) => r[i]![1]).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}
