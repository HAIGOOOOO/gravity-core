import type { GameEvent, SpecialKind, Tier } from '../contracts/game';
import { TIER_NAMES } from '../game/constants';
import { SPECIAL_NAMES } from '../ui/strings';
import type { CodexArt, CodexContext, CodexEntry } from './codex';

/** 発見の判定と、再生で出会った場面を選ぶ判定を同じ口にする。 */
export function codexBodyEventMatches(art: CodexArt, event: GameEvent): boolean {
  if ('special' in art) return event.special === art.special;
  const normalSource = event.kind === 'merge' || event.kind === 'supernova'
    || ((event.kind === 'launch' || event.kind === 'land') && !event.special)
    || (event.kind === 'special' && event.special === 'blackHole' && event.specialPhase === 'swallow');
  return (normalSource && event.sourceTier === art.tier)
    || (event.kind === 'merge' && event.resultTier === art.tier);
}

/**
 * Tier の天体が盤面に出たか。
 * 特殊天体の仮の Tier や待ち行列を、通常天体の発見に混ぜない。
 * 彗星の合体元とブラックホールに飲まれた物は、通常天体の証拠になる。
 * 最高 Tier だけから未観測の階級を埋めず、出来事と盤面の実在だけを見る。
 */
const bodyAppeared =
  (tier: Tier) =>
  (ctx: CodexContext): number | null => {
    let tick: number | null = null;
    const consider = (t: number): void => {
      if (Number.isFinite(t) && t >= 0 && (tick === null || t < tick)) tick = t;
    };
    for (const e of ctx.events) {
      if (codexBodyEventMatches({ tier }, e)) consider(e.tick);
    }
    for (const b of ctx.snapshot.bodies) {
      if (!b.kind && b.tier === tier) consider(b.bornTick);
    }
    return tick;
  };

/** 作用する前でも、撃って盤面に現れた時点を「出会った」とする。 */
const specialAppeared = (kind: SpecialKind) => (ctx: CodexContext): number | null => {
  let first: number | null = null;
  const consider = (tick: number): void => {
    if (Number.isFinite(tick) && tick >= 0 && (first === null || tick < first)) first = tick;
  };
  for (const event of ctx.events) if (event.special === kind) consider(event.tick);
  for (const body of ctx.snapshot.bodies) if (body.kind === kind) consider(body.bornTick);
  return first;
};

// ── 図鑑の表（ここにだけ項目を書く） ──

const TIER_DESCRIPTIONS = [
  'いちばん小さい天体。すべてはここから始まる',
  '小粒子どうしが出会って生まれる',
  '隕石が育った姿。ここから合体の階段が続く',
  '惑星のそばに置かれる小さな伴星',
  '惑星の卵。山の中核になりやすい',
  'ひとつの完成形。ここから先は苦行',
  '盤面を支配し始める大物',
  '輝き始めた巨大天体',
  '最大の天体。どうしが触れると超新星になる',
] as const;

// 手がかりは「Tier 番号」ではなく天体の名前で書く。
// プレイ中に見えるのは名前なので、番号で言われても狙い方が分からない。
export const BODY_ENTRIES: CodexEntry[] = TIER_NAMES.map((name, index) => ({
  id: `body-t${index}`,
  category: 'body',
  name,
  art: { tier: index as Tier },
  description: TIER_DESCRIPTIONS[index] ?? '',
  hint:
    index === 0
      ? 'プレイを始めると盤面にいる天体'
      : `「${TIER_NAMES[index - 1] ?? ''}」どうしを合体させる`,
  found: bodyAppeared(index as Tier),
}));

export const SPECIAL_ENTRIES: CodexEntry[] = ([
  { kind: 'blackHole', description: '着いた所で開き、周りの小さい天体を飲み込む', hint: '待ち行列に来た、周囲を吸い寄せる特殊天体を撃つ' },
  { kind: 'comet', description: '最初に触れた通常天体の1つ上になる。最大の天体に当たると超新星になる', hint: '待ち行列に来た、階級を問わず合体する特殊天体を撃つ' },
  { kind: 'pulsar', description: '着いて少し後に熱を下げ、山を締める', hint: '待ち行列に来た、熱を下げて山を締める特殊天体を撃つ' },
] satisfies readonly { kind: SpecialKind; description: string; hint: string }[]).map(({ kind, description, hint }) => ({
  id: `body-special-${kind === 'blackHole' ? 'black-hole' : kind}`,
  category: 'body',
  name: SPECIAL_NAMES[kind],
  description,
  hint,
  art: { special: kind },
  found: specialAppeared(kind),
}));
