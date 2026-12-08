# 題目3・図鑑・2周目 — 初発見の場面へ

## 受け取った指示と範囲
- 方針12、main78bc316。PR #39の図鑑1周目は12/8 10:50に合格・本体接続（リーダー1人の目）。開始時に記録IDを割り振り、feedと結果に同じIDを使う接続をリーダーが済ませた。新しい指示は「発見した場面の再生への入口」。
- 今周の1点は、**図鑑の同じ行から、初発見と同じIDのプレイの場面を開き、同じ行へ戻ること**。新しい再生方式や絵、保存の奥、解放/日替わり/スライドへ広げない。既読はリーダーが本体でmarkAllSeenを接続済みで、今周に新しい既読UIを足さない。
- 本体の新規接続は依頼する。src/app、src/codex.ts、契約、ルール、設定、他担当は編集しない。

## 実物3件と3案
- [YouTube公式ヘルプ](https://support.google.com/youtube/answer/57741): 時刻付きリンクで動画の一部分を開ける。見る人に最初から探し直させず、出会った時刻を入口へ含める。
- [Chess.com公式Game Review](https://support.chess.com/en/articles/8584089-how-does-game-review-work): 手ごとの局面を見返す。同じプレイでも、どの時点を見ているかを止めた盤面と説明で示す。
- [GitHub公式・コード行のpermalink](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-a-permanent-link-to-a-code-snippet): 版と行を固定する。図鑑もプレイ番号の表示から推測せず、保存IDと得点/開始終了hashを照合する。
- 確認日2026-12-08。公式説明からの設計の読み取りで、本人や人の使用経験を作っていない。外部素材は取り込まない。

| 案 | 戻る流れ | 判断 |
|---|---|---|
| A 行から既存の再生へ | 1回で出会った場面を停止表示し、同じ行へ戻る | 採用。既存の検証・再生・停止・速度の口をそのまま使い、行との対応も保てる |
| B 履歴一覧を経由 | 図鑑→履歴の行→再生→時刻を探す | 外す。記録のIDは合っても、場面を探す操作が残る |
| C 図鑑の行内へ小型再生 | 行の下で別の盤面/操作を開く | 外す。盤面と操作が二重になり、狭い画面で説明と競合する |

## 実装
- mountCodexWithReplaysへCodexStoreとRunStoreを渡す。readyを待ち、recordIdでだけ結ぶ。IDなし/記録なし/再生なし/前のルール/読取不能は理由を表示し、開けないリンクを出さない。初発見のIDを後の同じrunIndexのプレイへ置き換えない。
- 再生は既存の共有コード/得点/開始終了hashの照合を使い、from=historyの既存レイアウトを再利用。図鑑のentry IDと保存tickを追加する。自動再生を始めず、該当場面を停止表示する。
- ReplayPlayerに検証済みeventIndexへのreadonly参照を公開。通常天体の判定も共通のcodexBodyEventMatchesへまとめ、保存tickと一致する証拠のatを選ぶ。射出のrawtick T→反映T+1、合体はT、初期配置は0を維持する。古い発見の保存tickを書き換えない。
- 証拠のない時刻は近い所へ丸めて成功にせず、最初から開いた旨を説明。戻り先は本体/見本の固定2か所に限定し、外からのURLへは戻らない。同じ天体の行へ焦点を戻す。
- 新しいdev/codex-replay.htmlは専用sessionStorageだけを使う。実計算のseed7/90秒/151,950点/12種の見本と、記録が欠けた場合の一時検査を分ける。本番の保存には触れない。

## 手元で測った事
- 対象99件/3filesと型が通過。実際の自動プレイと再生の索引を使い、初期0、合体457、BH2589→2590、彗星3909→3910、パルサー8529→8530を確認。
- Edge headlessの通常クリックで上記5項目を往復し、停止tick/名前/戻った行の焦点が一致。記録なし/再生なしはリンク0、保存した見本へ戻すと12。壊れた場面指定は説明付きでtick0へ戻った。pageerror0。
- 320/390/768/1280幅の横はみ出し0、場面のリンク最小44px。人の外観・操作感の合否、実タッチ/支援技術、本体の追加接続は未確認。
- 全体検査の初回は935件/86files（84.90秒）、型/本番・見本build/所有範囲が成功。独立審査と公開は進行中。

## 本体へ追加接続してほしい形
- src/codex.tsのmountCodexをmountCodexWithReplaysへ置き換え、createRunStore()を渡す。既存のmarkAllSeenとpageshowのrefreshは維持する。
  `const view = mountCodexWithReplays(root, { store, runs: createRunStore() });`
- 本体の入口/保存ID/feedはリーダーが1周目に接続済み。今周の見本を本体で動いた事としては報告しない。再生側の変更は既存dev/replay.htmlがそのまま使う。
