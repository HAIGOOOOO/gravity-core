import type { AudioManager, Settings } from '../contracts/app';
import { criticalTones, eventTones, uiTones } from './tones';
import { AUDIO, createRateGate, masterVolume } from './tuning';
import { createVoices } from './voices';

const CRITICAL_REDUCED_INTERVAL_MS = 1600;

const diagnostics = new WeakMap<AudioManager, () => { state: string; voices: number; volume: number; sfx: boolean }>();
const analysers = new WeakMap<AudioManager, () => AnalyserNode | null>();

function systemReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function resolveReducedMotion(settings: Pick<Settings, 'sfx' | 'volume'>, fallback: boolean): boolean {
  if (!('reducedMotion' in settings)) return fallback;
  const raw: unknown = settings.reducedMotion;
  if (typeof raw === 'boolean') return raw;
  if (raw === null) return systemReducedMotion();
  return fallback;
}

export function inspectAudio(manager: AudioManager) {
  return diagnostics.get(manager)?.() ?? { state: 'locked', voices: 0, volume: 0, sfx: false };
}

export function getAudioAnalyser(manager: AudioManager): AnalyserNode | null {
  return analysers.get(manager)?.() ?? null;
}

export function createAudioManager(): AudioManager {
  let context: AudioContext | null = null;
  let voices: ReturnType<typeof createVoices> | null = null;
  let sfx = true;
  let volume = 70;
  let reducedMotion = systemReducedMotion();
  let suspended = false;
  let silenceUntil = 0;
  let criticalActive = false;
  let criticalTimer: ReturnType<typeof globalThis.setInterval> | null = null;
  let criticalTimerInterval = 0;
  const land = createRateGate(AUDIO.landCount, AUDIO.landWindow);

  function available(): boolean {
    return !!context && !!voices && !suspended && sfx && masterVolume(volume) > 0
      && context.state === 'running';
  }

  function criticalIntervalMs(): number {
    return reducedMotion ? CRITICAL_REDUCED_INTERVAL_MS : AUDIO.criticalInterval;
  }

  function stopCriticalTimer(): void {
    if (criticalTimer !== null) {
      globalThis.clearInterval(criticalTimer);
      criticalTimer = null;
      criticalTimerInterval = 0;
    }
  }

  function playCriticalPulse(): void {
    if (!criticalActive || !available() || !context || !voices) {
      stopCriticalTimer();
      return;
    }
    if (context.currentTime < silenceUntil) return;
    voices.play(criticalTones({ reducedMotion }));
  }

  function syncCriticalTimer(playImmediately: boolean): void {
    if (!criticalActive || !available()) {
      stopCriticalTimer();
      return;
    }
    const interval = criticalIntervalMs();
    if (criticalTimer !== null && criticalTimerInterval === interval) return;
    stopCriticalTimer();
    if (playImmediately) playCriticalPulse();
    criticalTimerInterval = interval;
    criticalTimer = globalThis.setInterval(playCriticalPulse, interval);
  }

  const manager: AudioManager = {
    unlock() {
      if (!context) {
        if (typeof globalThis.AudioContext !== 'function') return;
        try {
          context = new AudioContext();
          voices = createVoices(context);
          voices.setVolume(sfx ? masterVolume(volume) : 0);
        } catch {
          context = null;
          voices = null;
          return;
        }
      }
      if (!suspended) {
        void context.resume()
          .then(() => {
            if (!suspended && criticalActive) syncCriticalTimer(false);
          })
          .catch(() => {});
      }
    },
    setSettings(settings) {
      sfx = settings.sfx;
      volume = settings.volume;
      reducedMotion = resolveReducedMotion(settings, reducedMotion);
      const gain = sfx ? masterVolume(volume) : 0;
      voices?.setVolume(gain);
      if (gain === 0) {
        voices?.stop();
        stopCriticalTimer();
      } else if (criticalActive) {
        syncCriticalTimer(false);
      }
    },
    handleEvents(events, snapshot) {
      void snapshot;
      for (const event of events) {
        if (event.kind === 'gameOver') {
          criticalActive = false;
          stopCriticalTimer();
        }
      }
      if (!available() || !context || !voices) return;
      const options = { reducedMotion };
      for (const event of events) {
        if (context.currentTime < silenceUntil && event.kind !== 'supernova' && event.kind !== 'gameOver') continue;
        if (event.kind === 'land' && !land.accept(context.currentTime)) continue;
        if (event.kind === 'supernova') {
          voices.stop();
          voices.duck(0.42, 0.9, 0.8);
          silenceUntil = context.currentTime + AUDIO.novaSilence;
        } else if (event.kind === 'corePulse' && event.corePulsePhase === 'activate') {
          voices.duck(0.55, 0.65, 0.55);
        }
        voices.play(eventTones(event, options));
      }
    },
    setCritical(on) {
      if (!on) {
        criticalActive = false;
        stopCriticalTimer();
        return;
      }
      const wasActive = criticalActive;
      criticalActive = true;
      syncCriticalTimer(!wasActive);
    },
    play(sound) {
      if (!available() || !voices) return;
      voices.play(uiTones(sound, { reducedMotion }));
    },
    suspend() {
      suspended = true;
      stopCriticalTimer();
      voices?.stop();
      land.reset();
      if (context) void context.suspend().catch(() => {});
    },
    resume() {
      suspended = false;
      land.reset();
      if (context) {
        void context.resume()
          .then(() => {
            if (!suspended && criticalActive) syncCriticalTimer(false);
          })
          .catch(() => {});
      }
    },
  };

  diagnostics.set(manager, () => ({
    state: context?.state ?? 'locked',
    voices: voices?.count ?? 0,
    volume: sfx ? masterVolume(volume) : 0,
    sfx,
  }));
  analysers.set(manager, () => voices?.analyser ?? null);
  return manager;
}
