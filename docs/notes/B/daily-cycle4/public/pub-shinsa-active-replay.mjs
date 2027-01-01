import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const browser=await chromium.launch({channel:'msedge',headless:true});
const key='gravity-core:demo:daily:v2';
const errors=[];const report={condition:'Public maker check. COPY of docs/notes/B/daily-cycle3/public-game.json actual 12/24 completed game, injected only into initially empty storage. New current-day reservation only, 0tick, no new game completion. Second tab mutates reservation IDs. Original two separate probes are not repeated.',errors};
const read=page=>page.evaluate(()=>({date:document.querySelector('#date').textContent,state:document.querySelector('#state').textContent,notice:document.querySelector('#notice').textContent,caption:document.querySelector('#caption').textContent,sliderHidden:document.querySelector('#timeline').hidden,sliderValue:document.querySelector('#timeline').value,finishHidden:document.querySelector('#finish').hidden,focus:document.activeElement.id||document.activeElement.tagName,overflow:document.documentElement.scrollWidth-innerWidth}));
try{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const values=JSON.parse(await fs.readFile('docs/notes/B/daily-cycle3/public-game.json','utf8'));
 await context.addInitScript(values=>{for(const[k,v]of Object.entries(values))if(localStorage.getItem(k)===null)localStorage.setItem(k,v)},values);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));await page.goto('https://haigooooo.github.io/gravity-core/team-b/dev/daily.html');
 await page.locator('#start').click();await page.waitForTimeout(400);report.currentReservation=await read(page);report.officialStartDate=await page.evaluate(key=>Object.keys(JSON.parse(localStorage.getItem(key)).started)[0],key);
 await page.locator('.row button').click();await page.waitForFunction(()=>!document.querySelector('#timeline').hidden,{timeout:30000});report.replayingPastWhileActive=await read(page);
 const tab=await context.newPage();tab.on('pageerror',e=>errors.push(String(e)));await tab.goto('https://haigooooo.github.io/gravity-core/team-b/dev/daily.html');
 await tab.evaluate(key=>{const data=JSON.parse(localStorage.getItem(key));const day=Object.keys(data.started)[0];data.started[day].recordId='changed-id';data.started[day].reservationId='changed-reservation';localStorage.setItem(key,JSON.stringify(data))},key);
 await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('中断'));report.afterReservationLost=await read(page);
 await page.locator('#timeline').focus();await page.locator('#timeline').focus();await page.keyboard.press('Home');await page.waitForTimeout(50);report.afterHome=await read(page);
 await page.setViewportSize({width:320,height:844});await page.waitForTimeout(100);report.after320Resize=await read(page);
 report.expected='While past replay slider remains available, its caption retains source date 2026-12-24 and replay identity. After current reservation is lost, notice identifies the separate official start date '+report.officialStartDate+'. Home seeks replay to zero; 320px resize keeps both identities and no horizontal overflow.';
 const replaySteps=[report.replayingPastWhileActive,report.afterReservationLost,report.afterHome,report.after320Resize];
 const lostSteps=[report.afterReservationLost,report.afterHome,report.after320Resize];
 report.checks={replayIdentity:replaySteps.every(s=>s.caption.includes('2026-12-24')&&s.caption.includes('再生')&&!s.sliderHidden),officialNotice:lostSteps.every(s=>s.notice.includes(report.officialStartDate)&&s.notice.includes('本番')),homeZero:report.afterHome.sliderValue==='0'&&report.afterHome.caption.includes('0秒'),narrowOverflow:report.after320Resize.overflow===0};
 report.pass=Object.values(report.checks).every(Boolean);
 await context.close();
}catch(e){errors.push(String(e))}finally{await browser.close();report.browserClosed=true;await fs.writeFile('.git/d4/public/shinsa-active-replay-recheck.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
