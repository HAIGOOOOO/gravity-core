# 本体の通し・16周目 — 見返したあと、次のプレイへ

## 指示と選んだ1点
- 2026-12-04、main575f5d7/方針11を取り込み。12/3 22:15にPR #24/題目2の見返す流れは合格で区切った。16周目は公開本体をタイトル→遊ぶ→結果→記録→再生→もう一度と通し、弱い1点だけを選ぶ指示。
- **選択: 再生の末尾から次のプレイへ行く道筋。** ほかの段階は正常に通り、結果/履歴/再生も227,970点で一致した。一方、最後の画面には「もう一度再生」だけが見え、新しいプレイへは上スクロール→記録へ戻る→タイトルへ→はじめるが必要だった。この同じ全体フローの中で、次に遊ぶ目的へ直接進めず、一度見終えた一覧へ戻る所を選んだ。
- 保存の奥/新しい開始処理/新しい仕組み/スライド/新題目は追加しない。直す対象は次のプレイへの道筋1点のみ。

## 変更前の公開動画と事実
- 公開main/?seed=7、新規390×844のEdge文脈。通常mouse入力153回、50ms押下/650ms刻みbrowser clockで終了。score/phaseの直接書換えや保存故障注入なし。自動操作であり、人の手/経験/感想ではない。
- 結果/履歴/再生末尾227,970点、末尾12850tick。末尾は通常の「最後の10秒を再生」とclock進行で到達し、時間軸の値を直接変えなかった。
- 次のプレイは3クリック（記録へ戻る→タイトルへ→はじめる）と上スクロール1回。戻る入口はy=-122..-78で画面外、見えている「もう一度再生」はy421.09..465.09。全編のUIクリック7/10画面の横はみ出し0/エラー0。結果の「もう一度」は見えているが、今回の通しでは記録/再生を通るため押していない。
- [変更前の全編動画](https://github.com/HAIGOOOOO/gravity-core/blob/team-b/docs/notes/B/flow-cycle16/before-flow.webm)をdocsへ保存した。元は110.64秒/8,974,137B、VP9圧縮版は110.64秒/4,810,158B/390×844/2,766フレームで、タイトルから新プレイまで全編を保持。通常速度の時間進行/終端到達/エラーなしをブラウザで確認した。冒頭の白い待機画面も元のまま保持し、時間/寸法/順序/再生速度を変えていない。出典はCREDITS.md。
- 独立採取の証拠 .git/session-dec04-cycle16/before/flow.json、candidate.json、07-replay-end.png、flow-complete.webm、video-meta.json。選ぶ判断は本人が行い、別の作業者の好みや架空の人の感想へ置き換えない。

## 実物3件と案3つ
1. 既存の公開本体の結果画面。終わった直後に「もう一度」が見えて次のプレイへ進める。同じ目的が見返しの後だけ遠回りになっている点を比較した。
2. [MDNのa要素](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/a)。既存ページへの移動は通常のhrefで行える。タイトルから始める既存の流れを利用し、ゲーム開始用の新APIやURL引数を足さない。
3. [W3C Link Purpose](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context)。行き先と目的が文字/文脈から分かるようにする。「次のプレイ」の文脈に「タイトルへ」と書き、押すだけで新ゲームが始まるという誤った文にしない。
4. [YouTubeの次の動画](https://support.google.com/youtube/answer/6327615?hl=en)。見終わる位置で次の行き先を示す実例として比較した。ここでは自動で次を始める機能を採らず、見終わった人が既存のタイトルへ移動する入口を選べる形だけに使う。
- A: 再生の中で新しいゲームを自動開始する。手数は減るが、本体の進行や開始の仕組みを変更する必要がある。
- B: **末尾でだけ、既存のタイトルへ戻る入口を再生操作の近くへ出す。採用。** 上スクロールと一覧への寄り道を外し、タイトル→はじめるの既存2操作へ戻せる。
- C: 戻る入口を常に固定する。スクロールは減るが、見終えた一覧を経由する手数は同じ。

## 実装・検査
- ソースはsrc/devの3ファイルのみ。history文脈で停止中かつtick=endTickになった時、再生操作の近くへ「次のプレイ／タイトルへ」を出す。通常のhref `../` で既存のタイトルへ移動し、既存の「はじめる」を押す。新しい開始処理/URL引数/自動移動/保存変更はない。
- 再生途中・もう一度再生中・巻戻し中には隠し、無効/準備/中止の時も隠す。有効0秒は既に末尾なのでタイトルへ移動できる。通常共有/通常見本には入口DOMを作らない。既存の「記録へ戻る」と「もう一度再生」は残す。
- 本人の手元390幅: 227,970点/12850tickの実記録を開き、通常の最後10秒とclock進行で末尾へ。タイトル入口y473.09..517.09/高さ44px、焦点→Enter→タイトル→はじめるの2操作/追加スクロール0、エラー/横はみ出し0。before-end.pngとafter-end.pngで位置を比較できる。
- 独立検査: 320/390/768/1440で末尾入口が44px高/画面内、native Tab/Enterで同じ2操作。390の焦点枠y471.09..519.09も画面内。公開prefixのURL解決は無改変HTMLのmapによる検査であり、実配信後の確認とは分ける。指定範囲で未解決★未再現。証拠は.git/session-dec04-cycle16/review/。
- 全836件/73files通過（159.54秒）、型/本番build/見本build成功。設定・期待値・時間制限を緩めず、試験役に実行を委託した。小さいDOM/CSS変更をなぞる新しい単体試験は足さず、表示状態と実際の移動をブラウザで確認した。本人によるownershipは9件すべて許可範囲、diffの空白検査も通過。
- 公開ソース0f765e3のcheck/preview成功を確認し、公開replayのJS/CSSを含む全asset名が手元の見本buildと一致した。公開team-b/?seed=7の新規390×844文脈で、タイトル→遊ぶ→結果→記録→再生末尾→タイトル→新プレイを再採取。通常pointer 168回、結果/履歴/再生は254,580点、末尾14084tick。最後の道筋は2クリック/追加スクロール0、全9画面の横はみ出し0/エラー0。保存操作/故障注入/得点やphaseの直接書換えはない。
- 公開の末尾入口はy473.09..517.09/高さ44px。本人の公開確認と、別作業者のローカル独立審査を区別する。全体の状態記録は.git/session-dec04-cycle16/after-public/へ保存。全編録画の保存が止まり0Bだったため公開せず、同じ実記録を新しい文脈で開いて最後10秒→タイトル→新プレイを実時間の通常操作で別撮りしたafter-flow.webmをdocsへ置く。
- [同じ実記録を開く](https://haigooooo.github.io/gravity-core/team-b/dev/replay.html#code=AwOHneOIB4RupwGwAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAh_HNsDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMDQArNAtMXMAk2_S7rQAgAAAMDUArNAtMXQAk2_S7rMAgAAAMDQArNAtMXUAk2_S7rQAgAAAMDMArNAtMXQAk2_S7rUAgAAAMBpY4CI&from=history&record=be41588c-5d80-4c99-b86d-bf5ae8282ed7&autoplay=0&score=254580&initial=320e2846&final=0000081f&playedAt=2026-12-04T01%3A33%3A19.309Z)。「最後の10秒を再生」で末尾へ進める。入口は末尾だけに出る。PR [#25](https://github.com/HAIGOOOOO/gravity-core/pull/25)。素材コミット3334974で動画2本/画像2枚のGitHub原本が200かつSHA256一致。同じ原本のローカルEdge再生も確認し、GitHub上のダウンロード一致と区別した。担当Bの追跡素材は9,570,358B/43件、12,000,000B以下。以降は照合記録だけで、製品/動画/画像は変更しない。

## 動画の採取と比較の範囲
- 変更後の動画は公開team-bの同じ実記録を新規390×844文脈で開き、最後10秒→末尾→タイトル→はじめるを通常操作で別に採取。browser clock/時間軸値の直接変更なし。末尾まで実時間9.979秒、そこから2クリック/追加スクロール0、エラー0。前半の「最後の10秒を再生」への準備スクロールと、末尾到達後の追加スクロールは分けて数える。
- 原本1,643,679Bから全編をVP9圧縮し376,654B。双方19.72秒/390×844/493フレームで、切出し/寸法/速度変更なし。ブラウザの実再生と終端到達、先頭/中間/末尾を確認し、本文/得点を作り替えていない。初回の撮影は画面外のlast10操作前に停止し、その動画も公開していない。
- 全編撮影の失敗とは別に、末尾の道筋が通る事実は公開の全体操作/保存した画面と状態、実時間の別撮り動画の双方で確認した。

## 公開素材の照合
- 素材コミット3334974で動画2本/画像2枚のGitHub原本が200かつSHA256一致。同じ原本のローカルEdge再生も確認し、GitHub上のダウンロード一致と区別した。担当Bの追跡素材は9,570,358B/43件、12,000,000B以下。以降は照合記録だけで、製品/動画/画像は変更しない。
- before-flow.webm: 4,810,158B / 110.64秒。after-flow.webm: 376,654B / 19.72秒。どちらも390×844、ローカルブラウザで時間が進み、エラーなし。ファイル全体のSHA256は.git/session-dec04-cycle16/media-verified.jsonへ保存。出典/作者/権利と編集の範囲はCREDITS.md。
- ローカルの開発ページも200/GRAVITY COREのタイトルを確認し、サーバーは起動したまま。

## 比較の範囲と未確認
- 前後は別の正常なプレイなので、得点/終了tickは異なる。比較するのは再生末尾から新プレイへの操作数と追加スクロールだけで、得点やプレイ時間を改善指標に使わない。
- 人の操作感/外観の合否、実機スマートフォン。自動pointer/clockを人のプレイと呼ばない。素材はdocsだけへ保存する。
