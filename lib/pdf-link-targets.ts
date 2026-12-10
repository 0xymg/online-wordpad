/** Resolve navigation against the final printed artwork, after editor chrome is
 * removed. Live caret boxes may differ (notably at zero-size bookmark atoms). */
export type PdfLinkTarget = { pageIndex: number; x: number; y: number };

/** Where printed pages lie in a laid-out root, in viewport px: one box per sheet for the page
 *  images (a sheet holds one page), or every page's band of the vector PDF's single copy. */
export type PageBox = { pageIndex: number; left: number; top: number; right: number; bottom: number };
export type PrintRegion = { root: HTMLElement; boxes: PageBox[] };
export const sheetRegion = (sheet: HTMLElement, pageIndex: number): PrintRegion => {
  const { left, top, right, bottom } = sheet.getBoundingClientRect();
  return { root: sheet, boxes: [{ pageIndex, left, top, right, bottom }] };
};

export function printedLinkTargets(sheets: Array<HTMLElement | PrintRegion>, expected: ReadonlySet<string>): Map<string, PdfLinkTarget> {
  const result = new Map<string, PdfLinkTarget>();
  sheets.map((sheet, index) => 'boxes' in sheet ? sheet : sheetRegion(sheet, index)).forEach(({ root: sheet, boxes }) => {
    const owner = sheet.ownerDocument;
    const visibleIn = (rect: DOMRect) => rect.height > .1 ? boxes.find(box => rect.bottom > box.top + .1 && rect.top < box.bottom - .1 && rect.right >= box.left && rect.left < box.right) : undefined;
    const point = (element: HTMLElement) => {
      const bookmark = element.hasAttribute('data-edtr-bookmark');
      const root = bookmark ? element.closest('p,h1,h2,h3,h4,h5,h6,li,td,th') || element.parentElement! : element;
      const walker = owner.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode as Text;
        if (!text.textContent?.trim() || text.parentElement?.closest('.pm-endnote-separator,style,script')) continue;
        if (bookmark && !(element.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        const style = owner.defaultView!.getComputedStyle(text.parentElement!);
        if (style.display === 'none' || style.visibility === 'hidden' || Number.parseFloat(style.fontSize) === 0) continue;
        const range = owner.createRange(); range.selectNodeContents(text);
        for (const rect of range.getClientRects()) { const box = visibleIn(rect); if (box) return { rect, box }; }
      }
      // Empty bookmarks/targets retain their measured boundary, without using
      // an unrelated following paragraph or an off-page clone.
      for (const rect of element.getClientRects()) {
        const box = boxes.find(box => rect.top >= box.top && rect.top < box.bottom && rect.left >= box.left && rect.left < box.right);
        if (box) return { rect, box };
      }
    };
    const register = (key: string, element: HTMLElement) => {
      if (!expected.has(key) || result.has(key)) return;
      const found = point(element); if (!found) return;
      const { rect, box } = found;
      result.set(key, { pageIndex: box.pageIndex, x: Math.max(0, rect.left - box.left), y: Math.max(0, rect.top - box.top) });
    };
    for (const element of sheet.querySelectorAll<HTMLElement>('[data-edtr-target-id]')) register(element.dataset.edtrTargetId || '', element);
    for (const element of sheet.querySelectorAll<HTMLElement>('[data-edtr-note-reference]')) register(`note-owner:${element.dataset.noteId}`, element);
    for (const element of sheet.querySelectorAll<HTMLElement>('[data-note-owner-id][data-note-block="0"]')) register(`note-body:${element.dataset.noteOwnerId}`, element);
    for (const element of sheet.querySelectorAll<HTMLElement>('.pm-footnote-line[id^="edtr-note-"]')) register(`note-body:${element.dataset.noteId}`, element);
  });
  return result;
}
