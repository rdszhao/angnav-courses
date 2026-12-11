// How the Angular Nav data field reads a course, ported from source/Course.mc so the page shows
// exactly the waypoints the watch will use. Every point is a waypoint, except one under 10 m from
// the previous one. simplify() reduces recorded GPX tracks to their corners. Points are
// {lat, lon} in degrees; bearings are degrees clockwise from north.

const EARTH_R = 6371000;
const SIMPLIFY_TOL_M = 25;
const SPACING_M = 10;
const MAX_POINTS = 500;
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

// Distance in metres from p to the straight segment a-b.
function offLine(p, a, b) {
  const c = Math.cos(a.lat * RAD);
  const bx = (b.lon - a.lon) * RAD * c * EARTH_R;
  const by = (b.lat - a.lat) * RAD * EARTH_R;
  const qx = (p.lon - a.lon) * RAD * c * EARTH_R;
  const qy = (p.lat - a.lat) * RAD * EARTH_R;
  const len2 = bx * bx + by * by;
  if (len2 <= 0) return Math.hypot(qx, qy);
  const t = Math.min(1, Math.max(0, (qx * bx + qy * by) / len2));
  return Math.hypot(qx - t * bx, qy - t * by);
}

// Indices of the corners of the line: wiggles under tolM are dropped. Always keeps first and last.
export function simplify(points, tolM = SIMPLIFY_TOL_M) {
  const n = points.length;
  if (n <= 2) return points.map((_, i) => i);
  const keep = new Array(n).fill(false);
  keep[0] = keep[n - 1] = true;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = 0;
    let at = -1;
    for (let k = a + 1; k < b; k++) {
      const d = offLine(points[k], points[a], points[b]);
      if (d > worst) {
        worst = d;
        at = k;
      }
    }
    if (at >= 0 && worst > tolM) {
      keep[at] = true;
      stack.push([a, at], [at, b]);
    }
  }
  return keep.flatMap((k, i) => (k ? [i] : []));
}

// Indices the watch keeps while reading the course: a point under the spacing (10 m) from the
// previous kept one is skipped; at 500 kept points every other one is dropped and the spacing
// doubles; the last point is always added back if it is over 1 m away.
function spaced(points) {
  let kept = [];
  let spacing = SPACING_M;
  points.forEach((p, i) => {
    if (kept.length && distance(points[kept[kept.length - 1]], p) < spacing) return;
    kept.push(i);
    if (kept.length >= MAX_POINTS) {
      kept = kept.filter((_, k) => k % 2 === 0);
      spacing *= 2;
    }
  });
  const last = points.length - 1;
  if (last > 0 && kept[kept.length - 1] !== last && distance(points[kept[kept.length - 1]], points[last]) > 1) {
    kept.push(last);
  }
  return kept;
}

// "start", "waypoint", "dropped" or "finish" for each point. A dropped point is one the watch
// skips because it is under 10 m from the previous waypoint.
export function roles(points) {
  if (points.length === 0) return [];
  if (points.length === 1) return ["start"];
  const kept = spaced(points);
  const out = points.map(() => "dropped");
  kept.forEach((i, k) => {
    out[i] = k === 0 ? "start" : k === kept.length - 1 ? "finish" : "waypoint";
  });
  return out;
}

// The legs the watch steers: straight from each waypoint to the next. The rhumb line on the
// watch is the leg from the previous waypoint to the next one.
export function legs(points) {
  if (points.length < 2) return [];
  const kept = spaced(points);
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
