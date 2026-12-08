import type { GameSnapshot } from '../contracts/game';
import { MAX_REPLAY_TICKS, rulesVersion, type IndexedEvent, type ReplayRecord } from '../replay';
import type { SavedRunEntry, RunStoreStatus } from '../storage';
import { CODEX_ENTRIES, type CodexDiscovery } from './codex';
import { codexBodyEventMatches } from './codex-bodies';

export const CODEX_REPLAY_TEXT = {
  open: '初めて出会った場面を開く',
  loading: 'プレイの記録を読み込み中です。',
  noId: 'この発見にはプレイの記録がありません。',
  missing: 'プレイの記録が残っていません。発見は図鑑に残ります。',
  noReplay: 'このプレイの再生記録は残っていません。発見は図鑑に残ります。',
  old: '今のルールと違うため、この場面は再生できません。',
  unreadable: 'プレイの記録を読み込めません。もう一度開いてください。',
  future: 'この保存は新しい版のため、読み込めません。',
} as const;
export type CodexReplayState = Readonly<{ kind: 'ready'; href: string }>
  | Readonly<{ kind: 'notice'; text: string }>;
export type CodexSavedReplay = Readonly<{
  entry: SavedRunEntry | null; replay: ReplayRecord | null; code: string;
}>;
export type CodexReplayRequest = Readonly<{ entryId: string; tick: number; demo: boolean }>;
const bodyEntry = (id: string) => CODEX_ENTRIES.find(entry => entry.id === id && entry.category === 'body');

/** URLへ渡す得点・盤面の照合値も、発見と同じIDの記録から取る。 */
export function codexReplayState(discovery: CodexDiscovery, saved: CodexSavedReplay,
  status: RunStoreStatus, options: { demo?: boolean; replayPath?: string } = {}): CodexReplayState {
  const notice = (text: string): CodexReplayState => ({ kind: 'notice', text });
  if (!discovery.recordId) return notice(CODEX_REPLAY_TEXT.noId);
  if (status === 'unreadable') return notice(CODEX_REPLAY_TEXT.unreadable);
  if (status === 'future') return notice(CODEX_REPLAY_TEXT.future);
  if (!saved.entry || saved.entry.id !== discovery.recordId) return notice(CODEX_REPLAY_TEXT.missing);
  if (!saved.replay) return notice(CODEX_REPLAY_TEXT.noReplay);
  if (saved.replay.rulesVersion !== rulesVersion()) return notice(CODEX_REPLAY_TEXT.old);
  if (!saved.code) return notice(CODEX_REPLAY_TEXT.noReplay);
  const parameters = new URLSearchParams({ code: saved.code, from: 'history', codex: discovery.id,
    foundTick: String(discovery.tick), record: discovery.recordId, score: String(saved.entry.detail.score),
    initial: saved.replay.initialHash, final: saved.replay.finalHash, playedAt: saved.entry.detail.playedAt });
  if (saved.entry.sample) parameters.set('sample', '1');
  if (options.demo) parameters.set('codexDemo', '1');
  return { kind: 'ready', href: `${options.replayPath ?? './dev/replay.html'}#${parameters}` };
}

export function readCodexReplayRequest(hash: string): CodexReplayRequest | null {
  const p = new URLSearchParams(hash.replace(/^#/, '')), entryId = p.get('codex'), raw = p.get('foundTick');
  if (p.get('from') !== 'history' || !entryId || !bodyEntry(entryId) || !raw || !/^\d+$/.test(raw)) return null;
  const tick = Number(raw);
  if (!Number.isSafeInteger(tick) || tick > MAX_REPLAY_TICKS) return null;
  return { entryId, tick, demo: p.get('codexDemo') === '1' };
}

/** 戻り先は本体と見本の2か所だけ。外から渡されたURLには戻らない。 */
export function codexReturnHref(hash: string): string {
  // 壊れた場面の時刻を使わなくても、元の図鑑へは戻れるようにする。
  const parameters = new URLSearchParams(hash.replace(/^#/, ''));
  const path = parameters.get('codexDemo') === '1' ? './codex-replay.html' : '../codex.html';
  const id = parameters.get('codex');
  return id && bodyEntry(id) ? `${path}?entry=${encodeURIComponent(id)}` : path;
}

/** 保存したraw tickと一致する証拠から、天体が画面へ反映されたatを選ぶ。 */
export function codexEncounterTick(request: CodexReplayRequest, events: readonly IndexedEvent[],
  initial: GameSnapshot, endTick: number): number | null {
  const entry = bodyEntry(request.entryId);
  if (!entry?.art || request.tick > endTick) return null;
  if (entry.found({ events: [], snapshot: initial }) === 0) return request.tick === 0 ? 0 : null;
  let firstTick: number | null = null, target: number | null = null;
  for (const { at, event } of events) {
    if (!codexBodyEventMatches(entry.art, event) || !Number.isSafeInteger(event.tick) || event.tick < 0
      || !Number.isSafeInteger(at) || at < 0 || at > endTick) continue;
    if (firstTick === null || event.tick < firstTick) { firstTick = event.tick; target = at; }
    else if (event.tick === firstTick && target !== null && at < target) target = at;
  }
  // 後の同種の出来事へ改変したURLを「初めて」の場面として表示しない。
  return firstTick === request.tick ? target : null;
}
