#!/usr/bin/env node
// Bundles the harness (main.tsx + the BUILT ../dist + React from node_modules) into out/, and compiles
// its Tailwind stylesheet: the theme blocks of app/globals.css plus the utilities the dist JS uses.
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
  entryPoints: [path.join(here, "main.tsx")],
  outdir: out,
  entryNames: "main",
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
  `@import "tw-animate-css";`,
  `@import "shadcn/tailwind.css";`,
  ...theme,
].join("\n\n")
const from = path.join(out, "harness.src.css")
fs.writeFileSync(from, source)
const css = await postcss([tailwind({ base: root, optimize: { minify: true } })]).process(source, { from, to: path.join(out, "harness.css") })
fs.writeFileSync(path.join(out, "harness.css"), css.css)
console.log(`harness: out/main.js + ${fs.readdirSync(path.join(out, "chunks")).length} chunks, harness.css ${(css.css.length / 1024).toFixed(0)} KB`)
