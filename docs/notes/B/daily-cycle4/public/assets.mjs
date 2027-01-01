import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const base='https://haigooooo.github.io/gravity-core/team-b/'
const sha=b=>createHash('sha256').update(b).digest('hex')
const assets=s=>Array.from(new Set([...s.matchAll(/assets\/([^"/]+\.(?:js|css))/g)].map(m=>m[1]))).sort()
const out=[]
for(const page of ['dev/daily.html','index.html']){
 const remote=await fetch(base+page+'?t='+Date.now())
 const expected=assets(fs.readFileSync('site/'+page,'utf8')),actual=assets(await remote.text())
 console.log(page,remote.status,expected.length,actual.length);assert.ok(remote.ok&&expected.length>0);assert.deepEqual(actual,expected)
 const results=await Promise.all(actual.map(async path=>{
   const res=await fetch(base+'assets/'+path+'?at='+Date.now())
   const hash=sha(Buffer.from(await res.arrayBuffer()))
   assert.ok(res.ok);assert.equal(hash,sha(fs.readFileSync('site/assets/'+path)))
   return {path,hash}
 }))
 out.push({page,status:remote.status,results})
}
fs.writeFileSync('.git/d4/public/assets.json',JSON.stringify({at:new Date(),base,out},null,2));console.log('matched',out.map(p=>p.results.length))
