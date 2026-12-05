// اختبار بحث الكوبونات اللحظي (Rony 2026-12-05): اكتب جزء من رقم الكوبون أو اسم صاحبه
// أو تليفونه والكوبونات الشبهه تظهر علطول.
// جزآن: (1) سيرفر GET /api/coupons?q= — يطابق جزء من الكود أو اسم المالك أو تليفونه
// أو المنتج؛ (2) دالة couponMatchScore في public/app.js (تُقرأ من الملف نفسه).
// التشغيل (على قاعدة اختبار فقط — لا تستخدم قاعدة البيانات الحية):
//   DB_PATH=/tmp/jadcpsearch/jadtherm.db PORT=3105 node server.js ;
//   BASE_URL=http://localhost:3105 DB_PATH=/tmp/jadcpsearch/jadtherm.db node scripts/test_coupon_search.mjs
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:3105";
const DB_PATH = process.env.DB_PATH || "/tmp/jadcpsearch/jadtherm.db";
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
  return r.token;
}

// --- الجزء 1: السيرفر ---
const adminTok = await login("admin", "admin123");
// سباك اختبار + كوبون مرسل له
const mk = db.prepare("INSERT INTO users (username,name,role,password_hash,salt,phone) VALUES (?,?,?,?,?,?)");
if (!db.prepare("SELECT id FROM users WHERE username='cptest'").get())
  mk.run("cptest", "أحمد السيد", "technician", "x", "s", "01511112222");
const ahmed = db.prepare("SELECT * FROM users WHERE username='cptest'").get();
const c500 = db.prepare("SELECT * FROM coupons WHERE code='GAD-P-500-0007'").get();
if (c500 && c500.owner_id !== ahmed.id)
  db.prepare("UPDATE coupons SET owner_id=? WHERE id=?").run(ahmed.id, c500.id);

let r = await req("GET", "/api/coupons?q=500-0007&limit=500", adminTok);
check("جزء من الرقم: 500-0007 يلاقي البولي والأبيض", r.ok && r.coupons.length === 2 && r.coupons.every(c => c.code.endsWith("500-0007")), JSON.stringify((r.coupons || []).map(c => c.code)));
check("الرد فيه اسم المالك", r.coupons.every(c => "owner_name" in c));
r = await req("GET", "/api/coupons?q=0007&limit=500", adminTok);
check("0007 يلاقي الـ6 كوبونات (W/P × 200/300/500)", r.ok && r.coupons.length === 6, `got ${(r.coupons || []).length}`);
r = await req("GET", "/api/coupons?q=أحمد&limit=500", adminTok);
check("بحث بالاسم يلاقي كوبون أحمد", r.ok && r.coupons.some(c => c.code === "GAD-P-500-0007"), JSON.stringify((r.coupons || []).map(c => c.code)));
check("بحث بالاسم يجيب اسم المالك في الرد", r.coupons.some(c => c.owner_name === "أحمد السيد"));
r = await req("GET", "/api/coupons?q=01511112222&limit=500", adminTok);
check("بحث بالتليفون يلاقي كوبون أحمد", r.ok && r.coupons.some(c => c.code === "GAD-P-500-0007"));
r = await req("GET", "/api/coupons?q=ZZZ999&limit=500", adminTok);
check("بحث بلا نتائج يرجع قايمة فاضية", r.ok && r.coupons.length === 0);
r = await req("GET", "/api/coupons?q=500-0007&status=disabled&limit=500", adminTok);
check("بحث + فلتر حالة مع بعض", r.ok && r.coupons.every(c => c.status === "disabled"));

// --- الجزء 2: دالة المطابقة في الواجهة (من public/app.js نفسه) ---
const src = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
function extract(fnName) {
  const i = src.indexOf(`function ${fnName}(`);
  if (i < 0) throw new Error(`function ${fnName} not found in public/app.js`);
  let depth = 0, j = src.indexOf("{", i);
  for (; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") { depth--; if (!depth) break; }
  }
  return src.slice(i, j + 1);
}
const normDigits = eval(`(${extract("normDigits").replace("function normDigits", "function")})`);
const canonPhone = eval(`(${extract("canonPhone").replace("function canonPhone", "function")})`);
const couponMatchScore = eval(`(${extract("couponMatchScore").replace("function couponMatchScore", "function")})`);
const c1 = { code: "GAD-P-500-0007", owner_name: "أحمد السيد", owner_phone: "01511112222", product: "كوبون بولي 500" };
const c2 = { code: "GAD-W-500-0007", owner_name: "روني — الأدمن", owner_phone: "01559558978", product: "كوبون أبيض 500" };
check("واجهة: جزء من الرقم يطابق", couponMatchScore(c1, "500-0007") === 0);
check("واجهة: اسم يبدأ بالبحث", couponMatchScore(c1, "أحمد") === 1);
check("واجهة: تليفون", couponMatchScore(c1, "0151111") === 2);
check("واجهة: اسم يحتوي البحث", couponMatchScore(c1, "السيد") === 3);
check("واجهة: مفيش تطابق", couponMatchScore(c1, "محمد") === -1);
const ranked = [c2, c1].map(x => [couponMatchScore(x, "أحمد"), x]).filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]);
check("واجهة: كوبون أحمد يطلع قبل غيره", ranked.length === 1 && ranked[0][1] === c1);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
