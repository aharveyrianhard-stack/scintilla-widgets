/* SCINTILLA STATION — EXPLICIT PROVIDER-NATIVE CLIENT
   ===================================================
   Station calls this client by product result: equityQuotes, equityGeiger, equityCandles,
   fmpDailyIndicators and massiveMinuteIndicators. The client never intercepts fetch(), never rewrites pg(),
   and never makes an obsolete table-shaped request mean provider truth.

   Equity price, previous close and completed candles come from Massive. Geiger comes from the
   accepted Massive provider-bar artifact under the exact Equalizer receipt. Raw daily technical
   indicators come from the FMP provider indicator index with provider date and FORMING/SETTLED
   provenance intact. Current Massive-native minute indicators come from the bounded provider
   endpoint. The two catalogs remain separate and never feed or substitute for each other.

   ONE SOURCE (2026-09-22). Every PRICE the Station shows comes from the chart API: equities from
   Massive, and the macro series VIX, DXY and US10Y from FMP through the same API, with the provider
   stated on every row. The retained Supabase PRICE lanes (the non-equity quote table, the retained
   candle table, the realtime tick channels) are RETIRED: SC_NON_EQUITY.quotes and .candles now
   refuse by name. A symbol the chart API does not carry is a NAMED absence on the pane, never a
   stale line. The one retained non-equity Supabase read left here is the Geiger adapter (a score,
   not a price); it is exposed only through SC_NON_EQUITY.geiger.

   RULES:
     - NO SILENT FALLBACK. Missing or failed provider data is named and remains unavailable.
     - OWNERSHIP FAILS CLOSED. The provider universe must exactly match the canonical 364 symbols.
     - NOTHING IS RECOMPUTED HERE except the quote change and percentage from the provider's own
       price and previous completed daily close. Indicators and bars remain provider-native.
*/
(function () {
  'use strict';
  /* 30 Dec 2026 - the chart service lives in our own database (function chart-api). Alan, 29 Dec: "Fly can go completely", "we're
     replacing massive in general with the FMP". Same routes, same shapes; prices once a minute; every answer names its source.
     Undo: put https://scintilla-massive-chart-api.fly.dev back here (while the Fly machines still exist). */
  var API = 'https://wadinxqplrggagkvrdag.supabase.co/functions/v1/chart-api';

/* SESSION-FRESHNESS BEGIN — identical copy in Hub index.html and Station _provider/provider.js; keep byte-identical */
/* A DAILY INDICATOR IS CURRENT WHEN IT BELONGS TO THE LAST SESSION THAT SHOULD HAVE SETTLED.
   The provider's daily rows carry a session DATE (source_date) and a state (FORMING while that session was open,
   SETTLED after its close). Judging them by clock distance from midnight, or by when they were fetched, gave wrong
   answers both ways: a Sep-17 SETTLED close read at 01:05 ET on Sep 18 was called "AGE 29H · STALE (1d)" (MEASURED
   2026-09-18), while a month-old value fetched five minutes ago would have passed a fetched-at gate. The rule here is
   the calendar's: New York weekday sessions, NYSE holidays skipped, a session expected to be settled from
   GS_SESSION_SETTLE_ET minutes after ET midnight (the 16:00 close plus four hours for the provider's settled print).
   A SETTLED reading of the expected session is CURRENT; so is today's session while it is honestly FORMING (before the
   exporter's 16:15 ET settlement boundary) or once it is SETTLED after it. Any earlier session is STALE by N sessions.
   FAIL CLOSED, never promoted: a missing, unparseable, non-session or future-dated session date; a session_state
   that is not exactly FORMING or SETTLED (the provider contract admits only those two); a FORMING snapshot whose
   session has since closed (it is an intraday value, not that day's close); a SETTLED claim for a session that has
   not reached its settlement boundary. fetched_at is never a freshness input. */
var GS_NYSE_HOLIDAYS = ["2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25","2026-06-19","2026-07-03","2026-09-07","2026-11-26","2026-12-25",
  "2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31","2027-06-18","2027-07-05","2027-09-06","2027-11-25","2027-12-24"];
var GS_SESSION_SETTLE_ET = 20 * 60;
var GS_SESSION_CLOSE_BUFFER_ET = 16 * 60 + 15;   /* the exporter's own FORMING -> SETTLED boundary (dailySessionState) */
function gsNyClock(nowMs) {
  var parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(nowMs));
  var v = {}; for (var i = 0; i < parts.length; i++) v[parts[i].type] = parts[i].value;
  return { date: v.year + "-" + v.month + "-" + v.day, minutes: (+v.hour % 24) * 60 + (+v.minute) };
}
function gsIsTradingDay(dateStr) {
  var dow = new Date(dateStr + "T12:00:00Z").getUTCDay();
  return dow >= 1 && dow <= 5 && GS_NYSE_HOLIDAYS.indexOf(dateStr) < 0;
}
function gsPrevTradingDay(dateStr) {
  var t = Date.parse(dateStr + "T12:00:00Z");
  for (var i = 0; i < 15; i++) { t -= 86400e3; var d = new Date(t).toISOString().slice(0, 10); if (gsIsTradingDay(d)) return d; }
  return dateStr;
}
function gsExpectedSettledSession(nowMs) {
  var ny = gsNyClock(Number.isFinite(nowMs) ? nowMs : Date.now());
  return (gsIsTradingDay(ny.date) && ny.minutes >= GS_SESSION_SETTLE_ET) ? ny.date : gsPrevTradingDay(ny.date);
}
function gsDailySessionFreshness(sourceDate, sessionState, nowMs) {
  var now = Number.isFinite(nowMs) ? nowMs : Date.now();
  var sd = String(sourceDate == null ? "" : sourceDate).slice(0, 10);
  var expected = gsExpectedSettledSession(now);
  var state = sessionState == null ? "" : String(sessionState).trim();
  var stateValid = state === "FORMING" || state === "SETTLED";
  var out = { known: false, stale: true, current: false, settled: state === "SETTLED", state: stateValid ? state : (state ? "INVALID" : "UNSTATED"),
    sourceDate: sd || null, expected: expected, sessionsBehind: null, reason: "" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sd) || !isFinite(Date.parse(sd + "T12:00:00Z"))) { out.reason = "no session date"; return out; }
  out.known = true;
  var ny = gsNyClock(now), today = ny.date;
  if (sd > today) { out.reason = "session date " + sd + " is after today (" + today + " New York)"; return out; }
  if (!gsIsTradingDay(sd)) { out.reason = sd + " is not a trading session"; return out; }
  if (!stateValid) { out.reason = "not admitted: session state " + (state ? "'" + state.slice(0, 24) + "' is not FORMING or SETTLED" : "missing"); return out; }
  if (sd >= expected) {
    var closed = sd < today || ny.minutes >= GS_SESSION_CLOSE_BUFFER_ET;      /* has this session passed its settlement boundary? */
    if (state === "FORMING" && closed) { out.reason = "a forming snapshot of " + sd + ", whose session has since closed — not the settled value"; return out; }
    if (state === "SETTLED" && !closed) { out.reason = "marked SETTLED before the " + sd + " session reached its settlement boundary"; return out; }
    out.stale = false; out.current = true; out.sessionsBehind = 0;
    out.reason = sd === expected ? "expected session" : "today's session, " + (out.settled ? "settled" : "forming");
    return out;
  }
  var n = 0, d = expected;
  while (d > sd && n < 400) { n++; d = gsPrevTradingDay(d); }
  out.sessionsBehind = n;
  out.reason = n + " session" + (n === 1 ? "" : "s") + " behind the expected " + expected + " session";
  return out;
}
/* SESSION-FRESHNESS END */

  var S = window.SC_PROVIDER = {
    api: API,
    bound: false,
    equalizer_receipt: null,
    counts: { quotes: 0, geiger: 0, candles: 0, indicators: 0, passthrough_non_equity: 0, unsatisfied: 0,
              transport_failures: 0, partial_batches: 0, slow_reads: 0 },
    unsatisfied: [],
    /* Transport failures are kept SEPARATELY from named absences. One is "we could not ask",
       the other is "we asked and the answer was no". A single list would lose that. */
    transport_failures: [],
    /* The provider's own compute time for the Geiger, carried verbatim. Null means unknown -
       never a stand-in read from this machine's clock. */
    geiger_computed_utc: null,
    /* Whether the last Geiger payload was computed under the accepted equalizer. Null until a
       read has happened; false is a hard stop, not a note. */
    equalizer_accepted: null,
    /* Set by a page that wants to hear when a provider read passes the SOFT threshold, so it
       can paint delayed and keep retrying while the request continues. Assigning this is the
       whole subscription; the client never cancels on its account. */
    onSlowRead: null,
    /* What is known about the ownership universe, and whether it was VERIFIED complete. Any
       surface that wants to show the universe reads this rather than counting rows it happens
       to have received. */
    ownership: { verified: false, count: null, expected: null, reason: 'not yet read' },
    /* SYNCHRONOUS MEMBERSHIP FOR NON-FETCH CALL SITES.
       The provider client cannot see Supabase REALTIME, which delivers rows over a WebSocket and
       never calls fetch at all. deck's station-deck-lq channel and chart's lq channel both wrote
       equity prices straight into the render path, bypassing every guard in this file - and
       transport diagnostics stayed empty the whole time, which made the provider path look clean while a
       legacy price moved a provider-owned symbol. Those handlers need an ANSWER NOW, not a
       promise, so the owned map is published here as it resolves. */
    owned_map: null,
    isProviderOwned: function (sym) {
      var m = window.SC_PROVIDER.owned_map;
      return !!(m && m[String(sym || '').toUpperCase()]);
    },
    /* THE THIRD STATE THE REALTIME GUARDS WERE MISSING.
       isProviderOwned answers false both for "the provider does not own this" and for "we do
       not know yet" - and the Realtime handlers treated false as permission to write a legacy
       price. Before the first /geiger resolves, or after it fails, that let a legacy equity
       price patch a provider-owned chart: the exact bypass those guards exist to close, open
       during the window they are most needed. Ownership is knowledge or it is nothing. */
    ownershipKnown: function () {
      var S2 = window.SC_PROVIDER;
      /* Verified, not merely present. A partial map is not knowledge. */
      return !!(S2.ownership && S2.ownership.verified && S2.owned_map && Object.keys(S2.owned_map).length);
    },
    realtime_unknown_ownership_refused: 0,
    realtime_equity_refused: 0,
    realtime_nonequity_passthrough: 0,

    /* NAMED ABSENCE, IN TWO SEPARATE LANES.
       `unsatisfied` is a rolling diagnostic log capped at 40 entries; it cannot answer "why is
       THIS pane empty" once the log has rolled, so a name a caller can paint is kept here.

       THE LANES DO NOT TOUCH. A quote absence is about a symbol; a history absence is about a
       symbol on one timeframe. Writing both keys for every absence made them one lane wearing
       two names: a candle answer of TIMEFRAME_NOT_MAPPED on MU/3h wrote MU as well, so MU's
       PRICE then read as a named absence it had never been given - and a later successful
       candle read on any timeframe deleted MU, erasing a real quote absence that was still
       true. Each lane now writes and clears only its own key.

         quote absence           -> "SYM"
         history/candle absence  -> "SYM|TF"   (tf is required; without one there is no lane) */
    absences: {},
    absenceFor: function (sym, tf) {
      var a = window.SC_PROVIDER.absences;
      var key = String(sym || '').toUpperCase();
      /* Asking about a timeframe asks the history lane only. Asking without one asks the quote
         lane only. Neither answers for the other. */
      return tf ? (a[key + '|' + String(tf)] || null) : (a[key] || null);
    },
    noteAbsence: function (sym, tf, reason) {
      var a = window.SC_PROVIDER.absences;
      var key = String(sym || '').toUpperCase();
      var named = String(reason || 'NOT_OBSERVED_BY_STREAM');
      if (tf) a[key + '|' + String(tf)] = named; else a[key] = named;
      return named;
    },
    clearAbsence: function (sym, tf) {
      var a = window.SC_PROVIDER.absences;
      var key = String(sym || '').toUpperCase();
      if (tf) delete a[key + '|' + String(tf)]; else delete a[key];
    }
  };

  /* The canonical names. NOT_OBSERVED_BY_STREAM is the stream's own answer for a symbol it
     does not carry; the other two describe an ask this surface cannot form, which is a
     different fact and is not disguised as the first. */
  var ABSENCE_NOT_OBSERVED = 'NOT_OBSERVED_BY_STREAM';
  var ABSENCE_TIMEFRAME_NOT_MAPPED = 'TIMEFRAME_NOT_MAPPED';
  var ABSENCE_TICKER_FILTER_REQUIRED = 'TICKER_FILTER_REQUIRED';
  var ABSENCE_INDICATOR_BASIS = 'INDICATOR_BASIS_NOT_VERIFIED';
  var ABSENCE_NO_RETAINED_HISTORY = 'NO_RETAINED_HISTORY';
  var INDICATOR_UNIVERSE_SHA256 =
    '7ad595cc4db5e1fd0bb63bb3780ac1450a938e6fa068df944aeec71445556063';
  var FMP_INDICATOR_MANIFEST_SHA256 =
    'f0732502ff280b40920cb6ededc6cff0965eaaf971688aa66c7fa9647f2b04e7';
  var MASSIVE_INDICATOR_MANIFEST_SHA256 =
    '2879b00ec0b681cdfd8055b252a425a52e9cffa016d83c8a76f29f429bcbc111';
  /* Exact owner-accepted catalogs. A missing contract is represented individually as
     NAMED_UNAVAILABLE. The whole snapshot is never thrown away merely because a newly listed
     equity has too little completed history for (for example) SMA 200. */
  var FMP_DAILY_INDICATOR_SPECS = [
    ['fmp.ema.5.daily','ema',5], ['fmp.ema.8.daily','ema',8],
    ['fmp.ema.13.daily','ema',13], ['fmp.ema.21.daily','ema',21],
    ['fmp.ema.34.daily','ema',34], ['fmp.sma.50.daily','sma',50],
    ['fmp.sma.100.daily','sma',100], ['fmp.sma.150.daily','sma',150],
    ['fmp.sma.200.daily','sma',200], ['fmp.wma.20.daily','wma',20],
    ['fmp.dema.20.daily','dema',20], ['fmp.tema.20.daily','tema',20],
    ['fmp.rsi.14.daily','rsi',14],
    ['fmp.standarddeviation.20.daily','standarddeviation',20],
    ['fmp.williams.14.daily','williams',14], ['fmp.adx.14.daily','adx',14]
  ].map(function (x) { return { id:x[0], family:x[1], period_length:x[2],
    key:x[1] + ':' + x[2] }; });
  var MASSIVE_MINUTE_INDICATOR_IDS = [
    'massive.sma.close.50.minute.adjusted',
    'massive.sma.close.100.minute.adjusted',
    'massive.sma.close.150.minute.adjusted',
    'massive.sma.close.200.minute.adjusted',
    'massive.ema.close.5.minute.adjusted',
    'massive.ema.close.8.minute.adjusted',
    'massive.ema.close.13.minute.adjusted',
    'massive.ema.close.21.minute.adjusted',
    'massive.ema.close.34.minute.adjusted',
    'massive.macd.close.12-26-9.minute.adjusted',
    'massive.rsi.close.14.minute.adjusted'
  ];

  /* One place builds the named-absence error, so every call site raises the same shape and a
     caller can tell "the stream said no" from "the read fell over" with one property. */
  /* the session-freshness rule is the one gate every Station daily-indicator surface asks (geiger, sector rotation) */
  S.dailySessionFreshness = gsDailySessionFreshness;
  S.expectedSettledSession = gsExpectedSettledSession;

  S.absenceError = function (reason, sym, tf) {
    var named = S.noteAbsence(sym, tf, reason);
    var err = new Error(named);
    err.scAbsence = named;
    err.scTicker = sym == null ? null : String(sym).toUpperCase();
    err.scRange = tf == null ? null : String(tf);
    return err;
  };

  // ---- caches. Short TTLs matching each route's own cache-control. -----------------------------
  /* ONE CLOCK FOR MANY SYMBOLS WAS THE BUG.
     `qCache.at` was a single receipt time for the whole map, refreshed by ANY successful
     fetch. So a batch for AAPL at 10:00:05 renewed the apparent freshness of an MU row read at
     09:00:00, and the warm path then served that hour-old price as a five-second-old one. On a
     rotating wall - which is every Station wall - that is not an edge case, it is the normal
     path. Each symbol now carries its own receipt time and is judged on it alone. */
  var qCache = { map: {}, at: {} }, gCache = { at: 0, map: null }, gDetailCache = {}, ownedAt = 0, owned = null,
      ownedFlight = null, ownedController = null, ownedWaiters = 0, ownedSticky = false;

  /* A FAILED READ IS NOT AN EMPTY ANSWER.
     jget used to swallow every network error, timeout, 5xx and auth failure into `null`, and
     each caller then turned that null into an empty result. Downstream, an empty result is
     indistinguishable from "the stream does not carry this" - so a provider OUTAGE painted
     itself as a settled, permanent, named absence, and the surfaces stopped retrying it. The
     two must stay apart from here all the way to the pane, so transport failure is raised as
     a typed error and never converted into data. */
  function transportError (why, url, status) {
    var err = new Error(why);
    err.scTransport = true;
    err.scStatus = status == null ? null : status;
    err.scUrl = String(url || '').slice(0, 200);
    S.counts.transport_failures++;
    if (S.transport_failures.length < 40) S.transport_failures.push({ why: why, status: err.scStatus, url: err.scUrl });
    return err;
  }
  /* SLOW IS NOT DEAD, AND A HARD BOUND MUST NOT SAY IT IS.
     A request that never settles left the deck's in-flight flag set forever - no timeout, no
     rejection, no retry, and a wall that never moved again. So a bound is needed. But the first
     bound was a single 4.5s hard abort, and measurement says that is the wrong shape: five
     read-only /quotes probes returned 200 with time-to-first-byte of 0.84s, 6.86s, 1.27s, 2.71s
     and 0.27s. One in five valid reads was over 4.5s, so a hard abort there would have called a
     working provider unreachable a fifth of the time - manufacturing an outage out of latency.

     Two thresholds, doing two different jobs:

       SOFT (4.5s)  the UI's patience. The pane says delayed and starts retrying, because after
                    four and a half seconds a reader deserves to be told something. The request
                    is NOT cancelled: if it lands before the hard bound, its answer is used and
                    the pane recovers. A slow read is still a read.

       HARD (20s)   the ceiling that guarantees settlement. Chosen at roughly 3x the slowest
                    observed good response, so ordinary tail latency stays inside it and a
                    genuinely dead socket cannot hold a request open forever.

     A caller's own signal still cancels immediately - the caller's intent outranks both. */
  var PROVIDER_SOFT_MS = 4500;
  var PROVIDER_HARD_MS = 20000;
  function jget (url, signal, onSlow) {
    var controller = typeof AbortController === 'undefined' ? null : new AbortController();
    var settled = false;
    var hard = controller ? setTimeout(function () { controller.abort(); }, PROVIDER_HARD_MS) : null;
    var soft = setTimeout(function () {
      if (settled) return;
      S.counts.slow_reads++;
      /* Reported, not cancelled. The caller may paint delayed and retry while this continues.
         `onSlow` is the per-call hook; `S.onSlowRead` is the page-wide one, so a surface that
         does not thread a callback through every call site still hears about a late read. */
      if (typeof onSlow === 'function') { try { onSlow(url); } catch (e) {} }
      if (typeof S.onSlowRead === 'function') { try { S.onSlowRead(url); } catch (e) {} }
    }, PROVIDER_SOFT_MS);
    var done = function () { settled = true; if (hard) clearTimeout(hard); clearTimeout(soft); };
    /* A caller's own signal aborts this read outright; it is intent, not impatience.
       AND AN ALREADY-ABORTED SIGNAL IS STILL AN ABORT. Registering a listener only catches an
       abort that happens LATER, so a signal aborted before the read started was never noticed:
       the request then ran to the 20s hard bound while its caller had long since given up. That
       is reachable through the warm-ownership path, where providerOwned resolves from a cached
       map without touching the signal and the very next call inherits it already aborted. */
    if (signal && signal.aborted) {
      done();
      return Promise.reject(transportError('provider unreachable: cancelled by the caller', url, null));
    }
    if (signal && controller && typeof signal.addEventListener === 'function')
      signal.addEventListener('abort', function () { controller.abort(); }, { once: true });
    return fetch(url, controller ? { signal: controller.signal } : undefined).then(function (r) {
      return r;
    }, function (e) {
      done();
      var aborted = e && e.name === 'AbortError';
      var why = !aborted ? ((e && e.message) || 'network')
        : (signal && signal.aborted ? 'cancelled by the caller'
                                    : 'no response within ' + PROVIDER_HARD_MS + 'ms');
      throw transportError('provider unreachable: ' + why, url, null);
    }).then(function (r) {
      if (!r.ok) {
        /* A refused read may still carry the provider's NAMED answer (2026-09-22): a 404 whose body
           names an absence is a settled "no", not a transport failure. The body travels on the
           error so a caller can tell the two apart; the status stays a transport status. */
        return r.json().then(function (j) {
          done();
          var refused = transportError('provider HTTP ' + r.status, url, r.status);
          if (j && typeof j === 'object') refused.scBody = j;
          throw refused;
        }, function () { done(); throw transportError('provider HTTP ' + r.status, url, r.status); });
      }
      /* The bound covers the BODY too - headers arriving is not an answer. */
      return r.json().then(function (j) { done(); return j; }, function () {
        done();
        throw transportError('provider body was not JSON', url, r.status);
      });
    });
  }

  /* OWNERSHIP MUST FAIL CLOSED, AND "PRESENT" IS NOT "COMPLETE".
     Two versions of the same fail-open lived here. The first resolved a cold /geiger failure to
     {}, and an empty ownership map means "the provider owns nothing" - so every equity looked
     like a non-equity and went straight to the legacy Supabase tables, silently reinstating the
     exact data path this client exists to close.

     The second was subtler and survived the first repair: ANY payload carrying a `symbols`
     object was accepted, including an empty or partial one. A response listing 12 symbols
     published a 12-symbol ownership map, and the other 353 equities were then classified as
     non-equities and routed to legacy. The completeness check on the Geiger payload could not
     catch it, because the list of symbols it checked was derived from the very same truncated
     map - it was asking the answer to confirm itself.

     So the map must be VERIFIED COMPLETE before it is allowed to classify anything. The
     provider's universe is a known size; a payload of any other size is a disagreement, and a
     disagreement fails closed with a named reason rather than quietly becoming the new truth.
     (Until 27 Sep, EXPECTED_EQUITY_UNIVERSE was a pinned size moved by hand at every admission;
     admission v2 replaced the pin with the checks described below, which still fail closed.)

     A previously VERIFIED map still survives a bad read - that is knowledge, not a guess. */
  /* ADMISSION V2 (27 Sep) — THE STATION IS NOT A GATE. Alan: "why does a new ticker have to go through
     the Station page?" This number no longer gates anything. What still gates ownership, and fails
     closed exactly as before: the payload must be self-consistent (count = symbols, sha256 over the
     symbols = the digest it claims) and, wherever the page binds a canonical reader, equal name by
     name to the active equity rows of public.tickers. A new admission therefore needs no Station
     change; a split between the chart API and the Hub's rows is still refused with its names. The
     value below is kept only as the size last seen when it was a pin, for reviewers. */
  var EXPECTED_EQUITY_UNIVERSE = null;
  var LAST_PINNED_EQUITY_UNIVERSE = 364;
  /* THE MACRO SERIES THE CHART API CARRIES FROM FMP (2026-09-22): VIX, DXY, US10Y, and from 26 Sep
     the index futures ESUSD/NQUSD too. Same /candles route, provider stated on every response.
     Anything else that is not provider-owned equity is NOT_SERVED_BY_CHART_API - a named absence
     the pane paints, never a legacy table read. */
  var MACRO_SYMBOLS = { VIX: 1, DXY: 1, US10Y: 1, DXUSD: 1, CLUSD: 1, GCUSD: 1, SIUSD: 1, BTCUSD: 1, ESUSD: 1, NQUSD: 1 };
  /* THE CBOE PUT/CALL SERIES (2026-09-23): PCC, PCCE, PCCI, PCSPX. Same /candles route, same
     sibling-namespace pattern as the macro series, publisher stated on every response. They are
     daily-only and never live - Cboe prints one number per session after the close - so the pane
     reads them exactly like a daily series and names the session on screen. */
  var PUTCALL_SYMBOLS = { PCC: 1, PCCE: 1, PCCI: 1, PCSPX: 1 };
  /* SCINTILLA'S OWN INTRADAY PUT/CALL (2026-09-24, M38): SCPCE equity, SCPCI index. Computed
     from Alan's own IB Gateway - IBKR publishes each underlying's running call and put volume
     (generic tick 100 -> tick types 29/30), never a ratio - and served by the chart API from
     public.ibkr_putcall_minute. Same /candles route, same gate: no second data path opens for
     them, and until the chart API carries them a request returns NOT_SERVED_BY_CHART_API,
     which is what the pane prints in words instead of a number. */
  var SCINTILLA_PUTCALL_SYMBOLS = { SCPCE: 1, SCPCI: 1 };
  S.isPutCallSymbol = function (sym) {
    var up = String(sym || '').toUpperCase();
    return !!(PUTCALL_SYMBOLS[up] || SCINTILLA_PUTCALL_SYMBOLS[up]);
  };
  S.isScintillaPutCallSymbol = function (sym) {
    return !!SCINTILLA_PUTCALL_SYMBOLS[String(sym || '').toUpperCase()];
  };
  var ABSENCE_NOT_SERVED = 'NOT_SERVED_BY_CHART_API';
  var ABSENCE_PRICE_PATH_RETIRED = 'SUPABASE_PRICE_PATH_RETIRED';
  S.isMacroSymbol = function (sym) { return !!MACRO_SYMBOLS[String(sym || '').toUpperCase()]; };
  /* WHEN THE SOURCE STOPS SERVING A LINE (30 Dec 2026). FMP's smaller plan, from 3 Jan 2027, has no crude, no Nasdaq futures and no yields
     during the day. /macro then answers NOT_SERVED and says what a page may show in the line's place: another instrument under its own name
     ("stand_in": crude -> USO, the crude-oil fund; Nasdaq futures -> QQQ), or a yield's official daily close ("daily_close"), which is drawn as
     a daily chart whatever timeframe the page is on. Never the last price of the line itself. The list is kept on this machine, so every page
     and pane knows it from its first second; a line that is served again leaves the list with the next read. */
  var STAND_IN_KEY = 'station.standIns.v1', standIns = {}, standInsAt = 0;
  function standInList() {                       /* read again at most once a second: a pane asks this for every cell it draws */
    if (Date.now() - standInsAt < 1000) return standIns;
    standInsAt = Date.now();
    try { standIns = JSON.parse(localStorage.getItem(STAND_IN_KEY) || '{}') || {}; } catch (_) {}
    return standIns;
  }
  function noteStandIns(macro) {
    var list = standInList(), before = JSON.stringify(list);
    Object.keys(macro || {}).forEach(function (sym) {
      var e = macro[sym] || {};
      if (e.state === 'NOT_SERVED' && (e.stand_in || e.daily_close)) list[sym] = String(e.stand_in || '');
      else if (e.quote) delete list[sym];
    });
    if (JSON.stringify(list) === before) return;
    try { localStorage.setItem(STAND_IN_KEY, JSON.stringify(list)); } catch (_) {}
    try { window.dispatchEvent(new Event('scintilla-stand-ins')); } catch (_) {}
  }
  /* the name to show in this name's place: itself while its line is served */
  S.standIn = function (sym) { var up = String(sym || '').toUpperCase(); return standInList()[up] || up; };
  /* a yield whose place is taken by its official daily close */
  S.isDailyOnly = function (sym) { return standInList()[String(sym || '').toUpperCase()] === ''; };
  S.servedNames = function (names) {
    var out = [];
    (names || []).forEach(function (n) { var s = S.standIn(n); if (s && out.indexOf(s) < 0) out.push(s); });
    return out;
  };
  var ACCEPTED_UNIVERSE_SHA256 =
    'ab8f7965258d939f0a97fbfeac9a271547c258df7a2616aff6ccff746bb5d9d3';
  /* FMP REFERENCE ROWS CARRY THE IDENTITY OF THE ARTIFACT THAT WROTE THEM. Today's rows were stamped
     with the 365-symbol identity (INDICATOR_UNIVERSE_SHA256); the writer must move to the accepted
     364-symbol identity above before it can run again (it refuses any other universe). Its upsert key
     does not include the identity, so each refreshed ticker's rows are REPLACED by rows carrying the new
     digest. Accepting only the old digest would have blanked every refreshed ticker here while the Hub,
     which already accepts both (SC_FMP_REFERENCE_DIGESTS), kept showing it. Both identities are
     reference-only; neither controls Geiger membership. Anything else still fails closed. */
  var FMP_REFERENCE_UNIVERSE_SHA256S = [INDICATOR_UNIVERSE_SHA256, ACCEPTED_UNIVERSE_SHA256];
  /* ADMISSION V2: FMP rows stamped with the identity the Station has itself VERIFIED this session are
     accepted too, so moving the indicator writer to a new set needs no Station release. Nothing else
     is widened: an unverified or unknown identity still fails closed. */
  function fmpReferenceDigests () {
    var served = S.ownership && S.ownership.verified === true ? S.ownership.universe_sha256 : null;
    return served && FMP_REFERENCE_UNIVERSE_SHA256S.indexOf(served) < 0
      ? FMP_REFERENCE_UNIVERSE_SHA256S.concat([served]) : FMP_REFERENCE_UNIVERSE_SHA256S;
  }
  /* CARDINALITY IS NOT IDENTITY, AND THE CANONICAL SET IS DERIVABLE.
     Checking only that the payload holds 365 symbols passes a set of the RIGHT SIZE and the
     WRONG MEMBERS: drop AAPL, add TICK, and the count still says 365 while AAPL is quietly
     reclassified as a non-equity and routed to the legacy tables - the exact failure the count
     check was added to stop, wearing a valid-looking number.

     The accepted identity is every ACTIVE ticker whose type is not crypto, future, index or
     rate. Measured 2026-08-19: 387 active less 22 excluded is exactly the 365 the provider
     publishes, missing [] and extra [], under equalizer receipt f6cf97b5…97ad1. So the check is
     a set comparison against a source the provider does not control. */
  /* NOT IN IS NULL-BLIND, AND MOST OF THIS UNIVERSE HAS A NULL TYPE.
     `type=not.in.(...)` compiles to SQL NOT IN, which is NULL - never true - for a NULL type. 90
     of the 387 active tickers have no type recorded, AAPL among them, so that filter returned
     275 and would have failed ownership for the entire Station on every cold start while the
     provider was answering correctly with 365. NULL is stated explicitly:
     365 = 275 typed-and-allowed + 90 untyped. Verified against the live table. */
  var CANONICAL_EQUITY_QUERY =
    'tickers?select=ticker&active=eq.true&or=(type.is.null,type.not.in.(crypto,future,index,rate))&order=ticker.asc&limit=1000';

  /* THE ACCEPTED EQUALIZER, IN FULL.
     The receipt was recorded and displayed but never checked, so a payload computed under ANY
     equalizer was admitted as long as its symbol set matched - and the symbol set says nothing
     about the weights the composite was built from. Two runs over identical symbols under
     different equalizers are different numbers wearing the same name, which is exactly the
     confusion this client exists to end.

     The digest is compared in full. A prefix comparison would pass the very fixtures that
     proved the hole. Wrong or missing fails closed: no ownership, no classification, and
     /health cannot grade the lane OK. */
  var ACCEPTED_EQUALIZER_SHA256 =
    'f6cf97b57cf26a37aeb8393dec676f1776b02da282dffcce95786e5762697ad1';
  /* 28 Sep: Alan's Equalizer save of 27 Sep ("start the Geiger at three hours": 2h weight 0) changed
     the receipt to d0da9a46…, and with only f6cf97b5… accepted every stock's Geiger chip went blank on
     the Station while the Hub (which does not gate on the receipt) kept showing them. Both of Alan's
     saved equalizers are accepted; any other receipt still fails closed. */
  var ACCEPTED_EQUALIZER_SHA256S = [ACCEPTED_EQUALIZER_SHA256,
    'd0da9a466c8f51dd48c0f7c45c9e731afc255e91c60c398c356d76af53d91728'];
  function equalizerAccepted (receipt) {
    return typeof receipt === 'string' &&
           ACCEPTED_EQUALIZER_SHA256S.indexOf(receipt.toLowerCase()) >= 0;
  }
  function waitForOwnership (promise, signal) {
    /* A caller without a cancellation signal deliberately keeps the shared proof alive. Signal
       callers are counted so one cancelled pane cannot abort everybody else's proof, while the
       last cancelled waiter can still tear down a dead fetch instead of leaving its 20s timer
       alive after the page has stopped caring. */
    if (!signal) { ownedSticky = true; return promise; }
    if (signal.aborted)
      return Promise.reject(transportError('provider unreachable: cancelled by the caller', API + '/universe', null));
    ownedWaiters++;
    return new Promise(function (resolve, reject) {
      var done = false;
      var finish = function (fn, value, cancelledByCaller) {
        if (done) return;
        done = true;
        ownedWaiters = Math.max(0, ownedWaiters - 1);
        signal.removeEventListener('abort', cancelled);
        if (cancelledByCaller && !ownedWaiters && !ownedSticky && ownedController)
          ownedController.abort();
        fn(value);
      };
      var cancelled = function () {
        finish(reject, transportError('provider unreachable: cancelled by the caller', API + '/universe', null), true);
      };
      signal.addEventListener('abort', cancelled, { once: true });
      promise.then(function (value) { finish(resolve, value, false); },
                   function (error) { finish(reject, error, false); });
    });
  }
  /* IDENTITY FROM THE PAYLOAD ITSELF. The accepted universe digest is
     sha256(JSON.stringify(sorted unique symbols)) - the construction the chart API stamps on its
     settled artifacts (verified 2026-09-22 against control/CANONICAL_EQUITY_UNIVERSE_20260820) -
     and it is pinned above. Recomputed over the symbols the provider actually returned, it is a
     set-identity check: drop AAPL, add TICK, and the digest changes. It is what a page with NO
     database reader (the chart pane, 2026-09-22) uses to verify ownership. */
  function universeDigest (syms) {
    var seen = {}, unique = [];
    for (var i = 0; i < syms.length; i++) { if (!seen[syms[i]]) { seen[syms[i]] = 1; unique.push(syms[i]); } }
    unique.sort();
    var subtle = (typeof crypto !== 'undefined' && crypto && crypto.subtle) ? crypto.subtle : null;
    if (!subtle || typeof TextEncoder === 'undefined') return Promise.reject(new Error('no SubtleCrypto in this context'));
    return subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(unique))).then(function (buf) {
      var bytes = new Uint8Array(buf), hex = '';
      for (var k = 0; k < bytes.length; k++) hex += (bytes[k] < 16 ? '0' : '') + bytes[k].toString(16);
      return hex;
    });
  }
  function shareOwnership (syms, at, by) {
    try {
      var store = candleShared();
      store.ownedSyms = syms.join(','); store.ownedAt = at; store.ownedBy = String(by);
    } catch (e) {}
  }
  function sharedOwnership () {
    try {
      var store = candleShared();
      if (typeof store.ownedSyms !== 'string' || !store.ownedSyms || !(Date.now() - store.ownedAt < 300000)) return null;
      var next = {};
      store.ownedSyms.split(',').forEach(function (k) { next[k] = 1; });
      owned = next; S.owned_map = owned; ownedAt = store.ownedAt;
      S.ownership = { verified: true, count: Object.keys(next).length, expected: EXPECTED_EQUITY_UNIVERSE, reason: null,
                      identity: 'adopted from this origin\'s ' + store.ownedBy + ' proof of ' + new Date(store.ownedAt).toISOString() };
      return owned;
    } catch (e) { return null; }
  }
  function providerOwned (signal, origPg) {
    /* A warm map is knowledge and may answer without a read - but not for a caller who has
       already cancelled. Returning it here let the next call receive an aborted signal and run
       on regardless. */
    if (signal && signal.aborted)
      return Promise.reject(transportError('provider unreachable: cancelled by the caller', API + '/universe', null));
    if (owned && Date.now() - ownedAt < 300000) return Promise.resolve(owned);
    /* A NEW FRAME TAKES THE DECK'S PROOF (L6, 28 Sep). Every frame a rotating slot opens used to read
       /universe and re-prove it. A map another document of this origin VERIFIED in the last five
       minutes (the same code, the same rules, both fail closed) is adopted instead; it is kept on the
       deck as one string of symbols, so no frame's objects are held. Nothing unverified is shared. */
    var adopted = sharedOwnership();
    if (adopted) return Promise.resolve(adopted);
    /* A cold page can mount dozens of panes at once. They all need the SAME ownership fact, not
       dozens of simultaneous /universe + canonical-set handshakes. Share the in-flight proof while
       keeping each caller's abort local to its own wait; one cancelled pane cannot cancel the
       verification every other pane is awaiting. */
    if (ownedFlight) return waitForOwnership(ownedFlight, signal);
    var fail = function (why, count) {
      S.ownership = { verified: false, count: count == null ? null : count,
                      expected: EXPECTED_EQUITY_UNIVERSE, reason: why };   // expected: null — nothing is pinned (admission v2)
      if (owned) return owned;                      // a verified map survives one bad answer
      throw transportError('provider ownership ' + why, API + '/universe', null);
    };
    /* Read through the PAGE's own reader, so the provider client needs no credentials of its own. A
       failure here is fatal to a cold ownership map: the canonical set is the independent
       identity authority, and cardinality alone cannot prove membership. */
    var canonical = typeof origPg === 'function'
      ? origPg(CANONICAL_EQUITY_QUERY).then(function (rows) {
          return Array.isArray(rows)
            ? rows.map(function (r) { return String(r && r.ticker || '').toUpperCase(); }).filter(Boolean)
            : null;
        }, function () { return null; })
      : Promise.resolve(null);

    ownedController = typeof AbortController === 'undefined' ? null : new AbortController();
    ownedWaiters = 0;
    ownedSticky = false;
    var flight = Promise.all([jget(API + '/universe', ownedController && ownedController.signal), canonical]).then(function (a) {
      var j = a[0], canon = a[1];
      var syms = j && Array.isArray(j.symbols)
        ? j.symbols.map(function (k) { return String(k).toUpperCase(); })
        : null;
      if (!syms) return fail('payload carried no symbols', null);
      if (!syms.length) return fail('payload listed no symbols', 0);
      /* Ownership is stable instrument identity, independent of Geiger readiness. The
         canonical set comparison below remains mandatory; quotes and charts must not wait
         for a score publication. The Geiger reader checks its own Equalizer separately. */
      if (typeof j.provider !== 'string' || !j.provider || j.count !== syms.length ||
          !/^[a-f0-9]{64}$/.test(String(j.universe_sha256 || '')))
        return fail('universe contract not accepted', syms.length);

      var next = {};
      syms.forEach(function (k) { next[k] = 1; });

      /* TWO WAYS TO PROVE IDENTITY, NEVER A COUNT. A page that binds a canonical-list reader (the
         deck, for its non-price reads) compares sets; a page that binds none (the chart pane)
         recomputes the universe digest against the pinned accepted value. Both fail closed. */
      var identity = (canon && canon.length)
        ? Promise.resolve((function () {
            var canonMap = {};
            canon.forEach(function (k) { canonMap[k] = 1; });
            var missing = canon.filter(function (k) { return !next[k]; });
            var extra = syms.filter(function (k) { return !canonMap[k]; });
            if (missing.length || extra.length)
              return 'universe identity: missing [' + missing.slice(0, 8).join(',') + '] extra [' + extra.slice(0, 8).join(',') + ']';
            return null;
          })())
        : universeDigest(syms).then(function (digest) {
            return digest === j.universe_sha256 ? null
              : 'universe identity: recomputed digest ' + String(digest).slice(0, 12) + ' is not the digest the payload claims';
          }, function (e) {
            return 'universe identity could not be computed: ' + (e && e.message || 'unknown');
          });
      return identity.then(function (why) {
        if (why) return fail(why, syms.length);
        owned = next;
        S.owned_map = owned;
        ownedAt = Date.now();
        shareOwnership(syms, ownedAt, (canon && canon.length) ? 'deck' : 'frame');
        S.ownership = { verified: true, count: syms.length, expected: EXPECTED_EQUITY_UNIVERSE,
                        reason: null, universe_sha256: j.universe_sha256,
                        /* Stated so a reviewer can see what "verified" actually compared. */
                        identity: (canon && canon.length)
                          ? 'exact set match against ' + canon.length + ' canonical active tickers (type null, or not crypto/future/index/rate)'
                          : 'sha256 over the ' + syms.length + ' returned symbols equals the digest the payload claims (self-consistency; no pinned value since admission v2)' };
        return owned;
      });
    }, function (e) {
      if (owned) return owned;                      // warm knowledge survives one bad read
      S.ownership = { verified: false, count: null, expected: EXPECTED_EQUITY_UNIVERSE,
                      reason: 'ownership read failed: ' + (e && e.message || 'unknown') };
      throw e;                                      // cold failure stays a failure
    });
    ownedFlight = flight.then(function (value) {
      ownedFlight = null;
      ownedController = null;
      ownedWaiters = 0;
      ownedSticky = false;
      return value;
    }, function (error) {
      ownedFlight = null;
      ownedController = null;
      ownedWaiters = 0;
      ownedSticky = false;
      throw error;
    });
    return waitForOwnership(ownedFlight, signal);
  }

  /* THE PROVIDER'S OWN OBSERVATION TIME, OR NOTHING.
     ONE field, and it is the one the live /quotes payload carries: `price_observation_utc`.
     The field the earlier compatibility layer read, `price_sip_utc`, is not on the payload at all, so
     every row was stamped null - and null then travelled into surfaces that read
     `new Date(null)` as the epoch and called it a finite timestamp.

     A tolerant list of near-miss names was worse, not better. Every other candidate was a
     guess, and accepting a guess as interchangeable with the authority field means a genuine
     rename gets papered over by whichever alias happens to be present, with no way to tell
     the two apart afterwards. If the authority field is absent, the time is unknown - which
     is a fact, and a visible one. */
  var QUOTE_TIME_FIELD = 'price_observation_utc';
  function quoteObservedAt (q) {
    if (!q) return null;
    var v = q[QUOTE_TIME_FIELD];
    if (v == null || v === '') return null;
    return isFinite(new Date(v).getTime()) ? v : null;
  }

  /* A BATCH THAT COMES BACK SHORT IS NOT A SET OF NAMED ABSENCES.
     The provider names an absence per symbol - EQR answers NOT_OBSERVED_BY_STREAM with a null
     price, and that IS settled. A symbol the response never mentions is a different thing: the
     batch was incomplete, which is a transport condition and stays retryable. Conflating the
     two would let one truncated response mark a live symbol permanently unobserved. */
  /* ONLY THE PROVIDER MAY NAME AN ABSENCE.
     This used to fall through to ABSENCE_NOT_OBSERVED for any quote whose price was null,
     which meant the earlier compatibility layer was inventing the stream's answer out of a missing number. A payload
     that says state:'OK' and then carries no price is not a symbol the stream does not
     observe; it is a malformed response - a contract failure, and retryable. The distinction
     matters exactly where it is easiest to lose: both cases look like "no price here". */
  function quoteAbsenceName (q) {
    if (!q) return null;
    if (q.state && q.state !== 'OK') return String(q.state);
    if (q.absence) return String(q.absence);
    if (q.reason) return String(q.reason);
    return null;                       // unnamed. NOT an absence.
  }
  /* IS THERE A PRICE HERE AT ALL - asked before anything coerces it.
     `!isFinite(+q.price)` was the whole test, and JavaScript makes `+null` and `+''` into 0.
     A payload saying state:'OK' with price:null therefore passed the malformed check, reached
     the row builder, and published a quote of $0.00 - a number no provider ever sent, printed
     as though it had. A missing price is not a cheap price. Emptiness is decided on the raw
     value; only then is anything converted.

     Zero and negative are rejected too. Every symbol reaching this branch is one the provider
     OWNS, and a provider-owned equity does not print at or below zero; a 0 here is far more
     likely to be a null that survived some earlier coercion than a real trade. Recorded as an
     assumption rather than a silent rule: if the contract ever defines a legitimate
     non-positive print, this is the line that has to change. */
  /* Emptiness is decided on the RAW value. Number(null), Number('') and Number(false) are all
     0, so any check that converts first has already lost the distinction it was asked to make. */
  function numOrNull (raw) {
    if (raw == null || raw === '' || raw === true || raw === false) return null;
    var n = Number(raw);
    return isFinite(n) ? n : null;
  }
  function quoteHasPrice (q) {
    if (!q) return false;
    var n = numOrNull(q.price);
    return n != null && n > 0;
  }
  /* A quote that named nothing and priced nothing. Retryable, never terminal. */
  function quoteIsMalformed (q) {
    return !!q && !quoteAbsenceName(q) && !quoteHasPrice(q);
  }
  /* A CACHED ROW IS ONLY AN ANSWER TO THE REQUEST THAT FETCHED IT.
     The cache used to be handed back wholesale, so a symbol the CURRENT response omitted could
     still be served from an older one - a stale price presented as this moment's answer, and,
     worse, presented as proof that the symbol WAS accounted for. The cache is now only used
     when it is warm AND covers every requested symbol; otherwise the answer is built from the
     response actually received, and anything it did not carry is reported as missing. */
  function quotes (syms, signal) {
    var batch = syms.slice(0, 700);   /* the route's own limit since 30 Dec 2026; it was 400 against a universe of 590 */
    if (!batch.length) return Promise.resolve({ map: {}, missing: [], truncated: false });
    var truncated = syms.length > batch.length;
    var now = Date.now();
    /* Warm means EVERY requested symbol is individually within the window - not that the map
       as a whole was touched recently. */
    var covered = batch.every(function (s) {
      return (s in qCache.map) && (now - (qCache.at[s] || 0) < 15000);   /* prices change once a minute (30 Dec 2026); it was 5 s */
    });
    if (covered) {
      var warm = {};
      batch.forEach(function (s) { warm[s] = qCache.map[s]; });
      return Promise.resolve({ map: warm, missing: [], truncated: truncated });
    }
    return jget(API + '/quotes?symbols=' + encodeURIComponent(batch.join(',')), signal).then(function (j) {
      if (!j || !j.quotes) throw transportError('provider quotes payload had no quotes', API + '/quotes', null);
      var receipt = Date.now();
      Object.keys(j.quotes).forEach(function (k) { qCache.map[k] = j.quotes[k]; qCache.at[k] = receipt; });
      /* A symbol this response did NOT carry keeps its old receipt time; it is not renewed by
         someone else's answer, and will simply age out of the warm window on its own. */
      var fresh = {};
      batch.forEach(function (s) { if (s in j.quotes) fresh[s] = j.quotes[s]; });
      var missing = batch.filter(function (sym) { return !(sym in j.quotes); });
      if (missing.length) S.counts.partial_batches++;
      return { map: fresh, missing: missing, truncated: truncated };
    });
  }

  function geiger (signal) {
    if (gCache.map && Date.now() - gCache.at < 30000) return Promise.resolve(gCache.map);
    return jget(API + '/geiger', signal).then(function (j) {
      if (!j || !j.symbols || !owned || Object.keys(j.symbols).length !== Object.keys(owned).length ||
          Object.keys(j.symbols).some(function (sym) { return !owned || !owned[sym]; })) {
        throw transportError('provider geiger unavailable', API + '/geiger', null);
      }
      /* Same gate on the Geiger read itself: a composite computed under an equalizer this
         surface has not accepted is not the accepted Geiger, whatever else is right about it. */
      if (!equalizerAccepted(j.equalizer_receipt_sha256)) {
        S.equalizer_accepted = false;
        throw transportError('provider geiger equalizer receipt not accepted', API + '/geiger', null);
      }
      S.equalizer_accepted = true;
      gCache.map = j.symbols; gCache.at = Date.now();
      S.equalizer_receipt = j.equalizer_receipt_sha256;
      /* THE ENDPOINT'S OWN COMPUTE TIME, CARRIED VERBATIM. The earlier compatibility layer stamped every
         composite row with Date.now(), so a Geiger computed hours ago always read as fresh.
         It is the provider's number or it is unknown; it is never this machine's clock. */
      S.geiger_computed_utc = j.computed_utc || null;
      return gCache.map;
    }).catch(function (e) {
      gCache.map = null; gCache.at = 0;
      S.equalizer_accepted = false;
      throw e;
    });
  }

  /* The default /geiger projection deliberately omits the bulky per-rung audit object. A
     single-ticker Geiger pane needs that object; the all-universe Ranks board does not. Keep the
     board on the light projection and make one bounded detail request only for an exact symbol. */
  function geigerDetail (sym, signal) {
    sym = String(sym || '').toUpperCase();
    var hit = gDetailCache[sym];
    if (hit && Date.now() - hit.at < 30000) {
      S.geiger_computed_utc = hit.computed_utc || S.geiger_computed_utc;
      return Promise.resolve(hit.map);
    }
    var url = API + '/geiger?symbols=' + encodeURIComponent(sym) + '&detail=1';
    return jget(url, signal).then(function (j) {
      if (!j || !j.symbols || j.requested !== 1 || j.returned !== 1 || !j.symbols[sym]) {
        throw transportError('provider geiger detail incomplete for ' + sym, url, null);
      }
      if (!equalizerAccepted(j.equalizer_receipt_sha256) ||
          !Array.isArray(j.participating_rungs) || !j.participating_rungs.length) {   /* the Equalizer's own list, however long: 8 was its length in September, 7 today */
        S.equalizer_accepted = false;
        throw transportError('provider geiger detail contract not accepted', url, null);
      }
      S.equalizer_accepted = true;
      S.equalizer_receipt = j.equalizer_receipt_sha256;
      S.geiger_computed_utc = j.computed_utc || null;
      gDetailCache[sym] = { at: Date.now(), map: j.symbols, computed_utc: j.computed_utc || null };
      return j.symbols;
    }).catch(function (e) {
      delete gDetailCache[sym];
      S.equalizer_accepted = false;
      throw e;
    });
  }

  // ---- explicit provider-native Station models ------------------------------------------------
  function epochSeconds (value) {
    if (value == null) return null;
    if (typeof value === 'number' && isFinite(value)) return value;
    var s = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) s = s.replace(' ', 'T') + 'Z';
    var ms = Date.parse(s);
    return isFinite(ms) ? Math.floor(ms / 1000) : null;
  }

  function selectedFmpSpecs (families) {
    if (!families || !families.length) return FMP_DAILY_INDICATOR_SPECS.slice();
    var wanted = {};
    families.forEach(function (family) { wanted[String(family || '').toLowerCase()] = 1; });
    var selected = FMP_DAILY_INDICATOR_SPECS.filter(function (spec) { return wanted[spec.family]; });
    var known = {};
    selected.forEach(function (spec) { known[spec.family] = 1; });
    var unknown = Object.keys(wanted).filter(function (family) { return !known[family]; });
    if (unknown.length)
      throw transportError('unknown FMP indicator families: ' + unknown.join(','),
        'provider_indicators_current', null);
    return selected;
  }

  function indicatorPath (symbols, specs) {
    var families = [];
    var seen = {};
    (specs || []).forEach(function (spec) {
      if (!seen[spec.family]) { seen[spec.family] = 1; families.push(spec.family); }
    });
    return 'provider_indicators_current?select=ticker,provider,timeframe,indicator,period_length,value,source_date,session_state,fetched_at,universe_hash' +
      '&ticker=in.(' + symbols.join(',') + ')' +
      '&provider=eq.FMP&timeframe=eq.1day&universe_hash=in.(' + fmpReferenceDigests().join(',') + ')' +
      (families.length && families.length < 9 ? '&indicator=in.(' + families.join(',') + ')' : '') +
      '&limit=1000';
  }

  function providerIndicatorRows (symbols, specs, origPg) {
    if (!symbols.length) return Promise.resolve([]);
    return origPg(indicatorPath(symbols, specs)).then(function (rows) {
      if (!Array.isArray(rows)) throw transportError('provider indicator index did not return rows', 'provider_indicators_current', null);
      var requested = {}, allowed = {}, accepted = [], seen = {}, dates = {}, states = {}, identities = {};
      symbols.forEach(function (ticker) { requested[ticker] = 1; });
      specs.forEach(function (spec) { allowed[spec.key] = 1; });
      rows.forEach(function (r) {
        if (!r) throw transportError('provider indicator index returned a null row', 'provider_indicators_current', null);
        var ticker = String(r.ticker || '').toUpperCase();
        var key = String(r.indicator || '') + ':' + String(r.period_length);
        if (!requested[ticker] || !allowed[key] || r.provider !== 'FMP' || r.timeframe !== '1day' ||
            fmpReferenceDigests().indexOf(r.universe_hash) < 0 || !isFinite(Number(r.value)) ||
            ['FORMING','SETTLED'].indexOf(String(r.session_state || '')) < 0 || !r.source_date) {
          throw transportError('provider indicator row violated the accepted FMP contract: ' +
            (ticker || 'UNKNOWN') + '/' + (key || 'UNKNOWN'), 'provider_indicators_current', null);
        }
        if (seen[ticker] && seen[ticker][key])
          throw transportError('duplicate provider indicator contract: ' + ticker + '/' + key,
            'provider_indicators_current', null);
        accepted.push(r);
        (seen[ticker] || (seen[ticker] = {}))[key] = 1;
        (dates[ticker] || (dates[ticker] = {}))[String(r.source_date || '')] = 1;
        (states[ticker] || (states[ticker] = {}))[String(r.session_state || '')] = 1;
        (identities[ticker] || (identities[ticker] = {}))[String(r.universe_hash || '')] = 1;
      });
      var missing = [];
      symbols.forEach(function (s) {
        if (dates[s] && Object.keys(dates[s]).length !== 1) missing.push(s + '/MIXED_SOURCE_DATE');
        if (states[s] && Object.keys(states[s]).length !== 1) missing.push(s + '/MIXED_SESSION_STATE');
        if (identities[s] && Object.keys(identities[s]).length !== 1) missing.push(s + '/MIXED_UNIVERSE_IDENTITY');
      });
      if (missing.length)
        throw transportError('provider indicator snapshot incoherent: ' + missing.join(','), 'provider_indicators_current', null);
      S.counts.indicators += accepted.length;
      return accepted;
    });
  }

  function normalizedIndicatorRow (ticker, rows, specs) {
    var by = {};
    rows.forEach(function (r) { by[String(r.indicator) + ':' + String(r.period_length)] = r; });
    var value = function (indicator, period) {
      var r = by[indicator + ':' + period], n = r && Number(r.value);
      return isFinite(n) ? n : null;
    };
    var stamp = rows[0] || {};
    var contracts = specs.map(function (spec) {
      var r = by[spec.key] || null;
      return {
        id: spec.id, family: spec.family, period_length: spec.period_length,
        provider: 'FMP', timeframe: '1day', adjustment_basis: 'SPLIT_ADJUSTED_PROVIDER_OUTPUT',
        state: r ? 'AVAILABLE' : 'NAMED_UNAVAILABLE',
        reason: r ? null : 'CURRENT_INDEX_VALUE_ABSENT',
        value: r ? Number(r.value) : null,
        source_date: r ? r.source_date : null,
        session_state: r ? r.session_state : null,
        fetched_at_utc: r ? r.fetched_at : null
      };
    });
    return {
      ticker: ticker, tf: '1D', timestamp: epochSeconds(stamp.source_date),
      rsi_raw: value('rsi', 14), wpr_raw: value('williams', 14),
      fan_ema5: value('ema', 5), fan_ema8: value('ema', 8), fan_ema13: value('ema', 13),
      fan_ema21: value('ema', 21), fan_ema34: value('ema', 34),
      fan_sma50: value('sma', 50), fan_sma100: value('sma', 100),
      fan_sma150: value('sma', 150), fan_sma200: value('sma', 200),
      macd_raw: null, macd_signed: null, cci_raw: null, roc_raw: null, stoch_raw: null,
      severity_ob: null, severity_os: null,
      source_date: stamp.source_date || null, session_state: stamp.session_state || null,
      updated_ts: epochSeconds(stamp.fetched_at), sc_source: 'FMP_PROVIDER_INDICATORS',
      contracts: contracts
    };
  }

  /* Station's chart asks for a Hub timeframe token; the chart API speaks its own. Written out
     rather than lower-cased, because '1m' (minute) and '1M' (month) differ ONLY by case. */
  /* '5' and '1' are the LEGACY intraday tokens templates/sector-rotation.html still sends. They
     were absent from this map, so those two datasets resolved to TIMEFRAME_NOT_MAPPED and - via
     the fetch boundary's absence-to-empty conversion - arrived as a successful HTTP 200 with no
     bars, while the page advertised a live provider 5-minute and 1-minute spine. Mapped
     explicitly to the tokens the contract accepts. */
  var TF = { '1':'1m','5':'5m',
             '1m':'1m','2m':'2m','3m':'3m','5m':'5m','10m':'10m','15m':'15','15':'15','30m':'30','30':'30',
             '1h':'60','60':'60','2h':'120','120':'120','3h':'180','180':'180','4h':'240','240':'240',
             '6h':'6h','8h':'8h','12h':'12h','1D':'D','D':'D','1d':'D','3D':'3D','3d':'3D','1W':'W','W':'W','1w':'W',
             '2W':'2W','2w':'2W','1M':'M','M':'M' };

  function note (why, path) {
    S.counts.unsatisfied++;
    if (S.unsatisfied.length < 40) S.unsatisfied.push({ why: why, path: String(path).slice(0, 160) });
  }

  var supabaseReader = null;
  function normalizeSymbols (symbols) {
    if (symbols == null) return null;
    var seen = {};
    return (Array.isArray(symbols) ? symbols : [symbols]).map(function (s) {
      return String(s || '').trim().toUpperCase();
    }).filter(function (s) {
      if (!s || seen[s]) return false;
      seen[s] = 1;
      return true;
    });
  }
  function readSupabase (path) {
    if (typeof supabaseReader !== 'function')
      return Promise.reject(transportError('Station Supabase reader is not bound', path, null));
    return Promise.resolve().then(function () { return supabaseReader(path); });
  }
  S.bindSupabaseReader = function (reader) {
    if (typeof reader !== 'function') return false;
    supabaseReader = reader;
    S.bound = true;
    return true;
  };
  window.scBindProviderClient = function (reader) {
    return S.bindSupabaseReader(reader || window.pg);
  };
  S.verifyOwnership = function (signal) { return providerOwned(signal, readSupabase); };

  function providerQuoteRows (symbols, signal) {
    if (!symbols.length) return Promise.resolve([]);
    return quotes(symbols, signal).then(function (res) {
      var qm = res.map, missing = res.missing;
      if (missing.length || res.truncated) {
        missing.forEach(function (sym) { S.clearAbsence(sym, null); });
        throw transportError('provider quotes batch incomplete: ' +
          (res.truncated ? 'request exceeded the 700-symbol batch limit' : missing.join(',')),
          API + '/quotes', null);
      }
      var malformed = symbols.filter(function (sym) { return quoteIsMalformed(qm[sym]); });
      if (malformed.length) {
        malformed.forEach(function (sym) { S.clearAbsence(sym, null); });
        throw transportError('provider quote malformed (no state, no price): ' + malformed.join(','),
          API + '/quotes', null);
      }
      var rows = [];
      symbols.forEach(function (sym) {
        var value = qm[sym];
        var named = quoteAbsenceName(value);
        if (named) {
          note('provider named ' + named, sym);
          S.noteAbsence(sym, null, named);
          return;
        }
        var price = numOrNull(value && value.price);
        var previous = numOrNull(value && value.previous_close);
        if (price == null || price <= 0)
          throw transportError('unpriced provider quote reached the Station model for ' + sym,
            API + '/quotes', null);
        S.clearAbsence(sym, null);
        rows.push({
          ticker: sym,
          price: price,
          previous_close: previous,
          prev_close: previous,
          change: previous ? price - previous : null,
          change_percent: previous ? (price - previous) / previous * 100 : null,
          chg_pct: previous ? (price - previous) / previous * 100 : null,
          volume: null,
          observed_at: quoteObservedAt(value),
          updated_ts: quoteObservedAt(value),
          provider: 'MASSIVE',
          authority: 'MASSIVE_PROVIDER_D_BAR'
        });
      });
      S.counts.quotes += rows.length;
      return rows;
    });
  }

  function requireProviderOwned (symbols, own, operation) {
    var wrong = symbols.filter(function (sym) { return !own[sym]; });
    if (!wrong.length) return;
    wrong.forEach(function (sym) { S.noteAbsence(sym, operation, 'NOT_PROVIDER_OWNED'); });
    throw transportError(operation + ' request included non-provider symbols: ' + wrong.join(','),
      API, null);
  }

  S.equityQuotes = function (symbols, options) {
    options = options || {};
    var requested = normalizeSymbols(symbols);
    return providerOwned(options.signal, readSupabase).then(function (own) {
      var equities = requested || Object.keys(own);
      requireProviderOwned(equities, own, 'equityQuotes');
      return providerQuoteRows(equities, options.signal);
    });
  };

  function geigerRows (symbols, map) {
    var absent = symbols.filter(function (sym) { return !map[sym]; });
    if (absent.length) {
      absent.forEach(function (sym) { S.clearAbsence(sym, 'D'); });
      throw transportError('provider geiger payload incomplete: ' + absent.join(','), API + '/geiger', null);
    }
    var rows = symbols.map(function (sym) {
      var value = map[sym];
      return {
        ticker: sym,
        timeframe: 'D',
        tf: 'D',
        composite: value.composite,
        trend: value.trend,
        momentum: value.momentum,
        structure: value.structure == null ? null : value.structure,
        tf_contributors: value.tf_contributors,
        rsi14: value.daily_rsi14 == null ? null : Number(value.daily_rsi14),
        rsi_source_date: value.daily_rsi_as_of || null,
        rsi_state: value.daily_rsi_state || 'ABSENT',
        rungs: value.rungs || {},
        computed_utc: S.geiger_computed_utc || null,
        updated_ts: S.geiger_computed_utc || null,
        provider: 'MASSIVE',
        authority: 'PROVIDER_EQUALIZER'
      };
    });
    S.counts.geiger += rows.length;
    return rows;
  }

  /* ONE LIGHT READING FOR ONE SYMBOL (27 Sep, the chart pane's Geiger bar when it is opened on its
     own). /geiger?symbols=SYM returns the default projection - no per-rung audit - for exactly that
     symbol, under the same Equalizer gate as the full read. Not cached into gCache: a one-symbol
     payload is not the universe and must never answer for it. */
  var gOneCache = {};
  S.equityGeigerOne = function (symbol, options) {
    options = options || {};
    var sym = (normalizeSymbols(symbol) || [])[0];
    if (!sym) return Promise.reject(transportError('equityGeigerOne needs a symbol', API + '/geiger', null));
    return providerOwned(options.signal, readSupabase).then(function (own) {
      /* Not a provider equity: this owner has no reading for it. Answered as "none", and NOT noted
         as an absence - the absence book is what the chart's price lanes read, and a Geiger
         question must not change what a price pane says. */
      if (!own[sym]) return [];
      var hit = gOneCache[sym];
      if (hit && Date.now() - hit.at < 30000) return geigerRowsFrom([sym], hit.map, hit.computed_utc);
      var url = API + '/geiger?symbols=' + encodeURIComponent(sym);
      return jget(url, options.signal).then(function (j) {
        if (!j || !j.symbols || j.requested !== 1 || j.returned !== 1 || !j.symbols[sym])
          throw transportError('provider geiger reading incomplete for ' + sym, url, null);
        if (!equalizerAccepted(j.equalizer_receipt_sha256))
          throw transportError('provider geiger equalizer receipt not accepted', url, null);
        gOneCache[sym] = { at: Date.now(), map: j.symbols, computed_utc: j.computed_utc || null };
        return geigerRowsFrom([sym], j.symbols, j.computed_utc || null);
      });
    });
  };
  function geigerRowsFrom (symbols, map, computedUtc) {
    return symbols.map(function (sym) {
      var value = map[sym];
      return { ticker: sym, tf: 'D', composite: value.composite, trend: value.trend, momentum: value.momentum,
               computed_utc: computedUtc, updated_ts: computedUtc, provider: 'MASSIVE', authority: 'PROVIDER_EQUALIZER' };
    });
  }

  S.equityGeiger = function (symbols, options) {
    options = options || {};
    var requested = normalizeSymbols(symbols);
    return providerOwned(options.signal, readSupabase).then(function (own) {
      var equities = requested || Object.keys(own);
      requireProviderOwned(equities, own, 'equityGeiger');
      var detail = !!options.detail && equities.length === 1;
      return (detail ? geigerDetail(equities[0], options.signal) : geiger(options.signal))
        .then(function (map) { return geigerRows(equities, map); });
    });
  };

  /* ── ONE CANDLE CACHE FOR THE WHOLE DECK (L6, 28 Sep) ──────────────────────────────────────
     A rotating slot loads its next name in a new frame, and every new frame asked the chart API
     for the same ~14 series again (price, the RSI fan's widths, the cloud's daily bars) - even for
     a name shown 11 s earlier: INTRADAY 30M made 280 chart-API calls in 95 s. The frames are
     same-origin, so the cache lives on the highest same-origin window (the deck; a chart opened
     on its own keeps it on itself) and every frame reads the one copy.
     WHAT IS KEPT: the payload exactly as the API served it, keyed by the exact URL (symbol, width,
     limit), as a JSON string. A string belongs to no frame, so a frame that is removed is never kept
     alive by what it cached. Failures and named absences are never cached.
     HOW LONG: the API serves COMPLETED bars only ("COMPLETED_PROVIDER_BARS_ONLY"), so a series
     cannot change until the next bar closes. Every US bar closes on a :00 or :30 ET, so an entry
     lasts until the next half hour; for the first 3 minutes after one it lasts 45 s, because the bar
     that just closed may not have been published yet. A bar wider than an hour is also held no longer
     than the frame's own refresh for it: 10 minutes for 2H-12H, 30 minutes for daily and longer. */
  var CANDLE_SHARED_KEY = '__SC_PROVIDER_CANDLES_V1';
  var CANDLE_SHARED_MAX_CHARS = 48e6;
  var CANDLE_SETTLE_MS = 180000, CANDLE_SETTLE_TTL_MS = 45000, HALF_HOUR_MS = 1800000;
  var CANDLE_SWEEP_MS = 60000;
  var candleLocal = null, candleInflight = {};
  function candleShared () {
    /* the highest window of this origin that this document can reach */
    var w = window;
    try {
      while (w.parent && w.parent !== w) {
        var p = w.parent;
        if (p.location.origin !== location.origin) break;
        w = p;
      }
    } catch (e) { /* a cross-origin parent ends the walk */ }
    try {
      var store = w[CANDLE_SHARED_KEY];
      if (!store) {
        /* made with the owner's own constructors, and holding only strings and numbers, so nothing in
           it belongs to (or keeps alive) the frame that happened to create it */
        store = new w.Object();
        store.text = new w.Map(); store.expires = new w.Map();
        store.chars = 0; store.hits = 0; store.misses = 0;
        w[CANDLE_SHARED_KEY] = store;
      }
      return store;
    } catch (e) {
      if (!candleLocal) candleLocal = { text: new Map(), expires: new Map(), chars: 0, hits: 0, misses: 0 };
      return candleLocal;
    }
  }
  S.candleTtlMs = function (tf, fetchedAt) {
    var at = Number(fetchedAt) || Date.now();
    var sinceClose = at % HALF_HOUR_MS;
    if (sinceClose < CANDLE_SETTLE_MS) return CANDLE_SETTLE_TTL_MS;
    var tfs = String(tf);
    var cap = /^(D|3D|W|2W|M)$/.test(tfs) ? 1800000 : /^(1m|2m|3m|5m|10m|15|30|60)$/.test(tfs) ? HALF_HOUR_MS : 600000;
    return Math.min(HALF_HOUR_MS - sinceClose, cap);
  };
  function candleForget (store, url) {
    var text = store.text.get(url);
    if (text != null) store.chars -= text.length;
    store.text.delete(url); store.expires.delete(url);
  }
  function candleCacheGet (url) {
    var store = candleShared(), text = store.text.get(url);
    if (text == null || !(Date.now() < store.expires.get(url))) { candleForget(store, url); store.misses++; return null; }
    try { var payload = JSON.parse(text); store.hits++; return payload; }
    catch (e) { candleForget(store, url); store.misses++; return null; }
  }
  function candleCachePut (url, tf, payload) {
    var text;
    try { text = JSON.stringify(payload); } catch (e) { return; }
    if (typeof text !== 'string' || text.length > CANDLE_SHARED_MAX_CHARS / 4) return;
    var store = candleShared(), now = Date.now();
    candleForget(store, url);
    /* ST3 (6 Oct) — AN ENTRY PAST ITS TIME IS LET GO. Until now one was dropped only when its own url was
       asked for again, or when the store reached its 48-million-character ceiling; a name the lap had moved
       on from stayed for good. Measured on a 30-minute soak: this store was the Station's whole heap drift
       (0.5 MB live at minute 5, 24 MB at minute 30, +0.5 MB a minute). A read never returns an expired entry,
       so dropping them changes no answer. At most once a minute. */
    if (!(now - store.sweptAt < CANDLE_SWEEP_MS)) {
      store.sweptAt = now;
      store.expires.forEach(function (at, key) { if (!(now < at)) candleForget(store, key); });
    }
    /* oldest first out: a Map keeps insertion order */
    while (store.chars + text.length > CANDLE_SHARED_MAX_CHARS && store.text.size)
      candleForget(store, store.text.keys().next().value);
    store.text.set(url, text);
    store.expires.set(url, now + S.candleTtlMs(tf, now));
    store.chars += text.length;
  }
  S.candleCacheStats = function () {
    var store = candleShared();
    return { entries: store.text.size, chars: store.chars, hits: store.hits, misses: store.misses };
  };

  /* the exact url a single read of this series uses: the key of the shared candle store */
  function candleBound (limit) { return Math.min(Math.max(Number(limit) || 200, 1), 8000); }
  function candleUrl (symbol, tf, bounded) {
    return API + '/candles?symbol=' + encodeURIComponent(symbol) + '&tf=' + encodeURIComponent(tf) + '&authority=provider&limit=' + bounded;
  }
  /* H3 (1 Oct) — ONE READ FOR A PAGE'S CLOUDS. GET /candles-multi?symbols=A,B,…&tf=&limit=&authority=provider (chart API
     P6, live since 1 Oct 07:45 ET as p6-2d67def). Each symbol's entry is field for field its own /candles answer (MEASURED
     1 Oct: VIX daily 995 — every key and all 995 bars equal), so each is filed in the shared candle store under the EXACT
     url a single read would use, and the pane that asks next finds it there. While the one read is out, a pane asking for
     one of its names waits for it instead of sending its own (candlePendingGet). A name it refuses, a failure or a timeout
     files nothing: that pane reads its series alone, exactly as before. Fewer than two names to read: nothing is sent. */
  var CANDLES_MANY_MAX = 40, CANDLES_MANY_MS = 6000;
  function candlePendingGet (url) {
    var store = candleShared();
    return store.pending && store.pending.get ? store.pending.get(url) || null : null;
  }
  S.candlesMany = function (symbols, rawTf, limit) {
    var tf = TF[rawTf], bounded = candleBound(limit);
    var want = (normalizeSymbols(symbols) || []).filter(function (sym) {
      var url = candleUrl(sym, tf, bounded);
      return tf && !candleShared().text.has(url) && !candlePendingGet(url) && !candleInflight[url];
    }).slice(0, CANDLES_MANY_MAX);
    if (!tf || want.length < 2) return Promise.resolve(0);
    var store = candleShared();
    if (!store.pending) store.pending = new store.text.constructor();   /* the owner's own Map, like the store itself */
    var ctl = typeof AbortController === 'undefined' ? null : new AbortController();
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, CANDLES_MANY_MS) : null;
    var read = jget(API + '/candles-multi?symbols=' + want.map(encodeURIComponent).join(',') + '&tf=' + encodeURIComponent(tf) +
      '&authority=provider&limit=' + bounded, ctl ? ctl.signal : undefined).then(function (j) {
        var filed = {};
        want.forEach(function (sym) {
          var c = j && j.candles && j.candles[sym];
          if (c && Array.isArray(c.series) && c.series.length && !(c.absence || c.reason || (c.state && c.state !== 'OK'))) {
            candleCachePut(candleUrl(sym, tf, bounded), tf, c); filed[sym] = true;
          }
        });
        S.counts.candles_many = (S.counts.candles_many || 0) + 1;
        return filed;
      }, function () { return {}; });
    want.forEach(function (sym) {
      var url = candleUrl(sym, tf, bounded);
      var one = read.then(function (filed) { return !!filed[sym]; });
      store.pending.set(url, one);
      one.then(function () { if (store.pending.get(url) === one) store.pending.delete(url); });
    });
    return read.then(function (filed) { if (timer) clearTimeout(timer); return Object.keys(filed).length; });
  };
  /* 29 Dec 2026 — ONE READ FOR THE LENS ROWS. GET /candles-multi?…&forming=1: every name of the tape in one call instead of one call
     each, every minute. Returns { SYMBOL: { series: [bar, …] } } for the names that came back whole, the bar still forming included;
     nothing is cached or shared, and a name that is missing here is read alone by the caller, exactly as before. */
  S.candlesForming = function (symbols, rawTf, limit) {
    var tf = TF[rawTf], want = normalizeSymbols(symbols) || [];
    if (!tf || want.length < 2) return Promise.resolve({});
    return jget(API + '/candles-multi?symbols=' + want.map(encodeURIComponent).join(',') + '&tf=' + encodeURIComponent(tf) +
      '&authority=provider&limit=' + candleBound(limit) + '&forming=1').then(function (j) {
        var out = {};
        want.forEach(function (sym) {
          var c = j && j.candles && j.candles[sym];
          if (c && Array.isArray(c.series) && c.series.length && !(c.absence || c.reason || (c.state && c.state !== 'OK'))) out[sym] = { series: c.series };
        });
        S.counts.candles_forming = (S.counts.candles_forming || 0) + 1;
        return out;
      }, function () { return {}; });
  };
  /* S16 (6 Oct) — THE TAPES' MINI LINES. GET /sparklines?tf=&limit=&authority=provider&symbols=A,B,… (chart API P6, the
     route the Hub's board has read since 1 Oct): each symbol's entry is its own /candles answer, and a name the API
     does not serve is listed under `refused` instead of sinking the read. Returns { SYMBOL: [{ t, o, c }, …] } oldest
     first, for the names that came back whole; nothing is cached here and nothing else is touched. */
  S.sparklines = function (symbols, rawTf, limit, signal) {
    var tf = TF[rawTf], want = (normalizeSymbols(symbols) || []).slice(0, CANDLES_MANY_MAX);
    if (!tf || !want.length) return Promise.resolve({});
    return jget(API + '/sparklines?tf=' + encodeURIComponent(tf) + '&limit=' + candleBound(limit) + '&authority=provider&symbols=' +
      want.map(encodeURIComponent).join(','), signal).then(function (j) {
        var out = {};
        want.forEach(function (sym) {
          var c = j && j.candles && j.candles[sym];
          if (c && Array.isArray(c.series) && c.series.length && !(c.absence || c.reason || (c.state && c.state !== 'OK')))
            out[sym] = c.series.map(function (bar) { return { t: Number(bar.t), o: Number(bar.o), c: Number(bar.c) }; })
              .sort(function (a, b) { return a.t - b.t; });
        });
        S.counts.sparklines = (S.counts.sparklines || 0) + 1;
        return out;
      });
  };
  function providerCandleRows (symbol, rawTf, limit, signal, forming) {
    var tf = TF[rawTf];
    if (!tf) {
      note('unmapped timeframe ' + rawTf, symbol);
      return Promise.reject(S.absenceError(ABSENCE_TIMEFRAME_NOT_MAPPED, symbol, rawTf));
    }
    /* 25 Sep (coordinator): the clamp was 400, which cut every cloud ribbon to about a year and a
       half whatever the page showed (Alan: "we have a database that goes super long"). The chart API
       serves daily bars back to 2003; 8,000 covers the HISTORY page and the ribbon's warm-up. */
    var bounded = candleBound(limit);
    /* P7 (1 Oct): forming=1 adds the bar still forming (marked forming:true) after the completed ones. It
       moves with the price, so it is never put in the shared candle cache; only the RSI fan asks for it. */
    var url = candleUrl(symbol, tf, bounded) + (forming ? '&forming=1' : '');
    var cached = forming ? null : candleCacheGet(url);
    /* H3 — the page's one read for many (S.candlesMany) is out with this name in it: wait for it, and read
       alone only if it did not bring this series back (a forming read is never part of that one read) */
    var pend = cached || signal || forming ? null : candlePendingGet(url);
    /* the same request already out in this frame (the fan and the ribbon both want the daily bars
       at the same moment) is shared, not sent twice; a caller's abort stays its own */
    var read = cached ? Promise.resolve(cached)
      : pend ? Promise.resolve(pend).then(function () { return candleCacheGet(url) || ownRead(); }, ownRead)   /* parsed here, in this frame */
      : (!signal && candleInflight[url]) || ownRead();
    function ownRead () { return (!signal && candleInflight[url]) || (function () {
      var p = jget(url, signal).then(function (payload) {
        /* only a complete, unnamed series is worth keeping; the checks below still run on every read */
        if (!forming && payload && Array.isArray(payload.series) && payload.series.length &&
            !(payload.absence || payload.reason || (payload.state && payload.state !== 'OK')))
          candleCachePut(url, tf, payload);
        return payload;
      });
      if (!signal) {
        candleInflight[url] = p;
        var clear = function () { if (candleInflight[url] === p) delete candleInflight[url]; };
        p.then(clear, clear);
      }
      return p;
    })(); }
    return read.then(null, function (e) {
      /* The chart API refuses a width it cannot serve, or a series that has STOPPED, with a 404 that
         NAMES the absence (FMP_INTERVAL_NOT_SERVED, FMP_MACRO_STALE_n_SESSIONS). That is the answer,
         painted in words; a 503 or an unnamed refusal stays transport and retryable. */
      if (e && e.scTransport && e.scStatus === 404 && e.scBody && typeof e.scBody.absence === 'string' && e.scBody.absence)
        throw S.absenceError(e.scBody.absence, symbol, rawTf);
      throw e;
    }).then(function (payload) {
      var named = payload && (payload.absence || payload.reason ||
        (payload.state && payload.state !== 'OK' ? payload.state : null));
      if (!payload || !Array.isArray(payload.series) || !payload.series.length) {
        if (named) throw S.absenceError(named, symbol, rawTf);
        S.clearAbsence(symbol, rawTf);
        throw transportError('provider series empty and unnamed for ' + symbol + '/' + tf, url, null);
      }
      if (named) throw S.absenceError(named, symbol, rawTf);
      S.clearAbsence(symbol, rawTf);
      S.counts.candles += payload.series.length;
      return payload.series.map(function (bar) {
        return {
          ticker: symbol,
          timestamp: Math.floor(bar.t / 1000),
          open: Number(bar.o),
          high: Number(bar.h),
          low: Number(bar.l),
          close: Number(bar.c),
          volume: Number(bar.v),
          /* THE TWO PARTS OF A PUT/CALL RATIO (M56, 24 Sep). The chart API carries the publisher's
             own put and call volume on the same candle as the ratio, so a pane can draw the two
             amounts instead of only the fraction. No second route, no extra request. Absent stays
             null - a 0 would read as "nothing traded" on the 2006-2019 sessions, which published
             a ratio and no volumes. */
          put_volume: Number.isFinite(bar.pv) ? Number(bar.pv) : null,
          call_volume: Number.isFinite(bar.cv) ? Number(bar.cv) : null,
          provider: payload.provider || 'MASSIVE',
          provider_symbol: payload.provider_symbol || symbol,
          authority: payload.bar_authority || 'PROVIDER_BUILT',
          forming: bar.forming === true
        };
      }).reverse().slice(0, bounded);
    });
  }

  S.equityCandles = function (symbol, timeframe, options) {
    options = options || {};
    var sym = normalizeSymbols(symbol);
    if (!sym || sym.length !== 1)
      return Promise.reject(S.absenceError(ABSENCE_TICKER_FILTER_REQUIRED, '', timeframe));
    return providerOwned(options.signal, readSupabase).then(function (own) {
      requireProviderOwned(sym, own, 'equityCandles');
      return providerCandleRows(sym[0], String(timeframe || ''), options.limit, options.signal);
    });
  };

  function indicatorSnapshot (ticker, rows, specs) {
    var normalized = normalizedIndicatorRow(ticker, rows, specs);
    var contractValue = function (id) {
      var c = normalized.contracts.find(function (x) { return x.id === id; });
      return c && c.state === 'AVAILABLE' ? c.value : null;
    };
    return {
      ticker: ticker,
      provider: 'FMP',
      timeframe: '1day',
      catalog_manifest_sha256: FMP_INDICATOR_MANIFEST_SHA256,
      catalog_fixed_spec_count: 16,
      requested_spec_count: specs.length,
      adjustment_basis: 'SPLIT_ADJUSTED_PROVIDER_OUTPUT',
      source_date: normalized.source_date,
      session_state: normalized.session_state,
      fetched_at: normalized.updated_ts,
      rsi14: normalized.rsi_raw,
      williams14: normalized.wpr_raw,
      ema5: normalized.fan_ema5,
      ema8: normalized.fan_ema8,
      ema13: normalized.fan_ema13,
      ema21: normalized.fan_ema21,
      ema34: normalized.fan_ema34,
      sma50: normalized.fan_sma50,
      sma100: normalized.fan_sma100,
      sma150: normalized.fan_sma150,
      sma200: normalized.fan_sma200,
      wma20: contractValue('fmp.wma.20.daily'),
      dema20: contractValue('fmp.dema.20.daily'),
      tema20: contractValue('fmp.tema.20.daily'),
      standarddeviation20: contractValue('fmp.standarddeviation.20.daily'),
      adx14: contractValue('fmp.adx.14.daily'),
      macd: null,
      macd_state: 'NOT_IN_FMP_ACCEPTED_CATALOG',
      contracts: normalized.contracts,
      authority: 'FMP_PROVIDER_INDICATORS'
    };
  }

  S.fmpDailyIndicators = function (symbols, options) {
    options = options || {};
    var requested = normalizeSymbols(symbols);
    var specs;
    try { specs = selectedFmpSpecs(options.indicators || null); }
    catch (e) { return Promise.reject(e); }
    return providerOwned(options.signal, readSupabase).then(function (own) {
      requested = requested || Object.keys(own);
      if (!requested.length)
        throw S.absenceError(ABSENCE_TICKER_FILTER_REQUIRED, '', 'fmpDailyIndicators');
      if (symbols == null && (!Array.isArray(options.indicators) || !options.indicators.length))
        throw transportError('full-universe fmpDailyIndicators requires an explicit provider family list',
          'provider_indicators_current', null);
      requireProviderOwned(requested, own, 'fmpDailyIndicators');
      return providerIndicatorRows(requested, specs, readSupabase).then(function (raw) {
        var grouped = {};
        raw.forEach(function (row) {
          var ticker = String(row.ticker || '').toUpperCase();
          (grouped[ticker] || (grouped[ticker] = [])).push(row);
        });
        return requested.map(function (ticker) {
          S.clearAbsence(ticker, '1D');
          return indicatorSnapshot(ticker, grouped[ticker] || [], specs);
        });
      });
    });
  };

  /* Compatibility is method-level only: the result still means FMP daily provider indicators,
     never a legacy table. New surfaces use the explicit provider-named method. */
  S.dailyIndicators = function (symbols, options) {
    return S.fmpDailyIndicators(symbols, options);
  };

  function validateMassiveIndicatorSnapshot (ticker, payload) {
    /* the service says by name that it has no minute indicators (they ended with the minute bars, 31 Dec 2026) */
    if (payload && typeof payload.absence === 'string' && payload.absence) throw S.absenceError(payload.absence, ticker, 'minute');
    if (!payload || payload.schema_version !== 'scintilla.provider-current-indicators.v1' ||
        payload.provider !== 'MASSIVE' || payload.symbol !== ticker || payload.timeframe !== 'minute' ||
        payload.adjusted !== true || payload.series_type !== 'close' ||
        payload.catalog_manifest_sha256 !== MASSIVE_INDICATOR_MANIFEST_SHA256 ||
        payload.catalog_fixed_spec_count !== 11 || !Array.isArray(payload.contracts) ||
        payload.contracts.length !== MASSIVE_MINUTE_INDICATOR_IDS.length) {
      throw transportError('Massive indicator snapshot violated the accepted catalog contract',
        API + '/indicators', null);
    }
    var cutoff = Date.parse(payload.completed_minute_cutoff_utc || '');
    if (!isFinite(cutoff))
      throw transportError('Massive indicator snapshot has no completed-minute cutoff',
        API + '/indicators', null);
    payload.contracts.forEach(function (c, i) {
      if (!c || c.id !== MASSIVE_MINUTE_INDICATOR_IDS[i] || c.provider !== 'MASSIVE' ||
          c.timeframe !== 'minute' || c.adjusted !== true || c.series_type !== 'close' ||
          ['AVAILABLE','NAMED_UNAVAILABLE'].indexOf(c.state) < 0) {
        throw transportError('Massive indicator contract mismatch at ' + i, API + '/indicators', null);
      }
      if (c.state === 'AVAILABLE') {
        var source = Date.parse(c.source_timestamp_utc || '');
        if (!isFinite(Number(c.value)) || !isFinite(source) || source > cutoff ||
            c.source_finality !== 'COMPLETED_PROVIDER_MINUTE' || !c.source_session_et ||
            !c.source_market_session) {
          throw transportError('Massive indicator available value lacks finality: ' + c.id,
            API + '/indicators', null);
        }
        if (c.family === 'macd' && (!isFinite(Number(c.signal)) || !isFinite(Number(c.histogram))))
          throw transportError('Massive MACD contract lacks signal or histogram', API + '/indicators', null);
      } else if (c.value !== null || !c.reason) {
        throw transportError('Massive named unavailability is malformed: ' + c.id,
          API + '/indicators', null);
      }
    });
    return {
      schema_version: payload.schema_version,
      ticker: ticker,
      provider: 'MASSIVE',
      provider_symbol: payload.provider_symbol,
      timeframe: 'minute',
      adjustment_basis: 'SPLIT_ADJUSTED_PROVIDER_OUTPUT',
      catalog_manifest_sha256: payload.catalog_manifest_sha256,
      catalog_fixed_spec_count: 11,
      generated_utc: payload.generated_utc || null,
      completed_minute_cutoff_utc: payload.completed_minute_cutoff_utc,
      available_count: payload.available_count,
      unavailable_count: payload.unavailable_count,
      historical_archive_dependency: payload.historical_archive_dependency === false ? false : null,
      contracts: payload.contracts,
      authority: 'MASSIVE_PROVIDER_INDICATORS_CURRENT'
    };
  }

  S.massiveMinuteIndicators = function (symbol, options) {
    options = options || {};
    var requested = normalizeSymbols(symbol);
    if (!requested || requested.length !== 1)
      return Promise.reject(S.absenceError(ABSENCE_TICKER_FILTER_REQUIRED, '', 'massiveMinuteIndicators'));
    return providerOwned(options.signal, readSupabase).then(function (own) {
      requireProviderOwned(requested, own, 'massiveMinuteIndicators');
      var ticker = requested[0];
      var url = API + '/indicators?provider=MASSIVE&symbol=' + encodeURIComponent(ticker);
      return jget(url, options.signal).then(function (payload) {
        var out = validateMassiveIndicatorSnapshot(ticker, payload);
        S.counts.indicators += out.contracts.filter(function (c) { return c.state === 'AVAILABLE'; }).length;
        return out;
      });
    });
  };

  /* INCOHERENT RETAINED PREVIOUS CLOSE IS NOT A DAY REFERENCE.
     The retained non-equity writer refreshes price but can leave prev_close weeks old; the
     same row then carries its own chg_pct that disagrees with it (CLUSD 2026-09-16: price
     102.4, prev_close 81.25, chg_pct 1.03 - a painted "+26%"). A previous close is kept only
     when the row's own stored percentage agrees with price/prev_close; otherwise it is
     withdrawn and named, and the day change reads unknown instead of invented. */
  var NON_EQUITY_PCT_TOLERANCE = 0.05;
  function nonEquityCoherentQuote(row) {
    if (!row || row.prev_close == null) return row;
    var price = Number(row.price), prev = Number(row.prev_close), stored = row.chg_pct == null ? NaN : Number(row.chg_pct);
    var implied = prev > 0 ? ((price - prev) / prev) * 100 : NaN;
    if (Number.isFinite(implied) && Number.isFinite(stored) && Math.abs(implied - stored) <= NON_EQUITY_PCT_TOLERANCE) return row;
    var copy = {};
    for (var k in row) if (Object.prototype.hasOwnProperty.call(row, k)) copy[k] = row[k];
    copy.prev_close = null;
    copy.change = null;
    copy.chg_pct = null;
    copy.prev_close_withheld = 'RETAINED_PREV_CLOSE_INCOHERENT';
    return copy;
  }

  /* THE MACRO BADGE VALUE, FROM THE CHART API. /macro answers, per symbol, the last completed
     daily close against the session before it, stamped with its SESSION (never a live tick, never
     this machine's clock), plus the serving decision. A series the API refuses (stale, failed
     refresh, not acquired) becomes a named quote absence here - the pane says so in words. */
  function macroQuoteRows (symbols, signal) {
    var asked = symbols || Object.keys(MACRO_SYMBOLS);
    var macro = asked.filter(function (sym) { return MACRO_SYMBOLS[sym]; });
    asked.forEach(function (sym) { if (!MACRO_SYMBOLS[sym]) S.noteAbsence(sym, null, ABSENCE_NOT_SERVED); });
    if (!macro.length) return Promise.resolve([]);
    /* a line that gave its place away is still asked for: the read that brings it back takes it off the list */
    var ask = macro.concat(Object.keys(standInList()).filter(function (sym) { return MACRO_SYMBOLS[sym] && macro.indexOf(sym) < 0; }));
    return jget(API + '/macro?symbols=' + encodeURIComponent(ask.join(',')), signal).then(function (j) {
      var m = j && j.macro;
      if (!m) throw transportError('provider macro payload had no macro', API + '/macro', null);
      noteStandIns(m);
      var rows = [];
      macro.forEach(function (sym) {
        var e = m[sym];
        if (!e) return;                                  /* omitted by the batch: transport-shaped, retryable */
        var q = e.quote || e.daily_close;                 /* a yield's official daily close carries its own basis and date */
        if (!q) { S.noteAbsence(sym, null, e.absence || e.state || ABSENCE_NOT_SERVED); return; }
        S.clearAbsence(sym, null);
        rows.push({ ticker: sym, price: q.price, change: q.change, chg_pct: q.chg_pct,
          prev_close: q.prev_close, updated_ts: q.price_observation_utc,
          price_observation_utc: q.price_observation_utc, session_et: q.session_et,
          basis: q.basis, provider: q.provider || 'FMP', provider_symbol: e.provider_symbol,
          authority: 'PROVIDER_BUILT_DAILY_CLOSE' });
      });
      S.counts.quotes += rows.length;
      return rows;
    });
  }

  var N = window.SC_NON_EQUITY = {
    authority: 'RETAINED_SUPABASE_NON_EQUITY_GEIGER_ONLY',
    /* RETIRED 2026-09-22. The retained quote table let a five-week-old VIX print wear a live badge.
       Prices are the chart API's alone; asking this adapter is answered by name, never by a read. */
    quotes: function (symbols) {
      var requested = normalizeSymbols(symbols) || [];
      requested.forEach(function (sym) { S.noteAbsence(sym, null, ABSENCE_PRICE_PATH_RETIRED); });
      return Promise.reject(S.absenceError(ABSENCE_PRICE_PATH_RETIRED, requested[0] || '', ''));
    },
    geiger: function (symbols, options) {
      options = options || {};
      var requested = normalizeSymbols(symbols);
      return providerOwned(options.signal, readSupabase).then(function (own) {
        if (requested) {
          var wrong = requested.filter(function (sym) { return own[sym]; });
          if (wrong.length)
            throw transportError('non-equity Geiger adapter refused provider symbols: ' + wrong.join(','),
              'SC_NON_EQUITY.geiger', null);
        }
        var path = requested
          ? 'composite_staged?select=ticker,tf,trend,momentum,composite,updated_ts&tf=eq.D&ticker=in.(' + requested.join(',') + ')'
          : 'composite_staged?select=ticker,tf,trend,momentum,composite,updated_ts&tf=eq.D&limit=2000';
        return readSupabase(path).then(function (rows) {
          S.counts.passthrough_non_equity += requested ? requested.length : 1;
          return (Array.isArray(rows) ? rows : []).filter(function (row) {
            return !own[String(row && row.ticker || '').toUpperCase()];
          });
        });
      });
    },
    /* RETIRED 2026-09-22 with the quote lane above: the retained candle table stopped on
       2026-08-14 and kept drawing. Candles come from the chart API through S.marketCandles. */
    candles: function (symbol, timeframe) {
      var requested = normalizeSymbols(symbol) || [];
      return Promise.reject(S.absenceError(ABSENCE_PRICE_PATH_RETIRED, requested[0] || '', String(timeframe || '')));
    }
  };

  S.marketQuotes = function (symbols, options) {
    options = options || {};
    var requested = normalizeSymbols(symbols);
    return providerOwned(options.signal, readSupabase).then(function (own) {
      var equities = requested ? requested.filter(function (sym) { return own[sym]; }) : Object.keys(own);
      var nonEquities = requested ? requested.filter(function (sym) { return !own[sym]; }) : null;
      return Promise.all([
        equities.length ? providerQuoteRows(equities, options.signal) : Promise.resolve([]),
        nonEquities && !nonEquities.length ? Promise.resolve([]) : macroQuoteRows(nonEquities, options.signal)
      ]).then(function (parts) { return parts[0].concat(parts[1]); });
    });
  };

  S.marketGeiger = function (symbols, options) {
    options = options || {};
    var requested = normalizeSymbols(symbols);
    return providerOwned(options.signal, readSupabase).then(function (own) {
      var equities = requested ? requested.filter(function (sym) { return own[sym]; }) : Object.keys(own);
      var nonEquities = requested ? requested.filter(function (sym) { return !own[sym]; }) : null;
      var providerPart = equities.length
        ? (options.detail && equities.length === 1 ? geigerDetail(equities[0], options.signal) : geiger(options.signal))
          .then(function (map) { return geigerRows(equities, map); })
        : Promise.resolve([]);
      return Promise.all([
        providerPart,
        nonEquities && !nonEquities.length ? Promise.resolve([]) : N.geiger(nonEquities, options)
      ]).then(function (parts) { return parts[0].concat(parts[1]); });
    });
  };

  S.marketCandles = function (symbol, timeframe, options) {
    options = options || {};
    var requested = normalizeSymbols(symbol);
    if (!requested || requested.length !== 1)
      return Promise.reject(S.absenceError(ABSENCE_TICKER_FILTER_REQUIRED, '', timeframe));
    var sym = requested[0];
    return providerOwned(options.signal, readSupabase).then(function (own) {
      if (own[sym] || MACRO_SYMBOLS[sym] || PUTCALL_SYMBOLS[sym] || SCINTILLA_PUTCALL_SYMBOLS[sym])
        return providerCandleRows(sym, String(timeframe || ''), options.limit, options.signal, options.forming === true);
      throw S.absenceError(ABSENCE_NOT_SERVED, sym, String(timeframe || ''));
    });
  };
})();
