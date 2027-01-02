// 題の後ろで勝手に遊ぶ人。置きっぱなしでも盤面が育ち、爆発し、人を呼ぶ。
import { ARCADE_TICK_HZ, type ArcadeEvent, type ArcadeSim, type ArcadeSnapshot, type CreateArcadeSim } from '../types';

const WARM_TICKS = ARCADE_TICK_HZ * 52;

export class AttractPilot {
  private sim: ArcadeSim | null = null;
  private seed = 20270115;
  private warm = 0;
  private acc = 0;
  private think = 0;
  private aim = -1;
  private n = 1;

  constructor(private readonly create: CreateArcadeSim) {}

  private rand(): number {
    this.n = (Math.imul(this.n, 1103515245) + 12345) & 0x7fffffff;
    return this.n / 0x7fffffff;
  }

  private decide(s: ArcadeSnapshot, sim: ArcadeSim): void {
    if (s.phase === 'choosing' && s.offers) {
      const evo = s.offers.findIndex((o) => o.kind === 'evolve');
      const red = s.offers.findIndex((o) => o.id === 'laser' || o.id === 'missile' || o.id === 'hole');
      sim.input({ kind: 'pick', index: evo >= 0 ? evo : red >= 0 && this.rand() < 0.6 ? red : Math.floor(this.rand() * s.offers.length) });
      return;
    }
    if (s.phase !== 'playing') return;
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
    sim.input({ kind: 'aim', angle: this.aim });
    if (s.holes.length > 0) sim.input({ kind: 'tap' });
    if (s.slam.charge >= s.slam.max && this.rand() < 0.04) sim.input({ kind: 'slam' });
  }

  step(dt: number): { snapshot: ArcadeSnapshot; events: readonly ArcadeEvent[] } {
    if (!this.sim || this.sim.snapshot().phase === 'over' || this.sim.snapshot().phase === 'finale') {
      this.sim = this.create(this.seed);
      this.seed += 77;
      this.warm = WARM_TICKS;
    }
    const sim = this.sim;
    const events: ArcadeEvent[] = [];
    // 始めは見えない所で少し進めて、にぎやかな所から見せる（1 コマ 4 ミリ秒まで）
    const until = performance.now() + 4;
    while (this.warm > 0 && performance.now() < until) {
      for (let i = 0; i < 12; i++) {
        sim.step();
        this.warm--;
      }
      this.decide(sim.snapshot(), sim);
    }
    this.acc = Math.min(0.06, this.acc + dt);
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
