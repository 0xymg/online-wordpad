#!/usr/bin/env node
// The editor's import boundary. Everything the @edtr/docs-core entry (packages/docs-core/src/index.ts:
// the Editor, the EditorHost types, the editor's i18n) pulls in, directly or through other files, must
// work outside wordpad.info: no Next, no auth, no server actions, no database, no wordpad storage or
// branding. Those reach the editor only through the EditorHost object (wordpad-host.tsx).
//
//   npm run lint            (runs this before eslint)
//   node scripts/editor-boundary.mjs [--list]
//
// Type-only imports count too: a type import from a server module still ties the editor to it.
// Files stay where they are (many checks compile them by path), so the boundary is the import closure,
// not a folder. A dynamic import() must name its module literally, or the closure can't be followed.
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const ts = createRequire(import.meta.url)("typescript")

// The package entry, so the boundary and what the library build bundles cannot drift apart.
const ENTRIES = ["packages/docs-core/src/index.ts"]

// Package specifiers the editor must not import.
const FORBIDDEN_PACKAGES = [/^next(\/|$)/, /^better-auth(\/|$)/, /^pg$/, /^@neondatabase\//, /^resend$/]
// Repo files the editor must not import (paths relative to the repo root, without extension).
const FORBIDDEN_FILES = [
  /^app\/actions\//,
  /^app\/api\//,
  /^lib\/auth(-client|-flags)?$/,
  /^lib\/db$/,
  /^lib\/versions$/,
  /^lib\/i18n\/store$/,
  /^app\/components\/wordpad-host$/,
  // next/image and wordpad.info's logo: the host passes it as EditorHost.ui.BrandCredit.
  /^app\/components\/BrandCredit$/,
  /^proxy$/,
]

// Known crossings still to remove. Each names the importing file, the specifier and the step that removes it.
// An entry that no longer matches anything fails the run, so the list only shrinks.
// e.g. { file: "app/components/X.tsx", specifier: "next/image", until: "the step that removes it" }
const ALLOWED = []

const EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs", ".cjs", ".jsx"]
const SOURCE = /\.(m|c)?(t|j)sx?$/

function resolve(fromFile, specifier) {
  let base
  if (specifier.startsWith("@/")) base = path.join(root, specifier.slice(2))
  else if (specifier.startsWith(".")) base = path.resolve(path.dirname(fromFile), specifier)
  else return null // a package
  const candidates = [base, ...EXTENSIONS.map((e) => base + e), ...EXTENSIONS.map((e) => path.join(base, "index" + e))]
  for (const c of candidates) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
  throw new Error(`cannot resolve "${specifier}" from ${path.relative(root, fromFile)}`)
}

const rel = (f) => path.relative(root, f).split(path.sep).join("/")
const withoutExt = (r) => r.replace(/\.(m|c)?(t|j)sx?$/, "")

const parent = new Map() // file → the file that first imported it (for the import chain in reports)
const files = []
const violations = []
const usedAllowances = new Set()
const queue = ENTRIES.map((e) => path.join(root, e))
for (const f of queue) parent.set(f, null)

function chain(file) {
  const out = []
  for (let f = file; f; f = parent.get(f)) out.unshift(rel(f))
  return out.join(" → ")
}

while (queue.length) {
  const file = queue.shift()
  files.push(file)
  if (!SOURCE.test(file)) continue
  const source = fs.readFileSync(file, "utf8")
  const info = ts.preProcessFile(source, true, true)
  // import(expr) whose argument is not a plain string literal can't be followed.
  const dynamic = /\bimport\s*\(\s*(?!["'][^"'`]*["']\s*\))/g
  let m
  while ((m = dynamic.exec(source))) {
    const line = source.slice(0, m.index).split("\n").length
    const text = source.split("\n")[line - 1].trim()
    if (text.startsWith("//") || text.startsWith("*")) continue
    violations.push(`${rel(file)}:${line}: import() with a non-literal module (${text.slice(0, 80)})`)
  }
  for (const { fileName: specifier } of info.importedFiles) {
    const target = resolve(file, specifier)
    const forbidden = target
      ? FORBIDDEN_FILES.some((re) => re.test(withoutExt(rel(target))))
      : FORBIDDEN_PACKAGES.some((re) => re.test(specifier))
    if (forbidden) {
      const allowance = ALLOWED.find((a) => a.file === rel(file) && a.specifier === specifier)
      if (allowance) { usedAllowances.add(allowance); continue }
      violations.push(`${rel(file)} imports "${specifier}"\n    via ${chain(file)}`)
      continue
    }
    if (target && !parent.has(target)) {
      parent.set(target, file)
      queue.push(target)
    }
  }
}

for (const a of ALLOWED) {
  if (!usedAllowances.has(a)) violations.push(`stale allowance: ${a.file} no longer imports "${a.specifier}"; remove it from ALLOWED`)
}

if (process.argv.includes("--list")) for (const f of files) console.log(rel(f))

if (violations.length) {
  console.error(`editor boundary: ${violations.length} problem(s) in ${files.length} files reachable from ${ENTRIES.join(", ")}`)
  for (const v of violations) console.error(`  ${v}`)
  process.exit(1)
}
const crossings = ALLOWED.length ? `${ALLOWED.length} known crossings: ${ALLOWED.map((a) => `${a.specifier} in ${path.basename(a.file)}`).join(", ")}` : "no known crossings"
console.log(`editor boundary: ok (${files.length} files from ${ENTRIES.join(", ")}; ${crossings})`)
