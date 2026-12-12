/* eslint-disable @typescript-eslint/no-require-imports */
/** Vector PDF export: same words in the same order as the page-image export, links kept, no page
 *  images; a document the vector painter cannot draw exactly (Arabic, glyphs its fonts lack) falls back whole. */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {edtrMenu}=require('./lib/edtr-menu.cjs');
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFTGMSgwpCQBDzD/BVd/dWQAAAABJRU5ErkJggg==';
const LATIN=`<h1>Vector heading</h1><p>Normal <b>bold</b> <i>italic</i> <u>underlined</u> <s>struck</s> <a href="https://example.com/vector">linked</a> H<sub>2</sub>O x<sup>2</sup> şğİıöüç</p>
<ul><li>first item</li><li>second item<ul><li>inner item</li></ul></li></ul><ol><li>one</li><li>two</li></ol><blockquote>quoted text</blockquote>
<table><tr><th>Head A</th><th>Head B</th></tr><tr><td>cell one</td><td>cell two</td></tr></table><p><img src="${PNG}" width="64" height="64"> picture line</p>
${Array.from({length:40},(_,i)=>`<p>Paragraph ${i+1} carries enough words to wrap across the measure of a page, so that the export spans several pages of ordinary text.</p>`).join('')}`;
const SYMBOLS='<p>Fiyat 120 ₺ ✓ tamam <b>Toplam 50 ₺</b> ✓︎</p>';
const EMOJI='<p>party 🎉 heart ❤️ thumb 👍🏽 family 👨‍👩‍👧 key 1️⃣ flag 🇹🇷 ball ⚽ end</p><p>🎉</p><p><span style="color:#c00000">✓</span></p>';
const CASES={latin:LATIN,symbols:SYMBOLS,emoji:EMOJI,arabic:'<p>Arabic مرحبا بالعالم text</p>',missing:'<p>Glyphs the fonts lack: \u4e2d\u6587</p>'};
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'edtr-pdf-vector-')),base=process.env.BASE_URL||'http://localhost:3107';
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 async function exportCase(name,renderer){
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  // No analytics: gtag throws "URI malformed" on a page title with emoji (its own bug, not the export's).
  await page.route(/googletagmanager|google-analytics/,r=>r.abort());
  await page.addInitScript(r=>localStorage.setItem('edtr:pdf-renderer',r),renderer);
  await page.goto(base+'/pad');const editor=page.locator('.ProseMirror').first();await editor.waitFor({timeout:60000});await page.waitForTimeout(800);
  await editor.click();await editor.evaluate((el,html)=>{const dt=new DataTransfer();dt.setData('text/html',html);dt.setData('text/plain','x');el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))},CASES[name]);
  await page.waitForTimeout(1500);
  await (await edtrMenu(page,'File')).click();await page.getByRole('menuitem',{name:'Export',exact:true}).hover();
  const started=Date.now(),event=page.waitForEvent('download',{timeout:120000});await page.getByRole('menuitem',{name:'PDF (.pdf)',exact:true}).click();
  const file=path.join(dir,`${name}-${renderer}.pdf`);await(await event).saveAs(file);const ms=Date.now()-started;
  await page.close();assert.deepEqual(errors,[]);return {file,ms};
 }
 // Per page: words, whether one image covers the page (the page-image export), link URIs.
 const python=process.env.PDF_PYTHON||process.env.PYTHON_PATH||'python3';
 const read=file=>{const py=spawnSync(python,['-c',`import json,sys,pdfplumber\nfrom pypdf import PdfReader\nout=[]\nglyphs=[''.join(c['text'] for c in page.chars) for page in pdfplumber.open(sys.argv[1]).pages]\nfor n,p in enumerate(PdfReader(sys.argv[1]).pages):\n  w=float(p.mediabox.width)\n  links=[str(a.get_object().get('/A',{}).get('/URI','')) for a in (p.get('/Annots') or [])]\n  out.append({'images':len(p.images),'words':p.extract_text().split(),'pageImage':any(i.image.width>=w for i in p.images),'links':[l for l in links if l],'glyphs':glyphs[n]})\nprint(json.dumps(out))`,file],{encoding:'utf8'});assert.equal(py.status,0,py.stderr);return JSON.parse(py.stdout)};
 try{
  const vector=await exportCase('latin','vector'),raster=await exportCase('latin','raster'),v=read(vector.file),r=read(raster.file);
  assert.ok(v.length>=2,'latin spans pages');assert.equal(v.length,r.length,'same page count');
  // The vector page also carries the list markers as text, as the browser's own print does.
  const MARKER=/^([\u2022\u25aa\u25e6\u25a0\u2013-]|\d+[.)])$/;
  v.forEach((page,i)=>{assert.equal(page.pageImage,false,`vector page ${i+1} is a page image`);assert.deepEqual(page.words.filter(w=>!MARKER.test(w)),r[i].words,`page ${i+1} words differ from the page-image export`)});
  assert.ok(v[0].words.join(' ').includes('1. one 2. two'),'list markers read before their items');
  // Spaces between inline runs are real glyphs, not gaps a reader has to guess from.
  assert.ok(v[0].glyphs.includes('Normal bold italic underlined struck linked'),v[0].glyphs.slice(0,120));
  assert.ok(v.some(p=>p.links.includes('https://example.com/vector')),'link kept');assert.ok(r.every(p=>p.pageImage),'raster pages are page images');
  // Signs the text fonts lack come from the symbol font, as text; colour emoji are pictures.
  const sym=read((await exportCase('symbols','vector')).file);
  assert.equal(sym.length,1);assert.equal(sym[0].pageImage,false,'symbols: a page image');
  for(const sign of ['₺','✓','120','Toplam'])assert.ok(sym[0].glyphs.includes(sign),`symbols: ${sign} not in the text: ${sym[0].glyphs}`);
  const emo=read((await exportCase('emoji','vector')).file);
  assert.equal(emo[0].pageImage,false,'emoji: a page image');assert.equal(emo[0].images,8,`emoji pictures: ${emo[0].images}`);
  for(const word of ['party','heart','end'])assert.ok(emo[0].words.includes(word),`emoji: ${word} missing`);
  for(const name of ['arabic','missing']){const pages=read((await exportCase(name,'vector')).file);assert.ok(pages.length&&pages.every(p=>p.pageImage),`${name} falls back to page images`)}
  console.log(`PASS vector PDF: ${v.length} pages, words and links as the page-image export, no page images (vector ${vector.ms} ms, page images ${raster.ms} ms); ₺ and ✓ drawn as text, eight emoji as pictures (one alone on its line); Arabic and missing-glyph documents fall back. Artifacts: ${dir}`);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
