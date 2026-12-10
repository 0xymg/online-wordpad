/** Print the measured editor sheets, including rich running content. */
import type { EditorView } from "prosemirror-view";
import { flushNoteSeparatorAlignment } from "./note-separator";
import { paginationKey, flushDocumentLayout } from "@/app/components/paginationPlugin";

type Credit = { title: string; date: string };

/** The settled editor pages as one cleaned clone (`template`) plus their geometry. */
async function printTemplate(view: EditorView) {
  const { readRunningSource } = await import("./header-footer-source");
  await document.fonts.ready;
  const original = view.dom.parentElement;
  if (!original) throw new Error("Document view is detached");
  await Promise.all(Array.from(original.querySelectorAll("img")).map(img => img.decode().catch(() => {})));
  const { flushDocumentOutputLayout } = await import('./document-output-layout');
  await flushDocumentOutputLayout(view);
  const doc = view.state.doc;
  await readRunningSource(doc);
  await flushDocumentLayout(view);
  const source = view.dom.parentElement;
  if (view.isDestroyed || view.state.doc !== doc || !source) throw new Error("Document changed while preparing print");
  await flushDocumentOutputLayout(view);
  const pages = paginationKey.getState(view.state)?.pages;
  if (!pages?.length || view.state.doc !== doc) throw new Error("Page layout is not ready");
  const maximumWidth = Math.max(...pages.map(page => page.geometry.width)) / 15;
  const rootStyle = getComputedStyle(source);
  flushNoteSeparatorAlignment(view);
  const template = source.cloneNode(true) as HTMLElement;
  template.classList.remove("pm-measuring");
  for (const [name, value] of Object.entries({ width: `${maximumWidth}px`, margin: "0", zoom: "1", position: "absolute", minHeight: "0", paddingTop: rootStyle.paddingTop, paddingBottom: rootStyle.paddingBottom, paddingLeft: rootStyle.paddingLeft, paddingRight: rootStyle.paddingRight, background: "white", color: "black", boxShadow: "none" })) {
    template.style.setProperty(name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`), value, "important");
  }
  // These screen measurements must survive the legacy natural-flow print CSS.
  const originals = source.querySelectorAll<HTMLElement>(".pm-section-block,.pm-paginated-source-row");
  template.querySelectorAll<HTMLElement>(".pm-section-block,.pm-paginated-source-row").forEach((el, index) => {
    const css = getComputedStyle(originals[index]);
    for (const prop of el.classList.contains("pm-section-block") ? ["width", "left", "max-width"] : ["height"]) el.style.setProperty(prop, css.getPropertyValue(prop), "important");
  });
  template.querySelectorAll<HTMLElement>(".pm-page-number-edge").forEach((el, index) => {
    const edge = source.querySelectorAll<HTMLElement>(".pm-page-number-edge")[index];
    el.style.top = `${edge.offsetTop}px`; el.style.bottom = "auto";
  });
  // ProseMirror adds a source-less separator img beside trailing inline atoms.
  // It is editor chrome; rasterizers otherwise fetch the page URL as an image.
  template.querySelectorAll(".pm-table-drag-handle,.pm-image-handle,.column-resize-handle,.search-match-overlay,.ProseMirror-separator,.pm-image-selection-frame,.pm-textbox-ui,.pm-section-marker").forEach(el => el.remove());
  template.querySelectorAll("[contenteditable]").forEach(el => el.removeAttribute("contenteditable"));
  template.querySelectorAll(".selectedCell,.ProseMirror-selectednode,.ProseMirror-focused,.is-selected,.pm-column-table-selected").forEach(el => el.classList.remove("selectedCell", "ProseMirror-selectednode", "ProseMirror-focused", "is-selected", "pm-column-table-selected"));
  template.querySelectorAll("[data-column-cell-selected]").forEach(el => el.removeAttribute("data-column-cell-selected"));
  return { template, pages, maximumWidth };
}

/** The title/date and product credit bands of one printed sheet (absolutely placed in it). */
function creditBands(sheet: HTMLElement, g: { margins: { left: number; right: number } }, credit: Credit) {
  for (const kind of ["header", "footer"]) {
    const band = document.createElement("div");
    band.style.cssText = `position:absolute;left:${g.margins.left / 15}px;right:${g.margins.right / 15}px;${kind === "header" ? "top" : "bottom"}:4px;display:flex;justify-content:space-between;font:9px Calibri,Carlito,Arial,sans-serif;color:#777`;
    for (const text of kind === "header" ? [credit.title, credit.date] : ["EDTRDocs", "wordpad.info"]) { const span = document.createElement("span"); span.textContent = text; band.appendChild(span); }
    sheet.appendChild(band);
  }
}

export async function preparePrintLayout(view: EditorView, host: HTMLElement, credit?: Credit) {
  const { template, pages, maximumWidth } = await printTemplate(view);
  const output = document.createDocumentFragment(), style = document.createElement("style");
  style.textContent = pages.map(({ geometry: g }, index) => `@page edtr${index} { size:${g.width / 20}pt ${g.height / 20}pt; margin:0; }`).join("\n");
  output.appendChild(style);
  pages.forEach((page, index) => {
    const g = page.geometry, sheet = document.createElement("section");
    sheet.className = "edtr-print-sheet";
    sheet.dataset.pageWidth = String(g.width); sheet.dataset.pageHeight = String(g.height);
    // Leave a sub-point tolerance for the print engine's paper-size rounding.
    const height = g.height / 15 - 1;
    sheet.style.cssText = `page:edtr${index};position:relative;width:${g.width / 15}px;height:${height}px;overflow:hidden;break-after:${index === pages.length - 1 ? "auto" : "page"};background:white`;
    const clone = template.cloneNode(true) as HTMLElement;
    // Prevent Chromium from separately fragmenting the translated document.
    // Without layout containment later-page body text can disappear in print.
    clone.style.contain = "size layout";
    clone.style.setProperty("height", `${height}px`, "important");
    clone.style.setProperty("top", `${-page.top}px`, "important");
    clone.style.setProperty("left", `${-(maximumWidth - g.width / 15) / 2}px`, "important");
    sheet.appendChild(clone);
    if (credit) creditBands(sheet, g, credit);
    output.appendChild(sheet);
  });
  host.replaceChildren(output);
}

/** A printed page in the single copy `preparePrintCopy` lays out, in CSS px of that copy: its band
 *  starts at `top`; `shift` is how far the copy's x origin lies left of the page's (pages narrower
 *  than the widest are centred). `width`/`height` are the paper size in points. */
export type PrintCopyPage = { width: number; height: number; top: number; shift: number; boxHeight: number };

/** The vector PDF's layout: ONE copy of the document, laid out exactly as the first printed sheet
 *  (`preparePrintLayout` gives every sheet its own full copy, which costs a clone and a layout per
 *  page). Every sheet's copy is that copy shifted, so page k is the band [top, top + boxHeight) of
 *  it. Credit bands are placed in the copy at each page's position. */
export async function preparePrintCopy(view: EditorView, host: HTMLElement, credit?: Credit): Promise<PrintCopyPage[]> {
  const { template, pages, maximumWidth } = await printTemplate(view);
  const first = pages[0], g0 = first.geometry, sheet = document.createElement("section");
  sheet.className = "edtr-print-sheet";
  sheet.dataset.pageWidth = String(g0.width); sheet.dataset.pageHeight = String(g0.height);
  sheet.style.cssText = `position:relative;width:${g0.width / 15}px;height:${g0.height / 15 - 1}px;overflow:hidden;background:white`;
  template.style.contain = "size layout";
  template.style.setProperty("height", `${g0.height / 15 - 1}px`, "important");
  template.style.setProperty("top", `${-first.top}px`, "important");
  template.style.setProperty("left", `${-(maximumWidth - g0.width / 15) / 2}px`, "important");
  sheet.appendChild(template);
  const result = pages.map(({ geometry: g, top }) => ({ width: g.width / 20, height: g.height / 20, top, shift: (maximumWidth - g.width / 15) / 2, boxHeight: g.height / 15 - 1 }));
  if (credit) pages.forEach(({ geometry: g }, index) => {
    const page = result[index], frame = document.createElement("div");
    frame.className = "edtr-print-credit";
    frame.style.cssText = `position:absolute;left:${page.shift}px;top:${page.top}px;width:${g.width / 15}px;height:${page.boxHeight}px;pointer-events:none`;
    creditBands(frame, g, credit);
    template.appendChild(frame);
  });
  host.replaceChildren(sheet);
  return result;
}

