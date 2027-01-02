// dev/arcade.html 用の起動スクリプト。
// ?booth=1 は置きっぱなしのブース用、?seed=7&from=150 は 150 秒目から（見せ場の確かめ用）。
// 本物の計算と音をつなぐ。?mode=showcase / climax / stress は見本の計算（演出と速さの確かめ用）。
import { mountArcadeApp, type ArcadeAppHandle } from '../app';
import { createArcadeSim } from '../sim';
import { createArcadeSound, inspectArcadeSound } from '../sound';
import type { ArcadeSim, ArcadeSound } from '../types';
import { createFakeArcadeSim } from './fake-sim';

declare global {
  interface Window {
    __ARCADE_APP__?: ArcadeAppHandle;
  }
}

/** 見せ場の確かめ用: 決まった遊び方で先へ進めてから渡す */
function createFrom(seed: number, from: number): ArcadeSim {
  const sim = createArcadeSim(seed);
  for (let k = 0; 180 - sim.snapshot().timeLeftSeconds < from && k < 60_000; k++) {
    if (k % 14 === 0) {
      const s = sim.snapshot();
      if (s.phase === 'choosing' && s.offers) sim.input({ kind: 'pick', index: k % s.offers.length });
      const g = s.boss ?? s.bodies.find((b) => b.tier === s.next[0]);
      sim.input({ kind: 'aim', angle: g ? Math.atan2(g.y, g.x) : k });
      sim.input({ kind: 'tap' });
      if (s.slam.charge >= s.slam.max && k % 98 === 0) sim.input({ kind: 'slam' });
    }
    sim.step();
  }
  sim.input({ kind: 'aim', angle: null });
  return sim;
}

const host = document.getElementById('arcade-app');
if (host) {
  const params = new URLSearchParams(window.location.search);
  const rawMode = params.get('mode');
  const mode = rawMode === 'showcase' || rawMode === 'stress' || rawMode === 'climax' ? rawMode : null;
  const autoStart = params.get('autostart') === '1' || mode !== null;
  const seedParam = Number(params.get('seed'));
  const seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : undefined;
  const from = Number(params.get('from')) || 0;
  const reduced = params.get('reduced') === '1' ? true : undefined;

  let sound: ArcadeSound | null = null;
  window.__ARCADE_APP__ = mountArcadeApp(host, {
    createSim: mode ? (s) => createFakeArcadeSim(s, { mode }) : (s) => (from > 0 && s === seed ? createFrom(s, from) : createArcadeSim(s)),
    createSound: () => (sound = createArcadeSound()),
    isMusicPlaying: () => (sound ? (inspectArcadeSound(sound)?.bgmPlaying ?? false) : false),
    ...(seed === undefined ? {} : { seed }),
    autoStart,
    booth: params.get('booth') === '1',
    perf: params.get('perf') === '1' || mode === 'stress',
    force2d: params.get('draw') === '2d',
    reducedMotion: reduced,
  });
}
