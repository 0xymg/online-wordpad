/** @edtr/docs-core/docx (html to .docx and back) and the repairs of files other programs saved.
 *  Needs no server; Chromium and WebKit from Playwright, and `npm run build:docs-core` first.
 *  The "foreign" files are our own export with the bytes Word and Google Docs were seen to write. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const JSZip = require("jszip");
const playwright = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const dist = path.resolve(__dirname, "../packages/docs-core/dist");
const HTML = "<h1>Heading</h1><p>Türkçe ğüşıöç</p><hr><p>after</p><table><tr><th><p>H</p></th><th><p>K</p></th></tr><tr><td><p>x</p></td><td><p>y</p></td></tr></table><p>end</p>";

async function word(bytes) { // a byte order mark on every XML part
  const zip = await JSZip.loadAsync(bytes);
  for (const f of Object.values(zip.files)) if (!f.dir && /\.(xml|rels)$/.test(f.name)) zip.file(f.name, "\uFEFF" + (await f.async("string")));
  return zip.generateAsync({ type: "uint8array" });
}
async function google(bytes) { // column attributes on bookmarks, a heading's start before its paragraph
  const zip = await JSZip.loadAsync(bytes), name = "word/document.xml";
  let xml = await zip.file(name).async("string");
  xml = xml.replace(/<w:p>((?:(?!<\/w:p>).)*?)(<w:bookmarkStart [^>]*w:name="EDH[^>]*\/>)/, "$2<w:p>$1").replace(/<w:bookmarkStart /g, '<w:bookmarkStart w:colFirst="0" w:colLast="0" ');
  assert.match(xml, /<w:body><w:bookmarkStart w:colFirst="0"/, "the Google fixture moved the heading's bookmark");
  return zip.file(name, xml).generateAsync({ type: "uint8array" });
}

(async () => {
  const types = { ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
  const server = http.createServer((req, res) => {
    if (req.url === "/") return res.setHeader("content-type", "text/html").end('<!doctype html><link rel="stylesheet" href="/docs-core.css"><script type="importmap">{"imports":{"react":"/none.js","react-dom":"/none.js","react/jsx-runtime":"/none.js","react/compiler-runtime":"/none.js"}}</script>');
    const file = path.join(dist, path.normalize(req.url));
    if (!file.startsWith(dist) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.setHeader("content-type", types[path.extname(file)] || "application/octet-stream").end(fs.readFileSync(file));
  }).listen(0);
  await new Promise((r) => server.once("listening", r));
  for (const engine of ["chromium", "webkit"]) {
    const browser = await playwright[engine].launch();
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/`);
    const own = Uint8Array.from(await page.evaluate(async (h) => Array.from(await (await import("/docx.js")).htmlToDocx(h, "T")), HTML));
    for (const [name, bytes] of [["own", own], ["Word", await word(own)], ["Google Docs", await google(own)]]) {
      const got = await page.evaluate(async (b) => {
        const box = new DOMParser().parseFromString(await (await import("/docx.js")).docxToHtml(new Uint8Array(b)), "text/html");
        return { h1: box.querySelector("h1")?.textContent, text: box.body.textContent, hr: box.querySelectorAll("hr").length, th: box.querySelectorAll("th").length, td: box.querySelectorAll("td").length };
      }, Array.from(bytes));
      assert.deepEqual(got, { h1: "Heading", text: "HeadingTürkçe ğüşıöçafterHKxyend", hr: 1, th: 2, td: 2 }, `${engine}: ${name}`);
      console.log(`ok ${engine}: ${name}`);
    }
    const refused = await page.evaluate(async () => (await import("/docx.js")).docxToHtml(new Uint8Array([1, 2, 3])).then(() => false, () => true));
    assert.equal(refused, true, `${engine}: not a .docx rejects`);
    await browser.close();
  }
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
