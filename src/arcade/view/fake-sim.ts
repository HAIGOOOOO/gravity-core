// 見本の計算（ArcadeSim 準拠）。
// 本物の sim（src/arcade/sim）が別担当で完成するまでの間、全部の出来事・全部のカード 8 種＋進化 4 種・
// 穴・大技・虹の彗星・暴走・超新星・締めを同じ型で体験・検証できるようにする。
import {
  ARCADE_SECONDS,
  ARCADE_TICK_HZ,
  type ArcadeBody,
  type ArcadeEvent,
  type ArcadeInput,
  type ArcadePhase,
  type ArcadeSim,
  type ArcadeSnapshot,
  type BossView,
  type CardId,
  type CardLevel,
  type CardOffer,
  type EvolutionId,
  type HoleView,
  type Tier,
} from '../types';
import { CORE_RADIUS, LAUNCH_RADIUS, LIMIT_RADIUS, TAU, TIER_RADII } from './palette';

export type FakeSimOptions = Readonly<{
  /** 'play' = 通常 3 分プレイ、'showcase' = 20 秒で全演出を順に魅せる見本、'stress' = 星 80 個＋全武装負荷計測用 */
  /** 'climax' = 星の大群 → ボス星 → 粉砕 を 16 秒で見せる見本 */
  mode?: 'play' | 'showcase' | 'stress' | 'climax';
  /** プレイ時間（秒）。省略時は ARCADE_SECONDS (180) */
  durationSeconds?: number;
}>;

const DT = 1 / ARCADE_TICK_HZ;
const BASE_POINTS: readonly number[] = [1000, 2200, 4800, 10000, 21000, 44000, 92000, 190000, 450000];
const GRAVITY = 1480;

type BodyMut = {
  id: number;
  tier: Tier;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  bornTick: number;
  overLimit: boolean;
  comet?: boolean;
  from: 'hand' | 'auto' | 'merge' | 'start';
  chainDepth: number;
  chainUntilTick: number;
};

type HoleMut = {
  id: number;
  x: number;
  y: number;
  radius: number;
  pullRadius: number;
  stage: 'opening' | 'eating' | 'collapsing';
  leftSeconds: number;
  eaten: number;
  bank: number;
  frenzy: number;
  maxTier: Tier;
};

type MissileMut = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetId: number | null;
  age: number;
};

type TurretMut = {
  angle: number;
  aim: number;
  cooldown: number;
  interval: number;
};

const EVO_RECIPES: readonly Readonly<{ id: EvolutionId; a: CardId; b: CardId }>[] = [
  { id: 'gatling', a: 'rapid', b: 'magnet' },
  { id: 'fortress', a: 'turret', b: 'missile' },
  { id: 'devour', a: 'rain', b: 'hole' },
  { id: 'starfan', a: 'multi', b: 'laser' },
];

export function createFakeArcadeSim(seed: number, options: FakeSimOptions = {}): ArcadeSim {
  const mode = options.mode ?? 'play';
  const duration = options.durationSeconds ?? (mode === 'showcase' ? 22 : ARCADE_SECONDS);

  let rngState = (seed || 1234567) >>> 0;
  function rand(): number {
    rngState = (Math.imul(1664525, rngState) + 1013904223) >>> 0;
    return rngState / 0x100000000;
  }

  let tick = 0;
  let phase: ArcadePhase = 'playing';
  let timeLeftSeconds = duration;
  let score = 0;
  let heat = 0;
  let overLimit = false;
  let nextBodyId = 1;
  let nextHoleId = 1;
  let nextMissileId = 1;

  const bodies: BodyMut[] = [];
  const holes: HoleMut[] = [];
  const missiles: MissileMut[] = [];
  const turrets: TurretMut[] = [];
  let magnetLinks: Array<{ a: number; b: number }> = [];

  let nextQueue: [Tier, Tier] = [0, 0];
  let nextIsComet = false;
  let cometTimer = 11;
  let aimAngle: number | null = null;
  let cooldownLeftSeconds = 0;

  let gaugeValue = 0;
  let gaugeNeed = 8;
  let gaugePicked = 0;
  let gaugeReady = false;
  let gaugeAssist = false;
  let sinceLastCardSec = 0;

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

  let slamCharge = 0;
  const slamMax = 25;
  let slamActiveLeft = 0;

  let laserAngle = 0;
  let rainTimer = 8;
  let missileTimer = 2.5;
  let holeTimer = 28;
  let lastTenSent = false;
  let finaleEatTimer = 0;
  let chainPointsPending = 0;
  let chainMaxPending = 0;
  let chainLastX = 0;
  let chainLastY = 0;
  let chainFlushTimer = 0;
  let showcaseStep = 0;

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

  const inputLog: Array<{ tick: number; input: ArcadeInput }> = [];

  function spawnBody(
    tier: Tier,
    x: number,
    y: number,
    vx: number,
    vy: number,
    from: BodyMut['from'],
    comet = false,
  ): BodyMut {
    const b: BodyMut = {
      id: nextBodyId++,
      tier,
      x,
      y,
      vx,
      vy,
      radius: comet ? TIER_RADII[2]! : TIER_RADII[tier]!,
      bornTick: tick,
      overLimit: false,
      comet: comet || undefined,
      from,
      chainDepth: 0,
      chainUntilTick: 0,
    };
    bodies.push(b);
    return b;
  }

  function syncTurrets(): void {
    const want = evolutions.includes('fortress') ? 6 : levels.turret;
    const interval = evolutions.includes('fortress') ? 0.75 : levels.turret >= 3 ? 1.0 : levels.turret === 2 ? 1.2 : 1.5;
    while (turrets.length < want) {
      const idx = turrets.length;
      turrets.push({
        angle: (idx / Math.max(1, want)) * TAU,
        aim: (idx / Math.max(1, want)) * TAU + Math.PI,
        cooldown: 0.4 + idx * 0.25,
        interval,
      });
    }
    for (let i = 0; i < turrets.length; i++) {
      turrets[i]!.interval = interval;
    }
  }

  function drawNextTier(): Tier {
    const r = rand();
    if (r < 0.42) return 0;
    if (r < 0.72) return 1;
    if (r < 0.9) return 2;
    return 3;
  }

  function initBoard(): void {
    if (mode === 'stress') {
      // 負荷計測モード: 星 80 個＋全武装フル稼働
      levels.rapid = 3;
      levels.turret = 3;
      levels.multi = 3;
      levels.rain = 3;
      levels.laser = 3;
      levels.missile = 3;
      levels.magnet = 3;
      levels.hole = 3;
      evolutions.push('fortress', 'starfan');
      syncTurrets();
      for (let i = 0; i < 80; i++) {
        const a = (i / 80) * TAU * 3;
        const r = CORE_RADIUS + 24 + (i / 80) * 245;
        const tier = (i % 7) as Tier;
        spawnBody(tier, Math.cos(a) * r, Math.sin(a) * r, 0, 0, 'start');
      }
      holes.push(
        {
          id: nextHoleId++,
          x: -145,
          y: -110,
          radius: 46,
          pullRadius: 210,
          stage: 'eating',
          leftSeconds: 99,
          eaten: 14,
          bank: 42800,
          frenzy: 0.7,
          maxTier: 4,
        },
        {
          id: nextHoleId++,
          x: 150,
          y: 115,
          radius: 40,
          pullRadius: 195,
          stage: 'eating',
          leftSeconds: 99,
          eaten: 8,
          bank: 19600,
          frenzy: 0.4,
          maxTier: 3,
        },
      );
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        missiles.push({
          id: nextMissileId++,
          x: Math.cos(a) * 240,
          y: Math.sin(a) * 240,
          vx: -Math.sin(a) * 280,
          vy: Math.cos(a) * 280,
          targetId: bodies[i]?.id ?? null,
          age: 0,
        });
      }
      slamCharge = slamMax;
      heat = 62;
      aimAngle = -Math.PI / 3;
      return;
    }

    if (mode === 'climax') {
      Object.assign(levels, { rapid: 3, turret: 3, multi: 2, laser: 2, missile: 3, magnet: 2 });
      syncTurrets();
      score = 6_400_000;
      slamCharge = 9;
      timeLeftSeconds = 62;
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * TAU * 2.6;
        const d = CORE_RADIUS + 26 + (i / 34) * 200;
        spawnBody((i % 6) as Tier, Math.cos(a) * d, Math.sin(a) * d, 0, 0, 'start');
      }
      aimAngle = -Math.PI / 2;
      return;
    }

    if (mode === 'showcase') {
      // 見本動画モード: 最初から武装が映え、20 秒で全イベントを鮮やかに見せる
      levels.rapid = 3;
      levels.turret = 2;
      levels.multi = 2;
      levels.laser = 2;
      levels.missile = 2;
      levels.magnet = 2;
      levels.hole = 1;
      syncTurrets();
      score = 18400;
      slamCharge = 22;
      heat = 28;
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * TAU * 2.1;
        const r = CORE_RADIUS + 26 + (i / 26) * 195;
        const t = (i % 5) as Tier;
        spawnBody(t, Math.cos(a) * r, Math.sin(a) * r, 0, 0, 'start');
      }
      spawnBody(7, -85, -75, 0, 0, 'start');
      spawnBody(7, 92, -68, 0, 0, 'start');
      aimAngle = -Math.PI / 2;
      return;
    }

    // 通常プレイ: 最初の 3 投で気持ちよく 3 連鎖が起きるように配置
    spawnBody(0, 0, -(CORE_RADIUS + 18), 0, 0, 'start');
    spawnBody(1, 24, -(CORE_RADIUS + 34), 0, 0, 'start');
    spawnBody(2, -28, -(CORE_RADIUS + 46), 0, 0, 'start');
    spawnBody(0, 56, 36, 0, 0, 'start');
    nextQueue = [0, 1];
  }

  initBoard();

  function addGauge(amount: number, events: ArcadeEvent[]): void {
    if (phase !== 'playing' || timeLeftSeconds <= 8) return;
    gaugeValue = Math.min(gaugeNeed, gaugeValue + amount);
    if (mode === 'climax') return;
    if (mode === 'showcase') {
      if (gaugeValue >= gaugeNeed && !gaugeReady) {
        gaugeReady = true;
        events.push({ tick, kind: 'gaugeReady', weight: 2 });
      }
      return;
    }
    const minInterval = Math.min(20, 12 + gaugePicked);
    if (gaugeValue >= gaugeNeed) {
      if (!gaugeReady) {
        gaugeReady = true;
        events.push({ tick, kind: 'gaugeReady', weight: 2 });
      }
      if (sinceLastCardSec >= minInterval || gaugePicked === 0) {
        openOffer(events);
      }
    }
  }

  function buildOffers(): CardOffer[] {
    const out: CardOffer[] = [];
    const growIds: CardId[] = (['rapid', 'turret', 'multi', 'rain'] as const).filter((id) => levels[id] < 3);
    const reduceIds: CardId[] = (['laser', 'missile', 'magnet', 'hole'] as const).filter((id) => levels[id] < 3);

    const pickOne = (pool: CardId[]): CardId | null => {
      if (!pool.length) return null;
      const idx = Math.floor(rand() * pool.length);
      return pool.splice(idx, 1)[0]!;
    };

    const wantReduce = bodies.length >= 45 ? 2 : 1;
    const chosen: CardId[] = [];
    if (gaugePicked === 0) {
      const first = rand() < 0.5 ? 'rapid' : 'multi';
      chosen.push(first);
      const gi = growIds.indexOf(first);
      if (gi >= 0) growIds.splice(gi, 1);
    }
    for (let i = 0; i < wantReduce; i++) {
      const r = pickOne(reduceIds);
      if (r) chosen.push(r);
    }
    while (chosen.length < 3) {
      const next = pickOne(growIds) ?? pickOne(reduceIds);
      if (!next) break;
      chosen.push(next);
    }

    for (const id of chosen) {
      const recipe = EVO_RECIPES.find((r) => r.a === id || r.b === id);
      const partner = recipe ? (recipe.a === id ? recipe.b : recipe.a) : undefined;
      const nextLv = Math.min(3, levels[id] + 1) as 1 | 2 | 3;
      const completes =
        Boolean(recipe && !evolutions.includes(recipe.id)) &&
        partner !== undefined &&
        ((nextLv === 3 && levels[partner] >= 1) || (levels[partner] === 3 && nextLv >= 1));
      out.push({
        id,
        kind: id === 'rapid' || id === 'turret' || id === 'multi' || id === 'rain' ? 'grow' : 'reduce',
        nextLevel: nextLv,
        partner,
        completesEvolution: completes || undefined,
      });
    }

    // 進化条件を満たしていれば金の 4 枚目を必ず追加！
    for (const rec of EVO_RECIPES) {
      if (evolutions.includes(rec.id)) continue;
      const la = levels[rec.a];
      const lb = levels[rec.b];
      if ((la >= 3 && lb >= 1) || (lb >= 3 && la >= 1)) {
        out.push({ id: rec.id, kind: 'evolve', nextLevel: 1 });
        break;
      }
    }

    return out;
  }

  function openOffer(events: ArcadeEvent[]): void {
    const list = buildOffers();
    if (!list.length) return;
    offers = list;
    chooseLeftSeconds = 6.0;
    phase = 'choosing';
    events.push({ tick, kind: 'offer', weight: 2 });
  }

  function applyPick(index: number, events: ArcadeEvent[]): boolean {
    if (phase !== 'choosing' || !offers || index < 0 || index >= offers.length) return false;
    const offer = offers[index]!;
    if (offer.kind === 'evolve') {
      const evo = offer.id as EvolutionId;
      if (!evolutions.includes(evo)) evolutions.push(evo);
      events.push({ tick, kind: 'evolve', weight: 3, card: evo });
      syncTurrets();
    } else {
      const cid = offer.id as CardId;
      levels[cid] = Math.min(3, levels[cid] + 1) as CardLevel;
      events.push({ tick, kind: 'pick', weight: 2, card: cid });
      if (cid === 'turret') syncTurrets();
    }
    offers = null;
    chooseLeftSeconds = null;
    phase = 'playing';
    gaugePicked++;
    gaugeValue = 0;
    gaugeReady = false;
    gaugeAssist = false;
    sinceLastCardSec = 0;
    const table = [10, 16, 22, 30, 38, 46, 56, 66];
    gaugeNeed = gaugePicked < table.length ? table[gaugePicked]! : 66 + (gaugePicked - table.length + 1) * 12;
    return true;
  }

  function fireHand(angle: number, events: ArcadeEvent[]): void {
    const count = levels.multi > 0 ? 2 + levels.multi : 1;
    const spread = 0.22;
    const tier = nextQueue[0];
    const isComet = nextIsComet;
    nextQueue = [nextQueue[1], drawNextTier()];
    nextIsComet = false;

    for (let i = 0; i < count; i++) {
      const off = count === 1 ? 0 : (i - (count - 1) / 2) * spread;
      const a = angle + off;
      const sx = Math.cos(a) * LAUNCH_RADIUS;
      const sy = Math.sin(a) * LAUNCH_RADIUS;
      const speed = 340;
      spawnBody(
        tier,
        sx,
        sy,
        -Math.cos(a) * speed,
        -Math.sin(a) * speed,
        'hand',
        isComet && i === Math.floor(count / 2),
      );
    }

    stats.shots++;
    const rate = levels.rapid === 3 ? 9 : levels.rapid === 2 ? 7 : levels.rapid === 1 ? 5 : 4;
    cooldownLeftSeconds = 1 / rate;
    events.push({
      tick,
      kind: 'shot',
      weight: 1,
      x: Math.cos(angle) * LAUNCH_RADIUS,
      y: Math.sin(angle) * LAUNCH_RADIUS,
      tier,
      auto: false,
    });
  }

  function spawnHole(events: ArcadeEvent[], forcedPos?: { x: number; y: number }): void {
    const a = rand() * TAU;
    const dist = 125 + rand() * 55;
    const x = forcedPos ? forcedPos.x : Math.cos(a) * dist;
    const y = forcedPos ? forcedPos.y : Math.sin(a) * dist;
    const scale = levels.hole >= 2 ? 1.3 : 1;
    holes.push({
      id: nextHoleId++,
      x,
      y,
      radius: 36 * scale,
      pullRadius: 180 * scale,
      stage: 'opening',
      leftSeconds: 0.4,
      eaten: 0,
      bank: 0,
      frenzy: 0,
      maxTier: 2,
    });
    events.push({ tick, kind: 'holeOpen', weight: 2, x, y });
  }

  function triggerSlam(events: ArcadeEvent[]): boolean {
    if (phase !== 'playing' || slamCharge < slamMax) return false;
    slamCharge = 0;
    slamActiveLeft = 1.15;
    heat = Math.max(0, heat - 35);
    stats.slams++;
    events.push({ tick, kind: 'slam', weight: 3, x: 0, y: 0, by: 'slam' });
    addGauge(3, events);
    return true;
  }

  function pendingEventsQueue(): ArcadeEvent[] {
    const out = queuedInputEvents.splice(0, queuedInputEvents.length);
    return out;
  }
  const queuedInputEvents: ArcadeEvent[] = [];

  function input(cmd: ArcadeInput): boolean {
    inputLog.push({ tick, input: cmd });
    if (cmd.kind === 'pick') {
      return applyPick(cmd.index, queuedInputEvents);
    }
    if (phase !== 'playing') return false;

    if (cmd.kind === 'aim') {
      const wasNull = aimAngle === null;
      aimAngle = cmd.angle;
      if (wasNull && cmd.angle !== null && cooldownLeftSeconds <= 0) {
        fireHand(cmd.angle, queuedInputEvents);
      }
      return true;
    }

    if (cmd.kind === 'tap') {
      // ブラックホールが開いていれば連打で +8% 拡大＆上限上昇！
      if (holes.length > 0) {
        for (const h of holes) {
          if (h.stage !== 'eating') continue;
          h.radius = Math.min(88, h.radius * 1.08);
          h.pullRadius = Math.min(310, h.pullRadius * 1.05);
          h.frenzy = Math.min(1, h.frenzy + 0.35);
          h.maxTier = Math.min(6, h.maxTier + 1) as Tier;
          queuedInputEvents.push({ tick, kind: 'holeMash', weight: 2, x: h.x, y: h.y });
        }
      }
      return true;
    }

    if (cmd.kind === 'slam') {
      return triggerSlam(queuedInputEvents);
    }

    return false;
  }

  function stepShowcase(events: ArcadeEvent[]): void {
    const elapsed = duration - timeLeftSeconds;
    // 自動照準をゆっくり回転させながら撃つ
    if (phase === 'playing') {
      aimAngle = -Math.PI / 2 + Math.sin(elapsed * 1.4) * 1.1;
    }

    if (showcaseStep === 0 && elapsed >= 1.2) {
      showcaseStep = 1;
      // 3 連鎖を起こす演出
      events.push({
        tick,
        kind: 'merge',
        weight: 2,
        x: 45,
        y: -70,
        tier: 2,
        resultTier: 3,
        chain: 3,
        points: 18500,
        fromPoints: [
          { x: 10, y: -95 },
          { x: 75, y: -48 },
        ],
      });
      events.push({
        tick,
        kind: 'chainEnd',
        weight: 2,
        x: 45,
        y: -70,
        chain: 3,
        points: 24800,
      });
      score += 24800;
      stats.maxChain = Math.max(stats.maxChain, 3);
      nextIsComet = true;
    }

    if (showcaseStep === 1 && elapsed >= 2.8) {
      showcaseStep = 2;
      // ブラックホール出現！
      spawnHole(events, { x: -110, y: -85 });
    }

    if (showcaseStep === 2 && holes.length > 0 && elapsed >= 3.4 && elapsed < 6.4 && tick % 28 === 0) {
      // 連打して穴がぐんぐん跳ねて大きくなる
      input({ kind: 'tap' });
    }

    if (showcaseStep === 2 && elapsed >= 7.6) {
      showcaseStep = 3;
      // 進化の金カード付き 4 枚カード選択を開く！
      offers = [
        { id: 'rapid', kind: 'grow', nextLevel: 3, partner: 'magnet', completesEvolution: true },
        { id: 'laser', kind: 'reduce', nextLevel: 3, partner: 'multi' },
        { id: 'hole', kind: 'reduce', nextLevel: 2, partner: 'rain' },
        { id: 'gatling', kind: 'evolve', nextLevel: 1 },
      ];
      chooseLeftSeconds = 6.0;
      phase = 'choosing';
      events.push({ tick, kind: 'offer', weight: 2 });
    }

    if (showcaseStep === 3 && phase === 'choosing' && chooseLeftSeconds !== null && chooseLeftSeconds <= 3.4) {
      showcaseStep = 4;
      applyPick(3, events); // 金の進化カードを選択！
      slamCharge = slamMax;
    }

    if (showcaseStep === 4 && elapsed >= 9.6) {
      showcaseStep = 5;
      triggerSlam(events);
    }

    if (showcaseStep === 5 && elapsed >= 12.2) {
      showcaseStep = 6;
      // 超新星！
      score += 450000;
      stats.supernovas++;
      events.push({ tick, kind: 'supernova', weight: 4, x: 0, y: -72, tier: 8, points: 450000 });
    }

    if (showcaseStep === 6 && elapsed >= 14.5) {
      showcaseStep = 7;
      // 残り 4 秒へ飛ばして締めへスムーズにつなぐ
      timeLeftSeconds = 3.2;
      events.push({ tick, kind: 'lastTen', weight: 2 });
    }
  }

  // ── 大群とボス（見本） ──
  let climaxTime = 0;
  let swarm: { stage: 'warning' | 'active'; leftSeconds: number; angle: number | null } | null = null;
  let boss: BossView | null = null;
  let bossHitAt = 0;

  function stepClimax(events: ArcadeEvent[]): void {
    const before = climaxTime;
    climaxTime += DT;
    const at = (t: number): boolean => before < t && climaxTime >= t;
    aimAngle = -Math.PI / 2 + Math.sin(climaxTime * 1.3) * 1.3;
    if (at(1)) {
      swarm = { stage: 'warning', leftSeconds: 1.5, angle: -0.5 };
      events.push({ tick, kind: 'swarmWarn', weight: 3 });
    }
    if (at(2.5)) {
      swarm = { stage: 'active', leftSeconds: 2.4, angle: -0.5 };
      events.push({ tick, kind: 'swarmStart', weight: 3 });
    }
    if (swarm) swarm.leftSeconds = Math.max(0, swarm.leftSeconds - DT);
    if (swarm?.stage === 'active' && tick % 5 === 0 && bodies.length < 92) {
      const a = -0.5 + (rand() - 0.5) * 1.3;
      const d = LAUNCH_RADIUS + 90 + rand() * 120;
      const v = 420 + rand() * 180;
      spawnBody(Math.floor(rand() * 4) as Tier, Math.cos(a) * d, Math.sin(a) * d, -Math.cos(a) * v, -Math.sin(a) * v, 'auto');
    }
    if (at(4.9)) {
      swarm = null;
      events.push({ tick, kind: 'swarmEnd', weight: 1 });
    }
    if (at(6)) {
      boss = { x: 560, y: -430, radius: 150, hp: 100, maxHp: 100, stage: 'warning', leftSeconds: 9, index: 1 };
      events.push({ tick, kind: 'bossWarn', weight: 3 });
    }
    if (!boss) return;
    const k = Math.min(1, Math.max(0, (climaxTime - 6.4) / 3.4));
    boss = { ...boss, x: 560 - 330 * k, y: -430 + 260 * k, leftSeconds: Math.max(0, boss.leftSeconds - DT) };
    if (at(7.6)) {
      boss = { ...boss, stage: 'active' };
      events.push({ tick, kind: 'bossAppear', weight: 3, x: boss.x, y: boss.y });
    }
    if (boss.stage === 'active' && climaxTime > 8 && climaxTime - bossHitAt > 0.13) {
      bossHitAt = climaxTime;
      const a = 2.4 + (rand() - 0.5) * 1.9;
      const hp = Math.max(0, boss.hp - 2.6);
      boss = { ...boss, hp };
      events.push({ tick, kind: 'bossHit', weight: 1, x: boss.x + Math.cos(a) * boss.radius, y: boss.y + Math.sin(a) * boss.radius, ratio: hp / 100, points: 30000 });
      if (hp <= 0) boss = { ...boss, stage: 'breaking', leftSeconds: 0.5 };
    } else if (boss.stage === 'breaking' && boss.leftSeconds <= 0) {
      events.push({ tick, kind: 'bossBreak', weight: 4, x: boss.x, y: boss.y, points: 3_450_000 });
      score += 3_450_000;
      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i]!;
        if (Math.hypot(b.x - boss.x, b.y - boss.y) > 330 || b.tier > 5) continue;
        events.push({ tick, kind: 'destroy', weight: 1, x: b.x, y: b.y, tier: b.tier, points: 4000, by: 'missile' });
        bodies.splice(i, 1);
      }
      boss = null;
    }
  }

  /** 速さを測る見本: 80 個の山に、さらに大群 30 個が外を飛ぶ */
  function stepStress(): void {
    if (tick === 60) {
      swarm = { stage: 'active', leftSeconds: 99, angle: null };
      for (let i = 0; i < 30; i++) spawnBody((i % 4) as Tier, 0, 0, 0, 0, 'auto');
    }
    for (let i = 80; i < bodies.length; i++) {
      const b = bodies[i]!;
      const u = (tick / 200 + i * 0.137) % 1;
      const a = i * 2.4;
      const d = 640 - u * 320;
      b.x = Math.cos(a) * d;
      b.y = Math.sin(a) * d;
      b.vx = -Math.cos(a) * 520;
      b.vy = -Math.sin(a) * 520;
    }
  }

  function step(): readonly ArcadeEvent[] {
    tick++;
    const events = pendingEventsQueue();

    if (phase === 'over') return events;

    if (phase === 'choosing') {
      if (chooseLeftSeconds !== null) {
        chooseLeftSeconds = Math.max(0, chooseLeftSeconds - DT);
        if (mode === 'showcase') stepShowcase(events);
        if (chooseLeftSeconds === 0 && offers && offers.length > 0) {
          applyPick(Math.floor(offers.length / 2), events);
        }
      }
      return events;
    }

    if (phase === 'finale') {
      finaleEatTimer -= DT;
      // 残りの星を核へ渦を巻いて引き寄せ、1 個ずつ点にする
      for (const b of bodies) {
        const dx = -b.x;
        const dy = -b.y;
        const d = Math.hypot(dx, dy) || 1;
        b.vx = (dx / d) * 380 - (dy / d) * 140;
        b.vy = (dy / d) * 380 + (dx / d) * 140;
        b.x += b.vx * DT;
        b.y += b.vy * DT;
      }
      if (finaleEatTimer <= 0 && bodies.length > 0) {
        const eaten = bodies.pop()!;
        const pts = BASE_POINTS[eaten.tier]!;
        score += pts;
        events.push({ tick, kind: 'finaleEat', weight: 4, x: eaten.x, y: eaten.y, tier: eaten.tier, points: pts });
        finaleEatTimer = Math.max(0.04, 2.2 / Math.max(10, bodies.length + 12));
      }
      if (bodies.length === 0) {
        phase = 'over';
        events.push({ tick, kind: 'over', weight: 4 });
      }
      return events;
    }

    // ── playing フェーズ ──
    if (mode !== 'stress') {
      timeLeftSeconds = Math.max(0, timeLeftSeconds - DT);
      sinceLastCardSec += DT;
    }

    if (mode === 'climax') stepClimax(events);
    if (mode === 'stress') stepStress();

    if (mode === 'showcase') {
      stepShowcase(events);
      if (phase !== 'playing') return events;
    }

    // 残り 10 秒合図・締め突入
    if (!lastTenSent && timeLeftSeconds <= 10 && timeLeftSeconds > 0) {
      lastTenSent = true;
      events.push({ tick, kind: 'lastTen', weight: 2 });
    }
    if (timeLeftSeconds <= 0) {
      phase = 'finale';
      holes.length = 0;
      missiles.length = 0;
      finaleEatTimer = 0.12;
      events.push({ tick, kind: 'finaleStart', weight: 4 });
      return events;
    }

    // 35 秒最長歯止めアシスト
    if (mode === 'play' && sinceLastCardSec >= 25 && !gaugeReady && timeLeftSeconds > 8) {
      gaugeAssist = true;
      addGauge((gaugeNeed / 10) * DT, events);
    }
    if (mode === 'play' && gaugePicked === 0 && sinceLastCardSec >= 14 && !gaugeReady) {
      addGauge(gaugeNeed, events);
    }

    // 手の発射（押しっぱなし連射）
    if (cooldownLeftSeconds > 0) cooldownLeftSeconds = Math.max(0, cooldownLeftSeconds - DT);
    if (aimAngle !== null && cooldownLeftSeconds <= 0 && mode !== 'stress') {
      fireHand(aimAngle, events);
    }

    // 虹の彗星周期
    cometTimer -= DT;
    if (cometTimer <= 0) {
      cometTimer = 13;
      nextIsComet = true;
    }

    // 連鎖合計の確定タイマー
    if (chainFlushTimer > 0) {
      chainFlushTimer -= DT;
      if (chainFlushTimer <= 0 && chainPointsPending > 0) {
        events.push({
          tick,
          kind: 'chainEnd',
          weight: chainMaxPending >= 2 ? 2 : 1,
          x: chainLastX,
          y: chainLastY,
          chain: chainMaxPending,
          points: chainPointsPending,
        });
        chainPointsPending = 0;
        chainMaxPending = 0;
      }
    }

    // 砲台更新
    for (let i = 0; i < turrets.length; i++) {
      const t = turrets[i]!;
      t.angle = (t.angle + DT * (evolutions.includes('fortress') ? 0.65 : 0.4)) % TAU;
      t.aim = t.angle + Math.PI;
      t.cooldown -= DT;
      if (t.cooldown <= 0 && !overLimit && bodies.length < 76 && mode !== 'stress') {
        t.cooldown = t.interval;
        const sx = Math.cos(t.angle) * LAUNCH_RADIUS;
        const sy = Math.sin(t.angle) * LAUNCH_RADIUS;
        const tier = drawNextTier();
        spawnBody(tier, sx, sy, Math.cos(t.aim) * 320, Math.sin(t.aim) * 320, 'auto');
        stats.autoShots++;
        events.push({ tick, kind: 'shot', weight: 1, x: sx, y: sy, tier, auto: true });
      }
    }

    // 星の雨
    if (levels.rain > 0 && !overLimit && mode !== 'stress') {
      rainTimer -= DT;
      if (rainTimer <= 0) {
        rainTimer = levels.rain === 3 ? 6 : levels.rain === 2 ? 8 : 10;
        const count = levels.rain === 3 ? 12 : levels.rain === 2 ? 9 : 6;
        for (let i = 0; i < count && bodies.length < 78; i++) {
          const a = rand() * TAU;
          spawnBody(0, Math.cos(a) * LAUNCH_RADIUS, Math.sin(a) * LAUNCH_RADIUS, -Math.cos(a) * 280, -Math.sin(a) * 280, 'auto');
        }
      }
    }

    // 回転光線更新＋外側 Tier3 以下の刈り取り
    const laserCount = levels.laser >= 3 ? 4 : levels.laser === 2 ? 2 : levels.laser === 1 ? 1 : 0;
    const laserSpeed = levels.laser >= 2 ? TAU / 3 : TAU / 4;
    laserAngle = (laserAngle + laserSpeed * DT) % TAU;
    if (laserCount > 0 && mode !== 'stress') {
      for (let bi = bodies.length - 1; bi >= 0; bi--) {
        const b = bodies[bi]!;
        if (b.tier > 3) continue;
        const dist = Math.hypot(b.x, b.y);
        if (dist < 200 || dist > 350) continue;
        const ba = Math.atan2(b.y, b.x);
        for (let li = 0; li < laserCount; li++) {
          const la = laserAngle + (li * TAU) / laserCount;
          const diff = Math.abs(Math.atan2(Math.sin(ba - la), Math.cos(ba - la)));
          if (diff < 0.08) {
            const pts = Math.round(BASE_POINTS[b.tier]! * 0.4);
            score += pts;
            stats.destroyed++;
            events.push({ tick, kind: 'destroy', weight: 1, x: b.x, y: b.y, tier: b.tier, points: pts, by: 'laser' });
            bodies.splice(bi, 1);
            break;
          }
        }
      }
    }

    // 追尾弾発射・追尾・爆破
    if (levels.missile > 0 || evolutions.includes('fortress')) {
      missileTimer -= DT;
      if (missileTimer <= 0 && mode !== 'stress') {
        missileTimer = 2.6;
        const count = levels.missile >= 3 ? 3 : levels.missile === 2 ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const target = bodies
            .filter((b) => b.tier <= 3)
            .sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y))[k];
          if (!target) break;
          const a = rand() * TAU;
          missiles.push({
            id: nextMissileId++,
            x: Math.cos(a) * (CORE_RADIUS + 14),
            y: Math.sin(a) * (CORE_RADIUS + 14),
            vx: Math.cos(a) * 240,
            vy: Math.sin(a) * 240,
            targetId: target.id,
            age: 0,
          });
        }
      }
    }
    for (let i = missiles.length - 1; i >= 0; i--) {
      const m = missiles[i]!;
      m.age += DT;
      if (mode === 'stress') {
        const a = Math.atan2(m.y, m.x) + DT * 1.4;
        const r = 240;
        m.x = Math.cos(a) * r;
        m.y = Math.sin(a) * r;
        m.vx = -Math.sin(a) * 280;
        m.vy = Math.cos(a) * 280;
        continue;
      }
      const tgt = bodies.find((b) => b.id === m.targetId) ?? bodies.find((b) => b.tier <= 3);
      if (!tgt || m.age > 4) {
        missiles.splice(i, 1);
        continue;
      }
      const dx = tgt.x - m.x;
      const dy = tgt.y - m.y;
      const d = Math.hypot(dx, dy) || 1;
      m.vx += ((dx / d) * 480 - m.vx) * Math.min(1, DT * 7);
      m.vy += ((dy / d) * 480 - m.vy) * Math.min(1, DT * 7);
      m.x += m.vx * DT;
      m.y += m.vy * DT;
      if (d < tgt.radius + 14) {
        const pts = Math.round(BASE_POINTS[tgt.tier]! * 0.5);
        score += pts;
        stats.destroyed++;
        events.push({ tick, kind: 'destroy', weight: 1, x: tgt.x, y: tgt.y, tier: tgt.tier, points: pts, by: 'missile' });
        if (levels.missile >= 3) {
          events.push({ tick, kind: 'explosion', weight: 2, x: tgt.x, y: tgt.y, by: 'missile' });
        }
        const idx = bodies.indexOf(tgt);
        if (idx >= 0) bodies.splice(idx, 1);
        missiles.splice(i, 1);
      }
    }

    // ブラックホール出現・吸引・爆発
    if (mode === 'play') {
      holeTimer -= DT;
      if (holeTimer <= 0 && holes.length === 0) {
        holeTimer = levels.hole > 0 ? 25 : 40;
        spawnHole(events);
        if (levels.hole >= 3) spawnHole(events);
      }
    }
    for (let hi = holes.length - 1; hi >= 0; hi--) {
      const h = holes[hi]!;
      h.frenzy = Math.max(0, h.frenzy - DT * 0.9);
      if (mode === 'stress') continue;
      h.leftSeconds -= DT;

      if (h.stage === 'opening' && h.leftSeconds <= 0) {
        h.stage = 'eating';
        h.leftSeconds = 4.0;
      } else if (h.stage === 'eating') {
        for (let bi = bodies.length - 1; bi >= 0; bi--) {
          const b = bodies[bi]!;
          if (b.tier > h.maxTier) continue;
          const dx = h.x - b.x;
          const dy = h.y - b.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < h.pullRadius) {
            const pull = 2800 * (1 - d / h.pullRadius);
            b.vx += ((dx / d) * pull - (dy / d) * 420) * DT;
            b.vy += ((dy / d) * pull + (dx / d) * 420) * DT;
            if (d < h.radius + b.radius * 0.5) {
              h.eaten++;
              h.bank += BASE_POINTS[b.tier]!;
              h.radius = Math.min(92, h.radius + 1.8);
              events.push({ tick, kind: 'holeEat', weight: 2, x: h.x, y: h.y, tier: b.tier, count: h.eaten });
              bodies.splice(bi, 1);
            }
          }
        }
        if (h.leftSeconds <= 0) {
          h.stage = 'collapsing';
          h.leftSeconds = 0.3;
          events.push({ tick, kind: 'holeCollapse', weight: 2, x: h.x, y: h.y });
        }
      } else if (h.stage === 'collapsing' && h.leftSeconds <= 0) {
        const mult = Math.min(4, 1 + h.eaten * 0.1);
        const total = Math.round(h.bank * mult);
        score += total;
        stats.holeBest = Math.max(stats.holeBest, h.eaten);
        events.push({ tick, kind: 'holeBurst', weight: 3, x: h.x, y: h.y, points: total, count: h.eaten, by: 'hole' });
        addGauge(3, events);
        holes.splice(hi, 1);
      }
    }

    // 重力磁石リンク・大技重力崩壊
    if (slamActiveLeft > 0) slamActiveLeft = Math.max(0, slamActiveLeft - DT);
    magnetLinks = [];
    const pullRange = slamActiveLeft > 0 ? 190 : levels.magnet === 3 ? 160 : levels.magnet === 2 ? 100 : levels.magnet === 1 ? 60 : 0;
    if (pullRange > 0) {
      for (let i = 0; i < bodies.length && magnetLinks.length < 8; i++) {
        const a = bodies[i]!;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j]!;
          if (a.tier !== b.tier) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const gap = Math.hypot(dx, dy) - (a.radius + b.radius);
          if (gap > 0 && gap < pullRange) {
            magnetLinks.push({ a: a.id, b: b.id });
            if (mode !== 'stress') {
              const dist = Math.hypot(dx, dy) || 1;
              const f = slamActiveLeft > 0 ? 2600 : 1200;
              a.vx += (dx / dist) * f * DT;
              a.vy += (dy / dist) * f * DT;
              b.vx -= (dx / dist) * f * DT;
              b.vy -= (dy / dist) * f * DT;
            }
            break;
          }
        }
      }
    }

    // 物理更新（stress モードは位置を安定させて 80 個維持）
    if (mode !== 'stress') {
      const gravMult = slamActiveLeft > 0 ? 2.4 : 1;
      for (const b of bodies) {
        const d = Math.hypot(b.x, b.y) || 1;
        b.vx += (-b.x / d) * GRAVITY * gravMult * DT;
        b.vy += (-b.y / d) * GRAVITY * gravMult * DT;
        b.vx *= Math.exp(-1.4 * DT);
        b.vy *= Math.exp(-1.4 * DT);
        b.x += b.vx * DT;
        b.y += b.vy * DT;
      }

      // 核との衝突解消＋天体同士の合体／押し戻し
      const mergedIds = new Set<number>();
      for (let iter = 0; iter < 4; iter++) {
        for (const b of bodies) {
          const d = Math.hypot(b.x, b.y) || 0.001;
          const minD = CORE_RADIUS + b.radius;
          if (d < minD) {
            const nx = b.x / d;
            const ny = b.y / d;
            b.x = nx * minD;
            b.y = ny * minD;
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx -= nx * vn * 1.1;
              b.vy -= ny * vn * 1.1;
            }
            b.vx *= 0.92;
            b.vy *= 0.92;
          }
        }

        for (let i = 0; i < bodies.length; i++) {
          const a = bodies[i]!;
          if (mergedIds.has(a.id)) continue;
          for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j]!;
            if (mergedIds.has(b.id)) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy) || 0.001;
            const minD = a.radius + b.radius;
            if (d >= minD) continue;

            // 虹の彗星が当たった場合: 半径 190 以内の同じ星を最大 4 個まとめて合体！
            if (a.comet || b.comet) {
              const other = a.comet ? b : a;
              const comet = a.comet ? a : b;
              const hits = bodies.filter(
                (c) => !mergedIds.has(c.id) && c.id !== comet.id && c.tier === other.tier && Math.hypot(c.x - other.x, c.y - other.y) <= 190,
              ).slice(0, 4);
              mergedIds.add(comet.id);
              const fromPts = hits.map((h) => ({ x: h.x, y: h.y }));
              for (const h of hits) mergedIds.add(h.id);
              const nextTier = Math.min(8, other.tier + 1) as Tier;
              spawnBody(nextTier, other.x, other.y, 0, 0, 'merge');
              const pts = BASE_POINTS[other.tier]! * hits.length;
              score += pts;
              stats.merges += hits.length;
              events.push({
                tick,
                kind: 'cometHit',
                weight: 2,
                x: other.x,
                y: other.y,
                tier: other.tier,
                resultTier: nextTier,
                points: pts,
                fromPoints: fromPts,
              });
              addGauge(2, events);
              break;
            }

            if (a.tier === b.tier) {
              mergedIds.add(a.id);
              mergedIds.add(b.id);
              const mx = (a.x + b.x) * 0.5;
              const my = (a.y + b.y) * 0.5;
              stats.merges++;

              if (a.tier === 8) {
                const pts = BASE_POINTS[8]!;
                score += pts;
                stats.supernovas++;
                heat = Math.max(0, heat - 40);
                events.push({ tick, kind: 'supernova', weight: 4, x: mx, y: my, tier: 8, points: pts });
                addGauge(4, events);
                break;
              }

              const nextTier = (a.tier + 1) as Tier;
              const isHandChain = a.from === 'hand' || b.from === 'hand' || a.chainUntilTick >= tick || b.chainUntilTick >= tick;
              const chain = isHandChain ? Math.min(8, Math.max(a.chainDepth, b.chainDepth) + 1) : 1;
              const child = spawnBody(nextTier, mx, my, (a.vx + b.vx) * 0.3, (a.vy + b.vy) * 0.3, 'merge');
              child.chainDepth = chain;
              child.chainUntilTick = tick + Math.round(ARCADE_TICK_HZ * 1.4);

              const mult = 1 + (chain - 1) * 0.5;
              const pts = Math.round(BASE_POINTS[a.tier]! * mult);
              score += pts;
              stats.maxChain = Math.max(stats.maxChain, chain);
              slamCharge = Math.min(slamMax, slamCharge + Math.min(4, chain));
              if (slamCharge === slamMax) {
                events.push({ tick, kind: 'slamReady', weight: 2 });
              }

              chainPointsPending += pts;
              chainMaxPending = Math.max(chainMaxPending, chain);
              chainLastX = mx;
              chainLastY = my;
              chainFlushTimer = 0.48;

              events.push({
                tick,
                kind: 'merge',
                weight: chain >= 2 ? 2 : 1,
                x: mx,
                y: my,
                tier: a.tier,
                resultTier: nextTier,
                points: pts,
                chain,
                fromPoints: [
                  { x: a.x, y: a.y },
                  { x: b.x, y: b.y },
                ],
              });
              addGauge(isHandChain ? Math.min(5, chain) : 0.5, events);
              break;
            }

            // 押し戻し
            const nx = dx / d;
            const ny = dy / d;
            const overlap = (minD - d) * 0.5;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;
          }
        }
      }

      if (mergedIds.size > 0) {
        for (let i = bodies.length - 1; i >= 0; i--) {
          if (mergedIds.has(bodies[i]!.id)) bodies.splice(i, 1);
        }
      }

      // 限界リング判定と熱量・暴走（overdrive）
      let anyOver = false;
      for (const b of bodies) {
        const grace = tick - b.bornTick < ARCADE_TICK_HZ * 1.1;
        b.overLimit = !grace && Math.hypot(b.x, b.y) + b.radius > LIMIT_RADIUS;
        if (b.overLimit) anyOver = true;
      }
      if (anyOver && !overLimit) events.push({ tick, kind: 'overLimitStart', weight: 2 });
      if (!anyOver && overLimit) events.push({ tick, kind: 'overLimitEnd', weight: 1 });
      overLimit = anyOver;

      if (overLimit) {
        heat = Math.min(100, heat + 20 * DT);
      } else {
        heat = Math.max(0, heat - 14 * DT);
      }
      if (heat >= 100) {
        heat = 50;
        score = Math.round(score * 0.9);
        stats.overdrives++;
        for (let i = bodies.length - 1; i >= 0; i--) {
          if (bodies[i]!.overLimit) {
            score += Math.round(BASE_POINTS[bodies[i]!.tier]! * 0.3);
            bodies.splice(i, 1);
          }
        }
        events.push({ tick, kind: 'overdrive', weight: 3, x: 0, y: 0, by: 'overdrive' });
      }
    }

    return events;
  }

  function snapshot(): ArcadeSnapshot {
    const laserCount = levels.laser >= 3 ? 4 : levels.laser === 2 ? 2 : levels.laser === 1 ? 1 : 0;
    const laserWidth = levels.laser >= 3 || evolutions.includes('starfan') ? 20 : 12;
    const lasers = Array.from({ length: laserCount }, (_, i) => ({
      angle: laserAngle + (i * TAU) / laserCount,
      inner: CORE_RADIUS + 20,
      outer: LIMIT_RADIUS + 26,
      width: laserWidth,
    }));

    return {
      tick,
      phase,
      seed,
      timeLeftSeconds,
      score,
      heat,
      overLimit,
      bodies: bodies.map<ArcadeBody>((b) => ({
        id: b.id,
        tier: b.tier,
        x: b.x,
        y: b.y,
        vx: b.vx,
        vy: b.vy,
        radius: b.radius,
        bornTick: b.bornTick,
        overLimit: b.overLimit,
        comet: b.comet,
        from: b.from,
      })),
      next: [nextQueue[0], nextQueue[1]],
      nextIsComet,
      aimAngle,
      cooldownLeftSeconds,
      gauge: {
        value: gaugeValue,
        need: gaugeNeed,
        ready: gaugeReady,
        picked: gaugePicked,
        assist: gaugeAssist,
      },
      levels: { ...levels },
      evolutions: [...evolutions],
      offers: offers ? [...offers] : null,
      chooseLeftSeconds,
      slam: { charge: slamCharge, max: slamMax, activeLeftSeconds: slamActiveLeft },
      turrets: turrets.map((t) => ({
        angle: t.angle,
        aim: t.aim,
        chargedRatio: Math.max(0, Math.min(1, 1 - t.cooldown / t.interval)),
      })),
      lasers,
      missiles: missiles.map((m) => ({
        id: m.id,
        x: m.x,
        y: m.y,
        vx: m.vx,
        vy: m.vy,
        targetId: m.targetId,
      })),
      magnetLinks: [...magnetLinks],
      boss,
      swarm: swarm ? { ...swarm } : null,
      holes: holes.map<HoleView>((h) => ({
        id: h.id,
        x: h.x,
        y: h.y,
        radius: h.radius,
        pullRadius: h.pullRadius,
        stage: h.stage,
        leftSeconds: h.leftSeconds,
        eaten: h.eaten,
        bank: h.bank,
        frenzy: h.frenzy,
        maxTier: h.maxTier,
      })),
      stats: { ...stats },
    };
  }

  return {
    snapshot,
    input,
    step,
    log: () => [...inputLog],
  };
}
