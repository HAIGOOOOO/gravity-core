import { describe, expect, it } from 'vitest';
import { TICK_HZ } from '../game/constants';
import { replayTimelineKey } from './replay-timeline-key';

const key = (key: string) => ({ key, altKey: false, ctrlKey: false, metaKey: false });

describe('再生時間軸のキー操作', () => {
  it.each([
    ['ArrowRight', 11], ['ArrowUp', 11], ['ArrowLeft', 9], ['ArrowDown', 9],
    ['PageUp', 20], ['PageDown', 0], ['Home', 0], ['End', 30],
  ])('%sは秒単位で指定した位置へ移る', (name, seconds) => {
    expect(replayTimelineKey(key(name), 10 * TICK_HZ, 0, 30 * TICK_HZ))
      .toEqual({ kind: 'seek', tick: Number(seconds) * TICK_HZ });
  });
  it('記録の端と拡大中の範囲を越えない', () => {
    expect(replayTimelineKey(key('ArrowLeft'), 30, 0, 1000)).toEqual({ kind: 'seek', tick: 0 });
    expect(replayTimelineKey(key('PageUp'), 900, 600, 1000)).toEqual({ kind: 'seek', tick: 1000 });
    expect(replayTimelineKey(key('PageDown'), 900, 600, 1000)).toEqual({ kind: 'seek', tick: 600 });
    expect(replayTimelineKey(key('Home'), 900, 600, 1000)).toEqual({ kind: 'seek', tick: 600 });
    expect(replayTimelineKey(key('End'), 0, 0, 0)).toEqual({ kind: 'seek', tick: 0 });
  });
  it('Spaceは再生の切替を返し、ほかのキーやブラウザの操作を奪わない', () => {
    expect(replayTimelineKey(key(' '), 0, 0, 1000)).toEqual({ kind: 'toggle' });
    for (const name of ['Tab', 'Enter', 'Escape']) expect(replayTimelineKey(key(name), 0, 0, 1000)).toBeNull();
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
      expect(replayTimelineKey({ ...key('ArrowLeft'), [modifier]: true }, 600, 0, 1000)).toBeNull();
    }
  });
});
