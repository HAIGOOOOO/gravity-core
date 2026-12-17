// ゲームの数値はすべてここに置く。他のファイルに数値を直接書かない。
// 値を変えたら TUNING.md に 1 行残す。変更できるのはリーダーだけ。
//
// ルールの形（2026-10-08 に「軌道に乗せる」型から変更）:
//   外側の輪から撃った天体が核へ落ち、核のまわりに積もる。同じ階級が触れたら合体する。
//   積もった山が限界リングを越えている間だけ熱量が上がり、100 で終了。

export const TICK_HZ = 120;
export const DT = 1 / TICK_HZ;
export const MAX_FRAME_SECONDS = 0.05;
export const MAX_STEPS_PER_FRAME = 6;

// 盤面（論理座標。中心が (0, 0)、一辺 960）
export const BOARD_SIZE = 960;
export const CORE_RADIUS = 44;
/** 限界リング。積もった天体の外側の端がここを越えると熱量が上がる */
export const LIMIT_RADIUS = 320;
/** 射出リング。撃つ天体の中心が置かれる半径 */
export const LAUNCH_RADIUS = 425;
/** これより内側の押下は照準にしない（角度が不安定なため） */
export const AIM_MIN_RADIUS = 60;
/**
 * 撃つ位置の角度を、目に見えないだけ（425px の輪で約 0.04px）ずらす。
 * 角度がちょうど 0（真右）だと出る位置も速さも y がぴったり 0 になり、天体が x 軸の一列に並んだまま崩れず
 * 12〜16 秒で限界を越えた（ほかの向きは sin・cos の小さな誤差で崩れる）。どの向きから撃っても同じ遊びにするため。
 */
export const LAUNCH_SYMMETRY_NUDGE = 1e-4;

// 重力と動き
/** 核へ向かう加速度。距離によらず一定（積もった山が安定するように） */
export const GRAVITY = 1500;
/** 空中での減速（毎秒の割合） */
export const AIR_DAMPING = 0.5;
/** 何かに触れている間の減速（毎秒の割合）。転がり続けるのを止める */
export const CONTACT_DAMPING = 5;
/** 触れていて、これより遅ければ止める */
export const SLEEP_SPEED = 4;
/** 重なりを解消する計算の繰り返し回数 */
export const SOLVER_ITERATIONS = 8;
/** この距離までの隙間は「触れている」とみなす */
export const CONTACT_SLOP = 0.6;

// 射出
/** タップだけのときに、核へまっすぐ落とす速さ */
export const DROP_SPEED = 260;
/** 引っぱって投げるときの速さの範囲 */
export const SPEED_MIN = 200;
export const SPEED_MAX = 620;
export const DRAG_MIN_PX = 24;
export const DRAG_MAX_PX = 150;
export const LAUNCH_COOLDOWN = 0.5;
export const LAUNCH_OVERLAP_MARGIN = 2;

// 合体
/** 合体で生まれた天体が、元の大きさから本来の大きさへ育つ時間（秒）。急に押しのけないため */
export const GROW_SECONDS = 0.12;

// 天体（添字が Tier）
export const TIER_COUNT = 9;
export const TIER_NAMES = [
  '小粒子',
  '隕石',
  '小惑星',
  '衛星',
  '小型惑星',
  '惑星',
  '巨大惑星',
  '恒星前駆体',
  '恒星級天体',
] as const;
export const TIER_RADIUS = [14, 19, 25, 32, 41, 52, 66, 82, 100] as const;
/** その Tier の 2 体が合体したときの基礎点。[8] は超新星 */
export const TIER_BASE_SCORE = [100, 220, 480, 1000, 2100, 4400, 9200, 19000, 45000] as const;
export const TIER_COLOR = [
  '#83D9FF',
  '#5CA8FF',
  '#8F89FF',
  '#A38BFF',
  '#E18DE6',
  '#FFA978',
  '#FFB45E',
  '#FFD66B',
  '#FFF2B2',
] as const;

// 熱量
export const HEAT_START = 0;
export const HEAT_MAX = 100;
/** 限界リングを越えた天体がある間の上昇（毎秒） */
export const HEAT_RISE_PER_SECOND = 22;
/** 越えた天体がない間の下降（毎秒） */
export const HEAT_COOL_PER_SECOND = 14;
/** 撃った直後・生まれた直後の天体を、限界の判定から外す時間（秒） */
export const LIMIT_GRACE_SECONDS = 1.2;
/** 超新星で下がる熱量 */
export const HEAT_SUPERNOVA = 40;
/** 安定 | 上昇 | 過熱 | 臨界 の境目 */
export const HEAT_STATE_LIMITS = [25, 50, 75] as const;

// 連鎖
/** 合体で生まれた天体が、この時間内にまた合体すると連鎖 */
export const CHAIN_WINDOW_SECONDS = 2.5;
/**
 * 連鎖の見えない猶予（秒）。期限（chainUntilTick）を少し過ぎた合体も連鎖に数える。
 * 画面の期限は変えない。「ぎりぎり間に合った」と感じる側に倒すため（docs/手応え.md 4 章）
 */
export const CHAIN_GRACE_SECONDS = 0.085;
export const CHAIN_STEP = 0.5;
export const CHAIN_MULT_MAX = 3.0;

// 次の天体（到達した最高 Tier が minBest 以上のときの確率。下の行が優先）
export const QUEUE_SIZE = 3;
export const QUEUE_TABLE = [
  { minBest: 0, weights: [0.7, 0.3] },
  { minBest: 2, weights: [0.45, 0.35, 0.2] },
  { minBest: 3, weights: [0.35, 0.3, 0.2, 0.15] },
  { minBest: 4, weights: [0.3, 0.25, 0.2, 0.15, 0.1] },
] as const;

/** 開始時に核の上（画面の真上側）に置いてある天体。最初の 1 射で合体を見せるため */
export const START_BODY = { tier: 0, angle: -Math.PI / 2 } as const;

// 予測
export const PREDICT_SECONDS = 1.6;
export const PREDICT_SAMPLE_SECONDS = 0.025;

// 表示（render/ effects/ が参照する）
export const TRAIL_SECONDS = 0.35;
export const TRAIL_POINTS = 16;
export const PARTICLE_CAP = 400;
export const FLOAT_TEXT_CAP = 12;
export const GAMEOVER_SECONDS = 0.55;

// 音（audio/ が参照する）
/** 同時に鳴らす音の上限 */
export const AUDIO_MAX_VOICES = 12;
/** 着地音は、この秒数の間に LAND_SOUND_MAX 回まで */
export const LAND_SOUND_WINDOW_SECONDS = 0.25;
export const LAND_SOUND_MAX = 4;
/** 設定の音量 100 のときの全体音量 */
export const AUDIO_MASTER_GAIN = 0.8;

export const DPR_CAP = 2;

// ---- 時間を止める・遅くする（ヒットストップとスロー。演出の側が頼み、進行役が上限をかける） ----
/** これより遅い速さは「止まっている」と数える */
export const TIME_STOP_BELOW = 0.05;
/** 続けて止めてよい長さ（秒）。超えたら、下の長さだけ必ず ふつうの速さに戻す */
export const HITSTOP_MAX_SECONDS = 0.15;
export const HITSTOP_RECOVER_SECONDS = 0.08;
/** スローの一番遅い速さと、続けてよい長さ（秒）。超えたら、下の長さだけ ふつうに戻す */
export const SLOWMO_MIN_SCALE = 0.2;
export const SLOWMO_MAX_SECONDS = 3;
export const SLOWMO_RECOVER_SECONDS = 0.5;

// ───────── 重力操作の試作（dev/gravity-lab.html）─────────
// 既定では無効。createSimulation の第 3 引数を渡したときだけ効く。
// ここの値は「既定値」で、見本ページのスライダーがその場で上書きする。

// 握る: 押している間、山にかかる重力が外向きになってふくらむ。離すと締まり、同じ天体が寄る。
/** 握っている間、山を外へ押す加速度 */
export const GRIP_SWELL_ACCEL = 520;
/** 握っている間の山の減速（毎秒の割合）。ふくらむ速さの上限 = 加速度 ÷ これ */
export const GRIP_DRAG = 6;
/** 握り続けられる最長の秒数。越えたら自動で離す（無限にふくらまないように） */
export const GRIP_MAX_HOLD_SECONDS = 1.4;
/** 握っている間に上がる熱量（毎秒）。握りの代償 */
export const GRIP_HEAT_PER_SECOND = 26;
/** 離した後、締まっている時間（秒）。この間は同じ天体が引き合い、熱量は冷めない */
export const GRIP_SQUEEZE_SECONDS = 0.8;
/** 締まっている間の、核への重力の倍率 */
export const GRIP_SQUEEZE_GRAVITY = 1.4;
/** これより短い握り（溜めの割合）は、離しても締まらない。溜め 0 の連打を代償なしの圧縮にしない（10/18 審査 1） */
export const GRIP_MIN_CHARGE = 0.15;
/** 締まっている間、同じ Tier どうしが引き合う加速度 */
export const GRIP_PULL_ACCEL = 1400;
/** 最長まで握ったときに、同じ Tier が引き合う隙間の上限（短く握るとこれより狭い） */
export const GRIP_PULL_RANGE = 80;
/** 外側の端がこの半径を越えた天体は、それ以上は外へ押さない */
export const GRIP_SWELL_LIMIT_RADIUS = 310; // 限界リング（320）の内側。ふくらむだけで熱量が上がらないように（10/18 審査 2）
/** 握っている間と締まっている間の、山の天体の速さの上限（挟まれた天体が盤面の外まで弾かれないように） */
export const GRIP_BODY_SPEED_CAP = 420;

// 井戸: 盤面に数秒だけ効く 2 つ目の引力点を置く。
/** 井戸の引く加速度の最大（撃った天体に対して） */
export const WELL_ACCEL = 3000;
/** 井戸が届く距離 */
export const WELL_RADIUS = 240;
/** 井戸の中心付近で力をなだらかにする距離（震えないように） */
export const WELL_SOFT_RADIUS = 34;
/** 井戸の中心付近にいる天体の減速（毎秒の割合）。行ったり来たりを止める */
export const WELL_CORE_DAMPING = 7;
/** 井戸が効く秒数 */
export const WELL_SECONDS = 4;
/** 消える前に力を弱めていく秒数（山が急に跳ねないように） */
export const WELL_FADE_SECONDS = 0.6;
/** 積もった山が井戸に引かれる割合（撃った天体を 1 として） */
export const WELL_PILE_FACTOR = 0.25; // 1 だと山が持ち上がって限界を越え、使うほど不利だった（10/18 審査 4）
/** 井戸の持ち数の上限と、開始時の数 */
export const WELL_MAX_CHARGES = 2;
export const WELL_START_CHARGES = 1;
/** 合体を何回すると井戸が 1 個たまるか。井戸の代償（回数制） */
export const WELL_MERGES_PER_CHARGE = 3;
/** 井戸がある間に上がる熱量（毎秒）。既定は 0（ある間は冷めないだけ） */
export const WELL_HEAT_PER_SECOND = 0;

// 渦: 重力に横向きの成分を足して、山を核のまわりに回す。
// 全体を同じだけ回しても、丸い盤面では何も変わらない。そこで「限界リングに近い天体ほど強く流す」形にして、
// 山の高い所だけが横へ流れて低い所へ落ちるようにしている。
/** 限界リングの位置で、流れが目指す横向きの速さ（回転が最大のとき） */
export const VORTEX_SPEED = 260;
/** 限界リングの位置での横向きの加速度の上限。重力の 0.6 倍くらいを越えると、天体が隣を乗り越え始める */
export const VORTEX_ACCEL = 1100;
/** 限界リングからこの深さまで流れが届く（それより内側の天体は流されない） */
export const VORTEX_DEPTH = 170;
/** 流れが届かない内側にも効かせる割合（1 にすると全体が同じ強さで回る。比べる用で、既定は 0） */
export const VORTEX_INNER_FACTOR = 0;
/** 天体の横向きの速さが、流れの速さへ近づく強さ（毎秒の割合） */
export const VORTEX_FOLLOW = 8;
/** 押してから回転が最大になるまでの秒数 */
export const VORTEX_SPIN_UP_SECONDS = 0.25;
/** 離してから回転が止まるまでの秒数（惰性。すぐには止まらない） */
export const VORTEX_SPIN_DOWN_SECONDS = 0.9;
/** 回転が最大のときに上がる熱量（毎秒）。回転の強さに比例する。渦の代償 */
export const VORTEX_HEAT_PER_SECOND = 18;

// ワンポチの 2 つ（10/19 持ち主「追加ギミックはワンポチで」「特定のタイミングで離すと演出」）
// 重力弾: 押している間に満ち引きするゲージが満タンの瞬間に離すと、着いた所で同じ天体を引き寄せる。
/** 重力弾が同じ天体を引き寄せる隙間の上限 */
export const CHARGED_PULL_RANGE = 200;
/** 重力弾が引き寄せる加速度 */
export const CHARGED_PULL_ACCEL = 3000;
/** 重力弾が引き寄せ続ける秒数 */
export const CHARGED_PULL_SECONDS = 0.9;
// 崩壊: 合体でためて、満タンなら核をタップ。山全体が締まり、同じ天体が寄り、熱量が下がる。
/** 崩壊がたまる量。合体 1 回で 1、連鎖 n の合体で n たまる */
export const BURST_MAX = 12;
export const COLLAPSE_SECONDS = 1.2;
/** 崩壊の間、同じ天体が引き合う隙間の上限 */
export const COLLAPSE_PULL_RANGE = 160;
/** 崩壊の間の、核への重力の倍率 */
export const COLLAPSE_GRAVITY = 1.8;
/** 崩壊の間に熱量が下がる速さ（毎秒） */
export const COLLAPSE_COOL_PER_SECOND = 30;

/** 重力操作で山が動いている間、限界の判定に持たせる幅（判定がちらつかないように） */
export const LIMIT_HYSTERESIS = 5;

// ───────── 特殊天体（2026-12-05。docs/RULES.md 「特殊天体」）─────────
// 待ち行列に混ざって来る。撃つ操作は普通の天体と同じ（ワンポチ）。
/** この投数（それまでに撃った数）以上で、待ち行列の最後に足す時だけ抽選する。最初の特殊は早くて 9 投目 */
export const SPECIAL_FIRST_DRAW = 5;
/** 前の特殊天体を足してから、この数だけ普通の天体を足すまで次を出さない（待ち行列に 2 つ並ばない） */
export const SPECIAL_MIN_GAP = 6;
/** 足すたびに特殊天体になる確率 */
export const SPECIAL_CHANCE = 0.1;
/** この連鎖数以上を出すと、次に足せる時は必ず特殊天体（ごほうび） */
export const SPECIAL_REWARD_CHAIN = 4;
/** 種類の重み（ブラックホール・彗星・パルサー） */
export const SPECIAL_WEIGHTS = { blackHole: 40, comet: 35, pulsar: 25 } as const;
/** 熱量がこの値以上なら、パルサーの重みを SPECIAL_PULSAR_HOT_FACTOR 倍 */
export const SPECIAL_PULSAR_HOT_HEAT = 50;
export const SPECIAL_PULSAR_HOT_FACTOR = 2;
/** 当たりの大きさ（TIER_RADIUS の添字）。見た目の大きさもこれ */
export const SPECIAL_TIER = { blackHole: 2, comet: 0, pulsar: 1 } as const;

/** ブラックホール: 着いてから開いている秒数 */
export const BLACK_HOLE_SECONDS = 2.4;
/** 開いたブラックホールを動かさない直し（2026-12-05）。ルールの指紋を変え、直す前の記録を「ルールが違う」にするための版 */
export const BLACK_HOLE_ANCHOR_REVISION = 1;
/** 吸い寄せる範囲（中心からの距離） */
export const BLACK_HOLE_RANGE = 250;
/** 中心近くの吸い寄せの強さ（px/秒²）。範囲の端では BLACK_HOLE_EDGE_FACTOR 倍に弱まる */
export const BLACK_HOLE_ACCEL = 2600;
export const BLACK_HOLE_EDGE_FACTOR = 0.3;
/** ブラックホールの渦巻き接線加速度（中心に近いほど強く渦を巻いて吸い込む） */
export const BLACK_HOLE_SWIRL_ACCEL = 680;
/** 触れたらこの Tier 以下を飲み込む（得点なし） */
export const BLACK_HOLE_SWALLOW_MAX_TIER = 1;
/** 同じ穴に小天体を 3 個集めると、閉じる瞬間に 1 回だけ核を冷やす */
export const BLACK_HOLE_COOL_COUNT = 3;
export const BLACK_HOLE_COOL_HEAT = 18;

/** 虹の彗星: 着弾合体時の連鎖誘発衝撃波の届く半径と速度補正 */
export const COMET_SHOCK_RADIUS = 190;
export const COMET_SHOCK_IMPULSE = 140;

/** パルサー: 着いてから脈を打つまでの秒数 */
export const PULSAR_FUSE_SECONDS = 0.35;
/** 脈で下がる熱量 */
export const PULSAR_HEAT = 30;
/** 脈の瞬間に周囲の天体をリズムよく押し出してから再衝突させる半径と初速 */
export const PULSAR_KICK_RADIUS = 240;
export const PULSAR_KICK_IMPULSE = 135;
/** 脈の後、山が締まっている秒数。この間は撃てない（代償） */
export const PULSAR_SQUEEZE_SECONDS = 0.9;
/** 締まっている間の核の重力の倍率 */
export const PULSAR_SQUEEZE_GRAVITY = 2.6;
/** 締まっている間、同じ Tier どうしがこの隙間まで引き合う */
export const PULSAR_PULL_RANGE = 110;
export const PULSAR_PULL_ACCEL = 2400;

/** 超新星の余波: 周囲の天体を揺さぶって連鎖を誘う衝撃半径と初速 */
export const SUPERNOVA_SHOCK_RADIUS = 320;
export const SUPERNOVA_SHOCK_IMPULSE = 210;

// ───────── ワンポチ新ギミック「重力崩壊コア・パルス」（2026-12-16）─────────
// 合体・連鎖で核へチャージが溜まり、満タンで核タップ／Space 発動。
// 短時間スロー＋強力な重力パルスで盤面を一気に締め、ドミノ連鎖合体と大幅な熱量低下を起こす。
/** 発動に必要なチャージ量（合体 +1、連鎖 n 段目で +n、超新星 +5、特殊天体発動 +2） */
export const CORE_PULSE_MAX_CHARGE = 10;
/** 発動している秒数 */
export const CORE_PULSE_SECONDS = 1.15;
/** 発動瞬間に一気に下がる核熱量 */
export const CORE_PULSE_HEAT_DROP = 35;
/** 発動中に毎秒追加で冷える核熱量 */
export const CORE_PULSE_COOL_PER_SECOND = 16;
/** 発動中の共鳴合体 1 回ごとの追加熱量低下 */
export const CORE_PULSE_RESONANCE_HEAT = 4;
/** 発動中の核への重力倍率 */
export const CORE_PULSE_GRAVITY_MULT = 3.2;
/** 発動中、同じ Tier どうしが引き合う隙間の最大（論理 px） */
export const CORE_PULSE_PULL_RANGE = 175;
/** 発動中、同じ Tier どうしが引き合う加速度（px/秒²） */
export const CORE_PULSE_PULL_ACCEL = 3200;
/** 核タップで発動する判定半径（AIM_MIN_RADIUS = 60 より内側なので照準と競合しない） */
export const CORE_PULSE_TAP_RADIUS = 58;
/** 特殊天体の発動で溜まるチャージ量 */
export const CORE_PULSE_SPECIAL_CHARGE = 2;
/** 超新星で溜まるチャージ量 */
export const CORE_PULSE_SUPERNOVA_CHARGE = 5;

// ───────── 圧と逆転（2026-12-05 見直し。docs/RULES.md「圧と逆転」）─────────
// 測ると、上手い打ち方は 10 分たっても半分以上が終わらず、山場（危ない→持ち直す）が少なかった。
// そこで投げるほど核が熱くなりやすくし（圧）、連鎖で核が冷えるようにした（逆転の手段）。
/** この投数ごとに圧が 1 段上がる */
export const PRESSURE_STEP_LAUNCHES = 60;
/** 圧の段の上限 */
export const PRESSURE_MAX_STAGE = 6;
/** 圧 1 段ごとに、限界を越えている間の上がり方に足す熱量（毎秒） */
export const PRESSURE_RISE_PER_STAGE = 3;
/** 圧 1 段ごとに、越えていない間の冷え方から引く熱量（毎秒） */
export const PRESSURE_COOL_PER_STAGE = 1.5;
/** 連鎖の合体で下がる熱量 = これ × (連鎖 − 1)。連鎖 1（ただの合体）では下がらない */
export const HEAT_CHAIN_COOL = 4;
