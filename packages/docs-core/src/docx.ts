// A third entry of @edtr/docs-core (dist/docx.js): a document's html to .docx and back, for a host that
// stores documents as .docx. It needs a page (DOM, and docs-core.css for documents with notes, references
// or columns, whose export measures the layout). Both reject when a document cannot be converted: the host
// keeps what it has and says so.
import { mySchema } from "../../../app/components/editor-schema";
import { docToDocxBlob } from "../../../lib/doc-export";
import { fileToHtml } from "../../../lib/doc-import";
import { parseDocumentHtml } from "../../../lib/document-model";

export async function htmlToDocx(html: string, title: string): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await docToDocxBlob(parseDocumentHtml(html, mySchema), title);
  return new Uint8Array(await blob.arrayBuffer());
}

export async function docxToHtml(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return (await fileToHtml(new File([bytes], "document.docx"))).html;
}
