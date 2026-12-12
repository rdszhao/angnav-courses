import { test } from "node:test";
import assert from "node:assert/strict";
import { createSearch, parseResults, searchUrl } from "../js/search.js";

const flush = () => new Promise((r) => setImmediate(r));

const place = (name, extra = {}) => ({ name, display_name: `${name}, Oahu, Hawaii, United States`, lat: "21.4", lon: "-157.7", boundingbox: ["21.38", "21.42", "-157.75", "-157.70"], ...extra });

function rig(t, respond = async (url) => ({ ok: true, json: async () => [place("Kailua")] })) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let clock = 0;
  const states = [];
  const calls = [];
  let isOnline = true;
  const s = createSearch({
    fetch: (url, opts) => {
      calls.push({ url, opts });
      return respond(url, opts);
    },
    now: () => clock,
    online: () => isOnline,
    onState: (st) => states.push(st),
  });
  const tick = async (ms) => {
    clock += ms;
    t.mock.timers.tick(ms);
    await flush();
  };
  return { s, states, calls, tick, offline: () => { isOnline = false; } };
}

test("the search URL asks Nominatim for 6 JSON results", () => {
  assert.equal(searchUrl("Kailua Bay"), "https://nominatim.openstreetmap.org/search?format=jsonv2&q=Kailua%20Bay&limit=6");
});

test("results have a name, a detail line and bounds as [[s, w], [n, e]]", () => {
  const [r] = parseResults([place("Kailua")]);
  assert.equal(r.name, "Kailua");
  assert.equal(r.detail, "Oahu, Hawaii, United States");
  assert.deepEqual(r.bounds, [[21.38, -157.75], [21.42, -157.7]]);
});

test("results without a position are dropped; junk answers give no results", () => {
  assert.equal(parseResults([{ name: "x" }, place("y", { boundingbox: null })]).length, 1);
  assert.equal(parseResults([place("y", { boundingbox: null })])[0].bounds, null);
  assert.deepEqual(parseResults({ error: "x" }), []);
  assert.deepEqual(parseResults(null), []);
});

test("typing waits for a pause and needs 3 characters", async (t) => {
  const r = rig(t);
  r.s.type("Ka");
  await r.tick(2000);
  assert.equal(r.calls.length, 0);
  assert.equal(r.states.at(-1).status, "idle");
  r.s.type("Kai");
  await r.tick(300);
  r.s.type("Kail");
  await r.tick(300);
  assert.equal(r.calls.length, 0, "still typing");
  await r.tick(500);
  assert.equal(r.calls.length, 1);
  assert.match(r.calls[0].url, /q=Kail&/);
  assert.equal(r.states.at(-1).status, "results");
  assert.equal(r.states.at(-1).results[0].name, "Kailua");
});

test("at most one request a second", async (t) => {
  const r = rig(t);
  r.s.submit("Kailua");
  await r.tick(0);
  r.s.submit("Lanikai");
  await r.tick(500);
  assert.equal(r.calls.length, 1);
  await r.tick(500);
  assert.equal(r.calls.length, 2);
});

test("a newer search cancels the older request, and its answer is ignored", async (t) => {
  let release;
  const r = rig(t, (url, opts) => (url.includes("Kailua")
    ? new Promise((res, rej) => {
      release = () => res({ ok: true, json: async () => [place("Kailua")] });
      opts.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })));
    })
    : Promise.resolve({ ok: true, json: async () => [place("Lanikai")] })));
  r.s.submit("Kailua");
  await r.tick(0);
  r.s.submit("Lanikai");
  assert.equal(r.calls[0].opts.signal.aborted, true);
  await r.tick(1000);
  release();
  await flush();
  assert.equal(r.states.at(-1).results[0].name, "Lanikai");
});

test("clearing the box cancels a pending search", async (t) => {
  const r = rig(t);
  r.s.type("Kailua");
  r.s.type("");
  await r.tick(2000);
  assert.equal(r.calls.length, 0);
});

test("no results, server errors and no connection each say so", async (t) => {
  let mode = "empty";
  const r = rig(t, async () => {
    if (mode === "empty") return { ok: true, json: async () => [] };
    if (mode === "http") return { ok: false, status: 429, json: async () => ({}) };
    throw new TypeError("Failed to fetch");
  });
  r.s.submit("zzzz");
  await r.tick(0);
  assert.equal(r.states.at(-1).status, "empty");
  mode = "http";
  r.s.submit("zzzzz");
  await r.tick(1000);
  assert.equal(r.states.at(-1).status, "error");
  mode = "net";
  r.offline();
  r.s.submit("zzzzzz");
  await r.tick(1000);
  assert.equal(r.states.at(-1).status, "offline");
});

test("the same query is not sent again while its results show", async (t) => {
  const r = rig(t);
  r.s.submit("Kailua");
  await r.tick(0);
  r.s.submit(" Kailua ");
  await r.tick(2000);
  assert.equal(r.calls.length, 1);
});
