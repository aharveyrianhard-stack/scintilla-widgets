/* 20 Dec 2026 (coordinator). The Station's CALENDAR. Alan, ~23:00 ET (relayed by the markets session): "knowing when each thing is ...
   Just having it in top of mind ... like on the station, like there's this calendar thing on station that we could make a little bit
   more detailed ... I need to plan ahead." "Every catalyst at an international level has to be tracked, buddy. Every piece of data."
   These tests hold the reading rules of /calendar/cal.js (shared by /calendar/ and the TV's CALENDAR tape). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const src = read("../calendar/cal.js"), page = read("../calendar/index.html"), tv = read("../broadcast/index.html");
const ctx = { window: {}, localStorage: { getItem: () => null, setItem() {} }, fetch: () => Promise.reject(new Error("offline")) };
vm.createContext(ctx); vm.runInContext(src, ctx);
const C = ctx.window.StationCal;
const ts = (iso) => Date.parse(iso) / 1000;
const plain = (x) => JSON.parse(JSON.stringify(x));

test("a composite release is ONE line under its headline; press conferences and plumbing are not lines", () => {
  const at = ts("2027-01-13T13:30:00Z"), fed = ts("2027-01-27T19:00:00Z");
  const out = C.econItems([
    { country: "US", event: "Core Inflation Rate MoM (Dec)", impact: "High", event_ts: at },
    { country: "US", event: "Inflation Rate YoY (Dec)", impact: "High", event_ts: at, actual: 2.9, estimate: 2.8 },
    { country: "US", event: "CPI (Dec)", impact: "Medium", event_ts: at },
    { country: "US", event: "Fed Interest Rate Decision", impact: "High", event_ts: fed },
    { country: "US", event: "Fed Press Conference", impact: "High", event_ts: fed + 1800 },
    { country: "US", event: "EIA Crude Oil Stocks Change", impact: "Medium", event_ts: at + 7200 },
    { country: "DE", event: "Hesse CPI YoY (Dec)", impact: "High", event_ts: at }], Date.now());
  assert.deepEqual(plain(out.map((x) => [x.title, x.w, x.time, x.moves])), [["CPI inflation", 3, "08:30", ["rates", "market"]], ["Fed decision", 3, "14:00", ["rates", "market"]]]);
  assert.equal(out[0].result, "2.9% vs 2.8%");
  assert.equal(out[0].came, "dn", "inflation over the estimate is bad for stocks: red");
});

test("the world's releases are tracked, with what they move; Korea's exports and the BoJ are must-see", () => {
  const out = C.econItems([
    { country: "KR", event: "Exports YoY (Dec)", impact: "Medium", event_ts: ts("2027-01-01T00:00:00Z") },
    { country: "TW", event: "Export Orders YoY (Nov)", impact: "Low", event_ts: ts("2026-12-22T08:00:00Z") },
    { country: "JP", event: "BoJ Interest Rate Decision", impact: "High", event_ts: ts("2027-01-22T03:00:00Z") },
    { country: "CN", event: "NBS Manufacturing PMI (Dec)", impact: "High", event_ts: ts("2026-12-31T01:30:00Z") },
    { country: "FR", event: "Inflation Rate YoY (Dec)", impact: "High", event_ts: ts("2027-01-15T07:45:00Z") }], Date.now());
  const by = Object.fromEntries(out.map((x) => [x.region + " " + x.title, [x.w, x.day, x.time, x.moves]]));
  assert.deepEqual(plain(by), {
    "KR Korea exports": [3, "2026-12-31", "19:00", ["chips", "memory"]],
    "TW Export Orders": [2, "2026-12-22", "03:00", ["chips", "ai_servers"]],
    "JP BoJ decision": [3, "2027-01-21", "22:00", ["dollar", "rates"]],
    "CN China PMI (official)": [2, "2026-12-30", "20:30", ["china"]] });
});

test("'what it moves' only where there is a real line to his markets: a release we only list claims nothing", () => {
  const at = ts("2027-01-05T08:55:00Z");
  const out = C.econItems([
    { country: "DE", event: "Unemployment Change (Dec)", impact: "High", event_ts: at },
    { country: "KR", event: "Inflation Rate YoY (Dec)", impact: "Medium", event_ts: at },
    { country: "KR", event: "Industrial Production YoY (Nov)", impact: "Medium", event_ts: at + 60 },
    { country: "US", event: "Wholesale Inventories MoM (Nov)", impact: "Medium", event_ts: at + 3600 },
    { country: "US", event: "Jobless Claims", impact: "Medium", event_ts: at + 7200 }], Date.now());
  assert.deepEqual(plain(out.map((x) => [x.region, x.w, x.moves])), [["DE", 1, []], ["KR", 1, []], ["KR", 1, ["chips"]], ["US", 1, []], ["US", 1, ["rates"]]]);
  const boe = ts("2027-02-04T12:00:00Z");
  const uk = C.econItems([
    { country: "UK", event: "BoE Interest Rate Decision", impact: "High", event_ts: boe },
    { country: "UK", event: "BoE MPC Vote Unchanged", impact: "Medium", event_ts: boe },
    { country: "UK", event: "BoE Consumer Credit (Dec)", impact: "Medium", event_ts: boe + 86400 },
    { country: "UK", event: "BoE Gov Bailey Speech", impact: "Medium", event_ts: boe + 172800 }], Date.now());
  assert.deepEqual(plain(uk.map((x) => [x.title, x.w, x.moves])), [["BoE decision", 2, ["rates"]], ["BoE Gov Bailey Speech", 1, ["rates"]]], "the vote is the decision's line; the BoE's statistics are not BoE talk");
});

test("holidays: the NYSE days are fixed, the world's closures come from the table's own rows", () => {
  const h = C.holidays([{ country: "JP", event: "Coming of Age Day", impact: "None", event_ts: ts("2027-01-11T00:00:00Z") },
    { country: "US", event: "Christmas Day", impact: "None", event_ts: ts("2026-12-25T00:00:00Z") }]);
  assert.equal(h["2026-12-25"].us, "US market closed");
  assert.equal(h["2026-12-24"].us, "US closes 13:00");
  assert.deepEqual(plain(h["2027-01-11"].intl), ["JP"], "stamped at midnight UTC of the holiday itself, not the evening before");
});

test("earnings: his names by the Hub's cohorts, with what they move; everyone else is one quiet line; no time = not confirmed", () => {
  const m = C.membersOf([{ ticker: "MU", group_key: "AI_HARDWARE" }, { ticker: "META", group_key: "MEGACAP" }, { ticker: "TXN", group_key: "SEMICONDUCTORS" }]);
  const out = C.earnItems([{ ticker: "MU", date: "2027-03-18", report_time: "AMC" }, { ticker: "META", date: "2027-01-27", report_time: null },
    { ticker: "TXN", date: "2027-01-26" }, { ticker: "KO", date: "2027-02-09" }], m);
  assert.deepEqual(plain(out.map((x) => [x.title, x.w, x.moves, x.confirmed, x.time])), [["MU", 3, ["memory", "chips"], true, "after close"],
    ["META", 3, ["ai_servers", "market"], false, ""], ["TXN", 2, ["chips"], false, ""], ["KO", 1, [], false, ""]]);
});

test("the markets session's list: its shape is checked, its line wins over ours for the same thing", () => {
  const f = C.feedItems({ items: [
    { id: "a", at: "2027-01-14T05:00:00Z", day: "2027-01-14", title: "TSMC Q4 results", region: "TW", kind: "earnings", moves: ["chips", "bogus"], tickers: ["TSM"], confirmed: true, weight: 3 },
    { id: "b", at: "2027-01-13T13:30:00Z", day: "2027-01-13", title: "US CPI, December", region: "US", kind: "data", moves: ["rates"], weight: 3 },
    { id: "c", day: "2027-01-10", title: "China rare-earth pause ends", region: "CN", kind: "policy", moves: ["china"], confirmed: false, weight: 7 },
    { title: "", day: "2027-01-01" }, { title: "no day", day: "soon" }, null, "junk"] });
  assert.equal(f.length, 3, "a line needs a title and a day");
  assert.deepEqual(plain(f[0].moves), ["chips"], "only the agreed words");
  assert.equal(f[2].w, 2, "an unknown weight is a calendar line");
  assert.equal(f[2].confirmed, false);
  assert.equal(f[2].at, null);
  const econ = C.econItems([{ country: "US", event: "Inflation Rate YoY (Dec)", impact: "High", event_ts: ts("2027-01-13T13:30:00Z") }], Date.now());
  const earn = C.earnItems([{ ticker: "TSM", date: "2027-01-21" }], C.membersOf([{ ticker: "TSM", group_key: "MEGACAP" }]));
  const all = C.merge(econ, earn, f);
  assert.deepEqual(plain(all.filter((x) => x.tickers.includes("TSM")).map((x) => [x.src, x.day])), [["feed", "2027-01-14"]], "TSMC's confirmed day replaces our guess");
  assert.deepEqual(plain(all.filter((x) => x.fam === "US|CPI").map((x) => x.src)), ["feed"], "one CPI line");
  assert.equal(all.length, 3);
});

test("their line takes the official release's place; the official clock and figure stay with it, their 'not confirmed' stands (21 Dec)", () => {
  /* 21 Dec: their lines carry no actual numbers, so a release that had landed would have lost its figure. Their 'not confirmed' is
     researched (Korea's year-end exports: 11 AM Seoul last year, not 9 AM) while the official calendar marks every release confirmed */
  const f = C.feedItems({ items: [
    { id: "kr", at: "2027-01-01T00:00:00Z", day: "2026-12-31", title: "Korea exports, full December", region: "KR", kind: "data", moves: ["chips", "memory"], confirmed: false, weight: 3, detail: "last year at 11 AM Seoul" },
    { id: "pce", at: "2026-12-23T13:30:00Z", day: "2026-12-23", title: "US PCE inflation, November", region: "US", kind: "data", moves: ["rates"], weight: 3 },
    { id: "tw", day: "2027-02-04", title: "Taiwan exports, January", region: "TW", kind: "data", moves: ["chips"], confirmed: false, weight: 2 },
    { id: "gdp", at: "2026-12-23T13:30:00Z", day: "2026-12-23", title: "US GDP Q3 2026, final estimate", region: "US", kind: "data", moves: ["rates"], confirmed: false, weight: 3 }] });
  const econ = C.econItems([
    { country: "KR", event: "Exports YoY (Dec)", impact: "Medium", event_ts: ts("2027-01-01T00:00:00Z") },
    { country: "US", event: "PCE Price Index YoY (Nov)", impact: "High", event_ts: ts("2026-12-23T13:30:00Z"), actual: 2.6, estimate: 2.8 },
    { country: "TW", event: "Exports YoY (Jan)", impact: "Medium", event_ts: ts("2027-02-04T08:00:00Z") }], Date.now());
  const all = C.merge(econ, [], f), by = Object.fromEntries(all.map((x) => [x.title, x]));
  assert.deepEqual(plain(all.map((x) => x.src).sort()), ["feed", "feed", "feed", "feed"], "every official line folded into theirs: one line each");
  assert.equal(by["Korea exports, full December"].confirmed, false, "their caveat stands: the official calendar cannot know the 11 AM exception");
  assert.equal(by["Korea exports, full December"].tip, "last year at 11 AM Seoul · date not confirmed");
  assert.deepEqual(plain(by["Korea exports, full December"].moves), ["chips", "memory"], "their 'what it moves' is kept");
  assert.equal(by["US PCE inflation, November"].result, "2.6% vs 2.8%", "the official figure shows once it is out");
  assert.equal(by["US PCE inflation, November"].came, "up", "under the estimate is good for stocks: green");
  assert.equal(by["Taiwan exports, January"].time, "03:00", "a line without a clock takes the official one");
  assert.equal(by["Taiwan exports, January"].confirmed, false, "with the hollow dot: the clock is the usual one, not a confirmed one");
  assert.equal(by["US GDP Q3 2026, final estimate"].confirmed, false, "nothing official to fold: their own word stands");
  assert.match(page, /it\.kind === "policy" \? "all day" : "time not set"/, "a line without a clock says so instead of a lone dot");
});

test("inside a day: what has no time first, then by the clock", () => {
  const a = { at: null, w: 3, title: "B" }, b = { at: 5, w: 1, title: "A" }, c = { at: 2, w: 1, title: "C" };
  assert.deepEqual([b, c, a].sort(C.bySlot).map((x) => x.title), ["B", "C", "A"]);
});

test("the page: read-only with the public key, every outside word escaped, a hollow dot explained, nothing cut on the TV", () => {
  const key = src.match(/const ANON = "([^"]+)"/)[1];
  assert.equal(JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role, "anon");
  assert.doesNotMatch(src + page, /service_role|SERVICE_ROLE|method: "(POST|PATCH|DELETE)"/);
  for (const f of ["esc(it.title)", "esc(it.result)", "esc(tip)", "esc(also.join(\" \"))"]) assert.ok(page.includes(f), f);
  assert.match(page, /date or time not confirmed/);
  assert.match(page, /function fitTV\(\)/, "the TV cannot scroll: an overflowing day hides its smaller lines behind +N more");
  assert.match(page, /<script src="\/calendar\/cal\.js"><\/script>/);
});

test("the TV: its first tape is the CALENDAR - the next days' world must-sees - and its label opens three weeks", () => {
  assert.match(tv, /<script src="\/calendar\/cal\.js"><\/script>/);
  assert.match(tv, /\{ key: "today", label: "Calendar →" \}/);
  assert.match(tv, /const CAL_URL = "\/calendar\/\?tv=1&bare=1";/);
  assert.match(tv, /T\.today\.name\.addEventListener\("click", openCal\)/);
  assert.match(tv, /if \(!el\("calAll"\)\.hidden && Date\.now\(\) - LAST_INPUT > 120000\) closeCal\(\);/, "back to the Station by itself: the TV has no hands");
  assert.match(tv, /\[loadCal, 300000\]/);
  assert.match(tv, /const WATCH_FILES = \[location\.pathname, "\/station-shells\/scintilla-video-v1\/", "\/calendar\/cal\.js"\];/, "a release of the reading reaches the TV");
  assert.match(tv, /if \(at >= w0 && at <= w1 && !\(x\.src === "earn" \|\| \(x\.region === "US" && \(x\.kind === "data" \|\| x\.kind === "central_bank"\)\)\)\)/, "no US release twice, no report twice");
  assert.match(tv, /setTape\("today", timeline, "", false, "no releases in the next days"\);/, "the weeks ahead are in COMING UP, not on the tape");
  assert.doesNotMatch(tv, /LATER_MARK|CAL_LATER_N/);
});

/* 21 Dec 2026. Alan, 20 Dec ~23:45 ET (relayed by the markets session): the Station "a little bit more for ... just checking in and
   reminders", the live numbers on his floating bubble. The market-wide volume panel (the bubble's own numbers) gives its place to COMING UP */
test("COMING UP: the next must-sees with how long until each, in the volume panel's place; the lights by name stay", () => {
  assert.match(tv, /<div id="coming" title="tap: the whole calendar">/);
  assert.match(tv, /<span class="lab">Coming up →<\/span><span class="lab dim">New York time<\/span>/);
  assert.match(tv, /el\("coming"\)\.addEventListener\("click", openCal\);/, "a tap opens the whole calendar");
  assert.match(tv, /<div id="walls">/, "the lights by name stay: the bubble does not show names");
  assert.doesNotMatch(tv, /loadVolume|drawChart|id="volNow"|\/api\/heartbeat/, "the bubble's numbers are not drawn twice");
  assert.match(tv, /const CAL_DAYS = 35, COMING_N = 5;/);
  assert.match(tv, /title: "reports: " \+ g\.xs\.map/, "a day's reports are one line, so they cannot push a Fed decision out");
  assert.match(tv, /while \(mv\.length && l2\.scrollWidth > l2\.clientWidth \+ 1\)/, "what it moves: as many as fit, never a word cut in half");
  assert.match(tv, /while \(list\.children\.length > 1 && list\.scrollHeight > list\.clientHeight \+ 1\) list\.lastElementChild\.remove\(\);/, "a fixed box: what does not fit waits");
  assert.match(tv, /setInterval\(\(\) => \{ try \{ renderComing\(\); \} catch \(e\) \{\} \}, 60000\);/, "the countdowns move every minute");
  /* the countdown words, run as written in the page */
  const fn = tv.slice(tv.indexOf("function untilText(x, now) {"), tv.indexOf("\nfunction renderComing() {"));
  const until = vm.runInContext("(" + fn.replace("function untilText", "function") + ")", vm.createContext({ window: { StationCal: C }, Math, Date }));
  const now = Date.parse("2026-12-21T05:05:00Z");   /* Mon 21 Dec 00:05 ET */
  const at = (iso, day) => plain(until({ at: Date.parse(iso), day }, now)), day = (d) => plain(until({ at: null, day: d }, now));
  assert.deepEqual(at("2026-12-21T21:00:00Z", "2026-12-21"), ["in 16 h", "soon"], "the House vote, Monday 16:00");
  assert.deepEqual(at("2026-12-22T08:00:00Z", "2026-12-22"), ["tomorrow", "soon"], "Taiwan's export orders, Tuesday 03:00");
  assert.deepEqual(at("2026-12-23T13:30:00Z", "2026-12-23"), ["in 2 days", ""], "PCE, Wednesday 08:30");
  assert.deepEqual(at("2026-12-21T05:25:00Z", "2026-12-21"), ["in 20 min", "soon"]);
  assert.deepEqual(at("2026-12-21T04:55:00Z", "2026-12-21"), ["just out", "out"]);
  assert.deepEqual(day("2026-12-21"), ["today", "soon"]);
  assert.deepEqual(day("2026-12-22"), ["tomorrow", "soon"]);
  assert.deepEqual(day("2027-01-07"), ["in 17 days", ""]);
});
