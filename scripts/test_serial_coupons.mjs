// اختبار الكوبونات التسلسلية — روني 2026-11-30 «خليهم 30 من كل فئة»:
// 180 كوبون: GAD-W-200/300/500-0001…0030 (أبيض/جوان) + GAD-P-200/300/500-0001…0030 (بولي PPR).
// القيمة الاسمية الإجمالية 60,000 ج. كل QR يفتح البرنامج: /?coupon=<CODE>.
// الـ seed يعمل عند تشغيل السيرفر (idempotent)؛ POST /api/coupons يقبل كودًا
// تسلسليًا اختياريًا + قسمًا اختياريًا، والسلوك الافتراضي (كود JT عشوائي) كما هو.
// التشغيل (على قاعدة اختبار فقط — لا تستخدم قاعدة البيانات الحية):
//   DB_PATH=/tmp/jadserial/jadtherm.db PORT=3100 node server.js ;
//   BASE_URL=http://localhost:3100 DB_PATH=/tmp/jadserial/jadtherm.db node scripts/test_serial_coupons.mjs
// إعادة التشغيل على نفس القاعدة (للتحقق أن الـ seed لا يكرر):
//   SERIAL_RERUN=1 BASE_URL=http://localhost:3100 DB_PATH=/tmp/jadserial/jadtherm.db node scripts/test_serial_coupons.mjs
import { DatabaseSync } from "node:sqlite";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const DB_PATH = process.env.DB_PATH || "/tmp/jadserial/jadtherm.db";
const RERUN = process.env.SERIAL_RERUN === "1";
const db = new DatabaseSync(DB_PATH);

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`  ✅ ${name}`); }
  else { failed++; console.log(`  ❌ ${name} ${extra}`); }
}
async function req(method, path, token, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...j };
}
async function login(username, password) {
  const r = await req("POST", "/api/auth/login", null, { username, password });
  if (!r.ok) throw new Error(`login failed for ${username}: ${JSON.stringify(r)}`);
  return { token: r.token, user: r.user };
}

const SERIES = [
  { prefix: "W", section: "white", product: "كوبون أبيض/جوان" },
  { prefix: "P", section: "ppr", product: "كوبون بولي PPR" },
];
const TIERS = [200, 300, 500];
function seedCodes() {
  const out = [];
  for (const s of SERIES)
    for (const t of TIERS)
      for (let n = 1; n <= 30; n++)
        out.push({ code: `GAD-${s.prefix}-${t}-${String(n).padStart(4, "0")}`, value: t, section: s.section, product: `${s.product} ${t}` });
  return out;
}
const SEED = seedCodes();

console.log(`== الكوبونات التسلسلية (180 كوبون — GAD-W/GAD-P × 200/300/500 × 0001–0030) ${RERUN ? "[إعادة تشغيل]" : ""} ==`);
console.log(`BASE=${BASE} DB=${DB_PATH}`);

const admin = await login("admin", "admin123");

// --- الـ seed: 180 كوبون بالقيم والأقسام الصحيحة ---
for (const s of SERIES) {
  for (const t of TIERS) {
    const rows = db.prepare("SELECT * FROM coupons WHERE code LIKE ?").all(`GAD-${s.prefix}-${t}-%`);
    const inRange = rows.filter(r => /^GAD-[WP]-[235]00-00(0[1-9]|[12][0-9]|30)$/.test(r.code));
    check(`${s.prefix}-${t}: 30 كوبون تسلسلي`, inRange.length === 30, `got ${inRange.length}`);
    const sample = db.prepare("SELECT * FROM coupons WHERE code=?").get(`GAD-${s.prefix}-${t}-0001`);
    check(`${s.prefix}-${t}-0001: القيمة ${t} والقسم ${s.section}`,
      sample && sample.value === t && sample.section === s.section &&
      sample.product === `${s.product} ${t}` && sample.status === "available" &&
      Number(sample.remaining_value) === t,
      sample && JSON.stringify({ value: sample.value, section: sample.section, product: sample.product, status: sample.status, remaining: sample.remaining_value }));
  }
}
const seedRows = db.prepare("SELECT code, value FROM coupons WHERE code LIKE 'GAD-%'").all();
const seedSet = new Set(SEED.map(c => c.code));
const totalValue = seedRows.filter(r => seedSet.has(r.code)).reduce((a, r) => a + Number(r.value), 0);
check("القيمة الاسمية الإجمالية للـ 180 كوبون = 60,000 ج", Number(totalValue) === 60000 && seedRows.filter(r => seedSet.has(r.code)).length === 180, `got ${totalValue}`);
const bad = db.prepare(`SELECT COUNT(*) c FROM coupons WHERE code LIKE 'GAD-%'
  AND (status != 'available' OR remaining_value != value)`).get().c;
check("كل الكوبونات التسلسلية متاحة والمتبقي = القيمة", bad === 0, `bad=${bad}`);
const distinct = db.prepare("SELECT COUNT(DISTINCT code) c FROM coupons WHERE code LIKE 'GAD-%'").get().c;
check("لا توجد أكواد مكررة", distinct >= 180, `distinct=${distinct}`);

// --- POST /api/coupons: كود مخصص (تُتخطى في وضع إعادة التشغيل) ---
if (!RERUN) {
  const ok1 = await req("POST", "/api/coupons", admin.token,
    { value: 200, product: "كوبون أبيض/جوان 200", code: "GAD-W-200-0031" });
  check("كود مخصص GAD-W-200-0031 مقبول", ok1.ok && ok1.coupon && ok1.coupon.code === "GAD-W-200-0031",
    JSON.stringify(ok1).slice(0, 200));
  check("الكود المخصص أخذ القسم white تلقائيًا", ok1.coupon && ok1.coupon.section === "white",
    ok1.coupon && `section=${ok1.coupon.section}`);
  const byCode = await req("GET", "/api/coupons/by-code/GAD-W-200-0031", admin.token);
  check("الكود المخصص يُجلب بـ by-code", byCode.ok && byCode.coupon && byCode.coupon.code === "GAD-W-200-0031");

  const dup = await req("POST", "/api/coupons", admin.token,
    { value: 200, product: "كوبون أبيض/جوان 200", code: "GAD-W-200-0031" });
  check("الكود المكرر مرفوض (400)", dup.status === 400 && !dup.ok, `status=${dup.status}`);

  const badFmt = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "GAD-X-200-0031" });
  check("صيغة كود خاطئة مرفوضة (GAD-X-…)", badFmt.status === 400 && !badFmt.ok, `status=${badFmt.status}`);
  const badFmt2 = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "JT-ABCD-1234" });
  check("كود JT ككود مخصص مرفوض", badFmt2.status === 400 && !badFmt2.ok, `status=${badFmt2.status}`);
  const badFmt3 = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "GAD-W-200-31" });
  check("رقم تسلسلي غير 4 أرقام مرفوض", badFmt3.status === 400 && !badFmt3.ok, `status=${badFmt3.status}`);

  const tierMismatch = await req("POST", "/api/coupons", admin.token,
    { value: 300, code: "GAD-W-200-0032" });
  check("فئة الكود لا تطابق القيمة مرفوضة", tierMismatch.status === 400 && !tierMismatch.ok, `status=${tierMismatch.status}`);

  const badSection = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "GAD-P-200-0031", section: "blue" });
  check("قسم غير ppr/white مرفوض", badSection.status === 400 && !badSection.ok, `status=${badSection.status}`);
  const sectionMismatch = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "GAD-P-200-0031", section: "white" });
  check("قسم لا يطابق حرف السلسلة مرفوض", sectionMismatch.status === 400 && !sectionMismatch.ok, `status=${sectionMismatch.status}`);

  const def = await req("POST", "/api/coupons", admin.token, { value: 300, product: "كوبون عادي" });
  check("بدون كود: كود JT عشوائي كما قبل",
    def.ok && def.coupon && /^JT-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(def.coupon.code),
    def.coupon && `code=${def.coupon.code}`);
  check("بدون كود: القسم null كما قبل", def.coupon && def.coupon.section == null,
    def.coupon && `section=${def.coupon.section}`);
}

// --- by-code + QR: عينة من كل تركيبة فئة/سلسلة ---
for (const s of SERIES) {
  for (const t of TIERS) {
    const code = `GAD-${s.prefix}-${t}-0015`;
    const r = await req("GET", `/api/coupons/by-code/${code}`, admin.token);
    check(`by-code ${code}`, r.ok && r.coupon && r.coupon.code === code && Number(r.coupon.value) === t && r.coupon.section === s.section,
      JSON.stringify(r).slice(0, 160));
  }
}
const sample = await req("GET", "/api/coupons/by-code/GAD-P-500-0030", admin.token);
const qr = await req("GET", `/api/coupons/${sample.coupon.id}/qr`, admin.token);
check("QR: رابط data:image/png", qr.ok && typeof qr.qr === "string" && qr.qr.startsWith("data:image/png;base64,"),
  qr.ok ? `qr-len=${String(qr.qr).length}` : JSON.stringify(qr).slice(0, 160));
check("QR: الرابط يحتوي الكود", qr.ok && typeof qr.url === "string" && qr.url.includes("?coupon=GAD-P-500-0030"),
  qr.ok ? `url=${qr.url}` : "");

console.log(`\nالنتيجة: ${passed} ناجح / ${failed} فاشل`);
process.exit(failed ? 1 : 0);
