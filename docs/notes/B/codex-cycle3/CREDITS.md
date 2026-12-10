# 図鑑・3周目の比較素材

- before.webm: 2026-12-10、公開main https://haigooooo.github.io/gravity-core/main/codex.html 。新規390×844 Edge headlessへ、既存計算で作った実自動70秒/11種の図鑑rawを検査用に投入。初期viewportに未発見の手がかりが出ていない部分だけを実時間で録画。全スクロールの計測と原本は同セッションbefore/、この短い撮影原本はbefore-short/に保存。人のプレイや既存ユーザーの保存ではない。
- after.webm: 2026-12-10、公開team-b https://haigooooo.github.io/gravity-core/team-b/codex.html 。同じrawを新規contextへ投入し、通常のclick1回で未発見1件を表示。scrollY0、発見11/12と保存原文は不変。時計/ゲーム進行/画面内容は直接変更しない。原本と操作reportは同セッションafter/。
- どちらも原本全編をVP9/crf36/b:v0/cpu-used0/音声なしで圧縮。切り出し/拡縮/速度/フレーム順/画面内容の変更なし。前3.84秒/96frame、後2.64秒/66frame。原本と圧縮の390×844/全フレーム時刻一致、4本とも末尾まで実再生。復号ログと最後のフレームはmedia/、全編再生はlocal-media.json。
- 作者はGRAVITY CORE制作チーム。撮影/検証はCodex。本プロジェクトの作業記録として使い、既存素材の権利と条件を引き継ぐ。外部の絵/音/書体は追加していない。人の体験や外観合否の資料とは呼ばない。画像はprivate検査記録だけで公開素材へは追加しない。

## 3周目の公開原本の確認
- 新旧4素材はcommit 351ac8bのGitHub上でHTTP200/原本SHA256一致。担当B素材合計11,993,706B/60件、上限12,000,000B以内。 同じ撮影原本との全フレーム時刻/全編再生を済ませたバイト列を照合した。完全なSHA256と取得結果は .git/session-dec08-codex3/remote-media.json。古い166a4f5での照合は履歴として保持し、今回の最終圧縮版とは区別する。
