/* eslint-disable @typescript-eslint/no-require-imports */
/** wordpad.info's bar (features.compactToolbar): the menu row on top (File, Edit, View, Insert,
 *  Format, Table, Help as drop-down menus), under it two rows of small controls in named groups,
 *  Insert's commands among them, no tabs. A phone folds the menus under ☰ and scrolls the groups
 *  sideways, so the bar stays two rows high. Desktop, tablet, phone and Arabic. */
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = process.env.BASE_URL || "http://localhost:3107";
const MENUS = ["File", "Edit", "View", "Insert", "Format", "Table", "Help"];

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    for (const width of [1280, 768, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = []; page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base + "/pad"); await page.locator(".ProseMirror").waitFor();
      const bar = page.locator("[data-edtr-toolbar=grouped]");
      await bar.waitFor();
      assert.equal(await page.locator("[role=tablist]").count(), 0, `${width}px: no tabs`);
      // Home sits by the EDTRDocs name in the title bar, not in the menu row
      assert.equal(await page.locator(".editor-title-bar button[aria-label^=Home]").count(), 1, `${width}px: Home by the name`);
      assert.equal(await page.locator("[data-edtr-menu-row] button[aria-label^=Home]").count(), 0, `${width}px: no Home in the menu row`);

      // two rows high at every width: wider than the screen, the groups scroll instead of wrapping
      const box = await bar.boundingBox();
      assert.ok(box.height >= 70 && box.height <= 90, `${width}px: bar ${box.height}px high`);
      const groups = await bar.locator(":scope > div").evaluateAll((els) => els.filter((e) => e.querySelector("span")).map((e) => e.lastElementChild?.textContent?.trim()));
      for (const name of ["History", "Font", "Paragraph", "Insert"]) assert.ok(groups.includes(name), `${width}px: group ${name} (${groups.join(", ")})`);
      for (const name of ["Text box", "Date & time", "Table of contents…", "Symbol", "Header & footer…"])
        assert.equal(await bar.getByRole("button", { name, exact: true }).count(), 1, `${width}px: Insert's ${name} in the bar`);

      if (width >= 640) {
        const row = page.locator("[data-edtr-menu-row] [role=menubar] > [role=menuitem]");
        assert.deepEqual((await row.allTextContents()).map((t) => t.trim()), MENUS, `${width}px: the menu row`);
        assert.equal(await page.locator("[data-edtr-menu]").count(), 0, `${width}px: no menu button`);
        const rowBox = await page.locator("[data-edtr-menu-row]").boundingBox();
        assert.ok(rowBox.y + rowBox.height <= box.y, `${width}px: the menu row is over the toolbar`);
        // a menu drops down from its name
        await row.filter({ hasText: /^File$/ }).click();
        const menu = page.locator("[role=menu][data-state=open]");
        await menu.waitFor();
        const items = (await menu.locator("[role^=menuitem]").allTextContents()).map((t) => t.trim());
        assert.ok(items.some((t) => t.startsWith("Save now")), `${width}px: File has Save now (${items.join(" | ")})`);
        const fileBox = await row.filter({ hasText: /^File$/ }).boundingBox(), menuBox = await menu.boundingBox();
        assert.ok(menuBox.y >= fileBox.y + fileBox.height - 1, `${width}px: File's menu opens below it`);
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => !document.querySelector("[role=menu][data-state=open]"));
      } else {
        // the row holds the one menu button, no menu names
        const triggers = await page.locator("[data-edtr-menu-row] [role=menubar] > [role=menuitem]").evaluateAll((els) => els.map((e) => (e.hasAttribute("data-edtr-menu") ? "☰" : e.textContent.trim())));
        assert.deepEqual(triggers, ["☰"], `phone: only the menu button in the row (${triggers.join(" | ")})`);
        await page.locator("[data-edtr-menu]").click();
        const menu = page.locator("[role=menu][data-state=open]");
        await menu.waitFor();
        assert.deepEqual((await menu.locator(":scope > [role=menuitem]").allTextContents()).map((t) => t.trim()), MENUS, "phone: the menus under ☰");
        await page.keyboard.press("Escape");
        const scroll = await bar.evaluate((e) => ({ scroll: e.scrollWidth, client: e.clientWidth }));
        assert.ok(scroll.scroll > scroll.client, "phone: the groups scroll sideways");
      }
      // Insert's own commands work from the bar
      await page.locator(".ProseMirror").click();
      const year = String(new Date().getFullYear());
      const before = (await page.locator(".ProseMirror").innerText()).split(year).length;
      await bar.getByRole("button", { name: "Date & time", exact: true }).click();
      await page.waitForFunction(([y, n]) => document.querySelector(".ProseMirror").innerText.split(y).length > n, [year, before]);
      assert.deepEqual(errors, []);
      await page.close();
    }

    // Arabic: the menu row and the groups run right to left
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.context().addCookies([{ name: "wordpad-locale", value: "ar", url: base }]);
    await page.goto(base + "/pad"); await page.locator(".ProseMirror").waitFor();
    await page.waitForFunction(() => document.documentElement.dir === "rtl");
    const first = await page.locator("[data-edtr-menu-row] [role=menubar] > [role=menuitem]").first();
    assert.equal((await first.innerText()).trim(), "ملف");
    const firstBox = await first.boundingBox(), lastBox = await page.locator("[data-edtr-menu-row] [role=menubar] > [role=menuitem]").last().boundingBox();
    assert.ok(firstBox.x > lastBox.x, "right to left: File on the right");
    const h = (await page.locator("[data-edtr-toolbar=grouped]").boundingBox()).height;
    assert.ok(h <= 90, `Arabic bar ${h}px high`);
    console.log("grouped toolbar: menu row, two rows, Insert inside, at 1280, 768 and 390 px and in Arabic");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
