import { test } from "node:test";
import assert from "node:assert/strict";
import { encodePoints, decodePoints, courseToHash, courseFromHash, MAX_LINK_POINTS, MAX_HASH_CHARS } from "../js/share.js";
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

test("a course link opens with its name and points", () => {
  const hash = `#${courseToHash({ name: "Kailua & back #2", points: C })}`;
  assert.deepEqual(courseFromHash(hash), { course: { name: "Kailua & back #2", points: C } });
});

test("a link without a name still gets one; control characters are dropped from names", () => {
  assert.equal(courseFromHash(`p=${encodePoints(C)}`).course.name, "Shared course");
  assert.equal(courseFromHash(courseToHash({ name: "a\u0000b\nc", points: C })).course.name, "a b c");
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

test("a long name is cut short", () => {
  assert.equal(courseFromHash(courseToHash({ name: "x".repeat(500), points: C })).course.name.length, 60);
});
