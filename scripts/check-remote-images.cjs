// Pasted slices without remote images (lib/remote-images.ts, EditorEmbed.features.remoteImages
// off): http(s) and protocol-relative images go, data:/blob: images and all text stay, nesting
// (lists, tables) is followed. Node only.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict"), ts = require("typescript");
const { Schema, Slice } = require("prosemirror-model");
const { schema: basic } = require("prosemirror-schema-basic");
const { addListNodes } = require("prosemirror-schema-list");
const src = fs.readFileSync(path.join(__dirname, "..", "lib", "remote-images.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", js)(mod, mod.exports, require);
const { dropRemoteImagesFromSlice, isRemoteImageSource } = mod.exports;

const s = new Schema({ nodes: addListNodes(basic.spec.nodes, "paragraph block*", "block"), marks: basic.spec.marks });
const img = (src) => s.nodes.image.create({ src });
const p = (...c) => s.nodes.paragraph.create(null, c);
const doc = s.nodes.doc.create(null, [
  p(s.text("a "), img("https://tracker.example/x.png"), s.text(" b"), img("data:image/png;base64,AAAA")),
  s.nodes.bullet_list.create(null, [s.nodes.list_item.create(null, [p(s.text("item "), img("//cdn.example/y.gif"), img("blob:http://localhost/1"))])]),
  p(img("HTTP://Example.com/z.png")),
]);
const out = dropRemoteImagesFromSlice(new Slice(doc.content, 0, 0));
const srcs = [];
out.content.descendants((n) => { if (n.type.name === "image") srcs.push(n.attrs.src); });
assert.deepEqual(srcs, ["data:image/png;base64,AAAA", "blob:http://localhost/1"]);
let text = "";
out.content.descendants((n) => { if (n.isText) text += n.text; });
assert.equal(text, "a  bitem ");
const plain = new Slice(s.nodes.doc.create(null, [p(s.text("x"))]).content, 0, 0);
assert.equal(dropRemoteImagesFromSlice(plain), plain, "unchanged slices are returned as they are");
for (const v of ["https://a/b", "http://a", "//a/b", " https://a"]) assert.ok(isRemoteImageSource(v), v);
for (const v of ["data:image/png;base64,", "blob:x", "/local.png", "img.png", null, undefined]) assert.ok(!isRemoteImageSource(v), String(v));
console.log("PASS pasted slices keep text and the document's own images, never remote ones");
