import type { UiSound } from '../contracts/app';
import type { Tier } from '../contracts/game';
import { AUDIO, chainFrequency, mergeFrequency } from './tuning';
import type { SoundLayer, Tone, ToneFilter, ToneOptions } from './types';
import { soundVariation } from './variation';

const MIN_ATTACK_SECONDS = 0.004;
const MIN_FREQUENCY_HZ = 20.5;
const MAX_SPARKLE_HZ = 3600;

/** 虹の彗星で使う高域ペンタトニック（D5〜E6） */
const COMET_PENTATONIC = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66, 1318.51] as const;

/** パルサーの非整数倍音ベル比 */
const PULSAR_BELL_RATIOS = [1, 2.756, 5.404] as const;

function clampHz(hz: number, maxHz = 12000): number {
  return Math.min(maxHz, Math.max(MIN_FREQUENCY_HZ, hz));
}

function clampFilter(filter: ToneFilter | undefined): ToneFilter | undefined {
  if (!filter) return undefined;
  return {
    type: filter.type,
    frequency: clampHz(filter.frequency),
    ...(filter.endFrequency !== undefined ? { endFrequency: clampHz(filter.endFrequency) } : {}),
    ...(filter.q !== undefined ? { q: Math.max(0.1, filter.q) } : {}),
  };
}

function tone(spec: Tone): Tone {
  const attackSeconds = Math.max(MIN_ATTACK_SECONDS, spec.attackSeconds ?? AUDIO.attack);
  const seconds = Math.max(attackSeconds + 0.004, spec.seconds);
  const frequency = clampHz(spec.frequency);
  return {
    ...spec,
    frequency,
    ...(spec.endFrequency !== undefined ? { endFrequency: clampHz(spec.endFrequency) } : {}),
    gain: Math.max(0, Math.min(1, spec.gain)),
    seconds,
    delay: Math.max(0, spec.delay),
    attackSeconds,
    ...(spec.filter ? { filter: clampFilter(spec.filter) } : {}),
  };
}

function motionScale(options: ToneOptions | undefined, layer: SoundLayer): { gain: number; seconds: number } {
  if (!options?.reducedMotion) return { gain: 1, seconds: 1 };
  switch (layer) {
    case 'tail':
      return { gain: 0.45, seconds: 0.72 };
    case 'detail':
      return { gain: 0.65, seconds: 0.85 };
    case 'body':
    case 'sub':
      return { gain: 0.92, seconds: 0.95 };
  }
}

function scaledTone(spec: Tone, options: ToneOptions | undefined): Tone {
  const layer = spec.layer ?? 'body';
  const scale = motionScale(options, layer);
  return tone({
    ...spec,
    gain: spec.gain * scale.gain,
    seconds: spec.seconds * scale.seconds,
  });
}

/**
 * 超新星：無音の間（AUDIO.novaSilence）の後に 4 層が一斉に開くクライマックス音。
 * 出力ガード通過時にクリップ 0・ピーク 0.45〜0.82 帯へ収まるようゲインと時間差を配分する。
 */
export function supernovaTones(options?: ToneOptions): readonly Tone[] {
  const lead = AUDIO.novaSilence;
  const reduced = Boolean(options?.reducedMotion);
  const tailGain = reduced ? 0.5 : 1;
  const tailLong = reduced ? 1.24 : 1.68;
  const tailMid = reduced ? 1.2 : 1.48;
  const detailGain = reduced ? 0.55 : 1;

  return [
    // sub: 深いサブベース衝撃（1層のみ）
    tone({
      layer: 'sub',
      wave: 'sine',
      frequency: 110,
      endFrequency: 38,
      gain: 0.42,
      seconds: 0.74,
      delay: lead,
      attackSeconds: 0.008,
      filter: { type: 'lowpass', frequency: 165 },
      priority: 4,
    }),
    // body: 宇宙の広がりを感じる重厚な和音（C3 / G3 / C4 / E4、スマホでも鳴る中域）
    tone({
      layer: 'body',
      wave: 'triangle',
      frequency: 130.81,
      gain: 0.22,
      seconds: 1.08,
      delay: lead,
      attackSeconds: 0.014,
      filter: { type: 'lowpass', frequency: 920 },
      priority: 4,
    }),
    tone({
      layer: 'body',
      wave: 'triangle',
      frequency: 196.0,
      gain: 0.19,
      seconds: 1.02,
      delay: lead + 0.014,
      attackSeconds: 0.016,
      filter: { type: 'lowpass', frequency: 1200 },
      priority: 4,
    }),
    tone({
      layer: 'body',
      wave: 'sine',
      frequency: 261.63,
      gain: 0.17,
      seconds: 1.12,
      delay: lead + 0.028,
      attackSeconds: 0.018,
      priority: 4,
    }),
    tone({
      layer: 'body',
      wave: 'sine',
      frequency: 329.63,
      gain: 0.145,
      seconds: 1.06,
      delay: lead + 0.042,
      attackSeconds: 0.02,
      priority: 4,
    }),
    // detail: バンドパスノイズの衝撃粒＋広がる高域倍音きらめき
    tone({
      layer: 'detail',
      wave: 'noise',
      frequency: 2400,
      gain: 0.14 * detailGain,
      seconds: 0.19,
      delay: lead,
      attackSeconds: 0.005,
      filter: { type: 'bandpass', frequency: 2400, endFrequency: 880, q: 1.4 },
      priority: 4,
    }),
    tone({
      layer: 'detail',
      wave: 'triangle',
      frequency: 783.99,
      gain: 0.088 * detailGain,
      seconds: 0.66,
      delay: lead + 0.045,
      attackSeconds: 0.012,
      filter: { type: 'highpass', frequency: 580 },
      priority: 4,
    }),
    tone({
      layer: 'detail',
      wave: 'sine',
      frequency: 1046.5,
      gain: 0.068 * detailGain,
      seconds: 0.76,
      delay: lead + 0.1,
      attackSeconds: 0.016,
      priority: 4,
    }),
    // tail: 1.2〜1.8秒の澄んだ余韻
    tone({
      layer: 'tail',
      wave: 'sine',
      frequency: 392.0,
      gain: 0.105 * tailGain,
      seconds: tailMid,
      delay: lead + 0.07,
      attackSeconds: 0.055,
      priority: 4,
    }),
    tone({
      layer: 'tail',
      wave: 'sine',
      frequency: 523.25,
      gain: 0.08 * tailGain,
      seconds: tailLong,
      delay: lead + 0.15,
      attackSeconds: 0.075,
      priority: 4,
    }),
  ];
}

/** ブラックホール：開放ワープ・吸い込みドロップ・収束解除 */
export function blackHoleTones(
  phase: 'open' | 'swallow' | 'close',
  sequence: number,
  options?: ToneOptions,
): readonly Tone[] {
  const variation = soundVariation(sequence);
  const pitch = 0.97 + variation * 0.06;

  switch (phase) {
    case 'open':
      return [
        scaledTone(
          {
            layer: 'sub',
            wave: 'sine',
            frequency: 160 * pitch,
            endFrequency: 42,
            gain: 0.24,
            seconds: 0.42,
            delay: 0,
            attackSeconds: 0.012,
            filter: { type: 'lowpass', frequency: 220, endFrequency: 95 },
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: 310 * pitch,
            endFrequency: 118,
            gain: 0.12,
            seconds: 0.36,
            delay: 0.02,
            attackSeconds: 0.018,
            filter: { type: 'bandpass', frequency: 440 * pitch, endFrequency: 185, q: 1.9 },
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'noise',
            frequency: 1850,
            gain: 0.09,
            seconds: 0.34,
            delay: 0.01,
            attackSeconds: 0.02,
            filter: { type: 'bandpass', frequency: 1850 * pitch, endFrequency: 340, q: 2.1 },
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: 196 * pitch,
            endFrequency: 88,
            gain: 0.08,
            seconds: 0.38,
            delay: 0.24,
            attackSeconds: 0.008,
            priority: 3,
          },
          options,
        ),
      ];

    case 'swallow':
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: 215 * pitch,
            endFrequency: 72 * pitch,
            gain: 0.11,
            seconds: 0.14,
            delay: 0,
            attackSeconds: 0.005,
            filter: { type: 'lowpass', frequency: 700, endFrequency: 210 },
            tailGroup: 'swallow',
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'noise',
            frequency: 1180,
            gain: 0.052,
            seconds: 0.11,
            delay: 0,
            attackSeconds: 0.005,
            filter: { type: 'bandpass', frequency: 1180 * pitch, endFrequency: 360, q: 2.3 },
            tailGroup: 'swallow',
            priority: 2,
          },
          options,
        ),
      ];

    case 'close':
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'sine',
            frequency: 98 * pitch,
            endFrequency: 196 * pitch,
            gain: 0.11,
            seconds: 0.28,
            delay: 0,
            attackSeconds: 0.014,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 392 * pitch,
            gain: 0.078,
            seconds: 0.26,
            delay: 0.05,
            attackSeconds: 0.008,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'triangle',
            frequency: 587.33 * pitch,
            gain: 0.064,
            seconds: 0.32,
            delay: 0.12,
            attackSeconds: 0.008,
            filter: { type: 'lowpass', frequency: 2400 },
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: 783.99 * pitch,
            gain: 0.048,
            seconds: 0.48,
            delay: 0.16,
            attackSeconds: 0.024,
            priority: 3,
          },
          options,
        ),
      ];
  }
}

/** 虹の彗星：高音域ペンタトニックの透明なきらめきアルペジオ＋着弾シマー */
export function cometTones(
  phase: 'launch' | 'land' | 'merge',
  tier: Tier,
  chain: number,
  sequence: number,
  options?: ToneOptions,
): readonly Tone[] {
  const variation = soundVariation(sequence);
  const shimmerPitch = 0.985 + variation * 0.03;

  switch (phase) {
    case 'launch': {
      const notes = [COMET_PENTATONIC[0], COMET_PENTATONIC[2], COMET_PENTATONIC[4]];
      const bodyHz = clampHz(293.66 * (1 - tier * 0.025) * shimmerPitch);
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'sine',
            frequency: bodyHz,
            endFrequency: bodyHz * 1.18,
            gain: 0.075,
            seconds: 0.22,
            delay: 0,
            attackSeconds: 0.008,
            tailGroup: 'launch',
            priority: 2,
          },
          options,
        ),
        ...notes.map((hz, i) =>
          scaledTone(
            {
              layer: 'detail',
              wave: i === 1 ? 'triangle' : 'sine',
              frequency: hz * shimmerPitch,
              gain: [0.068, 0.06, 0.052][i] ?? 0.052,
              seconds: 0.24 + i * 0.04,
              delay: i * 0.04,
              attackSeconds: 0.006,
              ...(i === 1 ? { filter: { type: 'highpass', frequency: 520 } } : {}),
              tailGroup: 'launch',
              priority: 2,
            },
            options,
          ),
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: COMET_PENTATONIC[5] * shimmerPitch,
            gain: 0.038,
            seconds: 0.44,
            delay: 0.11,
            attackSeconds: 0.016,
            priority: 2,
          },
          options,
        ),
      ];
    }

    case 'land':
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: 293.66 * shimmerPitch,
            endFrequency: 220 * shimmerPitch,
            gain: 0.075,
            seconds: 0.15,
            delay: 0,
            attackSeconds: 0.005,
            filter: { type: 'lowpass', frequency: 920 },
            tailGroup: 'land',
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: COMET_PENTATONIC[3] * shimmerPitch,
            gain: 0.056,
            seconds: 0.2,
            delay: 0,
            attackSeconds: 0.005,
            tailGroup: 'land',
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: COMET_PENTATONIC[5] * shimmerPitch,
            gain: 0.044,
            seconds: 0.26,
            delay: 0.032,
            attackSeconds: 0.006,
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: COMET_PENTATONIC[6] * shimmerPitch,
            gain: 0.036,
            seconds: 0.42,
            delay: 0.05,
            attackSeconds: 0.016,
            priority: 2,
          },
          options,
        ),
      ];

    case 'merge': {
      const safeChain = Math.max(1, chain);
      const startIndex = Math.min(3, Math.floor((safeChain - 1 + Math.floor(tier / 3)) / 2));
      const arpNotes = [0, 1, 2, 3].map((offset) => {
        const idx = Math.min(COMET_PENTATONIC.length - 1, startIndex + offset);
        const chainLift = 2 ** (Math.min(5, safeChain - 1) / 12);
        return clampHz(COMET_PENTATONIC[idx] * chainLift * shimmerPitch, MAX_SPARKLE_HZ);
      });
      const bodyHz = clampHz(mergeFrequency(tier) * shimmerPitch);
      const result: Tone[] = [
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: bodyHz,
            gain: 0.115,
            seconds: 0.38,
            delay: 0,
            attackSeconds: 0.008,
            filter: { type: 'lowpass', frequency: Math.max(800, bodyHz * 3.2) },
            priority: 3,
          },
          options,
        ),
        ...arpNotes.map((hz, i) =>
          scaledTone(
            {
              layer: 'detail',
              wave: i % 2 === 0 ? 'sine' : 'triangle',
              frequency: hz,
              gain: [0.076, 0.068, 0.062, 0.056][i] ?? 0.056,
              seconds: 0.28 + i * 0.06,
              delay: i * 0.042,
              attackSeconds: 0.006,
              ...(i % 2 === 1 ? { filter: { type: 'highpass', frequency: 520 } } : {}),
              priority: 3,
            },
            options,
          ),
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: clampHz(arpNotes[arpNotes.length - 1] * 1.25, MAX_SPARKLE_HZ),
            gain: 0.048,
            seconds: 0.68,
            delay: 0.15,
            attackSeconds: 0.025,
            priority: 3,
          },
          options,
        ),
      ];

      if (safeChain > 1) {
        result.push(
          scaledTone(
            {
              layer: 'tail',
              wave: 'sine',
              frequency: clampHz(chainFrequency(tier, safeChain), MAX_SPARKLE_HZ),
              gain: 0.038,
              seconds: 0.62,
              delay: 0.12,
              attackSeconds: 0.02,
              priority: 3,
            },
            options,
          ),
        );
      }

      return result;
    }
  }
}

/** パルサー：緊張感ある金属的プレパルス（ignite）と非整数倍音ベル＋波紋（pulse） */
export function pulsarTones(
  phase: 'ignite' | 'pulse',
  sequence: number,
  options?: ToneOptions,
): readonly Tone[] {
  const variation = soundVariation(sequence);
  const pitch = 0.98 + variation * 0.04;

  switch (phase) {
    case 'ignite': {
      const pinBase = 660 * pitch;
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'sine',
            frequency: 185 * pitch,
            endFrequency: 262 * pitch,
            gain: 0.085,
            seconds: 0.24,
            delay: 0,
            attackSeconds: 0.014,
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: pinBase,
            gain: 0.066,
            seconds: 0.18,
            delay: 0.018,
            attackSeconds: 0.005,
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: clampHz(pinBase * PULSAR_BELL_RATIOS[1], MAX_SPARKLE_HZ),
            gain: 0.038,
            seconds: 0.14,
            delay: 0.022,
            attackSeconds: 0.005,
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: clampHz(pinBase * 2, MAX_SPARKLE_HZ),
            gain: 0.03,
            seconds: 0.32,
            delay: 0.06,
            attackSeconds: 0.015,
            priority: 2,
          },
          options,
        ),
      ];
    }

    case 'pulse': {
      const fundamental = 370 * pitch;
      const reduced = Boolean(options?.reducedMotion);
      const tones: Tone[] = [
        // sub: 締まりのある重力パルス低域
        scaledTone(
          {
            layer: 'sub',
            wave: 'sine',
            frequency: 116 * pitch,
            endFrequency: 52,
            gain: 0.24,
            seconds: 0.28,
            delay: 0,
            attackSeconds: 0.006,
            filter: { type: 'lowpass', frequency: 165 },
            priority: 3,
          },
          options,
        ),
        // body: ベル基音（1.0）
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: fundamental * PULSAR_BELL_RATIOS[0],
            gain: 0.14,
            seconds: 0.52,
            delay: 0,
            attackSeconds: 0.006,
            filter: { type: 'lowpass', frequency: 1450 },
            priority: 3,
          },
          options,
        ),
        // detail: 非整数倍音ベル（2.756, 5.404）
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: clampHz(fundamental * PULSAR_BELL_RATIOS[1], MAX_SPARKLE_HZ),
            gain: 0.08,
            seconds: 0.42,
            delay: 0.005,
            attackSeconds: 0.005,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: clampHz(fundamental * PULSAR_BELL_RATIOS[2], MAX_SPARKLE_HZ),
            gain: 0.045,
            seconds: 0.3,
            delay: 0.01,
            attackSeconds: 0.005,
            priority: 3,
          },
          options,
        ),
        // tail: 時間差ディレイで広がる波紋音（第1波）
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: clampHz(fundamental * 2, MAX_SPARKLE_HZ),
            gain: 0.06,
            seconds: 0.56,
            delay: 0.14,
            attackSeconds: 0.018,
            priority: 3,
          },
          options,
        ),
      ];

      if (!reduced) {
        // tail: 時間差ディレイで広がる波紋音（第2波）
        tones.push(
          scaledTone(
            {
              layer: 'tail',
              wave: 'sine',
              frequency: clampHz(fundamental * PULSAR_BELL_RATIOS[1], MAX_SPARKLE_HZ),
              gain: 0.038,
              seconds: 0.64,
              delay: 0.28,
              attackSeconds: 0.022,
              priority: 3,
            },
            options,
          ),
        );
      }

      return tones;
    }
  }
}

/** 重力崩壊コア・パルス：満タン通知・発動・共鳴合体・収束解除 */
export function corePulseTones(
  phase: 'ready' | 'activate' | 'resonance' | 'end',
  chain?: number,
  options?: ToneOptions,
): readonly Tone[] {
  switch (phase) {
    case 'ready':
      // 完全5度 → オクターブ上の透明な3音チャイム（C5 → G5 → C6）
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'sine',
            frequency: 523.25,
            gain: 0.095,
            seconds: 0.26,
            delay: 0,
            attackSeconds: 0.008,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 783.99,
            gain: 0.082,
            seconds: 0.28,
            delay: 0.075,
            attackSeconds: 0.008,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 1046.5,
            gain: 0.068,
            seconds: 0.38,
            delay: 0.15,
            attackSeconds: 0.01,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: 523.25,
            gain: 0.038,
            seconds: 0.48,
            delay: 0.15,
            attackSeconds: 0.025,
            priority: 3,
          },
          options,
        ),
      ];

    case 'activate':
      return [
        // sub: 重厚な重力収束ベース（130→46Hz 下降後収束）
        scaledTone(
          {
            layer: 'sub',
            wave: 'sine',
            frequency: 130,
            endFrequency: 46,
            gain: 0.34,
            seconds: 0.64,
            delay: 0,
            attackSeconds: 0.01,
            filter: { type: 'lowpass', frequency: 180 },
            priority: 4,
          },
          options,
        ),
        // body: 共鳴上昇和音（D3 / A3 / D4）
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: 146.83,
            gain: 0.165,
            seconds: 0.72,
            delay: 0.025,
            attackSeconds: 0.014,
            filter: { type: 'lowpass', frequency: 880 },
            priority: 4,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: 220.0,
            gain: 0.145,
            seconds: 0.76,
            delay: 0.065,
            attackSeconds: 0.016,
            filter: { type: 'lowpass', frequency: 1150 },
            priority: 4,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'body',
            wave: 'sine',
            frequency: 293.66,
            gain: 0.13,
            seconds: 0.82,
            delay: 0.105,
            attackSeconds: 0.018,
            priority: 4,
          },
          options,
        ),
        // detail: 上昇アルペジオ（A4 / D5 / A5）＋収束ノイズ粒
        scaledTone(
          {
            layer: 'detail',
            wave: 'noise',
            frequency: 1500,
            gain: 0.09,
            seconds: 0.18,
            delay: 0,
            attackSeconds: 0.008,
            filter: { type: 'bandpass', frequency: 1500, endFrequency: 560, q: 1.8 },
            priority: 4,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 440.0,
            gain: 0.085,
            seconds: 0.42,
            delay: 0.085,
            attackSeconds: 0.01,
            priority: 4,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 587.33,
            gain: 0.076,
            seconds: 0.48,
            delay: 0.14,
            attackSeconds: 0.01,
            priority: 4,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 880.0,
            gain: 0.064,
            seconds: 0.56,
            delay: 0.195,
            attackSeconds: 0.012,
            priority: 4,
          },
          options,
        ),
        // tail: 宇宙の余韻
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: 587.33,
            gain: 0.076,
            seconds: 1.25,
            delay: 0.19,
            attackSeconds: 0.05,
            priority: 4,
          },
          options,
        ),
      ];

    case 'resonance': {
      const step = Math.min(10, Math.max(0, (chain ?? 1) - 1));
      const baseHz = clampHz(392 * 2 ** (step / 6), 1180);
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: baseHz,
            gain: 0.115,
            seconds: 0.38,
            delay: 0,
            attackSeconds: 0.006,
            filter: { type: 'lowpass', frequency: Math.max(900, baseHz * 2.8) },
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: clampHz(baseHz * 2, MAX_SPARKLE_HZ),
            gain: 0.066,
            seconds: 0.34,
            delay: 0.015,
            attackSeconds: 0.006,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: clampHz(baseHz * PULSAR_BELL_RATIOS[1], MAX_SPARKLE_HZ),
            gain: 0.038,
            seconds: 0.26,
            delay: 0.02,
            attackSeconds: 0.006,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: clampHz(baseHz * 1.5, MAX_SPARKLE_HZ),
            gain: 0.044,
            seconds: 0.52,
            delay: 0.05,
            attackSeconds: 0.02,
            priority: 3,
          },
          options,
        ),
      ];
    }

    case 'end':
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'sine',
            frequency: 329.63,
            endFrequency: 220.0,
            gain: 0.088,
            seconds: 0.38,
            delay: 0,
            attackSeconds: 0.015,
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 440.0,
            endFrequency: 293.66,
            gain: 0.055,
            seconds: 0.34,
            delay: 0.05,
            attackSeconds: 0.015,
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: 220.0,
            gain: 0.042,
            seconds: 0.55,
            delay: 0.12,
            attackSeconds: 0.03,
            priority: 2,
          },
          options,
        ),
      ];
  }
}

/** 限界リング超過の開始・解除アラート */
export function overLimitTones(
  kind: 'overLimitStart' | 'overLimitEnd',
  options?: ToneOptions,
): readonly Tone[] {
  switch (kind) {
    case 'overLimitStart':
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: 135,
            endFrequency: 88,
            gain: 0.09,
            seconds: 0.24,
            delay: 0,
            attackSeconds: 0.01,
            filter: { type: 'lowpass', frequency: 380 },
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 270,
            endFrequency: 210,
            gain: 0.04,
            seconds: 0.16,
            delay: 0.04,
            attackSeconds: 0.008,
            priority: 2,
          },
          options,
        ),
      ];

    case 'overLimitEnd':
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'sine',
            frequency: 220,
            endFrequency: 329.63,
            gain: 0.082,
            seconds: 0.28,
            delay: 0,
            attackSeconds: 0.012,
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 440,
            endFrequency: 523.25,
            gain: 0.052,
            seconds: 0.26,
            delay: 0.06,
            attackSeconds: 0.01,
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: 523.25,
            gain: 0.034,
            seconds: 0.42,
            delay: 0.1,
            attackSeconds: 0.024,
            priority: 2,
          },
          options,
        ),
      ];
  }
}

/** ゲームオーバー：重力崩壊の静かな終息（下降する透明な和音＋深い低域フェード） */
export function gameOverTones(options?: ToneOptions): readonly Tone[] {
  return [
    scaledTone(
      {
        layer: 'sub',
        wave: 'sine',
        frequency: 82.41,
        endFrequency: 36.71,
        gain: 0.22,
        seconds: 1.15,
        delay: 0,
        attackSeconds: 0.025,
        filter: { type: 'lowpass', frequency: 140 },
        priority: 4,
      },
      options,
    ),
    scaledTone(
      {
        layer: 'body',
        wave: 'sine',
        frequency: 329.63,
        gain: 0.105,
        seconds: 0.58,
        delay: 0.02,
        attackSeconds: 0.02,
        priority: 4,
      },
      options,
    ),
    scaledTone(
      {
        layer: 'body',
        wave: 'triangle',
        frequency: 246.94,
        gain: 0.095,
        seconds: 0.64,
        delay: 0.18,
        attackSeconds: 0.022,
        filter: { type: 'lowpass', frequency: 760 },
        priority: 4,
      },
      options,
    ),
    scaledTone(
      {
        layer: 'body',
        wave: 'sine',
        frequency: 196.0,
        gain: 0.088,
        seconds: 0.85,
        delay: 0.36,
        attackSeconds: 0.025,
        priority: 4,
      },
      options,
    ),
    scaledTone(
      {
        layer: 'detail',
        wave: 'sine',
        frequency: 659.25,
        endFrequency: 493.88,
        gain: 0.045,
        seconds: 0.55,
        delay: 0.08,
        attackSeconds: 0.024,
        priority: 4,
      },
      options,
    ),
    scaledTone(
      {
        layer: 'tail',
        wave: 'sine',
        frequency: 146.83,
        gain: 0.06,
        seconds: 1.25,
        delay: 0.32,
        attackSeconds: 0.08,
        priority: 4,
      },
      options,
    ),
  ];
}

/** 臨界警告：耳障りでない低中域の観測機器パルス */
export function criticalTones(options?: ToneOptions): readonly Tone[] {
  const pulseSeconds = Math.max(0.14, AUDIO.criticalSeconds);
  return [
    scaledTone(
      {
        layer: 'sub',
        wave: 'sine',
        frequency: AUDIO.criticalHz,
        endFrequency: Math.max(40, AUDIO.criticalHz * 0.8),
        gain: 0.095,
        seconds: pulseSeconds,
        delay: 0,
        attackSeconds: 0.012,
        filter: { type: 'lowpass', frequency: 140 },
        tailGroup: 'critical',
        priority: 2,
      },
      options,
    ),
    scaledTone(
      {
        layer: 'body',
        wave: 'sine',
        frequency: AUDIO.criticalHz * 3,
        endFrequency: AUDIO.criticalHz * 2.5,
        gain: 0.06,
        seconds: pulseSeconds,
        delay: 0.01,
        attackSeconds: 0.01,
        tailGroup: 'critical',
        priority: 2,
      },
      options,
    ),
    scaledTone(
      {
        layer: 'detail',
        wave: 'sine',
        frequency: AUDIO.criticalHz * 6,
        gain: 0.026,
        seconds: 0.09,
        delay: 0.02,
        attackSeconds: 0.008,
        tailGroup: 'critical',
        priority: 2,
      },
      options,
    ),
  ];
}

/** UI 操作音：フリップドット操作クリック（button）と自己ベスト更新和音（bestScore） */
export function uiTones(sound: UiSound, options?: ToneOptions): readonly Tone[] {
  switch (sound) {
    case 'button':
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: 740,
            endFrequency: 420,
            gain: 0.078,
            seconds: 0.028,
            delay: 0,
            attackSeconds: 0.004,
            filter: { type: 'bandpass', frequency: 920, q: 1.4 },
            priority: 2,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'noise',
            frequency: 2600,
            gain: 0.048,
            seconds: 0.018,
            delay: 0,
            attackSeconds: 0.004,
            filter: { type: 'bandpass', frequency: 2600, q: 2.2 },
            priority: 2,
          },
          options,
        ),
      ];

    case 'bestScore':
      // 透明な上昇ペンタトニック和音（C5 → E5 → G5 → C6）＋温かい中域と余韻
      return [
        scaledTone(
          {
            layer: 'body',
            wave: 'triangle',
            frequency: 261.63,
            gain: 0.095,
            seconds: 0.48,
            delay: 0,
            attackSeconds: 0.01,
            filter: { type: 'lowpass', frequency: 1100 },
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 523.25,
            gain: 0.08,
            seconds: 0.34,
            delay: 0.03,
            attackSeconds: 0.007,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 659.25,
            gain: 0.074,
            seconds: 0.36,
            delay: 0.09,
            attackSeconds: 0.007,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 783.99,
            gain: 0.07,
            seconds: 0.42,
            delay: 0.15,
            attackSeconds: 0.007,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'detail',
            wave: 'sine',
            frequency: 1046.5,
            gain: 0.064,
            seconds: 0.54,
            delay: 0.21,
            attackSeconds: 0.008,
            priority: 3,
          },
          options,
        ),
        scaledTone(
          {
            layer: 'tail',
            wave: 'sine',
            frequency: 783.99,
            gain: 0.044,
            seconds: 0.72,
            delay: 0.22,
            attackSeconds: 0.03,
            priority: 3,
          },
          options,
        ),
      ];
  }
}
