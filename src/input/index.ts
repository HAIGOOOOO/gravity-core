// 盤面のポインター・タッチ入力。
// 指で狙って撃てる・2本目の指で壊れない・盤面操作中にページが動かないようにする。

import type { AimView, PointerInput, PointerInputDeps } from '../contracts/app';
import { AIM_MIN_RADIUS } from '../game/constants';
import { clientToLogical } from '../shared/coords';
import { aimVelocity } from '../shared/launch';

export function createPointerInput(canvas: HTMLCanvasElement, deps: PointerInputDeps): PointerInput {
  let enabled = false;
  let active: { id: number; startX: number; startY: number; angle: number } | null = null;

  function build(clientX: number, clientY: number): AimView {
    const a = active!;
    const dx = clientX - a.startX;
    const dy = clientY - a.startY;
    const v = aimVelocity(a.angle, dx, dy);
    const prediction = deps.predict({ originAngleRadians: a.angle, vx: v.vx, vy: v.vy });
    return {
      originAngleRadians: a.angle,
      tier: deps.getSnapshot().nextQueue[0],
      dragPx: Math.hypot(dx, dy),
      vx: v.vx,
      vy: v.vy,
      speed: v.speed,
      straight: v.straight,
      prediction,
      invalid: prediction.rejectReason === 'overlap' || prediction.rejectReason === 'speed',
    };
  }

  function stop(): void {
    const prev = active;
    active = null;
    if (prev !== null) {
      try {
        if (canvas.hasPointerCapture?.(prev.id)) canvas.releasePointerCapture(prev.id);
      } catch {
        // 既に解除済み・未対応環境では無視する
      }
    }
    deps.onAim(null);
  }

  function onDown(e: PointerEvent): void {
    if (!enabled || active) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = clientToLogical(canvas, e.clientX, e.clientY);
    if (Math.hypot(p.x, p.y) < AIM_MIN_RADIUS) return;
    active = { id: e.pointerId, startX: e.clientX, startY: e.clientY, angle: Math.atan2(p.y, p.x) };
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // 合成イベント等でキャプチャできない場合も照準自体は続ける
    }
    deps.onAim(build(e.clientX, e.clientY));
  }

  function onMove(e: PointerEvent): void {
    if (!active || e.pointerId !== active.id) return;
    deps.onAim(build(e.clientX, e.clientY));
  }

  function onUp(e: PointerEvent): void {
    if (!active || e.pointerId !== active.id) return;
    const aim = build(e.clientX, e.clientY);
    stop();
    if (!aim.invalid) deps.onLaunch({ originAngleRadians: aim.originAngleRadians, vx: aim.vx, vy: aim.vy });
  }

  function onCancel(e?: PointerEvent): void {
    if (!active) return;
    if (e && e.pointerId !== active.id) return;
    stop();
  }

  function onTouchMove(e: TouchEvent): void {
    if (enabled && e.cancelable) e.preventDefault();
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('lostpointercapture', onCancel);
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });

  return {
    setEnabled(on) {
      enabled = on;
      if (!on && active) stop();
    },
    cancel() {
      if (active) stop();
    },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('lostpointercapture', onCancel);
      canvas.removeEventListener('touchmove', onTouchMove);
    },
  };
}
