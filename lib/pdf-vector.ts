/** Vector PDF pages: text, boxes, images and lines drawn from ONE laid-out copy of the document
 *  (`preparePrintCopy`); page k is the band of that copy `PrintCopyPage` k describes. Text is real
 *  PDF text in the bundled fonts, each grapheme at the position the browser gave it.
 *
 *  Whatever this painter cannot draw as the browser does (a font the bundle lacks, right-to-left
 *  text, shadows, gradients, clipped boxes...) is a miss: the caller then makes the page-image PDF
 *  instead, so a document is never drawn wrongly. */
import { PDFDocument, type PDFFont, type PDFImage, type PDFPage, PDFName, PDFNumber, PDFOperator, PDFOperatorNames, beginText, endText, setFontAndSize, setTextMatrix, pushGraphicsState, popGraphicsState, rgb } from "pdf-lib";
import { pdfFontkit } from "./pdf-fontkit";
import { fontData, fontFile } from "./pdf-fonts";
import type { PrintCopyPage } from "./print-layout";
import type { PageBox, PrintRegion } from "./pdf-link-targets";

export type VectorPdf = { pdf: PDFDocument; region: PrintRegion; fonts: PDFFont[] } | { misses: string[] };

type Color = { r: number; g: number; b: number; a: number };
type Rect = { left: number; top: number; right: number; bottom: number };
type Box = { rect: Rect; color: Color };
type Deco = { line: "underline" | "line-through" | "overline"; color: Color; thickness?: number; offset?: number };
/** `symbol`: a sign the line's font lacks, drawn from the bundled symbol font (squeezed to the
 *  browser's box when wider); `emoji`: a colour emoji, drawn as a picture of its ink (CSS px
 *  around its origin on the line's baseline); `below`: how far such a glyph's box reaches below
 *  the baseline, for a line that has no glyph of its own font to take the baseline from. */
type Glyph = { text: string; r: DOMRect; below?: number; symbol?: { font: PDFFont; scale: number }; emoji?: { image: PDFImage; ink: { left: number; right: number; ascent: number; descent: number } } };
type Line = { font: PDFFont; size: number; color: Color; glyphs: Glyph[]; descent: number; decos: Deco[]; ligatures: boolean };
type Paint = { boxes: Box[]; images: { rect: Rect; image: PDFImage }[]; lines: Line[] };

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u;
const INVISIBLE = /[\s\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u;
const CONTROLS_ONLY = /^[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+$/u;
// A grapheme the screen draws as a colour emoji: emoji presentation by default or by selector,
// a keycap, a flag, a skin tone or a joined sequence, with a pictographic base.
const EMOJI_BASE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;
const EMOJI_STYLE = /\p{Emoji_Presentation}|\ufe0f|\u20e3|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d/u;
const VARIATION = /[\ufe00-\ufe0f]/u, VARIATIONS = /[\ufe00-\ufe0f]/gu;
const SYMBOL = /^\p{S}$/u;
const SYMBOL_FONT = (bold: boolean) => bold ? "DejaVuSans-Bold.ttf" : "DejaVuSans.ttf";
const ISOLATE = /^"[\u2066-\u2069\u200e\u200f]"$/;
const NEUTRAL_PSEUDO = "rgba(0, 0, 0, 0)";

function parseColor(value: string): Color | undefined {
  const m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(value);
  return m ? { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255, a: m[4] === undefined ? 1 : +m[4] } : undefined;
}

/** A yield to the event loop at most every ~20 ms of work, so no task runs long. */
function breather() {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < 20) return;
    await new Promise<void>(resolve => { const channel = new MessageChannel(); channel.port1.onmessage = () => resolve(); channel.port2.postMessage(null); });
    last = performance.now();
  };
}

/** `counter(name)`/`counter(name, decimal)` and strings: the generated text, or undefined. */
function generatedText(content: string, counter: (name: string) => number | undefined) {
  let out = "", at = 0;
  const token = /\s*(?:"((?:[^"\\]|\\.)*)"|counter\(\s*([\w-]+)\s*(?:,\s*([\w-]+)\s*)?\))/y;
  while (at < content.length) {
    token.lastIndex = at;
    const m = token.exec(content);
    if (!m) return content.slice(at).trim() ? undefined : out;
    at = token.lastIndex;
    if (m[1] !== undefined) out += m[1].replace(/\\([0-9a-f]{1,6}) ?|\\(.)/gi, (_, hex: string | undefined, ch: string | undefined) => hex ? String.fromCodePoint(parseInt(hex, 16)) : ch!);
    else {
      if (m[3] && m[3] !== "decimal") return undefined;
      const value = counter(m[2]);
      if (value === undefined) return undefined;
      out += String(value);
    }
  }
  return out;
}

const counterAmount = (value: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}(?:\\s+(-?\\d+))?(?:\\s|$)`).exec(value);
  return m ? Number(m[1] ?? 0) : undefined;
};

/** List markers are ::before content the browser draws and no range can measure. Each becomes a
 *  real span with the pseudo-element's computed box and type, the pseudo-element is switched off,
 *  and the list items must not move. */
function materializeMarkers(doc: Document, win: Window, root: HTMLElement, miss: (reason: string) => void) {
  const markers: { li: HTMLElement; span: HTMLElement }[] = [];
  let counters: Map<Element, number> | undefined;
  const counterOf = (li: Element) => {
    if (!counters) {
      counters = new Map();
      const visit = (el: Element, counter: { value: number } | undefined) => {
        const css = win.getComputedStyle(el);
        const reset = counterAmount(css.counterReset, "pm-ol-counter"), increment = counterAmount(css.counterIncrement, "pm-ol-counter");
        if (reset !== undefined) counter = { value: reset };
        if (counter && increment !== undefined) counter.value += increment;
        if (counter) counters!.set(el, counter.value);
        for (const child of el.children) visit(child, counter);
      };
      visit(root, undefined);
    }
    return counters.get(li);
  };
  for (const li of root.querySelectorAll<HTMLElement>("li")) {
    const pseudo = win.getComputedStyle(li, "::before"), content = pseudo.content;
    if (!content || content === "none" || content === "normal" || pseudo.display === "none") continue;
    const text = generatedText(content, name => name === "pm-ol-counter" ? counterOf(li) : undefined);
    if (text === undefined || pseudo.position !== "absolute") { miss("list marker"); continue; }
    const span = doc.createElement("span");
    span.textContent = text;
    span.setAttribute("aria-hidden", "true");
    span.className = "edtr-pdf-marker";
    const props = ["position", "left", "top", "width", "height", "font-family", "font-size", "font-weight", "font-style", "font-kerning", "color", "line-height", "letter-spacing", "text-align", "text-indent", "direction", "white-space", "vertical-align", "text-decoration-line", "background-color"];
    span.style.cssText = props.map(prop => `${prop}:${pseudo.getPropertyValue(prop)} !important`).join(";") + ";margin:0 !important;padding:0 !important;border:0 !important;right:auto !important;bottom:auto !important;box-sizing:content-box !important;display:block !important";
    markers.push({ li, span });
  }
  if (!markers.length) return;
  const before = markers.map(({ li }) => li.getBoundingClientRect());
  const style = doc.createElement("style");
  style.textContent = ".edtr-pdf-marker-host::before{content:none !important}";
  doc.head.appendChild(style);
  for (const { li, span } of markers) { li.classList.add("edtr-pdf-marker-host"); li.appendChild(span); }
  markers.forEach(({ li }, i) => {
    const r = li.getBoundingClientRect(), b = before[i];
    if (Math.abs(r.top - b.top) > .01 || Math.abs(r.left - b.left) > .01 || Math.abs(r.width - b.width) > .01 || Math.abs(r.height - b.height) > .01) miss("list marker moved text");
  });
}

/** JPEG EXIF orientation (1 when absent): rotated photos go through a canvas, as the browser shows them. */
function jpegOrientation(bytes: Uint8Array) {
  let at = 2;
  while (at + 4 < bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1], length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (marker === 0xe1 && String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === "Exif") {
      const tiff = at + 10, little = bytes[tiff] === 0x49;
      const u16 = (o: number) => little ? bytes[o] | (bytes[o + 1] << 8) : (bytes[o] << 8) | bytes[o + 1];
      const u32 = (o: number) => little ? (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0 : ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
      const ifd = tiff + u32(tiff + 4);
      for (let i = 0, n = u16(ifd); i < n; i++) if (u16(ifd + 2 + i * 12) === 0x0112) return u16(ifd + 2 + i * 12 + 8);
      return 1;
    }
    if (marker === 0xda) break;
    at += 2 + length;
  }
  return 1;
}

const dataBytes = (url: string) => {
  const comma = url.indexOf(","), meta = url.slice(5, comma);
  if (!/;base64$/i.test(meta)) return undefined;
  const raw = atob(url.slice(comma + 1)), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
};

/** Graphemes per drawn cluster when a shaped glyph covers more than one grapheme (a ligature),
 *  else null; also null when the shaper's code points do not line up with the graphemes. */
function ligatureGroups(graphemes: string[], shaped: { codePoints: number[] }[]): number[] | null {
  const ends: number[] = [];
  let total = 0;
  for (const g of graphemes) ends.push(total += [...g].length);
  const graphemeAt = (cp: number) => ends.findIndex(end => cp < end);
  const joinAfter = new Set<number>();
  let cp = 0;
  for (const glyph of shaped) {
    const n = glyph.codePoints?.length ?? 0;
    if (n > 1) for (let k = graphemeAt(cp); k < graphemeAt(cp + n - 1); k++) joinAfter.add(k);
    cp += n;
  }
  if (cp !== total || !joinAfter.size) return null;
  const groups: number[] = [];
  for (let k = 0, size = 1; k < graphemes.length; k++, size++) if (!joinAfter.has(k)) { groups.push(size); size = 0; }
  return groups;
}

const CSS_PX: Record<string, number> = { px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6 };
/** A border's width as written: the computed width is snapped to device pixels (0.5pt is 1px on a
 *  1x screen, 0.5px on a 2x one), so an inline width within a pixel of it is the one the PDF keeps. */
function borderWidth(el: Element, css: CSSStyleDeclaration, side: string) {
  const computed = parseFloat(css.getPropertyValue(`border-${side}-width`));
  const declared = (el as HTMLElement).style?.getPropertyValue(`border-${side}-width`).trim().match(/^([\d.]+)(px|pt|pc|in|cm|mm|q)$/i);
  if (!declared || !(computed > 0)) return computed;
  const px = parseFloat(declared[1]) * CSS_PX[declared[2].toLowerCase()];
  return px > 0 && Math.abs(px - computed) < 1 ? px : computed;
}

export async function paintVectorPdf(frame: HTMLIFrameElement, pages: PrintCopyPage[], opts: { title: string; fontUrl?: (file: string) => string }): Promise<VectorPdf> {
  const doc = frame.contentDocument!, win = frame.contentWindow!;
  const root = doc.querySelector<HTMLElement>(".edtr-print-sheet > *");
  if (!root) return { misses: ["no layout"] };
  const misses = new Set<string>(), miss = (reason: string) => { misses.add(reason); };
  const breathe = breather();
  materializeMarkers(doc, win, root, miss);

  const origin = root.getBoundingClientRect();
  const boxes: PageBox[] = pages.map((page, pageIndex) => ({ pageIndex, left: origin.left + page.shift, top: origin.top + page.top, right: origin.left + page.shift + page.width / .75, bottom: origin.top + page.top + page.boxHeight }));
  const paint: Paint[] = pages.map(() => ({ boxes: [], images: [], lines: [] }));
  const place = (r: Rect) => boxes.filter(b => r.bottom > b.top && r.top < b.bottom && r.right > b.left && r.left < b.right);
  const addBox = (rect: Rect, color: Color) => { if (rect.right - rect.left > 0 && rect.bottom - rect.top > 0) for (const b of place(rect)) paint[b.pageIndex].boxes.push({ rect, color }); };
  // Neighbouring cells of a collapsed table share an edge; drawn twice, its anti-aliased pixels darken.
  const sharedEdges = new Set<string>();

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(pdfFontkit);
  const fonts = new Map<string, Promise<PDFFont>>();
  const fontFor = (file: string) => {
    let font = fonts.get(file);
    if (!font) { font = fontData(file, opts.fontUrl).then(data => pdf.embedFont(data, { subset: true })); fonts.set(file, font); }
    return font;
  };
  const images = new Map<string, Promise<PDFImage | undefined>>();

  // Elements: what each box paints, and anything outside what this painter draws.
  const styles = new Map<Element, CSSStyleDeclaration>();
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
    acceptNode: node => {
      const css = win.getComputedStyle(node as Element);
      if (css.display === "none") return NodeFilter.FILTER_REJECT;
      styles.set(node as Element, css);
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let el: Element | null = root; el; el = walker.nextNode() as Element | null) {
    if (el === root) styles.set(root, win.getComputedStyle(root));
    const css = styles.get(el)!, tag = el.tagName.toLowerCase();
    if (["svg", "canvas", "video", "audio", "iframe", "object", "embed", "math"].includes(tag)) miss(`<${tag}>`);
    if (Number(css.opacity) < 1) miss("opacity");
    if (css.boxShadow !== "none") miss("box shadow");
    if (css.textShadow !== "none") miss("text shadow");
    if (css.filter !== "none" || css.backdropFilter !== "none" || css.mixBlendMode !== "normal") miss("filter");
    if (css.clipPath !== "none" || css.maskImage !== "none") miss("clip path");
    if (css.writingMode !== "horizontal-tb") miss("vertical text");
    if (css.direction === "rtl") miss("right-to-left");
    if (css.textTransform !== "none") miss("text transform");
    if (css.fontVariantCaps !== "normal") miss("small caps");
    if (parseFloat(css.webkitTextStrokeWidth) > 0) miss("text stroke");
    if (css.position === "fixed") miss("fixed position");
    if (css.transform !== "none" && !/^matrix\(1, 0, 0, 1, [-\d.e]+, [-\d.e]+\)$/.test(css.transform)) miss("transform");
    if (css.backgroundImage !== "none") miss("background image");
    if (css.outlineStyle !== "none" && parseFloat(css.outlineWidth) > 0) miss("outline");
    if (css.display === "list-item" && css.listStyleType !== "none") miss("list marker");
    if (el !== root && (css.overflowX !== "visible" || css.overflowY !== "visible") && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) miss("clipped content");
    for (const which of ["::before", "::after"]) {
      const pseudo = win.getComputedStyle(el, which), content = pseudo.content;
      if (!content || content === "none" || content === "normal" || pseudo.display === "none" || ISOLATE.test(content)) continue;
      if (content === '""' && el.classList.contains("pm-section-sheet")) {
        if (pseudo.backgroundColor !== "rgb(255, 255, 255)" && pseudo.backgroundColor !== NEUTRAL_PSEUDO) miss("page colour");
        continue;
      }
      if (content === '""' && which === "::after" && el.classList.contains("pm-tab") && pseudo.backgroundImage !== "none") {
        const stops = Array.from(pseudo.backgroundImage.matchAll(/(rgba?\([^)]*\)) ([\d.]+)px(?: ([\d.]+)px)?/g)).flatMap(m => [{ color: parseColor(m[1]), at: +m[2] }, ...(m[3] ? [{ color: parseColor(m[1]), at: +m[3] }] : [])]);
        const on = stops.find(s => s.color && s.color.a === 0)?.at, period = stops.at(-1)?.at, color = stops[0]?.color;
        if (!/^repeating-linear-gradient\(to right,/.test(pseudo.backgroundImage) && !/^repeating-linear-gradient\(90deg,/.test(pseudo.backgroundImage) || !color || !on || !period) { miss("tab leader"); continue; }
        if (css.visibility === "hidden") continue;
        const tab = el.getBoundingClientRect(), bottom = tab.bottom - parseFloat(pseudo.bottom), height = parseFloat(pseudo.height);
        for (let x = tab.left; x < tab.right - .01; x += period) addBox({ left: x, right: Math.min(x + on, tab.right), top: bottom - height, bottom }, color);
        continue;
      }
      if (content === '""' && pseudo.backgroundImage === "none" && pseudo.backgroundColor === NEUTRAL_PSEUDO && !["Top", "Right", "Bottom", "Left"].some(side => parseFloat(pseudo.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0)) continue;
      miss(`${which} content`);
    }
    if (css.visibility === "hidden") continue;
    const inline = css.display === "inline";
    const positioned = css.position !== "static" && css.zIndex !== "auto";
    // Background
    const background = parseColor(css.backgroundColor);
    if (!background) miss("colour");
    else if (background.a > 0 && el !== root) {
      if (positioned) miss("layered box");
      if (css.backgroundClip !== "border-box") miss("background clip");
      if (parseFloat(css.borderTopLeftRadius) || parseFloat(css.borderTopRightRadius) || parseFloat(css.borderBottomLeftRadius) || parseFloat(css.borderBottomRightRadius)) miss("rounded box");
      for (const r of inline ? Array.from(el.getClientRects()) : [el.getBoundingClientRect()]) addBox(r, background);
    }
    // Borders: solid sides; a collapsed table's borders are centred on the cell edges.
    const sides = (["top", "right", "bottom", "left"] as const).map(side => ({ side, width: borderWidth(el, css, side), style: css.getPropertyValue(`border-${side}-style`), color: parseColor(css.getPropertyValue(`border-${side}-color`)) })).filter(s => s.width > 0 && s.style !== "none" && s.style !== "hidden");
    if (sides.length) {
      if (inline) miss("inline border");
      if (positioned) miss("layered box");
      if (parseFloat(css.borderTopLeftRadius) || parseFloat(css.borderTopRightRadius) || parseFloat(css.borderBottomLeftRadius) || parseFloat(css.borderBottomRightRadius)) miss("rounded box");
      const r = el.getBoundingClientRect(), collapsed = /^t[dh]$/.test(tag) && el.closest("table") && win.getComputedStyle(el.closest("table")!).borderCollapse === "collapse";
      for (const { side, width, style, color } of sides) {
        if (style !== "solid") miss(`${style} border`);
        if (!color) { miss("colour"); continue; }
        const inset = collapsed ? -width / 2 : 0;
        const edge = (rect: Rect, c: Color) => {
          if (collapsed) { const key = `${rect.left.toFixed(2)} ${rect.top.toFixed(2)} ${rect.right.toFixed(2)} ${rect.bottom.toFixed(2)} ${c.r} ${c.g} ${c.b} ${c.a}`; if (sharedEdges.has(key)) return; sharedEdges.add(key); }
          addBox(rect, c);
        };
        if (side === "top") edge({ left: r.left + inset, right: r.right - inset, top: r.top + inset, bottom: r.top + inset + width }, color);
        if (side === "bottom") edge({ left: r.left + inset, right: r.right - inset, top: r.bottom - inset - width, bottom: r.bottom - inset }, color);
        if (side === "left") edge({ left: r.left + inset, right: r.left + inset + width, top: r.top + inset, bottom: r.bottom - inset }, color);
        if (side === "right") edge({ left: r.right - inset - width, right: r.right - inset, top: r.top + inset, bottom: r.bottom - inset }, color);
      }
    }
    // Images: PNG/JPEG data embedded as they are; anything else (SVG, rotated JPEG) through a canvas.
    if (tag === "img") {
      const img = el as HTMLImageElement, src = img.currentSrc || img.src;
      if (css.objectFit !== "fill") miss("image fit");
      if (positioned) miss("layered image");
      if (img.complete && img.naturalWidth > 0) {
        let image = images.get(src);
        if (!image) {
          image = (async () => {
            const bytes = src.startsWith("data:") ? dataBytes(src) : undefined;
            try {
              if (bytes && /^data:image\/png[;,]/i.test(src)) return await pdf.embedPng(bytes);
              if (bytes && /^data:image\/jpe?g[;,]/i.test(src) && jpegOrientation(bytes) === 1) return await pdf.embedJpg(bytes);
            } catch { /* drawn through a canvas below */ }
            const canvas = doc.createElement("canvas"), scale = Math.min(1, 4000 / Math.max(img.naturalWidth, img.naturalHeight));
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const context = canvas.getContext("2d");
            if (!context) return undefined;
            context.drawImage(img, 0, 0, canvas.width, canvas.height);
            try { return await pdf.embedPng(canvas.toDataURL("image/png")); } catch { return undefined; } finally { canvas.width = 0; canvas.height = 0; }
          })();
          images.set(src, image);
        }
        const embedded = await image;
        if (!embedded) miss("unreadable image");
        else {
          const r = el.getBoundingClientRect(), px = (prop: string) => parseFloat(css.getPropertyValue(prop)) || 0;
          const rect = { left: r.left + px("border-left-width") + px("padding-left"), right: r.right - px("border-right-width") - px("padding-right"), top: r.top + px("border-top-width") + px("padding-top"), bottom: r.bottom - px("border-bottom-width") - px("padding-bottom") };
          for (const b of place(rect)) paint[b.pageIndex].images.push({ rect, image: embedded });
        }
      }
    }
    await breathe();
  }
  if (misses.size) return { misses: [...misses] };

  // Text: one PDF text run per line of a text node; each grapheme at its own browser position.
  const measure = doc.createElement("canvas").getContext("2d"), descents = new Map<string, number>();
  const descentOf = (css: CSSStyleDeclaration, sample: string, size: number) => {
    const key = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    let descent = descents.get(key);
    if (descent === undefined) {
      descent = size * .2;
      if (measure) { measure.font = key; const m = measure.measureText(sample).fontBoundingBoxDescent; if (Number.isFinite(m) && m >= 0) descent = m * .75; }
      descents.set(key, descent);
    }
    return descent;
  };
  // Colour emoji: drawn by the browser's own text engine on a canvas, in the text's font and colour,
  // at 4× over the measured ink (an emoji reaches past its range box), once per emoji and look.
  const emojiImages = new Map<string, Promise<{ image: PDFImage; ink: { left: number; right: number; ascent: number; descent: number } } | undefined>>();
  const emojiImage = async (css: CSSStyleDeclaration, text: string) => {
    const font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`, key = `${font}|${css.color}|${text}`;
    let made = emojiImages.get(key);
    if (!made) {
      made = (async () => {
        const canvas = doc.createElement("canvas"), ctx = canvas.getContext("2d");
        if (!ctx) return undefined;
        ctx.font = font;
        const m = ctx.measureText(text), scale = 4;
        const ink = { left: Math.ceil(m.actualBoundingBoxLeft) + 1, right: Math.ceil(m.actualBoundingBoxRight) + 1, ascent: Math.ceil(m.actualBoundingBoxAscent) + 1, descent: Math.ceil(m.actualBoundingBoxDescent) + 1 };
        canvas.width = Math.max(1, (ink.left + ink.right) * scale); canvas.height = Math.max(1, (ink.ascent + ink.descent) * scale);
        ctx.scale(scale, scale); ctx.font = font; ctx.fillStyle = css.color; ctx.textBaseline = "alphabetic";
        ctx.fillText(text, ink.left, ink.ascent);
        try { return { image: await pdf.embedPng(canvas.toDataURL("image/png")), ink }; } catch { return undefined; } finally { canvas.width = 0; canvas.height = 0; }
      })();
      emojiImages.set(key, made);
    }
    const drawn = await made;
    if (!drawn) miss("emoji");
    return drawn;
  };
  // How far a sign's or an emoji's box reaches below the baseline, measured off the page: the text
  // and an empty inline-block (whose bottom is the baseline) in the same font.
  const belows = new Map<string, number>();
  const belowOf = (css: CSSStyleDeclaration, text: string) => {
    const key = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}|${text}`;
    let below = belows.get(key);
    if (below === undefined) {
      const host = doc.createElement("div"), span = doc.createElement("span"), mark = doc.createElement("span");
      host.style.cssText = "position:absolute;left:-100000px;top:0;white-space:pre;line-height:normal";
      span.style.cssText = `font-style:${css.fontStyle};font-weight:${css.fontWeight};font-size:${css.fontSize};font-family:${css.fontFamily};font-kerning:${css.fontKerning}`;
      mark.style.cssText = "display:inline-block;width:0;height:0";
      span.append(text, mark); host.append(span); doc.body.append(host);
      const measured = doc.createRange(); measured.selectNodeContents(span.firstChild!);
      below = measured.getBoundingClientRect().bottom - mark.getBoundingClientRect().bottom;
      host.remove(); belows.set(key, below);
    }
    return below;
  };
  const decorations = new Map<Element, Deco[]>();
  const decosOf = (el: Element): Deco[] => {
    let list = decorations.get(el);
    if (list) return list;
    const css = styles.get(el)!, own: Deco[] = [];
    if (css.textDecorationLine !== "none") {
      if (css.textDecorationStyle !== "solid") miss(`${css.textDecorationStyle} decoration`);
      if (css.textUnderlinePosition !== "auto") miss("underline position");
      const color = parseColor(css.textDecorationColor);
      if (!color) miss("colour");
      for (const line of css.textDecorationLine.split(" ")) if (color && (line === "underline" || line === "line-through" || line === "overline")) own.push({ line, color, thickness: /px$/.test(css.textDecorationThickness) ? parseFloat(css.textDecorationThickness) : undefined, offset: /px$/.test(css.textUnderlineOffset) ? parseFloat(css.textUnderlineOffset) : undefined });
    }
    // Decorations reach inline content, not into atomic inlines, floats or out-of-flow boxes.
    const stops = el === root || !el.parentElement || !styles.has(el.parentElement) || /^inline-|^table-cell$/.test(css.display) || css.float !== "none" || css.position === "absolute";
    list = stops ? own : [...decosOf(el.parentElement!), ...own];
    decorations.set(el, list);
    return list;
  };
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" }), range = doc.createRange();
  // Text in reading order; a list item's marker (appended last, placed absolutely) goes before the
  // item's own text, so the page's text reads "1. one", as the browser's print does.
  const texts: Text[] = [], emitted = new Set<Text>(), walk = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode as Text;
    if (node.parentElement?.classList.contains("edtr-pdf-marker")) { if (!emitted.has(node)) { emitted.add(node); texts.push(node); } continue; }
    const first: Text[] = [];
    for (let li = node.parentElement?.closest(".edtr-pdf-marker-host"); li; li = li.parentElement?.closest(".edtr-pdf-marker-host")) {
      const marker = li.querySelector(":scope > .edtr-pdf-marker")?.firstChild as Text | null | undefined;
      if (marker?.nodeType === Node.TEXT_NODE && !emitted.has(marker)) first.unshift(marker);
    }
    for (const marker of first) { emitted.add(marker); texts.push(marker); }
    texts.push(node);
  }
  const fontWords = new Map<PDFFont, { bad: number; family: string }>();
  const charsets = new Map<PDFFont, Set<number>>();
  const charsetOf = (font: PDFFont) => { let set = charsets.get(font); if (!set) { set = new Set(font.getCharacterSet()); charsets.set(font, set); } return set; };
  for (const node of texts) {
    const value = node.textContent || "", parent = node.parentElement;
    if (!parent || !styles.has(parent) || !value || parent.closest("style,script")) continue;
    const css = styles.get(parent)!, size = parseFloat(css.fontSize) * .75;
    if (css.visibility === "hidden" || !size) continue;
    const color = parseColor(css.color);
    if (!color) { miss("colour"); continue; }
    if (color.a === 0) continue;
    if (color.a < 1) miss("translucent text");
    if (RTL.test(value)) { miss("right-to-left"); continue; }
    const font = await fontFor(fontFile(css, value)), charset = charsetOf(font);
    const words = fontWords.get(font) ?? { bad: 0, family: css.fontFamily.split(",")[0].replace(/["']/g, "").trim() };
    fontWords.set(font, words);
    const descent = descentOf(css, value, size), decos = decosOf(parent), ligatures = css.fontVariantLigatures !== "none" && (css.letterSpacing === "normal" || !parseFloat(css.letterSpacing));
    const fk = (font as unknown as { embedder: { font: { layout(text: string, features?: Record<string, boolean>): { advanceWidth: number }; unitsPerEm: number } } }).embedder.font;
    const letterSpacing = css.letterSpacing === "normal" ? 0 : parseFloat(css.letterSpacing) || 0;
    const checkWord = (word: Glyph[]) => {
      const text = word.map(g => g.text).join("");
      if ([...text].length < 2) return;
      const run = css.fontKerning === "none" ? fk.layout(text, { kern: false }) : fk.layout(text);
      const embedded = run.advanceWidth / fk.unitsPerEm * size + letterSpacing * .75 * word.length, browser = (word.at(-1)!.r.right - word[0].r.left) * .75;
      if (Math.abs(embedded - browser) > .5 && Math.abs(embedded - browser) / Math.max(browser, 1) > .02) words.bad++;
    };
    const bold = Number(css.fontWeight) >= 600 || css.fontWeight === "bold";
    let glyphs: Glyph[] = [], word: Glyph[] = [];
    const flush = () => {
      if (word.length) { checkWord(word); word = []; }
      if (!glyphs.length) return;
      const first = glyphs[0].r, lineRect = { left: first.left, right: glyphs.at(-1)!.r.right, top: first.top, bottom: first.bottom };
      for (const b of place(lineRect)) paint[b.pageIndex].lines.push({ font, size, color, glyphs, descent, decos, ligatures });
      glyphs = [];
    };
    for (const part of segmenter.segment(value)) {
      range.setStart(node, part.index); range.setEnd(node, part.index + part.segment.length);
      if (CONTROLS_ONLY.test(part.segment)) continue;
      // A joined emoji carries zero-width joiners: it is an emoji, not white space.
      const emoji = EMOJI_BASE.test(part.segment) && EMOJI_STYLE.test(part.segment);
      const r = range.getBoundingClientRect(), blank = !emoji && INVISIBLE.test(part.segment);
      // Not in the line's font: a colour emoji becomes a picture, a lone sign (₺, ✓) comes from the
      // symbol font; anything else (letters of another script) is a miss.
      let foreign: Pick<Glyph, "symbol" | "emoji"> | undefined;
      if (emoji) {
        if (r.width > 0 || r.height > 0) foreign = { emoji: await emojiImage(css, part.segment) };
      } else if (!blank && [...part.segment].some(ch => !charset.has(ch.codePointAt(0)!) && !INVISIBLE.test(ch) && !VARIATION.test(ch))) {
        const sign = part.segment.replace(VARIATIONS, "");
        const symbolFont = SYMBOL.test(sign) ? await fontFor(SYMBOL_FONT(bold)) : undefined;
        if (symbolFont && charsetOf(symbolFont).has(sign.codePointAt(0)!)) {
          const advance = symbolFont.widthOfTextAtSize(sign, size), room = r.width * .75;
          foreign = { symbol: { font: symbolFont, scale: advance > room + .5 && advance > 0 ? room / advance : 1 } };
        } else miss(`missing glyph (${css.fontFamily.split(",")[0].replace(/["']/g, "").trim()})`);
      }
      if (r.width <= 0 && r.height <= 0) { flush(); continue; }
      if (glyphs.length && Math.abs(r.top - glyphs[0].r.top) > 2) flush();
      if (foreign) {
        // A word's width is checked around it: "120" in "120₺" still is.
        if (word.length) { checkWord(word); word = []; }
        glyphs.push({ text: foreign.symbol ? part.segment.replace(VARIATIONS, "") : part.segment, r, below: belowOf(css, part.segment), ...foreign });
        continue;
      }
      if (blank) { if (word.length) { checkWord(word); word = []; } } else word.push({ text: part.segment, r });
      // A space that takes room (also one alone between two inline runs) is drawn, so the page's
      // text keeps its word breaks; collapsed white space has no box and was skipped above.
      glyphs.push({ text: blank ? " " : part.segment, r });
    }
    flush();
    await breathe();
  }
  for (const { bad, family } of fontWords.values()) if (bad) miss(`font differs (${family})`);
  if (misses.size) return { misses: [...misses] };

  // Paint, page by page: boxes in document order, images, text, then its decorations.
  pdf.setTitle(opts.title); pdf.setCreator("EDTRDocs");
  const fill = (c: Color) => PDFOperator.of(PDFOperatorNames.NonStrokingColorRgb, [PDFNumber.of(c.r), PDFNumber.of(c.g), PDFNumber.of(c.b)]);
  const ligatureCache = new Map<PDFFont, Map<string, number[] | null>>();
  const glyphCache = new Map<PDFFont, Map<string, { hex: ReturnType<PDFFont["encodeText"]>; advance: number }>>();
  for (const [index, page] of pages.entries()) {
    const out: PDFPage = pdf.addPage([page.width, page.height]), b = boxes[index], h = page.height;
    const X = (x: number) => (x - b.left) * .75, Y = (y: number) => h - (y - b.top) * .75;
    const { boxes: shapes, images: pictures, lines } = paint[index];
    for (const { rect, color } of shapes) out.drawRectangle({ x: X(rect.left), y: Y(rect.bottom), width: (rect.right - rect.left) * .75, height: (rect.bottom - rect.top) * .75, color: rgb(color.r, color.g, color.b), opacity: color.a < 1 ? color.a : undefined });
    for (const { rect, image } of pictures) out.drawImage(image, { x: X(rect.left), y: Y(rect.bottom), width: (rect.right - rect.left) * .75, height: (rect.bottom - rect.top) * .75 });
    const fontKeys = new Map<PDFFont, PDFName>();
    for (const line of lines) {
      const { font, size, color, glyphs, descent } = line;
      // Each grapheme at its browser position; graphemes the font joins into one glyph (Carlito's
      // "ti") are drawn together, as the browser draws them, from the first one's position.
      const fk = (font as unknown as { embedder: { font: { layout(text: string): { glyphs: { codePoints: number[] }[] } } } }).embedder.font;
      let ligatureWords = ligatureCache.get(font);
      if (!ligatureWords) { ligatureWords = new Map(); ligatureCache.set(font, ligatureWords); }
      const units: Glyph[] = [];
      for (let i = 0; i < glyphs.length;) {
        // A word runs to a space or to a sign drawn from another font or as a picture.
        if (glyphs[i].symbol || glyphs[i].emoji) { units.push(glyphs[i++]); continue; }
        let j = i;
        while (j < glyphs.length && glyphs[j].text !== " " && !glyphs[j].symbol && !glyphs[j].emoji) j++;
        const word = glyphs.slice(i, j), key = word.map(g => g.text).join("");
        let groups = j - i > 1 && line.ligatures ? ligatureWords.get(key) : null;
        if (groups === undefined) { groups = ligatureGroups(word.map(g => g.text), fk.layout(key).glyphs); ligatureWords.set(key, groups); }
        if (!groups) units.push(...word);
        else for (let k = 0, at = 0; k < groups.length; at += groups[k++]) units.push({ text: word.slice(at, at + groups[k]).map(g => g.text).join(""), r: word[at].r });
        if (j < glyphs.length && glyphs[j].text === " ") { units.push(glyphs[j]); i = j + 1; } else i = j;
      }
      // Runs of one font: the line's, or the symbol font's (each sign alone, squeezed when wider
      // than the browser's box); emoji are pictures over their ink.
      // The baseline from a glyph of the line's own font: an emoji's or a sign's box comes from
      // another font, taller or lower.
      const ref = glyphs.find(g => !g.emoji && !g.symbol), baseline = ref ? Y(ref.r.bottom) + descent : Y(glyphs[0].r.bottom - (glyphs[0].below ?? 0));
      const textRun = (run: Glyph[], runFont: PDFFont, scale: number) => {
        let runKey = fontKeys.get(runFont);
        if (!runKey) { runKey = out.node.newFontDictionary(runFont.name, runFont.ref); fontKeys.set(runFont, runKey); }
        let runCache = glyphCache.get(runFont);
        if (!runCache) { runCache = new Map(); glyphCache.set(runFont, runCache); }
        const items = pdf.context.obj([]);
        run.forEach((unit, i) => {
          let encoded = runCache!.get(unit.text);
          if (!encoded) { encoded = { hex: runFont.encodeText(unit.text), advance: runFont.widthOfTextAtSize(unit.text, 1000) }; runCache!.set(unit.text, encoded); }
          items.push(encoded.hex);
          const next = run[i + 1];
          if (next) items.push(PDFNumber.of(encoded.advance - (next.r.left - unit.r.left) * .75 * 1000 / size));
        });
        out.pushOperators(pushGraphicsState(), fill(color), beginText(), setFontAndSize(runKey, size), ...(scale !== 1 ? [PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(scale * 100)])] : []), setTextMatrix(1, 0, 0, 1, X(run[0].r.left), baseline), PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [items]), endText(), popGraphicsState());
      };
      for (let i = 0; i < units.length;) {
        const unit = units[i];
        if (unit.emoji) {
          const { image, ink } = unit.emoji, x = X(unit.r.left) - ink.left * .75;
          out.drawImage(image, { x, y: baseline - ink.descent * .75, width: (ink.left + ink.right) * .75, height: (ink.ascent + ink.descent) * .75 });
          i++; continue;
        }
        if (unit.symbol) { textRun([unit], unit.symbol.font, unit.symbol.scale); i++; continue; }
        let j = i;
        while (j < units.length && !units[j].symbol && !units[j].emoji) j++;
        textRun(units.slice(i, j), font, 1);
        i = j;
      }
    }
    for (const { font, size, glyphs, descent, decos } of lines) {
      if (!decos.length) continue;
      // Chrome's geometry (Blink, measured): thickness max(1, font size / 10) snapped down to whole
      // CSS px; an underline starts max(1, ceil(thickness / 2)) px below the baseline; a line-through
      // is centred a third of the ascent above it; an overline sits on the ascent.
      const fk = (font as unknown as { embedder: { font: { unitsPerEm: number; ascent: number } } }).embedder.font;
      const px = size / .75, ascent = fk.ascent / fk.unitsPerEm * px, ref = glyphs.find(g => !g.emoji && !g.symbol), baseline = ref ? ref.r.bottom - descent / .75 : glyphs[0].r.bottom - (glyphs[0].below ?? 0);
      let last = glyphs.length - 1;
      while (last > 0 && INVISIBLE.test(glyphs[last].text)) last--;
      const x1 = X(glyphs[0].r.left), x2 = X(glyphs[last].r.right);
      for (const deco of decos) {
        const auto = Math.max(1, px / 10), thick = deco.thickness ?? Math.max(1, Math.floor(auto));
        const top = deco.line === "underline" ? baseline + Math.max(1, Math.ceil(auto / 2)) + (deco.offset ?? 0)
          : deco.line === "line-through" ? baseline - ascent / 3 - thick / 2
          : baseline - ascent;
        const thickness = thick * .75, center = Y(top) - thickness / 2;
        out.drawRectangle({ x: x1, y: center - thickness / 2, width: x2 - x1, height: thickness, color: rgb(deco.color.r, deco.color.g, deco.color.b), opacity: deco.color.a < 1 ? deco.color.a : undefined });
      }
    }
    await breathe();
  }
  return { pdf, region: { root, boxes }, fonts: await Promise.all(fonts.values()) };
}
