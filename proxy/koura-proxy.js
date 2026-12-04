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
 * (set as Railway Variables — never in this file, never in any response).
 *
 * Limits (Rony 2026-12-04):
 *   - Allowlist: only channel ids in ALLOWED_IDS (96 ids, SD-first).
 *   - Viewer cap: 8 concurrent viewers per channel. The page appends
 *     ?v=<random viewer id> to playlist URLs (falls back to client IP).
 *     A viewer counts as active for 60s after its last playlist request.
 *     A 9th distinct viewer gets 403 "full". Segments are NOT capped.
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
const VIEWER_TTL_MS = 60 * 1000; // viewer stays "active" 60s after last playlist request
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
function segmentTargetAllowed(target, host) {
  try {
    const u = new URL(target);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const panelHost = host.split(":")[0];
    const isPanelHost = u.hostname === panelHost;
    const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname);
    const okPath = u.pathname.startsWith("/live/") || u.pathname.startsWith("/hlsr/");
    return (isPanelHost || isIp) && okPath;
  } catch {
    return false;
  }
}
function kouraEnv() {
  const env = {
    XTREAM_HOST: process.env.XTREAM_HOST,
    XTREAM_USER: process.env.XTREAM_USER,
    XTREAM_PASS: process.env.XTREAM_PASS,
  };
  if (!env.XTREAM_HOST || !env.XTREAM_USER || !env.XTREAM_PASS) return null;
  return env;
}
function plain(res, status, body) {
  res.status(status);
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  res.type("text/plain").send(body);
}
function corsHeaders(res) {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
}

// --- Routes -----------------------------------------------------------------
const router = express.Router();

router.options("/live/:id.m3u8", (req, res) => { corsHeaders(res); res.status(204).end(); });
router.options("/seg/:b64", (req, res) => { corsHeaders(res); res.status(204).end(); });

router.get("/live/:id.m3u8", async (req, res) => {
  try {
    const env = kouraEnv();
    if (!env) return plain(res, 500, "missing env");
    const id = req.params.id;
    if (!ALLOWED_IDS.has(id)) return plain(res, 403, "channel not allowed");
    if (budgetExhausted()) return plain(res, 503, "budget exhausted");
    // Viewer cap (playlist requests only — segments are not capped).
    const now = Date.now();
    const m = activeViewers(id, now);
    const vid = viewerId(req);
    if (!m.has(vid) && m.size >= VIEWER_CAP) return plain(res, 403, "full");
    m.set(vid, now);

    let upstream;
    try {
      upstream = await fetch(
        `http://${env.XTREAM_HOST}/live/${env.XTREAM_USER}/${env.XTREAM_PASS}/${id}.m3u8`,
        { redirect: "follow", headers: { "User-Agent": UA } }
      );
    } catch {
      return plain(res, 502, "upstream fetch failed");
    }
    if (!upstream.ok) return plain(res, 502, "upstream error " + upstream.status);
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
    if (state.bytes + bodyBytes > budgetCapBytes()) return plain(res, 503, "budget exhausted");
    countBytes(bodyBytes);
    res.status(200);
    corsHeaders(res);
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "no-cache, no-store");
    res.send(body);
  } catch (e) {
    console.error("[koura] playlist error", e);
    if (!res.headersSent) plain(res, 500, "error");
  }
});

router.get("/seg/:b64", async (req, res) => {
  try {
    const env = kouraEnv();
    if (!env) return plain(res, 500, "missing env");
    let target;
    try {
      target = b64urlDecode(req.params.b64);
    } catch {
      return plain(res, 400, "bad segment");
    }
    if (!segmentTargetAllowed(target, env.XTREAM_HOST)) return plain(res, 403, "forbidden");
    let upstream;
    try {
      upstream = await fetch(target, { headers: { "User-Agent": UA } });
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
