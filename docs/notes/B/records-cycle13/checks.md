# 題目2・13周目 — 見返す操作の切り替え

## 範囲と着手時点
- 2026-12-01、方針11、main f308014、team-b 7bf9ee8。PR #21は提出済み。最新の返事はPR #20の合格で、新しい指摘なし。AGENTSの「返事を待っている間も磨く」に従い、記録/再生の操作を続ける。
- 保存の奥は前周の指定1件で閉じた。保存・本体進行・契約・共通描画・見た目の方向・発表資料は変更しない。
- 新しいブラウザ文脈/合成記録だけで試験。自動操作を人のプレイや操作感として扱わない。

## 実物3件（12/1に本文を閲覧）
1. [YouTube公式の操作一覧](https://support.google.com/youtube/answer/7631406?hl=en): 時間軸に焦点がある時のSpaceは再生/停止、矢印は秒単位、Home/Endは端点。他のボタンに焦点があればSpaceはそのボタンを押す。今回も時間軸だけへ限定し、他の操作を奪わない。
2. [W3CのMedia Seek Slider](https://www.w3.org/WAI/ARIA/apg/patterns/slider/examples/slider-seek/): 生の数値を分秒の意味へ変換して伝える実例。既存のnative rangeとaria-valuetextを維持し、キー操作を1秒/10秒単位へする。W3C例そのものを製品品質の保証とは扱わず、実機の支援技術は未確認と記録する。
3. [MDNのPage Visibility例](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API): 裏へ移ったページの処理を止める例。今回も既存の「裏へ移ったら停止」を維持し、表示文と停止状態を合わせる。帰った時の自動再開は追加しない。

## 向きの違う3案
- A: 操作を選ぶたびに画面を再読込し、再生開始地点をURLに保存する。状態残りは避けられるが、操作ごとに記録の再検証と待ちが増える。
- B: 既存のページ/再生器を保ち、別の見返し操作へ移る境界で前の停止条件を解除する。native rangeに秒単位のキー操作を足す。**選択**: 選んだ「最後の10秒」を最後まで見られ、余分な読込なしで位置を変えられる。
- C: native video要素に相当する再生器全体を新しく作り、全操作/状態を移す。今回の実在する3点に対して置き換え範囲が大きい。

## 変更前の再現
- 合成自動プレイ（seed1、通常のSimulation/auto入力、終了20108tick）で「熱が上がった場所へ」→「最後の10秒を再生」。最後20108まで行かず、前の停止位置19683で停止。「熱が上がり始めた直後です」の文が残る。最後の約3.54秒を見られない。
- 非表示の分岐では盤面のtickが止まるのに、「再生中」の文が残る。headlessの実タブ切替/CDP frozenではdocument.hidden=falseのため再現できず、hiddenを明示的に模擬してvisibilitychangeを送った分岐試験。実機の切替を確認したという主張はしない。
- 時間軸でArrowRightは1tick（1/120秒）、Spaceを押しても再生しない。1秒へ移るのに120回必要。390幅の横はみ出し0、画面エラー0。
- 証拠: 非追跡 .git/session-dec01-cycle13/before/probe.json と動画/画像。公開のbefore-public/probe.jsonでも19683停止/1tick/Space無反応を確認。修正後の基準を公開旧版へ当てたassertionは19683 != 20108で失敗（変更前の実在する欠点）。ページのエラーではない。

## 実装・審査・測定
- 「最後の10秒」、先頭、5秒戻る、時間軸/見どころの印へ切替える時、前の原因再生の停止位置/注釈を解除する。
- 非表示の既存停止で文を一時停止に合わせる。非表示のまま準備が終わった場合も自動開始しない。表示に戻っても勝手に再開しない。
- native rangeはtickの精度を維持。焦点がある時間軸だけ、矢印±1秒、PageUp/Down±10秒、Home/End範囲端、Space再生/停止。拡大中はその範囲へ収め、ブラウザの修飾キーは奪わない。操作説明はtitle/aria-description、既存のaria-valuetextは維持。
- 手元のafter-local/probe.jsonで終了20108/停止文/ArrowRight120tick/Spaceで進行、横はみ出し0/画面エラー0。
- 独立審査（別の作業者、初見→落とす役の順）は、キー全種/拡大600..1800tickでの端/Space長押し/他buttonとselect/0秒/準備中/エラーを確認。cause→最後10秒、5秒戻る→再生、印へ移動→再生の3系統は全て20108まで到達。未解決の重大欠点は検査範囲で未再現。10件/★3件へ届くための欠点は作らない。証拠 .git/session-dec01-cycle13/review/final-summary.json、keyboard-matrix.json、combinations.json。
- 独立審査の追加P3: 0秒でSpaceを押すと「もう一度再生できます」へ変わる。0秒の説明を統一し、主button/最後10秒は動かさず説明を維持、seek/zoomも同じ文にした。zero-final.jsonの10状態でtick/min/max=0、0秒案内、「もう一度再生」なしを独立再確認。新規の保存処理はない。
- 最終版は全830件/72files（82.73秒）、型/本番build/見本build通過。試験役の独立ログはchecks-final/。設定/閾値/時間上限は変更せずthreads/maxWorkers=1。最初の全830件は85.85秒、0秒の追加修正後に再実施。別の審査役も関係3files/16件を独立実行して通過。
- 実物比較の不足（新しい追加要件にはしない）: YouTubeには停止中のコマ送りと記録間の直接移動に相当する操作がある。今回の修正は秒単位と一覧経由の移動まで。
- 公開ソース566ab68のcheck/previewは成功（[check](https://github.com/HAIGOOOOO/gravity-core/actions/runs/46548480665)、[preview](https://github.com/HAIGOOOOO/gravity-core/actions/runs/46548473831)）。公開HTMLの再生JS名replay-demo-4ScQlvRY.jsが手元の最終buildと一致してから再検査した。

## 公開版の再確認と動画
- 公開390×844、after-public/probe.json: 同じseed1の記録で最後19683→20108へ改善、ArrowRight1→120tick、Space後120→181tick、模擬非表示で61tickのまま停止文を維持。画面エラー/横はみ出し0。
- 独立検査の0秒手順を公開へ適用したzero-public.jsonで、10状態ともtick/min/max=0、0秒の説明、「もう一度再生」なし。公開で再検査したのは担当B本人であり、別人の再審査とは数えない。
- 25件の合成履歴の公開通し: 再生1回で11→145tick、最後11,850点、2ページ目の同じ5件/選択synthetic-2/詳細/焦点を保持。再読込も保持し、タイトルからもう一度開始。エラー/横はみ出し0。前周の流れを壊していない（return-public/flow-context.json）。
- [13周目の操作動画](https://github.com/HAIGOOOOO/gravity-core/blob/team-b/docs/notes/B/records-cycle13/cycle13-controls.webm)を追加。合成165,410点の終了記録。実時間でcause→最後10秒（製品の8倍機能）→20108まで完了→Home/ArrowRightで120tick→Space再生/停止。ブラウザ時計や非表示の模擬は動画に使っていない。準備待ちの先頭8秒を除く時間切出しとVP9圧縮だけで内容/順序を変更していない。元の全編と操作JSONはpublic-capture/に保持。
- 同じ公開画面の画像はlast-ten.png/keyboard.png、出典はCREDITS.md。動画は281,382B/6.2秒/390×844。公開先200/video-webm、実再生成功、原本とのSHA256一致（52938e070f63f15c7ba37e8d72310141426f0933ee77e555eaadf4698d660b9d）を確認した。証拠video-public.json。
- 動画を含む5983e11の[check](https://github.com/HAIGOOOOO/gravity-core/actions/runs/46550033567)/[preview](https://github.com/HAIGOOOOO/gravity-core/actions/runs/46550027408)も成功。担当Bの追跡画像/動画/発表素材は計3,448,644B/31件（12,000,000B以下、asset-budget.json）。
- 最後のfetchでPR #21がmain69a4227へ取り込まれたことを確認して取り込んだ。方針11/合否文は変更なし。合格は主張せず「提出」を維持する。追補は公開確認の記録2ファイルだけで、再検査済みの製品/動画は変更しない。

## 未確認
実機スマートフォン、支援技術、人の操作感・外観の合否。AIっぽさと見た目の最終判断はリーダー/持ち主に留保する。

## 2026-12-01 動画の保管先変更

2026-12-01：docs/review/B.md の2026-12-01 10:20の指示に基づき、動画をpublic/records-b/から本フォルダへ移動。撮影・公開確認の過去の記録は保持し、動画の内容は変更していない。 上記の動画リンクはGitHub上の移動先へ更新した。公開先での実再生・SHA256一致は移動前に行った確認の記録。
