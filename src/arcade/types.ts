// 新しい 3 分の遊び（アーケード）の型。計算（sim）・見た目（view）・音（sound）はこの型だけでつながる。
// 変えてよいのはリーダーだけ。足りない物は REPORT.md に書く。座標・角度・半径は今までと同じ論理 px（核が原点）。

export type Tier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const ARCADE_TICK_HZ = 120;
/** 遊ぶ時間（秒）。カードを選んで止まっている間は進まない */
export const ARCADE_SECONDS = 180;

/** 増やす 4 つ・減らす 4 つ */
export type CardId =
  | 'rapid' // 連射砲: 押しっぱなしの発射が速くなる
  | 'turret' // 自動砲台: 輪の上の砲台が勝手に撃つ
  | 'multi' // 三方弾: 1 回で扇に 3・4・5 発
  | 'rain' // 星の雨: 外から小さい星が一斉に降る
  | 'laser' // 回転光線: 光の棒が回り、外側の小さい星を点に変える
  | 'missile' // 追尾弾: 限界に近い星を追って壊し、点に変える
  | 'magnet' // 重力磁石: 近くの同じ星を引き寄せて合体させる
  | 'hole'; // 吸込穴: ブラックホールがよく来る・大きくなる
export type EvolutionId =
  | 'gatling' // 連射砲＋重力磁石 = 重力機関砲
  | 'fortress' // 自動砲台＋追尾弾 = 衛星要塞
  | 'devour' // 星の雨＋吸込穴 = 暴食の穴
  | 'starfan'; // 三方弾＋回転光線 = 星光の扇
export type CardKind = 'grow' | 'reduce' | 'evolve';
export type CardLevel = 0 | 1 | 2 | 3;

export type CardOffer = Readonly<{
  id: CardId | EvolutionId;
  kind: CardKind;
  /** 選んだ後のレベル。進化は 1 */
  nextLevel: 1 | 2 | 3;
  /** このカードを育てると組めるもう片方（「あと 1 枚で進化」の絵に使う） */
  partner?: CardId;
  /** 取ると進化の条件がそろう */
  completesEvolution?: boolean;
}>;

export type ArcadePhase =
  | 'playing'
  /** カードを選んでいる。計算は止まる */
  | 'choosing'
  /** 0:00 の締め。星が核へ吸い込まれて点になる（約 3 秒。入力は効かない） */
  | 'finale'
  | 'over';

export type ArcadeBody = Readonly<{
  id: number;
  tier: Tier;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  bornTick: number;
  /** 限界リングを越えている */
  overLimit: boolean;
  /** 虹の彗星 */
  comet?: boolean;
  /** だれが出したか。auto は砲台・雨 */
  from: 'hand' | 'auto' | 'merge' | 'start';
}>;

/** ブラックホール。opening→eating→collapsing（ため 0.3 秒）→消えて holeBurst */
export type HoleView = Readonly<{
  id: number;
  x: number;
  y: number;
  radius: number;
  pullRadius: number;
  stage: 'opening' | 'eating' | 'collapsing';
  leftSeconds: number;
  /** 飲み込んだ数と、ためている点（爆発でまとめて入る） */
  eaten: number;
  bank: number;
  /** 連打の強さ 0〜1。連打で上がり、すぐ下がる */
  frenzy: number;
  /** 今飲み込めるいちばん大きい Tier */
  maxTier: Tier;
}>;

/** ボス星。ほかの星とは合体せず、山を押しながら核へ迫る */
export type BossView = Readonly<{
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  /** warning = 予告（まだ触れない） / active / breaking = 割れて大爆発する直前のため */
  stage: 'warning' | 'active' | 'breaking';
  /** 割れなかった時に去る（または核へ届く）までの秒 */
  leftSeconds: number;
  /** 何体目か（1 から） */
  index: number;
}>;

export type ArcadeSnapshot = Readonly<{
  tick: number;
  phase: ArcadePhase;
  seed: number;
  timeLeftSeconds: number;
  score: number;
  /** 0〜100。100 で overdrive（暴走）が起きて 50 へ戻る。ゲームは終わらない */
  heat: number;
  overLimit: boolean;
  bodies: readonly ArcadeBody[];
  next: readonly [Tier, Tier];
  /** 次が虹の彗星 */
  nextIsComet: boolean;
  /** 手の発射: いまの向き（押していなければ null）と、次に撃てるまでの秒 */
  aimAngle: number | null;
  cooldownLeftSeconds: number;
  /** カードのゲージ。ready は満タンだが、最短の間隔を待っている */
  gauge: Readonly<{ value: number; need: number; ready: boolean; picked: number; assist: boolean }>;
  levels: Readonly<Record<CardId, CardLevel>>;
  evolutions: readonly EvolutionId[];
  offers: readonly CardOffer[] | null;
  /** 選ばないと真ん中に決まるまでの秒（実時間。choosing の間だけ） */
  chooseLeftSeconds: number | null;
  /** 大技ボタン（重力崩壊）。charge が max で押せる */
  slam: Readonly<{ charge: number; max: number; activeLeftSeconds: number }>;
  turrets: readonly Readonly<{ angle: number; aim: number; chargedRatio: number }>[];
  lasers: readonly Readonly<{ angle: number; inner: number; outer: number; width: number }>[];
  missiles: readonly Readonly<{ id: number; x: number; y: number; vx: number; vy: number; targetId: number | null }>[];
  magnetLinks: readonly Readonly<{ a: number; b: number }>[];
  holes: readonly HoleView[];
  /** 巨大なボス星。撃つ・武器で削り、割れば大爆発。居ない時は null（古い見本では付かない） */
  boss?: BossView | null;
  /** 星の大群。warning の間は予告、その後に外から一斉に降る。無い時は null */
  swarm?: Readonly<{ stage: 'warning' | 'active'; leftSeconds: number; /** 来る向き（輪の一部から来る時） */ angle: number | null }> | null;
  stats: Readonly<{
    shots: number;
    autoShots: number;
    merges: number;
    destroyed: number;
    maxChain: number;
    supernovas: number;
    slams: number;
    /** 1 つの穴で入った点の最高 */
    holeBest: number;
    overdrives: number;
    /** 割ったボスの数 */
    bosses?: number;
  }>;
}>;

/** 起きた事。演出と音はこれだけを見る。weight が演出の段（1 合体・2 連鎖・3 大技・4 超新星級） */
export type ArcadeEvent = Readonly<{
  tick: number;
  kind:
    | 'shot' // 撃った（auto なら砲台・雨）
    | 'land'
    | 'merge'
    | 'chainEnd' // 連鎖が切れた。points が連鎖の合計（大きく 1 つ出す）
    | 'supernova'
    | 'destroy' // 減らす武器が星を点に変えた
    | 'explosion' // 追尾弾の爆発など
    | 'cometHit' // 虹の彗星が当たり、同じ星をまとめて合体
    | 'holeOpen'
    | 'holeEat'
    | 'holeMash' // 連打が効いた
    | 'holeCollapse'
    | 'holeBurst' // 大爆発。points が全部入る
    | 'gaugeReady'
    | 'offer'
    | 'pick'
    | 'evolve'
    | 'slamReady'
    | 'slam'
    | 'overLimitStart'
    | 'overLimitEnd'
    | 'overdrive' // 熱 100。外側の星を吹き飛ばして点に変える
    | 'swarmWarn' // 大群の予告
    | 'swarmStart'
    | 'swarmEnd'
    | 'bossWarn' // ボスの予告
    | 'bossAppear'
    | 'bossHit' // 当たって削れた。points は割れた時にまとめて入る分、ratio は残りの割合
    | 'bossBreak' // 割れた。points が全部入り、周りの星も巻き込む
    | 'bossEscape' // 割れなかった
    | 'lastTen' // 残り 10 秒
    | 'finaleStart'
    | 'finaleEat' // 締めで 1 個が点になった
    | 'over';
  weight: 1 | 2 | 3 | 4;
  x?: number;
  y?: number;
  tier?: Tier;
  resultTier?: Tier;
  points?: number;
  /** 連鎖の段（手で撃った星から始まった物だけ伸びる。自動は 1 まで） */
  chain?: number;
  auto?: boolean;
  by?: CardId | EvolutionId | 'slam' | 'hole' | 'overdrive';
  card?: CardId | EvolutionId;
  /** holeEat・holeBurst: 飲み込んだ数 */
  count?: number;
  /** holeOpen〜holeBurst: どの穴か */
  holeId?: number;
  /** bossHit: 残りの割合 0〜1 */
  ratio?: number;
  /** land・merge: ぶつかった速さ */
  speed?: number;
  /** 合体した 2 つの星の位置（光の線を引く） */
  fromPoints?: readonly Readonly<{ x: number; y: number }>[];
}>;

/** 入力。全部 tick つきで記録に残り、種と記録があれば同じ結果になる */
export type ArcadeInput =
  /** 押している向き。離したら null。押している間は撃ち続ける。押した瞬間にも 1 発 */
  | Readonly<{ kind: 'aim'; angle: number | null }>
  /** タップ 1 回。穴がある間は連打として効く（aim と一緒に送ってよい） */
  | Readonly<{ kind: 'tap' }>
  | Readonly<{ kind: 'slam' }>
  | Readonly<{ kind: 'pick'; index: number }>;

export interface ArcadeSim {
  snapshot(): ArcadeSnapshot;
  /** 受け付けたら true */
  input(input: ArcadeInput): boolean;
  /** 1 tick（1/120 秒）進める。choosing の間も呼んでよい（選ぶ残り時間だけが進む） */
  step(): readonly ArcadeEvent[];
  log(): readonly Readonly<{ tick: number; input: ArcadeInput }>[];
}

/** src/arcade/sim/index.ts が出す */
export type CreateArcadeSim = (seed: number) => ArcadeSim;

/** src/arcade/sound/index.ts が出す */
export interface ArcadeSound {
  /** 最初の操作の中で呼ぶ（読み込みは先に始めてよい） */
  unlock(): void;
  setVolume(master: number, music: number): void;
  setMuted(muted: boolean): void;
  handle(events: readonly ArcadeEvent[], snapshot: ArcadeSnapshot): void;
  /** 毎フレーム。曲の層・危ない音・穴のうなりを盤面に合わせる */
  update(snapshot: ArcadeSnapshot, deltaSeconds: number): void;
  ui(kind: 'button' | 'hover' | 'start'): void;
  suspend(): void;
  resume(): void;
}
export type CreateArcadeSound = () => ArcadeSound;
