import type { GameEvent, Tier } from '../contracts/game';
import { launchTones } from './launch';
import { landTones, mergeTones } from './merge-tones';
import {
  blackHoleTones,
  cometTones,
  corePulseTones,
  gameOverTones,
  overLimitTones,
  pulsarTones,
  supernovaTones,
} from './special-tones';
import type { Tone, ToneOptions } from './types';

export type { Tone, SoundLayer, ToneWave, ToneFilter, TailGroup, ToneOptions } from './types';
export { uiTones, criticalTones } from './special-tones';

export function eventTones(event: GameEvent, options?: ToneOptions): readonly Tone[] {
  const tier: Tier = event.sourceTier ?? 0;
  switch (event.kind) {
    case 'launch': {
      const base = launchTones(tier, event.sequence, options);
      return event.special === 'comet'
        ? [...base, ...cometTones('launch', tier, 1, event.sequence, options)]
        : base;
    }
    case 'land': {
      const base = landTones(event.impactSpeed ?? 0, tier, event.sequence, options);
      return event.special === 'comet'
        ? [...base, ...cometTones('land', tier, 1, event.sequence, options)]
        : base;
    }
    case 'merge': {
      const chain = event.chain ?? 1;
      const base = mergeTones(tier, chain, event.sequence, options);
      return event.special === 'comet'
        ? [...base, ...cometTones('merge', tier, chain, event.sequence, options)]
        : base;
    }
    case 'supernova':
      return supernovaTones(options);
    case 'overLimitStart':
    case 'overLimitEnd':
      return overLimitTones(event.kind, options);
    case 'gameOver':
      return gameOverTones(options);
    case 'special':
      switch (event.specialPhase) {
        case 'open':
        case 'swallow':
        case 'close':
          return blackHoleTones(event.specialPhase, event.sequence, options);
        case 'ignite':
        case 'pulse':
          return pulsarTones(event.specialPhase, event.sequence, options);
        default:
          return [];
      }
    case 'corePulse':
      switch (event.corePulsePhase) {
        case 'ready':
        case 'activate':
        case 'resonance':
        case 'end':
          return corePulseTones(event.corePulsePhase, event.chain, options);
        default:
          return [];
      }
    default:
      return [];
  }
}
