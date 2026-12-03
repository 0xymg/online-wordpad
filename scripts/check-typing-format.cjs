/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
  });
  try {
    const page = await browser.newPage({ locale: "en-US", viewport: { width: 1400, height: 900 } });
    await page.goto((process.env.BASE_URL || "http://localhost:3107") + "/pad");
    const editor = page.locator('.pm-page .ProseMirror[contenteditable="true"]').first();
    await editor.click();
    const picker = page.getByRole("combobox", { name: "Font size", exact: true });
    async function chooseSize(points) {
      await picker.click();
      await page.getByRole("option", { name: String(points), exact: true }).click();
      await page.locator('[data-slot="select-content"]').waitFor({ state: "detached" });
      assert.ok(await editor.evaluate(el => el === document.activeElement));
    }

    await chooseSize(36);
    assert.equal(await editor.locator("p").first().evaluate(p => getComputedStyle(p).fontSize), "48px");
    await page.keyboard.type("AB");
    await chooseSize(9);
    assert.equal(await editor.locator(".edtr-typing-caret").evaluate(el => getComputedStyle(el).height), "12px");
    await page.keyboard.type("C");
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Shift+ArrowLeft");
    await page.waitForFunction(() => document.querySelector('[aria-label="Font size"]')?.textContent.includes("—"));
    await chooseSize(18);
    assert.equal(await page.evaluate(() => getSelection().toString()), "BC");
    await page.keyboard.type("X");
    assert.equal(await editor.textContent(), "AX");
    const sizes = await editor.locator("p").first().evaluate(p => {
      const result = {};
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) result[walker.currentNode.textContent] = getComputedStyle(walker.currentNode.parentElement).fontSize;
      return result;
    });
    assert.deepEqual(sizes, { A: "48px", X: "24px" });
    await page.keyboard.press("Enter");
    await page.keyboard.type("next");
    await page.waitForFunction(() => document.querySelector('[aria-label="Font size"]')?.textContent === "18");
    for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.type('"');
    assert.equal(await editor.locator("p").last().textContent(), "“");
    await page.keyboard.press("Shift+ArrowLeft");
    const color = page.getByRole("button", { name: "Text color", exact: true });
    const hex = page.getByRole("textbox", { name: "Text color (HEX)", exact: true });
    await color.click();
    await hex.fill("");
    await hex.pressSequentially("19acdf");
    assert.equal(await hex.inputValue(), "19acdf");
    assert.ok(await hex.evaluate(el => el === document.activeElement));
    await hex.press("Enter");
    await page.locator('[data-slot="popover-content"]').waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => getSelection().toString()), "“");
    await color.click();
    assert.equal(await hex.inputValue(), "19acdf");
    await hex.press("Escape");
    console.log("PASS caret sizing, toolbar focus, mixed selection, replacement and paragraph continuation");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
