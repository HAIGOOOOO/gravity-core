# 題目4「解放」2周目 — 出会いで開く宇宙の読み物

方針12/main efe5cbd。12/11の部品合格と2周目への3点（ルール説明を鍵にしない・出来事の条件・点の絵）を優先。前回予定の専用累計保存は3周目へ残す。本体・スライドは変更しない。

## 調べた実物3件
- [Hades Codex](https://hades.fandom.com/wiki/Codex): 遭遇・収集・会話・討伐を重ねると記述が段階的に読めるという資料。経験した出来事と読み物を対応させる仕組みを参照。本文取得不可、検索収録文だけの確認で、ゲーム未操作、絵の仕様は未確認。
- [Outer Wilds Ship Log](https://outerwilds.fandom.com/wiki/Computer): 探索で得た情報をMap/Rumorで見返し、新しい情報を印で示す資料。[New Horizons modの資料](https://nh.outerwildsmods.com/guides/ship-log/)でもカードとfactsの関係を確認。後者は原作作者の公式資料ではなくmodプロジェクト。ゲーム未操作。
- [どうぶつの森・任天堂公式](https://animalcrossing.nintendo.com/new-horizons/explore/)と[博物館資料](https://nookipedia.com/wiki/Museum): 寄贈した物の展示と短い説明。実物の姿と説明が並ぶ関係を参照。ゲーム未操作、記事調査だけ。画像/文の転載なし。

## 向きの違う3案
1. 架空の観測室の日誌: 世界の文を褒美にする。架空と分かる継続した世界設定が必要なため今回は保留。
2. 実際の宇宙の短い読み物: 出会った天体から、ゲーム外の天体の話へつなぐ。図鑑の既存発見を使い、絵は同じ描画を呼ぶ。今回はこちらを選ぶ。遊ぶのに必要な情報を報酬と分離でき、出典で確かめられるため。
3. 数値の観測年表: 自分のプレイを時系列に積み上げる。保存と履歴の接続へ広がるため、今周は扱わない。

## 今回の実装
- 遊び方はSTRINGS.howtoStepsを再利用し、0冊の時から開ける。ノート本文は宇宙の話だけ。
- 小惑星/恒星前駆体/パルサーの盤面での発見、5連鎖の4件をCodexStore.isFoundから読み取り、値の配列へ写す。待ち行列を出会い扱いにせず、同じstoreを更新しても以前のcontextは変えない。パルサーの条件は射出で開く既存図鑑と同じ「盤面に出す」で、接触/作用と呼ばない。
- 彗星とブラックホールの2件は600/6,000投。長く遊んだ先の余地も残す。6件ともmainのdrawBody/drawSpecialBodyを静止画として使い、実際の天体の写真ではなくゲームの絵と明示。
- 出典6件はNASAの一次資料。本文は自分で短い日本語に言い換えた。外部の画像や文章の転載なし。天体の事実は下の6資料で確認した。

## 読み物の一次資料
- [小惑星](https://science.nasa.gov/solar-system/asteroids/facts/): 太陽系形成の残り、火星と木星の間の主帯。
- [原始星](https://science.nasa.gov/universe/stars/): 雲が重力で縮んで温まり、初期は収縮由来の熱がエネルギーになる。
- [パルサー](https://science.nasa.gov/mission/hubble/science/science-behind-the-discoveries/hubble-pulsars/): 回転する中性子星のビームを灯台にたとえる説明。
- [散開星団](https://science.nasa.gov/mission/hubble/science/universe-uncovered/hubble-star-clusters/): 同じガスとちりから生まれた星の集まり。
- [彗星](https://science.nasa.gov/solar-system/comets/facts/): 氷・ガス・ちり、太陽光と太陽風による尾。
- [ブラックホール](https://science.nasa.gov/universe/black-holes/anatomy/): 事象の地平面は光も脱出できない境界で、固い表面ではない。

## 途中の検査
- 対象13件成功。初回1件は最大連鎖5の合成snapshotの期待を誤り、既存chainAtLeastがsnapshot.stats.maxChainを証拠にする契約を確認して試験を分離した。製品の判定や試験の閾値は変えない。
- 手元の実自動8秒9投で小惑星1冊、72秒77投で4冊、180秒193投で4冊。0冊で遊び方の熱量/特殊天体を読める。6canvasの描画画素あり。4幅320/390/768/1440で横はみ出し0、読む入口1操作で本文/焦点が画面内、ノート操作44px以上、通常保存原文不変。
- 200全編の再測定、全体検査、独立審査、公開比較は進行中。本体接続/専用累計保存/人の外観・操作感・読み物の価値は未確認。成功を先取りしない。
