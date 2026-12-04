// Rotation/failover tests for proxy/koura-proxy.js (Koura Live 2).
// Spins up two fake Xtream upstreams on localhost, runs the real server.js
// with fake credentials (never real ones), and checks:
//   0. static coverage of ACCT2_IDS vs the allowlist (90 mapped / 6 rochdi-only)
//   Phase A (dual account, rotation):
//     1. first viewer -> account 1; 2. second viewer -> account 2 (mapped id)
//     3. third viewer -> 403 "full"; 4. same viewer reuses its slot
//     7. /seg/ serves an account-2 /hls/ segment through the SSRF guard
//     9. non-allowlisted id -> 403; 10. slots free after ~60s
//   Phase B (dual account, failover — fresh server so no slots are held):
//     5. account 1 down -> beIN 2 via account 2 (mapped id)
//     6. both accounts down -> 502
//   Phase C (dual account, rochdi-only id):
//     8. XTRA 4 S2 works on account 1; 8b. account 1 down -> 502 (no failover)
//   Phase D (single account, no XTREAM2_*):
//     12. works via account 1; 13. 2nd viewer -> 403; 14. account 1 down -> 502
//   Phase E: 15. no XTREAM_* at all -> 500 "missing env"
//   11. no credential values in any response or in server stderr
//
// NOTE: slots are per-account (max 1 stream per account, any channel —
// that is what the panel's max_connections=1 enforces), so phases that
// need a free slot restart the server to clear in-memory slot state.
//
// Run: node scripts/test_koura_rotation.mjs
// Exit code 0 = all checks pass.
"use strict";

import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const PORT = 3100;
const BASE = `http://127.0.0.1:${PORT}`;

const FAKE = {
  a1: { port: 18191, user: "testuser1", pass: "testpass1", fail: false, lastPath: "" },
  a2: { port: 18192, user: "testuser2", pass: "testpass2", fail: false, lastPath: "" },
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
      if (cfg.fail) { res.writeHead(500); res.end("fake upstream down"); return; }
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

// Decode the /seg/<b64> links out of a playlist body.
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
async function startServer(extraEnv, withAcct2) {
  const dbPath = `/tmp/koura-rot-test-${Date.now()}.db`;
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
  if (!withAcct2) {
    delete env.XTREAM2_HOST; delete env.XTREAM2_USER; delete env.XTREAM2_PASS;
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

const DUAL_ENV = {
  XTREAM2_HOST: `127.0.0.1:${FAKE.a2.port}`,
  XTREAM2_USER: FAKE.a2.user,
  XTREAM2_PASS: FAKE.a2.pass,
};
const seenBodies = [];

async function main() {
  // ---- 0. static coverage -------------------------------------------------
  const src = fs.readFileSync(path.join(ROOT, "proxy", "koura-proxy.js"), "utf-8");
  const mapM = src.match(/const ACCT2_IDS = new Map\(Object\.entries\(\{([\s\S]*?)\}\)\);/);
  const map = new Function("return {" + mapM[1] + "}")();
  const allowM = src.match(/const ALLOWED_IDS = new Set\(\[([\s\S]*?)\]\);/);
  const allowed = [...allowM[1].matchAll(/"(\d+)"/g)].map((x) => x[1]);
  const unmapped = allowed.filter((x) => !(x in map));
  check("0. ACCT2_IDS covers 90/96 allowlist ids", Object.keys(map).length === 90 && allowed.length === 96,
    `mapped=${Object.keys(map).length} allowed=${allowed.length}`);
  check("0b. unmapped ids are exactly XTRA 4-9 S2",
    JSON.stringify(unmapped.sort()) === JSON.stringify(["1805020", "1805023", "1805026", "1805029", "1805032", "1805035"]),
    "unmapped=" + unmapped.join(","));
  check("0c. beIN 1 S2 maps to otvipserv 436883", map["968452"] === "436883" && map["897751"] === "436883");
  check("0d. XTRA 1 S2->SD 443259, S3->HD 443256", map["968464"] === "443259" && map["897760"] === "443256");

  const s1 = fakeUpstream(FAKE.a1);
  const s2 = fakeUpstream(FAKE.a2);
  await listen(s1, FAKE.a1.port);
  await listen(s2, FAKE.a2.port);

  try {
    // ---- Phase A: rotation --------------------------------------------------
    await startServer(DUAL_ENV, true);
    let r = await get("/live/968452.m3u8?v=A");
    seenBodies.push(r.text);
    let segs = segTargets(r.text);
    check("1. viewer A beIN 1 -> 200 via account 1", r.status === 200 && segs.length === 2 &&
      segs.every((s) => s.host === `127.0.0.1:${FAKE.a1.port}` && s.path.includes("968452")),
      `status=${r.status} segs=${JSON.stringify(segs.map((s) => s.path))}`);
    check("1b. account 1 got its own creds + id", FAKE.a1.lastPath === `/live/${FAKE.a1.user}/${FAKE.a1.pass}/968452.m3u8`,
      FAKE.a1.lastPath);

    r = await get("/live/968452.m3u8?v=B");
    seenBodies.push(r.text);
    segs = segTargets(r.text);
    check("2. viewer B beIN 1 -> 200 via account 2 (mapped id)", r.status === 200 && segs.length === 2 &&
      segs.every((s) => s.host === `127.0.0.1:${FAKE.a2.port}` && s.path.includes("436883")),
      `status=${r.status} segs=${JSON.stringify(segs.map((s) => s.path))}`);
    check("2b. account 2 got its own creds + mapped id", FAKE.a2.lastPath === `/live/${FAKE.a2.user}/${FAKE.a2.pass}/436883.m3u8`,
      FAKE.a2.lastPath);

    r = await get("/live/968452.m3u8?v=C");
    seenBodies.push(r.text);
    check("3. viewer C beIN 1 -> 403 full (both accounts busy)", r.status === 403 && r.text.trim() === "full",
      `status=${r.status} body=${r.text.trim()}`);

    r = await get("/live/968452.m3u8?v=A");
    check("4. viewer A refresh reuses its account-1 slot", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}`), `status=${r.status}`);

    const r2 = await get("/live/968452.m3u8?v=B");
    const segLink = segTargets(r2.text)[0].seg;
    const rs = await get(segLink);
    seenBodies.push(rs.text);
    check("7. /seg/ serves account-2 /hls/ segment", rs.status === 200 && rs.text === "TS-436883-0",
      `status=${rs.status} body=${rs.text}`);

    r = await get("/live/999999.m3u8?v=A");
    check("9. non-allowlisted id -> 403 channel not allowed", r.status === 403 && r.text.trim() === "channel not allowed",
      `status=${r.status}`);

    console.log("... waiting 61s for slots to free ...");
    await sleep(61000);
    r = await get("/live/968452.m3u8?v=I");
    seenBodies.push(r.text);
    check("10. slots freed after 60s: viewer I beIN 1 -> 200 via account 1", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}`), `status=${r.status}`);
    await stopServer();

    // ---- Phase B: failover (fresh server, no slots held) -------------------
    await startServer(DUAL_ENV, true);
    FAKE.a1.fail = true;
    r = await get("/live/968453.m3u8?v=E");
    seenBodies.push(r.text);
    segs = segTargets(r.text);
    check("5. failover: account 1 down -> viewer E beIN 2 via account 2 (436882)", r.status === 200 &&
      segs.every((s) => s.host === `127.0.0.1:${FAKE.a2.port}` && s.path.includes("436882")),
      `status=${r.status} body=${r.text.slice(0, 80)}`);
    FAKE.a1.fail = false;

    FAKE.a1.fail = true; FAKE.a2.fail = true;
    r = await get("/live/968454.m3u8?v=F");
    seenBodies.push(r.text);
    check("6. both accounts down -> 502", r.status === 502, `status=${r.status} body=${r.text.trim()}`);
    FAKE.a1.fail = false; FAKE.a2.fail = false;
    await stopServer();

    // ---- Phase C: rochdi-only id -------------------------------------------
    await startServer(DUAL_ENV, true);
    r = await get("/live/1805020.m3u8?v=G");
    seenBodies.push(r.text);
    check("8. rochdi-only XTRA 4 S2 works on account 1", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}` && s.path.includes("1805020")),
      `status=${r.status}`);
    await stopServer();
    await startServer(DUAL_ENV, true);
    FAKE.a1.fail = true;
    r = await get("/live/1805020.m3u8?v=H");
    check("8b. rochdi-only id + account 1 down -> 502 (no failover)", r.status === 502, `status=${r.status}`);
    FAKE.a1.fail = false;
    await stopServer();

    // ---- Phase D: single account --------------------------------------------
    await startServer({}, false);
    r = await get("/live/968452.m3u8?v=X");
    seenBodies.push(r.text);
    check("12. single-account: viewer X beIN 1 -> 200 via account 1", r.status === 200 &&
      segTargets(r.text).every((s) => s.host === `127.0.0.1:${FAKE.a1.port}`), `status=${r.status}`);
    r = await get("/live/968452.m3u8?v=Y");
    check("13. single-account: viewer Y -> 403 full (1-connection account)", r.status === 403 && r.text.trim() === "full",
      `status=${r.status} body=${r.text.trim()}`);
    await stopServer();
    await startServer({}, false);
    FAKE.a1.fail = true;
    r = await get("/live/968453.m3u8?v=Z");
    check("14. single-account + account 1 down -> 502", r.status === 502, `status=${r.status}`);
    FAKE.a1.fail = false;
    await stopServer();

    // ---- Phase E: missing env ------------------------------------------------
    const dbPath = `/tmp/koura-rot-test-${Date.now()}.db`;
    const env = { ...process.env, DB_PATH: dbPath, PORT: String(PORT), STREAM_BUDGET_GB: "1000" };
    for (const k of ["XTREAM_HOST", "XTREAM_USER", "XTREAM_PASS", "XTREAM2_HOST", "XTREAM2_USER", "XTREAM2_PASS"]) delete env[k];
    serverProc = spawn("node", ["server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    serverProc.stderr.on("data", (d) => { allStderr += d.toString(); });
    const deadline = Date.now() + 20000;
    for (;;) {
      try {
        const rr = await fetch(BASE + "/");
        if (rr.status === 200) break;
      } catch { /* not up yet */ }
      if (Date.now() > deadline) throw new Error("server.js did not start in 20s");
      await sleep(500);
    }
    r = await get("/live/968452.m3u8?v=X");
    seenBodies.push(r.text);
    check("15. no XTREAM_* -> 500 missing env", r.status === 500 && r.text.trim() === "missing env",
      `status=${r.status} body=${r.text.trim()}`);
    await stopServer();

    // ---- 11. no credentials anywhere ---------------------------------------
    const secrets = ["testuser1", "testpass1", "testuser2", "testpass2"];
    const leakedBody = seenBodies.some((b) => secrets.some((s) => b.includes(s)));
    check("11a. no credential values in any response body", !leakedBody);
    const leakedLog = secrets.some((s) => allStderr.includes(s));
    check("11b. no credential values in server stderr", !leakedLog,
      leakedLog ? "LEAKED in stderr" : "");
  } finally {
    await stopServer();
    s1.close();
    s2.close();
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error("TEST HARNESS ERROR", e); process.exit(2); });
