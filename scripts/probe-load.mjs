#!/usr/bin/env node
// First-load probe for /pad: JavaScript and CSS the page loads before it is editable, and how long
// that takes, on a cold cache. Also the total size of the build's client chunks.
//
//   npm run build && npx next start -p 3107 &
//   node scripts/probe-load.mjs --base http://localhost:3107 --out /tmp/load.json
//
// Run it alone. 5 runs, each in a fresh browser context (empty cache, empty storage).
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { spawnSync } from "node:child_process"

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright")
const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const base = opt("base", process.env.BASE_URL || "http://localhost:3107").replace(/\/$/, "")
const out = opt("out")
const RUNS = Number(opt("runs", "5"))
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) / 2)] }

function chunkBytes() {
  const dir = path.join(root, ".next", "static", "chunks")
  let js = 0, css = 0, files = 0
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (p.endsWith(".js")) { js += fs.statSync(p).size; files++ }
      else if (p.endsWith(".css")) css += fs.statSync(p).size
    }
  }
  if (fs.existsSync(dir)) walk(dir)
  return { jsBytes: js, cssBytes: css, jsFiles: files }
}

const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })
const runs = []
for (let i = 0; i < RUNS; i++) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 } })
  const page = await context.newPage()
  const t0 = Date.now()
  await page.goto(`${base}/pad`)
  await page.locator(".editor-shell .ProseMirror[contenteditable=true]").waitFor()
  await page.locator(".edtr-editor-loading").waitFor({ state: "detached", timeout: 60_000 }).catch(() => {})
  const editableMs = Date.now() - t0
  await page.waitForTimeout(1500) // let lazy chunks requested at start-up finish
  const r = await page.evaluate(() => {
    const res = performance.getEntriesByType("resource")
    const nav = performance.getEntriesByType("navigation")[0]
    const sum = (f, k) => res.filter(f).reduce((n, e) => n + (e[k] || 0), 0)
    const isJs = (e) => /\.js(\?|$)/.test(e.name), isCss = (e) => /\.css(\?|$)/.test(e.name)
    return {
      jsTransferred: sum(isJs, "encodedBodySize"), jsDecoded: sum(isJs, "decodedBodySize"), jsRequests: res.filter(isJs).length,
      cssTransferred: sum(isCss, "encodedBodySize"), cssRequests: res.filter(isCss).length,
      htmlTransferred: nav ? nav.encodedBodySize : 0,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
    }
  })
  runs.push({ editableMs, ...r })
  await context.close()
}
await browser.close()

const keys = Object.keys(runs[0])
const med = Object.fromEntries(keys.map((k) => [k, median(runs.map((r) => r[k]))]))
const git = (a) => spawnSync("git", a, { cwd: root, encoding: "utf8" }).stdout.trim()
const summary = {
  commit: git(["rev-parse", "--short", "HEAD"]),
  generatedAt: new Date().toISOString(),
  browser: process.env.CHROMIUM_PATH ? spawnSync(process.env.CHROMIUM_PATH, ["--version"], { encoding: "utf8" }).stdout.trim() : "playwright default chromium",
  method: `${RUNS} cold loads of /pad (fresh context each), localhost production server; bytes from Resource Timing, editable = .ProseMirror editable and loading view gone`,
  build: chunkBytes(),
  median: med,
  runs,
}
if (out) fs.writeFileSync(out, JSON.stringify(summary, null, 2) + "\n")
console.log(JSON.stringify({ commit: summary.commit, build: summary.build, median: med }, null, 2))
