import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const b=await chromium.launch({channel:'msedge'})
try{
const p=await b.newPage({viewport:{width:320,height:844}})
await p.clock.setFixedTime(new Date('2026-12-31T14:59:59Z'))
await p.goto('https://haigooooo.github.io/gravity-core/team-b/dev/daily.html')
await p.locator('#start').click()
await p.locator('#finish:enabled').waitFor()
const read=()=>p.evaluate(()=>localStorage.getItem('gravity-core:demo:daily:v2'))
const before=await read()
await p.clock.setFixedTime(new Date('2026-12-31T15:00:01Z'))
await p.waitForFunction(()=>document.querySelector('#date').textContent.includes('2027-01-01'))
const text=await p.locator('#demo-controls').innerText()
assert.match(text,/昨日.*2026-12-31.*未完了/)
assert.equal(await read(),before)
fs.writeFileSync('.git/d4/public/year.json',JSON.stringify({condition:'Edge 320x844 real demo start, JST fixed 2026-12-31 23:59:59 to 2027-01-01 00:00:01',text,unchanged:true},null,2))
console.log(text)
}finally{await b.close()}
