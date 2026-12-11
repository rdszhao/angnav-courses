import { test } from "node:test";
import assert from "node:assert/strict";
import { listCourses, saveCourse, deleteCourse, newId } from "../js/store.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m };
}
const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
const course = (id, name) => ({ id, name, points: [{ lat: 21.3, lon: -157.8 }], turnDeg: 20 });

test("a saved course is listed", () => {
  const s = memory();
  assert.equal(saveCourse(course("a", "Kailua loop"), s), true);
  const list = listCourses(s);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, "Kailua loop");
  assert.ok(list[0].updated > 0);
});

test("saving the same id replaces it", () => {
  const s = memory();
  saveCourse(course("a", "Old"), s);
  saveCourse(course("a", "New"), s);
  assert.deepEqual(listCourses(s).map((c) => c.name), ["New"]);
});

test("newest course comes first", async () => {
  const s = memory();
  saveCourse(course("a", "First"), s);
  await new Promise((r) => setTimeout(r, 5));
  saveCourse(course("b", "Second"), s);
  assert.deepEqual(listCourses(s).map((c) => c.name), ["Second", "First"]);
});

test("delete removes the course", () => {
  const s = memory();
  saveCourse(course("a", "One"), s);
  saveCourse(course("b", "Two"), s);
  assert.equal(deleteCourse("a", s), true);
  assert.deepEqual(listCourses(s).map((c) => c.id), ["b"]);
});

test("blocked storage gives an empty list and false", () => {
  assert.deepEqual(listCourses(broken), []);
  assert.equal(saveCourse(course("a", "x"), broken), false);
  assert.equal(deleteCourse("a", broken), false);
});

test("missing storage gives an empty list and false", () => {
  assert.deepEqual(listCourses(null), []);
  assert.equal(saveCourse(course("a", "x"), null), false);
});

test("corrupt data gives an empty list", () => {
  const s = memory();
  s.setItem("angnav.courses.v1", "{not json");
  assert.deepEqual(listCourses(s), []);
  s.setItem("angnav.courses.v1", '{"a":1}');
  assert.deepEqual(listCourses(s), []);
});

test("ids are unique", () => {
  assert.notEqual(newId(), newId());
});
