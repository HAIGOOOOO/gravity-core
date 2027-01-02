// dev/arcade.html 用の起動スクリプト。
// 本物の計算と音をつなぐ。?mode=showcase / climax / stress は見本の計算（演出と速さの確かめ用）。
import { mountArcadeApp, type ArcadeAppHandle } from '../app';
import { createArcadeSim } from '../sim';
import { createArcadeSound, inspectArcadeSound } from '../sound';
import type { ArcadeSound } from '../types';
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
  const mode = rawMode === 'showcase' || rawMode === 'stress' || rawMode === 'climax' ? rawMode : null;
  const autoStart = params.get('autostart') === '1' || mode !== null;
  const seedParam = Number(params.get('seed'));
  const seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : undefined;
  const reduced = params.get('reduced') === '1' ? true : undefined;

  let sound: ArcadeSound | null = null;
  window.__ARCADE_APP__ = mountArcadeApp(host, {
    createSim: mode ? (s) => createFakeArcadeSim(s, { mode }) : createArcadeSim,
    createSound: () => (sound = createArcadeSound()),
    isMusicPlaying: () => (sound ? (inspectArcadeSound(sound)?.bgmPlaying ?? false) : false),
    ...(seed === undefined ? {} : { seed }),
    autoStart,
    perf: params.get('perf') === '1' || mode === 'stress',
    force2d: params.get('draw') === '2d',
    reducedMotion: reduced,
  });
}
