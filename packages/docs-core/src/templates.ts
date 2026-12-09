// A second, light entry of @edtr/docs-core (dist/templates.js, dist/templates.css): the built-in
// document templates, for a host's own "start a new document" gallery. No editor code comes with it:
// the build checks that this entry loads nothing but lib/templates*.ts.
//
// The html is written for the editor's schema (lib/templates.ts); a host stores it as the new
// document's body and the editor reads it as it reads any document. templates.css draws a thumbnail:
// render the html inside an element with class "template-preview", TEMPLATE_PAGE wide and high, and
// scale it down (WelcomeScreen.tsx TemplateThumb does exactly that).
export { getTemplates, TEMPLATES, type DocTemplate } from "../../../lib/templates";

/** The page the thumbnails are drawn on before scaling: A4 at 96 dpi, in CSS pixels. */
export const TEMPLATE_PAGE = { width: 794, height: 1123 } as const;
