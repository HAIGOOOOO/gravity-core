import {
  ARCADE_SECONDS,
  type ArcadeEvent,
  type ArcadeSnapshot,
  type ArcadeSound,
  type Tier,
} from '../types';
import {
  ALL_ARCADE_STEMS,
  ARCADE_SLOT_MAP,
  BGM_LAYER_STEMS,
  arcadeStemUrl,
  mergeSlotId,
  preferredAudioExtensions,
  resolveArcadeAudioBaseUrl,
  resolveBgmEnabledFromUrl,
  resolveMergeProposalFromUrl,
  type ArcadeSoundSlotId,
  type AudioExt,
  type MergeProposal,
  type VoiceGroup,
} from './catalog';
import {
  makeOutputGuardCurve,
  normalizeVolumeInput,
  pentatonicStepSemitones,
  semitonesToRate,
  volumeToGain,
} from './guard';

const MAX_CONCURRENT_VOICES = 16;
const GROUP_VOICE_CAPS: Readonly<Record<VoiceGroup, number>> = {
  merge: 6,
  merge_sub: 2,
  shot_hand: 2,
  shot_auto: 1,
  land: 2,
  laser: 2,
  explosion: 3,
  hole_eat: 3,
  hole_mash: 2,
  finale_eat: 4,
  default: 6,
};

const STEAL_FADE_SECONDS = 0.014;
const BGM_DUCK_GAIN = 0.24;
const BGM_DUCK_ATTACK_S = 0.015;
const BGM_DUCK_HOLD_S = 0.14;
const BGM_DUCK_RELEASE_S = 0.42;
const BGM_FILTER_OPEN_HZ = 20000;
const BGM_FILTER_MUFFLE_HZ = 720;

export type PlayArcadeSlotOptions = {
  gain?: number;
  playbackRate?: number;
  delay?: number;
  takeIndex?: number;
  bypassCooldown?: boolean;
};

export type ArcadeSoundDiagnostics = {
  state: string;
  format: AudioExt;
  loaded: number;
  total: number;
  voices: number;
  proposal: MergeProposal;
  masterVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  muted: boolean;
  bgmPlaying: boolean;
  activeBgmLayers: readonly [boolean, boolean, boolean, boolean];
  bgmMuffled: boolean;
  holeHumActive: boolean;
};

type ActiveVoice = {
  slotId: ArcadeSoundSlotId;
  voiceGroup: VoiceGroup;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  priority: number;
  startedAt: number;
  fading: boolean;
};

type BgmRuntime = {
  sources: (AudioBufferSourceNode | null)[];
  gains: GainNode[];
  started: boolean;
};

export type ArcadeSoundEngineOptions = {
  baseUrl?: string;
  fetchFn?: typeof fetch | null;
  exts?: readonly [AudioExt, AudioExt];
  initialProposal?: MergeProposal;
  initialBgmEnabled?: boolean;
};

/**
 * Tier 3 以上の大きい星が合体した時、音程を下げずに下に短い「ドン」を足す音量倍率を返す。
 * Tier 0〜2 は 0（足さない）。Tier 3〜8 で 0.36 → 1.00 へ増える。
 */
export function mergeSubGainForTier(tier: Tier | undefined): number {
  if (tier === undefined || tier < 3) return 0;
  const t = Math.max(3, Math.min(8, tier));
  return 0.36 + ((t - 3) / 5) * 0.64;
}

/** 経過秒から BGM の 4 層オン/オフ（0:00 / 0:45 / 1:30 / 2:30）を返す。 */
export function bgmLayerStatesForElapsed(elapsedSeconds: number): readonly [boolean, boolean, boolean, boolean] {
  const e = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  return [true, e >= 45, e >= 90, e >= 150];
}

/**
 * GRAVITY CORE 新 3 分アーケード向け 100% 実録音オーディオエンジン。
 * - 発振器（合成音）は一切使わない。
 * - 合体音は 3 案（?merge=a|b|c）を即座に切り替え可能。
 * - 4 層同期 BGM（カード中こもり・大技/穴爆発で一時ダッキング・オンオフ可）。
 * - 同時発音数と似た音を間引き、重要イベントを優先し、ソフトクリッパー＋リミッターで音割れゼロ。
 */
export class ArcadeSoundEngine implements ArcadeSound {
  private context: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private bgmDuckBus: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private readonly rawCache = new Map<string, ArrayBuffer>();
  private readonly rawPromises = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly decodePromises = new Map<string, Promise<AudioBuffer | null>>();

  private readonly activeVoices = new Set<ActiveVoice>();
  private readonly takeCursors = new Map<ArcadeSoundSlotId, number>();
  private readonly lastPlayedAtMs = new Map<ArcadeSoundSlotId, number>();

  private readonly baseUrl: string;
  private readonly exts: readonly [AudioExt, AudioExt];
  private readonly fetchFn: typeof fetch | null;

  private proposal: MergeProposal;
  private masterVol = 0.85;
  private musicVol = 0.65;
  private musicEnabled: boolean;
  private muted = false;
  private suspended = false;
  private preloadStarted = false;

  // BGM 状態
  private bgm: BgmRuntime | null = null;
  private bgmDesired = false;
  private bgmStarting = false;
  private bgmLayerTargets: [boolean, boolean, boolean, boolean] = [true, false, false, false];
  private bgmManualLayers: [boolean, boolean, boolean, boolean] | null = null;
  private bgmMuffled = false;
  private bgmDuckTimer: ReturnType<typeof setTimeout> | null = null;

  // 連続音・盤面トラッキング（update 用）
  private holeHumSource: AudioBufferSourceNode | null = null;
  private holeHumGain: GainNode | null = null;
  private holeHumActive = false;
  private seenMissileIds = new Set<number>();
  private hadMagnetLinks = false;
  private dangerTimer = 0;
  private lastCountdownSec: number | null = null;
  private finaleEatCounter = 0;
  private lastPhase: ArcadeSnapshot['phase'] | null = null;
  private lastSnapshotTick = -1;

  constructor(options?: ArcadeSoundEngineOptions) {
    this.baseUrl = options?.baseUrl ?? resolveArcadeAudioBaseUrl();
    this.exts = options?.exts ?? preferredAudioExtensions();
    this.proposal = options?.initialProposal ?? resolveMergeProposalFromUrl();
    this.musicEnabled = options?.initialBgmEnabled ?? resolveBgmEnabledFromUrl();
    this.fetchFn =
      options?.fetchFn !== undefined
        ? options.fetchFn
        : typeof globalThis.fetch === 'function'
          ? globalThis.fetch.bind(globalThis)
          : null;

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

  /** AudioContext 未作成のうちから全音声バイト列を裏で先読みし、初回操作時の遅延をなくす。 */
  prefetchAllRaw(): void {
    if (this.preloadStarted || !this.fetchFn) return;
    this.preloadStarted = true;
    for (const stem of ALL_ARCADE_STEMS) {
      void this.fetchStemBytes(stem);
    }
  }

  private async fetchStemBytes(stem: string): Promise<ArrayBuffer | null> {
    const cached = this.rawCache.get(stem);
    if (cached) return cached;
    const inflight = this.rawPromises.get(stem);
    if (inflight) return inflight;
    if (!this.fetchFn) return null;

    const task = (async () => {
      for (const ext of this.exts) {
        try {
          const res = await this.fetchFn!(arcadeStemUrl(stem, ext, this.baseUrl));
          if (!res.ok) continue;
          const buf = await res.arrayBuffer();
          if (buf.byteLength > 0) {
            this.rawCache.set(stem, buf);
            return buf;
          }
        } catch {
          // 別形式へフォールバック
        }
      }
      return null;
    })();
    this.rawPromises.set(stem, task);
    return task;
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    const Ctor =
      typeof window !== 'undefined'
        ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : (globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctor) return null;

    const ctx = new Ctor();
    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 1;

    const bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = 'lowpass';
    bgmFilter.frequency.value = BGM_FILTER_OPEN_HZ;
    bgmFilter.Q.value = 0.75;

    const bgmDuckBus = ctx.createGain();
    bgmDuckBus.gain.value = 1;

    const bgmBus = ctx.createGain();
    bgmBus.gain.value = this.musicEnabled ? volumeToGain(this.musicVol) : 0;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted || this.suspended ? 0 : volumeToGain(this.masterVol);

    const guard = ctx.createWaveShaper();
    guard.curve = makeOutputGuardCurve();
    guard.oversample = '2x';

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4.5;
    limiter.knee.value = 6;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;

    bgmBus.connect(bgmDuckBus);
    bgmDuckBus.connect(bgmFilter);
    bgmFilter.connect(masterGain);
    sfxBus.connect(masterGain);

    masterGain.connect(guard);
    guard.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(ctx.destination);

    this.context = ctx;
    this.sfxBus = sfxBus;
    this.bgmBus = bgmBus;
    this.bgmDuckBus = bgmDuckBus;
    this.bgmFilter = bgmFilter;
    this.masterGain = masterGain;
    this.analyser = analyser;

    return ctx;
  }

  private async decodeStem(stem: string): Promise<AudioBuffer | null> {
    const ready = this.bufferCache.get(stem);
    if (ready) return ready;
    const inflight = this.decodePromises.get(stem);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const task = (async () => {
      const raw = await this.fetchStemBytes(stem);
      if (raw) {
        try {
          const decoded = await ctx.decodeAudioData(raw.slice(0));
          this.bufferCache.set(stem, decoded);
          return decoded;
        } catch {
          // 形式フォールバックを試行
        }
      }
      if (this.fetchFn) {
        for (const ext of this.exts) {
          try {
            const res = await this.fetchFn(arcadeStemUrl(stem, ext, this.baseUrl));
            if (!res.ok) continue;
            const buf = await res.arrayBuffer();
            if (buf.byteLength === 0) continue;
            const decoded = await ctx.decodeAudioData(buf.slice(0));
            this.rawCache.set(stem, buf);
            this.bufferCache.set(stem, decoded);
            return decoded;
          } catch {
            // 次形式へ
          }
        }
      }
      return null;
    })();
    this.decodePromises.set(stem, task);
    return task;
  }

  async preloadAll(): Promise<void> {
    this.ensureContext();
    await Promise.all(ALL_ARCADE_STEMS.map((stem) => this.decodeStem(stem)));
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' && !this.suspended && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }
    this.prefetchAllRaw();
    for (const stem of ALL_ARCADE_STEMS) {
      void this.decodeStem(stem);
    }
    if (this.bgmDesired && this.musicEnabled) {
      void this.ensureBgmStarted();
    }
  }

  setVolume(master: number, music: number): void {
    this.masterVol = normalizeVolumeInput(master);
    this.musicVol = normalizeVolumeInput(music);
    this.applyVolumes();
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.applyVolumes();
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = Boolean(enabled);
    if (!this.musicEnabled) {
      this.stopBgmInternal();
    } else if (this.bgmDesired && !this.suspended) {
      void this.ensureBgmStarted();
    }
    this.applyVolumes();
  }

  setMergeProposal(proposal: MergeProposal): void {
    this.proposal = proposal;
  }

  getMergeProposal(): MergeProposal {
    return this.proposal;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  getDecodedBuffer(stem: string): AudioBuffer | null {
    return this.bufferCache.get(stem) ?? null;
  }

  /** 試聴ページ向け: BGM の 4 層を個別にオン/オフして確認する。null で自動モードへ戻す。 */
  setManualBgmLayers(layers: readonly [boolean, boolean, boolean, boolean] | null): void {
    if (layers === null) {
      this.bgmManualLayers = null;
      this.applyBgmLayerGains();
      return;
    }
    this.bgmManualLayers = [layers[0], layers[1], layers[2], layers[3]];
    const anyOn = layers.some(Boolean);
    this.bgmDesired = anyOn;
    if (anyOn) {
      this.musicEnabled = true;
      void this.ensureBgmStarted();
    } else {
      this.stopBgmInternal();
    }
    this.applyBgmLayerGains();
  }

  /** 試聴ページ向け: カード中のこもりフィルターを手動切り替え。 */
  setBgmMuffled(muffled: boolean): void {
    this.bgmMuffled = Boolean(muffled);
    this.applyBgmFilter();
  }

  /** 試聴ページ向け: 穴のうなりループを手動で試聴。 */
  setHoleHumPreview(active: boolean, frenzy = 0.4): void {
    this.updateHoleHum(active, frenzy);
  }

  private applyVolumes(): void {
    const ctx = this.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (this.masterGain) {
      const target = this.muted || this.suspended ? 0 : volumeToGain(this.masterVol);
      this.masterGain.gain.setTargetAtTime(target, now, 0.02);
    }
    if (this.bgmBus) {
      const target = this.musicEnabled ? volumeToGain(this.musicVol) : 0;
      this.bgmBus.gain.setTargetAtTime(target, now, 0.03);
    }
  }

  private applyBgmFilter(): void {
    const ctx = this.context;
    if (!ctx || !this.bgmFilter) return;
    const now = ctx.currentTime;
    const hz = this.bgmMuffled ? BGM_FILTER_MUFFLE_HZ : BGM_FILTER_OPEN_HZ;
    this.bgmFilter.frequency.setTargetAtTime(hz, now, 0.06);
  }

  private triggerBgmDuck(): void {
    const ctx = this.context;
    if (!ctx || !this.bgmDuckBus) return;
    const now = ctx.currentTime;
    this.bgmDuckBus.gain.cancelScheduledValues(now);
    this.bgmDuckBus.gain.setValueAtTime(this.bgmDuckBus.gain.value, now);
    this.bgmDuckBus.gain.linearRampToValueAtTime(BGM_DUCK_GAIN, now + BGM_DUCK_ATTACK_S);
    if (this.bgmDuckTimer !== null) {
      clearTimeout(this.bgmDuckTimer);
    }
    this.bgmDuckTimer = setTimeout(() => {
      this.bgmDuckTimer = null;
      if (!this.context || !this.bgmDuckBus) return;
      const t = this.context.currentTime;
      this.bgmDuckBus.gain.cancelScheduledValues(t);
      this.bgmDuckBus.gain.setTargetAtTime(1.0, t, BGM_DUCK_RELEASE_S * 0.4);
    }, Math.round((BGM_DUCK_ATTACK_S + BGM_DUCK_HOLD_S) * 1000));
  }

  private async ensureBgmStarted(): Promise<void> {
    if (!this.musicEnabled || this.suspended || !this.bgmDesired) return;
    if (this.bgm?.started || this.bgmStarting) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;

    this.bgmStarting = true;
    try {
      const buffers = await Promise.all(BGM_LAYER_STEMS.map((stem) => this.decodeStem(stem)));
      if (!this.bgmDesired || !this.musicEnabled || this.suspended) return;
      if (buffers.every((b) => b === null)) return;

      const startAt = ctx.currentTime + 0.02;
      const sources: (AudioBufferSourceNode | null)[] = [];
      const gains: GainNode[] = [];
      const activeLayers = this.bgmManualLayers ?? this.bgmLayerTargets;

      for (let i = 0; i < BGM_LAYER_STEMS.length; i++) {
        const g = ctx.createGain();
        const spec = ARCADE_SLOT_MAP[BGM_LAYER_STEMS[i]!];
        const muffleScale = this.bgmMuffled ? 0.72 : 1.0;
        g.gain.setValueAtTime(activeLayers[i] ? spec.gain * muffleScale : 0, startAt);
        g.connect(this.bgmBus);
        gains.push(g);

        const buf = buffers[i];
        if (buf) {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.connect(g);
          src.start(startAt);
          sources.push(src);
        } else {
          sources.push(null);
        }
      }
      this.bgm = { sources, gains, started: true };
      this.applyBgmFilter();
    } finally {
      this.bgmStarting = false;
    }
  }

  private applyBgmLayerGains(): void {
    const ctx = this.context;
    if (!ctx || !this.bgm?.started) return;
    const now = ctx.currentTime;
    const layers = this.bgmManualLayers ?? this.bgmLayerTargets;
    const muffleScale = this.bgmMuffled ? 0.72 : 1.0;
    for (let i = 0; i < 4; i++) {
      const g = this.bgm.gains[i];
      if (!g) continue;
      const spec = ARCADE_SLOT_MAP[BGM_LAYER_STEMS[i]!];
      const target = layers[i] ? spec.gain * muffleScale : 0;
      g.gain.setTargetAtTime(target, now, 0.22);
    }
  }

  private stopBgmInternal(): void {
    if (!this.bgm) return;
    for (const src of this.bgm.sources) {
      if (!src) continue;
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    for (const g of this.bgm.gains) {
      try {
        g.disconnect();
      } catch {
        // ignore
      }
    }
    this.bgm = null;
  }

  private updateHoleHum(active: boolean, frenzy: number): void {
    if (!active || this.suspended || this.muted) {
      this.holeHumActive = false;
      if (this.holeHumGain && this.context) {
        this.holeHumGain.gain.setTargetAtTime(0, this.context.currentTime, 0.08);
      }
      return;
    }
    this.holeHumActive = true;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;

    const spec = ARCADE_SLOT_MAP.hole_hum;
    const targetGain = spec.gain * (0.72 + Math.min(1, Math.max(0, frenzy)) * 0.45);
    const targetRate = 0.94 + Math.min(1, Math.max(0, frenzy)) * 0.2;

    if (this.holeHumSource && this.holeHumGain) {
      const now = ctx.currentTime;
      this.holeHumGain.gain.setTargetAtTime(targetGain, now, 0.08);
      this.holeHumSource.playbackRate.setTargetAtTime(targetRate, now, 0.08);
      return;
    }

    const buf = this.bufferCache.get('hole_hum');
    if (!buf) {
      void this.decodeStem('hole_hum');
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = targetRate;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.12);

    src.connect(g);
    g.connect(this.sfxBus);
    src.start(ctx.currentTime);
    this.holeHumSource = src;
    this.holeHumGain = g;
  }

  private stopHoleHumImmediate(): void {
    this.holeHumActive = false;
    if (this.holeHumSource) {
      try {
        this.holeHumSource.stop();
        this.holeHumSource.disconnect();
      } catch {
        // ignore
      }
      this.holeHumSource = null;
    }
    if (this.holeHumGain) {
      try {
        this.holeHumGain.disconnect();
      } catch {
        // ignore
      }
      this.holeHumGain = null;
    }
  }

  private fadeOutVoice(voice: ActiveVoice, fadeSec = STEAL_FADE_SECONDS): void {
    if (voice.fading || !this.context) return;
    voice.fading = true;
    const now = this.context.currentTime;
    try {
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setValueAtTime(voice.gainNode.gain.value, now);
      voice.gainNode.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      voice.source.stop(now + fadeSec + 0.005);
    } catch {
      this.activeVoices.delete(voice);
    }
  }

  private enforceVoiceCaps(voiceGroup: VoiceGroup, incomingPriority: number): boolean {
    // 1. 同一グループの上限チェック（古い声を滑らかにフェードして間引く）
    const groupCap = GROUP_VOICE_CAPS[voiceGroup] ?? 6;
    const sameGroup = [...this.activeVoices].filter((v) => v.voiceGroup === voiceGroup && !v.fading);
    if (sameGroup.length >= groupCap) {
      sameGroup.sort((a, b) => a.startedAt - b.startedAt);
      const victims = sameGroup.length - groupCap + 1;
      for (let i = 0; i < victims; i++) {
        this.fadeOutVoice(sameGroup[i]!);
      }
    }

    // 2. 全体の上限チェック（優先度の低い古い声から譲る）
    const live = [...this.activeVoices].filter((v) => !v.fading);
    if (live.length >= MAX_CONCURRENT_VOICES) {
      live.sort((a, b) => a.priority - b.priority || a.startedAt - b.startedAt);
      const weakest = live[0];
      if (weakest && weakest.priority <= incomingPriority) {
        this.fadeOutVoice(weakest);
      } else {
        return false;
      }
    }
    return true;
  }

  /** スロットを指定して実録音サンプルを 1 発鳴らす。 */
  playSlot(slotId: ArcadeSoundSlotId, options?: PlayArcadeSlotOptions): boolean {
    if (this.muted || this.suspended) return false;
    const spec = ARCADE_SLOT_MAP[slotId];
    if (!spec) return false;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }

    const nowMs = ctx.currentTime * 1000;
    if (!options?.bypassCooldown && spec.cooldownMs > 0) {
      const prev = this.lastPlayedAtMs.get(slotId) ?? -1e9;
      if (nowMs - prev < spec.cooldownMs) return false;
    }
    this.lastPlayedAtMs.set(slotId, nowMs);

    const stems = spec.stems;
    const cursor = options?.takeIndex ?? (this.takeCursors.get(slotId) ?? 0);
    const stem = stems[Math.abs(cursor) % stems.length]!;
    if (options?.takeIndex === undefined) {
      this.takeCursors.set(slotId, (cursor + 1) % stems.length);
    }

    const buf = this.bufferCache.get(stem);
    if (!buf) {
      void this.decodeStem(stem).then((decoded) => {
        if (decoded && !this.muted && !this.suspended && spec.priority >= 7) {
          this.scheduleBuffer(spec, decoded, options);
        }
      });
      return false;
    }

    return this.scheduleBuffer(spec, buf, options);
  }

  private scheduleBuffer(
    spec: (typeof ARCADE_SLOT_MAP)[ArcadeSoundSlotId],
    buffer: AudioBuffer,
    options?: PlayArcadeSlotOptions,
  ): boolean {
    const ctx = this.context;
    if (!ctx || !this.sfxBus) return false;
    if (!this.enforceVoiceCaps(spec.voiceGroup, spec.priority)) return false;

    const startAt = ctx.currentTime + Math.max(0, options?.delay ?? 0);
    const gainValue = Math.max(0, Math.min(1.5, spec.gain * (options?.gain ?? 1)));
    const rate = Math.max(0.5, Math.min(2.4, options?.playbackRate ?? 1));

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, startAt);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainValue, startAt);

    src.connect(g);
    g.connect(this.sfxBus);

    const voice: ActiveVoice = {
      slotId: spec.id,
      voiceGroup: spec.voiceGroup,
      source: src,
      gainNode: g,
      priority: spec.priority,
      startedAt: startAt,
      fading: false,
    };
    this.activeVoices.add(voice);
    src.onended = () => {
      this.activeVoices.delete(voice);
      try {
        src.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };

    src.start(startAt);
    if (spec.duckBgm) {
      this.triggerBgmDuck();
    }
    return true;
  }

  /** 合体音（選択中の案 A/B/C + 大きい星の短いドン）を鳴らす。 */
  playMerge(chain: number, resultTier?: Tier, options?: { delay?: number; bypassCooldown?: boolean; proposal?: MergeProposal }): boolean {
    const prop = options?.proposal ?? this.proposal;
    const slot = mergeSlotId(prop, chain);
    const ok = this.playSlot(slot, {
      playbackRate: 1.0, // 高さは絶対に下げない（曲の C メジャーと完全一致）
      delay: options?.delay,
      bypassCooldown: options?.bypassCooldown,
    });
    const subGain = mergeSubGainForTier(resultTier);
    if (subGain > 0) {
      this.playSlot('merge_sub', {
        gain: subGain,
        playbackRate: 1.0,
        delay: options?.delay,
        bypassCooldown: options?.bypassCooldown,
      });
    }
    return ok;
  }

  handle(events: readonly ArcadeEvent[], snapshot: ArcadeSnapshot): void {
    if (events.length === 0) return;

    // 1 tick 内で複数合体が起きた時は微細にずらして（16ms）濁りを防ぐ
    let mergeInBatch = 0;

    for (const ev of events) {
      switch (ev.kind) {
        case 'shot': {
          // 合体が連続して鳴っている最中は射出音をさらに抑え、合体音と曲を主役に保つ
          const activeMerges = [...this.activeVoices].filter((v) => v.voiceGroup === 'merge' && !v.fading).length;
          const crowdScale = activeMerges >= 2 ? 0.62 : 1.0;
          if (ev.auto) {
            this.playSlot('shot_auto', { gain: crowdScale });
          } else {
            this.playSlot('shot_hand', { gain: crowdScale });
          }
          break;
        }
        case 'land': {
          const speed = ev.speed ?? 120;
          if (speed >= 55) {
            const g = Math.min(1.0, 0.45 + (speed / 500) * 0.55);
            this.playSlot('land', { gain: g });
          }
          break;
        }
        case 'merge': {
          const chain = ev.chain ?? 1;
          const delay = mergeInBatch > 0 ? Math.min(0.06, mergeInBatch * 0.016) : 0;
          mergeInBatch += 1;
          this.playMerge(chain, ev.resultTier ?? ev.tier, { delay });
          if (ev.by === 'magnet' || ev.by === 'gatling') {
            this.playSlot('magnet_pull', { gain: 0.7 });
          }
          break;
        }
        case 'chainEnd': {
          if ((ev.chain ?? 0) >= 3) {
            this.playSlot('chain_end');
          }
          break;
        }
        case 'supernova': {
          this.playSlot('supernova', { bypassCooldown: true });
          break;
        }
        case 'destroy': {
          if (ev.by === 'laser' || ev.by === 'starfan') {
            this.playSlot('laser_sizzle');
          } else if (ev.by === 'missile' || ev.by === 'fortress') {
            this.playSlot('explosion', { gain: 0.85 });
          } else {
            this.playSlot('explosion', { gain: 0.65 });
          }
          break;
        }
        case 'explosion': {
          this.playSlot('explosion', { gain: 1.0 });
          break;
        }
        case 'cometHit': {
          this.playSlot('comet_hit', { bypassCooldown: true });
          break;
        }
        case 'holeOpen': {
          this.playSlot('hole_open', { bypassCooldown: true });
          break;
        }
        case 'holeEat': {
          const count = Math.max(1, ev.count ?? 1);
          // 吸うほど音程が上がる（最大 +12 半音）
          const st = Math.min(12, (count - 1) * 0.75);
          this.playSlot('hole_eat', { playbackRate: semitonesToRate(st, 0, 12) });
          break;
        }
        case 'holeMash': {
          const frenzy = snapshot.holes[0]?.frenzy ?? 0.3;
          this.playSlot('hole_mash', { playbackRate: semitonesToRate(frenzy * 4, 0, 5) });
          break;
        }
        case 'holeCollapse': {
          this.playSlot('hole_collapse', { bypassCooldown: true });
          break;
        }
        case 'holeBurst': {
          this.playSlot('hole_burst', { bypassCooldown: true });
          break;
        }
        case 'gaugeReady': {
          this.playSlot('gauge_ready');
          break;
        }
        case 'offer': {
          this.playSlot('card_offer', { bypassCooldown: true });
          break;
        }
        case 'pick': {
          this.playSlot('card_pick', { bypassCooldown: true });
          break;
        }
        case 'evolve': {
          this.playSlot('evolve', { bypassCooldown: true });
          break;
        }
        case 'slamReady': {
          this.playSlot('slam_ready');
          break;
        }
        case 'slam': {
          this.playSlot('slam_cast', { bypassCooldown: true });
          break;
        }
        case 'overLimitStart': {
          this.playSlot('over_limit_start');
          break;
        }
        case 'overLimitEnd': {
          this.playSlot('over_limit_end');
          break;
        }
        case 'overdrive': {
          this.playSlot('overdrive', { bypassCooldown: true });
          break;
        }
        case 'lastTen': {
          this.playSlot('last_ten', { bypassCooldown: true });
          break;
        }
        case 'finaleStart': {
          this.finaleEatCounter = 0;
          this.playSlot('finale_start', { bypassCooldown: true });
          break;
        }
        case 'finaleEat': {
          const idx = this.finaleEatCounter++;
          const st = pentatonicStepSemitones(Math.floor(idx / 2));
          this.playSlot('finale_eat', { playbackRate: semitonesToRate(st, 0, 14) });
          break;
        }
        case 'over': {
          this.playSlot('game_over', { bypassCooldown: true });
          break;
        }
      }
    }
  }

  update(snapshot: ArcadeSnapshot, deltaSeconds: number): void {
    const dt = Math.max(0, Math.min(0.25, Number.isFinite(deltaSeconds) ? deltaSeconds : 0));

    // 新規ゲーム開始時のトラッキングリセット
    if (snapshot.tick < this.lastSnapshotTick) {
      this.seenMissileIds.clear();
      this.hadMagnetLinks = false;
      this.lastCountdownSec = null;
      this.finaleEatCounter = 0;
      this.dangerTimer = 0;
    }
    this.lastSnapshotTick = snapshot.tick;

    // 1. BGM の 4 層制御とカード中のこもり
    if (this.bgmManualLayers === null) {
      const playingOrChoosing = snapshot.phase === 'playing' || snapshot.phase === 'choosing';
      this.bgmDesired = playingOrChoosing;
      if (playingOrChoosing && this.musicEnabled && !this.suspended) {
        const elapsed = ARCADE_SECONDS - snapshot.timeLeftSeconds;
        const [l1, l2, l3, l4] = bgmLayerStatesForElapsed(elapsed);
        this.bgmLayerTargets = [l1, l2, l3, l4];
        this.bgmMuffled = snapshot.phase === 'choosing';
        if (!this.bgm?.started) {
          void this.ensureBgmStarted();
        } else {
          this.applyBgmLayerGains();
          this.applyBgmFilter();
        }
      } else if (this.bgm?.started) {
        // finale / over で静かにフェードアウト
        this.bgmLayerTargets = [false, false, false, false];
        this.applyBgmLayerGains();
      }
    }

    // 2. 追尾弾の新規発射検出
    if (snapshot.phase === 'playing') {
      let launched = false;
      const currentIds = new Set<number>();
      for (const m of snapshot.missiles) {
        currentIds.add(m.id);
        if (!this.seenMissileIds.has(m.id)) {
          launched = true;
        }
      }
      this.seenMissileIds = currentIds;
      if (launched) {
        this.playSlot('missile_launch');
      }

      // 3. 磁石リンク発生検出
      const hasMag = snapshot.magnetLinks.length > 0;
      if (hasMag && !this.hadMagnetLinks) {
        this.playSlot('magnet_pull');
      }
      this.hadMagnetLinks = hasMag;

      // 4. 穴のうなり連続音
      if (snapshot.holes.length > 0) {
        let maxFrenzy = 0;
        for (const h of snapshot.holes) {
          if (h.frenzy > maxFrenzy) maxFrenzy = h.frenzy;
        }
        this.updateHoleHum(true, maxFrenzy);
      } else if (this.holeHumActive) {
        this.updateHoleHum(false, 0);
      }

      // 5. 危険警告パルス（スマホ可聴帯 1〜2.5kHz）
      const inDanger = snapshot.overLimit || snapshot.heat >= 75;
      if (inDanger) {
        const heatRatio = Math.max(0, Math.min(1, (snapshot.heat - 65) / 35));
        const interval = 0.92 - heatRatio * 0.44;
        this.dangerTimer += dt;
        if (this.dangerTimer >= interval) {
          this.dangerTimer = 0;
          const rate = semitonesToRate(heatRatio * 2.5, 0, 3);
          this.playSlot('danger_pulse', { playbackRate: rate });
        }
      } else {
        this.dangerTimer = 0;
      }

      // 6. 残り 10 秒カウントダウン刻み
      if (snapshot.timeLeftSeconds > 0 && snapshot.timeLeftSeconds <= 10) {
        const sec = Math.ceil(snapshot.timeLeftSeconds);
        if (this.lastCountdownSec !== sec && sec >= 1 && sec <= 10) {
          this.lastCountdownSec = sec;
          const st = sec <= 3 ? 4 : sec <= 5 ? 2 : 0;
          this.playSlot('countdown_tick', { playbackRate: semitonesToRate(st, 0, 5) });
        }
      } else if (snapshot.timeLeftSeconds > 10) {
        this.lastCountdownSec = null;
      }
    } else {
      if (this.holeHumActive) this.updateHoleHum(false, 0);
      if (this.lastPhase !== snapshot.phase && snapshot.phase === 'over') {
        this.seenMissileIds.clear();
        this.hadMagnetLinks = false;
      }
    }

    this.lastPhase = snapshot.phase;
  }

  ui(kind: 'button' | 'hover' | 'start'): void {
    this.unlock();
    if (kind === 'button') this.playSlot('ui_button');
    else if (kind === 'hover') this.playSlot('ui_hover');
    else if (kind === 'start') this.playSlot('ui_start', { bypassCooldown: true });
  }

  suspend(): void {
    this.suspended = true;
    this.applyVolumes();
    this.stopHoleHumImmediate();
    if (this.context && this.context.state === 'running' && typeof this.context.suspend === 'function') {
      void this.context.suspend().catch(() => {});
    }
  }

  resume(): void {
    this.suspended = false;
    if (this.context && this.context.state === 'suspended' && typeof this.context.resume === 'function') {
      void this.context.resume().catch(() => {});
    }
    this.applyVolumes();
    if (this.bgmDesired && this.musicEnabled) {
      void this.ensureBgmStarted();
    }
  }

  stopAllPreview(): void {
    for (const v of [...this.activeVoices]) {
      this.fadeOutVoice(v, 0.01);
    }
    this.stopHoleHumImmediate();
    this.bgmManualLayers = null;
    this.bgmDesired = false;
    this.stopBgmInternal();
  }

  inspect(): ArcadeSoundDiagnostics {
    const layers = this.bgmManualLayers ?? this.bgmLayerTargets;
    return {
      state: this.context?.state ?? 'uninitialized',
      format: this.exts[0],
      loaded: this.bufferCache.size,
      total: ALL_ARCADE_STEMS.length,
      voices: this.activeVoices.size,
      proposal: this.proposal,
      masterVolume: this.masterVol,
      musicVolume: this.musicVol,
      musicEnabled: this.musicEnabled,
      muted: this.muted,
      bgmPlaying: Boolean(this.bgm?.started),
      activeBgmLayers: [layers[0], layers[1], layers[2], layers[3]],
      bgmMuffled: this.bgmMuffled,
      holeHumActive: this.holeHumActive,
    };
  }
}
