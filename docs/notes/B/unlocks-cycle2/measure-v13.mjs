import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { createServer } from 'vite';

const out = '.git/b13';
fs.mkdirSync(out, {recursive:true});
const server = await createServer({server:{middlewareMode:true,watch:null,hmr:false},appType:'custom'});
const {createAutoPlay} = await server.ssrLoadModule('/src/fixtures/index.ts');
const {TICK_HZ} = await server.ssrLoadModule('/src/game/constants.ts');
const {rulesVersion} = await server.ssrLoadModule('/src/replay/rules.ts');
const {createCodexStore} = await server.ssrLoadModule('/src/meta/codex.ts');
const {UNLOCKS,evaluateUnlocks,unlockContextFrom} = await server.ssrLoadModule('/src/meta/unlocks.ts');
await server.close();
const version = rulesVersion();
if (!isMainThread) {
  parentPort.on('message', seed => {
    if (!seed) return parentPort.close();
    const auto = createAutoPlay(seed), launchTicks = [], codex = createCodexStore(null);
    let ended = false, steps = 0;
    while (!ended && steps < TICK_HZ * 3600) {
      const batch = auto.step();
      steps++;
      if (!batch.length) continue;
      codex.feed(batch,auto.sim.getSnapshot(),{runIndex:seed-1000,nowMs:0});
      for (const event of batch) {
        if (event.kind === 'launch') launchTicks.push(event.tick+1);
        if (event.kind === 'gameOver') ended = true;
      }
    }
    const snapshot = auto.sim.getSnapshot();
    assert.equal(ended, true, 'time limit at seed ' + seed);
    assert.equal(snapshot.phase, 'over');
    assert.equal(snapshot.tick,steps);
    assert.equal(launchTicks.length,snapshot.stats.launches);
    const found = {};
    for (const entry of UNLOCKS) if (entry.condition.kind === 'codex') {
      const d = codex.discovery(entry.condition.id);
      // 発見の記録がある tick の次の境界で数える。出来事の発生時刻そのものではない。
      if (d) found[entry.condition.id] = d.tick + 1;
    }
    const elapsed = Math.min(180,steps/TICK_HZ);
    const onePlay = unlockContextFrom({
      completedLaunches:launchTicks.filter(t=>t<=elapsed*TICK_HZ).length,
      foundIds:Object.keys(found).filter(id=>found[id]<=elapsed*TICK_HZ)
    });
    parentPort.postMessage({seed,ended,ticks:steps,score:snapshot.score,launches:launchTicks.length,
      launchTicks,found,onePlaySeconds:elapsed,onePlayNotes:evaluateUnlocks(onePlay).unlockedCount});
  });
} else {
  const file = out+'/pace-v13-partial.json';
  const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {version,runs:[]};
  assert.equal(saved.version,version);
  const {runs} = saved;
  const pending = Array.from({length:200},(_,i)=>1001+i).filter(s=>!runs.some(r=>r.seed===s));
  const start = performance.now();
  console.log(version,pending.length);
  await Promise.all(Array.from({length:Math.min(5,pending.length)},()=>new Promise((resolve,reject)=>{
    const worker = new Worker(new URL(import.meta.url));
    worker.on('error',reject);
    worker.on('exit',code=>code ? reject(new Error(String(code))) : resolve());
    worker.on('message',run=>{
      runs.push(run);
      if (runs.length%5===0) {
        fs.writeFileSync(file+'.tmp',JSON.stringify(saved));
        fs.renameSync(file+'.tmp',file);
        console.log(runs.length, Math.round((performance.now()-start)/1000));
      }
      worker.postMessage(pending.shift());
    });
    worker.postMessage(pending.shift());
  })));
  runs.sort((a,b)=>a.seed-b.seed);
  assert.equal(runs.length,200);
  assert.ok(runs.every((r,i)=>r.seed===1001+i && r.ended),'see checkpoint for censored games');
  // 同じ200回の開始位置をずらし、ゲーム間の待ち時間なしで積算する。
  const careers = runs.map((first,offset) => {
    let ticks = 0, launches = 0;
    const found = {}, opened = {}, at = {};
    for (let n=0; n<runs.length; n++) {
      const run = runs[(offset+n)%runs.length];
      for (const [id,tick] of Object.entries(run.found)) found[id] ??= ticks + tick;
      for (const {id,condition} of UNLOCKS) {
        if (opened[id] !== undefined) continue;
        if (condition.kind === 'codex') {
          const tick = found[condition.id];
          if (tick !== undefined) opened[id] = tick / TICK_HZ;
        } else {
          const position = condition.target - launches - 1;
          if (position >= 0 && position < run.launchTicks.length)
            opened[id] = (ticks + run.launchTicks[position]) / TICK_HZ;
        }
      }
      for (const seconds of [180,600,3600]) {
        const limit = seconds * TICK_HZ;
        if (at[seconds] !== undefined || ticks + run.ticks < limit) continue;
        const ctx = unlockContextFrom({
          completedLaunches: launches + run.launchTicks.filter(t => ticks + t <= limit).length,
          foundIds: Object.keys(found).filter(id => found[id] <= limit)
        });
        at[seconds] = evaluateUnlocks(ctx).unlockedCount;
      }
      ticks += run.ticks;
      launches += run.launches;
      if (Object.keys(opened).length === UNLOCKS.length && Object.keys(at).length === 3) break;
    }
    assert.ok(at[600] >= 3);
    assert.ok(at[3600] < UNLOCKS.length);
    return {startSeed:first.seed,opened,at};
  });
  const q = (list,p) => [...list].sort((a,b)=>a-b)[Math.floor((list.length-1)*p)];
  const range = values => ({min:Math.min(...values),p50:q(values,.5),max:Math.max(...values)});
  const distribution = UNLOCKS.map(({id,condition}) => {
    const values = careers.map(r=>r.opened[id]).filter(n=>n!==undefined);
    return {id,condition,observed:values.length,...range(values),p10:q(values,.1),p90:q(values,.9)};
  });
  const report = {
    at:new Date().toISOString(),engine:process.version,
    method:'200 complete real games (1001..1200), authoritative events + CodexStore; '
      + 'launch event and codex discovery ticks counted at next boundary (+1), classic; '
      + '200 overlapping cyclic career windows, immediate restart, simulation time, not independent humans',
    TICK_HZ,version,runs,careers,distribution,
    onePlayNotes:range(runs.map(r=>r.onePlayNotes)),
    careerNotes:Object.fromEntries([180,600,3600].map(t=>[t,range(careers.map(r=>r.at[t]))]))
  };
  fs.writeFileSync(out+'/pace-v13.json',JSON.stringify(report));
  console.log(JSON.stringify({...report,runs:runs.length,careers:careers.length}));
}
