import type { CardId, CardKind, EvolutionId } from '../types';
import { ARCADE_COLORS } from './palette';

export type AnyCardId = CardId | EvolutionId;

export type CardMeta = Readonly<{
  id: AnyCardId;
  name: string;
  kind: CardKind;
  shortDesc: string;
  levelDesc: readonly [string, string, string];
  accent: string;
  /** 進化の相方（通常カードのみ） */
  partner?: CardId;
  /** 進化元の 2 枚（進化カードのみ） */
  recipe?: readonly [CardId, CardId];
}>;

export const CARD_IDS: readonly CardId[] = [
  'rapid',
  'turret',
  'multi',
  'rain',
  'laser',
  'missile',
  'magnet',
  'hole',
] as const;

export const EVOLUTION_IDS: readonly EvolutionId[] = [
  'gatling',
  'fortress',
  'devour',
  'starfan',
] as const;

export const CARD_CATALOG: Readonly<Record<AnyCardId, CardMeta>> = {
  rapid: {
    id: 'rapid',
    name: '連射砲',
    kind: 'grow',
    shortDesc: '撃つ速さが上がる',
    levelDesc: ['撃つ速さが上がる', 'もっと速く', '手が止まらない'],
    accent: ARCADE_COLORS.grow,
    partner: 'magnet',
  },
  turret: {
    id: 'turret',
    name: '自動砲台',
    kind: 'grow',
    shortDesc: '勝手に撃ってくれる',
    levelDesc: ['勝手に撃ってくれる', '砲台が増える', '三つの砲台が回る'],
    accent: ARCADE_COLORS.grow,
    partner: 'missile',
  },
  multi: {
    id: 'multi',
    name: '三方弾',
    kind: 'grow',
    shortDesc: '一度にたくさん撃つ',
    levelDesc: ['一度にたくさん撃つ', '弾が増える', '扇いっぱいに撃つ'],
    accent: ARCADE_COLORS.grow,
    partner: 'laser',
  },
  rain: {
    id: 'rain',
    name: '星の雨',
    kind: 'grow',
    shortDesc: '星がどっと降る',
    levelDesc: ['星がどっと降る', '降る星が増える', 'どしゃ降りになる'],
    accent: ARCADE_COLORS.grow,
    partner: 'hole',
  },
  laser: {
    id: 'laser',
    name: '回転光線',
    kind: 'reduce',
    shortDesc: '外側を焼き払う',
    levelDesc: ['外側を焼き払う', '光線が増える', '太い光線で一掃'],
    accent: ARCADE_COLORS.reduce,
    partner: 'multi',
  },
  missile: {
    id: 'missile',
    name: '追尾弾',
    kind: 'reduce',
    shortDesc: 'あふれた星を爆破する',
    levelDesc: ['あふれた星を爆破する', 'ミサイルが増える', 'まわりごと吹き飛ばす'],
    accent: ARCADE_COLORS.reduce,
    partner: 'turret',
  },
  magnet: {
    id: 'magnet',
    name: '重力磁石',
    kind: 'reduce',
    shortDesc: '同じ星が引き合う',
    levelDesc: ['同じ星が引き合う', '遠くからも引き合う', '盤面じゅうが引き合う'],
    accent: ARCADE_COLORS.reduce,
    partner: 'rapid',
  },
  hole: {
    id: 'hole',
    name: '吸込穴',
    kind: 'reduce',
    shortDesc: '全部飲みこむ穴が増える',
    levelDesc: ['飲みこむ穴がよく来る', '穴が大きくなる', '穴が二つ開く'],
    accent: ARCADE_COLORS.reduce,
    partner: 'rain',
  },
  gatling: {
    id: 'gatling',
    name: '重力機関砲',
    kind: 'evolve',
    shortDesc: '撃てば必ずくっつく',
    levelDesc: ['撃てば必ずくっつく', '撃てば必ずくっつく', '撃てば必ずくっつく'],
    accent: ARCADE_COLORS.evolve,
    recipe: ['rapid', 'magnet'],
  },
  fortress: {
    id: 'fortress',
    name: '衛星要塞',
    kind: 'evolve',
    shortDesc: '六つの砲台とミサイル',
    levelDesc: ['六つの砲台とミサイル', '六つの砲台とミサイル', '六つの砲台とミサイル'],
    accent: ARCADE_COLORS.evolve,
    recipe: ['turret', 'missile'],
  },
  devour: {
    id: 'devour',
    name: '暴食の穴',
    kind: 'evolve',
    shortDesc: '降る星を全部食べて爆発',
    levelDesc: ['降る星を全部食べて爆発', '降る星を全部食べて爆発', '降る星を全部食べて爆発'],
    accent: ARCADE_COLORS.evolve,
    recipe: ['rain', 'hole'],
  },
  starfan: {
    id: 'starfan',
    name: '星光の扇',
    kind: 'evolve',
    shortDesc: '扇のように光線が走る',
    levelDesc: ['扇のように光線が走る', '扇のように光線が走る', '扇のように光線が走る'],
    accent: ARCADE_COLORS.evolve,
    recipe: ['multi', 'laser'],
  },
};

export function cardKindLabel(kind: CardKind): string {
  if (kind === 'grow') return '増やす';
  if (kind === 'reduce') return '減らす';
  return '進化';
}

export function cardKindColor(kind: CardKind): string {
  if (kind === 'grow') return ARCADE_COLORS.grow;
  if (kind === 'reduce') return ARCADE_COLORS.reduce;
  return ARCADE_COLORS.evolve;
}

export function isEvolutionId(id: AnyCardId): id is EvolutionId {
  return id === 'gatling' || id === 'fortress' || id === 'devour' || id === 'starfan';
}
