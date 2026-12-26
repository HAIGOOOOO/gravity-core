import {chromium} from 'playwright';
import fs from 'node:fs';
fs.mkdirSync('.git/d5/reproduce/',{recursive:true});
const saved=JSON.parse(fs.readFileSync('docs/notes/B/daily-cycle5/fixture.json','utf8'));
const KEY='gravity-core:demo:daily:v2', PREFIX='gravity-core:demo:daily:replay:', URL='http://127.0.0.1:5173/dev/daily.html';
const ledger=()=>JSON.parse(saved[KEY]);
const id=date=>ledger().official[date].recordId;
const results={at:new Date().toISOString(),injection:'Copied actual three records/replays; fixture merged ledger and fixed JST clock are injected. Worker deliveries may be held; actual responses retained.',checks:[],errors:[]};
const b=await chromium.launch({channel:'msedge',headless:true});
async function open({day=25,width=390,height=844,mutate,hold=false}={}){
 const ctx=await b.newContext({viewport:{width,height}}),p=await ctx.newPage();
 const fixture={...saved};if(mutate)mutate(fixture);
 await p.clock.setFixedTime(new Date(`2026-12-${day}T23:59:00+09:00`));
 await p.addInitScript(({fixture,hold})=>{
  for(const k in fixture)localStorage.setItem(k,fixture[k]);
  window.__held=hold;window.__pending=[];window.__posted=[];
  const W=window.Worker;
  window.Worker=class extends W{
   set onmessage(fn){super.onmessage=e=>{if(window.__held)window.__pending.push(()=>fn.call(this,e));else fn.call(this,e)}}
   get onmessage(){return super.onmessage}
   postMessage(v,...args){window.__posted.push({seed:v.seed,recordId:v.recordId,finalScore:v.finalScore,endTick:v.endTick});return super.postMessage(v,...args)}
  };
 },{fixture,hold});
 p.on('pageerror',e=>results.errors.push(String(e)));
 await p.goto(URL);await p.waitForSelector('#comparison tr');
 return {ctx,p,fixture};
}
async function state(p){return p.evaluate(()=>({date:document.querySelector('#date').textContent,state:document.querySelector('#state').textContent,notice:document.querySelector('#notice').textContent,caption:document.querySelector('#caption').textContent,comparison:document.querySelector('#comparison').innerText,history:document.querySelector('#history').innerText,sliderHidden:document.querySelector('#timeline').hidden,focus:{id:document.activeElement.id,text:document.activeElement.textContent,replay:document.activeElement.dataset.replay,area:document.querySelector('#comparison').contains(document.activeElement)?'comparison':document.querySelector('#history').contains(document.activeElement)?'history':'other'},posted:window.__posted}));}
async function writer(ctx){const p=await ctx.newPage();await p.goto(URL);return p;}
async function store(p,key,value){await p.evaluate(({key,value})=>value===null?localStorage.removeItem(key):localStorage.setItem(key,value),{key,value});}
const log=(name,data)=>{results.checks.push({name,...data});console.log(name,JSON.stringify(data))};
try{
 // Three real records, from each independent entry point. Native keys operate focused buttons.
 for(const [date,day,origin,key] of [['2026-12-25',25,'comparison','Enter'],['2026-12-24',25,'comparison','Space'],['2026-12-21',28,'comparison','Enter'],['2026-12-25',25,'history','Space'],['2026-12-24',25,'history','Enter'],['2026-12-21',28,'history','Space']]){
  const {ctx,p,fixture}=await open({day});
  const button=p.locator('#'+origin).getByRole('button',{name:date+' の本番を再生'});
  await button.focus();await p.keyboard.press(key);
  await p.waitForFunction(()=>!document.querySelector('#timeline').hidden,{timeout:15000});
  log('native-replay',{date,origin,key,...await state(p),unchanged:await p.evaluate(s=>Object.keys(localStorage).length===Object.keys(s).length&&Object.keys(s).every(k=>localStorage.getItem(k)===s[k]),fixture)});
  await ctx.close();
 }
 for(const [width,height] of [[320,568],[390,844],[720,800],[721,800],[1440,900]]){
  const {ctx,p}=await open({width,height});
  log('overflow',{width,height,...await p.evaluate(()=>({documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,viewport:innerWidth,overflow:[...document.querySelectorAll('main *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+.1}).map(e=>({tag:e.tagName,id:e.id,right:e.getBoundingClientRect().right}))}))});
  await ctx.close();
 }
 // A real other tab sends storage notifications while the comparison button has focus.
 {
  const {ctx,p}=await open(),w=await writer(ctx),button=p.locator('#comparison').getByRole('button',{name:'2026-12-25 の本番を再生'});
  await button.focus();const l=ledger();l.official['2026-12-24'].playedAtMs++;await store(w,KEY,JSON.stringify(l));await p.waitForTimeout(150);
  log('focused-storage',{...await state(p)});
  await p.clock.setFixedTime(new Date('2026-12-26T00:00:01+09:00'));await p.waitForTimeout(1200);
  log('focused-midnight',{...await state(p)});
  await p.clock.setFixedTime(new Date('2026-12-27T00:00:01+09:00'));await p.waitForTimeout(1200);
  log('comparison-to-history-fallback',{...await state(p)});
  await store(w,PREFIX+id('2026-12-25'),null);await p.waitForTimeout(150);
  log('history-focus-removed',{...await state(p)});
  await ctx.close();
 }
 // Ordinary non-list focus is not stolen by unrelated storage refresh.
 {
  const {ctx,p}=await open(),w=await writer(ctx);await p.locator('#practice').focus();
  const l=ledger();l.official['2026-12-24'].playedAtMs++;await store(w,KEY,JSON.stringify(l));await p.waitForTimeout(150);
  log('outside-focus',{...await state(p)});await ctx.close();
 }
 // Worker responses use actual replay calculations, with only delivery gated.
 for(const field of ['recordId','score','playedAtMs','source-missing','source-changed']){
  const {ctx,p}=await open({hold:true}),w=await writer(ctx);
  await p.locator('#comparison').getByRole('button',{name:'2026-12-24 の本番を再生'}).click();
  await p.waitForFunction(()=>window.__pending.length>0,{timeout:15000});
  const l=ledger(),entry=l.official['2026-12-24'];
  if(field==='recordId')entry.recordId='changed-record';
  if(field==='score')entry.score++;
  if(field==='playedAtMs')entry.playedAtMs++;
  if(field==='source-missing')await store(w,PREFIX+id('2026-12-24'),null);
  else if(field==='source-changed')await store(w,PREFIX+id('2026-12-24'),'{');
  else await store(w,KEY,JSON.stringify(l));
  await p.evaluate(()=>{window.__held=false;window.__pending.splice(0).forEach(fn=>fn())});
  await p.waitForFunction(()=>![...document.querySelectorAll('button')].some(b=>b.disabled));
  log('worker-'+field,{...await state(p)});await ctx.close();
 }
 // Missing, old, damaged, denied replay reads, and unfinished ledger are isolated copies.
 for(const kind of ['missing','rules','invalid','read','unfinished','unknown']){
  const {ctx,p}=await open({mutate(f){
   if(kind==='missing')delete f[PREFIX+id('2026-12-24')];
   if(kind==='rules'){const r=JSON.parse(f[PREFIX+id('2026-12-24')]);r.rulesVersion='old';f[PREFIX+id('2026-12-24')]=JSON.stringify(r)}
   if(kind==='invalid')f[PREFIX+id('2026-12-24')]='{';
   if(kind==='unfinished'){const l=ledger();delete l.official['2026-12-24'];l.started['2026-12-24']={reservationId:'unfinished',recordId:'unfinished-record',startedAtMs:Date.parse('2026-12-24T00:00:01+09:00')};f[KEY]=JSON.stringify(l)}
   if(kind==='unknown')f[KEY]='{';
  }});
  if(kind==='read'){
   await p.evaluate(prefix=>{const get=Storage.prototype.getItem;Storage.prototype.getItem=function(k){if(k.startsWith(prefix))throw Error('injected read denial');return get.call(this,k)};window.dispatchEvent(new StorageEvent('storage',{key:prefix}))},PREFIX);
  }
  log('unavailable-'+kind,{...await state(p),targetButtons:await p.getByRole('button',{name:'2026-12-24 の本番を再生'}).count()});await ctx.close();
 }
}finally{await b.close();fs.writeFileSync('.git/d5/reproduce/shinsa-review.json',JSON.stringify(results,null,2));console.log('ALL BROWSERS CLOSED')}
