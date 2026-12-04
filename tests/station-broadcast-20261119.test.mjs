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
  assert.deepEqual(labels, ["Economic →", "Scintillas →"], "two tapes: the two he called the better ones");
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

test("each tape reads its own source, read-only, with the public key", () => {
  for (const src of ["news_reads?", "econ_calendar?", "earnings_events?", "scintillas?", "rpc/\" + fn", "\"station_tape_alerts\"", "/api/heartbeat", "/api/ratios", "station_macro?", "prediction_market_latest?"]) assert.ok(page.includes(src), src);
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
