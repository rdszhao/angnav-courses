// A course in a link: the points go in the URL hash, so opening the link loads the course and
// nothing is stored anywhere. Format: #n=<name>&p=<points>.
//
// <points> is the polyline algorithm (as Google's encoded polylines: precision 5, deltas, zigzag,
// 5-bit chunks), with each 6-bit chunk written in the URL-safe base64 alphabet instead of as
// chr(63 + chunk), so the link needs no escaping in chat apps.

import { MAX_IMPORT } from "./format.js";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VALUE = new Map([...ALPHABET].map((ch, i) => [ch, i]));

export const MAX_LINK_POINTS = MAX_IMPORT;   // more can never fit the watch setting
export const MAX_HASH_CHARS = 20000;
export const MAX_NAME = 60;

function encodeValue(v) {
  let z = v < 0 ? ~(v << 1) : v << 1;
  let s = "";
  while (z >= 0x20) {
    s += ALPHABET[0x20 | (z & 0x1f)];
    z >>>= 5;
  }
  return s + ALPHABET[z];
}

// Points ({lat, lon}, already at 5 decimals) as polyline text.
export function encodePoints(points) {
  let s = "";
  let lat0 = 0;
  let lon0 = 0;
  for (const p of points) {
    const lat = Math.round(p.lat * 1e5);
    const lon = Math.round(p.lon * 1e5);
    s += encodeValue(lat - lat0) + encodeValue(lon - lon0);
    lat0 = lat;
    lon0 = lon;
  }
  return s;
}

// Polyline text back to points, or null when it is not valid (a stray character, a cut-off
// number, a point off the globe).
export function decodePoints(text) {
  const out = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let shift = 0;
    let z = 0;
    for (;;) {
      if (i >= text.length || shift > 25) return null;   // 6 chunks hold any point
      const c = VALUE.get(text[i++]);
      if (c === undefined) return null;
      z |= (c & 0x1f) << shift;
      shift += 5;
      if (c < 0x20) break;
    }
    return z & 1 ? ~(z >>> 1) : z >>> 1;
  };
  while (i < text.length) {
    const dLat = next();
    if (dLat === null) return null;
    const dLon = next();
    if (dLon === null) return null;
    lat += dLat;
    lon += dLon;
    if (Math.abs(lat) > 90e5 || Math.abs(lon) > 180e5) return null;
    out.push({ lat: Number((lat / 1e5).toFixed(5)), lon: Number((lon / 1e5).toFixed(5)) });
    if (out.length > MAX_LINK_POINTS) return out;   // the caller refuses it as too long
  }
  return out;
}

function cleanName(name) {
  // eslint-disable-next-line no-control-regex
  return String(name || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
}

// The hash (without '#') for a course.
export function courseToHash({ name, points }) {
  return `n=${encodeURIComponent(cleanName(name))}&p=${encodePoints(points)}`;
}

// The course in a hash ('#n=..&p=..' or without '#'): {course} when it has one, {error} when it
// has a course that cannot be read, null when it is not a course link at all.
export function courseFromHash(hash) {
  const s = String(hash || "").replace(/^#/, "");
  if (!s) return null;
  if (s.length > MAX_HASH_CHARS) return { error: "That course link is too long to open." };
  const params = new URLSearchParams(s);
  const poly = params.get("p");
  if (poly === null) return null;
  const points = decodePoints(poly.trim());
  if (!points || points.length === 0) return { error: "That course link is broken. Ask for a new one." };
  if (points.length > MAX_LINK_POINTS) return { error: "That course link has more points than the watch can take." };
  return { course: { name: cleanName(params.get("n")) || "Shared course", points } };
}
