// ボットで今の仕組みを測る入口（見直し係・2026-12-05）。普段の試験には入らない。
// 回し方: npx vitest run -c vite.slow.config.ts src/dev/renew-measure.slow.test.ts
// 数と上限は RENEW_GAMES / RENEW_CAP（秒）で変えられる。結果は標準出力に markdown の表で出る。

import { describe, expect, it } from 'vitest';
import { playGame, type BotKind, type GameMetrics } from './renew-bot';
import { tableOf } from './renew-summary';

declare const process: { env: Record<string, string | undefined> };

const GAMES = Number(process.env.RENEW_GAMES ?? 30);
const CAP = Number(process.env.RENEW_CAP ?? 600);
const BOTS: BotKind[] = (process.env.RENEW_BOTS?.split(',') as BotKind[] | undefined) ?? ['top', 'random', 'greedy'];

describe('見直し係の測定', () => {
  it('ボットを回して表を出す', () => {
    const columns: { name: string; games: GameMetrics[] }[] = [];
    for (const bot of BOTS) {
      const games: GameMetrics[] = [];
      const t0 = Date.now();
      for (let i = 0; i < GAMES; i++) games.push(playGame(bot, 1000 + i * 7919, { capSeconds: CAP }));
      console.log(`${bot}: ${GAMES} ゲーム ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
      columns.push({ name: bot, games });
    }
    console.log(`RENEW_TABLE_START\n${tableOf(columns)}\nRENEW_TABLE_END`);
    console.log(`RENEW_RAW ${JSON.stringify(columns.map((c) => ({ name: c.name, games: c.games })))}`);
    expect(columns.length).toBe(BOTS.length);
  }, 3_600_000);
});
