# リーダーへ: 結果の自己ベストを同じルールへつなぐ

Bの変更はsrc/storageの版情報・比較関数と履歴/見本まで。src/appと契約は変更していない。

`src/storage`からbestRunForRulesとrunsForRulesをimportし、`runStore.ready()`が済んだ記録を使う。**今回のrunStore.addより前**の集合を取る。未読込を「前のベスト0」と断定しない。

```ts
const before = runStore.load().runs;
const previous = bestRunForRules(before);
const sameRules = runsForRules(before);
const previousRecords = sameRules.flatMap(entry => entry.record ? [entry.record] : []);
const previousBestScore = previous?.detail.score ?? 0;
const isBest = record.score > previousBestScore;
const goal = resultGoal(record, previousBestScore, previousRecords);
```

- `src/app/app.ts`のfinishRunでsave.bestScoreを使うisBestとresultGoalの入力を上の値へそろえる。次Tier/超新星/連鎖の目標にも旧ルールの記録を混ぜない。
- overlayDataのbestScoreとHUDのbestScoreも同じ版から出す。起動時と新しい保存の確定後に更新し、今回の記録を前の自己ベストに含めない。
- 既存SaveStoreのbestScoreやrecordsをこの値で上書きしない。旧自己ベストはそのまま残る。版不明の旧行は推測で現行へ移さない。
- `bestRunForRules`は記録なしでnull、0点の記録ありならentryを返す。現在のresultGoalは0点を初回相当として扱う既存仕様なので、今回そこは変更していない。
- 比較部品は読み込んで渡された記録を対象にする。RunStoreの既存の履歴上限1,000件は変更していない。

確認例はdev/history-component.html?case=rules。旧1,670,000点/版不明2,000,000点があっても、現行の自己ベストは1,030,000点。src/storage/rule-scores.test.tsでは既存resultGoalに同じ集合を渡し、今回900,000点との差が-130,000、次の目標も現行の到達Tier由来になることを検査した。

本体接続後に、旧記録だけがある端末の最初の1回/現行ベスト未達/更新/同点を結果画面で確認し、17周目の公開通しへ進む。外観と手触りの合否は人の判断に留保する。
