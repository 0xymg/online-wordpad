// Every bundled PDF font (public/pdf-fonts) keeps every glyph when it is subset: a line drawn with
// the subset font renders the same as with the whole font (pypdfium2), and its text extracts.
// NotoSansArabic is checked per word (extraction + ink across the advance): pdf-lib's whole-font
// embedding draws it with gaps (with either fontkit), so it is no reference; the exporter always subsets.
// @pdf-lib/fontkit 1.1.1 failed this for Carlito ("seve nes e,"); lib/pdf-fontkit.ts uses fontkit 2.
// Node only, plus PDF_PYTHON with pypdfium2 and pypdf.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), assert = require("node:assert/strict"), { execFileSync } = require("node:child_process"), ts = require("typescript");
const { PDFDocument } = require("pdf-lib");
const src = fs.readFileSync(path.join(__dirname, "..", "lib", "pdf-fontkit.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, require);
const { pdfFontkit } = mod.exports;
const python = process.env.PDF_PYTHON || "python3";
const dir = path.join(__dirname, "..", "public", "pdf-fonts"), out = fs.mkdtempSync(path.join(os.tmpdir(), "edtr-font-subset-"));
const text = "The quick brown fox; ÀÉÎÕÜ àéîõü ß Œœ Ææ Šš Çç ĞğİıŞş Öö “q” ‘a’ – — … € £ © ® ™ fi fl ffi 0123456789 ½ ± × Ελληνικά Кириллица";
(async () => {
  const pairs = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".ttf") && !f.startsWith("NotoSansArabic"))) {
    let drawn = "";
    for (const subset of [true, false]) {
      const pdf = await PDFDocument.create(); pdf.registerFontkit(pdfFontkit);
      const page = pdf.addPage([900, 60]);
      const font = await pdf.embedFont(fs.readFileSync(path.join(dir, file)), { subset });
      drawn = [...text].filter((c) => c === " " || font.getCharacterSet().includes(c.codePointAt(0))).join("");
      page.drawText(drawn, { font, size: 13, x: 10, y: 25 });
      fs.writeFileSync(path.join(out, `${file}.${subset ? "subset" : "whole"}.pdf`), await pdf.save());
    }
    assert.ok([...drawn].length > 80, `${file}: the test line keeps most of its characters`);
    pairs.push([file, drawn]);
  }
  const report = JSON.parse(execFileSync(python, ["-c", `
import sys, json, pypdfium2, pypdf
out = sys.argv[1]; res = {}
for f in json.loads(sys.argv[2]):
    imgs = [pypdfium2.PdfDocument(f"{out}/{f}.{k}.pdf")[0].render(scale=2).to_pil().convert("L") for k in ("subset", "whole")]
    a, b = (i.tobytes() for i in imgs)
    res[f] = {"diff": sum(1 for x, y in zip(a, b) if abs(x - y) > 64), "ink": sum(1 for x in b if x < 128),
              "text": pypdf.PdfReader(f"{out}/{f}.subset.pdf").pages[0].extract_text()}
print(json.dumps(res))`, out, JSON.stringify(pairs.map(([f]) => f))], { encoding: "utf8" }));
  for (const [file, drawn] of pairs) {
    const r = report[file];
    assert.ok(r.ink > 1000, `${file}: the line is drawn`);
    assert.ok(r.diff <= 20, `${file}: the subset font draws what the whole font draws (${r.diff} pixels differ)`);
    assert.equal(r.text.replace(/\s+/g, " ").trim(), drawn.replace(/\s+/g, " ").trim(), `${file}: the subset line extracts as text`);
  }
  {
    // Arabic: one word per line; each line extracts, and draws ink across most of its advance (a
    // dropped glyph leaves a gap; extraction alone kept passing when Carlito glyphs were missing).
    const words = ["سلام", "عليكم", "٠١٢٣", "مرحبا", "نهاية"];
    const pdf = await PDFDocument.create(); pdf.registerFontkit(pdfFontkit);
    const font = await pdf.embedFont(fs.readFileSync(path.join(dir, "NotoSansArabic.ttf")), { subset: true });
    const page = pdf.addPage([300, 50 * words.length]);
    words.forEach((word, i) => page.drawText(word, { font, size: 24, x: 20, y: 50 * (words.length - i) - 35 }));
    fs.writeFileSync(path.join(out, "arabic.pdf"), await pdf.save());
    const widths = words.map((word) => font.widthOfTextAtSize(word, 24));
    const lines = JSON.parse(execFileSync(python, ["-c", `
import sys, json, pypdfium2, pypdf
img = pypdfium2.PdfDocument(sys.argv[1])[0].render(scale=2).to_pil().convert("L"); w, h = img.size; px = img.load()
out = []
for i in range(int(sys.argv[2])):
    cols = [x for x in range(w) if any(px[x, y] < 128 for y in range(i * 100, i * 100 + 100))]
    out.append((max(cols) - min(cols) + 1) / 2 if cols else 0)
print(json.dumps({"ink": out, "text": pypdf.PdfReader(sys.argv[1]).pages[0].extract_text()}))`, path.join(out, "arabic.pdf"), String(words.length)], { encoding: "utf8" }));
    words.forEach((word, i) => {
      assert.ok(lines.text.includes(word), `NotoSansArabic subset extracts ${word} (${JSON.stringify(lines.text)})`);
      assert.ok(lines.ink[i] >= widths[i] * 0.8, `NotoSansArabic subset draws all of ${word} (ink ${lines.ink[i]} of ${widths[i].toFixed(1)} pt)`);
    });
  }
  console.log(`PASS bundled PDF fonts keep every glyph when subset (${pairs.length + 1} fonts)`);
})().catch((e) => { console.error(e); process.exit(1); });
