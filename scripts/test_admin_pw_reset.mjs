// اختبار إعادة تعيين باسورد أي مستخدم — أدمن فقط، مربوط برقم التليفون (Rony 2026-12-05):
// POST /api/users/:id/password — الباسورد الجديدة 6 أحرف على الأقل؛ الرقم المدخل لازم
// يطابق الرقم المسجل للمستخدم (بآخر 9 أرقام: يقبل 01 / +20 / 20)؛ لو مفيش رقم مسجل،
// الرقم المدخل بيتسجل. غير الأدمن مرفوض (403). الباسورد القديمة بتموت بعد التغيير.
// التشغيل (على قاعدة اختبار فقط — لا تستخدم قاعدة البيانات الحية):
//   DB_PATH=/tmp/jadpwreset/jadtherm.db PORT=3101 node server.js ;
//   BASE_URL=http://localhost:3101 DB_PATH=/tmp/jadpwreset/jadtherm.db node scripts/test_admin_pw_reset.mjs
import { DatabaseSync } from "node:sqlite";

const BASE = process.env.BASE_URL || "http://localhost:3101";
const DB_PATH = process.env.DB_PATH || "/tmp/jadpwreset/jadtherm.db";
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

const adminTok = await login("admin", "admin123");
// مستخدم اختبار برقم مسجل + مستخدم اختبار من غير رقم
const mk = (username, name, role, password, phone) => db.prepare(
  "INSERT INTO users (username,name,role,password_hash,salt,phone) VALUES (?,?,?,?,?,?)"
).run(username, name, role, "x", "s", phone);
const has = (u) => db.prepare("SELECT id FROM users WHERE username=?").get(u);
if (!has("pwtest1")) mk("pwtest1", "مستخدم برقم", "technician", "oldpass1", "01012345678");
if (!has("pwtest2")) mk("pwtest2", "مستخدم بلا رقم", "merchant", "oldpass2", "");
const u1 = db.prepare("SELECT * FROM users WHERE username='pwtest1'").get();
const u2 = db.prepare("SELECT * FROM users WHERE username='pwtest2'").get();
// ثبت باسوردات معروفة للمستخدمين (السيد خزن hash وهمي فوق)
import crypto from "node:crypto";
const hp = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString("hex");
for (const [u, pw] of [[u1, "oldpass1"], [u2, "oldpass2"]]) {
  const salt = crypto.randomBytes(16).toString("hex");
  db.prepare("UPDATE users SET password_hash=?, salt=? WHERE id=?").run(hp(pw, salt), salt, u.id);
}
const u1Tok = await login("pwtest1", "oldpass1");

// 1) رقم غلط → 400 والباسورد القديمة لسه شغالة
let r = await req("POST", `/api/users/${u1.id}/password`, adminTok, { password: "newpass1", phone: "01099999999" });
check("رقم غلط مرفوض", r.status === 400 && /مطابق/.test(r.error || ""), JSON.stringify(r));
check("الباسورد القديمة لسه شغالة بعد الرفض", (await req("POST", "/api/auth/login", null, { username: "pwtest1", password: "oldpass1" })).ok === true);

// 2) الرقم بصيغة +20 يتقبل (نفس آخر 9 أرقام)
r = await req("POST", `/api/users/${u1.id}/password`, adminTok, { password: "newpass1", phone: "+201012345678" });
check("الرقم بصيغة +20 يتقبل", r.status === 200 && r.ok === true, JSON.stringify(r));
check("الدخول بالباسورد الجديدة يشتغل", (await req("POST", "/api/auth/login", null, { username: "pwtest1", password: "newpass1" })).ok === true);
check("الدخول بالباسورد القديمة يفشل", (await req("POST", "/api/auth/login", null, { username: "pwtest1", password: "oldpass1" })).ok !== true);

// 3) باسورد قصيرة → 400
r = await req("POST", `/api/users/${u1.id}/password`, adminTok, { password: "123", phone: "01012345678" });
check("باسورد قصيرة مرفوضة", r.status === 400, JSON.stringify(r));

// 4) من غير رقم → 400
r = await req("POST", `/api/users/${u1.id}/password`, adminTok, { password: "newpass9" });
check("من غير رقم مرفوض", r.status === 400, JSON.stringify(r));

// 5) مستخدم بلا رقم مسجل: الرقم المدخل بيتسجل والباسورد بتتغير
r = await req("POST", `/api/users/${u2.id}/password`, adminTok, { password: "newpass2", phone: "01511112222" });
check("بلا رقم مسجل: التغيير ينجح", r.status === 200 && r.ok === true, JSON.stringify(r));
check("الرقم اتسجل للمستخدم", db.prepare("SELECT phone FROM users WHERE id=?").get(u2.id).phone === "01511112222");
check("الدخول بالباسورد الجديدة يشتغل", (await req("POST", "/api/auth/login", null, { username: "pwtest2", password: "newpass2" })).ok === true);

// 6) غير الأدمن مرفوض
r = await req("POST", `/api/users/${u1.id}/password`, u1Tok, { password: "hacked1", phone: "01012345678" });
check("غير الأدمن مرفوض (403)", r.status === 403, JSON.stringify(r));

// 7) مستخدم مش موجود → 404
r = await req("POST", "/api/users/999999/password", adminTok, { password: "newpass1", phone: "01012345678" });
check("مستخدم مش موجود 404", r.status === 404, JSON.stringify(r));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
