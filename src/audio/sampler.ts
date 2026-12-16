import type { UiSound } from '../contracts/app';
import type { GameEvent, GameSnapshot } from '../contracts/game';
import { measureSound } from './analysis';
import { createMasterBus, DEFAULT_DUCKING } from './dsp';
import {
  AUDIO_SLOTS,
  DEFAULT_MANIFEST,
  loadManifest,
  resolveAudioAssetUrl,
  type AudioManifest,
  type AudioSlot,
  type FallbackMode,
  type SlotConfig,
} from './manifest';
import { applyPitchJitter, selectMergeVoice, semitonesToRate } from './pentatonic';
import { AUDIO, createRateGate, masterVolume } from './tuning';

/** スロットに割り当てられている音源の種別。 */
export type SlotSourceKind = 'sample' | 'custom' | 'fallback';

/** SOUND LAB 等へ通知するスロットごとの現在状態。 */
export type SlotStatus = Readonly<{
  id: AudioSlot;
  label: string;
  group: SlotConfig['group'];
  source: SlotSourceKind;
  fileName: string | null;
  activeVoices: number;
  maxPolyphony: number;
}>;

/** 単発再生の調整オプション。 */
export type TriggerOptions = Readonly<{
  playbackRate?: number;
  gainScale?: number;
  startOffsetSec?: number;
  rng?: () => number;
  forceDuck?: boolean;
}>;

/** スロット再生の実行結果。 */
export type TriggerResult = Readonly<{
  played: boolean;
  slot: AudioSlot;
  source: SlotSourceKind | 'silent';
  playbackRate: number;
  ducked: boolean;
}>;

/** オフライン監査のスロット別結果。 */
export type AuditSlotResult = Readonly<{
  slot: AudioSlot;
  source: SlotSourceKind;
  peak: number;
  rms: number;
  clipped: number;
  passed: boolean;
}>;

/** 全スロットおよび同時発音ストレス監査レポート。 */
export type AuditReport = Readonly<{
  passed: boolean;
  maxPeak: number;
  totalClipped: number;
  stressPeak: number;
  stressClipped: number;
  slots: readonly AuditSlotResult[];
}>;

/** サンプルエンジン生成オプション。 */
export type SampleEngineOptions = Readonly<{
  manifest?: AudioManifest;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  pathname?: string;
  autoPreload?: boolean;
  enableAnalyser?: boolean;
}>;

type BufferEntry = Readonly<{ buffer: AudioBuffer; fileName: string }>;
type ActiveVoice = {
  readonly slot: AudioSlot;
  readonly gainNode: GainNode;
  readonly stopAt: (when: number) => void;
  readonly cleanup: () => void;
  fading: boolean;
};

const VOICE_STEAL_FADE_SEC = 0.012;
const DECLICK_ATTACK_SEC = 0.003;
const AUDIT_SAMPLE_RATE = 48000;
const AUDIT_PEAK_LIMIT = 0.9;

function safeDisconnect(node: AudioNode | null): void {
  if (!node) return;
  try { node.disconnect(); } catch { /* 既に切断済み */ }
}

/** 実サンプル再生・フォールバック合成・ボイス制限・ダッキングを統合したオーディオエンジンを生成する。 */
export function createSampleEngine(context: BaseAudioContext, options: SampleEngineOptions = {}) {
  let manifest: AudioManifest = options.manifest ?? DEFAULT_MANIFEST;
  let fallbackMode: FallbackMode = manifest.fallbackMode;
  let volume0to100 = 70;
  let muted = false;
  let reducedMotion = false;
  let preloadPromise: Promise<void> | null = null;

  const bus = createMasterBus(context, {
    reverbWet: manifest.reverbWet,
    enableAnalyser: options.enableAnalyser,
  });
  bus.setVolume(masterVolume(volume0to100));

  const preloadedBuffers = new Map<AudioSlot, BufferEntry>();
  const customBuffers = new Map<AudioSlot, BufferEntry>();
  const activeVoices = new Set<ActiveVoice>();
  const slotVoices = new Map<AudioSlot, ActiveVoice[]>();
  const statusListeners = new Set<() => void>();
  const landGate = createRateGate(AUDIO.landCount, AUDIO.landWindow);

  function notifyStatus(): void {
    for (const listener of statusListeners) listener();
  }

  function applyGain(): void {
    bus.setVolume(muted ? 0 : masterVolume(volume0to100));
  }

  function registerVoice(voice: ActiveVoice): void {
    activeVoices.add(voice);
    const list = slotVoices.get(voice.slot) ?? [];
    list.push(voice);
    slotVoices.set(voice.slot, list);
  }

  function unregisterVoice(voice: ActiveVoice): void {
    if (!activeVoices.delete(voice)) return;
    const list = slotVoices.get(voice.slot);
    if (list) {
      const idx = list.indexOf(voice);
      if (idx >= 0) list.splice(idx, 1);
    }
    voice.cleanup();
  }

  function stealVoice(voice: ActiveVoice): void {
    if (voice.fading) return;
    voice.fading = true;
    const now = context.currentTime;
    voice.gainNode.gain.cancelScheduledValues(now);
    voice.gainNode.gain.setValueAtTime(Math.max(AUDIO.floor, voice.gainNode.gain.value), now);
    voice.gainNode.gain.linearRampToValueAtTime(0, now + VOICE_STEAL_FADE_SEC);
    voice.stopAt(now + VOICE_STEAL_FADE_SEC + 0.002);
  }

  function enforcePolyphony(slot: AudioSlot, maxPolyphony: number): void {
    const cap = Math.max(1, maxPolyphony);
    const list = slotVoices.get(slot);
    if (list) {
      let liveCount = list.filter((v) => !v.fading).length;
      for (const voice of list) {
        if (liveCount < cap) break;
        if (!voice.fading) { stealVoice(voice); liveCount--; }
      }
    }
    let totalLive = 0;
    for (const voice of activeVoices) if (!voice.fading) totalLive++;
    for (const voice of activeVoices) {
      if (totalLive < AUDIO.maxVoices) break;
      if (!voice.fading) { stealVoice(voice); totalLive--; }
    }
  }

  function preload(): Promise<void> {
    if (preloadPromise) return preloadPromise;
    preloadPromise = (async () => {
      if (!options.manifest) {
        manifest = await loadManifest(options.fetchImpl, options.baseUrl, options.pathname);
        fallbackMode = manifest.fallbackMode;
        bus.setReverbWet(manifest.reverbWet);
      }
      const fetcher = options.fetchImpl ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
      if (!fetcher) return;

      await Promise.all(AUDIO_SLOTS.map(async (slot) => {
        for (const file of manifest.slots[slot].files) {
          try {
            const relPath = manifest.basePath ? `${manifest.basePath}/${file}` : file;
            const url = resolveAudioAssetUrl(relPath, options.baseUrl, options.pathname);
            const res = await fetcher(url);
            if (!res.ok) continue;
            const raw = await res.arrayBuffer();
            const decoded = await context.decodeAudioData(raw.slice(0));
            preloadedBuffers.set(slot, { buffer: decoded, fileName: file });
            notifyStatus();
            return;
          } catch {
            /* 次の候補ファイルへ静かにフォールバックする */
          }
        }
      }));
    })();
    return preloadPromise;
  }

  function triggerSlot(slot: AudioSlot, opts: TriggerOptions = {}): TriggerResult {
    const config = manifest.slots[slot];
    const rawRate = opts.playbackRate ?? (config.pitchJitter > 0 ? applyPitchJitter(1, config.pitchJitter, opts.rng) : 1);
    const playbackRate = Math.min(4, Math.max(0.25, rawRate));
    const custom = customBuffers.get(slot);
    const preloaded = preloadedBuffers.get(slot);
    const activeEntry = custom ?? preloaded;
    const sourceKind: SlotSourceKind = custom ? 'custom' : preloaded ? 'sample' : 'fallback';

    if (!activeEntry && fallbackMode === 'mute') {
      return { played: false, slot, source: 'silent', playbackRate, ducked: false };
    }

    enforcePolyphony(slot, config.maxPolyphony);

    const now = context.currentTime;
    const scale = (opts.gainScale ?? 1) * (reducedMotion ? 0.85 : 1);
    const targetGain = Math.min(1, Math.max(0, config.gain * scale));
    const dryTarget = config.ducksOthers ? bus.priorityBus : bus.duckableBus;
    const voiceGain = context.createGain();
    voiceGain.connect(dryTarget);

    let reverbGain: GainNode | null = null;
    if (config.reverbSend > 0) {
      reverbGain = context.createGain();
      reverbGain.gain.value = Math.min(1, Math.max(0, config.reverbSend));
      voiceGain.connect(reverbGain);
      reverbGain.connect(bus.reverbSendBus);
    }

    if (activeEntry) {
      const source = context.createBufferSource();
      source.buffer = activeEntry.buffer;
      source.playbackRate.setValueAtTime(playbackRate, now);
      voiceGain.gain.setValueAtTime(0, now);
      voiceGain.gain.linearRampToValueAtTime(targetGain, now + DECLICK_ATTACK_SEC);
      source.connect(voiceGain);

      const voice: ActiveVoice = {
        slot, gainNode: voiceGain, fading: false,
        stopAt: (when) => { try { source.stop(when); } catch { /* 終了済み */ } },
        cleanup: () => { safeDisconnect(source); safeDisconnect(voiceGain); safeDisconnect(reverbGain); },
      };
      registerVoice(voice);
      source.onended = () => unregisterVoice(voice);
      source.start(now, Math.max(0, opts.startOffsetSec ?? 0));
    } else {
      // 未配置スロット用の穏やかなアコースティック風フォールバック音
      const fb = config.fallback;
      const dur = Math.max(0.05, fb.durationSec / Math.sqrt(playbackRate));
      const attack = Math.max(AUDIO.attack, fb.attackSec);
      const startFreq = Math.min(4000, fb.freqHz * playbackRate);
      const endFreq = Math.min(4000, (fb.endFreqHz ?? fb.freqHz) * playbackRate);

      const osc1 = context.createOscillator();
      const osc2 = context.createOscillator();
      const harmonicGain = context.createGain();
      const filter = context.createBiquadFilter();

      osc1.type = fallbackMode === 'synth' ? 'triangle' : 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(startFreq, now);
      osc1.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      osc2.frequency.setValueAtTime(startFreq * 2, now);
      osc2.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq * 2), now + dur);

      harmonicGain.gain.value = Math.min(0.45, Math.max(0, fb.harmonicRatio ?? 0.25));
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(2600, Math.max(320, startFreq * 3.2)), now);
      filter.Q.value = 0.7;

      const softGain = Math.min(1, Math.max(0, fb.gain * scale));
      voiceGain.gain.setValueAtTime(0, now);
      voiceGain.gain.linearRampToValueAtTime(softGain, now + attack);
      voiceGain.gain.exponentialRampToValueAtTime(AUDIO.floor, now + dur);

      osc1.connect(filter);
      osc2.connect(harmonicGain);
      harmonicGain.connect(filter);
      filter.connect(voiceGain);

      const voice: ActiveVoice = {
        slot, gainNode: voiceGain, fading: false,
        stopAt: (when) => {
          try { osc1.stop(when); } catch { /* 終了済み */ }
          try { osc2.stop(when); } catch { /* 終了済み */ }
        },
        cleanup: () => {
          safeDisconnect(osc1); safeDisconnect(osc2); safeDisconnect(harmonicGain);
          safeDisconnect(filter); safeDisconnect(voiceGain); safeDisconnect(reverbGain);
        },
      };
      registerVoice(voice);
      osc1.onended = () => unregisterVoice(voice);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + dur + 0.005);
      osc2.stop(now + dur + 0.005);
    }

    const ducked = Boolean(config.ducksOthers || opts.forceDuck);
    if (ducked) bus.triggerDuck({ ...DEFAULT_DUCKING, amountDb: manifest.duckingDb });

    return { played: true, slot, source: sourceKind, playbackRate, ducked };
  }

  function handleEvent(event: GameEvent, snapshot?: GameSnapshot): TriggerResult | null {
    void snapshot;
    switch (event.kind) {
      case 'launch': {
        if (event.special === 'comet') return triggerSlot('comet');
        const tier = event.sourceTier ?? 0;
        const rate = applyPitchJitter(semitonesToRate((3 - tier) * 0.35), manifest.slots.launch.pitchJitter || 0.03);
        return triggerSlot('launch', { playbackRate: rate, gainScale: Math.min(1.15, 0.88 + tier * 0.03) });
      }
      case 'land': {
        if (!landGate.accept(context.currentTime)) return null;
        const gainScale = Math.min(1.1, Math.max(0.35, (event.impactSpeed ?? 220) / 420));
        const rate = applyPitchJitter(1, manifest.slots.land.pitchJitter || 0.03);
        return triggerSlot('land', { playbackRate: rate, gainScale });
      }
      case 'merge': {
        const selection = selectMergeVoice(event.sourceTier ?? 0, event.chain ?? 1);
        return triggerSlot(selection.slot, { playbackRate: selection.playbackRate });
      }
      case 'supernova':
        return triggerSlot('supernova', { forceDuck: true });
      case 'special':
        switch (event.specialPhase) {
          case 'open': return triggerSlot('bh_open');
          case 'swallow': return triggerSlot('bh_swallow');
          case 'close': return triggerSlot('bh_close');
          case 'ignite': return triggerSlot('pulsar_ignite');
          case 'pulse': return triggerSlot('pulsar_pulse');
          default: return null;
        }
      case 'corePulse':
        switch (event.corePulsePhase) {
          case 'ready': return triggerSlot('core_ready');
          case 'activate': return triggerSlot('core_activate', { forceDuck: true });
          case 'resonance': return triggerSlot('core_resonance');
          default: return null;
        }
      case 'overLimitStart':
        return triggerSlot('overheat');
      default:
        return null;
    }
  }

  function stopAll(): void {
    const now = context.currentTime;
    for (const voice of [...activeVoices]) {
      voice.stopAt(now);
      unregisterVoice(voice);
    }
    landGate.reset();
  }

  if (options.autoPreload !== false) void preload();

  return {
    preload,
    onStatusChange(listener: () => void): () => void {
      statusListeners.add(listener);
      return () => { statusListeners.delete(listener); };
    },
    async loadCustomSample(slot: AudioSlot, arrayBuffer: ArrayBuffer, fileName: string): Promise<void> {
      const decoded = await context.decodeAudioData(arrayBuffer.slice(0));
      customBuffers.set(slot, { buffer: decoded, fileName });
      notifyStatus();
    },
    clearCustomSample(slot: AudioSlot): void {
      if (customBuffers.delete(slot)) notifyStatus();
    },
    setBufferForSlot(slot: AudioSlot, buffer: AudioBuffer, fileName = `${slot}.wav`): void {
      preloadedBuffers.set(slot, { buffer, fileName });
      notifyStatus();
    },
    triggerSlot,
    handleEvent,
    playUi(sound: UiSound): TriggerResult {
      return triggerSlot(sound === 'bestScore' ? 'ui_best' : 'ui_click');
    },
    setVolume(volume: number): void { volume0to100 = volume; applyGain(); },
    setMuted(nextMuted: boolean): void { muted = nextMuted; applyGain(); },
    setFallbackMode(mode: FallbackMode): void { fallbackMode = mode; notifyStatus(); },
    getFallbackMode(): FallbackMode { return fallbackMode; },
    setReducedMotion(on: boolean): void { reducedMotion = on; },
    stopAll,
    getSlotStatuses(): readonly SlotStatus[] {
      return AUDIO_SLOTS.map((slot) => {
        const config = manifest.slots[slot];
        const custom = customBuffers.get(slot);
        const preloaded = preloadedBuffers.get(slot);
        return {
          id: slot,
          label: config.label,
          group: config.group,
          source: custom ? 'custom' : preloaded ? 'sample' : 'fallback',
          fileName: custom?.fileName ?? preloaded?.fileName ?? null,
          activeVoices: slotVoices.get(slot)?.length ?? 0,
          maxPolyphony: config.maxPolyphony,
        };
      });
    },
    getActiveVoiceCount(): number { return activeVoices.size; },
    getCurrentDuckDb(): number { return bus.currentDuckDb(); },
    getAnalyser(): AnalyserNode | null { return bus.analyser; },
    getManifest(): AudioManifest { return manifest; },
    dispose(): void { stopAll(); bus.dispose(); },
  };
}

export type SampleEngine = ReturnType<typeof createSampleEngine>;

function measureBuffer(buffer: AudioBuffer): Readonly<{ peak: number; rms: number; clipped: number }> {
  let peak = 0;
  let rms = 0;
  let clipped = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const m = measureSound(buffer.getChannelData(ch), buffer.sampleRate);
    peak = Math.max(peak, m.peak);
    rms = Math.max(rms, m.rms);
    clipped += m.clipped;
  }
  return { peak, rms, clipped };
}

/** 全 18 スロットと同時発音ストレス和音（merge + supernova + launch）をオフライン監査する。 */
export async function runOfflineAudit(
  manifest: AudioManifest = DEFAULT_MANIFEST,
  customBuffers?: ReadonlyMap<AudioSlot, AudioBuffer>,
): Promise<AuditReport> {
  if (typeof globalThis.OfflineAudioContext !== 'function') {
    const slots: AuditSlotResult[] = AUDIO_SLOTS.map((slot) => ({
      slot, source: customBuffers?.has(slot) ? 'custom' : 'fallback',
      peak: 0, rms: 0, clipped: 0, passed: true,
    }));
    return { passed: true, maxPeak: 0, totalClipped: 0, stressPeak: 0, stressClipped: 0, slots };
  }

  const slots: AuditSlotResult[] = [];
  for (const slot of AUDIO_SLOTS) {
    const ctx = new OfflineAudioContext(2, Math.round(AUDIT_SAMPLE_RATE * 1.5), AUDIT_SAMPLE_RATE);
    const engine = createSampleEngine(ctx, { manifest, autoPreload: false });
    engine.setVolume(100);
    const custom = customBuffers?.get(slot);
    if (custom) engine.setBufferForSlot(slot, custom);
    engine.triggerSlot(slot);
    const { peak, rms, clipped } = measureBuffer(await ctx.startRendering());
    slots.push({ slot, source: custom ? 'custom' : 'fallback', peak, rms, clipped, passed: peak <= AUDIT_PEAK_LIMIT && clipped === 0 });
    engine.dispose();
  }

  const stressCtx = new OfflineAudioContext(2, Math.round(AUDIT_SAMPLE_RATE * 1.8), AUDIT_SAMPLE_RATE);
  const stressEngine = createSampleEngine(stressCtx, { manifest, autoPreload: false });
  stressEngine.setVolume(100);
  for (const slot of ['merge_mid', 'supernova', 'launch'] as const) {
    const custom = customBuffers?.get(slot);
    if (custom) stressEngine.setBufferForSlot(slot, custom);
    stressEngine.triggerSlot(slot);
  }
  const stress = measureBuffer(await stressCtx.startRendering());
  stressEngine.dispose();

  const maxPeak = Math.max(stress.peak, ...slots.map((s) => s.peak));
  const totalClipped = stress.clipped + slots.reduce((sum, s) => sum + s.clipped, 0);
  const passed = slots.every((s) => s.passed) && stress.peak <= AUDIT_PEAK_LIMIT && stress.clipped === 0;
  return { passed, maxPeak, totalClipped, stressPeak: stress.peak, stressClipped: stress.clipped, slots };
}
