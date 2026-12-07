#!/usr/bin/env node
// Bundles the harness (main.tsx, and embed.tsx for embed mode, + the BUILT ../dist + React from
// node_modules) into out/, and compiles its two Tailwind stylesheets, both with the utilities the dist JS
// and embed.tsx's host frame use:
//   harness.css      wordpad.info's theme: the theme blocks of app/globals.css (with shadcn/tailwind.css);
//                    the page adds dist/docs-theme.css.
//   harness-alt.css  a second theme set up as another host would: stock Tailwind, tw-animate-css, the
//                    package's preset (dist/tailwind.css) and alt-theme.css (its tokens and --docs-*).
// Run `npm run build:docs-core` first.   node packages/docs-core/harness/build.mjs
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"

const here = path.dirname(new URL(import.meta.url).pathname)
const root = path.resolve(here, "../../..")
const out = path.join(here, "out")
const require = createRequire(path.join(root, "package.json"))
const esbuild = require("esbuild")
const postcss = require("postcss")
const tailwind = require("@tailwindcss/postcss")

if (!fs.existsSync(path.join(here, "../dist/index.js"))) {
  console.error("harness: packages/docs-core/dist is missing; run npm run build:docs-core first")
  process.exit(1)
}
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })

await esbuild.build({
  absWorkingDir: root,
  entryPoints: [path.join(here, "main.tsx"), path.join(here, "embed.tsx")],
  outdir: out,
  entryNames: "[name]",
  chunkNames: "chunks/[name]-[hash]",
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  logLevel: "warning",
})

// The shadcn theme of wordpad.info, taken from app/globals.css so the two cannot drift.
const globals = postcss.parse(fs.readFileSync(path.join(root, "app/globals.css"), "utf8"))
const theme = []
globals.each((node) => {
  if (node.type === "atrule" && (node.name === "custom-variant" || node.name === "theme" || (node.name === "layer" && node.params === "base"))) theme.push(node.toString() + (node.nodes ? "" : ";"))
  if (node.type === "rule" && [":root", ".light", ".dark"].includes(node.selector)) theme.push(node.toString())
})
const source = [
  `@import "tailwindcss" source(none);`,
  `@source "../../dist/**/*.js";`,
  `@source "../embed.tsx";`,
  `@import "tw-animate-css";`,
  `@import "shadcn/tailwind.css";`,
  ...theme,
].join("\n\n")
// The second theme must declare every variable of the default theme (light values on :root).
{
  const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "")
  const rootVars = (css) => new Set([...strip(css).matchAll(/(^|\n):root\s*\{([^}]*)\}/g)].flatMap((m) => [...m[2].matchAll(/(--docs-[\w-]+)\s*:/g)].map((v) => v[1])))
  const wanted = rootVars(fs.readFileSync(path.join(here, "../dist/docs-theme.css"), "utf8"))
  const have = rootVars(fs.readFileSync(path.join(here, "alt-theme.css"), "utf8"))
  const missing = [...wanted].filter((v) => !have.has(v))
  if (missing.length) {
    console.error(`harness: alt-theme.css does not declare ${missing.join(", ")} on :root`)
    process.exit(1)
  }
}
const alt = [
  `@import "tailwindcss" source(none);`,
  `@import "tw-animate-css";`,
  `@import "../alt-theme.css";`,
  `@import "../../dist/tailwind.css";`,
  `@source "../../dist/**/*.js";`,
  `@source "../embed.tsx";`,
].join("\n")
const sizes = []
for (const [name, text] of [["harness", source], ["harness-alt", alt]]) {
  const from = path.join(out, `${name}.src.css`)
  fs.writeFileSync(from, text)
  const css = await postcss([tailwind({ base: root, optimize: { minify: true } })]).process(text, { from, to: path.join(out, `${name}.css`) })
  fs.writeFileSync(path.join(out, `${name}.css`), css.css)
  sizes.push(`${name}.css ${(css.css.length / 1024).toFixed(0)} KB`)
}
console.log(`harness: out/main.js, out/embed.js + ${fs.readdirSync(path.join(out, "chunks")).length} chunks, ${sizes.join(", ")}`)
