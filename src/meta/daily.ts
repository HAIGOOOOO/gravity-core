// 日替わり勝負。日本時間（JST = UTC+9、夏時間なし）の日付から、その日のシードを作る。
// 見るのは呼び出し側が渡した時刻だけなので、端末のタイムゾーンに依存しない。端末の時計そのものの変更は防げない。
// ずるの余地（端末の時計そのものをずらす等）は docs/notes/B/swe-meta.md に記録してある。

import type { MetaStorage } from './storage';
import { dailyLedger, validId, type DailyAccess, type DailyStatus } from './daily-ledger';

/** 日本時間（UTC+9、夏時間なし）のオフセット。時刻で判定する meta の各部品で共有する */
export const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export type DailyMode = 'official' | 'practice';

/** 1 回のプレイに結びついた日替わり情報。開始時に決まり、日付をまたいでも変わらない */
export type DailyRun = Readonly<{
  mode: DailyMode;
  /** 'YYYY-MM-DD'（JST） */
  dateKey: string;
  seed: number;
  reservationId?: string;
  recordId?: string;
}>;

export type DailyInfo = Readonly<{
  dateKey: string;
  /** 今日の本番のシード */
  seed: number;
  /** 今日の本番を済ませたか */
  officialDone: boolean;
  officialStarted: boolean;
  /** 今日の本番の記録。済ませていなければ null */
  official: DailyRecord | null;
  /** 次の日替わり（日本時間の 0 時）までの残り ms */
  msUntilReset: number;
  /** 本番を連続して済ませた日数。今日まだでも、昨日まで続いていればその数 */
  streak: number;
}>;

export type DailyRecord = Readonly<{
  dateKey: string;
  score: number;
  /** 記録した実時刻（ms） */
  playedAtMs: number;
  recordId?: string;
}>;

/** 本番ランの結果。時刻は呼び出し側が渡す */
export type DailyResult = Readonly<{
  score: number;
  endedAtMs: number;
  recordId?: string;
}>;

export type ReservationState = 'owned' | 'lost' | 'completed' | 'otherCompleted' | 'unknown';

export interface DailyChallenge {
  /** reserve した本番と保存先を照合する。完了を確定する時は finish でも再確認する。 */
  inspectReservation(run: DailyRun): Promise<ReservationState>;
  /** その時刻での今日の情報 */
  info(nowMs: number): DailyInfo;
  /** その時刻で本番を始める。今日済ませていれば null */
  beginOfficial(nowMs: number, recordId?: string): DailyRun | null;
  reserve(nowMs: number, recordId: string): Promise<DailyRun | null>;
  finish(run: DailyRun, result: DailyResult): Promise<boolean>;
  refresh(): void;
  status(): DailyStatus;
  /**
   * 練習を始める。呼ぶたびに次の盤面になる。
   * 本番と同じ盤面で練習すると先読みできてしまうので、シードは別系列にする。
   */
  beginPractice(nowMs: number): DailyRun;
  /** 本番が残っていれば本番、なければ練習を返す */
  begin(nowMs: number): DailyRun;
  /** 本番ランの結果を記録する。日付をまたいでも、ラン開始時の日付に記録される。2 度記録しない */
  completeOfficial(run: DailyRun, result: DailyResult): boolean;
  /** その日付の本番の記録（履歴の 1 日を見る用）。記録が無ければ null */
  recordAt(dateKey: string): DailyRecord | null;
  /** 本番の履歴（新しい日付順） */
  history(): readonly DailyRecord[];
}

/**
 * 渡された時刻（UTC ms）を日本時間の日付キー 'YYYY-MM-DD' にする。
 * 年は 4 桁にゼロ詰めする。Date が表せない時刻・西暦 0 未満・1 万年以降は
 * キーの形に収まらないので既定の日付へ落とす（出力は必ず dayNumberOf を通る形）。
 */
export function jstDateKey(nowMs: number): string {
  const ms = Number.isFinite(nowMs) ? nowMs : 0;
  const d = new Date(ms + JST_OFFSET_MS);
  const year = d.getUTCFullYear(); // Invalid Date では NaN
  if (!Number.isFinite(year) || year < 0 || year > 9999) return '1970-01-01';
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${String(year).padStart(4, '0')}-${month}-${day}`;
}

/**
 * 日付キーを 1970-01-01 からの日数へ。形・日付の違う文字列には null。
 * Date.UTC は 13 月や 2/30 を翌月へ丸めるので、往復させて実在の日だけ通す
 * （丸めたまま通すと、違う日付キーが同じ日数＝同じシードへ化けてしまう）。
 * さらに Date.UTC は年 0〜99 を 1900 年代と解釈するので、うるう年の 2000 年で
 * いったん日付を作ってから目的の年へ移し、西暦 3 桁以下の年も正しく検証する。
 */
export function dayNumberOf(dateKey: string): number | null {
  const m = DATE_KEY_PATTERN.exec(dateKey);
  if (!m) return null;
  const y = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(2000, month - 1, day));
  d.setUTCFullYear(y);
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return Math.floor(d.getTime() / DAY_MS);
}

/**
 * 整数を 32bit へ散らす。奇数の掛け算と XOR シフトはどちらも逆写像を持つので、
 * この関数全体が全単射になる＝違う日付は必ず違うシードになる。
 */
function mix32(n: number): number {
  let h = Math.imul(n + 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * 次の日替わり（日本時間の 0 時）までの残り ms。「あと ○ 時間 △ 分」の表示に使う。
 * ちょうど 0 時では丸 1 日ぶんを返す。Date が表せない時刻では日付キーが既定値へ
 * 落ちるので、結果が負になることだけは clamp で防ぐ。
 */
export function msUntilNextJstDay(nowMs: number): number {
  const ms = Number.isFinite(nowMs) ? nowMs : 0;
  const day = dayNumberOf(jstDateKey(ms)) ?? 0;
  const nextMidnight = (day + 1) * DAY_MS - JST_OFFSET_MS;
  return Math.max(0, nextMidnight - ms);
}

/** 本番のシード。同じ日付ならどの端末でも同じ。 */
export function dailySeed(dateKey: string): number {
  return mix32(dayNumberOf(dateKey) ?? 0);
}

/** 練習のシード。本番とは別の系列にし、呼ぶたび進む attempt で盤面を変える。 */
export function practiceSeed(dateKey: string, attempt: number): number {
  const n = dayNumberOf(dateKey) ?? 0;
  return mix32(Math.imul(n, 4_000_003) + Math.imul((attempt | 0) + 1, 7919) + 1);
}

function streakOf(doneDays: ReadonlySet<number>, todayNum: number): number {
  let cursor = doneDays.has(todayNum) ? todayNum : todayNum - 1;
  let streak = 0;
  while (doneDays.has(cursor)) {
    streak++;
    cursor--;
  }
  return streak;
}

export function createDailyChallenge(storage: MetaStorage | null = null, options: DailyAccess = {}): DailyChallenge {
  const ledger = dailyLedger(storage, options, dayNumberOf);
  let practiceCount = 0;
  let cache: { source: object; days: Set<number> } | undefined;

  function reserve(now: number, recordId?: string, strict = false): DailyRun | null {
    if (!Number.isSafeInteger(now) || (recordId !== undefined && !validId(recordId))) return null;
    const dateKey = jstDateKey(now);
    if (dayNumberOf(dateKey) !== Math.floor((now + JST_OFFSET_MS) / DAY_MS)) return null;
    ledger.refresh();
    if (strict && ledger.status() !== 'ready') return null;
    const data = ledger.value();
    if (data.official[dateKey] || data.started[dateKey]) return null;
    if (Object.keys(data.started).filter(day => day > dateKey).length >= 1100) return null;
    if (recordId && [...Object.values(data.started), ...Object.values(data.official)]
      .some(item => item.recordId === recordId)) return null;
    const reservationId = ledger.token();
    if (!reservationId) return null;
    const entry = { reservationId, startedAtMs: now, recordId };
    const next = { ...data, started: { ...data.started, [dateKey]: entry } };
    if (!ledger.commit(next, strict)) return null;
    return { mode: 'official', dateKey, seed: dailySeed(dateKey), reservationId, recordId };
  }

  function complete(run: DailyRun, result: DailyResult, strict = false): boolean {
    if (!run || run.mode !== 'official' || dayNumberOf(run.dateKey) === null
      || run.seed !== dailySeed(run.dateKey) || !validId(run.reservationId)) return false;
    ledger.refresh();
    if (strict && ledger.status() !== 'ready') return false;
    const data = ledger.value(), entry = data.started[run.dateKey];
    if (!entry || entry.reservationId !== run.reservationId || entry.recordId !== run.recordId
      || data.official[run.dateKey] || (result.recordId !== undefined && result.recordId !== entry.recordId)) return false;
    if ((strict || entry.recordId) && (!entry.recordId || result.recordId !== entry.recordId
      || !Number.isSafeInteger(result.endedAtMs) || !Number.isSafeInteger(result.score) || result.score < 0)) return false;
    if (Number.isFinite(result.endedAtMs) && result.endedAtMs < entry.startedAtMs) return false;
    if (Object.keys(data.official).filter(day => day > run.dateKey).length >= 1100) return false;
    const record = {
      score: Math.max(0, Math.floor(Number.isFinite(result.score) ? result.score : 0)),
      playedAtMs: Number.isFinite(result.endedAtMs) ? result.endedAtMs : 0,
      ...(entry.recordId ? { recordId: entry.recordId } : {}),
    };
    const started = { ...data.started };
    delete started[run.dateKey];
    return ledger.commit({ ...data, started, official: { ...data.official, [run.dateKey]: record } }, strict);
  }

  const api: DailyChallenge = {
    status: ledger.status,
    refresh: ledger.refresh,
    info(nowMs) {
      const dateKey = jstDateKey(nowMs), data = ledger.value();
      if (cache?.source !== data.official) {
        cache = { source: data.official, days: new Set(Object.keys(data.official).map(key => dayNumberOf(key)!)) };
      }
      return {
        dateKey, seed: dailySeed(dateKey),
        officialStarted: !!(data.started[dateKey] || data.official[dateKey]),
        officialDone: !!data.official[dateKey],
        official: api.recordAt(dateKey),
        msUntilReset: msUntilNextJstDay(nowMs),
        streak: streakOf(cache.days, dayNumberOf(dateKey) ?? 0),
      };
    },
    beginOfficial: (now, id) => reserve(now, id),
    beginPractice(nowMs) {
      const dateKey = jstDateKey(nowMs);
      return { mode: 'practice', dateKey, seed: practiceSeed(dateKey, practiceCount++) };
    },
    begin: now => reserve(now, undefined, true) ?? api.beginPractice(now),
    completeOfficial: (run, result) => complete(run, result),
    reserve: (now, id) => ledger.exclusive(() => validId(id) ? reserve(now, id, true) : null, null),
    inspectReservation(run) {
      const { mode, dateKey, seed, reservationId, recordId } = run;
      return ledger.exclusive<ReservationState>(() => {
        if (mode !== 'official' || dayNumberOf(dateKey) === null || seed !== dailySeed(dateKey)
          || !validId(reservationId) || !validId(recordId)) return 'lost';
        ledger.refresh();
        if (ledger.status() !== 'ready') return 'unknown';
        const { official, started } = ledger.value();
        // 完了後は予約番号が残らない。同じ記録の完了と別の記録の完了を区別する。
        const done = official[dateKey];
        if (done) return done.recordId === recordId ? 'completed' : 'otherCompleted';
        const entry = started[dateKey];
        return entry?.reservationId === reservationId && entry.recordId === recordId ? 'owned' : 'lost';
      }, 'unknown');
    },
    finish(run, result) {
      const copy = { ...run }, end = { ...result };
      return ledger.exclusive(() => complete(copy, end, true), false);
    },
    recordAt(dateKey) {
      const { official } = ledger.value();
      return Object.hasOwn(official, dateKey) ? { dateKey, ...official[dateKey] } : null;
    },
    history() {
      return Object.entries(ledger.value().official)
        .map(([dateKey, record]) => ({ dateKey, ...record }))
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    },
  };
  return api;
}
