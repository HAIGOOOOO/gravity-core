import {chromium} from 'playwright';import fs from 'node:fs';
fs.mkdirSync('.git/d5/reproduce/',{recursive:true});
const fixture=JSON.parse(fs.readFileSync('docs/notes/B/daily-cycle5/fixture.json','utf8')),KEY='gravity-core:demo:daily:v2',REPLAY='gravity-core:demo:daily:replay:'+JSON.parse(fixture['gravity-core:demo:daily:v2']).official['2026-12-24'].recordId,URL='http://127.0.0.1:5173/dev/daily.html';
const b=await chromium.launch({channel:'msedge',headless:true}),result={injection:'Actual copied 12/24 replay, merged ledger, fixed JST clock. Actual worker response delivery held; source denial or future format injected.',checks:[],errors:[]};
try{for(const kind of ['future-format','read-denied']){
 const ctx=await b.newContext({viewport:{width:390,height:844}}),p=await ctx.newPage();await p.clock.setFixedTime(new Date('2026-12-25T23:59:00+09:00'));
 await p.addInitScript(({fixture,REPLAY})=>{
  for(const k in fixture)localStorage.setItem(k,fixture[k]);window.__pending=[];
  const W=Worker;window.Worker=class extends W{set onmessage(fn){super.onmessage=e=>window.__pending.push(()=>fn.call(this,e))}get onmessage(){return super.onmessage}};
  const get=Storage.prototype.getItem;Storage.prototype.getItem=function(k){if(window.__denyReplay&&k===REPLAY)throw Error('injected source read denial');return get.call(this,k)};
 },{fixture,REPLAY});p.on('pageerror',e=>result.errors.push(String(e)));
 await p.goto(URL);await p.waitForSelector('#comparison tr');await p.locator('#comparison').getByRole('button',{name:'2026-12-24 の本番を再生'}).click();await p.waitForFunction(()=>window.__pending.length>0,{timeout:20000});
 if(kind==='future-format'){
  const w=await ctx.newPage();await w.goto(URL);const record=JSON.parse(fixture[REPLAY]);record.format=99;await w.evaluate(({REPLAY,raw})=>localStorage.setItem(REPLAY,raw),{REPLAY,raw:JSON.stringify(record)});
 }else await p.evaluate(REPLAY=>{window.__denyReplay=true;window.dispatchEvent(new StorageEvent('storage',{key:REPLAY}))},REPLAY);
 await p.evaluate(()=>window.__pending.splice(0).forEach(fn=>fn()));await p.waitForFunction(()=>![...document.querySelectorAll('button')].some(b=>b.disabled));
 const state=await p.evaluate(()=>({caption:document.querySelector('#caption').textContent,notice:document.querySelector('#notice').textContent,comparison:document.querySelector('#comparison').innerText,sliderHidden:document.querySelector('#timeline').hidden,region:document.querySelector('#frame').parentElement.getAttribute('aria-label'),slider:{label:document.querySelector('#timeline').getAttribute('aria-label'),value:document.querySelector('#timeline').value,valueText:document.querySelector('#timeline').getAttribute('aria-valuetext'),max:document.querySelector('#timeline').max}}));
 const a11y=await p.locator('#frame').locator('..').ariaSnapshot();const entry={kind,...state,a11y};result.checks.push(entry);console.log(JSON.stringify(entry));await ctx.close();
}}finally{await b.close();fs.writeFileSync('.git/d5/reproduce/shinsa-source-extra.json',JSON.stringify(result,null,2));console.log('ALL BROWSERS CLOSED')}
