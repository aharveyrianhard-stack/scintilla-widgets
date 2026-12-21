/* STATION CALENDAR · the shared reading (20 Dec 2026)
   Alan, 20 Dec ~23:00 ET (relayed by the markets session): "knowing when each thing is ... Just having it in top of mind ... like on the
   station, like there's this calendar thing on station that we could make a little bit more detailed ... I need to plan ahead."
   "Every catalyst at an international level has to be tracked, buddy. Every piece of data. This is very important."

   One reading of three calendars, used by /calendar/ (the whole page) and /broadcast/ (the Economic tape's world items and its LATER tail):
     1. econ_calendar   - releases worldwide. The US ones that matter, the big ones in China, Japan, Korea, Taiwan, Europe and the UK.
                          Composite releases fold into one line (CPI and its five sub-lines = one "CPI inflation"), noise is dropped
                          (oil stocks, auctions, positioning, the German states' own CPIs).
     2. earnings_events - current rows only (superseded_at is null). His AI, chip, memory, server and megacap names by name (the Hub's
                          cohorts: AI_HARDWARE, AI_SOFTWARE, MEGACAP, TECH, AI_POWERTRAIN and the SEMICONDUCTORS / COMPUTER_HARDWARE
                          industries); everyone else is one quiet "also reporting" line a day.
     3. the markets session's catalyst list (volume-pulse /api/catalysts): policy dates, Korea's 10- and 20-day exports, TSMC and the
        Taiwan suppliers' monthly sales, Samsung's early results ... with its own confirmed flag and weight. Where it and our tables
        carry the same thing (same New York day and the same ticker, or the same release), its line wins: it knows what it moves.
   Each line says when (New York time), what, where, and what it moves: chips, memory, AI servers, rates, dollar, oil, China, the whole
   market (and software, power for those cohorts). weight 3 = must see (rides the TV tape), 2 = the calendar, 1 = quiet detail.
   A hollow dot = the date or the time is not confirmed. Read-only: the public key, nothing written anywhere. */
(function () {
  "use strict";
  const SB = "https://wadinxqplrggagkvrdag.supabase.co";
  const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndhZGlueHFwbHJnZ2Fna3ZyZGFnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA1NDk0MTYsImV4cCI6MjA5NjEyNTQxNn0.1UKKUb_fY-xOy33vNUszDzxGECqQxdcwaxb9kN7KY-g";
  const FEED_URL = "https://volume-pulse-pied.vercel.app/api/catalysts";
  const FEED_KEY = "station.calendar.feed";

  /* ---- New York time ---- */
  const ET_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  const ET_HM = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dayET = (ms) => ET_DAY.format(new Date(ms));
  const hm = (ms) => ET_HM.format(new Date(ms)).replace(/^24:/, "00:");
  function etOffsetMin(ms) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(ms)).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000);
  }
  function etAt(dayIso, h, m) { const base = Date.parse(dayIso + "T00:00:00Z"); const off = etOffsetMin(base + 12 * 3600000); return base + (h * 60 + m - off) * 60000; }
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const wdOf = (iso) => new Date(iso + "T12:00:00Z").getUTCDay();   /* 0 Sunday … 6 Saturday */
  const mondayOf = (iso) => addDays(iso, -((wdOf(iso) + 6) % 7));
  /* weeks run Sunday to Saturday, the US way, which also puts Asia's Monday morning (Sunday evening here) at the start of its week;
     on a Saturday the week shown first is the one starting tomorrow */
  const weekStartOf = (iso) => (wdOf(iso) === 6 ? addDays(iso, 1) : addDays(iso, -wdOf(iso)));
  const tsMs = (v) => { const n = Number(v); return n > 1e11 ? n : n * 1000; };

  async function pg(path) {
    const r = await fetch(SB + "/rest/v1/" + path, { headers: { apikey: ANON, Authorization: "Bearer " + ANON }, cache: "no-store" });
    if (!r.ok) throw new Error(path.split("?")[0] + " " + r.status);
    return r.json();
  }

  /* ---- what it moves ---- */
  const MOVES = { chips: "chips", memory: "memory", ai_servers: "AI servers", rates: "rates", dollar: "dollar", oil: "oil", china: "China",
    market: "whole market", software: "software", power: "power" };

  /* ---- the dot's colour: the Hub's economic-tape categories (the TV tape uses the same), gold for earnings and company sales,
          white for policy dates ---- */
  const EC_CATS = [
    ["ENERGY", /(^eia |^api |baker hughes|crude oil|natural gas|gasoline|distillate|heating oil|refinery|cushing|opec)/i],
    ["CENTRAL BANK", /(fed |fomc|\bboj\b|\becb\b|\bboe\b|money supply|interest rate projection|interest rate decision|rate decision|loan prime rate|monetary policy|central bank|press conference|beige book|speech|testimony|minutes)/i],
    ["HOUSING", /(housing|home sales|home price|house price|building permits|mortgage|construction spending|nahb|case-shiller|pending home)/i],
    ["LABOR", /(payroll|jobless|unemploy|employment|jolts|job openings|jobs|job cuts|wage|labou?r|participation rate|average hourly|\badp\b|challenger)/i],
    ["INFLATION", /(inflation|\bcpi\b|\bppi\b|producer price|consumer price|\bpce\b|price index|deflator)/i],
    ["TRADE", /(balance of trade|trade balance|export|import|current account)/i],
    ["GROWTH", /(\bgdp\b|\bpmi\b|\bism\b|retail sales|industrial production|durable goods|factory orders|consumer confidence|sentiment|business confidence|tankan|activity|personal income|personal spending)/i]];
  const EC_CAT_COLOR = { "CENTRAL BANK": "#FF3DBE", INFLATION: "#FF8A00", LABOR: "#2D9CFF", GROWTH: "#00D4FF", HOUSING: "#A24BFF", TRADE: "#C8FF00", ENERGY: "#8B5CF6" };
  const hueOf = (s) => { for (const [n, re] of EC_CATS) if (re.test(s)) return EC_CAT_COLOR[n]; return "#00D4FF"; };
  const KIND_COLOR = { earnings: "#FFD166", sales: "#FFD166", policy: "#F2F2F8", central_bank: "#FF3DBE" };
  const LEGEND = [["central bank", "#FF3DBE"], ["inflation", "#FF8A00"], ["jobs", "#2D9CFF"], ["growth", "#00D4FF"], ["trade & exports", "#C8FF00"],
    ["housing", "#A24BFF"], ["earnings & sales", "#FFD166"], ["policy", "#F2F2F8"]];

  /* ---- economic releases ---- */
  const ecBase = (e) => String(e || "").replace(/\s*\(([^)]*)\)\s*$/, "").trim();
  const ecPer = (e) => { const m = String(e || "").match(/\(([^)]*)\)\s*$/); return m ? m[1] : ""; };
  const NOISE = /(^eia |^api |crude oil|natural gas|gasoline|distillate|heating oil|refinery|cushing|baker hughes|rig count|opec|auction|^cftc |speculative net position|commitment of traders|^mba |mortgage rate|mortgage applications|mortgage market|refinance index|purchase index|balance sheet|redbook|^cleveland cpi|^(hesse|saxony|bavaria|brandenburg|north rhine|baden)|press conference)/i;
  /* [country, test on the release name, family, weight, moves, the name to show (null = the release's own, shortened)] */
  const RULES = [
    ["US", /^fed interest rate decision$/i, "FED", 3, ["rates", "market"], "Fed decision"],
    ["US", /^fomc minutes$/i, "FEDMIN", 2, ["rates"], "Fed minutes"],
    ["US", /powell/i, "POWELL", 2, ["rates"], null],
    ["US", /speech|testimony/i, "FEDSPK", 1, ["rates"], null],
    ["US", /(^|core )(inflation rate|cpi)\b|^cpi\b/i, "CPI", 3, ["rates", "market"], "CPI inflation"],
    ["US", /pce price index|^personal (income|spending)/i, "PCE", 3, ["rates"], "PCE inflation"],
    ["US", /non ?farm payrolls|^(u-6 )?unemployment rate$|average hourly earnings|participation rate/i, "JOBS", 3, ["rates", "market"], "Jobs report"],
    ["US", /^gdp /i, "GDP", 2, ["rates"], "GDP"],
    ["US", /^retail sales/i, "RETAIL", 2, ["rates"], "Retail sales"],
    ["US", /producer price|^(core )?ppi\b/i, "PPI", 2, ["rates"], "PPI"],
    ["US", /^ism manufacturing/i, "ISMM", 2, ["rates"], "ISM manufacturing"],
    ["US", /^ism services/i, "ISMS", 2, ["rates"], "ISM services"],
    ["US", /^jolts/i, "JOLTS", 2, ["rates"], "Job openings"],
    ["US", /^adp employment/i, "ADP", 2, ["rates"], "ADP jobs"],
    ["US", /jobless claims/i, "CLAIMS", 1, ["rates"], "Jobless claims"],
    ["US", /^durable goods/i, "DGO", 1, ["rates"], "Durable goods"],
    ["US", /^michigan/i, "MICH", 1, ["rates"], "Michigan sentiment"],
    ["US", /^existing home sales/i, "EHS", 1, ["rates"], "Existing home sales"],
    ["US", /^new home sales/i, "NHS", 1, ["rates"], "New home sales"],
    ["US", /^pending home sales/i, "PHS", 1, ["rates"], "Pending home sales"],
    ["US", /^(housing starts|building permits)/i, "HOUSE", 1, ["rates"], "Housing starts"],
    ["US", /^s&p global (manufacturing|services|composite) pmi/i, "SPPMI", 1, ["rates"], "S&P PMIs"],
    ["US", /^(goods )?trade balance|^balance of trade$|^exports$|^imports$/i, "TRADE", 1, ["rates"], "Trade balance"],
    ["CN", /^nbs (manufacturing|non manufacturing) pmi/i, "CNPMI", 2, ["china"], "China PMI (official)"],
    ["CN", /pmi/i, "CNPMI2", 1, ["china"], null],
    ["CN", /^(core )?(inflation rate|cpi|ppi)|producer price/i, "CNCPI", 2, ["china"], "China inflation"],
    ["CN", /^(balance of trade|exports|imports)/i, "CNTRADE", 2, ["china", "chips"], "China trade"],
    ["CN", /loan prime rate/i, "LPR", 2, ["china"], "China loan rates"],
    ["CN", /^(gdp|industrial production|retail sales|fixed asset)/i, "CNACT", 2, ["china"], "China activity data"],
    ["JP", /interest rate decision/i, "BOJ", 3, ["dollar", "rates"], "BoJ decision"],
    ["JP", /boj|ueda|monetary policy meeting minutes/i, "BOJTALK", 1, ["dollar"], null],
    ["JP", /^(core )?(inflation rate|cpi)|tokyo cpi/i, "JPCPI", 2, ["dollar"], "Japan inflation"],
    ["JP", /tankan/i, "TANKAN", 2, ["dollar"], "Tankan survey"],
    ["KR", /^(exports|imports|balance of trade)/i, "KREXP", 3, ["chips", "memory"], "Korea exports"],
    ["KR", /interest rate decision/i, "BOK", 2, ["dollar"], "Bank of Korea decision"],
    ["KR", /^industrial production/i, "KRIP", 1, ["chips"], null],   /* carries chip output and chip inventories */
    ["KR", /^(inflation rate|cpi|gdp)/i, "KRMAC", 1, [], null],
    ["TW", /^(export orders|exports|imports|balance of trade)/i, "TWEXP", 2, ["chips", "ai_servers"], null],
    ["TW", /^(gdp|interest rate decision)/i, "TWMAC", 1, [], null],
    ["EU", /interest rate decision|deposit facility rate|main refinancing rate|^ecb press conference/i, "ECB", 2, ["rates"], "ECB decision"],
    ["EU", /^(core )?inflation rate|^cpi/i, "EUCPI", 2, ["rates"], "Euro area inflation"],
    ["UK", /interest rate decision|^boe mpc vote/i, "BOE", 2, ["rates"], "BoE decision"],   /* the vote count comes with the decision: one line */
    ["UK", /^boe .*(speech|hearings)/i, "BOETALK", 1, ["rates"], null],                  /* its statistics (consumer credit, surveys) are not talk */
    ["UK", /^(core )?inflation rate|^cpi/i, "UKCPI", 1, ["rates"], null],
    ["DE", /^inflation rate yoy$|^ifo |^zew /i, "DEMAC", 1, [], null]];
  /* "→ what it moves" only where there is a real line to his markets; a release we only list (weight 1, no rule) claims nothing */
  const COUNTRIES = ["US", "CN", "JP", "KR", "TW", "EU", "UK", "DE"];
  const HEAD = /^(inflation rate yoy|non ?farm payrolls|gdp growth rate|nbs manufacturing pmi|exports yoy|retail sales mom|fed interest rate decision|interest rate decision|core pce price index yoy|producer price index yoy|ism manufacturing pmi|ism services pmi|existing home sales$|new home sales$|durable goods orders mom|initial jobless claims|balance of trade|loan prime rate 1y|export orders yoy)/i;
  const IMPACT = { High: 3, Medium: 2, Low: 1, None: 0 };
  const SHORT = [[/^ADP Employment Change$/i, "ADP Employment"], [/\bProducer Price Index\b/i, "PPI"], [/\bNon ?farm Payrolls\b/i, "Payrolls"],
    [/\bS&P Global\b/i, "S&P"], [/^Fed(?:'s)? ([A-Z][a-z]+) Speech$/, "Fed: $1 speaks"], [/^BoJ Gov (\w+) Speech$/i, "BoJ: $1 speaks"],
    [/^NY Empire State Manufacturing Index$/i, "Empire State factories"], [/^Philadelphia Fed Manufacturing Index$/i, "Philly Fed factories"],
    [/^Chicago Fed National Activity Index$/i, "Chicago Fed activity"], [/^Net Long-Term TIC Flows$/i, "TIC flows"], [/^NAHB Housing Market Index$/i, "NAHB housing"],
    [/^S&P\/Case-Shiller Home Price/i, "Case-Shiller home prices"], [/^Dallas Fed Manufacturing Index$/i, "Dallas Fed factories"], [/^CB Consumer Confidence$/i, "Consumer confidence"], [/^Monetary Policy Meeting Minutes$/i, "BoJ meeting minutes"], [/^BoJ Summary of Opinions$/i, "BoJ summary of opinions"],
    [/\s+(YoY|MoM|QoQ)$/i, ""]];
  const ecShort = (b) => { let x = b; for (const [re, to] of SHORT) x = x.replace(re, to); return x.replace(/\s{2,}/g, " ").trim(); };
  const famBase = (b) => b.replace(/\s+(YoY|MoM|QoQ)$/i, "").trim().toLowerCase();
  /* a percent change or a rate reads with its % sign */
  const unit = (base, v) => (v == null ? "" : String(v) + (/(yoy|mom|qoq|\brate\b|inflation|\bcpi\b|\bppi\b|\bpce\b|growth)/i.test(base) && Math.abs(Number(v)) < 1000 ? "%" : ""));
  function ruleFor(country, base) { for (const r of RULES) if (r[0] === country && r[1].test(base)) return r; return null; }

  /* holidays come as impact "None" rows stamped at midnight UTC of the holiday itself (19:00 New York the evening before) */
  const US_DAYS = { "2026-12-24": "US closes 13:00", "2026-12-25": "US market closed", "2027-01-01": "US market closed",
    "2027-01-18": "US market closed", "2027-02-15": "US market closed", "2027-03-26": "US market closed" };
  function holidays(rows) {
    const out = {};
    for (const [d, t] of Object.entries(US_DAYS)) out[d] = { us: t, intl: [] };
    for (const r of rows || []) {
      if (r.impact !== "None" || !COUNTRIES.includes(r.country)) continue;
      const d = new Date(tsMs(r.event_ts)).toISOString().slice(0, 10);
      const h = out[d] || (out[d] = { us: "", intl: [] });
      if (r.country === "US") { if (!h.us) h.us = "US market closed"; }
      else if (!h.intl.includes(r.country)) h.intl.push(r.country);
    }
    return out;
  }

  function econItems(rows, now) {
    const groups = new Map();
    for (const r of rows || []) {
      if (!COUNTRIES.includes(r.country) || r.impact === "None") continue;
      const base = ecBase(r.event); if (!base || NOISE.test(base)) continue;
      const ru = ruleFor(r.country, base);
      let fam, w, moves, name;
      if (ru) { fam = ru[2]; w = ru[3]; moves = ru[4]; name = ru[5]; }
      else if (r.country === "US") { if (r.impact !== "High" && r.impact !== "Medium") continue; fam = famBase(base); w = r.impact === "High" ? 2 : 1; moves = w === 2 ? ["rates"] : []; name = null; }
      else if (r.impact === "High") { fam = famBase(base); w = 1; moves = []; name = null; }
      else continue;
      if (w === 1 && r.impact === "Low" && r.country !== "TW") continue;
      if (/powell/i.test(base)) name = "Powell speaks";
      if (fam === "KREXP" && r.impact === "Low") w = 2;   /* the final revision of a month already out: not the headline */
      const at = tsMs(r.event_ts), key = r.country + "|" + at + "|" + fam;
      const g = groups.get(key);
      if (!g) { groups.set(key, { head: r, at, fam, w, moves, name, country: r.country }); continue; }
      const hb = ecBase(g.head.event), nb = base;
      if ((HEAD.test(nb) && !HEAD.test(hb)) || (HEAD.test(nb) === HEAD.test(hb) && (IMPACT[r.impact] || 0) > (IMPACT[g.head.impact] || 0))) g.head = r;
      g.w = Math.max(g.w, w);
    }
    const out = [];
    for (const g of groups.values()) {
      const e = g.head, base = ecBase(e.event), title = g.name || ecShort(base);
      const came = e.actual == null || e.estimate == null ? "" : Math.abs(e.actual - e.estimate) < 1e-9 ? "am"
        : (e.actual > e.estimate) === /(inflation|\bcpi\b|\bppi\b|producer price|consumer price|\bpce\b|price index|deflator|unemploy|jobless)/i.test(base) ? "dn" : "up";
      const tip = [base + (ecPer(e.event) ? " (" + ecPer(e.event) + ")" : ""), e.estimate != null ? "expected " + e.estimate : "", e.previous != null ? "previous " + e.previous : ""].filter(Boolean).join(" · ");
      out.push({ id: "e|" + g.country + "|" + g.at + "|" + g.fam, src: "econ", day: dayET(g.at), at: g.at, time: hm(g.at), title, per: ecPer(e.event), region: g.country,
        kind: /^(FED|BOJ|ECB|BOE|BOK|LPR)$/.test(g.fam) ? "central_bank" : "data", moves: g.moves.slice(), tickers: [], confirmed: true, w: g.w,
        color: hueOf(base), result: e.actual != null ? unit(base, e.actual) + (e.estimate != null ? " vs " + unit(base, e.estimate) : "") : "", came, tip, fam: famKey(title + " " + base, g.country) });
    }
    return out;
  }

  /* ---- earnings ---- */
  const MEMORY = new Set(["MU", "SNDK", "WDC", "STX", "DRAM", "SIMO"]);
  const SERVERS = new Set(["SMCI", "DELL", "ANET", "VRT", "CRWV", "NBIS", "IREN", "APLD", "CORZ", "CIFR", "WULF", "EQIX", "DLR", "ETN", "LITE", "COHR", "CRDO", "ALAB"]);
  const HYPER = new Set(["MSFT", "GOOGL", "GOOG", "AMZN", "META", "ORCL"]);
  const TOP = new Set(["AVGO", "AMD", "ASML", "LRCX", "AMAT", "KLAC", "ARM", "MRVL", "CRWV", "NBIS", "IREN", "SMCI", "ANET"]);
  const MEMBER_GROUPS = ["AI_HARDWARE", "AI_SOFTWARE", "MEGACAP", "TECH", "AI_POWERTRAIN", "SEMICONDUCTORS", "COMPUTER_HARDWARE"];
  function membersOf(rows) { const m = {}; for (const r of rows || []) (m[r.ticker] || (m[r.ticker] = new Set())).add(r.group_key); return m; }
  function earnMoves(t, g) {
    if (MEMORY.has(t)) return ["memory", "chips"];
    if (HYPER.has(t)) return ["ai_servers", "market"];
    if (t === "NVDA" || t === "TSM") return ["chips", "market"];
    if (g.has("MEGACAP")) return ["market"];
    if (SERVERS.has(t)) return ["ai_servers"];
    if (g.has("SEMICONDUCTORS") || g.has("AI_HARDWARE") || g.has("TECH")) return ["chips"];
    if (g.has("AI_SOFTWARE")) return ["software"];
    if (g.has("AI_POWERTRAIN")) return ["power"];
    if (g.has("COMPUTER_HARDWARE")) return ["ai_servers"];
    return [];
  }
  function earnItems(rows, members) {
    const out = [], seen = new Set();
    for (const e of rows || []) {
      const t = e.ticker === "GOOG" ? "GOOGL" : e.ticker; if (seen.has(t + "|" + e.date)) continue; seen.add(t + "|" + e.date);
      const g = members[e.ticker] || members[t] || new Set(), mine = g.size > 0;
      const w = !mine ? 1 : g.has("MEGACAP") || MEMORY.has(t) || TOP.has(t) ? 3 : 2;
      const at = e.report_time === "BMO" ? etAt(e.date, 8, 0) : e.report_time === "AMC" ? etAt(e.date, 16, 5) : null;
      const sp = e.surprise_pct == null ? null : Number(e.surprise_pct);
      out.push({ id: "r|" + t + "|" + e.date, src: "earn", day: e.date, at, time: e.report_time === "BMO" ? "before open" : e.report_time === "AMC" ? "after close" : "",
        title: t, per: "", region: "US", kind: "earnings", moves: mine ? earnMoves(t, g) : [], tickers: [t], confirmed: !!e.report_time || e.confirmed === true, w,
        color: KIND_COLOR.earnings, result: e.eps_actual == null ? "" : sp == null ? "reported" : (sp >= 0 ? "beat " : "missed ") + Math.abs(sp).toFixed(0) + "%",
        came: sp == null ? "" : sp >= 0 ? "up" : "dn", tip: (e.report_time ? "" : "date or time not confirmed · ") + "earnings" + (e.eps_estimate != null ? " · EPS expected " + e.eps_estimate : ""), fam: null });
    }
    return out;
  }

  /* ---- the markets session's catalyst list ---- */
  const KINDS = ["data", "earnings", "central_bank", "policy", "sales"];
  function feedItems(feed) {
    const out = [];
    for (const x of (feed && Array.isArray(feed.items) ? feed.items : [])) {
      if (!x || typeof x !== "object") continue;
      const atMs = x.at ? Date.parse(x.at) : NaN, at = Number.isFinite(atMs) ? atMs : null;
      const day = /^\d{4}-\d{2}-\d{2}$/.test(String(x.day || "")) ? String(x.day) : at != null ? dayET(at) : null;
      const title = String(x.title || "").replace(/\s+/g, " ").trim().slice(0, 60);
      if (!day || !title) continue;
      const kind = KINDS.includes(x.kind) ? x.kind : "data", region = String(x.region || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
      const tickers = (Array.isArray(x.tickers) ? x.tickers : []).map((s) => String(s).toUpperCase().replace(/[^A-Z0-9.\-]/g, "")).filter(Boolean).slice(0, 8);
      const w = [1, 2, 3].includes(Number(x.weight)) ? Number(x.weight) : 2;
      out.push({ id: "f|" + String(x.id || day + "|" + title).slice(0, 80), src: "feed", day, at, time: at != null ? hm(at) : "", title, per: "", region: region || "US", kind,
        moves: (Array.isArray(x.moves) ? x.moves : []).map(String).filter((m) => MOVES[m]), tickers, confirmed: x.confirmed !== false, w,
        color: KIND_COLOR[kind] || hueOf(title), result: x.result ? String(x.result).slice(0, 80) : "", came: "", tip: String(x.detail || "").slice(0, 160) + (x.confirmed === false ? (x.detail ? " · " : "") + "date not confirmed" : ""),
        fam: kind === "data" || kind === "central_bank" ? famKey(title, region || "US") : null });
    }
    return out;
  }
  const FAMS = [["FED", /\b(fed|fomc)\b.*\b(decision|rate)\b|^fed decision/i], ["BOJ", /\bboj\b|bank of japan/i], ["ECB", /\becb\b/i], ["BOE", /\bboe\b|bank of england/i],
    ["PCE", /\bpce\b/i], ["CPI", /\bcpi\b|inflation/i], ["JOBS", /payrolls|jobs report|non ?farm/i], ["GDP", /\bgdp\b/i], ["RETAIL", /retail sales/i], ["PPI", /\bppi\b/i],
    ["ISM", /\bism\b/i], ["EXPORTS", /export/i], ["PMI", /\bpmi\b/i]];
  function famKey(s, region) { for (const [k, re] of FAMS) if (re.test(s)) return region + "|" + k; return null; }

  /* one list: the catalyst list's line wins over ours for the same New York day and ticker (earnings within ten days: it tracks the
     confirmed date) or the same release */
  function merge(econ, earn, feed) {
    const fe = feed.filter((x) => x.kind === "earnings" && x.tickers.length);
    const far = (a, b) => Math.abs(Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) > 10 * 86400000;
    const keepEarn = earn.filter((r) => !fe.some((f) => f.tickers.includes(r.tickers[0]) && !far(f.day, r.day)));
    /* the markets session's line takes the official release's place (21 Dec 2026), and two things of the official one stay with it: its
       clock fills a line that has none, and its figure shows once it is out (their lines carry no actual numbers). Their title, weight,
       "what it moves" and their "not confirmed" are kept: the official calendar lists every release as confirmed, while their caveat is
       researched (Korea's year-end exports came at 11 AM Seoul last year, not the usual 9 AM) */
    const keepEcon = [];
    for (const x of econ) {
      const fs = x.fam ? feed.filter((f) => f.fam === x.fam && f.day === x.day) : [];
      if (!fs.length) { keepEcon.push(x); continue; }
      for (const f of fs) {
        if (f.at == null && x.at != null) { f.at = x.at; f.time = x.time; }
        if (!f.result && x.result) { f.result = x.result; f.came = x.came; }
      }
    }
    return keepEcon.concat(keepEarn, feed);
  }

  /* the order inside a day: what has no time first (policy dates, earnings whose time is not set), weight first; then by the clock */
  function bySlot(a, b) {
    if ((a.at == null) !== (b.at == null)) return a.at == null ? -1 : 1;
    if (a.at == null) return b.w - a.w || a.title.localeCompare(b.title);
    return a.at - b.at || b.w - a.w || a.title.localeCompare(b.title);
  }

  async function loadFeed() {
    const ctl = typeof AbortController === "function" ? new AbortController() : null, tm = ctl ? setTimeout(() => ctl.abort(), 8000) : 0;
    try {
      const r = await fetch(FEED_URL, { cache: "no-store", signal: ctl ? ctl.signal : undefined });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (!j || !Array.isArray(j.items)) throw new Error("no items");
      const f = { got: Date.now(), generated_at: j.generated_at || null, items: j.items };
      try { localStorage.setItem(FEED_KEY, JSON.stringify(f)); } catch (_) {}
      return { state: "live", feed: f };
    } catch (_) {
      try { const c = JSON.parse(localStorage.getItem(FEED_KEY) || "null"); if (c && Array.isArray(c.items) && Date.now() - c.got < 7 * 86400000) return { state: "old", feed: c }; } catch (_) {}
      return { state: "none", feed: null };
    } finally { if (tm) clearTimeout(tm); }
  }

  /* everything from `from` (a New York day) for `days` days, in one go */
  async function loadAll(from, days) {
    const to = addDays(from, days), f = Math.floor(etAt(addDays(from, -1), 0, 0) / 1000), t = Math.floor(etAt(addDays(to, 1), 0, 0) / 1000);
    const res = await Promise.allSettled([
      pg("econ_calendar?select=event_ts,country,event,impact,actual,estimate,previous&country=in.(" + COUNTRIES.join(",") + ")&or=(impact.in.(High,Medium,None),and(country.in.(KR,TW),event.ilike.*xport*))&event_ts=gte." + f + "&event_ts=lt." + t + "&order=event_ts.asc&limit=4000"),
      pg("earnings_events?select=ticker,date,report_time,confirmed,eps_estimate,eps_actual,surprise_pct&superseded_at=is.null&date=gte." + from + "&date=lte." + to + "&order=date.asc,ticker.asc&limit=3000"),
      pg("ticker_membership?select=ticker,group_key&kind=in.(cohort,industry)&group_key=in.(" + MEMBER_GROUPS.join(",") + ")&limit=2000"),
      loadFeed()]);
    const val = (i) => (res[i].status === "fulfilled" ? res[i].value : null), err = (i) => (res[i].status === "rejected" ? String(res[i].reason && res[i].reason.message || res[i].reason) : "");
    return { econRows: val(0), earnRows: val(1), memberRows: val(2), feed: val(3) || { state: "none", feed: null }, errors: [err(0), err(1), err(2)].filter(Boolean), at: Date.now() };
  }

  /* the reading, from what loadAll returned (rows that failed to load come back as null: the caller keeps its last good copy) */
  function build(d, now) {
    const econ = econItems(d.econRows || [], now), earn = earnItems(d.earnRows || [], membersOf(d.memberRows || [])), feed = feedItems(d.feed && d.feed.feed);
    return { items: merge(econ, earn, feed), holidays: holidays(d.econRows || []) };
  }

  window.StationCal = { SB, FEED_URL, MOVES, LEGEND, KIND_COLOR, dayET, hm, etAt, addDays, wdOf, mondayOf, weekStartOf, loadAll, build, bySlot,
    econItems, earnItems, feedItems, merge, membersOf, holidays, famKey, hueOf };
})();
