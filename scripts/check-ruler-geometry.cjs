/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { centerImageOnSheet, indentFromPosition, indentPosition, rulerTicks, TWIPS_PER_CM } = require("../lib/ruler-geometry.ts");

test("ruler ticks stay tied to the content origin at both zooms and in RTL", () => {
  for (const zoom of [1, .5]) {
    const cm = TWIPS_PER_CM / 15 * zoom;
    const origin = cm * 2.54;
    const ltr = rulerTicks(21 * cm, cm, origin);
    const rtl = rulerTicks(21 * cm, cm, origin, true);
    assert.equal(ltr.find(tick => tick.value === 0).position, origin);
    assert.ok(Math.abs((ltr.find(tick => tick.value === 2).position - origin) - 2 * cm) < 1e-8);
    assert.equal(rtl.find(tick => tick.value === -2).position, ltr.find(tick => tick.value === 2).position);
    assert.ok(ltr.every(({ position }) => position >= 0 && position <= 21 * cm));
    assert.deepEqual(ltr.filter(({ label }) => label).slice(0, 3).map(({ value }) => value), zoom === 1 ? [-2, -1, 0] : [-2, 0, 2]);
  }
});

test("indent handles map physical sides and first-line offsets in either direction", () => {
  const values = { left: 300, right: 750, firstLine: -120 };
  for (const zoom of [1, .5]) {
    const cssPixelsPerTwip = zoom / 15;
    for (const direction of ["ltr", "rtl"]) {
      const g = {
        originClientX: direction === "ltr" ? 100 : 100 + 9000 * cssPixelsPerTwip,
        direction, cssPixelsPerTwip, availableWidthTwips: 9000 - (direction === "ltr" ? values.right : values.left),
      };
      for (const key of ["left", "right", "firstLine"]) {
        const start = indentPosition(g, values, key);
        assert.equal(indentFromPosition(g, values, key, start), values[key]);
        const actual = indentFromPosition(g, values, key, start + 120 * cssPixelsPerTwip);
        assert.equal(actual, values[key] + 120 * (key === "right" || (key === "firstLine" && direction === "rtl") ? -1 : 1));
      }
    }
  }
});

test("image alignment snaps independently on each axis at the current zoom", () => {
  const place = (x, y, scale = 1, allowed = true) => centerImageOnSheet(x, y, 160, 120, 800, 1120, scale, allowed);
  assert.deepEqual(place(324, 490), { x: 320, y: 490, snapX: true, snapY: false });
  assert.deepEqual(place(340, 497), { x: 340, y: 500, snapX: false, snapY: true });
  assert.deepEqual(place(330, 510, .5), { x: 320, y: 500, snapX: true, snapY: true });
  assert.deepEqual(place(323, 502, 1, false), { x: 323, y: 502, snapX: false, snapY: false });
  assert.deepEqual(place(-10, 1120), { x: 0, y: 1000, snapX: false, snapY: false });
  assert.deepEqual(centerImageOnSheet(0, 0, 800, 1200, 800, 1120, 1, true), { x: 0, y: 0, snapX: true, snapY: false });
});
