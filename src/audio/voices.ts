import type { TailGroup, Tone, ToneFilter } from './types';
import { AUDIO } from './tuning';
import { outputGuardCurve } from './output-guard';

type VoiceSource = OscillatorNode | AudioBufferSourceNode;

type Voice = {
  source: VoiceSource;
  filter: BiquadFilterNode | null;
  envelope: GainNode;
  tailGroup?: TailGroup;
  priority: 1 | 2 | 3 | 4;
  fading: boolean;
};

const TAIL_FADE_SECONDS = 0.012;
const STEAL_FADE_SECONDS = 0.008;
const OVERLAP_GAIN = 0.7;
const DEFAULT_PRIORITY: 1 | 2 | 3 | 4 = 2;
const DUCK_ATTACK_SECONDS = 0.015;
const ANALYSER_FFT_SIZE = 2048;
const ANALYSER_SMOOTHING = 0.78;
const NOISE_SEED = 0x6d2b79f5;

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function getNoiseBuffer(context: BaseAudioContext): AudioBuffer {
  const cached = noiseBuffers.get(context);
  if (cached) return cached;
  const sampleRate = Math.max(1, Math.round(context.sampleRate));
  const buffer = context.createBuffer(1, sampleRate, sampleRate);
  const channel = buffer.getChannelData(0);
  let state = NOISE_SEED;
  for (let i = 0; i < sampleRate; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    channel[i] = ((state >>> 0) / 0x80000000) - 1;
  }
  noiseBuffers.set(context, buffer);
  return buffer;
}

function clampFilterFrequency(frequency: number, sampleRate: number): number {
  const maxFreq = Math.max(20, sampleRate * 0.45);
  if (!Number.isFinite(frequency)) return Math.min(1000, maxFreq);
  return Math.min(maxFreq, Math.max(20, frequency));
}

function clampFilterQ(q: number | undefined): number {
  if (q === undefined || !Number.isFinite(q)) return 1;
  return Math.min(20, Math.max(0.2, q));
}

function holdParam(param: AudioParam, now: number, minFallback?: number): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
    return;
  }
  const current = Number.isFinite(param.value) ? param.value : (minFallback ?? 0);
  const held = minFallback !== undefined ? Math.max(minFallback, current) : current;
  param.cancelScheduledValues(now);
  param.setValueAtTime(held, now);
}

function createFilterNode(
  context: BaseAudioContext,
  filterSpec: ToneFilter,
  start: number,
  end: number,
): BiquadFilterNode {
  const filter = context.createBiquadFilter();
  filter.type = filterSpec.type;
  const startFreq = clampFilterFrequency(filterSpec.frequency, context.sampleRate);
  filter.frequency.setValueAtTime(startFreq, start);
  if (filterSpec.endFrequency !== undefined) {
    const endFreq = clampFilterFrequency(filterSpec.endFrequency, context.sampleRate);
    filter.frequency.exponentialRampToValueAtTime(endFreq, end);
  }
  filter.Q.setValueAtTime(clampFilterQ(filterSpec.q), start);
  return filter;
}

export function createVoices(context: BaseAudioContext) {
  const duckBus = context.createGain();
  const master = context.createGain();
  const guard = context.createWaveShaper();
  duckBus.gain.value = 1;
  master.gain.value = 0;
  guard.curve = outputGuardCurve();
  guard.oversample = 'none';

  let analyser: AnalyserNode | null = null;
  if (typeof context.createAnalyser === 'function') {
    try {
      analyser = context.createAnalyser();
      analyser.fftSize = ANALYSER_FFT_SIZE;
      analyser.smoothingTimeConstant = ANALYSER_SMOOTHING;
    } catch {
      analyser = null;
    }
  }

  duckBus.connect(master);
  master.connect(guard);
  if (analyser) {
    guard.connect(analyser);
    analyser.connect(context.destination);
  } else {
    guard.connect(context.destination);
  }

  const active = new Set<Voice>();
  const draining = new Set<Voice>();
  let volumeInitialized = false;
  let trimmedTails = 0;

  function release(voice: Voice): void {
    const removedActive = active.delete(voice);
    const removedDraining = draining.delete(voice);
    if (!removedActive && !removedDraining) return;
    voice.source.disconnect();
    voice.filter?.disconnect();
    voice.envelope.disconnect();
  }

  function fadeOutVoice(voice: Voice, now: number, fadeSeconds: number): void {
    holdParam(voice.envelope.gain, now, AUDIO.floor);
    voice.envelope.gain.exponentialRampToValueAtTime(AUDIO.floor, now + fadeSeconds);
    try { voice.source.stop(now + fadeSeconds); } catch { /* 既に終了した音 */ }
    voice.fading = true;
  }

  function stealLowestPriorityVoice(incomingPriority: 1 | 2 | 3 | 4, now: number): boolean {
    let victim: Voice | null = null;
    for (const voice of active) {
      if (voice.fading || voice.priority >= incomingPriority) continue;
      if (!victim || voice.priority < victim.priority) {
        victim = voice;
      }
    }
    if (!victim) return false;
    active.delete(victim);
    draining.add(victim);
    fadeOutVoice(victim, now, STEAL_FADE_SECONDS);
    return true;
  }

  return {
    get count(): number { return active.size; },
    get trimmedTails(): number { return trimmedTails; },
    get analyser(): AnalyserNode | null { return analyser; },

    setVolume(volume: number): void {
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      // 最初はまだ音が無いので直接設定し、最初の一投だけ弱くなるのを防ぐ。
      if (!volumeInitialized) master.gain.setValueAtTime(volume, now);
      else master.gain.setTargetAtTime(volume, now, AUDIO.smoothing);
      volumeInitialized = true;
    },

    duck(depth = 0.45, holdSeconds = 0.15, releaseSeconds = 0.25): void {
      const now = context.currentTime;
      const targetDepth = Math.min(1, Math.max(AUDIO.floor, Number.isFinite(depth) ? depth : 0.45));
      const hold = Math.max(0, Number.isFinite(holdSeconds) ? holdSeconds : 0.15);
      const releaseDuration = Math.max(0.005, Number.isFinite(releaseSeconds) ? releaseSeconds : 0.25);
      const downAt = now + DUCK_ATTACK_SECONDS;
      const holdEnd = downAt + hold;
      const releaseEnd = holdEnd + releaseDuration;
      holdParam(duckBus.gain, now, AUDIO.floor);
      duckBus.gain.linearRampToValueAtTime(targetDepth, downAt);
      if (hold > 0) {
        duckBus.gain.setValueAtTime(targetDepth, holdEnd);
      }
      duckBus.gain.linearRampToValueAtTime(1, releaseEnd);
    },

    play(tones: readonly Tone[]): number {
      const now = context.currentTime;
      // 連射では古い余韻だけを短くし、新しい一投の全成分と立上りを残す。
      const groups = new Set<TailGroup>();
      for (const tone of tones) {
        if (tone.tailGroup) groups.add(tone.tailGroup);
      }
      const crowded = new Set<TailGroup>();
      if (groups.size > 0) {
        for (const voice of active) {
          if (!voice.tailGroup || voice.fading || !groups.has(voice.tailGroup)) continue;
          crowded.add(voice.tailGroup);
          fadeOutVoice(voice, now, TAIL_FADE_SECONDS);
          trimmedTails++;
        }
      }

      let played = 0;
      for (const tone of tones) {
        const priority = tone.priority ?? DEFAULT_PRIORITY;
        if (active.size >= AUDIO.maxVoices) {
          if (!stealLowestPriorityVoice(priority, now)) continue;
        }

        const start = now + Math.max(0, Number.isFinite(tone.delay) ? tone.delay : 0);
        const duration = Math.max(Number.isFinite(tone.seconds) ? tone.seconds : 0.002, 0.002);
        const requestedAttack = Math.max(0.0005, Number.isFinite(tone.attackSeconds) ? (tone.attackSeconds ?? AUDIO.attack) : AUDIO.attack);
        const attack = Math.min(requestedAttack, duration * 0.9);
        const end = Math.max(start + duration, start + attack + 0.0005);

        let source: VoiceSource;
        if (tone.wave === 'noise') {
          const noiseSource = context.createBufferSource();
          noiseSource.buffer = getNoiseBuffer(context);
          noiseSource.loop = true;
          source = noiseSource;
        } else {
          const oscillator = context.createOscillator();
          oscillator.type = tone.wave;
          const startFreq = Math.max(1, Number.isFinite(tone.frequency) ? tone.frequency : 440);
          oscillator.frequency.setValueAtTime(startFreq, start);
          if (tone.endFrequency !== undefined && Number.isFinite(tone.endFrequency)) {
            oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, tone.endFrequency), end);
          }
          source = oscillator;
        }

        const filter = tone.filter ? createFilterNode(context, tone.filter, start, end) : null;
        const envelope = context.createGain();
        const rawPeak = (Number.isFinite(tone.gain) ? Math.max(0, tone.gain) : 0)
          * (tone.tailGroup && crowded.has(tone.tailGroup) ? OVERLAP_GAIN : 1);
        const peakGain = Math.max(AUDIO.floor, rawPeak);

        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(peakGain, start + attack);
        envelope.gain.exponentialRampToValueAtTime(AUDIO.floor, end);

        if (filter) {
          source.connect(filter);
          filter.connect(envelope);
        } else {
          source.connect(envelope);
        }
        envelope.connect(duckBus);

        const voice: Voice = {
          source,
          filter,
          envelope,
          tailGroup: tone.tailGroup,
          priority,
          fading: false,
        };
        active.add(voice);
        source.onended = () => release(voice);
        source.start(start);
        source.stop(end);
        played++;
      }
      return played;
    },

    stop(): void {
      const now = context.currentTime;
      for (const voice of [...active, ...draining]) {
        // 予約した音も切り離し、再開や音の設定変更の後に古い音を出さない。
        try { voice.source.stop(now); } catch { /* 既に終了した音 */ }
        release(voice);
      }
    },
  };
}
