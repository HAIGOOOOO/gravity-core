# T2 視覚検品レポート（`gemini/t2-gimmick-juice`）

`origin/main`（変更前）と `gemini/t2-gimmick-juice`（変更後）について、決定論再現デモ（`dev/t2-juice.html`・変更前は `dev/specials.html`）を Playwright Chromium（headless）で撮影し、全スクリーンショットを目視検品した結果です。

## 目視検品サマリ（普段は静か・事件はハデハデ）

| シーン | 変更前 (`origin/main`) | 変更後 (`gemini/t2-gimmick-juice`) | 目視所見 |
| --- | --- | --- | --- |
| **通常盤面（待機）** | `before_idle.png` | `after_idle.png` | 通常時は静かなドット格子と丸い天体のみを維持。余計な光・文字・ノイズ無し（「普段は静か」維持）。 |
| **通常合体** | `before_merge.png` | `after_merge.png` | 合体点の白熱フラッシュ＋温度色ドット輪＋`+1,000` が視認しやすく、丸い点の美意識を維持。 |
| **ブラックホール** | `before_blackHole.png` | `after_blackHole.png` | 盤面全体のドット格子が渦状に歪み、高温降着帯・白熱フォトンリング・吸い込みドット流で圧倒的な引力表現に強化。 |
| **虹の彗星（飛行／着弾）** | `before_comet.png` | `after_comet_flight.png` / `after_comet.png` | 飛行時は温度色・虹色のテーパー付きドットトレイルと残像、着弾時は虹色ドット衝撃波＋白熱フラッシュ＋`+4,400` がくっきり視認可能。 |
| **パルサー** | `before_pulsar.png` | `after_pulsar.png` | 盤面端まで届く青白多重ドット衝撃波と格子の脈動歪み、`核熱量 -30` の視認性を確認。 |
| **新ギミック：重力崩壊コア・パルス（満タン予兆）** | — | `after_corePulseReady.png` | チャージ満タン（10/10）時に中央の核に白熱ドット冠リングが脈動表示。文字説明ゼロで「核が押せる」状態が直感的に分かる。 |
| **新ギミック：重力崩壊コア・パルス（発動）** | — | `after_corePulseActive.png` | 発動直後のスロー（0.42x）＋盤面全体の重力収束ワープ＋黄金・青白の多重ドット波＋`+480` / `核熱量 -35` を確認。初見検品で共鳴時の `核熱量 -4` 文字が中央に重なっていたため、共鳴テキストを整理して波とドット粒子で表現するよう修正・再検品済み。 |
| **多連鎖シーン** | `before_chain.png` | `after_chain5.png` | ※デモ `chain5` の自動配置では `chain=1` のみ発火したフレームを撮影しており、実プレイ／5連鎖ピークフレーム単体の静止画比較は未撮影（多連鎖の物理・波・スロー挙動はユニットテスト `core-pulse.test.ts` 等で検証済み）。 |

## 描画負荷計測（Headless Chromium / ソフトウェア描画）

`dev/t2-juice.html` で各シーン 31 サンプルの `drawMs` を計測（16.67ms = 60fps 基準）：

- `idle`: avg **1.56ms** / max **4.10ms**
- `blackHole`: avg **1.80ms** / max **12.90ms**
- `comet`: avg **2.41ms** / max **11.70ms**
- `pulsar`: avg **1.69ms** / max **5.60ms**
- `corePulseActive`: avg **5.05ms** / max **7.90ms**

本体トップ（`/`）の読み込みでも `pageerror` 0 件、`#board`・`#effects` Canvas の正常描画を確認済み。

## 未確認事項（確かめていないこと）

- 実機スマートフォンでのタッチ操作感（核タップ半径 58px と照準ドラッグ最小半径 60px の実指での押し分け）は確かめていない。
- Web Audio 出力の実聴確認（ブラウザの音声再生環境でのミックスバランス）は確かめていない。
- `chain5` デモシーンでの 5 連鎖ピーク静止画の目視確認は確かめていない（ユニットテスト側で連鎖・共鳴・スロー・決定論を検証）。
