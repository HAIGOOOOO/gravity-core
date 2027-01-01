import {chromium} from 'playwright';import fs from 'node:fs';
fs.mkdirSync('.git/d5/reproduce/',{recursive:true});
const fixture=JSON.parse(fs.readFileSync('docs/notes/B/daily-cycle5/fixture.json','utf8')),KEY='gravity-core:demo:daily:v2',URL='http://127.0.0.1:5173/dev/daily.html';
const b=await chromium.launch({channel:'msedge',headless:true}),result={injection:'Actual copied replay/merged fixture; fixed JST clock; read denial on demo ledger injected.',checks:[],errors:[]};
const log=(name,data)=>{result.checks.push({name,...data});console.log(name,JSON.stringify(data))};
async function open(day=28){const ctx=await b.newContext({viewport:{width:390,height:844}}),p=await ctx.newPage();await p.clock.setFixedTime(new Date(`2026-12-${day}T23:59:00+09:00`));await p.addInitScript(f=>{for(const k in f)localStorage.setItem(k,f[k]);const get=Storage.prototype.getItem;Storage.prototype.getItem=function(k){if(window.__deny&&k==='gravity-core:demo:daily:v2')throw Error('injected denial');return get.call(this,k)}},fixture);p.on('pageerror',e=>result.errors.push(String(e)));await p.goto(URL);await p.waitForSelector('#comparison tr');return{ctx,p}}
async function state(p){return p.evaluate(()=>({date:document.querySelector('#date').textContent,state:document.querySelector('#state').textContent,guide:document.querySelector('#guide').textContent,notice:document.querySelector('#notice').textContent,caption:document.querySelector('#caption').textContent,sliderHidden:document.querySelector('#timeline').hidden,finish:document.querySelector('#finish').textContent,finishHidden:document.querySelector('#finish').hidden,focus:document.activeElement.id}))}
try{
 // No game simulation: reserve only, display an actual past replay, then revoke/read-deny the active reservation.
 const {ctx,p}=await open();await p.locator('#start').click();await p.waitForFunction(()=>!document.querySelector('#finish').hidden&&!document.querySelector('#finish').disabled);await p.waitForTimeout(350);
 await p.locator('#comparison').getByRole('button',{name:'2026-12-21 の本番を再生'}).click();await p.waitForFunction(()=>!document.querySelector('#timeline').hidden,{timeout:20000});
 const reserved=await p.evaluate(k=>localStorage.getItem(k),KEY);log('active-and-past',{...await state(p)});
 await p.evaluate(()=>{window.__deny=true;window.dispatchEvent(new Event('focus'))});await p.waitForTimeout(200);log('active-unknown-and-past',{...await state(p)});
 await p.evaluate(()=>{window.__deny=false;window.dispatchEvent(new Event('focus'))});await p.waitForTimeout(200);log('active-recovered-and-past',{...await state(p)});
 const w=await ctx.newPage();await w.goto(URL);
 await w.evaluate(({KEY,reserved})=>{const l=JSON.parse(reserved);delete l.started['2026-12-28'].recordId;localStorage.setItem(KEY,JSON.stringify(l))},{KEY,reserved});await p.waitForTimeout(200);log('active-id-lost-and-past',{...await state(p)});
 await p.locator('#timeline').focus();await p.keyboard.press('Home');log('past-seek-after-active-lost',{...await state(p)});
 await p.screenshot({path:'.git/d5/reproduce/shinsa-active-lost.png',fullPage:true});await ctx.close();
 const a=await open(25);const old=await a.p.locator('canvas').evaluate(c=>c.toDataURL());await a.p.clock.setFixedTime(new Date('2026-12-26T00:00:01+09:00'));await a.p.waitForTimeout(1200);const midnight=await a.p.locator('canvas').evaluate(c=>c.toDataURL());
 const fresh=await open(26);const current=await fresh.p.locator('canvas').evaluate(c=>c.toDataURL());log('midnight-board',{oldEqualsMidnight:old===midnight,midnightEqualsFresh:midnight===current,...await state(a.p)});await a.ctx.close();await fresh.ctx.close();
 // Decode supplied before/after videos in Edge without FFmpeg, sample actual video frames.
 const vp=await b.newPage();for(const name of ['before','after']){
  if(!fs.existsSync(`.git/d5/reproduce/${name}-raw.webm`)) continue;
  const data='data:video/webm;base64,'+fs.readFileSync(`.git/d5/reproduce/${name}-raw.webm`).toString('base64');
  const metadata=await vp.evaluate(async({data,name})=>{const v=document.createElement('video');v.muted=true;v.src=data;document.body.replaceChildren(v);await new Promise((resolve,reject)=>{v.onloadeddata=resolve;v.onerror=reject});return{name,width:v.videoWidth,height:v.videoHeight,duration:v.duration}}, {data,name});
  for(const t of [0.1,4,9]){const png=await vp.evaluate(async t=>{const v=document.querySelector('video');await new Promise(resolve=>{v.onseeked=resolve;v.currentTime=t});const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);return c.toDataURL().split(',')[1]},t);fs.writeFileSync(`.git/d5/reproduce/shinsa-video-${name}-${t}.png`,Buffer.from(png,'base64'))}
  log('video',metadata);
 }
}finally{await b.close();fs.writeFileSync('.git/d5/reproduce/shinsa-extra.json',JSON.stringify(result,null,2));console.log('ALL BROWSERS CLOSED')}
