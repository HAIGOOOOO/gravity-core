// ゲームの計算の本体。画面・音・保存・現在時刻・Math.random() を使わない。
// 同じシードと同じ射出の記録なら、必ず同じ結果になる。
//
// 動きの計算は「位置を先に進め、重なりを押し戻し、その結果から速度を求め直す」方式。
// 積み重なった円が震えずに止まりやすい。

import type {
  BodyId,
  CorePulseResult,
  GameEvent,
  GameSnapshot,
  GravityCommand,
  GravityResult,
  LaunchCommand,
  LaunchInput,
  LaunchResult,
  Prediction,
  SimulationPort,
  SpecialKind,
  Tier,
} from '../contracts/game';
import {
  BLACK_HOLE_COOL_COUNT,
  BLACK_HOLE_COOL_HEAT,
  BLACK_HOLE_SECONDS,
  BLACK_HOLE_SWALLOW_MAX_TIER,
  CHAIN_GRACE_SECONDS,
  CHAIN_MULT_MAX,
  CHAIN_STEP,
  CHAIN_WINDOW_SECONDS,
  COMET_SHOCK_IMPULSE,
  COMET_SHOCK_RADIUS,
  CONTACT_DAMPING,
  CONTACT_SLOP,
  CORE_PULSE_COOL_PER_SECOND,
  CORE_PULSE_HEAT_DROP,
  CORE_PULSE_MAX_CHARGE,
  CORE_PULSE_PULL_ACCEL,
  CORE_PULSE_PULL_RANGE,
  CORE_PULSE_RESONANCE_HEAT,
  CORE_PULSE_SECONDS,
  CORE_PULSE_SPECIAL_CHARGE,
  CORE_PULSE_SUPERNOVA_CHARGE,
  CORE_RADIUS,
  DT,
  GROW_SECONDS,
  HEAT_MAX,
  HEAT_START,
  HEAT_SUPERNOVA,
  LAUNCH_COOLDOWN,
  LIMIT_GRACE_SECONDS,
  LIMIT_HYSTERESIS,
  LIMIT_RADIUS,
  PULSAR_FUSE_SECONDS,
  PULSAR_HEAT,
  PULSAR_KICK_IMPULSE,
  PULSAR_KICK_RADIUS,
  PULSAR_SQUEEZE_SECONDS,
  SLEEP_SPEED,
  SOLVER_ITERATIONS,
  SPECIAL_MIN_GAP,
  SPECIAL_REWARD_CHAIN,
  SPECIAL_TIER,
  START_BODY,
  SUPERNOVA_SHOCK_IMPULSE,
  SUPERNOVA_SHOCK_RADIUS,
  TICK_HZ,
  TIER_BASE_SCORE,
  TIER_RADIUS,
} from './constants';
import { createGravity, type GravityState, type GravityTuning } from './gravity';
import { applyGravity } from './physics';
import { launchOrigin, launchRejectReason, predictLaunch, quantizeLaunch } from './predictor';
import { chainCooling, heatRate, pressureStage } from './pressure';
import { createRng, createRngFromState } from './rng';
import { drawTier } from './spawner';
import {
  applyRadialShock,
  pullSameTier,
  pullSameTierWith,
  pullToBlackHole,
  rollSpecial,
  squeezeCorePulse,
  squeezeTowardCore,
} from './specials';

type Kinds = [SpecialKind | null, SpecialKind | null, SpecialKind | null];
type PendingShock = { cx: number; cy: number; radius: number; impulse: number };

type Body = {
  id: BodyId;
  tier: Tier;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** この tick で進めようとしている位置 */
  px: number;
  py: number;
  radius: number;
  growFrom: number;
  growLeft: number;
  bornTick: number;
  chain: number;
  chainUntilTick: number;
  touching: boolean;
  /** 撃たれてから何かに触れたか（land イベントを 1 回だけ出すため） */
  landed: boolean;
  overLimit: boolean;
  dead: boolean;
  /** 重力弾（ゲージ成功）で撃たれ、まだ何にも触れていない */
  charged?: boolean;
  /** 特殊天体の種類 */
  kind?: SpecialKind;
  /** ブラックホールが開いて、その場に留まっている */
  anchored?: boolean;
  swallowed?: number;
  /** ブラックホール: 閉じるまで / パルサー: 脈を打つまでの残り tick。着く前は付かない */
  specialTicks?: number;
};

/** テストと開発用。通常のプレイでは渡さない。 */
export type SimulationSetup = {
  bodies?: readonly { tier: Tier; x: number; y: number; vx?: number; vy?: number }[];
  heat?: number;
  queue?: readonly [Tier, Tier, Tier];
  /** 待ち行列の特殊天体（queue と同じ並び）。特殊天体の Tier は SPECIAL_TIER に置き換わる */
  queueKinds?: readonly [SpecialKind | null, SpecialKind | null, SpecialKind | null];
  bestTier?: Tier;
  corePulseCharge?: number;
};

/**
 * 途中の盤面を丸ごと書き出した物（再生で後ろへ飛ぶ時に、途中から計算し直すため）。
 * restoreSimulation に渡すと、書き出した時と全く同じ続きになる。
 * メモリの中で持つ用。JSON にすると -0 が 0 になり、ビット一致が崩れうる。中身は見ない・書き換えない。
 */
export type SimulationState = Readonly<{
  format: 1;
  seed: number;
  rngState: number;
  tick: number;
  nextId: number;
  sequence: number;
  heat: number;
  score: number;
  bestTier: Tier;
  over: boolean;
  overLimit: boolean;
  cooldown: number;
  pendingEvents: readonly GameEvent[];
  bodies: readonly Readonly<Body>[];
  queue: readonly [Tier, Tier, Tier];
  inputLog: readonly LaunchInput[];
  stats: Readonly<GameSnapshot['stats']>;
  /** 重力操作（試作）の状態。重力操作が無効の計算では null */
  gravity: GravityState | null;
  queueKinds: readonly [SpecialKind | null, SpecialKind | null, SpecialKind | null];
  sinceSpecial: number;
  specialReward: boolean;
  squeezeTicks: number;
  corePulseCharge: number;
  corePulseTicks: number;
  corePulseResonance: number;
}>;

/** createSimulation が返す物。SimulationPort に、途中の盤面の書き出しを足した物。 */
export type Simulation = SimulationPort & {
  /** 今の状態を書き出す。書き出した後に本体を進めても、書き出した物は変わらない */
  exportState(): SimulationState;
};

/** イベントを中の配列ごと写す（書き出した物と動いている盤面が配列を共有しないように） */
function copyEvent(e: GameEvent): GameEvent {
  return e.bodyIds ? { ...e, bodyIds: [...e.bodyIds] } : { ...e };
}

const CHAIN_WINDOW_TICKS = Math.round(CHAIN_WINDOW_SECONDS * TICK_HZ);
const CHAIN_GRACE_TICKS = Math.round(CHAIN_GRACE_SECONDS * TICK_HZ);
const LIMIT_GRACE_TICKS = Math.round(LIMIT_GRACE_SECONDS * TICK_HZ);
const BLACK_HOLE_TICKS = Math.round(BLACK_HOLE_SECONDS * TICK_HZ);
const PULSAR_FUSE_TICKS = Math.round(PULSAR_FUSE_SECONDS * TICK_HZ);
const SQUEEZE_TICKS = Math.round(PULSAR_SQUEEZE_SECONDS * TICK_HZ);
const CORE_PULSE_TICKS = Math.round(CORE_PULSE_SECONDS * TICK_HZ);
const MAX_SPEED = 1600;

/** 連鎖数から得点の倍率を求める。 */
export function chainMultiplier(chain: number): number {
  return Math.min(CHAIN_MULT_MAX, 1 + CHAIN_STEP * (chain - 1));
}

/**
 * @param gravityTuning 重力操作（試作）の数値。渡したときだけ submitGravity が効く。
 *   渡さなければ、今までとまったく同じ計算になる。
 */
export function createSimulation(seed: number, setup?: SimulationSetup, gravityTuning?: GravityTuning): Simulation {
  return build(seed, setup, null, gravityTuning);
}

/** exportState() で書き出した状態から、続きを計算できるシミュレーションを作る。 */
export function restoreSimulation(state: SimulationState): Simulation {
  if (state.format !== 1) throw new Error(`restoreSimulation: 知らない形式 ${String(state.format)}`);
  return build(state.seed, undefined, state, undefined);
}

function build(
  seed: number,
  setup: SimulationSetup | undefined,
  saved: SimulationState | null,
  gravityTuning: GravityTuning | undefined,
): Simulation {
  const rng = saved ? createRngFromState(saved.rngState) : createRng(seed);
  const gravity = saved
    ? saved.gravity
      ? createGravity({ ...saved.gravity.tuning }, saved.gravity)
      : null
    : gravityTuning
      ? createGravity(gravityTuning)
      : null;
  let tick = saved?.tick ?? 0;
  let nextId = saved?.nextId ?? 1;
  let sequence = saved?.sequence ?? 0;
  let heat = saved?.heat ?? setup?.heat ?? HEAT_START;
  let score = saved?.score ?? 0;
  let bestTier: Tier = saved?.bestTier ?? setup?.bestTier ?? 0;
  let over = saved?.over ?? false;
  let overLimit = saved?.overLimit ?? false;
  let cooldown = saved?.cooldown ?? 0;
  let pendingEvents: GameEvent[] = saved ? saved.pendingEvents.map(copyEvent) : [];
  let snapshotCache: GameSnapshot | null = null;
  const bodies: Body[] = saved ? saved.bodies.map((b) => ({ ...b })) : [];
  const queue: [Tier, Tier, Tier] = saved
    ? [saved.queue[0], saved.queue[1], saved.queue[2]]
    : setup?.queue
      ? [...setup.queue]
      : [0, 0, drawTier(0, rng)];
  const queueKinds: Kinds = saved?.queueKinds
    ? [...saved.queueKinds]
    : setup?.queueKinds
      ? [...setup.queueKinds]
      : [null, null, null];
  queueKinds.forEach((k, i) => {
    if (k) queue[i] = SPECIAL_TIER[k];
  });
  let sinceSpecial = saved?.sinceSpecial ?? SPECIAL_MIN_GAP;
  let specialReward = saved?.specialReward ?? false;
  let squeezeTicks = saved?.squeezeTicks ?? 0;
  let corePulseCharge =
    saved?.corePulseCharge ?? Math.max(0, Math.min(CORE_PULSE_MAX_CHARGE, setup?.corePulseCharge ?? 0));
  let corePulseTicks = saved?.corePulseTicks ?? 0;
  let corePulseResonance = saved?.corePulseResonance ?? 0;
  const inputLog: LaunchInput[] = saved ? saved.inputLog.map((i) => ({ ...i })) : [];
  const stats = saved ? { ...saved.stats } : { launches: 0, merges: 0, supernovas: 0, maxChain: 0 };

  function addBody(tier: Tier, x: number, y: number, vx: number, vy: number, landed: boolean): Body {
    const body: Body = {
      id: nextId++,
      tier,
      x,
      y,
      vx,
      vy,
      px: x,
      py: y,
      radius: TIER_RADIUS[tier],
      growFrom: TIER_RADIUS[tier],
      growLeft: 0,
      bornTick: tick,
      chain: 0,
      chainUntilTick: 0,
      touching: false,
      landed,
      overLimit: false,
      dead: false,
    };
    bodies.push(body);
    return body;
  }

  function emit(event: Omit<GameEvent, 'sequence' | 'tick'>): void {
    pendingEvents.push({ sequence: sequence++, tick, ...event });
  }

  function addCorePulseCharge(amount: number): void {
    if (corePulseTicks > 0) return;
    const wasReady = corePulseCharge >= CORE_PULSE_MAX_CHARGE;
    corePulseCharge = Math.min(CORE_PULSE_MAX_CHARGE, corePulseCharge + amount);
    if (!wasReady && corePulseCharge >= CORE_PULSE_MAX_CHARGE) {
      emit({ kind: 'corePulse', corePulsePhase: 'ready', x: 0, y: 0 });
    }
  }

  if (saved) {
    // 天体は書き出した物をそのまま使う
  } else if (setup?.bodies) {
    for (const b of setup.bodies) addBody(b.tier, b.x, b.y, b.vx ?? 0, b.vy ?? 0, true);
  } else {
    const r = CORE_RADIUS + TIER_RADIUS[START_BODY.tier];
    addBody(START_BODY.tier, r * Math.cos(START_BODY.angle), r * Math.sin(START_BODY.angle), 0, 0, true);
  }

  function getSnapshot(): GameSnapshot {
    if (snapshotCache) return snapshotCache;
    snapshotCache = {
      tick,
      phase: over ? 'over' : 'active',
      bodies: bodies.map((b) => ({
        id: b.id,
        tier: b.tier,
        x: b.x,
        y: b.y,
        vx: b.vx,
        vy: b.vy,
        radius: b.radius,
        bornTick: b.bornTick,
        chain: b.chain,
        chainUntilTick: b.chainUntilTick,
        overLimit: b.overLimit,
        ...(b.kind ? { kind: b.kind } : {}),
        ...(b.specialTicks !== undefined ? { specialLeftSeconds: b.specialTicks * DT } : {}),
      })),
      heat,
      overLimit,
      score,
      bestTierThisRun: bestTier,
      nextQueue: [queue[0], queue[1], queue[2]],
      nextKinds: [queueKinds[0], queueKinds[1], queueKinds[2]],
      squeezeLeftSeconds: squeezeTicks * DT,
      corePulse: {
        charge: corePulseCharge,
        max: CORE_PULSE_MAX_CHARGE,
        ready: corePulseCharge >= CORE_PULSE_MAX_CHARGE && corePulseTicks === 0,
        activeLeftSeconds: corePulseTicks * DT,
        resonanceCount: corePulseResonance,
      },
      launchCooldownLeftSeconds: Math.max(0, cooldown),
      seed,
      stats: { ...stats },
      ...(gravity ? { gravity: gravity.view() } : {}),
    };
    return snapshotCache;
  }

  function triggerCorePulse(): CorePulseResult {
    if (over) return { accepted: false, reason: 'gameOver' };
    if (corePulseTicks > 0) return { accepted: false, reason: 'active' };
    if (corePulseCharge < CORE_PULSE_MAX_CHARGE) return { accepted: false, reason: 'noCharge' };
    corePulseCharge = 0;
    corePulseTicks = CORE_PULSE_TICKS;
    corePulseResonance = 0;
    const drop = Math.min(heat, CORE_PULSE_HEAT_DROP);
    heat -= drop;
    emit({ kind: 'corePulse', corePulsePhase: 'activate', x: 0, y: 0, heatDelta: drop > 0 ? -drop : 0 });
    snapshotCache = null;
    return { accepted: true };
  }

  function submitLaunch(raw: LaunchCommand): LaunchResult {
    const command = quantizeLaunch(raw);
    const reason = launchRejectReason(getSnapshot(), command);
    if (reason !== null) return { accepted: false, reason };

    const tier = queue[0];
    const kind = queueKinds[0];
    queue[0] = queue[1];
    queue[1] = queue[2];
    queue[2] = drawTier(bestTier, rng);
    queueKinds[0] = queueKinds[1];
    queueKinds[1] = queueKinds[2];
    queueKinds[2] = rollSpecial(rng, { launches: stats.launches, sinceSpecial, reward: specialReward, heat });
    const added = queueKinds[2];
    if (added) {
      queue[2] = SPECIAL_TIER[added];
      sinceSpecial = 0;
      specialReward = false;
    } else sinceSpecial++;

    const origin = launchOrigin(command.originAngleRadians);
    const body = addBody(
      tier,
      origin.x,
      origin.y,
      command.vx,
      command.vy,
      false,
    );
    // 重力弾は、重力操作が有効の計算だけで効く
    if (command.charged && gravity) body.charged = true;
    if (kind) body.kind = kind;
    cooldown = LAUNCH_COOLDOWN;
    stats.launches++;
    inputLog.push({
      tick,
      originAngleRadians: command.originAngleRadians,
      vx: command.vx,
      vy: command.vy,
      ...(body.charged ? { charged: true } : {}),
    });
    emit({ kind: 'launch', x: body.x, y: body.y, bodyIds: [body.id], sourceTier: tier, ...(kind ? { special: kind } : {}) });
    snapshotCache = null;
    return { accepted: true, bodyId: body.id };
  }

  /** a と b を合体させる。from は合体する階級（普通は a.tier。彗星は相手の階級） */
  function merge(
    a: Body,
    b: Body,
    born: Body[],
    shocks: PendingShock[],
    from: Tier = a.tier,
    special?: SpecialKind,
  ): void {
    a.dead = true;
    b.dead = true;
    const ma = a.radius * a.radius;
    const mb = b.radius * b.radius;
    const total = ma + mb;
    const x = (a.px * ma + b.px * mb) / total;
    const y = (a.py * ma + b.py * mb) / total;

    const chainA = tick <= a.chainUntilTick + CHAIN_GRACE_TICKS ? a.chain : 0;
    const chainB = tick <= b.chainUntilTick + CHAIN_GRACE_TICKS ? b.chain : 0;
    const chain = Math.max(chainA, chainB) + 1;
    gravity?.onMerge(chain);
    stats.maxChain = Math.max(stats.maxChain, chain);
    if (chain >= SPECIAL_REWARD_CHAIN) specialReward = true;
    const gained = Math.round(TIER_BASE_SCORE[from] * chainMultiplier(chain));
    score += gained;
    const tag = special ? { special } : {};

    if (from === 8) {
      stats.supernovas++;
      // 出来事の heatDelta は実際に下がった分（熱が低い時に -40 と出すと、表示が実際より大きく冷えて見える）
      const dropped = Math.min(heat, HEAT_SUPERNOVA);
      heat -= dropped;
      shocks.push({ cx: x, cy: y, radius: SUPERNOVA_SHOCK_RADIUS, impulse: SUPERNOVA_SHOCK_IMPULSE });
      emit({ kind: 'supernova', x, y, bodyIds: [a.id, b.id], sourceTier: 8, scoreDelta: gained, heatDelta: -dropped, chain, ...tag });
      addCorePulseCharge(CORE_PULSE_SUPERNOVA_CHARGE);
      return;
    }

    stats.merges++;
    // 連鎖で核が冷える（危ない時に大きな連鎖で持ち直す山場のため）
    const cooled = Math.max(0, Math.min(heat, chainCooling(chain)));
    heat -= cooled;
    const tier = (from + 1) as Tier;
    if (tier > bestTier) bestTier = tier;
    const grow = Math.max(a.radius, b.radius);
    const child: Body = {
      id: nextId++,
      tier,
      x,
      y,
      vx: (a.vx * ma + b.vx * mb) / total,
      vy: (a.vy * ma + b.vy * mb) / total,
      px: x,
      py: y,
      radius: grow,
      growFrom: grow,
      growLeft: GROW_SECONDS,
      bornTick: tick,
      chain,
      chainUntilTick: tick + CHAIN_WINDOW_TICKS,
      touching: false,
      landed: true,
      overLimit: false,
      dead: false,
    };
    born.push(child);
    if (special === 'comet') {
      shocks.push({ cx: x, cy: y, radius: COMET_SHOCK_RADIUS, impulse: COMET_SHOCK_IMPULSE });
    }
    emit({ kind: 'merge', x, y, bodyIds: [a.id, b.id, child.id], sourceTier: from, resultTier: tier, scoreDelta: gained, chain, ...(cooled > 0 ? { heatDelta: -cooled } : {}), ...tag });
    if (corePulseTicks > 0) {
      corePulseResonance++;
      const extraCooled = Math.min(heat, CORE_PULSE_RESONANCE_HEAT);
      heat -= extraCooled;
      emit({
        kind: 'corePulse',
        corePulsePhase: 'resonance',
        x,
        y,
        chain,
        resultTier: tier,
        heatDelta: extraCooled > 0 ? -extraCooled : 0,
      });
    } else {
      addCorePulseCharge(Math.max(1, chain));
    }
  }

  /** ブラックホールの吸い寄せ・パルサーの締め付け・コアパルスの締め付けを速度に足す */
  function applySpecialForces(): void {
    for (const h of bodies) {
      if (!h.anchored) continue;
      for (const b of bodies) if (b !== h && !b.anchored) pullToBlackHole(b, h.x, h.y);
    }
    if (squeezeTicks > 0) {
      for (const b of bodies) if (!b.anchored) squeezeTowardCore(b);
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i]!;
        if (a.kind) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j]!;
          if (!b.kind) pullSameTier(a, b);
        }
      }
    }
    if (corePulseTicks > 0) {
      for (const b of bodies) if (!b.anchored) squeezeCorePulse(b);
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i]!;
        if (a.kind) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j]!;
          if (!b.kind) pullSameTierWith(a, b, CORE_PULSE_PULL_RANGE, CORE_PULSE_PULL_ACCEL);
        }
      }
    }
  }

  function inContact(a: Body, b: Body): boolean {
    const reach = a.radius + b.radius + CONTACT_SLOP;
    const dx = b.px - a.px;
    const dy = b.py - a.py;
    return dx * dx + dy * dy <= reach * reach;
  }

  /** 彗星の合体と、ブラックホールの飲み込み（ID の小さい順） */
  function resolveSpecialContacts(born: Body[], shocks: PendingShock[]): void {
    for (const c of bodies) {
      if (c.dead) continue;
      if (c.kind === 'comet') {
        // 触れている普通の天体のうち、いちばん大きい物と合体する（同じなら ID の小さい方）
        let target: Body | null = null;
        for (const b of bodies) {
          if (b === c || b.dead || b.kind || !inContact(c, b)) continue;
          if (!target || b.tier > target.tier) target = b;
        }
        if (target) merge(target, c, born, shocks, target.tier, 'comet');
      } else if (c.anchored) {
        for (const b of bodies) {
          if (b === c || b.dead || b.kind || b.tier > BLACK_HOLE_SWALLOW_MAX_TIER || !inContact(c, b)) continue;
          b.dead = true;
          c.swallowed = (c.swallowed ?? 0) + 1;
          emit({ kind: 'special', special: 'blackHole', specialPhase: 'swallow', swallowed: c.swallowed, x: b.px, y: b.py, bodyIds: [c.id, b.id], sourceTier: b.tier });
        }
      }
    }
  }

  /** 特殊天体が初めて何かに触れた */
  function onSpecialLanded(b: Body): void {
    if (b.kind === 'blackHole') {
      b.anchored = true;
      b.vx = 0;
      b.vy = 0;
      b.specialTicks = BLACK_HOLE_TICKS;
      emit({ kind: 'special', special: 'blackHole', specialPhase: 'open', x: b.x, y: b.y, bodyIds: [b.id] });
      addCorePulseCharge(CORE_PULSE_SPECIAL_CHARGE);
    } else if (b.kind === 'pulsar') {
      b.specialTicks = PULSAR_FUSE_TICKS;
      emit({ kind: 'special', special: 'pulsar', specialPhase: 'ignite', x: b.x, y: b.y, bodyIds: [b.id] });
    }
  }

  /** ブラックホールが閉じる・パルサーが脈を打つ */
  function advanceSpecialTimers(): void {
    let removed = false;
    for (const b of bodies) {
      if (b.specialTicks === undefined) continue;
      b.specialTicks--;
      if (b.specialTicks > 0) continue;
      b.dead = true;
      removed = true;
      if (b.kind === 'blackHole') {
        const swallowed = b.swallowed ?? 0;
        const drop = swallowed >= BLACK_HOLE_COOL_COUNT ? Math.min(heat, BLACK_HOLE_COOL_HEAT) : 0;
        heat -= drop;
        emit({ kind: 'special', special: 'blackHole', specialPhase: 'close', x: b.x, y: b.y,
          bodyIds: [b.id], swallowed, heatDelta: drop ? -drop : 0 });
      } else {
        const drop = Math.min(heat, PULSAR_HEAT);
        heat -= drop;
        squeezeTicks = SQUEEZE_TICKS;
        applyRadialShock(bodies, b.x, b.y, PULSAR_KICK_RADIUS, PULSAR_KICK_IMPULSE);
        // 代償: 締まっている間は撃てない
        cooldown = Math.max(cooldown, PULSAR_SQUEEZE_SECONDS);
        emit({ kind: 'special', special: 'pulsar', specialPhase: 'pulse', x: b.x, y: b.y, bodyIds: [b.id], heatDelta: -drop });
        addCorePulseCharge(CORE_PULSE_SPECIAL_CHARGE);
      }
    }
    if (!removed) return;
    let write = 0;
    for (const b of bodies) if (!b.dead) bodies[write++] = b;
    bodies.length = write;
  }

  function stepFixed(): readonly GameEvent[] {
    if (over) return [];
    snapshotCache = null;

    // 1. 時間を進める
    tick++;
    if (cooldown > 0) cooldown -= DT;
    if (squeezeTicks > 0) squeezeTicks--;
    gravity?.advance();
    // 重力操作が何も効いていない tick は、元の計算をそのまま通す
    const bent = gravity !== null && gravity.active();

    // 2. 生まれたばかりの天体を育て、全天体の「進めたい位置」を出す
    for (const b of bodies) {
      if (b.growLeft > 0) {
        b.growLeft = Math.max(0, b.growLeft - DT);
        const target = TIER_RADIUS[b.tier];
        b.radius = target - (target - b.growFrom) * (b.growLeft / GROW_SECONDS);
      }
    }
    if (gravity && bent) gravity.applyForces(bodies);
    else for (const b of bodies) applyGravity(b);
    applySpecialForces();
    for (const b of bodies) {
      // 開いたブラックホール（anchored）は動かない。重力の速度で位置を進めると、毎 tick 少しずつ核へ沈む（12/5 読み直し ★★）
      if (b.anchored) {
        b.vx = 0;
        b.vy = 0;
      }
      b.px = b.x + b.vx * DT;
      b.py = b.y + b.vy * DT;
      b.touching = false;
    }

    // 3. 合体（ID の小さい順。1 体が 1 tick に参加できる合体は 1 回まで）
    //    特殊天体（彗星・ブラックホールの飲み込み）を先に済ませる
    const born: Body[] = [];
    const shocks: PendingShock[] = [];
    resolveSpecialContacts(born, shocks);
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]!;
      if (a.dead || a.kind) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]!;
        if (b.dead || b.kind || b.tier !== a.tier) continue;
        const reach = a.radius + b.radius + CONTACT_SLOP;
        const dx = b.px - a.px;
        const dy = b.py - a.py;
        if (dx * dx + dy * dy > reach * reach) continue;
        merge(a, b, born, shocks);
        break;
      }
    }
    let write = 0;
    for (const b of bodies) if (!b.dead) bodies[write++] = b;
    bodies.length = write;
    for (const b of born) bodies.push(b);

    // 4. 重なりを押し戻す（重い天体ほど動かない）
    for (let it = 0; it < SOLVER_ITERATIONS; it++) {
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i]!;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j]!;
          const dx = b.px - a.px;
          const dy = b.py - a.py;
          const reach = a.radius + b.radius;
          const d2 = dx * dx + dy * dy;
          if (d2 >= (reach + CONTACT_SLOP) * (reach + CONTACT_SLOP)) continue;
          a.touching = true;
          b.touching = true;
          if (d2 >= reach * reach) continue;
          const d = Math.sqrt(d2) || 1e-6;
          const overlap = reach - d;
          // 開いたブラックホールは動かない（重さ無限）
          const wa = a.anchored ? 0 : 1 / (a.radius * a.radius);
          const wb = b.anchored ? 0 : 1 / (b.radius * b.radius);
          if (wa + wb === 0) continue;
          const nx = dx / d;
          const ny = dy / d;
          a.px -= (nx * overlap * wa) / (wa + wb);
          a.py -= (ny * overlap * wa) / (wa + wb);
          b.px += (nx * overlap * wb) / (wa + wb);
          b.py += (ny * overlap * wb) / (wa + wb);
        }
      }
      for (const b of bodies) {
        if (b.anchored) continue;
        const r = Math.hypot(b.px, b.py);
        const min = CORE_RADIUS + b.radius;
        if (r < min + CONTACT_SLOP) b.touching = true;
        if (r < min) {
          const k = r > 1e-6 ? min / r : 0;
          if (k === 0) b.py = -min;
          else {
            b.px *= k;
            b.py *= k;
          }
        }
      }
    }

    // 5. 動いた結果から速度を求め直す
    const pileCap = gravity && bent ? gravity.pileSpeedCap(MAX_SPEED) : MAX_SPEED;
    for (const b of bodies) {
      const before = Math.hypot(b.vx, b.vy);
      b.vx = (b.px - b.x) / DT;
      b.vy = (b.py - b.y) / DT;
      b.x = b.px;
      b.y = b.py;
      if (b.anchored) {
        b.vx = 0;
        b.vy = 0;
      }
      if (b.touching) {
        if (!b.landed) {
          b.landed = true;
          if (b.charged) {
            b.charged = false;
            gravity?.onChargedTouch(b.id, b.tier);
          }
          emit({ kind: 'land', x: b.x, y: b.y, bodyIds: [b.id], sourceTier: b.tier, impactSpeed: before, ...(b.kind ? { special: b.kind } : {}) });
          onSpecialLanded(b);
        }
        const keep = 1 - CONTACT_DAMPING * DT;
        b.vx *= keep;
        b.vy *= keep;
        if (Math.hypot(b.vx, b.vy) < SLEEP_SPEED) {
          b.vx = 0;
          b.vy = 0;
        }
      }
      const speed = Math.hypot(b.vx, b.vy);
      const cap = b.landed ? pileCap : MAX_SPEED;
      if (speed > cap) {
        b.vx *= cap / speed;
        b.vy *= cap / speed;
      }
    }

    // 彗星・超新星の衝撃波は、速度確定後に乗せて次の tick の動きへ効かせる
    for (const s of shocks) applyRadialShock(bodies, s.cx, s.cy, s.radius, s.impulse);
    advanceSpecialTimers();

    // 6. 限界リングと熱量
    // 重力操作で山が動いている間だけ、すでに越えている天体には少し幅を持たせる（判定のちらつき防止）
    const slack = bent ? LIMIT_HYSTERESIS : 0;
    let anyOver = false;
    for (const b of bodies) {
      const limit = b.overLimit ? LIMIT_RADIUS - slack : LIMIT_RADIUS;
      // 着いた特殊天体はすぐ消えるので、限界には数えない
      const passing = b.specialTicks !== undefined;
      b.overLimit = !passing && tick - b.bornTick >= LIMIT_GRACE_TICKS && Math.hypot(b.x, b.y) + b.radius > limit;
      if (b.overLimit) anyOver = true;
    }
    if (anyOver !== overLimit) {
      overLimit = anyOver;
      emit({ kind: anyOver ? 'overLimitStart' : 'overLimitEnd' });
    }
    let rate = heatRate(anyOver, pressureStage(stats.launches));
    if (gravity && bent) {
      // 重力操作の代償: 効いている間は冷めず、操作ごとの熱量が足される
      if (!anyOver && gravity.coolingBlocked()) rate = 0;
      rate += gravity.heatPerSecond();
    }
    if (corePulseTicks > 0) {
      rate -= CORE_PULSE_COOL_PER_SECOND;
      corePulseTicks--;
      if (corePulseTicks === 0) {
        emit({ kind: 'corePulse', corePulsePhase: 'end', x: 0, y: 0 });
      }
    }
    heat = Math.min(HEAT_MAX, Math.max(0, heat + rate * DT));

    // 7. 終了判定
    if (heat >= HEAT_MAX) {
      over = true;
      emit({ kind: 'gameOver' });
    }

    const events = pendingEvents;
    pendingEvents = [];
    return events;
  }

  function predict(command: LaunchCommand): Prediction {
    // 照準の線と実際の射出が食い違わないよう、同じ丸めを通す
    const q = quantizeLaunch(command);
    if (gravity && gravity.active()) return predictLaunch(getSnapshot(), q, gravity.flight());
    return predictLaunch(getSnapshot(), q);
  }

  function submitGravity(command: GravityCommand): GravityResult {
    if (!gravity) return { accepted: false, reason: 'disabled' };
    const result = gravity.submit(command, tick, over);
    if (result.accepted) snapshotCache = null;
    return result;
  }

  function exportState(): SimulationState {
    return {
      format: 1,
      seed,
      rngState: rng.state(),
      tick,
      nextId,
      sequence,
      heat,
      score,
      bestTier,
      over,
      overLimit,
      cooldown,
      pendingEvents: pendingEvents.map(copyEvent),
      bodies: bodies.map((b) => ({ ...b })),
      queue: [queue[0], queue[1], queue[2]],
      inputLog: inputLog.map((i) => ({ ...i })),
      stats: { ...stats },
      gravity: gravity ? gravity.exportState() : null,
      queueKinds: [queueKinds[0], queueKinds[1], queueKinds[2]],
      sinceSpecial,
      specialReward,
      squeezeTicks,
      corePulseCharge,
      corePulseTicks,
      corePulseResonance,
    };
  }

  return {
    getSnapshot,
    submitLaunch,
    stepFixed,
    predict,
    getInputLog: () => inputLog,
    submitGravity,
    getGravityLog: () => gravity?.log ?? [],
    triggerCorePulse,
    exportState,
  };
}
