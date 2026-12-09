// Download names (lib/export-name.ts): every script's letters stay, nothing that can steer a
// path or hide text does. Node only (no server, no browser).
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict"), ts = require("typescript");
const src = fs.readFileSync(path.join(__dirname, "..", "lib", "export-name.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", js)(mod, mod.exports);
const { exportBaseName: n, escapeHtmlText: e } = mod.exports;

assert.equal(n("Çalışma planı"), "Çalışma planı");
assert.equal(n("Çalışma planı".normalize("NFD")), "Çalışma planı", "NFD becomes NFC");
assert.equal(n("İstanbul ğüşöç IĞÜŞÖÇ"), "İstanbul ğüşöç IĞÜŞÖÇ");
assert.equal(n("Отчёт 2026"), "Отчёт 2026");
assert.equal(n("تقرير"), "تقرير");
assert.equal(n("会議メモ"), "会議メモ");
assert.equal(n("Q3 report (final) & notes"), "Q3 report (final) & notes");
assert.equal(n("../../etc/passwd"), "etc passwd", "no separators, no leading dots");
assert.equal(n('a\\b/c:d*e?f"g<h>i|j'), "a b c d e f g h i j");
assert.equal(n("evil‮txt.exe"), "eviltxt.exe", "bidi override dropped");
assert.equal(n("zero\u200Bwidth\u2066x\u2069\uFEFF\u00AD"), "zerowidthx", "invisible format characters dropped");
assert.equal(n("می\u200Cخواهم"), "می\u200Cخواهم", "ZWNJ stays (Persian)");
assert.equal(n("क्\u200Dष"), "क्\u200Dष", "ZWJ stays (Devanagari)");
assert.equal(n("tab\tand\nnew  line\r"), "tab and new line", "tabs and line breaks become one space");
assert.ok(!/[\u0000-\u001f]/.test(n("a\u0000b\u0007c")), "no control characters");
assert.equal(n(".hidden"), "hidden");
assert.equal(n("name. . "), "name");
assert.equal(n("   "), "document");
assert.equal(n(""), "document");
assert.equal(n(null), "document");
assert.equal(n("‮"), "document");
assert.equal(n("", "Belge"), "Belge");
assert.equal(Array.from(n("ş".repeat(300))).length, 120, "capped at 120 characters");
assert.equal(n("😀".repeat(200)), "😀".repeat(120), "cut between characters, not inside a pair");
assert.equal(e(`</title><script>alert("x")</script>&`), "&lt;/title&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;");
console.log("PASS export names keep every script and drop what steers a path or hides text");
