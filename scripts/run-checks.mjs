#!/usr/bin/env node
// Runs every scripts/check-* script, one process at a time, and writes a JSON summary.
//
//   npm run build
//   npm run check -- --serve --repeat 2 --out docs/check-baseline.json
//   npm run check -- --serve --compare docs/check-baseline.json
//
// Options
//   --serve            start `next start` on the port of --base (the build must exist) and stop it after
//   --base <url>       app under test (default http://localhost:3107; two checks hard-code that port)
//   --timeout <s>      per script (default 300)
//   --repeat <n>       run the whole suite n times; a script whose status differs between runs is unstable
//   --only <regex>     run only matching script names
//   --out <file>       write the summary there (default: stdout only)
//   --compare <file>   compare with a summary: exit 1 when a script that passed in every run there fails now
//
// Environment passed to the checks: BASE_URL, CHROMIUM_PATH, PLAYWRIGHT_MODULE, PDF_PYTHON (the Python
// used for .py checks too). Account and database variables are removed, so checks run as a guest.
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : args[i + 1]
}
const flag = (name) => args.includes(`--${name}`)

const base = opt("base", process.env.BASE_URL || "http://localhost:3107").replace(/\/$/, "")
const timeoutMs = Number(opt("timeout", "300")) * 1000
const repeat = Math.max(1, Number(opt("repeat", "1")))
const only = opt("only") ? new RegExp(opt("only")) : null
const out = opt("out")
const compare = opt("compare")
const python = process.env.PDF_PYTHON || "python3"

// Checks that are not run on their own, and why.
const HELPERS = {
  "check-pdf-output.py": "helper: validates a PDF directory written by check-pdf-print.cjs (needs that directory as an argument)",
}

const scripts = fs
  .readdirSync(path.join(root, "scripts"))
  .filter((f) => /^check-.*\.(cjs|mjs|js|py)$/.test(f))
  .filter((f) => !only || only.test(f))
  .sort()

const childEnv = { ...process.env, BASE_URL: base, NEXT_TELEMETRY_DISABLED: "1" }
for (const k of Object.keys(childEnv)) {
  if (/^(DATABASE_URL|BETTER_AUTH_|GOOGLE_CLIENT_|RESEND_|EMAIL_FROM)/.test(k)) delete childEnv[k]
}

// Paths, user and host names never go into the summary (the repository is public).
const scrubs = [
  [root, "<repo>"],
  [os.homedir(), "~"],
  [os.tmpdir(), "<tmp>"],
  [os.userInfo().username, "<user>"],
  [os.hostname(), "<host>"],
].filter(([s]) => s && s.length > 2)
const scrub = (text) => scrubs.reduce((t, [s, r]) => t.split(s).join(r), text)

const ENV_PATTERNS = [
  /Cannot find module/,
  /MODULE_NOT_FOUND/,
  /ModuleNotFoundError/,
  /No module named/,
  /Executable doesn't exist/,
  /spawn \S+ ENOENT/,
  /ENOENT: no such file or directory, (open|stat|scandir) '[^']*fixtures/,
]

function run(file) {
  return new Promise((resolve) => {
    const cmd = file.endsWith(".py") ? python : process.execPath
    const argv = file.endsWith(".py") && file === "check-seo.py" ? [path.join("scripts", file), base] : [path.join("scripts", file)]
    const started = Date.now()
    const child = spawn(cmd, argv, { cwd: root, env: childEnv, stdio: ["ignore", "pipe", "pipe"], detached: true })
    let output = ""
    const keep = (b) => {
      output += b.toString()
      if (output.length > 200_000) output = output.slice(-100_000)
    }
    child.stdout.on("data", keep)
    child.stderr.on("data", keep)
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try { process.kill(-child.pid, "SIGKILL") } catch {}
    }, timeoutMs)
    child.on("close", (code) => {
      clearTimeout(timer)
      const durationMs = Date.now() - started
      let status = code === 0 ? "pass" : "fail"
      if (timedOut) status = "timeout"
      else if (status === "fail" && ENV_PATTERNS.some((p) => p.test(output))) status = "environment"
      const tail = scrub(output.trim()).split("\n").slice(-15).join("\n").slice(-3000)
      resolve({ status, durationMs, ...(status === "pass" ? {} : { tail }) })
    })
  })
}

async function waitFor(url, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try {
      const r = await fetch(url)
      if (r.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`server did not answer at ${url}`)
}

function browserVersion() {
  if (!process.env.CHROMIUM_PATH) return "playwright default chromium"
  const r = spawnSync(process.env.CHROMIUM_PATH, ["--version"], { encoding: "utf8" })
  return (r.stdout || "").trim() || "unknown"
}

// --serve: the server's output goes to a log in the system temp directory; if the server stops
// during the run it is started again before the next check, and the restart is recorded.
let server
const serverLog = path.join(os.tmpdir(), `run-checks-server-${process.pid}.log`)
const serverRestarts = []
async function startServer() {
  const port = new URL(base).port || "80"
  const log = fs.openSync(serverLog, "a")
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", port], {
    cwd: root, env: childEnv, stdio: ["ignore", log, log], detached: true,
  })
  await waitFor(`${base}/pad`, 60_000)
}
if (flag("serve")) {
  if (!fs.existsSync(path.join(root, ".next", "BUILD_ID"))) throw new Error("no production build: run `npm run build` first")
  await startServer()
  process.stderr.write(`server log: ${serverLog}\n`)
}
async function ensureServer(before) {
  if (!server || server.exitCode === null && server.signalCode === null) return
  serverRestarts.push({ before, exitCode: server.exitCode, signal: server.signalCode })
  process.stderr.write(`server stopped (${server.exitCode ?? server.signalCode}) before ${before}; restarting\n`)
  await startServer()
}

const results = {}
try {
  for (let r = 0; r < repeat; r++) {
    for (const [i, file] of scripts.entries()) {
      results[file] ??= { runs: [] }
      if (HELPERS[file]) {
        results[file].runs.push({ status: "not-run", reason: HELPERS[file] })
        continue
      }
      await ensureServer(file)
      const res = await run(file)
      results[file].runs.push(res)
      process.stderr.write(`[run ${r + 1}/${repeat}] ${String(i + 1).padStart(3)}/${scripts.length} ${res.status.padEnd(11)} ${(res.durationMs / 1000).toFixed(1).padStart(6)}s ${file}\n`)
    }
  }
} catch (error) {
  if (server) try { process.kill(-server.pid, "SIGTERM") } catch {}
  throw error
}

for (const r of Object.values(results)) {
  const statuses = [...new Set(r.runs.map((x) => x.status))]
  r.status = statuses.length === 1 ? statuses[0] : "unstable"
}
const counts = {}
for (const r of Object.values(results)) counts[r.status] = (counts[r.status] || 0) + 1

const git = (a) => spawnSync("git", a, { cwd: root, encoding: "utf8" }).stdout.trim()
// Some checks rewrite tracked evidence files (check-word-font-profiles.cjs writes fixtures/compatibility/a7-3-fonts).
// They are listed here and left for the reader to restore or commit on purpose.
const outRel = out ? path.relative(root, path.resolve(root, out)) : null
const modifiedTrackedFiles = git(["diff", "--name-only", "HEAD"]).split("\n").filter(Boolean)
  .filter((f) => f !== outRel && !f.startsWith("scripts/") && !["package.json", "README.md"].includes(f))
if (modifiedTrackedFiles.length) process.stderr.write(`warning: checks modified tracked files: ${modifiedTrackedFiles.join(", ")}\n`)
const summary = {
  commit: git(["rev-parse", "--short", "HEAD"]),
  dirty: git(["status", "--porcelain", "--", "app", "lib", "components"]) !== "",
  generatedAt: new Date().toISOString(),
  node: process.version,
  browser: browserVersion(),
  repeat,
  timeoutSeconds: timeoutMs / 1000,
  rule: "Compare only against a summary made with the same browser build; otherwise re-run the baseline at its commit with the current browser first. A check that passed in every baseline run and fails now is run twice more; it counts as a regression only if it fails both times (otherwise it is reported as flaky).",
  counts,
  serverRestarts,
  modifiedTrackedFiles,
  results,
}

if (out) fs.writeFileSync(path.resolve(root, out), JSON.stringify(summary, null, 2) + "\n")
console.log(JSON.stringify({ commit: summary.commit, browser: summary.browser, counts }, null, 2))

if (compare) {
  const before = JSON.parse(fs.readFileSync(path.resolve(root, compare), "utf8"))
  if (before.browser !== summary.browser) console.warn(`warning: baseline browser "${before.browser}" differs from "${summary.browser}"`)
  const candidates = Object.entries(before.results)
    .filter(([f, r]) => r.status === "pass" && results[f] && results[f].status !== "pass")
    .map(([f]) => f)
  const regressions = [], flaky = []
  for (const f of candidates) {
    await ensureServer(f)
    const first = await run(f)
    await ensureServer(f)
    const again = [first, await run(f)]
    if (again.every((x) => x.status !== "pass")) regressions.push(`${f}: pass → ${results[f].status}`)
    else flaky.push(f)
  }
  const fixed = Object.entries(before.results)
    .filter(([f, r]) => r.status !== "pass" && results[f]?.status === "pass")
    .map(([f]) => f)
  const missing = only ? [] : Object.keys(before.results).filter((f) => !results[f])
  console.log(JSON.stringify({ regressions, flaky, nowPassing: fixed, missing }, null, 2))
  if (regressions.length || missing.length) process.exitCode = 1
}

if (server) try { process.kill(-server.pid, "SIGTERM") } catch {}
