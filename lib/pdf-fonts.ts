/** The fonts the PDF export embeds (public/pdf-fonts, or the host's `pdfFontUrl`). */

const fontBytes = new Map<string, Promise<ArrayBuffer>>();

/** The bundled font file for a run of text in a computed style. */
export function fontFile(css: CSSStyleDeclaration, text: string) {
  if (/[؀-ࣿﭐ-﷿ﹰ-﻿]/u.test(text)) return "NotoSansArabic.ttf";
  const family = css.fontFamily.toLowerCase(), base = /calibri|carlito/.test(family) ? "Carlito" : /courier|consolas|mono/.test(family) ? "LiberationMono" : /times|georgia|garamond|cambria|serif/.test(family) && !family.includes("sans-serif") ? "LiberationSerif" : "LiberationSans";
  const bold = Number(css.fontWeight) >= 600 || css.fontWeight === "bold", italic = css.fontStyle !== "normal";
  return `${base}-${bold && italic ? "BoldItalic" : bold ? "Bold" : italic ? "Italic" : "Regular"}.ttf`;
}

/** A font file's bytes, fetched once per page load. */
export function fontData(file: string, fontUrl?: (file: string) => string) {
  const url = fontUrl ? fontUrl(file) : `${location.origin}/pdf-fonts/${file}`;
  let bytes = fontBytes.get(url);
  if (!bytes) {
    bytes = fetch(url).then(r => { if (!r.ok) throw new Error("PDF font unavailable"); return r.arrayBuffer(); });
    fontBytes.set(url, bytes);
  }
  return bytes;
}
