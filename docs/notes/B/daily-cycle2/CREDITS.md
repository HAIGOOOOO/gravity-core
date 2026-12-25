# 日替わり2周目の素材

2026-12-21 JST。作品は GRAVITY CORE、全件の作者は GRAVITY CORE 制作チーム、撮影・圧縮・検査はCodex。原作品の利用条件を継承し、本プロジェクトの作業記録として使用。外部の画像・書体・音は追加していない。

| ファイル | 撮影元と場面 | 寸法 | バイト |
|---|---|---|---:|
| before.webm | [4f73b73の公開見本](https://haigooooo.github.io/gravity-core/team-b/dev/daily.html)で再生のみ書込拒否、完了0件。4.60秒・115フレーム | 390×844 | 208,202 |
| after.webm | http://127.0.0.1:5173/dev/daily.html で同じ拒否、得点保存・再生なし。3.60秒・90フレーム | 390×844 | 218,548 |
| main390.png | http://127.0.0.1:5173/ のDAILY開始 | 390×844 | 30,866 |
| main1440.png | http://127.0.0.1:5173/ のDAILY開始 | 1440×844 | 77,845 |
| replay390.png | http://127.0.0.1:5173/dev/daily.html の正常保存後に再読込し再生 | 390×1125 | 132,904 |

動画は新規Edgeで撮影。再生の書き込みだけを拒否し、時計・履歴・点数は注入していない。両方とも自動プレイの実時間収録。ページの読み込み時間が違うため所要時間は比較しない。原本全編をVP9（crf35、b:v 0、cpu-used3、音声なし）に非可逆圧縮。切り出し・拡縮・速度変更なし。原本と圧縮版で寸法・長さ・全フレームの時刻が一致し、4本ともEdgeで最後まで再生した。[全編検査](local-before-after.json)。画像は無編集。

[事前集計](media.json)は docs/notes/B の全PNG・WebM。75件11,259,259 Bに5件668,365 Bを追加。計80件11,927,624 B、12,000,000 Bまで72,376 B。

[変更素材5件](remote-media.json)はすべてHTTP 200で手元のSHA-256と一致。f971df6に固定した[前の動画](https://raw.githubusercontent.com/HAIGOOOOO/gravity-core/f971df630c144b7a3e446a6d451de193649112ad/docs/notes/B/daily-cycle2/before.webm)と[後の動画](https://raw.githubusercontent.com/HAIGOOOOO/gravity-core/f971df630c144b7a3e446a6d451de193649112ad/docs/notes/B/daily-cycle2/after.webm)。
