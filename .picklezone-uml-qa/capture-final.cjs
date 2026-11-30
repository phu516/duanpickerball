const {chromium}=require('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true});
 const p=await b.newPage({viewport:{width:1440,height:1000}});
 for (const route of ['register','courts']){
  await p.goto('http://localhost:5173/#/'+route,{waitUntil:'networkidle'});
  if(route==='courts')await p.getByText('Đang kiểm tra lịch sân...', {exact:true}).waitFor({state:'hidden',timeout:20000});
  await p.locator('main').screenshot({path:'.picklezone-uml-qa/screens/'+route+'.png'});
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
