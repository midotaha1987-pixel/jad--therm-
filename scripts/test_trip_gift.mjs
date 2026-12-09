// اختبار هدية رحلة الغردقة — روني 2026-12-01 «خلى رحلة الغردقة 9000 نقطة وبعد الضعف 4500»:
// رحلة الغردقة (فرد) — Beach Albatros، 5 أيام / 4 ليالي شامل كل حاجة.
// سعرها المعلن الجديد 9,000 نقطة؛ هدية كبيرة: بعد عتبة الـ500,000 مسحوبات
// بنص النقط = 4,500 عند الاستبدال.
// حساب روني المختصر «600 ألف مسحوبات = الرحلة»: 600,000 ج × 16 نقطة/1,000 ج
// (الخلطة القياسية) = 9,600 نقطة ≥ 9,000 — يعني الـ600 ألف تكفي وزيادة
// حتى بالسعر الكامل، وبالضعف تكفي مرتين.
// التشغيل (على قاعدة اختبار فقط — لا تستخدم قاعدة البيانات الحية):
//   DB_PATH=/tmp/jadtrip/jadtherm.db PORT=3100 node server.js &
//   BASE_URL=http://localhost:3100 DB_PATH=/tmp/jadtrip/jadtherm.db node scripts/test_trip_gift.mjs
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";

// عزل الاختبار: فنيّان جدد خاصان بهذه المجموعة فقط (نفس تجزئة كلمة السر في server.js:
// scrypt) — فلا تتأثر مسحوبات/نقاط هذه المجموعة بمجموعات أخرى ولا تؤثر فيها.
const SUITE_TAG = "tr";
function makeTech(username, name) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync("123456", salt, 64).toString("hex");
  return db.prepare("INSERT INTO users (username,name,role,password_hash,salt,company,address,phone) VALUES (?,?,?,?,?,?,?,?)")
    .run(username, name, "technician", hash, salt, "", "", "").lastInsertRowid;
}

const BASE = process.env.BASE_URL || "http://localhost:3100";
const DB_PATH = process.env.DB_PATH || "/tmp/jadtrip/jadtherm.db";
const db = new DatabaseSync(DB_PATH);
makeTech(`reda_${SUITE_TAG}`, "رضا رمضان");
makeTech(`ahmed_${SUITE_TAG}`, "أحمد السيد");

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
const approx = (a, b) => Math.abs(a - b) < 0.01;
const balance = (id) => Number(db.prepare("SELECT points FROM users WHERE id=?").get(id).points || 0);
const topUp = (id, pts) => db.prepare("UPDATE users SET points = points + ? WHERE id=?").run(pts, id);

console.log("== هدية رحلة الغردقة (9,000 نقطة / 4,500 بعد المايلستون) ==");
console.log(`BASE=${BASE} DB=${DB_PATH}`);

const admin = await login("admin", "admin123");
const rep = await login("25253", "Gad sales2026");
const reda = await login("reda_tr", "123456");
const ahmed = await login("ahmed_tr", "123456");
const users = await req("GET", "/api/users", admin.token);
const redaU = users.users.find(u => u.username === "reda_tr");
const ahmedU = users.users.find(u => u.username === "ahmed_tr");
check("الفنيان موجودان", !!redaU && !!ahmedU);

// أصناف الخلطة القياسية من الكتالوج
const catPpr = await req("GET", "/api/catalog?section=ppr", rep.token);
const catWhite = await req("GET", "/api/catalog?section=white", rep.token);
const find = (list, name, size) => (list.items || []).find(i => i.name === name && String(i.size) === size);
const tee50 = find(catPpr, "تي لحام", "50");
const pipe50 = find(catPpr, "مواسير أخضر ضغط 20 بار (سعر المتر)", "50");
const whitePipe = find(catWhite, "مواسير مواصفات امريكي (سعر المتر)", "م1بوصة4مللي");
check("تي لحام 50 سعره 125 ج", tee50 && tee50.price === 125, tee50 && `price=${tee50.price}`);
check("ماسورة 50 سعرها 177 ج", pipe50 && pipe50.price === 177, pipe50 && `price=${pipe50.price}`);
check("ماسورة أبيض سعرها 62 ج", whitePipe && whitePipe.price === 62, whitePipe && `price=${whitePipe.price}`);
async function addJob(techId, items) {
  const r = await req("POST", "/api/plumber-jobs", rep.token, { technicianId: techId, items });
  if (!r.ok) throw new Error(`job failed: ${JSON.stringify(r)}`);
  return r.job;
}
async function requestGift(techToken, key) {
  const r = await req("POST", "/api/gifts/request", techToken, { giftKey: key });
  if (!r.ok) throw new Error(`gift request ${key} failed: ${JSON.stringify(r)}`);
  return r.request;
}
async function approveGift(requestId) {
  const r = await req("POST", `/api/gifts/${requestId}/approve`, admin.token, {});
  if (!r.ok) throw new Error(`gift approve ${requestId} failed: ${JSON.stringify(r)}`);
}

// أ) تحت العتبة — رضا (مسحوبات صفر): الرحلة بسعرها الكامل 9,000
{
  const g = await req("GET", "/api/gifts", reda.token);
  const trip = (g.gifts || []).find(x => x.key === "trip_hurghada");
  check("رضا: الرحلة موجودة في الكتالوج", !!trip, JSON.stringify((g.gifts || []).map(x => x.key)));
  check("رضا: الرحلة معلنة 9,000 نقطة", trip && trip.points === 9000, trip && `points=${trip.points}`);
  check("رضا: الرحلة بسعرها الكامل 9,000 تحت العتبة", trip && trip.effective_points === 9000, trip && `effective=${trip.effective_points}`);
  check("رضا: العتبة لم تتحقق بعد", g.milestone && g.milestone.reached === false, JSON.stringify(g.milestone));
  topUp(redaU.id, 20000);
  const before = balance(redaU.id);
  const rq = await requestGift(reda.token, "trip_hurghada");
  check("رضا: طلب الرحلة بـ9,000 نقطة كاملة", rq.points_cost === 9000, `cost=${rq.points_cost}`);
  await approveGift(rq.id);
  check("رضا: اعتماد الرحلة خصم 9,000 بالظبط", approx(balance(redaU.id), before - 9000), `before=${before} after=${balance(redaU.id)}`);
}

// ب) فوق العتبة — أحمد: شغل بالخلطة القياسية = 600,884 ج مسحوبات
// تي لحام 50 ×2000 (200,000 مدفوع) + ماسورة 50 ×1000م (141,600) + ماسورة أبيض ×5100م (259,284)
// الأجرة: قطع 37,000 + مواسير 8,496 + أبيض 15,557.04 = 61,053.04
// النقاط: قطع 9,250 + مواسير 127.44 + أبيض 233.36 = 9,610.8 (≈16 نقطة/1,000 ج)
{
  const before = balance(ahmedU.id);
  const job = await addJob(ahmedU.id, [
    { catalogId: tee50.id, qty: 2000 },
    { catalogId: pipe50.id, qty: 1000 },
    { catalogId: whitePipe.id, qty: 5100 },
  ]);
  check("أحمد: أجرة الشغل 61,053.04", approx(job.laborTotal, 61053.04), `labor=${job.laborTotal}`);
  check("أحمد: نقاط الشغل 9,610.8 (≈16/1,000)", approx(job.points, 9610.8), `points=${job.points}`);
  check("أحمد: النقاط اتضافت لرصيده", approx(balance(ahmedU.id), before + 9610.8), `balance=${balance(ahmedU.id)}`);
  const g = await req("GET", "/api/gifts", ahmed.token);
  check("أحمد: العتبة تحققت (600,884)", g.milestone && g.milestone.reached === true && approx(g.milestone.cumulative, 600884), JSON.stringify(g.milestone));
  const eff = {};
  for (const x of (g.gifts || [])) eff[x.key] = x.effective_points;
  check("أحمد: الرحلة بنص النقط 4,500", eff.trip_hurghada === 4500, `effective=${eff.trip_hurghada}`);
  check("أحمد: هيلتي لسه بنص النقط 4,000", eff.hilti === 4000, `effective=${eff.hilti}`);
  check("أحمد: عمرة لسه بنص النقط 20,000", eff.umrah === 20000, `effective=${eff.umrah}`);
  check("أحمد: موتوسيكل لسه بنص النقط 22,000", eff.motorcycle === 22000, `effective=${eff.motorcycle}`);
  check("أحمد: مقص صغير لسه 120 (بلا مضاعفة)", eff.scissors_small === 120, `effective=${eff.scissors_small}`);
  check("أحمد: لحام كبيرة لسه 2,909 (بلا مضاعفة)", eff.welder_big === 2909, `effective=${eff.welder_big}`);
  topUp(ahmedU.id, 50000);
  const beforeT = balance(ahmedU.id);
  const rq = await requestGift(ahmed.token, "trip_hurghada");
  check("أحمد: طلب الرحلة بـ4,500", rq.points_cost === 4500, `cost=${rq.points_cost}`);
  await approveGift(rq.id);
  check("أحمد: اعتماد الرحلة خصم 4,500 بالظبط", approx(balance(ahmedU.id), beforeT - 4500), `after=${balance(ahmedU.id)}`);
  const row = db.prepare("SELECT points_cost FROM gift_requests WHERE user_id=? AND gift_key='trip_hurghada' AND status='approved'").get(ahmedU.id);
  check("سجل الرحلة يظهر 4,500 المخصومة فعلًا", row && row.points_cost === 4500, `cost=${row && row.points_cost}`);
}

// ج) حساب روني المختصر: 600,000 مسحوبات بالخلطة القياسية = 9,600 نقطة ≥ 9,000
{
  const earned = 600000 * 16 / 1000;
  check("600,000 × 16/1,000 = 9,600 نقطة", earned === 9600, `earned=${earned}`);
  check("9,600 ≥ 9,000 (سعر الرحلة الكامل)", earned >= 9000);
  check("9,600 − 9,000 = 600 زيادة", earned - 9000 === 600);
}

console.log(`\nالنتيجة: ${passed} ناجح / ${failed} فاشل`);
process.exit(failed ? 1 : 0);
