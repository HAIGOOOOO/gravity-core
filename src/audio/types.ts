/** 4層サウンドの役割区分（低域は sub の1層だけが持つ） */
export type SoundLayer = 'sub' | 'body' | 'detail' | 'tail';

/** 発振波形またはフィルタ整形用ノイズ */
export type ToneWave = OscillatorType | 'noise';

/** 帯域すみ分け用フィルタ設定 */
export type ToneFilter = Readonly<{
  type: 'lowpass' | 'bandpass' | 'highpass';
  frequency: number;
  endFrequency?: number;
  q?: number;
}>;

/** 連打時に古い余韻だけを滑らかに縮めるグループ */
export type TailGroup = 'launch' | 'land' | 'critical' | 'swallow';

/** 1つの音響成分（リアルタイム Web Audio とオフライン検証の両方で共有） */
export type Tone = {
  layer?: SoundLayer;
  wave: ToneWave;
  /** 開始周波数（Hz）。wave が 'noise' のときは基準フィルタ周波数（省略時は filter.frequency） */
  frequency: number;
  /** 終了周波数（Hz）。指定時は指数スイープ */
  endFrequency?: number;
  /** ピーク振幅（0〜1） */
  gain: number;
  /** 発音時間（秒） */
  seconds: number;
  /** 開始遅延（秒） */
  delay: number;
  /** 立ち上がり時間（秒）。省略時は AUDIO.attack */
  attackSeconds?: number;
  /** 帯域整形フィルタ */
  filter?: ToneFilter;
  /** 同種連打で古い余韻を短くするグループ */
  tailGroup?: TailGroup;
  /** ボイス上限時の優先度（1:低 〜 4:最大） */
  priority?: 1 | 2 | 3 | 4;
};

/** 音生成時の状態オプション */
export type ToneOptions = Readonly<{
  /** 動きを減らす設定時は装飾・余韻層を控えめにする */
  reducedMotion?: boolean;
}>;
