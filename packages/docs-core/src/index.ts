// The public entry of @edtr/docs-core. The files stay where wordpad.info keeps them (many checks
// compile them by path); this entry names what a product embedding the editor may use.
// scripts/editor-boundary.mjs starts from here, so the package and the boundary cannot drift.
//
// Named re-exports only, and nothing Editor.tsx does not already load statically: the other
// languages' dictionaries stay behind import() in lib/i18n. package.json marks this entry free of
// side effects, so a bundler can skip it and take e.g. useT without the editor.

// The editor. `EditorShell` is the same component under the name a host may prefer.
export { default as Editor, default as EditorShell } from "../../../app/components/Editor";

// The seam to the product: storage, session, product UI, assets and embed mode.
export type {
  EditorHost,
  EditorLocaleSource,
  EditorDocumentItem,
  EditorDocumentRow,
  EditorDocumentBootstrap,
  EditorVersionRow,
  EditorGuestVersion,
  EditorGuestLibrary,
  EditorUser,
  EditorSessionSnapshot,
  EditorEmbed,
  EditorTheme,
} from "../../../app/components/editor-host";

// A read-only rendering of a document's html through the editor's schema (a host's preview).
export { renderDocumentPreview } from "../../../lib/document-preview";

// The editor's language: the host provides an EditorI18n value through EditorI18nContext.
export { EditorI18nContext, useT, useLocale, type EditorI18n } from "../../../app/components/I18nProvider";
export {
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_NAMES,
  LOCALE_TAGS,
  isLocale,
  loadDictionary,
  type Dictionary,
  type Locale,
} from "../../../lib/i18n";

// Providers the editor's Radix UI components read, from the same bundled copy. wordpad.info mounts them
// in RootDocument (TooltipProvider delayDuration={400}) and SiteI18nProvider (Direction.Provider, the
// language's dir); a host outside this repo must use these, since its own Radix is a different context.
export { TooltipProvider } from "../../../components/ui/tooltip";
export { Direction } from "radix-ui";
