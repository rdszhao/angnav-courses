// Place search with OpenStreetMap's Nominatim. A search waits for a pause in typing, needs at
// least 3 characters, sends at most one request a second (Nominatim's limit), and cancels a
// request whose answer is no longer wanted.

export const SEARCH_URL = "https://nominatim.openstreetmap.org/search";
export const MIN_CHARS = 3;
export const DEBOUNCE_MS = 700;
export const MIN_GAP_MS = 1000;
export const LIMIT = 6;

export function searchUrl(q) {
  return `${SEARCH_URL}?format=jsonv2&q=${encodeURIComponent(q)}&limit=${LIMIT}`;
}

const num = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));

// Nominatim's answer as places: {name, detail, lat, lon, bounds} where bounds is
// [[south, west], [north, east]] or null. Entries without a position are left out.
export function parseResults(json) {
  if (!Array.isArray(json)) return [];
  const out = [];
  for (const r of json) {
    if (!r || typeof r !== "object") continue;
    const lat = num(r.lat);
    const lon = num(r.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const full = String(r.display_name || r.name || "").trim();
    const parts = full.split(",").map((s) => s.trim()).filter(Boolean);
    const name = String(r.name || "").trim() || parts[0] || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    const detail = parts.filter((p, i) => !(i === 0 && p === name)).join(", ");
    let bounds = null;
    const bb = Array.isArray(r.boundingbox) ? r.boundingbox.map(num) : [];
    if (bb.length === 4 && bb.every(Number.isFinite)) {
      const [s, n, w, e] = bb;
      bounds = [[Math.min(s, n), Math.min(w, e)], [Math.max(s, n), Math.max(w, e)]];
    }
    out.push({ name, detail, lat, lon, bounds });
  }
  return out;
}

// A search box's requests. type(q) searches after a pause; submit(q) searches now. onState gets
// {status, query, results}: status is "idle" (under 3 characters), "searching", "results",
// "empty", "offline" or "error". Timers, clock and fetch are passed in so tests can drive them.
export function createSearch({
  fetch = globalThis.fetch,
  setTimeout: later = globalThis.setTimeout,
  clearTimeout: cancelLater = globalThis.clearTimeout,
  now = () => Date.now(),
  online = () => globalThis.navigator?.onLine !== false,
  onState = () => {},
  debounceMs = DEBOUNCE_MS,
  minGapMs = MIN_GAP_MS,
} = {}) {
  let timer = null;
  let controller = null;
  let lastStart = -Infinity;
  let seq = 0;
  let shown = null;   // the query whose results are showing

  const stop = () => {
    cancelLater(timer);
    timer = null;
    if (controller) controller.abort();
    controller = null;
    seq++;
  };

  async function run(q) {
    timer = null;
    const wait = lastStart + minGapMs - now();
    if (wait > 0) {
      timer = later(() => run(q), wait);
      return;
    }
    if (controller) controller.abort();
    const mine = ++seq;
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    controller = ctl;
    lastStart = now();
    onState({ status: "searching", query: q, results: [] });
    try {
      const res = await fetch(searchUrl(q), { signal: ctl?.signal, headers: { Accept: "application/json" } });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { http: true });
      const results = parseResults(await res.json());
      if (mine !== seq) return;
      controller = null;
      shown = q;
      onState({ status: results.length ? "results" : "empty", query: q, results });
    } catch (e) {
      if (mine !== seq || e?.name === "AbortError") return;
      controller = null;
      shown = null;
      onState({ status: online() ? "error" : "offline", query: q, results: [] });
    }
  }

  function start(raw, delay) {
    const q = String(raw || "").trim();
    if (q.length < MIN_CHARS) {
      stop();
      shown = null;
      onState({ status: "idle", query: q, results: [] });
      return;
    }
    if (q === shown && !timer && !controller) return;   // already showing these results
    stop();
    timer = later(() => run(q), delay);
  }

  return {
    type: (q) => start(q, debounceMs),
    submit: (q) => start(q, 0),
    cancel() {
      stop();
      shown = null;
    },
  };
}
