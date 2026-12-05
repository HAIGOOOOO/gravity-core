export const FLOAT_SECONDS = 1.2;
export const FLOAT_RISE = 24;
export const PARTICLE_DAMPING = 3.8;
export const REDUCED_RING_SECONDS = 0.3;

export function safeDelta(seconds: number): number {
  return Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
}

export function lifeProgress(age: number, lifetime: number): number {
  return lifetime > 0 ? Math.min(1, Math.max(0, age / lifetime)) : 1;
}

export function fade(age: number, lifetime: number): number {
  const remaining = 1 - lifeProgress(age, lifetime);
  return remaining * remaining;
}

export function floatOffset(age: number): number {
  return -FLOAT_RISE * lifeProgress(age, FLOAT_SECONDS);
}

/** 浮き文字はこの割合まで濃いまま見せ、残りで消す（出た直後から薄くなると、連鎖の数字が読めなかった） */
export const TEXT_HOLD = 0.55;
/** 出た瞬間に少し大きく出して戻す（ゲームの得点表示の「ポン」）。この秒数で元の大きさに戻る */
export const TEXT_POP_SECONDS = 0.16;
export const TEXT_POP_SCALE = 1.3;

export function textAlpha(age: number, lifetime: number): number {
  const p = lifeProgress(age, lifetime);
  if (p <= TEXT_HOLD) return 1;
  const rest = (p - TEXT_HOLD) / (1 - TEXT_HOLD);
  return 1 - rest * rest;
}

export function textScale(age: number): number {
  const p = Math.min(1, Math.max(0, age / TEXT_POP_SECONDS));
  return 1 + (TEXT_POP_SCALE - 1) * (1 - p) ** 2;
}

export function ringRadius(start: number, end: number, progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return start + (end - start) * (1 - (1 - p) ** 3);
}

export function dampedVelocity(velocity: number, seconds: number): number {
  return velocity * Math.exp(-PARTICLE_DAMPING * safeDelta(seconds));
}

export function dampedTravel(velocity: number, seconds: number): number {
  // 指数減衰を積分して、フレームの分け方で飛距離が変わらないようにする。
  return (velocity - dampedVelocity(velocity, seconds)) / PARTICLE_DAMPING;
}
