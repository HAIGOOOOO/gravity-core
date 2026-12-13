import type { GameSnapshot } from '../contracts/game';
import { TIER_NAMES } from '../game/constants';
import { SPECIAL_NAMES } from '../ui/strings';
import type { CodexArt, CodexStore } from './codex';

export type UnlockContext = Readonly<{ launches: number; foundIds?: readonly string[] }>;
export type UnlockMeasure = Readonly<{ current: number; target: number }>;
export type UnlockCondition = Readonly<{ kind: 'launches'; target: number }>
  | Readonly<{ kind: 'codex'; id: string }>;
export type UnlockEntry = Readonly<{
  id: string; name: string; description: string; requirement: string;
  art: CodexArt; source: Readonly<{ name: string; url: string }>;
  condition: UnlockCondition;
  unlocked(ctx: UnlockContext): boolean;
  progress(ctx: UnlockContext): number;
  measure(ctx: UnlockContext): UnlockMeasure;
}>;

const count = (value: number): number => Number.isFinite(value)
  ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value))) : 0;
const number = (value: number): string => value.toLocaleString('ja-JP');

type Note = Pick<UnlockEntry, 'id' | 'name' | 'description' | 'requirement' | 'art' | 'source' | 'condition'>;
const note = (entry: Note): UnlockEntry => {
  const measure = (ctx: UnlockContext): UnlockMeasure => entry.condition.kind === 'launches'
    ? { current: Math.min(entry.condition.target, count(ctx.launches)), target: entry.condition.target }
    : { current: ctx.foundIds?.includes(entry.condition.id) ? 1 : 0, target: 1 };
  return { ...entry, measure,
    unlocked: ctx => { const m = measure(ctx); return m.current >= m.target; },
    progress: ctx => { const m = measure(ctx); return m.current / m.target; },
  };
};

/** 出典を持つ宇宙の読み物。遊び方と機能の利用可否には使わない。 */
export const UNLOCKS: readonly UnlockEntry[] = [
  note({ id: 'note-asteroid', name: '小惑星帯', art: { tier: 2 },
    description: '小惑星は、太陽系ができたころに残った岩石質の天体です。火星と木星の間の小惑星帯には、たくさんの小惑星が集まっています。',
    requirement: TIER_NAMES[2] + 'に初めて出会う', condition: { kind: 'codex', id: 'body-t2' },
    source: { name: 'NASA — Asteroid Facts', url: 'https://science.nasa.gov/solar-system/asteroids/facts/' } }),
  note({ id: 'note-protostar', name: '生まれつつある星', art: { tier: 7 },
    description: 'ガスとちりの雲が重力で縮むと、物質が熱を持ち、原始星が育ちます。はじめの明るさは、主に雲が縮むときに放出される熱によるものです。',
    requirement: TIER_NAMES[7] + 'に初めて出会う', condition: { kind: 'codex', id: 'body-t7' },
    source: { name: 'NASA — Stars', url: 'https://science.nasa.gov/universe/stars/' } }),
  note({ id: 'note-pulsar', name: 'パルサーの光', art: { special: 'pulsar' },
    description: 'パルサーは、回転する中性子星から規則的な信号が届く天体です。放射の束が地球の方角を通るたびに、灯台の光のように信号が観測されます。',
    requirement: SPECIAL_NAMES.pulsar + 'を初めて盤面に出す', condition: { kind: 'codex', id: 'body-special-pulsar' },
    source: { name: 'NASA — Pulsars', url: 'https://science.nasa.gov/mission/hubble/science/science-behind-the-discoveries/hubble-pulsars/' } }),
  note({ id: 'note-cluster', name: '散開星団', art: { tier: 8 },
    description: '散開星団は、同じガスとちりの雲から生まれた星の集まりです。星が集まった場所を調べると、星がどのように生まれ育つのかを知る手がかりになります。',
    requirement: '初めて5連鎖を出す', condition: { kind: 'codex', id: 'feat-chain-5' },
    source: { name: 'NASA — Hubble’s Star Clusters', url: 'https://science.nasa.gov/mission/hubble/science/universe-uncovered/hubble-star-clusters/' } }),
  note({ id: 'note-comet', name: '彗星の尾', art: { special: 'comet' },
    description: '彗星が太陽に近づくと氷が気体になり、ガスとちりが広がります。太陽の光や太陽風に押されてできる尾は、太陽から遠ざかる方へ伸びます。',
    requirement: '合計' + number(600) + '投で読む', condition: { kind: 'launches', target: 600 },
    source: { name: 'NASA — Comet Facts', url: 'https://science.nasa.gov/solar-system/comets/facts/' } }),
  note({ id: 'note-black-hole', name: 'ブラックホールの境界', art: { special: 'blackHole' },
    description: 'ブラックホールには、内側から光さえ外へ届かない境界があります。この「事象の地平面」は固い表面ではなく、脱出できるかどうかを分ける境目です。',
    requirement: '合計' + number(6000) + '投で読む', condition: { kind: 'launches', target: 6000 },
    source: { name: 'NASA — Black Hole Anatomy', url: 'https://science.nasa.gov/universe/black-holes/anatomy/' } }),
];

export type LockedView = Readonly<{ entry: UnlockEntry; progress: number }>;
export type UnlockSummary = Readonly<{
  unlocked: readonly UnlockEntry[]; locked: readonly LockedView[]; unlockedCount: number; total: number;
}>;
export function evaluateUnlocks(ctx: UnlockContext): UnlockSummary {
  const unlocked = UNLOCKS.filter(entry => entry.unlocked(ctx));
  const locked = UNLOCKS.filter(entry => !entry.unlocked(ctx))
    .map(entry => ({ entry, progress: entry.progress(ctx) }));
  return { unlocked, locked, unlockedCount: unlocked.length, total: UNLOCKS.length };
}

/** 図鑑の発見を値として写す。以前のcontextが同じstoreの更新で変わらないようにする。 */
export function unlockContextFrom(sources: {
  completedLaunches: number; current?: Pick<GameSnapshot, 'stats'>;
  codex?: Pick<CodexStore, 'isFound'>; foundIds?: readonly string[];
}): UnlockContext {
  const ids = UNLOCKS.flatMap(entry => entry.condition.kind === 'codex' ? [entry.condition.id] : []);
  return {
    launches: count(count(sources.completedLaunches) + count(sources.current?.stats.launches ?? 0)),
    foundIds: ids.filter(id => sources.codex?.isFound(id) || sources.foundIds?.includes(id)),
  };
}
export function newlyUnlocked(before: UnlockContext, after: UnlockContext): readonly UnlockEntry[] {
  return UNLOCKS.filter(entry => !entry.unlocked(before) && entry.unlocked(after));
}
