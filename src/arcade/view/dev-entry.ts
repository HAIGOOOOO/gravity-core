// dev/arcade.html 用の起動スクリプト。
// 今は見本の計算（fake-sim.ts）をつなぐ。URL の ?mode=showcase / ?mode=stress / ?autostart=1 で検証モードも開ける。
import { mountArcadeApp, type ArcadeAppHandle } from '../app';
import { createFakeArcadeSim } from './fake-sim';

declare global {
  interface Window {
    __ARCADE_APP__?: ArcadeAppHandle;
  }
}

const host = document.getElementById('arcade-app');
if (host) {
  const params = new URLSearchParams(window.location.search);
  const rawMode = params.get('mode');
  const mode = rawMode === 'showcase' || rawMode === 'stress' ? rawMode : 'play';
  const autoStart = params.get('autostart') === '1' || mode === 'showcase' || mode === 'stress';
  const seedParam = Number(params.get('seed'));
  const seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : 20270102;
  const reduced = params.get('reduced') === '1' ? true : undefined;

  window.__ARCADE_APP__ = mountArcadeApp(host, {
    createSim: (s) => createFakeArcadeSim(s, { mode }),
    seed,
    autoStart,
    reducedMotion: reduced,
  });
}
