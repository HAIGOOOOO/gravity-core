import type { GameEvent, Tier } from '../contracts/game';
import { impactStrength } from '../effects/appearance';
import { outputGuardCurve } from './output-guard';
import {
  ALL_STEMS,
  SOUND_SLOT_MAP,
  preferredExtensions,
  resolveAudioBaseUrl,
  stemUrl,
  type AudioExt,
  type SoundSlotId,
} from './sample-catalog';
import { AUDIO, createRateGate, masterVolume } from './tuning';

const TAIL_FADE_SECONDS = 0.015;
const CRITICAL_INTERVAL_MS = 1050;
const DUCK_DEPTH = 0.35;
const DUCK_ATTACK_SECONDS = 0.018;
const DUCK_RELEASE_SECONDS = 0.42;

export type PlaySlotOptions = {
  gain?: number;
  playbackRate?: number;
  delay?: number;
  takeIndex?: number;
  bypassRateLimit?: boolean;
};

export type SampleEngineDiagnostics = {
  state: string;
  voices: number;
  volume: number;
  sfx: boolean;
  loaded: number;
  total: number;
  format: AudioExt;
  critical: boolean;
};

type ActiveVoice = {
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  priority: number;
  startedAt: number;
  tailGroup?: 'launch' | 'critical';
  fading: boolean;
};

/** 半音差を playbackRate に変換する（±3 半音以内に制限して自然な音色を保つ）。 */
export function semitonesToPlaybackRate(semitones: number): number {
  const clamped = Math.max(-3, Math.min(3, Number.isFinite(semitones) ? semitones : 0));
  return 2 ** (clamped / 12);
}

/** 天体の大きさ（Tier 0〜8）に応じた質量感のピッチと音量倍率を返す。大きい天体ほど重く低い。 */
export function tierWeightProfile(tier: Tier, kind: 'merge' | 'launch' | 'land'): { rate: number; gainScale: number } {
  const t = Math.max(0, Math.min(8, tier)) / 8;
  if (kind === 'merge') {
    // Tier 0: +0.6st / 0.90x → Tier 8: -2.2st / 1.08x
    return {
      rate: semitonesToPlaybackRate(0.6 - t * 2.8),
      gainScale: 0.9 + t * 0.18,
    };
  }
  if (kind === 'launch') {
    // Tier 0: +1.2st / 0.92x → Tier 8: -2.0st / 1.08x
    return {
      rate: semitonesToPlaybackRate(1.2 - t * 3.2),
      gainScale: 0.92 + t * 0.16,
    };
  }
  // land: Tier 0: +0.8st → Tier 8: -1.8st
  return {
    rate: semitonesToPlaybackRate(0.8 - t * 2.6),
    gainScale: 0.88 + t * 0.2,
  };
}

/** 連鎖数から対応する合体スロットを返す。 */
export function mergeSlotForChain(chain: number): SoundSlotId {
  const c = Math.max(1, Math.min(5, Math.round(Number.isFinite(chain) ? chain : 1)));
  return `merge_c${c}` as SoundSlotId;
}

/** 100% 本物録音サンプル再生エンジン（合成音・発振器は一切使用しない）。 */
export class SampleAudioEngine {
  private context: AudioContext | null = null;
  private duckBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly rawCache = new Map<string, ArrayBuffer>();
  private readonly rawPromises = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly decodePromises = new Map<string, Promise<AudioBuffer | null>>();
  private readonly active = new Set<ActiveVoice>();
  private readonly takeCursors = new Map<SoundSlotId, number>();
  private readonly lastPlayedAt = new Map<SoundSlotId, number>();
  private readonly landGate = createRateGate(AUDIO.landCount, AUDIO.landWindow);
  private readonly exts: readonly [AudioExt, AudioExt];
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch | null;

  private sfx = true;
  private volume = 70;
  private suspended = false;
  private criticalOn = false;
  private criticalTimer: ReturnType<typeof setInterval> | null = null;
  private silenceUntil = 0;
  private volumeInitialized = false;
  private preloadStarted = false;

  constructor(options?: { baseUrl?: string; fetchFn?: typeof fetch | null; exts?: readonly [AudioExt, AudioExt] }) {
    this.baseUrl = options?.baseUrl ?? resolveAudioBaseUrl();
    this.exts = options?.exts ?? preferredExtensions();
    this.fetchFn =
      options?.fetchFn !== undefined
        ? options.fetchFn
        : typeof globalThis.fetch === 'function'
          ? globalThis.fetch.bind(globalThis)
          : null;

    // タイトル表示中から裏で音声バイト列を先読みし、初回操作直後から遅れずに鳴らす。
    if (typeof window !== 'undefined' && this.fetchFn) {
      this.prefetchAllRaw();
      this.installEarlyGestureWarmup();
    }
  }

  private installEarlyGestureWarmup(): void {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    const warm = () => {
      this.unlock();
    };
    document.addEventListener('pointerdown', warm, { once: true, passive: true });
    document.addEventListener('keydown', warm, { once: true, passive: true });
  }

  /** 全音声のバイト列を fetch 先読みする（AudioContext 不要）。 */
  prefetchAllRaw(): void {
    if (this.preloadStarted || !this.fetchFn) return;
    this.preloadStarted = true;
    for (const stem of ALL_STEMS) {
      void this.fetchStemBytes(stem);
    }
  }

  private async fetchStemBytes(stem: string): Promise<ArrayBuffer | null> {
    const cached = this.rawCache.get(stem);
    if (cached) return cached;
    const inflight = this.rawPromises.get(stem);
    if (inflight) return inflight;
    if (!this.fetchFn) return null;

    const promise = (async () => {
      for (const ext of this.exts) {
        try {
          const res = await this.fetchFn!(stemUrl(stem, ext, this.baseUrl));
          if (!res.ok) continue;
          const bytes = await res.arrayBuffer();
          if (bytes.byteLength > 0) {
            this.rawCache.set(stem, bytes);
            return bytes;
          }
        } catch {
          // 次の拡張子（フォールバック形式）を試す
        }
      }
      return null;
    })();
    this.rawPromises.set(stem, promise);
    return promise;
  }

  private async decodeStem(stem: string): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(stem);
    if (cached) return cached;
    const inflight = this.decodePromises.get(stem);
    if (inflight) return inflight;
    const ctx = this.context;
    if (!ctx) return null;

    const promise = (async () => {
      const bytes = await this.fetchStemBytes(stem);
      if (bytes) {
        try {
          const decoded = await ctx.decodeAudioData(bytes.slice(0));
          this.bufferCache.set(stem, decoded);
          return decoded;
        } catch {
          // 優先形式でデコードに失敗した場合、もう一方の形式で再取得を試みる
        }
      }
      if (this.fetchFn) {
        for (const ext of this.exts) {
          try {
            const res = await this.fetchFn(stemUrl(stem, ext, this.baseUrl));
            if (!res.ok) continue;
            const altBytes = await res.arrayBuffer();
            const decoded = await ctx.decodeAudioData(altBytes.slice(0));
            this.rawCache.set(stem, altBytes);
            this.bufferCache.set(stem, decoded);
            return decoded;
          } catch {
            // 録音が得られない場合は合成で埋めず無音のままにする
          }
        }
      }
      return null;
    })();
    this.decodePromises.set(stem, promise);
    return promise;
  }

  /** AudioContext を初期化し、全サンプルを先読みデコードする。 */
  unlock(): void {
    if (!this.context) {
      if (typeof globalThis.AudioContext !== 'function') return;
      try {
        const ctx = new AudioContext();
        const duckBus = ctx.createGain();
        const master = ctx.createGain();
        const guard = ctx.createWaveShaper();
        guard.curve = outputGuardCurve();
        guard.oversample = 'none';

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -3;
        limiter.knee.value = 6;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.1;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;

        master.gain.value = 0;
        duckBus.gain.value = 1;

        duckBus.connect(master);
        master.connect(guard);
        guard.connect(limiter);
        limiter.connect(analyser);
        analyser.connect(ctx.destination);

        this.context = ctx;
        this.duckBus = duckBus;
        this.masterGain = master;
        this.analyser = analyser;
        this.applyMasterVolume();
      } catch {
        this.context = null;
        return;
      }
    }
    if (!this.suspended) {
      void this.context.resume().catch(() => {});
    }
    void this.preloadAll();
  }

  /** 全サンプルのデコード完了を待つ（dev/sound.html やテストでも利用）。 */
  async preloadAll(): Promise<number> {
    if (!this.context) return 0;
    const results = await Promise.all(ALL_STEMS.map((stem) => this.decodeStem(stem)));
    return results.filter((buf): buf is AudioBuffer => buf !== null).length;
  }

  private applyMasterVolume(): void {
    if (!this.context || !this.masterGain) return;
    const target = this.sfx && !this.suspended ? masterVolume(this.volume) : 0;
    const now = this.context.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    if (!this.volumeInitialized) {
      this.masterGain.gain.setValueAtTime(target, now);
    } else {
      this.masterGain.gain.setTargetAtTime(target, now, AUDIO.smoothing);
    }
    this.volumeInitialized = true;
  }

  private canPlay(): boolean {
    return (
      !!this.context &&
      !!this.duckBus &&
      !this.suspended &&
      this.sfx &&
      masterVolume(this.volume) > 0 &&
      this.context.state === 'running'
    );
  }

  setSettings(settings: { sfx: boolean; volume: number }): void {
    this.sfx = settings.sfx;
    this.volume = settings.volume;
    this.applyMasterVolume();
    if (!this.sfx || masterVolume(this.volume) === 0) {
      this.stopAll();
      this.stopCriticalTimer();
    } else if (this.criticalOn && !this.suspended) {
      this.ensureCriticalTimer();
    }
  }

  private fadeVoiceOut(voice: ActiveVoice, fadeSec = TAIL_FADE_SECONDS): void {
    if (!this.context || voice.fading) return;
    voice.fading = true;
    const now = this.context.currentTime;
    try {
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setValueAtTime(Math.max(AUDIO.floor, voice.gainNode.gain.value), now);
      voice.gainNode.gain.exponentialRampToValueAtTime(AUDIO.floor, now + fadeSec);
      voice.source.stop(now + fadeSec + 0.005);
    } catch {
      this.releaseVoice(voice);
    }
  }

  private releaseVoice(voice: ActiveVoice): void {
    if (!this.active.delete(voice)) return;
    try {
      voice.source.disconnect();
      voice.gainNode.disconnect();
    } catch {
      // already disconnected
    }
  }

  private triggerDuck(atTime: number): void {
    if (!this.duckBus) return;
    this.duckBus.gain.cancelScheduledValues(atTime);
    this.duckBus.gain.setValueAtTime(this.duckBus.gain.value, atTime);
    this.duckBus.gain.linearRampToValueAtTime(DUCK_DEPTH, atTime + DUCK_ATTACK_SECONDS);
    this.duckBus.gain.linearRampToValueAtTime(1.0, atTime + DUCK_ATTACK_SECONDS + DUCK_RELEASE_SECONDS);
  }

  /** スロットの次の録音テイクを選ぶ（連続再生で機械的にならないよう別テイクを回す）。 */
  private pickStem(slotId: SoundSlotId, takeIndex?: number): string {
    const spec = SOUND_SLOT_MAP[slotId];
    if (takeIndex !== undefined) {
      return spec.stems[Math.abs(takeIndex) % spec.stems.length]!;
    }
    const cursor = this.takeCursors.get(slotId) ?? 0;
    this.takeCursors.set(slotId, (cursor + 1) % spec.stems.length);
    return spec.stems[cursor % spec.stems.length]!;
  }

  /** 指定スロットを実録音バッファから再生する。読み込み前は合成せず静かに見送り先読みを促す。 */
  playSlot(slotId: SoundSlotId, options?: PlaySlotOptions): boolean {
    if (!this.canPlay() || !this.context || !this.duckBus || !this.masterGain) return false;
    const spec = SOUND_SLOT_MAP[slotId];
    const now = this.context.currentTime;

    if (!options?.bypassRateLimit && spec.minIntervalSec > 0) {
      const prev = this.lastPlayedAt.get(slotId) ?? -Infinity;
      if (now - prev < spec.minIntervalSec) return false;
    }

    const stem = this.pickStem(slotId, options?.takeIndex);
    const buffer = this.bufferCache.get(stem) ?? spec.stems.map((s) => this.bufferCache.get(s)).find(Boolean);
    if (!buffer) {
      void this.decodeStem(stem);
      return false;
    }

    this.lastPlayedAt.set(slotId, now);

    // 連射（launch 等）では古い余韻だけを滑らかに短くする
    if (spec.tailGroup) {
      for (const voice of this.active) {
        if (voice.tailGroup === spec.tailGroup && !voice.fading) {
          this.fadeVoiceOut(voice, TAIL_FADE_SECONDS);
        }
      }
    }

    // 同時発音数が上限に達していたら、一番古くて優先度の低い音を退避させる
    if (this.active.size >= AUDIO.maxVoices) {
      let victim: ActiveVoice | null = null;
      for (const voice of this.active) {
        if (voice.fading) continue;
        if (
          !victim ||
          voice.priority < victim.priority ||
          (voice.priority === victim.priority && voice.startedAt < victim.startedAt)
        ) {
          victim = voice;
        }
      }
      if (victim && victim.priority <= spec.priority) {
        this.fadeVoiceOut(victim, 0.01);
      } else {
        return false;
      }
    }

    const delay = Math.max(0, options?.delay ?? 0);
    const startAt = now + delay;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = Math.max(0.75, Math.min(1.25, options?.playbackRate ?? 1.0));

    const gainNode = this.context.createGain();
    const finalGain = Math.max(0, Math.min(1.35, spec.gain * (options?.gain ?? 1.0)));
    gainNode.gain.setValueAtTime(finalGain, startAt);

    source.connect(gainNode);
    // ダッキング発信源の重要音は masterGain へ直結し、他音だけ duckBus で抑える
    if (spec.ducksOthers) {
      this.triggerDuck(startAt);
      gainNode.connect(this.masterGain);
    } else {
      gainNode.connect(this.duckBus);
    }

    const voice: ActiveVoice = {
      source,
      gainNode,
      priority: spec.priority,
      startedAt: startAt,
      tailGroup: spec.tailGroup,
      fading: false,
    };
    this.active.add(voice);
    source.onended = () => this.releaseVoice(voice);
    source.start(startAt);
    return true;
  }

  handleEvents(events: readonly GameEvent[]): void {
    if (!this.canPlay() || !this.context) return;
    const now = this.context.currentTime;

    for (const event of events) {
      if (now < this.silenceUntil && event.kind !== 'supernova' && event.kind !== 'gameOver') continue;
      const tier = (event.sourceTier ?? 0) as Tier;

      switch (event.kind) {
        case 'launch': {
          const w = tierWeightProfile(tier, 'launch');
          this.playSlot('launch', { playbackRate: w.rate, gain: w.gainScale });
          break;
        }
        case 'land': {
          if (!this.landGate.accept(now)) break;
          const power = impactStrength(event.impactSpeed ?? 0);
          const w = tierWeightProfile(tier, 'land');
          this.playSlot('land', {
            playbackRate: w.rate,
            gain: (0.45 + power * 0.55) * w.gainScale,
          });
          break;
        }
        case 'merge': {
          const chain = Math.max(1, event.chain ?? 1);
          const slot = mergeSlotForChain(chain);
          const w = tierWeightProfile(tier, 'merge');
          this.playSlot(slot, { playbackRate: w.rate, gain: w.gainScale });
          if (event.special === 'comet') {
            this.playSlot('comet', { gain: 0.85, delay: 0.015 });
          }
          break;
        }
        case 'supernova': {
          this.stopAll(0.02);
          this.silenceUntil = now + AUDIO.novaSilence;
          this.playSlot('supernova', { delay: AUDIO.novaSilence, bypassRateLimit: true });
          if (event.special === 'comet') {
            this.playSlot('comet', { delay: AUDIO.novaSilence + 0.04, gain: 0.75 });
          }
          break;
        }
        case 'special': {
          switch (event.specialPhase) {
            case 'open':
              this.playSlot('bh_open');
              break;
            case 'swallow': {
              const step = Math.min(4, Math.max(0, (event.swallowed ?? 1) - 1));
              this.playSlot('bh_swallow', { playbackRate: semitonesToPlaybackRate(step * 0.5) });
              break;
            }
            case 'close': {
              const cooled = (event.heatDelta ?? 0) < 0;
              this.playSlot('bh_close', { gain: cooled ? 1.05 : 0.85 });
              break;
            }
            case 'ignite':
              this.playSlot('pulsar_ignite');
              break;
            case 'pulse':
              this.playSlot('pulsar_pulse');
              break;
          }
          break;
        }
        case 'corePulse': {
          switch (event.corePulsePhase) {
            case 'ready':
              this.playSlot('core_ready');
              break;
            case 'activate':
              this.playSlot('core_activate', { bypassRateLimit: true });
              break;
            case 'resonance':
              this.playSlot('core_resonance');
              break;
            case 'end':
              this.playSlot('core_end');
              break;
          }
          break;
        }
        case 'overLimitStart':
          this.playSlot('over_limit_start');
          break;
        case 'overLimitEnd':
          this.playSlot('over_limit_end');
          break;
        case 'gameOver':
          this.setCritical(false);
          this.stopAll(0.025);
          this.playSlot('game_over', { delay: 0.02, bypassRateLimit: true });
          break;
      }
    }
  }

  private ensureCriticalTimer(): void {
    if (this.criticalTimer !== null) return;
    this.playSlot('critical', { bypassRateLimit: true });
    this.criticalTimer = setInterval(() => {
      if (!this.criticalOn || !this.canPlay()) return;
      this.playSlot('critical', { bypassRateLimit: true });
    }, CRITICAL_INTERVAL_MS);
  }

  private stopCriticalTimer(): void {
    if (this.criticalTimer !== null) {
      clearInterval(this.criticalTimer);
      this.criticalTimer = null;
    }
    for (const voice of this.active) {
      if (voice.tailGroup === 'critical') this.fadeVoiceOut(voice, 0.02);
    }
  }

  setCritical(on: boolean): void {
    if (this.criticalOn === on) return;
    this.criticalOn = on;
    if (on && !this.suspended && this.sfx && masterVolume(this.volume) > 0) {
      this.ensureCriticalTimer();
    } else {
      this.stopCriticalTimer();
    }
  }

  playUi(sound: 'button' | 'bestScore'): boolean {
    if (sound === 'button') return this.playSlot('button');
    return this.playSlot('best_score', { bypassRateLimit: true });
  }

  stopAll(fadeSec = 0): void {
    for (const voice of [...this.active]) {
      if (fadeSec > 0 && this.context) {
        this.fadeVoiceOut(voice, fadeSec);
      } else {
        try {
          voice.source.stop();
        } catch {
          // already stopped
        }
        this.releaseVoice(voice);
      }
    }
  }

  suspend(): void {
    this.suspended = true;
    this.stopCriticalTimer();
    this.stopAll();
    this.landGate.reset();
    this.applyMasterVolume();
    if (this.context) void this.context.suspend().catch(() => {});
  }

  resume(): void {
    this.suspended = false;
    this.applyMasterVolume();
    if (this.context) {
      void this.context
        .resume()
        .then(() => {
          if (this.criticalOn && this.canPlay()) this.ensureCriticalTimer();
        })
        .catch(() => {});
    }
  }

  /** dev/sound.html 用の現在バッファ取得 */
  getLoadedBuffer(stem: string): AudioBuffer | null {
    return this.bufferCache.get(stem) ?? null;
  }

  /** dev/sound.html 用のリアルタイムアナライザ取得 */
  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  inspect(): SampleEngineDiagnostics {
    return {
      state: this.context?.state ?? 'locked',
      voices: this.active.size,
      volume: this.sfx && !this.suspended ? masterVolume(this.volume) : 0,
      sfx: this.sfx,
      loaded: this.bufferCache.size,
      total: ALL_STEMS.length,
      format: this.exts[0],
      critical: this.criticalOn,
    };
  }
}
