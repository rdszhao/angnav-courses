import { test } from "node:test";
import assert from "node:assert/strict";
import { encodePoints, decodePoints, courseToHash, courseFromHash, courseFromText, MAX_LINK_POINTS, MAX_HASH_CHARS } from "../js/share.js";
import { snap } from "../js/format.js";

const C = [[21.285, -157.84], [21.285, -157.805], [21.24, -157.77], [21.28, -157.73]].map(([lat, lon]) => ({ lat, lon }));

test("points survive a round trip through the link text exactly", () => {
  assert.deepEqual(decodePoints(encodePoints(C)), C);
});

test("the link text is URL-safe", () => {
  const extremes = [{ lat: 90, lon: 180 }, { lat: -90, lon: -180 }, { lat: 0.00001, lon: -0.00001 }, { lat: 0, lon: 0 }];
  const s = encodePoints(extremes);
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodePoints(s), extremes);
});

test("random courses round trip, including across the antimeridian", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 50; k++) {
    const pts = Array.from({ length: 1 + Math.floor(rnd() * 40) }, () => snap({ lat: rnd() * 180 - 90, lon: rnd() * 360 - 180 }));
    assert.deepEqual(decodePoints(encodePoints(pts)), pts);
  }
});

test("a course link carries only the points, and opens them", () => {
  const hash = courseToHash({ points: C });
  assert.match(hash, /^p=[A-Za-z0-9_-]+$/);
  assert.deepEqual(courseFromHash(`#${hash}`), { course: { points: C } });
});

test("an older link with a name opens its points; the name is ignored", () => {
  assert.deepEqual(courseFromHash(`#n=Kailua%20%26%20back&p=${encodePoints(C)}`), { course: { points: C } });
});

test("a hash that is not a course link is ignored", () => {
  assert.equal(courseFromHash(""), null);
  assert.equal(courseFromHash("#"), null);
  assert.equal(courseFromHash("#about"), null);
});

test("broken links give an error, not a course", () => {
  const good = encodePoints(C);
  for (const bad of ["p=", "p=***", `p=${good}!`, `p=${good.slice(0, -1)}`, "p=_____________", "p=%%%"]) {
    const r = courseFromHash(bad);
    assert.ok(r && r.error && !r.course, `${bad} -> ${JSON.stringify(r)}`);
  }
});

test("a point off the globe is refused", () => {
  assert.ok(courseFromHash(`p=${encodePoints([{ lat: 91, lon: 0 }])}`).error);
  assert.ok(courseFromHash(`p=${encodePoints([{ lat: 0, lon: 170 }, { lat: 0, lon: 190 }])}`).error);
});

test("oversized links are refused", () => {
  assert.match(courseFromHash(`p=${"A".repeat(MAX_HASH_CHARS + 1)}`).error, /too long/);
  const many = Array.from({ length: MAX_LINK_POINTS + 1 }, (_, i) => ({ lat: 21, lon: -157 + i * 0.001 }));
  assert.match(courseFromHash(`p=${encodePoints(many)}`).error, /more points/);
});

test("pasted text: watch text, one point a line, a share link, or GPX", () => {
  assert.deepEqual(courseFromText("21.285,-157.84;21.285,-157.805;21.24,-157.77;21.28,-157.73"), { points: C, skipped: 0 });
  assert.deepEqual(courseFromText(" 21.285, -157.84\r\n21.285 -157.805\n\n21.24,-157.77;\n21.28,-157.73 "), { points: C, skipped: 0 });
  assert.deepEqual(courseFromText(`look: https://x.test/c/#p=${encodePoints(C)} ok`), { points: C, skipped: 0 });
  assert.deepEqual(courseFromText(`<gpx><rte>${C.map((p) => `<rtept lat="${p.lat}" lon="${p.lon}"/>`).join("")}</rte></gpx>`), { points: C, skipped: 0 });
});

test("pasted text: entries that are not one point are skipped and counted", () => {
  const r = courseFromText("Course\n21.285,-157.84;1,2,3;91,0;21.285,-157.805");
  assert.deepEqual(r, { points: C.slice(0, 2), skipped: 3 });
});

test("pasted text: points are rounded to the 5 decimals the watch reads", () => {
  assert.deepEqual(courseFromText("21.2850049,-157.84;21.285,-157.805").points[0], { lat: 21.285, lon: -157.84 });
});

test("pasted text with no course gives an error", () => {
  assert.match(courseFromText("").error, /Paste the coordinates first/);
  assert.match(courseFromText("   ").error, /Paste the coordinates first/);
  assert.match(courseFromText("hello").error, /No coordinates found/);
  assert.match(courseFromText("21.3,-157.8").error, /at least 2/);
  assert.match(courseFromText("#p=***").error, /broken/);
  const many = Array.from({ length: MAX_LINK_POINTS + 1 }, (_, i) => `21,${(-157 + i * 0.001).toFixed(5)}`).join(";");
  assert.match(courseFromText(many).error, /more points/);
});
