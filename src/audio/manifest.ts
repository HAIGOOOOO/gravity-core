// オーディオサンプルマニフェストの型定義・既定値・URL解決・安全パーサ

export const AUDIO_SLOTS = [
  'launch',
  'land',
  'merge_low',
  'merge_mid',
  'merge_high',
  'supernova',
  'bh_open',
  'bh_swallow',
  'bh_close',
  'comet',
  'pulsar_ignite',
  'pulsar_pulse',
  'core_ready',
  'core_activate',
  'core_resonance',
  'ui_click',
  'ui_best',
  'overheat',
] as const;

export type AudioSlot = (typeof AUDIO_SLOTS)[number];
export type SlotGroup = 'basic' | 'merge' | 'special' | 'core' | 'system';
export type FallbackMode = 'soft' | 'synth' | 'mute';

export interface SlotFallbackProfile {
  readonly freqHz: number;
  readonly endFreqHz?: number;
  readonly harmonicRatio?: number;
  readonly durationSec: number;
  readonly attackSec: number;
  readonly gain: number;
}

export interface SlotConfig {
  readonly id: AudioSlot;
  readonly label: string;
  readonly group: SlotGroup;
  readonly files: readonly string[];
  readonly gain: number;
  readonly reverbSend: number;
  readonly maxPolyphony: number;
  readonly pitchJitter: number;
  readonly ducksOthers: boolean;
  readonly fallback: SlotFallbackProfile;
}

export interface AudioManifest {
  readonly version: number;
  readonly basePath: string;
  readonly fallbackMode: FallbackMode;
  readonly reverbWet: number;
  readonly duckingDb: number;
  readonly slots: Readonly<Record<AudioSlot, SlotConfig>>;
}

const VALID_GROUPS: ReadonlySet<SlotGroup> = new Set(['basic', 'merge', 'special', 'core', 'system']);
const VALID_FALLBACK_MODES: ReadonlySet<FallbackMode> = new Set(['soft', 'synth', 'mute']);

// スロット定義を簡潔に生成する内部ヘルパー
function makeSlot(
  id: AudioSlot,
  label: string,
  group: SlotGroup,
  gain: number,
  reverbSend: number,
  maxPolyphony: number,
  pitchJitter: number,
  ducksOthers: boolean,
  fallback: SlotFallbackProfile,
): SlotConfig {
  return { id, label, group, files: [`${id}.ogg`, `${id}.wav`], gain, reverbSend, maxPolyphony, pitchJitter, ducksOthers, fallback };
}

// public/audio/manifest.json と完全一致する既定マニフェスト
export const DEFAULT_MANIFEST: AudioManifest = {
  version: 1,
  basePath: 'audio',
  fallbackMode: 'soft',
  reverbWet: 0.18,
  duckingDb: -6,
  slots: {
    launch: makeSlot('launch', 'LAUNCH', 'basic', 0.38, 0.08, 2, 0.03, false, { freqHz: 260, endFreqHz: 390, harmonicRatio: 0.25, durationSec: 0.14, attackSec: 0.008, gain: 0.16 }),
    land: makeSlot('land', 'LAND', 'basic', 0.36, 0.06, 2, 0.03, false, { freqHz: 180, endFreqHz: 115, harmonicRatio: 0.18, durationSec: 0.13, attackSec: 0.006, gain: 0.15 }),
    merge_low: makeSlot('merge_low', 'MERGE LOW', 'merge', 0.52, 0.16, 3, 0, false, { freqHz: 220, endFreqHz: 220, harmonicRatio: 0.32, durationSec: 0.32, attackSec: 0.01, gain: 0.2 }),
    merge_mid: makeSlot('merge_mid', 'MERGE MID', 'merge', 0.5, 0.18, 3, 0, false, { freqHz: 330, endFreqHz: 330, harmonicRatio: 0.3, durationSec: 0.28, attackSec: 0.008, gain: 0.19 }),
    merge_high: makeSlot('merge_high', 'MERGE HIGH', 'merge', 0.48, 0.2, 3, 0, false, { freqHz: 554, endFreqHz: 554, harmonicRatio: 0.28, durationSec: 0.26, attackSec: 0.007, gain: 0.18 }),
    supernova: makeSlot('supernova', 'SUPERNOVA', 'special', 0.84, 0.3, 1, 0, true, { freqHz: 146, endFreqHz: 58, harmonicRatio: 0.42, durationSec: 0.72, attackSec: 0.018, gain: 0.28 }),
    bh_open: makeSlot('bh_open', 'BH OPEN', 'special', 0.62, 0.28, 2, 0, false, { freqHz: 110, endFreqHz: 82, harmonicRatio: 0.35, durationSec: 0.48, attackSec: 0.025, gain: 0.22 }),
    bh_swallow: makeSlot('bh_swallow', 'BH SWALLOW', 'special', 0.52, 0.2, 2, 0.015, false, { freqHz: 240, endFreqHz: 96, harmonicRatio: 0.26, durationSec: 0.22, attackSec: 0.008, gain: 0.18 }),
    bh_close: makeSlot('bh_close', 'BH CLOSE', 'special', 0.56, 0.24, 2, 0, false, { freqHz: 130, endFreqHz: 196, harmonicRatio: 0.3, durationSec: 0.36, attackSec: 0.016, gain: 0.2 }),
    comet: makeSlot('comet', 'COMET', 'special', 0.58, 0.22, 2, 0, false, { freqHz: 660, endFreqHz: 392, harmonicRatio: 0.34, durationSec: 0.34, attackSec: 0.012, gain: 0.2 }),
    pulsar_ignite: makeSlot('pulsar_ignite', 'PULSAR IGNITE', 'special', 0.66, 0.24, 2, 0, false, { freqHz: 294, endFreqHz: 587, harmonicRatio: 0.38, durationSec: 0.36, attackSec: 0.01, gain: 0.22 }),
    pulsar_pulse: makeSlot('pulsar_pulse', 'PULSAR PULSE', 'special', 0.48, 0.18, 2, 0, false, { freqHz: 440, endFreqHz: 440, harmonicRatio: 0.28, durationSec: 0.18, attackSec: 0.008, gain: 0.17 }),
    core_ready: makeSlot('core_ready', 'CORE READY', 'core', 0.6, 0.24, 2, 0, false, { freqHz: 392, endFreqHz: 523, harmonicRatio: 0.36, durationSec: 0.4, attackSec: 0.015, gain: 0.21 }),
    core_activate: makeSlot('core_activate', 'CORE ACTIVATE', 'core', 0.8, 0.32, 2, 0, true, { freqHz: 262, endFreqHz: 523, harmonicRatio: 0.44, durationSec: 0.62, attackSec: 0.018, gain: 0.26 }),
    core_resonance: makeSlot('core_resonance', 'CORE RESONANCE', 'core', 0.68, 0.28, 2, 0, false, { freqHz: 523, endFreqHz: 659, harmonicRatio: 0.38, durationSec: 0.46, attackSec: 0.014, gain: 0.23 }),
    ui_click: makeSlot('ui_click', 'UI CLICK', 'system', 0.28, 0.05, 2, 0.015, false, { freqHz: 680, endFreqHz: 520, harmonicRatio: 0.15, durationSec: 0.06, attackSec: 0.005, gain: 0.12 }),
    ui_best: makeSlot('ui_best', 'UI BEST', 'system', 0.68, 0.22, 2, 0, false, { freqHz: 523, endFreqHz: 784, harmonicRatio: 0.35, durationSec: 0.44, attackSec: 0.012, gain: 0.22 }),
    overheat: makeSlot('overheat', 'OVERHEAT', 'system', 0.64, 0.12, 1, 0, false, { freqHz: 210, endFreqHz: 165, harmonicRatio: 0.32, durationSec: 0.3, attackSec: 0.01, gain: 0.21 }),
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readClampedNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

function readOptionalClampedNumber(value: unknown, fallback: number | undefined, min: number, max: number): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return clamp(value, min, max);
  return fallback;
}

function readNonEmptyString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

function readFiles(value: unknown, fallback: readonly string[]): readonly string[] {
  if (!Array.isArray(value)) return fallback;
  const cleaned = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((s) => s.trim());
  return cleaned.length > 0 ? cleaned : fallback;
}

function parseFallbackProfile(raw: unknown, base: SlotFallbackProfile): SlotFallbackProfile {
  if (!isRecord(raw)) return base;
  const endFreqHz = readOptionalClampedNumber(raw.endFreqHz, base.endFreqHz, 20, 8000);
  const harmonicRatio = readOptionalClampedNumber(raw.harmonicRatio, base.harmonicRatio, 0, 1);
  return {
    freqHz: readClampedNumber(raw.freqHz, base.freqHz, 20, 8000),
    ...(endFreqHz !== undefined ? { endFreqHz } : {}),
    ...(harmonicRatio !== undefined ? { harmonicRatio } : {}),
    durationSec: readClampedNumber(raw.durationSec, base.durationSec, 0.02, 5),
    attackSec: readClampedNumber(raw.attackSec, base.attackSec, 0.005, 1),
    gain: readClampedNumber(raw.gain, base.gain, 0, 1),
  };
}

function parseSlotConfig(raw: unknown, base: SlotConfig): SlotConfig {
  if (!isRecord(raw)) return base;
  const group = typeof raw.group === 'string' && VALID_GROUPS.has(raw.group as SlotGroup) ? (raw.group as SlotGroup) : base.group;
  return {
    id: base.id,
    label: readNonEmptyString(raw.label, base.label),
    group,
    files: readFiles(raw.files, base.files),
    gain: readClampedNumber(raw.gain, base.gain, 0, 1),
    reverbSend: readClampedNumber(raw.reverbSend, base.reverbSend, 0, 1),
    maxPolyphony: Math.round(readClampedNumber(raw.maxPolyphony, base.maxPolyphony, 1, 8)),
    pitchJitter: readClampedNumber(raw.pitchJitter, base.pitchJitter, 0, 0.25),
    ducksOthers: typeof raw.ducksOthers === 'boolean' ? raw.ducksOthers : base.ducksOthers,
    fallback: parseFallbackProfile(raw.fallback, base.fallback),
  };
}

// スラッシュの重複をプロトコル部分を維持しつつ正規化する
function normalizeUrlSlashes(url: string): string {
  const protocolMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)(.*)$/.exec(url);
  if (protocolMatch) {
    return `${protocolMatch[1]}${protocolMatch[2].replace(/\/{2,}/g, '/')}`;
  }
  return url.replace(/\/{2,}/g, '/');
}

// Vite の BASE_URL および dev/ サブページ配置を考慮して音声アセットのURLを解決する
export function resolveAudioAssetUrl(relativePath: string, baseUrl?: string, pathname?: string): string {
  const envBase = import.meta.env?.BASE_URL ?? './';
  const resolvedBase = (baseUrl ?? envBase).trim() || './';
  const currentPath = pathname ?? globalThis.location?.pathname ?? '/';
  const cleanRel = relativePath.trim().replace(/^(\.\/|\/)+/, '');

  if (resolvedBase === './' || resolvedBase === '.') {
    const prefix = currentPath.includes('/dev/') ? '../' : './';
    return normalizeUrlSlashes(`${prefix}${cleanRel}`);
  }

  const baseWithSlash = resolvedBase.endsWith('/') ? resolvedBase : `${resolvedBase}/`;
  return normalizeUrlSlashes(`${baseWithSlash}${cleanRel}`);
}

// 任意の JSON データを検証し、DEFAULT_MANIFEST に安全にマージして返す
export function parseManifest(raw: unknown): AudioManifest {
  if (!isRecord(raw)) return DEFAULT_MANIFEST;
  const fallbackMode =
    typeof raw.fallbackMode === 'string' && VALID_FALLBACK_MODES.has(raw.fallbackMode as FallbackMode)
      ? (raw.fallbackMode as FallbackMode)
      : DEFAULT_MANIFEST.fallbackMode;

  const rawSlots = isRecord(raw.slots) ? raw.slots : undefined;
  const slots = {} as Record<AudioSlot, SlotConfig>;
  for (const id of AUDIO_SLOTS) {
    const base = DEFAULT_MANIFEST.slots[id];
    slots[id] = rawSlots ? parseSlotConfig(rawSlots[id], base) : base;
  }

  return {
    version: Math.round(readClampedNumber(raw.version, DEFAULT_MANIFEST.version, 1, 99)),
    basePath: readNonEmptyString(raw.basePath, DEFAULT_MANIFEST.basePath).replace(/^\/+|\/+$/g, '') || DEFAULT_MANIFEST.basePath,
    fallbackMode,
    reverbWet: readClampedNumber(raw.reverbWet, DEFAULT_MANIFEST.reverbWet, 0, 1),
    duckingDb: readClampedNumber(raw.duckingDb, DEFAULT_MANIFEST.duckingDb, -24, 0),
    slots,
  };
}

// audio/manifest.json を読み込み、失敗時は既定マニフェストへフォールバックする
export async function loadManifest(fetchImpl?: typeof fetch, baseUrl?: string, pathname?: string): Promise<AudioManifest> {
  const fetcher = fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') return DEFAULT_MANIFEST;

  const url = resolveAudioAssetUrl('audio/manifest.json', baseUrl, pathname);
  try {
    const response = await fetcher(url);
    if (!response.ok) return DEFAULT_MANIFEST;
    const json: unknown = await response.json();
    return parseManifest(json);
  } catch {
    return DEFAULT_MANIFEST;
  }
}
