import '../styles/tokens.css';
import { createAudioManager, getAudioAnalyser, inspectAudio } from '../audio';
import { FFT_SIZE, measureSound, spectrum, type SoundMetrics } from '../audio/analysis';
import { OFFLINE_SAMPLE_RATE, renderToneBatchesOffline, renderTonesOffline, type ToneBatch } from '../audio/offline-render';
import { criticalTones, eventTones, uiTones } from '../audio/tones';
import { AUDIO } from '../audio/tuning';
import type { SoundLayer, Tone } from '../audio/types';
import type { Settings, UiSound } from '../contracts/app';
import type { GameEvent, GameSnapshot, Tier } from '../contracts/game';
import { sampleEvent } from '../fixtures';
import { TIER_NAMES } from '../game/constants';

const TIER_COLORS: readonly string[] = [
  '#ff5a3c',
  '#ff8a45',
  '#ffb35c',
  '#ffd88a',
  '#fff1d0',
  '#f2f4ff',
  '#cfdcff',
  '#a9c2ff',
  '#8fb0ff',
];

const LAYERS: readonly SoundLayer[] = ['sub', 'body', 'detail', 'tail'];
const AUDIT_PEAK_LIMIT = 0.9;
const BRIGHTNESS_LEVELS: readonly number[] = [0.07, 0.25, 0.5, 0.8, 1.0];
const RADIUS_FACTORS: readonly number[] = [0.18, 0.28, 0.38, 0.46];

const DEMO_SNAPSHOT: GameSnapshot = {
  tick: 0,
  phase: 'active',
  bodies: [],
  heat: 0,
  overLimit: false,
  score: 0,
  bestTierThisRun: 0,
  nextQueue: [0, 1, 2],
  launchCooldownLeftSeconds: 0,
  seed: 1,
  stats: { launches: 0, merges: 0, supernovas: 0, maxChain: 0 },
};

type Rgb = readonly [number, number, number];

type PlaybackVisual = {
  samples: Float32Array;
  sampleRate: number;
  startedAtMs: number;
  durationMs: number;
  accentHex: string;
  accentRgb: Rgb;
  peakSampleIndex: number;
  staticSpectrum: Float64Array;
};

type AuditItem = {
  id: string;
  label: string;
  accentHex: string;
  checkNovaSilence?: boolean;
  build: (reduced: boolean) => {
    tones: readonly Tone[];
    batches?: readonly ToneBatch[];
  };
  play: () => void;
};

type AuditResult = {
  item: AuditItem;
  metrics: SoundMetrics;
  layers: ReadonlySet<SoundLayer>;
  leadZero: boolean;
  leadText: string;
  passed: boolean;
};

function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function quantizeBrightness(value: number): number {
  if (value <= 0.14) return BRIGHTNESS_LEVELS[0];
  if (value <= 0.38) return BRIGHTNESS_LEVELS[1];
  if (value <= 0.65) return BRIGHTNESS_LEVELS[2];
  if (value <= 0.88) return BRIGHTNESS_LEVELS[3];
  return BRIGHTNESS_LEVELS[4];
}

function quantizeRadius(value: number): number {
  if (value <= 0.28) return RADIUS_FACTORS[0];
  if (value <= 0.56) return RADIUS_FACTORS[1];
  if (value <= 0.82) return RADIUS_FACTORS[2];
  return RADIUS_FACTORS[3];
}

function detectLayers(tones: readonly Tone[]): Set<SoundLayer> {
  const active = new Set<SoundLayer>();
  for (const tone of tones) {
    if (tone.layer) {
      active.add(tone.layer);
    } else if (tone.frequency < 120) {
      active.add('sub');
    } else if (tone.frequency < 600) {
      active.add('body');
    } else if (tone.frequency < 2400) {
      active.add('detail');
    } else {
      active.add('tail');
    }
  }
  return active;
}

function findPeakIndex(samples: Float32Array): number {
  let maxVal = 0;
  let maxIdx = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxVal) {
      maxVal = abs;
      maxIdx = i;
    }
  }
  return maxIdx;
}

function requireElement<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}

// DOM References
const volumeInput = requireElement<HTMLInputElement>('#volume');
const volumeOutput = requireElement<HTMLOutputElement>('#volume-value');
const muteButton = requireElement<HTMLButtonElement>('#mute');
const muteLabel = requireElement<HTMLElement>('#mute-label');
const reducedButton = requireElement<HTMLButtonElement>('#reduced-motion');
const stopButton = requireElement<HTMLButtonElement>('#stop');
const auditButton = requireElement<HTMLButtonElement>('#audit-all');
const criticalButton = requireElement<HTMLButtonElement>('#critical-toggle');

const scopeCanvas = requireElement<HTMLCanvasElement>('#scope-canvas');
const scopeModeEl = requireElement<HTMLElement>('#scope-mode');
const meterDot = requireElement<HTMLElement>('#meter-dot');
const meterName = requireElement<HTMLElement>('#meter-name');
const meterPeak = requireElement<HTMLElement>('#m-peak');
const meterRms = requireElement<HTMLElement>('#m-rms');
const meterClip = requireElement<HTMLElement>('#m-clip');
const meterState = requireElement<HTMLElement>('#m-state');
const meterVoices = requireElement<HTMLElement>('#m-voices');
const layerItems = new Map<SoundLayer, HTMLElement>();
for (const layer of LAYERS) {
  layerItems.set(layer, requireElement<HTMLElement>(`.layer-item[data-layer="${layer}"]`));
}

const tierGrid = requireElement<HTMLElement>('#tier-grid');
const chainDots = [...document.querySelectorAll<HTMLElement>('#chain-dots .dot')];
const bhDots = [...document.querySelectorAll<HTMLElement>('#bh-dots .dot')];
const pulsarDots = [...document.querySelectorAll<HTMLElement>('#pulsar-dots .dot')];
const auditSummary = requireElement<HTMLElement>('#audit-summary');
const auditSummaryText = requireElement<HTMLElement>('#audit-summary-text');
const auditBody = requireElement<HTMLElement>('#audit-body');

// Audio Manager & State
const audio = createAudioManager();
let volume = Number(volumeInput.value);
let muted = false;
let reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
let criticalOn = false;
let criticalVisualTimer: number | null = null;
let sequenceTimers: number[] = [];
let activeButton: HTMLButtonElement | null = null;
let activeButtonTimer: number | null = null;
let currentVisual: PlaybackVisual | null = null;
let auditRunning = false;

// Analyser scratch buffers
let liveTimeBuf: Float32Array<ArrayBuffer> = new Float32Array(2048);
let liveFreqBuf: Float32Array<ArrayBuffer> = new Float32Array(1024);

function syncAudioSettings(): void {
  const settings: Pick<Settings, 'sfx' | 'volume'> & { reducedMotion: boolean } = {
    sfx: !muted,
    volume,
    reducedMotion,
  };
  audio.setSettings(settings);
}

function updateReducedUi(): void {
  reducedButton.setAttribute('aria-pressed', String(reducedMotion));
}

function updateMuteUi(): void {
  muteButton.setAttribute('aria-pressed', String(muted));
  muteLabel.textContent = muted ? 'MUTED' : 'SOUND';
}

function clearSequenceTimers(): void {
  for (const id of sequenceTimers) window.clearTimeout(id);
  sequenceTimers = [];
  for (const dot of [...chainDots, ...bhDots, ...pulsarDots]) {
    dot.dataset.lit = 'false';
  }
}

function stopCriticalVisual(): void {
  if (criticalVisualTimer !== null) {
    window.clearInterval(criticalVisualTimer);
    criticalVisualTimer = null;
  }
}

function markButtonActive(btn: HTMLButtonElement | null, accentHex: string, ms = 420): void {
  if (activeButton) {
    activeButton.dataset.active = 'false';
    activeButton.style.removeProperty('--accent');
  }
  if (activeButtonTimer !== null) {
    window.clearTimeout(activeButtonTimer);
    activeButtonTimer = null;
  }
  activeButton = btn;
  if (btn) {
    btn.style.setProperty('--accent', accentHex);
    btn.dataset.active = 'true';
    activeButtonTimer = window.setTimeout(() => {
      if (activeButton === btn) {
        btn.dataset.active = 'false';
        btn.style.removeProperty('--accent');
        activeButton = null;
      }
    }, ms);
  }
}

function updateMeter(
  label: string,
  accentHex: string,
  metrics: SoundMetrics,
  layers: ReadonlySet<SoundLayer>,
): void {
  meterDot.style.background = accentHex;
  meterName.textContent = label;
  meterPeak.textContent = metrics.peak.toFixed(3);
  meterPeak.dataset.warn = String(metrics.peak > AUDIT_PEAK_LIMIT);
  meterRms.textContent = metrics.rms.toFixed(3);
  meterClip.textContent = String(metrics.clipped);
  meterClip.dataset.warn = String(metrics.clipped > 0);
  for (const layer of LAYERS) {
    const el = layerItems.get(layer);
    if (!el) continue;
    const lit = layers.has(layer);
    el.dataset.lit = String(lit);
    el.style.setProperty('--accent', accentHex);
  }
}

function setVisualFromSamples(samples: Float32Array, accentHex: string): void {
  const peakIdx = findPeakIndex(samples);
  const specOffset = Math.max(0, peakIdx - Math.floor(FFT_SIZE / 4));
  const staticSpec = spectrum(samples, specOffset, FFT_SIZE);
  const durationMs = Math.max(240, (samples.length / OFFLINE_SAMPLE_RATE) * 1000);
  currentVisual = {
    samples,
    sampleRate: OFFLINE_SAMPLE_RATE,
    startedAtMs: performance.now(),
    durationMs,
    accentHex,
    accentRgb: hexToRgb(accentHex),
    peakSampleIndex: peakIdx,
    staticSpectrum: staticSpec,
  };
}

function presentTones(
  label: string,
  accentHex: string,
  tones: readonly Tone[],
  batches?: readonly ToneBatch[],
): void {
  const samples = batches
    ? renderToneBatchesOffline(batches, OFFLINE_SAMPLE_RATE)
    : renderTonesOffline(tones, OFFLINE_SAMPLE_RATE);
  const metrics = measureSound(samples, OFFLINE_SAMPLE_RATE);
  const layers = detectLayers(tones);
  updateMeter(label, accentHex, metrics, layers);
  setVisualFromSamples(samples, accentHex);
}

function triggerGameEvent(
  label: string,
  event: GameEvent,
  accentHex: string,
  button: HTMLButtonElement | null = null,
): void {
  audio.unlock();
  syncAudioSettings();
  audio.handleEvents([event], DEMO_SNAPSHOT);
  const tones = eventTones(event, { reducedMotion });
  presentTones(label, accentHex, tones);
  if (button) markButtonActive(button, accentHex, 360);
}

function triggerUiSound(
  label: string,
  sound: UiSound,
  accentHex: string,
  button: HTMLButtonElement | null = null,
): void {
  audio.unlock();
  syncAudioSettings();
  audio.play(sound);
  const tones = uiTones(sound, { reducedMotion });
  presentTones(label, accentHex, tones);
  if (button) markButtonActive(button, accentHex, 300);
}

// Event Factories
function makeBlackHoleEvent(phase: 'open' | 'swallow' | 'close'): GameEvent {
  return { ...sampleEvent('special', 4), special: 'blackHole', specialPhase: phase };
}

function makeCometEvent(): GameEvent {
  return { ...sampleEvent('merge', 5, 0, 0, 1), special: 'comet' };
}

function makePulsarEvent(phase: 'ignite' | 'pulse'): GameEvent {
  return { ...sampleEvent('special', 4), special: 'pulsar', specialPhase: phase };
}

function makeCorePulseEvent(phase: 'ready' | 'activate' | 'resonance'): GameEvent {
  const tier: Tier = phase === 'resonance' ? 6 : 4;
  return {
    ...sampleEvent('corePulse', tier),
    corePulsePhase: phase,
    chain: phase === 'resonance' ? 3 : 1,
  };
}

// Sequence Runners
const CHAIN_STEPS: readonly { atMs: number; tier: Tier; chain: number; color: string }[] = [
  { atMs: 0, tier: 1, chain: 1, color: TIER_COLORS[1] },
  { atMs: 300, tier: 2, chain: 2, color: TIER_COLORS[2] },
  { atMs: 580, tier: 3, chain: 3, color: TIER_COLORS[3] },
  { atMs: 840, tier: 5, chain: 4, color: TIER_COLORS[5] },
  { atMs: 1080, tier: 7, chain: 5, color: TIER_COLORS[8] },
];

function playChainSequence(button: HTMLButtonElement | null = null): void {
  clearSequenceTimers();
  audio.unlock();
  syncAudioSettings();
  if (button) markButtonActive(button, TIER_COLORS[7], 1500);

  CHAIN_STEPS.forEach((step, index) => {
    const id = window.setTimeout(() => {
      const ev = sampleEvent('merge', step.tier, 0, 0, step.chain);
      audio.handleEvents([ev], DEMO_SNAPSHOT);
      const tones = eventTones(ev, { reducedMotion });
      presentTones(`連鎖 ${step.chain} / Tier ${step.tier}`, step.color, tones);
      for (let i = 0; i < chainDots.length; i++) {
        chainDots[i].dataset.lit = String(i <= index);
      }
    }, step.atMs);
    sequenceTimers.push(id);
  });

  const clearId = window.setTimeout(() => {
    for (const dot of chainDots) dot.dataset.lit = 'false';
  }, 1900);
  sequenceTimers.push(clearId);
}

const BH_STEPS: readonly { atMs: number; phase: 'open' | 'swallow' | 'close'; label: string; color: string }[] = [
  { atMs: 0, phase: 'open', label: 'ブラックホール / 開', color: TIER_COLORS[6] },
  { atMs: 420, phase: 'swallow', label: 'ブラックホール / 呑', color: TIER_COLORS[7] },
  { atMs: 860, phase: 'close', label: 'ブラックホール / 閉', color: TIER_COLORS[8] },
];

function playBlackHoleSequence(button: HTMLButtonElement | null = null): void {
  clearSequenceTimers();
  audio.unlock();
  syncAudioSettings();
  if (button) markButtonActive(button, TIER_COLORS[8], 1350);

  BH_STEPS.forEach((step, index) => {
    const id = window.setTimeout(() => {
      const ev = makeBlackHoleEvent(step.phase);
      audio.handleEvents([ev], DEMO_SNAPSHOT);
      presentTones(step.label, step.color, eventTones(ev, { reducedMotion }));
      for (let i = 0; i < bhDots.length; i++) {
        bhDots[i].dataset.lit = String(i <= index);
      }
    }, step.atMs);
    sequenceTimers.push(id);
  });

  const clearId = window.setTimeout(() => {
    for (const dot of bhDots) dot.dataset.lit = 'false';
  }, 1600);
  sequenceTimers.push(clearId);
}

const PULSAR_STEPS: readonly { atMs: number; phase: 'ignite' | 'pulse'; label: string; color: string }[] = [
  { atMs: 0, phase: 'ignite', label: 'パルサー / 点火', color: TIER_COLORS[2] },
  { atMs: 460, phase: 'pulse', label: 'パルサー / 脈動', color: TIER_COLORS[4] },
];

function playPulsarSequence(button: HTMLButtonElement | null = null): void {
  clearSequenceTimers();
  audio.unlock();
  syncAudioSettings();
  if (button) markButtonActive(button, TIER_COLORS[3], 1050);

  PULSAR_STEPS.forEach((step, index) => {
    const id = window.setTimeout(() => {
      const ev = makePulsarEvent(step.phase);
      audio.handleEvents([ev], DEMO_SNAPSHOT);
      presentTones(step.label, step.color, eventTones(ev, { reducedMotion }));
      for (let i = 0; i < pulsarDots.length; i++) {
        pulsarDots[i].dataset.lit = String(i <= index);
      }
    }, step.atMs);
    sequenceTimers.push(id);
  });

  const clearId = window.setTimeout(() => {
    for (const dot of pulsarDots) dot.dataset.lit = 'false';
  }, 1250);
  sequenceTimers.push(clearId);
}

function setCriticalState(on: boolean): void {
  criticalOn = on;
  criticalButton.setAttribute('aria-pressed', String(on));
  stopCriticalVisual();
  if (on) {
    audio.unlock();
    syncAudioSettings();
    audio.setCritical(true);
    const pulseVisual = (): void => {
      presentTones('臨界警告', TIER_COLORS[0], criticalTones({ reducedMotion }));
    };
    pulseVisual();
    const interval = reducedMotion ? 1600 : AUDIO.criticalInterval;
    criticalVisualTimer = window.setInterval(pulseVisual, interval);
  } else {
    audio.setCritical(false);
  }
}

function stopAll(): void {
  clearSequenceTimers();
  setCriticalState(false);
  audio.suspend();
  audio.resume();
  syncAudioSettings();
  currentVisual = null;
  markButtonActive(null, TIER_COLORS[5]);
  meterDot.style.background = 'var(--dot-off)';
  meterName.textContent = 'STANDBY';
  meterPeak.textContent = '0.000';
  meterPeak.dataset.warn = 'false';
  meterRms.textContent = '0.000';
  meterClip.textContent = '0';
  meterClip.dataset.warn = 'false';
  for (const layer of LAYERS) {
    const el = layerItems.get(layer);
    if (el) el.dataset.lit = 'false';
  }
}

// Build Tier 0–8 Merge Buttons
for (let i = 0; i < 9; i++) {
  const tier = i as Tier;
  const color = TIER_COLORS[tier];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tier-btn';
  btn.dataset.trigger = `merge-${tier}`;

  const top = document.createElement('span');
  top.className = 'tier-btn-top';
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.background = color;
  dot.setAttribute('aria-hidden', 'true');
  const code = document.createElement('span');
  code.textContent = `T${tier}`;
  top.append(dot, code);

  const name = document.createElement('span');
  name.className = 'tier-btn-name';
  name.textContent = TIER_NAMES[tier];

  btn.append(top, name);
  btn.addEventListener('click', () => {
    clearSequenceTimers();
    triggerGameEvent(`合体 T${tier} ${TIER_NAMES[tier]}`, sampleEvent('merge', tier, 0, 0, 1), color, btn);
  });
  tierGrid.append(btn);
}

// Bind Named Trigger Buttons
function bindTrigger(id: string, handler: (btn: HTMLButtonElement) => void): void {
  const btn = document.querySelector<HTMLButtonElement>(`button[data-trigger="${id}"]`);
  if (!btn) return;
  btn.addEventListener('click', () => handler(btn));
}

bindTrigger('launch', (btn) => {
  clearSequenceTimers();
  triggerGameEvent('射出', sampleEvent('launch', 2), TIER_COLORS[5], btn);
});
bindTrigger('land', (btn) => {
  clearSequenceTimers();
  triggerGameEvent('着地', sampleEvent('land', 2), TIER_COLORS[3], btn);
});
bindTrigger('chain-5', (btn) => playChainSequence(btn));
bindTrigger('supernova', (btn) => {
  clearSequenceTimers();
  triggerGameEvent('超新星', sampleEvent('supernova', 8), TIER_COLORS[4], btn);
});
bindTrigger('bh-seq', (btn) => playBlackHoleSequence(btn));
bindTrigger('comet', (btn) => {
  clearSequenceTimers();
  triggerGameEvent('虹の彗星', makeCometEvent(), TIER_COLORS[6], btn);
});
bindTrigger('pulsar-seq', (btn) => playPulsarSequence(btn));
bindTrigger('cp-ready', (btn) => {
  clearSequenceTimers();
  triggerGameEvent('コア・パルス / 満タン', makeCorePulseEvent('ready'), TIER_COLORS[3], btn);
});
bindTrigger('cp-activate', (btn) => {
  clearSequenceTimers();
  triggerGameEvent('コア・パルス / 発動', makeCorePulseEvent('activate'), TIER_COLORS[4], btn);
});
bindTrigger('cp-resonance', (btn) => {
  clearSequenceTimers();
  triggerGameEvent('コア・パルス / 共鳴合体', makeCorePulseEvent('resonance'), TIER_COLORS[7], btn);
});
bindTrigger('ui-button', (btn) => {
  clearSequenceTimers();
  triggerUiSound('UI / ボタン', 'button', TIER_COLORS[5], btn);
});
bindTrigger('ui-best', (btn) => {
  clearSequenceTimers();
  triggerUiSound('UI / ベスト更新', 'bestScore', TIER_COLORS[4], btn);
});

criticalButton.addEventListener('click', () => {
  setCriticalState(!criticalOn);
});

// Header Controls
volumeInput.addEventListener('input', () => {
  volume = Number(volumeInput.value);
  volumeOutput.textContent = `${volume}%`;
  syncAudioSettings();
});

muteButton.addEventListener('click', () => {
  muted = !muted;
  updateMuteUi();
  syncAudioSettings();
});

reducedButton.addEventListener('click', () => {
  reducedMotion = !reducedMotion;
  updateReducedUi();
  syncAudioSettings();
  if (criticalOn) setCriticalState(true);
});

stopButton.addEventListener('click', stopAll);
auditButton.addEventListener('click', () => {
  void runAudit();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopAll();
});

// Audit Catalogue
function buildAuditItems(): readonly AuditItem[] {
  const items: AuditItem[] = [
    {
      id: 'launch',
      label: '射出',
      accentHex: TIER_COLORS[5],
      build: (reduced) => ({ tones: eventTones(sampleEvent('launch', 2), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('射出', sampleEvent('launch', 2), TIER_COLORS[5]),
    },
    {
      id: 'land',
      label: '着地',
      accentHex: TIER_COLORS[3],
      build: (reduced) => ({ tones: eventTones(sampleEvent('land', 2), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('着地', sampleEvent('land', 2), TIER_COLORS[3]),
    },
  ];

  for (let i = 0; i < 9; i++) {
    const tier = i as Tier;
    const color = TIER_COLORS[tier];
    items.push({
      id: `merge-${tier}`,
      label: `合体 T${tier} ${TIER_NAMES[tier]}`,
      accentHex: color,
      build: (reduced) => ({ tones: eventTones(sampleEvent('merge', tier, 0, 0, 1), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent(`合体 T${tier} ${TIER_NAMES[tier]}`, sampleEvent('merge', tier, 0, 0, 1), color),
    });
  }

  items.push(
    {
      id: 'chain-5',
      label: '5連鎖シーケンス',
      accentHex: TIER_COLORS[7],
      build: (reduced) => {
        const batches: ToneBatch[] = CHAIN_STEPS.map((step) => ({
          atSeconds: step.atMs / 1000,
          tones: eventTones(sampleEvent('merge', step.tier, 0, 0, step.chain), { reducedMotion: reduced }),
        }));
        const allTones = batches.flatMap((b) => b.tones);
        return { tones: allTones, batches };
      },
      play: () => playChainSequence(),
    },
    {
      id: 'supernova',
      label: '超新星',
      accentHex: TIER_COLORS[4],
      checkNovaSilence: true,
      build: (reduced) => ({ tones: eventTones(sampleEvent('supernova', 8), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('超新星', sampleEvent('supernova', 8), TIER_COLORS[4]),
    },
    {
      id: 'bh-open',
      label: 'BH / 開',
      accentHex: TIER_COLORS[6],
      build: (reduced) => ({ tones: eventTones(makeBlackHoleEvent('open'), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('ブラックホール / 開', makeBlackHoleEvent('open'), TIER_COLORS[6]),
    },
    {
      id: 'bh-swallow',
      label: 'BH / 呑',
      accentHex: TIER_COLORS[7],
      build: (reduced) => ({ tones: eventTones(makeBlackHoleEvent('swallow'), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('ブラックホール / 呑', makeBlackHoleEvent('swallow'), TIER_COLORS[7]),
    },
    {
      id: 'bh-close',
      label: 'BH / 閉',
      accentHex: TIER_COLORS[8],
      build: (reduced) => ({ tones: eventTones(makeBlackHoleEvent('close'), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('ブラックホール / 閉', makeBlackHoleEvent('close'), TIER_COLORS[8]),
    },
    {
      id: 'comet',
      label: '虹の彗星',
      accentHex: TIER_COLORS[6],
      build: (reduced) => ({ tones: eventTones(makeCometEvent(), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('虹の彗星', makeCometEvent(), TIER_COLORS[6]),
    },
    {
      id: 'pulsar-ignite',
      label: 'パルサー / 点火',
      accentHex: TIER_COLORS[2],
      build: (reduced) => ({ tones: eventTones(makePulsarEvent('ignite'), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('パルサー / 点火', makePulsarEvent('ignite'), TIER_COLORS[2]),
    },
    {
      id: 'pulsar-pulse',
      label: 'パルサー / 脈動',
      accentHex: TIER_COLORS[4],
      build: (reduced) => ({ tones: eventTones(makePulsarEvent('pulse'), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('パルサー / 脈動', makePulsarEvent('pulse'), TIER_COLORS[4]),
    },
    {
      id: 'cp-ready',
      label: 'コア / 満タン',
      accentHex: TIER_COLORS[3],
      build: (reduced) => ({ tones: eventTones(makeCorePulseEvent('ready'), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('コア・パルス / 満タン', makeCorePulseEvent('ready'), TIER_COLORS[3]),
    },
    {
      id: 'cp-activate',
      label: 'コア / 発動',
      accentHex: TIER_COLORS[4],
      build: (reduced) => ({ tones: eventTones(makeCorePulseEvent('activate'), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('コア・パルス / 発動', makeCorePulseEvent('activate'), TIER_COLORS[4]),
    },
    {
      id: 'cp-resonance',
      label: 'コア / 共鳴合体',
      accentHex: TIER_COLORS[7],
      build: (reduced) => ({ tones: eventTones(makeCorePulseEvent('resonance'), { reducedMotion: reduced }) }),
      play: () => triggerGameEvent('コア・パルス / 共鳴合体', makeCorePulseEvent('resonance'), TIER_COLORS[7]),
    },
    {
      id: 'ui-button',
      label: 'UI / ボタン',
      accentHex: TIER_COLORS[5],
      build: (reduced) => ({ tones: uiTones('button', { reducedMotion: reduced }) }),
      play: () => triggerUiSound('UI / ボタン', 'button', TIER_COLORS[5]),
    },
    {
      id: 'ui-best',
      label: 'UI / ベスト更新',
      accentHex: TIER_COLORS[4],
      build: (reduced) => ({ tones: uiTones('bestScore', { reducedMotion: reduced }) }),
      play: () => triggerUiSound('UI / ベスト更新', 'bestScore', TIER_COLORS[4]),
    },
    {
      id: 'critical',
      label: '臨界警告',
      accentHex: TIER_COLORS[0],
      build: (reduced) => ({ tones: criticalTones({ reducedMotion: reduced }) }),
      play: () => {
        audio.unlock();
        syncAudioSettings();
        presentTones('臨界警告', TIER_COLORS[0], criticalTones({ reducedMotion }));
      },
    },
  );

  return items;
}

const AUDIT_ITEMS = buildAuditItems();

function checkLeadZero(samples: Float32Array, checkNovaSilence: boolean): { ok: boolean; text: string } {
  if (samples.length === 0) return { ok: false, text: 'EMPTY' };
  if (checkNovaSilence) {
    const leadSamples = Math.min(samples.length, Math.floor(OFFLINE_SAMPLE_RATE * AUDIO.novaSilence));
    let maxLead = 0;
    for (let i = 0; i < leadSamples; i++) {
      const v = Math.abs(samples[i]);
      if (v > maxLead) maxLead = v;
    }
    const ok = maxLead < 0.0005;
    return { ok, text: ok ? '0.00' : maxLead.toFixed(2) };
  }
  const first = Math.abs(samples[0]);
  const ok = first < 0.001;
  return { ok, text: ok ? '0.00' : first.toFixed(2) };
}

function renderAuditRow(res: AuditResult): HTMLTableRowElement {
  const tr = document.createElement('tr');
  tr.addEventListener('click', () => {
    clearSequenceTimers();
    res.item.play();
  });

  // EVENT
  const tdEvent = document.createElement('td');
  const eventWrap = document.createElement('span');
  eventWrap.className = 'audit-event-cell';
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.background = res.passed ? res.item.accentHex : TIER_COLORS[0];
  dot.setAttribute('aria-hidden', 'true');
  const labelSpan = document.createElement('span');
  labelSpan.textContent = res.item.label;
  eventWrap.append(dot, labelSpan);
  tdEvent.append(eventWrap);

  // 4L
  const tdLayers = document.createElement('td');
  const miniLayers = document.createElement('span');
  miniLayers.className = 'mini-layers';
  miniLayers.setAttribute('aria-label', [...res.layers].join(', '));
  for (const layer of LAYERS) {
    const ldot = document.createElement('span');
    ldot.className = 'dot';
    ldot.dataset.lit = String(res.layers.has(layer));
    miniLayers.append(ldot);
  }
  tdLayers.append(miniLayers);

  // PEAK
  const tdPeak = document.createElement('td');
  tdPeak.className = 'num';
  tdPeak.textContent = res.metrics.peak.toFixed(3);
  if (res.metrics.peak > AUDIT_PEAK_LIMIT || res.metrics.peak === 0) {
    tdPeak.classList.add('cell-warn');
  } else {
    tdPeak.classList.add('cell-ok');
  }

  // RMS
  const tdRms = document.createElement('td');
  tdRms.className = 'num';
  tdRms.textContent = res.metrics.rms.toFixed(3);

  // CLIP
  const tdClip = document.createElement('td');
  tdClip.className = 'num';
  tdClip.textContent = String(res.metrics.clipped);
  if (res.metrics.clipped > 0) tdClip.classList.add('cell-warn');

  // LEAD
  const tdLead = document.createElement('td');
  tdLead.className = 'num';
  tdLead.textContent = res.leadText;
  if (!res.leadZero) tdLead.classList.add('cell-warn');

  tr.append(tdEvent, tdLayers, tdPeak, tdRms, tdClip, tdLead);
  return tr;
}

async function runAudit(): Promise<void> {
  if (auditRunning) return;
  auditRunning = true;
  auditButton.disabled = true;
  auditSummary.removeAttribute('data-pass');
  auditSummaryText.textContent = 'RUNNING…';

  const fragment = document.createDocumentFragment();
  let passCount = 0;
  let maxPeak = 0;
  let totalClips = 0;
  const reduced = reducedMotion;

  for (let i = 0; i < AUDIT_ITEMS.length; i++) {
    const item = AUDIT_ITEMS[i];
    const built = item.build(reduced);
    const samples = built.batches
      ? renderToneBatchesOffline(built.batches, OFFLINE_SAMPLE_RATE)
      : renderTonesOffline(built.tones, OFFLINE_SAMPLE_RATE);
    const metrics = measureSound(samples, OFFLINE_SAMPLE_RATE);
    const layers = detectLayers(built.tones);
    const lead = checkLeadZero(samples, item.checkNovaSilence === true);
    const passed = metrics.peak > 0 && metrics.peak <= AUDIT_PEAK_LIMIT && metrics.clipped === 0 && lead.ok;

    if (passed) passCount++;
    if (metrics.peak > maxPeak) maxPeak = metrics.peak;
    totalClips += metrics.clipped;

    fragment.append(renderAuditRow({
      item,
      metrics,
      layers,
      leadZero: lead.ok,
      leadText: lead.text,
      passed,
    }));

    if (i % 5 === 4) {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    }
  }

  auditBody.replaceChildren(fragment);
  const allPassed = passCount === AUDIT_ITEMS.length;
  auditSummary.dataset.pass = String(allPassed);
  auditSummaryText.textContent =
    `${allPassed ? 'PASS' : 'WARN'} ${passCount}/${AUDIT_ITEMS.length}  MAX ${maxPeak.toFixed(3)}  CLIP ${totalClips}`;
  auditButton.disabled = false;
  auditRunning = false;
}

// Dot-Matrix Oscilloscope & Spectrum Canvas
const scopeCtx = scopeCanvas.getContext('2d');
let canvasCssWidth = 640;
let canvasCssHeight = 224;

function resizeScopeCanvas(): void {
  const rect = scopeCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvasCssWidth = rect.width;
  canvasCssHeight = rect.height;
  scopeCanvas.width = Math.max(1, Math.round(rect.width * dpr));
  scopeCanvas.height = Math.max(1, Math.round(rect.height * dpr));
  if (scopeCtx) scopeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

new ResizeObserver(resizeScopeCanvas).observe(scopeCanvas);
resizeScopeCanvas();

function computeSpectrumBars(
  spec: Float64Array,
  sampleRate: number,
  fftSize: number,
  cols: number,
): Float32Array {
  const bars = new Float32Array(cols);
  const minHz = 45;
  const maxHz = Math.min(11000, sampleRate * 0.45);
  const ratio = maxHz / minHz;

  for (let c = 0; c < cols; c++) {
    const f0 = minHz * Math.pow(ratio, c / cols);
    const f1 = minHz * Math.pow(ratio, (c + 1) / cols);
    const b0 = Math.max(1, Math.floor((f0 * fftSize) / sampleRate));
    const b1 = Math.min(spec.length - 1, Math.max(b0, Math.ceil((f1 * fftSize) / sampleRate)));
    let maxMag = 0;
    for (let b = b0; b <= b1; b++) {
      if (spec[b] > maxMag) maxMag = spec[b];
    }
    const db = 20 * Math.log10(maxMag + 1e-6);
    bars[c] = Math.max(0, Math.min(1, (db + 64) / 56));
  }
  return bars;
}

function computeAnalyserBars(
  freqDb: Float32Array,
  sampleRate: number,
  fftSize: number,
  cols: number,
): Float32Array {
  const bars = new Float32Array(cols);
  const minHz = 45;
  const maxHz = Math.min(11000, sampleRate * 0.45);
  const ratio = maxHz / minHz;

  for (let c = 0; c < cols; c++) {
    const f0 = minHz * Math.pow(ratio, c / cols);
    const f1 = minHz * Math.pow(ratio, (c + 1) / cols);
    const b0 = Math.max(1, Math.floor((f0 * fftSize) / sampleRate));
    const b1 = Math.min(freqDb.length - 1, Math.max(b0, Math.ceil((f1 * fftSize) / sampleRate)));
    let maxDb = -120;
    for (let b = b0; b <= b1; b++) {
      if (freqDb[b] > maxDb) maxDb = freqDb[b];
    }
    bars[c] = Math.max(0, Math.min(1, (maxDb + 84) / 62));
  }
  return bars;
}

function drawScopeFrame(now: number): void {
  // Sync audio diagnostics
  const info = inspectAudio(audio);
  const stateText = info.state.toUpperCase();
  if (meterState.textContent !== stateText) meterState.textContent = stateText;
  const voicesText = String(info.voices);
  if (meterVoices.textContent !== voicesText) meterVoices.textContent = voicesText;

  if (!scopeCtx) {
    window.requestAnimationFrame(drawScopeFrame);
    return;
  }

  const w = canvasCssWidth;
  const h = canvasCssHeight;
  scopeCtx.fillStyle = '#05060a';
  scopeCtx.fillRect(0, 0, w, h);

  const cols = w < 480 ? 40 : 64;
  const pitchX = w / cols;
  const waveRows = 11;
  const gapRows = 1;
  const specRows = 9;
  const totalRows = waveRows + gapRows + specRows;
  const pitchY = h / totalRows;
  const pitch = Math.min(pitchX, pitchY);
  const midRow = Math.floor(waveRows / 2);

  // Determine signal source: live AnalyserNode or offline playback fallback
  let mode: 'IDLE' | 'LIVE' | 'OFFLINE' = 'IDLE';
  let accentRgb: Rgb = currentVisual ? currentVisual.accentRgb : [238, 237, 232];
  const waveColValues = new Float32Array(cols);
  let specBars: Float32Array = new Float32Array(cols);
  let energyScale = 1;

  const analyser = getAudioAnalyser(audio);
  let hasLiveSignal = false;

  if (analyser && !reducedMotion) {
    if (liveTimeBuf.length !== analyser.fftSize) {
      liveTimeBuf = new Float32Array(analyser.fftSize);
    }
    if (liveFreqBuf.length !== analyser.frequencyBinCount) {
      liveFreqBuf = new Float32Array(analyser.frequencyBinCount);
    }
    analyser.getFloatTimeDomainData(liveTimeBuf);
    let sumSq = 0;
    for (let i = 0; i < liveTimeBuf.length; i++) {
      sumSq += liveTimeBuf[i] * liveTimeBuf[i];
    }
    const liveRms = Math.sqrt(sumSq / liveTimeBuf.length);
    if (liveRms > 0.0012) {
      hasLiveSignal = true;
      mode = 'LIVE';
      analyser.getFloatFrequencyData(liveFreqBuf);
      const step = liveTimeBuf.length / cols;
      for (let c = 0; c < cols; c++) {
        const start = Math.floor(c * step);
        const end = Math.min(liveTimeBuf.length, Math.floor((c + 1) * step));
        let peakSigned = 0;
        for (let i = start; i < end; i++) {
          if (Math.abs(liveTimeBuf[i]) > Math.abs(peakSigned)) peakSigned = liveTimeBuf[i];
        }
        waveColValues[c] = Math.max(-1, Math.min(1, peakSigned * 2.2));
      }
      specBars = computeAnalyserBars(liveFreqBuf, analyser.context.sampleRate, analyser.fftSize, cols);
    }
  }

  if (!hasLiveSignal && currentVisual) {
    const elapsedMs = now - currentVisual.startedAtMs;
    const holdMs = currentVisual.durationMs + 280;
    if (elapsedMs >= 0 && elapsedMs <= holdMs) {
      mode = 'OFFLINE';
      accentRgb = currentVisual.accentRgb;
      const samples = currentVisual.samples;
      const fadeOut = elapsedMs > currentVisual.durationMs
        ? Math.max(0, 1 - (elapsedMs - currentVisual.durationMs) / 280)
        : 1;
      energyScale = fadeOut;

      if (reducedMotion) {
        // Reduced motion: static peak snapshot with brightness fade only
        const winSize = Math.min(samples.length, 2048);
        const winStart = Math.max(0, Math.min(samples.length - winSize, currentVisual.peakSampleIndex - Math.floor(winSize / 4)));
        const step = winSize / cols;
        for (let c = 0; c < cols; c++) {
          const idx = Math.min(samples.length - 1, winStart + Math.floor(c * step));
          waveColValues[c] = Math.max(-1, Math.min(1, samples[idx] * 1.9));
        }
        specBars = computeSpectrumBars(currentVisual.staticSpectrum, currentVisual.sampleRate, FFT_SIZE, cols);
      } else {
        const playhead = Math.min(
          Math.max(0, samples.length - 1),
          Math.floor((elapsedMs / 1000) * currentVisual.sampleRate),
        );
        const winSize = Math.min(samples.length, 1536);
        const winStart = Math.max(0, Math.min(samples.length - winSize, playhead - Math.floor(winSize / 3)));
        const step = winSize / cols;
        for (let c = 0; c < cols; c++) {
          const s0 = winStart + Math.floor(c * step);
          const s1 = Math.min(samples.length, winStart + Math.floor((c + 1) * step) + 1);
          let peakSigned = 0;
          for (let i = s0; i < s1; i++) {
            if (Math.abs(samples[i]) > Math.abs(peakSigned)) peakSigned = samples[i];
          }
          waveColValues[c] = Math.max(-1, Math.min(1, peakSigned * 2.1));
        }
        const specOffset = Math.max(0, playhead - Math.floor(FFT_SIZE / 2));
        const liveSpec = spectrum(samples, specOffset, FFT_SIZE);
        specBars = computeSpectrumBars(liveSpec, currentVisual.sampleRate, FFT_SIZE, cols);
      }
    }
  }

  if (scopeModeEl.textContent !== mode) scopeModeEl.textContent = mode;

  const [ar, ag, ab] = accentRgb;
  const twoPi = Math.PI * 2;

  // Draw Upper Dot Matrix (Waveform)
  for (let r = 0; r < waveRows; r++) {
    const cy = (r + 0.5) * pitchY;
    const isCenter = r === midRow;
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * pitchX;
      let litIntensity = 0;

      if (mode !== 'IDLE') {
        const v = waveColValues[c] * energyScale;
        const targetRow = midRow - v * (midRow - 0.35);
        const dist = Math.abs(r - targetRow);
        if (dist < 0.75) {
          litIntensity = (1 - dist / 0.75) * Math.min(1, Math.abs(v) * 1.4 + 0.35) * energyScale;
        } else {
          const minR = Math.min(midRow, targetRow);
          const maxR = Math.max(midRow, targetRow);
          if (r > minR && r < maxR) {
            litIntensity = 0.28 * energyScale;
          }
        }
      }

      if (litIntensity > 0.14) {
        const alpha = quantizeBrightness(litIntensity);
        const radius = pitch * quantizeRadius(litIntensity);
        scopeCtx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${alpha})`;
        scopeCtx.beginPath();
        scopeCtx.arc(cx, cy, radius, 0, twoPi);
        scopeCtx.fill();
      } else {
        scopeCtx.fillStyle = isCenter ? 'rgba(200, 210, 235, 0.12)' : 'rgba(200, 210, 235, 0.07)';
        scopeCtx.beginPath();
        scopeCtx.arc(cx, cy, pitch * RADIUS_FACTORS[0], 0, twoPi);
        scopeCtx.fill();
      }
    }
  }

  // Draw Lower Dot Matrix (Spectrum Columns)
  const specStartRow = waveRows + gapRows;
  for (let r = 0; r < specRows; r++) {
    const cy = (specStartRow + r + 0.5) * pitchY;
    const heightFromBottom = specRows - 1 - r;
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * pitchX;
      const barLevel = mode !== 'IDLE' ? specBars[c] * energyScale * specRows : 0;
      const lit = barLevel > heightFromBottom + 0.18;

      if (lit) {
        const ratio = (heightFromBottom + 1) / specRows;
        const intensity = Math.min(1, (0.35 + ratio * 0.65) * energyScale);
        const alpha = quantizeBrightness(intensity);
        const radius = pitch * quantizeRadius(intensity);
        scopeCtx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${alpha})`;
        scopeCtx.beginPath();
        scopeCtx.arc(cx, cy, radius, 0, twoPi);
        scopeCtx.fill();
      } else {
        scopeCtx.fillStyle = 'rgba(200, 210, 235, 0.07)';
        scopeCtx.beginPath();
        scopeCtx.arc(cx, cy, pitch * RADIUS_FACTORS[0], 0, twoPi);
        scopeCtx.fill();
      }
    }
  }

  window.requestAnimationFrame(drawScopeFrame);
}

// Initial Sync & Boot
updateReducedUi();
updateMuteUi();
syncAudioSettings();
window.requestAnimationFrame(drawScopeFrame);
window.setTimeout(() => {
  void runAudit();
}, 120);
