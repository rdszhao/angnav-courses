// The turn rule of the Angular Nav data field, ported from source/Course.mc so the page shows
// exactly the turns the watch will use. Points are {lat, lon} in degrees; bearings are degrees
// clockwise from north.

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

// Wrap an angle in degrees into -180..180.
function norm(d) {
  return ((((d + 180) % 360) + 360) % 360) - 180;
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

// Indices of start, turns and finish.
function turnIndices(points, turnDeg) {
  const sp = spaced(points);
  if (sp.length < 2) return sp;
  const corners = simplify(sp.map((i) => points[i])).map((j) => sp[j]);
  const turns = [corners[0]];
  for (let m = 1; m < corners.length - 1; m++) {
    const last = points[turns[turns.length - 1]];
    const here = points[corners[m]];
    const bend = norm(bearing(here, points[corners[m + 1]]) - bearing(last, here));
    if (Math.abs(bend) > turnDeg) turns.push(corners[m]);
  }
  turns.push(corners[corners.length - 1]);
  return turns;
}

// "start", "turn", "bend" or "finish" for each point. A bend is a point the watch drops or does
// not count as a turn.
export function roles(points, turnDeg = 20) {
  if (points.length === 0) return [];
  if (points.length === 1) return ["start"];
  const turns = turnIndices(points, turnDeg);
  const out = points.map(() => "bend");
  turns.forEach((i, k) => {
    out[i] = k === 0 ? "start" : k === turns.length - 1 ? "finish" : "turn";
  });
  return out;
}

// The legs the watch steers: straight from start to each turn and on to the finish.
export function legs(points, turnDeg = 20) {
  if (points.length < 2) return [];
  const turns = turnIndices(points, turnDeg);
  const name = (k) => (k === 0 ? "Start" : k === turns.length - 1 ? "Finish" : String(k));
  const out = [];
  for (let k = 0; k < turns.length - 1; k++) {
    const a = points[turns[k]];
    const b = points[turns[k + 1]];
    out.push({
      from: turns[k],
      to: turns[k + 1],
      label: `${name(k)} → ${name(k + 1)}`,
      metres: distance(a, b),
      bearing: bearing(a, b),
    });
  }
  return out;
}
