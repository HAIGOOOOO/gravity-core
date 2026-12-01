# 記録・12周目：公開の見返す手順

2026-12-01、方針11、main f308014。PR #20の取り込み・合格（リーダー1人の目）を受領。保存の奥は、指定された壊れた補助情報の1件で閉じ、以降は使う側の3点に絞る。

最終結果: PR #21へ提出。全820件/型/本番と見本build/ownership、独立見直し、公開版の通し、公開動画2本の実再生まで完了。以下の「中」「未完了」は途中の記録。

## 指定の修復

除外情報の専用キーへ`x`がある時、JSONの形の破損も読み取り拒否として扱い、DBを読めても注意が消えなかった。読めたが壊れている物は空として扱い、読取時には書き換えない。次の保存で原文を別キーへ退避できてから正形へ直す。DB/通常の1キー保存では記録本体が確定した後に補助情報を修復し、journalでは既存の一括確定の中で退避/書換を行う。退避や書換が拒否されたら元の原文を保って再試行する。既存の未来版保護は保ち、新しい保存の守りは追加しない。

先に追加した14試験は修正前13失敗/1通過。修正後は当該14件を含む保存4ファイル54件と型が通過した。DB/local/journal、空文字/null/違う形、アクセス拒否との区別、退避拒否/書換拒否/再試行、既存未来版の保護を含む。

## 公開版の動画から選んだ3点

新しい検査用ブラウザ、390×844で公開mainを通常pointer＋650msずつのブラウザ時計進行で自動操作。結果560,200点→履歴→再生末尾560,200点→戻る→閉じる→はじめる、まで通過。人の実時間の操作経験や感想とは扱わない。別contextには25件の自動見本の複製を入れ、2ページ目の詳細を開いて比較した。

| 客観的な現象 | 今回の直し |
|---|---|
| 「再生」を押して開いても0:00で停止し、さらに再生1クリックが必要 | 履歴の再生操作から渡す明示flagの時だけ、照合成功後に再生開始。0秒/破損/通常共有は対象外 |
| 2ページ目と詳細を開いた行から再生して戻ると、1ページ目・詳細閉へ戻り対象行が無い | record IDと詳細の状態をURLで引き継ぎ、現在の一覧から同じ行のページ/詳細/焦点を復元 |
| 履歴の「閉じる」の実際の行き先はタイトル | 既存STRINGS.backToTitle「タイトルへ」を使い、行き先を明示 |

3案は①履歴と再生を同じ画面に統合する、②**既存のページ構成のまま再生の意図/戻る文脈/行き先のラベルをつなぐ**、③前後のプレイを自動で連続再生する。②を選ぶ。1件ずつ見返す今の入口とリーダーが決めた配置を保ち、余分なクリックと選び直しを減らせる。①③は画面や遊び方の変更が広く、人が選ぶ見た目の方向まで踏み込む。

## 実物3件

- [ブラウザのセッション履歴](https://developer.mozilla.org/en-US/docs/Web/API/History_API/Working_with_the_History_API)：移動前の状態をURLへ残す実物。今回は新しい保存場所を増やさず、record/detailsだけで戻る行を特定する。
- [YouTubeのプレイヤーパラメーター](https://developers.google.com/youtube/player_parameters#autoplay)：再生開始を明示したURL引数として扱う。今回は履歴で押した「再生」の意図だけを引き継ぎ、再現と得点の照合が終わるまでは動かさない。
- [W3Cのラベルの説明](https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html)：短くても目的が分かる文にする。別ページのタイトルへ移る操作を「閉じる」のままにしない。

公開mainの元動画は.git/session-dec01-cycle12/before/game-complete.webm、page2-complete.webm。数値/手順はgame.jsonとpage2.json。録画用ffmpegの旧cacheは現Playwrightの録画形式に合わず失敗したため、対応するffmpeg実行ファイルだけをPlaywright cacheへ取得して標準録画で完走。package/lock/本体の依存は変更していない。失敗経過をrecorder-attempts.jsonに残す。

公開版の動画/手数の採取はshirabe、本人の指定した再生部分の機械変更は別作業者。設計、保存修復、履歴の戻り方、最後の確認は担当B本人のCodex。独立審査/全体検査/変更後の動画はこのあと同じ12周目で行う。発表スライドは再開していない。

途中保存0ae6d13で全819件/71filesが78.71秒で通過し、型/本番と見本build/ownershipも通過した。本人の390幅の変更後の通しでは、再生1クリックでtick9→143へ進み、追加再生クリック0、末尾11,850点、戻ると同じ2ページ目/対象行/詳細/焦点を保持し、再読込後も保持。タイトルへ→はじめるで再開、例外/横はみ出し0。独立審査でも展開あり/なし/Enter/ブラウザBackと、指定修復のDB/local/journalを確認。軽い指摘の停止後に再生中文が残る点は、一時停止と拡大で止めた時の文をそろえて修正し、型/本番と見本buildを再確認した。最終の独立確認と公開動画を継続中。

最終の修復では、保留の原文xがある後にアクセス拒否/既存未来版へ変わった場合も、既存のreadFailed条件を修復側へ合わせて書き込まないことを確認した。新しい保存の設計は足していない。独立の実DBでもlocal書込0・元原文保持、DB側のA/B保存は継続した。追加1件を含む全820件/71filesは94.43秒で通過、型/本番と見本build/ownershipも通過。

公開team-bの0252533でも390×844の自動操作を録画し、結果255,350点→履歴→再読込→再生末尾255,350点→同じ記録へ戻る→タイトルへ→はじめる、が通過。再生追加クリック0、metadata原文xは退避され正形へ修復、注意なし。合成25件の別contextでも2ページ目/対象行/詳細/焦点を戻し、再読込しても保持、例外/はみ出し0。原本after-public-game/flow-game.jsonとafter-public-context/flow-context.json。

その公開版の実録画から、結果以降の流れだけを切り出したcycle12-flow.webmと、25件の戻り方を示すcycle12-return.webmをpublic/records-bへ用意した。文字や得点は作り替えず、圧縮のみ。先頭が255,350点の結果、末尾が再開したゲームであることもフレームで確認。録画後の製品変更は上記修復の既存読取条件1行だけで、見返すUIは同じ。動画自体の公開先での再生確認はこれから。

## 最終の検査と提出

[実装と動画9a9f33b](https://github.com/HAIGOOOOO/gravity-core/commit/9a9f33bac3455ad94bb50b13fa3de4a6afaedf22)を[PR #21](https://github.com/HAIGOOOOO/gravity-core/pull/21)へ提出。[GitHub検査](https://github.com/HAIGOOOOO/gravity-core/actions/runs/46544591064)と[公開処理](https://github.com/HAIGOOOOO/gravity-core/actions/runs/46544583719)が成功。最終の全820件/71ファイルは94.43秒で通過。実コマンドはnpm.cmd run typecheck、npm.cmd run test -- --pool=threads --maxWorkers=1 --reporter=dot、npm.cmd run build、npm.cmd run build:preview、npm.cmd run check:ownership。source/設定/時間上限/期待値の緩和なし。raw logはfinal-checks-repair.log。

独立審査は初見→失敗条件の順で実施し、今回の範囲で重大残件は未再現。主再生と拡大で停止するとtickは250ms不変、文も一時停止と一致。Shift+Tab→Enterでも開始、開/閉の詳細と2ページ目/対象行/焦点を戻し、ブラウザBackでも同じ文脈を復元した。0秒/失敗4種では勝手に再生せず、戻りhrefは内部のrecord/detailsだけ。普通共有はautoplay=1が残っても手動。修復は実DB/local/journalで破損と拒否を区別し、退避/書換拒否は原文を保ち次の保存で再試行。修復待ち中に拒否/未来版へ変わる時もlocal書込0を確認。外観やAIらしさの主観を判定していない。証拠review/final-summary.json、repair-transition-final.json。

### 公開の通し

公開0252533のteam-bを新しいEdge検査用ブラウザ390×844で自動操作した。通常pointerと650msずつのブラウザ時計進行を使い、結果255,350点→履歴→再読込→再生末尾同点→同じ記録へ戻る→タイトル→はじめる、を通過。再生の追加クリック0、tick 15→147、停止文は「0:01 で一時停止しています。」。検査用のmetadata=xは退避/正形化され、履歴の注意は「全1件 ／ 1〜1件」のみ。これは人の実時間のプレイや感想ではない。after-public-game/flow-game.json。

25件の合成履歴の別contextでは、2ページ目でsynthetic-2の詳細を開いて再生し、戻ると同じ5件/同じ詳細/同じ焦点を復元。再読込でも保持した。前の公開mainは1ページ目/詳細閉へ戻っていた。タイトルの行き先は表示と一致し、そこから1回ではじめるを押して再開。例外/横はみ出し0。after-public-context/flow-context.json。日付/データは例であり、実ユーザーの履歴ではない。

| 確認項目 | 修正前の公開main | 変更後の公開team-b |
|---|---|---|
| 履歴の再生から動き始めるまで | 2クリック | 1クリック |
| 記録へ戻った一覧 | 1ページ目・詳細閉 | 元の2ページ目・詳細開・同じ行に焦点 |
| タイトルへ移る操作名 | 閉じる | タイトルへ |

### 公開した実録画

- [結果から再開までの自動操作](https://github.com/HAIGOOOOO/gravity-core/blob/team-b/docs/notes/B/records-cycle12/cycle12-flow.webm)：10.92秒・390×844・176962bytes。
- [2ページ目と詳細へ戻る自動操作](https://github.com/HAIGOOOOO/gravity-core/blob/team-b/docs/notes/B/records-cycle12/cycle12-return.webm)：8.88秒・390×844・245008bytes。

公開先の2本を実再生し、配布元ファイルとSHA256が一致した。元の公開版の録画から結果以降を切り出し、VP9圧縮しただけで、文字/数値/時間の順番は変えていない。先頭の255,350点の結果と末尾の再開した盤面もフレームで本人確認。録画後の製品変更は修復の既存readFailed条件1行のみで、見返すUIは同じ。原本videos-public.json、published-clips.json。当時の出典はpublic/records-b/CREDITS.mdとこのフォルダのCREDITS.md（移動後は本フォルダのCREDITS.mdへ移記）。

未確認は人の実機/操作感、Safari、実際の保存装置故障、外観の良否。保存の奥は指定の1件で閉じ、比較対象の連続再生やプレビュー等を追加要求へ広げていない。発表スライド、src/app、契約、設定、共通描画は変更しない。

追加後の担当Bの記録画像等とpublic/records-bの動画は合計2,921,653bytes（png/jpg/webm/pptx/pdf）、12MB以内。出典は各フォルダのCREDITS.md。旧Windows予約もDisabledを確認し、同じチャットのCodexアプリ予約だけを継続している。

## 2026-12-01 動画の保管先変更

2026-12-01：docs/review/B.md の2026-12-01 10:20の指示に基づき、動画をpublic/records-b/から本フォルダへ移動。撮影・公開確認の過去の記録は保持し、動画の内容は変更していない。 上記の動画リンクはGitHub上の移動先へ更新した。公開先での実再生・SHA256一致は移動前に行った確認の記録。
