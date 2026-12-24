import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const base=process.argv[2]||'http://127.0.0.1:5173',url=base+'/dev/daily.html'
const b=await chromium.launch({channel:'msedge'}),out='.git/d3/public/',key='gravity-core:demo:daily:v2',prefix='gravity-core:demo:daily:replay:'
const d={base,at:new Date(),injection:'Use a copy of the public self-play result. Additional previous-day row and score are synthetic and not played. Remove and mutate replay copies in a second tab.',results:[],errors:[]}
const saved=JSON.parse(fs.readFileSync(out+'game.json')),ledger=JSON.parse(saved[key]),[date]=Object.keys(ledger.official),entry=ledger.official[date],rk=prefix+entry.recordId
const replay=JSON.parse(saved[rk]),id0=date+'/'+entry.recordId
d.source={date,entry};try{
const c=await b.newContext({viewport:{width:320,height:844}}),p=await c.newPage(),q=await c.newPage()
for(const tab of [p,q]){tab.on('pageerror',e=>d.errors.push(String(e)));await tab.goto(url)}
const fake=process.argv[2]?JSON.parse(fs.readFileSync('.git/d3/prior.json')):await q.evaluate(async()=>{
 const {dailySeed}=await import('/src/meta/daily.ts'),{createSimulation}=await import('/src/game/simulation.ts'),{createReplayRecord,serializeReplay}=await import('/src/replay/record.ts')
 return serializeReplay({...createReplayRecord(createSimulation(dailySeed('2026-12-20'))),phase:'over',finalScore:42})
})
if(!process.argv[2])fs.writeFileSync('.git/d3/prior.json',JSON.stringify(fake))
const prior={'2026-12-20':{recordId:'prior',score:42,playedAtMs:1797692400000}}
const set=(k,v)=>q.evaluate(([k,v])=>v===null?localStorage.removeItem(k):localStorage.setItem(k,v),[k,v])
const write=async official=>{await set(key,JSON.stringify({version:2,official,started:{}}));await p.waitForFunction(n=>document.querySelectorAll('.row').length===n,Object.keys(official).length)}
const focus=async(step,expected)=>{const actual=await p.evaluate(()=>document.activeElement.dataset.replay||document.activeElement.id);assert.equal(actual,expected);d.results.push({step,expected,actual})}
await set(prefix+'prior',fake);await set(rk,saved[rk]);await write(ledger.official)
await p.locator('.row button').focus();await write({...ledger.official,...prior});await focus('retain',id0)
await set(rk,null);await p.waitForFunction(()=>document.querySelectorAll('.row button').length===1);await focus('remove replay','2026-12-20/prior')
await write({});await focus('empty','start')
await p.locator('#practice').focus();await write(prior);await focus('outside','practice')
await write(ledger.official);await p.waitForFunction(d=>document.querySelector('.row').innerText.includes(d),date)
for(const [condition,raw,expected] of [['missing',null,'再生なし'],['invalid','{','合いません'],['rules',JSON.stringify({...replay,rulesVersion:'old'}),'以前のルール'],['wrong id',JSON.stringify({...replay,recordId:'foreign'}),'合いません']]){
 await set(rk,raw);await p.waitForFunction(t=>document.querySelector('.row').innerText.includes(t),expected)
 assert.equal(await p.locator('.row button').count(),0);assert.equal(await p.evaluate(k=>localStorage.getItem(k),rk),raw)
 const row=await p.locator('.row').innerText(),overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.equal(overflow,0)
 d.results.push({condition,row,overflow,preserved:true})
}
const old={...replay};delete old.recordId
await set(rk,JSON.stringify(old));await p.locator('.row button').click();await p.locator('#timeline').waitFor()
d.legacy=await p.locator('#caption').innerText();assert(d.legacy.includes(entry.score.toLocaleString('ja')));assert.equal(d.errors.length,0)
d.done=true
}finally{await b.close();fs.writeFileSync(out+(process.argv[2]?'public-':'')+'focus.json',JSON.stringify(d,null,2));console.log(d)}
