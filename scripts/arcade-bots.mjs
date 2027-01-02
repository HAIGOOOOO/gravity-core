// アーケード版シミュレーションの自動プレイ計測スクリプト（5 種類の操作 × 3 種類のカード選び + カード単体 10 秒前後検証）。
// 使い方:
//   node scripts/arcade-bots.mjs --runs 10
//   node scripts/arcade-bots.mjs --runs 200 --with-cards --md report_tables.md

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { build } from 'vite';

const TICK_HZ = 120;
const ARCADE_SECONDS = 180;
const TWO_PI = Math.PI * 2;
const THIS_FILE = fileURLToPath(import.meta.url);

/** Vite のメモリ内バンドルで sim の JS コード文字列を作る（SSR プロキシ無しの純 V8 速度） */
async function buildArcadeSimCode() {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: resolve('src/arcade/sim/index.ts'),
        formats: ['es'],
        fileName: () => 'arcade-sim.mjs',
      },
    },
  });
  const out = Array.isArray(result) ? result[0] : result;
  const chunk = out.output.find((item) => item.type === 'chunk');
  return chunk.code;
}

async function importSimFromCode(code) {
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

function createRng(seed) {
  let s = (seed >>> 0) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseArgs(argv) {
  const opts = { runs: 200, withCards: false, cardRuns: 40, workers: 2, mdOut: null, jsonOut: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--runs' && argv[i + 1]) opts.runs = Math.max(1, parseInt(argv[++i], 10));
    else if (a === '--card-runs' && argv[i + 1]) opts.cardRuns = Math.max(1, parseInt(argv[++i], 10));
    else if (a === '--workers' && argv[i + 1]) opts.workers = Math.max(1, Math.min(4, parseInt(argv[++i], 10)));
    else if (a === '--with-cards') opts.withCards = true;
    else if (a === '--md' && argv[i + 1]) opts.mdOut = argv[++i];
    else if (a === '--json' && argv[i + 1]) opts.jsonOut = argv[++i];
  }
  return opts;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function mean(arr) {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}

function pickCardIndex(policy, offers, rng) {
  if (!offers || offers.length === 0) return 0;
  const evoIdx = offers.findIndex((o) => o.kind === 'evolve');
  if (policy === 'grow') {
    const growIdxs = [];
    for (let i = 0; i < offers.length; i++) if (offers[i].kind === 'grow') growIdxs.push(i);
    if (growIdxs.length > 0) return growIdxs[Math.floor(rng() * growIdxs.length)];
    if (evoIdx >= 0) return evoIdx;
    return Math.floor(rng() * offers.length);
  }
  if (policy === 'reduce') {
    if (evoIdx >= 0) return evoIdx;
    const redIdxs = [];
    for (let i = 0; i < offers.length; i++) if (offers[i].kind === 'reduce') redIdxs.push(i);
    if (redIdxs.length > 0) return redIdxs[Math.floor(rng() * redIdxs.length)];
    return Math.floor(rng() * offers.length);
  }
  // random（金の進化カードが出たら 85% で取る＝見た目が金色なので人間も普通に選ぶ）
  if (evoIdx >= 0 && rng() < 0.85) return evoIdx;
  return Math.floor(rng() * offers.length);
}

/** 盤面から同じ Tier の星（最も狙いやすいもの）の角度を探す */
function findSameTierAngle(snap, preferHighTier, rng) {
  const tier = snap.next[0];
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < snap.bodies.length; i++) {
    const b = snap.bodies[i];
    if (b.comet) continue;
    if (snap.nextIsComet) {
      const s = b.tier * 10 + Math.hypot(b.x, b.y) * 0.01;
      if (s > bestScore) {
        bestScore = s;
        best = b;
      }
      continue;
    }
    if (b.tier !== tier) continue;
    const dist = Math.hypot(b.x, b.y);
    const s = dist * (preferHighTier ? 1.2 : 1.0) - (b.overLimit ? 40 : 0);
    if (s > bestScore) {
      bestScore = s;
      best = b;
    }
  }
  if (best) return Math.atan2(best.y, best.x);
  if (snap.bodies.length === 0) return -Math.PI / 2;
  const probeCount = 12;
  let bestAng = rng() * TWO_PI;
  let minHeight = Infinity;
  for (let k = 0; k < probeCount; k++) {
    const a = (TWO_PI * k) / probeCount;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    let maxProj = 0;
    for (let i = 0; i < snap.bodies.length; i++) {
      const b = snap.bodies[i];
      const proj = b.x * ux + b.y * uy;
      const perp = Math.abs(-b.x * uy + b.y * ux);
      if (proj > 0 && perp < b.radius + 26 && proj + b.radius > maxProj) {
        maxProj = proj + b.radius;
      }
    }
    if (maxProj < minHeight) {
      minHeight = maxProj;
      bestAng = a;
    }
  }
  return bestAng;
}

/** 5 種類の操作ボット */
function createPlayerBot(kind, seed) {
  const rng = createRng(seed * 7919 + 17);
  let holdTicksLeft = 0;
  let restTicksLeft = 0;
  let currentAngle = -Math.PI / 2;
  let spinAngle = rng() * TWO_PI;
  let tapCooldown = 0;
  let slamDelay = 0;
  let reaimCooldown = 0;

  return {
    step(sim, snap) {
      if (kind === 'idle') return;

      if (tapCooldown > 0) tapCooldown--;
      if (reaimCooldown > 0) reaimCooldown--;

      // ブラックホール連打
      if (snap.holes.length > 0 && tapCooldown <= 0) {
        if (kind === 'good') {
          sim.input({ kind: 'tap' });
          tapCooldown = 14 + Math.floor(rng() * 6);
        } else if (kind === 'normal') {
          sim.input({ kind: 'tap' });
          tapCooldown = 26 + Math.floor(rng() * 14);
        } else if (kind === 'bad') {
          if (rng() < 0.45) sim.input({ kind: 'tap' });
          tapCooldown = 60 + Math.floor(rng() * 40);
        } else if (kind === 'spin') {
          if (rng() < 0.4) sim.input({ kind: 'tap' });
          tapCooldown = 48 + Math.floor(rng() * 30);
        }
      }

      // 大技ボタン
      if (snap.slam.charge >= snap.slam.max && snap.slam.activeLeftSeconds <= 0) {
        if (kind === 'good') {
          sim.input({ kind: 'slam' });
        } else if (kind === 'normal') {
          if (slamDelay <= 0) slamDelay = 120 + Math.floor(rng() * 240);
          else {
            slamDelay--;
            if (slamDelay === 0) sim.input({ kind: 'slam' });
          }
        } else if (kind === 'bad') {
          if (rng() < 0.002) sim.input({ kind: 'slam' });
        }
      } else {
        slamDelay = 0;
      }

      if (kind === 'spin') {
        spinAngle = (spinAngle + 1.8 / TICK_HZ) % TWO_PI;
        if (snap.aimAngle === null || reaimCooldown <= 0) {
          sim.input({ kind: 'aim', angle: spinAngle });
          reaimCooldown = 6;
        }
        return;
      }

      if (kind === 'good') {
        if (snap.aimAngle === null || reaimCooldown <= 0) {
          const ang = findSameTierAngle(snap, true, rng) + (rng() - 0.5) * 0.06;
          sim.input({ kind: 'aim', angle: ang });
          reaimCooldown = 14;
        }
        return;
      }

      if (kind === 'normal') {
        if (holdTicksLeft > 0) {
          holdTicksLeft--;
          if (reaimCooldown <= 0) {
            currentAngle = findSameTierAngle(snap, false, rng) + (rng() - 0.5) * 0.2;
            sim.input({ kind: 'aim', angle: currentAngle });
            reaimCooldown = 28;
          }
          if (holdTicksLeft === 0) {
            sim.input({ kind: 'aim', angle: null });
            restTicksLeft = 50 + Math.floor(rng() * 65);
          }
        } else if (restTicksLeft > 0) {
          restTicksLeft--;
        } else {
          currentAngle = findSameTierAngle(snap, false, rng) + (rng() - 0.5) * 0.22;
          sim.input({ kind: 'aim', angle: currentAngle });
          holdTicksLeft = 50 + Math.floor(rng() * 55);
          reaimCooldown = 28;
        }
        return;
      }

      if (kind === 'bad') {
        if (holdTicksLeft > 0) {
          holdTicksLeft--;
          if (holdTicksLeft === 0) {
            sim.input({ kind: 'aim', angle: null });
            restTicksLeft = 160 + Math.floor(rng() * 140);
          }
        } else if (restTicksLeft > 0) {
          restTicksLeft--;
        } else {
          currentAngle = rng() * TWO_PI;
          sim.input({ kind: 'aim', angle: currentAngle });
          holdTicksLeft = 24 + Math.floor(rng() * 24);
        }
      }
    },
  };
}

function runSingleGame(createArcadeSim, botKind, policy, seed) {
  const sim = createArcadeSim(seed);
  const bot = createPlayerBot(botKind, seed);
  const policyRng = createRng(seed * 3571 + 91);

  const offerTimes = [];
  const bodiesBy15s = new Array(12).fill(0);
  let nextSampleSec = 15;
  let sampleIdx = 0;

  let maxBodies = 0;
  let over90StreakTicks = 0;
  let maxOver90StreakSec = 0;
  let heatSum = 0;
  let heatTicks = 0;
  let maxHeat = 0;

  let handMerges = 0;
  let autoMerges = 0;
  let holeBursts = 0;
  let holeEatenTotal = 0;
  let holeMultSum = 0;
  let evolutionsCount = 0;

  let guard = 0;
  const MAX_TICKS = TICK_HZ * 260;
  let snap = sim.snapshot();

  while (guard < MAX_TICKS) {
    guard++;
    if (snap.phase === 'over') break;

    if (snap.phase === 'choosing' && snap.offers) {
      const idx = pickCardIndex(policy, snap.offers, policyRng);
      sim.input({ kind: 'pick', index: idx });
    } else if (snap.phase === 'playing') {
      bot.step(sim, snap);
    }

    const events = sim.step();
    const needSnap = events.length > 0 || snap.phase !== 'playing' || guard % 8 === 0;
    if (needSnap) {
      snap = sim.snapshot();
    }

    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.kind === 'offer') {
        offerTimes.push(ARCADE_SECONDS - snap.timeLeftSeconds);
      } else if (e.kind === 'merge') {
        if (e.auto) autoMerges++;
        else handMerges++;
      } else if (e.kind === 'holeBurst') {
        holeBursts++;
        const eaten = e.count ?? 0;
        holeEatenTotal += eaten;
        holeMultSum += Math.min(4, 1 + 0.1 * eaten);
      } else if (e.kind === 'evolve') {
        evolutionsCount++;
      }
    }

    if (snap.phase === 'playing' && needSnap) {
      const playSec = ARCADE_SECONDS - snap.timeLeftSeconds;
      const bCount = snap.bodies.length;
      if (bCount > maxBodies) maxBodies = bCount;
      if (bCount > 90) {
        over90StreakTicks += events.length > 0 ? 1 : 8;
        const s = over90StreakTicks / TICK_HZ;
        if (s > maxOver90StreakSec) maxOver90StreakSec = s;
      } else {
        over90StreakTicks = 0;
      }
      heatSum += snap.heat;
      heatTicks++;
      if (snap.heat > maxHeat) maxHeat = snap.heat;

      while (sampleIdx < 12 && playSec >= nextSampleSec) {
        bodiesBy15s[sampleIdx] = bCount;
        sampleIdx++;
        nextSampleSec += 15;
      }
    }
  }

  const end = sim.snapshot();
  while (sampleIdx < 12) {
    bodiesBy15s[sampleIdx] = bodiesBy15s[Math.max(0, sampleIdx - 1)];
    sampleIdx++;
  }

  const intervals = [];
  for (let i = 0; i < offerTimes.length; i++) {
    const gap = i === 0 ? offerTimes[0] : offerTimes[i] - offerTimes[i - 1];
    intervals.push(gap);
  }

  return {
    cards: offerTimes.length,
    offerTimes,
    intervals,
    bodiesBy15s,
    maxBodies,
    maxOver90StreakSec,
    avgHeat: heatTicks > 0 ? heatSum / heatTicks : 0,
    maxHeat,
    overdrives: end.stats.overdrives,
    score: end.score,
    holeBursts,
    holeEatenTotal,
    holeAvgMult: holeBursts > 0 ? holeMultSum / holeBursts : 0,
    slams: end.stats.slams,
    supernovas: end.stats.supernovas,
    evolutions: evolutionsCount,
    handMerges,
    autoMerges,
  };
}

function summarizeCombo(bot, policy, results) {
  const cardCounts = results.map((r) => r.cards).sort((a, b) => a - b);
  const allIntervals = [];
  const gapIntervals = [];
  let shortCount = 0;
  let longCount = 0;
  let firstOver15 = 0;

  const maxOffers = Math.max(0, ...results.map((r) => r.offerTimes.length));
  const nthTimes = [];
  for (let n = 0; n < maxOffers; n++) {
    const arr = results.map((r) => r.offerTimes[n]).filter((v) => v !== undefined).sort((a, b) => a - b);
    if (arr.length >= Math.max(1, results.length * 0.1)) {
      nthTimes.push({
        n: n + 1,
        rate: arr.length / results.length,
        p10: percentile(arr, 0.1),
        med: percentile(arr, 0.5),
        p90: percentile(arr, 0.9),
      });
    }
  }

  for (const r of results) {
    if (r.offerTimes.length === 0 || r.offerTimes[0] > 15.05) firstOver15++;
    for (let i = 0; i < r.intervals.length; i++) {
      const iv = r.intervals[i];
      allIntervals.push(iv);
      if (i > 0) gapIntervals.push(iv);
      if (iv < 11.95) shortCount++;
      if (iv > 37.05) longCount++;
    }
  }
  allIntervals.sort((a, b) => a - b);
  gapIntervals.sort((a, b) => a - b);

  const bodiesBy15sAvg = new Array(12).fill(0);
  for (let k = 0; k < 12; k++) {
    bodiesBy15sAvg[k] = mean(results.map((r) => r.bodiesBy15s[k]));
  }

  const scores = results.map((r) => r.score).sort((a, b) => a - b);
  const totalHand = results.reduce((s, r) => s + r.handMerges, 0);
  const totalAuto = results.reduce((s, r) => s + r.autoMerges, 0);
  const totalMerges = totalHand + totalAuto;

  const highlightRate =
    results.filter((r) => r.holeBursts >= 3 && (r.supernovas >= 1 || r.evolutions >= 1)).length / results.length;
  const hole3Rate = results.filter((r) => r.holeBursts >= 3).length / results.length;
  const climaxRate = results.filter((r) => r.supernovas >= 1 || r.evolutions >= 1).length / results.length;
  const over90PersistRate = results.filter((r) => r.maxOver90StreakSec >= 5).length / results.length;

  return {
    bot,
    policy,
    runs: results.length,
    cardsAvg: mean(cardCounts),
    cardsMed: percentile(cardCounts, 0.5),
    cardsMin: cardCounts[0] ?? 0,
    cardsMax: cardCounts[cardCounts.length - 1] ?? 0,
    firstMed: nthTimes[0]?.med ?? 0,
    firstP90: nthTimes[0]?.p90 ?? 0,
    firstOver15,
    minInterval: allIntervals[0] ?? 0,
    medGap: percentile(gapIntervals, 0.5),
    maxInterval: allIntervals[allIntervals.length - 1] ?? 0,
    shortCount,
    longCount,
    nthTimes,
    bodiesBy15sAvg,
    maxBodiesAvg: mean(results.map((r) => r.maxBodies)),
    maxBodiesP90: percentile(results.map((r) => r.maxBodies).sort((a, b) => a - b), 0.9),
    over90PersistRate,
    avgHeat: mean(results.map((r) => r.avgHeat)),
    overdrivesAvg: mean(results.map((r) => r.overdrives)),
    scoreAvg: mean(scores),
    scoreMed: percentile(scores, 0.5),
    holeBurstsAvg: mean(results.map((r) => r.holeBursts)),
    holeEatenAvg: mean(results.map((r) => r.holeEatenTotal)),
    holeMultAvg: mean(results.filter((r) => r.holeBursts > 0).map((r) => r.holeAvgMult)),
    slamsAvg: mean(results.map((r) => r.slams)),
    supernovasAvg: mean(results.map((r) => r.supernovas)),
    evolutionsAvg: mean(results.map((r) => r.evolutions)),
    handMergeRatio: totalMerges > 0 ? totalHand / totalMerges : 0,
    autoMergeRatio: totalMerges > 0 ? totalAuto / totalMerges : 0,
    hole3Rate,
    climaxRate,
    highlightRate,
  };
}

/** 各カード 1 枚を取った前後 10 秒の差を測る（要求 6） */
function measurePerCardImpact(createArcadeSim, runsPerCard) {
  const cards = ['rapid', 'turret', 'multi', 'rain', 'laser', 'missile', 'magnet', 'hole'];
  const report = [];

  for (const targetCard of cards) {
    let samples = 0;
    let beforeScoreSum = 0;
    let afterScoreSum = 0;
    let beforeShotsSum = 0;
    let afterShotsSum = 0;
    let beforeMergesSum = 0;
    let afterMergesSum = 0;
    let beforeDestroySum = 0;
    let afterDestroySum = 0;
    let beforeHoleSum = 0;
    let afterHoleSum = 0;
    let beforeBodiesSum = 0;
    let afterBodiesSum = 0;

    for (let s = 0; s < runsPerCard * 5 && samples < runsPerCard; s++) {
      const sim = createArcadeSim(9000 + s * 31 + cards.indexOf(targetCard) * 1009);
      const bot = createPlayerBot('normal', 9000 + s);
      const history = [];
      let pickedAtPlaySec = -1;
      let nextRecordSec = 1;
      let snap = sim.snapshot();

      for (let t = 0; t < TICK_HZ * 130; t++) {
        if (snap.phase === 'over') break;
        if (snap.phase === 'choosing' && snap.offers) {
          const playSec = ARCADE_SECONDS - snap.timeLeftSeconds;
          const idx = snap.offers.findIndex((o) => o.id === targetCard);
          if (idx >= 0 && pickedAtPlaySec < 0 && playSec >= 11) {
            sim.input({ kind: 'pick', index: idx });
            pickedAtPlaySec = Math.round(playSec);
          } else {
            sim.input({ kind: 'pick', index: 0 });
          }
        } else if (snap.phase === 'playing') {
          bot.step(sim, snap);
        }
        const events = sim.step();
        const needSnap = events.length > 0 || snap.phase !== 'playing' || t % 8 === 0;
        if (needSnap) snap = sim.snapshot();
        if (snap.phase === 'playing' && needSnap) {
          const playSec = ARCADE_SECONDS - snap.timeLeftSeconds;
          if (playSec >= nextRecordSec) {
            history.push({
              sec: nextRecordSec,
              score: snap.score,
              shots: snap.stats.shots + snap.stats.autoShots,
              merges: snap.stats.merges,
              destroyed: snap.stats.destroyed,
              holesActive: snap.holes.length > 0 ? 1 : 0,
              bodies: snap.bodies.length,
            });
            nextRecordSec++;
            if (pickedAtPlaySec >= 0 && nextRecordSec > pickedAtPlaySec + 11) break;
          }
        }
      }

      if (pickedAtPlaySec >= 11 && history.length >= pickedAtPlaySec + 10) {
        const tPick = pickedAtPlaySec - 1;
        const tBefore = Math.max(0, tPick - 10);
        const tAfter = Math.min(history.length - 1, tPick + 10);
        const h0 = history[tBefore];
        const h1 = history[tPick];
        const h2 = history[tAfter];
        if (h0 && h1 && h2) {
          beforeScoreSum += h1.score - h0.score;
          afterScoreSum += h2.score - h1.score;
          beforeShotsSum += h1.shots - h0.shots;
          afterShotsSum += h2.shots - h1.shots;
          beforeMergesSum += h1.merges - h0.merges;
          afterMergesSum += h2.merges - h1.merges;
          beforeDestroySum += h1.destroyed - h0.destroyed;
          afterDestroySum += h2.destroyed - h1.destroyed;
          let hb = 0;
          let ha = 0;
          let bb = 0;
          let ba = 0;
          for (let k = tBefore + 1; k <= tPick; k++) {
            hb += history[k].holesActive;
            bb += history[k].bodies;
          }
          for (let k = tPick + 1; k <= tAfter; k++) {
            ha += history[k].holesActive;
            ba += history[k].bodies;
          }
          beforeHoleSum += hb;
          afterHoleSum += ha;
          beforeBodiesSum += bb / Math.max(1, tPick - tBefore);
          afterBodiesSum += ba / Math.max(1, tAfter - tPick);
          samples++;
        }
      }
    }

    const d = Math.max(1, samples);
    report.push({
      card: targetCard,
      samples,
      scoreBefore: Math.round(beforeScoreSum / d),
      scoreAfter: Math.round(afterScoreSum / d),
      shotsBefore: +(beforeShotsSum / d).toFixed(1),
      shotsAfter: +(afterShotsSum / d).toFixed(1),
      mergesBefore: +(beforeMergesSum / d).toFixed(1),
      mergesAfter: +(afterMergesSum / d).toFixed(1),
      destroyBefore: +(beforeDestroySum / d).toFixed(1),
      destroyAfter: +(afterDestroySum / d).toFixed(1),
      holeSecBefore: +(beforeHoleSum / d).toFixed(1),
      holeSecAfter: +(afterHoleSum / d).toFixed(1),
      bodiesBefore: +(beforeBodiesSum / d).toFixed(1),
      bodiesAfter: +(afterBodiesSum / d).toFixed(1),
    });
  }

  return report;
}

function formatMarkdown(summaries, cardImpact) {
  const lines = [];
  lines.push('## 5 ボット × 3 カード選び 計測結果');
  lines.push('');
  lines.push(
    '| ボット | 選び方 | 枚数(平均/中/最小-最大) | 1枚目(中/90%) | 間隔(最短/中/最長) | <12s / >37s / 1st>15s | 熱平均 / 暴走 | 点(中央値) | 穴(爆発/吸数/倍率) | 大技/超新星/進化 | 手合体% | 最大星(90%) |',
  );
  lines.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const s of summaries) {
    lines.push(
      `| ${s.bot} | ${s.policy} | ${s.cardsAvg.toFixed(2)} / ${s.cardsMed.toFixed(0)} / ${s.cardsMin}-${s.cardsMax} | ${s.firstMed.toFixed(1)}s / ${s.firstP90.toFixed(1)}s | ${s.minInterval.toFixed(1)}s / ${s.medGap.toFixed(1)}s / ${s.maxInterval.toFixed(1)}s | ${s.shortCount} / ${s.longCount} / ${s.firstOver15} | ${s.avgHeat.toFixed(1)} / ${s.overdrivesAvg.toFixed(2)} | ${Math.round(s.scoreMed).toLocaleString()} | ${s.holeBurstsAvg.toFixed(2)} / ${s.holeEatenAvg.toFixed(1)} / ${s.holeMultAvg.toFixed(2)}x | ${s.slamsAvg.toFixed(2)} / ${s.supernovasAvg.toFixed(2)} / ${s.evolutionsAvg.toFixed(2)} | ${(s.handMergeRatio * 100).toFixed(0)}% | ${s.maxBodiesP90.toFixed(0)} |`,
    );
  }

  lines.push('');
  lines.push('### n 枚目の出現時刻（中央値 [10%〜90%]、選び方 random）');
  lines.push('');
  lines.push('| ボット | 1枚目 | 2枚目 | 3枚目 | 4枚目 | 5枚目 | 6枚目 | 7枚目 | 8枚目 | 9枚目 | 10枚目 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const s of summaries.filter((x) => x.policy === 'random')) {
    const cols = [];
    for (let k = 0; k < 10; k++) {
      const nt = s.nthTimes[k];
      cols.push(nt ? `${nt.med.toFixed(1)} [${nt.p10.toFixed(0)}-${nt.p90.toFixed(0)}]` : '-');
    }
    lines.push(`| ${s.bot} | ${cols.join(' | ')} |`);
  }

  lines.push('');
  lines.push('### 15 秒ごとの星の数（平均、選び方 random + grow）');
  lines.push('');
  lines.push('| ボット / 選び方 | 0:15 | 0:30 | 0:45 | 1:00 | 1:15 | 1:30 | 1:45 | 2:00 | 2:15 | 2:30 | 2:45 | 3:00 | 90超5秒率 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const s of summaries.filter((x) => x.policy === 'random' || x.policy === 'grow')) {
    const cols = s.bodiesBy15sAvg.map((v) => v.toFixed(1));
    lines.push(`| ${s.bot}/${s.policy} | ${cols.join(' | ')} | ${(s.over90PersistRate * 100).toFixed(1)}% |`);
  }

  const get = (b, p) => summaries.find((x) => x.bot === b && x.policy === p);
  const normR = get('normal', 'random');
  const badR = get('bad', 'random');
  const goodR = get('good', 'random');
  const idleR = get('idle', 'random');
  const allShort = summaries.reduce((a, s) => a + s.shortCount, 0);
  const allLong = summaries.reduce((a, s) => a + s.longCount, 0);
  const allFirst15 = summaries.reduce((a, s) => a + s.firstOver15, 0);
  const maxGrowOver90 = Math.max(...summaries.filter((s) => s.policy === 'grow').map((s) => s.over90PersistRate));
  const scoreRatio = idleR && goodR ? goodR.scoreMed / Math.max(1, idleR.scoreMed) : 0;

  lines.push('');
  lines.push('### 合格基準チェック');
  lines.push(`- 普通 7〜9 枚: ${normR ? `${normR.cardsAvg.toFixed(2)} (中央 ${normR.cardsMed})` : '-'} -> ${normR && normR.cardsAvg >= 7 && normR.cardsAvg <= 9 ? 'PASS' : 'FAIL'}`);
  lines.push(`- 下手 6〜7 枚: ${badR ? `${badR.cardsAvg.toFixed(2)} (中央 ${badR.cardsMed})` : '-'} -> ${badR && badR.cardsAvg >= 6 && badR.cardsAvg <= 7 ? 'PASS' : 'FAIL'}`);
  lines.push(`- 上手 9〜10 枚: ${goodR ? `${goodR.cardsAvg.toFixed(2)} (中央 ${goodR.cardsMed})` : '-'} -> ${goodR && goodR.cardsAvg >= 9 && goodR.cardsAvg <= 10 ? 'PASS' : 'FAIL'}`);
  lines.push(`- 12 秒未満 = 0 / 37 秒超 = 0: ${allShort} / ${allLong} -> ${allShort === 0 && allLong === 0 ? 'PASS' : 'FAIL'}`);
  lines.push(`- 1 枚目 15 秒以内 (超過件数 = 0): ${allFirst15} -> ${allFirst15 === 0 ? 'PASS' : 'FAIL'}`);
  lines.push(`- 増やす寄りばかり選んでも星 90 超が続かない (5秒以上継続率): ${(maxGrowOver90 * 100).toFixed(1)}% -> ${maxGrowOver90 === 0 ? 'PASS' : 'FAIL'}`);
  lines.push(`- 何もしない人 vs 上手な人の点比 (10倍以上): ${scoreRatio.toFixed(1)}x -> ${scoreRatio >= 10 ? 'PASS' : 'FAIL'}`);
  lines.push(
    `- 普通が穴爆発>=3 かつ (超新星>=1 または 進化>=1) 70% 以上: ${normR ? `${(normR.highlightRate * 100).toFixed(1)}% (穴3回=${(normR.hole3Rate * 100).toFixed(1)}%, 山場=${(normR.climaxRate * 100).toFixed(1)}%)` : '-'} -> ${normR && normR.highlightRate >= 0.7 ? 'PASS' : 'FAIL'}`,
  );

  if (cardImpact) {
    lines.push('');
    lines.push('### カード単体の前後 10 秒の差（normal ボット）');
    lines.push('');
    lines.push('| カード | 標本 | 点(前→後) | 発射数(前→後) | 合体数(前→後) | 破壊数(前→後) | 穴稼働秒(前→後) | 平均星数(前→後) |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|');
    for (const c of cardImpact) {
      lines.push(
        `| ${c.card} | ${c.samples} | ${c.scoreBefore.toLocaleString()} → ${c.scoreAfter.toLocaleString()} | ${c.shotsBefore} → ${c.shotsAfter} | ${c.mergesBefore} → ${c.mergesAfter} | ${c.destroyBefore} → ${c.destroyAfter} | ${c.holeSecBefore}s → ${c.holeSecAfter}s | ${c.bodiesBefore} → ${c.bodiesAfter} |`,
      );
    }
  }

  return lines.join('\n');
}

function runWorkerTask(payload) {
  return new Promise((resolvePromise, rejectPromise) => {
    const w = new Worker(THIS_FILE, { workerData: payload });
    w.on('message', (msg) => resolvePromise(msg));
    w.on('error', rejectPromise);
    w.on('exit', (code) => {
      if (code !== 0) rejectPromise(new Error(`worker exited with ${code}`));
    });
  });
}

async function runPool(tasks, concurrency) {
  const results = new Array(tasks.length);
  let cursor = 0;
  async function next() {
    while (cursor < tasks.length) {
      const idx = cursor++;
      results[idx] = await runWorkerTask(tasks[idx]);
    }
  }
  const runners = [];
  for (let i = 0; i < Math.min(concurrency, tasks.length); i++) runners.push(next());
  await Promise.all(runners);
  return results;
}

if (!isMainThread) {
  const { kind, code, bot, policy, runs, cardRuns } = workerData;
  importSimFromCode(code).then(({ createArcadeSim }) => {
    if (kind === 'combo') {
      const results = [];
      for (let i = 0; i < runs; i++) {
        results.push(runSingleGame(createArcadeSim, bot, policy, 1000 + i));
      }
      parentPort.postMessage(summarizeCombo(bot, policy, results));
    } else if (kind === 'cards') {
      parentPort.postMessage(measurePerCardImpact(createArcadeSim, cardRuns));
    }
  });
} else {
  const opts = parseArgs(process.argv.slice(2));
  const tStart = performance.now();
  const code = await buildArcadeSimCode();

  const bots = ['idle', 'bad', 'normal', 'good', 'spin'];
  const policies = ['grow', 'reduce', 'random'];
  const tasks = [];
  for (const bot of bots) {
    for (const policy of policies) {
      tasks.push({ kind: 'combo', code, bot, policy, runs: opts.runs });
    }
  }
  if (opts.withCards) {
    tasks.push({ kind: 'cards', code, cardRuns: opts.cardRuns });
  }

  let summaries;
  let cardImpact = null;
  if (opts.workers <= 1) {
    const { createArcadeSim } = await importSimFromCode(code);
    summaries = [];
    for (const bot of bots) {
      for (const policy of policies) {
        const results = [];
        for (let i = 0; i < opts.runs; i++) {
          results.push(runSingleGame(createArcadeSim, bot, policy, 1000 + i));
        }
        summaries.push(summarizeCombo(bot, policy, results));
      }
    }
    if (opts.withCards) cardImpact = measurePerCardImpact(createArcadeSim, opts.cardRuns);
  } else {
    const allOut = await runPool(tasks, opts.workers);
    if (opts.withCards) {
      cardImpact = allOut.pop();
    }
    summaries = allOut;
  }

  const md = formatMarkdown(summaries, cardImpact);
  const elapsedSec = ((performance.now() - tStart) / 1000).toFixed(1);

  console.log(md);
  console.log(`\n[完了] runs=${opts.runs} (${summaries.length * opts.runs} 試合), workers=${opts.workers}, 所要 ${elapsedSec} 秒`);

  if (opts.mdOut) writeFileSync(opts.mdOut, md + '\n', 'utf8');
  if (opts.jsonOut) writeFileSync(opts.jsonOut, JSON.stringify({ opts, summaries, cardImpact }, null, 2), 'utf8');
}
