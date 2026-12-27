# 最終の表示確認（2026-12-28）

ゲームの表示不具合の確認記録。画像と動画はプロジェクトの既存CIが作ったもの。外部素材は追加していない。

- 実装はteam-dのbb170d1。ランキングPR #47の8697073と結果PR #55の95a15e2の対象コードが、この公開用の枝と一致することを親がgit diffで確認した。
- ランキングのCI [52130376700](https://github.com/HAIGOOOOO/gravity-core/actions/runs/52130376700)と結果のCI [51084246099](https://github.com/HAIGOOOOO/gravity-core/actions/runs/51084246099)で、それぞれ型・90ファイル975試験・ビルドが成功。ハイフン付きPR枝では自動の担当範囲検査が対象外のため、親がteam-dを指定して別途検査した。
- [変更前のCI画像](https://raw.githubusercontent.com/HAIGOOOOO/gravity-core/0540f53532609fa739e3449e66aeffe607fe6e42/team-d/videos/ranking-responsive.png)では390幅の大得点が2行・40pxになった。固定テーブルの列幅に割合を混ぜたmax()を使うと、実際の得点幅が足りなかった。599px以下の得点列を124pxへ変更し、600〜735pxにも必要な幅を確保した。文字をクリップして隠す処理は加えていない。
- [変更後のCI画像](https://raw.githubusercontent.com/HAIGOOOOO/gravity-core/c7d657a679b285b776ee26738028cfcbda922087/team-d/videos/ranking-responsive.png)では、390幅10件と390・768・1440幅の大得点の4条件すべてで横はみ出し0px、最大1行、Tierとの重なり0件、直前の行1件。得点高さは390で20px、768・1440で22.5px。実寸iframe内の全10件をRangeで測った値。
- [操作の動画・固定版](https://raw.githubusercontent.com/HAIGOOOOO/gravity-core/c7d657a679b285b776ee26738028cfcbda922087/team-d/videos/ranking-responsive.webm)と[公開の検証用見本](https://haigooooo.github.io/gravity-core/team-d/dev/ranking-responsive.html)。公開用CI [52130378312](https://github.com/HAIGOOOOO/gravity-core/actions/runs/52130378312)が成功し、全ページを撮影した。音は含まない。
- [結果の公開動画・固定版](https://raw.githubusercontent.com/HAIGOOOOO/gravity-core/c7d657a679b285b776ee26738028cfcbda922087/team-d/videos/screens.webm)と結果の20条件の実測は ../result-cycle1/。通常モードでの自然終了、SPRINT 90sでの終了と再挑戦も確認した。CLASSIC終了後の再挑戦とスマホ実機は未確認。
- astra（gpt-6.3-astra、medium）が実装と画像検品、親が実操作・CI数値と対象コードの一致を確認。hojoは0体。見た目の最終合否と最低3周の完了は付けない。
