import { Fragment, Slice, type Node as PMNode } from "prosemirror-model";

/** An address the browser would fetch from another site (http, https, protocol-relative);
 *  data: and blob: images are the document's own. */
export function isRemoteImageSource(src: unknown): boolean {
  return typeof src === "string" && /^\s*(https?:)?\/\//i.test(src);
}

function strip(fragment: Fragment): { fragment: Fragment; changed: boolean } {
  let changed = false;
  const out: PMNode[] = [];
  fragment.forEach((node) => {
    if (node.type.name === "image" && isRemoteImageSource(node.attrs.src)) { changed = true; return; }
    if (node.content.size) {
      const inner = strip(node.content);
      if (inner.changed) { changed = true; out.push(node.copy(inner.fragment)); return; }
    }
    out.push(node);
  });
  return { fragment: changed ? Fragment.fromArray(out) : fragment, changed };
}

/** A pasted or dropped slice without images that load from another site (EditorEmbed.features.
 *  remoteImages off): nothing in the editor, its exports or its saved document fetches them. */
export function dropRemoteImagesFromSlice(slice: Slice): Slice {
  const { fragment, changed } = strip(slice.content);
  return changed ? new Slice(fragment, slice.openStart, slice.openEnd) : slice;
}
