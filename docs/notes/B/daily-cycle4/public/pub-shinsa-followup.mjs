import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const browser=await chromium.launch({channel:'msedge',headless:true});
const key='gravity-core:demo:daily:v2';const results=[];const errors=[];
const snapshot=page=>page.evaluate(()=>({state:document.querySelector('#state').textContent,guide:document.querySelector('#guide').textContent,notice:document.querySelector('#notice').textContent,comparison:document.querySelector('#comparison').innerText,history:document.querySelector('#history').innerText,caption:document.querySelector('#caption').textContent,sliderHidden:document.querySelector('#timeline').hidden,startHidden:document.querySelector('#start').hidden,focus:document.activeElement.id||document.activeElement.tagName}));
try{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 await context.clock.setFixedTime(new Date('2026-12-25T03:00:00Z'));
 const values=JSON.parse(await fs.readFile('docs/notes/B/daily-cycle3/public-game.json','utf8'));
 await context.addInitScript(values=>{for(const[k,v]of Object.entries(values))if(localStorage.getItem(k)===null)localStorage.setItem(k,v);window.__deny=false;const get=Storage.prototype.getItem;Storage.prototype.getItem=function(k){if(window.__deny&&k==='gravity-core:demo:daily:v2')throw Error('injected denial');return get.call(this,k)}},values);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));await page.goto('https://haigooooo.github.io/gravity-core/team-b/dev/daily.html');await page.locator('.row button').waitFor();
 await page.evaluate(()=>{window.__deny=true;dispatchEvent(new StorageEvent('storage',{key:'gravity-core:demo:daily:v2'}))});await page.waitForTimeout(50);const denied=await snapshot(page);
 await page.evaluate(()=>{window.__deny=false;dispatchEvent(new Event('focus'))});await page.waitForTimeout(1200);
 const restored=await snapshot(page);
 results.push({name:'read restored without storage/visibility event; window focus and interval only',condition:'Artificial localStorage.getItem denial then restoration; focus event injection. No active game. No post-restore storage or visibility event.',expected:'start visible, three comparison rows restored, saved 12/24 actual result in history',pass:!restored.startHidden&&!restored.comparison.includes('確認できません')&&restored.comparison.split('\n').length===3&&restored.comparison.includes('129,370 点')&&restored.history.includes('2026-12-24')&&restored.history.includes('再生'),denied,afterFocus:restored});
 await page.locator('.row button').click();await page.waitForFunction(()=>document.activeElement.id==='timeline');const replay=await snapshot(page);
 const tab=await context.newPage();tab.on('pageerror',e=>errors.push(String(e)));await tab.goto('https://haigooooo.github.io/gravity-core/team-b/dev/daily.html');
 await tab.evaluate(key=>{const ledger=JSON.parse(localStorage.getItem(key));ledger.synthetic='event';localStorage.setItem(key,JSON.stringify(ledger))},key);await page.waitForFunction(()=>!document.querySelector('#notice').textContent);
 const afterStorage=await snapshot(page);
 await page.locator('#timeline').focus();await page.keyboard.press('Home');await page.waitForTimeout(50);const afterHome=await snapshot(page);
 await page.setViewportSize({width:1440,height:1000});await page.waitForTimeout(100);const afterWideResize=await snapshot(page);
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(100);const afterNarrowResize=await snapshot(page);
 if(!afterHome.caption.includes('0秒')) throw Error('Home not zero');results.push({name:'replay source date persists after unrelated storage update, Home and resize',condition:'COPY of actual 12/24 public-game.json replay. Unrelated metadata is synthetic. No new game.',expected:'caption retains 2026-12-24 at every step while replay slider remains available',pass:[replay,afterStorage,afterHome,afterWideResize,afterNarrowResize].every(s=>s.caption.includes('2026-12-24')&&s.caption.includes('再生')&&!s.sliderHidden),replay,afterStorage,afterHome,afterWideResize,afterNarrowResize});
 await context.close();
}catch(e){errors.push(String(e))}finally{await browser.close();const report={conditions:'Public maker check with fixed JST 2026-12-25 noon, only two prior findings; fresh isolated context, copied actual completed game, no new game, no maker assertions.',results,errors,browserClosed:true};await fs.writeFile('.git/d4/public/shinsa-recheck.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
