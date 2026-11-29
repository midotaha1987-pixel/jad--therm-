// اختبار معادلة أجرة السباك — النسب النهائية المعتمدة من روني (2026-11-29):
// المواسير 6%، الصرف والجوان 6%، القطع 18.5% — من المدفوع (سعر اللستة بعد خصم القسم:
// البولي 20%، الأبيض/الجوان 18%). بأصناف حقيقية من الكتالوج عبر /api/plumber-jobs/preview.
// التشغيل (على قاعدة اختبار فقط — لا تستخدم قاعدة البيانات الحية):
//   DB_PATH=/tmp/jadtest2/jadtherm.db PORT=3100 node server.js &
//   BASE_URL=http://localhost:3100 node scripts/test_wages.mjs

const BASE = process.env.BASE_URL || "http://localhost:3100";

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

console.log("== معادلة أجرة السباك — النسب النهائية (6% / 6% / 18.5%) ==");
console.log(`BASE=${BASE}`);

const rep = await login("25253", "Gad sales2026");
const admin = await login("admin", "admin123");

// تحميل الكتالوج الحقيقي والبحث بالاسم والمقاس
const catalog = {};
for (const sec of ["ppr", "white", "gasket", "other"]) {
  const r = await req("GET", `/api/catalog?section=${sec}`, rep.token);
  for (const it of (r.items || [])) catalog[it.id] = it;
}
function find(name, size, section, insulated = false) {
  const it = Object.values(catalog).find(i => i.name === name && String(i.size) === String(size) && i.section === section && !!i.insulated === insulated);
  if (!it) throw new Error(`item not found: ${section} / ${name} / ${size}`);
  return it;
}
async function preview(lines) {
  const r = await req("POST", "/api/plumber-jobs/preview", rep.token, { items: lines.map(([it, qty]) => ({ catalogId: it.id, qty })) });
  if (!r.ok) throw new Error(`preview failed: ${JSON.stringify(r)}`);
  return r;
}
const approx = (a, b) => Math.abs(a - b) < 0.01;

// 1) مواسير بولي — 6% من المدفوع (بعد خصم 20%)
{
  const pipe50 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "50", "ppr");
  check("صنف ماسورة 50 سعره 177 ج", pipe50.price === 177, `price=${pipe50.price}`);
  const r = await preview([[pipe50, 1]]);
  check("ماسورة 50: متر واحد = 8.50 ج (177×0.8×6%)", r.lines[0].labor === 8.50, `labor=${r.lines[0].labor}`);
  const pipe25 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "25", "ppr");
  const r25 = await preview([[pipe25, 1]]);
  check("ماسورة 25: متر واحد = 2.54 ج (52.9×0.8×6%)", r25.lines[0].labor === 2.54, `labor=${r25.lines[0].labor}`);
  // ماسورة 20 كانت laborKey=none (أجرة صفر في المعادلة القديمة) — الآن 6%
  const pipe20 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "20", "ppr");
  check("ماسورة 20 كانت بلا أجرة (laborKey=none)", pipe20.labor_key === "none", pipe20.labor_key);
  const r20 = await preview([[pipe20, 1]]);
  check("ماسورة 20: متر واحد = 1.36 ج (28.3×0.8×6%)", r20.lines[0].labor === 1.36, `labor=${r20.lines[0].labor}`);
}

// 2) أبيض / جوان — 6% من المدفوع (بعد خصم 18%)
{
  const whitePipe = find("مواسير مواصفات امريكي (سعر المتر)", "م1بوصة4مللي", "white");
  const rw = await preview([[whitePipe, 1]]);
  check("ماسورة أبيض: متر واحد = 3.05 ج (62×0.82×6%)", rw.lines[0].labor === 3.05, `labor=${rw.lines[0].labor}`);
  const gasketPipe = find("متر مواسير (سعر المتر)", "1 سمك 2.2", "gasket");
  const rg = await preview([[gasketPipe, 1]]);
  check("ماسورة جوان: متر واحد = 2.83 ج (57.5×0.82×6%)", rg.lines[0].labor === 2.83, `labor=${rg.lines[0].labor}`);
  // قطعة صرف/جوان: 6% أيضًا (القسم كله صرف) — ليست 18.5%
  const gasketElbow = find("كوع عادة 90", "4", "gasket");
  check("كوع جوان سعره 93 ج", gasketElbow.price === 93, `price=${gasketElbow.price}`);
  const re = await preview([[gasketElbow, 1]]);
  check("كوع جوان: قطعة واحدة = 4.58 ج (93×0.82×6%)", re.lines[0].labor === 4.58, `labor=${re.lines[0].labor}`);
}

// 3) قطع بولي — 18.5% من المدفوع (بعد خصم 20%)
{
  const tee50 = find("تي لحام", "50", "ppr");
  check("تي لحام 50 سعره 125 ج", tee50.price === 125, `price=${tee50.price}`);
  const rt = await preview([[tee50, 1]]);
  check("تي لحام 50: قطعة = 18.50 ج (125×0.8×18.5%)", rt.lines[0].labor === 18.5, `labor=${rt.lines[0].labor}`);
  const elbow50 = find("كوع لحام", "50", "ppr");
  const rEl = await preview([[elbow50, 1]]);
  check("كوع لحام 50: قطعة = 14.50 ج (98×0.8×18.5%)", rEl.lines[0].labor === 14.50, `labor=${rEl.lines[0].labor}`);
  const thread = find("تي بسن داخلي", "20*1/2", "ppr");
  const rTh = await preview([[thread, 1]]);
  check("تي بسن: قطعة = 12.78 ج (86.35×0.8×18.5%)", rTh.lines[0].labor === 12.78, `labor=${rTh.lines[0].labor}`);
  const valve = find("محبس دفن super", "20", "ppr");
  const rV = await preview([[valve, 1]]);
  check("محبس دفن: قطعة = 93.24 ج (630×0.8×18.5%)", rV.lines[0].labor === 93.24, `labor=${rV.lines[0].labor}`);
  const crank = find("كرنك قصير", "20", "ppr");
  const rC = await preview([[crank, 1]]);
  check("كرنك: قطعة = 5.18 ج (35×0.8×18.5%)", rC.lines[0].labor === 5.18, `labor=${rC.lines[0].labor}`);
}

// 4) معزول — نفس مضاعف اللستة القديم فوق النسبة الجديدة
{
  const ins50 = find("مواسير معزولة ضغط 20 بار (سعر المتر)", "50", "ppr", true);
  check("ماسورة معزولة 50 سعرها 260 ج", ins50.price === 260, `price=${ins50.price}`);
  const ri = await preview([[ins50, 1]]);
  check("معزولة 50: متر = 18.33 ج (260×0.8×6% × 260/177)", ri.lines[0].labor === 18.33, `labor=${ri.lines[0].labor}`);
  check("ملاحظة المضاعف تذكر نسبة المعزول/الأخضر", (ri.lines[0].multNote || "").includes("نسبة المعزول/الأخضر"), ri.lines[0].multNote);
}

// 5) لوازم عامة — بلا أجرة
{
  const glue = find("غراء", "125جم", "other");
  const rG = await preview([[glue, 1]]);
  check("غراء: بلا أجرة (0 ج)", rG.lines[0].labor === 0, `labor=${rG.lines[0].labor}`);
  const clamp = find("افيز", "25سم", "other");
  const rCl = await preview([[clamp, 1]]);
  check("أفيز (قطعة لوازم): 4.07 ج (22×18.5% بلا خصم)", rCl.lines[0].labor === 4.07, `labor=${rCl.lines[0].labor}`);
}

// 6) المثال المرجعي المصحح (روني 2026-11-29 20:22):
// سحب تاجر 5000 بولي = 3000 قطع + 2000 مواسير، و4000 أبيض (مدفوع):
// قطع 3000×18.5% = 555، مواسير 2000×6% = 120، أبيض 4000×6% = 240 → أجرة 915 (10.2%)
// - القطع: تي لحام 50 (125 ج، مدفوع 100) × 30 قطعة = 3000 مدفوع
// - المواسير: 110 (910) ×1م + 75 (575) ×2م + 63 (268) ×1م + 50 ض16 (172) ×1م = 2000 مدفوع
// - الأبيض: ماسورة أمريكي (62 ج، مدفوع 50.84) × 78.679م ≈ 4000 مدفوع
//   (4000.00 بالضبط مستحيلة بأسعار من رقمين عشريين لأن 4000/0.82 = 4878.0487…؛
//    الكمية مختارة ليتقرب المدفوع إلى 4000.04 فتتقرب الأجرة إلى 280.00 بالضبط بعد التقريب)
{
  const tee50 = find("تي لحام", "50", "ppr");
  const p110 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "110", "ppr");
  const p75 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "75", "ppr");
  const p63 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "63", "ppr");
  const p50_16 = find("مواسير أخضر ضغط 16 بار (سعر المتر)", "50", "ppr");
  const whitePipe = find("مواسير مواصفات امريكي (سعر المتر)", "م1بوصة4مللي", "white");
  const lines = [[tee50, 30], [p110, 1], [p75, 2], [p63, 1], [p50_16, 1], [whitePipe, 78.679]];
  const r = await preview(lines);
  const byId = {};
  for (const l of r.lines) byId[l.catalogId] = l.labor;
  check("رجل القطع: 3000×18.5% = 555", byId[tee50.id] === 555, `labor=${byId[tee50.id]}`);
  const pipesLeg = byId[p110.id] + byId[p75.id] + byId[p63.id] + byId[p50_16.id];
  check("رجل المواسير: 2000×6% = 120", approx(pipesLeg, 120), `leg=${pipesLeg}`);
  check("رجل الأبيض: 4000×6% = 240", approx(byId[whitePipe.id], 240), `labor=${byId[whitePipe.id]}`);
  check("المثال المرجعي: الأجرة الكلية = 915 ج (10.2% من 9000)", r.laborTotal === 915, `laborTotal=${r.laborTotal}`);
  console.log(`  (نسبة الأجرة الإجمالية: ${(915 / 9000 * 100).toFixed(1)}% من سحب التاجر)`);

  // حفظ الشغل: الفئات والنقاط تتبع الأجرة الجديدة
  const users = await req("GET", "/api/users", admin.token);
  const reda = users.users.find(u => u.username === "reda_ramadan");
  const j = await req("POST", "/api/plumber-jobs", rep.token, {
    technicianId: reda.id,
    items: lines.map(([it, qty]) => ({ catalogId: it.id, qty })),
  });
  check("حفظ شغل المثال المرجعي", j.ok === true, JSON.stringify(j).slice(0, 160));
  check("أجرة الشغل المحفوظ = 915", j.job && j.job.laborTotal === 915, `laborTotal=${j.job && j.job.laborTotal}`);
  check("النقاط بلا تغيير (مواسير 1.5% + قطع 25%) = 144.15", j.job && j.job.points === 144.15, `points=${j.job && j.job.points}`);
  const rqList = await req("GET", "/api/coupon-requests", admin.token);
  const rq = (rqList.requests || []).find(x => x.id === j.couponRequest.id);
  check("الفئات من 915: 500 + 500", rq && JSON.stringify(rq.tiers) === JSON.stringify([500, 500]), JSON.stringify(rq && rq.tiers));
  check("قسم الشغلانة بولي (أجرة البولي 675 > الأبيض 240)", rq && rq.section === "ppr", rq && rq.section);
}

// 7) مثال 20,000 بنفس الخلطة (×20/9): أجرة ≈ 2033.33، كروت 2200، نقاط ≈ 320
// قطع 6666.67×18.5% ≈ 1233.33، مواسير 4444.44×6% ≈ 266.67، أبيض 8888.89×6% ≈ 533.33
// (الكميات الكسرية تقريب للخلطة المثالية؛ التسامح ±0.1 ج يغطي تقريب السطور)
{
  const tee50 = find("تي لحام", "50", "ppr");
  const p110 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "110", "ppr");
  const p75 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "75", "ppr");
  const p63 = find("مواسير أخضر ضغط 20 بار (سعر المتر)", "63", "ppr");
  const p50_16 = find("مواسير أخضر ضغط 16 بار (سعر المتر)", "50", "ppr");
  const whitePipe = find("مواسير مواصفات امريكي (سعر المتر)", "م1بوصة4مللي", "white");
  const lines20k = [[tee50, 66.667], [p110, 2.2222], [p75, 4.4444], [p63, 2.2222], [p50_16, 2.2222], [whitePipe, 174.8422]];
  const r20k = await preview(lines20k);
  check("مثال 20,000: الأجرة ≈ 2033.33 ج (10.2%)", Math.abs(r20k.laborTotal - 2033.33) < 0.1, `laborTotal=${r20k.laborTotal}`);
  const users20k = await req("GET", "/api/users", admin.token);
  const reda20k = users20k.users.find(u => u.username === "reda_ramadan");
  const j20k = await req("POST", "/api/plumber-jobs", rep.token, {
    technicianId: reda20k.id,
    items: lines20k.map(([it, qty]) => ({ catalogId: it.id, qty })),
  });
  check("حفظ شغل 20,000", j20k.ok === true, JSON.stringify(j20k).slice(0, 160));
  check("نقاط 20,000 ≈ 320", j20k.job && Math.abs(j20k.job.points - 320) < 1, `points=${j20k.job && j20k.job.points}`);
  const rqList20k = await req("GET", "/api/coupon-requests", admin.token);
  const rq20k = (rqList20k.requests || []).find(x => x.id === j20k.couponRequest.id);
  check("الفئات من 2033: 500×4 + 200 = 2200", rq20k && JSON.stringify(rq20k.tiers) === JSON.stringify([500, 500, 500, 500, 200]), JSON.stringify(rq20k && rq20k.tiers));
}

console.log(`\nالنتيجة: ${passed} ناجح / ${failed} فاشل`);
process.exit(failed ? 1 : 0);
