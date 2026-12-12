// How the Angular Nav data field reads a course, ported from source/Course.mc so the page shows
// exactly the waypoints the watch will use. Every point is a waypoint, except one under 10 m from
// the previous one. simplify() reduces recorded GPX tracks to their corners. Points are
// {lat, lon} in degrees; bearings are degrees clockwise from north.

const EARTH_R = 6371000;
const SIMPLIFY_TOL_M = 25;
const SPACING_M = 10;
export const MAX_POINTS = 500;        // the watch thins the course at this many waypoints
export const SMALL_MAX_POINTS = 150;  // ... or at this many on watches with little memory
const RAD = Math.PI / 180;

function flat(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD);
  return [dLat, dLon];
}

export function distance(a, b) {
  const [dLat, dLon] = flat(a, b);
  return EARTH_R * Math.sqrt(dLat * dLat + dLon * dLon);
}

export function bearing(a, b) {
  const [dLat, dLon] = flat(a, b);
  const deg = Math.atan2(dLon, dLat) / RAD;
  return (deg + 360) % 360;
}

// Indices of the corners of the line: wiggles under tolM are dropped. Always keeps first and last.
// Iterative Douglas-Peucker over typed arrays, so 100,000 points need no recursion and little
// memory. Each segment is measured on a flat plane around its first point.
export function simplify(points, tolM = SIMPLIFY_TOL_M) {
  const n = points.length;
  if (n <= 2) return points.map((_, i) => i);
  const lat = new Float64Array(n);
  const lon = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    lat[i] = points[i].lat * RAD;
    lon[i] = points[i].lon * RAD;
  }
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  // every pushed range is split at a point not yet kept, so the stack never holds more than n pairs
  const stack = new Int32Array(2 * n);
  let top = 0;
  stack[top++] = 0;
  stack[top++] = n - 1;
  while (top > 0) {
    const b = stack[--top];
    const a = stack[--top];
    const c = Math.cos(lat[a]) * EARTH_R;
    const bx = (lon[b] - lon[a]) * c;
    const by = (lat[b] - lat[a]) * EARTH_R;
    const len2 = bx * bx + by * by;
    let worst = 0;
    let at = -1;
    for (let k = a + 1; k < b; k++) {
      const qx = (lon[k] - lon[a]) * c;
      const qy = (lat[k] - lat[a]) * EARTH_R;
      let t = len2 > 0 ? (qx * bx + qy * by) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = qx - t * bx;
      const dy = qy - t * by;
      const d2 = dx * dx + dy * dy;
      if (d2 > worst) {
        worst = d2;
        at = k;
      }
    }
    if (at >= 0 && worst > tolM * tolM) {
      keep[at] = 1;
      stack[top++] = a;
      stack[top++] = at;
      stack[top++] = at;
      stack[top++] = b;
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  return out;
}

// Indices the watch keeps while reading the course: a point under the spacing (10 m) from the
// previous kept one is skipped; at maxPoints kept points (500, or 150 on watches with little
// memory) every other one is dropped and the spacing doubles; the last point is always added back
// if it is over 1 m away. Distances are measured as Course.mc does: metres east and north of the
// first point, east scaled by the cosine of the first point's latitude, stored as 32-bit floats.
export function spaced(points, maxPoints = MAX_POINTS) {
  const n = points.length;
  if (n === 0) return [];
  const lat0 = points[0].lat * RAD;
  const lon0 = points[0].lon * RAD;
  const cos0 = Math.cos(lat0);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = Math.fround((points[i].lon * RAD - lon0) * cos0 * EARTH_R);
    y[i] = Math.fround((points[i].lat * RAD - lat0) * EARTH_R);
  }
  const dist = (i, j) => Math.hypot(x[j] - x[i], y[j] - y[i]);
  let kept = [];
  let spacing = SPACING_M;
  for (let i = 0; i < n; i++) {
    if (kept.length && dist(kept[kept.length - 1], i) < spacing) continue;
    kept.push(i);
    if (kept.length >= maxPoints) {
      kept = kept.filter((_, k) => k % 2 === 0);
      spacing *= 2;
    }
  }
  const last = n - 1;
  if (last > 0 && kept[kept.length - 1] !== last && dist(kept[kept.length - 1], last) > 1) {
    kept.push(last);
  }
  return kept;
}

// "start", "waypoint", "dropped" or "finish" for each point. A dropped point is one the watch
// skips because it is under 10 m from the previous waypoint. kept is spaced(points), when the
// caller already has it.
export function roles(points, kept = spaced(points)) {
  if (points.length === 0) return [];
  if (points.length === 1) return ["start"];
  const out = points.map(() => "dropped");
  kept.forEach((i, k) => {
    out[i] = k === 0 ? "start" : k === kept.length - 1 ? "finish" : "waypoint";
  });
  return out;
}

// The legs the watch steers: straight from each waypoint to the next. The rhumb line on the
// watch is the leg from the previous waypoint to the next one.
export function legs(points, kept = spaced(points)) {
  if (points.length < 2) return [];
  const name = (k) => (k === 0 ? "Start" : k === kept.length - 1 ? "Finish" : String(k));
  const out = [];
  for (let k = 0; k < kept.length - 1; k++) {
    const a = points[kept[k]];
    const b = points[kept[k + 1]];
    out.push({
      from: kept[k],
      to: kept[k + 1],
      label: `${name(k)} → ${name(k + 1)}`,
      metres: distance(a, b),
      bearing: bearing(a, b),
    });
  }
  return out;
}
