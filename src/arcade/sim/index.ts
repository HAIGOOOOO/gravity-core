// 新しい 3 分の遊び（アーケード）のシミュレーション本体。
// 同じシードと同じ入力ログなら必ず同じ結果になる（Math.random・時計は一切使わない）。

import type {
  ArcadeBody,
  ArcadeEvent,
  ArcadeInput,
  ArcadePhase,
  ArcadeSim,
  ArcadeSnapshot,
  CardId,
  CardLevel,
  CardOffer,
  CreateArcadeSim,
  EvolutionId,
  HoleView,
  Tier,
} from '../types';
import { ARCADE_SECONDS, ARCADE_TICK_HZ } from '../types';
import { buildCardOffers, hasAnyAvailableCard } from './cards';
import {
  applyCoreGravityAll,
  applyRadialShock,
  applySameTierPull,
  finalizeVelocities,
  findMergePairs,
  solvePositions,
  SpatialGrid,
  type SimBody,
} from './physics';
import { createRng, type Rng } from './rng';
import {
  ARCADE_TOTAL_TICKS,
  AUTO_SOFT_BODY_CAP,
  CARD_ASSIST_END_SECONDS,
  CARD_ASSIST_START_SECONDS,
  CARD_CHOOSE_SECONDS,
  CARD_END_BLOCK_SECONDS,
  CARD_GAUGE_EXTRA_STEP,
  CARD_GAUGE_NEEDS,
  CARD_MIN_INTERVAL_BASE,
  CARD_MIN_INTERVAL_CAP,
  CARD_MIN_INTERVAL_PER_PICK,
  CARD_READY_FORCE_GRACE_SECONDS,
  CHAIN_GRACE_SECONDS,
  CHAIN_MULT_MAX,
  CHAIN_STEP,
  CHAIN_WINDOW_SECONDS,
  COMET_CHAIN_RADIUS,
  COMET_INTERVAL_MAX,
  COMET_INTERVAL_MIN,
  COMET_MAX_GROUP,
  COMET_RADIUS,
  COMET_SHOCK_IMPULSE,
  COMET_SHOCK_RADIUS,
  CORE_RADIUS,
  CROWD_HEAT_RISE_PER_SECOND,
  CROWD_HEAT_THRESHOLD,
  DESTROY_SCORE,
  DEVOUR_EATING_SECONDS,
  DEVOUR_HOLE_INTERVAL,
  DEVOUR_RAIN_INTERVAL,
  DROP_SPEED,
  DT,
  FINALE_EAT_MIN_STEP,
  FINALE_EAT_SCORE,
  FINALE_EAT_WINDOW_SECONDS,
  FINALE_SECONDS,
  FINALE_TAIL_SECONDS,
  FIRST_CARD_ASSIST_END_SECONDS,
  FIRST_CARD_ASSIST_START_SECONDS,
  FORTRESS_MISSILE_COUNT,
  FORTRESS_MISSILE_INTERVAL,
  FORTRESS_TURRET_COUNT,
  FORTRESS_TURRET_INTERVAL,
  GATLING_FIRE_RATE,
  GATLING_HOMING_ACCEL,
  GATLING_HOMING_RANGE,
  GAUGE_AUTO_MERGE,
  GAUGE_HAND_CHAIN_CAP,
  GAUGE_HAND_MERGE,
  GAUGE_MAJOR_EVENT,
  GROW_SECONDS,
  HARD_BODY_CAP,
  HEAT_CHAIN_COOL,
  HEAT_COOL_BASE,
  HEAT_MAX,
  HEAT_RAMP_START_SECONDS,
  HEAT_RISE_BASE,
  HEAT_RISE_EXTRA_CAP,
  HEAT_RISE_PER_EXTRA_BODY,
  HEAT_TIME_PRESSURE_MAX,
  HOLE_BASE_PULL_RADIUS,
  HOLE_BASE_RADIUS,
  HOLE_BURST_COOL_HEAT,
  HOLE_BURST_MULT_MAX,
  HOLE_BURST_MULT_PER_EAT,
  HOLE_CAP_MAX_TIER,
  HOLE_COLLAPSING_SECONDS,
  HOLE_EAT_GROWTH,
  HOLE_EAT_SCORE,
  HOLE_EATING_SECONDS,
  HOLE_FIRST_TIME,
  HOLE_FRENZY_ADD,
  HOLE_FRENZY_DECAY,
  HOLE_INTERVAL,
  HOLE_MASH_GROWTH,
  HOLE_MAX_SCALE,
  HOLE_OPENING_SECONDS,
  HOLE_PICK_DELAY,
  HOLE_POST_GRACE_SECONDS,
  HOLE_PULL_ACCEL,
  HOLE_RANGE_MULT,
  HOLE_SIMULTANEOUS_COUNT,
  HOLE_START_MAX_TIER,
  HOLE_SWIRL_ACCEL,
  LASER_COUNT,
  LASER_DESTROY_BONUS,
  LASER_INNER_RADIUS,
  LASER_OUTER_RADIUS,
  LASER_PERIOD,
  LASER_WIDTH,
  LAST_TEN_SECONDS,
  LAUNCH_RADIUS,
  LAUNCH_SYMMETRY_NUDGE,
  LIMIT_GRACE_SECONDS,
  LIMIT_RADIUS,
  MAGNET_ACCEL,
  MAGNET_LINK_CAP,
  MAGNET_RANGE,
  MISSILE_COUNT,
  MISSILE_DESTROY_BONUS,
  MISSILE_HIT_RADIUS,
  MISSILE_INTERVAL,
  MISSILE_LV3_BLAST_RADIUS,
  MISSILE_MAX_LIFE,
  MISSILE_PICK_DELAY,
  MISSILE_SPEED,
  MISSILE_TURN_RATE,
  MULTI_SHOT_COUNT,
  MULTI_SPREAD_RAD,
  OPENING_QUEUE,
  OVERDRIVE_CLEAR_RADIUS_RATIO,
  OVERDRIVE_GRACE_SECONDS,
  OVERDRIVE_RESET_HEAT,
  OVERDRIVE_SCORE_PENALTY_RATIO,
  OVERDRIVE_TARGET_MAX_BODIES,
  QUEUE_TABLE,
  RAIN_COUNT,
  RAIN_INTERVAL,
  RAIN_PICK_DELAY,
  RAIN_STAGGER_SECONDS,
  RAPID_FIRE_RATE,
  REDUCE_MAX_TIER,
  SLAM_ACTIVATE_BONUS,
  SLAM_ACTIVE_SECONDS,
  SLAM_CHARGE_AUTO,
  SLAM_CHARGE_HAND_BASE,
  SLAM_COOL_PER_SECOND,
  SLAM_GRAVITY_MULT,
  SLAM_HEAT_DROP,
  SLAM_MAX_CHARGE,
  SLAM_PULL_ACCEL,
  SLAM_PULL_RANGE,
  SLAM_SCORE_MULT,
  STARFAN_BEAM_HALF_WIDTH,
  STARFAN_COOLDOWN,
  STARFAN_INNER_RADIUS,
  START_LAYOUT,
  SUPERNOVA_CLEAR_MAX_TIER,
  SUPERNOVA_CLEAR_RADIUS,
  SUPERNOVA_GAUGE_GAIN,
  SUPERNOVA_HEAT_DROP,
  SUPERNOVA_SHOCK_IMPULSE,
  SUPERNOVA_SHOCK_RADIUS,
  SUPERNOVA_SLAM_CHARGE,
  TIER7_ASSIST_COOLDOWN,
  TIER7_ASSIST_LATE_SECONDS,
  TIER_BASE_SCORE,
  TIER_RADIUS,
  TURRET_COUNT,
  TURRET_INTERVAL,
  TURRET_ORBIT_SPEED,
  TURRET_RADIUS,
} from './tuning';

interface ActiveChain {
  maxChain: number;
  totalPoints: number;
  lastX: number;
  lastY: number;
  untilTick: number;
}

interface SimHole {
  id: number;
  x: number;
  y: number;
  baseRadius: number;
  basePullRadius: number;
  scale: number;
  stage: 'opening' | 'eating' | 'collapsing';
  leftSeconds: number;
  eaten: number;
  bank: number;
  frenzy: number;
  maxTier: Tier;
  mashes: number;
  devour: boolean;
  devourRainCooldown: number;
}

interface SimTurret {
  angle: number;
  aim: number;
  cooldown: number;
  interval: number;
}

interface SimMissile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetId: number | null;
  life: number;
  blast: boolean;
  by: 'missile' | 'fortress';
}

interface PendingShock {
  cx: number;
  cy: number;
  radius: number;
  impulse: number;
}

interface PendingRainDrop {
  delay: number;
  tier: Tier;
  angle: number;
}

const CHAIN_WINDOW_TICKS = Math.round(CHAIN_WINDOW_SECONDS * ARCADE_TICK_HZ);
const CHAIN_GRACE_TICKS = Math.round(CHAIN_GRACE_SECONDS * ARCADE_TICK_HZ);
const LIMIT_GRACE_TICKS = Math.round(LIMIT_GRACE_SECONDS * ARCADE_TICK_HZ);
const HOLE_POST_GRACE_TICKS = Math.round(HOLE_POST_GRACE_SECONDS * ARCADE_TICK_HZ);
const OVERDRIVE_GRACE_TICKS = Math.round(OVERDRIVE_GRACE_SECONDS * ARCADE_TICK_HZ);
const TWO_PI = Math.PI * 2;

function chainMultiplier(chain: number): number {
  return Math.min(CHAIN_MULT_MAX, 1 + CHAIN_STEP * Math.max(0, chain - 1));
}

function needForPick(picked: number): number {
  if (picked < CARD_GAUGE_NEEDS.length) return CARD_GAUGE_NEEDS[picked]!;
  const last = CARD_GAUGE_NEEDS[CARD_GAUGE_NEEDS.length - 1]!;
  return last + (picked - CARD_GAUGE_NEEDS.length + 1) * CARD_GAUGE_EXTRA_STEP;
}

function drawTier(bestTier: number, rng: Rng): Tier {
  let weights = QUEUE_TABLE[0]!.weights;
  for (let i = 0; i < QUEUE_TABLE.length; i++) {
    const row = QUEUE_TABLE[i]!;
    if (bestTier >= row.minBest) weights = row.weights;
  }
  let x = rng();
  for (let tier = 0; tier < weights.length; tier++) {
    x -= weights[tier]!;
    if (x < 0) return tier as Tier;
  }
  return 0;
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = (b - a) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  if (d < -Math.PI) d += TWO_PI;
  return d;
}

/** 決定的なアーケードシミュレーションを作る */
export const createArcadeSim: CreateArcadeSim = (seed: number): ArcadeSim => {
  const rng = createRng(seed);
  const grid = new SpatialGrid();

  let tick = 0;
  let playTicks = 0;
  let phase: ArcadePhase = 'playing';
  let nextEntityId = 1;
  let nextChainGroupId = 1;

  let score = 0;
  let heat = 0;
  let bestTier: Tier = 3;
  let overLimit = false;
  let overdriveGraceUntilTick = 0;
  let lastTenEmitted = false;

  // 手の発射とキュー
  let aimAngle: number | null = null;
  let pendingPressAngle: number | null = null;
  let handCooldown = 0;
  let openingIndex = 2; // 最初の 2 個は next に載せ済み、3 投目（index 2）を次に入れる
  const nextQueue: [Tier, Tier] = [OPENING_QUEUE[0]!, OPENING_QUEUE[1]!];
  const nextCometFlags: [boolean, boolean] = [false, false];
  let cometTimer = COMET_INTERVAL_MIN + rng() * (COMET_INTERVAL_MAX - COMET_INTERVAL_MIN);
  let tier7AssistCooldown = 0;

  // カードとゲージ
  const levels: Record<CardId, CardLevel> = {
    rapid: 0,
    turret: 0,
    multi: 0,
    rain: 0,
    laser: 0,
    missile: 0,
    magnet: 0,
    hole: 0,
  };
  const evolutions: EvolutionId[] = [];
  let offers: CardOffer[] | null = null;
  let chooseLeftSeconds: number | null = null;

  let gaugeValue = 0;
  let gaugeNeed = needForPick(0);
  let gaugePicked = 0;
  let gaugeReady = false;
  let gaugeAssist = false;
  let lastOfferPlayTime = 0;
  let readyWaitElapsed = 0;

  // 大技
  let slamCharge = 0;
  let slamActiveLeft = 0;

  // 盤面と武器の状態
  const bodies: SimBody[] = [];
  const activeChains = new Map<number, ActiveChain>();
  const turrets: SimTurret[] = [];
  let laserBaseAngle = 0;
  let starfanCooldown = 0;
  let missileTimer = 0;
  const missiles: SimMissile[] = [];
  let rainTimer = 0;
  const pendingRainDrops: PendingRainDrop[] = [];
  let magnetLinks: { a: number; b: number }[] = [];

  // ブラックホール
  const holes: SimHole[] = [];
  let nextHoleTimer = HOLE_FIRST_TIME;

  // 締め（finale）
  let finaleElapsed = 0;
  let finaleEatCooldown = 0;
  let finaleEatInterval = 0.08;
  let finaleEatCount = 0;

  // 統計・入力ログ・イベント
  const stats = {
    shots: 0,
    autoShots: 0,
    merges: 0,
    destroyed: 0,
    maxChain: 0,
    supernovas: 0,
    slams: 0,
    holeBest: 0,
    overdrives: 0,
  };
  const inputLog: { tick: number; input: ArcadeInput }[] = [];
  let pendingEvents: ArcadeEvent[] = [];
  let snapshotCache: ArcadeSnapshot | null = null;

  function emit(event: Omit<ArcadeEvent, 'tick'>): void {
    pendingEvents.push({ tick, ...event });
  }

  function hasEvolution(id: EvolutionId): boolean {
    return evolutions.includes(id);
  }

  function playTimeSeconds(): number {
    return playTicks * DT;
  }

  function timeLeftSeconds(): number {
    return Math.max(0, ARCADE_SECONDS - playTicks * DT);
  }

  function addBody(
    tier: Tier,
    x: number,
    y: number,
    vx: number,
    vy: number,
    from: 'hand' | 'auto' | 'merge' | 'start',
    opts?: { comet?: boolean; landed?: boolean; homing?: boolean; handOrigin?: boolean },
  ): SimBody {
    const isComet = opts?.comet ?? false;
    const radius = isComet ? COMET_RADIUS : TIER_RADIUS[tier]!;
    const body: SimBody = {
      id: nextEntityId++,
      tier,
      x,
      y,
      vx,
      vy,
      px: x,
      py: y,
      radius,
      growFrom: radius,
      growLeft: 0,
      bornTick: tick,
      overLimit: false,
      comet: isComet,
      from,
      handOrigin: opts?.handOrigin ?? from === 'hand',
      chain: 0,
      chainUntilTick: 0,
      chainGroupId: 0,
      touching: false,
      landed: opts?.landed ?? false,
      dead: false,
      homing: opts?.homing ?? false,
      holeGraceUntilTick: 0,
    };
    bodies.push(body);
    return body;
  }

  // 初期盤面の構築（最初の 3 投で 3 連鎖になる配置）
  for (const spec of START_LAYOUT) {
    const r = CORE_RADIUS + TIER_RADIUS[spec.tier]! + (spec.radiusOffset ?? 0);
    addBody(spec.tier, Math.cos(spec.angle) * r, Math.sin(spec.angle) * r, 0, 0, 'start', {
      landed: true,
      handOrigin: false,
    });
  }

  function addGauge(amount: number): void {
    if (amount <= 0) return;
    if (!hasAnyAvailableCard(levels, evolutions)) return;
    if (timeLeftSeconds() <= CARD_END_BLOCK_SECONDS) return;
    gaugeValue = Math.min(gaugeNeed, gaugeValue + amount);
  }

  function addSlamCharge(amount: number): void {
    if (amount <= 0 || slamActiveLeft > 0) return;
    const wasReady = slamCharge >= SLAM_MAX_CHARGE;
    slamCharge = Math.min(SLAM_MAX_CHARGE, slamCharge + amount);
    if (!wasReady && slamCharge >= SLAM_MAX_CHARGE) {
      emit({ kind: 'slamReady', weight: 2, x: 0, y: 0 });
    }
  }

  function refillNextSlot(): void {
    let tier: Tier;
    if (openingIndex < OPENING_QUEUE.length) {
      tier = OPENING_QUEUE[openingIndex++]!;
    } else {
      // 超新星の助け: 盤面に Tier7 以上がある時、たまに Tier7 を配る
      const assisted = checkTier7Assist();
      tier = assisted !== null ? assisted : drawTier(bestTier, rng);
    }
    nextQueue[0] = nextQueue[1];
    nextCometFlags[0] = nextCometFlags[1];
    nextQueue[1] = tier;
    nextCometFlags[1] = false;
  }

  function checkTier7Assist(): Tier | null {
    if (tier7AssistCooldown > 0) return null;
    if (playTimeSeconds() < TIER7_ASSIST_LATE_SECONDS) return null;
    let count7 = 0;
    let count8 = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead || b.comet) continue;
      if (b.tier === 8) count8++;
      else if (b.tier === 7) count7++;
    }
    // Tier7 が 2 個以上、または Tier8+Tier7 が揃っている時だけ次の 1 投を Tier7 にして超新星を助ける
    if (count7 >= 2 || (count8 >= 1 && count7 >= 1)) {
      tier7AssistCooldown = TIER7_ASSIST_COOLDOWN;
      return 7;
    }
    return null;
  }

  /** 自動砲台リストを現在のレベル・進化に合わせて作り直す */
  function syncTurrets(immediateCharge: boolean): void {
    const fortress = hasEvolution('fortress');
    const count = fortress ? FORTRESS_TURRET_COUNT : TURRET_COUNT[levels.turret]!;
    const interval = fortress ? FORTRESS_TURRET_INTERVAL : TURRET_INTERVAL[levels.turret]!;
    const oldBase = turrets.length > 0 ? turrets[0]!.angle : -Math.PI / 2;
    turrets.length = 0;
    for (let i = 0; i < count; i++) {
      const angle = oldBase + (TWO_PI * i) / count;
      const stagger = immediateCharge ? 0.18 + (i * interval) / Math.max(1, count * 2) : (i * interval) / count;
      turrets.push({
        angle,
        aim: angle + Math.PI,
        cooldown: stagger,
        interval,
      });
    }
  }

  /** ブラックホールを開く場所を決める（小さい星が密集している場所を優先） */
  function chooseHolePosition(index: number, total: number, firstAngle: number): { x: number; y: number; angle: number } {
    if (index === 0) {
      // 盤面上の星（Tier <= 5）から 12 方向で最も密度が高い方向を選ぶ
      let bestAngle = rng() * TWO_PI;
      let bestScore = -1;
      for (let s = 0; s < 12; s++) {
        const a = (TWO_PI * s) / 12;
        const cx = Math.cos(a) * 185;
        const cy = Math.sin(a) * 185;
        let density = 0;
        for (let i = 0; i < bodies.length; i++) {
          const b = bodies[i]!;
          if (b.dead || b.comet || b.tier > 5) continue;
          const d2 = (b.x - cx) * (b.x - cx) + (b.y - cy) * (b.y - cy);
          if (d2 < 170 * 170) density += b.tier <= 3 ? 2 : 1;
        }
        if (density > bestScore) {
          bestScore = density;
          bestAngle = a;
        }
      }
      const dist = bestScore > 0 ? 185 : 165;
      return { x: Math.cos(bestAngle) * dist, y: Math.sin(bestAngle) * dist, angle: bestAngle };
    }
    const angle = firstAngle + (TWO_PI * index) / total;
    return { x: Math.cos(angle) * 185, y: Math.sin(angle) * 185, angle };
  }

  function spawnBlackHoles(): void {
    const lv = levels.hole;
    const devour = hasEvolution('devour');
    const count = HOLE_SIMULTANEOUS_COUNT[lv]!;
    const rangeMult = HOLE_RANGE_MULT[lv]!;
    const eatSeconds = devour ? DEVOUR_EATING_SECONDS : HOLE_EATING_SECONDS;
    let firstAngle = 0;
    for (let i = 0; i < count; i++) {
      const pos = chooseHolePosition(i, count, firstAngle);
      if (i === 0) firstAngle = pos.angle;
      const hole: SimHole = {
        id: nextEntityId++,
        x: pos.x,
        y: pos.y,
        baseRadius: HOLE_BASE_RADIUS * (lv >= 2 ? 1.15 : 1),
        basePullRadius: HOLE_BASE_PULL_RADIUS * rangeMult,
        scale: 1,
        stage: 'opening',
        leftSeconds: HOLE_OPENING_SECONDS,
        eaten: 0,
        bank: 0,
        frenzy: 0,
        maxTier: HOLE_START_MAX_TIER,
        mashes: 0,
        devour,
        devourRainCooldown: devour ? 0.25 : 0,
      };
      // opening 完了時に eating へ遷移するための保持は stage 分岐で行う
      holes.push(hole);
      emit({ kind: 'holeOpen', weight: 2, x: hole.x, y: hole.y, by: devour ? 'devour' : 'hole' });
      void eatSeconds;
    }
  }

  /** 星の雨を降らせる予約を積む */
  function queueStarRain(count: number): void {
    // 既存の Tier0/1 の星の近くへ集めるように狙う（合体しやすくするため）
    const anchors: number[] = [];
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (!b.dead && !b.comet && b.tier <= 1) {
        anchors.push(Math.atan2(b.y, b.x));
      }
    }
    for (let i = 0; i < count; i++) {
      let angle: number;
      if (anchors.length > 0 && (levels.rain >= 3 || rng() < 0.65)) {
        const base = anchors[Math.floor(rng() * anchors.length)]!;
        angle = base + (rng() - 0.5) * 0.45;
      } else {
        angle = rng() * TWO_PI;
      }
      const tier: Tier = rng() < 0.78 ? 0 : 1;
      pendingRainDrops.push({
        delay: i * RAIN_STAGGER_SECONDS,
        tier,
        angle,
      });
    }
  }

  /** 追尾弾を発射する */
  function fireMissileSalvo(count: number, by: 'missile' | 'fortress'): void {
    const usedTargets = new Set<number>();
    const blast = levels.missile >= 3 || hasEvolution('fortress');
    for (let m = 0; m < count; m++) {
      const target = findMissileTarget(usedTargets);
      if (!target) break;
      usedTargets.add(target.id);
      const a = Math.atan2(target.y, target.x) + (m - (count - 1) * 0.5) * 0.25;
      const sx = Math.cos(a) * (CORE_RADIUS + 10);
      const sy = Math.sin(a) * (CORE_RADIUS + 10);
      missiles.push({
        id: nextEntityId++,
        x: sx,
        y: sy,
        vx: Math.cos(a) * MISSILE_SPEED,
        vy: Math.sin(a) * MISSILE_SPEED,
        targetId: target.id,
        life: MISSILE_MAX_LIFE,
        blast,
        by,
      });
    }
  }

  function findMissileTarget(exclude: ReadonlySet<number>): SimBody | null {
    let best: SimBody | null = null;
    let bestMetric = -1;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead || b.comet || b.tier > REDUCE_MAX_TIER) continue;
      if (exclude.has(b.id)) continue;
      if (!b.landed && tick - b.bornTick < 24) continue;
      const dist = Math.hypot(b.x, b.y) + b.radius;
      if (dist > bestMetric) {
        bestMetric = dist;
        best = b;
      }
    }
    if (best) return best;
    // exclude に被ってでもターゲットがいれば狙う
    if (exclude.size > 0) return findMissileTarget(new Set());
    return null;
  }

  /** 進化「星光の扇」: 発射方向へ光線を走らせて外側の小星を点に変える */
  function fireStarfanBeams(centerAngle: number): void {
    const count = MULTI_SHOT_COUNT[levels.multi]!;
    let hitCount = 0;
    let totalPts = 0;
    let lastX = 0;
    let lastY = 0;
    for (let k = 0; k < count; k++) {
      const offset = (k - (count - 1) / 2) * MULTI_SPREAD_RAD;
      const beamAngle = centerAngle + offset;
      const ux = Math.cos(beamAngle);
      const uy = Math.sin(beamAngle);
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]!;
        if (b.dead || b.comet || b.tier > REDUCE_MAX_TIER) continue;
        if (!b.landed && tick - b.bornTick < 18) continue;
        const proj = b.x * ux + b.y * uy;
        if (proj < STARFAN_INNER_RADIUS || proj > LASER_OUTER_RADIUS) continue;
        const perp = Math.abs(-b.x * uy + b.y * ux);
        if (perp <= b.radius + STARFAN_BEAM_HALF_WIDTH) {
          const pts = destroyBody(b, 'starfan');
          totalPts += pts;
          hitCount++;
          lastX = b.x;
          lastY = b.y;
        }
      }
    }
    if (hitCount > 0) {
      emit({ kind: 'explosion', weight: 2, x: lastX, y: lastY, by: 'starfan', points: totalPts, count: hitCount });
    }
  }

  function destroyBody(b: SimBody, by: CardId | EvolutionId | 'overdrive'): number {
    b.dead = true;
    const basePts = b.tier < DESTROY_SCORE.length ? DESTROY_SCORE[b.tier]! : TIER_BASE_SCORE[b.tier]!;
    const mult =
      by === 'missile' || by === 'fortress'
        ? MISSILE_DESTROY_BONUS
        : by === 'laser' || by === 'starfan'
          ? LASER_DESTROY_BONUS
          : 1;
    const pts = Math.round(basePts * mult);
    score += pts;
    stats.destroyed++;
    emit({ kind: 'destroy', weight: 1, x: b.x, y: b.y, tier: b.tier, points: pts, by });
    return pts;
  }

  /** 手の発射（1 回分。三方弾なら扇状に複数撃つ） */
  function fireHandShot(rawAngle: number): void {
    const tier = nextQueue[0];
    const isComet = nextCometFlags[0];
    refillNextSlot();

    const gatling = hasEvolution('gatling');
    const starfan = hasEvolution('starfan');
    const rate = gatling ? GATLING_FIRE_RATE : RAPID_FIRE_RATE[levels.rapid]!;
    handCooldown = 1 / rate;

    const multiCount = MULTI_SHOT_COUNT[levels.multi]!;
    const centerIdx = Math.floor(multiCount / 2);

    for (let k = 0; k < multiCount; k++) {
      // 星が非常に多い時は中心弾だけ撃ち、脇弾で 90 個超えが張り付くのを防ぐ
      if (bodies.length >= HARD_BODY_CAP) break;
      if (k !== centerIdx && bodies.length >= CROWD_HEAT_THRESHOLD + 12) continue;
      const offset = (k - (multiCount - 1) / 2) * MULTI_SPREAD_RAD;
      const angle = rawAngle + offset + LAUNCH_SYMMETRY_NUDGE;
      const sx = Math.cos(angle) * LAUNCH_RADIUS;
      const sy = Math.sin(angle) * LAUNCH_RADIUS;
      const vx = -Math.cos(angle) * DROP_SPEED;
      const vy = -Math.sin(angle) * DROP_SPEED;
      const shotComet = isComet && k === centerIdx;
      // 三方弾の脇の弾は 1 段下げて超新星の連発を抑えつつ盤面を賑やかにする
      const shotTier: Tier = k === centerIdx ? tier : (Math.max(0, tier - 1) as Tier);
      addBody(shotTier, sx, sy, vx, vy, 'hand', {
        comet: shotComet,
        homing: gatling && !shotComet,
        handOrigin: true,
      });
      stats.shots++;
      emit({ kind: 'shot', weight: 1, x: sx, y: sy, tier: shotTier, auto: false });
    }

    if (starfan && starfanCooldown <= 0) {
      starfanCooldown = STARFAN_COOLDOWN;
      fireStarfanBeams(rawAngle);
    }
  }

  /** 2 体の星を合体させる（超新星・連鎖・ゲージ・大技チャージをすべて処理） */
  function mergePair(
    a: SimBody,
    b: SimBody,
    born: SimBody[],
    shocks: PendingShock[],
    fromTier: Tier,
    opts?: { fromPoints?: readonly { x: number; y: number }[]; extraCount?: number; comet?: boolean },
  ): void {
    a.dead = true;
    b.dead = true;

    const ma = a.radius * a.radius;
    const mb = b.radius * b.radius;
    const total = ma + mb;
    const x = (a.px * ma + b.px * mb) / total;
    const y = (a.py * ma + b.py * mb) / total;
    const impactSpeed = Math.hypot(a.vx - b.vx, a.vy - b.vy);

    const aChainActive = a.handOrigin && a.chain > 0 && tick <= a.chainUntilTick + CHAIN_GRACE_TICKS;
    const bChainActive = b.handOrigin && b.chain > 0 && tick <= b.chainUntilTick + CHAIN_GRACE_TICKS;
    const isFreshHand = a.from === 'hand' || b.from === 'hand';
    const isSlam = slamActiveLeft > 0;
    const isHandMerge = isFreshHand || aChainActive || bChainActive || isSlam;

    let chain = 1;
    let groupId = 0;
    if (isHandMerge) {
      const ca = aChainActive ? a.chain : 0;
      const cb = bChainActive ? b.chain : 0;
      chain = Math.max(ca, cb) + 1;
      // 既存のアクティブ連鎖グループを引き継ぐ
      const ga = aChainActive ? a.chainGroupId : 0;
      const gb = bChainActive ? b.chainGroupId : 0;
      if (ga !== 0 && activeChains.has(ga)) {
        groupId = ga;
        if (gb !== 0 && gb !== ga && activeChains.has(gb)) {
          const other = activeChains.get(gb)!;
          const main = activeChains.get(ga)!;
          main.totalPoints += other.totalPoints;
          main.maxChain = Math.max(main.maxChain, other.maxChain);
          activeChains.delete(gb);
        }
      } else if (gb !== 0 && activeChains.has(gb)) {
        groupId = gb;
      } else {
        groupId = nextChainGroupId++;
        activeChains.set(groupId, {
          maxChain: chain,
          totalPoints: 0,
          lastX: x,
          lastY: y,
          untilTick: tick + CHAIN_WINDOW_TICKS + CHAIN_GRACE_TICKS,
        });
      }
    }

    if (chain > stats.maxChain) stats.maxChain = chain;

    const basePts = TIER_BASE_SCORE[fromTier]!;
    const countBoost = opts?.extraCount ? opts.extraCount : 1;
    const slamBoost = isSlam ? SLAM_SCORE_MULT : 1;
    const gained = Math.round(basePts * countBoost * chainMultiplier(chain) * slamBoost);
    score += gained;

    if (groupId !== 0) {
      const grp = activeChains.get(groupId)!;
      grp.totalPoints += gained;
      grp.maxChain = Math.max(grp.maxChain, chain);
      grp.lastX = x;
      grp.lastY = y;
      grp.untilTick = tick + CHAIN_WINDOW_TICKS + CHAIN_GRACE_TICKS;
    }

    const fromPoints = opts?.fromPoints ?? [
      { x: a.x, y: a.y },
      { x: b.x, y: b.y },
    ];

    // 超新星（Tier 8 + Tier 8）
    if (fromTier === 8) {
      stats.supernovas++;
      heat = Math.max(0, heat - SUPERNOVA_HEAT_DROP);
      shocks.push({ cx: x, cy: y, radius: SUPERNOVA_SHOCK_RADIUS, impulse: SUPERNOVA_SHOCK_IMPULSE });
      // 周囲の小さい星を点に変えて盤面を大きく開ける
      const r2 = SUPERNOVA_CLEAR_RADIUS * SUPERNOVA_CLEAR_RADIUS;
      for (let i = 0; i < bodies.length; i++) {
        const other = bodies[i]!;
        if (other.dead || other.comet || other.tier > SUPERNOVA_CLEAR_MAX_TIER) continue;
        const dx = other.x - x;
        const dy = other.y - y;
        if (dx * dx + dy * dy <= r2) {
          other.dead = true;
          const pts =
            other.tier < DESTROY_SCORE.length ? DESTROY_SCORE[other.tier]! : Math.round(TIER_BASE_SCORE[other.tier]! * 0.5);
          score += pts;
          stats.destroyed++;
          emit({ kind: 'destroy', weight: 1, x: other.x, y: other.y, tier: other.tier, points: pts });
        }
      }
      emit({
        kind: 'supernova',
        weight: 4,
        x,
        y,
        tier: 8,
        points: gained,
        chain,
        fromPoints,
      });
      addGauge(SUPERNOVA_GAUGE_GAIN);
      addSlamCharge(SUPERNOVA_SLAM_CHARGE);
      return;
    }

    stats.merges++;
    if (chain >= 2) {
      heat = Math.max(0, heat - HEAT_CHAIN_COOL * (chain - 1));
    }

    const resultTier = (fromTier + 1) as Tier;
    if (resultTier > bestTier) bestTier = resultTier;

    const startRadius = Math.max(a.radius, b.radius);
    const child: SimBody = {
      id: nextEntityId++,
      tier: resultTier,
      x,
      y,
      vx: (a.vx * ma + b.vx * mb) / total,
      vy: (a.vy * ma + b.vy * mb) / total,
      px: x,
      py: y,
      radius: startRadius,
      growFrom: startRadius,
      growLeft: GROW_SECONDS,
      bornTick: tick,
      overLimit: false,
      comet: false,
      from: 'merge',
      handOrigin: isHandMerge,
      chain: isHandMerge ? chain : 0,
      chainUntilTick: isHandMerge ? tick + CHAIN_WINDOW_TICKS : 0,
      chainGroupId: groupId,
      touching: false,
      landed: true,
      dead: false,
      holeGraceUntilTick: Math.max(a.holeGraceUntilTick, b.holeGraceUntilTick),
    };
    born.push(child);

    emit({
      kind: 'merge',
      weight: chain >= 2 ? 2 : 1,
      x,
      y,
      tier: fromTier,
      resultTier,
      points: gained,
      chain,
      auto: !isHandMerge,
      speed: impactSpeed,
      fromPoints,
    });

    // ゲージと大技チャージ
    if (isHandMerge && !isSlam) {
      const gaugeGain = chain === 1 ? GAUGE_HAND_MERGE : Math.min(GAUGE_HAND_CHAIN_CAP, chain);
      addGauge(gaugeGain);
      addSlamCharge(SLAM_CHARGE_HAND_BASE * Math.min(3, chain));
    } else if (isSlam) {
      // 大技発動中の大量合体でゲージが暴走しないよう自動扱いで控えめに足す
      addGauge(GAUGE_AUTO_MERGE);
    } else {
      addGauge(GAUGE_AUTO_MERGE);
      addSlamCharge(SLAM_CHARGE_AUTO);
    }
  }

  /** 虹の彗星の着弾処理（当たった星と同じ Tier を半径 190 以内で最大 4 個まとめて合体） */
  function resolveCometHit(comet: SimBody, target: SimBody, born: SimBody[], shocks: PendingShock[]): void {
    const r2 = COMET_CHAIN_RADIUS * COMET_CHAIN_RADIUS;
    const candidates: { body: SimBody; d2: number }[] = [{ body: target, d2: 0 }];
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b === comet || b === target || b.dead || b.comet || b.tier !== target.tier) continue;
      const dx = b.px - target.px;
      const dy = b.py - target.py;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2) candidates.push({ body: b, d2 });
    }
    candidates.sort((u, v) => u.d2 - v.d2);
    const matched = candidates.slice(0, COMET_MAX_GROUP).map((c) => c.body);
    const fromPoints = matched.map((m) => ({ x: m.x, y: m.y }));

    // 追加で巻き込んだ星を先に消す（target と comet の合体で 1 個にまとめる）
    for (let i = 1; i < matched.length; i++) {
      matched[i]!.dead = true;
    }

    const resultTier = target.tier === 8 ? 8 : ((target.tier + 1) as Tier);
    const previewPoints = Math.round(TIER_BASE_SCORE[target.tier]! * matched.length);

    emit({
      kind: 'cometHit',
      weight: 2,
      x: target.x,
      y: target.y,
      tier: target.tier,
      resultTier,
      points: previewPoints,
      count: matched.length,
      fromPoints,
    });

    shocks.push({ cx: target.x, cy: target.y, radius: COMET_SHOCK_RADIUS, impulse: COMET_SHOCK_IMPULSE });
    mergePair(comet, target, born, shocks, target.tier, {
      fromPoints,
      extraCount: matched.length,
      comet: true,
    });
  }

  /** ブラックホールの進行（開き→吸い込み→ため→大爆発） */
  function updateHoles(): void {
    const holeInterval = hasEvolution('devour') ? DEVOUR_HOLE_INTERVAL : HOLE_INTERVAL[levels.hole]!;
    if (holes.length === 0) {
      nextHoleTimer -= DT;
      if (nextHoleTimer <= 0 && timeLeftSeconds() > 5) {
        spawnBlackHoles();
        nextHoleTimer = holeInterval;
      }
    }

    for (let hIdx = holes.length - 1; hIdx >= 0; hIdx--) {
      const h = holes[hIdx]!;
      h.frenzy = Math.max(0, h.frenzy - HOLE_FRENZY_DECAY * DT);
      h.leftSeconds -= DT;

      const curRadius = h.baseRadius * h.scale;
      const curPull = h.basePullRadius * h.scale;
      const byTag = h.devour ? 'devour' : 'hole';

      if (h.stage === 'opening') {
        if (h.leftSeconds <= 0) {
          h.stage = 'eating';
          h.leftSeconds = h.devour ? DEVOUR_EATING_SECONDS : HOLE_EATING_SECONDS;
        }
      } else if (h.stage === 'eating') {
        // 暴食の穴: 雨が穴へ直接降ってくる
        if (h.devour) {
          h.devourRainCooldown -= DT;
          if (h.devourRainCooldown <= 0 && bodies.length < HARD_BODY_CAP) {
            h.devourRainCooldown = DEVOUR_RAIN_INTERVAL;
            const ang = Math.atan2(h.y, h.x) + (rng() - 0.5) * 0.7;
            const sx = Math.cos(ang) * LAUNCH_RADIUS;
            const sy = Math.sin(ang) * LAUNCH_RADIUS;
            const dx = h.x - sx;
            const dy = h.y - sy;
            const d = Math.hypot(dx, dy) || 1;
            const speed = 380;
            const t: Tier = rng() < 0.7 ? 0 : 1;
            addBody(t, sx, sy, (dx / d) * speed, (dy / d) * speed, 'auto', { handOrigin: false });
            stats.autoShots++;
            emit({ kind: 'shot', weight: 1, x: sx, y: sy, tier: t, auto: true, by: 'devour' });
          }
        }

        // 周囲の星を吸い寄せ、範囲内に入ったら食べる
        const pull2 = curPull * curPull;
        for (let i = 0; i < bodies.length; i++) {
          const b = bodies[i]!;
          if (b.dead || b.comet) continue;
          const dx = h.x - b.x;
          const dy = h.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= pull2) continue;
          const d = Math.sqrt(d2) || 1e-6;
          // 穴に吸われた星は消滅後もすぐ限界判定で損をしないよう猶予を付ける
          b.holeGraceUntilTick = Math.max(b.holeGraceUntilTick, tick + HOLE_POST_GRACE_TICKS);

          const eatReach = curRadius + b.radius * 0.55;
          if (b.tier <= h.maxTier && d <= eatReach) {
            b.dead = true;
            h.eaten++;
            const eatPts = HOLE_EAT_SCORE[b.tier]!;
            h.bank += eatPts;
            h.scale = Math.min(HOLE_MAX_SCALE, h.scale * HOLE_EAT_GROWTH);
            // 食べるほど吸える上限も少し育つ
            if (h.eaten % 5 === 0 && h.maxTier < HOLE_CAP_MAX_TIER) {
              h.maxTier = (h.maxTier + 1) as Tier;
            }
            emit({
              kind: 'holeEat',
              weight: 1,
              x: b.x,
              y: b.y,
              tier: b.tier,
              points: eatPts,
              count: h.eaten,
              by: byTag,
            });
            continue;
          }

          // 渦巻き吸い寄せ（Tier 上限以下の星を強く引き、大きい星は山が崩れないよう控えめに）
          const tierFactor = b.tier <= h.maxTier ? 1.0 : 0.25;
          const near = 1 - d / curPull;
          const accel = HOLE_PULL_ACCEL * (0.35 + 0.65 * near) * tierFactor;
          const ux = dx / d;
          const uy = dy / d;
          const swirl = HOLE_SWIRL_ACCEL * near * tierFactor;
          b.vx += (ux * accel - uy * swirl) * DT;
          b.vy += (uy * accel + ux * swirl) * DT;
        }

        if (h.leftSeconds <= 0) {
          h.stage = 'collapsing';
          h.leftSeconds = HOLE_COLLAPSING_SECONDS;
          emit({
            kind: 'holeCollapse',
            weight: 2,
            x: h.x,
            y: h.y,
            count: h.eaten,
            points: h.bank,
            by: byTag,
          });
        }
      } else {
        // collapsing（0.3 秒ためて大爆発）
        if (h.leftSeconds <= 0) {
          burstHole(h);
          holes.splice(hIdx, 1);
        }
      }
    }
  }

  function burstHole(h: SimHole): void {
    const mult = Math.min(HOLE_BURST_MULT_MAX, 1 + HOLE_BURST_MULT_PER_EAT * h.eaten);
    const totalPts = Math.round(h.bank * mult);
    score += totalPts;
    if (totalPts > stats.holeBest) stats.holeBest = totalPts;
    if (h.eaten >= 3) {
      heat = Math.max(0, heat - HOLE_BURST_COOL_HEAT);
    }
    addGauge(GAUGE_MAJOR_EVENT);
    addSlamCharge(2);

    // 穴が消えた直後に山が限界を越えて損をしないよう、外側の星を核方向へ優しく落ち着かせる
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead) continue;
      const r = Math.hypot(b.x, b.y);
      if (r > LIMIT_RADIUS * 0.72) {
        b.holeGraceUntilTick = Math.max(b.holeGraceUntilTick, tick + HOLE_POST_GRACE_TICKS);
        b.vx -= (b.x / r) * 140;
        b.vy -= (b.y / r) * 140;
      }
    }

    emit({
      kind: 'holeBurst',
      weight: 3,
      x: h.x,
      y: h.y,
      points: totalPts,
      count: h.eaten,
      by: h.devour ? 'devour' : 'hole',
    });
  }

  /** 自動砲台・星の雨・回転光線・追尾弾・重力磁石の更新 */
  function updateWeapons(): void {
    // 1. 自動砲台（限界超過中・星が多すぎる時は安全弁で止まる）
    const fortress = hasEvolution('fortress');
    const canAutoSpawn = !overLimit && bodies.length < AUTO_SOFT_BODY_CAP;
    for (let i = 0; i < turrets.length; i++) {
      const t = turrets[i]!;
      t.angle = (t.angle + TURRET_ORBIT_SPEED * DT) % TWO_PI;
      const tx = Math.cos(t.angle) * TURRET_RADIUS;
      const ty = Math.sin(t.angle) * TURRET_RADIUS;

      // 盤面の同じ Tier の星の近くを狙う
      let aim = Math.atan2(-ty, -tx);
      let bestD2 = Infinity;
      for (let j = 0; j < bodies.length; j++) {
        const b = bodies[j]!;
        if (b.dead || b.comet || b.tier > 2) continue;
        const d2 = (b.x - tx) * (b.x - tx) + (b.y - ty) * (b.y - ty);
        if (d2 < bestD2) {
          bestD2 = d2;
          aim = Math.atan2(b.y - ty, b.x - tx);
        }
      }
      t.aim = aim;

      if (canAutoSpawn) {
        t.cooldown -= DT;
        if (t.cooldown <= 0) {
          t.cooldown = t.interval;
          // 実際に狙う星の Tier に合わせて合体しやすくする
          let targetTier: Tier = rng() < 0.65 ? 0 : rng() < 0.75 ? 1 : 2;
          let targetAngle = aim;
          let nearest = Infinity;
          for (let j = 0; j < bodies.length; j++) {
            const b = bodies[j]!;
            if (b.dead || b.comet || b.tier > 2) continue;
            const d2 = (b.x - tx) * (b.x - tx) + (b.y - ty) * (b.y - ty);
            if (d2 < nearest) {
              nearest = d2;
              targetTier = b.tier;
              targetAngle = Math.atan2(b.y - ty, b.x - tx);
            }
          }
          t.aim = targetAngle;
          addBody(
            targetTier,
            tx,
            ty,
            Math.cos(targetAngle) * DROP_SPEED,
            Math.sin(targetAngle) * DROP_SPEED,
            'auto',
            { handOrigin: false },
          );
          stats.autoShots++;
          emit({
            kind: 'shot',
            weight: 1,
            x: tx,
            y: ty,
            tier: targetTier,
            auto: true,
            by: fortress ? 'fortress' : 'turret',
          });
        }
      }
    }

    // 2. 星の雨
    if (levels.rain > 0) {
      if (canAutoSpawn) {
        rainTimer -= DT;
        if (rainTimer <= 0) {
          rainTimer = RAIN_INTERVAL[levels.rain]!;
          queueStarRain(RAIN_COUNT[levels.rain]!);
        }
      }
      for (let i = pendingRainDrops.length - 1; i >= 0; i--) {
        const drop = pendingRainDrops[i]!;
        drop.delay -= DT;
        if (drop.delay <= 0) {
          pendingRainDrops.splice(i, 1);
          if (!overLimit && bodies.length < AUTO_SOFT_BODY_CAP) {
            const sx = Math.cos(drop.angle) * LAUNCH_RADIUS;
            const sy = Math.sin(drop.angle) * LAUNCH_RADIUS;
            addBody(
              drop.tier,
              sx,
              sy,
              -Math.cos(drop.angle) * DROP_SPEED,
              -Math.sin(drop.angle) * DROP_SPEED,
              'auto',
              { handOrigin: false },
            );
            stats.autoShots++;
            emit({ kind: 'shot', weight: 1, x: sx, y: sy, tier: drop.tier, auto: true, by: 'rain' });
          }
        }
      }
    }

    // 3. 回転光線（外側の Tier3 以下を点に変える）
    if (levels.laser > 0) {
      const count = LASER_COUNT[levels.laser]!;
      const period = LASER_PERIOD[levels.laser]!;
      const width = LASER_WIDTH[levels.laser]!;
      laserBaseAngle = (laserBaseAngle + (TWO_PI / period) * DT) % TWO_PI;

      const halfW = width * 0.5;
      for (let k = 0; k < count; k++) {
        const a = laserBaseAngle + (TWO_PI * k) / count;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        for (let i = 0; i < bodies.length; i++) {
          const b = bodies[i]!;
          if (b.dead || b.comet || b.tier > REDUCE_MAX_TIER) continue;
          // 撃った直後に空中で消えないよう、着地済みか一定時間経過した星だけ刈り取る
          if (!b.landed && tick - b.bornTick < 26) continue;
          const proj = b.x * ux + b.y * uy;
          if (proj < LASER_INNER_RADIUS - b.radius || proj > LASER_OUTER_RADIUS + b.radius) continue;
          const perp = Math.abs(-b.x * uy + b.y * ux);
          if (perp <= b.radius + halfW) {
            destroyBody(b, 'laser');
          }
        }
      }
    }

    // 4. 追尾弾（＋進化「衛星要塞」の強化追尾弾）
    const hasMissile = levels.missile > 0 || fortress;
    if (hasMissile) {
      missileTimer -= DT;
      if (missileTimer <= 0) {
        if (fortress) {
          missileTimer = FORTRESS_MISSILE_INTERVAL;
          fireMissileSalvo(FORTRESS_MISSILE_COUNT, 'fortress');
        } else {
          missileTimer = MISSILE_INTERVAL[levels.missile]!;
          fireMissileSalvo(MISSILE_COUNT[levels.missile]!, 'missile');
        }
      }
    }

    for (let i = missiles.length - 1; i >= 0; i--) {
      const m = missiles[i]!;
      m.life -= DT;
      if (m.life <= 0) {
        missiles.splice(i, 1);
        continue;
      }
      let target: SimBody | null = null;
      if (m.targetId !== null) {
        for (let j = 0; j < bodies.length; j++) {
          const b = bodies[j]!;
          if (b.id === m.targetId && !b.dead && b.tier <= REDUCE_MAX_TIER) {
            target = b;
            break;
          }
        }
      }
      if (!target) {
        target = findMissileTarget(new Set());
        m.targetId = target ? target.id : null;
      }
      if (target) {
        const desired = Math.atan2(target.y - m.y, target.x - m.x);
        const cur = Math.atan2(m.vy, m.vx);
        const diff = normalizeAngleDiff(cur, desired);
        const maxTurn = MISSILE_TURN_RATE * DT;
        const nextAngle = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
        m.vx = Math.cos(nextAngle) * MISSILE_SPEED;
        m.vy = Math.sin(nextAngle) * MISSILE_SPEED;
      }
      m.x += m.vx * DT;
      m.y += m.vy * DT;

      if (target) {
        const dx = target.x - m.x;
        const dy = target.y - m.y;
        const hitR = target.radius + MISSILE_HIT_RADIUS;
        if (dx * dx + dy * dy <= hitR * hitR) {
          let blastPts = destroyBody(target, m.by);
          let blastCount = 1;
          if (m.blast) {
            const br2 = MISSILE_LV3_BLAST_RADIUS * MISSILE_LV3_BLAST_RADIUS;
            for (let j = 0; j < bodies.length; j++) {
              const other = bodies[j]!;
              if (other.dead || other.comet || other.tier > REDUCE_MAX_TIER) continue;
              const bx = other.x - target.x;
              const by = other.y - target.y;
              if (bx * bx + by * by <= br2) {
                blastPts += destroyBody(other, m.by);
                blastCount++;
              }
            }
            emit({
              kind: 'explosion',
              weight: 2,
              x: target.x,
              y: target.y,
              by: m.by,
              points: blastPts,
              count: blastCount,
            });
          }
          missiles.splice(i, 1);
        }
      }
    }

    // 5. 重力磁石（同じ星を引き寄せて合体させる）
    magnetLinks = [];
    if (levels.magnet > 0) {
      const rawLinks: { a: number; b: number; dist2: number }[] = [];
      applySameTierPull(bodies, MAGNET_RANGE[levels.magnet]!, MAGNET_ACCEL[levels.magnet]!, rawLinks);
      if (rawLinks.length > MAGNET_LINK_CAP) {
        rawLinks.sort((u, v) => u.dist2 - v.dist2);
        rawLinks.length = MAGNET_LINK_CAP;
      }
      magnetLinks = rawLinks.map((l) => ({ a: l.a, b: l.b }));
    }

    // 6. 進化「重力機関砲」の飛行中誘導
    if (hasEvolution('gatling')) {
      const r2 = GATLING_HOMING_RANGE * GATLING_HOMING_RANGE;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]!;
        if (b.dead || !b.homing || b.landed || b.comet) continue;
        let best: SimBody | null = null;
        let bestD2 = r2;
        for (let j = 0; j < bodies.length; j++) {
          const other = bodies[j]!;
          if (other === b || other.dead || other.comet || other.tier !== b.tier) continue;
          const dx = other.x - b.x;
          const dy = other.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = other;
          }
        }
        if (best) {
          const dx = best.x - b.x;
          const dy = best.y - b.y;
          const d = Math.hypot(dx, dy) || 1e-6;
          b.vx += (dx / d) * GATLING_HOMING_ACCEL * DT;
          b.vy += (dy / d) * GATLING_HOMING_ACCEL * DT;
        }
      }
    }
  }

  /** 連鎖の終了判定（期限が切れた 2 連鎖以上を chainEnd として 1 回出す） */
  function flushChains(forceAll: boolean): void {
    for (const [id, grp] of activeChains) {
      if (forceAll || tick > grp.untilTick) {
        if (grp.maxChain >= 2) {
          emit({
            kind: 'chainEnd',
            weight: 2,
            x: grp.lastX,
            y: grp.lastY,
            chain: grp.maxChain,
            points: grp.totalPoints,
          });
        }
        activeChains.delete(id);
      }
    }
  }

  /** カードゲージと間隔ガード（12 秒未満と 37 秒超を 0 にする） */
  function updateCardGauge(mergedThisTick: boolean): void {
    if (!hasAnyAvailableCard(levels, evolutions)) return;
    if (timeLeftSeconds() <= CARD_END_BLOCK_SECONDS) {
      gaugeAssist = false;
      return;
    }

    const nowPlay = playTimeSeconds();
    const elapsed = nowPlay - lastOfferPlayTime;
    const isFirst = gaugePicked === 0;
    const minInterval = isFirst
      ? CARD_MIN_INTERVAL_BASE
      : Math.min(CARD_MIN_INTERVAL_CAP, CARD_MIN_INTERVAL_BASE + gaugePicked * CARD_MIN_INTERVAL_PER_PICK);
    const assistStart = isFirst ? FIRST_CARD_ASSIST_START_SECONDS : CARD_ASSIST_START_SECONDS;
    const assistEnd = isFirst ? FIRST_CARD_ASSIST_END_SECONDS : CARD_ASSIST_END_SECONDS;

    // 25→35 秒（1 枚目は 10→14.5 秒）で残りを自動で満たす
    if (elapsed >= assistStart && gaugeValue < gaugeNeed) {
      gaugeAssist = true;
      const remain = Math.max(DT, assistEnd - elapsed);
      const fill = ((gaugeNeed - gaugeValue) / remain) * DT;
      gaugeValue = Math.min(gaugeNeed, gaugeValue + fill);
    }

    if (gaugeValue >= gaugeNeed) {
      if (!gaugeReady) {
        gaugeReady = true;
        emit({ kind: 'gaugeReady', weight: 2 });
      }
      if (elapsed >= minInterval) {
        readyWaitElapsed += DT;
        const shouldOpen =
          mergedThisTick ||
          gaugeAssist ||
          elapsed >= assistEnd ||
          readyWaitElapsed >= CARD_READY_FORCE_GRACE_SECONDS;
        if (shouldOpen) {
          openCardOffer();
        }
      }
    }
  }

  function openCardOffer(): void {
    const nextOffers = buildCardOffers(levels, evolutions, gaugePicked, bodies.length, rng);
    if (nextOffers.length === 0) return;
    phase = 'choosing';
    offers = nextOffers;
    chooseLeftSeconds = CARD_CHOOSE_SECONDS;
    aimAngle = null;
    pendingPressAngle = null;
    lastOfferPlayTime = playTimeSeconds();
    gaugeValue = 0;
    gaugeReady = false;
    gaugeAssist = false;
    readyWaitElapsed = 0;
    emit({ kind: 'offer', weight: 2 });
  }

  function applyCardPick(index: number): boolean {
    if (phase !== 'choosing' || !offers) return false;
    if (index < 0 || index >= offers.length) return false;
    const picked = offers[index]!;

    if (picked.kind === 'evolve') {
      const evoId = picked.id as EvolutionId;
      if (!evolutions.includes(evoId)) evolutions.push(evoId);
      emit({ kind: 'pick', weight: 2, card: evoId });
      emit({ kind: 'evolve', weight: 3, card: evoId });
      // 取った瞬間に違いが分かるよう即座に起動
      if (evoId === 'fortress') {
        syncTurrets(true);
        missileTimer = Math.min(missileTimer, 0.25);
      } else if (evoId === 'devour') {
        nextHoleTimer = Math.min(nextHoleTimer, 0.6);
        if (holes.length > 0) {
          for (const h of holes) {
            h.devour = true;
            h.devourRainCooldown = 0.2;
          }
        }
      } else if (evoId === 'starfan') {
        starfanCooldown = 0;
      }
    } else {
      const cardId = picked.id as CardId;
      levels[cardId] = Math.min(3, levels[cardId] + 1) as CardLevel;
      emit({ kind: 'pick', weight: 2, card: cardId });
      // 取った直後 10 秒の差をはっきり出すため初回待ちを短くする
      if (cardId === 'turret') {
        syncTurrets(true);
      } else if (cardId === 'rain') {
        rainTimer = Math.min(rainTimer > 0 ? rainTimer : RAIN_PICK_DELAY, RAIN_PICK_DELAY);
      } else if (cardId === 'missile') {
        missileTimer = Math.min(missileTimer > 0 ? missileTimer : MISSILE_PICK_DELAY, MISSILE_PICK_DELAY);
      } else if (cardId === 'hole') {
        if (holes.length === 0) {
          nextHoleTimer = Math.min(nextHoleTimer, HOLE_PICK_DELAY);
        }
      }
    }

    gaugePicked++;
    gaugeNeed = needForPick(gaugePicked);
    offers = null;
    chooseLeftSeconds = null;
    phase = 'playing';
    snapshotCache = null;
    return true;
  }

  /** 熱 100 の暴走（overdrive）: 外側の星を吹き飛ばして点にし、熱 50 へ戻る（点 -10%） */
  function triggerOverdrive(): void {
    const penalty = Math.floor(score * OVERDRIVE_SCORE_PENALTY_RATIO);
    score = Math.max(0, score - penalty);
    const clearThreshold = LIMIT_RADIUS * OVERDRIVE_CLEAR_RADIUS_RATIO;
    let clearedCount = 0;
    let clearedPts = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead) continue;
      if (Math.hypot(b.x, b.y) + b.radius > clearThreshold) {
        b.dead = true;
        const pts =
          b.tier < DESTROY_SCORE.length ? DESTROY_SCORE[b.tier]! : Math.round(TIER_BASE_SCORE[b.tier]! * 0.5);
        score += pts;
        clearedPts += pts;
        clearedCount++;
        stats.destroyed++;
        emit({ kind: 'destroy', weight: 1, x: b.x, y: b.y, tier: b.tier, points: pts, by: 'overdrive' });
      }
    }
    compactBodies();
    // 小星が内側に密集してまだ目標上限を超えている場合は外側から追加で吹き飛ばして爽快にリセットする
    if (bodies.length > OVERDRIVE_TARGET_MAX_BODIES) {
      const ranked = bodies
        .map((b, idx) => ({ idx, dist: b.x * b.x + b.y * b.y, tier: b.tier }))
        .sort((u, v) => (u.tier !== v.tier ? u.tier - v.tier : v.dist - u.dist));
      const excess = bodies.length - OVERDRIVE_TARGET_MAX_BODIES;
      for (let i = 0; i < excess; i++) {
        const b = bodies[ranked[i]!.idx]!;
        b.dead = true;
        const pts =
          b.tier < DESTROY_SCORE.length ? DESTROY_SCORE[b.tier]! : Math.round(TIER_BASE_SCORE[b.tier]! * 0.5);
        score += pts;
        clearedPts += pts;
        clearedCount++;
        stats.destroyed++;
        emit({ kind: 'destroy', weight: 1, x: b.x, y: b.y, tier: b.tier, points: pts, by: 'overdrive' });
      }
      compactBodies();
    }
    heat = OVERDRIVE_RESET_HEAT;
    overdriveGraceUntilTick = tick + OVERDRIVE_GRACE_TICKS;
    stats.overdrives++;
    emit({
      kind: 'overdrive',
      weight: 3,
      x: 0,
      y: 0,
      points: clearedPts,
      count: clearedCount,
      by: 'overdrive',
    });
  }

  function compactBodies(): void {
    let write = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (!b.dead) bodies[write++] = b;
    }
    bodies.length = write;
  }

  /** 0:00 締め（finale）の開始 */
  function startFinale(): void {
    phase = 'finale';
    aimAngle = null;
    pendingPressAngle = null;
    offers = null;
    chooseLeftSeconds = null;
    flushChains(true);
    // 開いているブラックホールは締めの前に全額爆発させて損をさせない
    for (let i = 0; i < holes.length; i++) {
      burstHole(holes[i]!);
    }
    holes.length = 0;
    missiles.length = 0;
    magnetLinks = [];

    finaleElapsed = 0;
    finaleEatCooldown = 0.15;
    finaleEatCount = 0;
    finaleEatInterval =
      bodies.length > 0
        ? Math.max(FINALE_EAT_MIN_STEP, FINALE_EAT_WINDOW_SECONDS / Math.max(1, bodies.length))
        : 0.1;

    emit({ kind: 'finaleStart', weight: 4, x: 0, y: 0 });
  }

  /** 締め（finale）の 1 tick */
  function stepFinale(): void {
    finaleElapsed += DT;

    // 全部の星を核へ強く引き寄せる
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      const r = Math.hypot(b.x, b.y);
      if (r > 1e-3) {
        const pull = 3600;
        b.vx -= (b.x / r) * pull * DT;
        b.vy -= (b.y / r) * pull * DT;
      }
      b.vx *= 0.94;
      b.vy *= 0.94;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.px = b.x;
      b.py = b.y;
    }

    finaleEatCooldown -= DT;
    if (finaleEatCooldown <= 0 && bodies.length > 0) {
      // 核に一番近い星から順に吸い込む
      let bestIdx = 0;
      let bestR2 = Infinity;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]!;
        const r2 = b.x * b.x + b.y * b.y;
        if (r2 < bestR2) {
          bestR2 = r2;
          bestIdx = i;
        }
      }
      const target = bodies[bestIdx]!;
      bodies.splice(bestIdx, 1);
      finaleEatCount++;
      const pts = FINALE_EAT_SCORE[target.tier]!;
      score += pts;
      emit({
        kind: 'finaleEat',
        weight: 1,
        x: target.x,
        y: target.y,
        tier: target.tier,
        points: pts,
        count: finaleEatCount,
      });

      const remainTime = Math.max(0.2, FINALE_SECONDS - FINALE_TAIL_SECONDS - finaleElapsed);
      finaleEatCooldown = Math.min(
        finaleEatInterval,
        bodies.length > 0 ? Math.max(FINALE_EAT_MIN_STEP * 0.5, remainTime / bodies.length) : FINALE_EAT_MIN_STEP,
      );
    }

    // 締め時間の終了（星が残っていれば全部吸い切って終わる）
    if (finaleElapsed >= FINALE_SECONDS) {
      while (bodies.length > 0) {
        const b = bodies.pop()!;
        finaleEatCount++;
        const pts = FINALE_EAT_SCORE[b.tier]!;
        score += pts;
        emit({
          kind: 'finaleEat',
          weight: 1,
          x: b.x,
          y: b.y,
          tier: b.tier,
          points: pts,
          count: finaleEatCount,
        });
      }
      phase = 'over';
      emit({ kind: 'over', weight: 4 });
    }
  }

  function stepPlaying(): void {
    playTicks++;

    if (handCooldown > 0) handCooldown = Math.max(0, handCooldown - DT);
    if (starfanCooldown > 0) starfanCooldown = Math.max(0, starfanCooldown - DT);
    if (tier7AssistCooldown > 0) tier7AssistCooldown = Math.max(0, tier7AssistCooldown - DT);

    // 虹の彗星タイマー（12〜15 秒に 1 回必ず来る）
    cometTimer -= DT;
    if (cometTimer <= 0) {
      if (!nextCometFlags[0] && !nextCometFlags[1]) {
        nextCometFlags[1] = true;
      }
      cometTimer = COMET_INTERVAL_MIN + rng() * (COMET_INTERVAL_MAX - COMET_INTERVAL_MIN);
    }

    // 手の発射（押した瞬間＋押しっぱなし）
    const activeAim = aimAngle ?? pendingPressAngle;
    if (activeAim !== null && handCooldown <= 0) {
      fireHandShot(activeAim);
      pendingPressAngle = null;
    }

    // 1. 武器（砲台・雨・光線・追尾弾・磁石・重力機関砲）とブラックホール
    updateWeapons();
    updateHoles();

    // 2. 生まれたばかりの星の成長と重力・大技の引き寄せ
    const gravityMult = slamActiveLeft > 0 ? SLAM_GRAVITY_MULT : 1;
    const dt = DT;
    const growSec = GROW_SECONDS;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead) continue;
      if (b.growLeft > 0) {
        b.growLeft = Math.max(0, b.growLeft - dt);
        const targetR = b.comet ? COMET_RADIUS : TIER_RADIUS[b.tier]!;
        b.radius = targetR - (targetR - b.growFrom) * (b.growLeft / growSec);
      }
    }
    applyCoreGravityAll(bodies, gravityMult);

    if (slamActiveLeft > 0) {
      applySameTierPull(bodies, SLAM_PULL_RANGE, SLAM_PULL_ACCEL, null);
    }

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead) continue;
      b.px = b.x + b.vx * DT;
      b.py = b.y + b.vy * DT;
      b.touching = false;
    }

    // 3. 合体判定（彗星を優先し、次に通常の同 Tier ペア）
    const born: SimBody[] = [];
    const shocks: PendingShock[] = [];
    let mergedThisTick = false;

    // 虹の彗星
    for (let i = 0; i < bodies.length; i++) {
      const c = bodies[i]!;
      if (c.dead || !c.comet) continue;
      let target: SimBody | null = null;
      for (let j = 0; j < bodies.length; j++) {
        const b = bodies[j]!;
        if (b === c || b.dead || b.comet) continue;
        const reach = c.radius + b.radius + 1.0;
        const dx = b.px - c.px;
        const dy = b.py - c.py;
        if (dx * dx + dy * dy > reach * reach) continue;
        if (!target || b.tier > target.tier) target = b;
      }
      if (target) {
        resolveCometHit(c, target, born, shocks);
        mergedThisTick = true;
      }
    }

    // 通常の同 Tier 合体（Tier バケットで高速探索）
    findMergePairs(bodies, (a, b) => {
      mergePair(a, b, born, shocks, a.tier);
      mergedThisTick = true;
    });

    compactBodies();
    for (let i = 0; i < born.length; i++) {
      bodies.push(born[i]!);
    }

    // 4. 押し戻しソルバと速度確定
    solvePositions(bodies, grid);
    finalizeVelocities(bodies, (b, impactSpeed) => {
      emit({ kind: 'land', weight: 1, x: b.x, y: b.y, tier: b.tier, speed: impactSpeed });
    });

    for (let i = 0; i < shocks.length; i++) {
      const s = shocks[i]!;
      applyRadialShock(bodies, s.cx, s.cy, s.radius, s.impulse);
    }

    // 5. 連鎖終了チェック
    flushChains(false);

    // 6. 限界リング・熱量・暴走（overdrive）
    let overCount = 0;
    const inGlobalGrace = tick < overdriveGraceUntilTick;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      const inGrace = inGlobalGrace || tick - b.bornTick < LIMIT_GRACE_TICKS || tick < b.holeGraceUntilTick;
      b.overLimit = !inGrace && !b.comet && Math.sqrt(b.x * b.x + b.y * b.y) + b.radius > LIMIT_RADIUS;
      if (b.overLimit) overCount++;
    }
    const anyOver = overCount > 0;
    if (anyOver !== overLimit) {
      overLimit = anyOver;
      emit({ kind: anyOver ? 'overLimitStart' : 'overLimitEnd', weight: anyOver ? 2 : 1 });
    }

    const playSec = playTimeSeconds();
    const pressureFrac =
      playSec <= HEAT_RAMP_START_SECONDS
        ? 0
        : Math.min(1, (playSec - HEAT_RAMP_START_SECONDS) / (ARCADE_SECONDS - HEAT_RAMP_START_SECONDS));
    const earlySoftener = playSec < HEAT_RAMP_START_SECONDS ? 0.55 : 1;
    const crowded = bodies.length >= CROWD_HEAT_THRESHOLD;
    const extraOver = Math.min(HEAT_RISE_EXTRA_CAP, Math.max(0, overCount - 1) * HEAT_RISE_PER_EXTRA_BODY);
    let heatRate = anyOver
      ? (HEAT_RISE_BASE + extraOver) * earlySoftener * (1 + HEAT_TIME_PRESSURE_MAX * pressureFrac)
      : -HEAT_COOL_BASE;
    if (crowded) {
      heatRate = Math.max(heatRate, CROWD_HEAT_RISE_PER_SECOND);
    }

    if (slamActiveLeft > 0) {
      heatRate -= SLAM_COOL_PER_SECOND;
      slamActiveLeft = Math.max(0, slamActiveLeft - DT);
    }

    heat = Math.max(0, Math.min(HEAT_MAX, heat + heatRate * DT));
    if (heat >= HEAT_MAX) {
      triggerOverdrive();
    }

    // 7. 残り 10 秒・0:00 締め
    const left = timeLeftSeconds();
    if (!lastTenEmitted && left <= LAST_TEN_SECONDS) {
      lastTenEmitted = true;
      emit({ kind: 'lastTen', weight: 3 });
    }
    if (playTicks >= ARCADE_TOTAL_TICKS) {
      startFinale();
      return;
    }

    // 8. カードゲージと間隔
    updateCardGauge(mergedThisTick);
  }

  function snapshot(): ArcadeSnapshot {
    if (snapshotCache) return snapshotCache;
    const laserCount = LASER_COUNT[levels.laser]!;
    const laserWidth = LASER_WIDTH[levels.laser]!;
    const lasersOut: { angle: number; inner: number; outer: number; width: number }[] = [];
    for (let k = 0; k < laserCount; k++) {
      lasersOut.push({
        angle: (laserBaseAngle + (TWO_PI * k) / laserCount) % TWO_PI,
        inner: LASER_INNER_RADIUS,
        outer: LASER_OUTER_RADIUS,
        width: laserWidth,
      });
    }

    const bodiesOut: ArcadeBody[] = bodies.map((b) => ({
      id: b.id,
      tier: b.tier,
      x: b.x,
      y: b.y,
      vx: b.vx,
      vy: b.vy,
      radius: b.radius,
      bornTick: b.bornTick,
      overLimit: b.overLimit,
      ...(b.comet ? { comet: true } : {}),
      from: b.from,
    }));

    const holesOut: HoleView[] = holes.map((h) => ({
      id: h.id,
      x: h.x,
      y: h.y,
      radius: h.baseRadius * h.scale,
      pullRadius: h.basePullRadius * h.scale,
      stage: h.stage,
      leftSeconds: Math.max(0, h.leftSeconds),
      eaten: h.eaten,
      bank: h.bank,
      frenzy: h.frenzy,
      maxTier: h.maxTier,
    }));

    snapshotCache = {
      tick,
      phase,
      seed,
      timeLeftSeconds: timeLeftSeconds(),
      score,
      heat,
      overLimit,
      bodies: bodiesOut,
      next: [nextQueue[0], nextQueue[1]],
      nextIsComet: nextCometFlags[0],
      aimAngle,
      cooldownLeftSeconds: handCooldown,
      gauge: {
        value: gaugeValue,
        need: gaugeNeed,
        ready: gaugeReady,
        picked: gaugePicked,
        assist: gaugeAssist,
      },
      levels: { ...levels },
      evolutions: [...evolutions],
      offers: offers ? offers.map((o) => ({ ...o })) : null,
      chooseLeftSeconds,
      slam: {
        charge: slamCharge,
        max: SLAM_MAX_CHARGE,
        activeLeftSeconds: slamActiveLeft,
      },
      turrets: turrets.map((t) => ({
        angle: t.angle,
        aim: t.aim,
        chargedRatio: t.interval > 0 ? Math.max(0, Math.min(1, 1 - t.cooldown / t.interval)) : 0,
      })),
      lasers: lasersOut,
      missiles: missiles.map((m) => ({
        id: m.id,
        x: m.x,
        y: m.y,
        vx: m.vx,
        vy: m.vy,
        targetId: m.targetId,
      })),
      magnetLinks: magnetLinks.map((l) => ({ ...l })),
      holes: holesOut,
      stats: { ...stats },
    };
    return snapshotCache;
  }

  function input(cmd: ArcadeInput): boolean {
    if (phase === 'finale' || phase === 'over') return false;

    if (cmd.kind === 'pick') {
      if (phase !== 'choosing' || !offers) return false;
      if (!Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index >= offers.length) return false;
      inputLog.push({ tick, input: cmd });
      return applyCardPick(cmd.index);
    }

    if (phase !== 'playing') return false;

    if (cmd.kind === 'aim') {
      if (cmd.angle !== null && !Number.isFinite(cmd.angle)) return false;
      const wasNull = aimAngle === null;
      aimAngle = cmd.angle;
      if (wasNull && cmd.angle !== null) {
        pendingPressAngle = cmd.angle;
      }
      inputLog.push({ tick, input: cmd });
      snapshotCache = null;
      return true;
    }

    if (cmd.kind === 'tap') {
      // 穴が開いている（opening / eating）間は連打として効く
      let mashed = false;
      for (let i = 0; i < holes.length; i++) {
        const h = holes[i]!;
        if (h.stage === 'collapsing') continue;
        h.mashes++;
        h.scale = Math.min(HOLE_MAX_SCALE, h.scale * HOLE_MASH_GROWTH);
        h.frenzy = Math.min(1, h.frenzy + HOLE_FRENZY_ADD);
        if (h.maxTier < HOLE_CAP_MAX_TIER) {
          h.maxTier = (h.maxTier + 1) as Tier;
        }
        mashed = true;
        emit({
          kind: 'holeMash',
          weight: 1,
          x: h.x,
          y: h.y,
          count: h.mashes,
          by: h.devour ? 'devour' : 'hole',
        });
      }
      if (!mashed) return false;
      inputLog.push({ tick, input: cmd });
      snapshotCache = null;
      return true;
    }

    if (cmd.kind === 'slam') {
      if (slamCharge < SLAM_MAX_CHARGE || slamActiveLeft > 0) return false;
      slamCharge = 0;
      slamActiveLeft = SLAM_ACTIVE_SECONDS;
      heat = Math.max(0, heat - SLAM_HEAT_DROP);
      score += SLAM_ACTIVATE_BONUS;
      stats.slams++;
      addGauge(GAUGE_MAJOR_EVENT);
      emit({
        kind: 'slam',
        weight: 3,
        x: 0,
        y: 0,
        points: SLAM_ACTIVATE_BONUS,
        by: 'slam',
      });
      inputLog.push({ tick, input: cmd });
      snapshotCache = null;
      return true;
    }

    return false;
  }

  function step(): readonly ArcadeEvent[] {
    if (phase === 'over') return [];
    snapshotCache = null;
    tick++;

    if (phase === 'choosing') {
      if (chooseLeftSeconds !== null) {
        chooseLeftSeconds = Math.max(0, chooseLeftSeconds - DT);
        if (chooseLeftSeconds <= 0 && offers && offers.length > 0) {
          // 6 秒で真ん中に自動決定（3 枚なら index 1、4 枚でも中央寄り index 1）
          const mid = offers.length >= 2 ? 1 : 0;
          applyCardPick(mid);
        }
      }
    } else if (phase === 'playing') {
      stepPlaying();
    } else if (phase === 'finale') {
      stepFinale();
    }

    const out = pendingEvents;
    pendingEvents = [];
    return out;
  }

  function log(): readonly Readonly<{ tick: number; input: ArcadeInput }>[] {
    return inputLog;
  }

  return { snapshot, input, step, log };
};
