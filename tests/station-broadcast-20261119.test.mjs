/* 19 Nov 2026 (coordinator). The Station's broadcast layout. Alan, 17:20 ET on his photo of the TV (relayed): "It's garbage... The
   proportions, these tapes, the relative volume, they stacked it... cropped... we have to have earnings, economic, scintillas, sigma moves,
   these bar alerts, the volume alerts... I don't use these charts... and these sliders" + a live AI read; 17:55: "the fonts are all
   inconsistent... Tapes in one place, other tapes in another. Inconsistent tapes." These tests hold the rules the page was built on. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const page = read("../broadcast/index.html");
const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));

test("the app's start: a plain visit opens the broadcast layout; a query or a frame keeps the old wall", () => {
  const root = read("../index.html");
  assert.match(root, /location\.replace\(\(window\.top === window && !location\.search \? "\/broadcast\/" : "\/deck\/"\) \+ location\.search \+ location\.hash\)/);
});

test("one stage, 1920 x 1080, scaled whole to the window - the TV, the MacBook and the iMac show the same picture", () => {
  assert.match(css, /#stage\{[^}]*width:1920px; height:1080px;/);
  assert.match(page, /Math\.min\(innerWidth \/ STAGE_W, innerHeight \/ STAGE_H\)/);
});

test("one typeface and four sizes - no font size anywhere but the four", () => {
  assert.match(css, /--f:ui-monospace/);
  assert.equal((css.match(/font-family:/g) || []).length, 1, "the typeface is set once, on the page");
  assert.match(css, /--s1:22px; --s2:30px; --s3:44px; --s4:72px;/);
  const sizes = [...css.matchAll(/font-size:([^;}]+)/g)].map((m) => m[1].trim());
  for (const s of sizes) assert.match(s, /^var\(--s[1-4]\)$/, "font-size " + s);
  for (const m of page.matchAll(/font-size="(\d+)"/g)) assert.equal(m[1], "22", "chart text is the label size");
});

test("the bottom reads from the couch: one spotlight for what just happened, over two big tapes", () => {
  assert.match(page, /id="spot"/, "the spotlight");
  const labels = [...page.matchAll(/\{ key: "(\w+)", label: "([^"]+)" \}/g)].map((m) => m[2]);
  /* 22 Nov 23:40, Alan: the tapes are to look like the Hub's economic tape ("That's the best one"): its label cell names them */
  /* 20 Dec: the first one is his CALENDAR now ("there's this calendar thing on station that we could make a little bit more detailed") */
  assert.deepEqual(labels, ["Calendar →", "Scintillas →"], "two tapes: the two he called the better ones");
  assert.match(css, /#bottom\{[^}]*grid-template-rows:196px 116px 116px/);
  assert.match(css, /\.track\{[^}]*font-size:var\(--s2\)/, "tape text 30 px, letter-spaced, as the Hub's tape (22 Nov: \"I read so much\")");
  assert.match(css, /#spot \.a\{ font-size:var\(--s4\)/, "the spotlight line 72 px");
  assert.match(page, /const SPEED = 90;/, "both tapes crawl at the same speed");
  assert.match(css, /mask-image:linear-gradient/, "words fade at the edges instead of being cut");
  for (const src of ["read", "econ", "earn", "scint", "candle", "vol"]) assert.match(page, new RegExp('announce\\("' + src + '"'), src + " can take the spotlight");
});

test("what he does not use is gone: no lens charts, no sliders, no FAVORITES strip, no X", () => {
  const code = page.replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "");   /* the notes may name them; the page may not use them */
  for (const gone of ["lens-v1", "x-v2", "tapes-v1", "FAVORITES", "rvol"]) assert.ok(!code.includes(gone), gone);
});

/* 21 Dec 2026: the market-wide volume panel (/api/heartbeat) gave its place to COMING UP - those numbers are on his floating bubble */
test("each tape reads its own source, read-only, with the public key", () => {
  for (const src of ["news_reads?", "econ_calendar?", "earnings_events?", "scintillas?", "rpc/\" + fn", "\"station_tape_alerts\"", "/api/ratios", "station_macro?", "prediction_market_latest?"]) assert.ok(page.includes(src), src);
  assert.match(page, /when: "Polymarket"/, "the Fed odds say where they come from - never called FedWatch");
  assert.doesNotMatch(page, /service_role|SERVICE_ROLE/);
});

test("the video part is the Station's own feed + player, and its feed tabs still switch", () => {
  assert.match(page, /\/station-shells\/scintilla-video-v1/); assert.match(page, /\/station-shells\/personal-video-v1/);
  assert.match(page, /e\.data\.sc === "video-feed"/);
  assert.match(page, /querySelector\("\[data-v\]"\)/, "the newest video is cued, so the player is never a black box");
});

test("a release reaches an open Station: only a video he is using holds it - a cued one never does (19 Nov 21:55)", () => {
  assert.match(page, /function videoBusy\(\)/);
  assert.match(page, /b\.dataset\.scShell === "2"\) return b\.dataset\.scFloat === "1" \|\| \["1", "2", "3"\]\.includes\(b\.dataset\.scPlay \|\| ""\)/,
    "busy = playing, paused or buffering, or floating");
  assert.match(page, /\(idle > 120000 && !videoBusy\(\)\) \|\| \(nightNY\(\) && idle > 3600000\)\)\) location\.reload\(\)/, "the reload rule + the night valve");
  assert.doesNotMatch(page, /&& !VIDEO_ON\) location\.reload/, "the old rule (any video in the player holds the release) is gone");
  assert.match(page, /el\("videoFrame"\)\.addEventListener\("load", watchVideoInput\)/, "touching the video column counts as touching the Station");
});

test("both video shells mark what the player is really doing, and stay twins", () => {
  const a = read("../station-shells/scintilla-video-v1/index.html"), b = read("../station-shells/personal-video-v1/index.html");
  assert.equal(a, b, "the two shells are identical");
  for (const m of ['document.body.dataset.scShell = "2";', "markPlayer(Number(event.data));", "markPlayer(null);",
    'document.body.dataset.scFloat = "1";', "delete document.body.dataset.scFloat;"]) assert.ok(a.includes(m), m);
});

test("4 Dec: the once-a-day readings have their place beside the spotlight, and every chart behind them", () => {
  assert.match(css, /#spot\{ grid-template-columns:340px 1fr 640px; \}/, "the same three columns as the tapes under it");
  assert.match(page, /\/data\/lab\/daily\/checks\.json/, "the markets session's own file");
  for (const id of ["hy", "ccc", "gap", "ig", "y2", "real", "sofr", "res", "breadth", "dram", "h100", "b200"]) assert.ok(page.includes('["' + id + '", "'), id + " is shown");
  assert.match(page, /id="dailyAll" hidden/, "the full page opens over the stage");
  assert.match(page, /\[loadDaily, 900000\]/, "read every 15 minutes: it changes twice a day");
});

test("4 Dec: the spotlight takes the biggest size that shows it whole - no line is cut because the box beside it took 640 px", () => {
  assert.doesNotMatch(page, /\.length > (32|92)/, "sizes are measured, not guessed from a count of letters");
  assert.match(css, /#spot \.a\.long\{ font-size:var\(--s3\)/); assert.match(css, /#spot \.a\.long\.xl\{ font-size:var\(--s2\)/);
  /* the page's own rule, run on a text column of 866 px with the typeface's 0.602 em letters */
  const src = page.slice(page.indexOf("const SPOT_FIT"), page.indexOf('addEventListener("resize", () => { FIT.k = null; })'));
  const W = 866, type = { a: [72, 1], "a long": [44, 2], "a long xl": [30, 3], b: [30, 2], "b long": [22, 3] };
  const node = (text) => ({ textContent: text, className: "", get t() { return type[this.className.replace(/ (up|dn)$/, "")]; },
    get lines() { return Math.max(1, Math.ceil(text.length * this.t[0] * 0.602 / W)); }, get clientWidth() { return W; },
    get scrollWidth() { return this.className.split(" ")[0] === "a" && this.t[1] === 1 ? text.length * this.t[0] * 0.602 : W; },
    get scrollHeight() { return (this.t[1] === 1 ? 1 : this.lines) * this.t[0] * 1.2; }, get clientHeight() { return Math.min(this.t[1] === 1 ? 1 : this.lines, this.t[1]) * this.t[0] * 1.2; } });
  const fit = (big, small, cls) => { const A = node(big), B = node(small); A.parentElement = { clientWidth: W, scrollWidth: W, clientHeight: 194, get scrollHeight() { return Math.max(194, A.clientHeight + B.clientHeight + 10); } };
    new Function("el", src + " return fitSpot;")((id) => (id === "spotA" ? A : B))(cls); return [A.className, B.className]; };
  assert.deepEqual(fit("MU ▲ +7.3%", "moving 3.1× its usual day", "up"), ["a up", "b"], "short: 72 px");
  assert.deepEqual(fit("Non Farm Payrolls in 7h 27m", "high impact · estimate 130 · previous 119"), ["a long", "b"], "27 letters: 44 px, whole - it was cut after \"in\"");
  assert.deepEqual(fit("Semis rally, bitcoin breaks, jobs data stokes Fed-hike talk", "x".repeat(150)), ["a long", "b long"], "a headline: 44 px on two lines");
  assert.deepEqual(fit("AI trade breaks: chips and neoclouds sink, defensives catch the money", "x".repeat(150)), ["a long xl", "b long"], "the longest headline so far: 30 px, whole");
  assert.deepEqual(fit("14 names at resistance", "x".repeat(217), "dn"), ["a long dn", "b long"], "when nothing shows both whole, the big line stays big");
});

test("4 Dec: the once-a-day numbers read as on the markets session's page, and an old file says so", () => {
  const src = page.match(/const dailyNum = \(t, v, chg\) => \{[\s\S]*?\n  return [^\n]*\};/)[0], num = new Function(src + " return dailyNum;")();
  const bp = { unit: " bp", dec: 0 }, pc = { unit: "%", dec: 2 }, usd = { unit: "$", dec: 2 }, tn = { unit: "T", dec: 2 }, none = { unit: "", dec: 2 };
  assert.equal(num(bp, -12), "−12bp", "a reading under zero keeps its minus"); assert.equal(num(bp, 9), "9bp"); assert.equal(num(bp, 5, true), "+5bp");
  assert.equal(num(pc, 4.86), "4.86%"); assert.equal(num(pc, 0.23, true), "+0.23", "a yield's change is points, not percent");
  assert.equal(num(usd, 58.3), "$58.30"); assert.equal(num(usd, -2.467, true), "−$2.47"); assert.equal(num(tn, 2.905422), "2.91T"); assert.equal(num(tn, -0.0582, true), "−0.06");
  assert.equal(num(none, 3.48), "3.48"); assert.equal(num(none, -0.29, true), "−0.29");
  assert.match(page, /t\.w1 == null \? "&nbsp;"/, "no week of data yet: nothing, not a zero");
  assert.match(page, /> 4 \* 86400000/, "older than a long weekend: the box says so in amber");
  assert.equal((page.match(/id="tclock"/g) || []).length, 1, "every id once");
});
