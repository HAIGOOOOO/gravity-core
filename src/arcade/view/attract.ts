// 勝手に遊ぶ人。題の後ろの盤面と、ブースで放っておかれた時の「見せる遊び」の両方で使う。
import { ARCADE_TICK_HZ, type ArcadeEvent, type ArcadeSim, type ArcadeSnapshot, type CreateArcadeSim } from '../types';

export type PilotOptions = Readonly<{
  /** 見えない所で先に進めておく秒 */
  warmSeconds?: number;
  seed?: number;
  /** カードが出てから選ぶまでの秒（見せる時は、札が見える間だけ待つ） */
  pickDelay?: number;
}>;

export class AttractPilot {
  private sim: ArcadeSim | null = null;
  private seed: number;
  private warm = 0;
  private acc = 0;
  private think = 0;
  private aim = -1;
  private n = 1;
  private wait = 0;
  private readonly warmTicks: number;
  private readonly pickDelay: number;

  constructor(
    private readonly create: CreateArcadeSim,
    o: PilotOptions = {},
  ) {
    this.warmTicks = Math.round((o.warmSeconds ?? 52) * ARCADE_TICK_HZ);
    this.seed = o.seed ?? 20270115;
    this.pickDelay = o.pickDelay ?? 0;
  }

  private rand(): number {
    this.n = (Math.imul(this.n, 1103515245) + 12345) & 0x7fffffff;
    return this.n / 0x7fffffff;
  }

  private decide(s: ArcadeSnapshot, sim: ArcadeSim): void {
    if (s.phase === 'choosing' && s.offers) {
      if (this.warm <= 0 && this.wait < this.pickDelay) return;
      this.wait = 0;
      const evo = s.offers.findIndex((o) => o.kind === 'evolve');
      const red = s.offers.findIndex((o) => o.id === 'laser' || o.id === 'missile' || o.id === 'hole');
      sim.input({ kind: 'pick', index: evo >= 0 ? evo : red >= 0 && this.rand() < 0.6 ? red : Math.floor(this.rand() * s.offers.length) });
      return;
    }
    if (s.phase !== 'playing') return;
    if (s.boss?.stage === 'active') {
      this.aim = Math.atan2(s.boss.y, s.boss.x);
    } else {
      let far = -1;
      for (const b of s.bodies) {
        if (b.tier !== s.next[0]) continue;
        const d = Math.hypot(b.x, b.y);
        if (d > far && d < 330) {
          far = d;
          this.aim = Math.atan2(b.y, b.x);
        }
      }
      if (far < 0) this.aim += 0.7;
    }
    sim.input({ kind: 'aim', angle: this.aim });
    if (s.holes.length > 0 || s.boss) sim.input({ kind: 'tap' });
    if (s.slam.charge >= s.slam.max && this.rand() < 0.04) sim.input({ kind: 'slam' });
  }

  /** 次の回へ */
  next(): void {
    this.sim = null;
  }

  /** 見えない所で少しずつ進める（ms まで）。見せられる所まで来たら true */
  prepare(ms: number): boolean {
    if (!this.sim || this.sim.snapshot().phase === 'over' || this.sim.snapshot().phase === 'finale') {
      this.sim = this.create(this.seed);
      this.seed += 77;
      this.warm = this.warmTicks;
      this.acc = this.wait = 0;
    }
    const until = performance.now() + ms;
    while (this.warm > 0 && performance.now() < until) {
      for (let i = 0; i < 12; i++) {
        this.sim.step();
        this.warm--;
      }
      this.decide(this.sim.snapshot(), this.sim);
    }
    return this.warm <= 0;
  }

  /** scale は演出の止まり・遅れ（見せる遊びで使う） */
  step(dt: number, scale = 1): { snapshot: ArcadeSnapshot; events: readonly ArcadeEvent[] } {
    // 始めは見えない所で少し進めて、にぎやかな所から見せる（1 コマ 4 ミリ秒まで）
    this.prepare(4);
    const sim = this.sim!;
    const events: ArcadeEvent[] = [];
    if (sim.snapshot().phase === 'choosing') this.wait += dt;
    this.acc = Math.min(0.06, this.acc + dt * scale);
    while (this.acc >= 1 / ARCADE_TICK_HZ) {
      this.acc -= 1 / ARCADE_TICK_HZ;
      for (const e of sim.step()) events.push(e);
      if (++this.think >= 12 || sim.snapshot().phase === 'choosing') {
        this.think = 0;
        this.decide(sim.snapshot(), sim);
      }
    }
    return { snapshot: sim.snapshot(), events };
  }
}
