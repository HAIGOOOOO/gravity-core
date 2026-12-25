import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const b=await chromium.launch({channel:'msedge'}),p=await b.newPage({viewport:{width:390,height:844}}),url='http://127.0.0.1:5173/dev/daily.html'
const report={url,condition:'Fixed browser clock only, JST noon Dec 14,20,21. New demo context, real autoplay. No storage injection.',rows:[],errors:[]}
p.on('pageerror',e=>report.errors.push(String(e)))
try{
for(const day of [14,20,21]){
await p.clock.setFixedTime(new Date('2026-12-'+day+'T03:00:00Z'))
await p.goto(url);await p.locator('#start').click();await p.locator('#finish:enabled').click()
await p.waitForFunction(day=>JSON.parse(localStorage.getItem('gravity-core:demo:daily:v2')).official['2026-12-'+day],day,{timeout:45000});await p.locator('.row button:enabled').first().waitFor()
}
await p.reload()
const raw=await p.evaluate(()=>localStorage.getItem('gravity-core:demo:daily:v2'))
console.log(raw);for(const [index,day] of [21,20,14].entries()){
const row=p.locator('.row').nth(index),date='2026-12-'+day,entry=JSON.parse(raw).official[date]
assert((await row.innerText()).includes(date))
await row.locator('button').click()
await p.waitForFunction(score=>document.querySelector('#caption').textContent.includes(score.toLocaleString('ja')),entry.score)
const caption=await p.locator('#caption').textContent()
const replay=await p.evaluate(id=>JSON.parse(localStorage.getItem('gravity-core:demo:daily:replay:'+id)),entry.recordId)
assert.equal(entry.recordId,replay.recordId);assert.equal(entry.score,replay.finalScore)
report.rows.push({date,entry,caption,seed:replay.seed})
}
assert.equal(raw,await p.evaluate(()=>localStorage.getItem('gravity-core:demo:daily:v2')))
report.ledgerUnchanged=true;assert.equal(report.errors.length,0)
}finally{await b.close();console.log(report);fs.writeFileSync('.git/d3/days.json',JSON.stringify(report,null,2)+'\n')}
