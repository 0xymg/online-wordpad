#!/usr/bin/env node
// The editor's language end to end, against a local production build: switching in the editor (strings,
// cookie, <html lang>, text-box labels that live outside React), reload, the URL-fixed /ar page (right to
// left, carried into /pad, and leaving the URL when its visitor picks another language) and, with a
// throwaway local Postgres, the language saved with an account applying in a fresh browser.
// The check suite does not cover these.
//
//   npm run build && npx next start -p 3131 &
//   node scripts/locale-flow.mjs --base http://localhost:3131
//   # with DATABASE_URL set (see scripts/member-flow.mjs for the setup), the signed-in steps run too
//
// It creates an account when DATABASE_URL is set, so it refuses anything but localhost.
// Needs playwright (PLAYWRIGHT_MODULE / CHROMIUM_PATH as for npm run check). Exits 1 if a step fails.
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const LOCAL = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])
const base = opt("base", process.env.BASE_URL || "http://localhost:3131").replace(/\/$/, "")
if (!LOCAL.has(new URL(base).hostname)) { console.error(`refusing a non-local server (${new URL(base).hostname})`); process.exit(2) }
const dbUrl = process.env.DATABASE_URL
if (dbUrl && !LOCAL.has(new URL(dbUrl).hostname)) { console.error(`refusing a non-local database (${new URL(dbUrl).hostname})`); process.exit(2) }

const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright")
const { edtrMenu } = require("./lib/edtr-menu.cjs")
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })
const results = []
const errors = []
const step = async (name, fn) => {
  try { const { ok, detail } = await fn(); results.push({ name, ok, detail }) }
  catch (e) { results.push({ name, ok: false, detail: "ERROR " + String(e.message || e).split("\n")[0].slice(0, 160) }) }
}
const fresh = async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: "en-US" })
  const page = await context.newPage()
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) errors.push(m.text().slice(0, 160)) })
  return { context, page }
}
const ready = async (page) => {
  await page.locator(".editor-shell .ProseMirror[contenteditable=true]").waitFor()
  await page.locator(".edtr-editor-loading").waitFor({ state: "detached", timeout: 30_000 }).catch(() => {})
  await page.waitForTimeout(800)
}
const cookie = async (context) => (await context.cookies()).find((c) => c.name === "wordpad-locale")?.value
const html = async (page) => page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }))
const box = { text: "BOX", position: "page", x: 130, y: 220, width: "250px", height: 132, layer: 1, textPlane: "front", fontSize: 14, fontFamily: "Calibri, Carlito, Arial, sans-serif", color: "#123456", background: "#ffffff", borderColor: "#666666", padding: 8 }
const boxHtml = `<p>Locale fixture</p><p>Anchor <span data-edtr-textbox="${JSON.stringify(box).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></span> after.</p>`

// 1. /pad English → Türkçe in the editor, cookie + <html lang>, text box labels follow live, reload keeps it.
{
  const { context, page } = await fresh()
  await page.addInitScript((h) => {
    if (!localStorage.getItem("wordpad-files")) {
      localStorage.setItem("wordpad-files", JSON.stringify([{ id: "loc", name: "Locale", html: h }]))
      localStorage.setItem("wordpad-active", "loc")
    }
  }, boxHtml)
  await step("padStartsEnglish", async () => {
    await page.goto(`${base}/pad`); await ready(page)
    const file = await (await edtrMenu(page,'File')).count()
    const move = await page.locator(".pm-textbox-move").first().getAttribute("aria-label")
    return { ok: file === 1 && move === "Move text box", detail: `File menu ${file}; text box move "${move}"; html ${JSON.stringify(await html(page))}` }
  })
  await step("switchToTurkishInEditor", async () => {
    await page.getByRole("combobox", { name: "Language" }).first().click()
    await page.getByRole("option", { name: "Türkçe" }).click()
    await (await edtrMenu(page,'Dosya')).waitFor({ timeout: 10_000 })
    await page.waitForTimeout(500)
    const move = await page.locator(".pm-textbox-move").first().getAttribute("aria-label")
    const h = await html(page)
    return { ok: move === "Metin kutusunu taşı" && h.lang === "tr" && (await cookie(context)) === "tr", detail: `text box move "${move}"; html ${JSON.stringify(h)}; cookie ${await cookie(context)}` }
  })
  await step("reloadKeepsTurkish", async () => {
    await page.reload(); await ready(page)
    const dosya = await (await edtrMenu(page,'Dosya')).count()
    const move = await page.locator(".pm-textbox-move").first().getAttribute("aria-label")
    return { ok: dosya === 1 && move === "Metin kutusunu taşı", detail: `Dosya ${dosya}; move "${move}"; html ${JSON.stringify(await html(page))}` }
  })
  await context.close()
}

// 2. /ar is Arabic, right to left; picking English there lands on "/"; /ar then /pad carries Arabic.
{
  const { context, page } = await fresh()
  await step("arIsArabicRtl", async () => {
    await page.goto(`${base}/ar`); await page.waitForTimeout(2000)
    const h = await html(page)
    return { ok: h.lang === "ar" && h.dir === "rtl", detail: JSON.stringify(h) }
  })
  await step("arToPadCarriesArabic", async () => {
    await page.goto(`${base}/pad`); await ready(page)
    const h = await html(page)
    // The menu opens with the Arabic File entry; the English one must not be among its entries.
    const arabicFile = await (await edtrMenu(page, "ملف")).count()
    const fileAr = await page.getByRole("menuitem", { name: "File", exact: true }).filter({ visible: true }).count()
    await page.keyboard.press("Escape")
    return { ok: h.lang === "ar" && h.dir === "rtl" && arabicFile === 1 && fileAr === 0 && (await cookie(context)) === "ar", detail: `${JSON.stringify(h)}; Arabic File menu ${arabicFile}; English File menu ${fileAr}; cookie ${await cookie(context)}` }
  })
  await step("leavingArOnSwitch", async () => {
    await page.goto(`${base}/ar`); await page.waitForTimeout(2000)
    await page.getByRole("combobox", { name: "اللغة" }).click()
    await page.getByRole("option", { name: /English/ }).click()
    await page.waitForURL((u) => u.pathname === "/", { timeout: 10_000 })
    await page.waitForTimeout(1500)
    const h = await html(page)
    return { ok: new URL(page.url()).pathname === "/" && h.lang === "en" && h.dir === "ltr", detail: `url ${new URL(page.url()).pathname}; ${JSON.stringify(h)}; cookie ${await cookie(context)}` }
  })
  await context.close()
}

// 3. Signed in: the language saved with the account applies in a fresh browser.
if (dbUrl) {
  const pg = require("pg")
  const pool = new pg.Pool({ connectionString: dbUrl })
  const email = `locale-${Date.now()}@example.test`, password = "locale-flow-password-123"
  {
    const { context, page } = await fresh()
    await step("accountSavesLocale", async () => {
      const r = await page.request.post(`${base}/api/auth/sign-up/email`, { data: { email, password, name: "Locale Flow" }, headers: { origin: base } })
      await page.goto(`${base}/pad`); await page.waitForTimeout(2500)
      if (await page.getByText("Start a new document").isVisible()) { await page.getByText("Blank document", { exact: true }).click() }
      await ready(page)
      await page.getByRole("combobox", { name: "Language" }).first().click()
      await page.getByRole("option", { name: "Türkçe" }).click()
      await (await edtrMenu(page,'Dosya')).waitFor({ timeout: 10_000 })
      await page.waitForTimeout(3000)
      const m = (await pool.query(`select metadata from "user" where email=$1`, [email])).rows[0]?.metadata
      return { ok: r.ok() && m?.locale === "tr", detail: `metadata.locale ${m?.locale}` }
    })
    await context.close()
  }
  {
    const { context, page } = await fresh()
    await step("freshBrowserGetsAccountLocale", async () => {
      await page.request.post(`${base}/api/auth/sign-in/email`, { data: { email, password }, headers: { origin: base } })
      await page.goto(`${base}/pad`); await page.waitForTimeout(3000)
      const turkishStart = await page.getByText("Boş belge", { exact: true }).count()
      if (turkishStart) { await page.getByText("Boş belge", { exact: true }).click() }
      await ready(page)
      await (await edtrMenu(page,'Dosya')).waitFor({ timeout: 15_000 })
      return { ok: true, detail: `Turkish after sign-in; cookie ${await cookie(context)}; ${JSON.stringify(await html(page))}` }
    })
    await context.close()
  }
  await pool.end()
}

await browser.close()
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.name.padEnd(30)} ${r.detail}`)
console.log(`console errors other than 404s: ${errors.length}${errors.length ? "\n  " + [...new Set(errors)].slice(0, 6).join("\n  ") : ""}`)
process.exit(results.some((r) => !r.ok) ? 1 : 0)
