// GRAVITY CORE 効果音カタログ（100% 本物録音 VCSL 1.2.2-RC CC0 44.1kHz WAV 由来）
// 本体（AudioManager）と見本ページ（dev/sound.html）の両方が、この単一の定義を参照する。

export type SoundSlotId =
  | 'merge_c1'
  | 'merge_c2'
  | 'merge_c3'
  | 'merge_c4'
  | 'merge_c5'
  | 'launch'
  | 'land'
  | 'supernova'
  | 'bh_open'
  | 'bh_swallow'
  | 'bh_close'
  | 'comet'
  | 'pulsar_ignite'
  | 'pulsar_pulse'
  | 'core_ready'
  | 'core_activate'
  | 'core_resonance'
  | 'core_end'
  | 'over_limit_start'
  | 'over_limit_end'
  | 'critical'
  | 'game_over'
  | 'best_score'
  | 'button';

export type SoundGroup = 'merge' | 'basic' | 'special' | 'core' | 'status' | 'ui';

export type SoundSlotSpec = Readonly<{
  id: SoundSlotId;
  label: string;
  group: SoundGroup;
  /** public/audio/sfx/<stem>.{ogg,m4a} の stem 一覧（複数なら別テイクを回す） */
  stems: readonly string[];
  /** スロット別の基準音量（合体が主役、撃つ・着地・ボタンは控えめ） */
  gain: number;
  /** 同時発音上限時の優先度（高いほど退避されない） */
  priority: number;
  /** 連打時の最小間隔（秒）。0 なら制限なし */
  minIntervalSec: number;
  /** 同じグループ内で新しい音が来たら古い余韻を短くフェードする */
  tailGroup?: 'launch' | 'critical';
  /** 鳴る時に他の再生中の音を軽く抑えるか */
  ducksOthers?: boolean;
  /** 音源の役割と本物録音の素材説明 */
  summary: string;
}>;

export const SOUND_SLOTS: readonly SoundSlotSpec[] = [
  {
    id: 'merge_c1',
    label: '合体 1連鎖',
    group: 'merge',
    stems: ['merge_c1_a', 'merge_c1_b', 'merge_c1_c'],
    gain: 0.94,
    priority: 4,
    minIntervalSec: 0.035,
    summary: '鉄床・ブレーキドラム・バスドラム重低音・グロッケン C6（3テイク）',
  },
  {
    id: 'merge_c2',
    label: '合体 2連鎖',
    group: 'merge',
    stems: ['merge_c2_a', 'merge_c2_b', 'merge_c2_c'],
    gain: 0.96,
    priority: 4,
    minIntervalSec: 0.035,
    summary: 'D5 上昇・ハンドチャイム・フィンガーシンバル閃光（3テイク）',
  },
  {
    id: 'merge_c3',
    label: '合体 3連鎖',
    group: 'merge',
    stems: ['merge_c3_a', 'merge_c3_b', 'merge_c3_c'],
    gain: 0.98,
    priority: 5,
    minIntervalSec: 0.035,
    summary: 'E5 上昇・重厚バスドラム＋木琴中域＋金属閃光（3テイク）',
  },
  {
    id: 'merge_c4',
    label: '合体 4連鎖',
    group: 'merge',
    stems: ['merge_c4_a', 'merge_c4_b'],
    gain: 1.0,
    priority: 5,
    minIntervalSec: 0.035,
    summary: 'G5 上昇・高域倍音グロッケン重ね（2テイク）',
  },
  {
    id: 'merge_c5',
    label: '合体 5連鎖+',
    group: 'merge',
    stems: ['merge_c5_a', 'merge_c5_b'],
    gain: 1.0,
    priority: 6,
    minIntervalSec: 0.035,
    summary: 'A5→C6 フィニッシュ・ゴング低域・クラッシュ・ベルツリー（2テイク）',
  },
  {
    id: 'launch',
    label: '撃つ',
    group: 'basic',
    stems: ['launch_a', 'launch_b', 'launch_c'],
    gain: 0.62,
    priority: 1,
    minIntervalSec: 0.03,
    tailGroup: 'launch',
    summary: 'フレームドラム弱打・ウッドブロック・シェイカー短息（控えめ・3テイク）',
  },
  {
    id: 'land',
    label: '着地',
    group: 'basic',
    stems: ['land_a', 'land_b', 'land_c'],
    gain: 0.6,
    priority: 1,
    minIntervalSec: 0.025,
    summary: 'カホン弱打・コンガ・ティンパニ弱低音（控えめ・3テイク）',
  },
  {
    id: 'supernova',
    label: '超新星',
    group: 'merge',
    stems: ['supernova'],
    gain: 1.0,
    priority: 9,
    minIntervalSec: 0.15,
    ducksOthers: true,
    summary: 'バスドラムff・ゴングfff・クラッシュ2種・チューブラベル和音・ベルツリー',
  },
  {
    id: 'bh_open',
    label: 'ブラックホール 開く',
    group: 'special',
    stems: ['bh_open'],
    gain: 0.88,
    priority: 5,
    minIntervalSec: 0.1,
    summary: 'ゴング逆スウェル・ゴング擦り・弓弾きビブラフォン・ディジュリドゥ低音',
  },
  {
    id: 'bh_swallow',
    label: 'ブラックホール 飲み込む',
    group: 'special',
    stems: ['bh_swallow_a', 'bh_swallow_b'],
    gain: 0.74,
    priority: 2,
    minIntervalSec: 0.055,
    summary: 'オーシャンドラム短スウェル・ダルブッカ低打（2テイク）',
  },
  {
    id: 'bh_close',
    label: 'ブラックホール 閉じる',
    group: 'special',
    stems: ['bh_close'],
    gain: 0.88,
    priority: 5,
    minIntervalSec: 0.1,
    summary: 'サスペンデッドシンバル短スウェル・バスドラム締まり・ハンドチャイム解決',
  },
  {
    id: 'comet',
    label: '虹の彗星',
    group: 'special',
    stems: ['comet'],
    gain: 0.86,
    priority: 5,
    minIntervalSec: 0.08,
    summary: 'マークツリー上昇・ベルツリー・コンサートハープ上昇・フィンガーシンバル',
  },
  {
    id: 'pulsar_ignite',
    label: 'パルサー 点火',
    group: 'special',
    stems: ['pulsar_ignite'],
    gain: 0.82,
    priority: 4,
    minIntervalSec: 0.08,
    summary: 'シンバルクレッシェンド・ティンパニロール・ワイングラス張り詰め',
  },
  {
    id: 'pulsar_pulse',
    label: 'パルサー 脈動',
    group: 'special',
    stems: ['pulsar_pulse'],
    gain: 0.94,
    priority: 7,
    minIntervalSec: 0.12,
    ducksOthers: true,
    summary: 'バスドラム強打・ゴングmf・チューブラベル・ビブラフォン硬マレット和音',
  },
  {
    id: 'core_ready',
    label: '核のパルス 満タン',
    group: 'core',
    stems: ['core_ready'],
    gain: 0.84,
    priority: 5,
    minIntervalSec: 0.25,
    summary: 'コンサートハープ＆ハンドチャイム C5→G5 上昇・ネパールハンドベル',
  },
  {
    id: 'core_activate',
    label: '核のパルス 発動',
    group: 'core',
    stems: ['core_activate'],
    gain: 0.98,
    priority: 8,
    minIntervalSec: 0.2,
    ducksOthers: true,
    summary: 'バスドラムff・パイプオルガン低ペダル・ゴング・チューブラベル・マークツリー',
  },
  {
    id: 'core_resonance',
    label: '核のパルス 共鳴',
    group: 'core',
    stems: ['core_resonance'],
    gain: 0.72,
    priority: 3,
    minIntervalSec: 0.06,
    summary: 'チューブラグロッケン・フィンガーシンバル・ワイングラス共鳴',
  },
  {
    id: 'core_end',
    label: '核のパルス 終わり',
    group: 'core',
    stems: ['core_end'],
    gain: 0.78,
    priority: 4,
    minIntervalSec: 0.15,
    summary: 'ビブラフォン軟マレット G3→C3 下降・弓弾きシンバル弱',
  },
  {
    id: 'over_limit_start',
    label: '限界を越えた',
    group: 'status',
    stems: ['over_limit_start'],
    gain: 0.84,
    priority: 6,
    minIntervalSec: 0.25,
    summary: 'ティンパニ低2連打・ブレーキドラム弱打・ゴングp',
  },
  {
    id: 'over_limit_end',
    label: '限界の内側に戻った',
    group: 'status',
    stems: ['over_limit_end'],
    gain: 0.72,
    priority: 3,
    minIntervalSec: 0.25,
    summary: 'コンサートハープ A4→D4 下降・ハンドチャイム C4（控えめ）',
  },
  {
    id: 'critical',
    label: '熱量が危ない（臨界）',
    group: 'status',
    stems: ['critical'],
    gain: 0.76,
    priority: 5,
    minIntervalSec: 0.5,
    tailGroup: 'critical',
    summary: 'バスドラム2拍心拍（ド・クン）・トライアングル微ティック',
  },
  {
    id: 'game_over',
    label: '終了（ゲームオーバー）',
    group: 'status',
    stems: ['game_over'],
    gain: 0.94,
    priority: 9,
    minIntervalSec: 0.3,
    ducksOthers: true,
    summary: 'ゴングf・ティンパニ低・スタインウェイBピアノ低音和音',
  },
  {
    id: 'best_score',
    label: '自己ベスト更新',
    group: 'ui',
    stems: ['best_score'],
    gain: 0.9,
    priority: 8,
    minIntervalSec: 0.3,
    summary: 'コンサートハープ上昇アルペジオ・チューブラベル・チャイム・グロッケン',
  },
  {
    id: 'button',
    label: 'ボタン操作',
    group: 'ui',
    stems: ['button_a', 'button_b'],
    gain: 0.54,
    priority: 1,
    minIntervalSec: 0.04,
    summary: 'ウッドブロックpp・クラベス弱（控えめ・2テイク）',
  },
] as const;

export const SOUND_SLOT_MAP: Readonly<Record<SoundSlotId, SoundSlotSpec>> = Object.fromEntries(
  SOUND_SLOTS.map((slot) => [slot.id, slot]),
) as Record<SoundSlotId, SoundSlotSpec>;

export const ALL_STEMS: readonly string[] = SOUND_SLOTS.flatMap((slot) => slot.stems);

export type AudioExt = 'ogg' | 'm4a';

/** ブラウザが Ogg Vorbis を再生できるか判定し、非対応（iPhone Safari 等）なら m4a を優先する。 */
export function preferredExtensions(): readonly [AudioExt, AudioExt] {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    try {
      const probe = document.createElement('audio');
      const ogg = probe.canPlayType('audio/ogg; codecs="vorbis"');
      if (ogg === 'probably' || ogg === 'maybe') return ['ogg', 'm4a'];
    } catch {
      // ignore
    }
  }
  return ['m4a', 'ogg'];
}

/** 実行中のページ位置（ルートか dev/ 下か）に合わせて public/audio/sfx/ の絶対 URL を返す。 */
export function resolveAudioBaseUrl(href?: string, pathname?: string): string {
  const locHref = href ?? (typeof window !== 'undefined' ? window.location?.href : undefined);
  const locPath = pathname ?? (typeof window !== 'undefined' ? window.location?.pathname : undefined);
  if (!locHref || !locPath) return './audio/sfx/';
  const inSubdir = /\/dev\/[^/]*$/.test(locPath);
  return new URL(inSubdir ? '../audio/sfx/' : './audio/sfx/', locHref).href;
}

export function stemUrl(stem: string, ext: AudioExt, baseUrl = resolveAudioBaseUrl()): string {
  return `${baseUrl}${stem}.${ext}`;
}
