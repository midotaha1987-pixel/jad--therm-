// Account-3 (XTREAM3_*) discovery tests for proxy/koura-proxy.js.
// Spins up three fake Xtream upstreams on localhost, runs the real
// server.js with fake credentials (never real ones), and checks:
//   Phase A (triple account, discovery works):
//     1. viewer A beIN 1 -> 200 via account 1; discovery runs once
//     2. viewer B beIN 1 -> 200 via account 2 (mapped id 436883)
//     3. viewer C beIN 1 -> 200 via account 3, SD id preferred over HD
//     4. viewer D beIN 1 -> 403 "full" (all three 1-connection accounts busy)
//     5. viewer A refresh reuses its account-1 slot
//     6. /seg/ serves an account-3 /hls/ segment
//     7. discovery is cached (player_api called exactly once)
//   Phase A2 (fresh server): Arabic panel name maps (beIN 3 via account 3)
//   Phase B (discovery fails): account 3 skipped, accounts 1/2 unaffected
//   Phase C (no XTREAM3_*): dual-account behavior identical, no discovery
//   Phase D (single account): works via account 1, 2nd viewer -> 403
//   Leak check: no credential values in any response body or server stderr
//
// Run: node scripts/test_koura_acct3.mjs
// Exit code 0 = all checks pass.
"use strict";

import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const PORT = 3100;
const BASE = `http://127.0.0.1:${PORT}`;

const FAKE = {
  a1: { port: 18191, user: "testuser1", pass: "testpass1", fail: false, lastPath: "" },
  a2: { port: 18192, user: "testuser2", pass: "testpass2", fail: false, lastPath: "" },
  a3: { port: 18193, user: "testuser3", pass: "testpass3", failLive: false, failDiscovery: false, lastPath: "", discoveryCalls: 0, discoveryPath: "" },
};

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

function fakeUpstream(cfg) {
  return http.createServer((req, res) => {
    cfg.lastPath = req.url || "";
    const m = (req.url || "").match(/^\/live\/([^/]+)\/([^/]+)\/(\d+)\.m3u8$/);
    if (m) {
      if (cfg.fail || cfg.failLive) { res.writeHead(500); res.end("fake upstream down"); return; }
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
      res.writeHead(200, { "Content-Type": "video/MP2T" });
      res.end("TS-" + seg[1]);
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });
}

// Fake account-3 panel: answers player_api get_live_streams plus /live/ + /hls/.
function fakePanel3(cfg) {
  return http.createServer((req, res) => {
    const u = new URL(req.url || "/", `http://127.0.0.1:${cfg.port}`);
    if (u.pathname === "/player_api.php" && u.searchParams.get("action") === "get_live_streams") {
      cfg.discoveryCalls++;
      cfg.discoveryPath = req.url || "";
      if (cfg.failDiscovery) { res.writeHead(500); res.end("panel down"); return; }
      if (u.searchParams.get("username") !== cfg.user || u.searchParams.get("password") !== cfg.pass) {
        res.writeHead(401); res.end("bad auth"); return;
      }
      const streams = [
        { name: "beIN Sports 1 HD", stream_type: "live", stream_id: 555001 },
        { name: "beIN Sports 1 SD", stream_type: "live", stream_id: 555002 },
        { name: "beIN Sports 2 HD", stream_type: "live", stream_id: 555011 },
        { name: "بي إن سبورت 3 HD", stream_type: "live", stream_id: 555013 },
        { name: "ON Sports", stream_type: "live", stream_id: 555101 },
        { name: "AlKass 1", stream_type: "live", stream_id: 555201 },
        { name: "AD Sports Premium 1 FHD", stream_type: "live", stream_id: 555301 },
        { name: "beIN Sports 10 HD", stream_type: "live", stream_id: 555099 },
        { name: "Some Movie", stream_type: "movie", stream_id: 999 },
      ];
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(streams));
      return;
    }
    // /live/ + /hls/ behave like the other fakes.
    cfg.lastPath = req.url || "";
    const m = (req.url || "").match(/^\/live\/([^/]+)\/([^/]+)\/(\d+)\.m3u8$/);
    if (m) {
      if (cfg.failLive) { res.writeHead(500); res.end("fake upstream down"); return; }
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

function segTargets(body) {
  const out = [];
  for (const line of body.split("\n")) {
    const m = line.trim().match(/^\/seg\/([A-Za-z0-9_-]+)$/);
    if (!m) continue;
    const url = Buffer.from(m[1], "base64url").toString("utf8");
    const u = new URL(url);
    out.push({ url, host: u.host, path: u.pathname, seg: line.trim() });
  }
  return out;
}

let serverProc = null;
let allStderr = "";
async function startServer(extraEnv) {
  const dbPath = `/tmp/koura-acct3-test-${Date.now()}.db`;
  const env = {
    ...process.env,
    DB_PATH: dbPath,
    PORT: String(PORT),
    STREAM_BUDGET_GB: "1000",
    XTREAM_HOST: `127.0.0.1:${FAKE.a1.port}`,
    XTREAM_USER: FAKE.a1.user,
    XTREAM_PASS: FAKE.a1.pass,
    ...(extraEnv || {}),
  };
  // Never inherit XTREAM2_*/XTREAM3_* from the shell unless the phase wants them.
  for (const k of ["XTREAM2_HOST", "XTREAM2_USER", "XTREAM2_PASS", "XTREAM3_HOST", "XTREAM3_USER", "XTREAM3_PASS"]) {
    if (!(extraEnv && k in extraEnv)) delete env[k];
  }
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

const TRIPLE_ENV = {
  XTREAM2_HOST: `127.0.0.1:${FAKE.a2.port}`,
  XTREAM2_USER: FAKE.a2.user,
  XTREAM2_PASS: FAKE.a2.pass,
  XTREAM3_HOST: `127.0.0.1:${FAKE.a3.port}`,
  XTREAM3_USER: FAKE.a3.user,
  XTREAM3_PASS: FAKE.a3.pass,
};
const DUAL_ENV = {
  XTREAM2_HOST: `127.0.0.1:${FAKE.a2.port}`,
  XTREAM2_USER: FAKE.a2.user,
  XTREAM2_PASS: FAKE.a2.pass,
};
const seenBodies = [];

async function main() {
  const s1 = fakeUpstream(FAKE.a1);
  const s2 = fakeUpstream(FAKE.a2);
  const s3 = fakePanel3(FAKE.a3);
  await listen(s1, FAKE.a1.port);
  await listen(s2, FAKE.a2.port);
  await listen(s3, FAKE.a3.port);

  try {
    // ---- Phase A: triple account, discovery works -------------------------
    FAKE.a3.discoveryCalls = 0;
    await startServer(TRIPLE_ENV);
    let r = await get("/live/968452.m3u8?v=A");
    seenBodies.push(r.text);
    let segs = segTargets(r.text);
    check("1. viewer A beIN 1 -> 200 via account 1", r.status === 200 && segs.length === 2 &&
      segs.every((s) => s.host === `127.0.0.1:${FAKE.a1.port}` && s.path.includes("968452")),
      `status=${r.status}`);
    check("1b. discovery ran once on first request", FAKE.a3.discoveryCalls === 1,
      `calls=${FAKE.a3.discoveryCalls}`);
    check("1c. discovery used get_live_streams with account-3 creds",
      FAKE.a3.discoveryPath.includes("action=get_live_streams") &&
      FAKE.a3.discoveryPath.includes("username=testuser3") &&
      FAKE.a3.discoveryPath.includes("password=testpass3"),
      FAKE.a3.discoveryPath);

    r = await get("/live/968452.m3u8?v=B");
    seenBodies.push(r.text);
    segs = segTargets(r.text);
    check("2. viewer B beIN 1 -> 200 via account 2 (mapped 436883)", r.status === 200 && segs.length === 2 &&
      segs.every((s) => s.host === `127.0.0.1:${FAKE.a2.port}` && s.path.includes("436883")),
      `status=${r.status}`);

    r = await get("/live/968452.m3u8?v=C");
    seenBodies.push(r.text);
    segs = segTargets(r.text);
    check("3. viewer C beIN 1 -> 200 via account 3, SD id 555002 preferred over HD 555001",
      r.status === 200 && segs.length === 2 &&
      segs.every((s) => s.host === `127.0.0.1:${FAKE.a3.port}` && s.path.includes("555002")),
      `status=${r.status} segs=${JSON.stringify(segs.map((s) => s.path))}`);
    check("3b. account 3 got its own creds + discovered id",
      FAKE.a3.lastPath === `/live/${FAKE.a3.user}/${FAKE.a3.pass}/555002.m3u8`, FAKE.a3.lastPath);

    r = await get("/live/968452.m3u8?v=D");
    seenBodies.push(r.text);
    check("4. viewer D beIN 1 -> 403 full (all three accounts busy)", r.status === 403 && r.text.trim() === "full",
      `status=${r.status} body=${r.text.trim()}`);

    r = await get("/live/968452.m3u8?v=A");
    check("5. viewer A refresh reuses its account-1 slot", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}`), `status=${r.status}`);

    const r2 = await get("/live/968452.m3u8?v=C");
    const segLink = segTargets(r2.text)[0].seg;
    const rs = await get(segLink);
    seenBodies.push(rs.text);
    check("6. /seg/ serves account-3 /hls/ segment", rs.status === 200 && rs.text === "TS-555002-0",
      `status=${rs.status} body=${rs.text}`);

    check("7. discovery cached: still exactly 1 player_api call", FAKE.a3.discoveryCalls === 1,
      `calls=${FAKE.a3.discoveryCalls}`);
    await stopServer();

    // ---- Phase A2: Arabic panel name maps ----------------------------------
    FAKE.a3.discoveryCalls = 0;
    await startServer(TRIPLE_ENV);
    r = await get("/live/968454.m3u8?v=A");
    seenBodies.push(r.text);
    check("A2-1. viewer A beIN 3 -> 200 via account 1", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}`), `status=${r.status}`);
    r = await get("/live/968454.m3u8?v=B");
    seenBodies.push(r.text);
    check("A2-2. viewer B beIN 3 -> 200 via account 2 (436881)", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a2.port}` && s.path.includes("436881")),
      `status=${r.status}`);
    r = await get("/live/968454.m3u8?v=C");
    seenBodies.push(r.text);
    segs = segTargets(r.text);
    check("A2-3. viewer C beIN 3 -> 200 via account 3, Arabic panel name mapped to 555013",
      r.status === 200 && segs.every((s) => s.host === `127.0.0.1:${FAKE.a3.port}` && s.path.includes("555013")),
      `status=${r.status} segs=${JSON.stringify(segs.map((s) => s.path))}`);
    await stopServer();

    // ---- Phase B: discovery fails -> account 3 skipped ----------------------
    FAKE.a3.failDiscovery = true;
    FAKE.a3.discoveryCalls = 0;
    await startServer(TRIPLE_ENV);
    r = await get("/live/968452.m3u8?v=A");
    seenBodies.push(r.text);
    check("B-1. discovery down: viewer A beIN 1 -> 200 via account 1", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}`), `status=${r.status}`);
    r = await get("/live/968452.m3u8?v=B");
    seenBodies.push(r.text);
    check("B-2. discovery down: viewer B beIN 1 -> 200 via account 2", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a2.port}`), `status=${r.status}`);
    r = await get("/live/968452.m3u8?v=C");
    seenBodies.push(r.text);
    check("B-3. discovery down: viewer C beIN 1 -> 403 full (account 3 skipped, not 500)",
      r.status === 403 && r.text.trim() === "full", `status=${r.status} body=${r.text.trim()}`);
    FAKE.a3.failDiscovery = false;
    await stopServer();

    // ---- Phase C: no XTREAM3_* -> dual behavior, no discovery ---------------
    FAKE.a3.discoveryCalls = 0;
    await startServer(DUAL_ENV);
    r = await get("/live/968452.m3u8?v=A");
    seenBodies.push(r.text);
    check("C-1. no account 3: viewer A -> 200 via account 1", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}`), `status=${r.status}`);
    r = await get("/live/968452.m3u8?v=B");
    seenBodies.push(r.text);
    check("C-2. no account 3: viewer B -> 200 via account 2", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a2.port}`), `status=${r.status}`);
    r = await get("/live/968452.m3u8?v=C");
    check("C-3. no account 3: viewer C -> 403 full", r.status === 403 && r.text.trim() === "full",
      `status=${r.status}`);
    check("C-4. no discovery call without XTREAM3_*", FAKE.a3.discoveryCalls === 0,
      `calls=${FAKE.a3.discoveryCalls}`);
    await stopServer();

    // ---- Phase D: single account --------------------------------------------
    await startServer({});
    r = await get("/live/968452.m3u8?v=X");
    seenBodies.push(r.text);
    check("D-1. single-account: viewer X beIN 1 -> 200 via account 1", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}`), `status=${r.status}`);
    r = await get("/live/968452.m3u8?v=Y");
    check("D-2. single-account: viewer Y -> 403 full", r.status === 403 && r.text.trim() === "full",
      `status=${r.status} body=${r.text.trim()}`);
    await stopServer();

    // ---- Leak check ----------------------------------------------------------
    const secrets = ["testuser1", "testpass1", "testuser2", "testpass2", "testuser3", "testpass3"];
    const leakedBody = seenBodies.some((b) => secrets.some((s) => b.includes(s)));
    check("L-1. no credential values in any response body", !leakedBody);
    const leakedLog = secrets.some((s) => allStderr.includes(s));
    check("L-2. no credential values in server stderr", !leakedLog,
      leakedLog ? "LEAKED in stderr" : "");
    check("L-3. discovery failure was logged (no values)", allStderr.includes("account 3 discovery failed"));
  } finally {
    await stopServer();
    s1.close();
    s2.close();
    s3.close();
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error("TEST HARNESS ERROR", e); process.exit(2); });
