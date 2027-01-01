import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOTH_IDLE_MS, createBoothIdleGuard, isBoothMode, withBoothParam } from './booth-idle';

function createFakeTarget() {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  return {
    addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      listeners.get(type)?.delete(fn);
    },
    emit(type: string) {
      for (const fn of listeners.get(type) ?? []) {
        if (typeof fn === 'function') fn({} as Event);
        else fn.handleEvent({} as Event);
      }
    },
    count() {
      let total = 0;
      for (const set of listeners.values()) total += set.size;
      return total;
    },
  };
}

describe('展示ブース用 60 秒無操作リセット (?booth=1)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('?booth=1 の時だけ有効になる', () => {
    expect(isBoothMode('?booth=1')).toBe(true);
    expect(isBoothMode('?seed=123&booth=1')).toBe(true);
    expect(isBoothMode('')).toBe(false);
    expect(isBoothMode('?booth=0')).toBe(false);
    expect(isBoothMode('?booth=true')).toBe(false);
  });

  it('booth モード時だけ URL に booth=1 を引き継ぐ', () => {
    expect(withBoothParam('codex.html', false)).toBe('codex.html');
    expect(withBoothParam('ranking.html?from=result', false)).toBe('ranking.html?from=result');
    expect(withBoothParam('codex.html', true)).toBe('codex.html?booth=1');
    expect(withBoothParam('ranking.html?from=result', true)).toBe('ranking.html?from=result&booth=1');
    expect(withBoothParam('codex.html#readings', true)).toBe('codex.html?booth=1#readings');
  });

  it('無効時はタイマーを作らず、60 秒たっても呼ばれない', () => {
    const target = createFakeTarget();
    const onIdle = vi.fn();
    const guard = createBoothIdleGuard({
      enabled: false,
      target,
      shouldReset: () => true,
      onIdle,
    });
    vi.advanceTimersByTime(BOOTH_IDLE_MS * 3);
    expect(onIdle).not.toHaveBeenCalled();
    expect(target.count()).toBe(0);
    guard.dispose();
  });

  it('有効時は 60 秒無操作で入口へ戻し、操作があれば延長する', () => {
    const target = createFakeTarget();
    const onIdle = vi.fn();
    let active = true;
    const guard = createBoothIdleGuard({
      enabled: true,
      target,
      shouldReset: () => active,
      onIdle,
    });

    vi.advanceTimersByTime(59_000);
    expect(onIdle).not.toHaveBeenCalled();

    // 操作が入ればさらに 60 秒延長
    target.emit('pointerdown');
    vi.advanceTimersByTime(59_000);
    expect(onIdle).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1_000);
    expect(onIdle).toHaveBeenCalledTimes(1);

    // すでにタイトルにいる間 (shouldReset=false) は呼ばれない
    active = false;
    vi.advanceTimersByTime(BOOTH_IDLE_MS * 2);
    expect(onIdle).toHaveBeenCalledTimes(1);

    guard.dispose();
    expect(target.count()).toBe(0);
  });
});
