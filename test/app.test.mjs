// The page's wiring (js/app.js), run against a fake DOM and Leaflet (test/support/fake-page.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/fake-page.mjs";

const timers = (t) => t.mock.timers.enable({ apis: ["setTimeout"] });
const settle = () => new Promise((r) => setImmediate(r));

test("starts with the example course", async (t) => {
  timers(t);
  const p = await load();
  assert.equal(p.$("name").value, "Example course");
  assert.equal(p.legs(), 3);
  assert.equal(p.markers().length, 4);
});

test("a tap adds a point after a short wait; a double-tap does not", async (t) => {
  timers(t);
  const p = await load();
  p.tap(21.3, -157.8);
  assert.equal(p.markers().length, 4);
  t.mock.timers.tick(300);
  assert.equal(p.markers().length, 5);
  p.tap(21.31, -157.8);
  p.tap(21.31, -157.8);
  p.dblclick();
  t.mock.timers.tick(300);
  assert.equal(p.markers().length, 5);
});

test("a tap in another copy of the world adds the point at its real longitude", async (t) => {
  timers(t);
  const p = await load();
  p.tap(21.3, -157.8 + 360);
  t.mock.timers.tick(300);
  const m = p.markers().at(-1).getLatLng();
  assert.equal(m.lng, -157.8);
  assert.equal(p.log.mapOptions.worldCopyJump, true);
});

test("editing only adds or moves the markers that changed", async (t) => {
  timers(t);
  const p = await load();
  const made = p.log.markers.length;
  p.tap(21.3, -157.8);
  t.mock.timers.tick(300);
  assert.equal(p.log.markers.length, made + 1, "one new marker, not a rebuild");
  const first = p.markers()[0];
  const moves = first.moves;
  p.markers()[2].dragTo(21.25, -157.78);
  assert.equal(first.moves, moves, "the start marker did not move");
  assert.equal(p.log.markers.length, made + 1);
  p.$("undo").click();
  p.$("undo").click();
  assert.equal(p.markers().length, 4);
  assert.equal(p.legs(), 3);
});

test("a marker being dragged is not moved back by a tap that lands meanwhile", async (t) => {
  timers(t);
  const p = await load();
  p.tap(21.3, -157.8);
  const m = p.markers()[1];
  m.fire("dragstart");
  const moves = m.moves;
  t.mock.timers.tick(300);   // the tap adds its point while the drag is under way
  assert.equal(m.moves, moves);
  m.fire("dragend");
});

test("markers are named for screen readers", async (t) => {
  timers(t);
  const p = await load();
  assert.deepEqual(p.markers().map((m) => m.options.title), ["Start", "Waypoint 1", "Waypoint 2", "Finish"]);
});

test("undo goes back step by step, to the example", async (t) => {
  timers(t);
  const p = await load();
  p.tap(21.3, -157.8);
  t.mock.timers.tick(300);
  assert.equal(p.$("name").value, "My course");
  p.$("undo").click();
  assert.equal(p.$("name").value, "Example course");
  assert.equal(p.$("undo").disabled, true);
});

test("a tap waiting to be added is dropped when a new course starts", async (t) => {
  timers(t);
  const p = await load();
  p.tap(21.3, -157.8);
  await p.$("open-courses").click();
  await p.$("new").click();
  t.mock.timers.tick(300);
  assert.equal(p.markers().length, 0);
});

test("New course on an edited course needs a second tap, and an old timer does not cut it short", async (t) => {
  timers(t);
  const p = await load();
  p.tap(21.3, -157.8);
  t.mock.timers.tick(300);
  await p.$("open-courses").click();
  await p.$("new").click();                 // armed; its 4 s timer starts
  assert.match(p.$("new").textContent, /Tap again/);
  t.mock.timers.tick(1000);
  await p.$("close").click();
  await p.$("open-courses").click();        // disarmed
  t.mock.timers.tick(1000);
  await p.$("new").click();                 // armed again at 2 s
  t.mock.timers.tick(2500);                 // the first timer would have fired at 4 s
  await p.$("new").click();
  assert.equal(p.markers().length, 0, "the second tap clears the course");
});

test("copy puts the watch text on the clipboard", async (t) => {
  timers(t);
  const p = await load();
  await p.$("copy").click();
  assert.equal(p.log.clipboard, "21.28500,-157.84000;21.28500,-157.80500;21.24000,-157.77000;21.28000,-157.73000");
  assert.match(p.status(), /^Copied/);
});

test("copy without the clipboard API falls back to the copy command", async (t) => {
  timers(t);
  const p = await load({ clipboard: "none", execCommand: true });
  await p.$("copy").click();
  assert.equal(p.log.execCommand, "copy");
  assert.match(p.status(), /^Copied/);
});

test("copy refused everywhere shows the text to copy by hand", async (t) => {
  timers(t);
  const p = await load({ clipboard: "deny", execCommand: false });
  await p.$("copy").click();
  assert.equal(p.$("manual-wrap").hidden, false);
  assert.match(p.$("manual").value, /^21\.28500,-157\.84000;/);
  assert.match(p.status(), /did not allow copying/);
});

test("'Copied.' does not carry over to a course opened afterwards", async (t) => {
  timers(t);
  const p = await load();
  await p.$("copy").click();
  await p.file("route.gpx", p.route([[21.3, -157.8], [21.4, -157.8]]));
  assert.match(p.status(), /fits the watch setting/);
});

test("adding my position to a 1-point course keeps the warning", async (t) => {
  timers(t);
  const p = await load();
  await p.$("open-courses").click();
  await p.$("new").click();
  await p.$("here").click();
  p.log.geo[0].ok({ coords: { latitude: 21.3, longitude: -157.8, accuracy: 7.4 } });
  assert.match(p.status(), /Added a point at your position \(within 7 m\)/);
  assert.match(p.status(), /Add at least 2 points/);
});

test("a position that arrives after the course changed is not added", async (t) => {
  timers(t);
  const p = await load();
  await p.$("here").click();
  await p.$("open-courses").click();
  await p.$("new").click();
  p.log.geo[0].ok({ coords: { latitude: 21.3, longitude: -157.8, accuracy: 5 } });
  assert.equal(p.markers().length, 0);
  assert.equal(p.$("here").disabled, false);
});

test("a location request that never answers gives the button back", async (t) => {
  timers(t);
  const p = await load();
  await p.$("here").click();
  assert.equal(p.$("here").disabled, true);
  t.mock.timers.tick(31000);
  assert.equal(p.$("here").disabled, false);
  // a late answer is then ignored
  p.log.geo[0].ok({ coords: { latitude: 21.3, longitude: -157.8, accuracy: 5 } });
  assert.equal(p.markers().length, 4);
});

test("a GPX route opens with all its points", async (t) => {
  timers(t);
  const p = await load();
  await p.file("Molokai.gpx", p.route([[21.285, -157.84], [21.2851, -157.8225], [21.285, -157.805]]));
  assert.equal(p.$("name").value, "Molokai");
  assert.equal(p.legs(), 2);
  assert.equal(p.$("courses").open, false);
});

test("a GPX file named only '.gpx' still gets a name", async (t) => {
  timers(t);
  const p = await load();
  await p.file(".gpx", p.route([[21.3, -157.8], [21.4, -157.8]]));
  assert.notEqual(p.$("name").value.trim(), "");
});

test("a file that cannot be read says so", async (t) => {
  timers(t);
  const p = await load();
  await p.file("x.gpx", "", { fail: true });
  assert.match(p.status(), /Could not read that file/);
  assert.equal(p.markers().length, 4);
});

test("a file too big to read on a phone is refused before reading", async (t) => {
  timers(t);
  const p = await load();
  await p.file("huge.gpx", p.route([[21.3, -157.8], [21.4, -157.8]]), { size: 500 * 1024 * 1024, fail: true });
  assert.match(p.status(), /too big/);
});

test("a route of more points than the watch can take is cut to the watch's waypoints, and says so", async (t) => {
  timers(t);
  const p = await load();
  const many = Array.from({ length: 5000 }, (_, i) => [21.3 + (i % 2) * 0.0005, -157.9 + i * 0.0003]);
  await p.file("big.gpx", p.route(many));
  assert.ok(p.markers().length <= 501, `${p.markers().length} markers`);
  assert.match(p.status(), /more points than the watch can take/);
});

test("a course of over 150 waypoints notes that small-memory watches thin it", async (t) => {
  timers(t);
  const p = await load();
  assert.equal(p.$("small-note").hidden, true);
  const line = Array.from({ length: 200 }, (_, i) => [21.3, -157.8 + i * 30 / 103600]);
  await p.file("long.gpx", p.route(line));
  assert.equal(p.$("small-note").hidden, false);
  assert.match(p.$("small-note").textContent, /150/);
  assert.equal(p.$("copy").disabled, false);
});

test("names are shown as text, never as markup", async (t) => {
  timers(t);
  const p = await load();
  await p.file("<img src=x onerror=alert(1)>.gpx", p.route([[21.3, -157.8], [21.4, -157.8]]));
  assert.equal(p.$("name").value, "<img src=x onerror=alert(1)>");
});

test("without Leaflet (offline) the page says the map could not load", async (t) => {
  timers(t);
  const p = await load({ leaflet: false });
  assert.match(p.status(), /map could not load/i);
});

test("a drag that ends after the course was replaced does not edit the new course", async (t) => {
  timers(t);
  const p = await load();
  const m = p.markers()[1];
  m.fire("dragstart");
  await p.file("route.gpx", p.route([[21.3, -157.8], [21.4, -157.8]]));
  m.fire("dragend");
  assert.equal(p.$("undo").disabled, true, "nothing was edited");
  assert.equal(p.markers()[1].getLatLng().lat, 21.4);
});

test("new markers are made with their final look (no default icon first)", async (t) => {
  timers(t);
  const p = await load();
  for (const m of p.log.markers) assert.ok(m.options.icon && m.options.title, "made with an icon and a title");
});
