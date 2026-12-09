// سباكك — client smoke test: renders the HOME view in a real headless
// browser exactly as Rony's phone does, and asserts it does not crash.
//
// Regression for 2026-12-09 12:20 EET: the home view showed the error card
// «حصلت مشكلة / featStart is not a function» because vHome() declared a
// LOCAL `const featStart` (the first group's slides) that shadowed the
// GLOBAL `function featStart()` (starts the carousel timers) — the call
// `featStart()` at the end of vHome() then threw TypeError and the
// show() error boundary replaced the whole home content. The API suite
// never caught it: it checks endpoints + static file text, never a render.
//
// Run (scratch server must already be up — same boot as test_sabbak.mjs):
//   DB_PATH=/tmp/sabbak-test6/jadtherm.db PORT=3100 SABBAK_ADMIN_PASSWORD=<pw> node server.js &
//   BASE_URL=http://localhost:3100 node scripts/test_sabbak_client.mjs
// Also works against LIVE (Railway or the neutral link) for verification:
//   BASE_URL=https://sabbak.midotaha1987.workers.dev node scripts/test_sabbak_client.mjs
// Needs headless Chromium: CHROME_BIN env, or the Playwright browser cache
// (~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome), or a chromium
// binary on PATH. Exits 1 on any failed check.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const execFileAsync = promisify(execFile);
const BASE = (process.env.BASE_URL || "http://localhost:3100").replace(/\/$/, "");

function findChrome() {
  const candidates = [];
  if (process.env.CHROME_BIN) candidates.push(process.env.CHROME_BIN);
  const cache = path.join(os.homedir(), ".cache", "ms-playwright");
  try {
    for (const d of fs.readdirSync(cache)) {
      if (d.startsWith("chromium-")) candidates.push(path.join(cache, d, "chrome-linux64", "chrome"));
    }
  } catch {}
  for (const name of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) candidates.push(name);
  for (const c of candidates) {
    try {
      if (c.includes("/") && fs.existsSync(c)) return c;
      if (!c.includes("/")) return c; // on PATH — let exec fail loudly if missing
    } catch {}
  }
  return null;
}

let passed = 0, failed = 0;
const fails = [];
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`  ✅ ${name}`); }
  else { failed++; fails.push(name); console.log(`  ❌ ${name} ${extra}`); }
}

console.log("== سباكك — client smoke test (home render) ==");
console.log(`BASE=${BASE}`);
const chrome = findChrome();
if (!chrome) { console.error("no headless Chromium found (set CHROME_BIN)"); process.exit(2); }
console.log(`chrome=${chrome}`);

const url = `${BASE}/sabbak.html`;
let dom = "";
try {
  const { stdout } = await execFileAsync(chrome, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
    "--dump-dom", "--virtual-time-budget=20000", "--window-size=390,844", url,
  ], { timeout: 90000, maxBuffer: 64 * 1024 * 1024 });
  dom = stdout;
} catch (e) {
  console.error(`chromium run failed: ${e.message}`);
  process.exit(2);
}
check("home DOM rendered (non-empty)", dom.length > 1000, `len=${dom.length}`);
check("no «حصلت مشكلة» error card", !dom.includes("حصلت مشكلة"));
check("no «is not a function» anywhere in the DOM", !dom.includes("is not a function"));
check("featured carousel box present (#featBox)", dom.includes('id="featBox"'));
const slides = (dom.match(/class="feat-slide(?:\s|")/g) || []).length;
check("carousel renders group A = 6 slides", slides === 6, `slide buttons=${slides}`);
// Count dot BUTTONS only — the container `class="feat-dots"` also contains
// the substring "feat-dot", so match the class attribute precisely.
const dots = (dom.match(/class="feat-dot(?:\s|")/g) || []).length;
check("carousel renders 6 dots", dots === 6, `dot buttons=${dots}`);
check("hero headline present", dom.includes("سباك معتمد، خامات معتمدة"));
check("request card present (home content below carousel)", dom.includes("انشر طلب شغل"));
check("bottom nav present («حسابي»)", dom.includes("حسابي"));
check("bottom nav has filters tab (data-nav=filters)", dom.includes('data-nav="filters"'));
check("admin login has show/hide eye (#pwEye)", dom.includes('id="pwEye"'));
check("admin login has reset link (#pwForgot)", dom.includes('id="pwForgot"'));
check("reset form fields + eyes present (#rsPhone/#rsPw/#rsPw2/#rsEye/#rsEye2)",
  dom.includes('id="rsPhone"') && dom.includes('id="rsPw"') && dom.includes('id="rsPw2"')
    && dom.includes('id="rsEye"') && dom.includes('id="rsEye2"'));

// ---- Filters tab (?view=filters): Rony 2026-12-09 15:24 ----
// The tab renders on its own: install + maintenance services, Alaa
// inside, direct-order button, price after inspection, no error card.
console.log("\n== filters tab render (?view=filters) ==");
const furl = `${BASE}/sabbak.html?view=filters`;
let fdom = "";
try {
  const { stdout } = await execFileAsync(chrome, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
    "--dump-dom", "--virtual-time-budget=20000", "--window-size=390,844", furl,
  ], { timeout: 90000, maxBuffer: 64 * 1024 * 1024 });
  fdom = stdout;
} catch (e) {
  console.error(`chromium filters run failed: ${e.message}`);
  process.exit(2);
}
check("filters DOM rendered (non-empty)", fdom.length > 1000, `len=${fdom.length}`);
check("filters view: no «حصلت مشكلة» error card", !fdom.includes("حصلت مشكلة"));
check("filters title «فلاتر المياه» present", fdom.includes("فلاتر المياه"));
check("filters services present (تركيب فلتر جديد + صيانة فلتر)",
  fdom.includes("تركيب فلتر جديد") && fdom.includes("صيانة فلتر"));
check("Alaa Salama inside the filters tab", fdom.includes("علاء سلامة"));
check("direct-order button «اطلب فني الفلاتر ده» present", fdom.includes("اطلب فني الفلاتر ده"));
check("filters form present (انشر طلب الفلتر)", fdom.includes("اطلب فني فلاتر"));
check("filters: price after inspection, no warranty promise",
  fdom.includes("السعر بعد المعاينة") && !fdom.includes("ضمان 50 سنة على الفلاتر"));
check("filters DOM: no «جاد» anywhere", !fdom.includes("جاد"));

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
if (fails.length) console.log("FAILED:", fails.join(" | "));
process.exit(failed ? 1 : 0);
