import { test } from "node:test";
import assert from "node:assert/strict";
import { insertionIndex, insertOnLine, reversed, segmentDistance } from "../js/edit.js";
import { toUnit, formatDistance, unitLabel } from "../js/units.js";

const C = [[21.285, -157.84], [21.285, -157.805], [21.24, -157.77], [21.28, -157.73]].map(([lat, lon]) => ({ lat, lon }));

test("distance to a segment: beside it, and past its end", () => {
  const a = { lat: 0, lon: 0 };
  const b = { lat: 0, lon: 0.01 };
  assert.ok(Math.abs(segmentDistance({ lat: 0.001, lon: 0.005 }, a, b) - 111.2) < 0.5);
  assert.ok(Math.abs(segmentDistance({ lat: 0, lon: 0.011 }, a, b) - 111.2) < 0.5);
});

test("a point tapped on a leg goes between that leg's ends", () => {
  assert.equal(insertionIndex(C, { lat: 21.2851, lon: -157.82 }), 1);
  assert.equal(insertionIndex(C, { lat: 21.262, lon: -157.787 }), 2);
  assert.equal(insertionIndex(C, { lat: 21.26, lon: -157.75 }), 3);
  const out = insertOnLine(C, { lat: 21.262, lon: -157.787 });
  assert.equal(out.length, 5);
  assert.deepEqual(out[2], { lat: 21.262, lon: -157.787 });
  assert.equal(C.length, 4, "the old list is unchanged");
});

test("with fewer than 2 points an inserted point goes at the end", () => {
  assert.equal(insertionIndex([], { lat: 1, lon: 1 }), 0);
  assert.equal(insertionIndex([C[0]], { lat: 1, lon: 1 }), 1);
});

test("reverse swaps start and finish and leaves the old list alone", () => {
  const r = reversed(C);
  assert.deepEqual(r, [C[3], C[2], C[1], C[0]]);
  assert.notEqual(r, C);
  assert.deepEqual(reversed(r), C);
});

test("units: kilometres, nautical miles and miles", () => {
  assert.equal(toUnit(1852, "nm"), 1);
  assert.equal(toUnit(1609.344, "mi"), 1);
  assert.equal(formatDistance(1234, "km"), "1.23 km");
  assert.equal(formatDistance(1852, "nm"), "1.00 NM");
  assert.equal(formatDistance(1609.344 * 2.5, "mi"), "2.50 mi");
  assert.equal(formatDistance(1000, "furlongs"), "1.00 km");
  assert.equal(unitLabel("nm"), "NM");
});
