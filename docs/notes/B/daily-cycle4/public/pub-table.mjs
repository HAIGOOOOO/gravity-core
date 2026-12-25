import fs from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
const url='https://haigooooo.github.io/gravity-core/team-b/dev/daily.html',out='.git/d4/public/'
const key='gravity-core:demo:daily:v2',prefix='gravity-core:demo:daily:replay:'
const load=name=>JSON.parse(fs.readFileSync('docs/notes/B/daily-cycle3/'+name+'.json'))
const rows=load('days').rows,raw=JSON.stringify({version:2,started:{},official:Object.fromEntries(rows.map(r=>[r.date,r.entry]))})
const report={at:new Date(),url,condition:'Fixed JST 12/21/2026 noon, days.json score/ID/times only. Separate P1 real-clock fresh context, synthetic orphan copies derived from 12/24 public-game.json; no completion.',widths:[],errors:[]}
const browser=await chromium.launch({channel:'msedge'})
try {
 const p=await browser.newPage()
 p.on('pageerror',e=>report.errors.push(String(e)))
 await p.clock.setFixedTime(new Date('2026-12-21T03:00:00Z'))
 await p.addInitScript(([k,v])=>localStorage.setItem(k,v),[key,raw])
 await p.goto(url)
 await p.locator('#comparison tr').nth(2).waitFor()
 for(const width of [320,390,768,1440]){
   await p.setViewportSize({width,height:844})
   const r=await p.evaluate(()=>({width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,bottom:document.querySelector('#comparison').getBoundingClientRect().bottom,cells:[...document.querySelectorAll('#comparison tr')].map(tr=>[...tr.cells].map(td=>td.textContent)),history:document.querySelector('#history').innerText}))
   report.widths.push(r)
   assert.equal(r.overflow,0);assert(r.bottom<=844)
   assert.deepEqual(r.cells,rows.map(({date,entry},i)=>[['今日','昨日','7日前'][i],date,entry.score.toLocaleString('ja')+' 点']))
   assert.equal(r.history.match(/再生なし/g)?.length,3)
   await p.screenshot({path:out+'table'+width+'.png'})
 }
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw)
 report.unchanged=true
 await p.close()
 const q=await browser.newPage()
 q.on('pageerror',e=>report.errors.push(String(e)))
 const copy=load('public-game'),record=JSON.parse(copy[Object.keys(copy).find(k=>k.startsWith(prefix))])
 delete record.recordId
 const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'].map(id=>prefix+id)
 const values=[JSON.stringify({...record,stats:{...record.stats,unknown:{keep:true}}}),JSON.stringify({...record,inputs:[{tick:0,originAngleRadians:0,vx:1,vy:0,unknown:{keep:true}}]}),JSON.stringify(record)]
 await q.addInitScript(([key,ids,values])=>{localStorage.setItem(key,JSON.stringify({version:2,official:{},started:{}}));ids.forEach((id,i)=>localStorage.setItem(id,values[i]))},[key,ids,values])
 await q.goto(url)
 await q.locator('#start').click()
 await q.locator('#finish:enabled').waitFor()
 const left=await q.evaluate(ids=>ids.map(k=>localStorage.getItem(k)),ids)
 report.p1={unknownStatsPreserved:left[0]===values[0],unknownInputPreserved:left[1]===values[1],ordinaryOrphanRemoved:left[2]===null}
 assert(Object.values(report.p1).every(Boolean))
 assert.equal(report.errors.length,0)
 report.complete=true
}finally{
 await browser.close()
 fs.writeFileSync(out+'table.json',JSON.stringify(report,null,2))
 console.log(report.complete,report.errors)
}
