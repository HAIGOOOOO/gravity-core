import { describe, expect, it } from 'vitest';
import { createRng } from '../../game/rng';
import { ringIntensity, type Wave, waveIntensity, waveRings } from './waves';

describe('波の前計算', () => {
  it('どの点・どの時刻でも、waveIntensity と同じ明るさになる', () => {
    const rng = createRng(5);
    const r = () => rng();
    for (let n = 0; n < 200; n++) {
      const w = {
        x: (r() - 0.5) * 600,
        y: (r() - 0.5) * 600,
        born: r() * 2,
        life: 0.5 + r() * 2,
        startRadius: (r() - 0.3) * 80,
        speed: (r() - 0.3) * 1000,
        width: 4 + r() * 60,
        strength: r(),
        color: "x",
      } as unknown as Wave;
      const now = r() * 4;
      const rings = waveRings([w], now);
      for (let k = 0; k < 50; k++) {
        const px = (r() - 0.5) * 900;
        const py = (r() - 0.5) * 900;
        const want = waveIntensity(w, now, px, py);
        const got = rings.length ? ringIntensity(rings[0]!, px, py) : 0;
        expect(got).toBeCloseTo(want, 12);
      }
    }
  });
});
