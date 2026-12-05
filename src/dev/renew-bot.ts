// 遊びの仕組みを数で見るためのボット（見直し係・2026-12-05）。
// 決まった打ち方で simulation を回し、1 ゲームの長さ・合体・連鎖・熱量・負け方を数える。
// ゲームの計算は simulation の口だけを使う（判定を自分で推測しない）。

import type { GameEvent, Tier } from '../contracts/game';
import { LIMIT_RADIUS, TICK_HZ, TIER_RADIUS } from '../game/constants';
import { createRng } from '../game/rng';
import { createSimulation, type Simulation } from '../game/simulation';
import { aimVelocity } from '../shared/launch';

// sides: 盤面の中心の高さで左右に交互に打つ（取り込み係が見つけた「終わらない」打ち方）
// right: 真右（角度ちょうど 0）だけから落とす（試し役が見つけた「すぐ終わる」打ち方）
export type BotKind = 'top' | 'random' | 'greedy' | 'sides' | 'right';

export type GameMetrics = {
  bot: BotKind;
  seed: number;
  launches: number;
  seconds: number;
  /** heat: 熱量で終わった / cap: 上限の時間まで生きた */
  endedBy: 'heat' | 'cap';
  /** 最初の合体が起きた時の投数（起きなければ null） */
  firstMergeLaunch: number | null;
  merges: number;
  /** 連鎖の段ごとの合体の数。[1段, 2段, 3段, 4段, 5段以上] */
  chainHist: [number, number, number, number, number];
  maxChain: number;
  supernovas: number;
  bestTier: number;
  /** 最高 Tier に初めて届いた時の投数。届いていない Tier は null */
  tierReachLaunch: (number | null)[];
  score: number;
  scoreAt60: number;
  scoreAt180: number;
  /** 撃った特殊天体の数 */
  specials: { blackHole: number; comet: number; pulsar: number };
  peakHeat: number;
  secondsOverLimit: number;
  /** 限界を初めて越えた秒（越えなければ null） */
  firstOverSecond: number | null;
  /** 熱量 70 以上から 30 未満まで戻した回数（逆転） */
  comebacks: number;
  /** 合体の無い投げが続いた最長の数 */
  longestDry: number;
  bodiesAtEnd: number;
  /** 2 段以上の合体のうち、撃った直後（1.5 秒以内）の天体が相手だった数。連鎖が「崩れ」か「手数」かを見る */
  shotChains: number;
  /** 2 段以上の合体の数 */
  chains2: number;
  /** 30 秒の時の最高 Tier */
  tierAt30: number;
  /** 熱量 70 以上に入った回数（ピンチ） */
  dangers: number;
};

export type BotOptions = {
  /** 撃つ間隔（秒）。人が考える時間の代わり */
  thinkSeconds?: number;
  /** 打ち切る時間（秒） */
  capSeconds?: number;
};

const ANGLES = 36;

/** 欲張り: 当てれば合体する角度を探す。無ければ低い所・同じ階級の隣に置く */
function greedyAngle(sim: Simulation): number {
  const snap = sim.getSnapshot();
  const tier = snap.nextQueue[0];
  const myR = TIER_RADIUS[tier];
  let best = -Math.PI / 2;
  let bestScore = -Infinity;
  for (let i = 0; i < ANGLES; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / ANGLES;
    const v = aimVelocity(angle, 0, 0);
    const p = sim.predict({ originAngleRadians: angle, vx: v.vx, vy: v.vy });
    if (!p.valid && p.rejectReason !== 'cooldown') continue;
    const last = p.points[p.points.length - 1];
    if (!last) continue;
    const rEnd = Math.hypot(last.x, last.y);
    let s = -rEnd;
    if (p.willMerge && p.hitBodyId !== null) {
      const hit = snap.bodies.find((b) => b.id === p.hitBodyId);
      s = 1000 + (hit ? hit.tier * 20 - Math.hypot(hit.x, hit.y) * 0.2 : 0);
    } else {
      for (const b of snap.bodies) {
        if (b.kind || b.tier !== tier) continue;
        if (Math.hypot(b.x - last.x, b.y - last.y) < b.radius + myR + 12) s += 150;
      }
      if (rEnd + myR > LIMIT_RADIUS - 8) s -= 600;
    }
    if (s > bestScore) {
      bestScore = s;
      best = angle;
    }
  }
  return best;
}

/** 1 ゲームを回して数える */
export function playGame(bot: BotKind, seed: number, opts: BotOptions = {}): GameMetrics {
  const think = opts.thinkSeconds ?? 1.0;
  const capTicks = Math.round((opts.capSeconds ?? 600) * TICK_HZ);
  const sim = createSimulation(seed);
  const botRng = createRng(seed ^ 0x5bd1e995);
  const m: GameMetrics = {
    bot,
    seed,
    launches: 0,
    seconds: 0,
    endedBy: 'cap',
    firstMergeLaunch: null,
    merges: 0,
    chainHist: [0, 0, 0, 0, 0],
    maxChain: 0,
    supernovas: 0,
    bestTier: 0,
    tierReachLaunch: Array.from({ length: 9 }, () => null),
    score: 0,
    scoreAt60: 0,
    scoreAt180: 0,
    specials: { blackHole: 0, comet: 0, pulsar: 0 },
    peakHeat: 0,
    secondsOverLimit: 0,
    firstOverSecond: null,
    comebacks: 0,
    longestDry: 0,
    bodiesAtEnd: 0,
    shotChains: 0,
    chains2: 0,
    tierAt30: 0,
    dangers: 0,
  };
  const shotAt = new Map<number, number>();
  m.tierReachLaunch[0] = 0;
  let lastShotTick = -Infinity;
  let dry = 0;
  let mergedSinceShot = false;
  let danger = false;
  const thinkTicks = Math.round(think * TICK_HZ);

  for (let t = 1; t <= capTicks; t++) {
    const snap = sim.getSnapshot();
    if (snap.launchCooldownLeftSeconds <= 0 && t - lastShotTick >= thinkTicks) {
      const angle =
        bot === 'top'
          ? -Math.PI / 2
          : bot === 'random'
            ? botRng() * Math.PI * 2
            : bot === 'sides'
              ? (m.launches % 2) * Math.PI
              : bot === 'right'
                ? 0
                : greedyAngle(sim);
      const v = aimVelocity(angle, 0, 0);
      const r = sim.submitLaunch({ originAngleRadians: angle, vx: v.vx, vy: v.vy });
      if (r.accepted) {
        lastShotTick = t;
        if (!mergedSinceShot && m.launches > 0) dry++;
        else dry = 0;
        m.longestDry = Math.max(m.longestDry, dry);
        mergedSinceShot = false;
      }
    }
    const events: readonly GameEvent[] = sim.stepFixed();
    for (const e of events) {
      if (e.kind === 'launch') {
        m.launches++;
        if (e.special) m.specials[e.special]++;
        for (const id of e.bodyIds ?? []) shotAt.set(id, t);
      } else if (e.kind === 'merge' || e.kind === 'supernova') {
        mergedSinceShot = true;
        if (e.kind === 'merge') m.merges++;
        else m.supernovas++;
        if (m.firstMergeLaunch === null) m.firstMergeLaunch = m.launches;
        const c = e.chain ?? 1;
        if (c >= 2) {
          m.chains2++;
          const ids = e.bodyIds ?? [];
          if (ids.slice(0, 2).some((id) => t - (shotAt.get(id) ?? -1e9) <= 1.5 * TICK_HZ)) m.shotChains++;
        }
        m.chainHist[Math.min(c, 5) - 1]++;
        m.maxChain = Math.max(m.maxChain, c);
        const rt = e.resultTier;
        if (rt !== undefined && m.tierReachLaunch[rt] === null) m.tierReachLaunch[rt] = m.launches;
      } else if (e.kind === 'gameOver') {
        m.endedBy = 'heat';
      }
    }
    const after = sim.getSnapshot();
    if (after.overLimit) {
      m.secondsOverLimit += 1 / TICK_HZ;
      if (m.firstOverSecond === null) m.firstOverSecond = t / TICK_HZ;
    }
    m.peakHeat = Math.max(m.peakHeat, after.heat);
    if (after.heat >= 70 && !danger) {
      danger = true;
      m.dangers++;
    }
    else if (danger && after.heat < 30) {
      danger = false;
      m.comebacks++;
    }
    if (t === 30 * TICK_HZ) m.tierAt30 = after.bestTierThisRun;
    if (t === 60 * TICK_HZ) m.scoreAt60 = after.score;
    if (t === 180 * TICK_HZ) m.scoreAt180 = after.score;
    m.seconds = t / TICK_HZ;
    if (after.phase === 'over') break;
  }
  const end = sim.getSnapshot();
  m.score = end.score;
  m.bestTier = end.bestTierThisRun as Tier;
  m.bodiesAtEnd = end.bodies.length;
  if (m.seconds < 60) m.scoreAt60 = end.score;
  if (m.seconds < 180) m.scoreAt180 = end.score;
  return m;
}
