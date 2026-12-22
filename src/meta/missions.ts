// 観測ミッション・実績・宇宙観測ノート。
// プレイ中の盤面・イベント・モード結果から 14 件のミッション進捗を単調増加で記録・永続化する。

import type { GameMode } from '../contracts/app';
import type { GameEvent, GameSnapshot, Tier } from '../contracts/game';
import { asObject, readStoredJson, writeStoredJson, type MetaStorage } from './storage';

const STORAGE_KEY = 'gravity-core:missions:v1';

export type MissionCategory = 'chain' | 'special' | 'tier' | 'mode';

export type MissionArtKind =
  | 'chain3'
  | 'chain5'
  | 'corePulse'
  | 'blackHole'
  | 'comet'
  | 'pulsar'
  | 'tier6'
  | 'tier8'
  | 'supernova'
  | 'sprintClear'
  | 'sprintScore'
  | 'dailyClear'
  | 'dailyStreak'
  | 'launches100';

export type MissionEntry = Readonly<{
  id: string;
  code: string;
  title: string;
  condition: string;
  category: MissionCategory;
  accentTier: Tier;
  artKind: MissionArtKind;
  noteTitle: string;
  noteBody: string;
  target: number;
}>;

export type MissionProgress = Readonly<{
  completed: boolean;
  current: number;
  target: number;
  unlockedAtMs: number | null;
}>;

export type MissionItemView = MissionEntry & MissionProgress;

export type MissionSnapshot = Readonly<{
  entries: readonly MissionItemView[];
  completedCount: number;
  totalCount: number;
}>;

export type MissionFeedContext = Readonly<{
  mode: GameMode;
  snapshot: GameSnapshot;
  events: readonly GameEvent[];
  runEnded?: boolean;
  sprintCompleted?: boolean;
  dailyCompleted?: boolean;
  dailyStreak?: number;
  nowMs?: number;
}>;

export interface MissionStore {
  /** 盤面・イベント・モード結果を流し込み、今回新しく達成したミッションだけを返す */
  feed(ctx: MissionFeedContext): readonly MissionEntry[];
  /** 全ミッションの進捗一覧と達成数を返す */
  list(): MissionSnapshot;
  /** すべての進捗と内部計測状態を初期化する */
  reset(): void;
}

export const MISSIONS: readonly MissionEntry[] = [
  {
    id: 'chain_3',
    code: 'OBS-01',
    title: '三連共鳴',
    condition: '3連鎖を達成',
    category: 'chain',
    accentTier: 5,
    artKind: 'chain3',
    noteTitle: '三重軌道共鳴',
    noteBody: '三つの天体が連続して融合し、重力井戸の奥から澄んだ共鳴波が観測された。',
    target: 3,
  },
  {
    id: 'chain_5',
    code: 'OBS-02',
    title: '五連大共鳴',
    condition: '5連鎖を達成',
    category: 'chain',
    accentTier: 8,
    artKind: 'chain5',
    noteTitle: '五重連鎖の協奏',
    noteBody: '五段階の連鎖合体が星域全体を震わせ、観測計器の針が極限の調和を記録した。',
    target: 5,
  },
  {
    id: 'core_pulse',
    code: 'OBS-03',
    title: '重力崩壊パルス',
    condition: 'コアパルスを発動',
    category: 'special',
    accentTier: 4,
    artKind: 'corePulse',
    noteTitle: '中心核の収縮波',
    noteBody: '蓄えられた重力エネルギーが一挙に解放され、同階級の天体群が核へと引き寄せられた。',
    target: 1,
  },
  {
    id: 'bh_swallow_5',
    code: 'OBS-04',
    title: '事象の地平線',
    condition: '1回のブラックホールで5体吸収',
    category: 'special',
    accentTier: 7,
    artKind: 'blackHole',
    noteTitle: '特異点の飽食',
    noteBody: '単一の特異点が五つの天体を立て続けに呑み込み、周囲の空間が大きく浄化された。',
    target: 5,
  },
  {
    id: 'comet_merge',
    code: 'OBS-05',
    title: '虹の導き',
    condition: '虹の彗星で合体を起こす',
    category: 'special',
    accentTier: 3,
    artKind: 'comet',
    noteTitle: '異階級融合の閃光',
    noteBody: '七色の尾を引く彗星が階級の壁を越え、接触した天体を一段上の姿へと導いた。',
    target: 1,
  },
  {
    id: 'pulsar_pulse',
    code: 'OBS-06',
    title: '脈動の鎮静',
    condition: 'パルサーの脈動を発動',
    category: 'special',
    accentTier: 6,
    artKind: 'pulsar',
    noteTitle: '中性子星の調律',
    noteBody: '規則正しいパルサーの脈動が星域の過熱を鎮め、散らばった天体群を静かに整列させた。',
    target: 1,
  },
  {
    id: 'tier_6',
    code: 'OBS-07',
    title: '青白巨星観測',
    condition: 'Tier 6 の天体に到達',
    category: 'tier',
    accentTier: 6,
    artKind: 'tier6',
    noteTitle: '青白巨星の誕生',
    noteBody: '高密度の融合を経て青白く輝く巨星が形成され、星域の重力バランスが一変した。',
    target: 6,
  },
  {
    id: 'tier_8',
    code: 'OBS-08',
    title: '極星到達',
    condition: 'Tier 8 の天体に到達',
    category: 'tier',
    accentTier: 8,
    artKind: 'tier8',
    noteTitle: '極星の光輪',
    noteBody: '最上位の質量に達した極星が眩い光輪をまとい、観測所の全センサーが臨界を告げた。',
    target: 8,
  },
  {
    id: 'supernova',
    code: 'OBS-09',
    title: '超新星爆発',
    condition: '超新星反応を起こす',
    category: 'tier',
    accentTier: 8,
    artKind: 'supernova',
    noteTitle: '双極星の終焉',
    noteBody: '二つの極星が衝突してまばゆい超新星反応を起こし、星域に新たな静寂と余白をもたらした。',
    target: 1,
  },
  {
    id: 'sprint_clear',
    code: 'OBS-10',
    title: '90秒観測完走',
    condition: 'SPRINT 90s を完走',
    category: 'mode',
    accentTier: 4,
    artKind: 'sprintClear',
    noteTitle: '定時観測の完遂',
    noteBody: '九十秒間の連続観測を過熱崩壊なく乗り切り、安定した軌道制御が証明された。',
    target: 1,
  },
  {
    id: 'sprint_15k',
    code: 'OBS-11',
    title: '高速観測記録',
    condition: 'SPRINT 90s で 15,000 点到達',
    category: 'mode',
    accentTier: 5,
    artKind: 'sprintScore',
    noteTitle: '高密度記録更新',
    noteBody: '限られた九十秒の中で連鎖を重ね、観測所の高速記録基準を一万五千点超で突破した。',
    target: 15000,
  },
  {
    id: 'daily_clear',
    code: 'OBS-12',
    title: '日替わり観測完了',
    condition: 'DAILY モードを1回完走',
    category: 'mode',
    accentTier: 2,
    artKind: 'dailyClear',
    noteTitle: '日次星図の提出',
    noteBody: 'その日限りの星域シードに対する観測を完了し、定例ログへ正式な記録が刻まれた。',
    target: 1,
  },
  {
    id: 'daily_streak_3',
    code: 'OBS-13',
    title: '連続観測 3日',
    condition: 'DAILY を 3 日連続で記録',
    category: 'mode',
    accentTier: 3,
    artKind: 'dailyStreak',
    noteTitle: '三日連続の定点観測',
    noteBody: '三日続けて同じ空を見上げ続け、日々の微小な重力変化を辿る連続記録が確立された。',
    target: 3,
  },
  {
    id: 'launches_100',
    code: 'OBS-14',
    title: '百投の軌跡',
    condition: '1プレイで100回射出',
    category: 'mode',
    accentTier: 1,
    artKind: 'launches100',
    noteTitle: '百条の放物線',
    noteBody: '一度の観測で百回もの天体射出を重ね、中心核の周囲に緻密な軌跡の層が描かれた。',
    target: 100,
  },
];

type StoredProgress = {
  completed: boolean;
  current: number;
  unlockedAtMs: number | null;
};

type SaveDataV1 = {
  version: 1;
  missions: Record<string, StoredProgress>;
};

function clampInt(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(max, Math.floor(value));
}

function emptyProgress(): Map<string, StoredProgress> {
  const map = new Map<string, StoredProgress>();
  for (const entry of MISSIONS) {
    map.set(entry.id, { completed: false, current: 0, unlockedAtMs: null });
  }
  return map;
}

/** 破損・旧版・型崩れに耐えるセーブ復元。常に全ミッション分の有効な状態を返す。 */
function restoreSave(raw: unknown): Map<string, StoredProgress> {
  const map = emptyProgress();
  const root = asObject(raw);
  if (root.version !== 1) return map;

  const savedMissions = asObject(root.missions);
  for (const entry of MISSIONS) {
    const item = asObject(savedMissions[entry.id]);
    const rawCurrent = typeof item.current === 'number' ? item.current : 0;
    let current = clampInt(rawCurrent, entry.target);
    const completed = item.completed === true || current >= entry.target;
    if (completed) {
      current = entry.target;
    }
    const unlockedAtMs =
      completed && typeof item.unlockedAtMs === 'number' && Number.isFinite(item.unlockedAtMs)
        ? item.unlockedAtMs
        : null;

    map.set(entry.id, { completed, current, unlockedAtMs });
  }
  return map;
}

function serializeSave(progress: ReadonlyMap<string, StoredProgress>): SaveDataV1 {
  const missions: Record<string, StoredProgress> = {};
  for (const entry of MISSIONS) {
    const state = progress.get(entry.id);
    if (state) {
      missions[entry.id] = {
        completed: state.completed,
        current: state.current,
        unlockedAtMs: state.unlockedAtMs,
      };
    }
  }
  return { version: 1, missions };
}

/** 観測ミッションストアを作成する。storage が null の場合はメモリ上のみで動作する。 */
export function createMissionStore(storage: MetaStorage | null = null): MissionStore {
  let readable = true;
  const guardedStorage: MetaStorage | null = storage
    ? {
        getItem(key) {
          try {
            return storage.getItem(key);
          } catch {
            readable = false;
            return null;
          }
        },
        setItem(key, value) {
          // 読み込みに失敗した既存記録を空状態で上書きしない
          if (readable) storage.setItem(key, value);
        },
      }
    : null;

  let progress = restoreSave(readStoredJson(guardedStorage, STORAGE_KEY));

  // ブラックホール 1 回の開放ごとの吸収数を追跡するためのラン状態
  let lastTick: number | null = null;
  let lastSeed: number | null = null;
  let currentBhSwallows = 0;

  const persist = (): void => {
    writeStoredJson(guardedStorage, STORAGE_KEY, serializeSave(progress));
  };

  return {
    feed(ctx) {
      const { snapshot, events, mode } = ctx;

      // 新しいランの開始を検知したらブラックホール吸収カウンタをリセット
      if (
        (lastTick !== null && snapshot.tick < lastTick) ||
        (lastSeed !== null && snapshot.seed !== lastSeed)
      ) {
        currentBhSwallows = 0;
      }
      lastTick = snapshot.tick;
      lastSeed = snapshot.seed;

      let maxChain = Number.isFinite(snapshot.stats.maxChain) ? snapshot.stats.maxChain : 0;
      let maxTier: number = snapshot.bestTierThisRun;
      for (const body of snapshot.bodies) {
        if (body.tier > maxTier) maxTier = body.tier;
      }

      let corePulseActivated = (snapshot.corePulse?.activeLeftSeconds ?? 0) > 0;
      let cometMerged = false;
      let pulsarPulsed = false;
      let supernovaCount = Number.isFinite(snapshot.stats.supernovas)
        ? snapshot.stats.supernovas
        : 0;
      let peakBhSwallows = 0;

      for (const ev of events) {
        if (typeof ev.chain === 'number' && Number.isFinite(ev.chain) && ev.chain > maxChain) {
          maxChain = ev.chain;
        }
        if (typeof ev.resultTier === 'number' && ev.resultTier > maxTier) {
          maxTier = ev.resultTier;
        }
        if (ev.kind === 'corePulse' && ev.corePulsePhase === 'activate') {
          corePulseActivated = true;
        }
        if ((ev.kind === 'merge' || ev.kind === 'supernova') && ev.special === 'comet') {
          cometMerged = true;
        }
        if (ev.kind === 'special' && ev.special === 'pulsar' && ev.specialPhase === 'pulse') {
          pulsarPulsed = true;
        }
        if (ev.kind === 'supernova' && supernovaCount < 1) {
          supernovaCount = 1;
        }
        if (ev.kind === 'special' && ev.special === 'blackHole') {
          if (ev.specialPhase === 'open') {
            currentBhSwallows = 0;
          } else if (ev.specialPhase === 'swallow') {
            currentBhSwallows += 1;
            if (currentBhSwallows > peakBhSwallows) {
              peakBhSwallows = currentBhSwallows;
            }
          } else if (ev.specialPhase === 'close') {
            currentBhSwallows = 0;
          }
        }
      }

      const observed: Record<string, number> = {
        chain_3: maxChain,
        chain_5: maxChain,
        core_pulse: corePulseActivated ? 1 : 0,
        bh_swallow_5: peakBhSwallows,
        comet_merge: cometMerged ? 1 : 0,
        pulsar_pulse: pulsarPulsed ? 1 : 0,
        tier_6: maxTier,
        tier_8: maxTier,
        supernova: supernovaCount,
        sprint_clear: mode === 'sprint' && ctx.sprintCompleted === true ? 1 : 0,
        sprint_15k: mode === 'sprint' ? snapshot.score : 0,
        daily_clear:
          mode === 'daily' &&
          (ctx.dailyCompleted === true || (ctx.runEnded === true && ctx.dailyCompleted !== false))
            ? 1
            : 0,
        daily_streak_3: typeof ctx.dailyStreak === 'number' ? ctx.dailyStreak : 0,
        launches_100: snapshot.stats.launches,
      };

      const nowMs =
        typeof ctx.nowMs === 'number' && Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now();
      const newlyCompleted: MissionEntry[] = [];
      let changed = false;

      for (const entry of MISSIONS) {
        const prev = progress.get(entry.id) ?? { completed: false, current: 0, unlockedAtMs: null };
        if (prev.completed) continue;

        const nextCurrent = Math.max(prev.current, clampInt(observed[entry.id] ?? 0, entry.target));
        const reached = nextCurrent >= entry.target;

        if (nextCurrent !== prev.current || reached) {
          changed = true;
          progress.set(entry.id, {
            completed: reached,
            current: reached ? entry.target : nextCurrent,
            unlockedAtMs: reached ? nowMs : null,
          });
          if (reached) {
            newlyCompleted.push(entry);
          }
        }
      }

      if (changed) {
        persist();
      }

      return newlyCompleted;
    },

    list() {
      let completedCount = 0;
      const entries: MissionItemView[] = MISSIONS.map(entry => {
        const state = progress.get(entry.id) ?? { completed: false, current: 0, unlockedAtMs: null };
        if (state.completed) completedCount += 1;
        return {
          ...entry,
          completed: state.completed,
          current: state.current,
          target: entry.target,
          unlockedAtMs: state.unlockedAtMs,
        };
      });
      return {
        entries,
        completedCount,
        totalCount: MISSIONS.length,
      };
    },

    reset() {
      progress = emptyProgress();
      lastTick = null;
      lastSeed = null;
      currentBhSwallows = 0;
      persist();
    },
  };
}
