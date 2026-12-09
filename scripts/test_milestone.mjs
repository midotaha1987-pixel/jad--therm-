// اختبار مضاعفة الهدايا الكبيرة — روني 2026-11-29 «تمام كدا ثبت الدنيا»:
// بعد ما إجمالي مسحوبات السباك (قيمة البضاعة بعد خصم القسم: بولى 20%، أبيض/جوان 18%)
// يوصل 500,000 ج، الهدايا الكبيرة بس (هيلتي/عمرة/موتوسيكل) بنص النقط عند الاستبدال.
// الهدايا الصغيرة بنقطها الكاملة دائمًا. العتبة تراكمية مدى الحياة ودائمة.
// التشغيل (على قاعدة اختبار فقط — لا تستخدم قاعدة البيانات الحية):
//   DB_PATH=/tmp/jadmilestone/jadtherm.db PORT=3100 node server.js &
//   BASE_URL=http://localhost:3100 DB_PATH=/tmp/jadmilestone/jadtherm.db node scripts/test_milestone.mjs
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";

// عزل الاختبار: فنيّان جدد خاصان بهذه المجموعة فقط (نفس تجزئة كلمة السر في server.js:
// scrypt) — فلا تتأثر مسحوبات/نقاط هذه المجموعة بمجموعات أخرى ولا تؤثر فيها.
const SUITE_TAG = "ms";
function makeTech(username, name) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync("123456", salt, 64).toString("hex");
  return db.prepare("INSERT INTO users (username,name,role,password_hash,salt,company,address,phone) VALUES (?,?,?,?,?,?,?,?)")
    .run(username, name, "technician", hash, salt, "", "", "").lastInsertRowid;
}

const BASE = process.env.BASE_URL || "http://localhost:3100";
const DB_PATH = process.env.DB_PATH || "/tmp/jadmilestone/jadtherm.db";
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

console.log("== مضاعفة الهدايا الكبيرة بعد 500,000 مسحوبات ==");
console.log(`BASE=${BASE} DB=${DB_PATH}`);

const admin = await login("admin", "admin123");
const rep = await login("25253", "Gad sales2026");
const reda = await login("reda_ms", "123456");
const ahmed = await login("ahmed_ms", "123456");
const users = await req("GET", "/api/users", admin.token);
const redaU = users.users.find(u => u.username === "reda_ms");
const ahmedU = users.users.find(u => u.username === "ahmed_ms");
check("الفنيان موجودان", !!redaU && !!ahmedU);

// صنف ماسورة 50 (177 ج/م — المدفوع 141.6 ج/م بعد خصم البولى 20%)
const cat = await req("GET", "/api/catalog?section=ppr", rep.token);
const pipe50 = (cat.items || []).find(i => i.name === "مواسير أخضر ضغط 20 بار (سعر المتر)" && String(i.size) === "50");
check("صنف ماسورة 50 سعره 177 ج", pipe50 && pipe50.price === 177, pipe50 && `price=${pipe50.price}`);
async function addJob(techId, meters) {
  const r = await req("POST", "/api/plumber-jobs", rep.token, { technicianId: techId, items: [{ catalogId: pipe50.id, qty: meters }] });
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
async function rejectGift(requestId) {
  const r = await req("POST", `/api/gifts/${requestId}/reject`, admin.token, {});
  if (!r.ok) throw new Error(`gift reject ${requestId} failed: ${JSON.stringify(r)}`);
}

// أ) تحت العتبة — رضا (مسحوبات صفر): الكبيرة والصغيرة بالنقط الكاملة
{
  const g = await req("GET", "/api/gifts", reda.token);
  check("رضا: العتبة لم تتحقق بعد", g.milestone && g.milestone.reached === false && g.milestone.cumulative === 0, JSON.stringify(g.milestone));
  const hilti = (g.gifts || []).find(x => x.key === "hilti");
  const scissors = (g.gifts || []).find(x => x.key === "scissors_small");
  check("رضا: هيلتي بسعره الكامل 8000", hilti && hilti.effective_points === 8000, hilti && `effective=${hilti.effective_points}`);
  check("رضا: مقص صغير 120", scissors && scissors.effective_points === 120, scissors && `effective=${scissors.effective_points}`);
  topUp(redaU.id, 20000);
  const before = balance(redaU.id);
  const rqH = await requestGift(reda.token, "hilti");
  check("رضا: طلب هيلتي بـ8000 نقطة كاملة", rqH.points_cost === 8000, `cost=${rqH.points_cost}`);
  await approveGift(rqH.id);
  check("رضا: اعتماد الهيلتي خصم 8000 بالظبط", approx(balance(redaU.id), before - 8000), `before=${before} after=${balance(redaU.id)}`);
  const rqS = await requestGift(reda.token, "scissors_small");
  check("رضا: طلب مقص صغير بـ120", rqS.points_cost === 120, `cost=${rqS.points_cost}`);
  const beforeS = balance(redaU.id);
  await approveGift(rqS.id);
  check("رضا: اعتماد المقص خصم 120 بالظبط", approx(balance(redaU.id), beforeS - 120), `after=${balance(redaU.id)}`);
}

// ب) فوق العتبة — أحمد: شغل 4000 متر ماسورة 50 = 566,400 ج مسحوبات
{
  const job = await addJob(ahmedU.id, 4000);
  // الأجرة = 177×0.8×6%×4000 = 33,984 (الوحدة 8.496 تُعرض 8.50 لكن الإجمالي على غير المقرّب)
  check("أحمد: شغل 4000 متر", job && job.laborTotal === 33984, `labor=${job && job.laborTotal}`);
  const g = await req("GET", "/api/gifts", ahmed.token);
  check("أحمد: العتبة تحققت (566,400)", g.milestone && g.milestone.reached === true && approx(g.milestone.cumulative, 566400), JSON.stringify(g.milestone));
  const eff = {};
  for (const x of (g.gifts || [])) eff[x.key] = x.effective_points;
  check("أحمد: هيلتي بنص النقط 4000", eff.hilti === 4000, `effective=${eff.hilti}`);
  check("أحمد: عمرة بنص النقط 20000", eff.umrah === 20000, `effective=${eff.umrah}`);
  check("أحمد: موتوسيكل بنص النقط 22000", eff.motorcycle === 22000, `effective=${eff.motorcycle}`);
  check("أحمد: مقص صغير لسه 120 (بلا مضاعفة)", eff.scissors_small === 120, `effective=${eff.scissors_small}`);
  check("أحمد: لحام كبيرة لسه 2909 (بلا مضاعفة)", eff.welder_big === 2909, `effective=${eff.welder_big}`);
  topUp(ahmedU.id, 50000);
  let before = balance(ahmedU.id);
  const rqH = await requestGift(ahmed.token, "hilti");
  check("أحمد: طلب هيلتي بـ4000", rqH.points_cost === 4000, `cost=${rqH.points_cost}`);
  await approveGift(rqH.id);
  check("أحمد: اعتماد الهيلتي خصم 4000 بالظبط", approx(balance(ahmedU.id), before - 4000), `after=${balance(ahmedU.id)}`);
  before = balance(ahmedU.id);
  const rqU = await requestGift(ahmed.token, "umrah");
  check("أحمد: طلب عمرة بـ20000", rqU.points_cost === 20000, `cost=${rqU.points_cost}`);
  await approveGift(rqU.id);
  check("أحمد: اعتماد العمرة خصم 20000 بالظبط", approx(balance(ahmedU.id), before - 20000), `after=${balance(ahmedU.id)}`);
  before = balance(ahmedU.id);
  const rqM = await requestGift(ahmed.token, "motorcycle");
  check("أحمد: طلب موتوسيكل بـ22000", rqM.points_cost === 22000, `cost=${rqM.points_cost}`);
  await approveGift(rqM.id);
  check("أحمد: اعتماد الموتوسيكل خصم 22000 بالظبط", approx(balance(ahmedU.id), before - 22000), `after=${balance(ahmedU.id)}`);
  before = balance(ahmedU.id);
  const rqS = await requestGift(ahmed.token, "scissors_small");
  check("أحمد: طلب مقص صغير بـ120 حتى فوق العتبة", rqS.points_cost === 120, `cost=${rqS.points_cost}`);
  await approveGift(rqS.id);
  check("أحمد: اعتماد المقص خصم 120 بالظبط", approx(balance(ahmedU.id), before - 120), `after=${balance(ahmedU.id)}`);
  // سجل الاستبدال يظهر النقط المخصومة فعلًا
  const row = db.prepare("SELECT points_cost FROM gift_requests WHERE user_id=? AND gift_key='hilti' AND status='approved'").get(ahmedU.id);
  check("سجل الهيلتي يظهر 4000 المخصومة فعلًا", row && row.points_cost === 4000, `cost=${row && row.points_cost}`);
}

// ج) حد العتبة بالظبط — رضا: 3531 متر = 499,989.6 (تحت) ثم +1 متر = 500,131.2 (فوق)
// الأجرة الكلية هنا ~30,022 ج فقط — لو العتبة كانت على الأجرة بدل المسحوبات لما تحققت أبدًا
{
  await addJob(redaU.id, 3531);
  let g = await req("GET", "/api/gifts", reda.token);
  check("رضا: 3531 متر = 499,989.6 تحت العتبة", g.milestone && g.milestone.reached === false && approx(g.milestone.cumulative, 499989.6), JSON.stringify(g.milestone));
  const rqH1 = await requestGift(reda.token, "hilti");
  check("رضا تحت العتبة: هيلتي بـ8000 كاملة", rqH1.points_cost === 8000, `cost=${rqH1.points_cost}`);
  await rejectGift(rqH1.id);
  await addJob(redaU.id, 1);
  g = await req("GET", "/api/gifts", reda.token);
  check("رضا: +1 متر = 500,131.2 فوق العتبة", g.milestone && g.milestone.reached === true && approx(g.milestone.cumulative, 500131.2), JSON.stringify(g.milestone));
  const rqH2 = await requestGift(reda.token, "hilti");
  check("رضا فوق العتبة: هيلتي بـ4000", rqH2.points_cost === 4000, `cost=${rqH2.points_cost}`);
  const before = balance(redaU.id);
  await approveGift(rqH2.id);
  check("رضا: اعتماد الهيلتي فوق العتبة خصم 4000", approx(balance(redaU.id), before - 4000), `after=${balance(redaU.id)}`);
}

console.log(`\nالنتيجة: ${passed} ناجح / ${failed} فاشل`);
process.exit(failed ? 1 : 0);
