// Wires the turn rule, formats and saved courses to the map.

import { roles, legs } from "./geo.js";
import { toWatch, parseGpx, reduceImport, snap, watchProblem } from "./format.js";
import { listCourses, saveCourse, deleteCourse, newId } from "./store.js";

const EXAMPLE = {
  name: "Example course",
  example: true,
  turnDeg: 20,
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
  exampleNote: $("example-note"), dialog: $("courses"), list: $("list"), turn: $("turn"),
  file: $("file"), del: $("delete"),
};

let course = null;   // {id, name, points, turnDeg, example?}
let undoStack = [];
let saveTimer = null;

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

const pathLine = L.polyline([], { color: "#8a9aa5", weight: 2, dashArray: "4 6", interactive: false }).addTo(map);
const legLine = L.polyline([], { color: "#0f2a3d", weight: 4, opacity: 0.9, interactive: false }).addTo(map);
const markerLayer = L.layerGroup().addTo(map);

function icon(role, label) {
  if (role === "bend") return L.divIcon({ className: "", html: '<div class="mk bend"></div>', iconSize: [14, 14] });
  const cls = role === "turn" ? "turn" : "end";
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
  return { points: course.points.map((p) => ({ ...p })), example: !!course.example, id: course.id, name: course.name };
}

function change(fn) {
  undoStack.push(snapshot());
  if (undoStack.length > 50) undoStack.shift();
  course.points = fn(course.points).map(snap);
  delete el.status.dataset.sticky;   // a "Copied." message no longer describes this course
  if (course.example) {
    // editing the example turns it into the owner's own course
    course.example = false;
    course.id = newId();
    course.name = "My course";
  }
  render();
  queueSave();
}

el.undo.addEventListener("click", () => {
  if (!undoStack.length) return;
  const prev = undoStack.pop();
  if (prev.example && !course.example) {
    // undoing the first edit of the example: drop the copy that edit saved
    pending = null;
    clearTimeout(saveTimer);
    deleteCourse(course.id);
  }
  Object.assign(course, prev);
  delete el.status.dataset.sticky;
  render();
  if (!course.example) queueSave();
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
    course.id = newId();
  }
  el.exampleNote.hidden = true;
  queueSave();
});

// ---------------------------------------------------------------- drawing

function render() {
  const pts = course.points;
  const r = roles(pts, course.turnDeg);
  const ls = legs(pts, course.turnDeg);

  el.name.value = course.name;
  el.exampleNote.hidden = !course.example;
  el.undo.disabled = undoStack.length === 0;

  pathLine.setLatLngs(pts.map((p) => [p.lat, p.lon]));
  legLine.setLatLngs(ls.length ? [ls[0], ...ls].map((l, k) => (k === 0 ? pts[l.from] : pts[l.to])).map((p) => [p.lat, p.lon]) : []);

  markerLayer.clearLayers();
  let turnNo = 0;
  pts.forEach((p, i) => {
    const role = r[i];
    const label = role === "start" ? "S" : role === "finish" ? "F" : role === "turn" ? String(++turnNo) : "";
    const m = L.marker([p.lat, p.lon], { icon: icon(role, label), draggable: role !== "bend", autoPan: true, zIndexOffset: role === "bend" ? 0 : 500 });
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
  const turns = r.filter((x) => x === "turn").length;
  const km = ls.reduce((s, l) => s + l.metres, 0) / 1000;
  el.total.textContent = pts.length < 2 ? "" : `Total ${km.toFixed(2)} km · ${turns} ${turns === 1 ? "turn" : "turns"}`;

  const problem = watchProblem(pts, course.turnDeg);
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

// ---------------------------------------------------------------- saving

let pending = null;   // the course object waiting to be saved

function queueSave() {
  clearTimeout(saveTimer);
  pending = course;
  saveTimer = setTimeout(flushSave, 1000);
}

// Save the edited course now. Called by the timer, before switching course and when the page is
// hidden, so a quick switch or a jump to Garmin Connect never loses the last change.
function flushSave() {
  clearTimeout(saveTimer);
  const c = pending;
  pending = null;
  if (!c || c.example) return;
  const ok = saveCourse({ id: c.id, name: c.name, points: c.points, turnDeg: c.turnDeg });
  if (c !== course || (ok && el.status.dataset.warning)) return;
  el.status.dataset.sticky = "1";
  say(ok ? "Saved on this phone." : "Could not save on this phone. You can still copy the course.", ok ? "good" : "bad");
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushSave();
});
window.addEventListener("pagehide", flushSave);

function open(c) {
  flushSave();
  clearTimeout(tapTimer);
  course = { ...c, points: c.points.map(snap), turnDeg: c.turnDeg || 20 };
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
  if (watchProblem(course.points, course.turnDeg)) return;
  const text = toWatch(course.points);
  try {
    await navigator.clipboard.writeText(text);
    el.status.dataset.sticky = "1";
    say("Copied. Now paste it in Garmin Connect.", "good");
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

// ---------------------------------------------------------------- courses dialog

function fillList() {
  const list = listCourses();
  if (!list.length) {
    const p = document.createElement("p");
    p.className = "note";
    p.textContent = "No saved courses yet. Courses save on this phone as you edit.";
    el.list.replaceChildren(p);
    return;
  }
  el.list.replaceChildren(
    ...list.map((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-current", String(c.id === course.id));
      const name = document.createElement("span");
      name.textContent = c.name;
      const info = document.createElement("small");
      info.textContent = `${c.points.length} points · ${new Date(c.updated).toLocaleDateString()}`;
      b.append(name, info);
      b.addEventListener("click", () => {
        open(c);
        el.dialog.close();
      });
      return b;
    }),
  );
}

$("open-courses").addEventListener("click", () => {
  fillList();
  el.turn.value = course.turnDeg;
  resetDelete();
  el.del.hidden = !!course.example;
  el.dialog.showModal();
});
$("close").addEventListener("click", () => el.dialog.close());

$("new").addEventListener("click", () => {
  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" });
  open({ id: newId(), name: `Course ${today}`, points: [], turnDeg: course.turnDeg });
  el.dialog.close();
  saveCourse({ id: course.id, name: course.name, points: [], turnDeg: course.turnDeg });
});

$("import").addEventListener("click", () => el.file.click());
el.file.addEventListener("change", async () => {
  const f = el.file.files[0];
  el.file.value = "";
  if (!f) return;
  const pts = reduceImport(parseGpx(await f.text()));
  el.dialog.close();
  if (pts.length < 2) {
    say("No course points found in that file.", "bad");
    return;
  }
  open({ id: newId(), name: f.name.replace(/\.gpx$/i, ""), points: pts, turnDeg: course.turnDeg });
  queueSave();
});

el.turn.addEventListener("change", () => {
  const v = Math.round(Number(el.turn.value));
  if (!(v >= 5 && v <= 90)) {
    el.turn.value = course.turnDeg;
    return;
  }
  course.turnDeg = v;
  render();
  queueSave();
});

let deleteArmed = false;
function resetDelete() {
  deleteArmed = false;
  el.del.textContent = "Delete this course";
}
el.del.addEventListener("click", () => {
  if (!deleteArmed) {
    deleteArmed = true;
    el.del.textContent = "Tap again to delete";
    setTimeout(resetDelete, 4000);
    return;
  }
  pending = null;   // do not save the course being deleted
  clearTimeout(saveTimer);
  deleteCourse(course.id);
  const rest = listCourses();
  open(rest[0] || EXAMPLE);
  el.dialog.close();
  say("Course deleted.");
});

// ---------------------------------------------------------------- start

const saved = listCourses();
open(saved[0] || EXAMPLE);
