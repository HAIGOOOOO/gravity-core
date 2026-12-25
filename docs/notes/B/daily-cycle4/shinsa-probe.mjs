import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const base='http://127.0.0.1:5173';
const key='gravity-core:demo:daily:v2';
const mid=day=>Date.parse(day+'T00:00:00+09:00');
const report={conditions:[],errors:[],checks:[]};
const browser=await chromium.launch({channel:'msedge',headless:true});
const read=async page=>page.evaluate(()=>({date:document.querySelector('#date').textContent,state:document.querySelector('#state').textContent,guide:document.querySelector('#guide').textContent,notice:document.querySelector('#notice').textContent,comparison:document.querySelector('#comparison').innerText,history:document.querySelector('#history').innerText,caption:document.querySelector('#caption').textContent,focus:document.activeElement.id||document.activeElement.dataset.replay||document.activeElement.tagName,finishHidden:document.querySelector('#finish').hidden,finishText:document.querySelector('#finish').textContent,overflow:document.documentElement.scrollWidth-innerWidth}));
async function open(options={}){
 const context=await browser.newContext({viewport:{width:390,height:844}});
 await context.addInitScript(({now,values})=>{
   window.__now=now; if(now!==undefined)Date.now=()=>window.__now;
   window.__deny=false;const get=Storage.prototype.getItem;
   Storage.prototype.getItem=function(k){if(window.__deny&&k==='gravity-core:demo:daily:v2')throw Error('injected read denial');return get.call(this,k)};
   if(values)for(const[k,v]of Object.entries(values))localStorage.setItem(k,v);
 },options);
 const page=await context.newPage();page.on('pageerror',e=>report.errors.push(String(e)));
 await page.goto(base+'/dev/daily.html');await page.waitForTimeout(150);
 return {context,page};
}
try{
 report.conditions.push('Synthetic clock and ledgers below are fault-injection tests, not actual games. No new long games. All browser contexts isolated.');
 const raw=JSON.stringify({version:2,started:{'2027-01-01':{reservationId:'start-today',recordId:'today',startedAtMs:mid('2027-01-01')}},official:{'2026-12-31':{score:0,playedAtMs:mid('2027-01-01')+20,recordId:'yesterday'},'2026-12-30':{score:999999,playedAtMs:mid('2026-12-30'),recordId:'unrelated'}}});
 {
  const {context,page}=await open({now:mid('2027-01-01')+100,values:{[key]:raw}});
  report.checks.push({name:'0点/未完了/欠測/開始日帰属/別日穴埋め禁止',...await read(page)});
  await page.evaluate(()=>{window.__deny=true;dispatchEvent(new StorageEvent('storage',{key:'gravity-core:demo:daily:v2'}))});await page.waitForTimeout(100);
  report.checks.push({name:'read denial after previous values shown',...await read(page)});
  await page.evaluate(()=>{window.__deny=false;dispatchEvent(new StorageEvent('storage',{key:'gravity-core:demo:daily:v2'}))});await page.waitForTimeout(100);
  report.checks.push({name:'read restored',rawUnchanged:await page.evaluate(k=>localStorage.getItem(k),key)===raw,...await read(page)});
  await context.close();
 }
 for(const [day,previous,week] of [['2027-01-01','2026-12-31','2026-12-25'],['2024-03-01','2024-02-29','2024-02-23'],['2025-03-01','2025-02-28','2025-02-22'],['2026-05-01','2026-04-30','2026-04-24']]){
  const {context,page}=await open({now:mid(day)-1});const before=await read(page);
  await page.evaluate(now=>window.__now=now,mid(day));await page.waitForTimeout(1100);
  report.checks.push({name:'JST midnight '+day,expected:[day,previous,week],before,after:await read(page)});
  await context.close();
 }
 {
  const {context,page}=await open({now:mid('2026-12-25')+3600000});
  await page.locator('#start').click();await page.waitForTimeout(450);
  const started=await read(page);const tab=await context.newPage();await tab.goto(base+'/dev/daily.html');
  await tab.evaluate(k=>{const v=JSON.parse(localStorage.getItem(k));const d=Object.keys(v.started)[0];v.started[d].recordId='other-record';v.started[d].reservationId='other-reservation';localStorage.setItem(k,JSON.stringify(v))},key);
  await page.waitForTimeout(150);report.checks.push({name:'other tab changes reservation IDs at 0tick',started,after:await read(page)});
  await context.close();
 }
 {
  const {context,page}=await open({now:mid('2026-12-25')+3600000});
  await page.locator('#start').click();await page.waitForTimeout(450);
  await page.evaluate(()=>{window.__deny=true;dispatchEvent(new StorageEvent('storage',{key:'gravity-core:demo:daily:v2'}))});await page.waitForTimeout(150);
  const denied=await read(page);
  await page.evaluate(()=>window.__deny=false);await page.locator('#finish').click();await page.waitForTimeout(150);
  report.checks.push({name:'reservation recheck does not advance ticks',denied,after:await read(page)});
  await context.close();
 }
 {
  const copied=JSON.parse(await fs.readFile('docs/notes/B/daily-cycle3/public-game.json','utf8'));
  report.conditions.push('Replay test reuses a COPY of docs/notes/B/daily-cycle3/public-game.json actual completed game (2026-12-24 score 129370). No replay reconstruction or newly played long game.');
  const {context,page}=await open({now:mid('2026-12-25')+3600000,values:copied});
  const button=page.locator('.row button');await button.focus();
  const tab=await context.newPage();await tab.goto(base+'/dev/daily.html');
  const ledger=JSON.parse(copied[key]);ledger.extra='synthetic event';
  await tab.evaluate(({key,raw})=>localStorage.setItem(key,raw),{key,raw:JSON.stringify(ledger)});await page.waitForTimeout(100);
  report.checks.push({name:'history focus survives storage event',...await read(page)});
  await button.click();await page.waitForFunction(()=>!document.querySelector('#timeline').hidden,{timeout:30000});
  report.checks.push({name:'copied actual replay opens',...await read(page)});
  await page.locator('#timeline').fill('0');await page.locator('#timeline').dispatchEvent('input');
  report.checks.push({name:'replay seek zero',...await read(page)});
  const replayKey=Object.keys(copied).find(k=>k!==key);
  await button.focus();await tab.evaluate(k=>localStorage.removeItem(k),replayKey);await page.waitForTimeout(100);
  report.checks.push({name:'focused replay removed fallback',...await read(page)});
  await context.close();
 }
}catch(e){report.errors.push(String(e));}
finally{await browser.close();await fs.writeFile('.git/d4/shinsa-probe.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
