// 強化カードの候補生成と進化条件の判定。

import type { CardId, CardLevel, CardOffer, EvolutionId } from '../types';
import type { Rng } from './rng';
import {
  CARD_COMPLETE_CHANCE,
  CARD_CROWD_REDUCE_THRESHOLD,
  CARD_FOCUS_CHANCE,
  CARD_FRESH_CHANCE,
  CARD_META,
  CARD_OWNED_CHANCE,
  CARD_REDUCE_FOCUS_CHANCE,
  EVOLUTION_PAIRS,
} from './tuning';

const ALL_CARDS: readonly CardId[] = ['rapid', 'turret', 'multi', 'rain', 'laser', 'missile', 'magnet', 'hole'];
const GROW_CARDS: readonly CardId[] = ['rapid', 'turret', 'multi', 'rain'];
const REDUCE_CARDS: readonly CardId[] = ['laser', 'missile', 'magnet', 'hole'];
const FIRST_OFFER_MUST_ONE: readonly CardId[] = ['rapid', 'multi'];

/** 乱数で 1 つ取り出す（元の配列から削除する） */
function takeRandom<T>(list: T[], rng: Rng): T | undefined {
  if (list.length === 0) return undefined;
  const idx = Math.floor(rng() * list.length);
  const item = list[idx];
  list.splice(idx, 1);
  return item;
}

/** そのカードを取った後に進化条件がそろうか */
function willCompleteEvolution(
  cardId: CardId,
  levels: Readonly<Record<CardId, CardLevel>>,
  evolutions: readonly EvolutionId[],
): boolean {
  const meta = CARD_META[cardId];
  if (evolutions.includes(meta.evolution)) return false;
  const nextLv = levels[cardId] + 1;
  const partnerLv = levels[meta.partner];
  return (nextLv >= 3 && partnerLv >= 1) || (partnerLv >= 3 && nextLv >= 1);
}

/** 今すぐ金の 4 枚目として出せる進化を探す */
export function findReadyEvolutions(
  levels: Readonly<Record<CardId, CardLevel>>,
  evolutions: readonly EvolutionId[],
): EvolutionId[] {
  const ready: EvolutionId[] = [];
  for (const pair of EVOLUTION_PAIRS) {
    if (evolutions.includes(pair.id)) continue;
    const la = levels[pair.a];
    const lb = levels[pair.b];
    if ((la >= 3 && lb >= 1) || (lb >= 3 && la >= 1)) {
      ready.push(pair.id);
    }
  }
  return ready;
}

/** まだ進化していない組のうち、レベルの合計がいちばん大きい組（同じなら先に 1 枚ずつそろった方） */
function growingPair(
  levels: Readonly<Record<CardId, CardLevel>>,
  evolutions: readonly EvolutionId[],
): { a: CardId; b: CardId } | null {
  let best: { a: CardId; b: CardId } | null = null;
  let bestValue = 0;
  for (const pair of EVOLUTION_PAIRS) {
    if (evolutions.includes(pair.id)) continue;
    const la = levels[pair.a];
    const lb = levels[pair.b];
    const value = la + lb + (la > 0 && lb > 0 ? 0.5 : 0);
    if (value > bestValue) {
      bestValue = value;
      best = pair;
    }
  }
  return best;
}

function makeNormalOffer(
  id: CardId,
  levels: Readonly<Record<CardId, CardLevel>>,
  evolutions: readonly EvolutionId[],
): CardOffer {
  const meta = CARD_META[id];
  const nextLevel = (levels[id] + 1) as 1 | 2 | 3;
  const completes = willCompleteEvolution(id, levels, evolutions);
  return {
    id,
    kind: meta.kind,
    nextLevel,
    partner: meta.partner,
    ...(completes ? { completesEvolution: true } : {}),
  };
}

/**
 * カード候補を作る。
 * - 通常 3 枚（Lv3 未満から重複なし）
 * - 1 枚目の時は rapid か multi を必ず 1 枚入れる
 * - 必ず 1 枚は reduce を入れる（星が 45 個を越えたら 2 枚）
 * - 3 枚目の枠は、まだ 1 度も見せていない札を出しやすい（1 回の遊びで色々な武器が見える）
 * - 進化条件を満たしていたら金の 4 枚目として必ず追加する
 */
export function buildCardOffers(
  levels: Readonly<Record<CardId, CardLevel>>,
  evolutions: readonly EvolutionId[],
  pickedCount: number,
  bodyCount: number,
  rng: Rng,
  seen: ReadonlySet<CardId> | null = null,
): CardOffer[] {
  const availGrow = GROW_CARDS.filter((c) => levels[c] < 3);
  const availReduce = REDUCE_CARDS.filter((c) => levels[c] < 3);
  const chosen: CardId[] = [];

  // 1 枚目は連射砲か三方弾を必ず含める
  if (pickedCount === 0) {
    const firstPool = FIRST_OFFER_MUST_ONE.filter((c) => levels[c] < 3);
    const must = takeRandom(firstPool, rng);
    if (must) {
      chosen.push(must);
      const gi = availGrow.indexOf(must);
      if (gi >= 0) availGrow.splice(gi, 1);
    }
  }

  const focus = growingPair(levels, evolutions);

  // 減らす枠の保証（通常 1 枚、星 45 個超なら 2 枚）
  const reduceTarget = bodyCount > CARD_CROWD_REDUCE_THRESHOLD ? 2 : 1;
  for (let i = 0; i < reduceTarget && chosen.length < 3; i++) {
    // 減らす枠も、育っている組の札があれば優先する
    const wanted = focus ? availReduce.filter((c) => c === focus.a || c === focus.b) : [];
    const r = takeRandom(wanted.length > 0 && rng() < CARD_REDUCE_FOCUS_CHANCE ? wanted : availReduce, rng);
    if (r) {
      chosen.push(r);
      const ri = availReduce.indexOf(r);
      if (ri >= 0) availReduce.splice(ri, 1);
    }
  }

  // 残り枠は、いちばん育っている組（2 枚 1 組で進化する）を優先する。1 回の遊びで進化が 1〜2 個見られるように。
  // どの組が伸びるかは最初の 1〜2 枚の選び方で決まるので、遊ぶたびに違う武器になる。
  const rest: CardId[] = [...availGrow, ...availReduce];
  while (chosen.length < 3 && rest.length > 0) {
    const completing = rest.filter((c) => willCompleteEvolution(c, levels, evolutions));
    const inFocus = focus ? rest.filter((c) => c === focus.a || c === focus.b) : [];
    const owned = rest.filter((c) => levels[c] > 0);
    const unseen = seen && pickedCount > 0 && chosen.length === 2 ? rest.filter((c) => !seen.has(c)) : [];
    const roll = rng();
    let pool: CardId[] = rest;
    if (unseen.length > 0 && rng() < CARD_FRESH_CHANCE) pool = unseen;
    else if (completing.length > 0 && roll < CARD_COMPLETE_CHANCE) pool = completing;
    else if (inFocus.length > 0 && roll < CARD_FOCUS_CHANCE) pool = inFocus;
    else if (owned.length > 0 && roll < CARD_OWNED_CHANCE) pool = owned;
    const pick = pool[Math.floor(rng() * pool.length)]!;
    rest.splice(rest.indexOf(pick), 1);
    chosen.push(pick);
  }

  // 順番をシャッフルして配置が偏らないようにする（ただし 1 枚目の必須枠などが端に固定されないように）
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = chosen[i]!;
    chosen[i] = chosen[j]!;
    chosen[j] = tmp;
  }

  const offers: CardOffer[] = chosen.map((id) => makeNormalOffer(id, levels, evolutions));

  // 進化条件を満たしていたら、金の 4 枚目として必ず出す（選ぶ枠を奪わない）
  const readyEvos = findReadyEvolutions(levels, evolutions);
  if (readyEvos.length > 0) {
    offers.push({
      id: readyEvos[0]!,
      kind: 'evolve',
      nextLevel: 1,
    });
  }

  return offers;
}

/** まだ取れるカードまたは進化が残っているか */
export function hasAnyAvailableCard(
  levels: Readonly<Record<CardId, CardLevel>>,
  evolutions: readonly EvolutionId[],
): boolean {
  if (findReadyEvolutions(levels, evolutions).length > 0) return true;
  return ALL_CARDS.some((c) => levels[c] < 3);
}
