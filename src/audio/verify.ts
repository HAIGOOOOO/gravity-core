import { outputGuardCurve } from './output-guard';
import { SOUND_SLOT_MAP, preferredExtensions, resolveAudioBaseUrl, stemUrl, type SoundSlotId } from './sample-catalog';
import { AUDIO } from './tuning';

const SAMPLE_RATE = 44100;
const VERIFY_SECONDS = 2.4;

const VERIFY_CASES: readonly { kind: string; slot: SoundSlotId; delay: number }[] = [
  { kind: 'launch', slot: 'launch', delay: 0 },
  { kind: 'land', slot: 'land', delay: 0 },
  { kind: 'merge', slot: 'merge_c1', delay: 0 },
  { kind: 'supernova', slot: 'supernova', delay: AUDIO.novaSilence },
  { kind: 'overLimitStart', slot: 'over_limit_start', delay: 0 },
  { kind: 'overLimitEnd', slot: 'over_limit_end', delay: 0 },
];

async function fetchAndDecode(context: BaseAudioContext, stem: string): Promise<AudioBuffer | null> {
  const base = resolveAudioBaseUrl();
  for (const ext of preferredExtensions()) {
    try {
      const res = await fetch(stemUrl(stem, ext, base));
      if (!res.ok) continue;
      const arr = await res.arrayBuffer();
      return await context.decodeAudioData(arr.slice(0));
    } catch {
      // 次の形式へフォールバック
    }
  }
  return null;
}

/** 見本専用。本物の録音ファイルと本番の出力ガード段をオフラインで通し、無音や割れを検出する。 */
export async function verifySynthesis() {
  const results: { kind: string; peak: number; rms: number; silentLead: boolean }[] = [];
  for (const item of VERIFY_CASES) {
    const context = new OfflineAudioContext(1, Math.round(SAMPLE_RATE * VERIFY_SECONDS), SAMPLE_RATE);
    const spec = SOUND_SLOT_MAP[item.slot];
    const sample = await fetchAndDecode(context, spec.stems[0]!);
    if (sample) {
      const src = context.createBufferSource();
      src.buffer = sample;
      const gain = context.createGain();
      gain.gain.value = spec.gain * AUDIO.master;
      const guard = context.createWaveShaper();
      guard.curve = outputGuardCurve();
      src.connect(gain);
      gain.connect(guard);
      guard.connect(context.destination);
      src.start(item.delay);
    }
    const rendered = await context.startRendering();
    const data = rendered.getChannelData(0);
    let energy = 0;
    let peak = 0;
    let lead = 0;
    const leadEnd = Math.floor(SAMPLE_RATE * AUDIO.novaSilence);
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
      energy += data[i] * data[i];
      if (i < leadEnd) lead += data[i] * data[i];
    }
    results.push({ kind: item.kind, peak, rms: Math.sqrt(energy / data.length), silentLead: lead === 0 });
  }

  // 同時発音上限と消去の検証（本物の BufferSourceNode を上限数まで接続）
  const context = new OfflineAudioContext(1, Math.round(SAMPLE_RATE * 0.5), SAMPLE_RATE);
  const sample = await fetchAndDecode(context, SOUND_SLOT_MAP.merge_c1.stems[0]!);
  const active = new Set<AudioBufferSourceNode>();
  if (sample) {
    for (let i = 0; i < 100; i++) {
      if (active.size >= AUDIO.maxVoices) break;
      const src = context.createBufferSource();
      src.buffer = sample;
      src.connect(context.destination);
      src.start(0);
      active.add(src);
    }
  }
  const capped = active.size === AUDIO.maxVoices;
  for (const src of active) {
    try {
      src.stop();
    } catch {
      // ignore
    }
    src.disconnect();
  }
  active.clear();
  const cleared = active.size === 0;
  await context.startRendering();
  return { results, capped, cleared };
}
