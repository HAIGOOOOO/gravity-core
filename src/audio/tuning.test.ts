import { describe, expect, it } from 'vitest';
import type { Tier } from '../contracts/game';
import { sampleEvent } from '../fixtures';
import { eventTones } from './tones';
import {
  AUDIO,
  CHAIN_PENTATONIC_SEMITONES,
  chainFrequency,
  chainScaleFrequency,
  createRateGate,
  masterVolume,
  mergeDuration,
  mergeFrequency,
} from './tuning';

describe('音の高さ・長さと上限', () => {
  it('音量は 0〜100 を 0〜0.8 にし、不正な値を鳴らさない', () => {
    expect(masterVolume(100)).toBe(0.8);
    expect(masterVolume(50)).toBe(0.4);
    expect(masterVolume(-20)).toBe(0);
    expect(masterVolume(NaN)).toBe(0);
    expect(masterVolume(200)).toBe(0.8);
  });

  it('Tier が高いほど低く、長い合体音にする', () => {
    expect(mergeFrequency(0)).toBe(523);
    expect(mergeFrequency(6)).toBe(261.5);
    expect(mergeDuration(8)).toBeGreaterThan(mergeDuration(0));
  });

  it('連鎖は 1 オクターブ上から、連鎖 1 ごとに全音上げる', () => {
    expect(chainFrequency(0, 1)).toBe(1046);
    expect(chainFrequency(0, 3) / chainFrequency(0, 2)).toBeCloseTo(2 ** (2 / 12));
  });

  it('chainScaleFrequency が宇宙調ペンタトニック音階に沿って厳密に単調上昇する', () => {
    const tiers: readonly Tier[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    for (const tier of tiers) {
      const base = mergeFrequency(tier) * 1.5;
      for (let chain = 1; chain <= CHAIN_PENTATONIC_SEMITONES.length; chain++) {
        const expected = base * 2 ** (CHAIN_PENTATONIC_SEMITONES[chain - 1]! / 12);
        expect(chainScaleFrequency(tier, chain)).toBeCloseTo(expected, 6);
      }
      let prev = chainScaleFrequency(tier, 1);
      for (let chain = 2; chain <= 12; chain++) {
        const next = chainScaleFrequency(tier, chain);
        expect(next).toBeGreaterThan(prev);
        prev = next;
      }
    }
  });

  it('着地を区切った時間枠でなく、直近 0.25 秒に 4 回までにする', () => {
    const gate = createRateGate(AUDIO.landCount, AUDIO.landWindow);
    for (let i = 0; i < 4; i++) expect(gate.accept(0)).toBe(true);
    expect(gate.accept(0.249)).toBe(false);
    expect(gate.accept(0.25)).toBe(true);
    for (let i = 0; i < 3; i++) expect(gate.accept(0.25)).toBe(true);
    expect(gate.accept(0.251)).toBe(false);
    gate.reset();
    expect(gate.accept(0.251)).toBe(true);
  });

  it('速い着地を強め、合体の 4 層構造・連鎖増強と超新星の無音の間・余韻を守る', () => {
    const low = eventTones({ ...sampleEvent('land'), impactSpeed: 100 })[0]!;
    const high = eventTones({ ...sampleEvent('land'), impactSpeed: 600 })[0]!;
    expect(high.gain).toBeGreaterThan(low.gain);

    // 4 層構造: 高 Tier 合体は sub / body / detail / tail の全 4 層を含む
    const highTierMerge = eventTones(sampleEvent('merge', 6, 0, 0, 1));
    const highLayers = new Set(highTierMerge.map((tone) => tone.layer));
    expect(highLayers).toEqual(new Set(['sub', 'body', 'detail', 'tail']));

    // 連鎖で音階・余韻の層が増える
    const chain1 = eventTones(sampleEvent('merge', 2, 0, 0, 1));
    const chain2 = eventTones(sampleEvent('merge', 2, 0, 0, 2));
    const chain3 = eventTones(sampleEvent('merge', 2, 0, 0, 3));
    const chain5 = eventTones(sampleEvent('merge', 2, 0, 0, 5));
    expect(chain2.length).toBeGreaterThan(chain1.length);
    expect(chain3.length).toBeGreaterThan(chain2.length);
    expect(chain5.length).toBeGreaterThan(chain3.length);

    // 超新星: 4 層を持ち、全成分が novaSilence 以降に開始し、1.2 秒以上の余韻を持つ
    const nova = eventTones(sampleEvent('supernova'));
    expect(new Set(nova.map((tone) => tone.layer))).toEqual(new Set(['sub', 'body', 'detail', 'tail']));
    expect(nova.every((tone) => tone.delay >= AUDIO.novaSilence)).toBe(true);
    expect(nova.some((tone) => tone.layer === 'tail' && tone.seconds >= 1.2)).toBe(true);
    expect(Math.max(...nova.map((tone) => tone.seconds))).toBeGreaterThanOrEqual(1.2);
  });
});
