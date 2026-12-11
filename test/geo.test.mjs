import { test } from "node:test";
import assert from "node:assert/strict";
import { distance, bearing, simplify, roles, legs } from "../js/geo.js";

const pts = (list) => list.map(([lat, lon]) => ({ lat, lon }));

// Test course from the simulator work: bends of 54.1 and -101.1 degrees.
const C = pts([[21.2850, -157.8400], [21.2850, -157.8050], [21.2400, -157.7700], [21.2800, -157.7300]]);
// First simulator course: a 17 degree bend, which the watch does not count as a turn.
const G = pts([[21.2850, -157.8400], [21.2700, -157.8150], [21.2550, -157.7600]]);
// C with an extra point 10 m north of the middle of the first leg.
const withMid = [C[0], { lat: 21.2850 + 10 / 111195, lon: -157.8225 }, ...C.slice(1)];

test("two sharp bends are turns", () => {
  assert.deepEqual(roles(C), ["start", "turn", "turn", "finish"]);
});

test("gentle bend is not a turn", () => {
  assert.deepEqual(roles(G), ["start", "bend", "finish"]);
});

test("point within 25 m of the line is dropped", () => {
  assert.deepEqual(roles(withMid), ["start", "bend", "turn", "turn", "finish"]);
});

test("simplify keeps first, corners and last", () => {
  assert.deepEqual(simplify(withMid), [0, 2, 3, 4]);
});

test("turn angle setting changes what counts", () => {
  assert.deepEqual(roles(G, 10), ["start", "turn", "finish"]);
});

test("distance and bearing of the first leg", () => {
  assert.ok(Math.abs(distance(C[0], C[1]) - 3626) < 15);
  assert.ok(Math.abs(bearing(C[0], C[1]) - 90) < 0.5);
  assert.ok(Math.abs(bearing(C[1], C[2]) - 144) < 1);
});

test("legs run between start, turns and finish", () => {
  const l = legs(C);
  assert.equal(l.length, 3);
  assert.equal(l[0].label, "Start → 1");
  assert.equal(l[1].label, "1 → 2");
  assert.equal(l[2].label, "2 → Finish");
  assert.ok(Math.abs(l[0].metres - 3626) < 15);
  assert.ok(Math.abs(l[0].bearing - 90) < 0.5);
});

test("a leg runs straight past a bend, as the watch steers it", () => {
  const l = legs(G);
  assert.equal(l.length, 1);
  assert.equal(l[0].label, "Start → Finish");
  assert.equal(l[0].from, 0);
  assert.equal(l[0].to, 2);
  assert.ok(Math.abs(l[0].metres - distance(G[0], G[2])) < 0.01);
});

test("a point under 10 m from the previous one is dropped, as the watch does", () => {
  const near = [C[0], { lat: C[0].lat, lon: C[0].lon + 5 / 103600 }, ...C.slice(1)];
  assert.deepEqual(roles(near), ["start", "bend", "turn", "turn", "finish"]);
});

test("no points, one point, two points", () => {
  assert.deepEqual(roles([]), []);
  assert.deepEqual(roles([C[0]]), ["start"]);
  assert.deepEqual(legs([]), []);
  assert.deepEqual(legs([C[0]]), []);
  assert.deepEqual(roles(C.slice(0, 2)), ["start", "finish"]);
});

test("over 500 points the watch keeps every other one, so the page does too", () => {
  // zigzag: every point is a sharp corner, 30 m along and 50 m to alternate sides
  const zz = Array.from({ length: 520 }, (_, i) => ({ lat: 21.3 + (i % 2) * 50 / 111195, lon: -157.8 + i * 30 / 103600 }));
  const r = roles(zz);
  assert.equal(r[1], "bend");
  assert.equal(r[3], "bend");
  assert.equal(r[2], "bend"); // the kept even points lie on one straight line
});
