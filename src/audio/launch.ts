import type { Tier } from '../contracts/game';
import { TIER_RADIUS } from '../game/constants';
import { reducedGain } from './tuning';
import type { Tone, ToneOptions } from './types';
import { soundVariation } from './variation';

/**
 * 控えめで硬質なフリップドット／観測機器クリック感の射出音。
 * 同じ出来事の再生は再現でき、連投では音高・長さ・音量がわずかに変わる。
 */
export function launchTones(tier: Tier, sequence: number, options?: ToneOptions): readonly Tone[] {
  const variation = soundVariation(sequence);
  const scale = (TIER_RADIUS[0] / TIER_RADIUS[tier]) ** 0.32;
  const frequency = 720 * scale * (0.98 + variation * 0.04);
  const seconds = (0.12 + tier * 0.009) * (0.96 + variation * 0.08);
  const gainMod = 0.94 + variation * 0.12;
  const reduced = options?.reducedMotion ?? false;
  const noiseFreq = 2600 * (0.92 + variation * 0.16);
  const noiseEndFreq = 1200 * (0.92 + variation * 0.16);

  const tones: Tone[] = [
    // body: 基音下降（硬質なクリック胴）
    {
      layer: 'body',
      wave: 'triangle',
      frequency,
      endFrequency: frequency * 0.44,
      gain: 0.072 * gainMod,
      seconds,
      delay: 0,
      attackSeconds: 0.004 + variation * 0.002,
      filter: {
        type: 'lowpass',
        frequency: Math.min(3600, frequency * 3.2),
        endFrequency: Math.max(320, frequency * 1.1),
        q: 1.2,
      },
      tailGroup: 'launch',
      priority: 1,
    },
    // detail: 硬質クリック倍音
    {
      layer: 'detail',
      wave: 'sine',
      frequency: frequency * 2.24,
      endFrequency: frequency * 1.12,
      gain: reducedGain(0.032 * gainMod, reduced),
      seconds: Math.max(0.028, seconds * 0.36),
      delay: 0,
      attackSeconds: 0.003 + variation * 0.001,
      filter: { type: 'highpass', frequency: 900, q: 0.8 },
      tailGroup: 'launch',
      priority: 1,
    },
    // detail: 極短バンドパスノイズ（フリップドット機械接点）
    {
      layer: 'detail',
      wave: 'noise',
      frequency: noiseFreq,
      endFrequency: noiseEndFreq,
      gain: reducedGain(0.028 * gainMod, reduced),
      seconds: 0.022 + variation * 0.006,
      delay: 0,
      attackSeconds: 0.003,
      filter: {
        type: 'bandpass',
        frequency: noiseFreq,
        endFrequency: noiseEndFreq,
        q: 2.6,
      },
      tailGroup: 'launch',
      priority: 1,
    },
    // tail: 控えめな空気余韻
    {
      layer: 'tail',
      wave: 'sine',
      frequency: frequency * 1.498,
      endFrequency: frequency * 0.92,
      gain: reducedGain(0.016 * gainMod, reduced),
      seconds: seconds * (reduced ? 0.72 : 1.15),
      delay: 0,
      attackSeconds: 0.008 + variation * 0.003,
      filter: { type: 'bandpass', frequency: frequency * 1.6, q: 1.0 },
      tailGroup: 'launch',
      priority: 1,
    },
  ];

  // sub: Tier 4 以上のみ極小で低域の重みを添え、連打で帯域を濁さない
  if (tier >= 4) {
    const subFreq = Math.max(72, frequency * 0.28);
    tones.push({
      layer: 'sub',
      wave: 'sine',
      frequency: subFreq,
      endFrequency: Math.max(46, subFreq * 0.58),
      gain: (0.018 + (tier - 4) * 0.005) * gainMod,
      seconds: seconds * 0.85,
      delay: 0,
      attackSeconds: 0.006 + variation * 0.002,
      filter: { type: 'lowpass', frequency: 180, q: 0.7 },
      tailGroup: 'launch',
      priority: 1,
    });
  }

  return tones;
}
