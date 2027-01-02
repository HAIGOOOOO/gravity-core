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
    shortDesc: '押しっぱなしの発射が加速',
    levelDesc: ['毎秒5発に加速', '毎秒7発に加速', '毎秒9発の高速連射'],
    accent: ARCADE_COLORS.grow,
    partner: 'magnet',
  },
  turret: {
    id: 'turret',
    name: '自動砲台',
    kind: 'grow',
    shortDesc: '輪の砲台が同じ星を狙い撃つ',
    levelDesc: ['砲台1基・1.5秒ごと', '砲台2基・1.2秒ごと', '砲台3基が周回・1秒ごと'],
    accent: ARCADE_COLORS.grow,
    partner: 'missile',
  },
  multi: {
    id: 'multi',
    name: '三方弾',
    kind: 'grow',
    shortDesc: '1回で扇状に複数発を同時射出',
    levelDesc: ['扇状に3発同時射出', '扇状に4発同時射出', '扇状に5発同時射出'],
    accent: ARCADE_COLORS.grow,
    partner: 'laser',
  },
  rain: {
    id: 'rain',
    name: '星の雨',
    kind: 'grow',
    shortDesc: '外周から小さい星が一斉に降る',
    levelDesc: ['10秒ごとに8個降下', '8秒ごとに12個降下', '6秒ごとに16個降下'],
    accent: ARCADE_COLORS.grow,
    partner: 'hole',
  },
  laser: {
    id: 'laser',
    name: '回転光線',
    kind: 'reduce',
    shortDesc: '光の棒が回り外側の小星を得点化',
    levelDesc: ['1本・4秒1周で刈り取り', '2本・3秒1周で刈り取り', '4本・太さ2倍で一掃'],
    accent: ARCADE_COLORS.reduce,
    partner: 'multi',
  },
  missile: {
    id: 'missile',
    name: '追尾弾',
    kind: 'reduce',
    shortDesc: '限界に近い小星を追尾して爆破',
    levelDesc: ['3秒ごとに1発追尾', '3秒ごとに2発追尾', '4発＋範囲爆発'],
    accent: ARCADE_COLORS.reduce,
    partner: 'turret',
  },
  magnet: {
    id: 'magnet',
    name: '重力磁石',
    kind: 'reduce',
    shortDesc: '近くの同じ星を引き寄せて合体',
    levelDesc: ['範囲60以内で引き寄せ', '範囲100以内で引き寄せ', '範囲160で強力吸着'],
    accent: ARCADE_COLORS.reduce,
    partner: 'rapid',
  },
  hole: {
    id: 'hole',
    name: '吸込穴',
    kind: 'reduce',
    shortDesc: 'ブラックホールの出現増と拡大',
    levelDesc: ['25秒ごとに必ず出現', '吸い込み範囲1.3倍', '穴が2つ同時に出現'],
    accent: ARCADE_COLORS.reduce,
    partner: 'rain',
  },
  gatling: {
    id: 'gatling',
    name: '重力機関砲',
    kind: 'evolve',
    shortDesc: '弾が同じ星へ吸い付き連続合体',
    levelDesc: ['連射弾が必ず同じ星へ吸着', '連射弾が必ず同じ星へ吸着', '連射弾が必ず同じ星へ吸着'],
    accent: ARCADE_COLORS.evolve,
    recipe: ['rapid', 'magnet'],
  },
  fortress: {
    id: 'fortress',
    name: '衛星要塞',
    kind: 'evolve',
    shortDesc: '砲台6基が周回し追尾弾も乱射',
    levelDesc: ['砲台6基＋ミサイル一斉射撃', '砲台6基＋ミサイル一斉射撃', '砲台6基＋ミサイル一斉射撃'],
    accent: ARCADE_COLORS.evolve,
    recipe: ['turret', 'missile'],
  },
  devour: {
    id: 'devour',
    name: '暴食の穴',
    kind: 'evolve',
    shortDesc: '星の雨が穴へ直下し大爆発する',
    levelDesc: ['雨が全て穴へ落ち10秒で大爆発', '雨が全て穴へ落ち10秒で大爆発', '雨が全て穴へ落ち10秒で大爆発'],
    accent: ARCADE_COLORS.evolve,
    recipe: ['rain', 'hole'],
  },
  starfan: {
    id: 'starfan',
    name: '星光の扇',
    kind: 'evolve',
    shortDesc: '扇射出の直後に同方向へ光線が走る',
    levelDesc: ['扇5発＋同方向へ極太光線', '扇5発＋同方向へ極太光線', '扇5発＋同方向へ極太光線'],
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
