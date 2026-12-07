# 本体の通し・17周目 — 特殊天体の場面へ戻る

## 指示と選んだ1点
- main4b447a4/方針12。⓪の合格とリーダーによる本体接続を受領し、特殊天体が出た記録も含む17周目へ進んだ。16周で直した末尾のタイトル入口は対象から除く。
- **選択: 特殊天体が働いた場面へ、名前で戻る入口が無い。** 一続きの流れは最後まで通り、結果/履歴/再生終端の434,430点が一致し、次のプレイも既存2操作で始められた。一方、3種類の特殊作用が起きているのに「見返す場所」にはその名前がなく、最初の0:17の作用へ進む選択肢が無かった。新しい再生方式を作らず、既存の一覧へ実際の作用を足す1点に絞る。

## 変更前の公開の事実
- 公開main、新規390×844の検査用Edge、通常mouse207回（受理202発）とbrowser clockでタイトル→プレイ→結果→記録→再生終端→タイトル→新プレイ。phase/点数/保存の直接変更なし。人のプレイや操作感の評価ではない。
- 結果/履歴/再生434,430点、終端17321tick。特殊はブラックホール/パルサー/虹の彗星すべて発生。最初の作用はBH open2071tick、pulsar pulse2664tick、comet merge3497tickで、ゲームの実際のイベント索引から確認した。
- 既存の5入口は熱/最後10秒/7連鎖/恒星級/臨界。特殊専用は0。最初の作用0:17はどの入口にも一致しない。初期390で入口はy858.53以降、押した後は既存の盤面復帰が使えるため、今回その移動方法は変えない。
- 通常再生の作用後も確認し、特殊3種の盤面を通した。BHの後は通常の連鎖文、pulse後は出来事文なし、comet後は通常の合体文。今回はこの文全体を作り直すのでなく、名前で場面を選べる入口を優先した。
- 全編原本14,802,569Bは.git/session-dec07-cycle17/before/へ残す。JSONをencoder終了前に保存、close222ms/エラー0。担当Bの12MB上限内へ収めるため、公開用には同じ実記録の入口を短く別撮りし、全編を公開動画と呼ばない。

## 実物3件と案3つ
1. [YouTubeのチャプター](https://support.google.com/youtube/answer/9884579?hl=en)。名前と時刻を手掛かりに、長い映像の特定の部分へ戻る実例。ここでも物理を推測せず、実際の作用tickを使う。
2. [VLCのブックマーク](https://docs.videolan.me/vlc-user/desktop/3.0/en/basic/playback.html)。再び見たい位置を記憶して直接進める実例。既存の再生操作を残し、位置を選ぶ入口を加える点を参照した。
3. [Lichessの解析の操作](https://lichess.org/page/blind-mode-tutorial)。手の履歴へ戻って盤面を見返す実例。時刻だけでなく出来事の名前から選べることを参照した。
- A: 特殊天体の説明文だけを追加する。何が起きたかは補えるが、場面へ戻るためには時間軸を探す必要が残る。
- B: **既存の「見返す場所」へ、各種類が最初に働いたtickを加える。採用。** 検証済みのイベント索引を使い、既存の直前再生/同秒まとめ/盤面復帰/速度復帰をそのまま使える。種類ごとに最初の1件だけにして一覧を埋めない。
- C: 特殊天体専用の再生モードと時間軸を作る。既存の再生と操作が重なり、この1点には広すぎる。

## 実装と検査
- BHのopen、cometのmergeまたはsupernova、pulsarのpulseを各種類1回だけ拾う。発射/着地/ignite/swallow/closeを作用の入口と取り違えない。時刻は既存索引のatを使用し、物理をもう一度回さない。
- 既存一覧へ名前を表示。彗星は合体と超新星の両方を含むので「効いた」とし、合体だけと誤記しない。共有画像のラベル関数にも新しいkindを受け取る分岐を補い、選択する優先順は変更していない。
- 専用の実作用と往復、発射だけ/空/繰返し、彗星の超新星、同じ秒の通常場面とのまとめを検査。対象13件（既存6＋新7）通過、2.77秒。
- 初回の全908件/84files（128.60秒）、型/本番build/見本build成功。独立審査で共有APIだけBH/pulsarの索引が抜ける点を検出。通常入力で特殊3種を起こす共有一致試験を追加し、修正前に赤を確認してから、共有の収集口へopen/pulseを加えた。修正後の関連18件は2.84秒で通過。最終全909件/84files（98.82秒）、型/本番・見本buildが通過。設定/期待値/時間制限は緩めていない。
- 独立審査は元434,430点のcapture/player/共有の見どころ7件完全一致と作用tickを確認。4幅で3種の1click直後1831/2424/3257から、0.5倍で作用＋240tickまで再生。390で盤面0.09〜358.09/停止421.09〜465.09/熱527.09〜548.09と焦点が画面内、横はみ出し0。通常共有/0秒/特殊無し/同秒超新星/繰返し/記録戻り/速度復帰/末尾のnative Enterも確認。接続文の『開いたへ』は引用形へ直し再検査済み。未解決欠点/★は0件、主観の数合わせは作っていない。
- 公開用の変更前は同じ実記録の一覧を短く別撮りした9.80秒/98,749B/390×844/245フレーム。全編を時間/寸法/速度を変えず圧縮し、原本と全フレーム時刻が一致。出典と検証の範囲はCREDITS.md。公開後の原本照合は後で確定する。

## 未確認
人の外観/操作感の合否、実機スマートフォン。自動操作を人の経験として扱わない。保存の奥/新しい再生の仕組み/図鑑/スライドへ広げない。

## 公開版での最終確認
- ソース308e99bのGitHub check/preview成功と、公開再生ページの全JS/CSS名が手元buildと一致した後に再確認。前と同じ434,430点の記録に、0:17 BH / 0:22 pulsar / 0:29 cometの3入口が出る。
- 公開で1click直後1831/2424/3257tick、各作用＋240tickの2311/2904/3737へ停止。盤面/停止/熱量/焦点が画面内、横はみ出し/エラー0。通常2倍を選んだ状態からの場面再生は0.5倍で動き、終わると2倍へ復帰。最後10秒から17321tick/434,430点まで一致した。
- 別の公開文脈でも、終端→タイトルへ（native Enter）→はじめる（Enter）の2操作で新しいプレイを開始。初回の公開通し、独立したローカルの反証検査、本人の公開再確認を分けて記録した。
- [同じ実記録を開く](https://haigooooo.github.io/gravity-core/team-b/dev/replay.html#code=AwOgsIdsB6mHAcoBtAJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6vAWzQLTFsAJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAJmqwLA1AKzQLTF0AJNv0u61AIAAADA0AOzQLTF8AFNv0u6rAIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADApAVNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF-AUAAADAgAKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAJP7S3A1AKzQLTF0ALFk2C61AKqWke_yAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAI5S7nF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AK3hs_F1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTF0AJNv0u61AIAAADAyAKzQLTF1AJNv0u60AIAAADA1AKzQLTFyAJNv0u61AIAAADA0AKzQLTF1AJNv0u6yAIAAADA1AKzQLTFpAUAAADAyAKzQLTF1ALjpSK60AIAAADACUbshQ&from=history&record=35935669-6ff6-4b38-a171-b2807ffcd24c&autoplay=0&score=434430&initial=714d8873&final=31e6c915&playedAt=2026-12-06T23%3A13%3A13.725Z)。下の「見返す場所」から名前を選ぶ。[変更前動画](https://github.com/HAIGOOOOO/gravity-core/blob/team-b/docs/notes/B/flow-cycle17/before.webm)は入口比較の9.80秒、[変更後動画](https://github.com/HAIGOOOOO/gravity-core/blob/team-b/docs/notes/B/flow-cycle17/after.webm)は3入口を示しBHを1clickして作用前後へ進む14.92秒。全3種類の動作は別の公開検査で確認し、動画で3種類すべてを操作したとは呼ばない。
- 動画は通常操作と実時間で撮影（clock操作なし）。数値照合のpublic-checkだけがブラウザ時計を使う。原本の全フレームを時間/寸法/速度を変えずVP9圧縮し、前245/後373フレームの時刻が一致、元と圧縮版の終端再生/エラー0を確認。ブラウザ同時再生検査時のdropは前原本13/圧縮12、後原本17/圧縮16で、記録のframe欠落とは区別する。
- 前98,749B/後330,806B、画像は69,791B/66,439B。出典と加工範囲はCREDITS.md。PR [#38](https://github.com/HAIGOOOOO/gravity-core/pull/38)。素材コミット9ce817aで動画2本/画像2枚のGitHub原本が200かつSHA256一致。同じ原本のローカルEdge実再生も確認し、公開原本の同一性と区別した。担当B素材は10,989,864B/51件で12,000,000B以下。以降は照合記録だけで製品/素材は変更しない。

## 公開素材の照合
- 素材コミット9ce817aで動画2本/画像2枚のGitHub原本が200かつSHA256一致。同じ原本のローカルEdge実再生も確認し、公開原本の同一性と区別した。担当B素材は10,989,864B/51件で12,000,000B以下。以降は照合記録だけで製品/素材は変更しない。
- before.webmは9.80秒/98,749B、after.webmは14.92秒/330,806B。双方390×844で時間が進み、再生エラーなし。原本SHA256/再生値は.git/session-dec07-cycle17/media-verified.json、出典と権利はCREDITS.md。
