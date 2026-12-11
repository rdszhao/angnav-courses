import { test } from "node:test";
import assert from "node:assert/strict";
import { toWatch, fromWatch, parseGpx, reduceImport, SETTING_LIMIT, snap, watchProblem } from "../js/format.js";

const pts = (list) => list.map(([lat, lon]) => ({ lat, lon }));
const C = pts([[21.285, -157.84], [21.285, -157.805], [21.24, -157.77], [21.28, -157.73]]);

const gpxWithWptAndRtept = `<?xml version="1.0"?>
<gpx version="1.1"><wpt lat="21.1" lon="-157.1"><name>a</name></wpt><wpt lat="21.2" lon="-157.2"/>
<rte><rtept lat="21.3" lon="-157.3"></rtept><rtept lat="21.4" lon="-157.4"/><rtept lat="21.5" lon="-157.5"/></rte></gpx>`;
const gpxTrkOnly = `<gpx><trk><trkseg>
<trkpt lat="21.30" lon="-157.80"><ele>0</ele></trkpt><trkpt lat="21.31" lon="-157.80"/>
<trkpt lat="21.32" lon="-157.80"/><trkpt lat="21.33" lon="-157.80"/></trkseg></trk></gpx>`;

// n points along a straight line going east, about 1 m apart.
const denseLine = (n) => Array.from({ length: n }, (_, i) => ({ lat: 21.3, lon: -157.8 + i * 0.00001 }));
// n points going east, then n points going north from the corner.
const denseL = (n) => [...denseLine(n), ...Array.from({ length: n }, (_, i) => ({ lat: 21.3 + (i + 1) * 0.00001, lon: -157.8 + (n - 1) * 0.00001 }))];

test("watch string has 5 decimals and no spaces", () => {
  assert.equal(toWatch([{ lat: 21.285, lon: -157.84 }, { lat: 21.28501234, lon: -157.805 }]), "21.28500,-157.84000;21.28501,-157.80500");
});

test("watch string round trip", () => {
  assert.deepEqual(fromWatch(toWatch(C)), C);
});

test("reading a watch string skips junk and incomplete pairs", () => {
  assert.deepEqual(fromWatch(" 21.1, -157.1 ;\n21.2,-157.2; 21.3 ;abc"), pts([[21.1, -157.1], [21.2, -157.2]]));
});

test("gpx prefers route points, which are not a recorded track", () => {
  assert.deepEqual(parseGpx(gpxWithWptAndRtept), { points: pts([[21.3, -157.3], [21.4, -157.4], [21.5, -157.5]]), isTrack: false });
});

test("gpx falls back to track points, marked as a recorded track", () => {
  const g = parseGpx(gpxTrkOnly);
  assert.equal(g.points.length, 4);
  assert.equal(g.isTrack, true);
});

test("gpx falls back to waypoints", () => {
  assert.deepEqual(parseGpx(`<gpx><wpt lat="1" lon="2"/><wpt lat="3" lon="4"/></gpx>`), { points: pts([[1, 2], [3, 4]]), isTrack: false });
});

test("gpx with single quotes and lon before lat", () => {
  assert.deepEqual(parseGpx(`<trkpt lon='-157.8' lat='21.3'/>`).points, pts([[21.3, -157.8]]));
});

test("gpx with no points gives an empty list", () => {
  assert.deepEqual(parseGpx("<gpx></gpx>"), { points: [], isTrack: false });
});

test("import of a dense straight track keeps 2 points", () => {
  assert.equal(reduceImport(denseLine(1000)).length, 2);
});

test("import of a dense track with one corner keeps 3", () => {
  const r = reduceImport(denseL(1000));
  assert.equal(r.length, 3);
  assert.ok(toWatch(r).length < SETTING_LIMIT);
});

test("setting limit is 16000", () => {
  assert.equal(SETTING_LIMIT, 16000);
});

test("gpx skips a point at exactly 0,0 (written before a GPS fix)", () => {
  assert.deepEqual(parseGpx(`<trkpt lat="0" lon="0"/><trkpt lat="21.3" lon="-157.8"/><trkpt lat="21.4" lon="-157.8"/>`).points, pts([[21.3, -157.8], [21.4, -157.8]]));
});

test("snap rounds to the 5 decimals the watch reads", () => {
  assert.deepEqual(snap({ lat: 21.123456789, lon: -157.000004 }), { lat: 21.12346, lon: -157 });
});

test("snapped points survive the trip through the watch text unchanged", () => {
  const raw = [{ lat: 21.2850049, lon: -157.8400051 }, { lat: 21.28500001, lon: -157.80500999 }];
  const snapped = raw.map(snap);
  assert.deepEqual(fromWatch(toWatch(snapped)), snapped);
});

test("watchProblem: a good course has none", () => {
  assert.equal(watchProblem(C), null);
});

test("watchProblem: fewer than 2 points", () => {
  assert.equal(watchProblem([]), "Add at least 2 points.");
  assert.equal(watchProblem([C[0]]), "Add at least 2 points.");
});

test("watchProblem: all points within 1 m, which the watch rejects", () => {
  const p = C[0];
  assert.match(watchProblem([p, { lat: p.lat + 0.000005, lon: p.lon }]), /too close together/);
});

test("watchProblem: over the setting limit", () => {
  const long = Array.from({ length: 900 }, (_, i) => ({ lat: 21.3 + (i % 2) * 0.0005, lon: -157.9 + i * 0.0003 }));
  assert.match(watchProblem(long), /^Too long for the watch setting \(17,999 of 16,000 characters\)/);
});
