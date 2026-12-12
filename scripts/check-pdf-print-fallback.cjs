/* eslint-disable @typescript-eslint/no-require-imports */
/** Embedded with `features.rasterPdf: false` (as Mornin): PDF export makes vector PDFs only. A document
 *  the vector renderer cannot draw (Arabic, glyphs its fonts lack) gets no file and a host message
 *  with a Print button, which opens the print frame.
 *  Needs the docs-core build and the embed harness:
 *    npm run build:docs-core && node packages/docs-core/harness/build.mjs
 *    node packages/docs-core/harness/serve.mjs --port 3152 --embed
 *  BASE_URL (default http://localhost:3152). */
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {edtrMenu}=require('./lib/edtr-menu.cjs');
const CASES={latin:'<h1>Vector</h1><p>Plain text that the vector renderer draws.</p>',arabic:'<p>Arabic مرحبا بالعالم text</p>',missing:'<p>Glyphs the fonts lack: 中文</p>'};
(async()=>{
 const base=process.env.BASE_URL||'http://localhost:3152';
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 async function exportCase(name){
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(html=>{window.__embedSeedHtml=html},CASES[name]);
  await page.goto(base+'/pad?pdf=print');await page.locator('.ProseMirror').first().waitFor({timeout:60000});await page.waitForTimeout(800);
  let downloaded=false;page.on('download',()=>{downloaded=true});
  await (await edtrMenu(page,'File')).click();await page.getByRole('menuitem',{name:'Export',exact:true}).hover();
  const started=Date.now();await page.getByRole('menuitem',{name:'PDF (.pdf)',exact:true}).click();
  await page.waitForFunction(()=>window.__embed.toasts.length>0,null,{timeout:120000});const ms=Date.now()-started;
  await page.waitForTimeout(500);
  const toasts=await page.evaluate(()=>window.__embed.toasts.map(t=>({message:t.message,kind:t.kind,action:t.action?.label})));
  return {page,errors,toasts,downloaded,ms};
 }
 try{
  const latin=await exportCase('latin');
  assert.equal(latin.downloaded,true,'latin downloads a PDF');assert.equal(latin.toasts.at(-1).kind,'success',JSON.stringify(latin.toasts));
  assert.deepEqual(latin.errors,[]);await latin.page.close();
  for(const name of ['arabic','missing']){
   const r=await exportCase(name),last=r.toasts.at(-1);
   assert.equal(r.downloaded,false,`${name}: no file`);assert.equal(r.toasts.length,1,JSON.stringify(r.toasts));
   assert.match(last.message,/Save as PDF/);assert.equal(last.action,'Print');assert.equal(last.kind,'info');
   // The button prints the open document: react-to-print lays it out in its frame.
   await r.page.locator('[data-host-toast-action]').click();
   await r.page.waitForFunction(()=>[...document.querySelectorAll('iframe')].some(f=>f.contentDocument?.querySelector('.edtr-print-sheet,.ProseMirror')),null,{timeout:30000});
   assert.deepEqual(r.errors,[]);console.log(`${name}: Print offered after ${r.ms} ms`);await r.page.close();
  }
  console.log('PASS PDF Print fallback: vector documents download; Arabic and missing-glyph documents get no file and a Print button that opens the print frame.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
