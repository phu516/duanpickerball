const {chromium}=require('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
const fs=require('fs');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
 const dir='.picklezone-uml-qa/screens/';
 async function ready(){
  await page.waitForLoadState('networkidle');
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForFunction(()=>Array.from(document.images).every(i=>i.complete),{timeout:12000}).catch(()=>{});
 }
 async function visit(route,file){
  await page.goto('http://localhost:5173/#'+route);
  await ready();
  await page.screenshot({path:dir+file+'.png'});
  console.log(file,(await page.locator('body').innerText()).slice(80,200).replaceAll('\n',' '));
 }
 await visit('/','home');
 await page.goto('http://localhost:5173/#/courts');await ready();
 await page.getByText('Đang kiểm tra lịch sân...', {exact:true}).waitFor({state:'hidden',timeout:20000});
 await page.screenshot({path:dir+'courts.png'});
 const first=page.locator('button.court-card:not([disabled])').first();
 console.log('enabled courts',await first.count());
 if(await first.count()){
  await first.click();await page.getByRole('dialog').waitFor();await ready();
  await page.getByRole('dialog').screenshot({path:dir+'booking-form.png'});
  await page.getByRole('button',{name:'Đóng biểu mẫu đặt sân'}).click();
 }
 await page.goto('http://localhost:5173/#/products');await ready();
 await page.locator('a[href^="#/products/"]').first().waitFor({timeout:15000});
 await page.screenshot({path:dir+'products.png'});
 await page.locator('a[href^="#/products/"]').first().click();await ready();
 await page.locator('.product-detail-info').waitFor();
 await page.screenshot({path:dir+'product-detail.png'});
 await visit('/booking-lookup','booking-lookup');
 await visit('/login','login');
 await visit('/register','register');
 await visit('/elo','elo');
 await visit('/admin','admin-access');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
