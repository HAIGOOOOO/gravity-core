# 題目2・15周目 — 記録一覧を再生画面へ揃える

## 指示と範囲
- 2026-12-03にmain d9d904b/方針11を取り込み。12/1 18:15レビューで14周目の3件/動画移動の合格を受領（リーダー1人の目）。15周目は一覧の背景/数字書体/再生の主buttonと焦点の間隔、の3件だけ。
- 既存の再生画面に揃えるという具体的な人の指示を実装する。色/書体/主buttonの新しい見た目の方向を決め直す作業ではない。外観の合否は人に委ねる。
- 変更は担当Bのsrc/meta/history.cssと見本src/dev/history-component-demo.cssのみ。src/styles/本体進行/保存/再生ロジック/契約/設定/新題目/スライドは変えない。余力の全体時刻の整理も今回へ混ぜない。

## 実物・一次資料3件
1. 本プロジェクトの公開再生画面（https://haigooooo.github.io/gravity-core/team-b/dev/replay.html）。地rgb(7,11,24)、数字Cascadia Mono、主操作の橙/下線なし/15px/600/44px高を比較対象にする。直接指定された見本として同じ値を使い、独立採取でも確認した。
2. [MDN font-family](https://developer.mozilla.org/en-US/docs/Web/CSS/font-family)。値を1つ書くだけでなく、字形ごとに使用できるフォントへフォールバックする。数字用の既存スタックを明示し、和文の単位には一覧本文と同じ和文スタックを続ける。
3. [W3C Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum)。キーボードの焦点が内容で隠れないための原則。今回の基準は規格の全文適合ではなく、実際の外枠が説明行/詳細と重ならないことを矩形で確認する。
- 測定方法は[Chrome DevToolsの実使用font取得](https://chromedevtools.github.io/devtools-protocol/tot/CSS/#method-getPlatformFontsForNode)を参照。computed familyだけで実際の字形を断定しない。

## 3案と選択
- A: 一覧の黒をページ全体へ広げる。箱の境は消えるが、人から指定された再生の地と違うままになる。
- B: 一覧を再生と同じ地へ揃え、既存の主buttonを使い、行の間に焦点の余白を取る。**採用**: 指定された3点を、保存や画面構成を変えずに確認できる。
- C: 詳細/再生を別の面へ分ける。操作の置き場から作り直せるが、戻り方や手数を変える必要がある。

## 独立した変更前の採取
- 公開390×844、新しい検査用ブラウザ/合成記録。bodyと再生bg=rgb(7,11,24)、一覧bg=rgb(5,6,10)。
- ddの実使用fontは4項目とも数字を含めMS Gothic。再生最終数字はCascadia Mono。一覧再生は透明/下線/13px/400/44×44、再生画面の主操作は橙/下線なし/15px/600/56×44。
- 詳細開→Enter再生→Enter戻りで同じ2ページ目/詳細/焦点は保持。復帰expandの外枠の上345、説明行の下346.1875で、縦1.1875px/横70.6875pxが重なる。画面エラー/横はみ出し0。
- 証拠 .git/session-dec03-cycle15/before/public-probe.json と画像。字形や押しやすさの人の感想を作らず、背景値/実使用font/枠の矩形を比較する。

## 実装と途中確認
- 地を既存--bgへ揃え、見本も同じ地へ。再生は既存--core/--bg、15px/600、88×44以上、下線なし。説明と操作の間に8px、詳細の上にも8pxを確保し、焦点の外枠を残す。
- ddの数字はui-monospace/Cascadia Mono/Consolasを再生と同じ順で指定し、単位のために一覧本文の和文fontを後ろへ置く。
- 手元390でbody/一覧/再生すべてrgb(7,11,24)。ddの数字と再生数字はCascadia Mono、単位はYu Gothic UI。再生88×44/橙/600/下線なし、上の説明と焦点外枠の距離6.8125px。
- 25件の2ページ目synthetic-2から再生11,850点→同じ5件/詳細/焦点を保持。320/768/1440でも横はみ出し0、焦点外枠の上の間隔6.8125px。
- 最終全836件/73files（79.51秒）、型/本番・見本build通過。CSSの低影響な変更に実装をなぞる新しい試験は足さず、必要な全体検査とブラウザの測定を行った。設定/時間上限/期待値は緩めない。
- 独立審査は4幅×詳細開閉の8復帰caseで、expand/replay両焦点の外枠→metrics6.8125px、開いた最初のDDまで4px、重なり面積0。全DD4項目の数字/小数点Cascadia Mono、単位Yu Gothic UI、再生数字Cascadia MonoをCDPで確認。対象3件内で未解決★は未再現。見た目の合格は主張しない。
- 見本の無再生/空/読めない/1000件ページ移動、高い数値のUI専用fixture（MAX_SAFE_INTEGERの得点/投数等）も4幅すべて横はみ出し0、焦点の距離4px以上。名前は一覧のDOMへ出さないため、名前の折返しを確認したとは書かない。ストレスfixtureは実際のプレイ/保存試験とは別。証拠review/final-summary.json、matrix.json、states-stress.json、font-all.json。
- 独立測定の初回はCDP node取得の並列照会と曖昧なstatus selectorで補助スクリプトが失敗し、順番の照会/対象statusの明示へ直して再測定した。製品の欠点やテスト閾値の緩和とは数えず、失敗も別に保持している。

## 公開確認と動画
- 最終ソースd9a6538の[check](https://github.com/HAIGOOOOO/gravity-core/actions/runs/47089778935)/[preview](https://github.com/HAIGOOOOO/gravity-core/actions/runs/47089676841)成功。公開history.htmlのhistory-DkOEaaCe.cssを含む3stylesheetが最終buildと一致した後に確認した。
- 公開390でbody/一覧/再生の地rgb(7,11,24)、先頭DDと再生最終数字の実使用Cascadia Mono、単位Yu Gothic UI、再生88×44/600/下線なし、焦点外枠→説明6.8125pxを確認。320/768/1440でも横はみ出し0/同じ距離。全DD4項目の独立CDP確認は手元での結果と区別する。
- 公開25件の2ページ目/詳細開/再生焦点→Enter再生→最終11,850点→Enter戻るで同じ5件/詳細開/焦点と見える外枠を保持。エラー0。公開の再検査は本人で、独立審査の追加1人とは数えない。
- [cycle15-flow.webm](https://github.com/HAIGOOOOO/gravity-core/blob/team-b/docs/notes/B/records-cycle15/cycle15-flow.webm)と画像2枚をdocsへ追加。実時間の自動操作でclockや非表示の模擬なし。先頭の待ち時間を除いた順序通りのVP9圧縮のみ。画像は画面内だけ撮影し、録画中に全ページ撮影を行わない。出典はCREDITS.md。
- GitHub上の5c06de4で200/原本SHA256一致（815735d29317df91199768a4e26f9f5dcb3bc8c5cc800f8164bd51355c46ce55）。4.24秒/91,071B/390×844の同原本をブラウザで実再生した。GitHubから取得したバイトの確認とローカル原本の再生を区別する。素材合計4,235,273B/39件、上限12,000,000B以下。media-verified.json。
- 公開の見本URLも200、既定12件、同じ背景、再生88×44、横はみ出し0/エラー0を確認。demo-public.json。新しい動画/画像はdocsのみで、本体の公開物へ追加しない。

## 未確認
人の外観/押しやすさの合否、実機スマートフォン、支援技術。今回の修正は既存画面への一致で、AIが外観を合格と判定しない。素材はdocsへ保存する。
