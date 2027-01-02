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
  createBody,
  finalizeVelocities,
  findMergePairs,
  solvePositions,
  SpatialGrid,
  type Obstacle,
  type SimBody,
} from './physics';
import { buildSchedule, curveAt, fillRadius, pickWeighted, type SwarmPattern } from './director';
import { createRng, type Rng } from './rng';
import {
  AIM_COMBO_MAX,
  AIM_COMBO_MISS,
  AIM_COMBO_SECONDS,
  AIM_RETARGET_RAD,
  ARCADE_TOTAL_TICKS,
  AUTO_MERGE_SCORE_RATIO,
  AUTO_SOFT_BODY_CAP,
  BLAST_DELAY,
  BLAST_DEPTH,
  BLAST_DEPTH_EVOLVED,
  BLAST_GAP,
  BLAST_SHOW_COUNT,
  BOSS_ATTRACT_ACCEL,
  BOSS_ATTRACT_RANGE,
  BOSS_BANK_PER_DAMAGE,
  BOSS_BREAKING_SECONDS,
  BOSS_BREAK_COOL,
  BOSS_BREAK_MAX_TIER,
  BOSS_BREAK_RADIUS,
  BOSS_BREAK_SCORE,
  BOSS_BREAK_SLAM,
  BOSS_DMG_AUTO,
  BOSS_DMG_FALL,
  BOSS_DMG_HAND,
  BOSS_DMG_HAND_PER_TIER,
  BOSS_DMG_HOLE_PER_SECOND,
  BOSS_DMG_LASER_PER_SECOND,
  BOSS_DMG_MERGE,
  BOSS_DMG_MISSILE,
  BOSS_DMG_SLAM_RATIO,
  BOSS_DMG_STARFAN,
  BOSS_DMG_TAP,
  BOSS_END_DISTANCE,
  BOSS_ENTER_DISTANCE,
  BOSS_ENTER_SECONDS,
  BOSS_ESCAPE_HEAT,
  BOSS_HIT_EVERY_TICKS,
  BOSS_HP,
  BOSS_HP_PER_EVOLUTION,
  BOSS_HP_PER_LEVEL,
  BOSS_RADIUS,
  BOSS_START_DISTANCE,
  BOSS_STAY_SECONDS,
  BOSS_WARN_SECONDS,
  CARD_ASSIST_END_SECONDS,
  CARD_ASSIST_START_SECONDS,
  CARD_CHOOSE_SECONDS,
  CARD_CROWD_REDUCE_THRESHOLD,
  CARD_END_BLOCK_SECONDS,
  CARD_GAUGE_EXTRA_STEP,
  CARD_GAUGE_NEEDS,
  CARD_MIN_INTERVAL_BASE,
  CARD_MIN_INTERVAL_CAP,
  CARD_MIN_INTERVAL_PER_PICK,
  CARD_READY_FORCE_GRACE_SECONDS,
  CHAIN_GRACE_SECONDS,
  CHAIN_MULT,
  CHAIN_MULT_MAX,
  CHAIN_SHOW_FROM,
  CHAIN_SHOW_GAP,
  CHAIN_WINDOW_SECONDS,
  COMET_CHAIN_RADIUS,
  COMET_INTERVAL_MAX,
  COMET_INTERVAL_MIN,
  COMET_MAX_GROUP,
  COMET_MAX_TIER,
  COMET_RADIUS,
  COMET_SHOCK_IMPULSE,
  COMET_SHOCK_RADIUS,
  CORE_RADIUS,
  CROWD_HEAT_CAP,
  CROWD_HEAT_CURVE,
  CROWD_HEAT_PER_BODY,
  DESTROY_SCORE,
  DEVOUR_BURST_MULT_MAX,
  DEVOUR_EATING_SECONDS,
  DEVOUR_HOLE_INTERVAL,
  DEVOUR_RAIN_INTERVAL,
  DRIZZLE_DEFICIT,
  DRIZZLE_FILL_MAX,
  DRIZZLE_INTERVAL,
  DRIZZLE_MAX_BOOST,
  DRIZZLE_WEIGHTS,
  DROP_SPEED,
  DT,
  EVOLVED_DESTROY_BONUS,
  EVOLVE_COLLAPSE_SECONDS,
  FALL_VARIETY,
  FALL_VARIETY_RADIUS,
  FINALE_EAT_MIN_STEP,
  FINALE_EAT_SCORE,
  FINALE_EAT_WINDOW_SECONDS,
  FINALE_PER_FEAT,
  FINALE_SCALE,
  FINALE_SECONDS,
  FINALE_STREAK_MAX,
  FINALE_STREAK_STEP,
  FINALE_TAIL_SECONDS,
  FINAL_FILL_MAX,
  FINAL_REFILL_PER_SECOND,
  FINAL_SURGE_TIMES,
  FIRST_CARD_ASSIST_END_SECONDS,
  FIRST_CARD_ASSIST_START_SECONDS,
  FLOOR_CURVE,
  FORTRESS_MISSILE_COUNT,
  FORTRESS_MISSILE_INTERVAL,
  FORTRESS_TURRET_COUNT,
  FORTRESS_TURRET_INTERVAL,
  GATLING_FIRE_RATE,
  GATLING_HOMING_ACCEL,
  GATLING_HOMING_RANGE,
  GATLING_SCORE_MULT,
  GAUGE_AUTO_MERGE,
  GAUGE_DESTROY,
  GAUGE_HAND_CHAIN_CAP,
  GAUGE_HAND_MERGE,
  GAUGE_MAJOR_EVENT,
  GAUGE_PACE_RATIO,
  GROW_SECONDS,
  HAND_ASSIST_ACCEL,
  HAND_ASSIST_RANGE,
  HAND_SCORE_BASE,
  HAND_SCORE_MAX,
  HAND_SCORE_STEP,
  HARD_BODY_CAP,
  HEAT_CHAIN_COOL,
  HEAT_COOL_BASE,
  HEAT_MAX,
  HEAT_RAMP_START_SECONDS,
  HEAT_RISE_BASE,
  HEAT_RISE_EXTRA_CAP,
  HEAT_RISE_PER_EXTRA_BODY,
  HEAT_SOFT_RATIO,
  HEAT_SOFT_START,
  HEAT_TIME_PRESSURE_MAX,
  HOLE_BASE_PULL_RADIUS,
  HOLE_BASE_RADIUS,
  HOLE_BURST_COOL_HEAT,
  HOLE_BURST_MULT_MAX,
  HOLE_BURST_MULT_PER_EAT,
  HOLE_CAP_MAX_TIER,
  HOLE_COLLAPSING_SECONDS,
  HOLE_EATING_SECONDS,
  HOLE_EAT_GROWTH,
  HOLE_EAT_SCORE,
  HOLE_END_MARGIN,
  HOLE_FIRST_TIME,
  HOLE_FRENZY_ADD,
  HOLE_FRENZY_DECAY,
  HOLE_INTERVAL,
  HOLE_LEVEL_SCORE,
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
  HOLE_SYNC_DELAY,
  HOLE_SYNC_WINDOW,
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
  MAGNET_SLEEP_RATIO,
  MASH_READY_RATIO,
  MAX_DESTROY_PER_TICK,
  MERCY_HEAT,
  MERCY_HOLE_SPEED,
  MERCY_SLAM_PER_SECOND,
  MERGE_BEAT_SECONDS,
  MISSILE_BLAST_RADIUS,
  MISSILE_COUNT,
  MISSILE_DESTROY_BONUS,
  MISSILE_HIT_RADIUS,
  MISSILE_INTERVAL,
  MISSILE_MAX_LIFE,
  MISSILE_PICK_DELAY,
  MISSILE_SPEED,
  MISSILE_TURN_RATE,
  MULTI_SHOT_COUNT,
  MULTI_SIDE_MAX_TIER,
  MULTI_SPREAD_RAD,
  OPENING_BURST_FALLBACK_SECONDS,
  OPENING_BURST_POINTS,
  OPENING_BURST_UNTIL_SECONDS,
  OPENING_QUEUE,
  OPENING_SHOWER_COUNT,
  OUTER_BOUNDARY,
  OVERDRIVE_CLEAR_RADIUS_RATIO,
  OVERDRIVE_GRACE_SECONDS,
  OVERDRIVE_RELIEF_BODIES,
  OVERDRIVE_RELIEF_MAX,
  OVERDRIVE_RESET_HEAT,
  OVERDRIVE_SCORE_PENALTY_RATIO,
  OVERDRIVE_TARGET_MAX_BODIES,
  PACKING,
  QUEUE_TABLE,
  RAIN_COUNT,
  RAIN_INTERVAL,
  RAIN_PICK_DELAY,
  RAIN_STAGGER_SECONDS,
  RAPID_FIRE_RATE,
  RAPID_HOMING_RANGE,
  REAP_HAND_BASE,
  REAP_HAND_MAX,
  REAP_HAND_STEP,
  REAP_MAX,
  REAP_STEP,
  REAP_WINDOW,
  REDUCE_MAX_TIER,
  SCORE_SCALE_CURVE,
  SIDE_SHOT_BODY_CAP,
  SLAM_ACTIVATE_BONUS,
  SLAM_ACTIVE_SECONDS,
  SLAM_CHARGE_AUTO,
  SLAM_CHARGE_DESTROY,
  SLAM_CHARGE_HAND_BASE,
  SLAM_CHARGE_RATE_CAP,
  SLAM_COOL_PER_SECOND,
  SLAM_CRUSH_AT_SECONDS,
  SLAM_CRUSH_EVERY_TICKS,
  SLAM_CRUSH_MIN_TIER,
  SLAM_CRUSH_MULT,
  SLAM_GRAVITY_MULT,
  SLAM_HEAT_DROP,
  SLAM_MAX_CHARGE,
  SLAM_MERGE_EVERY_TICKS,
  SLAM_MERGE_MAX_TIER,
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
  SWARM_ARC_HALF,
  SWARM_FALL_SECONDS,
  SWARM_FILL_MAX,
  SWARM_MAX_BODIES,
  SWARM_MIN_COUNT,
  SWARM_PER_EVOLUTION,
  SWARM_PER_LEVEL,
  SWARM_REFILL_PER_SECOND,
  SWARM_SETTLE_SECONDS,
  SWARM_SLEEP_MAX,
  SWARM_SLEEP_MIN,
  SWARM_SPEED,
  SWARM_TAP_DEPTH,
  SWARM_TAP_POPS,
  SWARM_TARGET_BODIES,
  SWARM_WAKE_DELAY,
  SWARM_WAKE_RADIUS,
  SWARM_WARN_SECONDS,
  SWARM_WEIGHTS,
  TIER7_ASSIST_COOLDOWN,
  TIER7_ASSIST_LATE_SECONDS,
  TIER_BASE_SCORE,
  TIER_RADIUS,
  TURRET_COUNT,
  TURRET_INTERVAL,
  TURRET_ORBIT_SPEED,
  TURRET_RADIUS,
  WAKE_WAVE_SPEED,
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
  blastRadius: number;
  depth: number;
  by: 'missile' | 'fortress';
  /** ボス星を狙っている */
  atBoss: boolean;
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

/** 大群・最初のはじけの後の星。自動発射の安全弁では止まらない */
interface PendingFall {
  delay: number;
  /** null なら降る瞬間に weights から選ぶ */
  tier: Tier | null;
  weights?: readonly number[];
  angle: number;
  sleepSeconds: number;
}

interface SimSwarm {
  /** 降らせている残り秒と、足し続ける時計・狙いの数 */
  falling: number;
  refill: number;
  target: number;
  index: number;
  stage: 'warning' | 'active';
  left: number;
  pattern: SwarmPattern;
  angle: number;
  spin: number;
  final: boolean;
}

interface SimBoss {
  index: number;
  stage: 'warning' | 'active' | 'breaking';
  x: number;
  y: number;
  angle: number;
  drift: number;
  radius: number;
  hp: number;
  maxHp: number;
  left: number;
  elapsed: number;
  bank: number;
  /** まだ合図を出していない分 */
  pendingPoints: number;
  hitX: number;
  hitY: number;
  hitTick: number;
  hasHit: boolean;
}

/** 誘爆のひとまとまり。終わった時に合計を 1 回だけ出す */
interface BlastGroup {
  count: number;
  points: number;
  x: number;
  y: number;
  by: DoomBy;
  untilTick: number;
}

type DoomBy = NonNullable<SimBody['doomBy']>;

const CHAIN_WINDOW_TICKS = Math.round(CHAIN_WINDOW_SECONDS * ARCADE_TICK_HZ);
const CHAIN_GRACE_TICKS = Math.round(CHAIN_GRACE_SECONDS * ARCADE_TICK_HZ);
const LIMIT_GRACE_TICKS = Math.round(LIMIT_GRACE_SECONDS * ARCADE_TICK_HZ);
const HOLE_POST_GRACE_TICKS = Math.round(HOLE_POST_GRACE_SECONDS * ARCADE_TICK_HZ);
const OVERDRIVE_GRACE_TICKS = Math.round(OVERDRIVE_GRACE_SECONDS * ARCADE_TICK_HZ);
const REAP_WINDOW_TICKS = Math.round(REAP_WINDOW * ARCADE_TICK_HZ);
const BLAST_DELAY_TICKS = Math.round(BLAST_DELAY * ARCADE_TICK_HZ);
const SWARM_WAKE_TICKS = Math.round(SWARM_WAKE_DELAY * ARCADE_TICK_HZ);
/** 大群・小雨の星が現れる半径（外壁のすぐ内側） */
const FALL_RADIUS = OUTER_BOUNDARY - 4;
const AIM_COMBO_TICKS = Math.round(AIM_COMBO_SECONDS * ARCADE_TICK_HZ);
const MERGE_BEAT_TICKS = Math.round(MERGE_BEAT_SECONDS * ARCADE_TICK_HZ);
const TWO_PI = Math.PI * 2;

function chainMultiplier(chain: number): number {
  return Math.min(CHAIN_MULT_MAX, CHAIN_MULT[Math.min(CHAIN_MULT.length, Math.max(1, chain)) - 1]!);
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
  return pickWeighted(weights, rng);
}

/** 壊した時の点（大きい星は合体の半分） */
function destroyScore(tier: Tier): number {
  return tier < DESTROY_SCORE.length ? DESTROY_SCORE[tier]! : Math.round(TIER_BASE_SCORE[tier]! * 0.5);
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
  const seenCards = new Set<CardId>();
  let chooseLeftSeconds: number | null = null;

  let gaugeValue = 0;
  /** たまった分。見せる値（gaugeValue）は、最短の間隔に合わせてここまで伸びる */
  let gaugeStock = 0;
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

  // 流れ: 大群・ボス星・小雨
  const schedule = buildSchedule(seed);
  let nextSwarm = 0;
  let swarm: SimSwarm | null = null;
  const pendingFalls: PendingFall[] = [];
  let nextSurge = 0;
  let drizzleTimer = 0;
  let nextBoss = 0;
  let boss: SimBoss | null = null;
  let scoreScale = 1;
  let openingBurstDone = false;
  let lastChainShowTick = -999;
  let lastChainShowPoints = 0;
  /** 狙って当て続けている数 */
  let aimCombo = 0;
  let aimComboUntilTick = 0;

  // 誘爆と「続けて壊す」
  const blastGroups = new Map<number, BlastGroup>();
  let nextBlastGroupId = 1;
  let reapCount = 0;
  let reapUntilTick = 0;

  // 大技のたまりの上限（毎秒）のための持ち分
  let slamBudget = 2;
  let lastShotTick = -999;
  let lastAim = -Math.PI / 2;
  let lastTargetAngle = 0;
  let landsThisTick = 0;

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
    bosses: 0,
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
    opts?: {
      comet?: boolean;
      landed?: boolean;
      homing?: boolean;
      handOrigin?: boolean;
      volatile?: boolean;
      sleepUntilTick?: number;
      aimed?: boolean;
    },
  ): SimBody {
    const radius = opts?.comet ? COMET_RADIUS : TIER_RADIUS[tier]!;
    const body = createBody({ ...opts, id: nextEntityId++, tier, x, y, vx, vy, radius, bornTick: tick, from });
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
    gaugeStock = Math.min(gaugeNeed, gaugeStock + amount);
  }

  /** 大技をためる。ふだんの合体の分は毎秒の上限つき（capped）、ご褒美の分はそのまま入る */
  function addSlamCharge(amount: number, capped = true): void {
    if (amount <= 0 || slamActiveLeft > 0) return;
    if (capped) {
      amount = Math.min(amount, slamBudget);
      slamBudget -= amount;
    }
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
      holes.push(hole);
      emit({ kind: 'holeOpen', weight: 2, x: hole.x, y: hole.y, by: devour ? 'devour' : 'hole', holeId: hole.id });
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

  /** 追尾弾を発射する。ボス星がいる時は半分がボスへ向かう */
  function fireMissileSalvo(count: number, by: 'missile' | 'fortress'): void {
    const usedTargets = new Set<number>();
    const lv = by === 'fortress' ? 3 : levels.missile;
    const depth = by === 'fortress' ? BLAST_DEPTH_EVOLVED : BLAST_DEPTH[lv]!;
    for (let m = 0; m < count; m++) {
      const atBoss = boss !== null && boss.stage === 'active' && m % 2 === 0;
      const target = atBoss ? null : findMissileTarget(usedTargets);
      if (!target && !atBoss) break;
      if (target) usedTargets.add(target.id);
      const base = target ? Math.atan2(target.y, target.x) : boss!.angle;
      const a = base + (m - (count - 1) * 0.5) * 0.25;
      missiles.push({
        id: nextEntityId++,
        x: Math.cos(a) * (CORE_RADIUS + 10),
        y: Math.sin(a) * (CORE_RADIUS + 10),
        vx: Math.cos(a) * MISSILE_SPEED,
        vy: Math.sin(a) * MISSILE_SPEED,
        targetId: target ? target.id : null,
        life: MISSILE_MAX_LIFE,
        blastRadius: MISSILE_BLAST_RADIUS[lv]!,
        depth,
        by,
        atBoss,
      });
    }
  }

  function findMissileTarget(exclude: ReadonlySet<number>): SimBody | null {
    let best: SimBody | null = null;
    let bestMetric = -1;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead || b.comet || b.doomTick !== undefined || b.tier > REDUCE_MAX_TIER) continue;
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
    const group = nextBlastGroupId++;
    let hitCount = 0;
    for (let k = 0; k < count; k++) {
      const beamAngle = centerAngle + (k - (count - 1) / 2) * MULTI_SPREAD_RAD;
      const ux = Math.cos(beamAngle);
      const uy = Math.sin(beamAngle);
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]!;
        if (b.dead || b.comet || b.doomTick !== undefined || b.tier > REDUCE_MAX_TIER) continue;
        if (!b.landed && tick - b.bornTick < 18) continue;
        const proj = b.x * ux + b.y * uy;
        if (proj < STARFAN_INNER_RADIUS || proj > LASER_OUTER_RADIUS) continue;
        if (Math.abs(-b.x * uy + b.y * ux) > b.radius + STARFAN_BEAM_HALF_WIDTH) continue;
        // 光が外から核へ走る順にはじける
        doom(b, Math.round((LASER_OUTER_RADIUS - proj) / 12), 'starfan', BLAST_DEPTH_EVOLVED, group);
        hitCount++;
      }
      if (boss && boss.stage === 'active') {
        const proj = boss.x * ux + boss.y * uy;
        if (proj > 0 && Math.abs(-boss.x * uy + boss.y * ux) < boss.radius + STARFAN_BEAM_HALF_WIDTH) {
          damageBoss(BOSS_DMG_STARFAN, boss.x - ux * boss.radius, boss.y - uy * boss.radius);
        }
      }
    }
    // 光の向きは (x, y) の向きで分かる
    emit({
      kind: 'explosion',
      weight: 1,
      x: Math.cos(centerAngle) * LASER_OUTER_RADIUS * 0.7,
      y: Math.sin(centerAngle) * LASER_OUTER_RADIUS * 0.7,
      by: 'starfan',
      count: hitCount,
    });
  }

  /** はじける予約を入れる（もう予約がある星・彗星はそのまま） */
  function doom(b: SimBody, delayTicks: number, by: DoomBy, depth: number, group: number): boolean {
    if (b.dead || b.comet || b.doomTick !== undefined) return false;
    b.doomTick = tick + Math.max(0, delayTicks);
    b.doomBy = by;
    b.doomDepth = depth;
    b.doomGroup = group;
    return true;
  }

  /** 予約の時刻が来た星をはじけさせる。1 tick の数を絞り、残りは次の tick へ送る */
  function updateDooms(): void {
    let left = MAX_DESTROY_PER_TICK;
    for (let i = 0; i < bodies.length && left > 0; i++) {
      const b = bodies[i]!;
      if (b.dead || b.doomTick === undefined || b.doomTick > tick) continue;
      left--;
      popBody(b);
    }
    for (const [id, g] of blastGroups) {
      if (tick <= g.untilTick) continue;
      if (g.count >= BLAST_SHOW_COUNT) {
        emit({
          kind: 'explosion',
          weight: 2,
          x: g.x / g.count,
          y: g.y / g.count,
          points: g.points,
          count: g.count,
          ...eventBy(g.by),
        });
      }
      blastGroups.delete(id);
    }
  }

  function eventBy(by: DoomBy): { by?: ArcadeEvent['by'] } {
    return by === 'hand' || by === 'boss' || by === 'supernova' ? {} : { by };
  }

  /** 手で当て続けている間は、武器が刈り取る点も上がる */
  function handBoost(): number {
    return Math.min(REAP_HAND_MAX, REAP_HAND_BASE + REAP_HAND_STEP * liveCombo());
  }

  /** 今続いている「狙って当てた」数（少し休んでも消えない） */
  function liveCombo(): number {
    return tick <= aimComboUntilTick + AIM_COMBO_TICKS ? aimCombo : 0;
  }

  /** 星を点に変える。続けて壊すほど点が上がり、隣の大群の星へ誘爆する */
  function popBody(b: SimBody): void {
    const by = b.doomBy!;
    const depth = b.doomDepth ?? 0;
    b.dead = true;
    reapCount = tick <= reapUntilTick ? reapCount + 1 : 1;
    reapUntilTick = tick + REAP_WINDOW_TICKS;
    const reapMult = Math.min(REAP_MAX, 1 + REAP_STEP * (reapCount - 1));
    const weaponMult =
      by === 'fortress' || by === 'starfan'
        ? EVOLVED_DESTROY_BONUS
        : by === 'missile'
          ? MISSILE_DESTROY_BONUS[levels.missile]!
          : by === 'laser'
            ? LASER_DESTROY_BONUS[levels.laser]!
            : 1;
    const pts = Math.round(destroyScore(b.tier) * weaponMult * reapMult * handBoost() * scoreScale);
    score += pts;
    stats.destroyed++;
    emit({ kind: 'destroy', weight: 1, x: b.x, y: b.y, tier: b.tier, points: pts, ...eventBy(by) });
    if (by === 'missile' || by === 'fortress' || by === 'laser' || by === 'starfan') {
      addGauge(GAUGE_DESTROY);
      addSlamCharge(SLAM_CHARGE_DESTROY);
    }

    const groupId = b.doomGroup ?? 0;
    let group = blastGroups.get(groupId);
    if (!group) {
      group = { count: 0, points: 0, x: 0, y: 0, by, untilTick: 0 };
      blastGroups.set(groupId, group);
    }
    group.count++;
    group.points += pts;
    group.x += b.x;
    group.y += b.y;
    group.untilTick = Math.max(group.untilTick, tick + BLAST_DELAY_TICKS * 3);

    if (depth > 0 && b.volatile) {
      for (let i = 0; i < bodies.length; i++) {
        const o = bodies[i]!;
        if (o.dead || !o.volatile || o.doomTick !== undefined || o.tier > REDUCE_MAX_TIER) continue;
        const reach = b.radius + o.radius + BLAST_GAP;
        const dx = o.x - b.x;
        const dy = o.y - b.y;
        if (dx * dx + dy * dy <= reach * reach) doom(o, BLAST_DELAY_TICKS, by, depth - 1, groupId);
      }
    }
  }

  // ───────── 大群・小雨 ─────────

  function playWeaponLevels(): number {
    let sum = 0;
    for (const id of Object.keys(levels) as CardId[]) sum += levels[id];
    return sum;
  }

  /** その向きの山の高さ（低い所へ降らせて、塔を作らない） */
  function pileHeight(angle: number): number {
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    let h = CORE_RADIUS;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead) continue;
      const proj = b.x * ux + b.y * uy;
      if (proj > 0 && Math.abs(-b.x * uy + b.y * ux) < b.radius + 14) h = Math.max(h, proj + b.radius);
    }
    return h;
  }

  function lowAngle(tries: number): number {
    let best = 0;
    let bestH = Infinity;
    for (let i = 0; i < tries; i++) {
      const a = rng() * TWO_PI;
      const h = pileHeight(a);
      if (h < bestH) {
        bestH = h;
        best = a;
      }
    }
    return best;
  }

  /** 降る所のまわりに少ない星を選ぶ。同じ星が隣り合わないので、大群は消えずに積み上がる */
  function variedTier(weights: readonly number[], angle: number): Tier {
    const h = pileHeight(angle);
    const lx = Math.cos(angle) * h;
    const ly = Math.sin(angle) * h;
    const near = new Array<number>(weights.length).fill(0);
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead || b.comet || b.tier >= near.length) continue;
      const reach = b.radius + FALL_VARIETY_RADIUS;
      if ((b.x - lx) * (b.x - lx) + (b.y - ly) * (b.y - ly) < reach * reach) near[b.tier]!++;
    }
    let total = 0;
    const adjusted = weights.map((w, t) => {
      const v = w / (1 + FALL_VARIETY * near[t]!);
      total += v;
      return v;
    });
    return pickWeighted(adjusted.map((v) => v / total), rng);
  }

  function spawnFall(tier: Tier, angle: number, sleepSeconds: number): void {
    const r = FALL_RADIUS - TIER_RADIUS[tier]!;
    addBody(
      tier,
      Math.cos(angle) * r,
      Math.sin(angle) * r,
      -Math.cos(angle) * SWARM_SPEED,
      -Math.sin(angle) * SWARM_SPEED,
      'auto',
      {
        handOrigin: false,
        volatile: true,
        sleepUntilTick: tick + Math.round(sleepSeconds * MAGNET_SLEEP_RATIO[levels.magnet]! * ARCADE_TICK_HZ),
      },
    );
  }

  /** 大群の星を並べる */
  function queueSwarm(s: SimSwarm, count: number, fallSeconds: number): void {
    // Tier は降る瞬間に、まわりを見て決める（twins だけは同じ星を 2 個ずつ並べる）
    const weights = SWARM_WEIGHTS[s.index]!;
    let pairTier: Tier = 0;
    let pairAngle = 0;
    for (let i = 0; i < count; i++) {
      const frac = i / count;
      let tier: Tier | null = null;
      let angle = rng() * TWO_PI;
      let sleep = SWARM_SLEEP_MIN + rng() * (SWARM_SLEEP_MAX - SWARM_SLEEP_MIN);
      if (s.pattern === 'arc') {
        angle = s.angle + (rng() * 2 - 1) * SWARM_ARC_HALF;
      } else if (s.pattern === 'spiral') {
        angle = s.angle + s.spin * frac * TWO_PI * 1.5 + (i % 2) * Math.PI + (rng() - 0.5) * 0.2;
      } else if (s.pattern === 'twins') {
        if (i % 2 === 0) {
          pairTier = pickWeighted(weights, rng);
          tier = pairTier;
          pairAngle = angle;
        } else {
          tier = pairTier;
          angle = pairAngle + (TIER_RADIUS[tier]! * 2.1) / FALL_RADIUS;
        }
        sleep *= 0.5;
      }
      pendingFalls.push({ delay: frac * fallSeconds, tier, weights, angle, sleepSeconds: sleep });
    }
  }

  /** 盤面を狙いの数まで埋めるのに要る数。武器が育っているほど、後ろの大群ほど多い */
  function swarmCount(index: number): number {
    const target = Math.min(
      SWARM_MAX_BODIES,
      SWARM_TARGET_BODIES[index]! + SWARM_PER_LEVEL * playWeaponLevels() + SWARM_PER_EVOLUTION * evolutions.length,
    );
    const fill = fillRadius(bodies);
    const weights = SWARM_WEIGHTS[index]!;
    let area = 0;
    for (let t = 0; t < weights.length; t++) area += (weights[t]! * TIER_RADIUS[t]! * TIER_RADIUS[t]!) / PACKING;
    const room = Math.round((SWARM_FILL_MAX * SWARM_FILL_MAX - fill * fill) / area);
    return Math.max(SWARM_MIN_COUNT, Math.min(target - bodies.length, room));
  }

  function beginFall(s: SimSwarm, count: number, fallSeconds: number): void {
    s.falling = fallSeconds;
    s.target = bodies.length + count;
    // 長く降らせる時も、初めの分は一斉に来る
    queueSwarm(s, count, Math.min(fallSeconds, SWARM_FALL_SECONDS[s.index]!));
  }

  /** 降っている間に削られた分は、降り続けて補う（上手いほど速く刈り取れ、そのぶん多く降る） */
  function refillSwarm(s: SimSwarm): void {
    if (s.falling <= 0) return;
    s.falling -= DT;
    s.refill -= DT;
    if (s.refill > 0) return;
    const last = s.final && nextSurge === FINAL_SURGE_TIMES.length;
    s.refill = 1 / (last ? FINAL_REFILL_PER_SECOND : SWARM_REFILL_PER_SECOND);
    const fillMax = last ? FINAL_FILL_MAX : SWARM_FILL_MAX;
    if (bodies.length + pendingFalls.length >= s.target || fillRadius(bodies) > fillMax) return;
    const a = s.pattern === 'arc' ? s.angle + (rng() * 2 - 1) * SWARM_ARC_HALF : lowAngle(2);
    spawnFall(
      variedTier(SWARM_WEIGHTS[s.index]!, a),
      a,
      SWARM_SLEEP_MIN + rng() * (SWARM_SLEEP_MAX - SWARM_SLEEP_MIN),
    );
  }

  function updateSwarm(): void {
    const now = playTimeSeconds();
    const plan = schedule.swarms[nextSwarm];
    if (!swarm && plan && now >= plan.at - SWARM_WARN_SECONDS) {
      swarm = {
        index: nextSwarm,
        falling: 0,
        refill: 0,
        target: 0,
        stage: 'warning',
        left: SWARM_WARN_SECONDS,
        pattern: plan.pattern,
        angle: plan.angle,
        spin: plan.spin,
        final: nextSwarm === schedule.swarms.length - 1,
      };
      nextSwarm++;
      emit({
        kind: 'swarmWarn',
        weight: 2,
        x: swarm.pattern === 'arc' ? Math.cos(swarm.angle) * LAUNCH_RADIUS : 0,
        y: swarm.pattern === 'arc' ? Math.sin(swarm.angle) * LAUNCH_RADIUS : 0,
      });
    }
    if (swarm) {
      swarm.left -= DT;
      if (swarm.stage === 'warning' && swarm.left <= 0) {
        swarm.stage = 'active';
        const fall = SWARM_FALL_SECONDS[swarm.index]!;
        swarm.left = swarm.final ? timeLeftSeconds() : fall + SWARM_SETTLE_SECONDS;
        const count = swarmCount(swarm.index);
        beginFall(swarm, count, fall);
        // 降り切ったころに穴が開くと、いちばん気持ちよく吸える
        if (holes.length === 0 && nextHoleTimer < HOLE_SYNC_WINDOW) nextHoleTimer = HOLE_SYNC_DELAY;
        emit({ kind: 'swarmStart', weight: 3, x: 0, y: 0, count });
      } else if (swarm.stage === 'active') {
        if (swarm.final && nextSurge < FINAL_SURGE_TIMES.length && now >= FINAL_SURGE_TIMES[nextSurge]!) {
          nextSurge++;
          // 最後の 1 回は 0:00 まで降り続け、ぎっしりのまま締めに入る
          const last = nextSurge === FINAL_SURGE_TIMES.length;
          beginFall(swarm, swarmCount(swarm.index), last ? timeLeftSeconds() : SWARM_FALL_SECONDS[swarm.index]!);
        }
        refillSwarm(swarm);
        if (swarm.left <= 0) {
          swarm = null;
          emit({ kind: 'swarmEnd', weight: 1 });
        }
      }
    }

    for (let i = 0; i < pendingFalls.length; i++) pendingFalls[i]!.delay -= DT;
    while (pendingFalls.length > 0 && pendingFalls[0]!.delay <= 0) {
      const f = pendingFalls.shift()!;
      if (bodies.length < HARD_BODY_CAP) {
        spawnFall(f.tier ?? variedTier(f.weights!, f.angle), f.angle, f.sleepSeconds);
      }
    }

    // 小雨: 星が少ない時だけ、低い所へ足す
    drizzleTimer -= DT;
    if (drizzleTimer <= 0 && pendingFalls.length === 0) {
      const deficit = curveAt(FLOOR_CURVE, now) - bodies.length;
      drizzleTimer = DRIZZLE_INTERVAL / Math.max(1, Math.min(DRIZZLE_MAX_BOOST, deficit / DRIZZLE_DEFICIT));
      if (deficit > 0 && !overLimit && fillRadius(bodies) < DRIZZLE_FILL_MAX) {
        const a = lowAngle(3);
        spawnFall(variedTier(DRIZZLE_WEIGHTS, a), a, SWARM_SLEEP_MIN + rng() * (SWARM_SLEEP_MAX - SWARM_SLEEP_MIN));
      }
    }
  }

  /** 最初の 3 連鎖で画面が 1 度はじけ、同じ星が 2 個ずつ降ってくる */
  function openingBurst(x: number, y: number, shocks: PendingShock[]): void {
    openingBurstDone = true;
    score += OPENING_BURST_POINTS;
    shocks.push({ cx: x, cy: y, radius: COMET_SHOCK_RADIUS, impulse: COMET_SHOCK_IMPULSE });
    const start = rng() * TWO_PI;
    for (let i = 0; i < OPENING_SHOWER_COUNT; i++) {
      const pair = Math.floor(i / 2);
      const tier = (pair % 3 === 2 ? 1 : 0) as Tier;
      pendingFalls.push({
        delay: 0.1 + i * 0.05,
        tier,
        angle: start + (pair / (OPENING_SHOWER_COUNT / 2)) * TWO_PI + (i % 2) * 0.075,
        sleepSeconds: 0,
      });
    }
    emit({ kind: 'explosion', weight: 3, x, y, points: OPENING_BURST_POINTS, count: OPENING_SHOWER_COUNT });
  }

  // ───────── ボス星 ─────────

  function damageBoss(amount: number, x: number, y: number): void {
    if (!boss || boss.stage !== 'active' || amount <= 0) return;
    const dealt = Math.min(boss.hp, amount);
    boss.hp -= dealt;
    const pts = Math.round(dealt * BOSS_BANK_PER_DAMAGE[boss.index]!);
    boss.bank += pts;
    boss.pendingPoints += pts;
    boss.hasHit = true;
    boss.hitX = x;
    boss.hitY = y;
  }

  function updateBoss(): void {
    const plan = schedule.bosses[nextBoss];
    if (!boss && plan && playTimeSeconds() >= plan.at) {
      const maxHp = Math.round(
        BOSS_HP[nextBoss]! *
          (1 + BOSS_HP_PER_LEVEL * playWeaponLevels() + BOSS_HP_PER_EVOLUTION * evolutions.length),
      );
      boss = {
        index: nextBoss,
        stage: 'warning',
        x: Math.cos(plan.angle) * BOSS_START_DISTANCE,
        y: Math.sin(plan.angle) * BOSS_START_DISTANCE,
        angle: plan.angle,
        drift: plan.drift,
        radius: BOSS_RADIUS[nextBoss]!,
        hp: maxHp,
        maxHp,
        left: BOSS_WARN_SECONDS,
        elapsed: 0,
        bank: 0,
        pendingPoints: 0,
        hitX: 0,
        hitY: 0,
        hitTick: 0,
        hasHit: false,
      };
      nextBoss++;
      emit({ kind: 'bossWarn', weight: 2, x: boss.x, y: boss.y, ratio: 1 });
    }
    if (!boss) return;
    boss.left -= DT;

    if (boss.stage === 'warning') {
      if (boss.left <= 0) {
        boss.stage = 'active';
        boss.left = BOSS_STAY_SECONDS[boss.index]!;
        emit({ kind: 'bossAppear', weight: 3, x: boss.x, y: boss.y, ratio: 1 });
      }
      return;
    }
    if (boss.stage === 'breaking') {
      if (boss.left <= 0) breakBoss(boss);
      return;
    }

    // ゆっくり迫る（出だしだけ速く画面へ入る）
    boss.elapsed += DT;
    boss.angle += boss.drift * 0.05 * DT;
    const stay = BOSS_STAY_SECONDS[boss.index]!;
    let dist: number;
    if (boss.elapsed < BOSS_ENTER_SECONDS) {
      const f = 1 - boss.elapsed / BOSS_ENTER_SECONDS;
      dist = BOSS_ENTER_DISTANCE + (BOSS_START_DISTANCE - BOSS_ENTER_DISTANCE) * f * f;
    } else {
      const f = Math.min(1, (boss.elapsed - BOSS_ENTER_SECONDS) / (stay - BOSS_ENTER_SECONDS));
      dist = BOSS_ENTER_DISTANCE + (BOSS_END_DISTANCE[boss.index]! - BOSS_ENTER_DISTANCE) * f;
    }
    boss.x = Math.cos(boss.angle) * dist;
    boss.y = Math.sin(boss.angle) * dist;

    // 飛んでいる星が当たる（手の星はボスへ少し吸い寄せられる）
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead || b.landed) continue;
      const dx = boss.x - b.x;
      const dy = boss.y - b.y;
      const d = Math.hypot(dx, dy) || 1e-6;
      const gap = d - boss.radius - b.radius;
      if (gap <= 2) {
        b.dead = true;
        const hx = boss.x - (dx / d) * boss.radius;
        const hy = boss.y - (dy / d) * boss.radius;
        if (b.from === 'hand') damageBoss((BOSS_DMG_HAND + BOSS_DMG_HAND_PER_TIER * b.tier) * (b.comet ? 4 : 1), hx, hy);
        else damageBoss(b.volatile ? BOSS_DMG_FALL : BOSS_DMG_AUTO, hx, hy);
      } else if (b.from === 'hand' && gap < BOSS_ATTRACT_RANGE) {
        b.vx += (dx / d) * BOSS_ATTRACT_ACCEL * DT;
        b.vy += (dy / d) * BOSS_ATTRACT_ACCEL * DT;
      }
    }

    // 回転光線・ブラックホール
    if (levels.laser > 0) {
      const count = LASER_COUNT[levels.laser]!;
      const half = LASER_WIDTH[levels.laser]! * 0.5;
      for (let k = 0; k < count; k++) {
        const a = laserBaseAngle + (TWO_PI * k) / count;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        if (boss.x * ux + boss.y * uy > 0 && Math.abs(-boss.x * uy + boss.y * ux) < boss.radius + half) {
          damageBoss(BOSS_DMG_LASER_PER_SECOND * DT, boss.x - ux * boss.radius, boss.y - uy * boss.radius);
        }
      }
    }
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i]!;
      if (h.stage !== 'eating') continue;
      const d = Math.hypot(h.x - boss.x, h.y - boss.y) || 1e-6;
      if (d < h.basePullRadius * h.scale + boss.radius) {
        damageBoss(
          BOSS_DMG_HOLE_PER_SECOND * (1 + 2 * h.frenzy) * DT,
          boss.x + ((h.x - boss.x) / d) * boss.radius,
          boss.y + ((h.y - boss.y) / d) * boss.radius,
        );
      }
    }

    if (boss.hasHit && (tick - boss.hitTick >= BOSS_HIT_EVERY_TICKS || boss.hp <= 0)) {
      emit({
        kind: 'bossHit',
        weight: 1,
        x: boss.hitX,
        y: boss.hitY,
        points: boss.pendingPoints,
        ratio: boss.hp / boss.maxHp,
      });
      boss.hasHit = false;
      boss.hitTick = tick;
      boss.pendingPoints = 0;
    }

    if (boss.hp <= 0) {
      boss.stage = 'breaking';
      boss.left = BOSS_BREAKING_SECONDS;
    } else if (boss.left <= 0) {
      emit({ kind: 'bossEscape', weight: 2, x: boss.x, y: boss.y, ratio: boss.hp / boss.maxHp });
      heat = Math.min(HEAT_MAX - 1, heat + BOSS_ESCAPE_HEAT);
      boss = null;
    }
  }

  /** ボスが割れる: ためた点が全部入り、まわりの星を巻き込んではじける */
  function breakBoss(b: SimBoss): void {
    const own = b.bank + BOSS_BREAK_SCORE[b.index]!;
    score += own;
    stats.bosses++;
    const swept = sweep(b.x, b.y, BOSS_BREAK_RADIUS, BOSS_BREAK_MAX_TIER, 'boss', 900);
    heat = Math.max(0, heat - BOSS_BREAK_COOL);
    addGauge(GAUGE_MAJOR_EVENT);
    addSlamCharge(BOSS_BREAK_SLAM, false);
    emit({ kind: 'bossBreak', weight: 4, x: b.x, y: b.y, points: own + swept.points, count: swept.count, ratio: 0 });
    boss = null;
  }

  /** 円の中の星を、中心から広がる波の順にはじけさせる。戻り値は合計の見込み */
  function sweep(
    cx: number,
    cy: number,
    radius: number,
    maxTier: number,
    by: DoomBy,
    speed: number,
  ): { count: number; points: number } {
    const group = nextBlastGroupId++;
    let count = 0;
    let points = 0;
    for (let i = 0; i < bodies.length; i++) {
      const o = bodies[i]!;
      if (o.tier > maxTier) continue;
      const d = Math.hypot(o.x - cx, o.y - cy);
      if (d > radius) continue;
      if (doom(o, Math.round((d / speed) * ARCADE_TICK_HZ), by, 0, group)) {
        count++;
        points += Math.round(destroyScore(o.tier) * handBoost() * scoreScale);
      }
    }
    // 大きい出来事が自分で合計を出すので、まとめの合計は出さない
    blastGroups.set(group, { count: -9999, points: 0, x: 0, y: 0, by, untilTick: tick + ARCADE_TICK_HZ * 2 });
    return { count, points };
  }

  /** 連打 1 回で、狙っている向きの大群の星がはじける */
  function tapSwarm(): boolean {
    if (!swarm || swarm.stage !== 'active') return false;
    const aim = aimAngle ?? lastAim;
    const group = nextBlastGroupId++;
    let hit = false;
    for (let n = 0; n < SWARM_TAP_POPS; n++) {
      let best: SimBody | null = null;
      let bestMetric = Infinity;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]!;
        if (b.dead || !b.volatile || b.doomTick !== undefined || b.tier > REDUCE_MAX_TIER) continue;
        const metric =
          Math.abs(normalizeAngleDiff(aim, Math.atan2(b.y, b.x))) * 220 - Math.hypot(b.x, b.y);
        if (metric < bestMetric) {
          bestMetric = metric;
          best = b;
        }
      }
      if (!best) break;
      hit = doom(best, 1, 'hand', SWARM_TAP_DEPTH, group) || hit;
    }
    return hit;
  }

  /** 手の発射（1 回分。三方弾なら扇状に複数撃つ） */
  function fireHandShot(rawAngle: number): void {
    lastShotTick = tick;
    lastAim = rawAngle;
    const retargeted =
      pendingPressAngle !== null || Math.abs(normalizeAngleDiff(lastTargetAngle, rawAngle)) >= AIM_RETARGET_RAD;
    if (retargeted) lastTargetAngle = rawAngle;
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
      if (k !== centerIdx && bodies.length >= SIDE_SHOT_BODY_CAP) continue;
      const offset = (k - (multiCount - 1) / 2) * MULTI_SPREAD_RAD;
      const angle = rawAngle + offset + LAUNCH_SYMMETRY_NUDGE;
      const sx = Math.cos(angle) * LAUNCH_RADIUS;
      const sy = Math.sin(angle) * LAUNCH_RADIUS;
      const vx = -Math.cos(angle) * DROP_SPEED;
      const vy = -Math.sin(angle) * DROP_SPEED;
      const shotComet = isComet && k === centerIdx;
      // 三方弾の脇の弾は 1 段下げて超新星の連発を抑えつつ盤面を賑やかにする
      const shotTier: Tier =
        k === centerIdx ? tier : (Math.min(MULTI_SIDE_MAX_TIER, Math.max(0, tier - 1)) as Tier);
      addBody(shotTier, sx, sy, vx, vy, 'hand', {
        comet: shotComet,
        homing: gatling && !shotComet,
        handOrigin: true,
        aimed: k === centerIdx && (retargeted || gatling),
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
    opts?: {
      fromPoints?: readonly { x: number; y: number }[];
      extraCount?: number;
      comet?: boolean;
      /** 生まれる星を a の場所に置く（大技で離れた星どうしを引き合わせる時） */
      atFirst?: boolean;
    },
  ): void {
    a.dead = true;
    b.dead = true;

    const ma = a.radius * a.radius;
    const mb = b.radius * b.radius;
    const total = ma + mb;
    const x = opts?.atFirst ? a.px : (a.px * ma + b.px * mb) / total;
    const y = opts?.atFirst ? a.py : (a.py * ma + b.py * mb) / total;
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
      // 狙って当て続けている間は、前の 1 発の数から続く
      if (isFreshHand && !isSlam) {
        if (a.aimed || b.aimed) {
          if (tick <= aimComboUntilTick) chain = Math.max(chain, Math.min(AIM_COMBO_MAX, aimCombo) + 1);
          aimCombo = chain;
          aimComboUntilTick = tick + AIM_COMBO_TICKS;
        }
      }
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
    const handScore = isSlam
      ? 1
      : isHandMerge
        ? Math.min(HAND_SCORE_MAX, HAND_SCORE_BASE + HAND_SCORE_STEP * liveCombo()) *
          (isFreshHand && hasEvolution('gatling') ? GATLING_SCORE_MULT : 1)
        : AUTO_MERGE_SCORE_RATIO;
    const gained = Math.round(
      basePts * countBoost * chainMultiplier(chain) * slamBoost * handScore * scoreScale,
    );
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
      score -= gained;
      supernova(x, y, gained, chain, shocks, fromPoints);
      return;
    }

    stats.merges++;
    if (chain >= 2) {
      heat = Math.max(0, heat - HEAT_CHAIN_COOL * (chain - 1));
    }

    const resultTier = (fromTier + 1) as Tier;
    if (resultTier > bestTier) bestTier = resultTier;

    const startRadius = Math.max(a.radius, b.radius);
    const child = createBody({
      id: nextEntityId++,
      tier: resultTier,
      x,
      y,
      vx: (a.vx * ma + b.vx * mb) / total,
      vy: (a.vy * ma + b.vy * mb) / total,
      radius: startRadius,
      growLeft: GROW_SECONDS,
      bornTick: tick,
      from: 'merge',
      handOrigin: isHandMerge,
      chain: isHandMerge ? chain : 0,
      chainUntilTick: isHandMerge ? tick + CHAIN_WINDOW_TICKS : 0,
      chainGroupId: groupId,
      landed: true,
      mergeAfterTick: isSlam ? 0 : tick + MERGE_BEAT_TICKS,
      holeGraceUntilTick: Math.max(a.holeGraceUntilTick, b.holeGraceUntilTick),
    });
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
      ...(isSlam
        ? { by: 'slam' as const }
        : (a.homing || b.homing) && hasEvolution('gatling')
          ? { by: 'gatling' as const }
          : !isHandMerge && levels.magnet > 0
            ? { by: 'magnet' as const }
            : {}),
    });

    if (isHandMerge) wakeSwarm(x, y, TIER_RADIUS[resultTier]!, chain, groupId);
    if (boss && boss.stage === 'active') {
      const d = Math.hypot(boss.x - x, boss.y - y) || 1e-6;
      damageBoss(BOSS_DMG_MERGE, boss.x - ((boss.x - x) / d) * boss.radius, boss.y - ((boss.y - y) / d) * boss.radius);
    }
    if (
      !openingBurstDone &&
      isHandMerge &&
      playTimeSeconds() < OPENING_BURST_UNTIL_SECONDS &&
      (chain >= 3 || playTimeSeconds() >= OPENING_BURST_FALLBACK_SECONDS)
    ) {
      openingBurst(x, y, shocks);
    }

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

  /** 合体のまわりで眠っている大群の星が目を覚ます。2 連鎖以上なら連鎖も受け継ぐ（1 発で大群がはじけていく） */
  function wakeSwarm(x: number, y: number, radius: number, chain: number, groupId: number): void {
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead || !b.volatile || !b.sleepUntilTick || b.sleepUntilTick <= tick) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const reach = radius + b.radius + SWARM_WAKE_RADIUS;
      if (dx * dx + dy * dy > reach * reach) continue;
      b.sleepUntilTick = Math.min(b.sleepUntilTick, tick + SWARM_WAKE_TICKS);
      if (chain >= 2 && groupId !== 0) {
        b.handOrigin = true;
        b.chain = chain;
        b.chainGroupId = groupId;
        b.chainUntilTick = tick + CHAIN_WINDOW_TICKS;
      }
    }
  }

  /** 眠っている星を、核から外へ広がる順に全部起こす（同じ瞬間に何十組も合体させない） */
  function wakeAll(): void {
    for (const b of bodies) {
      const at = tick + Math.round((Math.hypot(b.x, b.y) / WAKE_WAVE_SPEED) * ARCADE_TICK_HZ);
      if (b.sleepUntilTick !== undefined && b.sleepUntilTick > at) b.sleepUntilTick = at;
    }
  }

  /** 大技の間、離れた同じ星を小さい方から 1 組ずつ引き合わせる */
  function slamMergeOne(born: SimBody[], shocks: PendingShock[]): void {
    for (let t = 0; t <= SLAM_MERGE_MAX_TIER; t++) {
      let a: SimBody | null = null;
      let b: SimBody | null = null;
      let best = Infinity;
      for (let i = 0; i < bodies.length; i++) {
        const u = bodies[i]!;
        if (u.dead || u.comet || u.tier !== t || u.doomTick !== undefined) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const v = bodies[j]!;
          if (v.dead || v.comet || v.tier !== t || v.doomTick !== undefined) continue;
          const d2 = (u.x - v.x) * (u.x - v.x) + (u.y - v.y) * (u.y - v.y);
          if (d2 < best) {
            best = d2;
            a = u;
            b = v;
          }
        }
      }
      if (!a || !b) continue;
      const aNear = a.px * a.px + a.py * a.py <= b.px * b.px + b.py * b.py;
      mergePair(aNear ? a : b, aNear ? b : a, born, shocks, t as Tier, { atFirst: true });
      return;
    }
  }

  /** 彗星がまとめる星を選ぶ。小さい星に当たればその星、大きい星に当たったら、まわりでいちばん多い小さい星 */
  function cometTarget(comet: SimBody, touched: SimBody, r2: number): SimBody {
    if (touched.tier <= COMET_MAX_TIER) return touched;
    const count = new Array<number>(COMET_MAX_TIER + 1).fill(0);
    const nearest = new Array<SimBody | null>(COMET_MAX_TIER + 1).fill(null);
    const nearestD2 = new Array<number>(COMET_MAX_TIER + 1).fill(Infinity);
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b === comet || b.dead || b.comet || b.doomTick !== undefined || b.tier > COMET_MAX_TIER) continue;
      const d2 = (b.px - comet.px) * (b.px - comet.px) + (b.py - comet.py) * (b.py - comet.py);
      if (d2 > r2) continue;
      count[b.tier]!++;
      if (d2 < nearestD2[b.tier]!) {
        nearestD2[b.tier] = d2;
        nearest[b.tier] = b;
      }
    }
    let best = -1;
    for (let t = 0; t <= COMET_MAX_TIER; t++) {
      if (count[t]! > 0 && (best < 0 || count[t]! >= count[best]!)) best = t;
    }
    return best >= 0 ? nearest[best]! : touched;
  }

  /** 大技の終わり: 大きい星から 1 個ずつ押しつぶして点にする。Tier8 は超新星になる */
  function slamCrushOne(shocks: PendingShock[]): void {
    let big: SimBody | null = null;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b.dead || b.comet || b.doomTick !== undefined || b.tier < SLAM_CRUSH_MIN_TIER) continue;
      if (!big || b.tier > big.tier) big = b;
    }
    if (!big) return;
    big.dead = true;
    if (big.tier === 8) {
      supernova(big.x, big.y, Math.round(TIER_BASE_SCORE[8]! * SLAM_CRUSH_MULT * scoreScale), 1, shocks);
      return;
    }
    const pts = Math.round(TIER_BASE_SCORE[big.tier]! * SLAM_CRUSH_MULT * scoreScale);
    score += pts;
    stats.destroyed++;
    emit({ kind: 'destroy', weight: 1, x: big.x, y: big.y, tier: big.tier, points: pts, by: 'slam' });
    emit({ kind: 'explosion', weight: 2, x: big.x, y: big.y, points: pts, count: 1, by: 'slam' });
  }

  /** 超新星: 熱が下がり、まわりの小さい星が波の順にはじける（own は score へここで足す） */
  function supernova(
    x: number,
    y: number,
    own: number,
    chain: number,
    shocks: PendingShock[],
    fromPoints?: readonly { x: number; y: number }[],
  ): void {
    score += own;
    stats.supernovas++;
    heat = Math.max(0, heat - SUPERNOVA_HEAT_DROP);
    shocks.push({ cx: x, cy: y, radius: SUPERNOVA_SHOCK_RADIUS, impulse: SUPERNOVA_SHOCK_IMPULSE });
    const swept = sweep(x, y, SUPERNOVA_CLEAR_RADIUS, SUPERNOVA_CLEAR_MAX_TIER, 'supernova', 800);
    emit({
      kind: 'supernova',
      weight: 4,
      x,
      y,
      tier: 8,
      points: own + swept.points,
      count: swept.count,
      chain,
      ...(fromPoints ? { fromPoints } : {}),
    });
    addGauge(SUPERNOVA_GAUGE_GAIN);
    addSlamCharge(SUPERNOVA_SLAM_CHARGE, false);
  }

  /** 虹の彗星の着弾処理（当たった星と同じ Tier を半径 190 以内で最大 4 個まとめて合体） */
  function resolveCometHit(comet: SimBody, touched: SimBody, born: SimBody[], shocks: PendingShock[]): void {
    const r2 = COMET_CHAIN_RADIUS * COMET_CHAIN_RADIUS;
    const target = cometTarget(comet, touched, r2);
    const candidates: { body: SimBody; d2: number }[] = [{ body: target, d2: 0 }];
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      if (b === comet || b === target || b.dead || b.comet || b.doomTick !== undefined || b.tier !== target.tier) continue;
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
    const previewPoints = Math.round(TIER_BASE_SCORE[target.tier]! * matched.length * scoreScale);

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
      nextHoleTimer -= DT * (heat >= MERCY_HEAT ? MERCY_HOLE_SPEED : 1);
      const eatSeconds = hasEvolution('devour') ? DEVOUR_EATING_SECONDS : HOLE_EATING_SECONDS;
      if (nextHoleTimer <= 0 && timeLeftSeconds() > eatSeconds + HOLE_END_MARGIN) {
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
          if (b.dead || b.comet || b.doomTick !== undefined) continue;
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
            const eatPts = Math.round(HOLE_EAT_SCORE[b.tier]! * HOLE_LEVEL_SCORE[levels.hole]! * scoreScale);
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
              holeId: h.id,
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
            holeId: h.id,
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
    const mult = Math.min(h.devour ? DEVOUR_BURST_MULT_MAX : HOLE_BURST_MULT_MAX, 1 + HOLE_BURST_MULT_PER_EAT * h.eaten);
    const totalPts = Math.round(h.bank * mult);
    score += totalPts;
    if (totalPts > stats.holeBest) stats.holeBest = totalPts;
    if (h.eaten >= 3) {
      heat = Math.max(0, heat - HOLE_BURST_COOL_HEAT);
    }
    addGauge(GAUGE_MAJOR_EVENT);
    addSlamCharge(2, false);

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
      holeId: h.id,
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
      // ボス星がいる時は、1 つおきにボスを撃つ
      const atBoss = boss !== null && boss.stage === 'active' && i % 2 === 0;
      if (atBoss) aim = Math.atan2(boss!.y - ty, boss!.x - tx);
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
            if (atBoss || b.dead || b.comet || b.tier > 2) continue;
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
            { handOrigin: false, homing: true },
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
              { handOrigin: false, volatile: true },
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
          if (b.dead || b.comet || b.doomTick !== undefined || b.tier > REDUCE_MAX_TIER) continue;
          // 撃った直後に空中で消えないよう、着地済みか一定時間経過した星だけ刈り取る
          if (!b.landed && tick - b.bornTick < 26) continue;
          const proj = b.x * ux + b.y * uy;
          if (proj < LASER_INNER_RADIUS - b.radius || proj > LASER_OUTER_RADIUS + b.radius) continue;
          const perp = Math.abs(-b.x * uy + b.y * ux);
          if (perp <= b.radius + halfW) {
            doom(b, 0, 'laser', BLAST_DEPTH[levels.laser]!, nextBlastGroupId++);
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
      if (m.atBoss && (!boss || boss.stage !== 'active')) m.atBoss = false;
      let target: SimBody | null = null;
      if (!m.atBoss) {
        if (m.targetId !== null) {
          for (let j = 0; j < bodies.length; j++) {
            const b = bodies[j]!;
            if (b.id === m.targetId && !b.dead && b.doomTick === undefined && b.tier <= REDUCE_MAX_TIER) {
              target = b;
              break;
            }
          }
        }
        if (!target) {
          target = findMissileTarget(new Set());
          m.targetId = target ? target.id : null;
        }
      }
      const goal = m.atBoss ? boss : target;
      if (goal) {
        const desired = Math.atan2(goal.y - m.y, goal.x - m.x);
        const cur = Math.atan2(m.vy, m.vx);
        const diff = normalizeAngleDiff(cur, desired);
        const maxTurn = MISSILE_TURN_RATE * DT;
        const nextAngle = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
        m.vx = Math.cos(nextAngle) * MISSILE_SPEED;
        m.vy = Math.sin(nextAngle) * MISSILE_SPEED;
      }
      m.x += m.vx * DT;
      m.y += m.vy * DT;
      if (!goal) continue;

      const gx = goal.x - m.x;
      const gy = goal.y - m.y;
      const hitR = goal.radius + MISSILE_HIT_RADIUS;
      if (gx * gx + gy * gy > hitR * hitR) continue;
      missiles.splice(i, 1);
      if (m.atBoss) {
        damageBoss(BOSS_DMG_MISSILE, m.x, m.y);
        emit({ kind: 'explosion', weight: 1, x: m.x, y: m.y, by: m.by });
        continue;
      }
      // 当たった星とまわりの小さい星がはじけ、大群の中なら隣へ誘爆していく
      const group = nextBlastGroupId++;
      let blastCount = 0;
      if (target && doom(target, 0, m.by, m.depth, group)) blastCount++;
      const br2 = m.blastRadius * m.blastRadius;
      for (let j = 0; j < bodies.length; j++) {
        const other = bodies[j]!;
        if (other.dead || other.doomTick !== undefined || other.tier > REDUCE_MAX_TIER) continue;
        const bx = other.x - goal.x;
        const by = other.y - goal.y;
        if (bx * bx + by * by <= br2 && doom(other, 3, m.by, Math.max(0, m.depth - 1), group)) blastCount++;
      }
      emit({ kind: 'explosion', weight: 1, x: goal.x, y: goal.y, by: m.by, count: blastCount });
    }

    // 5. 重力磁石（同じ星を引き寄せて合体させる）
    magnetLinks = [];
    if (levels.magnet > 0) {
      const rawLinks: { a: number; b: number; dist2: number }[] = [];
      applySameTierPull(bodies, MAGNET_RANGE[levels.magnet]!, MAGNET_ACCEL[levels.magnet]!, rawLinks);
      if (rawLinks.length > MAGNET_LINK_CAP) {
        // 近い順に上限の数だけ残す（全部は並べ替えない。順番は並べ替えた時と同じ）
        let kept = 0;
        for (let i = 0; i < rawLinks.length; i++) {
          const link = rawLinks[i]!;
          if (kept === MAGNET_LINK_CAP && link.dist2 >= rawLinks[kept - 1]!.dist2) continue;
          let at = kept < MAGNET_LINK_CAP ? kept++ : kept - 1;
          while (at > 0 && rawLinks[at - 1]!.dist2 > link.dist2) {
            rawLinks[at] = rawLinks[at - 1]!;
            at--;
          }
          rawLinks[at] = link;
        }
        rawLinks.length = MAGNET_LINK_CAP;
      }
      magnetLinks = rawLinks.map((l) => ({ a: l.a, b: l.b }));
    }

    // 6. 進化「重力機関砲」と自動砲台の弾は、飛びながら同じ星へ曲がる
    // 手の狙いの弾も、ごく近い同じ星へは少しだけ曲がる
    {
      const strong2 = GATLING_HOMING_RANGE * GATLING_HOMING_RANGE;
      const assist2 = HAND_ASSIST_RANGE * HAND_ASSIST_RANGE;
      const rapid2 = RAPID_HOMING_RANGE[levels.rapid]! * RAPID_HOMING_RANGE[levels.rapid]!;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]!;
        if (b.dead || b.landed || b.comet || (!b.homing && !b.aimed && !(rapid2 > 0 && b.from === 'hand'))) continue;
        const accel = b.homing ? GATLING_HOMING_ACCEL : HAND_ASSIST_ACCEL;
        let best: SimBody | null = null;
        let bestD2 = b.homing ? strong2 : Math.max(b.aimed ? assist2 : 0, rapid2);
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
          b.vx += (dx / d) * accel * DT;
          b.vy += (dy / d) * accel * DT;
        }
      }
    }
  }

  /** 連鎖の終了判定（期限が切れた 2 連鎖以上を chainEnd として 1 回出す） */
  function flushChains(forceAll: boolean): void {
    let best: ActiveChain | null = null;
    for (const [id, grp] of activeChains) {
      if (!forceAll && tick <= grp.untilTick) continue;
      activeChains.delete(id);
      if (!best || grp.totalPoints > best.totalPoints) best = grp;
    }
    if (!best || best.maxChain < 2) return;
    // 同じ時に終わった物はいちばん大きい 1 つだけ。続けざまの小さい連鎖も出さない
    const enough = best.maxChain >= Math.round(curveAt(CHAIN_SHOW_FROM, playTimeSeconds()));
    const clear = tick - lastChainShowTick >= CHAIN_SHOW_GAP * ARCADE_TICK_HZ || best.totalPoints > lastChainShowPoints;
    if (!forceAll && (!enough || !clear)) return;
    lastChainShowTick = tick;
    lastChainShowPoints = best.totalPoints;
    emit({
      kind: 'chainEnd',
      weight: 2,
      x: best.lastX,
      y: best.lastY,
      chain: best.maxChain,
      points: best.totalPoints,
    });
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

    gaugeValue = Math.min(gaugeStock, gaugeNeed * Math.min(1, elapsed / (minInterval * GAUGE_PACE_RATIO)));

    // 25→35 秒（1 枚目は 10→14.5 秒）で残りを自動で満たす
    if (elapsed >= assistStart && gaugeValue < gaugeNeed) {
      gaugeAssist = true;
      const remain = Math.max(DT, assistEnd - elapsed);
      const fill = ((gaugeNeed - gaugeValue) / remain) * DT;
      gaugeValue = Math.min(gaugeNeed, gaugeValue + fill);
      gaugeStock = Math.max(gaugeStock, gaugeValue);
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
    const nextOffers = buildCardOffers(
      levels,
      evolutions,
      gaugePicked,
      heat >= MERCY_HEAT ? CARD_CROWD_REDUCE_THRESHOLD + 1 : bodies.length,
      rng,
      seenCards,
    );
    if (nextOffers.length === 0) return;
    for (const o of nextOffers) if (o.kind !== 'evolve') seenCards.add(o.id as CardId);
    phase = 'choosing';
    offers = nextOffers;
    chooseLeftSeconds = CARD_CHOOSE_SECONDS;
    aimAngle = null;
    pendingPressAngle = null;
    lastOfferPlayTime = playTimeSeconds();
    gaugeValue = 0;
    gaugeStock = 0;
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
      // 進化した瞬間に盤面がひっくり返る
      slamActiveLeft = Math.max(slamActiveLeft, EVOLVE_COLLAPSE_SECONDS);
      wakeAll();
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
    // 外側の星から、残す数になるまで全部はじける。核から外へ広がる波の順に
    const clearThreshold = LIMIT_RADIUS * OVERDRIVE_CLEAR_RADIUS_RATIO;
    const group = nextBlastGroupId++;
    const ranked = bodies
      .filter((b) => !b.dead && b.doomTick === undefined)
      .map((b) => ({ b, edge: Math.hypot(b.x, b.y) + b.radius }))
      .sort((u, v) => v.edge - u.edge);
    let clearedCount = 0;
    let clearedPts = 0;
    for (let i = 0; i < ranked.length; i++) {
      const { b, edge } = ranked[i]!;
      if (edge <= clearThreshold && ranked.length - i <= OVERDRIVE_TARGET_MAX_BODIES) break;
      if (!doom(b, Math.round((edge / 700) * ARCADE_TICK_HZ), 'overdrive', 0, group)) continue;
      clearedCount++;
      clearedPts += Math.round(destroyScore(b.tier) * handBoost() * scoreScale);
    }
    blastGroups.set(group, {
      count: -9999,
      points: 0,
      x: 0,
      y: 0,
      by: 'overdrive',
      untilTick: tick + ARCADE_TICK_HZ * 2,
    });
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
    pendingFalls.length = 0;
    pendingRainDrops.length = 0;
    blastGroups.clear();
    for (const b of bodies) b.doomTick = undefined;
    if (swarm) {
      swarm = null;
      emit({ kind: 'swarmEnd', weight: 1 });
    }
    boss = null;

    finaleElapsed = 0;
    finaleEatCooldown = 0.15;
    finaleEatCount = 0;
    finaleEatInterval =
      bodies.length > 0
        ? Math.max(FINALE_EAT_MIN_STEP, FINALE_EAT_WINDOW_SECONDS / Math.max(1, bodies.length))
        : 0.1;

    emit({ kind: 'finaleStart', weight: 4, x: 0, y: 0 });
  }

  /** 締めで吸った星の点。1 個ごとに上がっていく */
  function finalePoints(tier: Tier): number {
    const streak = Math.min(FINALE_STREAK_MAX, 1 + FINALE_STREAK_STEP * (finaleEatCount - 1));
    const feats = 1 + FINALE_PER_FEAT * (stats.bosses + evolutions.length);
    return Math.round(FINALE_EAT_SCORE[tier]! * FINALE_SCALE * feats * streak);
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
      const pts = finalePoints(target.tier);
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
      // 余りを持ち越して、数が多い時も 3 秒の中で 1 個ずつ吸い切る（最後の 1 tick に残りをまとめて出さない）
      finaleEatCooldown += Math.min(
        finaleEatInterval,
        bodies.length > 0 ? Math.max(FINALE_EAT_MIN_STEP * 0.5, remainTime / bodies.length) : FINALE_EAT_MIN_STEP,
      );
    }

    // 締め時間の終了（星が残っていれば全部吸い切って終わる）
    if (finaleElapsed >= FINALE_SECONDS) {
      while (bodies.length > 0) {
        const b = bodies.pop()!;
        finaleEatCount++;
        const pts = finalePoints(b.tier);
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

    scoreScale = curveAt(SCORE_SCALE_CURVE, playTimeSeconds());
    landsThisTick = 0;
    slamBudget = Math.min(3, slamBudget + SLAM_CHARGE_RATE_CAP * DT);
    if (heat >= MERCY_HEAT) addSlamCharge(MERCY_SLAM_PER_SECOND * DT, false);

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
    updateSwarm();
    updateWeapons();
    updateHoles();
    updateBoss();
    updateDooms();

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
      b.px = b.x + b.vx * dt;
      b.py = b.y + b.vy * dt;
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
        if (b === c || b.dead || b.comet || b.doomTick !== undefined) continue;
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
    }, tick);
    if (slamActiveLeft > SLAM_CRUSH_AT_SECONDS) {
      if (tick % SLAM_MERGE_EVERY_TICKS === 0) slamMergeOne(born, shocks);
    } else if (slamActiveLeft > 0 && tick % SLAM_CRUSH_EVERY_TICKS === 0) {
      slamCrushOne(shocks);
    }

    compactBodies();
    for (let i = 0; i < born.length; i++) {
      bodies.push(born[i]!);
    }

    // 4. 押し戻しソルバと速度確定
    const obstacle: Obstacle | null = boss !== null && (boss as SimBoss).stage !== 'warning' ? boss : null;
    solvePositions(bodies, grid, obstacle);
    finalizeVelocities(bodies, (b, impactSpeed) => {
      // 手の星がそのまま着地した（同じ星に当たらなかった）= はずれ
      if (b.aimed) {
        b.aimed = false;
        aimCombo = Math.max(0, aimCombo - AIM_COMBO_MISS);
      }
      // 大群がいっぺんに着いても、音と画面は 1 tick に 2 個まで
      if (++landsThisTick > 2) return;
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
    const limit = LIMIT_RADIUS;
    const graceTicks = LIMIT_GRACE_TICKS;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      const inner = limit - b.radius;
      b.overLimit =
        b.x * b.x + b.y * b.y > inner * inner &&
        !inGlobalGrace &&
        !b.comet &&
        tick - b.bornTick >= graceTicks &&
        tick >= b.holeGraceUntilTick;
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
    const relief = Math.min(OVERDRIVE_RELIEF_MAX, OVERDRIVE_RELIEF_BODIES * stats.overdrives);
    const crowd = bodies.length - curveAt(CROWD_HEAT_CURVE, playSec) - relief;
    const extraOver = Math.min(HEAT_RISE_EXTRA_CAP, Math.max(0, overCount - 1) * HEAT_RISE_PER_EXTRA_BODY);
    let heatRate = anyOver
      ? (HEAT_RISE_BASE + extraOver) * earlySoftener * (1 + HEAT_TIME_PRESSURE_MAX * pressureFrac)
      : -HEAT_COOL_BASE;
    if (crowd > 0 && !inGlobalGrace) {
      heatRate = Math.max(heatRate, 0) + Math.min(CROWD_HEAT_CAP, crowd * CROWD_HEAT_PER_BODY);
    }

    if (slamActiveLeft > 0) {
      heatRate -= SLAM_COOL_PER_SECOND;
      slamActiveLeft = Math.max(0, slamActiveLeft - DT);
    }

    // 危ない所から先はゆっくり上がる（助けを押す時間がある）
    if (heatRate > 0 && heat >= HEAT_SOFT_START) heatRate *= HEAT_SOFT_RATIO;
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

    const bodiesOut: ArcadeBody[] = new Array(bodies.length);
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      const { id, tier, x, y, vx, vy, radius, bornTick, overLimit: over, from } = b;
      bodiesOut[i] = b.comet
        ? { id, tier, x, y, vx, vy, radius, bornTick, overLimit: over, comet: true, from }
        : { id, tier, x, y, vx, vy, radius, bornTick, overLimit: over, from };
    }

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
      boss: boss
        ? {
            x: boss.x,
            y: boss.y,
            radius: boss.radius,
            hp: boss.hp,
            maxHp: boss.maxHp,
            stage: boss.stage,
            leftSeconds: Math.max(0, boss.left),
            index: boss.index + 1,
          }
        : null,
      swarm: swarm
        ? {
            stage: swarm.stage,
            leftSeconds: Math.max(0, swarm.left),
            angle: swarm.pattern === 'arc' ? normalizeAngleDiff(0, swarm.angle) : null,
          }
        : null,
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
        // 押し直した時は待ちを短くする（連打する人は押しっぱなしより速く撃てる）
        const rate = hasEvolution('gatling') ? GATLING_FIRE_RATE : RAPID_FIRE_RATE[levels.rapid]!;
        if ((tick - lastShotTick) * DT >= MASH_READY_RATIO / rate) handCooldown = 0;
      }
      inputLog.push({ tick, input: cmd });
      snapshotCache = null;
      return true;
    }

    if (cmd.kind === 'tap') {
      // 穴・ボス星・大群のどれかがいる間は連打として効く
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
          holeId: h.id,
        });
      }
      if (boss && boss.stage === 'active') {
        mashed = true;
        damageBoss(BOSS_DMG_TAP, boss.x - Math.cos(boss.angle) * boss.radius, boss.y - Math.sin(boss.angle) * boss.radius);
      }
      if (tapSwarm()) mashed = true;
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
      const slamPts = Math.round(SLAM_ACTIVATE_BONUS * scoreScale);
      score += slamPts;
      stats.slams++;
      addGauge(GAUGE_MAJOR_EVENT);
      wakeAll();
      if (boss && boss.stage === 'active') {
        damageBoss(
          boss.maxHp * BOSS_DMG_SLAM_RATIO,
          boss.x - Math.cos(boss.angle) * boss.radius,
          boss.y - Math.sin(boss.angle) * boss.radius,
        );
      }
      emit({
        kind: 'slam',
        weight: 3,
        x: 0,
        y: 0,
        points: slamPts,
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
