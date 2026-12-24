import fs from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
const url=process.argv[2]+'/dev/daily.html',out='.git/d3/public/',key='gravity-core:demo:daily:v2',prefix='gravity-core:demo:daily:replay:'
const data={at:new Date(),url,errors:[],condition:'Empty valid ledger injected before start. P1 legacy orphan replay copies with synthetic IDs and injected nested stats; temporary read refusal and synthetic focus. Real retry button. No autoplay.'}
const saved=JSON.parse(fs.readFileSync(out+'game.json')),record=JSON.parse(saved[Object.keys(saved).find(k=>k.startsWith(prefix))])
data.source=record.recordId
delete record.recordId
const b=await chromium.launch({channel:'msedge'})
try{
 const p=await b.newPage({viewport:{width:390,height:844}})
 p.on('pageerror',e=>data.errors.push(String(e)))
 await p.addInitScript(k=>{
 const get=Storage.prototype.getItem
 window.readRaw=()=>get.call(localStorage,k)
 window.denials=0
 Storage.prototype.getItem=function(name){if(name===k&&window.refuse){window.denials++;throw new DOMException('probe','SecurityError')}return get.call(this,name)}
 },key)
 await p.goto(url)
 await p.evaluate(k=>localStorage.setItem(k,JSON.stringify({version:2,official:{},started:{}})),key)
 const regular=JSON.stringify(record),extended=JSON.stringify({...record,stats:{...record.stats,futureField:{value:7}}})
 const [a,z]=await p.evaluate(([prefix,regular,extended])=>{const a=prefix+crypto.randomUUID(),z=prefix+crypto.randomUUID();localStorage.setItem(a,regular);localStorage.setItem(z,extended);return [a,z]},[prefix,regular,extended])
 await p.locator('#start').click();await p.locator('#finish:enabled').waitFor();await p.waitForTimeout(700)
 data.p1=await p.evaluate(([a,z,extended])=>({ordinaryRemoved:localStorage.getItem(a)===null,protectedUnchanged:localStorage.getItem(z)===extended,length:extended.length}),[a,z,extended])
 const status=()=>p.evaluate(()=>({state:document.querySelector('#state').innerText,button:document.querySelector('#finish').textContent,caption:document.querySelector('#caption').textContent,notice:document.querySelector('#notice').innerText,raw:readRaw(),denials,overflow:document.documentElement.scrollWidth-innerWidth}))
 data.before=await status()
 await p.evaluate(()=>{window.refuse=true;window.dispatchEvent(new Event('focus'))})
 await p.waitForFunction(()=>document.querySelector('#finish').textContent==='予約を再確認する')
 data.denied=await status()
 await p.evaluate(()=>window.refuse=false);await p.locator('#finish').click()
 await p.waitForFunction(()=>document.querySelector('#finish').textContent==='終了まで自動で進める')
 await p.waitForTimeout(500);data.retry=await status()
 assert(data.before.raw&&data.before.raw===data.denied.raw&&data.retry.raw===data.before.raw)
 assert(data.denied.denials>0&&data.denied.state==='本番を確認できません'&&data.denied.caption.startsWith('確認待ち'))
 assert(data.retry.state==='本番プレイ中'&&data.retry.caption===data.before.caption&&data.retry.caption.startsWith('本番　0秒'))
 assert(data.p1.ordinaryRemoved&&data.p1.protectedUnchanged&&!data.errors.length);data.complete=true
}finally{await b.close();fs.writeFileSync(out+'retry.json',JSON.stringify(data,null,2));console.log(data)}
