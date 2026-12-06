#!/usr/bin/env node
// Typing and pagination probe: how fast the editor opens and answers keystrokes on 10, 50 and
// 100-page documents. A reference for later work on the editor, not a pass/fail check.
//
//   npm run build && npx next start -p 3107 &
//   node scripts/probe-typing.mjs --base http://localhost:3107 --out docs/perf-baseline.json
//
// Run it alone (no check suite or other heavy work at the same time). It uses the installed
// browser at CHROMIUM_PATH (else Playwright's own), new headless, so requestAnimationFrame runs
// at 60 Hz without a visible window. Documents are guest documents in localStorage, as the
// checks seed them.
//
// Per size: open time (reload → editable, loading view gone, page count steady), then 40
// keystrokes at the start and 40 at the end of the document, 5 runs each. A keystroke's latency
// is from the input event to the next frame after it (rAF + task). Reported: median and range
// over runs of each run's p50/p95/max, frame intervals p95 while typing, and long tasks.
import fs from "node:fs"
import os from "node:os"
import { createRequire } from "node:module"
import { spawnSync } from "node:child_process"

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright")
const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const base = opt("base", process.env.BASE_URL || "http://localhost:3107").replace(/\/$/, "")
const out = opt("out")
const SIZES = (opt("pages", "10,50,100")).split(",").map(Number)
const RUNS = Number(opt("runs", "5"))
const KEYS = 40

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null }
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null }
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10)

const PARAGRAPH = "The quarterly report summarises the work of every team, the decisions taken in review and the open questions that remain for the next period, with figures checked against the ledger."

const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
})
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } })
const errors = []
page.on("pageerror", (e) => errors.push(e.message))

async function pageCount() {
  return page.evaluate(() => {
    const sheets = document.querySelectorAll(".pm-sheet-backgrounds .pm-section-sheet").length
    return sheets || document.querySelectorAll(".pm-page-spacer").length + 1
  })
}

async function openDoc(paragraphs) {
  await page.evaluate((html) => {
    localStorage.setItem("wordpad-files", JSON.stringify([{ id: "probe", name: "Probe", html }]))
    localStorage.setItem("wordpad-active", "probe")
  }, Array.from({ length: paragraphs }, (_, i) => `<p>${i + 1}. ${PARAGRAPH}</p>`).join(""))
  const t0 = Date.now()
  await page.reload()
  await page.locator(".editor-shell .ProseMirror[contenteditable=true]").waitFor()
  await page.locator(".edtr-editor-loading").waitFor({ state: "detached", timeout: 60_000 }).catch(() => {})
  // steady: the page count unchanged for 1 s
  let last = -1, since = Date.now()
  while (Date.now() - since < 1000) {
    const n = await pageCount()
    if (n !== last) { last = n; since = Date.now() }
    await page.waitForTimeout(50)
    if (Date.now() - t0 > 120_000) break
  }
  return { openMs: Date.now() - t0 - 1000, pages: last }
}

async function typeAt(where) {
  await page.evaluate((where) => {
    const pm = document.querySelector(".editor-shell .ProseMirror")
    const target = where === "start" ? pm.querySelector("p") : [...pm.querySelectorAll("p")].pop()
    target.scrollIntoView({ block: "center" })
    const range = document.createRange()
    range.selectNodeContents(target)
    range.collapse(where === "start")
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range)
    pm.focus()
  }, where)
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const s = (window.__probe = { lat: [], frames: [], longs: [], stop: false })
    s.po = new PerformanceObserver((l) => l.getEntries().forEach((e) => s.longs.push(e.duration)))
    s.po.observe({ type: "longtask" })
    let last = performance.now()
    const tick = () => { const t = performance.now(); s.frames.push(t - last); last = t; if (!s.stop) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    s.onInput = (e) => { const t = e.timeStamp; requestAnimationFrame(() => setTimeout(() => s.lat.push(performance.now() - t), 0)) }
    document.addEventListener("beforeinput", s.onInput, true)
  })
  for (let i = 0; i < KEYS; i++) {
    await page.keyboard.type(i % 8 === 7 ? " " : "x")
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(800)
  return page.evaluate(() => {
    const s = window.__probe
    s.stop = true; s.po.disconnect(); document.removeEventListener("beforeinput", s.onInput, true)
    return { lat: s.lat, frames: s.frames.slice(1), longs: s.longs }
  })
}

await page.goto(`${base}/pad`)
await page.locator(".ProseMirror").waitFor()
// calibrate paragraphs per page on a document of several pages (a first open can report one page
// before pagination ran, so the ratio is checked again against every size below)
const cal = await openDoc(300)
let perPage = 300 / Math.max(1, cal.pages)

const results = {}
for (const target of SIZES) {
  let paragraphs = Math.round(perPage * target)
  for (let i = 0; i < 3; i++) {
    const { pages } = await openDoc(paragraphs)
    if (Math.abs(pages - target) <= Math.max(1, target * 0.1)) break
    perPage = paragraphs / Math.max(1, pages)
    paragraphs = Math.round(perPage * target)
  }
  const opens = [], pagesSeen = []
  const typing = { start: [], end: [] }
  for (let run = 0; run < RUNS; run++) {
    const o = await openDoc(paragraphs)
    opens.push(o.openMs); pagesSeen.push(o.pages)
    for (const where of ["start", "end"]) {
      const t = await typeAt(where)
      typing[where].push({
        p50: pct(t.lat, 0.5), p95: pct(t.lat, 0.95), max: pct(t.lat, 1), keys: t.lat.length,
        frameP95: pct(t.frames, 0.95), longTasks: t.longs.length, longestTask: t.longs.length ? Math.max(...t.longs) : 0,
      })
    }
  }
  const sum = (rows) => {
    const pick = (k) => rows.map((r) => r[k])
    const agg = (k) => ({ median: r1(median(pick(k))), min: r1(Math.min(...pick(k))), max: r1(Math.max(...pick(k))) })
    return { keystrokeP50Ms: agg("p50"), keystrokeP95Ms: agg("p95"), keystrokeMaxMs: agg("max"), frameP95Ms: agg("frameP95"), longTasks: agg("longTasks"), longestTaskMs: agg("longestTask"), keysMeasured: pick("keys") }
  }
  results[`${target}pages`] = {
    paragraphs, pagesMeasured: pagesSeen,
    openMs: { median: median(opens), min: Math.min(...opens), max: Math.max(...opens) },
    typingAtStart: sum(typing.start), typingAtEnd: sum(typing.end),
  }
  process.stderr.write(`${target} pages: ${JSON.stringify(results[`${target}pages`].openMs)} ${JSON.stringify(results[`${target}pages`].typingAtEnd.keystrokeP95Ms)}\n`)
}
await browser.close()

const git = (a) => spawnSync("git", a, { encoding: "utf8" }).stdout.trim()
const summary = {
  commit: git(["rev-parse", "--short", "HEAD"]),
  generatedAt: new Date().toISOString(),
  browser: process.env.CHROMIUM_PATH ? spawnSync(process.env.CHROMIUM_PATH, ["--version"], { encoding: "utf8" }).stdout.trim() : "playwright default chromium",
  machine: `${os.cpus()[0]?.model ?? "unknown"}, ${os.cpus().length} cores, ${Math.round(os.totalmem() / 2 ** 30)} GiB, ${os.platform()} ${os.release()}`,
  method: `new headless, viewport 1440x950; ${RUNS} runs per size; ${KEYS} keystrokes 60 ms apart at the start and at the end; latency = input event → next frame + task; open = reload → editable with the page count steady for 1 s (the 1 s not counted)`,
  pageErrors: errors,
  results,
}
if (out) fs.writeFileSync(out, JSON.stringify(summary, null, 2) + "\n")
console.log(JSON.stringify(summary, null, 2))
