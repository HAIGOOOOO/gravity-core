import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';

// 2周目に測った投数・発見の時刻を、そのまま保存部品に通す。物理の再測定はしない。
const source = JSON.parse(fs.readFileSync('docs/notes/B/unlocks-cycle2/pace-v13.json'));
const server = await createServer({ server: { middlewareMode:true, watch:null, hmr:false }, appType:'custom' });
const {createUnlockStore, UNLOCK_LIMIT} = await server.ssrLoadModule('/src/meta/unlocks-store.ts');
const {UNLOCKS, evaluateUnlocks} = await server.ssrLoadModule('/src/meta/unlocks.ts');
const {rulesVersion} = await server.ssrLoadModule('/src/replay/rules.ts');
await server.close();
const {runs, TICK_HZ, careers} = source;
assert.equal(rulesVersion(), source.version);
assert.equal(runs.length, 200);
assert.ok(runs.every(run => run.ended && run.launches === run.launchTicks.length));
function fixture() {
  const items = new Map();
  const storage = {getItem: k => items.get(k) ?? null, setItem: (k,v) => items.set(k,v)};
  const open = () => createUnlockStore({scope:'demo', storage, lock:async(_,fn)=>fn()});
  return {open,items};
}
let repeats = 0, reopened = 0;
const results = [];
for (const [i, expected] of careers.entries()) {
  const {open} = fixture();
  let book = open(), start = 0, prior = 0;
  const opened = {}, at = {};
  for (let j=0; j<runs.length; j++) {
    const run = runs[(i+j)%runs.length];
    const checkpoints = new Set([run.ticks, ...Object.values(run.found)]);
    for (const target of [600,6000]) {
      const boundary = run.launchTicks[target-prior-1];
      if (boundary) { checkpoints.add(boundary - 1); checkpoints.add(boundary); }
    }
    for (const t of [180,600,3600]) {
      const delta = t*TICK_HZ-start;
      if (delta > 0 && delta <= run.ticks) checkpoints.add(delta);
    }
    for (const tick of [...checkpoints].sort((a,b)=>a-b)) {
      const count = run.launchTicks.filter(x=>x<=tick).length;
      const snapshot = {stats:{launches:count}};
      const codex = {isFound:id=>run.found[id]<=tick};
      const id = 'run-'+run.seed;
      const send = book.connect(id,codex);
      await send(snapshot);
      await send(snapshot);
      repeats++;
      book = open();
      reopened++;
      await book.connect(id,codex)(snapshot);
      assert.equal(book.context().launches, Math.min(prior+count,UNLOCK_LIMIT));
      const notes = evaluateUnlocks(book.context());
      const seconds = (start+tick)/TICK_HZ;
      for (const entry of notes.unlocked) opened[entry.id] ??= seconds;
      if ([180,600,3600].includes(seconds)) at[seconds] = notes.unlockedCount;
    }
    start += run.ticks; prior += run.launches;
    if (Object.keys(opened).length === UNLOCKS.length && at[3600] !== undefined) break;
  }
  assert.deepEqual(opened,expected.opened);
  assert.deepEqual(at,expected.at);
  results.push({startSeed:runs[i].seed, opened, at});
}
// 1投ごとに別プレイとなる極端なケースの保存サイズを実測する。
const {open,items} = fixture(), book = open();
const ids = Array.from({length:5999},(_,i)=>['00000000-0000-4000-8000-'+String(i).padStart(12,'0'),1]);
items.set(book.key, JSON.stringify({version:1,generation:0,full:false,runs:ids,found:[]}));
const worst = open();
assert.equal(worst.context().launches,5999);
const before = Buffer.byteLength(items.get(book.key));
await worst.connect(ids[0][0])({stats:{launches:1}});
assert.equal(worst.context().launches,5999);
await worst.connect('another')({stats:{launches:1}});
assert.equal(open().context().launches,6000);
const after = Buffer.byteLength(items.get(book.key));
const lengths = [36,64].map(length=>{
  const runs = ids.map(([id,n])=>[id.padEnd(length,'x'),n]);
  const raw = JSON.stringify({version:1,generation:0,full:false,runs,found:[]});
  items.set(book.key,raw);
  const times = [];
  for (let i=0; i<21; i++) {
    const start = performance.now();
    const value = open().context().launches;
    times.push(performance.now()-start);
    assert.equal(value,5999);
  }
  times.sort((a,b)=>a-b);
  return {length,bytesUTF8:Buffer.byteLength(raw),opens:times.length,medianMs:times[10],maxMs:times.at(-1)};
});
const summary = {source:'../unlocks-cycle2/pace-v13.json', version:source.version,
  method:'CLASSIC, 200 overlapping career windows, prior measured ticks at discoveries, thresholds, time checks and ends; same-run resend and reopen, no new simulation',
  windows:results.length, matchedOpeningTimes:results.length*UNLOCKS.length,
  matchedTimeChecks:results.length*3, repeats, reopened,
  bytesUTF8For5999SingleLaunchUUIDs:before, bytesUTF8WhenFull:after,
  readMeasurements:{engine:process.version,storage:'Map, no disk, first generation, no discoveries',lengths}};
fs.writeFileSync('docs/notes/B/unlocks-cycle3/results.json',JSON.stringify({...summary,results},null,2)+'\n');
console.log(summary);
