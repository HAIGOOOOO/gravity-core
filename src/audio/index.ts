import type { AudioManager } from '../contracts/app';
import { SampleAudioEngine, type SampleEngineDiagnostics } from './sample-engine';

const engines = new WeakMap<AudioManager, SampleAudioEngine>();

export function inspectAudio(manager: AudioManager): SampleEngineDiagnostics {
  return (
    engines.get(manager)?.inspect() ?? {
      state: 'locked',
      voices: 0,
      volume: 0,
      sfx: false,
      loaded: 0,
      total: 0,
      format: 'ogg',
      critical: false,
    }
  );
}

/** 見本ページ（dev/sound.html）から同じ実録音エンジンへ直接アクセスするための取得口。 */
export function getSampleEngine(manager: AudioManager): SampleAudioEngine | null {
  return engines.get(manager) ?? null;
}

export function createAudioManager(): AudioManager {
  const engine = new SampleAudioEngine();

  const manager: AudioManager = {
    unlock() {
      engine.unlock();
    },
    setSettings(settings) {
      engine.setSettings(settings);
    },
    handleEvents(events, snapshot) {
      void snapshot;
      engine.handleEvents(events);
    },
    setCritical(on) {
      engine.setCritical(on);
    },
    play(sound) {
      engine.playUi(sound);
    },
    suspend() {
      engine.suspend();
    },
    resume() {
      engine.resume();
    },
  };

  engines.set(manager, engine);
  return manager;
}
