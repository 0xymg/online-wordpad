/* eslint-disable @typescript-eslint/no-require-imports */
/** The zoom slider's arithmetic and the ruler's margin limit (features.zoomSlider, features.rulerMargins). */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { fitZoom, sliderToZoom, stepZoom, zoomToSlider, ZOOM_MAX, ZOOM_MIN } = require("../lib/zoom-steps.ts");
const { clampMargin } = require("../lib/ruler-geometry.ts");

test("the slider puts 100 % in the middle and round-trips every whole percent", () => {
  assert.equal(zoomToSlider(100), 500);
  assert.equal(zoomToSlider(ZOOM_MIN), 0);
  assert.equal(zoomToSlider(ZOOM_MAX), 1000);
  for (let zoom = ZOOM_MIN; zoom <= ZOOM_MAX; zoom++) {
    if (Math.abs(zoom - 100) <= 3) continue;
    assert.equal(sliderToZoom(zoomToSlider(zoom)), zoom, `zoom ${zoom}`);
  }
  assert.equal(sliderToZoom(505), 100, "within 3 % of 100 snaps to 100");
});

test("− and + go to the next ten and stop at the ends", () => {
  assert.equal(stepZoom(87, 1), 90);
  assert.equal(stepZoom(87, -1), 80);
  assert.equal(stepZoom(90, 1), 100);
  assert.equal(stepZoom(90, -1), 80);
  assert.equal(stepZoom(ZOOM_MIN, -1), ZOOM_MIN);
  assert.equal(stepZoom(ZOOM_MAX, 1), ZOOM_MAX);
});

test("Fit gives the page width to the space, within the range", () => {
  assert.equal(fitZoom(1144, 794), 144);
  assert.equal(fitZoom(343, 794), 43);
  assert.equal(fitZoom(50, 794), ZOOM_MIN);
  assert.equal(fitZoom(9000, 794), ZOOM_MAX);
  assert.equal(fitZoom(0, 794), 100);
});

test("a margin stays within what the section accepts, on whole millimetres", () => {
  const page = { margins: { top: 1440, right: 1440, bottom: 1440, left: 1440 }, width: 11906, height: 16838, minWidth: 720, minHeight: 720 };
  const mm = 1440 / 25.4;
  assert.equal(clampMargin(page, "left", -500), 0);
  assert.equal(clampMargin(page, "left", 99999), 11906 - 1440 - 720);
  assert.equal(clampMargin(page, "bottom", 99999), 16838 - 1440 - 720);
  const value = clampMargin(page, "right", 2000);
  assert.ok(Math.abs(value / mm - Math.round(value / mm)) < 0.01, `${value} is whole millimetres`);
  // two columns with a 1.27 cm gap need 2 × 720 + 720 twips of text
  assert.equal(clampMargin({ ...page, minWidth: 2160 }, "left", 99999), 11906 - 1440 - 2160);
});
