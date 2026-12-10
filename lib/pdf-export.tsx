/** Public PDF API. Every export uses the editor's browser page renderer. */
import type { Node as PMNode } from "prosemirror-model";
export type PdfExportOptions = {
 title:string;
 orientation:"portrait"|"landscape";
 marginCm:number;
 headerFooter:boolean;
 pageNumbers?:"off"|"bottom"|"top";
 pageNumberFormat?:"plain"|"of";
 /** URL of an embedded PDF font file; default `${location.origin}/pdf-fonts/${file}`. */
 pdfFontUrl?:(file:string)=>string;
 /** No `<base href>` at the page's origin in the snapshot frame; relative URLs are made absolute
  *  against the document instead (an editor embedded in another product's page). */
 absoluteUrls?:boolean;
 /** "vector": real text, boxes and images (lib/pdf-vector.ts); a document it cannot draw as the
  *  browser does is made as page images instead. Default "raster": every page an image plus an
  *  invisible text layer. */
 renderer?:"raster"|"vector";
 /** With renderer "vector", what happens to a document it cannot draw as the browser does:
  *  "raster" (default) makes it as page images; "print" makes no file and rejects with an error
  *  whose `code` is "pdf-print-only" and whose `misses` say why, so the caller can offer Print. */
 fallback?:"raster"|"print";
 /** Which renderer made the file; for "raster" after asking for "vector", what it could not draw. */
 onRenderer?:(renderer:"raster"|"vector",misses:string[])=>void;
};
export async function docToPdfBlob(doc:PMNode,opts:PdfExportOptions):Promise<Blob>{
 const {docToScreenPdfBlob}=await import('./pdf-snapshot');
 return docToScreenPdfBlob(doc,opts);
}
