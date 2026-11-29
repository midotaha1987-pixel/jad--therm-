// اختبار دورة كروت السباكين البلاستيكية — جاد ثيرم
// التشغيل (على قاعدة اختبار فقط — لا تستخدم قاعدة البيانات الحية):
//   DB_PATH=/tmp/jadtest/jadtherm.db PORT=3100 node server.js &
//   BASE_URL=http://localhost:3100 DB_PATH=/tmp/jadtest/jadtherm.db node scripts/test_cards.mjs
// يفحص: إصدار كارت → قفل → شحن عند الاعتماد → مسح → صرف جزئي/كلي → قفل تاني →
// مسح تاني مرفوض → إيصال الصرف الكامل (7 حقول) → تجميد/فك → بونص التأخير →
// الكوبون الورقي كما هو (بدون تغيير) → الفئات الثابتة 200/300/500 وتقسيم فوق 500.
import { DatabaseSync } from "node:sqlite";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const DB_PATH = process.env.DB_PATH || "/tmp/jadtest/jadtherm.db";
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
// الفئة المتوقعة من الأجرة (نفس قاعدة denominationFor في السيرفر — للأجور ≤500)
const tierFor = v => v <= 200 ? 200 : v <= 300 ? 300 : 500;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

console.log("== كروت السباكين — اختبار الدورة الكاملة ==");
console.log(`BASE=${BASE} DB=${DB_PATH}`);

// 0) الصحة
{
  const r = await req("GET", "/api/health");
  check("السيرفر شغال", r.ok === true);
}

// تسجيل الدخول بكل الأدوار
const admin = await login("admin", "admin123");
const rep = await login("25253", "Gad sales2026");
const merchant = await login("elsaeed_merchant", "123456");
const tech = await login("reda_ramadan", "123456");
const tech2 = await login("ahmed_elsayed", "123456");
console.log("  (دخول: أدمن/مندوب/تاجر/فني ×2 — تمام)");

// بيانات الفنيين
const users = await req("GET", "/api/users", admin.token);
const reda = users.users.find(u => u.username === "reda_ramadan");
const ahmed = users.users.find(u => u.username === "ahmed_elsayed");
check("الفني رضا رمضان موجود", !!reda);
check("الفني أحمد السيد موجود", !!ahmed);

// صنف من الكتالوج لشغل السباك
const cat = await req("GET", "/api/catalog?q=ماسورة", rep.token);
const item = (cat.items || [])[0];
check("صنف ماسورة من الكتالوج", !!item, JSON.stringify(cat).slice(0, 120));

// 1) إصدار كارت لرضا — مقفول افتراضيًا
let card;
{
  const r = await req("POST", "/api/cards", admin.token, { plumberId: reda.id });
  check("إصدار كارت لرضا", r.ok === true, JSON.stringify(r).slice(0, 200));
  card = r.card;
  check("رقم الكارت بصيغة GAD-C-XXXX", /^GAD-C-[A-Z2-9]{4}$/.test(card.card_id), card.card_id);
  check("الكارت مقفول افتراضيًا", card.status === "locked", card.status);
  const dup = await req("POST", "/api/cards", admin.token, { plumberId: reda.id });
  check("كارت ثانٍ لنفس الفني مرفوض", dup.status === 400, JSON.stringify(dup).slice(0, 120));
}

// 2) المندوب يضغط شغل سباك لرضا → طلب كوبون معلق
let job1, req1;
{
  const r = await req("POST", "/api/plumber-jobs", rep.token, { technicianId: reda.id, items: [{ catalogId: item.id, qty: 10 }] });
  check("حفظ شغل سباك لرضا", r.ok === true, JSON.stringify(r).slice(0, 200));
  job1 = r.job; req1 = r.couponRequest;
  check("طلب كوبون معلق بقيمة الأجرة", req1 && req1.status === "pending" && req1.value === job1.laborTotal, JSON.stringify(req1));
}

// 3) الأدمن يعتمد → القيمة تتشحن على الكارت (مش كوبون ورقي)
let coupon1;
{
  const r = await req("POST", `/api/coupon-requests/${req1.id}/approve`, admin.token, {});
  check("اعتماد الطلب", r.ok === true, JSON.stringify(r).slice(0, 200));
  check("القيمة اتشحنت على الكارت", r.loadedOnCard === true, JSON.stringify(r).slice(0, 200));
  coupon1 = r.coupon;
  const c = await req("GET", `/api/cards/${card.id}`, admin.token);
  check("الكارت بقى مفتوح", c.card.status === "unlocked", c.card.status);
  check("الكوبون النشط على الكارت", c.card.activeCoupon && c.card.activeCoupon.code === coupon1.code);
  // الفئات الثابتة: الأجرة تتحول لأقرب فئة — الكوبون بقيمة الفئة مش الأجرة نفسها
  const tier1 = tierFor(job1.laborTotal);
  check("الأجرة ≤500 → فئة واحدة", job1.laborTotal <= 500, `laborTotal=${job1.laborTotal}`);
  check("الاعتماد أنتج كوبونًا واحدًا بالفئة", r.coupons.length === 1 && JSON.stringify(r.tiers) === JSON.stringify([tier1]), JSON.stringify(r.tiers));
  check("قيمة الكوبون = الفئة (مش الأجرة)", c.card.activeCoupon.value === tier1 && coupon1.value === tier1 && coupon1.tier === tier1,
    `value=${c.card.activeCoupon.value} tier=${coupon1.tier} labor=${job1.laborTotal}`);
}

// 4) شغل ثانٍ لرضا والاعتماد مرفوض — الكارت عليه رصيد (card_busy)
let req2, paperCoupon;
{
  const j = await req("POST", "/api/plumber-jobs", rep.token, { technicianId: reda.id, items: [{ catalogId: item.id, qty: 5 }] });
  req2 = j.couponRequest;
  const r = await req("POST", `/api/coupon-requests/${req2.id}/approve`, admin.token, {});
  check("اعتماد والكارت مشغول مرفوض", r.status === 400 && r.code === "card_busy", JSON.stringify(r).slice(0, 160));
  const p = await req("POST", `/api/coupon-requests/${req2.id}/approve`, admin.token, { toCard: false });
  check("الاعتماد كورقي بديل ينجح", p.ok === true && p.loadedOnCard === false, JSON.stringify(p).slice(0, 160));
  paperCoupon = p.coupon;
}

// 5) التاجر يمسح الكارت — يظهر مفتوح بالقيمة (والمسح يتسجل)
{
  const r = await req("GET", `/api/cards/by-code/${card.card_id}`, merchant.token);
  check("مسح الكارت يظهر مفتوحًا", r.ok === true && r.card.status === "unlocked");
  check("المسح يظهر اسم السباك والقيمة", r.card.plumber.name === reda.name && r.card.activeCoupon.remaining === tierFor(job1.laborTotal));
  const scans = db.prepare("SELECT COUNT(*) c FROM card_scan_log WHERE card_id=?").get(card.id).c;
  check("محاولة المسح مسجلة في السجل", scans >= 1, `scans=${scans}`);
}

// 6) التاجر يصرف جزءًا — الكارت يفضل مفتوحًا بالمتبقي، والنقاط للسباك مش للتاجر
const techPointsBefore = db.prepare("SELECT points FROM users WHERE id=?").get(reda.id).points;
const merchPointsBefore = db.prepare("SELECT points FROM users WHERE id=?").get(merchant.user.id).points;
let remainingAfterPartial;
{
  const value = tierFor(job1.laborTotal);
  const part = Math.floor(value / 2);
  const r = await req("POST", `/api/coupons/${coupon1.id}/redeem`, merchant.token, { amount: part, branch: "المحلة — الشعبية" });
  check("صرف جزئي من الكارت عند التاجر", r.ok === true && r.redeemed.fully === false, JSON.stringify(r).slice(0, 200));
  remainingAfterPartial = r.redeemed.remaining;
  check("المتبقي = النصف", Math.abs(remainingAfterPartial - (value - part)) < 0.01, `remaining=${remainingAfterPartial} expected=${value - part}`);
  const c = await req("GET", `/api/cards/${card.id}`, admin.token);
  check("الكارت لسه مفتوح بعد الصرف الجزئي", c.card.status === "unlocked");
  const techPts = db.prepare("SELECT points FROM users WHERE id=?").get(reda.id).points;
  const merchPts = db.prepare("SELECT points FROM users WHERE id=?").get(merchant.user.id).points;
  check("نقاط التاجر لم تتغير (الصرف للسباك)", merchPts === merchPointsBefore, `before=${merchPointsBefore} after=${merchPts}`);
  check("نقاط السباك لم تتغير في نفس اليوم (لا بونص)", techPts === techPointsBefore, `before=${techPointsBefore} after=${techPts}`);
}

// 7) التاجر يصرف الباقي — الكارت يتقفل فورًا
{
  const r = await req("POST", `/api/coupons/${coupon1.id}/redeem`, merchant.token, { amount: remainingAfterPartial, branch: "المحلة — الشعبية" });
  check("صرف المتبقي كاملًا", r.ok === true && r.redeemed.fully === true, JSON.stringify(r).slice(0, 200));
  check("الرد يقول الكارت اتقفل", r.redeemed.cardLocked === true);
  const c = await req("GET", `/api/cards/${card.id}`, admin.token);
  check("الكارت مقفول بعد الصرف الكامل", c.card.status === "locked" && c.card.activeCoupon === null);
}

// 8) مسح تاني للكارت المقفول + محاولة صرف مرفوضة
{
  const s = await req("GET", `/api/cards/by-code/${card.card_id}`, merchant.token);
  check("المسح التاني يظهر الكارت مقفولًا", s.ok === true && s.card.status === "locked");
  const r = await req("POST", `/api/coupons/${coupon1.id}/redeem`, merchant.token, { amount: 10, branch: "المحلة" });
  check("صرف كوبون مستبدل مرفوض", r.status === 400, JSON.stringify(r).slice(0, 120));
}

// 9) إيصال الصرف الكامل — 7 حقول — من صفحة الكارت ومن صفحة السباك
{
  const h = await req("GET", `/api/cards/${card.id}/history`, admin.token);
  check("سجل صرف الكارت فيه عمليتان", h.ok === true && h.redemptions.length === 2, JSON.stringify(h).slice(0, 200));
  const row = h.redemptions[0];
  check("الإيصال: كود الكوبون", !!row.coupon_code);
  check("الإيصال: السباك صاحب الكارت", row.plumber_name === reda.name, row.plumber_name);
  check("الإيصال: مين أكد الصرف (التاجر)", row.confirmed_by_name === merchant.user.name, row.confirmed_by_name);
  check("الإيصال: الفرع", row.branch === "المحلة — الشعبية", row.branch);
  check("الإيصال: المبلغ + المدفوع", row.amount > 0 && row.payout >= row.amount);
  check("الإيصال: التاريخ والوقت", !!row.created_at, row.created_at);
  check("الإيصال: النقاط (رقم)", typeof row.points === "number");
  const mine = await req("GET", "/api/redemptions", tech.token);
  check("السباك يشوف سجل صرفه كله", mine.ok === true && mine.redemptions.length === 2, JSON.stringify(mine).slice(0, 160));
}

// 10) بونص التأخير — نفس معادلة الكوبونات الورقية (40 يوم = +5% قيمة / +3% نقاط)
{
  // الكوبون الورقي من الخطوة 4: نرجّع تاريخ إصداره 40 يومًا
  db.prepare("UPDATE coupons SET created_at = datetime('now','-40 days') WHERE id=?").run(paperCoupon.id);
  const job2 = db.prepare("SELECT points FROM plumber_jobs WHERE coupon_code=?").get(paperCoupon.code);
  const ptsBefore = db.prepare("SELECT points FROM users WHERE id=?").get(reda.id).points;
  const r = await req("POST", `/api/coupons/${paperCoupon.id}/redeem`, tech.token, {});
  const expectedPayout = Math.round(paperCoupon.value * 1.05 * 100) / 100;
  check("صرف ورقي بعد 40 يوم: المدفوع +5%", r.ok === true && r.redeemed.payout === expectedPayout,
    `payout=${r.redeemed && r.redeemed.payout} expected=${expectedPayout}`);
  const expectedPts = Math.round((job2 ? job2.points : 0) * 0.03 * 100) / 100;
  check("بونص النقاط +3% من نقاط الشغل", r.redeemed.extraPoints === expectedPts,
    `extra=${r.redeemed.extraPoints} expected=${expectedPts} jobPts=${job2 && job2.points}`);
  const ptsAfter = db.prepare("SELECT points FROM users WHERE id=?").get(reda.id).points;
  check("النقاط اتضافت للسباك", Math.abs(ptsAfter - ptsBefore - expectedPts) < 0.01, `before=${ptsBefore} after=${ptsAfter}`);
  const red = db.prepare("SELECT * FROM redemptions WHERE coupon_id=?").get(paperCoupon.id);
  check("إيصال الكوبون الورقي: card_id فارغ", red && red.card_id === null);
}

// 11) تجميد وفك — كارت أحمد
let card2, coupon2;
{
  const cr = await req("POST", "/api/cards", admin.token, { plumberId: ahmed.id });
  check("إصدار كارت لأحمد", cr.ok === true);
  card2 = cr.card;
  const j = await req("POST", "/api/plumber-jobs", rep.token, { technicianId: ahmed.id, items: [{ catalogId: item.id, qty: 10 }] });
  const ap = await req("POST", `/api/coupon-requests/${j.couponRequest.id}/approve`, admin.token, {});
  check("اعتماد شغل أحمد يشحن كارته", ap.ok === true && ap.loadedOnCard === true);
  coupon2 = ap.coupon;
  check("كوبون أحمد بقيمة الفئة", coupon2.value === tierFor(j.job.laborTotal) && coupon2.tier === tierFor(j.job.laborTotal),
    `value=${coupon2.value} labor=${j.job.laborTotal}`);
  const fz = await req("POST", `/api/cards/${card2.id}/freeze`, admin.token, {});
  check("تجميد الكارت", fz.ok === true && fz.card.status === "frozen");
  const s = await req("GET", `/api/cards/by-code/${card2.card_id}`, merchant.token);
  check("المسح يظهر الكارت مجمدًا", s.ok === true && s.card.status === "frozen");
  const bad = await req("POST", `/api/coupons/${coupon2.id}/redeem`, merchant.token, { amount: 10, branch: "المحلة" });
  check("الصرف من كارت مجمد مرفوض", bad.status === 400, JSON.stringify(bad).slice(0, 120));
  const uf = await req("POST", `/api/cards/${card2.id}/unfreeze`, admin.token, {});
  check("فك التجميد يرجع الكارت مفتوحًا (فيه رصيد)", uf.ok === true && uf.card.status === "unlocked");
  const ok = await req("POST", `/api/coupons/${coupon2.id}/redeem`, merchant.token, { branch: "المحلة — الشعبية" });
  check("الصرف بعد فك التجميد ينجح ويقفل الكارت", ok.ok === true && ok.redeemed.fully === true && ok.redeemed.cardLocked === true);
}

// 12) الكوبون الورقي كما هو — إنشاء يدوي + صرف المالك + تاجر غريب مرفوض
{
  const c = await req("POST", "/api/coupons", admin.token, { value: 100, product: "اختبار ورقي" });
  check("إنشاء كوبون ورقي يدوي", c.ok === true, JSON.stringify(c).slice(0, 120));
  const forbidden = await req("POST", `/api/coupons/${c.coupon.id}/redeem`, merchant.token, {});
  check("تاجر غريب لا يصرف كوبونًا ورقيًا ليس ملكه", forbidden.status === 403, JSON.stringify(forbidden).slice(0, 120));
  const own = await req("POST", `/api/coupons/${c.coupon.id}/redeem`, admin.token, {});
  check("صاحب الكوبون الورقي يصرفه", own.ok === true && own.redeemed.fully === true);
  const red = db.prepare("SELECT * FROM redemptions WHERE coupon_id=?").get(c.coupon.id);
  check("الكوبون الورقي له إيصال أيضًا (card_id فارغ)", red && red.card_id === null && red.amount === 100);
}

// 13) مسح كارت غير موجود — 404 + سجل not_found
{
  const r = await req("GET", "/api/cards/by-code/GAD-C-ZZZZ", merchant.token);
  check("مسح كود غير موجود 404", r.status === 404);
  const n = db.prepare("SELECT COUNT(*) c FROM card_scan_log WHERE result='not_found' AND scanned_code='GAD-C-ZZZZ'").get().c;
  check("محاولة المسح الفاشلة مسجلة", n >= 1, `n=${n}`);
}

// 14) الفئات الثابتة — شغل فوق 500 يتقسم: 500 على الكارت + فئة الباقي ورقي؛ والأدمن يقدر يختار الفئات
{
  const cat2 = await req("GET", "/api/catalog?section=ppr&q=ماسورة", rep.token);
  const pipe50 = (cat2.items || []).find(i => i.labor_key === "pipe_50" && i.price === 177); // ضغط 20 بار (وليس 16 بار بسعر 172)
  check("صنف ماسورة 50 (أجرة 6% من المدفوع) موجود", !!pipe50, JSON.stringify(cat2).slice(0, 200));
  // الكمية بالمتر في الـAPI: 60 متر × 177 ج × 0.8 × 6% = 509.76 ج أجرة
  const pv = await req("POST", "/api/plumber-jobs/preview", rep.token, { items: [{ catalogId: pipe50.id, qty: 60 }] });
  check("أجرة 60 متر ماسورة 50 = 509.76 ج", pv.ok === true && pv.laborTotal === 509.76, JSON.stringify(pv).slice(0, 200));
  const j = await req("POST", "/api/plumber-jobs", rep.token, { technicianId: reda.id, items: [{ catalogId: pipe50.id, qty: 60 }] });
  check("حفظ شغل كبير لرضا", j.ok === true, JSON.stringify(j).slice(0, 200));
  const rqList = await req("GET", "/api/coupon-requests", admin.token);
  const rq = (rqList.requests || []).find(x => x.id === j.couponRequest.id);
  check("معاينة الفئات في الطلب: 500 + 200 (بولى)", rq && JSON.stringify(rq.tiers) === JSON.stringify([500, 200]) && rq.section === "ppr", JSON.stringify(rq));
  const bad = await req("POST", `/api/coupon-requests/${rq.id}/approve`, admin.token, { tiers: [200] });
  check("فئات مجموعها أقل من الأجرة مرفوضة", bad.status === 400, JSON.stringify(bad).slice(0, 160));
  const bad2 = await req("POST", `/api/coupon-requests/${rq.id}/approve`, admin.token, { tiers: [100] });
  check("فئة غير مسموحة (100) مرفوضة", bad2.status === 400, JSON.stringify(bad2).slice(0, 160));
  const ap = await req("POST", `/api/coupon-requests/${rq.id}/approve`, admin.token, {});
  check("اعتماد الشغل الكبير ينجح", ap.ok === true, JSON.stringify(ap).slice(0, 200));
  check("كوبونان: 500 + 200", ap.coupons.length === 2 && ap.coupons[0].value === 500 && ap.coupons[1].value === 200, JSON.stringify(ap.coupons));
  check("الـ500 على الكارت والـ200 ورقي", ap.loadedOnCard === true && ap.card.activeCoupon.code === ap.coupons[0].code, JSON.stringify(ap).slice(0, 200));
  const all = await req("GET", "/api/coupons", admin.token);
  const second = (all.coupons || []).find(c => c.code === ap.coupons[1].code);
  check("الكوبون الثاني ورقي (card_id فارغ) بفئة 200 بولى", !!second && second.card_id == null && second.section === "ppr" && second.tier === 200, JSON.stringify(second));
  const r500 = await req("POST", `/api/coupons/${ap.coupons[0].id}/redeem`, merchant.token, { branch: "المحلة — الشعبية" });
  check("صرف الـ500 يقفل الكارت", r500.ok === true && r500.redeemed.cardLocked === true);
  const after = await req("GET", "/api/coupons", admin.token);
  const secondAfter = (after.coupons || []).find(c => c.code === ap.coupons[1].code);
  check("الكوبون الورقي 200 لسه متاح بعد قفل الكارت", !!secondAfter && secondAfter.status === "available");
  // الأدمن يختار الفئات بنفسه: شغل صغير (أجرة ~فئة 200) بفئة 500 يختارها الأدمن
  const j2 = await req("POST", "/api/plumber-jobs", rep.token, { technicianId: reda.id, items: [{ catalogId: item.id, qty: 10 }] });
  const ap2 = await req("POST", `/api/coupon-requests/${j2.couponRequest.id}/approve`, admin.token, { tiers: [500] });
  check("الأدمن يختار فئة 500 لشغل صغير", ap2.ok === true && ap2.coupons.length === 1 && ap2.coupons[0].value === 500 && ap2.coupons[0].tier === 500,
    JSON.stringify(ap2).slice(0, 200));
}

// 15) QR الكارت يفتح رابط التحقق
{
  const r = await req("GET", `/api/cards/${card.id}/qr`, admin.token);
  check("QR الكارت يُنشأ برابط /?card=", r.ok === true && r.url.includes("/?card=" + card.card_id), (r.url || "").slice(0, 120));
}

console.log(`\nالنتيجة: ${passed} ناجح / ${failed} فاشل`);
process.exit(failed ? 1 : 0);
