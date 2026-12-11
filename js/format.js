// Reading and writing courses: the watch's point-list text and GPX files.

import { distance, simplify, legs } from "./geo.js";

// The data field's Course setting holds at most this many characters.
export const SETTING_LIMIT = 16000;

// Round a point to the 5 decimals (about 1 m) the watch text carries, so the page checks turns on
// exactly the numbers the watch will read.
export function snap(p) {
  return { lat: Number(p.lat.toFixed(5)), lon: Number(p.lon.toFixed(5)) };
}

// Why this course cannot go to the watch, or null when it can.
export function watchProblem(points) {
  if (points.length < 2) return "Add at least 2 points.";
  if (legs(points).length === 0) {
    return "The points are too close together for the watch. Move the finish away from the start.";
  }
  const n = toWatch(points).length;
  if (n > SETTING_LIMIT) {
    return `Too long for the watch setting (${n.toLocaleString("en-US")} of 16,000 characters). Delete some points.`;
  }
  return null;
}

// "lat,lon;lat,lon;..." with 5 decimals (about 1 m), as the data field reads it.
export function toWatch(points) {
  return points.map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(";");
}

function valid(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

// Read a point list back. Pairs that are not two numbers are skipped.
export function fromWatch(text) {
  const out = [];
  for (const pair of String(text).split(";")) {
    const parts = pair.split(",").map((s) => s.trim());
    if (parts.length !== 2 || parts.some((s) => s === "")) continue;
    const lat = Number(parts[0]);
    const lon = Number(parts[1]);
    if (valid(lat, lon)) out.push({ lat, lon });
  }
  return out;
}

function attr(attrs, name) {
  const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(["'])([^"']*)\\1`));
  return m ? Number(m[2]) : NaN;
}

// Route points if the file has any, otherwise track points, otherwise waypoints, the same order
// the data field uses. isTrack is true for track points: a recorded track, which reduceImport
// should cut down to its corners. Route points and waypoints are chosen points and all count.
export function parseGpx(xml) {
  for (const tag of ["rtept", "trkpt", "wpt"]) {
    const out = [];
    for (const m of String(xml).matchAll(new RegExp(`<${tag}\\b([^>]*)>`, "g"))) {
      const lat = attr(m[1], "lat");
      const lon = attr(m[1], "lon");
      // a point at exactly 0,0 is what a GPS device writes before it has a fix
      if (valid(lat, lon) && !(lat === 0 && lon === 0)) out.push({ lat, lon });
    }
    if (out.length) return { points: out, isTrack: tag === "trkpt" };
  }
  return { points: [], isTrack: false };
}

// Reduce a recorded track to its corners so it fits the setting and is easy to edit.
export function reduceImport(points) {
  const spaced = [];
  for (const p of points) {
    if (spaced.length && distance(spaced[spaced.length - 1], p) < 10) continue;
    spaced.push(p);
  }
  const last = points[points.length - 1];
  if (last && spaced[spaced.length - 1] !== last) spaced.push(last);
  return simplify(spaced).map((i) => spaced[i]);
}
