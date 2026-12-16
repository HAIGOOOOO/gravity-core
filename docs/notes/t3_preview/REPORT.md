# T3 視覚検品レポート (`t3-depth-and-clarity`)

実施日: 2026-12-16
ブラウザ: Playwright 同梱 Chromium（ヘッドレス・システム `/usr/bin/chromium` 未使用）

## 1. 変更前後の比較スクリーンショット

| 観点 | Before (`origin/main`) | After (`gemini/t3-depth-and-clarity`) |
| --- | --- | --- |
| タイトル画面 (1440×900) | `before_title_1440.png` | `after_title_1440.png` |
| タイトル画面 (390×844) | `before_title_390.png` | `after_title_390.png` |
| プレイ中 HUD / SPRINT 90s (1440×900) | `before_playing_1440.png` | `after_playing_sprint_1440.png` |
| 密集盤面・Tier 0–8 視認性 (1440×900) | `before_board_dense_1440.png` | `after_t3_clarity_dense_1440.png` |
| イベント文字・ミッション通知 (1440×900) | `before_t2_events_1440.png` | `after_t3_clarity_events_1440.png` |
| 見本ページ モバイル (390×844) | — | `after_t3_clarity_390.png` |
| 図鑑・観測ミッション (1440×900 / 390×844) | `before_codex_1440.png` | `after_codex_missions_1440.png` / `after_codex_missions_390.png` |

## 2. 4解像度レイアウト・エラー・フレームレート検証

対象ページ: `/`, `/codex.html`, `/codex.html#missions`, `/dev/t3-clarity.html` および `/` プレイ中状態

| 解像度 | 横はみ出し (`overflowPx`) | `console.error` | `pageerror` |
| --- | ---: | ---: | ---: |
| `390×844` | 0 px | 0 件 | 0 件 |
| `768×900` | 0 px | 0 件 | 0 件 |
| `1280×720` | 0 px | 0 件 | 0 件 |
| `1440×900` | 0 px | 0 件 | 0 件 |

- フレームレート実測（`/dev/t3-clarity.html`, `1440×900`）: **60.6 FPS**（61 frames / 1005.9 ms）

## 3. 目視検品所見と修正反映

- **盤面視認性**: 背景ドット格子を静かに抑え、各天体の暗背景分離ハロー＋外縁ドットリング＋Tier 0〜8 固有内部パターン（十字芯・中空環・単帯・二重帯・二重同心環・十字軸・対角星・二重螺旋・8方放射芯）が密集時にも一目で区別できることを確認。
- **イベント文字統一**: 太い黒縁のアニメ風ポップアップ文字・明朝体を撤廃し、等幅タイポグラフィ（`×3 CHAIN` / `+4,400` / `HEAT -8` / `SUPERNOVA`）＋繊細なドット装飾と半透明暗背景バーへ統一されていることを確認。
- **タイトル画面**: 初期表示時の「はじめる」ボタン二重フォーカス枠を解消し、`CLASSIC` / `SPRINT 90s` / `DAILY` の点線下線モード切替がシャープに収まっていることを確認。
- **HUD・やりこみ**: `SPRINT 90s` の 18 点カウントダウンバー・進化ストリップ（Tier 0〜8 の9ドット）・盤面右上の `OBS-01 三連共鳴` ミッション通知・図鑑ページの「観測ミッション・実績」タブ（14種・ドットアート・達成率ドットメーター・宇宙観測ノート解放）が崩れなく表示されることを確認。
- **目視検品で発見・修正した点**: `dev/t3-clarity.html` で `#demo-log` が右下の T8 ラベルにわずかに重なる点と、390px 幅での縦スクロール余白を修正（`body.t3-clarity-page` のスクロール優先と `.t3-main` の下部余白確保）。
