# 担当B 日替わり5周目 独立審査（初回）

**最新: 修正後の限定再検査は末尾。初回の実欠点3件は、指定された動作・DOM属性・AX名称/説明の確認範囲で残存0件、★0件。実スクリーンリーダーの発話は未確認。** 初回の根拠は削除せず残した。

2026-12-27 JST。AGENTS 1.6・題目0の4章を読み、最初にUIを触ってから指定3ファイルを読んだ。外観の最終合否は出していない。実際の人の迷い・不快感・スクリーンリーダー利用経験を測ったとは主張しない。

## 観測数と再現手順

初回37観測は[基本27](shinsa-review.json)・[追加8](shinsa-extra.json)・[起動時2](shinsa-source-extra.json)の合計。修正後は[対象を絞った13観測](shinsa-recheck.json)。初回の該当箇所は修正前の行番号。

Edgeと開発サーバーを利用し、リポジトリのルートで `node docs/notes/B/daily-cycle5/shinsa-recheck.mjs` を実行する。[台帳と再生のコピー](fixture.json)の作り方は[測定記録](checks.md)に記載。初回の[基本](shinsa-review.mjs)・[追加](shinsa-extra.mjs)・[起動時](shinsa-source-extra.mjs)の検査も同じ起動方法。修正後のコードで初回の症状は再現しない。共有用スクリプトの入出力先を変更し、結果は .git/d5/reproduce/ に分離した。初回が参照した手元の試し撮り動画2本は共有の最終版と異なるため、原本がその出力先にない場合は追加検査の動画2観測を省く。

## 根拠と範囲

- 対象: http://127.0.0.1:5173/dev/daily.html 。既存ViteとEdge Playwrightを使用。
- 元の実記録は12/21・12/24・12/25のactualコピー。`.git/d5/fixture.json` の結合台帳、JST固定時計、Workerの実応答を一時保持する仕掛け、getItem読取拒否は検査用注入。記録や再生を捏造・再構成していない。
- [shinsa-review.json](shinsa-review.json): 比較/履歴から3日×2入口をnative Enter/Spaceで6回再生。worker投入seed/recordId/finalScore/endTick、表示の再生日付/最終得点を確認し、6回ともstorage原文不変。320×568・390×844・720×800・721×800・1440×900の横overflowは全5条件0px。
- 同JSON: 比較focus中の実別タブstorage更新、0時で同記録が今日→昨日、比較外になった同記録を履歴へfocus移動、再生欠落時に利用可の他履歴へfallback、欄外の練習button focus維持を確認。worker待ち中のledger recordId/score/playedAtMs変更3条件はすべて拒否。
- 同JSON: 欠落/旧ルール/破損/読取不可/未完了/台帳破損の6条件は日付・得点の区別を保持し、別日や0点へ自動起動しなかった。
- [shinsa-extra.json](shinsa-extra.json): 本番は予約のみ（新game完走0）。過去12/21 actualを表示したままactive予約を読取拒否→復旧→ID喪失させた5観測で、過去再生captionの日付が本番の日付へ混ざる退行なし。Homeで0秒0点へ移動しても12/21の再生と明示。0時の初期canvasも追加比較したが新たな可視欠点の根拠にはならなかった。
- [shinsa-source-extra.json](shinsa-source-extra.json): 新規再生準備中の元key未来形式/読取拒否。欠落/破損と合わせ4例。同時にアクセシビリティツリーの名称/値を取得。
- narrow既存試験: `node node_modules/vitest/vitest.mjs run src/meta/daily-demo-replays.test.ts -t '未知'` は2 pass /16 skipped。未知nested statsと未圧縮inputの原文保護を確認。型/既存daily96件は渡された成功記録を読み、再実行していない。
- supplied before/after PNGを見比べ、before-raw.webm（390×844、5.96秒）/after-raw.webm（同、5.52秒）をEdgeでdecodeし複数時刻を見た。FFmpeg/fullsuite/新serverなし。pageerrorは各検査JSONとも0。
- 全検査browser/contextをclose済み。書込みはprivate `.git/d5/shinsa*` のみ。製品・共有docs・commit/push変更なし。一時PNGは初回の許可拡張子外と気づいた時点で自分の新規分のみ削除済み、その後追加許可を受けたが再生成はしていない。

## 確認できた欠点（重い順）

実欠点3件、★0件。10件/最低★3件への数合わせはしない。1が今回の動作上の不整合、2・3はアクセシビリティ上の軽い具体的欠落。すべて既存HEADにも同じコードがあり、比較行button追加による新規混入とは断定しない。

1. **新規起動中に保存状態が変わると、利用不可の一覧と起動結果が一致しない（小〜中、★なし）**
   - どこが: 12/24再生をclick→実worker応答を保留→元replay keyを別タブで削除/破損/未来形式化、またはgetItemを拒否→応答を返すと、比較/履歴は「再生なし」「再生データが記録と合いません」「再生を読み取れません」だが、122秒129,370点の再生を新規に開きsliderへfocusする。`src/dev/daily-demo.ts:224-240`。
   - なぜ駄目か: 新しく開いた再生について、同じ画面の保存状態が利用不可と利用中に分かれる。workerが照合したclick時点の正しいsnapshotであり、誤得点・別プレイ再生・データ破壊は再現していない。すでに読み込み済みのplayerを継続してよい4周目のケースとも区別する。
   - どう直すか: 新規playerを採用する直前に、ledgerだけでなく元replayの読取可否/内容も再照合し、変化時はその回の新規起動を止めて再選択を案内する。4例は同根1件にまとめる。

2. **過去再生の領域名が「今日の盤面」のまま（小、★なし）**
   - どこが: 12/25の画面で12/24を表示してもa11y treeは `region "今日の盤面"` の中に `2026-12-24 の再生 122秒 129,370 点`。`dev/daily.html:33` の固定aria-label、`daily-demo.ts:42` のdrawで更新されない。
   - なぜ駄目か: 支援技術に渡す領域名と実際の盤面の日付が矛盾する。視覚captionは正しく、人が実際に誤解したとの測定はしていない。
   - どう直すか: draw時に領域のaccessible nameも再生元の日付/種別へ同期する（または日付を誤断定しない共通名にする）。

3. **再生位置のaccessible valueがtickの生値（小、★なし）**
   - どこが: 12/24の122秒地点でa11y treeは `slider "再生位置": "14742"`、aria-valuetextはnull。`daily-demo.ts:235-239,242`。
   - なぜ駄目か: 画面の秒表示と操作部の数値の単位が一致せず、14742が再生時間として読めない。実スクリーンリーダーでの読み上げ/利用者試験は未確認。
   - どう直すか: seek/drawに同期してaria-valuetextへ「2分2秒／全2分2秒」等の時間を渡す。内部tickの値は維持してよい。

## AIっぽさの質問

写真と動画に見える型の候補は、細枠の同型丸角buttonの反復、小さい英字monospace見出し、header/比較/履歴/footerの似た太さの区切り線の3点。これらは人が作った画面にもあり、機能上必要な線も含むので、AI制作の断定や外観不合格にはしない。5件へ埋めるだけの根拠はない。人の評価は未確認。

## 実在作品1つと不足2行

比較対象は **Trackmania**。順位の記録からその記録のghostを直接開ける点を、今回の「結果→同じ再生」の参照として選んだ。[公式の再生説明](https://doc.trackmania.com/play/watch-replays/)を閲覧済み。ただし実作品を今回操作して優劣の順位を測ったわけではない。

不足1: 新しく開く記録の利用状態を、一覧の表示と起動直前の確認まで一貫させる必要がある。
不足2: 再生元と位置を、視覚captionだけでなく領域名と時間のaccessible valueにも渡す必要がある。

未確認: 実機スマホ、実スクリーンリーダー、人の外観評価、今回は動かしていない通常保存/v1移行/保持8の全境界。これらを成功や欠点として捏造していない。

## 修正後の限定再検査（2026-12-27 JST）

rootから全source最終stable・maker全browser終了の連絡を受け、既存probeと同じ実12/24コピー/結合台帳/固定時計/実Worker応答保留を使って独立再検査した。検査者作成の [shinsa-recheck.mjs](shinsa-recheck.mjs)、根拠 [shinsa-recheck.json](shinsa-recheck.json)。メーカーのassertを使っていない。新game0、本番予約も追加なし、新server/fullsuite/FFmpegなし。

**13観測すべて期待値一致、assert失敗0・pageerror0。元の欠点3件はこの限定範囲で残存0、★0。** 内訳は新規起動6条件、a11y同期6観測、読み込み済みplayer継続1観測。初回の全境界を広く繰り返したという意味ではない。

- 元の4例: 実Workerの応答が届いた後でアプリへの受け渡しだけを待たせ、元replay keyを削除/破損/未来format=99へ変更、またはgetItemを拒否。4/4で新規sliderはhiddenのまま、noticeと比較/履歴の理由がそれぞれ「再生なし」「再生データが記録と合いません」（破損/未来format）「再生を読み取れません」に一致。台帳原文と注入後のsource原文は不変。captionは操作前の初期盤面のままであり、失敗して別プレイ/0点の再生を開いたとは扱わない。
- `current.raw`分岐: 同じkey/recordIdでcreatedAtだけを `.451Z`→`.452Z`（1ms）へ変更。直接readの診断は `state:ready`、seed/得点/IDを変えない内容差を保持し、一覧の再生入口は利用可能。待っていた新規起動は「再生データが変わりました。もう一度お選びください。」で拒否。新規sliderはhidden、元台帳/変更後原文を保護。
- 変更なし: 正しいsnapshotを開き、workerに送ったseed=294761333・recordId=8ab4e398-114e-4dbc-ae7a-4c2c90dad0a6・finalScore=129370・endTick=14742、caption「2026-12-24 の再生　122秒　129,370 点」、focus=timelineを確認。storage原文は変更なし。
- a11y同期6観測: 初期末尾、native Home、native End、320×568へのresize、1440×900へのresize、読み込み済みsource削除後Home。すべて領域のAX computed nameが実captionと同じ日付/種別/秒/得点になり、`aria-labelledby="caption"`。sliderのDOM `aria-valuetext` は末尾 `122秒 / 全122秒`、Home `0秒 / 全122秒`。`aria-describedby="caption"` の参照文字とsliderのAX descriptionも実captionに一致。横overflow0px。
- 読み込み済みplayer: 正常起動した後に実別タブから元keyを削除。一覧は「再生なし」へ更新するが既ロードsliderは可視のまま、native Homeで「2026-12-24 の再生　0秒　0 点」へ移動でき、focus=timeline。これは維持すべき動作であり、新規起動中のsource変化拒否とは区別した。

### 確認できた所と例外

修正後、DOM `aria-valuetext` は時間文字列へ同期し、AX descriptionにも日付・秒が渡っている。一方、今回EdgeのCDP AX treeではsliderの数値`value`および`valuetext` propertyが14742/0というtickのまま観測された。このプロトコル上の値まで時間表示へ変わったとは主張しない。DOM属性とAX説明の期待値は満たしたが、実スクリーンリーダーがどちらをどの順で発話するかは未確認で、読み上げ成功を捏造していない。

検査中の例外0、検査assert失敗0、pageerror0。`browserClosed:true`、全検査browser/context/CDP sessionは終了済み。製品/共有docsの編集、commit/pushなし。限定再検査の追加出力もprivate `.git/d5/shinsa*` のみ。
