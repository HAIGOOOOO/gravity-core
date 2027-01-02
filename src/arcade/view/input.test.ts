import { describe, expect, it, vi } from 'vitest';
import type { ArcadeInput, ArcadePhase } from '../types';
import { createArcadeInput } from './input';

type Listener = (e: unknown) => void;

class FakeTarget {
  private listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, fn: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn);
  }
  emit(type: string, event: Record<string, unknown>): void {
    const e = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      cancelable: true,
      ...event,
    };
    for (const fn of this.listeners.get(type) ?? []) fn(e);
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 480, height: 480 };
  }
  setPointerCapture = vi.fn();
  releasePointerCapture = vi.fn();
  hasPointerCapture = vi.fn(() => true);
}

describe('createArcadeInput マルチタッチ・誤爆ガード', () => {
  it('1本目で照準中に2本目で大技ボタンを押しても照準が止まらない', () => {
    const board = new FakeTarget();
    const slam = new FakeTarget();
    const fakeWin = new FakeTarget();
    const origWin = globalThis.window;
    Object.defineProperty(globalThis, 'window', { value: fakeWin, configurable: true });

    const sent: ArcadeInput[] = [];
    const ctrl = createArcadeInput({
      boardCanvas: board as unknown as HTMLCanvasElement,
      slamButton: slam as unknown as HTMLButtonElement,
      getPhase: () => 'playing',
      canPickCards: () => false,
      getOfferCount: () => 0,
      sendInput: (x) => sent.push(x),
      onStartOrRetry: vi.fn(),
    });

    // 1本目: 盤面を押す → aim と tap の両方を送る
    board.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 240, clientY: 60 });
    expect(sent.map((x) => x.kind)).toEqual(['aim', 'tap']);

    // 2本目: 大技ボタンを押す → slam を送るが aim(null) は絶対に送られない
    slam.emit('pointerdown', { pointerId: 2, pointerType: 'touch' });
    expect(sent.map((x) => x.kind)).toEqual(['aim', 'tap', 'slam']);

    // 1本目をドラッグし続けてもそのまま aim が更新される
    board.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 420, clientY: 240 });
    expect(sent[sent.length - 1]?.kind).toBe('aim');

    // 2本目で盤面タップ（穴の連打）しても照準は切れず tap が送られる
    board.emit('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: 200 });
    expect(sent[sent.length - 1]).toEqual({ kind: 'tap' });

    // 1本目を離して初めて aim(null)
    board.emit('pointerup', { pointerId: 1, pointerType: 'touch' });
    expect(sent[sent.length - 1]).toEqual({ kind: 'aim', angle: null });

    ctrl.dispose();
    Object.defineProperty(globalThis, 'window', { value: origWin, configurable: true });
  });

  it('choosing 中の 1〜4 キーはガード中を弾き、解除後のみ pick を送る', () => {
    const board = new FakeTarget();
    const slam = new FakeTarget();
    const fakeWin = new FakeTarget();
    const origWin = globalThis.window;
    Object.defineProperty(globalThis, 'window', { value: fakeWin, configurable: true });

    let phase: ArcadePhase = 'choosing';
    let allowed = false;
    const sent: ArcadeInput[] = [];
    const ctrl = createArcadeInput({
      boardCanvas: board as unknown as HTMLCanvasElement,
      slamButton: slam as unknown as HTMLButtonElement,
      getPhase: () => phase,
      canPickCards: () => allowed,
      getOfferCount: () => 4,
      sendInput: (x) => sent.push(x),
      onStartOrRetry: vi.fn(),
    });

    fakeWin.emit('keydown', { key: '2' });
    expect(sent).toHaveLength(0);

    allowed = true;
    fakeWin.emit('keydown', { key: '4' });
    expect(sent).toEqual([{ kind: 'pick', index: 3 }]);

    phase = 'playing';
    fakeWin.emit('keydown', { code: 'Space', key: ' ', repeat: false });
    expect(sent[sent.length - 1]).toEqual({ kind: 'slam' });

    ctrl.dispose();
    Object.defineProperty(globalThis, 'window', { value: origWin, configurable: true });
  });
});
