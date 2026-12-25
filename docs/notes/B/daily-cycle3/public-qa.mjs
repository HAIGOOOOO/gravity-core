import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const base=process.argv[2]||'http://127.0.0.1:5173',out='.git/d3/'+(process.argv[2]?'public/':''),url=base+'/dev/daily.html'
const data={at:new Date(),mainKey:'gravity-core:daily:v2',base,errors:[],consoleErrors:[],widths:[],games:[],injected:[],tabs:'separate trace',injection:'4 widths: sentinels only on normal settings and non-demo daily v1/v2. Fresh autoplay without injection, then remove replay after playback. Main: no injection.'}
const b=await chromium.launch({channel:'msedge'}),key='gravity-core:demo:daily:v2',mainKey='gravity-core:daily:v2'
const watch=(p,tag)=>{p.setDefaultTimeout(90000);p.on('pageerror',e=>data.errors.push({tag,text:String(e)}));p.on('console',m=>{if(m.type()==='error')data.consoleErrors.push({tag,url:m.location().url,text:m.text()})})}
const read=(p,k=key)=>p.evaluate(k=>localStorage.getItem(k),k)
const metrics=p=>p.evaluate(()=>({state:document.querySelector('h1').innerText,overflow:document.documentElement.scrollWidth-innerWidth,focus:document.activeElement.id||document.activeElement.textContent.slice(0,8),min:Math.min(...[...document.querySelectorAll('button,input')].map(e=>e.getBoundingClientRect().height).filter(h=>h>0)),start:!document.querySelector('#start').hidden,streak:document.querySelector('#streak').textContent}))
const shot=async(p,name)=>p.screenshot({path:out+name+'.png',fullPage:true})
try{
for(const width of [320,390,768,1440]){
 const p=await b.newPage({viewport:{width,height:844}});watch(p,'demo'+width)
 await p.goto(url)
 await p.evaluate(k=>{localStorage.setItem('gravity-core:v1','normal');localStorage.setItem(k,'sentinel');localStorage.setItem('gravity-core:daily:v1','legacy')},mainKey)
 const initial=await metrics(p);assert(initial.start)
 await p.locator('#start').focus();await p.keyboard.press('Enter');await p.locator('#finish:enabled').waitFor()
 const started=await metrics(p);assert.equal(started.focus,'finish')
 const raw=await read(p),saved=JSON.parse(raw);assert.equal(Object.keys(saved.started).length,1)
 await p.reload();await p.locator('#practice:enabled').waitFor()
 const reload=await metrics(p);assert(!reload.start);assert.equal(reload.state,'本番は開始済みです');assert.equal(await read(p),raw)
 assert.equal(Object.keys(saved.official).length,0)
 await shot(p,'reload'+width)
 for(const m of [initial,started,reload]){assert.equal(m.overflow,0);assert(m.min>=44)}

 assert.equal(await read(p,'gravity-core:v1'),'normal');assert.equal(await read(p,mainKey),'sentinel');assert.equal(await read(p,'gravity-core:daily:v1'),'legacy')
 data.widths.push({width,initial,started,reload,raw,normalUnchanged:true,legacyV1Unchanged:true,currentV2Unchanged:true})
 await p.close()
}
for(const width of [390]){
 const p=await b.newPage({viewport:{width,height:844}});watch(p,'play'+width)
 await p.goto(url);await p.locator('#start').click();await p.locator('#finish:enabled').waitFor()
 const run=Object.values(JSON.parse(await read(p)).started)[0]
 await p.locator('#finish').click();await p.locator('.row button:enabled').waitFor()
 const stored=await p.evaluate(()=>Object.fromEntries(Object.entries(localStorage)))
 fs.writeFileSync(out+'game.json',JSON.stringify(stored,null,2))
 const entry=Object.values(JSON.parse(await read(p)).official)[0];assert.equal(entry.recordId,run.recordId)
 const rawReplay=JSON.parse(stored['gravity-core:demo:daily:replay:'+entry.recordId])
 assert.equal(rawReplay.recordId,entry.recordId);assert.equal(rawReplay.finalScore,entry.score)
 assert.equal(rawReplay.phase,'over');data.replay={recordId:rawReplay.recordId,score:rawReplay.finalScore,rules:rawReplay.rulesVersion,phase:rawReplay.phase}
 await p.reload();await p.locator('.row button').click();await p.locator('#timeline').waitFor()
 const replay=await metrics(p);assert.equal(replay.focus,'timeline');assert.equal(replay.overflow,0)
 const caption=await p.locator('#caption').textContent();assert(caption.includes(entry.score.toLocaleString('ja')))
 await shot(p,'replay'+width);await p.keyboard.press('Home')
 const first=await p.locator('#caption').textContent();assert(first.includes('0秒'))
 data.games.push({width,replay,entry,caption,first,sameId:true})
 const missing=await p.evaluate(id=>{localStorage.removeItem('gravity-core:demo:daily:replay:'+id);return localStorage.getItem('gravity-core:demo:daily:v2')},entry.recordId)
 await p.reload();await p.waitForSelector('.row small');assert.equal(await read(p),missing)
 data.injected.push({condition:'missing replay',row:await p.locator('.row').innerText(),unchanged:true})
 await p.close()
}

for(const width of [390,1440]){
 const p=await b.newPage({viewport:{width,height:844}});watch(p,'main'+width)
 const run=async()=>{await p.getByRole('tab',{name:'DAILY',exact:true}).click();await p.getByRole('button',{name:'はじめる',exact:true}).click();await p.waitForTimeout(450)}
 await p.goto(base+'/');await run()
 const raw=await read(p,mainKey);assert.equal(Object.keys(JSON.parse(raw).started).length,1)
 await shot(p,'main'+width);await p.reload();await run()
 const box=await p.locator('#board-wrap').boundingBox();await p.mouse.click(box.x+box.width*.53,box.y+box.height*.2,{delay:70});await p.waitForTimeout(520)
 assert.equal(await read(p,mainKey),raw);await shot(p,'main-again'+width)
 ;(data.main??=[]).push({width,reservationUnchanged:true,raw,started:JSON.parse(raw).started,legacy:await read(p,'gravity-core:daily:v1'),hud:await p.locator('body').innerText()})
 await p.close()
}
assert.equal(data.errors.length,0);data.complete=true
}finally{await b.close();fs.writeFileSync(out+'qa.json',JSON.stringify(data,null,2)+'\n');console.log(data.complete,data.errors,data.consoleErrors)}
