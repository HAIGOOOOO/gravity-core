// 日替わり用の拡張 UI データ型（src/contracts/app.ts を変更せずに UI と進行役の間で受け渡す）。

import type { HudMeta } from '../contracts/app';
import type { DailyMode } from '../meta/daily';
import type { DailyStatus } from '../meta/daily-ledger';
import type { DailyComparisonRow } from '../meta/daily-replay';

export type AppHudMeta = HudMeta & Readonly<{
  dailyRunMode?: DailyMode;
}>;

export type DailyTitlePanelState = Readonly<{
  dateKey: string;
  status: DailyStatus;
  statusMessage: string;
  notice: string;
  officialStarted: boolean;
  officialDone: boolean;
  todayScore: number | null;
  streak: number;
  starting: boolean;
  comparison: readonly DailyComparisonRow[];
}>;

export type DailyResultBanner = Readonly<{
  runMode: DailyMode;
  dateKey: string;
  tone: 'saving' | 'ok' | 'warn' | 'error' | 'practice';
  message: string;
}>;

export type OverlayExtras = Readonly<{
  getDailyTitle?: () => DailyTitlePanelState;
  getDailyResult?: () => DailyResultBanner | null;
  isDailyUncertain?: () => boolean;
  getPausedNotice?: () => string;
  onStartDailyPractice?: () => void;
  onReverifyDaily?: () => void;
}>;
