/**
 * 新アーケード（3 分版・2 周目）の全実録音オーディオ・カタログ。
 * - 合体音 3 案（A: ガラスの玉 / B: 木と竹 / C: 硬貨・メダル）× 1〜8 連鎖
 * - 大群 3 種・ボス星 6 種・点の粒きらめき・主役の穴・3 段大技
 * - 5 層同期 BGM（4 層展開 ＋ ボス戦＆終盤の熱い打楽器層）
 */

export type AudioExt = 'ogg' | 'm4a';
export type MergeProposal = 'a' | 'b' | 'c';

export type MergeProposalInfo = Readonly<{
  id: MergeProposal;
  name: string;
  shortName: string;
  tagline: string;
}>;

export const MERGE_PROPOSALS: readonly MergeProposalInfo[] = [
  {
    id: 'a',
    name: 'A　ガラスの玉',
    shortName: 'A ガラスの玉',
    tagline: '澄んだ「パチン・キラン」。すき通る星らしさ。',
  },
  {
    id: 'b',
    name: 'B　木と竹',
    shortName: 'B 木と竹',
    tagline: '弾む「ポコッ・コンッ」。連打でも疲れにくい。',
  },
  {
    id: 'c',
    name: 'C　硬貨・メダル',
    shortName: 'C 硬貨・メダル',
    tagline: 'ご褒美の「チャリン・ジャラッ」。大当たり感。',
  },
];

export type ArcadeSoundGroup = 'merge' | 'weapon' | 'hole' | 'climax' | 'swarm' | 'boss' | 'card' | 'status' | 'ui' | 'bgm';

export type VoiceGroup =
  | 'merge'
  | 'merge_sub'
  | 'shot_hand'
  | 'shot_auto'
  | 'land'
  | 'laser'
  | 'explosion'
  | 'score_grain'
  | 'hole_eat'
  | 'hole_mash'
  | 'boss_hit'
  | 'boss_crack'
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
  | 'score_grain'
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
  | 'swarm_warn'
  | 'swarm_start'
  | 'swarm_end'
  | 'boss_warn'
  | 'boss_appear'
  | 'boss_hit'
  | 'boss_crack'
  | 'boss_break'
  | 'boss_escape'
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
  | 'bgm_l4'
  | 'bgm_l5';

export type ArcadeSlotSpec = Readonly<{
  id: ArcadeSoundSlotId;
  label: string;
  group: ArcadeSoundGroup;
  stems: readonly string[];
  gain: number;
  priority: number;
  cooldownMs: number;
  voiceGroup: VoiceGroup;
  hero?: boolean;
  loop?: boolean;
  duckBgm?: boolean;
  duckSupport?: boolean;
}>;

function makeMergeSlots(proposal: MergeProposal, prefixLabel: string): ArcadeSlotSpec[] {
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
      label: `${prefixLabel} ${i}連鎖`,
      group: 'merge',
      stems,
      gain: gains[i - 1]!,
      priority: 7 + Math.min(2, Math.floor(i / 3)),
      cooldownMs: 34,
      voiceGroup: 'merge',
      hero: true,
    });
  }
  return out;
}

export const ARCADE_SOUND_SLOTS: readonly ArcadeSlotSpec[] = [
  ...makeMergeSlots('a', 'A ガラスの玉'),
  ...makeMergeSlots('b', 'B 木と竹'),
  ...makeMergeSlots('c', 'C 硬貨・メダル'),
  {
    id: 'merge_sub',
    label: '大きい星の下支えドン',
    group: 'merge',
    stems: ['merge_sub_a', 'merge_sub_b'],
    gain: 0.72,
    priority: 6,
    cooldownMs: 60,
    voiceGroup: 'merge_sub',
    hero: true,
  },
  // 武器・操作・点の粒
  {
    id: 'shot_hand',
    label: '撃つ（手）',
    group: 'weapon',
    stems: ['shot_hand_a', 'shot_hand_b'],
    gain: 0.24,
    priority: 2,
    cooldownMs: 60,
    voiceGroup: 'shot_hand',
  },
  {
    id: 'shot_auto',
    label: '自動発射',
    group: 'weapon',
    stems: ['shot_auto_a', 'shot_auto_b'],
    gain: 0.13,
    priority: 1,
    cooldownMs: 145,
    voiceGroup: 'shot_auto',
  },
  {
    id: 'land',
    label: '着地',
    group: 'weapon',
    stems: ['land_a', 'land_b'],
    gain: 0.26,
    priority: 1,
    cooldownMs: 90,
    voiceGroup: 'land',
  },
  {
    id: 'laser_sizzle',
    label: '回転光線（焼ける音）',
    group: 'weapon',
    stems: ['laser_sizzle_a', 'laser_sizzle_b'],
    gain: 0.40,
    priority: 4,
    cooldownMs: 110,
    voiceGroup: 'laser',
  },
  {
    id: 'missile_launch',
    label: '追尾弾・発射',
    group: 'weapon',
    stems: ['missile_launch'],
    gain: 0.42,
    priority: 4,
    cooldownMs: 130,
    voiceGroup: 'default',
  },
  {
    id: 'explosion',
    label: '追尾弾・爆発',
    group: 'weapon',
    stems: ['explosion_a', 'explosion_b'],
    gain: 0.46,
    priority: 5,
    cooldownMs: 105,
    voiceGroup: 'explosion',
  },
  {
    id: 'score_grain',
    label: '点の粒・吸い込みきらめき',
    group: 'weapon',
    stems: ['score_grain_a', 'score_grain_b'],
    gain: 0.30,
    priority: 3,
    cooldownMs: 50,
    voiceGroup: 'score_grain',
  },
  {
    id: 'magnet_pull',
    label: '重力磁石・引き寄せ',
    group: 'weapon',
    stems: ['magnet_pull'],
    gain: 0.44,
    priority: 4,
    cooldownMs: 240,
    voiceGroup: 'default',
  },
  {
    id: 'comet_hit',
    label: '虹の彗星・まとめ合体',
    group: 'weapon',
    stems: ['comet_hit'],
    gain: 0.90,
    priority: 8,
    cooldownMs: 140,
    voiceGroup: 'default',
    hero: true,
  },
  // ブラックホール（主役）
  {
    id: 'hole_open',
    label: '穴・開く',
    group: 'hole',
    stems: ['hole_open'],
    gain: 0.88,
    priority: 9,
    cooldownMs: 250,
    voiceGroup: 'default',
    hero: true,
  },
  {
    id: 'hole_eat',
    label: '穴・吸う（吸うほど上昇）',
    group: 'hole',
    stems: ['hole_eat_a', 'hole_eat_b'],
    gain: 0.72,
    priority: 6,
    cooldownMs: 48,
    voiceGroup: 'hole_eat',
    hero: true,
  },
  {
    id: 'hole_mash',
    label: '穴・連打の手応え',
    group: 'hole',
    stems: ['hole_mash_a', 'hole_mash_b'],
    gain: 0.62,
    priority: 6,
    cooldownMs: 62,
    voiceGroup: 'hole_mash',
    hero: true,
  },
  {
    id: 'hole_collapse',
    label: '穴・ため → 無音の一瞬',
    group: 'hole',
    stems: ['hole_collapse'],
    gain: 0.92,
    priority: 10,
    cooldownMs: 200,
    voiceGroup: 'default',
    hero: true,
  },
  {
    id: 'hole_burst',
    label: '穴・大爆発と点の雨',
    group: 'hole',
    stems: ['hole_burst'],
    gain: 1.04,
    priority: 10,
    cooldownMs: 250,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
    duckSupport: true,
  },
  {
    id: 'hole_hum',
    label: '穴・うなり',
    group: 'hole',
    stems: ['hole_hum'],
    gain: 0.34,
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
    hero: true,
  },
  {
    id: 'slam_cast',
    label: '大技・ため → 炸裂 → 余韻',
    group: 'climax',
    stems: ['slam_cast'],
    gain: 1.02,
    priority: 10,
    cooldownMs: 300,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
    duckSupport: true,
  },
  // 星の大群
  {
    id: 'swarm_warn',
    label: '大群・予告の地鳴り',
    group: 'swarm',
    stems: ['swarm_warn'],
    gain: 0.92,
    priority: 9,
    cooldownMs: 400,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
  },
  {
    id: 'swarm_start',
    label: '大群・一斉に降る',
    group: 'swarm',
    stems: ['swarm_start'],
    gain: 0.94,
    priority: 9,
    cooldownMs: 300,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
  },
  {
    id: 'swarm_end',
    label: '大群・刈り取り終わり',
    group: 'swarm',
    stems: ['swarm_end'],
    gain: 0.86,
    priority: 8,
    cooldownMs: 300,
    voiceGroup: 'default',
    hero: true,
  },
  // ボス星
  {
    id: 'boss_warn',
    label: 'ボス・影が差す予告',
    group: 'boss',
    stems: ['boss_warn'],
    gain: 0.94,
    priority: 10,
    cooldownMs: 400,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
  },
  {
    id: 'boss_appear',
    label: 'ボス・登場',
    group: 'boss',
    stems: ['boss_appear'],
    gain: 0.98,
    priority: 10,
    cooldownMs: 350,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
    duckSupport: true,
  },
  {
    id: 'boss_hit',
    label: 'ボス・削る（減るほど高く）',
    group: 'boss',
    stems: ['boss_hit_a', 'boss_hit_b'],
    gain: 0.72,
    priority: 6,
    cooldownMs: 55,
    voiceGroup: 'boss_hit',
    hero: true,
  },
  {
    id: 'boss_crack',
    label: 'ボス・ひび割れ',
    group: 'boss',
    stems: ['boss_crack_a', 'boss_crack_b'],
    gain: 0.76,
    priority: 6,
    cooldownMs: 55,
    voiceGroup: 'boss_crack',
    hero: true,
  },
  {
    id: 'boss_break',
    label: 'ボス・割れて大爆発',
    group: 'boss',
    stems: ['boss_break'],
    gain: 1.04,
    priority: 10,
    cooldownMs: 400,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
    duckSupport: true,
  },
  {
    id: 'boss_escape',
    label: 'ボス・逃げられた',
    group: 'boss',
    stems: ['boss_escape'],
    gain: 0.88,
    priority: 9,
    cooldownMs: 350,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
  },
  // 超新星・暴走・連鎖締め
  {
    id: 'supernova',
    label: '超新星',
    group: 'climax',
    stems: ['supernova'],
    gain: 1.02,
    priority: 10,
    cooldownMs: 400,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
    duckSupport: true,
  },
  {
    id: 'overdrive',
    label: '暴走（吹き飛ばし）',
    group: 'climax',
    stems: ['overdrive'],
    gain: 0.92,
    priority: 9,
    cooldownMs: 300,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
    duckSupport: true,
  },
  {
    id: 'chain_end',
    label: '大連鎖の締め',
    group: 'climax',
    stems: ['chain_end'],
    gain: 0.72,
    priority: 7,
    cooldownMs: 180,
    voiceGroup: 'default',
    hero: true,
  },
  // カード・進化
  {
    id: 'gauge_ready',
    label: 'カードゲージ満タン',
    group: 'card',
    stems: ['gauge_ready'],
    gain: 0.74,
    priority: 7,
    cooldownMs: 300,
    voiceGroup: 'default',
    hero: true,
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
    hero: true,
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
    hero: true,
  },
  {
    id: 'evolve',
    label: '進化（金のカード）',
    group: 'card',
    stems: ['evolve'],
    gain: 0.96,
    priority: 10,
    cooldownMs: 300,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
    duckSupport: true,
  },
  // 危険・時間・締め・結果
  {
    id: 'over_limit_start',
    label: '限界超過',
    group: 'status',
    stems: ['over_limit_start'],
    gain: 0.78,
    priority: 8,
    cooldownMs: 400,
    voiceGroup: 'default',
    hero: true,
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
    label: '危険警告',
    group: 'status',
    stems: ['danger_pulse'],
    gain: 0.68,
    priority: 8,
    cooldownMs: 380,
    voiceGroup: 'default',
    hero: true,
  },
  {
    id: 'last_ten',
    label: '残り 10 秒の合図',
    group: 'status',
    stems: ['last_ten'],
    gain: 0.94,
    priority: 9,
    cooldownMs: 500,
    voiceGroup: 'default',
    hero: true,
    duckBgm: true,
  },
  {
    id: 'countdown_tick',
    label: 'カウントダウン刻み',
    group: 'status',
    stems: ['countdown_tick'],
    gain: 0.88,
    priority: 8,
    cooldownMs: 400,
    voiceGroup: 'default',
    hero: true,
  },
  {
    id: 'finale_start',
    label: '締め・開始',
    group: 'status',
    stems: ['finale_start'],
    gain: 0.86,
    priority: 9,
    cooldownMs: 300,
    voiceGroup: 'default',
    hero: true,
  },
  {
    id: 'finale_eat',
    label: '締め・1 個ずつ上がる音',
    group: 'status',
    stems: ['finale_eat'],
    gain: 0.76,
    priority: 7,
    cooldownMs: 38,
    voiceGroup: 'finale_eat',
    hero: true,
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
    hero: true,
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
    gain: 0.26,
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
    hero: true,
  },
  // BGM 5 層（同期ループ）
  {
    id: 'bgm_l1',
    label: '曲 1層目（リズム）',
    group: 'bgm',
    stems: ['bgm_l1'],
    gain: 0.54,
    priority: 10,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
  {
    id: 'bgm_l2',
    label: '曲 2層目（ベース・ハープ）',
    group: 'bgm',
    stems: ['bgm_l2'],
    gain: 0.54,
    priority: 10,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
  {
    id: 'bgm_l3',
    label: '曲 3層目（主旋律）',
    group: 'bgm',
    stems: ['bgm_l3'],
    gain: 0.52,
    priority: 10,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
  {
    id: 'bgm_l4',
    label: '曲 4層目（終盤の疾走）',
    group: 'bgm',
    stems: ['bgm_l4'],
    gain: 0.44,
    priority: 10,
    cooldownMs: 0,
    voiceGroup: 'default',
    loop: true,
  },
  {
    id: 'bgm_l5',
    label: '曲 5層目（ボス・終盤の熱い打楽器）',
    group: 'bgm',
    stems: ['bgm_l5'],
    gain: 0.42,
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

export const BGM_LAYER_STEMS = ['bgm_l1', 'bgm_l2', 'bgm_l3', 'bgm_l4', 'bgm_l5'] as const;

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
export const MERGE_STORAGE_KEY = 'gravity_core_arcade_merge_v1';

export function resolveMergeProposalFromUrl(search?: string): MergeProposal {
  const raw = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  try {
    const params = new URLSearchParams(raw);
    const val = (params.get('merge') ?? '').trim().toLowerCase();
    if (val === 'a' || val === 'b' || val === 'c') return val;
    // 聴き比べのページで「この音にする」を押した案
    const saved = typeof window !== 'undefined' ? window.localStorage?.getItem(MERGE_STORAGE_KEY) : null;
    if (search === undefined && (saved === 'a' || saved === 'b' || saved === 'c')) return saved;
  } catch {
    // ignore
  }
  return 'a';
}

/** URL クエリ `?bgm=0` で BGM を既定オフにできる（聴き比べ用）。 */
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
