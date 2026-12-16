import type { AudioManager } from '../contracts/app';
import { createSampleEngine, type SampleEngine } from './sampler';
import { AUDIO, masterVolume } from './tuning';

export { createSampleEngine, runOfflineAudit } from './sampler';
export type {
  AuditReport,
  AuditSlotResult,
  SampleEngine,
  SampleEngineOptions,
  SlotSourceKind,
  SlotStatus,
  TriggerOptions,
  TriggerResult,
} from './sampler';
export { AUDIO_SLOTS, DEFAULT_MANIFEST, loadManifest, parseManifest, resolveAudioAssetUrl } from './manifest';
export type { AudioManifest, AudioSlot, FallbackMode, SlotConfig, SlotFallbackProfile, SlotGroup } from './manifest';
export { applyPitchJitter, MAX_SHIFT_SEMITONES, PENTATONIC_SEMITONES, selectMergeVoice, semitonesToRate } from './pentatonic';
export type { MergePitchSelection, MergeSlot } from './pentatonic';
export { createMasterBus, createReverbNode, dbToLinear, DEFAULT_DUCKING, duckingGainAt, generateImpulseSamples } from './dsp';
export type { DuckingParams } from './dsp';

const diagnostics = new WeakMap<
  AudioManager,
  () => { state: string; voices: number; volume: number; sfx: boolean }
>();

export function inspectAudio(manager: AudioManager) {
  return diagnostics.get(manager)?.() ?? { state: 'locked', voices: 0, volume: 0, sfx: false };
}

/** 実音源サンプル再生エンジンを用いた本番用 AudioManager を生成する。 */
export function createAudioManager(): AudioManager {
  let context: AudioContext | null = null;
  let engine: SampleEngine | null = null;
  let sfx = true;
  let volume = 70;
  let suspended = false;
  let critical = false;
  let criticalTimer: ReturnType<typeof setInterval> | null = null;
  let silenceUntil = 0;

  function available(): boolean {
    return (
      !!context &&
      !!engine &&
      !suspended &&
      sfx &&
      masterVolume(volume) > 0 &&
      context.state === 'running'
    );
  }

  function clearCriticalTimer(): void {
    if (criticalTimer !== null) {
      clearInterval(criticalTimer);
      criticalTimer = null;
    }
  }

  function syncCriticalTimer(): void {
    if (!critical || suspended || !sfx || masterVolume(volume) === 0 || !engine) {
      clearCriticalTimer();
      return;
    }
    if (criticalTimer !== null) return;
    if (available()) engine.triggerSlot('overheat');
    criticalTimer = setInterval(() => {
      if (available() && engine) engine.triggerSlot('overheat');
    }, AUDIO.criticalInterval);
  }

  const manager: AudioManager = {
    unlock() {
      if (!context) {
        if (typeof globalThis.AudioContext !== 'function') return;
        try {
          context = new AudioContext();
          engine = createSampleEngine(context, { autoPreload: true, enableAnalyser: false });
          engine.setVolume(volume);
          engine.setMuted(!sfx);
        } catch {
          context = null;
          engine = null;
          return;
        }
      }
      if (!suspended) {
        void context.resume().then(() => { syncCriticalTimer(); }).catch(() => {});
      }
    },
    setSettings(settings) {
      sfx = settings.sfx;
      volume = settings.volume;
      engine?.setVolume(volume);
      engine?.setMuted(!sfx);
      if (!sfx || masterVolume(volume) === 0) engine?.stopAll();
      syncCriticalTimer();
    },
    handleEvents(events, snapshot) {
      if (!available() || !context || !engine) return;
      for (const event of events) {
        if (context.currentTime < silenceUntil && event.kind !== 'supernova') continue;
        if (event.kind === 'supernova') {
          silenceUntil = context.currentTime + AUDIO.novaSilence;
        }
        engine.handleEvent(event, snapshot);
      }
    },
    setCritical(on) {
      critical = on;
      syncCriticalTimer();
    },
    play(sound) {
      if (!available() || !engine) return;
      engine.playUi(sound);
    },
    suspend() {
      suspended = true;
      clearCriticalTimer();
      engine?.stopAll();
      if (context) void context.suspend().catch(() => {});
    },
    resume() {
      suspended = false;
      if (context) {
        void context.resume().then(() => { syncCriticalTimer(); }).catch(() => {});
      }
    },
  };

  diagnostics.set(manager, () => ({
    state: context?.state ?? 'locked',
    voices: engine?.getActiveVoiceCount() ?? 0,
    volume: sfx ? masterVolume(volume) : 0,
    sfx,
  }));

  return manager;
}

/** 既存呼び出し互換用エイリアス。 */
export const createAudio = createAudioManager;
