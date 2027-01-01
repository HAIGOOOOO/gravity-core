import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const b=await chromium.launch({channel:'msedge'})
try{
const c=await b.newContext(),p=await c.newPage(),q=await c.newPage()
await p.clock.setFixedTime(new Date('2024-03-01T03:00:00Z'))
for (const tab of [p,q]) await tab.goto('https://haigooooo.github.io/gravity-core/team-b/dev/daily.html')
const key='gravity-core:demo:daily:v2'
const write=v=>q.evaluate(([k,v])=>localStorage.setItem(k,v),[key,v])
const read=()=>p.evaluate(k=>localStorage.getItem(k),key)
const raw=JSON.stringify({version:2,started:{},official:{'2024-02-28':{score:42,playedAtMs:1709089200000},'2024-02-23':{score:0,playedAtMs:1708657200000,nested:{keep:true}}}})
await write(raw)
await p.waitForSelector('.row')
const cases=[]
for(const width of [320,390,768,1440]){
 await p.setViewportSize({width,height:844})
 const info=await p.evaluate(()=>({width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,rows:document.querySelector('#comparison').innerText,bottom:document.querySelector('#comparison').getBoundingClientRect().bottom}))
 cases.push(info)
 assert.equal(info.overflow,0)
 assert(info.bottom<=844)
 assert.match(info.rows,/昨日.*2024-02-29.*記録なし/)
 assert.match(info.rows,/7日前.*2024-02-23.*0 点/)
}
await write('{')
await p.locator('#comparison').getByText('確認できません').first().waitFor()
const blocked=await p.locator('#demo-controls').innerText()
assert.equal(await read(),'{')
assert(!blocked.includes('42 点'))
assert.equal(await p.locator('#comparison').getByText('確認できません').count(),3)
await write(raw)
await p.waitForSelector('.row')
assert.equal(await read(),raw)
fs.writeFileSync('.git/d4/public/gaps.json',JSON.stringify({condition:'Synthetic ledger from second tab, JST 2024-03-01 noon. Two days ago 42, seven days ago 0. Malformed JSON then restored.',cases,blocked,unchanged:true},null,2))
console.log(cases,blocked)
}finally{await b.close()}
