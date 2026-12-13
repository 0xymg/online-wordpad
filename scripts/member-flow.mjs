#!/usr/bin/env node
// The signed-in path end to end, against a local production build and a throwaway local Postgres.
// The check suite runs as a guest only; this covers what the EditorHost hands to accounts:
// sign-in through the editor's dialog, moving guest documents into the account, autosave,
// version preview and restore, reload, preferences, rename, switching, delete and sign-out.
//
// It creates an account and deletes documents, so it refuses anything but localhost.
//
//   createdb -h 127.0.0.1 -p 55437 wordpad          # any empty local database
//   export DATABASE_URL=postgres://<user>@127.0.0.1:55437/wordpad
//   node scripts/member-flow.mjs --setup            # Better Auth tables + scripts/extra-schema.mjs
//   npm run build
//   env -u RESEND_API_KEY BETTER_AUTH_SECRET=$(openssl rand -hex 32) BETTER_AUTH_URL=http://localhost:3131 \
//     npx next start -p 3131 &                     # no mail provider: links go to the server log
//   node scripts/member-flow.mjs --base http://localhost:3131
//
// Needs playwright (PLAYWRIGHT_MODULE / CHROMIUM_PATH as for npm run check). Exits 1 if a step fails.
import path from "node:path"
import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const LOCAL = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])

const dbUrl = process.env.DATABASE_URL
if (!dbUrl) { console.error("DATABASE_URL is not set"); process.exit(2) }
if (!LOCAL.has(new URL(dbUrl).hostname)) { console.error(`refusing a non-local database (${new URL(dbUrl).hostname})`); process.exit(2) }

const pg = require("pg")
const pool = new pg.Pool({ connectionString: dbUrl })

if (args.includes("--setup")) {
  // Same options that shape the schema in lib/auth.ts: email + password, change email, delete user.
  const { getMigrations } = await import("better-auth/db/migration")
  const { runMigrations, toBeCreated, toBeAdded } = await getMigrations({
    database: pool,
    emailAndPassword: { enabled: true },
    user: { changeEmail: { enabled: true }, deleteUser: { enabled: true } },
    secret: "member-flow-setup-only-".padEnd(40, "x"),
  })
  await runMigrations()
  console.log(`auth tables: created ${toBeCreated.map((t) => t.table).join(", ") || "none"}; columns added to ${toBeAdded.map((t) => t.table).join(", ") || "none"}`)
  const extra = spawnSync(process.execPath, [path.join(root, "scripts/extra-schema.mjs")], { stdio: "inherit", env: process.env })
  await pool.end()
  process.exit(extra.status ?? 1)
}

const base = opt("base", process.env.BASE_URL || "http://localhost:3131").replace(/\/$/, "")
if (!LOCAL.has(new URL(base).hostname)) { console.error(`refusing a non-local server (${new URL(base).hostname})`); process.exit(2) }

const { chromium, request } = require(process.env.PLAYWRIGHT_MODULE || "playwright")
const { edtrMenu } = require("./lib/edtr-menu.cjs")
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })
const context = await browser.newContext({ viewport: { width: 1440, height: 950 } })
const page = await context.newPage()
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)) })

const email = `member-flow-${Date.now()}@example.test`
const password = "member-flow-password-123"
const results = []
const step = async (name, fn) => {
  try {
    const { ok, detail } = await fn()
    results.push({ step: name, ok, detail })
  } catch (e) {
    results.push({ step: name, ok: false, detail: `ERROR: ${String(e.message || e).split("\n")[0].slice(0, 200)}` })
  }
}
const q = async (sql, params) => (await pool.query(sql, params)).rows
const editor = () => page.locator(".editor-shell .ProseMirror")
const ready = async () => {
  await page.locator(".editor-shell .ProseMirror[contenteditable=true]").waitFor()
  await page.locator(".edtr-editor-loading").waitFor({ state: "detached", timeout: 30_000 }).catch(() => {})
  await page.waitForTimeout(800)
}
const onStartScreen = () => page.getByText("Start a new document").isVisible()
const goHome = async () => {
  await (await edtrMenu(page,'File')).click()
  await page.getByRole("menuitem", { name: "Home", exact: true }).click()
  await page.getByText("Start a new document").waitFor()
  await page.waitForTimeout(800)
}
const openVersionHistory = async () => {
  await (await edtrMenu(page,'File')).click()
  await page.getByRole("menuitem", { name: /Version history/ }).click()
  return page.getByRole("dialog")
}
const textOf = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()

let userId
await step("signUpApi", async () => {
  // Outside the page's cookie jar, so the page stays a guest until it signs in through the dialog.
  const api = await request.newContext()
  const r = await api.post(`${base}/api/auth/sign-up/email`, { data: { email, password, name: "Member Flow" }, headers: { origin: base } })
  await api.dispose()
  userId = (await q(`select id from "user" where email=$1`, [email]))[0]?.id
  return { ok: r.ok() && !!userId, detail: `status ${r.status()}` }
})

await step("guestTypes", async () => {
  await page.goto(`${base}/pad`); await ready()
  if (await onStartScreen()) { await page.getByText("Blank document", { exact: true }).click(); await ready() }
  await editor().click()
  await page.keyboard.type("GUEST-FLOW-TEXT")
  await page.waitForTimeout(2500)
  const stored = await page.evaluate(() => localStorage.getItem("wordpad-files") || "")
  return { ok: stored.includes("GUEST-FLOW-TEXT"), detail: "guest library in localStorage" }
})

await step("signInViaDialog", async () => {
  // The header folds away while typing; a fresh load shows it again.
  await page.reload(); await ready()
  await page.getByRole("button", { name: "Log in" }).first().click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("textbox", { name: "Email" }).fill(email)
  await dialog.getByLabel("Password", { exact: true }).fill(password)
  await dialog.locator("button[type=submit]").click()
  await page.getByRole("button", { name: "Account" }).first().waitFor({ timeout: 20_000 })
  await page.waitForTimeout(2500)
  return { ok: true, detail: "account button shown after the dialog's form" }
})

await step("guestMovedToAccount", async () => {
  const docs = await q(`select name, html from document where user_id=$1`, [userId])
  const moved = docs.some((d) => d.html.includes("GUEST-FLOW-TEXT"))
  const left = await page.evaluate(() => localStorage.getItem("wordpad-files"))
  return { ok: moved && left === null, detail: `documents ${docs.length}, guest text moved ${moved}, guest library cleared ${left === null}` }
})

let memberDocId
await step("typeAndAutosave", async () => {
  if (!(await onStartScreen())) await goHome()
  await page.getByText("Blank document", { exact: true }).click(); await ready()
  await editor().click()
  await page.keyboard.type("MEMBER-FLOW-TEXT")
  await page.waitForTimeout(2500)
  const hit = (await q(`select id, name, html from document where user_id=$1`, [userId])).filter((d) => d.html.includes("MEMBER-FLOW-TEXT"))
  memberDocId = hit[0]?.id
  return { ok: hit.length === 1, detail: `saved as "${hit[0]?.name ?? ""}"` }
})

await step("versionRow", async () => {
  const n = (await q(`select count(*)::int n from document_version where document_id=$1`, [memberDocId]))[0].n
  return { ok: n >= 1, detail: `versions ${n}` }
})

await step("reloadKeepsText", async () => {
  await page.reload()
  await Promise.race([page.locator(".editor-shell .ProseMirror[contenteditable=true]").waitFor(), page.getByText("Last used").waitFor()])
  await page.waitForTimeout(1500)
  if (await onStartScreen()) { await page.getByText("MEMBER-FLOW-TEXT", { exact: true }).first().click() }
  await ready()
  return { ok: (await editor().innerText()).includes("MEMBER-FLOW-TEXT"), detail: "text read back from the server" }
})

await step("versionRestoreAndPreview", async () => {
  // The only version is the blank one taken when the document was created. Restoring it saves the
  // current text as a new version first; previewing and restoring that one brings the text back.
  const versions = async () => q(`select html from document_version where document_id=$1 order by created_at desc`, [memberDocId])
  let dialog = await openVersionHistory()
  await dialog.getByRole("button", { name: "Restore" }).first().click()
  await page.waitForTimeout(2500)
  const afterFirst = (await editor().innerText()).includes("MEMBER-FLOW-TEXT")
  const saved = await versions()
  dialog = await openVersionHistory()
  await dialog.getByRole("button", { name: "now" }).first().click()
  const preview = dialog.locator(".version-preview")
  await preview.waitFor({ timeout: 10_000 })
  const shown = textOf(await preview.innerHTML())
  await dialog.getByRole("button", { name: "Restore" }).first().click()
  await page.waitForTimeout(2500)
  const back = (await editor().innerText()).includes("MEMBER-FLOW-TEXT")
  const stored = (await q(`select html from document where id=$1`, [memberDocId]))[0].html.includes("MEMBER-FLOW-TEXT")
  const ok = !afterFirst && saved.length >= 2 && saved[0].html.includes("MEMBER-FLOW-TEXT") && shown.includes("MEMBER-FLOW-TEXT") && back && stored
  return { ok, detail: `blank restored ${!afterFirst}; versions ${saved.length}; preview "${shown.slice(0, 30)}"; text back ${back}; saved ${stored}` }
})

await step("preferencesSave", async () => {
  const theme = async () => (await q(`select metadata from "user" where id=$1`, [userId]))[0]?.metadata?.theme
  await page.getByRole("button", { name: "Toggle dark mode" }).click()
  await page.waitForTimeout(3000)
  const dark = await theme()
  await page.getByRole("button", { name: "Toggle dark mode" }).click()
  await page.waitForTimeout(3000)
  const light = await theme()
  return { ok: dark === "dark" && light === "light", detail: `theme ${dark} then ${light}` }
})

// wordpad.info shows its menu row over the grouped toolbar (a phone folds the menus under ☰),
// with or without the toolbar. A member's hidden toolbar is saved and stays hidden after a reload.
await step("hiddenToolbarReload", async () => {
  const layout = () => page.evaluate(() => ({
    button: !!document.querySelector("[data-edtr-menu]"),
    row: [...document.querySelectorAll("[role=menubar] [role=menuitem]")].some((e) => e.textContent === "View" && e.getClientRects().length > 0),
    toolbar: !!document.querySelector("[data-edtr-toolbar=grouped]"),
    tabs: !!document.querySelector("[role=tablist]"),
  }))
  const toggle = async () => {
    await (await edtrMenu(page, "View")).click()
    await page.getByRole("menuitemcheckbox", { name: /Toolbar/ }).first().click()
    await page.waitForTimeout(3000)
  }
  const stored = async () => (await q(`select metadata from "user" where id=$1`, [userId]))[0]?.metadata?.toolbar
  const seen = []
  let ok = true
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const phone = width < 640
    const menus = (l) => l.button === phone && l.row === !phone && !l.tabs
    const start = await layout()
    await toggle()
    const off = await layout(), savedOff = await stored()
    await page.reload(); await ready(); await page.waitForTimeout(1500)
    const reloaded = await layout()
    await toggle()
    const on = await layout(), savedOn = await stored()
    ok &&= [start, off, reloaded, on].every(menus) && start.toolbar && !off.toolbar && savedOff === false
      && !reloaded.toolbar && on.toolbar && savedOn === true
    seen.push(`${width}: toolbar ${start.toolbar}→${off.toolbar}→reload ${reloaded.toolbar}→${on.toolbar}, menus ${phone ? "☰" : "row"} ${[start, off, reloaded, on].every(menus)}, saved ${savedOff}/${savedOn}`)
  }
  await page.setViewportSize({ width: 1440, height: 950 })
  return { ok, detail: seen.join("; ") }
})

await step("rename", async () => {
  const input = page.locator("input[data-document-title]")
  await input.click(); await input.fill("Flow Renamed"); await input.press("Enter")
  await page.waitForTimeout(2000)
  const name = (await q(`select name from document where id=$1`, [memberDocId]))[0]?.name
  return { ok: name === "Flow Renamed", detail: `name in db "${name}"` }
})

await step("secondDocAndSwitch", async () => {
  await goHome()
  await page.getByText("Blank document", { exact: true }).click(); await ready()
  await editor().click()
  await page.keyboard.type("SECOND-FLOW-DOC")
  await page.waitForTimeout(2500)
  await goHome()
  await page.getByText("Flow Renamed", { exact: true }).first().click(); await ready()
  const text = await editor().innerText()
  const second = (await q(`select count(*)::int n from document where user_id=$1 and html like '%SECOND-FLOW-DOC%'`, [userId]))[0].n
  return { ok: second === 1 && text.includes("MEMBER-FLOW-TEXT") && !text.includes("SECOND-FLOW-DOC"), detail: `second saved ${second === 1}; switch back shows the first` }
})

await step("delete", async () => {
  await goHome()
  await page.getByRole("button", { name: /^Delete SECOND-FLOW-DOC/ }).first().click()
  await page.getByRole("button", { name: "Delete permanently" }).click()
  await page.waitForTimeout(2000)
  const left = (await q(`select name from document where user_id=$1 order by created_at`, [userId])).map((r) => r.name)
  const orphans = (await q(`select count(*)::int n from document_version v where v.user_id=$1 and not exists (select 1 from document d where d.id=v.document_id)`, [userId]))[0].n
  return { ok: !left.some((n) => n.includes("SECOND")) && orphans === 0, detail: `left: ${left.join(", ")}; orphan versions ${orphans}` }
})

await step("signOut", async () => {
  await page.goto(`${base}/pad`); await page.waitForTimeout(2500)
  if (await onStartScreen()) { await page.getByText("Flow Renamed", { exact: true }).first().click(); await ready() }
  await page.getByRole("button", { name: "Account" }).first().click()
  await page.getByRole("button", { name: "Log out" }).or(page.getByRole("menuitem", { name: "Log out" })).first().click()
  await page.waitForTimeout(2000)
  const session = await page.request.get(`${base}/api/auth/get-session`).then((r) => r.text())
  const account = await page.getByRole("button", { name: "Account" }).count()
  return { ok: account === 0 && session.trim() === "null", detail: `account buttons ${account}; session ${session.slice(0, 20)}` }
})

await browser.close()
await pool.end()
const failed = results.filter((r) => !r.ok)
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.step.padEnd(26)} ${r.detail}`)
const known = /status of 404/
const other = [...new Set(errors)].filter((e) => !known.test(e))
console.log(`console errors: ${errors.length} (${other.length} other than 404s)${other.length ? "\n  " + other.slice(0, 8).join("\n  ") : ""}`)
process.exit(failed.length ? 1 : 0)
