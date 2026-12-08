# 図鑑・2周目の比較素材

- before.webm: 2026-12-08、公開mainの https://haigooooo.github.io/gravity-core/main/codex.html 。新規の390×844 Edge headlessへ、実際の自動プレイseed7/90秒/151,950点から生成した図鑑と同じIDの記録を検査用データとして入れた。本物のユーザーの保存や、人が遊んだ記録ではない。公開の画面は変更せず、ブラックホールの行に再生への入口が0であることを示す実時間自動録画。
- 原本全編をffmpegでVP9/crf32/b:v0/cpu-used4/音声なしへ圧縮。切り出し・拡縮・速度・フレーム順・画面内容の編集はしていない。原本は .git/session-dec08-codex2/before/、検査データと方法は同qa.json/report.jsonに保管する。全フレーム時刻と実再生の検査は追記する。
- 作者はGRAVITY CORE制作チーム。撮影/圧縮/検証はCodex。本プロジェクトの作業記録として使い、既存素材の権利と条件を引き継ぐ。外部の絵・音・書体は追加していない。人の体験や外観の合否を示す資料としては扱わない。

## 変更後
- after.webm: 公開team-bの https://haigooooo.github.io/gravity-core/team-b/dev/codex-replay.html 。beforeと同じqa.json由来の自動seed7/90秒/151,950点の図鑑と再生を、新規contextの専用sessionStorageへ投入。BH行から通常クリック1回で初発見2590tickへ開いて止める短い実時間録画。人のプレイではなく検査データを用いた比較で、全通しの動画ではない。時計/得点/ゲーム進行/再生位置/画面内容は直接書き換えていない。
- 原本全編をVP9/crf32/b:v0/cpu-used4/音声なしへ圧縮。切り出し/拡縮/速度/フレーム順/画面内容の変更なし。原本と圧縮の寸法390×844と全フレーム時刻が一致。前4.4秒/110frame、後7.04秒/176frameで、4本ともブラウザで末尾まで実再生した。作者/利用条件は上記を引き継ぐ。
- afterの原本/公開操作reportは同セッションafter/、全復号ログと最後のフレームはmedia/、全編再生はlocal-media.json。比較用の画像はprivate記録として保持し、公開素材へは追加していない。
