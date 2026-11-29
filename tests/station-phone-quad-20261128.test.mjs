/* 28 Nov 2026 (coordinator). THE PHONE STATION, REDONE. Alan: "my phone station is pretty bad. We don't really use those context lenses anymore we have
   a better set up with TradingView now ... phone station context lenses gone gives space for rebalancing. I can't really see and scroll the grid of
   videos. So like I need that. Top left rvol and such the stuff in the floating bubble. Top right grid. Lower half video." */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const phone = read("../phone/index.html"), yt = read("../station-shells/scintilla-video-v1/index.html"), vercel = JSON.parse(read("../vercel.json"));

test("the phone: the lenses and the volume graph are gone; one video pane in the quad layout; the bubble's meter over its empty top-left box", () => {
  assert.doesNotMatch(phone, /lens-v1|volume-v1/);
  assert.match(phone, /<iframe src="\/station-shells\/scintilla-video-v1\/\?shell=v1&feed=scintilla&cols=1&quad=1&qtop=64&qleft=50&view=phone"/, "the feed one thumbnail across, top right; the player across the bottom");
  assert.match(phone, /--q-top:64%; --q-left:50%;/, "the meter's box is the pane's top-left box: the same two shares as qtop / qleft");
  assert.match(phone, /#meter\{ position:absolute; left:0; top:0; width:var\(--q-left\); height:var\(--q-top\); z-index:1;/);
  assert.match(phone, /<script src="https:\/\/volume-pulse-pied\.vercel\.app\/meter\.js"><\/script>/, "his floating bubble's own meter, not a copy");
  assert.match(phone, /VolumeMeter\(document\.getElementById\("m"\), \{ api: "\/vp\/api\/heartbeat", float: false,/, "its feeds through this site");
  assert.match(phone, /grid-template-areas:"cap cap" "num num" "pace pace" "sz fl" "br tm" "hl hl" "vl vx" "vix vix" "fg \.";/, "the pill stood up as a card, every piece by its own class");
  for (const c of ["vm-tube", "vm-num", "vm-sz", "vm-fl", "vm-br", "vm-hl", "vm-vl", "vm-vx", "vm-fg"]) assert.match(phone, new RegExp("#meter \\." + c + "\\{ grid-area:|#meter \\." + c + "\\{"), c + " placed");
  assert.match(phone, /else document\.querySelector\("#m \.wait"\)\.textContent = "volume meter unavailable";/, "says so if the meter cannot load");
});

test("vercel.json: the meter's feeds come through this site (two of them do not allow other sites)", () => {
  assert.ok(vercel.rewrites.some((r) => r.source === "/vp/api/:path*" && r.destination === "https://volume-pulse-pied.vercel.app/api/:path*"));
});

test("the video pane's quad layout: top-left empty, the feed top right scrolling, the bar and the player across the bottom; it wins over the other layouts", () => {
  assert.match(yt, /const QUAD = QS\.get\("quad"\) === "1";/);
  assert.match(yt, /const QTOP = Math\.max\(30, Math\.min\(80, Number\(QS\.get\("qtop"\)\) \|\| 64\)\), QLEFT = Math\.max\(25, Math\.min\(75, Number\(QS\.get\("qleft"\)\) \|\| 50\)\);/);
  assert.match(yt, /body\.quad\{ display:grid; grid-template-columns:var\(--q-left,50%\) minmax\(0,1fr\); grid-template-rows:var\(--q-top,64%\) auto minmax\(0,1fr\); \}/);
  assert.match(yt, /body\.quad > #grid\{ grid-column:2; grid-row:1; display:grid; overflow-y:auto; grid-auto-rows:max-content;/, "whole thumbnails, scrolling inside the box");
  assert.match(yt, /body\.quad > #bar\{ grid-column:1 \/ -1; grid-row:2;/); assert.match(yt, /body\.quad > #stage\{ grid-column:1 \/ -1; grid-row:3; display:flex; min-width:0; \}/);
  assert.match(yt, /document\.body\.classList\.toggle\("quad", QUAD\); document\.body\.classList\.toggle\("stack", STACK && !QUAD\);/);
  assert.match(yt, /const besideNow = \(\) => !QUAD && \(FIXED \|\| \(BESIDE && document\.body\.classList\.contains\("playing"\)\)\);/);
  assert.match(yt, /if \(QUAD\) \{ const n = document\.getElementById\("idleNote"\); if \(n\) n\.textContent = "tap a title above to play it here"; \}/);
  /* the quad rules come after body.playing #grid{display:none}, so the feed stays on screen while a video plays */
  assert.ok(yt.indexOf("body.quad > #grid{") > yt.indexOf("body.playing #grid{ display:none; }"));
});
