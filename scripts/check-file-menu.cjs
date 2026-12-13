/* eslint-disable @typescript-eslint/no-require-imports */
/** The one-row toolbar's File: a menu that drops down from the start of the tab row (as in Word),
 *  not a tab that swaps the row for a strip of File commands. Desktop, phone (the Export submenu
 *  opens over the menu, inside the screen) and Arabic (right to left). */
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = process.env.BASE_URL || "http://localhost:3107";
const rects = (page) => page.locator("[role=menu]").evaluateAll((menus) =>
  menus.filter((m) => m.getAttribute("data-state") === "open").map((m) => { const r = m.getBoundingClientRect(); return { left: r.left, right: r.right }; }));

async function openFile(page) {
  const file = page.locator("[data-edtr-file-menu]");
  await file.waitFor();
  await file.click();
  await page.locator("[role=menu][data-state=open]").first().waitFor();
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    for (const { width, height } of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = []; page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base + "/pad"); await page.locator(".ProseMirror").waitFor();

      // File is no tab: the tab list holds Home, Insert, Layout and View
      assert.deepEqual(await page.locator("[role=tablist] [role=tab]").allTextContents(), ["Home", "Insert", "Layout", "View"]);
      assert.equal(await page.locator("[data-edtr-file-menu]").getAttribute("role"), null);
      const row = await page.locator("[data-edtr-toolbar=row]").innerText();

      await openFile(page);
      const items = await page.locator("[role=menu][data-state=open] [role^=menuitem]").allTextContents();
      for (const name of ["Home", "Open…", "Save now", "Version history…", "Rename…", "Export", "Print", "Delete this document"])
        assert.ok(items.some((text) => text.trim() === name), `${width}px: File menu has ${name} (${items.join(" | ")})`);
      assert.equal(await page.locator("[role=tablist] [aria-selected=true]").innerText(), "Home", "opening File changes no tab");
      assert.equal(await page.locator("[data-edtr-toolbar=row]").innerText(), row, "opening File leaves the command row as it was");

      // Export opens inside the screen; on a phone over the File menu
      await page.getByRole("menuitem", { name: "Export", exact: true }).click();
      await page.getByRole("menuitem", { name: "Word (.docx)", exact: true }).waitFor();
      const [menu, sub] = await rects(page);
      assert.ok(sub.left >= 0 && sub.right <= width, `${width}px: Export submenu inside the screen (${JSON.stringify(sub)})`);
      if (width < 640) assert.ok(sub.left >= menu.left && sub.left < menu.right, `${width}px: Export opens over the File menu`);

      // Escape twice: the menus close and the text has the focus again
      await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("[role=menu][data-state=open]"));
      // the focus moves once the menu's exit animation ends
      await page.waitForFunction(() => !!document.activeElement?.closest(".ProseMirror"), null, { timeout: 3000 })
        .catch(() => assert.fail(`${width}px: focus back in the text`));

      // The print credit toggles in place, the menu stays open
      await openFile(page);
      const credit = page.getByRole("menuitemcheckbox", { name: "Print title, date & site credit" });
      const before = await credit.getAttribute("aria-checked");
      await credit.click();
      assert.notEqual(await credit.getAttribute("aria-checked"), before);
      await credit.click();
      assert.equal(await credit.getAttribute("aria-checked"), before);
      await page.keyboard.press("Escape");
      assert.deepEqual(errors, []);
      await page.close();
    }

    // Arabic: File (ملف) first on the right, the menus inside the screen
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(base + "/pad"); await page.locator(".ProseMirror").waitFor();
    await page.getByRole("combobox", { name: "Language" }).click();
    await page.getByRole("option", { name: "العربية" }).click();
    await page.waitForFunction(() => document.documentElement.dir === "rtl");
    assert.equal((await page.locator("[data-edtr-file-menu]").innerText()).trim(), "ملف");
    const fileBox = await page.locator("[data-edtr-file-menu]").boundingBox(), tabBox = await page.locator("[role=tablist]").boundingBox();
    assert.ok(fileBox.x > tabBox.x, "right to left: File before the tabs, on their right");
    await openFile(page);
    await page.locator("[role=menu][data-state=open] [aria-haspopup=menu]").click();
    await page.waitForFunction(() => document.querySelectorAll("[role=menu][data-state=open]").length === 2);
    for (const r of await rects(page)) assert.ok(r.left >= 0 && r.right <= 1280, `rtl menu inside the screen (${JSON.stringify(r)})`);
    console.log("file menu: dropdown at 1280 and 390 px and in Arabic");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
