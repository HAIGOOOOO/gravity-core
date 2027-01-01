# 日替わり4周目 独立審査

2026-12-25 JST、担当B。AGENTS 1.6、題目0 4章を読了。実UIで本番開始を触ってから対象コードを読んだ。外観最終合否は判定しない。人の初見経験は主張しない。

## 件数

- 初回に確認できた実欠点2件、★0件。元の2手順と追加指定されたactive本番/過去再生併存境界は、各修正後の独立再検査ですべて再発なし。最新の確認範囲で残存0件。10個/★最低3個へ数合わせしない。
- 比較表の日付計算・状態分類に新しい破損は再現しなかった。
- AIっぽさの外観候補は3点。以下は人の評価の代替ではない。

## 実欠点（重い順）

1. 非active時の読取失敗からの再確認導線（中、★なし）
   - どこが: 台帳getItemを拒否して障害表示後、拒否を解除してwindow focusを発火し1.2秒待っても、比較3行が「確認できません」、本番開始が非表示のまま残る。
   - なぜ駄目か: 保存先が復帰しても、画面上には再確認ボタンがなく、日付変更・別タブstorage通知・visibilitychange・再読込まで本番と記録を利用できない。visibilitychangeによる復帰は確認したため永久故障とは扱わない。
   - どう直すか: 非active時もfocusでdaily.refresh/renderを呼ぶか、障害時に「記録を再確認」を出す。実根拠: [shinsa-followup.json](shinsa-followup.json) 1〜2、src/dev/daily-demo.ts:248。

2. 一覧更新後、再生盤面の日付が消える（小、★なし）
   - どこが: 12/24実ゲームのコピーを再生中、別タブで無関係な台帳metadataだけを更新すると、notice「2026-12-24の再生です…」が空になり、caption「再生 122秒 129,370点」とsliderだけ残る。
   - なぜ駄目か: 12/25の見出しと今日/昨日/7日前を同時に表示する画面で、現在の盤面がどの日の記録かを明示する唯一の文字が消える。実データの点数や比較表の行は変わらず、読み違えた人の経験は未測定。
   - どう直すか: captionに「2026-12-24の再生」を保持するか、再生日付を別DOMに保存してrender()で維持する。最小期待値は再生元の日付の明示保持。実根拠: [shinsa-followup.json](shinsa-followup.json) 3、src/dev/daily-demo.ts:47,103,238。

読取失敗中に読み込み済み再生の盤面が残ることも確認したが、これは同じ日付出自の問題に含め、別の欠点へ水増ししない。

## 実測した範囲

- fresh storage・現在時刻のUIで「本番を始める」を押し、今日が未完了へ変わることを確認。実ゲームの完走はしていない。
- 人工時計/台帳で2027-01-01 00:00、2024-03-01 00:00（閏年）、2025-03-01 00:00（平年）、2026-05-01 00:00の各1ms前→ちょうど0時を確認。
- 人工台帳で今日=未完了、昨日=開始12/31・終了1/1の0点、7日前=欠測、別の過去日=999,999点を併置。別日での穴埋めなし。読取拒否中は全行unknown/点数非表示。storage通知での復帰と原文不変を確認。
- 新規予約の0tick時、実際の第二タブでrecordId/reservationIdを置換。元タブが0tick中断してfinishを隠し、focusがpracticeへ移ることを確認。
- 新規予約の0tick時、人工読取拒否→解除→「予約を再確認する」押下で0tickのままownedへ復帰。
- COPY of docs/notes/B/daily-cycle3/public-game.json（12/24、129,370点）を再利用して照合・最終tick表示・0tick seekを確認。新しい長尺ゲームは回していない。
- 同コピーで履歴の再生buttonにfocusを置いたまま別タブstorage変更: 同じbuttonの意味上のfocusを維持。再生ファイル消去時はstartへfallback。
- 390x844で取得した各状態のhorizontal overflow=0。実機スマホ・スクリーンリーダーは未確認。
- 狭い既存vitest: daily-comparison.test.ts と daily-demo-replays.test.tsから `-t '日本時間0時|開始日に|昨日が空|未知|未圧縮|拡張|原文'` で対象名を絞り、9 pass / 15 skip / 2 files passed。15 skipは名前フィルタによる意図した対象除外で、setup failureではない。0時4件・日またぎ0点・穴埋め禁止/読取復帰・未知項目原文・未知nested stats・未圧縮nested input原文保護を含む。型/5files96passは受領した初期測定であり、自分の再実行とは混ぜない。

## 素材と未確認

- 非公開の初期画面画像を目視確認、[変更前](before.json)と[変更後](after.json)の表示記録を確認。3日分の得点/IDはCycle3 days.jsonから注入、JST 12/21 noon、replayなしという条件が両report.jsonに記載済み。
- before/after original.webmはデコードしていない。Astraの処理と重負荷を重ねないため、動画の動作所見を主張しない。
- 元からの未接続本体、前周の自然同時表示1回・原因未解明は欠点件数に含めない。自然同時開始の再現試験は今回回していない。
- 上の実欠点2件は `git show HEAD:src/dev/daily-demo.ts` でも同じfocus条件・notice再描画・日付なしcaptionがあり、既存挙動由来。今回の比較表での日付出自/障害からの復旧へ直接関わる残存欠点として記載し、新規混入とは主張しない。
- Astra側のcalendar例外/不正JSON代替/PowerShell事前policy拒否は自分の実測に含めない。
- 当審査の製品ファイル・共有docs・git履歴の変更なし。書込先は.git/d4/shinsa*.mjs/json/mdのみ。全Playwright browser/contextはfinallyで閉じ済み。

## AIっぽさの観察候補（外観合否なし）

1. 上端の小さい英字/スラッシュ肩書き: 「GRAVITY CORE / DAILY」は題目0の小英字見出しの型に当たる。これだけでAI製とは断定しない。
2. 暗い地と青系の文字アクセント: 見出し・日付・連続日数・盤面captionまで青系が広く繰り返され、重要度の違いより同系統の装飾として見える候補。
3. 細い区切り線と同じ調子の行: header・比較表・履歴が似た強さの線で区切られる。機能上必要な線もあるため、機械的に削除すべきとは判断しない。

5件へ水増しせず、動きのAIらしさは動画未視聴につき未評価。

## 比較対象と不足2行

比較対象: Wordle。日々1回の挑戦と連続記録の比較対象として挙げる。今回公式ページと公式helpはwebツールで取得不能で、現行UIを操作して優劣を測ってはいない。日替わり/統計の説明は公開記事 https://awajis.com/us/nyt-wordle/ で確認した。
不足1: 読取障害が直った後、記録を再確認して本番へ戻る導線が画面内にない。
不足2: 再生中の盤面と、その元になった日付を更新に耐えて結びつける表示がない。

## 再現に必要なもの

リポジトリ直下から既存の Node.js、Playwright、Edge を使う。Vite は http://127.0.0.1:5173 で起動済みとし、出力先の private な .git/d4/ を用意する。各 mjs は node docs/notes/B/daily-cycle4/ファイル名 で個別に実行する。再実行すると手元の同名出力を置き換えるので以前の記録は退避する。入力は[3周目の公開自動完走記録](../daily-cycle3/public-game.json)。初期画面の3日分の比較は別検査で[3日分の完走結果](../daily-cycle3/days.json)を使った。

first は初回開始、probe は人工時計を含む境界検査。followup と active-replay は修正後の独立再検査版で、12月25日の実時計で12月24日の記録を再生した。当日以外の再現には同じ日本日付に合わせた検査用時計が必要。修正前の記録は残し、再検査版の出力名はそれぞれ shinsa-recheck.json、shinsa-active-replay-recheck.json とした。

## 根拠ファイル

- [shinsa-first.json](shinsa-first.json) / [shinsa-first.mjs](shinsa-first.mjs)
- [shinsa-probe.json](shinsa-probe.json) / [shinsa-probe.mjs](shinsa-probe.mjs)
- [shinsa-followup.json](shinsa-followup.json) / [shinsa-followup.mjs](shinsa-followup.mjs)
- [変更前](before.json) / [変更後](after.json)。初期画面の画像は手元のみ。

## 修正後の独立再検査（2件限定）

source stableの連絡後、前回の独立probeを最小変更して再実行。修正本体code/datasetを読書きせず、maker assertは使用しなかった。新しい長尺ゲーム/fullsuite/他の検査の繰り返しなし。

- 1件目: 非activeで人工getItem拒否→障害表示→拒否解除→window focusのみ。解除後storage/visibilityイベントなしで、本番開始が再表示され、比較3行は今日12/25=記録なし・昨日12/24=129,370点・7日前12/18=記録なし、履歴12/24と再生buttonが復帰。期待値を満たし再発なし。
- 2件目: 既存12/24 actual public-game.jsonのコピーで再生。無関係metadataの別タブstorage更新後もcaption「2026-12-24 の再生 122秒 129,370点」が残る。timelineにfocusしたHomeで0秒0点へ移っても日付を保持。1440×1000→390×844のresize後も同じ日付を保持。期待値を満たし再発なし。
- 2/2 pass、pageerror=0。finallyでbrowser.close完了、全context/tab閉鎖済み。
- 根拠: [shinsa-recheck.json](shinsa-recheck.json)、実行probe: [shinsa-followup.mjs](shinsa-followup.mjs)。旧症状の根拠[shinsa-followup.json](shinsa-followup.json)は保持。

## 追加指定境界: 本番予約の喪失と過去再生が重なる（修正前の残存記録）

- どこが: 今日12/25の0tick本番予約がactiveのまま、12/24 actualのコピーを再生。実第二タブで今日のrecordId/reservationIdを置換すると、caption「2026-12-24 の再生 122秒 129,370点」が「中断 122秒 129,370点」に変わる。sliderは可視・focus維持。Homeでseekしても「中断 0秒 0点」のまま、過去再生日付と再生種別が戻らない。
- なぜ駄目か: 今日の0tick本番の予約中断表示へ、過去の完了ゲームの122秒/129,370点が混ざり、どのプレイの状態かを誤って結びつける。比較表の点数破損や誤保存は確認していない。
- どう直すか: 再生sliderを残すなら再生元の日付/種別を本番予約の状態と独立して保持し、予約の中断はnotice等へ示す。再生を閉じる設計ならsliderと再生playerも揃えて閉じる。
- 判定: 元の2手順は2/2pass、追加1境界はpass:false。★は付けず同じ「再生出自の保持」問題の残りとして扱い、欠点数を増やすために分割しない。
- 根拠: [shinsa-active-replay.json](shinsa-active-replay.json) / [shinsa-active-replay.mjs](shinsa-active-replay.mjs)。pageerror=0、browserClosed=true。新規ゲームは0tick予約のみで完走なし。
- 検査側の最初の試行では、第二タブのinitScriptがfixtureを再投入して予約を消したため、ID変更の対象がなくprobeが不成立となった。この試行は製品不具合の根拠から除外。absent-keyだけ投入するようprivate probeを直して再実測した結果が上記。

## 最終再検査: 追加指定境界のみ（解消）

元2件は繰り返さず、既存の独立active-replay probeに320resizeと通知の開始日検査のみを足して実測した。製品code/datasetの書込なし、maker結果やassertへの依存なし。

- 今日12/25の0tick本番予約を保持し、COPYの12/24 actualを再生。別タブの予約ID変更後もcaptionは「2026-12-24 の再生　122秒　129,370 点」を維持。
- notice原文は「2026-12-25 の本番を中断しました。このタブの予約がなくなりました。」で、本番開始日と再生日付を区別。
- Homeで「2026-12-24 の再生　0秒　0 点」へseek。320×844 resize後もcaption/noticeの日付と種別を維持。slider可視、focus=timeline、horizontal overflow=0。
- 期待値4項目（再生出自保持・通知の本番開始日・Home=0・320横overflowなし）はすべてtrue、pass:true。pageerror=0、browserClosed=true。新規game完走/fullsuiteなし。
- 根拠: [shinsa-active-replay-recheck.json](shinsa-active-replay-recheck.json)。実行probe: [shinsa-active-replay.mjs](shinsa-active-replay.mjs)。前の再現JSONは保持し、同一欠点2の組合せとして扱う。
