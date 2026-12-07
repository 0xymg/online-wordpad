# @edtr/docs-core

The EDTRDocs editor as a library, for products other than wordpad.info. It is a build view over the
editor files where wordpad.info keeps them (`app/components`, `components/ui`, `lib`): nothing moves,
and wordpad.info goes on compiling the same files from source through Next. `src/index.ts` is the
public entry, and `scripts/editor-boundary.mjs` checks its import closure (no Next, auth, server
actions, database, wordpad storage or branding).

## Build

```bash
npm run build:docs-core                      # → packages/docs-core/dist (gitignored)
npm run harness:docs-core                    # builds the harness and serves it at http://localhost:3151/pad
npm run harness:docs-core -- --theme alt     # the same, with the second theme (harness/alt-theme.css)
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
- `docs-core.css` reads a `--docs-*` variable that `docs-theme.css` does not declare on `:root`, or the
  theme declares one the stylesheets do not read (or one on `.dark` only);
- a bundled module `require()`s something outside the bundle;
- an `import()` of a CommonJS package has not been reviewed for interop. `mammoth` gets named
  exports, as under Next; `jszip` and `citeproc` are read through `default` only.

## dist

| Path | Contents |
| --- | --- |
| `index.js`, `chunks/*.js` | ES modules, minified; the editor's `import()`s (dialogs, exporters, importers, cropper, emoji picker, the tr/zh/fr/ar dictionaries) stay separate chunks. Licence comments at the end of each file |
| `docs-core.css` | The editor's stylesheets, in Next's order: `editor.css`, `tab-layout.css`, `references.css`, `notes.css`, `section-markers.css`, `text-box.css`, `welcome.css` (start screen; wordpad.info loads it with its global styles rather than from `WelcomeScreen`, so a host must include `docs-core.css` itself), then the cropper's. Colours come from `--docs-*` variables only |
| `docs-theme.css` | The default theme (`app/components/docs-theme.css`, as written): every `--docs-*` variable, wordpad.info's light values on `:root`, dark on `.dark` |
| `tailwind.css` | The Tailwind v4 source preset for the host's Tailwind entry (`packages/docs-core/tailwind.css`, as written) |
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
import "@edtr/docs-core/docs-theme.css"; // or the host's own --docs-* mapping (see Styling)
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

## Styling

The editor's markup is Tailwind classes, compiled by the host's Tailwind v4 (there is no prebuilt
Tailwind stylesheet in `dist`). Its own CSS (`docs-core.css`) is plain CSS that reads `--docs-*`
variables. A host needs three things.

**1. Tailwind.** The host's Tailwind entry, with the vendored `dist` as a source:

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "<host tokens and theme>";            /* the shadcn variables, @theme mapping, @custom-variant dark */
@import "@edtr/docs-core/tailwind.css";
@source "<path to the vendored dist>/index.js";
@source "<path to the vendored dist>/chunks";
```

The classes need the shadcn variables (`--background`, `--foreground`, `--card`, `--popover`,
`--primary`, `--secondary`, `--muted`, `--accent` with their `-foreground`s, `--destructive`, `--border`,
`--input`, `--ring`, `--radius`) and `@custom-variant dark (&:is(.dark *));`. `tailwind.css` maps the
colour and radius names the classes use (`bg-background`, `rounded-lg`, …) to those variables as
`default` theme values, so a host's own mapping wins; it does not define `dark`, import Tailwind or add
variants, utilities or keyframes (the classes need none beyond stock Tailwind and `tw-animate-css`).
The shadcn base layer (`* { @apply border-border outline-ring/50 }`, `body` background and text) is
assumed too, as in any shadcn app. Checked against a Mornin-like entry (stock Tailwind, `tw-animate-css`,
Mornin's `tokens.css`/`theme.css`/`base.css`, the preset): it generates every utility wordpad.info's
setup does for the same `dist`, except shadcn's `.no-scrollbar` (`docs-core.css` has the same rule) and
`font-mono`, which takes the host's mono font.

**2. `docs-core.css` and `fonts.css`.**

**3. The `--docs-*` variables.** Load `docs-theme.css`, load it and override some variables, or declare
all of them in the host's own theme; `docs-theme.css` lists and explains each one, grouped by role
(surfaces, document content on screen, editing marks, start screen). The rules:

- Light values on `:root`, dark values on `.dark` (the class on `<html>` or an ancestor of the editor
  and its portals). The editor's dark rules need the `.dark` class: in dark mode the shell and the page
  gaps ignore the light paper colour the user picked, and the page, its headings, `pre` and `code` take
  `--docs-page-text` instead of inheriting it.
- Declare values, not `var(--host-token)` aliases on `:root`: a custom property resolves `var()` on the
  element that declares it, so an alias would not follow a token the host redefines further down. (An
  alias works where the token is declared on the same element, e.g. both on `:root`/`.dark`.)
- Print and PDF render in an iframe without `.dark`, and `lib/print-style.ts` pins the document
  colours there (page, text, page numbers, links, tables, code, quotes, rules, fields) to the default
  light values: exported documents look the same in every host and theme.
- `docs-core.css` has two fallbacks, both for layout: `--docs-page-bleed` (14px; the page gaps'
  `calc()` margins) and `--docs-ui-font` (`sans-serif`; the ruler numbers' `font` shorthand).
  wordpad.info sets `--docs-ui-font` to its Geist font on `<body>`, where next/font defines it.

`harness/alt-theme.css` is a complete example of a second theme (other tokens, an indigo accent,
`--radius: 0.625rem`), compiled with stock Tailwind and the preset by `harness/build.mjs`.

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
  - The paper colour picker in the status bar starts from wordpad.info's shell colour (`#f5f6f8`,
    `DEFAULT_EDITOR_BG` in `Editor.tsx`), whatever `--docs-shell-bg` is.
  - The toast and the layout-error banners use Tailwind's `gray`/`amber` palette with `dark:` variants
    rather than the shadcn variables.
  - The radius reset, `[data-slot]` popover backgrounds and `@layer base` cursors stay in
    wordpad.info's `globals.css`. A host supplies its own.
  - `welcome.css` also styles wordpad.info's `.auth-page`, which shares the start screen's surface.
  - `editor.css` still has the unused `.pm-toolbar`/`.tb-*` rules (the toolbar is Tailwind now), with
    literal colours.
  - `docs-theme.css` and its `.dark` block assume the `.dark` class for dark mode (see Styling).
- PDF snapshot iframe: `<base href="${location.origin}/">`.
