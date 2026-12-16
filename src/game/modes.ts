// ゲームモード定義（CLASSIC / SPRINT 90s / DAILY）。
// ルール計算・表示・保存で共通に使う定数と純粋関数をここにまとめる。

import type { GameMode } from '../contracts/app';
import { TICK_HZ } from './constants';

export const SPRINT_DURATION_SECONDS = 90;
export const SPRINT_DURATION_TICKS = SPRINT_DURATION_SECONDS * TICK_HZ;
export const SPRINT_TARGET_SCORE = 15_000;

export const GAME_MODES: readonly GameMode[] = ['classic', 'sprint', 'daily'];

export type ModeSpec = Readonly<{
  id: GameMode;
  label: string;
  shortLabel: string;
  tagline: string;
  timeLimitSeconds: number | null;
}>;

export const MODE_SPECS: Readonly<Record<GameMode, ModeSpec>> = {
  classic: {
    id: 'classic',
    label: 'CLASSIC',
    shortLabel: 'CLASSIC',
    tagline: 'エンドレス観測',
    timeLimitSeconds: null,
  },
  sprint: {
    id: 'sprint',
    label: 'SPRINT 90s',
    shortLabel: '90s',
    tagline: '90秒タイムアタック',
    timeLimitSeconds: SPRINT_DURATION_SECONDS,
  },
  daily: {
    id: 'daily',
    label: 'DAILY',
    shortLabel: 'DAILY',
    tagline: '日替わり固定シード',
    timeLimitSeconds: null,
  },
};

export function isGameMode(value: unknown): value is GameMode {
  return value === 'classic' || value === 'sprint' || value === 'daily';
}

export function normalizeGameMode(value: unknown): GameMode {
  return isGameMode(value) ? value : 'classic';
}

/** SPRINT 90s の残り秒数（0 〜 SPRINT_DURATION_SECONDS） */
export function sprintTimeLeftSeconds(tick: number): number {
  const safeTick = Number.isFinite(tick) && tick > 0 ? tick : 0;
  return Math.max(0, (SPRINT_DURATION_TICKS - safeTick) / TICK_HZ);
}

/** SPRINT 90s の制限時間に到達したか */
export function isSprintTimeUp(tick: number): boolean {
  return Number.isFinite(tick) && tick >= SPRINT_DURATION_TICKS;
}

/** 残り秒数を計器風の MM:SS.d 表記にする（10秒未満は小数1桁、それ以上は M:SS） */
export function formatSprintClock(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  if (clamped < 10) return `${clamped.toFixed(1)}s`;
  const total = Math.ceil(clamped);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
