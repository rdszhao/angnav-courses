// Wires the waypoint rules and formats to the map. Nothing is saved: a course lasts only while
// the page is open.

import { roles, legs } from "./geo.js";
import { toWatch, parseGpx, reduceImport, snap, watchProblem } from "./format.js";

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

const $ = (id) => document.getElementById(id);
const el = {
  name: $("name"), legs: $("legs"), total: $("total"), copy: $("copy"), status: $("status"),
  undo: $("undo"), here: $("here"), manualWrap: $("manual-wrap"), manual: $("manual"),
  exampleNote: $("example-note"), dialog: $("courses"), file: $("file"),
};

let course = null;   // {name, points, example?}
let undoStack = [];

// ---------------------------------------------------------------- map

const map = L.map("map", { zoomControl: true }).setView([21.27, -157.79], 12);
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

function icon(role, label) {
  if (role === "dropped") return L.divIcon({ className: "", html: '<div class="mk dropped"></div>', iconSize: [14, 14] });
  const cls = role === "waypoint" ? "wp" : "end";
  return L.divIcon({ className: "", html: `<div class="mk ${cls}">${label}</div>`, iconSize: [30, 30] });
}

// A tap adds a point after a short wait, so a double-tap can zoom instead. Longitudes are
// wrapped into -180..180, because the watch drops points outside that range.
let tapTimer = null;
map.on("click", (e) => {
  const ll = e.latlng.wrap();
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => change((pts) => [...pts, { lat: ll.lat, lon: ll.lng }]), 280);
});
map.on("dblclick", () => clearTimeout(tapTimer));

// ---------------------------------------------------------------- editing

// What undo restores: the points, and whether this was still the example.
function snapshot() {
  return { points: course.points.map((p) => ({ ...p })), example: !!course.example, name: course.name };
}

function change(fn) {
  undoStack.push(snapshot());
  if (undoStack.length > 50) undoStack.shift();
  course.points = fn(course.points).map(snap);
  delete el.status.dataset.sticky;   // a "Copied." message no longer describes this course
  if (course.example) {
    // editing the example turns it into the owner's own course
    course.example = false;
    course.name = "My course";
  }
  render();
}

el.undo.addEventListener("click", () => {
  if (!undoStack.length) return;
  const prev = undoStack.pop();
  Object.assign(course, prev);
  delete el.status.dataset.sticky;
  render();
});

el.here.addEventListener("click", () => {
  if (!navigator.geolocation) {
    say("Location not available.", "bad");
    return;
  }
  const forCourse = course;
  el.here.disabled = true;
  say("Finding your position…");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      el.here.disabled = false;
      if (course !== forCourse) {
        say("Position found, but you changed course, so it was not added.");
        return;
      }
      const p = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      change((pts) => [...pts, p]);
      map.panTo([p.lat, p.lon]);
      el.status.dataset.sticky = "1";
      say(`Added a point at your position (within ${Math.round(pos.coords.accuracy)} m).`, "good");
    },
    () => {
      el.here.disabled = false;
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

function render() {
  const pts = course.points;
  const r = roles(pts);
  const ls = legs(pts);

  el.name.value = course.name;
  el.exampleNote.hidden = !course.example;
  el.undo.disabled = undoStack.length === 0;

  legLine.setLatLngs(ls.length ? [ls[0], ...ls].map((l, k) => (k === 0 ? pts[l.from] : pts[l.to])).map((p) => [p.lat, p.lon]) : []);

  markerLayer.clearLayers();
  let wpNo = 0;
  pts.forEach((p, i) => {
    const role = r[i];
    const label = role === "start" ? "S" : role === "finish" ? "F" : role === "waypoint" ? String(++wpNo) : "";
    const m = L.marker([p.lat, p.lon], { icon: icon(role, label), draggable: true, autoPan: true, zIndexOffset: role === "dropped" ? 0 : 500 });
    m.on("dragstart", () => m.closePopup());
    m.on("dragend", () => {
      const ll = m.getLatLng().wrap();
      change((list) => list.map((q, k) => (k === i ? { lat: ll.lat, lon: ll.lng } : q)));
    });
    const pop = document.createElement("div");
    const del = document.createElement("button");
    del.className = "popbtn";
    del.type = "button";
    del.textContent = "Delete point";
    del.addEventListener("click", () => {
      map.closePopup();
      change((list) => list.filter((_, k) => k !== i));
    });
    pop.append(del);
    m.bindPopup(pop, { closeButton: false });
    markerLayer.addLayer(m);
  });

  el.legs.replaceChildren(
    ...ls.map((l) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td class="leg"></td><td class="num">${(l.metres / 1000).toFixed(2)} km</td><td class="num">${String(Math.round(l.bearing) % 360).padStart(3, "0")}°</td>`;
      tr.firstChild.textContent = l.label;
      return tr;
    }),
  );
  const km = ls.reduce((s, l) => s + l.metres, 0) / 1000;
  el.total.textContent = pts.length < 2 ? "" : `Total ${km.toFixed(2)} km · ${ls.length} ${ls.length === 1 ? "leg" : "legs"}`;

  const problem = watchProblem(pts);
  el.copy.disabled = !!problem;
  el.manualWrap.hidden = true;
  // A warning stays until it is fixed; the save message only replaces the neutral line.
  el.status.dataset.warning = "1";
  if (pts.length === 0) say("Tap the map to add the start.");
  else if (pts.length === 1) say(problem);
  else if (problem) say(problem, "bad");
  else {
    delete el.status.dataset.warning;
    if (!el.status.dataset.sticky) say(`${toWatch(pts).length} characters, fits the watch setting.`);
  }
  delete el.status.dataset.sticky;
}

function say(msg, tone = "") {
  el.status.textContent = msg;
  el.status.className = `note ${tone}`;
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
  if (watchProblem(course.points)) return;
  const text = toWatch(course.points);
  try {
    await navigator.clipboard.writeText(text);
    el.status.dataset.sticky = "1";
    say("Copied. Now paste it in the Connect IQ app.", "good");
    el.manualWrap.hidden = true;
  } catch {
    el.manual.value = text;
    el.manualWrap.hidden = false;
    el.manual.focus();
    el.manual.select();
    el.manual.setSelectionRange(0, text.length);   // iOS ignores select() on read-only fields
    say("Your browser did not allow copying. Copy the text below.", "bad");
  }
});

// ---------------------------------------------------------------- course menu

let clearArmed = false;
function resetClear() {
  clearArmed = false;
  $("new").textContent = "New course";
}

$("open-courses").addEventListener("click", () => {
  resetClear();
  el.dialog.showModal();
});
$("close").addEventListener("click", () => el.dialog.close());

// Nothing is saved, so clearing a course with points in it takes a second tap.
$("new").addEventListener("click", () => {
  if (course.points.length && !course.example && !clearArmed) {
    clearArmed = true;
    $("new").textContent = "Tap again to clear this course";
    setTimeout(resetClear, 4000);
    return;
  }
  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" });
  open({ name: `Course ${today}`, points: [] });
  el.dialog.close();
});

$("import").addEventListener("click", () => el.file.click());
el.file.addEventListener("change", async () => {
  const f = el.file.files[0];
  el.file.value = "";
  if (!f) return;
  // a recorded track is cut down to its corners; route points and waypoints all count
  const gpx = parseGpx(await f.text());
  const pts = gpx.isTrack ? reduceImport(gpx.points) : gpx.points;
  el.dialog.close();
  if (pts.length < 2) {
    say("No course points found in that file.", "bad");
    return;
  }
  open({ name: f.name.replace(/\.gpx$/i, ""), points: pts });
});

// ---------------------------------------------------------------- start

open(EXAMPLE);
