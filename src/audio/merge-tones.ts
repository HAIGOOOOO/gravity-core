import type { Tier } from '../contracts/game';
import { impactStrength } from '../effects/appearance';
import { TIER_RADIUS } from '../game/constants';
import { chainScaleFrequency, mergeDuration, mergeFrequency, reducedGain } from './tuning';
import type { Tone, ToneOptions } from './types';
import { soundVariation } from './variation';

/**
 * 控えめで硬質なフリップドット着地音。
 * 衝突速度に応じて低胴・観測クリック・極短フィルタノイズの強さを変化させる。
 */
export function landTones(
  impactSpeed: number,
  tier: Tier,
  sequence: number,
  options?: ToneOptions,
): readonly Tone[] {
  const power = impactStrength(impactSpeed);
  const variation = soundVariation(sequence);
  const tierScale = (TIER_RADIUS[0] / TIER_RADIUS[tier]) ** 0.25;
  const gainMod = 0.94 + variation * 0.12;
  const reduced = options?.reducedMotion ?? false;
  const noiseFreq = 2100 + power * 900;
  const noiseEndFreq = 950 + power * 300;

  return [
    // body: 締まった低胴
    {
      layer: 'body',
      wave: 'triangle',
      frequency: (135 + power * 65) * tierScale * (0.97 + variation * 0.06),
      endFrequency: (62 + power * 18) * tierScale,
      gain: (0.018 + power * 0.052) * gainMod,
      seconds: (0.065 + power * 0.045 + tier * 0.006) * (0.96 + variation * 0.08),
      delay: 0,
      attackSeconds: 0.003,
      filter: { type: 'lowpass', frequency: 420 + power * 480, q: 1.0 },
      tailGroup: 'land',
      priority: 1,
    },
    // detail: 短い観測機器クリック
    {
      layer: 'detail',
      wave: 'sine',
      frequency: (1180 + power * 520) * (0.95 + variation * 0.1),
      endFrequency: (540 + power * 160) * (0.95 + variation * 0.1),
      gain: reducedGain((0.012 + power * 0.028) * gainMod, reduced),
      seconds: 0.024 + power * 0.016,
      delay: 0,
      attackSeconds: 0.003,
      filter: { type: 'highpass', frequency: 750, q: 0.8 },
      tailGroup: 'land',
      priority: 1,
    },
    // detail: 極短フィルタノイズ
    {
      layer: 'detail',
      wave: 'noise',
      frequency: noiseFreq,
      endFrequency: noiseEndFreq,
      gain: reducedGain((0.01 + power * 0.026) * gainMod, reduced),
      seconds: 0.016 + power * 0.01,
      delay: 0,
      attackSeconds: 0.003,
      filter: {
        type: 'bandpass',
        frequency: noiseFreq,
        endFrequency: noiseEndFreq,
        q: 2.4,
      },
      tailGroup: 'land',
      priority: 1,
    },
  ];
}

/**
 * 4層構造（sub / body / detail / tail）の合体＆連鎖音。
 * 低域は sub の1層のみが担当し、Tier 帯ごとの質感差と連鎖ペンタトニック上昇音階を重ねる。
 */
export function mergeTones(
  tier: Tier,
  chain: number,
  sequence: number,
  options?: ToneOptions,
): readonly Tone[] {
  const variation = soundVariation(sequence);
  const reduced = options?.reducedMotion ?? false;
  const freq = mergeFrequency(tier) * (0.992 + variation * 0.016);
  const duration = mergeDuration(tier) * (0.97 + variation * 0.06);
  const gainMod = 0.96 + variation * 0.08;
  const effectiveChain = Math.max(1, Math.floor(chain));
  const corePriority: 2 | 3 = tier >= 5 || effectiveChain >= 2 ? 3 : 2;
  const tailDurationScale = reduced ? 0.55 : 1;
  const detailDurationScale = reduced ? 0.72 : 1;

  const tones: Tone[] = [];

  if (tier <= 2) {
    // Tier 0〜2: 軽やかで透明感のある胴＋細部（4音、サブなし）
    tones.push(
      {
        layer: 'body',
        wave: 'triangle',
        frequency: freq,
        gain: 0.075 * gainMod,
        seconds: duration,
        delay: 0,
        attackSeconds: 0.005,
        filter: { type: 'lowpass', frequency: freq * 3.6, q: 0.8 },
        priority: corePriority,
      },
      {
        layer: 'body',
        wave: 'sine',
        frequency: freq * 1.5,
        gain: 0.042 * gainMod,
        seconds: duration * 0.92,
        delay: 0.045,
        attackSeconds: 0.006,
        filter: { type: 'highpass', frequency: 260, q: 0.7 },
        priority: corePriority,
      },
      {
        layer: 'detail',
        wave: 'sine',
        frequency: freq * 2,
        endFrequency: freq * 2.02,
        gain: reducedGain(0.032 * gainMod, reduced),
        seconds: duration * 0.65 * detailDurationScale,
        delay: 0.012,
        attackSeconds: 0.004,
        filter: { type: 'highpass', frequency: 600, q: 0.7 },
        priority: 2,
      },
      {
        layer: 'tail',
        wave: 'sine',
        frequency: freq * 3,
        gain: reducedGain(0.024 * gainMod, reduced),
        seconds: duration * 1.15 * tailDurationScale,
        delay: 0.055,
        attackSeconds: 0.018,
        filter: { type: 'bandpass', frequency: freq * 3, q: 1.1 },
        priority: 2,
      },
    );
  } else if (tier <= 5) {
    // Tier 3〜5: 厚みのある低音＋完全5度胴＋倍音（5音）
    const subFreq = freq * 0.5;
    tones.push(
      {
        layer: 'sub',
        wave: 'sine',
        frequency: subFreq,
        endFrequency: subFreq * 0.82,
        gain: 0.082 * gainMod,
        seconds: duration * 0.95,
        delay: 0,
        attackSeconds: 0.008,
        filter: { type: 'lowpass', frequency: 220, q: 0.7 },
        priority: corePriority,
      },
      {
        layer: 'body',
        wave: 'triangle',
        frequency: freq,
        gain: 0.072 * gainMod,
        seconds: duration,
        delay: 0,
        attackSeconds: 0.005,
        filter: { type: 'highpass', frequency: Math.max(180, freq * 0.7), q: 0.7 },
        priority: corePriority,
      },
      {
        layer: 'body',
        wave: 'sine',
        frequency: freq * 1.5,
        gain: 0.044 * gainMod,
        seconds: duration * 0.96,
        delay: 0.05,
        attackSeconds: 0.007,
        filter: { type: 'highpass', frequency: 240, q: 0.7 },
        priority: corePriority,
      },
      {
        layer: 'detail',
        wave: 'sine',
        frequency: freq * 2,
        gain: reducedGain(0.034 * gainMod, reduced),
        seconds: duration * 0.75 * detailDurationScale,
        delay: 0.015,
        attackSeconds: 0.005,
        filter: { type: 'highpass', frequency: 520, q: 0.8 },
        priority: 2,
      },
      {
        layer: 'tail',
        wave: 'sine',
        frequency: freq * 3,
        gain: reducedGain(0.028 * gainMod, reduced),
        seconds: duration * 1.3 * tailDurationScale,
        delay: 0.065,
        attackSeconds: 0.02,
        filter: { type: 'bandpass', frequency: freq * 3, q: 1.0 },
        priority: 2,
      },
    );
  } else {
    // Tier 6〜8: 重厚なサブベース＋倍音層＋長い透明余韻（6音）
    const subFreq = freq * 0.5;
    tones.push(
      {
        layer: 'sub',
        wave: 'sine',
        frequency: subFreq,
        endFrequency: subFreq * 0.72,
        gain: 0.105 * gainMod,
        seconds: duration * 1.15,
        delay: 0,
        attackSeconds: 0.01,
        filter: { type: 'lowpass', frequency: 190, q: 0.8 },
        priority: corePriority,
      },
      {
        layer: 'body',
        wave: 'triangle',
        frequency: freq,
        gain: 0.074 * gainMod,
        seconds: duration * 1.05,
        delay: 0,
        attackSeconds: 0.006,
        filter: { type: 'highpass', frequency: Math.max(170, freq * 0.75), q: 0.7 },
        priority: corePriority,
      },
      {
        layer: 'body',
        wave: 'sine',
        frequency: freq * 1.5,
        gain: 0.046 * gainMod,
        seconds: duration * 1.05,
        delay: 0.055,
        attackSeconds: 0.008,
        filter: { type: 'highpass', frequency: 220, q: 0.7 },
        priority: corePriority,
      },
      {
        layer: 'detail',
        wave: 'triangle',
        frequency: freq * 2,
        gain: reducedGain(0.036 * gainMod, reduced),
        seconds: duration * 0.85 * detailDurationScale,
        delay: 0.018,
        attackSeconds: 0.005,
        filter: { type: 'bandpass', frequency: freq * 2.2, q: 1.1 },
        priority: 2,
      },
      {
        layer: 'detail',
        wave: 'sine',
        frequency: freq * 3,
        gain: reducedGain(0.024 * gainMod, reduced),
        seconds: duration * 0.9 * detailDurationScale,
        delay: 0.032,
        attackSeconds: 0.008,
        filter: { type: 'highpass', frequency: 580, q: 0.7 },
        priority: 2,
      },
      {
        layer: 'tail',
        wave: 'sine',
        frequency: freq * 4,
        gain: reducedGain(0.034 * gainMod, reduced),
        seconds: duration * 1.65 * tailDurationScale,
        delay: 0.075,
        attackSeconds: 0.024,
        filter: { type: 'bandpass', frequency: freq * 4, q: 0.9 },
        priority: 2,
      },
    );
  }

  // 連鎖 2 以上: 宇宙調ペンタトニックの上昇音階レイヤーを重ねる
  if (effectiveChain >= 2) {
    const scaleFreq = chainScaleFrequency(tier, effectiveChain);
    const chainBoost = Math.min(1, (effectiveChain - 1) / 6);
    tones.push({
      layer: 'detail',
      wave: effectiveChain >= 4 ? 'triangle' : 'sine',
      frequency: scaleFreq,
      gain: (0.048 + chainBoost * 0.022) * gainMod,
      seconds: (duration * 0.95 + chainBoost * 0.18) * (reduced ? 0.8 : 1),
      delay: 0.035,
      attackSeconds: 0.005,
      filter: {
        type: 'lowpass',
        frequency: Math.min(7200, scaleFreq * (2.6 + chainBoost * 1.4)),
        q: 0.9,
      },
      priority: 3,
    });

    if (effectiveChain >= 5) {
      // 連鎖 5 以上: 締めの美しい透明和音（完全5度＋オクターブ上）
      tones.push(
        {
          layer: 'tail',
          wave: 'sine',
          frequency: scaleFreq * 1.5,
          gain: reducedGain(0.036 * gainMod, reduced),
          seconds: (duration * 1.35 + 0.16) * tailDurationScale,
          delay: 0.085,
          attackSeconds: 0.016,
          filter: { type: 'highpass', frequency: 520, q: 0.7 },
          priority: 3,
        },
        {
          layer: 'tail',
          wave: 'sine',
          frequency: scaleFreq * 2,
          gain: reducedGain(0.03 * gainMod, reduced),
          seconds: (duration * 1.5 + 0.22) * tailDurationScale,
          delay: 0.125,
          attackSeconds: 0.02,
          filter: { type: 'highpass', frequency: 680, q: 0.7 },
          priority: 3,
        },
      );
    } else if (effectiveChain >= 3) {
      // 連鎖 3〜4: 5度上の透明な輝きを薄く重ねて高揚感を段階的に伸ばす
      tones.push({
        layer: 'tail',
        wave: 'sine',
        frequency: scaleFreq * 1.5,
        gain: reducedGain((0.026 + chainBoost * 0.01) * gainMod, reduced),
        seconds: (duration * 1.15 + chainBoost * 0.12) * tailDurationScale,
        delay: 0.075,
        attackSeconds: 0.014,
        filter: { type: 'highpass', frequency: 500, q: 0.7 },
        priority: 2,
      });
    }
  }

  return tones;
}
