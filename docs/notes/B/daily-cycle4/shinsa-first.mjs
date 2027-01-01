import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const page=await context.newPage();
 const errors=[]; page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:5173/dev/daily.html');
 await page.waitForTimeout(300);
 const initial=await page.locator('body').innerText();
 const buttons=await page.locator('button').allTextContents();
 const outputs={condition:'Actual page UI, fresh isolated browser storage; no clock or ledger injection',initial,buttons,errors};
 const start=page.getByRole('button',{name:'本番を始める',exact:true});
 if(await start.count()){
   await start.click();await page.waitForTimeout(300);
   outputs.afterStart=await page.locator('body').innerText();
 }
 await fs.writeFile('.git/d4/shinsa-first.json',JSON.stringify(outputs,null,2));
 console.log(JSON.stringify(outputs,null,2));
 await context.close();
} finally { await browser.close(); }
