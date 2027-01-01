#!/usr/bin/env node
// Builds @edtr/docs-core into packages/docs-core/dist: the editor as an ES module library for products
// other than wordpad.info (which keeps compiling the same files from source through Next).
//
//   npm run build:docs-core
//
// What it does, in order:
//   JS     esbuild from packages/docs-core/src/index.ts, ESM with code splitting (the editor's import()s
//          stay separate chunks), minified, every dependency bundled except React. Repo .ts/.tsx files go
//          through Babel with babel-plugin-react-compiler first, as Next's reactCompiler does.
//   CSS    docs-core.css: every stylesheet the editor imports, in Next's order (STYLESHEETS below). It reads
//          its colours from --docs-* variables; docs-theme.css (app/components/docs-theme.css, copied as is)
//          is the default theme that declares them. tailwind.css (packages/docs-core/tailwind.css, copied
//          as is) is the source preset for a host's Tailwind entry.
//   fonts  fonts/Carlito-*.woff2 + fonts.css (Carlito @font-face from app/globals.css, relative URLs) and
//          fonts/pdf/ (the PDF exporter's search fonts and their licences, for EditorHost.assets.pdfFontUrl).
//   i18n   catalogues/<locale>.json: each dictionary's string entries (function entries are not data).
//   types  tsc declarations of the closure under types/ (with @/ paths made relative) and index.d.ts.
//   meta   build.json {name, version, commit, dirty} and manifest.txt (every file in dist, sorted).
// It fails when an output mentions next/, better-auth or process.env, when the React Compiler left no
// trace, when another language's dictionary is reachable from index.js without import(), when the
// editor imports a stylesheet STYLESHEETS does not list, or when docs-core.css reads a --docs-* variable
// that docs-theme.css does not declare on :root. No timestamps: two builds of one tree are equal.
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import { pathToFileURL } from "node:url"

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const require = createRequire(import.meta.url)
const esbuild = require("esbuild")
const babel = require("@babel/core")
const pkgDir = path.join(root, "packages/docs-core")
const dist = path.join(pkgDir, "dist")
const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"))
const rel = (f) => path.relative(root, f).split(path.sep).join("/")

// React stays with the host (one React per page); everything else ships inside dist.
const EXTERNAL = ["react", "react-dom", "react/jsx-runtime", "react/compiler-runtime", "react-dom/client"]
// The editor's stylesheets in the order Next loads them: editor.css is the first import of Editor.tsx,
// then its feature stylesheets in import order, the start screen's (GLOBAL_STYLESHEETS), then the image
// cropper's (lazy, LazyCropper.tsx).
const STYLESHEETS = [
  "app/components/editor.css",
  "lib/tab-layout.css",
  "app/components/references.css",
  "app/components/notes.css",
  "app/components/section-markers.css",
  "app/components/text-box.css",
  "app/components/welcome.css",
  "node_modules/react-advanced-cropper/dist/style.css",
]
// Package stylesheets that wordpad.info loads with its global styles (RootDocument.tsx) instead of from
// the component that uses them, so that a stylesheet shared with site pages is not split into its own
// CSS request. They ship in docs-core.css like the others; the import check below skips them.
const GLOBAL_STYLESHEETS = ["app/components/welcome.css"]
// Dictionaries that must stay behind import() (lib/i18n/index.ts).
const LAZY_DICTIONARIES = ["lib/i18n/tr.ts", "lib/i18n/zh.ts", "lib/i18n/fr.ts", "lib/i18n/ar.ts"]
// The default theme: every --docs-* variable docs-core.css reads, light on :root, dark on .dark.
const THEME = "app/components/docs-theme.css"
const FORBIDDEN_OUTPUT = ["next/", "better-auth", "process.env"]

function fail(message) {
  console.error(`build-docs-core: ${message}`)
  process.exit(1)
}

fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })

// ── JS ──────────────────────────────────────────────────────────────────────────────────────────────
const isRepoSource = (f) => f.startsWith(root + path.sep) && !f.includes(`${path.sep}node_modules${path.sep}`)
let compiled = 0
const reactCompiler = {
  name: "react-compiler",
  setup(build) {
    build.onLoad({ filter: /\.(ts|tsx)$/ }, async (args) => {
      if (!isRepoSource(args.path) || args.path.endsWith(".d.ts")) return undefined
      const source = await fs.promises.readFile(args.path, "utf8")
      // Babel runs only the compiler and prints TypeScript and JSX back; esbuild strips and transforms them.
      const result = await babel.transformAsync(source, {
        filename: args.path,
        babelrc: false,
        configFile: false,
        sourceType: "module",
        parserOpts: { plugins: ["typescript", "jsx"] },
        plugins: [[require.resolve("babel-plugin-react-compiler"), { target: "19" }]],
        compact: false,
        retainLines: false,
      })
      compiled++
      return { contents: result.code, loader: args.path.endsWith(".tsx") ? "tsx" : "ts" }
    })
  },
}
// A bundled CommonJS/UMD dependency that require()s React (react-to-print) would otherwise compile to
// esbuild's "Dynamic require" stub, which throws in a browser. Route those require() calls to an ES
// module that re-exports the external React, with a default export for interop helpers.
const EXTERNAL_PATTERN = new RegExp(`^(${EXTERNAL.map((e) => e.replace(/[/]/g, "\\/")).join("|")})$`)
const requireExternal = {
  name: "require-external",
  setup(build) {
    build.onResolve({ filter: EXTERNAL_PATTERN }, (args) =>
      args.kind === "require-call" ? { path: args.path, namespace: "require-external" } : undefined)
    build.onLoad({ filter: /.*/, namespace: "require-external" }, (args) => ({
      contents: `import * as ns from ${JSON.stringify(args.path)};\nexport * from ${JSON.stringify(args.path)};\nexport default ns.default ?? ns;\n`,
      loader: "js",
      resolveDir: root,
    }))
  },
}
// import() of a CommonJS package gives only `default` in esbuild's split output, while Next (webpack/
// Turbopack interop) also exposes its properties as named exports. The editor reads mammoth's that way
// (`(await import("mammoth")).convertToHtml`), so its import() goes to a module that re-exports them.
// The other CommonJS packages behind import() are read through `default` only (reviewed below).
const CJS_NAMED_INTEROP = ["mammoth"]
const CJS_DEFAULT_ONLY = ["jszip", "citeproc"]
const cjsNamedInterop = {
  name: "cjs-named-interop",
  setup(build) {
    build.onResolve({ filter: new RegExp(`^(${CJS_NAMED_INTEROP.join("|")})$`) }, (args) =>
      args.kind === "dynamic-import" ? { path: args.path, namespace: "cjs-named-interop" } : undefined)
    build.onLoad({ filter: /.*/, namespace: "cjs-named-interop" }, (args) => {
      const names = Object.keys(require(args.path)).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n) && n !== "default").sort()
      return {
        contents: `import m from ${JSON.stringify(args.path)};\nexport default m;\n${names.map((n) => `export const ${n} = m.${n};`).join("\n")}\n`,
        loader: "js",
        resolveDir: root,
      }
    })
  },
}
// CSS comes from the separate stylesheet build; here an import only records which file was asked for.
const importedStylesheets = new Set()
const stubCss = {
  name: "stub-css",
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, (args) => {
      importedStylesheets.add(rel(args.path))
      return { contents: "", loader: "js" }
    })
  },
}

const js = await esbuild.build({
  absWorkingDir: root,
  entryPoints: { index: path.join(pkgDir, "src/index.ts"), templates: path.join(pkgDir, "src/templates.ts"), docx: path.join(pkgDir, "src/docx.ts") },
  outdir: dist,
  entryNames: "[name]",
  chunkNames: "chunks/[name]-[hash]",
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  tsconfig: path.join(root, "tsconfig.json"),
  external: EXTERNAL,
  // NODE_ENV as in a production Next build. Any other process.env read (bluebird, inside mammoth, probes
  // it) sees an empty object, as with Next's browser process polyfill.
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  minify: true,
  legalComments: "eof",
  metafile: true,
  logLevel: "warning",
  plugins: [requireExternal, cjsNamedInterop, stubCss, reactCompiler],
})

// require() of anything left outside the bundle compiles to a stub that throws in a browser. (The stub
// itself may still ship: JSZip's browserify prelude only tests `typeof require`, which is harmless.)
{
  const left = []
  for (const [input, info] of Object.entries(js.metafile.inputs)) {
    for (const imp of info.imports) if (imp.external && imp.kind === "require-call") left.push(`${input} → ${imp.path}`)
  }
  if (left.length) fail(`require() of modules outside the bundle:\n  ${left.join("\n  ")}`)
}

// Every import() of a CommonJS module must be one of the reviewed cases above.
{
  const inputs = js.metafile.inputs
  const unreviewed = []
  for (const [input, info] of Object.entries(inputs)) {
    for (const imp of info.imports) {
      if (imp.kind !== "dynamic-import" || imp.external || inputs[imp.path]?.format !== "cjs") continue
      const pkg = imp.original ?? imp.path
      if (!CJS_DEFAULT_ONLY.includes(pkg)) unreviewed.push(`${input} → import(${JSON.stringify(pkg)})`)
    }
  }
  if (unreviewed.length) fail(`import() of CommonJS modules not reviewed for interop (add to CJS_NAMED_INTEROP or CJS_DEFAULT_ONLY):\n  ${unreviewed.join("\n  ")}`)
}

const unlisted = [...importedStylesheets].filter((f) => !STYLESHEETS.includes(f))
const unused = STYLESHEETS.filter((f) => !importedStylesheets.has(f) && !GLOBAL_STYLESHEETS.includes(f))
if (unlisted.length || unused.length) {
  fail(`the editor's stylesheets changed; update STYLESHEETS (unlisted: ${unlisted.join(", ") || "none"}; no longer imported: ${unused.join(", ") || "none"})`)
}

// The first load (index.js and its static imports) must not contain the other languages' dictionaries.
{
  const outputs = js.metafile.outputs
  const key = (f) => path.relative(root, path.resolve(root, f)).split(path.sep).join("/")
  const byKey = new Map(Object.entries(outputs).map(([k, v]) => [key(k), v]))
  const seen = new Set()
  const queue = [key(path.join(dist, "index.js"))]
  while (queue.length) {
    const out = queue.shift()
    if (seen.has(out)) continue
    seen.add(out)
    for (const imp of byKey.get(out)?.imports ?? []) if (imp.kind === "import-statement" && !imp.external) queue.push(key(imp.path))
  }
  for (const out of seen) {
    const inputs = Object.keys(byKey.get(out).inputs).map(key)
    const eager = LAZY_DICTIONARIES.filter((d) => inputs.includes(d))
    if (eager.length) fail(`${out} (loaded with index.js) contains ${eager.join(", ")}; they must stay behind import()`)
  }
}

// templates.js is the light entry: what it loads (statically or not) may only be the template data.
{
  const outputs = js.metafile.outputs
  const key = (f) => path.relative(root, path.resolve(root, f)).split(path.sep).join("/")
  const byKey = new Map(Object.entries(outputs).map(([k, v]) => [key(k), v]))
  const seen = new Set()
  const queue = [key(path.join(dist, "templates.js"))]
  while (queue.length) {
    const out = queue.shift()
    if (seen.has(out)) continue
    seen.add(out)
    for (const imp of byKey.get(out)?.imports ?? []) if (!imp.external) queue.push(key(imp.path))
    for (const imp of byKey.get(out)?.imports ?? []) if (imp.external) fail(`templates.js imports ${imp.path}; it must stay free of the editor and its dependencies`)
  }
  const allowed = (input) => /^lib\/templates(-[a-z]+)?\.ts$/.test(input) || input === "packages/docs-core/src/templates.ts" || input.startsWith("<")
  for (const out of seen) {
    const extra = Object.keys(byKey.get(out).inputs).map(key).filter((i) => !allowed(i))
    if (extra.length) fail(`${out} (loaded by templates.js) contains ${extra.slice(0, 5).join(", ")}; the templates entry must stay light`)
  }
}

// ── CSS ─────────────────────────────────────────────────────────────────────────────────────────────
// editor.css's @reference line exists for Next's Tailwind pass only; the library stylesheet is plain CSS.
const dropReference = {
  name: "drop-tailwind-reference",
  setup(build) {
    build.onLoad({ filter: /editor\.css$/ }, async (args) => ({
      contents: (await fs.promises.readFile(args.path, "utf8")).replace(/^@reference "tailwindcss";\n/m, ""),
      loader: "css",
    }))
  },
}
await esbuild.build({
  absWorkingDir: root,
  stdin: {
    contents: STYLESHEETS.map((f) => `@import ${JSON.stringify("./" + f)};`).join("\n"),
    resolveDir: root,
    sourcefile: "docs-core.css",
    loader: "css",
  },
  outfile: path.join(dist, "docs-core.css"),
  bundle: true,
  minify: true,
  legalComments: "eof",
  logLevel: "warning",
  plugins: [dropReference],
})

// templates.css: the thumbnail rules of editor.css (between its template-preview markers), as written.
{
  const css = fs.readFileSync(path.join(root, "app/components/editor.css"), "utf8")
  const m = css.match(/\/\* template-preview:start \*\/\n([\s\S]*?)\/\* template-preview:end \*\//)
  if (!m || !m[1].includes(".template-preview {")) fail("app/components/editor.css lost its template-preview:start/end markers")
  if (/var\(--/.test(m[1])) fail("the template-preview rules read a CSS variable; templates.css ships without the theme")
  fs.writeFileSync(path.join(dist, "templates.css"), m[1])
}

// The default theme and the Tailwind preset ship as written (a host may read the theme to write its own
// mapping). Every variable the stylesheets read must have a light value on :root: the PDF and print
// iframes see only :root.
{
  const theme = fs.readFileSync(path.join(root, THEME), "utf8")
  fs.writeFileSync(path.join(dist, "docs-theme.css"), theme)
  fs.copyFileSync(path.join(pkgDir, "tailwind.css"), path.join(dist, "tailwind.css"))
  const declared = (selector) => {
    const block = theme.replace(/\/\*[\s\S]*?\*\//g, "").match(new RegExp(`(^|\\n)${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`))
    if (!block) fail(`${THEME} has no ${selector} block`)
    return new Set([...block[2].matchAll(/(--docs-[\w-]+)\s*:/g)].map((m) => m[1]))
  }
  const light = declared(":root"), dark = declared(".dark")
  const used = new Set([...fs.readFileSync(path.join(dist, "docs-core.css"), "utf8").matchAll(/var\((--docs-[\w-]+)/g)].map((m) => m[1]))
  const missing = [...used].filter((v) => !light.has(v))
  const darkOnly = [...dark].filter((v) => !light.has(v))
  const unused = [...light].filter((v) => !used.has(v))
  if (missing.length) fail(`docs-core.css reads variables ${THEME} does not declare on :root: ${missing.join(", ")}`)
  if (darkOnly.length) fail(`${THEME} declares on .dark only: ${darkOnly.join(", ")}`)
  if (unused.length) fail(`${THEME} declares variables docs-core.css does not read: ${unused.join(", ")}`)
}

// ── Fonts ───────────────────────────────────────────────────────────────────────────────────────────
fs.mkdirSync(path.join(dist, "fonts/pdf"), { recursive: true })
const globals = fs.readFileSync(path.join(root, "app/globals.css"), "utf8")
const carlito = globals.match(/@font-face\s*\{[^}]*font-family:\s*"Carlito";[^}]*\}/g) ?? []
if (carlito.length !== 4) fail(`expected 4 Carlito @font-face rules in app/globals.css, found ${carlito.length}`)
const fontFaces = carlito.map((rule) => rule.replace(/url\("\/fonts\/([^"]+)"\)/g, (_, file) => {
  fs.copyFileSync(path.join(root, "public/fonts", file), path.join(dist, "fonts", file))
  return `url("./fonts/${file}")`
}))
fs.writeFileSync(path.join(dist, "fonts.css"),
  `/* Carlito: Calibri-compatible metrics for documents on devices without Calibri (SIL OFL, fonts/pdf/Carlito-OFL.txt). */\n${fontFaces.join("\n")}\n`)
for (const file of fs.readdirSync(path.join(root, "public/pdf-fonts")).sort()) {
  fs.copyFileSync(path.join(root, "public/pdf-fonts", file), path.join(dist, "fonts/pdf", file))
}

// ── Catalogues ──────────────────────────────────────────────────────────────────────────────────────
{
  const i18n = await esbuild.build({
    absWorkingDir: root,
    stdin: {
      contents: `export { LOCALES } from "./lib/i18n/index.ts"; export { en } from "./lib/i18n/en.ts"; export { tr } from "./lib/i18n/tr.ts"; export { zh } from "./lib/i18n/zh.ts"; export { fr } from "./lib/i18n/fr.ts"; export { ar } from "./lib/i18n/ar.ts";`,
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    tsconfig: path.join(root, "tsconfig.json"),
    write: false,
    logLevel: "warning",
  })
  const tmp = path.join(root, "node_modules/.cache/docs-core")
  fs.mkdirSync(tmp, { recursive: true })
  const modFile = path.join(tmp, "i18n.mjs")
  fs.writeFileSync(modFile, i18n.outputFiles[0].text)
  const mod = await import(pathToFileURL(modFile).href)
  fs.mkdirSync(path.join(dist, "catalogues"))
  for (const locale of mod.LOCALES) {
    const dictionary = mod[locale]
    if (!dictionary) fail(`no dictionary exported for ${locale}`)
    const omitted = []
    const json = JSON.stringify(dictionary, function (k, v) {
      if (typeof v === "function") { omitted.push(k); return undefined }
      return v
    })
    fs.writeFileSync(path.join(dist, "catalogues", `${locale}.json`), json + "\n")
    if (locale === "en") console.log(`catalogues: function entries left out (they format arguments): ${omitted.length}${omitted.length ? ` (${omitted.slice(0, 6).join(", ")}${omitted.length > 6 ? ", …" : ""})` : ""}`)
  }
}

// ── Types ───────────────────────────────────────────────────────────────────────────────────────────
{
  const typesDir = path.join(dist, "types")
  const tsconfig = path.join(pkgDir, "tsconfig.types.json")
  try {
    execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", tsconfig], { cwd: root, stdio: "pipe" })
  } catch (error) {
    fail(`declarations failed:\n${error.stdout}${error.stderr}`)
  }
  // tsc keeps "@/x" specifiers; a consumer has no such alias.
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
  for (const file of walk(typesDir)) {
    const text = fs.readFileSync(file, "utf8")
    const out = text.replace(/(["'])@\/([^"']+)\1/g, (_, q, spec) => {
      let target = path.relative(path.dirname(file), path.join(typesDir, spec)).split(path.sep).join("/")
      if (!target.startsWith(".")) target = "./" + target
      return q + target + q
    })
    if (out !== text) fs.writeFileSync(file, out)
  }
  fs.writeFileSync(path.join(dist, "index.d.ts"), `export * from "./types/packages/docs-core/src/index";\n`)
  fs.writeFileSync(path.join(dist, "templates.d.ts"), `export * from "./types/packages/docs-core/src/templates";\n`)
  fs.writeFileSync(path.join(dist, "docx.d.ts"), `export * from "./types/packages/docs-core/src/docx";\n`)
  // A consumer without the repo's paths must be able to read them.
  const check = path.join(root, "node_modules/.cache/docs-core/types-check")
  fs.rmSync(check, { recursive: true, force: true })
  fs.mkdirSync(check, { recursive: true })
  fs.writeFileSync(path.join(check, "consumer.tsx"), [
    `import { Editor, EditorShell, EditorI18nContext, useT, useLocale, isLocale, loadDictionary, DEFAULT_LOCALE, LOCALES, LOCALE_NAMES, LOCALE_TAGS, TooltipProvider, Direction } from ${JSON.stringify(path.join(dist, "index"))};`,
    `import type { EditorHost, EditorLocaleSource, EditorI18n, Dictionary, Locale } from ${JSON.stringify(path.join(dist, "index"))};`,
    `declare const host: EditorHost; declare const source: EditorLocaleSource;`,
    `const i18n: EditorI18n = { fixed: null, source }; const l: Locale = DEFAULT_LOCALE;`,
    `import { getTemplates, TEMPLATE_PAGE, type DocTemplate } from ${JSON.stringify(path.join(dist, "templates"))};`,
    `const tpl: DocTemplate[] = getTemplates("tr"); void tpl; void TEMPLATE_PAGE.width;`,
    `export function App() { const t: Dictionary = useT(); void t; void useLocale; void isLocale(l); void loadDictionary; void LOCALES; void LOCALE_NAMES; void LOCALE_TAGS;`,
    `  return <EditorI18nContext.Provider value={i18n}><TooltipProvider delayDuration={400}><Direction.Provider dir="rtl"><Editor host={host} /><EditorShell host={host} initialHome /></Direction.Provider></TooltipProvider></EditorI18nContext.Provider>; }`,
  ].join("\n"))
  fs.writeFileSync(path.join(check, "tsconfig.json"), JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, jsx: "react-jsx", module: "esnext", moduleResolution: "bundler", target: "es2022", lib: ["dom", "esnext"], skipLibCheck: false, types: [] },
    files: ["consumer.tsx"],
  }))
  try {
    execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", path.join(check, "tsconfig.json")], { cwd: check, stdio: "pipe" })
  } catch (error) {
    fail(`dist/index.d.ts does not type-check for a consumer:\n${error.stdout}${error.stderr}`)
  }
}

// ── Checks on the output ────────────────────────────────────────────────────────────────────────────
const files = (function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
})(dist)
const problems = []
let compilerRuntime = false, memoCache = false
for (const file of files) {
  if (!/\.(js|css|json|ts)$/.test(file)) continue
  const text = fs.readFileSync(file, "utf8")
  for (const s of FORBIDDEN_OUTPUT) if (text.includes(s)) problems.push(`${path.relative(dist, file)} contains "${s}"`)
  if (file.endsWith(".js")) {
    if (/from"react\/compiler-runtime"/.test(text)) compilerRuntime = true
    if (text.includes("react.memo_cache_sentinel")) memoCache = true
  }
}
if (problems.length) fail(`forbidden strings in dist:\n  ${problems.join("\n  ")}`)
if (!compilerRuntime || !memoCache) fail(`no React Compiler output found (compiler-runtime import: ${compilerRuntime}, memo cache sentinel: ${memoCache})`)

// ── build.json, manifest.txt ────────────────────────────────────────────────────────────────────────
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
const commit = git("rev-parse", "HEAD")
const dirty = git("status", "--porcelain").length > 0
fs.writeFileSync(path.join(dist, "build.json"), JSON.stringify({ name: pkg.name, version: pkg.version, commit, dirty }, null, 2) + "\n")
const listed = (function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
})(dist).map((f) => path.relative(dist, f).split(path.sep).join("/"))
listed.push("manifest.txt")
fs.writeFileSync(path.join(dist, "manifest.txt"), [...new Set(listed)].sort().join("\n") + "\n")

const size = (f) => fs.statSync(path.join(dist, f)).size
const chunks = listed.filter((f) => f.startsWith("chunks/") && f.endsWith(".js"))
console.log(`docs-core ${pkg.version} (${commit.slice(0, 7)}${dirty ? ", dirty" : ""}): ${compiled} source files through the React Compiler; ` +
  `index.js ${(size("index.js") / 1024).toFixed(0)} KB + ${chunks.length} chunks ${(chunks.reduce((n, f) => n + size(f), 0) / 1024).toFixed(0)} KB, ` +
  `docs-core.css ${(size("docs-core.css") / 1024).toFixed(0)} KB, ${listed.length} files → ${rel(dist)}`)
