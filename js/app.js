// Wires the waypoint rules and formats to the map. Nothing is saved: a course lasts only while
// the page is open.

import { toWatch, importGpx, review, snap } from "./format.js";
import { SMALL_MAX_POINTS } from "./geo.js";

const EXAMPLE = {
  name: "Example course",
  example: true,
  points: [
    { lat: 21.285, lon: -157.84 },
    { lat: 21.285, lon: -157.805 },
    { lat: 21.24, lon: -157.77 },
    { lat: 21.28, lon: -157.73 },
  ],
};

// GPX files over this size are refused: reading them could make a phone close the page.
const MAX_FILE_BYTES = 100 * 1024 * 1024;
const TAP_DELAY_MS = 280;          // a tap waits this long, so a double-tap can zoom instead
const LOCATE_GIVE_UP_MS = 30000;   // an unanswered location request (an ignored permission prompt)

const $ = (id) => document.getElementById(id);
const el = {
  name: $("name"), legs: $("legs"), total: $("total"), copy: $("copy"), status: $("status"),
  undo: $("undo"), here: $("here"), manualWrap: $("manual-wrap"), manual: $("manual"),
  exampleNote: $("example-note"), smallNote: $("small-note"), dialog: $("courses"), file: $("file"),
  newCourse: $("new"),
};

function say(msg, tone = "") {
  el.status.textContent = msg;
  el.status.className = `note ${tone}`;
}

// Leaflet comes from a CDN. Without it (offline) there is no map to work on.
if (!globalThis.L) {
  say("The map could not load. Check your connection, then reload the page.", "bad");
  el.copy.disabled = true;
  throw new Error("Leaflet did not load");
}

// Points are never changed in place: an edit makes a new list, so undo can keep the old lists
// themselves rather than copies.
let course = null;   // {name, points, example?}
let undoStack = [];

const point = (lat, lon) => snap({ lat, lon });

// ---------------------------------------------------------------- map

// worldCopyJump keeps the view on the world copy where longitudes are -180..180, so a tapped
// point (wrapped into that range for the watch) appears where it was tapped.
const map = L.map("map", { zoomControl: true, worldCopyJump: true }).setView([21.27, -157.79], 12);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);
L.tileLayer("https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png", {
  maxZoom: 18,
  attribution: 'Marks &copy; <a href="https://www.openseamap.org">OpenSeaMap</a>',
}).addTo(map);

const legLine = L.polyline([], { color: "#0f2a3d", weight: 4, opacity: 0.9, interactive: false }).addTo(map);
const markerLayer = L.layerGroup().addTo(map);

// One icon per look, made once.
const icons = new Map();
function icon(role, label) {
  const key = `${role}:${label}`;
  if (!icons.has(key)) {
    icons.set(key, role === "dropped"
      ? L.divIcon({ className: "", html: '<div class="mk dropped"></div>', iconSize: [14, 14] })
      : L.divIcon({ className: "", html: `<div class="mk ${role === "waypoint" ? "wp" : "end"}">${label}</div>`, iconSize: [30, 30] }));
  }
  return icons.get(key);
}

// A tap adds a point after a short wait, so a double-tap can zoom instead. Longitudes are
// wrapped into -180..180, because the watch drops points outside that range.
let tapTimer = null;
map.on("click", (e) => {
  const ll = e.latlng.wrap();
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => change((pts) => [...pts, point(ll.lat, ll.lng)]), TAP_DELAY_MS);
});
map.on("dblclick", () => clearTimeout(tapTimer));

// markers[i] always shows course.points[i]. render() moves and restyles them, and only adds or
// removes markers when the number of points changes.
const markers = [];

function deleteButton(i) {
  const del = document.createElement("button");
  del.className = "popbtn";
  del.type = "button";
  del.textContent = "Delete point";
  del.addEventListener("click", () => {
    map.closePopup();
    change((list) => list.filter((_, k) => k !== i));
  });
  return del;
}

// How a point looks: its icon, its name for screen readers, and whether it sits above the others.
function look(role, label) {
  const title = role === "start" ? "Start" : role === "finish" ? "Finish" : role === "waypoint" ? `Waypoint ${label}` : "Skipped point";
  return { key: `${role}:${label}`, icon: icon(role, label), title, zIndexOffset: role === "dropped" ? 0 : 500 };
}

function addMarker(i, p, lk) {
  const m = L.marker([p.lat, p.lon], { icon: lk.icon, title: lk.title, zIndexOffset: lk.zIndexOffset, draggable: true, autoPan: true, keyboard: true });
  m.key = lk.key;
  m.on("dragstart", () => {
    m.held = course;
    m.closePopup();
  });
  m.on("dragend", () => {
    const forCourse = m.held;
    m.held = null;
    if (course !== forCourse) {
      // the course was replaced while this point was being dragged
      render();
      return;
    }
    const ll = m.getLatLng().wrap();
    change((list) => list.map((q, k) => (k === i ? point(ll.lat, ll.lng) : q)));
  });
  m.bindPopup(() => deleteButton(i), { closeButton: false });
  markerLayer.addLayer(m);
  return m;
}

// ---------------------------------------------------------------- editing

// What undo restores: the points, and whether this was still the example.
function snapshot() {
  return { points: course.points, example: !!course.example, name: course.name };
}

function change(fn) {
  undoStack.push(snapshot());
  if (undoStack.length > 50) undoStack.shift();
  course.points = fn(course.points);
  if (course.example) {
    // editing the example turns it into the owner's own course
    course.example = false;
    course.name = "My course";
  }
  render();
}

el.undo.addEventListener("click", () => {
  if (!undoStack.length) return;
  Object.assign(course, undoStack.pop());
  render();
});

// Each request has a number; an answer to an older one, or one that came too late, is ignored.
let locateRequest = 0;
el.here.addEventListener("click", () => {
  if (!navigator.geolocation) {
    say("Location not available.", "bad");
    return;
  }
  const forCourse = course;
  const request = ++locateRequest;
  const current = () => request === locateRequest;
  const finish = () => {
    clearTimeout(giveUp);
    locateRequest++;
    el.here.disabled = false;
  };
  const giveUp = setTimeout(() => {
    if (!current()) return;
    finish();
    say("No position yet. Check that location is allowed for this page, then try again.", "bad");
  }, LOCATE_GIVE_UP_MS);
  el.here.disabled = true;
  say("Finding your position…");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (!current()) return;
      finish();
      if (course !== forCourse) {
        say("Position found, but you changed course, so it was not added.");
        return;
      }
      const p = point(pos.coords.latitude, pos.coords.longitude);
      change((pts) => [...pts, p]);
      map.panTo([p.lat, p.lon]);
      const added = `Added a point at your position (within ${Math.round(pos.coords.accuracy)} m).`;
      // a warning about the course stays in view
      if (el.status.dataset.warning) say(`${added} ${el.status.textContent}`, el.status.className.replace("note", "").trim());
      else say(added, "good");
    },
    () => {
      if (!current()) return;
      finish();
      say("Location not available. Check that location is allowed for this page.", "bad");
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
  );
});

el.name.addEventListener("input", () => {
  course.name = el.name.value.trim() || "Untitled course";
  if (course.example) {
    course.example = false;
  }
  el.exampleNote.hidden = true;
});

// ---------------------------------------------------------------- drawing

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function legRow() {
  const tr = document.createElement("tr");
  for (const cls of ["leg", "num", "num"]) {
    const td = document.createElement("td");
    td.className = cls;
    tr.appendChild(td);
  }
  return tr;
}

function render() {
  const pts = course.points;
  const rv = review(pts);
  const ls = rv.legs;

  if (el.name.value !== course.name) el.name.value = course.name;
  el.exampleNote.hidden = !course.example;
  el.undo.disabled = undoStack.length === 0;

  legLine.setLatLngs(ls.length ? [pts[ls[0].from], ...ls.map((l) => pts[l.to])].map((p) => [p.lat, p.lon]) : []);

  let wpNo = 0;
  pts.forEach((p, i) => {
    const role = rv.roles[i];
    const label = role === "start" ? "S" : role === "finish" ? "F" : role === "waypoint" ? String(++wpNo) : "";
    const lk = look(role, label);
    const m = markers[i];
    if (!m) {
      markers[i] = addMarker(i, p, lk);
      return;
    }
    if (m.held) return;   // being dragged: dragend renders again
    const ll = m.getLatLng();
    if (ll.lat !== p.lat || ll.lng !== p.lon) m.setLatLng([p.lat, p.lon]);
    if (m.key !== lk.key) {
      m.key = lk.key;
      m.options.title = lk.title;
      m.setIcon(lk.icon);
      // Leaflet reuses a div icon's element and only names new ones, so rename it here
      const elm = m.getElement();
      if (elm) elm.title = lk.title;
      m.setZIndexOffset(lk.zIndexOffset);
    }
  });
  while (markers.length > pts.length) markerLayer.removeLayer(markers.pop());

  ls.forEach((l, k) => {
    const tr = el.legs.children[k] || el.legs.appendChild(legRow());
    const [leg, km, deg] = tr.children;
    setText(leg, l.label);
    setText(km, `${(l.metres / 1000).toFixed(2)} km`);
    setText(deg, `${String(Math.round(l.bearing) % 360).padStart(3, "0")}°`);
  });
  while (el.legs.children.length > ls.length) el.legs.lastElementChild.remove();
  const km = ls.reduce((s, l) => s + l.metres, 0) / 1000;
  setText(el.total, pts.length < 2 ? "" : `Total ${km.toFixed(2)} km · ${ls.length} ${ls.length === 1 ? "leg" : "legs"}`);

  el.smallNote.hidden = !rv.smallWatchThins;
  if (rv.smallWatchThins) {
    setText(el.smallNote, `This course has ${rv.waypoints} waypoints. Watches with little memory hold at most ${SMALL_MAX_POINTS}, so they will skip some of them.`);
  }

  const problem = rv.problem;
  el.copy.disabled = !!problem;
  el.manualWrap.hidden = true;
  // A warning stays until it is fixed; other messages add to it rather than replace it.
  el.status.dataset.warning = "1";
  if (pts.length === 0) say("Tap the map to add the start.");
  else if (pts.length === 1) say(problem);
  else if (problem) say(problem, "bad");
  else {
    delete el.status.dataset.warning;
    say(`${rv.chars} characters, fits the watch setting.`);
  }
}

function open(c) {
  clearTimeout(tapTimer);
  course = { ...c, points: c.points.map(snap) };
  undoStack = [];
  render();
  fit();
}

function fit() {
  if (course.points.length >= 2) map.fitBounds(L.latLngBounds(course.points.map((p) => [p.lat, p.lon])), { padding: [30, 30] });
  else if (course.points.length === 1) map.setView([course.points[0].lat, course.points[0].lon], 14);
}

// ---------------------------------------------------------------- copy

el.copy.addEventListener("click", async () => {
  if (review(course.points).problem) return;
  const text = toWatch(course.points);
  const copied = () => {
    el.manualWrap.hidden = true;
    say("Copied. Now paste it in the Connect IQ app.", "good");
  };
  try {
    await navigator.clipboard.writeText(text);
    copied();
  } catch {
    // no clipboard API (an http page, an old browser) or not allowed: select the text and try
    // the older copy command, and leave it on screen to copy by hand if that fails too
    el.manual.value = text;
    el.manualWrap.hidden = false;
    el.manual.focus();
    el.manual.select();
    el.manual.setSelectionRange(0, text.length);   // iOS ignores select() on read-only fields
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    if (ok) copied();
    else say("Your browser did not allow copying. Copy the text below.", "bad");
  }
});

// ---------------------------------------------------------------- course menu

let clearArmed = false;
let clearTimer = null;
function resetClear() {
  clearTimeout(clearTimer);
  clearArmed = false;
  el.newCourse.textContent = "New course";
}

$("open-courses").addEventListener("click", () => {
  resetClear();
  el.dialog.showModal();
});
$("close").addEventListener("click", () => el.dialog.close());

// Nothing is saved, so clearing a course with points in it takes a second tap.
el.newCourse.addEventListener("click", () => {
  if (course.points.length && !course.example && !clearArmed) {
    clearArmed = true;
    el.newCourse.textContent = "Tap again to clear this course";
    clearTimer = setTimeout(resetClear, 4000);
    return;
  }
  resetClear();
  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" });
  open({ name: `Course ${today}`, points: [] });
  el.dialog.close();
});

$("import").addEventListener("click", () => el.file.click());
el.file.addEventListener("change", async () => {
  const f = el.file.files[0];
  el.file.value = "";
  if (!f) return;
  el.dialog.close();
  if (f.size > MAX_FILE_BYTES) {
    say(`That file is too big (${Math.round(f.size / 1048576)} MB). The page reads GPX files up to ${MAX_FILE_BYTES / 1048576} MB.`, "bad");
    return;
  }
  say("Reading the file…");
  // a recorded track is cut down to its corners; route points and waypoints all count
  let gpx;
  try {
    gpx = importGpx(new Uint8Array(await f.arrayBuffer()));
  } catch {
    say("Could not read that file.", "bad");
    return;
  }
  if (gpx.points.length < 2) {
    say("No course points found in that file.", "bad");
    return;
  }
  open({ name: f.name.replace(/\.gpx$/i, "").trim() || "Imported course", points: gpx.points });
  if (gpx.thinned && !el.status.dataset.warning) {
    say(`That file has more points than the watch can take, so the course keeps the ${gpx.points.length} the watch would use.`);
  }
});

// ---------------------------------------------------------------- start

open(EXAMPLE);
