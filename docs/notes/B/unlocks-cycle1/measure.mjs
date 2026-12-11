import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const out='.git/session-dec11-unlocks1';
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
try {
 const {createAutoPlay}=await server.ssrLoadModule('/src/fixtures/index.ts');
 const {TICK_HZ}=await server.ssrLoadModule('/src/game/constants.ts');
 const {UNLOCKS,evaluateUnlocks}=await server.ssrLoadModule('/src/meta/unlocks.ts');
 const runs=[]; const start=performance.now();
 for(let seed=1001;seed<=1200;seed++){
  const auto=createAutoPlay(seed),launchTicks=[];let snap=auto.sim.getSnapshot(),last=0;
  while(snap.phase==='active'&&snap.tick<TICK_HZ*3600){
   auto.step();snap=auto.sim.getSnapshot();
   if(snap.stats.launches>last){assert.equal(snap.stats.launches,last+1);launchTicks.push(snap.tick);last=snap.stats.launches;}
  }
  assert.notEqual(snap.phase,'active','unfinished '+seed);
  assert.equal(last,snap.stats.launches);
  runs.push({seed,ticks:snap.tick,score:snap.score,launches:last,launchTicks});
  if(runs.length%10===0){fs.writeFileSync(out+'/pace-partial.json',JSON.stringify({runs,elapsedMs:performance.now()-start}));console.log(JSON.stringify({runs:runs.length,elapsedSeconds:(performance.now()-start)/1000}));}
 }
 const thresholds=UNLOCKS.map(e=>({id:e.id,target:e.measure({launches:0}).target}));
 const careers=runs.map((_,offset)=>{
  let ticks=0,launches=0,at10,at60;const unlocks={};
  for(let n=0;n<runs.length;n++){
   const run=runs[(offset+n)%runs.length];
   for(const launchTick of run.launchTicks){
    launches++;const elapsed=(ticks+launchTick)/TICK_HZ;
    for(const entry of thresholds)if(launches===entry.target)unlocks[entry.id]=elapsed;
   }
   // 境界で増えた射出を、元のフレーム時刻から数え直す。
   if(at10===undefined&&ticks+run.ticks>=600*TICK_HZ)at10=evaluateUnlocks({launches:launches-run.launches+run.launchTicks.filter(t=>ticks+t<=600*TICK_HZ).length}).unlockedCount;
   if(at60===undefined&&ticks+run.ticks>=3600*TICK_HZ)at60=evaluateUnlocks({launches:launches-run.launches+run.launchTicks.filter(t=>ticks+t<=3600*TICK_HZ).length}).unlockedCount;
   ticks+=run.ticks;
   if(Object.keys(unlocks).length===thresholds.length&&at10!==undefined&&at60!==undefined)break;
  }
  assert.ok(at10>=3);assert.ok(at60<UNLOCKS.length);assert.equal(Object.keys(unlocks).length,thresholds.length);
  return{startSeed:runs[offset].seed,unlocks,at10,at60};
 });
 const quantile=(values,q)=>[...values].sort((a,b)=>a-b)[Math.floor((values.length-1)*q)];
 const distribution=thresholds.map(e=>{const v=careers.map(c=>c.unlocks[e.id]);return{...e,min:Math.min(...v),p10:quantile(v,.1),p50:quantile(v,.5),p90:quantile(v,.9),max:Math.max(...v)};});
 const report={at:new Date().toISOString(),method:'200 finished real auto games, seeds 1001..1200; 200 cyclic career windows share these observations; immediate restart, active simulation time only, no human claims',elapsedMs:performance.now()-start,TICK_HZ,runs,careers,distribution,at10:[Math.min(...careers.map(c=>c.at10)),Math.max(...careers.map(c=>c.at10))],at60:[Math.min(...careers.map(c=>c.at60)),Math.max(...careers.map(c=>c.at60))]};
 fs.writeFileSync(out+'/pace.json',JSON.stringify(report));console.log(JSON.stringify({...report,runs:runs.length,careers:careers.length}));
}finally{await server.close();}
