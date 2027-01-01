// What other programs write that the importer would refuse a whole .docx for, repaired before it reads it:
// - Word (and Word for the web) starts XML parts with a byte order mark; WebKit's XML parser refuses it.
// - Google Docs puts colFirst="0" colLast="0" on every bookmark, in a table or not, and moves the start of a
//   heading's bookmark out of its paragraph, to just before it.
// A file with none of these comes back as the same buffer.
import JSZip from "jszip";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function repairBookmarks(source: string): string {
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return source;
  let changed = false;
  for (const start of Array.from(doc.getElementsByTagNameNS(W, "bookmarkStart"))) {
    if (start.getAttributeNS(W, "colFirst") === "0" && start.getAttributeNS(W, "colLast") === "0") {
      start.removeAttributeNS(W, "colFirst");
      start.removeAttributeNS(W, "colLast");
      changed = true;
    }
    if (!/^ED[RHC]/i.test(start.getAttributeNS(W, "name") || "") || start.parentElement?.localName === "p") continue;
    let next = start.nextElementSibling;
    while (next?.localName === "bookmarkStart") next = next.nextElementSibling;
    if (!next || next.namespaceURI !== W || next.localName !== "p") continue;
    const first = next.firstElementChild;
    next.insertBefore(start, first?.localName === "pPr" ? first.nextSibling : next.firstChild);
    changed = true;
  }
  return changed ? new XMLSerializer().serializeToString(doc) : source;
}

export async function normalizeForeignDocx(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(buffer);
  let changed = false;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir || !/\.(xml|rels)$/.test(entry.name)) continue;
    const bytes = await entry.async("uint8array");
    const mark = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    let text = new TextDecoder().decode(bytes); // drops the mark
    const before = text;
    if (/^word\/[^/]+\.xml$/.test(entry.name) && text.includes("bookmarkStart")) text = repairBookmarks(text);
    if (!mark && text === before) continue;
    zip.file(entry.name, text);
    changed = true;
  }
  return changed ? zip.generateAsync({ type: "arraybuffer" }) : buffer;
}

/** The export writes a horizontal rule as an empty paragraph with this one border (doc-export.ts); back to a rule. */
export function restoreHorizontalRules(html: string): string {
  if (!html.includes("CCCCCC")) return html;
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const own = new Set(["data-docx-properties", "data-edtr-style-text", "data-edtr-style", "style"]);
  let changed = false;
  for (const p of Array.from(parsed.querySelectorAll("p[data-docx-properties]"))) {
    // anything more than the border (text, a section end, a reference target) stays a paragraph
    if (p.textContent || p.querySelector("img,br,[id],[data-edtr-reference]") || p.closest("li") || Array.from(p.attributes).some((a) => !own.has(a.name))) continue;
    const pPr = new DOMParser().parseFromString(p.getAttribute("data-docx-properties")!, "application/xml");
    const borders = pPr.getElementsByTagNameNS(W, "pBdr")[0]?.children;
    const line = borders?.length === 1 ? borders[0] : null;
    if (line?.localName !== "bottom") continue;
    const is = (name: string, value: string) => line.getAttributeNS(W, name)?.toUpperCase() === value;
    if (!is("val", "SINGLE") || !is("color", "CCCCCC") || !is("sz", "6") || !is("space", "1")) continue;
    p.replaceWith(parsed.createElement("hr"));
    changed = true;
  }
  return changed ? parsed.body.innerHTML : html;
}
