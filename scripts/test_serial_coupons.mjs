// اختبار الكوبونات التسلسلية — روني 2026-12-02 «خليهم 50 من كل فئة»:
// 300 كوبون: GAD-W-200/300/500-0001…0050 (أبيض/جوان) + GAD-P-200/300/500-0001…0050 (بولي PPR).
// القيمة الاسمية الإجمالية 100,000 ج. كل QR يفتح البرنامج: /?coupon=<CODE>.
// الـ seed يعمل عند تشغيل السيرفر (idempotent)؛ POST /api/coupons يقبل كودًا
// تسلسليًا اختياريًا + قسمًا اختياريًا، والسلوك الافتراضي (كود JT عشوائي) كما هو.
// إغلاق/فتح: POST /api/coupons/:id/toggle (أدمن فقط، available ←→ disabled)،
// POST /api/coupons/serial-toggle (جماعي حسب السلسلة/الفئة)؛ الكوبون المغلق
// لا يُصرف ولا يُرسل؛ المستبدل والجزئي لا يُغلق.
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
const PER_TIER = 50;
function seedCodes() {
  const out = [];
  for (const s of SERIES)
    for (const t of TIERS)
      for (let n = 1; n <= PER_TIER; n++)
        out.push({ code: `GAD-${s.prefix}-${t}-${String(n).padStart(4, "0")}`, value: t, section: s.section, product: `${s.product} ${t}` });
  return out;
}
const SEED = seedCodes();

console.log(`== الكوبونات التسلسلية (300 كوبون — GAD-W/GAD-P × 200/300/500 × 0001–0050) ${RERUN ? "[إعادة تشغيل]" : ""} ==`);
console.log(`BASE=${BASE} DB=${DB_PATH}`);

const admin = await login("admin", "admin123");

// --- الـ seed: 300 كوبون بالقيم والأقسام الصحيحة ---
for (const s of SERIES) {
  for (const t of TIERS) {
    const rows = db.prepare("SELECT * FROM coupons WHERE code LIKE ?").all(`GAD-${s.prefix}-${t}-%`);
    const inRange = rows.filter(r => /^GAD-[WP]-[235]00-00(0[1-9]|[1-4][0-9]|50)$/.test(r.code));
    check(`${s.prefix}-${t}: 50 كوبون تسلسلي`, inRange.length === 50, `got ${inRange.length}`);
    const sample = db.prepare("SELECT * FROM coupons WHERE code=?").get(`GAD-${s.prefix}-${t}-0001`);
    check(`${s.prefix}-${t}-0001: القيمة ${t} والقسم ${s.section}`,
      sample && sample.value === t && sample.section === s.section &&
      sample.product === `${s.product} ${t}` && sample.status === "available" &&
      Number(sample.remaining_value) === t,
      sample && JSON.stringify({ value: sample.value, section: sample.section, product: sample.product, status: sample.status, remaining: sample.remaining_value }));
    const last = db.prepare("SELECT * FROM coupons WHERE code=?").get(`GAD-${s.prefix}-${t}-0050`);
    check(`${s.prefix}-${t}-0050: موجود وقيمته ${t}`,
      last && last.value === t && last.section === s.section && last.status === "available",
      last && JSON.stringify({ value: last.value, section: last.section, status: last.status }));
  }
}
const seedRows = db.prepare("SELECT code, value FROM coupons WHERE code LIKE 'GAD-%'").all();
const seedSet = new Set(SEED.map(c => c.code));
const totalValue = seedRows.filter(r => seedSet.has(r.code)).reduce((a, r) => a + Number(r.value), 0);
check("القيمة الاسمية الإجمالية للـ 300 كوبون = 100,000 ج", Number(totalValue) === 100000 && seedRows.filter(r => seedSet.has(r.code)).length === 300, `got ${totalValue}`);
if (!RERUN) {
  const bad = db.prepare(`SELECT COUNT(*) c FROM coupons WHERE code LIKE 'GAD-%'
    AND (status != 'available' OR remaining_value != value)`).get().c;
  check("كل الكوبونات التسلسلية متاحة والمتبقي = القيمة", bad === 0, `bad=${bad}`);
} else {
  // حالة نهاية تشغيل 1: T2 مستبدل بالكامل، T3 جزئي، سلسلة P-500 كلها متاحة بعد إعادة الفتح
  const t2 = db.prepare("SELECT status FROM coupons WHERE code=?").get("GAD-W-300-0043");
  check("إعادة التشغيل: الكوبون المُصرف في تشغيل 1 ما زال مستبدلًا", t2 && t2.status === "redeemed",
    t2 && `status=${t2.status}`);
  const t3 = db.prepare("SELECT status FROM coupons WHERE code=?").get("GAD-W-300-0044");
  check("إعادة التشغيل: الكوبون المصروف جزئيًا ما زال جزئيًا", t3 && t3.status === "partial",
    t3 && `status=${t3.status}`);
  const p500dis = db.prepare("SELECT COUNT(*) c FROM coupons WHERE code LIKE 'GAD-P-500-%' AND status='disabled'").get().c;
  check("إعادة التشغيل: سلسلة P-500 كلها متاحة بعد إعادة الفتح", p500dis === 0, `disabled=${p500dis}`);
}
const distinct = db.prepare("SELECT COUNT(DISTINCT code) c FROM coupons WHERE code LIKE 'GAD-%'").get().c;
check("لا توجد أكواد مكررة", distinct >= 300, `distinct=${distinct}`);

// --- POST /api/coupons: كود مخصص (تُتخطى في وضع إعادة التشغيل) ---
if (!RERUN) {
  const ok1 = await req("POST", "/api/coupons", admin.token,
    { value: 200, product: "كوبون أبيض/جوان 200", code: "GAD-W-200-0051" });
  check("كود مخصص GAD-W-200-0051 مقبول", ok1.ok && ok1.coupon && ok1.coupon.code === "GAD-W-200-0051",
    JSON.stringify(ok1).slice(0, 200));
  check("الكود المخصص أخذ القسم white تلقائيًا", ok1.coupon && ok1.coupon.section === "white",
    ok1.coupon && `section=${ok1.coupon.section}`);
  const byCode = await req("GET", "/api/coupons/by-code/GAD-W-200-0051", admin.token);
  check("الكود المخصص يُجلب بـ by-code", byCode.ok && byCode.coupon && byCode.coupon.code === "GAD-W-200-0051");

  const dup = await req("POST", "/api/coupons", admin.token,
    { value: 200, product: "كوبون أبيض/جوان 200", code: "GAD-W-200-0051" });
  check("الكود المكرر مرفوض (400)", dup.status === 400 && !dup.ok, `status=${dup.status}`);

  const badFmt = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "GAD-X-200-0051" });
  check("صيغة كود خاطئة مرفوضة (GAD-X-…)", badFmt.status === 400 && !badFmt.ok, `status=${badFmt.status}`);
  const badFmt2 = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "JT-ABCD-1234" });
  check("كود JT ككود مخصص مرفوض", badFmt2.status === 400 && !badFmt2.ok, `status=${badFmt2.status}`);
  const badFmt3 = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "GAD-W-200-51" });
  check("رقم تسلسلي غير 4 أرقام مرفوض", badFmt3.status === 400 && !badFmt3.ok, `status=${badFmt3.status}`);

  const tierMismatch = await req("POST", "/api/coupons", admin.token,
    { value: 300, code: "GAD-W-200-0052" });
  check("فئة الكود لا تطابق القيمة مرفوضة", tierMismatch.status === 400 && !tierMismatch.ok, `status=${tierMismatch.status}`);

  const badSection = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "GAD-P-200-0051", section: "blue" });
  check("قسم غير ppr/white مرفوض", badSection.status === 400 && !badSection.ok, `status=${badSection.status}`);
  const sectionMismatch = await req("POST", "/api/coupons", admin.token,
    { value: 200, code: "GAD-P-200-0051", section: "white" });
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
const sample = await req("GET", "/api/coupons/by-code/GAD-P-500-0050", admin.token);
const qr = await req("GET", `/api/coupons/${sample.coupon.id}/qr`, admin.token);
check("QR: رابط data:image/png", qr.ok && typeof qr.qr === "string" && qr.qr.startsWith("data:image/png;base64,"),
  qr.ok ? `qr-len=${String(qr.qr).length}` : JSON.stringify(qr).slice(0, 160));
check("QR: الرابط يحتوي الكود", qr.ok && typeof qr.url === "string" && qr.url.includes("?coupon=GAD-P-500-0050"),
  qr.ok ? `url=${qr.url}` : "");

// --- إغلاق/فتح الكوبونات (تُتخطى في وضع إعادة التشغيل) ---
if (!RERUN) {
  const merchant = await login("elsaeed_merchant", "123456");
  const byCodeId = async (code) => (await req("GET", `/api/coupons/by-code/${code}`, admin.token)).coupon.id;

  // 1) إغلاق/فتح كوبون واحد
  const t1 = "GAD-W-300-0042";
  const t1id = await byCodeId(t1);
  const dis1 = await req("POST", `/api/coupons/${t1id}/toggle`, admin.token, {});
  check("إغلاق كوبون واحد → disabled", dis1.ok && dis1.coupon && dis1.coupon.status === "disabled",
    JSON.stringify(dis1).slice(0, 160));
  const byCodeDis = await req("GET", `/api/coupons/by-code/${t1}`, admin.token);
  check("by-code يظهر الكوبون مغلقًا", byCodeDis.ok && byCodeDis.coupon.status === "disabled",
    JSON.stringify(byCodeDis).slice(0, 160));
  const redDis = await req("POST", `/api/coupons/${t1id}/redeem`, admin.token, {});
  check("صرف كوبون مغلق مرفوض (400 — الكوبون مغلق)",
    redDis.status === 400 && !redDis.ok && /مغلق/.test(redDis.error || ""),
    `status=${redDis.status} err=${redDis.error}`);
  const sendDis = await req("POST", `/api/coupons/${t1id}/send`, admin.token, { toUserId: admin.user.id });
  check("إرسال كوبون مغلق مرفوض (400 — الكوبون مغلق)",
    sendDis.status === 400 && !sendDis.ok && /مغلق/.test(sendDis.error || ""),
    `status=${sendDis.status} err=${sendDis.error}`);
  const tog403 = await req("POST", `/api/coupons/${t1id}/toggle`, merchant.token, {});
  check("غير الأدمن لا يقدر يغلق/يفتح (403)", tog403.status === 403 && !tog403.ok, `status=${tog403.status}`);
  const togNoAuth = await req("POST", `/api/coupons/${t1id}/toggle`, null, {});
  check("بدون تسجيل دخول: الإغلاق مرفوض (401)", togNoAuth.status === 401 && !togNoAuth.ok, `status=${togNoAuth.status}`);
  const en1 = await req("POST", `/api/coupons/${t1id}/toggle`, admin.token, {});
  check("فتح الكوبون تاني → available", en1.ok && en1.coupon && en1.coupon.status === "available",
    JSON.stringify(en1).slice(0, 160));

  // 2) كوبون مغلق لا يُصرف، وبعد الفتح يُصرف كاملًا، والمستبدل لا يُغلق
  const t2 = "GAD-W-300-0043";
  const t2id = await byCodeId(t2);
  await req("POST", `/api/coupons/${t2id}/toggle`, admin.token, {});
  const redT2 = await req("POST", `/api/coupons/${t2id}/redeem`, admin.token, {});
  check("صرف كوبون مغلق (T2) مرفوض", redT2.status === 400 && !redT2.ok, `status=${redT2.status}`);
  await req("POST", `/api/coupons/${t2id}/toggle`, admin.token, {});
  const redT2ok = await req("POST", `/api/coupons/${t2id}/redeem`, admin.token, {});
  check("بعد الفتح: صرف T2 كامل ينجح", redT2ok.ok && redT2ok.redeemed && redT2ok.redeemed.fully === true,
    JSON.stringify(redT2ok).slice(0, 200));
  const togT2 = await req("POST", `/api/coupons/${t2id}/toggle`, admin.token, {});
  check("كوبون مستبدل لا يُغلق (400)", togT2.status === 400 && !togT2.ok, `status=${togT2.status} err=${togT2.error}`);

  // 3) كوبون مصروف جزئيًا لا يُغلق
  const t3 = "GAD-W-300-0044";
  const t3id = await byCodeId(t3);
  const redPart = await req("POST", `/api/coupons/${t3id}/redeem`, admin.token, { amount: 100 });
  check("صرف جزئي 100 من T3 ينجح", redPart.ok && redPart.redeemed && redPart.redeemed.fully === false,
    JSON.stringify(redPart).slice(0, 200));
  const togT3 = await req("POST", `/api/coupons/${t3id}/toggle`, admin.token, {});
  check("كوبون جزئي لا يُغلق (400)", togT3.status === 400 && !togT3.ok, `status=${togT3.status} err=${togT3.error}`);

  // 4) إغلاق/فتح جماعي لسلسلة
  const bulkDis = await req("POST", "/api/coupons/serial-toggle", admin.token, { series: "P", tier: 500, disabled: true });
  check("إغلاق جماعي GAD-P-500 → 50 تغيّروا", bulkDis.ok && bulkDis.changed === 50,
    JSON.stringify(bulkDis).slice(0, 160));
  const disCount = db.prepare("SELECT COUNT(*) c FROM coupons WHERE code LIKE 'GAD-P-500-%' AND status='disabled'").get().c;
  check("50 كوبون P-500 مغلقين في القاعدة", disCount === 50, `got ${disCount}`);
  const p500id = await byCodeId("GAD-P-500-0007");
  const redBulk = await req("POST", `/api/coupons/${p500id}/redeem`, admin.token, {});
  check("صرف كوبون من سلسلة مغلقة مرفوض", redBulk.status === 400 && !redBulk.ok, `status=${redBulk.status}`);
  const bulkDis2 = await req("POST", "/api/coupons/serial-toggle", admin.token, { series: "P", tier: 500, disabled: true });
  check("إغلاق جماعي تاني لنفس السلسلة → 0 (مفيش حاجة تتغير)", bulkDis2.ok && bulkDis2.changed === 0,
    JSON.stringify(bulkDis2).slice(0, 160));
  const bulkEn = await req("POST", "/api/coupons/serial-toggle", admin.token, { series: "P", tier: 500, disabled: false });
  check("فتح جماعي GAD-P-500 → 50 تغيّروا", bulkEn.ok && bulkEn.changed === 50,
    JSON.stringify(bulkEn).slice(0, 160));
  const disCount2 = db.prepare("SELECT COUNT(*) c FROM coupons WHERE code LIKE 'GAD-P-500-%' AND status='disabled'").get().c;
  check("بعد الفتح: 0 كوبون P-500 مغلق", disCount2 === 0, `got ${disCount2}`);
  const bulkBad = await req("POST", "/api/coupons/serial-toggle", admin.token, { series: "X", tier: 500, disabled: true });
  check("سلسلة غير W/P مرفوضة (400)", bulkBad.status === 400 && !bulkBad.ok, `status=${bulkBad.status}`);
  const bulkBad2 = await req("POST", "/api/coupons/serial-toggle", admin.token, { series: "P", tier: 400, disabled: true });
  check("فئة غير 200/300/500 مرفوضة (400)", bulkBad2.status === 400 && !bulkBad2.ok, `status=${bulkBad2.status}`);
  const bulk403 = await req("POST", "/api/coupons/serial-toggle", merchant.token, { series: "P", tier: 500, disabled: true });
  check("إغلاق جماعي لغير الأدمن مرفوض (403)", bulk403.status === 403 && !bulk403.ok, `status=${bulk403.status}`);

  // 5) فلاتر GET /api/coupons
  const f1 = await req("GET", "/api/coupons?q=GAD-P-500-00&status=available&limit=500", admin.token);
  check("فلتر q+status: 50 كوبون P-500 متاح", f1.ok && f1.coupons.length === 50,
    `got ${f1.coupons && f1.coupons.length}`);
  const f2 = await req("GET", "/api/coupons?q=GAD-W-300-0042", admin.token);
  check("فلتر q بكود كامل: كوبون واحد", f2.ok && f2.coupons.length === 1 && f2.coupons[0].code === "GAD-W-300-0042",
    `got ${f2.coupons && f2.coupons.length}`);
  const f3 = await req("GET", "/api/coupons?status=redeemed&limit=500", admin.token);
  check("فلتر status=redeemed: يجيب T2 المستبدل",
    f3.ok && f3.coupons.some(c => c.code === "GAD-W-300-0043"),
    `got ${f3.coupons && f3.coupons.length}`);
  const f4 = await req("GET", "/api/coupons?limit=5", admin.token);
  check("limit=5: 5 نتائج فقط", f4.ok && f4.coupons.length === 5,
    `got ${f4.coupons && f4.coupons.length}`);
}

console.log(`\nالنتيجة: ${passed} ناجح / ${failed} فاشل`);
process.exit(failed ? 1 : 0);
