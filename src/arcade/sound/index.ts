import type { ArcadeSound, CreateArcadeSound } from '../types';
import { ArcadeSoundEngine, type ArcadeSoundDiagnostics, type ArcadeSoundEngineOptions } from './engine';

const engineRegistry = new WeakMap<ArcadeSound, ArcadeSoundEngine>();

/**
 * 新しい 3 分アーケード用の音マネージャを生成する（src/arcade/types.ts の CreateArcadeSound 準拠）。
 * URL クエリ `?merge=a|b|c` で合体音 3 案を、`?bgm=0` で BGM 既定オフを切り替えられる。
 */
export const createArcadeSound: CreateArcadeSound = (): ArcadeSound => {
  const engine = new ArcadeSoundEngine();
  engineRegistry.set(engine, engine);
  return engine;
};

/** テスト・試聴ページ向けにオプション付きでエンジンを生成する。 */
export function createArcadeSoundWithOptions(options: ArcadeSoundEngineOptions): ArcadeSoundEngine {
  const engine = new ArcadeSoundEngine(options);
  engineRegistry.set(engine, engine);
  return engine;
}

/** 試聴ページ・診断用に内部エンジンを取得する。 */
export function getArcadeSoundEngine(sound: ArcadeSound): ArcadeSoundEngine | null {
  return engineRegistry.get(sound) ?? null;
}

export function inspectArcadeSound(sound: ArcadeSound): ArcadeSoundDiagnostics | null {
  return engineRegistry.get(sound)?.inspect() ?? null;
}

export {
  ALL_ARCADE_STEMS,
  ARCADE_SLOT_MAP,
  ARCADE_SOUND_SLOTS,
  BGM_LAYER_STEMS,
  MERGE_PROPOSALS,
  mergeSlotId,
  preferredAudioExtensions,
  resolveArcadeAudioBaseUrl,
  resolveBgmEnabledFromUrl,
  resolveMergeProposalFromUrl,
  type ArcadeSlotSpec,
  type ArcadeSoundGroup,
  type ArcadeSoundSlotId,
  type AudioExt,
  type MergeProposal,
  type MergeProposalInfo,
} from './catalog';
export { ArcadeSoundEngine, bgmLayerStatesForElapsed, bgmLayerStatesForState, mergeSubGainForTier, type BgmLayerTuple } from './engine';
export { makeBrickwallCurve, makeOutputGuardCurve, normalizeVolumeInput, pentatonicStepSemitones, semitonesToRate, volumeToGain } from './guard';
