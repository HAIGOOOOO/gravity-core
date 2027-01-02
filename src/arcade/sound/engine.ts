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
  makeBrickwallCurve,
  makeOutputGuardCurve,
  normalizeVolumeInput,
  pentatonicStepSemitones,
  semitonesToRate,
  volumeToGain,
} from './guard';

const MAX_CONCURRENT_VOICES = 18;
const GROUP_VOICE_CAPS: Readonly<Record<VoiceGroup, number>> = {
  merge: 5,
  merge_sub: 2,
  shot_hand: 2,
  shot_auto: 1,
  land: 1,
  laser: 2,
  explosion: 2,
  score_grain: 3,
  hole_eat: 3,
  hole_mash: 2,
  boss_hit: 2,
  boss_crack: 2,
  finale_eat: 4,
  default: 6,
};

const STEAL_FADE_SECONDS = 0.014;
const BGM_DUCK_GAIN = 0.20;
const BGM_DUCK_ATTACK_S = 0.012;
const BGM_DUCK_HOLD_S = 0.16;
const BGM_DUCK_RELEASE_S = 0.44;
const SUPPORT_DUCK_GAIN = 0.42;
const BGM_FILTER_OPEN_HZ = 20000;
const BGM_FILTER_MUFFLE_HZ = 720;

export type PlayArcadeSlotOptions = {
  gain?: number;
  playbackRate?: number;
  delay?: number;
  takeIndex?: number;
  bypassCooldown?: boolean;
};

export type BgmLayerTuple = readonly [boolean, boolean, boolean, boolean, boolean];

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
  activeBgmLayers: BgmLayerTuple;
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
 */
export function mergeSubGainForTier(tier: Tier | undefined): number {
  if (tier === undefined || tier < 3) return 0;
  const t = Math.max(3, Math.min(8, tier));
  return 0.36 + ((t - 3) / 5) * 0.64;
}

/** 経過秒から基本 4 層（0:00 / 0:45 / 1:30 / 2:30）のオン/オフを返す。 */
export function bgmLayerStatesForElapsed(elapsedSeconds: number): readonly [boolean, boolean, boolean, boolean] {
  const e = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  return [true, e >= 45, e >= 90, e >= 150];
}

/** 経過秒＋ボス・大群状態から 5 層 BGM（層 5 はボス戦・大群・残り 30 秒で参戦）のオン/オフを返す。 */
export function bgmLayerStatesForState(
  elapsedSeconds: number,
  flags?: { bossActive?: boolean; swarmActive?: boolean },
): BgmLayerTuple {
  const e = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  const boss = Boolean(flags?.bossActive);
  const swarm = Boolean(flags?.swarmActive);
  const last30 = e >= 150;
  return [true, e >= 45, e >= 90, last30, boss || last30 || swarm];
}

/**
 * GRAVITY CORE 新 3 分アーケード向け 100% 実録音オーディオエンジン（2 周目）。
 * - 発振器（合成音）は一切使わない。
 * - 主役バス（合体・穴・大技・ボス・大群）と脇役バスを分離し、星 70 個＋全武器同時でも主役が抜ける。
 * - 穴の爆発直前に 0.15 秒の無音の一瞬を自動で作り、爆発後に点の雨（score_grain）を降らせる。
 * - ソフトクリッパー → リミッター → 4x ブリックウォールで真のピーク -1 dBTP 以下を保証。
 */
export class ArcadeSoundEngine implements ArcadeSound {
  private context: AudioContext | null = null;
  private heroBus: GainNode | null = null;
  private supportBus: GainNode | null = null;
  private supportDuckBus: GainNode | null = null;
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
  private musicVol = 0.62;
  private musicEnabled: boolean;
  private muted = false;
  private suspended = false;
  private preloadStarted = false;

  // BGM 状態（5 層）
  private bgm: BgmRuntime | null = null;
  private bgmDesired = false;
  private bgmStarting = false;
  private bgmLayerTargets: [boolean, boolean, boolean, boolean, boolean] = [true, false, false, false, false];
  private bgmManualLayers: [boolean, boolean, boolean, boolean, boolean] | null = null;
  private bgmMuffled = false;
  private bgmDuckTimer: ReturnType<typeof setTimeout> | null = null;
  private supportDuckTimer: ReturnType<typeof setTimeout> | null = null;
  private holeSilenceTimer: ReturnType<typeof setTimeout> | null = null;
  private holeSilenceReleaseTimer: ReturnType<typeof setTimeout> | null = null;

  // 連続音・盤面トラッキング
  private holeHumSource: AudioBufferSourceNode | null = null;
  private holeHumGain: GainNode | null = null;
  private holeHumActive = false;
  private seenMissileIds = new Set<number>();
  private hadMagnetLinks = false;
  private dangerTimer = 0;
  private lastCountdownSec: number | null = null;
  private finaleEatCounter = 0;
  private destroyStreak = 0;
  private lastDestroyAtMs = -1e9;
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
    const heroBus = ctx.createGain();
    heroBus.gain.value = 1;

    const supportBus = ctx.createGain();
    supportBus.gain.value = 1;

    const supportDuckBus = ctx.createGain();
    supportDuckBus.gain.value = 1;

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

    const softGuard = ctx.createWaveShaper();
    softGuard.curve = makeOutputGuardCurve();
    softGuard.oversample = '2x';

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8.0;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.10;

    const brickwall = ctx.createWaveShaper();
    brickwall.curve = makeBrickwallCurve(1024, 0.835);
    brickwall.oversample = '4x';

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;

    bgmBus.connect(bgmDuckBus);
    bgmDuckBus.connect(bgmFilter);
    bgmFilter.connect(masterGain);

    supportBus.connect(supportDuckBus);
    supportDuckBus.connect(masterGain);

    heroBus.connect(masterGain);

    // 重なった音が割れ止めに当たり続けると、強弱が消えて壁のように鳴る。手前で下げて、山だけが当たるようにする
    const headroom = ctx.createGain();
    headroom.gain.value = 0.36;
    masterGain.connect(headroom);
    headroom.connect(softGuard);
    softGuard.connect(limiter);
    limiter.connect(brickwall);
    // 出口の音量。全体をおよそ -18 LUFS に収める（大きすぎると耳が疲れる）
    const outputTrim = ctx.createGain();
    outputTrim.gain.value = 0.56;
    brickwall.connect(outputTrim);
    outputTrim.connect(analyser);
    analyser.connect(ctx.destination);

    this.context = ctx;
    this.heroBus = heroBus;
    this.supportBus = supportBus;
    this.supportDuckBus = supportDuckBus;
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

  /** 試聴ページ向け: BGM の 5 層を個別にオン/オフして確認する。null で自動モードへ戻す。 */
  setManualBgmLayers(layers: readonly boolean[] | null): void {
    if (layers === null) {
      this.bgmManualLayers = null;
      this.applyBgmLayerGains();
      return;
    }
    this.bgmManualLayers = [
      Boolean(layers[0]),
      Boolean(layers[1]),
      Boolean(layers[2]),
      Boolean(layers[3]),
      Boolean(layers[4]),
    ];
    const anyOn = this.bgmManualLayers.some(Boolean);
    this.bgmDesired = anyOn;
    if (anyOn) {
      this.musicEnabled = true;
      void this.ensureBgmStarted();
    } else {
      this.stopBgmInternal();
    }
    this.applyBgmLayerGains();
  }

  setBgmMuffled(muffled: boolean): void {
    this.bgmMuffled = Boolean(muffled);
    this.applyBgmFilter();
  }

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

  private triggerBgmDuck(depth = BGM_DUCK_GAIN, holdSec = BGM_DUCK_HOLD_S): void {
    const ctx = this.context;
    if (!ctx || !this.bgmDuckBus) return;
    const now = ctx.currentTime;
    this.bgmDuckBus.gain.cancelScheduledValues(now);
    this.bgmDuckBus.gain.setValueAtTime(this.bgmDuckBus.gain.value, now);
    this.bgmDuckBus.gain.linearRampToValueAtTime(depth, now + BGM_DUCK_ATTACK_S);
    if (this.bgmDuckTimer !== null) {
      clearTimeout(this.bgmDuckTimer);
    }
    this.bgmDuckTimer = setTimeout(() => {
      this.bgmDuckTimer = null;
      if (!this.context || !this.bgmDuckBus) return;
      const t = this.context.currentTime;
      this.bgmDuckBus.gain.cancelScheduledValues(t);
      this.bgmDuckBus.gain.setTargetAtTime(1.0, t, BGM_DUCK_RELEASE_S * 0.4);
    }, Math.round((BGM_DUCK_ATTACK_S + holdSec) * 1000));
  }

  private triggerSupportDuck(depth = SUPPORT_DUCK_GAIN, holdSec = 0.28): void {
    const ctx = this.context;
    if (!ctx || !this.supportDuckBus) return;
    const now = ctx.currentTime;
    this.supportDuckBus.gain.cancelScheduledValues(now);
    this.supportDuckBus.gain.setValueAtTime(this.supportDuckBus.gain.value, now);
    this.supportDuckBus.gain.linearRampToValueAtTime(depth, now + 0.01);
    if (this.supportDuckTimer !== null) {
      clearTimeout(this.supportDuckTimer);
    }
    this.supportDuckTimer = setTimeout(() => {
      this.supportDuckTimer = null;
      if (!this.context || !this.supportDuckBus) return;
      const t = this.context.currentTime;
      this.supportDuckBus.gain.cancelScheduledValues(t);
      this.supportDuckBus.gain.setTargetAtTime(1.0, t, 0.14);
    }, Math.round(holdSec * 1000));
  }

  /**
   * 穴の大爆発直前に約 0.15 秒の「無音の一瞬」を作る。
   * holeCollapse の 0.16 秒後に BGM・うなり・脇役音を一気に落とし、直後の holeBurst を 3 分で一番際立たせる。
   */
  private scheduleHolePreBurstSilence(): void {
    this.clearHoleSilenceTimers();
    this.holeSilenceTimer = setTimeout(() => {
      this.holeSilenceTimer = null;
      const ctx = this.context;
      if (!ctx) return;
      const now = ctx.currentTime;
      if (this.bgmDuckBus) {
        this.bgmDuckBus.gain.cancelScheduledValues(now);
        this.bgmDuckBus.gain.setValueAtTime(this.bgmDuckBus.gain.value, now);
        this.bgmDuckBus.gain.linearRampToValueAtTime(0.01, now + 0.01);
      }
      if (this.supportDuckBus) {
        this.supportDuckBus.gain.cancelScheduledValues(now);
        this.supportDuckBus.gain.setValueAtTime(this.supportDuckBus.gain.value, now);
        this.supportDuckBus.gain.linearRampToValueAtTime(0.01, now + 0.01);
      }
      // 無音の一瞬をくっきり際立たせるため、直前の吸い込み・連打・脇役ボイスもスッと切る
      for (const v of [...this.activeVoices]) {
        if (v.slotId !== 'hole_collapse' && v.slotId !== 'hole_burst') {
          this.fadeOutVoice(v, 0.012);
        }
      }
      this.updateHoleHum(false, 0);
      // 万が一 holeBurst が来なくても 0.24 秒で自然復帰させる安全弁
      this.holeSilenceReleaseTimer = setTimeout(() => {
        this.holeSilenceReleaseTimer = null;
        if (!this.context) return;
        const t = this.context.currentTime;
        this.bgmDuckBus?.gain.setTargetAtTime(1.0, t, 0.14);
        this.supportDuckBus?.gain.setTargetAtTime(1.0, t, 0.10);
      }, 240);
    }, 155);
  }

  private clearHoleSilenceTimers(): void {
    if (this.holeSilenceTimer !== null) {
      clearTimeout(this.holeSilenceTimer);
      this.holeSilenceTimer = null;
    }
    if (this.holeSilenceReleaseTimer !== null) {
      clearTimeout(this.holeSilenceReleaseTimer);
      this.holeSilenceReleaseTimer = null;
    }
  }

  /** 穴の大爆発・ボス撃破の直後に「点の雨」きらめきを連打する。 */
  private scheduleScoreRain(count: number, startDelaySec = 0.20, stepSec = 0.058): void {
    const n = Math.max(2, Math.min(10, Math.round(count)));
    for (let i = 0; i < n; i++) {
      const st = Math.min(12, i * 1.35);
      this.playSlot('score_grain', {
        delay: startDelaySec + i * stepSec,
        gain: 0.95,
        playbackRate: semitonesToRate(st, 0, 12),
        bypassCooldown: true,
      });
    }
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
    // 層数が多い時（4〜5層同時）は 1 層あたりの音量をわずかに下げてヘッドルームを確保
    const activeCount = layers.filter(Boolean).length;
    const densityScale = activeCount >= 5 ? 0.78 : activeCount === 4 ? 0.86 : 1.0;
    for (let i = 0; i < BGM_LAYER_STEMS.length; i++) {
      const g = this.bgm.gains[i];
      if (!g) continue;
      const spec = ARCADE_SLOT_MAP[BGM_LAYER_STEMS[i]!];
      const target = layers[i] ? spec.gain * muffleScale * densityScale : 0;
      g.gain.setTargetAtTime(target, now, 0.20);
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
        this.holeHumGain.gain.setTargetAtTime(0, this.context.currentTime, 0.05);
      }
      return;
    }
    this.holeHumActive = true;
    const ctx = this.ensureContext();
    if (!ctx || !this.supportBus) return;

    const spec = ARCADE_SLOT_MAP.hole_hum;
    const targetGain = spec.gain * (0.72 + Math.min(1, Math.max(0, frenzy)) * 0.45);
    const targetRate = 0.94 + Math.min(1, Math.max(0, frenzy)) * 0.22;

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
    g.connect(this.supportBus);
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
    const groupCap = GROUP_VOICE_CAPS[voiceGroup] ?? 6;
    const sameGroup = [...this.activeVoices].filter((v) => v.voiceGroup === voiceGroup && !v.fading);
    if (sameGroup.length >= groupCap) {
      sameGroup.sort((a, b) => a.startedAt - b.startedAt);
      const victims = sameGroup.length - groupCap + 1;
      for (let i = 0; i < victims; i++) {
        this.fadeOutVoice(sameGroup[i]!);
      }
    }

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
    if (!ctx || !this.heroBus || !this.supportBus) return false;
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
    if (!ctx || !this.heroBus || !this.supportBus) return false;
    if (!this.enforceVoiceCaps(spec.voiceGroup, spec.priority)) return false;

    const startAt = ctx.currentTime + Math.max(0, options?.delay ?? 0);
    const gainValue = Math.max(0, Math.min(1.4, spec.gain * (options?.gain ?? 1)));
    const rate = Math.max(0.5, Math.min(2.4, options?.playbackRate ?? 1));

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, startAt);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainValue, startAt);

    const destBus = spec.hero ? this.heroBus : this.supportBus;
    src.connect(g);
    g.connect(destBus);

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
    if (spec.duckSupport) {
      this.triggerSupportDuck();
    }
    return true;
  }

  /** 合体音（選択中の案 A/B/C + 大きい星の短いドン）を鳴らす。 */
  playMerge(chain: number, resultTier?: Tier, options?: { delay?: number; bypassCooldown?: boolean; proposal?: MergeProposal }): boolean {
    const prop = options?.proposal ?? this.proposal;
    const slot = mergeSlotId(prop, chain);
    const ok = this.playSlot(slot, {
      playbackRate: 1.0,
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

    let mergeInBatch = 0;
    const activeMerges = [...this.activeVoices].filter((v) => v.voiceGroup === 'merge' && !v.fading).length;
    const denseBoard = snapshot.bodies.length >= 45;
    const nowMs = (this.context?.currentTime ?? 0) * 1000;

    for (const ev of events) {
      switch (ev.kind) {
        case 'shot': {
          const crowdScale = activeMerges >= 2 || denseBoard ? 0.55 : 1.0;
          if (ev.auto) {
            this.playSlot('shot_auto', { gain: crowdScale });
          } else {
            this.playSlot('shot_hand', { gain: crowdScale });
          }
          break;
        }
        case 'land': {
          const speed = ev.speed ?? 120;
          if (speed >= 65 && !denseBoard) {
            const g = Math.min(0.95, 0.42 + (speed / 500) * 0.53);
            this.playSlot('land', { gain: g });
          }
          break;
        }
        case 'merge': {
          const chain = ev.chain ?? 1;
          const delay = mergeInBatch > 0 ? Math.min(0.064, mergeInBatch * 0.016) : 0;
          mergeInBatch += 1;
          this.playMerge(chain, ev.resultTier ?? ev.tier, { delay });
          if (ev.by === 'magnet' || ev.by === 'gatling') {
            this.playSlot('magnet_pull', { gain: 0.65 });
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
          const weaponGain = denseBoard || activeMerges >= 2 ? 0.68 : 0.92;
          if (ev.by === 'laser' || ev.by === 'starfan') {
            this.playSlot('laser_sizzle', { gain: weaponGain });
          } else if (ev.by === 'missile' || ev.by === 'fortress') {
            this.playSlot('explosion', { gain: weaponGain * 0.85 });
          } else if (ev.by !== 'overdrive') {
            this.playSlot('explosion', { gain: weaponGain * 0.65 });
          }

          // 点の粒がスコアへ吸い込まれる極小きらめき（続くほど上がる、毎秒 10〜20 粒でもうるさくない）
          if (nowMs - this.lastDestroyAtMs <= 460) {
            this.destroyStreak = Math.min(18, this.destroyStreak + 1);
          } else {
            this.destroyStreak = 0;
          }
          this.lastDestroyAtMs = nowMs;
          const grainSt = Math.min(12, this.destroyStreak * 0.72);
          const grainGain = activeMerges >= 2 ? 0.68 : 0.90;
          this.playSlot('score_grain', {
            gain: grainGain,
            playbackRate: semitonesToRate(grainSt, 0, 12),
          });
          break;
        }
        case 'explosion': {
          this.playSlot('explosion', { gain: denseBoard ? 0.75 : 1.0 });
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
          const st = Math.min(14, (count - 1) * 0.85);
          this.playSlot('hole_eat', { playbackRate: semitonesToRate(st, 0, 14) });
          break;
        }
        case 'holeMash': {
          const frenzy = snapshot.holes[0]?.frenzy ?? 0.35;
          this.playSlot('hole_mash', { playbackRate: semitonesToRate(frenzy * 4.5, 0, 5.5) });
          break;
        }
        case 'holeCollapse': {
          this.playSlot('hole_collapse', { bypassCooldown: true });
          this.scheduleHolePreBurstSilence();
          break;
        }
        case 'holeBurst': {
          this.clearHoleSilenceTimers();
          this.updateHoleHum(false, 0);
          this.playSlot('hole_burst', { bypassCooldown: true });
          this.scheduleScoreRain(Math.max(5, Math.min(10, ev.count ?? 7)), 0.22, 0.055);
          break;
        }
        case 'swarmWarn': {
          this.playSlot('swarm_warn', { bypassCooldown: true });
          break;
        }
        case 'swarmStart': {
          this.playSlot('swarm_start', { bypassCooldown: true });
          break;
        }
        case 'swarmEnd': {
          this.playSlot('swarm_end', { bypassCooldown: true });
          this.scheduleScoreRain(4, 0.14, 0.055);
          break;
        }
        case 'bossWarn': {
          this.playSlot('boss_warn', { bypassCooldown: true });
          break;
        }
        case 'bossAppear': {
          this.playSlot('boss_appear', { bypassCooldown: true });
          break;
        }
        case 'bossHit': {
          const ratio = Math.max(0, Math.min(1, ev.ratio ?? 0.5));
          const progress = 1 - ratio;
          const hitSt = progress * 8.5;
          this.playSlot('boss_hit', { playbackRate: semitonesToRate(hitSt, 0, 9.5) });
          if (ratio < 0.65) {
            const crackGain = Math.min(1.1, 0.42 + (0.65 - ratio) * 0.95);
            this.playSlot('boss_crack', {
              gain: crackGain,
              playbackRate: semitonesToRate(progress * 6.0, 0, 7.0),
              delay: 0.006,
            });
          }
          break;
        }
        case 'bossBreak': {
          this.playSlot('boss_break', { bypassCooldown: true });
          this.scheduleScoreRain(8, 0.24, 0.058);
          break;
        }
        case 'bossEscape': {
          this.playSlot('boss_escape', { bypassCooldown: true });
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

    if (snapshot.tick < this.lastSnapshotTick) {
      this.seenMissileIds.clear();
      this.hadMagnetLinks = false;
      this.lastCountdownSec = null;
      this.finaleEatCounter = 0;
      this.destroyStreak = 0;
      this.lastDestroyAtMs = -1e9;
      this.dangerTimer = 0;
      this.clearHoleSilenceTimers();
    }
    this.lastSnapshotTick = snapshot.tick;

    // 1. BGM の 5 層制御（ボス滞在・大群・ラスト 30 秒で熱い打楽器層 5 を追加）とカード中こもり
    if (this.bgmManualLayers === null) {
      const playingOrChoosing = snapshot.phase === 'playing' || snapshot.phase === 'choosing';
      this.bgmDesired = playingOrChoosing;
      if (playingOrChoosing && this.musicEnabled && !this.suspended) {
        const elapsed = ARCADE_SECONDS - snapshot.timeLeftSeconds;
        const bossActive = Boolean(snapshot.boss && (snapshot.boss.stage === 'active' || snapshot.boss.stage === 'breaking'));
        const swarmActive = Boolean(snapshot.swarm && snapshot.swarm.stage === 'active');
        const [l1, l2, l3, l4, l5] = bgmLayerStatesForState(elapsed, { bossActive, swarmActive });
        this.bgmLayerTargets = [l1, l2, l3, l4, l5];
        this.bgmMuffled = snapshot.phase === 'choosing';
        if (!this.bgm?.started) {
          void this.ensureBgmStarted();
        } else {
          this.applyBgmLayerGains();
          this.applyBgmFilter();
        }
      } else if (this.bgm?.started) {
        this.bgmLayerTargets = [false, false, false, false, false];
        this.applyBgmLayerGains();
      }
    }

    if (snapshot.phase === 'playing') {
      // 2. 追尾弾の新規発射検出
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

      // 4. 穴のうなり連続音（collapsing の無音の一瞬中は鳴らさない）
      const activeHoles = snapshot.holes.filter((h) => h.stage !== 'collapsing');
      if (activeHoles.length > 0) {
        let maxFrenzy = 0;
        for (const h of activeHoles) {
          if (h.frenzy > maxFrenzy) maxFrenzy = h.frenzy;
        }
        this.updateHoleHum(true, maxFrenzy);
      } else if (this.holeHumActive) {
        this.updateHoleHum(false, 0);
      }

      // 5. 危険警告パルス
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
    this.clearHoleSilenceTimers();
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
    this.clearHoleSilenceTimers();
    for (const v of [...this.activeVoices]) {
      this.fadeOutVoice(v, 0.01);
    }
    this.stopHoleHumImmediate();
    this.bgmManualLayers = null;
    this.bgmDesired = false;
    this.stopBgmInternal();
    if (this.context) {
      const now = this.context.currentTime;
      this.bgmDuckBus?.gain.setTargetAtTime(1.0, now, 0.02);
      this.supportDuckBus?.gain.setTargetAtTime(1.0, now, 0.02);
    }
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
      activeBgmLayers: [layers[0], layers[1], layers[2], layers[3], layers[4]],
      bgmMuffled: this.bgmMuffled,
      holeHumActive: this.holeHumActive,
    };
  }
}
