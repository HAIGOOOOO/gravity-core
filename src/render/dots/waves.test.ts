import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../contracts/game';
import { BLACK_HOLE_RANGE } from '../../game/constants';
import { flashFromEvent, waveAlive, waveIntensity, wavesFromEvent } from './waves';

function ev(o: Partial<GameEvent> & Pick<GameEvent, 'kind'>): GameEvent {
  return { sequence: 0, tick: 0, x: 0, y: 0, ...o };
}

/** 盤面の角（中心から一番遠い所）。波がここまで届けば「盤面全体」 */
const CORNER = Math.hypot(480, 480);

function reachesCorner(e: GameEvent): boolean {
  const [w] = wavesFromEvent(e, 0);
  if (!w) return false;
  for (let t = 0; t < w.life; t += 0.01) if (waveIntensity(w, t, 480, 480) > 0.05) return true;
  return false;
}

describe('盤面の波', () => {
  it('いちばん小さい合体でも、波は盤面の角まで見える強さで届く', () => {
    expect(reachesCorner(ev({ kind: 'merge', resultTier: 1, chain: 1 }))).toBe(true);
    expect(CORNER).toBeGreaterThan(600);
  });

  it('Tier と連鎖が上がるほど、波は強く、本数が増える', () => {
    const small = wavesFromEvent(ev({ kind: 'merge', resultTier: 1, chain: 1 }), 0);
    const big = wavesFromEvent(ev({ kind: 'merge', resultTier: 6, chain: 1 }), 0);
    const chain = wavesFromEvent(ev({ kind: 'merge', resultTier: 1, chain: 3 }), 0);
    expect(small).toHaveLength(1);
    expect(big[0]!.strength).toBeGreaterThan(small[0]!.strength);
    expect(chain).toHaveLength(2);
    expect(chain[0]!.strength).toBeGreaterThan(small[0]!.strength);
  });

  it('彗星の合体は虹色の波になる', () => {
    const [w] = wavesFromEvent(ev({ kind: 'merge', resultTier: 4, chain: 1, special: 'comet' }), 0);
    expect(w!.color).toBe('rainbow');
  });

  it('ブラックホールが開くと、吸い込む範囲の外から中心へ縮む輪が出る', () => {
    const [w] = wavesFromEvent(ev({ kind: 'special', special: 'blackHole', specialPhase: 'open', x: 30, y: -20 }), 0);
    expect(w!.speed).toBeLessThan(0);
    expect(w!.startRadius).toBe(BLACK_HOLE_RANGE);
    // 始まりは範囲の縁で、時間とともに内側へ
    expect(waveIntensity(w!, 0, 30 + BLACK_HOLE_RANGE, -20)).toBeGreaterThan(0.5);
    expect(waveIntensity(w!, 0.5, 30 + BLACK_HOLE_RANGE, -20)).toBe(0);
  });

  it('超新星とパルサーの脈は盤面全体を光らせ、普通の合体は光らせない', () => {
    expect(flashFromEvent(ev({ kind: 'supernova' }))).toBe(1);
    expect(flashFromEvent(ev({ kind: 'special', specialPhase: 'pulse' }))).toBeGreaterThan(0);
    expect(flashFromEvent(ev({ kind: 'merge', resultTier: 3, chain: 1 }))).toBe(0);
    expect(wavesFromEvent(ev({ kind: 'supernova' }), 0).length).toBeGreaterThanOrEqual(3);
  });

  it('波は寿命が来ると消え、生まれる前は何も光らせない', () => {
    const [w] = wavesFromEvent(ev({ kind: 'merge', resultTier: 2, chain: 1 }), 1);
    expect(waveAlive(w!, 1.1)).toBe(true);
    expect(waveAlive(w!, 1 + w!.life + 0.01)).toBe(false);
    expect(waveIntensity(w!, 0.5, 0, 0)).toBe(0);
  });

  it('弱い着地は波を出さない（小さな揺れで盤面が騒がしくならない）', () => {
    expect(wavesFromEvent(ev({ kind: 'land', impactSpeed: 50 }), 0)).toHaveLength(0);
    expect(wavesFromEvent(ev({ kind: 'land', impactSpeed: 400 }), 0)).toHaveLength(1);
  });
});
