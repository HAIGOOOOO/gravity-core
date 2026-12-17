import { describe, expect, it } from 'vitest';
import { TICK_HZ } from './constants';
import {
  formatSprintClock,
  GAME_MODES,
  isGameMode,
  isSprintTimeUp,
  MODE_SPECS,
  normalizeGameMode,
  SPRINT_DURATION_SECONDS,
  SPRINT_DURATION_TICKS,
  sprintTimeLeftSeconds,
} from './modes';

describe('game modes', () => {
  it('defines classic, sprint, and daily modes', () => {
    expect(GAME_MODES).toEqual(['classic', 'sprint', 'daily']);
    expect(MODE_SPECS.classic.timeLimitSeconds).toBeNull();
    expect(MODE_SPECS.sprint.timeLimitSeconds).toBe(90);
    expect(MODE_SPECS.daily.timeLimitSeconds).toBeNull();
  });

  it('validates and normalizes game mode values safely', () => {
    expect(isGameMode('classic')).toBe(true);
    expect(isGameMode('sprint')).toBe(true);
    expect(isGameMode('daily')).toBe(true);
    expect(isGameMode('unknown')).toBe(false);
    expect(normalizeGameMode('sprint')).toBe('sprint');
    expect(normalizeGameMode(undefined)).toBe('classic');
    expect(normalizeGameMode('invalid')).toBe('classic');
  });

  it('computes Sprint 90s remaining time and time-up deterministically from tick', () => {
    expect(SPRINT_DURATION_TICKS).toBe(SPRINT_DURATION_SECONDS * TICK_HZ);
    expect(sprintTimeLeftSeconds(0)).toBe(90);
    expect(sprintTimeLeftSeconds(45 * TICK_HZ)).toBe(45);
    expect(sprintTimeLeftSeconds(SPRINT_DURATION_TICKS)).toBe(0);
    expect(sprintTimeLeftSeconds(SPRINT_DURATION_TICKS + 120)).toBe(0);
    expect(isSprintTimeUp(SPRINT_DURATION_TICKS - 1)).toBe(false);
    expect(isSprintTimeUp(SPRINT_DURATION_TICKS)).toBe(true);
  });

  it('formats sprint clock cleanly for both regular and final-10s countdown', () => {
    expect(formatSprintClock(90)).toBe('1:30');
    expect(formatSprintClock(61)).toBe('1:01');
    expect(formatSprintClock(10)).toBe('0:10');
    expect(formatSprintClock(9.4)).toBe('9.4s');
    expect(formatSprintClock(0)).toBe('0.0s');
  });
});
