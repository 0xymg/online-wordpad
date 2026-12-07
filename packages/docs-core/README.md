# @edtr/docs-core

The EDTRDocs editor as a library, for products other than wordpad.info. It is a build view over the
editor files where wordpad.info keeps them (`app/components`, `components/ui`, `lib`): nothing moves,
and wordpad.info goes on compiling the same files from source through Next. `src/index.ts` is the
public entry, and `scripts/editor-boundary.mjs` checks its import closure (no Next, auth, server
actions, database, wordpad storage or branding).

## Build

```bash
npm run build:docs-core      # → packages/docs-core/dist (gitignored)
npm run harness:docs-core    # builds the harness and serves it at http://localhost:3151/pad
```

`scripts/build-docs-core.mjs` bundles with esbuild. Repo `.ts/.tsx` files go through Babel with
`babel-plugin-react-compiler` (target 19) first, as Next's `reactCompiler: true` does. React stays
external (`react`, `react-dom`, `react/jsx-runtime`, `react/compiler-runtime`, `react-dom/client`).
Every other dependency is bundled, so what ships is what the checks test: ProseMirror, Radix UI,
docx, mammoth, pdf-lib and the rest. `process.env.NODE_ENV` is `"production"`, and any other
`process.env` read sees `{}`, as under Next's browser polyfill. Two builds of the same tree are
byte-identical. The build fails when:

- an output contains `next/`, `better-auth` or `process.env`;
- no React Compiler output is found;
- another language's dictionary is reachable from `index.js` without `import()`;
- the editor imports a stylesheet the script does not list;
- a bundled module `require()`s something outside the bundle;
- an `import()` of a CommonJS package has not been reviewed for interop. `mammoth` gets named
  exports, as under Next; `jszip` and `citeproc` are read through `default` only.

## dist

| Path | Contents |
| --- | --- |
| `index.js`, `chunks/*.js` | ES modules, minified; the editor's `import()`s (dialogs, exporters, importers, cropper, emoji picker, the tr/zh/fr/ar dictionaries) stay separate chunks. Licence comments at the end of each file |
| `docs-core.css` | The editor's stylesheets, in Next's order: `editor.css`, `tab-layout.css`, `references.css`, `notes.css`, `section-markers.css`, `text-box.css`, then the cropper's |
| `fonts.css`, `fonts/*.woff2` | Carlito (Calibri metrics), `@font-face` taken from `app/globals.css` with relative URLs |
| `fonts/pdf/` | The PDF exporter's search fonts and their licences, for `EditorHost.assets.pdfFontUrl` |
| `catalogues/<locale>.json` | Each dictionary's string entries. The 24 function-valued entries (formatters such as `toast.downloaded`) are not data and are left out |
| `index.d.ts`, `types/**` | `tsc` declarations of the whole closure (`tsconfig.types.json`), `@/` paths made relative. They are emitted, not hand-written |
| `build.json` | `{ name, version, commit, dirty }` |
| `manifest.txt` | Every file in `dist`, sorted, including itself |

`package.json` marks `src/index.ts` free of side effects. A bundler may then skip the entry, so
wordpad.info's landing and auth pages take `useT` without the editor. Everything under `dist/` keeps
its side effects.

## Use

```tsx
import { EditorShell, EditorI18nContext, TooltipProvider, Direction, type EditorHost, type EditorI18n } from "@edtr/docs-core";
import "@edtr/docs-core/docs-core.css";
import "@edtr/docs-core/fonts.css";

const host: EditorHost = { documents, versions, preferences, session, guestStore,
  ui: { SignInDialog /* , BrandCredit */ },
  assets: { pdfFontUrl: (file) => `/vendor/docs-core/fonts/pdf/${file}` } };

<EditorI18nContext.Provider value={i18n /* { fixed: null, source: yourLocaleSource } */}>
  <TooltipProvider delayDuration={400}>
    <Direction.Provider dir={locale === "ar" ? "rtl" : "ltr"}>
      <EditorShell host={host} />
    </Direction.Provider>
  </TooltipProvider>
</EditorI18nContext.Provider>
```

- `host` must keep its identity for the editor's lifetime (`editor-host.ts` documents every member).
  `ui.BrandCredit` is optional: without it, the start screen and About dialog have no footer.
  `assets.pdfFontUrl` defaults to `/pdf-fonts/<file>` on the page's origin.
- `TooltipProvider` and `Direction` are the editor's own bundled Radix copies. A host's Radix is a
  different React context, so the host must use these.
- Language: the locale source's `setLocale` should call `loadDictionary(next)` before switching, as
  `SiteI18nProvider.tsx` does, and the host sets `<html lang/dir>`.
- The host supplies the Tailwind theme: the shadcn variables (`--background`, `--primary`, …),
  `@custom-variant dark`, the `@theme inline` mapping and the utilities the editor's markup uses (scan
  `dist/**/*.js`). The `harness/` stylesheet shows the minimum.

## Couplings still in the closure

Listed for later steps. They are not fixed here.

- Site-relative navigation:
  - `MenuBar` Home for guests: `location.href = "/"`.
  - `Editor`: `history` URLs `/pad`, `/pad?doc=…` and `/welcome`; `location.replace("/pad")`;
    `location.assign("/accounts")`.
  - `BibliographyDialog` links `/third-party/NOTICE.txt` and the citeproc tarball.
- Browser state:
  - `localStorage` keys `wordpad-theme`, `wordpad-spelllang`, `wordpad-orientation`,
    `wordpad-printheader` and the ruler key.
  - `document.documentElement` `.dark` toggling (theme), and `pm-image-drag-active` while dragging.
  - `document.title` set to `<document> — EDTRDocs`.
- Branding and site styles:
  - The EDTRDOCS lockup and "Log in" in the title bar, and `font-brand` (the Author font, not shipped).
  - `var(--font-geist-sans)` on ruler numbers.
  - The welcome/auth rules (`welcome-screen-in/out`, `welcome-classic`), the radius reset,
    `[data-slot]` popover backgrounds and `@layer base` cursors stay in wordpad.info's `globals.css`.
    A host supplies its own.
- PDF snapshot iframe: `<base href="${location.origin}/">`.
