# Station route inventory — H1

Every HTML surface this repository deploys, taken from the tree rather than from memory.
Two kinds are served: a directory containing `index.html`, served at the directory path; and a
standalone `.html` file, served at its own path. The first version of this document counted
only the first kind and called it complete — `tests/station-route-inventory.test.mjs` now
regenerates both from the filesystem and fails if this document disagrees, so a new surface
cannot arrive undocumented and a retired one cannot linger here.

Generated against `main` + the visible-truth closure branch. 65 deployed HTML surfaces.

**This is an inventory, not a deployment allow-list.** It records what the repository would
serve. Whether a given surface *should* be reachable in production is a separate ruling; where
one is not wanted, exclude it in the deployment config rather than by leaving it out here.

## Where the wall is assembled

`/deck` is the Station itself. It mounts nothing directly: every pane is an **independently
versioned shell** under `/station-shells/`, pinned by `STATION_SHELL` in `deck/index.html`
and held to an exact copy of its reviewed source by the mirror tests. That pinning is the
whole point of H1 — charts, each YouTube feed and X stay separately deployable, so one can
be rolled forward or back without touching the others.

| Pane | Shell mounted by `/deck` | Reviewed source it mirrors |
| --- | --- | --- |
| chart | `/station-shells/chart-v1` | `/chart` |
| personal video | `/station-shells/personal-video-v1` | `/youtube` (personal feed) |
| scintilla video | `/station-shells/scintilla-video-v1` | `/youtube` (scintilla feed) |
| X | `/station-shells/x-v2` | `/pane-x` |
| detail (M74) | `/station-shells/detail-v1` | no standalone page — it is opened OVER the wall by `/deck/detail.js`, never navigated to |
| fundamentals (M74) | `/station-shells/fundamentals-v1` | no standalone page — a menu entry, one ticker, never in the rotation |
| floating video (S5) | `/station-shells/pip-v1` | no standalone page — the page the deck (or a top-level video pane) puts inside the Document Picture-in-Picture window; `?v=` `&start=` `&title=`, reads and writes nothing |
| TradingView chart (W1) | `/station-shells/tv-v1` | no standalone page — the WIDGETS wall's two chart slots: one TradingView Advanced Chart embed (candles, VWAP, drawing toolbar, dark, New York time, extended hours); `?t=` `&tf=` `&n=`; tells the deck (same origin) its symbol and interval; reads and writes nothing of ours |
| volume graph (W1C) | `/station-shells/volume-v1` | no standalone page — the WIDGETS wall's volume column: the research session's graph (volume-pulse) from its public feed, one GET every 8 s in session, 2 min closed; writes nothing |
| lens set (W1) | `/station-shells/lens-v1` | no standalone page — the WIDGETS wall's context lenses: RADAR (one Supabase GET) · MACRO · MINE (localStorage); quotes and sixty daily candles through the provider client; writes nothing |
| floating video, v2 (Y8) | `/station-shells/pip-v2` | no standalone page — the page the video pane (Y8) puts inside the Document Picture-in-Picture window; `?v=` `&start=` `&title=`; tells the pane (same origin) the second it is at, its end and a held autoplay; reads and writes nothing |
| live chart (W2) | `/station-shells/live-v1` | standalone at `?symbol=SPY&tf=5m`; not mounted by `/deck` yet (the coordinator wires the TV ↔ LIVE switch) — the house live-bar chart for the WIDGETS wall's two big slots, the real-time answer to `tv-v1`: candles and volume from the chart API through `/_provider/provider.js` (the whole tape, extended hours), 1m 5m 15m 30m 1h 1D, VWAP with the 09:30 and 04:00 anchors, a crosshair, his clouds painted by chart-v1's own code over `/_indicators/station-clouds.js`; `?symbol=` `&tf=` (and tv-v1's `?t=` `&tf=` `&n=` `&bare=1`); tells the deck (same origin) `SCINTILLA_LIVE_STATE`; writes only the clouds key, and only when standalone |
| live pair (W6) | `/station-shells/pair-v1` | standalone, its own URL; not on any wall — two `live-v1` charts side by side rotating his TradingView FLASH WATCH lanes: A = lane 0 (indexes + macro; SPY / QQQ → ESUSD / NQUSD outside 09:30–18:00 New York, his rule), B = lane 1 (`station_lists · radar`, one Supabase GET); 20 s a name; names the chart API does not draw at 5 minutes skipped and listed in its small print; the pointer on a chart holds it; PAUSE / PLAY, NEXT and a symbol box per chart; `?session=day|night` pins the session; reads only |

`/station-shells/video-v1` and `/station-shells/x-v1` are retained previous versions. They are
not mounted by `/deck`; they exist so a rollback is a pointer change rather than a rebuild.

`/deck` accepts scene addressing in the query string: `?scene=<id>` opens a scene by id
(`cohort`, `indexNow`, `sectorFamilies`, `themeFamilies`, the presets, or `custom`), and the
cohort scene takes two more — `?scene=cohort&cohort=<NAME>&page=<n>` opens that cohort's
rows at 1-based page `n` (e.g. `?scene=cohort&cohort=AI_SOFTWARE&page=2`). `cohort=FAV` is
the favorites entry the cohorts replace. Unknown cohort names fall back to the first
available entry once the membership read lands; the values are also remembered per browser,
so a bare `/deck` reopens the last scene/cohort/page.

## Entry points

| Route | Title | Note |
| --- | --- | --- |
| `/` | SCINTILLA · scene widgets | the Station's start: a plain visit goes to `/broadcast` (19 Nov); a visit with a query, or in a frame, to `/deck` |
| `/broadcast` | SCINTILLA · The Station | the broadcast layout (19 Nov): video + relative volume over six identical tapes, one 1920×1080 stage scaled to the window |
| `/calendar` | Station · calendar | the weeks ahead (20 Dec), Sunday to Saturday, New York time: world releases, his earnings and the markets session's catalyst list (`volume-pulse /api/catalysts`), each with what it moves; `?tv=1&bare=1` is the three-week view `/broadcast` opens from its CALENDAR tape; `?weeks=N`; reads only, public key |
| `/deck` | SCINTILLA · The Station | the Station wall; `station.scintillahub.ai/` rewrites here |
| `/station` | SCINTILLA STATION | PWA identity (`manifest.json`, `icon.svg`) |
| `/station-ipad` | SCINTILLA · Station iPad | iPad companion wrapper; frames `/deck` with the paired link |
| `/station-viewer` | SCINTILLA · Station iPad companion | companion viewer |
| `/registry` | SCINTILLA | repo/surface registry |

## Market surfaces

| Route | Title |
| --- | --- |
| `/analytics` | SCINTILLA · analytics — market regime |
| `/chart` | SCINTILLA · chart |
| `/cohort` | SCINTILLA · cohort geiger |
| `/cohorts` | SCINTILLA · cohort strip |
| `/compare` | SCINTILLA · cohort compare |
| `/econ` | SCINTILLA · economic |
| `/events` | SCINTILLA · events |
| `/geiger` | SCINTILLA · cohort geiger |
| `/geigerwall` | SCINTILLA · geiger wall |
| `/heat` | SCINTILLA · heat |
| `/news` | SCINTILLA · news |
| `/parity` | PIVOT PARITY — MU |
| `/pulse` | SCINTILLA · pulse |
| `/ranks` | SCINTILLA · ranks |
| `/ticker` | SCINTILLA · ticker tape |
| `/wall` | SCINTILLA · chart wall |

## Media surfaces

| Route | Title |
| --- | --- |
| `/youtube` | SCINTILLA · youtube feed |
| `/feed-a` | SCINTILLA · feed A — market |
| `/feed-b` | SCINTILLA · feed B — personal |
| `/pane-video` | SCINTILLA · video pane |
| `/pane-x` | SCINTILLA · X pane |
| `/tv` | SCINTILLA · tv |
| `/tvwall` | SCINTILLA · tv wall — recommendation |

## Operations surfaces

| Route | Title |
| --- | --- |
| `/health` | SCINTILLA · data health |
| `/alerts` | SCINTILLA · alerts |
| `/handoff` | SCINTILLA · hammerspoon handoff |
| `/reflow` | SCINTILLA · reflow |
| `/scenes` | SCINTILLA · scenes |
| `/components` | SCINTILLA · components — proposal |
| `/templates` | THE TEMPLATES — source files, found |

`/status` is not a route in this repository. `vercel.json` rewrites it to the `orgstatus`
Supabase function.

`/vp/api/*` is not a route in this repository either. `vercel.json` rewrites it to the research session's Volume Pulse API
(volume-pulse-pied.vercel.app/api/*) so the phone Station's volume meter - his floating bubble's own `meter.js` - reads its feeds from
this origin: two of them (`live`, `feargreed`) do not allow other sites to read them (28 Nov 2026).

## Visuals lab

`/visuals` and its twelve sub-routes — `/visuals/archive`, `/visuals/bench`, `/visuals/gallery`,
`/visuals/geiger-live`, `/visuals/geiger-motion`, `/visuals/images`, `/visuals/menu`,
`/visuals/open`, `/visuals/template`, `/visuals/theme`, `/visuals/ladder`, `/visuals/ladder/mini`. These are the look lab, not Station
surfaces; they are inventoried so the count is honest, not because the Station mounts them.

## Workshops

`/workshop/context-lens` — the Context Lens workshop (M65, 24 Sep). Eight live chart panes with the
lens in four switchable styles, for Alan to choose from. It is served but deliberately **not linked
from the deck**: the lens is off the live Station until he approves a style here.

## Standalone pages served at their own path

These are not directory routes. They answer 200 on the preview and are part of the deployed
surface whether or not anything links to them.

| Path | What |
| --- | --- |
| `/status-snapshot.html` | a captured org-status snapshot |
| `/templates/allocation-module.html` | allocation module |
| `/templates/company-full.html` | company sheet |
| `/templates/dcf.html` | DCF app |
| `/templates/dcf-methodology.html` | DCF method write-up |
| `/templates/fundamentals.html` | fundamentals sheet |
| `/templates/fundamentals-spec.html` | fundamentals spec |
| `/templates/sector-rotation.html` | sector rotation (current) |
| `/templates/sector-rotation-older.html` | sector rotation (earlier) |
| `/deliverables/20260924/ibkr-use/IBKR-USE.html` | M67 — the grey spots on Station, and which of them IBKR can fill |
| `/deliverables/20260924/station-detail/STATION-DETAIL.html` | M74 — the zoomed one-ticker view, the fundamentals view, expand-in-place and "+ rotation" |
| `/station-x-bridge-draft/offscreen.html` | X bridge draft, offscreen document — a Chrome extension file, not a Station surface, but deployed all the same |

**This table is behind the tree.** `tests/station-route-inventory.test.mjs` regenerates the list on
every run and reports eleven deliverable pages from other lanes that exist on disk and are not
documented here. M67 added its own row above rather than leave a twelfth; bringing the rest up to
date belongs with the lanes that wrote them, since each row needs its own one-line description.

`/templates/sector-rotation.html` and `/templates/sector-rotation-older.html` carry an **open
F1 item** — see the receipt. Their canonical home is the separate `scintilla-sector` project;
what is in this repository is a copy, and closing F1 needs that project's own deploy and CORS,
not this branch.

## Served dependencies — the non-HTML files in the same deploy

The surfaces above are not the whole deploy. Vercel serves every file in the repository, and
the pages depend on some of them by absolute path — a missing one is a broken page, which is
exactly how `/analytics` once ran without its provider boundary. Regenerated and enforced by
`tests/station-route-inventory.test.mjs`, the same way as the surfaces: **183 non-HTML files.**

### Load-bearing page dependencies

| Path | Loaded by |
| --- | --- |
| `/_indicators/station-clouds.js` | `/chart` + its shell mirror and `/station-shells/live-v1`, by script tag — the cloud ribbon's arithmetic and geometry, ported from the Indicator Lab's approved Cloud Workshop. Pure functions: it reads no data and draws nothing, so a chart that fails to load it simply has no ribbon |
| `/_indicators/station-rsi-fan.js` | `/chart` + its shell mirror, by script tag, with `/station-shells/detail-v1/indicators.js` for the RSI arithmetic — the Indicator Lab's locked-timeframe RSI fan (25 Sep, P2). Pure functions: parsing `?rsi=`, the no-peeking placement rule and the staleness label; it reads no data and draws nothing, so a chart that fails to load it simply has no fan |
| `/_indicators/station-geiger-bar.js` | `/chart` + its shell mirror and `/deck`, by script tag — the Hub's Geiger composite bar beside each chart badge (27 Sep, G1): the −1…+1 scale, the fill rule, the colours and each source's age rule. Pure functions: it reads no data and draws nothing, so a page that fails to load it simply has no Geiger bar |
| `/_provider/provider.js` | 23 pages by script tag — the explicit provider-native client; equity reads call named quote, candle, Geiger, and indicator products through it. (`/health` mentions it in prose but fetches the provider directly.) |
| `/_cohorts/cohort-axis.js` | 10 pages by script tag — the shared paged cohort-membership reader |
| `/_vendor/supabase-js-2.112.3-umd.min.js` | `/deck`, `/chart` + its shell mirror, by script tag with a sha384 integrity attribute — the realtime SDK, VENDORED same-origin from the npm registry's own sha512-verified tarball (the old floating-@2 jsdelivr tag is gone) |
| `/_vendor/lightweight-charts-4.1.3.standalone.production.js` | `/templates/sector-rotation.html` by script tag with a sha384 integrity attribute — vendored the same way (the old unhashed unpkg tag is gone; the retained rollback copy still uses unpkg, by ruling) |
| `/deck/scenes.js` | `/deck` — the curated scene presets |
| `/calendar/cal.js` | `/calendar` and `/broadcast`, by script tag — the calendar's one reading (20 Dec): econ_calendar, earnings_events and ticker_membership with the public key, plus the markets session's catalyst list; folds, weights, what each item moves, holidays. A TV page that fails to load it keeps its US tape as before; `/broadcast` watches this file for its self-update |
| `/deck/detail.js` | `/deck` — expand-in-place: the overlay that mounts the detail shell over the wall, the per-device "+ rotation" queue, and the DETAIL/FUNDAMENTALS menu entries. Mounts on demand and REMOVES its frame on close |
| `/station-shells/detail-v1/indicators.js` | `/station-shells/detail-v1`, by script tag — RSI, Williams %R, Stochastic, MACD and relative volume over the chart API's bars. Pure arithmetic: no fetch, no DOM, no clock |
| `/station/manifest.json` | `/deck`, `/station` — PWA identity |
| `/station/icon.svg` · `/station/icon.png` · `/station/icon-512.png` | PWA icons |
| `/station-ipad/icon.svg` · `/station-ipad/icon.png` | iPad companion icons |
| `/tokens.css` | **nothing in this repository** — served, referenced by no page here. **OWNER RULING NEEDED**: an external consumer (the hub or another deploy hot-linking the served URL) cannot be ruled out from this repo alone, so deleting it from this branch could silently break a page this branch cannot see. It stays served and inventoried until the owner rules retire-or-wire; do not mistake it for load-bearing here |

### Everything else in the deploy tree, by class

Every non-HTML file is either in the table above or in exactly one class below; the counts
are regenerated by the test, so a new file cannot arrive uncounted.

| Class | Count | What |
| --- | --- | --- |
| Browser proof rig and receipts | 93 | the real-Chromium verification rig, its fixtures, proof scripts, screenshots and receipt log — see `browser-proof/receipts/RECEIPTS.md` |
| Control manifests | 1 | the frozen machine-readable provider-native refactor boundary; deploy-visible until repository-level control artifacts receive a separate exclusion rule |
| Documentation (`*.md`) | 10 | the root docs, receipt and handoff, plus the bridge draft's README — served as text |
| Test suites (`*.test.mjs`) | 42 | the tests directory and the bridge draft's — served as text; they are the review evidence |
| X-bridge extension draft | 11 | manifest, five scripts, five icons — Chrome extension files, deployed all the same |
| Supabase sources | 8 | edge-function and migration sources — served as text, never executed by the deploy |
| Root data / config | 4 | `/MANIFEST.yaml` · `/vercel.json` (deploy config — Vercel may withhold it from serving; not probed from this session) · `/.links.yaml` · `/.gitignore` (dotfiles — serving not probed) |
| Proof captures | 1 | `/station-x-visible-crop-proof.png` |

## Testing rule that goes with this inventory

H1's other half: test on clean `main` or on a preview built from a pushed branch. A dirty
local checkout is not evidence, because the thing under test is what the deploy will serve,
not what one working tree happens to contain.
