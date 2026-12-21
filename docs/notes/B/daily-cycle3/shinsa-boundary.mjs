import fs from 'node:fs';
import { chromium } from 'playwright';
const actual=JSON.parse(fs.readFileSync('.git/d3/game.json','utf8'));
const key='gravity-core:demo:daily:v2',prefix='gravity-core:demo:daily:replay:';
const ledger=JSON.parse(actual[key]),day=Object.keys(ledger.official)[0],source={dateKey:day,...ledger.official[day]};
const url='http://127.0.0.1:5173/dev/daily.html';
const out={at:new Date().toISOString(),method:'Edge Playwright, existing Vite. Injected storage/clock/response gates are labelled. Both completion requests reuse one actual finished record from .git/d3/game.json (no additional long game runs).',source,checks:[],errors:[],complete:false};
const check=(name,ok,detail,kind='injected boundary')=>out.checks.push({name,ok,kind,detail});
const browser=await chromium.launch({channel:'msedge'});
const watch=p=>{p.setDefaultTimeout(10000);p.on('pageerror',e=>out.errors.push(String(e)));};
const ui=async p=>p.evaluate(()=>({state:document.querySelector('#state').textContent,guide:document.querySelector('#guide').textContent,notice:document.querySelector('#notice').textContent,caption:document.querySelector('#caption').textContent,date:document.querySelector('#date').textContent,finish:!document.querySelector('#finish').hidden,finishLabel:document.querySelector('#finish').textContent,start:!document.querySelector('#start').hidden,focus:document.activeElement.id||document.activeElement.dataset.replay,raw:window.__probe?.rawGet?window.__probe.rawGet():localStorage.getItem('gravity-core:demo:daily:v2')}));
try {
 const context=await browser.newContext({viewport:{width:390,height:844}}),p=await context.newPage();watch(p);await p.goto(url);
 const result=await p.evaluate(async({actual,key,prefix,source})=>{
  const {createDailyChallenge,dailySeed}=await import('/src/meta/daily.ts');
  const {demoReplays}=await import('/src/meta/daily-demo-replays.ts');
  const {parseReplay,serializeReplay}=await import('/src/replay/record.ts');
  const record=parseReplay(actual[prefix+source.recordId]),r=[],c=(name,ok,detail)=>r.push({name,ok,detail});
  const ended=source.playedAtMs,time=ended-1000;
  async function fixture(){
   const map=new Map();let denied=false,tail=Promise.resolve();
   const store={getItem:k=>{if(denied)throw Error('injected read refusal');return map.get(k)??null;},setItem:(k,v)=>map.set(k,v),keys:()=>[...map.keys()],removeItem:k=>map.delete(k)};
   const lock={request:(_key,action)=>tail=tail.then(action)};
   const open=(l=lock)=>createDailyChallenge(store,{demo:true,lock:l});
   const api=open(),run=await api.reserve(time,source.recordId);
   return {map,store,lock,open,api,run,deny:value=>{denied=value;}};
  }
  for(const field of ['reservationId','recordId']){
   const f=await fixture(),data=JSON.parse(f.map.get(key));data.started[source.dateKey][field]='replacement';const raw=JSON.stringify(data);f.map.set(key,raw);
   const state=await f.api.inspectReservation(f.run),saved=await f.api.finish(f.run,{recordId:source.recordId,score:record.finalScore,endedAtMs:ended});
   c(field+' ownership change',state==='lost'&&!saved&&f.map.get(key)===raw,{state,saved,preserved:f.map.get(key)===raw});
  }
  {
   const f=await fixture(),old=f.map.get(key);f.deny(true);const state=await f.api.inspectReservation(f.run),finish=await f.api.finish(f.run,{recordId:source.recordId,score:record.finalScore,endedAtMs:ended});
   c('read refusal blocks stale ownership and completion',state==='unknown'&&!finish&&f.map.get(key)===old,{state,finish,status:f.api.status()});
   f.deny(false);c('read refusal recovers ownership',await f.api.inspectReservation(f.run)==='owned',f.api.status());
  }
  for(const raw of ['{','{"version":3}']){
   const f=await fixture();f.map.set(key,raw);const state=await f.api.inspectReservation(f.run);
   c('invalid/future ledger preserved '+raw,state==='unknown'&&f.map.get(key)===raw,{state,preserved:f.map.get(key)===raw});
  }
  {
   const f=await fixture();const state=await f.open(null).inspectReservation(f.run);
   c('missing lock is unknown',state==='unknown',state);
  }
  {
   const f=await fixture(),b=f.open(),done={recordId:source.recordId,score:record.finalScore,endedAtMs:ended};
   const results=await Promise.all([f.api.finish(f.run,done),b.finish(f.run,done)]),raw=f.map.get(key),stored=JSON.parse(raw);
   const state=await b.inspectReservation(f.run),other=await b.inspectReservation({...f.run,recordId:'foreign-record'}),repeated=await f.api.finish(f.run,{...done,score:done.score+1});
   c('two completions reuse one actual finished record',results.filter(Boolean).length===1&&Object.keys(stored.official).length===1&&Object.keys(stored.started).length===0&&stored.official[source.dateKey].score===record.finalScore,{results,recordId:source.recordId,score:record.finalScore,phase:record.phase});
   c('completed and otherCompleted distinguished; repeats unchanged',state==='completed'&&other==='otherCompleted'&&!repeated&&f.map.get(key)===raw,{state,other,repeated,preserved:f.map.get(key)===raw});
  }
  {
   const f=await fixture();let release;const gate=new Promise(r=>release=r),late=f.open({request:(_key,action)=>gate.then(action)}),mutable={...f.run};
   const pending=late.inspectReservation(mutable);mutable.recordId='mutated-argument';
   await f.api.finish(f.run,{recordId:source.recordId,score:record.finalScore,endedAtMs:ended});release();const state=await pending;
   c('late inspect snapshots argument and reads current ledger',state==='completed',state);
  }
  {
   const f=await fixture();let release;const gate=new Promise(r=>release=r),late=f.open({request:(_key,action)=>gate.then(action)}),run={...f.run},done={recordId:source.recordId,score:record.finalScore,endedAtMs:ended};
   const pending=late.finish(run,done);run.recordId='mutated';done.score=5;release();const saved=await pending,entry=JSON.parse(f.map.get(key)).official[source.dateKey];
   c('late finish snapshots both arguments',saved&&entry.recordId===source.recordId&&entry.score===record.finalScore,{saved,entry});
  }
  {
   const f=await fixture(),prior=Date.parse(source.dateKey+'T14:59:59.999Z'),next=prior+1;
   f.map.clear();f.api.refresh();const a=await f.api.reserve(prior,'before-midnight'),b=await f.open().reserve(next,'after-midnight'),raw=f.map.get(key);
   const ownedA=await f.api.inspectReservation(a),ownedB=await f.api.inspectReservation(b);
   const saved=await f.api.finish(a,{recordId:a.recordId,score:record.finalScore,endedAtMs:next}),stored=JSON.parse(f.map.get(key));
   c('JST midnight keeps earlier run and next reservation separate',ownedA==='owned'&&ownedB==='owned'&&saved&&stored.official[a.dateKey]?.recordId===a.recordId&&stored.started[b.dateKey]?.recordId===b.recordId,{a:a.dateKey,b:b.dateKey,ownedA,ownedB,saved});
  }
  for(const extension of [7,{keep:'original'},[1,2]]){
   const f=await fixture();f.map.set(key,actual[key]);const rec={...record,stats:{...record.stats,futureField:extension}};delete rec.recordId;
   const raw=serializeReplay(rec),orphan=prefix+'ffffffff-ffff-4fff-8fff-ffffffffffff';f.map.set(orphan,raw);
   const shelf=demoReplays(f.store,f.lock),tidy=await shelf.tidy(),save=await shelf.save(source,record);
   c('P1 unknown nested stats retained '+JSON.stringify(extension),tidy&&save&&f.map.get(orphan)===raw,{tidy,save,rawUnchanged:f.map.get(orphan)===raw});
  }
  return r;
 },{actual,key,prefix,source});result.forEach(r=>check(r.name,r.ok,r.detail));await context.close();

 async function pair(now=source.playedAtMs){
  const c=await browser.newContext({viewport:{width:390,height:844}});const a=await c.newPage(),b=await c.newPage();watch(a);watch(b);
  await a.addInitScript(({key,now})=>{
   window.__probe={clock:now,deny:false,armed:null,pending:null,requests:0};const probe=window.__probe,nowFn=Date.now;
   Date.now=()=>probe.clock??nowFn();
   const get=Storage.prototype.getItem;probe.rawGet=()=>get.call(localStorage,key);Storage.prototype.getItem=function(k){if(probe.deny&&k===key)throw Error('injected read refusal');return get.call(this,k);};
   const request=navigator.locks.request.bind(navigator.locks);
   navigator.locks.request=async function(...args){probe.requests++;const arm=probe.armed;probe.armed=null;
    if(arm==='before'){await new Promise(resolve=>probe.pending={stage:'before',release:resolve});probe.pending=null;}
    const result=await request(...args);
    if(arm==='after'){await new Promise(resolve=>probe.pending={stage:'after',result,release:resolve});probe.pending=null;}
    return result;
   };
  },{key,now});
  await Promise.all([a.goto(url),b.goto(url)]);await a.locator('#start').click();await a.waitForFunction(()=>!document.querySelector('#finish').hidden&&!document.querySelector('#finish').disabled);await a.waitForTimeout(400);
  return {c,a,b};
 }
 const replace=async(b,field,value)=>b.evaluate(({key,field,value})=>{const d=JSON.parse(localStorage.getItem(key));Object.values(d.started)[0][field]=value;const raw=JSON.stringify(d);localStorage.setItem(key,raw);return raw;},{key,field,value});
 for(const field of ['reservationId','recordId']){
  const {c,a,b}=await pair();const raw=await replace(b,field,'foreign-'+field);await a.waitForFunction(()=>document.querySelector('#finish').hidden);const s=await ui(a);
  check('UI storage event cancels changed '+field,s.notice.includes('予約がなくなった')&&!s.finish&&s.raw===raw,s,'real browser storage event / injected ID');await c.close();
 }
 {
  const {c,a,b}=await pair();await a.evaluate(()=>window.__probe.deny=true);await a.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await a.waitForFunction(()=>document.querySelector('#finish').textContent==='予約を再確認する');const failed=await ui(a);
  check('UI read failure suspends active attempt',failed.state==='本番を確認できません'&&failed.finish&&failed.caption.startsWith('確認待ち'),failed,'injected read refusal / focus event');
  await a.evaluate(()=>window.__probe.deny=false);await a.locator('#finish').click();await a.waitForFunction(()=>document.querySelector('#finish').textContent==='終了まで自動で進める');const recovered=await ui(a);
  check('UI retry recovers without replay or new attempt',recovered.state==='本番プレイ中'&&recovered.raw===failed.raw&&recovered.caption.startsWith('本番　0秒'),recovered,'injected read recovery / user retry');await c.close();
 }
 for(const event of ['focus','visibilitychange','pageshow']){
  const {c,a,b}=await pair();
  await a.evaluate(event=>{window.__probe.armed='before';if(event==='pageshow')window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));else if(event==='visibilitychange')document.dispatchEvent(new Event('visibilitychange'));else window.dispatchEvent(new Event('focus'));},event);
  await a.waitForFunction(()=>window.__probe.pending?.stage==='before');
  const raw=await replace(b,'reservationId','event-'+event);await a.waitForTimeout(50);await a.evaluate(()=>window.__probe.pending.release());
  await a.waitForFunction(()=>document.querySelector('#finish').hidden);const s=await ui(a);
  check(event+' refresh reads ledger when lock acquired',!s.finish&&s.raw===raw&&s.notice.includes('予約がなくなった'),s,'synthetic browser lifecycle event with controlled lock wait');await c.close();
 }
 {
  const {c,a,b}=await pair();await a.evaluate(()=>{window.__probe.armed='after';window.dispatchEvent(new Event('focus'));});
  await a.waitForFunction(()=>window.__probe.pending?.stage==='after');const captured=await a.evaluate(()=>window.__probe.pending.result);
  const raw=await replace(b,'recordId','new-after-read');await a.waitForTimeout(80);await a.evaluate(()=>window.__probe.pending.release());
  await a.waitForFunction(()=>document.querySelector('#finish').hidden);const s=await ui(a);
  check('notification during old owned response forces fresh inspection',captured==='owned'&&!s.finish&&s.raw===raw&&s.notice.includes('予約がなくなった'),{captured,...s},'held asynchronous result plus real storage event');await c.close();
 }
 {
  const {c,a}=await pair(Date.parse(day+'T14:59:59.999Z'));const before=await ui(a);await a.evaluate(()=>{window.__probe.clock++;window.dispatchEvent(new Event('focus'));});
  await a.waitForFunction(day=>!document.querySelector('#date').textContent.startsWith(day),day);const after=await ui(a);
  check('UI midnight retains old-day active ownership',after.finish&&after.state==='本番プレイ中'&&after.guide.startsWith(day)&&after.raw===before.raw&&!after.date.startsWith(day),{before,after},'injected Date.now across JST midnight / focus event');await c.close();
 }
 {
  const c=await browser.newContext({viewport:{width:320,height:844}}),a=await c.newPage(),b=await c.newPage();watch(a);watch(b);await Promise.all([a.goto(url),b.goto(url)]);
  await b.evaluate(actual=>{for(const [k,v] of Object.entries(actual))localStorage.setItem(k,v);},actual);await a.waitForSelector('.row button');await a.locator('.row button').focus();
  await b.evaluate(key=>localStorage.setItem(key,localStorage.getItem(key)+' '),prefix+source.recordId);await a.waitForTimeout(120);
  check('P2 same history identity retains keyboard focus',await a.locator('.row button').evaluate(e=>e===document.activeElement),await a.evaluate(()=>document.activeElement.dataset.replay),'cross-tab replay rewrite / actual record');
  await b.evaluate(key=>localStorage.removeItem(key),prefix+source.recordId);await a.waitForSelector('.row small');
  check('P2 removed replay moves focus to usable fallback',await a.evaluate(()=>document.activeElement.id==='practice'),await a.evaluate(()=>document.activeElement.id),'cross-tab actual replay deletion');
  await a.locator('#practice').focus();await b.evaluate(actual=>{for(const [k,v] of Object.entries(actual))localStorage.setItem(k,v);},actual);await a.waitForSelector('.row button');
  check('P2 focus outside history stays in place',await a.evaluate(()=>document.activeElement.id==='practice'),await a.evaluate(()=>document.activeElement.id),'cross-tab actual replay restored');
  // Intercept worker message delivery, while still using the real worker and real completed record.
  await a.evaluate(()=>{
   const Worker0=window.Worker;window.__heldWorker=[];window.Worker=class extends Worker0{
    set onmessage(fn){super.onmessage=e=>window.__heldWorker.push(()=>fn(e));}
   };
  });
  await a.locator('.row button').click();await a.waitForFunction(()=>window.__heldWorker.length>0,{},{timeout:30000});
  await b.evaluate(key=>{const d=JSON.parse(localStorage.getItem(key));Object.values(d.official)[0].playedAtMs++;localStorage.setItem(key,JSON.stringify(d));},key);await a.waitForTimeout(60);
  await a.evaluate(()=>window.__heldWorker.shift()());await a.waitForFunction(()=>!document.querySelector('#practice').disabled);const s=await ui(a);
  check('old replay worker result rejected after ledger changed',s.notice.includes('記録が変わりました')&&!await a.locator('#timeline').isVisible(),s,'held real worker result / actual finished record / changed timestamp');await c.close();
 }
 out.complete=true;
}catch(e){out.errors.push({fatal:String(e),stack:e.stack});}
finally{await browser.close();out.browsersClosed=true;fs.writeFileSync('.git/d3/shinsa-boundary.json',JSON.stringify(out,null,2));console.log(JSON.stringify({complete:out.complete,checks:out.checks.length,failed:out.checks.filter(x=>!x.ok),errors:out.errors,browsersClosed:out.browsersClosed}));}
