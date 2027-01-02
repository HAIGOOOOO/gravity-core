// 新しい 3 分の遊び（アーケード）の調整値を全部ここに集める。
// 他のファイルに生の数値を書かず、必ずここから読む。

import type { CardId, EvolutionId, Tier } from '../types';
import { ARCADE_SECONDS, ARCADE_TICK_HZ } from '../types';

/** 1 tick の秒数（1/120 秒） */
export const DT = 1 / ARCADE_TICK_HZ;
/** 遊ぶ合計 tick 数（3 分 = 21600 tick） */
export const ARCADE_TOTAL_TICKS = ARCADE_SECONDS * ARCADE_TICK_HZ;
/** 残り 10 秒の合図を出す時刻（残り秒） */
export const LAST_TEN_SECONDS = 10;
/** 締めの長さ（秒）。0:00 から星を全部吸い込んで終わるまで */
export const FINALE_SECONDS = 3.0;
/** 締めの最後の余韻（秒）。最後の星を吸い終わった後に少し間を置く */
export const FINALE_TAIL_SECONDS = 0.45;
/** 締めで星を 1 個ずつ吸い込む最小間隔（秒） */
export const FINALE_EAT_MIN_STEP = 0.035;
/** 締めで星を吸い込みきる目標時間（秒） */
export const FINALE_EAT_WINDOW_SECONDS = 2.3;

// ───────── 盤面・物理（src/game/constants.ts の感触を受け継ぐ）─────────
/** 中央の核の半径（論理 px） */
export const CORE_RADIUS = 44;
/** 限界リングの半径（ここを越えると熱量が上がる） */
export const LIMIT_RADIUS = 320;
/** 射出リングの半径（撃つ星の中心を置く半径） */
export const LAUNCH_RADIUS = 425;
/** 盤面の外壁半径（星が画面外へ飛び散らない上限） */
export const OUTER_BOUNDARY = 465;
/** 角度 0 で一列に積み上がらないための微小なずらし（rad） */
export const LAUNCH_SYMMETRY_NUDGE = 1e-4;
/** 核へ向かう重力加速度（距離によらず一定、px/s²） */
export const GRAVITY = 1500;
/** 空中での減速（毎秒の割合） */
export const AIR_DAMPING = 0.5;
/** 触れている間の減速（毎秒の割合）。震えと転がりを止める */
export const CONTACT_DAMPING = 5.5;
/** 触れていて、この速さ以下なら完全に静止させる（px/s） */
export const SLEEP_SPEED = 4;
/** 重なり押し戻しの反復回数 */
export const SOLVER_ITERATIONS = 8;
/** 接触とみなす隙間の余裕（px） */
export const CONTACT_SLOP = 0.6;
/** 1 回の反復で押し戻す最大距離（多体での飛び散り防止、px） */
export const MAX_PUSH_PER_ITER = 18;
/** 飛んでいる星の最大速度（px/s） */
export const MAX_FLY_SPEED = 1400;
/** 積もった山の星の最大速度（px/s） */
export const MAX_PILE_SPEED = 780;
/** 空間グリッドの 1 マスの大きさ（小星 Tier0〜3 の直径 64px に合わせて 3×3 近傍だけで完結） */
export const GRID_CELL_SIZE = 66;
/** 空間グリッドの片側セル数（中心から ±8 マス = ±528px） */
export const GRID_HALF_CELLS = 8;

// ───────── 天体・基礎点・スポーン ─────────
/** 各 Tier の半径（論理 px、src/game と同一） */
export const TIER_RADIUS: readonly number[] = [14, 19, 25, 32, 41, 52, 66, 82, 100];
/** 合体したときの基礎点（4 桁から気持ちよく跳ねるよう元の 10 倍） */
export const TIER_BASE_SCORE: readonly number[] = [1000, 2200, 4800, 10000, 21000, 44000, 92000, 190000, 450000];
/** 減らす武器で星を壊したときの得点（Tier0〜3 のみ対象） */
export const DESTROY_SCORE: readonly number[] = [1100, 2600, 6000, 13000];
/** 減らす武器で壊した時の点の倍率（Lv1〜3）。合体の材料が減る分を、刈り取りの点で返す */
export const MISSILE_DESTROY_BONUS: readonly number[] = [1, 2.6, 3, 3.4];
/** 進化した武器で壊した時の倍率 */
export const EVOLVED_DESTROY_BONUS = 5;
/** ブラックホールが吸い込んだときの基礎貯金点（Tier0〜8） */
export const HOLE_EAT_SCORE: readonly number[] = [1600, 3500, 7500, 16000, 34000, 70000, 145000, 290000, 580000];
/** 締めで核に吸い込まれた星の得点（Tier0〜8） */
export const FINALE_EAT_SCORE: readonly number[] = [500, 1200, 2600, 5600, 12000, 25000, 52000, 110000, 240000];
/** 合体で生まれた星が元の大きさから育つ秒数 */
export const GROW_SECONDS = 0.12;
/** 減らす武器が壊せる最大の Tier（Tier4 以上は絶対に壊さない） */
export const REDUCE_MAX_TIER: Tier = 3;

/** 次の星の抽選テーブル（到達した最高 Tier が minBest 以上で下の行を使う） */
export const QUEUE_TABLE: readonly Readonly<{ minBest: number; weights: readonly number[] }>[] = [
  { minBest: 0, weights: [0.70, 0.30] },
  { minBest: 2, weights: [0.50, 0.33, 0.17] },
  { minBest: 3, weights: [0.45, 0.34, 0.16, 0.05] },
];

/** 開始時に並べる 4 個の星（最初の 3 投が必ず合体し、3 投目で 3 連鎖になる配置） */
export const START_LAYOUT: readonly Readonly<{ tier: Tier; angle: number; radiusOffset?: number }>[] = [
  { tier: 2, angle: -Math.PI / 2 },
  { tier: 3, angle: -Math.PI / 2 + 0.80 },
  { tier: 0, angle: -Math.PI / 2 + 0.02, radiusOffset: 50 },
  { tier: 0, angle: Math.PI / 2 },
];
/** 最初の 3 投で出す星の並び（0→0→1 で 3 投目が 1→2→3→4 の 3 連鎖） */
export const OPENING_QUEUE: readonly Tier[] = [0, 0, 1];

// ───────── 手の発射 ─────────
/** 発射するときの初速（核へまっすぐ落とす速さ、px/s） */
export const DROP_SPEED = 290;
/** 連射砲 Lv0〜3 ごとの毎秒発射数 */
export const RAPID_FIRE_RATE: readonly number[] = [4, 7, 10, 13];
/** 進化「重力機関砲」での毎秒発射数 */
export const GATLING_FIRE_RATE = 17;
/** 進化「重力機関砲」の弾が同じ星へ吸い付く範囲（px） */
export const GATLING_HOMING_RANGE = 290;
/** 進化「重力機関砲」の弾が同じ星へ曲がる加速度（px/s²） */
export const GATLING_HOMING_ACCEL = 4200;
/** 三方弾 Lv0〜3 ごとの 1 回の発射数 */
export const MULTI_SHOT_COUNT: readonly number[] = [1, 3, 4, 5];
/** 三方弾の隣の弾との角度差（rad、約 13 度） */
export const MULTI_SPREAD_RAD = 0.22;
/** 射出リング上で同時に星が多すぎる時の安全上限（自動発射を止める） */
export const AUTO_SOFT_BODY_CAP = 84;
/** 星がこの数を越えたら新規の脇弾・自動生成を止めて盤面崩壊を防ぐ上限 */
export const HARD_BODY_CAP = 104;
/** 星がこの数を越えると、限界の内側でも熱が上がり始める [経過秒, 数]（あふれる = 危ない、を目で見て分かるように） */
export const CROWD_HEAT_CURVE: readonly (readonly [number, number])[] = [
  [0, 28], [34, 28], [80, 33], [112, 40], [150, 46], [180, 66],
];
/** 越えた 1 個ごとの熱の上がり方（毎秒）と上限 */
export const CROWD_HEAT_PER_BODY = 4;
export const CROWD_HEAT_CAP = 60;
/** 星がこの数を越えたら、三方弾の脇の弾を止める */
export const SIDE_SHOT_BODY_CAP = 88;

// ───────── 連鎖・超新星・Tier7 助け ─────────
/** 連鎖が続く猶予時間（秒） */
export const CHAIN_WINDOW_SECONDS = 1.3;
/** 連鎖の見えない猶予（秒、ぎりぎり間に合う側へ倒す） */
export const CHAIN_GRACE_SECONDS = 0.085;
/** 連鎖の段ごとの得点倍率（1 段目から。上限は CHAIN_MULT_MAX）。狙う人が深い連鎖で一気に伸びる */
export const CHAIN_MULT: readonly number[] = [1, 1.4, 1.9, 2.5, 3.2, 4, 5, 6, 7, 8, 9, 10];
/** 連鎖倍率の上限 */
export const CHAIN_MULT_MAX = 10;
/** 連鎖 2 段以上での核の冷却量（1 段あたり） */
export const HEAT_CHAIN_COOL = 0.5;
/** 超新星で下がる熱量 */
export const SUPERNOVA_HEAT_DROP = 45;
/** 超新星の衝撃波の半径（px） */
export const SUPERNOVA_SHOCK_RADIUS = 360;
/** 超新星の衝撃波の初速（px/s） */
export const SUPERNOVA_SHOCK_IMPULSE = 240;
/** 超新星で周囲の星を点に変える半径（px） */
export const SUPERNOVA_CLEAR_RADIUS = 280;
/** 超新星で点に変える最大の Tier */
export const SUPERNOVA_CLEAR_MAX_TIER: Tier = 3;
/** 超新星でたまるカードゲージ量 */
export const SUPERNOVA_GAUGE_GAIN = 5;
/** 超新星でたまる大技チャージ量 */
export const SUPERNOVA_SLAM_CHARGE = 6;
/** Tier7 助けを出す最短間隔（秒） */
export const TIER7_ASSIST_COOLDOWN = 36;
/** 盤面に Tier7 以上がある後半に Tier7 を渡す開始時刻（秒） */
export const TIER7_ASSIST_LATE_SECONDS = 125;

// ───────── 熱量・限界・暴走（overdrive）─────────
/** 熱量の最大値（100 で暴走） */
export const HEAT_MAX = 100;
/** 暴走後に戻る熱量 */
export const OVERDRIVE_RESET_HEAT = 50;
/** 暴走時に減るスコアの割合（-10%） */
export const OVERDRIVE_SCORE_PENALTY_RATIO = 0.05;
/** 暴走で吹き飛ばす外側の境界（LIMIT_RADIUS に対する倍率。しっかり内側まで減らす） */
export const OVERDRIVE_CLEAR_RADIUS_RATIO = 0.68;
/** 暴走後に残す星の目標上限（これより多い場合は外側から追加で点に変えて吹き飛ばす） */
export const OVERDRIVE_TARGET_MAX_BODIES = 34;
/** 暴走の吹き飛ばし後に一時的に限界判定を猶予する秒数 */
export const OVERDRIVE_GRACE_SECONDS = 2.2;
/** 生まれた直後の星を限界判定から外す秒数 */
export const LIMIT_GRACE_SECONDS = 1.1;
/** 限界を越えている間の基本熱上昇（毎秒） */
export const HEAT_RISE_BASE = 17;
/** 限界を越えている星が 2 個目以降、1 個ごとに追加される熱上昇（毎秒） */
export const HEAT_RISE_PER_EXTRA_BODY = 1.6;
/** 限界超過による追加熱上昇の上限（毎秒） */
export const HEAT_RISE_EXTRA_CAP = 18;
/** 限界を越えていない間の基本冷却（毎秒） */
export const HEAT_COOL_BASE = 15;
/** 熱が本気になり始める経過秒（最初の 45 秒はゆるやか） */
export const HEAT_RAMP_START_SECONDS = 45;
/** 時間経過による熱上昇の最大倍率増分（後半 3 分に向けて +1.0 倍） */
export const HEAT_TIME_PRESSURE_MAX = 0.5;

// ───────── カードゲージと間隔（最重要パラメータ）─────────
/** n 枚目のカードを出すのに必要なゲージ量（1〜8 枚目） */
export const CARD_GAUGE_NEEDS: readonly number[] = [11, 30, 58, 96, 138, 184, 232, 282];
/** 9 枚目以降、1 枚ごとに増える必要ゲージ量 */
export const CARD_GAUGE_EXTRA_STEP = 54;
/** 手で撃った星の合体で増えるゲージ量 */
export const GAUGE_HAND_MERGE = 1.0;
/** 手の連鎖の n 段目で増えるゲージ量の上限 */
export const GAUGE_HAND_CHAIN_CAP = 3;
/** 自動の合体（砲台・雨・磁石のみ）で増えるゲージ量 */
export const GAUGE_AUTO_MERGE = 0.12;
/** ブラックホール爆発・大技で増えるゲージ量 */
export const GAUGE_MAJOR_EVENT = 3;
/** カード間の最短間隔の基本秒数（どの人も 12 秒未満にならない下限） */
export const CARD_MIN_INTERVAL_BASE = 12;
/** カードを 1 枚取るごとに最短間隔へ足す秒数 */
export const CARD_MIN_INTERVAL_PER_PICK = 1.0;
/** 最短間隔の上限（秒） */
export const CARD_MIN_INTERVAL_CAP = 20;
/** 最長間隔の自動補助が始まる経過秒（前のカードから） */
export const CARD_ASSIST_START_SECONDS = 25;
/** 最長間隔の上限（秒。ここで必ず満タンになる） */
export const CARD_ASSIST_END_SECONDS = 35;
/** 1 枚目の自動補助が始まる経過秒 */
export const FIRST_CARD_ASSIST_START_SECONDS = 10;
/** 1 枚目が必ず出る上限秒（15 秒以内を保証） */
export const FIRST_CARD_ASSIST_END_SECONDS = 14.5;
/** 満タン＋最短経過後に合体が来ない場合の自動発火猶予（秒） */
export const CARD_READY_FORCE_GRACE_SECONDS = 1.2;
/** 締めの前に新しいカードを出さない残り秒数 */
export const CARD_END_BLOCK_SECONDS = 8;
/** カード選択で時間切れになるまでの実時間（秒） */
export const CARD_CHOOSE_SECONDS = 6.0;
/** 星がこの数を越えたら候補 3 枚のうち 2 枚を減らすカードにする */
export const CARD_CROWD_REDUCE_THRESHOLD = 45;
/** 自由枠の選び方（上から順に試す。数は累積の確率）: 進化がそろう札・育っている組の札・持っている札・残り全部 */
export const CARD_COMPLETE_CHANCE = 0.75;
export const CARD_FOCUS_CHANCE = 0.86;
export const CARD_OWNED_CHANCE = 0.93;
/** 「必ず 1 枚は減らす」の枠を、育っている組の札にする確率 */
export const CARD_REDUCE_FOCUS_CHANCE = 0.75;

// ───────── 強化カード 8 種＋進化 4 種 ─────────
/** 自動砲台 Lv1〜3 の基数 */
export const TURRET_COUNT: readonly number[] = [0, 1, 2, 3];
/** 自動砲台 Lv1〜3 の発射間隔（秒） */
export const TURRET_INTERVAL: readonly number[] = [0, 0.5, 0.44, 0.38];
/** 自動砲台が輪の上を回る角速度（rad/s） */
export const TURRET_ORBIT_SPEED = 0.55;
/** 自動砲台が配置される半径（px） */
export const TURRET_RADIUS = 385;
/** 進化「衛星要塞」の砲台数 */
export const FORTRESS_TURRET_COUNT = 6;
/** 進化「衛星要塞」の発射間隔（秒） */
export const FORTRESS_TURRET_INTERVAL = 0.34;
/** 進化「衛星要塞」の追尾弾の発射間隔（秒） */
export const FORTRESS_MISSILE_INTERVAL = 0.8;
/** 進化「衛星要塞」の追尾弾の同時発射数 */
export const FORTRESS_MISSILE_COUNT = 6;

/** 星の雨 Lv1〜3 の間隔（秒） */
export const RAIN_INTERVAL: readonly number[] = [0, 8, 7, 5.5];
/** 星の雨 Lv1〜3 の 1 回に降る星の数 */
export const RAIN_COUNT: readonly number[] = [0, 18, 28, 42];
/** 星の雨の 1 粒ごとの時間ずらし（秒、重なり防止） */
export const RAIN_STAGGER_SECONDS = 0.035;
/** 星の雨を取った直後に最初の雨が降るまでの待ち（秒） */
export const RAIN_PICK_DELAY = 0.7;

/** 回転光線 Lv1〜3 の本数 */
export const LASER_COUNT: readonly number[] = [0, 1, 2, 4];
/** 回転光線 Lv1〜3 の 1 周にかかる秒数 */
export const LASER_PERIOD: readonly number[] = [0, 3.2, 2.5, 2.2];
/** 回転光線 Lv1〜3 の太さ（論理 px） */
export const LASER_WIDTH: readonly number[] = [0, 14, 16, 26];
/** 回転光線の内側半径（px、中層〜限界付近の小さい星をしっかり刈り取る） */
export const LASER_INNER_RADIUS = 205;
/** 回転光線で壊した時の点の倍率（Lv1〜3） */
export const LASER_DESTROY_BONUS: readonly number[] = [1, 3, 3.6, 4.6];
/** 回転光線の外側半径（px） */
export const LASER_OUTER_RADIUS = 370;
/** 進化「星光の扇」の光線発射の最小間隔（秒） */
export const STARFAN_COOLDOWN = 0.22;
/** 進化「星光の扇」の光線が届く内側半径（px） */
export const STARFAN_INNER_RADIUS = 95;
/** 進化「星光の扇」の光線の当たり幅（px） */
export const STARFAN_BEAM_HALF_WIDTH = 28;

/** 追尾弾 Lv1〜3 の発射間隔（秒） */
export const MISSILE_INTERVAL: readonly number[] = [0, 1.9, 1.7, 1.5];
/** 追尾弾 Lv1〜3 の同時発射数 */
export const MISSILE_COUNT: readonly number[] = [0, 2, 4, 6];
/** 追尾弾 Lv1〜3 の爆発半径（px。当たった所のまわりも一緒にはじける） */
export const MISSILE_BLAST_RADIUS: readonly number[] = [0, 42, 58, 84];
/** 追尾弾の飛行速度（px/s） */
export const MISSILE_SPEED = 560;
/** 追尾弾の最大旋回角速度（rad/s） */
export const MISSILE_TURN_RATE = 10;
/** 追尾弾の当たり判定半径（px） */
export const MISSILE_HIT_RADIUS = 14;
/** 追尾弾の最大寿命（秒） */
export const MISSILE_MAX_LIFE = 2.2;
/** 追尾弾を取った直後に最初の斉射が出るまでの待ち（秒） */
export const MISSILE_PICK_DELAY = 0.35;

/** 重力磁石 Lv1〜3 の引き寄せ隙間上限（px） */
export const MAGNET_RANGE: readonly number[] = [0, 85, 130, 185];
/** 重力磁石 Lv1〜3 の引き寄せ加速度（px/s²） */
export const MAGNET_ACCEL: readonly number[] = [0, 2400, 3200, 4200];
/** スナップショットに出す磁石リンクの最大本数（画面の見やすさ用） */
export const MAGNET_LINK_CAP = 12;

// ───────── ブラックホール ─────────
/** カードなし時の最初のブラックホール出現時刻（秒） */
export const HOLE_FIRST_TIME = 45;
/** 吸込穴 Lv0〜3 ごとの出現間隔（秒） */
export const HOLE_INTERVAL: readonly number[] = [40, 25, 22, 20];
/** 進化「暴食の穴」での出現間隔（秒） */
export const DEVOUR_HOLE_INTERVAL = 18;
/** 吸込穴 Lv0〜3 ごとの範囲倍率 */
export const HOLE_RANGE_MULT: readonly number[] = [1.0, 1.05, 1.3, 1.35];
/** 吸込穴 Lv0〜3 ごとの同時出現数 */
export const HOLE_SIMULTANEOUS_COUNT: readonly number[] = [1, 1, 1, 2];
/** 吸込穴を取った直後に次の穴が開くまでの最大待ち（秒） */
export const HOLE_PICK_DELAY = 0.8;
/** ブラックホールが開く演出の秒数 */
export const HOLE_OPENING_SECONDS = 0.4;
/** ブラックホールが吸い込む秒数（通常） */
export const HOLE_EATING_SECONDS = 4.0;
/** 進化「暴食の穴」で吸い込む秒数（合計約 10 秒で大爆発） */
export const DEVOUR_EATING_SECONDS = 9.3;
/** 進化「暴食の穴」で穴へ降り注ぐ雨の間隔（秒） */
export const DEVOUR_RAIN_INTERVAL = 0.11;
/** ブラックホールが爆発前にためる秒数 */
export const HOLE_COLLAPSING_SECONDS = 0.3;
/** ブラックホールの初期本体半径（px） */
export const HOLE_BASE_RADIUS = 30;
/** ブラックホールの初期吸い寄せ半径（px） */
export const HOLE_BASE_PULL_RADIUS = 215;
/** ブラックホールの中心吸い寄せ加速度（px/s²） */
export const HOLE_PULL_ACCEL = 3200;
/** ブラックホールの吸い寄せ渦巻き加速度（px/s²） */
export const HOLE_SWIRL_ACCEL = 850;
/** ブラックホール連打 1 回ごとの拡大率（+8%） */
export const HOLE_MASH_GROWTH = 1.08;
/** ブラックホールが 1 個食べるごとの拡大率（+2%） */
export const HOLE_EAT_GROWTH = 1.02;
/** ブラックホールの最大拡大倍率（画面を埋め尽くさない上限） */
export const HOLE_MAX_SCALE = 2.1;
/** ブラックホールの初期吸い込み上限 Tier */
export const HOLE_START_MAX_TIER: Tier = 2;
/** ブラックホールの最大吸い込み上限 Tier */
export const HOLE_CAP_MAX_TIER: Tier = 7;
/** 連打の強さ frenzy の 1 回の増分 */
export const HOLE_FRENZY_ADD = 0.32;
/** 連打の強さ frenzy の毎秒減衰 */
export const HOLE_FRENZY_DECAY = 1.3;
/** ブラックホール爆発の 1 個あたり倍率増分（×(1 + 0.1n)） */
export const HOLE_BURST_MULT_PER_EAT = 0.1;
/** ブラックホール爆発の最大倍率（×4） */
export const HOLE_BURST_MULT_MAX = 4.0;
/** ブラックホール爆発で 3 個以上食べた時の熱低下 */
export const HOLE_BURST_COOL_HEAT = 16;
/** ブラックホールが消えた後の山落ち着かせ猶予（秒、限界越え損を防ぐ） */
export const HOLE_POST_GRACE_SECONDS = 1.0;

// ───────── 大技ボタン「重力崩壊」（slam）─────────
/** 大技の発動に必要なチャージ量 */
export const SLAM_MAX_CHARGE = 25;
/** 手の合体 1 回でたまる大技チャージ基本量（3 分で 4〜7 回発動するペース） */
export const SLAM_CHARGE_HAND_BASE = 0.55;
/** 自動合体 1 回でたまる大技チャージ量 */
export const SLAM_CHARGE_AUTO = 0.16;
/** 大技の発動継続秒数 */
export const SLAM_ACTIVE_SECONDS = 1.8;
/** 大技発動時の即座の熱低下 */
export const SLAM_HEAT_DROP = 35;
/** 大技発動中の毎秒追加冷却 */
export const SLAM_COOL_PER_SECOND = 14;
/** 大技発動中の核重力倍率 */
export const SLAM_GRAVITY_MULT = 2.8;
/** 大技発動中に同じ星を引き寄せる隙間上限（px） */
export const SLAM_PULL_RANGE = 280;
/** 大技発動中に同じ星を引き寄せる加速度（px/s²） */
export const SLAM_PULL_ACCEL = 4800;
/** 大技発動中の合体得点倍率（熱 0 でも得にする） */
export const SLAM_SCORE_MULT = 1.6;
/** 大技発動時の即座のボーナス点（盤面が空でも損をしない最低保証） */
export const SLAM_ACTIVATE_BONUS = 2500;

// ───────── 虹の彗星 ─────────
/** 虹の彗星が来る最短間隔（秒） */
export const COMET_INTERVAL_MIN = 12.0;
/** 虹の彗星が来る最長間隔（秒） */
export const COMET_INTERVAL_MAX = 15.0;
/** 虹の彗星の当たり半径（Tier2 の大きさ = 25px） */
export const COMET_RADIUS = 25;
/** 虹の彗星が同じ星をまとめて合体させる半径（px） */
export const COMET_CHAIN_RADIUS = 190;
/** 虹の彗星がまとめて合体させる最大個数 */
export const COMET_MAX_GROUP = 4;
/** 虹の彗星の衝撃波の半径（px） */
export const COMET_SHOCK_RADIUS = 190;
/** 虹の彗星の衝撃波の初速（px/s） */
export const COMET_SHOCK_IMPULSE = 140;

// ───────── カード定義一覧 ─────────
/** 全 8 枚のカード ID と種類・進化の相方 */
export const CARD_META: Readonly<
  Record<CardId, Readonly<{ kind: 'grow' | 'reduce'; partner: CardId; evolution: EvolutionId }>>
> = {
  rapid: { kind: 'grow', partner: 'magnet', evolution: 'gatling' },
  turret: { kind: 'grow', partner: 'missile', evolution: 'fortress' },
  multi: { kind: 'grow', partner: 'laser', evolution: 'starfan' },
  rain: { kind: 'grow', partner: 'hole', evolution: 'devour' },
  laser: { kind: 'reduce', partner: 'multi', evolution: 'starfan' },
  missile: { kind: 'reduce', partner: 'turret', evolution: 'fortress' },
  magnet: { kind: 'reduce', partner: 'rapid', evolution: 'gatling' },
  hole: { kind: 'reduce', partner: 'rain', evolution: 'devour' },
};

/** 全 4 つの進化と必要な 2 枚の組 */
export const EVOLUTION_PAIRS: readonly Readonly<{ id: EvolutionId; a: CardId; b: CardId }>[] = [
  { id: 'gatling', a: 'rapid', b: 'magnet' },
  { id: 'fortress', a: 'turret', b: 'missile' },
  { id: 'devour', a: 'rain', b: 'hole' },
  { id: 'starfan', a: 'multi', b: 'laser' },
];

// ───────── 流れ（時間ごとの星の数・点の値打ち）─────────
/** [経過秒, 値] の折れ線 */
export type Curve = readonly (readonly [number, number])[];
/** 星がこの数より少ない時だけ、外から小雨のように星が足される（盤面を空にしない） */
export const FLOOR_CURVE: Curve = [
  [0, 0], [12, 10], [30, 21], [45, 29], [60, 34], [90, 43], [120, 50], [150, 56], [165, 68], [180, 84],
];
/** 小雨の 1 粒ごとの最小間隔（秒） */
export const DRIZZLE_INTERVAL = 0.25;
/** 足りない数がこれだけあるごとに、小雨が 1 倍ずつ強くなる（上限つき） */
export const DRIZZLE_DEFICIT = 6;
export const DRIZZLE_MAX_BOOST = 5;
/** 小雨の Tier の割合（同じ星ばかりだとすぐ消えるので散らす） */
export const DRIZZLE_WEIGHTS: readonly number[] = [0.5, 0.33, 0.14, 0.03];
/** 合体・破壊の点の値打ち。後半ほど同じ 1 回が大きい */
export const SCORE_SCALE_CURVE: Curve = [
  [0, 1], [45, 1], [75, 1.2], [120, 1.7], [150, 2.3], [180, 3.3],
];
/** 盤面の混み具合（星を詰めた時の推定半径）の詰まり率 */
export const PACKING = 0.8;
/** 小雨が止まる推定半径（px）。これ以上は足さない */
export const DRIZZLE_FILL_MAX = 290;

// ───────── 星の大群 ─────────
/** 予告の秒数 */
export const SWARM_WARN_SECONDS = 1.5;
/** 大群が来る時刻（降り始める秒）。最後は 3:00 まで降り続ける */
export const SWARM_TIMES: readonly number[] = [34, 80, 110, 150];
/** 時刻のゆらぎ（±秒）。最後の大群はずらさない */
export const SWARM_TIME_JITTER = 2.5;
/** 各大群が降り切った時の、盤面の星の数の目安。後ろほど多い */
export const SWARM_TARGET_BODIES: readonly number[] = [50, 66, 78, 88];
/** 武器のレベル合計 1・進化 1 つごとに増やす数（武器が育つほど来る星も増える） */
export const SWARM_PER_LEVEL = 1;
export const SWARM_PER_EVOLUTION = 4;
/** 大きい星で盤面が狭い時も、詰めた時の推定半径がこれを越えない（px。限界は 320） */
export const SWARM_FILL_MAX = 300;
/** 大群が降り切った時に、盤面がこの数を越えないようにする */
export const SWARM_MAX_BODIES = 96;
/** 大群が来ても最低これだけは降る */
export const SWARM_MIN_COUNT = 24;
/** 降っている時間（秒） */
export const SWARM_FALL_SECONDS: readonly number[] = [2.4, 3.4, 4.2, 4.2];
/** 降り終わってから「大群」が終わった事にするまで（秒） */
export const SWARM_SETTLE_SECONDS = 2;
/** 大群の星の速さ（px/s） */
export const SWARM_SPEED = 430;
/** 各大群の Tier の割合（降る所のまわりと同じ星は避けるので、すぐには消えずに積み上がる） */
export const SWARM_WEIGHTS: readonly (readonly number[])[] = [
  [0.42, 0.34, 0.24],
  [0.36, 0.31, 0.23, 0.1],
  [0.33, 0.29, 0.23, 0.12, 0.03],
  [0.37, 0.31, 0.23, 0.09],
];
/** 降る所のまわり（px）に同じ星が 1 個あるごとに、その Tier を選びにくくする強さ */
export const FALL_VARIETY_RADIUS = 78;
export const FALL_VARIETY = 2.5;
/** 一方向から来る大群の扇の半分の角（rad） */
export const SWARM_ARC_HALF = 0.75;
/** 大群の星は、降ってからこの秒数（最短・最長）は自分からは合体しない（手の星・続いている連鎖・彗星・大技とは合体する）。あふれる → 刈り取る、の山を作る */
export const SWARM_SLEEP_MIN = 4;
export const SWARM_SLEEP_MAX = 9;
/** 手から始まった合体が起きると、縁からこの距離の大群の星が目を覚ます（px） */
export const SWARM_WAKE_RADIUS = 26;
/** 目を覚ますまでの遅れ（秒。波のように広がる） */
export const SWARM_WAKE_DELAY = 0.07;
/** 大群の間の連打 1 回ではじける星の数 */
export const SWARM_TAP_POPS = 1;
/** 連打ではじけた星の誘爆の深さ */
export const SWARM_TAP_DEPTH = 1;
/** 最後の 30 秒の中で、もう一度どっと来る時刻（秒） */
export const FINAL_SURGE_TIMES: readonly number[] = [158, 168];

// ───────── 誘爆（壊した星の隣の大群の星がはじける）─────────
/** 隣とみなす隙間（px） */
export const BLAST_GAP = 16;
/** 1 段ごとの遅れ（秒） */
export const BLAST_DELAY = 0.06;
/** 武器のレベルごとの誘爆の深さ */
export const BLAST_DEPTH: readonly number[] = [0, 1, 2, 3];
/** 進化した武器の誘爆の深さ */
export const BLAST_DEPTH_EVOLVED = 4;
/** 1 tick に壊す星の上限（同じ瞬間に何十個も鳴らさず、ジッパーのように続けて壊す） */
export const MAX_DESTROY_PER_TICK = 2;
/** 続けて壊すほど点が上がる。1 個ごとの増分・上限・切れるまでの秒 */
export const REAP_STEP = 0.05;
export const REAP_MAX = 2.5;
export const REAP_WINDOW = 0.9;
/** まとめて壊した時に合計を出す最小の数 */
export const BLAST_SHOW_COUNT = 5;
/** 減らす武器で壊した星 1 個でたまるカードゲージ */
export const GAUGE_DESTROY = 0.2;
/** 減らす武器で壊した星 1 個でたまる大技 */
export const SLAM_CHARGE_DESTROY = 0.12;

// ───────── ボス星 ─────────
/** 予告の秒数 */
export const BOSS_WARN_SECONDS = 2;
/** 現れる時刻（予告の始まり、秒） */
export const BOSS_TIMES: readonly number[] = [57, 128];
export const BOSS_TIME_JITTER = 2;
/** 居る時間（秒） */
export const BOSS_STAY_SECONDS: readonly number[] = [15, 16];
/** 半径（px） */
export const BOSS_RADIUS: readonly number[] = [92, 118];
/** 中心の距離: 現れる所 → 迫り切った所（px） */
export const BOSS_START_DISTANCE = 590;
export const BOSS_END_DISTANCE: readonly number[] = [255, 270];
/** 出てきてすぐ画面に入るまでの秒 */
export const BOSS_ENTER_SECONDS = 1.6;
export const BOSS_ENTER_DISTANCE = 430;
/** 固さの土台と、武器のレベル・進化ごとの増え方 */
export const BOSS_HP: readonly number[] = [470, 1000];
export const BOSS_HP_PER_LEVEL = 0.12;
export const BOSS_HP_PER_EVOLUTION = 0.3;
/** 攻撃の強さ */
export const BOSS_DMG_HAND = 8;
export const BOSS_DMG_HAND_PER_TIER = 3;
export const BOSS_DMG_AUTO = 4;
export const BOSS_DMG_FALL = 1.5;
export const BOSS_DMG_TAP = 4;
export const BOSS_DMG_MISSILE = 14;
export const BOSS_DMG_LASER_PER_SECOND = 75;
export const BOSS_DMG_STARFAN = 16;
export const BOSS_DMG_HOLE_PER_SECOND = 22;
export const BOSS_DMG_MERGE = 1.2;
/** 大技は最大の固さのこの割合を一気に削る */
export const BOSS_DMG_SLAM_RATIO = 0.28;
/** 手の星がボスへ吸い寄せられる距離（縁から、px）と加速度 */
export const BOSS_ATTRACT_RANGE = 90;
export const BOSS_ATTRACT_ACCEL = 2600;
/** 削った 1 ごとにたまる点と、割れた時の土台の点 */
export const BOSS_BANK_PER_DAMAGE: readonly number[] = [5000, 8000];
export const BOSS_BREAK_SCORE: readonly number[] = [8000000, 32000000];
/** 割れる直前のため（秒） */
export const BOSS_BREAKING_SECONDS = 0.35;
/** 割れた時に巻き込む半径（px）と最大の Tier */
export const BOSS_BREAK_RADIUS = 420;
export const BOSS_BREAK_MAX_TIER: Tier = 4;
/** 割れた時の熱の低下・大技とゲージのたまり */
export const BOSS_BREAK_COOL = 45;
export const BOSS_BREAK_SLAM = 6;
/** 割れなかった時に上がる熱 */
export const BOSS_ESCAPE_HEAT = 32;
/** 当たった合図を出す最小の間隔（tick） */
export const BOSS_HIT_EVERY_TICKS = 5;

// ───────── 手の連打・大技・助け ─────────
/** 押し直した時、待ちのこの割合が過ぎていればすぐ撃てる（連打する人は押しっぱなしより速い） */
export const MASH_READY_RATIO = 0.4;
/** 大技のたまりの上限（毎秒）。早くたまりすぎず、3 分で 5〜7 回 */
export const SLAM_CHARGE_RATE_CAP = 0.9;
/** 熱がこれを越えたら助けが入る */
export const MERCY_HEAT = 55;
/** 助け: 大技が毎秒これだけ余分にたまる */
export const MERCY_SLAM_PER_SECOND = 1.6;
/** 助け: 穴が来る時計がこの倍で進む */
export const MERCY_HOLE_SPEED = 2.5;
/** 熱がこれを越えると上がり方がゆるむ（危ない、の時間を長く見せる） */
export const HEAT_SOFT_START = 62;
export const HEAT_SOFT_RATIO = 0.45;
/** 大技の間、離れた同じ星を 1 組ずつ引き合わせる間隔（tick）と、まとめる最大の Tier */
export const SLAM_MERGE_EVERY_TICKS = 4;
export const SLAM_MERGE_MAX_TIER: Tier = 4;

// ───────── 最初の 10 秒 ─────────
/** 初めの 3 連鎖で、画面が 1 度はじける。連鎖が無い人も、この秒を過ぎた最初の手の合体ではじける */
export const OPENING_BURST_FALLBACK_SECONDS = 7;
export const OPENING_BURST_POINTS = 30000;
/** はじけた後に降る星の数 */
export const OPENING_SHOWER_COUNT = 16;
/** 大群が来た時、穴がこの秒以内に来る予定なら早めて刈り取らせる */
export const HOLE_SYNC_WINDOW = 16;
export const HOLE_SYNC_DELAY = 4.2;
/** 締めで吸った星は 1 個ごとに点が上がる（増分・上限） */
export const FINALE_STREAK_STEP = 0.08;
export const FINALE_STREAK_MAX = 5;
/** 締めの点の土台の倍率 */
export const FINALE_SCALE = 16;

// ───────── 狙う人へのご褒美 ─────────
/** 撃った星がそのまま同じ星に当たり続けると、連鎖の数が続いていく。次に当てるまでの猶予（秒） */
export const AIM_COMBO_SECONDS = 1.5;
/** はずすと、続いていた数がこれだけ減る（連射の弾は飛んでいる間に相手が消える事もあるので、0 には戻さない） */
export const AIM_COMBO_MISS = 1;
/** 手の狙いの弾は、飛びながらこの距離の中の同じ星へ少し曲がる（px と px/s²）。近くを狙えば当たる */
export const HAND_ASSIST_RANGE = 95;
export const HAND_ASSIST_ACCEL = 1500;
/** 連射砲が育つと、押しっぱなしの弾も全部この距離まで曲がる（Lv0〜3、px） */
export const RAPID_HOMING_RANGE: readonly number[] = [0, 70, 130, 190];
/** 暴食の穴の爆発の最大倍率（ふつうの穴は HOLE_BURST_MULT_MAX） */
export const DEVOUR_BURST_MULT_MAX = 9;
/** 続きとして数える上限（ここからは盤面の連鎖だけで伸びる） */
export const AIM_COMBO_MAX = 12;
/** 自動の合体の点の割合（手で起こした合体より小さい） */
export const AUTO_MERGE_SCORE_RATIO = 0.35;
/** 三方弾の脇の弾の最大の Tier（重い星だけが増えて盤面が空くのを防ぐ） */
export const MULTI_SIDE_MAX_TIER: Tier = 1;
/** 締めの点に、割ったボス・進化 1 つごとに足す倍率 */
export const FINALE_PER_FEAT = 1.2;
/** 重力磁石があると、大群の星が早く目を覚ます（Lv0〜3 の割合） */
export const MAGNET_SLEEP_RATIO: readonly number[] = [1, 0.5, 0.3, 0.15];
/** 合体で生まれた星が次に合体できるまでの間（秒）。連鎖が「ポン・ポン・ポン」と目で追える速さになる */
export const MERGE_BEAT_SECONDS = 0.09;
/** 連鎖が眠っている大群を巻き込んで続く段の上限（1 発で全部は消えない） */
export const SWARM_CHAIN_REACH = 4;
/** 大群が降っている間、削られた分を足し続ける速さの上限（毎秒） */
export const SWARM_REFILL_PER_SECOND = 36;
/** 減らす武器・誘爆の点は、手で当て続けている数で上がる（土台と、続き 1 ごとの増分・上限）。見ているだけの人の点が伸びすぎない */
export const REAP_HAND_BASE = 0.25;
export const REAP_HAND_STEP = 0.2;
export const REAP_HAND_MAX = 2.3;
/** 前に狙った弾からこの角（rad）以上ねらいを変えた弾か、押し直した弾だけを「狙った弾」とする。置きっぱなしの指では続かない */
export const AIM_RETARGET_RAD = 0.3;
/** 手の合体の点も、狙って当て続けている数で上がる（土台・続き 1 ごと・上限） */
export const HAND_SCORE_BASE = 0.4;
export const HAND_SCORE_STEP = 0.18;
export const HAND_SCORE_MAX = 1.9;

// ───────── 大技のしめ・彗星の選び方・ゲージの見え方 ─────────
/** 大技の終わりに、この Tier 以上の星は押しつぶされて点になる。Tier8 は超新星になる */
export const SLAM_CRUSH_MIN_TIER: Tier = 5;
/** つぶれ始めるまでの残り秒と、1 個ごとの間隔（tick） */
export const SLAM_CRUSH_AT_SECONDS = 0.6;
export const SLAM_CRUSH_EVERY_TICKS = 10;
/** つぶした時の点の倍率 */
export const SLAM_CRUSH_MULT = 3;
/** 彗星がまとめて合体させる最大の Tier。これより大きい星に当たった時は、まわりでいちばん多い小さい星を選ぶ */
export const COMET_MAX_TIER: Tier = 4;
/** ゲージは最短の間隔に合わせて伸びる（早くたまりすぎて「満タンのまま待つ」を長く見せない）。最短のこの割合の所で満タンになれる */
export const GAUGE_PACE_RATIO = 0.94;
/** 吸込穴のレベルごとに、吸った星の点が上がる（Lv0〜3） */
export const HOLE_LEVEL_SCORE: readonly number[] = [1, 1.3, 1.8, 2.3];
/** 重力機関砲の弾で起こした合体の点の倍率 */
export const GATLING_SCORE_MULT = 2;
/** 進化した瞬間、盤面の同じ星が全部引き合う（大技と同じ動きがただで 1 回。秒） */
export const EVOLVE_COLLAPSE_SECONDS = 1.5;
/** 穴は、吸い終わってからこの秒数は残るように開く（締めの前に盤面を空にしない） */
export const HOLE_END_MARGIN = 5;
/** 連鎖の合計を出すのは、後半はこの段から（小さい連鎖が続く時に数字で埋めない） */
export const CHAIN_SHOW_FROM: Curve = [[0, 2], [30, 2], [60, 4]];
/** 連鎖の合計どうしの最短の間（秒）。前より大きい連鎖だけは割り込める */
export const CHAIN_SHOW_GAP = 0.35;
/** 最初のはじけが起きる最後の秒（触らずに始めた人に、ずっと後で出さない） */
export const OPENING_BURST_UNTIL_SECONDS = 20;
/** 暴走するたびに、混み合いで熱が上がり始める数をこれだけゆるめる（続けて不利にならない）と、その上限 */
export const OVERDRIVE_RELIEF_BODIES = 8;
export const OVERDRIVE_RELIEF_MAX = 24;
/** 最後の大群（2:48〜0:00）だけは、削られた分を足す速さと埋める深さをもっと上げる */
export const FINAL_REFILL_PER_SECOND = 60;
export const FINAL_FILL_MAX = 312;
/** 大技・進化で、眠っている星が起きていく波の速さ（px/s） */
export const WAKE_WAVE_SPEED = 700;
/** 候補の 3 枚目を、まだ 1 度も見せていない札から選ぶ割合 */
export const CARD_FRESH_CHANCE = 0.6;
