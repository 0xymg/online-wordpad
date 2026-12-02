import type { Node as PMNode } from "prosemirror-model";
import { TextSelection, type EditorState, type Transaction } from "prosemirror-state";

/** For a top/bottom picture at the end of a block, prefer the next writing line. */
export function imageCaretAfter(doc: PMNode, pos: number, image: PMNode): TextSelection | null {
  const $after = doc.resolve(pos);
  if (!$after.parent.inlineContent) return null;
  if (image.attrs.wrap === "topBottom" && image.attrs.position !== "page"
    && $after.depth && $after.parentOffset === $after.parent.content.size) {
    const boundary = $after.after();
    const next = doc.resolve(boundary).nodeAfter;
    if (next?.type.name === "paragraph") return TextSelection.create(doc, boundary + 1);
  }
  return TextSelection.create(doc, pos);
}

export function insertImagesAtSelection(state: EditorState, images: readonly PMNode[]): Transaction {
  const tr = state.tr;
  for (const image of images) {
    const { from, to } = tr.selection;
    const step = tr.steps.length;
    tr.replaceSelectionWith(image, false);
    if (tr.steps.length === step) continue;
    const mapping = tr.mapping.slice(step);
    let end: number | undefined;
    tr.doc.nodesBetween(mapping.map(from, -1), mapping.map(to, 1), (node, pos) => {
      if (node === image) { end = pos + node.nodeSize; return false; }
    });
    if (end === undefined) continue;
    const $after = tr.doc.resolve(end);
    if (image.attrs.wrap === "topBottom" && image.attrs.position !== "page" && $after.depth
      && $after.parentOffset === $after.parent.content.size) {
      const paragraph = state.schema.nodes.paragraph;
      const boundary = $after.after(), $boundary = tr.doc.resolve(boundary);
      const index = $boundary.index();
      // Reuse a following paragraph but never split or move an existing one.
      if (paragraph && $boundary.nodeAfter?.type !== paragraph
        && $boundary.parent.canReplaceWith(index, index, paragraph)) tr.insert(boundary, paragraph.create());
    }
    const caret = imageCaretAfter(tr.doc, end, image);
    if (caret) tr.setSelection(caret);
  }
  return tr.scrollIntoView();
}
