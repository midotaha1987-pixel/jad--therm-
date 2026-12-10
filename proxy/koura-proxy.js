/**
 * Koura Live 2 — Xtream HLS proxy, mounted inside the Jad Therm app.
 * ----------------------------------------------------------------------
 * Isolated router: public routes /live/<id>.m3u8 and /seg/<b64> only.
 * Does NOT touch any Jad route, DB code, or auth. Mounted in server.js
 * right after the static middleware (and BEFORE the SPA catch-all).
 *
 * Same upstream logic as ~/workspace/koura-proxy/worker.js:
 *   GET /live/<id>.m3u8 -> upstream playlist, segment lines rewritten
 *                           to /seg/<base64url> (credentials stay server-side)
 *   GET /seg/<b64>       -> one .ts segment, SSRF-guarded (panel host or
 *                           plain IP, /live/ or /hlsr/ paths only)
 *
 * Credentials ONLY from env vars XTREAM_HOST / XTREAM_USER / XTREAM_PASS
 * (account 1) and XTREAM2_HOST / XTREAM2_USER / XTREAM2_PASS (account 2,
 * optional) and XTREAM3_HOST / XTREAM3_USER / XTREAM3_PASS (account 3,
 * optional — set as Railway Variables, never in this file, never in any
 * response, never in logs). Account 3's stream ids are unknown in
 * advance, so they are discovered at runtime from the panel's live list
 * (player_api.php?action=get_live_streams) and matched to the page's
 * channels by name (ACCT3_LABELS); if discovery fails, account 3 is
 * simply skipped and accounts 1/2 behave exactly as before.
 *
 * Multi-account rotation (Rony 2026-12-04 «وزع المشاهدين»): both live
 * accounts allow 1 simultaneous stream each, so the proxy keeps a pool of
 * accounts and gives each viewer a free one. Account 1 (rochdi) is the
 * primary; account 2 (otvipserv) is the failover; account 3 (new shared
 * panel, added 2026-12-10) joins the pool once its ids are discovered.
 * A playlist request picks the first account that (a) has a mapping for
 * the requested id and (b) has a free connection slot; on fetch failure
 * it tries the next account. All busy -> 403 "full"; all failed -> 502. Connection slots
 * are tracked per account (viewer + channel) and free 60s after the last
 * playlist request, like the viewer window. /seg/ stays account-agnostic:
 * the absolute upstream URL already carries the right account; the SSRF
 * guard accepts either account's host (or a plain IP) and /live/, /hlsr/
 * or /hls/ paths (account 2 serves segments from /hls/).
 *
 * Limits (Rony 2026-12-04):
 *   - Allowlist: only channel ids in ALLOWED_IDS (96 ids, SD-first).
 *   - Viewer cap: 8 concurrent viewers per channel. The page appends
 *     ?v=<random viewer id> to playlist URLs (falls back to client IP).
 *     A viewer counts as active for 60s after its last playlist request.
 *     A 9th distinct viewer gets 403 "full". Segments are NOT capped.
 *     (With 1-connection accounts the per-account slot limit binds
 *     first, so the effective per-channel concurrency is the number of
 *     accounts with a mapping for that channel.)
 *   - Budget cap: streams get 85% of the Railway $5 credit, i.e. 85 GB
 *     of served bytes per calendar month (STREAM_BUDGET_GB overrides).
 *     Counter persists in data/koura-proxy-state.json {month, bytes} and
 *     resets when the month changes. When exhausted, new /live/ requests
 *     get 503 "budget exhausted"; /seg/ keeps serving.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const express = require("express");

// Allowlist — generated from ~/workspace/koura-proxy/allowed-ids.json (96 ids).
const ALLOWED_IDS = new Set([
  "1002129",
  "1002130",
  "1280",
  "1440468",
  "1440469",
  "1440478",
  "1440480",
  "1446988",
  "1447187",
  "1447188",
  "1447326",
  "1447328",
  "1458065",
  "1458066",
  "1461007",
  "1461008",
  "1461009",
  "1462095",
  "1462096",
  "1462097",
  "1462181",
  "1462182",
  "1478741",
  "1478742",
  "1478743",
  "1478744",
  "1478745",
  "1478746",
  "1478747",
  "1478748",
  "1478749",
  "1478753",
  "1478755",
  "1478757",
  "1478759",
  "1478761",
  "1478763",
  "1478765",
  "1478767",
  "1478769",
  "1478775",
  "1478776",
  "1478777",
  "1478778",
  "1478779",
  "1478780",
  "1591555",
  "1591556",
  "1591557",
  "1591580",
  "1591581",
  "1591582",
  "1805020",
  "1805023",
  "1805026",
  "1805029",
  "1805032",
  "1805035",
  "1829632",
  "1829633",
  "1829634",
  "2154",
  "421502",
  "647194",
  "653704",
  "653705",
  "711512",
  "711515",
  "711517",
  "711525",
  "711526",
  "713343",
  "897751",
  "897752",
  "897753",
  "897754",
  "897755",
  "897756",
  "897757",
  "897758",
  "897759",
  "897760",
  "897761",
  "897762",
  "968452",
  "968453",
  "968454",
  "968455",
  "968456",
  "968457",
  "968458",
  "968459",
  "968460",
  "968464",
  "968465",
  "968466"
]);

const VIEWER_CAP = 8; // concurrent viewers per channel
const ACCOUNT_MAX_CONN = 1; // both live accounts allow 1 simultaneous stream
const VIEWER_TTL_MS = 60 * 1000; // viewer stays "active" 60s after last playlist request

// Account 2 (otvipserv) id map: page's rochdi stream id -> otvipserv stream id.
// Built 2026-12-04 by name-matching the page's 30 channels against the
// otvipserv live list (12,648 channels). beIN/XTRA per the verified mapping;
// other channels prefer an SD variant when one exists, else HD (4K only when
// nothing else exists: AlKass 6/8, Dubai Sports 2). XTRA 1 S2 maps to the
// otvipserv SD variant, S3 + the page's HD sources to the HD variant.
// Rochdi ids NOT in this map (XTRA 4-9 S2: 1805020, 1805023, 1805026,
// 1805029, 1805032, 1805035 — no otvipserv equivalent exists) stay
// account-1-only.
const ACCT2_IDS = new Map(Object.entries({
  // beIN Sports 1-9: rochdi S2 + S3 + page HD sources -> otvipserv HD
  "968452": "436883", "897751": "436883", "1461007": "436883", "1478753": "436883", "1478741": "436883",
  "968453": "436882", "897752": "436882", "1461008": "436882", "1478755": "436882", "1478742": "436882",
  "968454": "436881", "897753": "436881", "1461009": "436881", "1478757": "436881", "1478743": "436881",
  "968455": "436880", "897754": "436880", "1462095": "436880", "1478759": "436880", "1478744": "436880",
  "968456": "436879", "897755": "436879", "1462096": "436879", "1478761": "436879", "1478745": "436879",
  "968457": "436878", "897756": "436878", "1462097": "436878", "1478763": "436878", "1478746": "436878",
  "968458": "439682", "897757": "439682", "1591580": "439682", "1478765": "439682", "1478747": "439682",
  "968459": "439683", "897758": "439683", "1591581": "439683", "1478767": "439683", "1478748": "439683",
  "968460": "439684", "897759": "439684", "1591582": "439684", "1478769": "439684", "1478749": "439684",
  // beIN XTRA 1-3: S2 -> SD, S3 + page sources -> HD
  "968464": "443259", "897760": "443256", "1591555": "443256", "1478776": "443256", "1478775": "443256",
  "968465": "443258", "897761": "443255", "1591556": "443255", "1478780": "443255", "1478777": "443255",
  "968466": "443257", "897762": "443254", "1591557": "443254", "1478779": "443254", "1478778": "443254",
  // AD Sports 1 (SD) / 2 (HD, no SD exists)
  "1440468": "419296", "1447187": "419296", "1458066": "419296",
  "1440469": "358150", "1447188": "358150", "1458065": "358150",
  // AD Sports Premium 1 / 2 (SD)
  "653704": "358166", "1002129": "358166", "1447326": "358166",
  "653705": "358165", "1002130": "358165", "1447328": "358165",
  // AlKass 1-8 (HD, except 6/8 which only exist as 4K)
  "711512": "358149", "711515": "358148", "713343": "358147", "711517": "358146",
  "711525": "358145", "711526": "337098", "1462181": "32914354", "1462182": "32914353",
  // Dubai Sports 1 (HD) / 2 (4K only)
  "1280": "358130", "1440478": "358129",
  // ON Sports / MAX / PLUS (SD)
  "2154": "435636", "421502": "435636",
  "1829632": "487198", "1829633": "487198",
  "1829634": "487200",
  // Al Sharjah Sport (HD, no SD exists)
  "1440480": "484357", "647194": "484357", "1446988": "484357",
}));

// Account 3 (new shared panel) — its stream ids are unknown in advance,
// so they are discovered at runtime from the panel's live list and matched
// to the page's channels by name. ACCT3_LABELS maps every allowlisted
// rochdi stream id to the channel's match key (generated 2026-12-10 from
// ~/workspace/koura-proxy/channels_multi.json + the ACCT2_IDS groupings;
// XTRA 4-9 S2 are rochdi-only and keyed by pattern). Discovery normalizes
// panel names the same way (tolerant of "HD"/"FHD"/"4K"/"SD" suffixes,
// "HD1"/"1HD" spellings, singular/plural, and common Arabic names) and,
// when several panel streams match one channel, prefers an SD variant,
// else HD (same SD-first rule account 2 was built with).
const ACCT3_LABELS = {
  "1280": "dubai sports 1",
  "2154": "on sports",
  "421502": "on sports",
  "647194": "al sharjah sport",
  "653704": "ad sports premium 1",
  "653705": "ad sports premium 2",
  "711512": "alkass 1",
  "711515": "alkass 2",
  "711517": "alkass 4",
  "711525": "alkass 5",
  "711526": "alkass 6",
  "713343": "alkass 3",
  "897751": "bein sports 1",
  "897752": "bein sports 2",
  "897753": "bein sports 3",
  "897754": "bein sports 4",
  "897755": "bein sports 5",
  "897756": "bein sports 6",
  "897757": "bein sports 7",
  "897758": "bein sports 8",
  "897759": "bein sports 9",
  "897760": "bein xtra 1",
  "897761": "bein xtra 2",
  "897762": "bein xtra 3",
  "968452": "bein sports 1",
  "968453": "bein sports 2",
  "968454": "bein sports 3",
  "968455": "bein sports 4",
  "968456": "bein sports 5",
  "968457": "bein sports 6",
  "968458": "bein sports 7",
  "968459": "bein sports 8",
  "968460": "bein sports 9",
  "968464": "bein xtra 1",
  "968465": "bein xtra 2",
  "968466": "bein xtra 3",
  "1002129": "ad sports premium 1",
  "1002130": "ad sports premium 2",
  "1440468": "ad sports 1",
  "1440469": "ad sports 2",
  "1440478": "dubai sports 2",
  "1440480": "al sharjah sport",
  "1446988": "al sharjah sport",
  "1447187": "ad sports 1",
  "1447188": "ad sports 2",
  "1447326": "ad sports premium 1",
  "1447328": "ad sports premium 2",
  "1458065": "ad sports 2",
  "1458066": "ad sports 1",
  "1461007": "bein sports 1",
  "1461008": "bein sports 2",
  "1461009": "bein sports 3",
  "1462095": "bein sports 4",
  "1462096": "bein sports 5",
  "1462097": "bein sports 6",
  "1462181": "alkass 7",
  "1462182": "alkass 8",
  "1478741": "bein sports 1",
  "1478742": "bein sports 2",
  "1478743": "bein sports 3",
  "1478744": "bein sports 4",
  "1478745": "bein sports 5",
  "1478746": "bein sports 6",
  "1478747": "bein sports 7",
  "1478748": "bein sports 8",
  "1478749": "bein sports 9",
  "1478753": "bein sports 1",
  "1478755": "bein sports 2",
  "1478757": "bein sports 3",
  "1478759": "bein sports 4",
  "1478761": "bein sports 5",
  "1478763": "bein sports 6",
  "1478765": "bein sports 7",
  "1478767": "bein sports 8",
  "1478769": "bein sports 9",
  "1478775": "bein xtra 1",
  "1478776": "bein xtra 1",
  "1478777": "bein xtra 2",
  "1478778": "bein xtra 3",
  "1478779": "bein xtra 3",
  "1478780": "bein xtra 2",
  "1591555": "bein xtra 1",
  "1591556": "bein xtra 2",
  "1591557": "bein xtra 3",
  "1591580": "bein sports 7",
  "1591581": "bein sports 8",
  "1591582": "bein sports 9",
  "1805020": "bein xtra 4",
  "1805023": "bein xtra 5",
  "1805026": "bein xtra 6",
  "1805029": "bein xtra 7",
  "1805032": "bein xtra 8",
  "1805035": "bein xtra 9",
  "1829632": "on sports max",
  "1829633": "on sports max",
  "1829634": "on sports plus",
};
const ACCT3_EMPTY_IDS = new Map(); // shared, never mutated: "no mapping yet"
const ACCT3_DISCOVERY_TTL_MS = 60 * 60 * 1000; // re-discover hourly
const ACCT3_RETRY_MS = 60 * 1000; // wait 60s after a failed discovery

// Normalize a channel name (panel name or label key) to a match key:
// lowercase, Arabic aliases -> latin, "sport" -> "sports", "al kass" ->
// "alkass", "extra" -> "xtra", quality words ("HD"/"FHD"/"4K"/"SD"/"1080p"
// ...) and filler words dropped, "HD1"/"1HD" folded to the number.
function normChannelName(name) {
  let s = String(name || "").toLowerCase();
  s = s.replace(/بي\s*إن/g, "bein").replace(/بين/g, "bein");
  s = s.replace(/أون|اون/g, "on");
  s = s.replace(/أبو\s*ظبي/g, "ad");
  s = s.replace(/الكأس|الكاس/g, "alkass");
  s = s.replace(/دبي/g, "dubai");
  s = s.replace(/الشارقة|الشارقه/g, "al sharjah");
  s = s.replace(/سبورت/g, "sports");
  s = s.replace(/الرياضية|الرياضيه|الرياضة|الرياضه/g, "sports");
  s = s.replace(/be\s*in/g, "bein");
  s = s.replace(/al\s*kass/g, "alkass");
  s = s.replace(/\bextra\b/g, "xtra");
  s = s.replace(/\bsport\b/g, "sports");
  s = s.replace(/[^a-z0-9]+/g, " ").trim();
  const drop = new Set(["hd", "fhd", "uhd", "4k", "sd", "hevc", "h265", "265", "1080p", "720p", "1080", "720", "tv", "channel", "live"]);
  const toks = [];
  for (const t of s.split(" ")) {
    if (!t) continue;
    const m1 = t.match(/^(?:f?hd|uhd|4k)(\d+)$/);
    if (m1) { toks.push(m1[1]); continue; }
    const m2 = t.match(/^(\d+)(?:hd|fhd)$/);
    if (m2) { toks.push(m2[1]); continue; }
    if (drop.has(t)) continue;
    toks.push(t);
  }
  return toks.join(" ");
}
// Rank a panel stream variant: SD / unmarked first (0), HD (1), 4K (2).
function variantScore(rawName) {
  const toks = String(rawName || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);
  let score = 0;
  for (const t of toks) {
    if (t === "4k" || t === "uhd" || /^(4k|uhd)\d+$/.test(t)) score = Math.max(score, 2);
    else if (t === "hd" || t === "fhd" || t === "1080p" || t === "1080" || /^(f?hd)\d+$/.test(t) || /^\d+(hd|fhd)$/.test(t)) score = Math.max(score, 1);
  }
  return score;
}

// --- Account 3 discovery cache (module-level; env never changes at runtime)
const acct3Cache = { ids: null, expiresAt: 0, nextRetryAt: 0, promise: null };
// Resolve account 3's stream ids from the panel's live list. On success
// fills acct.ids with rochdi-id -> account-3-id and caches it for an hour.
// On any failure leaves acct.ids empty (account 3 skipped) and retries at
// most once a minute. Never logs the URL, host, or credentials.
async function ensureAcct3Ids(acct) {
  const now = Date.now();
  if (acct3Cache.ids && now < acct3Cache.expiresAt) {
    acct.ids = acct3Cache.ids;
    return true;
  }
  if (now < acct3Cache.nextRetryAt) {
    acct.ids = acct3Cache.ids || ACCT3_EMPTY_IDS;
    return false;
  }
  if (acct3Cache.promise) {
    await acct3Cache.promise;
    acct.ids = acct3Cache.ids || ACCT3_EMPTY_IDS;
    return !!acct3Cache.ids;
  }
  acct3Cache.promise = (async () => {
    try {
      const url =
        `http://${acct.host}/player_api.php?action=get_live_streams` +
        `&username=${encodeURIComponent(acct.user)}&password=${encodeURIComponent(acct.pass)}`;
      const r = await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw new Error("discovery http " + r.status);
      const list = await r.json();
      if (!Array.isArray(list)) throw new Error("discovery bad payload");
      const wanted = new Set(Object.values(ACCT3_LABELS).map((k) => normChannelName(k)));
      const best = new Map(); // normalized key -> { id, score }
      for (const s of list) {
        if (!s || s.stream_type !== "live") continue;
        const key = normChannelName(s.name);
        if (!wanted.has(key)) continue;
        const id = Number(s.stream_id);
        if (!Number.isFinite(id)) continue;
        const score = variantScore(s.name);
        const cur = best.get(key);
        if (!cur || score < cur.score || (score === cur.score && id < cur.id)) {
          best.set(key, { id, score });
        }
      }
      const ids = new Map();
      for (const [rochdiId, labelKey] of Object.entries(ACCT3_LABELS)) {
        const hit = best.get(normChannelName(labelKey));
        if (hit) ids.set(rochdiId, String(hit.id));
      }
      acct3Cache.ids = ids;
      acct3Cache.expiresAt = Date.now() + ACCT3_DISCOVERY_TTL_MS;
      console.log(`[koura] account 3 discovery ok: ${ids.size} channels mapped`);
      return true;
    } catch (e) {
      console.warn("[koura] account 3 discovery failed — account 3 disabled until retry");
      acct3Cache.nextRetryAt = Date.now() + ACCT3_RETRY_MS;
      return false;
    } finally {
      acct3Cache.promise = null;
    }
  })();
  const ok = await acct3Cache.promise;
  acct.ids = acct3Cache.ids || ACCT3_EMPTY_IDS;
  return ok;
}
const DEFAULT_BUDGET_GB = 85; // streams: 85% of the Railway $5 credit (~100 GB)
const GIB = 1024 ** 3;
// A live playlist is ~1-2 KB; if less than that remains in the budget the
// budget is effectively exhausted (also makes tiny-budget tests deterministic).
const MIN_PLAYLIST_BYTES = 2048;
const STATE_PATH = path.join(__dirname, "..", "data", "koura-proxy-state.json");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36";

function budgetCapBytes() {
  const gb = Number(process.env.STREAM_BUDGET_GB);
  return (Number.isFinite(gb) && gb > 0 ? gb : DEFAULT_BUDGET_GB) * GIB;
}
function currentMonth() {
  return new Date().toISOString().slice(0, 7); // UTC YYYY-MM
}

// --- Budget state: in-memory + JSON file, resets every month -------------
let state = { month: currentMonth(), bytes: 0 };
function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_PATH, "utf-8"));
    if (raw && raw.month === currentMonth() && Number.isFinite(raw.bytes) && raw.bytes >= 0) {
      state = { month: raw.month, bytes: Math.floor(raw.bytes) };
      return;
    }
  } catch { /* missing/corrupt — start fresh below */ }
  state = { month: currentMonth(), bytes: 0 };
  saveState();
}
function saveState() {
  try {
    fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
    fs.writeFileSync(STATE_PATH, JSON.stringify(state));
  } catch (e) {
    console.error("[koura] failed to save budget state", e);
  }
}
function countBytes(n) {
  if (state.month !== currentMonth()) state = { month: currentMonth(), bytes: 0 };
  state.bytes += n;
  saveState();
}
function budgetExhausted() {
  if (state.month !== currentMonth()) { state = { month: currentMonth(), bytes: 0 }; saveState(); }
  return state.bytes + MIN_PLAYLIST_BYTES > budgetCapBytes();
}
loadState();

// --- Viewer tracking: channelId -> Map(viewerId -> lastSeenMs) -------------
const viewers = new Map();
function activeViewers(channelId, now) {
  let m = viewers.get(channelId);
  if (!m) { m = new Map(); viewers.set(channelId, m); }
  for (const [vid, seen] of m) {
    if (now - seen > VIEWER_TTL_MS) m.delete(vid);
  }
  return m;
}
function viewerId(req) {
  const v = String(req.query.v || "").trim();
  if (v) return "v:" + v;
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return "ip:" + (fwd || req.ip || "unknown");
}

// --- Upstream helpers (same as worker.js) ----------------------------------
function b64urlEncode(str) {
  return Buffer.from(str, "utf8").toString("base64url");
}
function b64urlDecode(str) {
  return Buffer.from(str, "base64url").toString("utf8");
}
function segmentTargetAllowed(target, hosts) {
  try {
    const u = new URL(target);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const panelHosts = hosts.map((h) => h.split(":")[0]);
    const isPanelHost = panelHosts.includes(u.hostname);
    const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname);
    // Account 1 redirects segments to a bare IP under /hlsr/; account 2
    // serves them on-host under /hls/.
    const okPath = u.pathname.startsWith("/live/") || u.pathname.startsWith("/hlsr/") || u.pathname.startsWith("/hls/");
    return (isPanelHost || isIp) && okPath;
  } catch {
    return false;
  }
}
// Account pool. Account 1 is required (missing -> null -> 500 "missing env",
// as before); account 2 is optional — when XTREAM2_* are absent the proxy
// behaves single-account. ids maps the page's rochdi stream id to this
// account's stream id; null = identity (account 1). Never log these values.
function kouraAccounts() {
  const a1 = {
    host: process.env.XTREAM_HOST,
    user: process.env.XTREAM_USER,
    pass: process.env.XTREAM_PASS,
    ids: null,
  };
  if (!a1.host || !a1.user || !a1.pass) return null;
  const accounts = [a1];
  const a2 = {
    host: process.env.XTREAM2_HOST,
    user: process.env.XTREAM2_USER,
    pass: process.env.XTREAM2_PASS,
    ids: ACCT2_IDS,
  };
  if (a2.host && a2.user && a2.pass) {
    accounts.push(a2);
  } else if (a2.host || a2.user || a2.pass) {
    // Partial account-2 config: ignore it, but say so (no values logged).
    console.warn("[koura] XTREAM2_* incomplete — account 2 disabled");
  }
  // Account 3 (new shared panel): ids are discovered at runtime from the
  // panel's live list (see ensureAcct3Ids); until discovery succeeds its
  // map is empty, so the rotation loop skips it.
  const a3 = {
    host: process.env.XTREAM3_HOST,
    user: process.env.XTREAM3_USER,
    pass: process.env.XTREAM3_PASS,
    ids: acct3Cache.ids || ACCT3_EMPTY_IDS,
    discover: true,
  };
  if (a3.host && a3.user && a3.pass) {
    accounts.push(a3);
  } else if (a3.host || a3.user || a3.pass) {
    console.warn("[koura] XTREAM3_* incomplete — account 3 disabled");
  }
  return accounts;
}
// Connection slots: one Map per account index, key "<channelId>:<viewerId>"
// -> lastSeenMs. A viewer holds a slot while it keeps re-requesting the
// playlist; the slot frees VIEWER_TTL_MS after the last playlist request,
// like the viewer window. Env never changes at runtime, so account indices
// are stable.
const accountSlots = [];
function slotsFor(ai) {
  let s = accountSlots[ai];
  if (!s) { s = new Map(); accountSlots[ai] = s; }
  return s;
}
function pruneSlots(slots, now) {
  for (const [k, seen] of slots) {
    if (now - seen > VIEWER_TTL_MS) slots.delete(k);
  }
}
function plain(res, status, body) {
  res.status(status);
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  res.type("text/plain").send(body);
}
function corsHeaders(res) {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
}

// --- Upstream retry ---------------------------------------------------------
// Railway's egress to the panels intermittently drops connections (verified
// live 2026-12-10: the same /live/ request returned 200, then several 502
// "upstream fetch failed" in a row while the panel itself stayed healthy).
// Retry network throws and upstream 502/503/504, up to 3 attempts total
// with ~400ms between attempts. Other statuses are real answers and are
// returned as-is (no retry on 4xx). A retryable response body is drained
// before retrying so the connection is released. The caller keeps its
// connection slot for the whole retry loop, so retries never double-hold
// or leak a slot, and bytes are counted only once, on the response that
// is actually served. URLs are never logged here (they carry credentials).
const UPSTREAM_RETRY_ATTEMPTS = 3;
const UPSTREAM_RETRY_DELAY_MS = 400;
const UPSTREAM_RETRY_STATUSES = new Set([502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchUpstreamWithRetry(url, options) {
  let lastErr = null;
  for (let attempt = 1; attempt <= UPSTREAM_RETRY_ATTEMPTS; attempt++) {
    let res;
    try {
      res = await fetch(url, options);
    } catch (e) {
      lastErr = e;
      if (attempt < UPSTREAM_RETRY_ATTEMPTS) await sleep(UPSTREAM_RETRY_DELAY_MS);
      continue;
    }
    if (res.ok || !UPSTREAM_RETRY_STATUSES.has(res.status)) return res;
    lastErr = new Error("upstream http " + res.status);
    if (attempt < UPSTREAM_RETRY_ATTEMPTS) {
      try { await res.text(); } catch { /* ignore drain errors */ }
      await sleep(UPSTREAM_RETRY_DELAY_MS);
      continue;
    }
    return res;
  }
  throw lastErr;
}

// --- Routes -----------------------------------------------------------------
const router = express.Router();

router.options("/live/:id.m3u8", (req, res) => { corsHeaders(res); res.status(204).end(); });
router.options("/seg/:b64", (req, res) => { corsHeaders(res); res.status(204).end(); });

router.get("/live/:id.m3u8", async (req, res) => {
  try {
    const accounts = kouraAccounts();
    if (!accounts) return plain(res, 500, "missing env");
    const id = req.params.id;
    if (!ALLOWED_IDS.has(id)) return plain(res, 403, "channel not allowed");
    if (budgetExhausted()) return plain(res, 503, "budget exhausted");
    // Account 3 resolves its stream ids by runtime discovery (ids unknown
    // in advance); do it before rotation so the loop can consider it. A
    // failed discovery just leaves its map empty — accounts 1/2 unaffected.
    const a3 = accounts.find((a) => a.discover);
    if (a3) await ensureAcct3Ids(a3);
    // Viewer cap (playlist requests only — segments are not capped).
    const now = Date.now();
    const m = activeViewers(id, now);
    const vid = viewerId(req);
    if (!m.has(vid) && m.size >= VIEWER_CAP) return plain(res, 403, "full");
    m.set(vid, now);

    // Rotation: first account with a mapping for this id and a free
    // connection slot; on fetch failure try the next account. A slot a
    // viewer already holds is reused (playlist refreshes don't take a
    // second slot); a freshly reserved slot is released if the fetch fails.
    let attempted = false;
    let lastStatus = null;
    let lastNetFail = false;
    for (let ai = 0; ai < accounts.length; ai++) {
      const acct = accounts[ai];
      const upstreamId = acct.ids ? acct.ids.get(id) : id;
      if (!upstreamId) continue; // this account has no mapping for the id
      const slotKey = id + ":" + vid;
      const slots = slotsFor(ai);
      pruneSlots(slots, now);
      const held = slots.has(slotKey);
      if (!held && slots.size >= ACCOUNT_MAX_CONN) continue; // account busy
      slots.set(slotKey, now);
      let upstream;
      try {
        upstream = await fetchUpstreamWithRetry(
          `http://${acct.host}/live/${acct.user}/${acct.pass}/${upstreamId}.m3u8`,
          { redirect: "follow", headers: { "User-Agent": UA } }
        );
      } catch {
        if (!held) slots.delete(slotKey);
        attempted = true;
        lastNetFail = true;
        continue;
      }
      if (!upstream.ok) {
        if (!held) slots.delete(slotKey);
        attempted = true;
        lastNetFail = false;
        lastStatus = upstream.status;
        continue;
      }
      const text = await upstream.text();
      const base = new URL(upstream.url);
      const lines = text.split("\n").map((raw) => {
        const line = raw.trim();
        if (!line || line.startsWith("#")) return line;
        const abs = new URL(line, base).toString();
        return `/seg/${b64urlEncode(abs)}`;
      });
      const body = lines.join("\n");
      const bodyBytes = Buffer.byteLength(body, "utf8");
      // Don't serve a response that would push usage over the cap (also makes
      // tiny-budget testing deterministic: first request already exceeds it).
      if (state.bytes + bodyBytes > budgetCapBytes()) {
        if (!held) slots.delete(slotKey);
        return plain(res, 503, "budget exhausted");
      }
      countBytes(bodyBytes);
      res.status(200);
      corsHeaders(res);
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "no-cache, no-store");
      res.send(body);
      return;
    }
    if (attempted) {
      return plain(res, 502, lastNetFail ? "upstream fetch failed" : "upstream error " + lastStatus);
    }
    return plain(res, 403, "full");
  } catch (e) {
    console.error("[koura] playlist error", e);
    if (!res.headersSent) plain(res, 500, "error");
  }
});

router.get("/seg/:b64", async (req, res) => {
  try {
    const accounts = kouraAccounts();
    if (!accounts) return plain(res, 500, "missing env");
    let target;
    try {
      target = b64urlDecode(req.params.b64);
    } catch {
      return plain(res, 400, "bad segment");
    }
    if (!segmentTargetAllowed(target, accounts.map((a) => a.host))) return plain(res, 403, "forbidden");
    let upstream;
    try {
      upstream = await fetchUpstreamWithRetry(target, { redirect: "follow", headers: { "User-Agent": UA } });
    } catch {
      return plain(res, 502, "segment fetch failed");
    }
    if (!upstream.ok) return plain(res, 502, "segment error " + upstream.status);
    const buf = Buffer.from(await upstream.arrayBuffer());
    countBytes(buf.length);
    res.status(200);
    corsHeaders(res);
    res.setHeader("Content-Type", "video/MP2T");
    res.setHeader("Cache-Control", "public, max-age=30");
    res.send(buf);
  } catch (e) {
    console.error("[koura] segment error", e);
    if (!res.headersSent) plain(res, 500, "error");
  }
});

module.exports = router;
