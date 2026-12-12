// Just enough of the DOM, Leaflet and navigator to run js/app.js in Node and watch what it does.
// Each load() imports a fresh copy of app.js against fresh fakes.

class Classes {
  constructor(el) { this.el = el; }
  contains(c) { return this.el.className.split(/\s+/).includes(c); }
}

export class El {
  constructor(tag, id = "") {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.children = [];
    this.parent = null;
    this.listeners = {};
    this.dataset = {};
    this.attrs = {};
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.className = "";
    this.classList = new Classes(this);
    this.files = [];
    this.open = false;
    this._text = "";
    this.textWrites = 0;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
  dispatch(type, ev = {}) { return Promise.all((this.listeners[type] || []).map((f) => f({ target: this, ...ev }))); }
  click() { this.clicked = (this.clicked || 0) + 1; return this.dispatch("click"); }
  get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join("") : this._text; }
  set textContent(v) { this.children = []; this._text = String(v); this.textWrites++; }
  set innerHTML(html) {
    this.children = [];
    for (const m of String(html).matchAll(/<(\w+)(?:\s+class="([^"]*)")?>([^<]*)<\/\1>/g)) {
      const c = new El(m[1]);
      c.className = m[2] || "";
      c._text = m[3];
      this.appendChild(c);
    }
  }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(typeof c === "string" ? Object.assign(new El("#text"), { _text: c }) : c)); }
  replaceChildren(...cs) { this.children = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get lastElementChild() { return this.lastChild; }
  get childElementCount() { return this.children.length; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  focus() { fake.document.activeElement = this; }
  select() {}
  setSelectionRange() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
}

export const fake = {};

function latLng(lat, lng) {
  return { lat, lng, wrap: () => latLng(lat, ((((lng + 180) % 360) + 360) % 360) - 180) };
}

function evented(o) {
  const h = {};
  o.on = (type, fn) => { (h[type] ||= []).push(fn); return o; };
  o.off = () => o;
  o.fire = (type, e = {}) => { (h[type] || []).forEach((fn) => fn(e)); return o; };
  return o;
}

function makeLeaflet(log) {
  return {
    map(id, options) {
      log.mapOptions = options;
      const m = evented({
        setView() { return m; },
        fitBounds(b) { log.fitted = b; return m; },
        panTo() { return m; },
        closePopup() { return m; },
      });
      log.map = m;
      return m;
    },
    tileLayer() { return evented({ addTo() { return this; } }); },
    polyline(lls) { const p = { latlngs: lls, addTo() { return p; }, setLatLngs(l) { p.latlngs = l; return p; } }; log.line = p; return p; },
    layerGroup() {
      const g = {
        layers: new Set(),
        addTo() { return g; },
        addLayer(l) { g.layers.add(l); return g; },
        removeLayer(l) { g.layers.delete(l); return g; },
        clearLayers() { g.layers.clear(); return g; },
        hasLayer(l) { return g.layers.has(l); },
        getLayers() { return [...g.layers]; },
      };
      log.groups.push(g);
      return g;
    },
    marker(ll, options = {}) {
      let pos = latLng(ll[0], ll[1]);
      const m = evented({
        options: { ...options },
        moves: 0,
        getLatLng: () => pos,
        setLatLng(x) { m.moves++; pos = Array.isArray(x) ? latLng(x[0], x[1]) : latLng(x.lat, x.lng); return m; },
        setIcon(i) { m.options.icon = i; return m; },
        setZIndexOffset(z) { m.options.zIndexOffset = z; return m; },
        bindPopup(c) { m.popup = c; return m; },
        closePopup() { return m; },
        getElement() { return null; },
        // test helpers
        dragTo(lat, lng) { m.fire("dragstart"); pos = latLng(lat, lng); m.fire("dragend"); },
      });
      log.markers.push(m);
      return m;
    },
    divIcon(o) { return { ...o }; },
    latLngBounds(a) { return a; },
  };
}

let loads = 0;

// Fresh fakes and a fresh app.js. leaflet: false loads the page as if Leaflet failed to download.
export async function load({ leaflet = true, clipboard = "ok", execCommand = false } = {}) {
  const ids = new Map();
  const document = {
    activeElement: null,
    getElementById(id) {
      if (!ids.has(id)) ids.set(id, new El(id === "legs" ? "tbody" : "div", id));
      return ids.get(id);
    },
    createElement: (tag) => new El(tag),
    execCommand: (cmd) => { log.execCommand = cmd; return execCommand; },
  };
  const log = { markers: [], groups: [], clipboard: null, geo: [] };
  const navigator = {
    clipboard: clipboard === "none" ? undefined : {
      writeText: async (t) => { if (clipboard === "deny") throw new Error("denied"); log.clipboard = t; },
    },
    geolocation: {
      getCurrentPosition: (ok, err, opts) => log.geo.push({ ok, err, opts }),
    },
  };
  Object.assign(fake, { document, log, ids });
  globalThis.document = document;
  Object.defineProperty(globalThis, "navigator", { value: navigator, configurable: true, writable: true });
  globalThis.L = leaflet ? makeLeaflet(log) : undefined;
  globalThis.window = globalThis;
  let error = null;
  try {
    await import(`../../js/app.js?load=${++loads}`);
  } catch (e) {
    error = e;
  }
  const $ = (id) => document.getElementById(id);
  const page = {
    $, log, error,
    markers: () => (log.groups[0] ? log.groups[0].getLayers() : []),
    status: () => $("status").textContent,
    legs: () => $("legs").children.length,
    tap: (lat, lng) => log.map.fire("click", { latlng: latLng(lat, lng) }),
    dblclick: () => log.map.fire("dblclick", {}),
    file: async (name, bytes, extra = {}) => {
      const buf = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
      $("file").files = [{
        name, size: buf.length, ...extra,
        text: async () => new TextDecoder().decode(buf),
        arrayBuffer: async () => { if (extra.fail) throw new Error("unreadable"); return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length); },
      }];
      await $("open-courses").click();
      await $("file").dispatch("change");
    },
    route: (list) => `<gpx><rte>${list.map(([a, b]) => `<rtept lat="${a}" lon="${b}"/>`).join("")}</rte></gpx>`,
  };
  return page;
}
