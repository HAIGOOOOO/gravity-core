import type { GameEvent } from '../contracts/game';
import { sampleEvent } from '../fixtures';
import { eventTones } from './tones';
import { AUDIO } from './tuning';
import { createVoices } from './voices';

const SAMPLE_RATE = 48000;
const VERIFY_SECONDS = 2;

type VerifyCase = Readonly<{
  kind: string;
  event: GameEvent;
}>;

function verifyCases(): readonly VerifyCase[] {
  return [
    { kind: 'launch', event: sampleEvent('launch', 7, 0, 0, 5) },
    { kind: 'land', event: sampleEvent('land', 7, 0, 0, 5) },
    { kind: 'merge', event: sampleEvent('merge', 7, 0, 0, 5) },
    { kind: 'supernova', event: sampleEvent('supernova', 7, 0, 0, 5) },
    { kind: 'overLimitStart', event: sampleEvent('overLimitStart', 7, 0, 0, 5) },
    { kind: 'overLimitEnd', event: sampleEvent('overLimitEnd', 7, 0, 0, 5) },
    { kind: 'gameOver', event: sampleEvent('gameOver', 7, 0, 0, 5) },
    {
      kind: 'special:blackHole:open',
      event: { ...sampleEvent('special', 7, 0, 0, 5), special: 'blackHole', specialPhase: 'open' },
    },
    {
      kind: 'special:blackHole:swallow',
      event: { ...sampleEvent('special', 7, 0, 0, 5), special: 'blackHole', specialPhase: 'swallow' },
    },
    {
      kind: 'special:blackHole:close',
      event: { ...sampleEvent('special', 7, 0, 0, 5), special: 'blackHole', specialPhase: 'close' },
    },
    {
      kind: 'special:pulsar:ignite',
      event: { ...sampleEvent('special', 7, 0, 0, 5), special: 'pulsar', specialPhase: 'ignite' },
    },
    {
      kind: 'special:pulsar:pulse',
      event: { ...sampleEvent('special', 7, 0, 0, 5), special: 'pulsar', specialPhase: 'pulse' },
    },
    {
      kind: 'special:comet:merge',
      event: { ...sampleEvent('merge', 7, 0, 0, 5), special: 'comet' },
    },
    {
      kind: 'corePulse:ready',
      event: { ...sampleEvent('corePulse', 7, 0, 0, 5), corePulsePhase: 'ready' },
    },
    {
      kind: 'corePulse:activate',
      event: { ...sampleEvent('corePulse', 7, 0, 0, 5), corePulsePhase: 'activate' },
    },
    {
      kind: 'corePulse:resonance',
      event: { ...sampleEvent('corePulse', 7, 0, 0, 5), corePulsePhase: 'resonance', chain: 3 },
    },
    {
      kind: 'corePulse:end',
      event: { ...sampleEvent('corePulse', 7, 0, 0, 5), corePulsePhase: 'end' },
    },
  ];
}

/** 見本専用。同じ発振器・音量・出力段で波形を作り、無音や飽和を検出する。 */
export async function verifySynthesis() {
  const results: { kind: string; peak: number; rms: number; silentLead: boolean }[] = [];
  for (const { kind, event } of verifyCases()) {
    const context = new OfflineAudioContext(1, SAMPLE_RATE * VERIFY_SECONDS, SAMPLE_RATE);
    const voices = createVoices(context);
    voices.setVolume(AUDIO.master);
    voices.play(eventTones(event));
    const buffer = await context.startRendering();
    const data = buffer.getChannelData(0);
    let energy = 0;
    let peak = 0;
    let lead = 0;
    for (let i = 0; i < data.length; i++) {
      peak = Math.max(peak, Math.abs(data[i]));
      energy += data[i] * data[i];
      if (i < SAMPLE_RATE * AUDIO.novaSilence) lead += data[i] * data[i];
    }
    results.push({ kind, peak, rms: Math.sqrt(energy / data.length), silentLead: lead === 0 });
  }
  // ブラウザの本物のノードを使って、予約した音も上限で止めることを確かめる。
  const context = new OfflineAudioContext(1, SAMPLE_RATE * VERIFY_SECONDS, SAMPLE_RATE);
  const voices = createVoices(context);
  voices.setVolume(AUDIO.master);
  for (let i = 0; i < 100; i++) voices.play(eventTones(sampleEvent('merge')));
  const capped = voices.count === AUDIO.maxVoices;
  voices.stop();
  const cleared = voices.count === 0;
  await context.startRendering();
  return { results, capped, cleared };
}
