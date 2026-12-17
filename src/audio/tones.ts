import type { GameEvent } from '../contracts/game';
import { impactStrength } from '../effects/appearance';
import { AUDIO, chainFrequency, mergeDuration, mergeFrequency } from './tuning';
import { BLACK_HOLE_COOL_COUNT } from '../game/constants';
import { launchTones } from './launch';

export type Tone = {
  frequency: number; endFrequency?: number; wave: OscillatorType;
  gain: number; seconds: number; delay: number;
  attackSeconds?: number;
  tailGroup?: 'launch';
};

export function eventTones(event: GameEvent): readonly Tone[] {
  const tier = event.sourceTier ?? 0;
  switch (event.kind) {
    case 'launch':
      return launchTones(tier, event.sequence);
    case 'land': {
      const power = impactStrength(event.impactSpeed ?? 0);
      return [{ frequency: 100 + power * 70, endFrequency: 55, wave: 'triangle', gain: 0.012 + power * 0.028, seconds: 0.07 + power * 0.07, delay: 0 }];
    }
    case 'merge': {
      const frequency = mergeFrequency(tier);
      const seconds = mergeDuration(tier);
      const tones: Tone[] = [
        { frequency, wave: 'triangle', gain: 0.036, seconds, delay: 0 },
        { frequency: frequency * 1.5, wave: 'triangle', gain: 0.022, seconds, delay: 0.09 },
      ];
      if ((event.chain ?? 1) > 1) tones.push({ frequency: chainFrequency(tier, event.chain!), wave: 'sine', gain: 0.018, seconds, delay: 0 });
      if (event.special === 'comet') {
        tones.push({ frequency: frequency * 1.5, endFrequency: frequency * 2, wave: 'sine', gain: 0.019, seconds: 0.23, delay: 0.12 });
      }
      return tones;
    }
    case 'supernova':
      return [131, 196, 262, 330].map((frequency) => ({ frequency, wave: 'sine', gain: 0.032, seconds: 1.2, delay: AUDIO.novaSilence }));
    case 'overLimitStart':
      return [{ frequency: 95, endFrequency: 70, wave: 'sine', gain: 0.035, seconds: 0.24, delay: 0 }];
    case 'overLimitEnd':
      return [{ frequency: 300, endFrequency: 130, wave: 'sine', gain: 0.025, seconds: 0.32, delay: 0 }];
    case 'special':
      switch (event.specialPhase) {
        case 'ignite':
          // 0.35 秒後の脈へ向けて短く二度、上がる音。
          return [0, 0.17].map((delay) => ({ frequency: 294, endFrequency: 392, wave: 'sine', gain: 0.022, seconds: 0.11, delay }));
        case 'open':
          return [{ frequency: 95, endFrequency: 70, wave: 'sine', gain: 0.035, seconds: 0.24, delay: 0 }];
        case 'close':
          if ((event.heatDelta ?? 0) < 0) {
            return [{ frequency: 392, endFrequency: 196, wave: 'triangle', gain: 0.032, seconds: 0.46, delay: 0 }];
          }
          return [{ frequency: 300, endFrequency: 130, wave: 'sine', gain: 0.025, seconds: 0.32, delay: 0 }];
        case 'swallow': {
          const n = event.swallowed ?? 1;
          const frequency = n >= BLACK_HOLE_COOL_COUNT ? 392 : n === 2 ? 294 : 196;
          return [{ frequency, endFrequency: frequency * 0.9, wave: 'triangle', gain: 0.02, seconds: 0.13, delay: 0 }];
        }
        case 'pulse': {
          const frequency = mergeFrequency(4);
          const seconds = mergeDuration(4);
          return [
            { frequency, wave: 'triangle', gain: 0.036, seconds, delay: 0 },
            { frequency: frequency * 1.5, wave: 'triangle', gain: 0.022, seconds, delay: 0.09 },
          ];
        }
        default: return [];
      }
    default: return [];
  }
}
