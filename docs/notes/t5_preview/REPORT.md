# T5 プレビュー＆検品レポート（`t5-audio-sample-engine`）

## 実装概要
- **実音源サンプル再生エンジン（`src/audio/manifest.ts`, `src/audio/pentatonic.ts`, `src/audio/dsp.ts`, `src/audio/sampler.ts`, `src/audio/index.ts`）**
  - `public/audio/manifest.json` 定義の 18 スロット（`launch`, `land`, `merge_low`, `merge_mid`, `merge_high`, `supernova`, `bh_open`, `bh_swallow`, `bh_close`, `comet`, `pulsar_ignite`, `pulsar_pulse`, `core_ready`, `core_activate`, `core_resonance`, `ui_click`, `ui_best`, `overheat`）を `import.meta.env.BASE_URL` および `/dev/` サブパス対応の URL 解決で非同期プリロード（`fetch` → `decodeAudioData`）。
  - 合体・連鎖はペンタトニック音階に沿って ±5 半音以内に収まるよう `merge_low` / `merge_mid` / `merge_high` の 3 帯域へ自動振り分け。射出・着地は ±3% ピッチ揺らぎ＋同時発音上限（2 声・12ms フェードアウトによるボイススチール）を実装。
  - 生成ステレオ IR による控えめなコンボリューションリバーブ（`ConvolverNode`）、超新星・コアパルス発動時の他音ダッキング（`-6 dB`、速い立ち下がり＋滑らかな復帰）、既存 `output-guard` によるクリッピング 0 保証（`peak <= 0.90`）。
  - 未配置スロットのみソフト／サイレントのフォールバックで安全に動作し、実音源（またはローカル一時ロード）が配置されたスロットは 100% 実サンプル再生。
  - 既存の `createAudioManager` / `createAudio` / `inspectAudio` インターフェースと完全互換を維持。
- **ライセンス記録テンプレート（`public/audio/CREDITS.md`）**
  - 全 18 スロット分の出典・作者・ライセンス記録表を配置。
- **DESIGN.md 準拠 SOUND LAB UI（`dev/sound.html`, `src/dev/sound-demo.ts`）**
  - 宇宙の黒 `#05060a` × `rgba(200, 210, 235, 0.07)` の丸点格子 × `1px` 極細線構成（カード枠・グロー・絵文字・過剰テキストを排除）。
  - リアルタイム丸点波形＆スペクトル表示（星の温度パレット・5 段輝度・`REDUCED` 低モーション対応）。
  - 全 18 スロットの 1 押し試聴＋`CHAIN 1→5` 連鎖試聴、`SAMPLE` / `CUSTOM` / `FALLBACK` ドットインジケータ、音量・`MUTE`・`REDUCED`・`FALLBACK`（`SOFT`/`SILENT`）・`STOP`・`AUDIT`（全スロット＋同時発音ストレスの機械検証）。
  - 各スロットへの `.wav` / `.ogg` ドラッグ＆ドロップおよびファイル選択によるローカル音源の一時ロード・聴き比べ・リセット（`×`）対応。

## テスト・ビルド検証
- `npm run typecheck`: 通過（エラー 0）
- `npx vitest run --maxWorkers=2`: 全 89 ファイル / 971 テスト通過（新規 `src/audio/sample-engine.test.ts` 20 テスト含む）
- `npm run build`: 通過
- `npm run build:preview`: 通過

## Playwright 同梱 Chromium による動作・目視検品
- **1440×900**（`after-1440.png`, `after-1440-audit.png`）
  - コンソールエラー / ページエラー: `0` 件
  - 横はみ出し: `0px`（`scrollWidth: 1440 / innerWidth: 1440`）
  - `AUDIT` 結果: `AUDIT PASS / MAX PEAK 0.361 / STRESS 0.361 / CLIP 0`（全 18 スロット通過）
  - `SUPERNOVA` 発音時: ライブテレメトリで `DUCK -6.0 dB` と丸点スペクトル表示を確認
  - ローカル `.wav` アップロード（`marimba_launch_test.wav`）: `LAUNCH` スロットが `CUSTOM`（橙ドット）へ切り替わり即試聴・`×` リセット可能を確認
- **390×844**（`after-390.png`）
  - コンソールエラー / ページエラー: `0` 件
  - 横はみ出し: `0px`（`scrollWidth: 390 / innerWidth: 390`）
  - 初回目視で `WAVEFORM` / `SPECTRUM` 見出しが縦に 2 行重なる点を検出し、単一行 `flex` 左右配置へ修正後に再撮影・確認済み。

## スクリーンショット一覧
- `before-1440.png` / `before-390.png`: 改修前 `dev/sound.html`
- `after-1440.png`: 改修後 `1440×900`（`SUPERNOVA` 発音・`-6.0 dB` ダッキング中）
- `after-1440-audit.png`: 改修後 `1440×900`（`AUDIT PASS`・`LAUNCH` カスタム WAV ロード・`CHAIN 1→5` 試聴中）
- `after-390.png`: 改修後 `390×844`（モバイルレイアウト修正後）

## 確かめていないこと・残課題
- 実音源ファイル（CC0 生楽器・生成 SFX の `public/audio/*.ogg` / `*.wav`）の配置自体は別工程のため、現在は全 18 スロットがフォールバック稼働中（ローカル `.wav` 読込による実サンプル再生経路は SOUND LAB とユニットテストで確認済み）。
- 実機スマートフォンの内蔵スピーカーでの聴感バランス（800Hz 以下の量感や 2〜4kHz の耳疲れ）は実音源配置後に実機で確認が必要。
