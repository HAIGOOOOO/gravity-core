import { describe, expect, it, vi } from 'vitest';
import type { AimView, PointerInputDeps } from '../contracts/app';
import type { GameSnapshot, LaunchCommand, Prediction } from '../contracts/game';
import { createPointerInput } from './index';

function createFakeCanvas(throwOnCapture = false) {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const captured = new Set<number>();
  const canvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400, x: 0, y: 0, toJSON: () => ({}) }),
    setPointerCapture(id: number) {
      if (throwOnCapture) throw new Error('capture denied');
      captured.add(id);
    },
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture(id: number) { captured.delete(id); },
    addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      let set = listeners.get(type);
      if (!set) { set = new Set(); listeners.set(type, set); }
      set.add(fn);
    },
    removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      listeners.get(type)?.delete(fn);
    },
    emit(type: string, event: Record<string, unknown>) {
      for (const fn of listeners.get(type) ?? []) {
        if (typeof fn === 'function') fn(event as unknown as Event);
        else fn.handleEvent(event as unknown as Event);
      }
    },
  };
  return canvas;
}

function makeDeps() {
  const aims: (AimView | null)[] = [];
  const launches: LaunchCommand[] = [];
  const deps: PointerInputDeps = {
    getSnapshot: () => ({ nextQueue: [0, 1, 2] } as unknown as GameSnapshot),
    predict: () => ({ points: [], willMerge: false, uncertain: false, rejectReason: null } as unknown as Prediction),
    onAim: (a) => aims.push(a),
    onLaunch: (cmd) => launches.push(cmd),
  };
  return { deps, aims, launches };
}

describe('タッチ・ポインター入力', () => {
  it('指で狙って離すと発射し、2本目の指は無視し、setPointerCapture 例外にも耐える', () => {
    const canvas = createFakeCanvas(true);
    const { deps, aims, launches } = makeDeps();
    const input = createPointerInput(canvas as unknown as HTMLCanvasElement, deps);
    input.setEnabled(true);

    // 盤面上側（論理中心から十分外側）を指 1 でタップ→少し横に引く→指 2 を触る→指 1 を離す
    canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: 200, clientY: 60 });
    canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', button: 0, clientX: 340, clientY: 200 });
    canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 350, clientY: 210 });
    canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 240, clientY: 60 });
    canvas.emit('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 350, clientY: 210 });
    expect(launches).toHaveLength(0);

    canvas.emit('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 240, clientY: 60 });
    expect(launches).toHaveLength(1);
    expect(aims.at(-1)).toBeNull();
    input.dispose();
  });

  it('lostpointercapture で照準が固まらず解除され、touchmove はページスクロールを防ぐ', () => {
    const canvas = createFakeCanvas(false);
    const { deps, aims, launches } = makeDeps();
    const input = createPointerInput(canvas as unknown as HTMLCanvasElement, deps);
    input.setEnabled(true);

    const preventDefault = vi.fn();
    canvas.emit('touchmove', { cancelable: true, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);

    canvas.emit('pointerdown', { pointerId: 7, pointerType: 'touch', button: 0, clientX: 200, clientY: 60 });
    expect(aims.at(-1)).not.toBeNull();

    canvas.emit('lostpointercapture', { pointerId: 7 });
    expect(aims.at(-1)).toBeNull();
    expect(launches).toHaveLength(0);

    // 解除後は次のタッチでまた撃てる
    canvas.emit('pointerdown', { pointerId: 8, pointerType: 'touch', button: 0, clientX: 200, clientY: 60 });
    canvas.emit('pointerup', { pointerId: 8, pointerType: 'touch', clientX: 200, clientY: 60 });
    expect(launches).toHaveLength(1);
    input.dispose();
  });
});
