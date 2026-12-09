// A read-only rendering of a document's html for a host's preview (a version history, a list):
// the html is parsed into the editor's schema and serialised back as DOM, so only what the schema
// knows (its nodes, marks and their attributes) reaches the page. No string becomes innerHTML,
// no script or event handler attribute survives. Pages, notes and running heads are not laid out:
// it is the text and its formatting, for reading, not the paged view.
import { DOMSerializer } from "prosemirror-model";
import { mySchema } from "../app/components/editor-schema";
import { parseDocumentHtml } from "./document-model";

export function renderDocumentPreview(html: string, target: Document = document): DocumentFragment {
  const doc = parseDocumentHtml(html, mySchema);
  const out = target.createDocumentFragment();
  out.appendChild(DOMSerializer.fromSchema(mySchema).serializeFragment(doc.content, { document: target }));
  return out;
}
