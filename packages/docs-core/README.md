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
npm run harness:docs-core -- --embed         # embed mode inside a fake host frame (see Embed mode)
npm run harness:docs-core -- --embed --port 3170   # the last --port wins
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

## Embed mode

A product that shows the editor as one part of its own page (Mornin's `/docs`) passes `host.embed`
and the document's id:

```tsx
const host: EditorHost = { /* … as above */, embed: {
  onHome: () => navigate("/docs"),           // Home button and File → Home
  theme: hostThemeStore,                     // { subscribe, getSnapshot(): "light" | "dark" }, stable
  title: (name) => `${name} · Mornin`,       // optional; absent: document.title is left alone
  toast: (message, kind) => hostToast(message, kind), // optional; absent: the editor's own toaster
  name: hostNameStore,                       // optional; { subscribe, getSnapshot(): string }, stable
  features: { import: false, export: false, versionHistory: false, templates: false, googleFonts: false, emojiImages: false, titleBar: false, saveStatus: false },
} };

<EditorShell key={id} host={host} documentId={id} />   // remount (key) to switch documents
```

`EditorEmbed` and `EditorTheme` are exported types; `editor-host.ts` documents each member. With `embed`:

- **Documents.** The editor asks `documents.bootstrap(documentId)` for a library of exactly that
  document and saves it through `documents.update` about 0.8 s after a change, at once on Cmd/Ctrl+S
  and File → Save now, and once more when it unmounts with an unsaved edit. It does not wait for or
  read `session`, and never touches `guestStore`. A missing document shows the startup notice. It does
  not create or switch documents: New is hidden, and with `templates` or `import` left on their
  entries do nothing yet (what they should do in a one-document host is an open question).
  File → Delete removes the document through `documents.remove` and then calls `onHome`.
- **Navigation.** No `history` writes, no `location` writes, no `popstate` handler, no `/pad` or
  `/welcome` URLs (copy link is hidden). Home calls `onHome`. The start screen never mounts.
- **Chrome.** Hidden: the EDTRDOCS lockup and status-bar watermark, the language picker (title bar
  and View → Language), account / Log in, the dark-mode toggles, About (and its links), and the
  `features` that are off. The language comes from `EditorI18nContext` alone.
- **Title.** `features.titleBar: false` drops the title bar (the name field above the menus); the
  host shows the name in its own chrome, and File → Rename asks in a dialog. `name` is the host's
  name for the document: every change is adopted (window title, export name; auto-titling stops
  unless it is still an "Untitled" name) and is not sent back through `documents.rename`, and a
  pending editor rename is dropped. Renames made in the editor (auto-title, File → Rename) still go
  to `documents.rename`; the host echoes the stored name through `name`.
- **Version history.** `versions.open`: File → Version history calls the host, which keeps the
  versions, shows its own panel, restores outside the editor and reopens the document. For its
  preview, `renderDocumentPreview(html)` gives the document as DOM built from the editor's schema
  (no innerHTML, nothing the schema does not know; no pages).
- **Save state.** `features.saveStatus: false` drops "Saving…" / "Saved" / the failure note from the
  status bar: the host, which knows when its storage has the document, shows it.
- **Theme.** `isDark` follows `embed.theme`. The host puts `.dark` on `<html>` (or an ancestor of the
  editor and its portals); the editor never writes it, `wordpad-theme`, or a theme preference.
  `preferences.save` never carries `theme` or `locale`, and loaded values of either are ignored.
- **Layout.** The root fills its container (`h-full`) and is `relative isolate`: a stacking context
  and the containing block of the find panel, the focus-mode pill and the editor's own dialogs,
  which are `absolute` against it. The link card, slash menu and image-toolbar anchor stay `fixed`
  at viewport coordinates, and Radix menus, popovers and dialogs still portal to `<body>`.
- **Requests.** `googleFonts: false`: no Google Fonts stylesheet, on picking a font or opening a
  document that names one; the families fall back through their CSS stack. `emojiImages: false`: the
  picker draws native emoji. With both off the editor requests nothing from other origins.
- **Keyboard.** Window handlers (Cmd/Ctrl+F/H/P/S/O, Escape) go with the editor on unmount;
  Cmd/Ctrl+O is left to the host when `import` is off.
- **PDF.** The snapshot frame has no `<base href>` at the origin; relative URLs are made absolute
  against the host's document.
- `localStorage` keys stay `wordpad-*` (spellcheck language, orientation, print header, ruler).

The page root (`.pm-page`) pins font-weight 400, font-style normal, letter-spacing normal and
line-height 1.5 on every host, so a host's body text cannot change how lines wrap and paginate.

`harness/embed.tsx` is a complete example: a fake host page (48 px top bar with a theme toggle,
mount/unmount and its own toast line; 240 px sidebar; body text at weight 450), one document in
memory, every feature off (`?features=on` turns them on, `?title=1` passes a title formatter), and
a log of every host call on `window.__embed`.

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

Listed for later steps. They are not fixed here. Embed mode (above) removes the site navigation, the
theme and title writes, the lockup and account chrome, the start screen, Google Fonts and CDN emoji
requests and the PDF `<base>` for an embedding host; without `embed`, wordpad.info keeps them all.

- Site-relative navigation:
  - `BibliographyDialog` links `/third-party/NOTICE.txt` and the citeproc tarball.
- Browser state:
  - `localStorage` keys `wordpad-spelllang`, `wordpad-orientation`, `wordpad-printheader` and the
    ruler key (guests only), in every mode.
  - `pm-image-drag-active` on `document.documentElement` while an image is dragged.
- Branding and site styles:
  - `font-brand` (the Author font, not shipped), used by the lockup outside embed mode.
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
- Embed mode with `templates` or `import` on: their entries are shown but do nothing (see Embed mode).

## Templates (`@edtr/docs-core/templates`)

A second, light entry for a host's own "start a new document" gallery: `getTemplates(locale)` (English;
Arabic and Turkish where `locale` is `ar` / `tr`), `TEMPLATES`, the `DocTemplate` type and `TEMPLATE_PAGE`
(794 × 1123, A4 at 96 dpi). It loads no editor code (the build fails if it would). `templates.css` holds
the thumbnail rules: put a template's `html` in an element with class `template-preview`, `TEMPLATE_PAGE`
in size, and scale it down. The html is the new document's body as is.
