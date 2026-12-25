import fs from'node:fs';import assert from'node:assert/strict';import {createServer}from'vite';
const out='.git/session-dec13-unlocks2';fs.mkdirSync(out,{recursive:true});
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
 const{createAutoPlay}=await server.ssrLoadModule('/src/fixtures/index.ts');
 const{TICK_HZ}=await server.ssrLoadModule('/src/game/constants.ts');
 const{createCodexStore}=await server.ssrLoadModule('/src/meta/codex.ts');
 const{UNLOCKS,evaluateUnlocks,unlockContextFrom}=await server.ssrLoadModule('/src/meta/unlocks.ts');
 const previous=JSON.parse(fs.readFileSync('docs/notes/B/unlocks-cycle1/pace-results.json'));
 const runs=[],start=performance.now();
 for(let seed=1001;seed<=1200;seed++){
  const auto=createAutoPlay(seed),events=[],launchTicks=[];let ended=false,steps=0;
  while(!ended&&steps<TICK_HZ*3600){
   const batch=auto.step();steps++;events.push(...batch);
   for(const event of batch){if(event.kind==='launch')launchTicks.push(event.tick+1);if(event.kind==='gameOver')ended=true;}
  }
  const snapshot=auto.sim.getSnapshot();assert.equal(ended,true);assert.equal(snapshot.phase,'over');assert.equal(snapshot.tick,steps);assert.equal(launchTicks.length,snapshot.stats.launches);
  const old=previous.runs.find(r=>r.seed===seed);assert(old);assert.deepEqual({ticks:snapshot.tick,score:snapshot.score,launches:snapshot.stats.launches,launchTicks},{ticks:old.ticks,score:old.score,launches:old.launches,launchTicks:old.launchTicks});
  const codex=createCodexStore(null);codex.feed(events,snapshot,{runIndex:seed-1000,nowMs:0});
  const found={};for(const entry of UNLOCKS)if(entry.condition.kind==='codex'){const d=codex.discovery(entry.condition.id);if(d)found[entry.condition.id]=d.tick;}
  const elapsed=Math.min(180,snapshot.tick/TICK_HZ);
  const onePlay=unlockContextFrom({completedLaunches:launchTicks.filter(t=>t<=elapsed*TICK_HZ).length,foundIds:Object.entries(found).filter(([,t])=>t<=elapsed*TICK_HZ).map(([id])=>id)});
  runs.push({seed,ticks:snapshot.tick,score:snapshot.score,launches:snapshot.stats.launches,launchTicks,found,onePlaySeconds:elapsed,onePlayNotes:evaluateUnlocks(onePlay).unlockedCount});
  if(runs.length%20===0){fs.writeFileSync(out+'/pace-partial.json',JSON.stringify({runs}));console.log(JSON.stringify({runs:runs.length,seconds:(performance.now()-start)/1000}));}
 }
 const careers=runs.map((_,offset)=>{
  let ticks=0,launches=0;const found={},opened={},at={};
  for(let n=0;n<runs.length;n++){
   const run=runs[(offset+n)%runs.length];
   for(const[id,tick]of Object.entries(run.found))if(found[id]===undefined)found[id]=ticks+tick;
   for(const entry of UNLOCKS){if(opened[entry.id]!==undefined)continue;
    if(entry.condition.kind==='codex'){const tick=found[entry.condition.id];if(tick!==undefined)opened[entry.id]=tick/TICK_HZ;}
    else {const position=entry.condition.target-launches-1;if(position>=0&&position<run.launchTicks.length)opened[entry.id]=(ticks+run.launchTicks[position])/TICK_HZ;}
   }
   for(const seconds of[180,600,3600])if(at[seconds]===undefined&&ticks+run.ticks>=seconds*TICK_HZ){
    const ctx=unlockContextFrom({completedLaunches:launches+run.launchTicks.filter(t=>ticks+t<=seconds*TICK_HZ).length,foundIds:Object.entries(found).filter(([,t])=>t<=seconds*TICK_HZ).map(([id])=>id)});at[seconds]=evaluateUnlocks(ctx).unlockedCount;
   }
   ticks+=run.ticks;launches+=run.launches;
   if(Object.keys(opened).length===UNLOCKS.length&&Object.keys(at).length===3)break;
  }
  assert.ok(at[600]>=3);assert.ok(at[3600]<UNLOCKS.length);
  return{startSeed:runs[offset].seed,opened,at};
 });
 const q=(list,p)=>[...list].sort((a,b)=>a-b)[Math.floor((list.length-1)*p)];
 const distribution=UNLOCKS.map(entry=>{const values=careers.map(r=>r.opened[entry.id]).filter(n=>n!==undefined);return{id:entry.id,condition:entry.condition,observed:values.length,min:Math.min(...values),p10:q(values,.1),p50:q(values,.5),p90:q(values,.9),max:Math.max(...values)};});
 const range=values=>({min:Math.min(...values),p50:q(values,.5),max:Math.max(...values)});
 const report={at:new Date().toISOString(),engine:process.version,method:'200 complete real games (1001..1200), authoritative events + CodexStore; every final score/tick/launch tick matches cycle1; 200 overlapping cyclic career windows, immediate restart, simulation time, not independent humans',TICK_HZ,computeMs:performance.now()-start,runs,careers,distribution,onePlayNotes:range(runs.map(r=>r.onePlayNotes)),careerNotes:Object.fromEntries([180,600,3600].map(t=>[t,range(careers.map(r=>r.at[t]))]))};
 fs.writeFileSync(out+'/pace.json',JSON.stringify(report));console.log(JSON.stringify({...report,runs:runs.length,careers:careers.length}));
}finally{await server.close();}
