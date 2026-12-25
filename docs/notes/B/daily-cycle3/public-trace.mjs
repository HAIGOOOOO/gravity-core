import {chromium} from 'playwright'
import fs from 'node:fs'
const base=process.argv[2]
const b=await chromium.launch({channel:'msedge'}),key='gravity-core:demo:daily:v2',url=base+'/dev/daily.html'
const d={url,at:new Date(),condition:'Natural simultaneous start; then controlled replacement of the winner’s stored reservation and record IDs from the other tab.',errors:[]}
d.runs=[];d.assertions=[];try{for(let i=0;i<4;i++){
 const c=await b.newContext({viewport:{width:390,height:844}})
 const pages=await Promise.all([c.newPage(),c.newPage()])
 await Promise.all(pages.map(async p=>{
  p.on('pageerror',e=>d.errors.push(String(e)))
  await p.addInitScript(k=>{
   window.events=[]
   const stamp=()=>performance.timeOrigin+performance.now()
   const set=Storage.prototype.setItem
   Storage.prototype.setItem=function(name,value){if(name===k)events.push({at:stamp(),written:value});return set.call(this,name,value)}
   const uuid=crypto.randomUUID.bind(crypto)
   crypto.randomUUID=()=>{const generated=uuid();events.push({at:stamp(),generated});return generated}
   addEventListener('storage',e=>{if(e.key===k)events.push({at:stamp(),old:e.oldValue,new:e.newValue})})
   addEventListener('DOMContentLoaded',()=>{
    const start=document.querySelector('#start'),finish=document.querySelector('#finish'),title=document.querySelector('#state')
    const observer=new MutationObserver(()=>events.push({at:stamp(),busy:start.disabled,finish:!finish.hidden,notice:document.querySelector('#notice').innerText,state:title.innerText}))
    for(const node of [start,finish,title,document.querySelector('#notice')])observer.observe(node,{attributes:true,childList:true})
   })
  },key)
  await p.goto(url)
 }))
 const capture=()=>Promise.all(pages.map(p=>p.evaluate(k=>({at:performance.timeOrigin+performance.now(),state:document.querySelector('#state').innerText,notice:document.querySelector('#notice').innerText,busy:document.querySelector('#start').disabled,finish:!document.querySelector('#finish').hidden,events,raw:localStorage.getItem(k),script:document.querySelector('script[type=module]').src}),key)))
 await Promise.all(pages.map(p=>p.evaluate(()=>document.querySelector('#start').click())))
 await pages[0].waitForTimeout(600)
 const natural=await capture(),run={natural,condition:'fresh context; no data changes, UUID and storage logging only'};d.runs.push(run)
 const owners=natural.map((t,n)=>t.finish?n:-1).filter(n=>n>=0)
 const owner=owners[0],raw=natural[0].raw,entry=Object.values(JSON.parse(raw??'{}').started??{})[0]
 const ok=owners.length===1&&raw===natural[1].raw&&!!entry&&natural[owner].state==='本番プレイ中'&&natural[1-owner].state==='本番は開始済みです'&&[entry.reservationId,entry.recordId].every(id=>id&&natural[owner].events.some(e=>e.generated===id))&&natural[1-owner].events.some(e=>e.new===raw)
 d.assertions.push({step:'simultaneous '+(i+1),ok})
 if(!ok){await pages[0].waitForTimeout(1600);run.later=await capture()}
 if(i===3&&ok){
 const other=pages[1-owner]
 d.injectedBy=1-owner
 d.changed=await other.evaluate(k=>{const ledger=JSON.parse(localStorage.getItem(k)),entry=Object.values(ledger.started)[0];entry.reservationId='alt-reservation';entry.recordId='alt-record';const raw=JSON.stringify(ledger);localStorage.setItem(k,raw);return raw},key)
 await pages[0].waitForTimeout(600);d.controlled=await capture()
 const s=d.controlled[owner]
 d.assertions.push({step:'injected IDs',ok:!s.finish&&s.notice.includes('中断')&&s.state==='本番は開始済みです'&&s.events.some(e=>e.new===d.changed)&&d.controlled.every(v=>v.raw===d.changed)})
 }
 await c.close()
 }
 d.complete=d.errors.length===0&&d.assertions.length===5&&d.assertions.every(t=>t.ok)
 if(!d.complete)process.exitCode=1
}finally{await b.close();fs.writeFileSync('.git/d3/public/trace.json',JSON.stringify(d,null,2));console.log(d.assertions,d.errors)}
