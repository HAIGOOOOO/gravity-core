# 履歴の部品をつなぐ時

入口は`src/meta/history.ts`の`mountHistory`。本体のタイトル/結果画面の入口と、実際の再生画面への遷移はリーダーが担当する。

```ts
import { mountHistory } from '../meta/history';

const history = mountHistory(root, {
  store: runStore,
  bestScore: save.bestScore,
  onReplay,
  onClose,
  text: historyText,
});
root.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
await history.ready;
```

`onReplay(id)`では`runStore.replay(id)`を既存の再生へ渡す。部品は共有URLを経由しないので、共有文字列を作れない記録も再生側で扱える。現在とルールが違う物は再生操作を出さない。コールバックはクリックの中で同期に呼ばれる。Promiseを返す場合は、その完了まで連打を防ぎ、拒否時に説明を出す。

再生待機は読込の状態欄とは分ける。別の表示へ更新した後の遅い再生拒否は、新しい読込説明を上書きしない。onReplayのPromiseが返らない場合でも部品は閉じられるが、再生の処理期限や取り消しは進行役で扱う。

閉じる/部品内のEscapeでは、自分のsectionと待機を片づけてから`onClose()`へ返す。入口へフォーカスを戻す処理や、本体の画面状態は`onClose`で扱う。外側をモーダルにする場合の背景操作制限も本体側で行う。`dispose()`だけなら`onClose`は呼ばず、rootの他の子も消さない。

通常ページへの埋込みでも使えるため、初回のフォーカスは自動で奪わない。モーダルとして開く場合は、上の例のように呼出側で有効な操作へ移す。読み込み中でも閉じるボタンは有効なので、キーボードで戻れる。

同じ部品を再表示する時は`await history.refresh()`。別タブの保存も反映するため、内部で毎回store.ready→loadを行う。閉じた後はもう一度mountする。`ready`は初回の表示処理が落ち着くまでのPromiseで、読み取り成功の保証ではない。読めない/新しい版/未保存などの状態は画面へ表示する。待機が返らない時も5秒で再試行へ戻る。

`bestScore`は既存のSaveStoreにある全期間の最高を渡す。渡さない場合は保持中の履歴の最高になり、履歴外の最高は推測しない。同点は新しい1件だけを表示する。履歴にそれ以上の記録が増えた場合も読込時に更新する。

`historyText`は省略可能な`Partial<HistoryText>`。既定の日本語は`src/meta/history-text.ts`の`DEFAULT_HISTORY_TEXT`。本体接続時にstringsから渡す対象は、見出し・閉じる/再読込/再試行・状態説明・最高印・再生/再生なし/ルール不一致・詳しい記録のラベル・ページ送り・件数と要約の書式。担当Bは`src/ui/strings.ts`を変更していない。
