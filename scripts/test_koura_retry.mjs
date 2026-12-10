// Retry tests for proxy/koura-proxy.js (Koura Live 2).
// Railway's egress to the panels intermittently drops connections (verified
// live 2026-12-10: same /live/ request 200, then several 502 "upstream
// fetch failed" in a row while the panel stayed healthy). The proxy must
// retry upstream fetches (playlist + segment) up to 3 attempts total with
// ~400ms between attempts, retrying network throws and upstream 502/503/504
// only — never 4xx (a 403/404 is a real answer).
//
// Spins up one fake Xtream upstream on localhost, runs the real server.js
// with fake credentials (never real ones), single account (so a 200 can only
// come from a retry, not from failover to a second account):
//   1. playlist drops the connection twice, then succeeds -> 200, 3 hits
//   2. playlist answers 502 twice, then succeeds -> 200, 3 hits
//   3. playlist drops all 3 attempts -> 502 "upstream fetch failed", 3 hits
//   4. playlist answers 404 once -> 502 "upstream error 404", exactly 1 hit
//   5. /seg/ drops the connection once, then succeeds -> 200, 2 hits
//   6. /seg/ answers 403 once -> 502 "segment error 403", exactly 1 hit
//   7. no credential values in any response or in server stderr
//
// NOTE: all playlist checks use the same channel + viewer (?v=R) so they
// reuse one connection slot (ACCOUNT_MAX_CONN=1 per account); a fresh
// viewer/channel would see 403 "full" while that slot is held, which is
// the pre-existing slot behaviour, not a retry issue.
//
// Run: node scripts/test_koura_retry.mjs
// Exit code 0 = all checks pass.
"use strict";

import http from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const PORT = 3100;
const BASE = `http://127.0.0.1:${PORT}`;

const MOCK = {
  port: 18194,
  user: "testuserR",
  pass: "testpassR",
  playlistFailMode: "none", // "drop" | "502" | "404"
  playlistFailCount: 0,
  playlistHits: 0,
  segFailMode: "none", // "drop" | "403"
  segFailCount: 0,
  segHits: 0,
};

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

function fakeUpstream() {
  return http.createServer((req, res) => {
    const m = (req.url || "").match(/^\/live\/([^/]+)\/([^/]+)\/(\d+)\.m3u8$/);
    if (m) {
      MOCK.playlistHits++;
      if (MOCK.playlistFailCount > 0) {
        MOCK.playlistFailCount--;
        if (MOCK.playlistFailMode === "drop") { req.socket.destroy(); return; }
        if (MOCK.playlistFailMode === "502") { res.writeHead(502); res.end("bad gateway"); return; }
        if (MOCK.playlistFailMode === "404") { res.writeHead(404); res.end("not found"); return; }
      }
      const id = m[3];
      res.writeHead(200, { "Content-Type": "application/vnd.apple.mpegurl" });
      res.end(
        "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:5\n" +
        `#EXTINF:5.0,\n/hls/${id}-0.ts\n#EXTINF:5.0,\n/hls/${id}-1.ts\n`
      );
      return;
    }
    const seg = (req.url || "").match(/^\/hls\/([\w-]+)\.ts$/);
    if (seg) {
      MOCK.segHits++;
      if (MOCK.segFailCount > 0) {
        MOCK.segFailCount--;
        if (MOCK.segFailMode === "drop") { req.socket.destroy(); return; }
        if (MOCK.segFailMode === "403") { res.writeHead(403); res.end("forbidden"); return; }
      }
      res.writeHead(200, { "Content-Type": "video/MP2T" });
      res.end("TS-" + seg[1]);
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });
}

function listen(server, port) {
  return new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(p) {
  const r = await fetch(BASE + p);
  return { status: r.status, text: await r.text() };
}

function segLinkFor(segPath) {
  return "/seg/" + Buffer.from(`http://127.0.0.1:${MOCK.port}${segPath}`, "utf8").toString("base64url");
}

let serverProc = null;
let allStderr = "";
const seenBodies = [];
async function startServer() {
  const dbPath = `/tmp/koura-retry-test-${Date.now()}.db`;
  const env = {
    ...process.env,
    DB_PATH: dbPath,
    PORT: String(PORT),
    STREAM_BUDGET_GB: "1000",
    XTREAM_HOST: `127.0.0.1:${MOCK.port}`,
    XTREAM_USER: MOCK.user,
    XTREAM_PASS: MOCK.pass,
  };
  for (const k of ["XTREAM2_HOST", "XTREAM2_USER", "XTREAM2_PASS", "XTREAM3_HOST", "XTREAM3_USER", "XTREAM3_PASS"]) delete env[k];
  serverProc = spawn("node", ["server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  serverProc.stderr.on("data", (d) => { allStderr += d.toString(); });
  serverProc.stdout.on("data", () => {});
  const deadline = Date.now() + 20000;
  for (;;) {
    try {
      const r = await fetch(BASE + "/");
      if (r.status === 200) return;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error("server.js did not start in 20s");
    await sleep(500);
  }
}
async function stopServer() {
  if (!serverProc) return;
  serverProc.kill("SIGKILL");
  await sleep(800);
  serverProc = null;
}

async function main() {
  const s1 = fakeUpstream();
  await listen(s1, MOCK.port);
  try {
    await startServer();

    // 1. playlist: connection dropped twice, then succeeds.
    MOCK.playlistFailMode = "drop"; MOCK.playlistFailCount = 2;
    let before = MOCK.playlistHits;
    let r = await get("/live/968452.m3u8?v=R");
    seenBodies.push(r.text);
    check("1. playlist drop x2 then ok -> 200, 3 upstream hits",
      r.status === 200 && r.text.includes("/seg/") && MOCK.playlistHits - before === 3,
      `status=${r.status} hits=${MOCK.playlistHits - before}`);

    // 2. playlist: upstream 502 twice, then succeeds.
    MOCK.playlistFailMode = "502"; MOCK.playlistFailCount = 2;
    before = MOCK.playlistHits;
    r = await get("/live/968452.m3u8?v=R");
    seenBodies.push(r.text);
    check("2. playlist 502 x2 then ok -> 200, 3 upstream hits",
      r.status === 200 && r.text.includes("/seg/") && MOCK.playlistHits - before === 3,
      `status=${r.status} hits=${MOCK.playlistHits - before}`);

    // 3. playlist: connection dropped on all 3 attempts -> 502, 3 hits.
    MOCK.playlistFailMode = "drop"; MOCK.playlistFailCount = 3;
    before = MOCK.playlistHits;
    r = await get("/live/968452.m3u8?v=R");
    seenBodies.push(r.text);
    check("3. playlist drop x3 -> 502 upstream fetch failed, 3 upstream hits",
      r.status === 502 && r.text.trim() === "upstream fetch failed" && MOCK.playlistHits - before === 3,
      `status=${r.status} body=${r.text.trim()} hits=${MOCK.playlistHits - before}`);

    // 4. playlist: upstream 404 is a real answer — no retry.
    MOCK.playlistFailMode = "404"; MOCK.playlistFailCount = 1;
    before = MOCK.playlistHits;
    r = await get("/live/968452.m3u8?v=R");
    seenBodies.push(r.text);
    check("4. playlist 404 -> 502 upstream error 404, exactly 1 upstream hit",
      r.status === 502 && r.text.trim() === "upstream error 404" && MOCK.playlistHits - before === 1,
      `status=${r.status} body=${r.text.trim()} hits=${MOCK.playlistHits - before}`);

    // 5. /seg/: connection dropped once, then succeeds.
    MOCK.segFailMode = "drop"; MOCK.segFailCount = 1;
    let segBefore = MOCK.segHits;
    r = await get(segLinkFor("/hls/968452-0.ts"));
    seenBodies.push(r.text);
    check("5. /seg/ drop x1 then ok -> 200 TS body, 2 upstream hits",
      r.status === 200 && r.text === "TS-968452-0" && MOCK.segHits - segBefore === 2,
      `status=${r.status} body=${r.text} hits=${MOCK.segHits - segBefore}`);

    // 6. /seg/: upstream 403 is a real answer — no retry.
    MOCK.segFailMode = "403"; MOCK.segFailCount = 1;
    segBefore = MOCK.segHits;
    r = await get(segLinkFor("/hls/968452-0.ts"));
    seenBodies.push(r.text);
    check("6. /seg/ 403 -> 502 segment error 403, exactly 1 upstream hit",
      r.status === 502 && r.text.trim() === "segment error 403" && MOCK.segHits - segBefore === 1,
      `status=${r.status} body=${r.text.trim()} hits=${MOCK.segHits - segBefore}`);

    // 7. no credentials anywhere.
    const secrets = [MOCK.user, MOCK.pass];
    const leakedBody = seenBodies.some((b) => secrets.some((s) => b.includes(s)));
    check("7a. no credential values in any response body", !leakedBody);
    const leakedLog = secrets.some((s) => allStderr.includes(s));
    check("7b. no credential values in server stderr", !leakedLog,
      leakedLog ? "LEAKED in stderr" : "");
  } finally {
    await stopServer();
    s1.close();
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error("TEST HARNESS ERROR", e); process.exit(2); });
