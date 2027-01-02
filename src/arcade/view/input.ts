// マルチタッチ対応の盤面操作・キーボード操作・振動フィードバック。
// ・押している向きへ撃ち続け（aim）、押すたびに tap も送る（ブラックホール連打に効く）。
// ・2 本目の指で大技ボタン（Slam）や盤面を押しても、1 本目の照準・連射が絶対に途切れない。
// ・ページスクロール・ピンチ拡大・ダブルタップ拡大を完全に封じる。
import type { ArcadeInput, ArcadePhase } from '../types';
import { AIM_MIN_RADIUS, BOARD_SIZE, HALF_BOARD } from './palette';

export type InputControllerDeps = Readonly<{
  /** 盤面の四角（向きの計算に使う） */
  boardCanvas: HTMLElement;
  /** 押せる広さ。盤面の外（画面の端）を押しても、その向きへ撃てる。省くと盤面だけ */
  surface?: HTMLElement;
  /** 押していない時のマウスの向き（見た目だけに使う） */
  onHover?: (angle: number | null) => void;
  slamButton: HTMLButtonElement;
  getPhase: () => ArcadePhase | 'title';
  canPickCards: () => boolean;
  getOfferCount: () => number;
  sendInput: (input: ArcadeInput) => void;
  onStartOrRetry: () => void;
}>;

export type InputController = Readonly<{
  resetAim: () => void;
  dispose: () => void;
}>;

export function clientToBoardLogical(
  canvas: HTMLElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  const nx = (clientX - rect.left) / rect.width;
  const ny = (clientY - rect.top) / rect.height;
  return {
    x: nx * BOARD_SIZE - HALF_BOARD,
    y: ny * BOARD_SIZE - HALF_BOARD,
  };
}

export function createArcadeInput(deps: InputControllerDeps): InputController {
  const { boardCanvas, slamButton } = deps;
  const surface = deps.surface ?? boardCanvas;
  let aimPointerId: number | null = null;
  let lastAngle: number | null = null;

  function computeAngle(clientX: number, clientY: number): number | null {
    const p = clientToBoardLogical(boardCanvas, clientX, clientY);
    if (Math.hypot(p.x, p.y) < AIM_MIN_RADIUS) return lastAngle;
    return Math.atan2(p.y, p.x);
  }

  function releaseAim(): void {
    if (aimPointerId !== null) {
      const id = aimPointerId;
      aimPointerId = null;
      try {
        if (surface.hasPointerCapture?.(id)) surface.releasePointerCapture(id);
      } catch {
        // 未対応環境は無視
      }
    }
    if (lastAngle !== null) {
      lastAngle = null;
      deps.sendInput({ kind: 'aim', angle: null });
    }
  }

  function onBoardPointerDown(e: PointerEvent): void {
    if (deps.getPhase() !== 'playing') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();

    // すでに 1 本目の指で照準・連射中なら、2 本目以降のタップは連打（tap）だけ送って照準を壊さない！
    if (aimPointerId !== null && aimPointerId !== e.pointerId) {
      deps.sendInput({ kind: 'tap' });
      return;
    }

    const p = clientToBoardLogical(boardCanvas, e.clientX, e.clientY);
    const angle = Math.hypot(p.x, p.y) >= AIM_MIN_RADIUS ? Math.atan2(p.y, p.x) : -Math.PI / 2;
    aimPointerId = e.pointerId;
    lastAngle = angle;
    try {
      surface.setPointerCapture?.(e.pointerId);
    } catch {
      // 合成イベント等で失敗しても継続
    }
    deps.sendInput({ kind: 'aim', angle });
    deps.sendInput({ kind: 'tap' });
  }

  function onBoardPointerMove(e: PointerEvent): void {
    if (aimPointerId === null && e.pointerType === 'mouse' && deps.onHover) {
      const p = clientToBoardLogical(boardCanvas, e.clientX, e.clientY);
      deps.onHover(Math.hypot(p.x, p.y) < AIM_MIN_RADIUS ? null : Math.atan2(p.y, p.x));
    }
    if (aimPointerId === null || e.pointerId !== aimPointerId) return;
    if (deps.getPhase() !== 'playing') {
      releaseAim();
      return;
    }
    const angle = computeAngle(e.clientX, e.clientY);
    if (angle !== null) {
      lastAngle = angle;
      deps.sendInput({ kind: 'aim', angle });
    }
  }

  function onBoardPointerEnd(e: PointerEvent): void {
    if (aimPointerId === null || e.pointerId !== aimPointerId) return;
    releaseAim();
  }

  // 大技ボタン: 2 本目の指で押しても盤面の aimPointerId に一切触れない！
  function onSlamPointerDown(e: PointerEvent): void {
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
    if (deps.getPhase() !== 'playing') return;
    deps.sendInput({ kind: 'slam' });
  }

  function onSlamClick(e: MouseEvent): void {
    // キーボード操作（Enter/Space によるボタン発火）対応。ポインター由来の二重発火は detail > 0 で弾く
    if (e.detail > 0) return;
    if (deps.getPhase() !== 'playing') return;
    deps.sendInput({ kind: 'slam' });
  }

  function onKeyDown(e: KeyboardEvent): void {
    const phase = deps.getPhase();
    if (phase === 'choosing') {
      if (!deps.canPickCards()) return;
      const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : e.key === '4' ? 3 : -1;
      if (idx >= 0 && idx < deps.getOfferCount()) {
        e.preventDefault();
        deps.sendInput({ kind: 'pick', index: idx });
      }
      return;
    }
    if (phase === 'playing') {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) deps.sendInput({ kind: 'slam' });
      }
      return;
    }
    if (phase === 'title' || phase === 'over') {
      if (e.key === 'Enter') {
        e.preventDefault();
        deps.onStartOrRetry();
      }
    }
  }

  function onTouchPrevent(e: TouchEvent): void {
    if (e.cancelable) e.preventDefault();
  }

  function onContextMenu(e: MouseEvent): void {
    e.preventDefault();
  }

  function onBlur(): void {
    releaseAim();
  }

  surface.addEventListener('pointerdown', onBoardPointerDown);
  surface.addEventListener('pointermove', onBoardPointerMove);
  surface.addEventListener('pointerup', onBoardPointerEnd);
  surface.addEventListener('pointercancel', onBoardPointerEnd);
  surface.addEventListener('lostpointercapture', onBoardPointerEnd);
  surface.addEventListener('touchmove', onTouchPrevent, { passive: false });
  surface.addEventListener('contextmenu', onContextMenu);

  slamButton.addEventListener('pointerdown', onSlamPointerDown);
  slamButton.addEventListener('click', onSlamClick);
  slamButton.addEventListener('touchmove', onTouchPrevent, { passive: false });

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('blur', onBlur);

  return {
    resetAim: releaseAim,
    dispose() {
      releaseAim();
      surface.removeEventListener('pointerdown', onBoardPointerDown);
      surface.removeEventListener('pointermove', onBoardPointerMove);
      surface.removeEventListener('pointerup', onBoardPointerEnd);
      surface.removeEventListener('pointercancel', onBoardPointerEnd);
      surface.removeEventListener('lostpointercapture', onBoardPointerEnd);
      surface.removeEventListener('touchmove', onTouchPrevent);
      surface.removeEventListener('contextmenu', onContextMenu);

      slamButton.removeEventListener('pointerdown', onSlamPointerDown);
      slamButton.removeEventListener('click', onSlamClick);
      slamButton.removeEventListener('touchmove', onTouchPrevent);

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    },
  };
}

/** 対応端末のみで短く振動させる（減らす設定時は抑止） */
export function triggerHaptic(pattern: number | readonly number[], reducedMotion: boolean): void {
  if (reducedMotion) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(Array.isArray(pattern) ? [...pattern] : (pattern as number));
  } catch {
    // ブラウザ制約時は無視
  }
}
