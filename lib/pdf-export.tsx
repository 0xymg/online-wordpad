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
};
export async function docToPdfBlob(doc:PMNode,opts:PdfExportOptions):Promise<Blob>{
 const {docToScreenPdfBlob}=await import('./pdf-snapshot');
 return docToScreenPdfBlob(doc,opts);
}
