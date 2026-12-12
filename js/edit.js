// Course edits that make a new point list (the page never changes a list in place, so undo can
// keep the old ones).

const RAD = Math.PI / 180;
const EARTH_R = 6371000;

// Metres from p to the segment a-b, measured on a flat plane around p.
export function segmentDistance(p, a, b) {
  const c = Math.cos(p.lat * RAD) * EARTH_R;
  const ax = (a.lon - p.lon) * RAD * c;
  const ay = (a.lat - p.lat) * RAD * EARTH_R;
  const bx = (b.lon - p.lon) * RAD * c;
  const by = (b.lat - p.lat) * RAD * EARTH_R;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

// Where a point tapped on the course line goes: after the start of the nearest segment. With
// fewer than 2 points it goes at the end.
export function insertionIndex(points, p) {
  if (points.length < 2) return points.length;
  let best = Infinity;
  let at = points.length;
  for (let i = 0; i < points.length - 1; i++) {
    const d = segmentDistance(p, points[i], points[i + 1]);
    if (d < best) {
      best = d;
      at = i + 1;
    }
  }
  return at;
}

// The list with p inserted into the nearest leg.
export function insertOnLine(points, p) {
  const i = insertionIndex(points, p);
  return [...points.slice(0, i), p, ...points.slice(i)];
}

// The same course paddled the other way: the finish becomes the start.
export function reversed(points) {
  return points.slice().reverse();
}
