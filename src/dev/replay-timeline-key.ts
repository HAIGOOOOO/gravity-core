import { TICK_HZ } from '../game/constants';

type TimelineKey = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>;
type TimelineAction = Readonly<{ kind: 'toggle' }> | Readonly<{ kind: 'seek'; tick: number }>;

/** tickの精度を残したまま、キーでは人が読める秒単位で時間軸を動かす。 */
export function replayTimelineKey(event: TimelineKey, tick: number, min: number, max: number): TimelineAction | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (event.key === ' ') return { kind: 'toggle' };
  let target: number;
  switch (event.key) {
    case 'ArrowLeft': case 'ArrowDown': target = tick - TICK_HZ; break;
    case 'ArrowRight': case 'ArrowUp': target = tick + TICK_HZ; break;
    case 'PageDown': target = tick - 10 * TICK_HZ; break;
    case 'PageUp': target = tick + 10 * TICK_HZ; break;
    case 'Home': target = min; break;
    case 'End': target = max; break;
    default: return null;
  }
  return { kind: 'seek', tick: Math.max(min, Math.min(max, target)) };
}
