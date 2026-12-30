/* WHAT STANDS IN FOR A LINE THE PRICE SOURCE NO LONGER SERVES (30 Dec 2026). From 3 Jan 2027 FMP's smaller plan has no crude, no Nasdaq futures
   and no yields during the day. /macro names the stand-in; the pages show it under its own name, and a yield as its official daily close. */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const source = read("_provider/provider.js"), chart = read("chart/index.html"), deck = read("deck/index.html"), lens = read("station-shells/lens-v1/index.html");
const context = { globalThis: {} };
vm.runInNewContext(read("deck/scenes.js"), context);
const scenes = context.globalThis.StationScenes;
const arr = (x) => Array.from(x);

const owned = Array.from({ length: 364 }, (_, i) => `SYM${String(i).padStart(4, "0")}`);
const response = (body, code = 200) => Promise.resolve({ ok: code < 300, status: code, json: async () => body });
const served = (symbol, price) => ({ symbol, provider: "FMP", state: "CURRENT", absence: null, quote: { price, prev_close: price, change: 0, chg_pct: 0, session_et: "2027-01-04", price_observation_utc: "2027-01-04T15:00:00.000Z", basis: "FMP_LIVE_QUOTE" } });
const gone = (symbol, extra) => Object.assign({ symbol, provider: "FMP", state: "NOT_SERVED", absence: "NO FEED", quote: null }, extra);
const CLOSE = { price: 5.07, prev_close: 5.04, change: 0.03, chg_pct: 0.5952, session_et: "2027-01-04", price_observation_utc: "2027-01-04T20:30:00.000Z", basis: "OFFICIAL_DAILY_CLOSE", provider: "US TREASURY" };

function client(macro, stored) {
  const asked = [], fired = [], store = new Map(stored ? [["station.standIns.v1", JSON.stringify(stored)]] : []);
  let answer = macro, now = 1798000000000;
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
  const fetch = (url) => {
    const u = String(url);
    if (u.includes("/universe")) return response({ provider: "MASSIVE", symbols: owned, count: 364, universe_sha256: "ab8f7965258d939f0a97fbfeac9a271547c258df7a2616aff6ccff746bb5d9d3" });
    if (u.includes("/macro")) { asked.push(decodeURIComponent(u.split("symbols=")[1] || "")); return response({ provider: "FMP", macro: answer }); }
    return response(null, 503);
  };
  const window = { fetch, dispatchEvent: (e) => { fired.push(e.type); return true; } };
  const localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => { store.set(k, String(v)); } };
  vm.runInNewContext(source, { window, fetch, localStorage, Event, Date: Clock, Promise, String, Object, Number, parseInt, isFinite, encodeURIComponent, JSON, Error, Math, Array, RegExp, console, setTimeout, clearTimeout, AbortController });
  window.scBindProviderClient(async () => owned.map((ticker) => ({ ticker })));
  return { P: window.SC_PROVIDER, asked, fired, store, set: (m) => { answer = m; now += 5000; } };
}

test("while every line is served, nothing stands in for anything", async () => {
  const c = client({ CLUSD: served("CLUSD", 78.4), US10Y: served("US10Y", 5.06) });
  const rows = await c.P.marketQuotes(["CLUSD", "US10Y"]);
  assert.deepEqual(arr(rows).map((r) => r.ticker), ["CLUSD", "US10Y"]);
  assert.equal(c.P.standIn("CLUSD"), "CLUSD"); assert.equal(c.P.isDailyOnly("US10Y"), false);
  assert.deepEqual(arr(c.P.servedNames(["SPY", "CLUSD", "US10Y"])), ["SPY", "CLUSD", "US10Y"]);
  assert.equal(c.fired.length, 0); assert.equal(c.store.has("station.standIns.v1"), false, "nothing is written");
});

test("a refused line hands its place over by name; its own last price is never shown", async () => {
  const c = client({ CLUSD: gone("CLUSD", { stand_in: "USO" }), NQUSD: gone("NQUSD", { stand_in: "QQQ" }), US10Y: gone("US10Y", { daily_close: CLOSE }), VIX: served("VIX", 15.5) });
  const rows = arr(await c.P.marketQuotes(["CLUSD", "NQUSD", "US10Y", "VIX"]));
  assert.deepEqual(rows.map((r) => r.ticker), ["US10Y", "VIX"]);
  assert.equal(rows[0].price, 5.07); assert.equal(rows[0].basis, "OFFICIAL_DAILY_CLOSE"); assert.equal(rows[0].session_et, "2027-01-04"); assert.equal(rows[0].provider, "US TREASURY");
  assert.equal(c.P.absenceFor("CLUSD"), "NO FEED"); assert.equal(c.P.absenceFor("US10Y"), null);
  assert.equal(c.P.standIn("clusd"), "USO"); assert.equal(c.P.standIn("NQUSD"), "QQQ"); assert.equal(c.P.standIn("US10Y"), "US10Y");
  assert.equal(c.P.isDailyOnly("US10Y"), true); assert.equal(c.P.isDailyOnly("CLUSD"), false); assert.equal(c.P.isDailyOnly("VIX"), false);
  assert.deepEqual(arr(c.P.servedNames(["SPY", "QQQ", "ESUSD", "NQUSD", "CLUSD", "US10Y"])), ["SPY", "QQQ", "ESUSD", "USO", "US10Y"], "QQQ is on the row once");
  assert.deepEqual(c.fired, ["scintilla-stand-ins"], "the deck is told once");
  c.set({ CLUSD: gone("CLUSD", { stand_in: "USO" }), VIX: served("VIX", 15.6) });
  await c.P.marketQuotes(["VIX"]);
  assert.deepEqual(c.fired, ["scintilla-stand-ins"], "the same list is not told again");
});

test("every read asks for the lines that gave their place away, so a line that is served again takes it back", async () => {
  const c = client({ VIX: served("VIX", 15.5), CLUSD: served("CLUSD", 79), US10Y: served("US10Y", 5.1) }, { CLUSD: "USO", US10Y: "" });
  assert.equal(c.P.standIn("CLUSD"), "USO", "known from this machine's memory before any read");
  const rows = arr(await c.P.marketQuotes(["VIX"]));
  assert.equal(c.asked[0], "VIX,CLUSD,US10Y");
  assert.deepEqual(rows.map((r) => r.ticker), ["VIX"], "only what was asked for comes back");
  assert.equal(c.P.standIn("CLUSD"), "CLUSD"); assert.equal(c.P.isDailyOnly("US10Y"), false);
  assert.equal(c.store.get("station.standIns.v1"), "{}");
});

test("the pages' lists take the stand-ins: one place each, no name twice", () => {
  const standIn = (t) => ({ CLUSD: "USO", NQUSD: "QQQ" })[t] || t, night = new Date("2026-12-30T04:00:00Z"), day = new Date("2026-12-30T16:00:00Z");
  assert.deepEqual(arr(scenes.servedNames(["CLUSD", "USO", "NQUSD", "QQQ", "US10Y"], standIn)), ["USO", "QQQ", "US10Y"]);
  assert.deepEqual(arr(scenes.servedNames(["CLUSD", "VIX"])), ["CLUSD", "VIX"], "no rule, no change");
  for (const id of Object.keys(scenes.WORKFLOW_PAGES)) for (const at of [night, day]) for (const visit of [0, 1, 2]) {
    const plain = scenes.workflowPageState(id, { at, visit }), page = scenes.workflowPageState(id, { at, visit, standIn }), marks = scenes.workflowSlotRotation(id, { at, visit, standIn });
    assert.equal(page.chartCount, plain.chartCount, `${id}: the same number of charts`);
    assert.ok(!arr(page.tickers).some((t) => t === "CLUSD" || t === "NQUSD"), `${id}: ${arr(page.tickers)}`);
    assert.equal(marks.length, page.tickers.length, `${id}: one rotation mark per slot`);
    marks.forEach((m, i) => { if (m && m.names) assert.ok(!arr(m.names).includes("CLUSD"), `${id} slot ${i}`); });
    if (!arr(plain.tickers).some((t) => t === "CLUSD" || t === "NQUSD") && !(scenes.WORKFLOW_PAGES[id].rotate)) assert.deepEqual(arr(page.tickers), arr(plain.tickers), `${id}: untouched`);
  }
});

test("a yield draws its daily chart on every page and says so; the two chart files stay one", () => {
  assert.equal(chart, read("station-shells/chart-v1/index.html"));
  assert.match(chart, /range = window\.SC_PROVIDER && SC_PROVIDER\.isDailyOnly && SC_PROVIDER\.isDailyOnly\(t\) && CH_INTRADAY\.includes\(S\.chartRange\) \? "1D" : S\.chartRange;/);
  assert.match(chart, /" close" \+ \(host\._range && host\._range !== S\.chartRange \? " \\u00b7 daily chart" : ""\)/);
  assert.match(deck, /h\._range !== range && !dailyOnly\(job\.ticker\)/, "a page change does not wait for a yield to reach the page's timeframe");
  assert.match(deck, /CHARTS\[i\] = named && t \? standInRule\(t\) : t;/, "his own workspaces keep the names he typed");
  assert.match(lens, /t === "USO" \? "OIL · USO fund"/); assert.match(lens, /dayOnly\(t\) \? " · daily" : ""/);
});
