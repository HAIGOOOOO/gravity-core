/**
 * 新アーケード（3 分版）の全実録音オーディオ・カタログ。
 * - 合体音 3 案（A: ガラス玉・ビー玉 / B: 木や竹のポコポコ / C: 硬貨・メダルのジャラッ）× 1〜8 連鎖
 * - 大きい星に下に足す短い「ドン」（merge_sub。高さは下げない）
 * - 全ゲーム効果音・UI 音・穴うなりループ・4 層同期 BGM（C メジャー・124 BPM）
 */

export type AudioExt = 'ogg' | 'm4a';
export type MergeProposal = 'a' | 'b' | 'c';

export type MergeProposalInfo = Readonly<{
  id: MergeProposal;
  name: string;
  shortName: string;
  tagline: string;
  materials: string;
}>;

export const MERGE_PROPOSALS: readonly MergeProposalInfo[] = [
  {
    id: 'a',
    name: '案 A: ガラス玉・ビー玉',
    shortName: 'A ガラス玉',
    tagline: '硬質で澄んだ「パチッ・キラッ」。毎秒 8 回の連射でも粒が立ち、高連鎖で水晶のように弾ける。',
    materials: '実録ガラス衝突音 + ワイングラス短核 + ベルツリー単音（CC0）',
  },
  {
    id: 'b',
    name: '案 B: 木と竹のポコポコ',
    shortName: 'B 木・竹',
    tagline: '小気味よく跳ねる「ポコッ・カッ」。疲れにくく温かみがあり、リズムに溶けて中毒性が高い。',
    materials: '実録コルク栓ポップ + クラベス + ウッドブロック + マリンバ / バラフォン / シロフォン（CC0）',
  },
  {
    id: 'c',
    name: '案 C: 硬貨・メダルのジャラッ',
    shortName: 'C 硬貨・メダル',
    tagline: 'ご褒美感の強い「チャリン・ジャラッ」。連鎖が伸びるほどメダルゲームの大当たり感が爆発する。',
    materials: '実録コイン衝突音 + 金属トレイ小物 + アゴゴベル + タンバリン単ジングル（CC0）',
  },
];

export type ArcadeSoundGroup = 'merge' | 'weapon' | 'hole' | 'climax' | 'card' | 'status' | 'ui' | 'bgm';

export type VoiceGroup =
  | 'merge'
  | 'merge_sub'
  | 'shot_hand'
  | 'shot_auto'
  | 'land'
  | 'laser'
  | 'explosion'
  | 'hole_eat'
  | 'hole_mash'
  | 'finale_eat'
  | 'default';

export type ArcadeSoundSlotId =
  | 'merge_a_c1'
  | 'merge_a_c2'
  | 'merge_a_c3'
  | 'merge_a_c4'
  | 'merge_a_c5'
  | 'merge_a_c6'
  | 'merge_a_c7'
  | 'merge_a_c8'
  | 'merge_b_c1'
  | 'merge_b_c2'
  | 'merge_b_c3'
  | 'merge_b_c4'
  | 'merge_b_c5'
  | 'merge_b_c6'
  | 'merge_b_c7'
  | 'merge_b_c8'
  | 'merge_c_c1'
  | 'merge_c_c2'
  | 'merge_c_c3'
  | 'merge_c_c4'
  | 'merge_c_c5'
  | 'merge_c_c6'
  | 'merge_c_c7'
  | 'merge_c_c8'
  | 'merge_sub'
  | 'shot_hand'
  | 'shot_auto'
  | 'land'
  | 'laser_sizzle'
  | 'missile_launch'
  | 'explosion'
  | 'magnet_pull'
  | 'comet_hit'
  | 'hole_open'
  | 'hole_eat'
  | 'hole_mash'
  | 'hole_collapse'
  | 'hole_burst'
  | 'hole_hum'
  | 'slam_ready'
  | 'slam_cast'
  | 'supernova'
  | 'overdrive'
  | 'chain_end'
  | 'gauge_ready'
  | 'card_offer'
  | 'card_pick'
  | 'evolve'
  | 'over_limit_start'
  | 'over_limit_end'
  | 'danger_pulse'
  | 'last_ten'
  | 'countdown_tick'
  | 'finale_start'
  | 'finale_eat'
  | 'game_over'
  | 'ui_button'
  | 'ui_hover'
  | 'ui_start'
  | 'bgm_l1'
  | 'bgm_l2'
  | 'bgm_l3'
  | 'bgm_l4';

export type ArcadeSlotSpec = Readonly<{
  id: ArcadeSoundSlotId;
  label: string;
  group: ArcadeSoundGroup;
  stems: readonly string[];
  gain: number;
  priority: number;
  cooldownMs: number;
  voiceGroup: VoiceGroup;
  loop?: boolean;
  duckBgm?: boolean;
}>;

function makeMergeSlots(proposal: MergeProposal, prefixLabel: string): ArcadeSlotSpec[] {
  const notes = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6'] as const;
  const gains = [0.84, 0.87, 0.90, 0.93, 0.96, 0.99, 1.02, 1.06] as const;
  const out: ArcadeSlotSpec[] = [];
  for (let i = 1; i <= 8; i++) {
    const id = `merge_${proposal}_c${i}` as ArcadeSoundSlotId;
    const stems =
      i <= 3
        ? [`merge_${proposal}_c${i}_a`, `merge_${proposal}_c${i}_b`]
        : [`merge_${proposal}_c${i}`];
    out.push({
      id,
      label: `${prefixLabel} ${i}連鎖 (${notes[i - 1]})`,
      group: 'merge',
      stems,
      gain: gains[i - 1]!,
      priority: 6 + Math.min(2, Math.floor(i / 3)),
      cooldownMs: 32,
      voiceGroup: 'merge',
    });
  }
  return out;
}

export const ARCADE_SOUND_SLOTS: readonly ArcadeSlotSpec[] = [
  ...makeMergeSlots('a', '案A ガラス玉'),
  ...makeMergeSlots('b', '案B 木・竹'),
  ...makeMergeSlots('c', '案C 硬貨・メダル'),
  {
    id: 'merge_sub',
    label: '大星の下支え「ドン」',
    group: 'merge',
    stems: ['merge_sub_a', 'merge_sub_b'],
    gain: 0.72,
    priority: 5,
    cooldownMs: 55,
    voiceGroup: 'merge_sub',
  },
  // 武器・操作
  {
    id: 'shot_hand',
    label: '撃つ（手・軽快）',
    group: 'weapon',
    stems: ['shot_hand_a', 'shot_hand_b'],
    gain: 0.26,
    priority: 2,
    cooldownMs: 55,
    voiceGroup: 'shot_hand',
  },
  {
    id: 'shot_auto',
    label: '自動発射（さらに小さく）',
    group: 'weapon',
    stems: ['shot_auto_a', 'shot_auto_b'],
    gain: 0.15,
    priority: 1,
    cooldownMs: 130,
    voiceGroup: 'shot_auto',
  },
  {
    id: 'land',
    label: '着地（軽い接触）',
    group: 'weapon',
    stems: ['land_a', 'land_b'],
    gain: 0.30,
    priority: 1,
    cooldownMs: 80,
    voiceGroup: 'land',
  },
  {
    id: 'laser_sizzle',
    label: '回転光線（焼ける音）',
    group: 'weapon',
    stems: ['laser_sizzle_a', 'laser_sizzle_b'],
    gain: 0.56,
    priority: 4,
    cooldownMs: 70,
    voiceGroup: 'laser',
  },
  {
    id: 'missile_launch',
    label: '追尾弾・発射',
    group: 'weapon',
    stems: ['missile_launch'],
    gain: 0.52,
    priority: 4,
    cooldownMs: 110,
    voiceGroup: 'default',
  },
  {
    id: 'explosion',
    label: '追尾弾・爆発 / 刈り取り',
    group: 'weapon',
    stems: ['explosion_a', 'explosion_b'],
    gain: 0.68,
    priority: 5,
    cooldownMs: 65,
    voiceGroup: 'explosion',
  },
  {
    id: 'magnet_pull',
    label: '重力磁石・引き寄せ',
    group: 'weapon',
    stems: ['magnet_pull'],
    gain: 0.48,
    priority: 4,
    cooldownMs: 220,
    voiceGroup: 'default',
  },
  {
    id: 'comet_hit',
    label: '虹の彗星・まとめ合体',
    group: 'weapon',
    stems: ['comet_hit'],
    gain: 0.92,
    priority: 8,
    cooldownMs: 140,
    voiceGroup: 'default',
  },
  // ブラックホール
  {
    id: 'hole_open',
    label: '穴・開く',
    group: 'hole',
    stems: ['hole_open'],
    gain: 0.84,
    priority: 8,
    cooldownMs: 250,
    voiceGroup: 'default',
  },
  {
    id: 'hole_eat',
    label: '穴・吸う（吸うほど上昇）',
    group: 'hole',
    stems: ['hole_eat_a', 'hole_eat_b'],
    gain: 0.64,
    priority: 5,
    cooldownMs: 48,
    voiceGroup: 'hole_eat',
  },
  {
    id: 'hole_mash',
    label: '穴・連打',
    group: 'hole',
    stems: ['hole_mash_a', 'hole_mash_b'],
    gain: 0.66,
    priority: 5,
    cooldownMs: 45,
    voiceGroup: 'hole_mash',
  },
  {
    id: 'hole_collapse',
    label: '穴・ため（爆発前 0.3秒）',
    group: 'hole',
    stems: ['hole_collapse'],
    gain: 0.86,
    priority: 9,
    cooldownMs: 200,
    voiceGroup: 'default',
  },
  {
    id: 'hole_burst',
    label: '穴・大爆発',
    group: 'hole',
    stems: ['hole_burst'],
    gain: 1.0,
    priority: 10,
    cooldownMs: 250,
    voiceGroup: 'default',
    duckBgm: true,
  },
  {
    id: 'hole_hum',
    label: '穴・うなり（連続）',
    group: 'hole',
    stems: ['hole_hum'],
    gain: 0.36,
    priority: 3,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
  // 大技・山場
  {
    id: 'slam_ready',
    label: '大技・満タン通知',
    group: 'climax',
    stems: ['slam_ready'],
    gain: 0.82,
    priority: 8,
    cooldownMs: 300,
    voiceGroup: 'default',
  },
  {
    id: 'slam_cast',
    label: '大技・ためと炸裂',
    group: 'climax',
    stems: ['slam_cast'],
    gain: 1.0,
    priority: 10,
    cooldownMs: 300,
    voiceGroup: 'default',
    duckBgm: true,
  },
  {
    id: 'supernova',
    label: '超新星',
    group: 'climax',
    stems: ['supernova'],
    gain: 1.04,
    priority: 10,
    cooldownMs: 400,
    voiceGroup: 'default',
    duckBgm: true,
  },
  {
    id: 'overdrive',
    label: '暴走（熱 100 吹き飛ばし）',
    group: 'climax',
    stems: ['overdrive'],
    gain: 0.94,
    priority: 9,
    cooldownMs: 300,
    voiceGroup: 'default',
    duckBgm: true,
  },
  {
    id: 'chain_end',
    label: '大連鎖フィニッシュ',
    group: 'climax',
    stems: ['chain_end'],
    gain: 0.72,
    priority: 6,
    cooldownMs: 180,
    voiceGroup: 'default',
  },
  // カード・進化
  {
    id: 'gauge_ready',
    label: 'カードゲージ満タン',
    group: 'card',
    stems: ['gauge_ready'],
    gain: 0.76,
    priority: 7,
    cooldownMs: 300,
    voiceGroup: 'default',
  },
  {
    id: 'card_offer',
    label: 'カードが出る',
    group: 'card',
    stems: ['card_offer'],
    gain: 0.84,
    priority: 9,
    cooldownMs: 250,
    voiceGroup: 'default',
  },
  {
    id: 'card_pick',
    label: 'カードを選ぶ',
    group: 'card',
    stems: ['card_pick'],
    gain: 0.86,
    priority: 9,
    cooldownMs: 150,
    voiceGroup: 'default',
  },
  {
    id: 'evolve',
    label: '進化（金のカード）',
    group: 'card',
    stems: ['evolve'],
    gain: 0.98,
    priority: 10,
    cooldownMs: 300,
    voiceGroup: 'default',
    duckBgm: true,
  },
  // 危険・時間・締め・結果
  {
    id: 'over_limit_start',
    label: '限界超過（スマホ可聴帯）',
    group: 'status',
    stems: ['over_limit_start'],
    gain: 0.78,
    priority: 8,
    cooldownMs: 400,
    voiceGroup: 'default',
  },
  {
    id: 'over_limit_end',
    label: '限界回復',
    group: 'status',
    stems: ['over_limit_end'],
    gain: 0.54,
    priority: 5,
    cooldownMs: 400,
    voiceGroup: 'default',
  },
  {
    id: 'danger_pulse',
    label: '危険警告パルス（1〜2.5kHz）',
    group: 'status',
    stems: ['danger_pulse'],
    gain: 0.68,
    priority: 7,
    cooldownMs: 380,
    voiceGroup: 'default',
  },
  {
    id: 'last_ten',
    label: '残り 10 秒アラート',
    group: 'status',
    stems: ['last_ten'],
    gain: 0.94,
    priority: 9,
    cooldownMs: 500,
    voiceGroup: 'default',
    duckBgm: true,
  },
  {
    id: 'countdown_tick',
    label: '残り 10 秒カウント刻み',
    group: 'status',
    stems: ['countdown_tick'],
    gain: 0.78,
    priority: 8,
    cooldownMs: 400,
    voiceGroup: 'default',
  },
  {
    id: 'finale_start',
    label: '締め・開始（0:00 吸い込み）',
    group: 'status',
    stems: ['finale_start'],
    gain: 0.86,
    priority: 9,
    cooldownMs: 300,
    voiceGroup: 'default',
  },
  {
    id: 'finale_eat',
    label: '締め・1 個ずつ上昇',
    group: 'status',
    stems: ['finale_eat'],
    gain: 0.76,
    priority: 7,
    cooldownMs: 38,
    voiceGroup: 'finale_eat',
  },
  {
    id: 'game_over',
    label: '結果ファンファーレ',
    group: 'status',
    stems: ['game_over'],
    gain: 0.94,
    priority: 10,
    cooldownMs: 500,
    voiceGroup: 'default',
  },
  // UI
  {
    id: 'ui_button',
    label: 'ボタン押下',
    group: 'ui',
    stems: ['ui_button'],
    gain: 0.56,
    priority: 5,
    cooldownMs: 40,
    voiceGroup: 'default',
  },
  {
    id: 'ui_hover',
    label: 'ボタンホバー',
    group: 'ui',
    stems: ['ui_hover'],
    gain: 0.28,
    priority: 2,
    cooldownMs: 60,
    voiceGroup: 'default',
  },
  {
    id: 'ui_start',
    label: 'ゲーム開始',
    group: 'ui',
    stems: ['ui_start'],
    gain: 0.84,
    priority: 8,
    cooldownMs: 200,
    voiceGroup: 'default',
  },
  // BGM 4 層（C メジャー・124 BPM・8 小節シームレスループ）
  {
    id: 'bgm_l1',
    label: 'BGM 層1: 0:00〜 リズム隊',
    group: 'bgm',
    stems: ['bgm_l1'],
    gain: 0.58,
    priority: 10,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
  {
    id: 'bgm_l2',
    label: 'BGM 層2: 0:45〜 ベース＆ハープ',
    group: 'bgm',
    stems: ['bgm_l2'],
    gain: 0.58,
    priority: 10,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
  {
    id: 'bgm_l3',
    label: 'BGM 層3: 1:30〜 メロディ',
    group: 'bgm',
    stems: ['bgm_l3'],
    gain: 0.56,
    priority: 10,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
  {
    id: 'bgm_l4',
    label: 'BGM 層4: 2:30〜 最終 30 秒クライマックス',
    group: 'bgm',
    stems: ['bgm_l4'],
    gain: 0.60,
    priority: 10,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
];

export const ARCADE_SLOT_MAP: Readonly<Record<ArcadeSoundSlotId, ArcadeSlotSpec>> = Object.fromEntries(
  ARCADE_SOUND_SLOTS.map((s) => [s.id, s]),
) as Record<ArcadeSoundSlotId, ArcadeSlotSpec>;

export const ALL_ARCADE_STEMS: readonly string[] = ARCADE_SOUND_SLOTS.flatMap((s) => s.stems);

export const BGM_LAYER_STEMS = ['bgm_l1', 'bgm_l2', 'bgm_l3', 'bgm_l4'] as const;

export function mergeSlotId(proposal: MergeProposal, chain: number): ArcadeSoundSlotId {
  const c = Math.max(1, Math.min(8, Math.round(Number.isFinite(chain) ? chain : 1)));
  return `merge_${proposal}_c${c}` as ArcadeSoundSlotId;
}

/** ブラウザ再生対応に応じて .ogg / .m4a の優先順を返す（iPhone Safari は .m4a 優先）。 */
export function preferredAudioExtensions(): readonly [AudioExt, AudioExt] {
  try {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const a = document.createElement('audio');
      if (a && typeof a.canPlayType === 'function') {
        const ogg = a.canPlayType('audio/ogg; codecs="vorbis"');
        const m4a = a.canPlayType('audio/mp4; codecs="mp4a.40.2"');
        if (!ogg && m4a) return ['m4a', 'ogg'];
        if (ogg === 'probably') return ['ogg', 'm4a'];
        if (m4a === 'probably') return ['m4a', 'ogg'];
      }
    }
  } catch {
    // テスト環境・非ブラウザ環境は既定値へ
  }
  return ['ogg', 'm4a'];
}

/** ルート画面と dev/*.html の両方から正しい public/audio/arcade/ 基準 URL を解決する。 */
export function resolveArcadeAudioBaseUrl(href?: string, pathname?: string): string {
  const curHref = href ?? (typeof window !== 'undefined' ? window.location.href : 'http://localhost/');
  const curPath = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const inDev = /(?:^|\/)dev\/[^/]*$/.test(curPath);
  const rel = inDev ? '../audio/arcade/' : './audio/arcade/';
  try {
    return new URL(rel, curHref).toString();
  } catch {
    return rel;
  }
}

export function arcadeStemUrl(stem: string, ext: AudioExt, baseUrl: string): string {
  return `${baseUrl}${stem}.${ext}`;
}

/** URL クエリ `?merge=a|b|c` から合体案を読む（既定は案 A）。 */
export function resolveMergeProposalFromUrl(search?: string): MergeProposal {
  const raw = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  try {
    const params = new URLSearchParams(raw);
    const val = (params.get('merge') ?? '').trim().toLowerCase();
    if (val === 'a' || val === 'b' || val === 'c') return val;
  } catch {
    // ignore
  }
  return 'a';
}

/** URL クエリ `?bgm=0` で BGM を既定オフにできる（持ち主の聴き比べ用）。 */
export function resolveBgmEnabledFromUrl(search?: string): boolean {
  const raw = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  try {
    const params = new URLSearchParams(raw);
    const val = (params.get('bgm') ?? '').trim().toLowerCase();
    if (val === '0' || val === 'off' || val === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}
