// سباكك — full verification against a SCRATCH server only.
// Run: DB_PATH=/tmp/sabbak-test5/jadtherm.db PORT=3100 node server.js &
//      BASE_URL=http://localhost:3100 ADMIN_PW=<pw> node scripts/test_sabbak.mjs
// ADMIN_PW is required (env only — never in source): the demo lock, priced
// offers, certificates and the rating-confirm step all need the admin token.
// Telegram push (section Z) needs the scratch server booted with:
//   SABBAK_TELEGRAM_API_BASE=http://localhost:3199 SABBAK_TELEGRAM_BOT_TOKEN=testtok SABBAK_TELEGRAM_ADMIN_CHAT_ID=1659677015
// (the test file itself runs the mock Telegram endpoint on :3199). For the
// env-unset no-op checks, boot a SECOND scratch server WITHOUT those
// vars and pass BASE_URL2=http://localhost:<port2> to the test run.
// Migration proof (2026-12-09): to exercise the startup migration against
// OLD data, pre-seed the scratch DB from the OLD seed first —
//   node /tmp/preseed-old-sabbak.mjs /tmp/sabbak-test5/jadtherm.db
// (inserts all 51 plumbers + 53 photos with id 16 as «طارق حالوة سباك»
// and the 8 founders badge=pending), then boot the server on it. The
// tests then verify the corrected name + 10 approved founders. A second
// boot + re-check of /api/sabbak/plumbers + /api/sabbak/featured proves
// the migration is idempotent (its WHERE clauses match 0 rows twice).
import fs from "node:fs";
import crypto from "node:crypto";
import http from "node:http";
// Checks the NEW honest behavior (2026-12-09): تأسيس estimates null, offers
// require a price, demo endpoints admin-gated, SBK certificates on تأسيس-done
// only, rating needs the plumber confirm flag, public portfolio titles carry
// no customer names, support number is the public 01010868406 tel link.
const BASE = process.env.BASE_URL || "http://localhost:3100";
const BASE2 = process.env.BASE_URL2 || "";
const ADMIN_PW = process.env.ADMIN_PW || "";
if (!ADMIN_PW) { console.error("ADMIN_PW env required"); process.exit(2); }
const RONY = "01063563812";
let passed = 0, failed = 0;
const fails = [];
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`  ✅ ${name}`); }
  else { failed++; fails.push(name); console.log(`  ❌ ${name} ${extra}`); }
}
async function req(method, path, token, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let j = {};
  try { j = JSON.parse(text); } catch { j = { _raw: text }; }
  return { status: r.status, raw: text, ...j };
}
async function req2(method, path, token, body) {
  const r = await fetch(BASE2 + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let j = {};
  try { j = JSON.parse(text); } catch { j = { _raw: text }; }
  return { status: r.status, raw: text, ...j };
}

// ---- TG mock (Telegram push, Rony 2026-12-09 17:26): a local stand-in
// for api.telegram.org. The scratch server must be booted with:
//   SABBAK_TELEGRAM_API_BASE=http://localhost:3199 SABBAK_TELEGRAM_BOT_TOKEN=testtok SABBAK_TELEGRAM_ADMIN_CHAT_ID=1659677015
// The mock records every sendMessage POST (path + parsed body) so the
// tests prove a push fired — and prove what it did NOT contain. A second
// scratch server booted WITHOUT those vars (BASE_URL2) proves the no-op.
const TG_PORT = 3199;
const tgHits = [];
const tgMock = http.createServer((rq, rs) => {
  let b = "";
  rq.on("data", (c) => { b += c; });
  rq.on("end", () => {
    let j = {};
    try { j = JSON.parse(b); } catch { /* ignore */ }
    tgHits.push({ path: rq.url, body: j });
    rs.writeHead(200, { "Content-Type": "application/json" });
    rs.end(JSON.stringify({ ok: true, result: { message_id: tgHits.length } }));
  });
});
await new Promise((res) => tgMock.listen(TG_PORT, res));
const hasJad = (s) => String(s).includes("جاد");
const hasRony = (s) => String(s).includes(RONY);
const hasWa = (s) => String(s).includes("wa.me");
const fullPhoneRe = /\b01[0-9]{9}\b/;
const maskedRe = /^\d{3}••••••\d{2}$/;

console.log("== سباكك — verification ==");
console.log(`BASE=${BASE}`);

// ---- A. Roster: exactly 21, core-first, masked, no leaks ----
const roster = await req("GET", "/api/sabbak/plumbers");
check("roster 200 + ok", roster.status === 200 && roster.ok === true, `status=${roster.status}`);
check("roster count exactly 21", roster.count === 21 && roster.plumbers?.length === 21, `count=${roster.count}`);
const CORE = new Set([2, 3, 5, 16, 23, 33, 35, 38, 44, 46]);
const first10 = (roster.plumbers || []).slice(0, 10).map((p) => p.id);
check("first 10 are the Jad-core 10", first10.length === 10 && first10.every((id) => CORE.has(id)), `first10=${first10}`);
const names = (roster.plumbers || []).map((p) => p.name);
check("no Ibrahim Shehab in roster", !names.some((n) => n.includes("شهاب")));
check("no bench id 1 (محمد فرج) in roster", !((roster.plumbers || []).some((p) => p.id === 1)));
let maskedOk = true, leakFree = true;
for (const p of roster.plumbers || []) {
  if (p.phone_masked !== null && !maskedRe.test(p.phone_masked)) maskedOk = false;
  if (p.phone !== undefined) leakFree = false;
}
check("all roster phones masked-or-null, no raw phone field", maskedOk && leakFree);
check("roster body: no جاد", !hasJad(roster.raw));
check("roster body: no Rony number", !hasRony(roster.raw));
check("roster body: no wa.me", !hasWa(roster.raw));
check("roster body: no 11-digit phone", !fullPhoneRe.test(roster.raw));

// ---- B. Bench profiles 404 ----
for (const id of [47, 1, 999]) {
  const r = await req("GET", `/api/sabbak/plumbers/${id}`);
  check(`bench/unknown profile ${id} → 404`, r.status === 404, `status=${r.status}`);
}

// ---- C. Visible profile ----
const prof = await req("GET", "/api/sabbak/plumbers/2");
check("profile 2 → 200 رضا رمضان", prof.status === 200 && prof.plumber?.name === "رضا رمضان", `status=${prof.status} name=${prof.plumber?.name}`);
check("profile 2 masked phone 010••••••74", prof.plumber?.phone_masked === "010••••••74", `got=${prof.plumber?.phone_masked}`);
check("profile 2 photos_count 35", prof.plumber?.photos_count === 35, `got=${prof.plumber?.photos_count}`);
check("profile body: no جاد / Rony / wa.me / full phone",
  !hasJad(prof.raw) && !hasRony(prof.raw) && !hasWa(prof.raw) && !fullPhoneRe.test(prof.raw));

// ---- D. Estimates ----
// تأسيس: NO numeric range any more — null + «السعر بعد المعاينة».
for (const body of [
  { job_type: "tasiss", bathrooms: 1, nature: "new" },
  { job_type: "tasiss", bathrooms: 1, nature: "update" },
  { job_type: "tasiss", bathrooms: 1 },
  { job_type: "tasiss", bathrooms: 2 },
  { job_type: "tasiss", bathrooms: 3 },
]) {
  const e = await req("POST", "/api/sabbak/estimate", null, body);
  check(`estimate tasiss/${body.bathrooms}/${body.nature || "-"} → null`,
    e.status === 200 && e.min === null && e.max === null && e.label === "السعر بعد المعاينة",
    `got min=${e.min} max=${e.max} label=${e.label}`);
}
// تشطيب: «بعد المعاينة» زي التأسيس (قرار روني 2026-12-09) — لا نطاق رقمي.
const estTash = await req("POST", "/api/sabbak/estimate", null, { job_type: "tashteeb", bathrooms: 2 });
check("estimate tashteeb/2 → null + «السعر بعد المعاينة» (Rony 2026-12-09)",
  estTash.status === 200 && estTash.min === null && estTash.max === null && estTash.label === "السعر بعد المعاينة",
  `got min=${estTash.min} max=${estTash.max} label=${estTash.label}`);
for (const jt of ["syana", "tasreeb"]) {
  const e = await req("POST", "/api/sabbak/estimate", null, { job_type: jt, bathrooms: 1 });
  check(`estimate ${jt} → null + «السعر بعد المعاينة»`,
    e.status === 200 && e.min === null && e.max === null && e.label === "السعر بعد المعاينة",
    `got min=${e.min} max=${e.max} label=${e.label}`);
}

// ---- E. Booking lifecycle (admin token first — the demo is locked) ----
const un = await req("POST", "/api/sabbak/admin/unlock", null, { password: ADMIN_PW });
check("admin unlock right password → token", un.status === 200 && un.ok && !!un.token, `status=${un.status}`);
const adminTok = un.token || "";
const rq1 = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل اختبار", job_type: "tasiss", area: "المحلة الكبرى",
  timing: "في أقرب وقت", description: "تأسيس شقة — حمامين", bathrooms: 2,
});
check("request tasiss created + estimate null (no more ranges)",
  rq1.status === 200 && rq1.ok && rq1.estimate_min === null && rq1.estimate_max === null,
  `status=${rq1.status} est=${rq1.estimate_min}–${rq1.estimate_max}`);
const rqS = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل صيانة", job_type: "syana", description: "حنفية بتنقط",
});
check("request syana stored with null estimate",
  rqS.status === 200 && rqS.estimate_min === null && rqS.estimate_max === null,
  `status=${rqS.status} est=${rqS.estimate_min}–${rqS.estimate_max}`);
const open = await req("GET", "/api/sabbak/open-requests");
check("open-requests lists the new requests",
  open.status === 200 && open.requests?.some((r) => r.id === rq1.id) && open.requests?.some((r) => r.id === rqS.id));
const badOffer = await req("POST", "/api/sabbak/offers", adminTok, { request_id: rq1.id, plumber_id: 5, message: "أنا أجي", price: 5000 });
check("offer from non-demo plumber (admin token) → 403", badOffer.status === 403, `status=${badOffer.status}`);
const noTokOffer = await req("POST", "/api/sabbak/offers", null, { request_id: rq1.id, plumber_id: 2, message: "أجي أعاين", price: 5000 });
check("offer without admin token → 401 (demo locked)", noTokOffer.status === 401, `status=${noTokOffer.status}`);
const noPriceOffer = await req("POST", "/api/sabbak/offers", adminTok, { request_id: rq1.id, plumber_id: 2, message: "أجي أعاين" });
check("offer without price → 400", noPriceOffer.status === 400, `status=${noPriceOffer.status}`);
const zeroPriceOffer = await req("POST", "/api/sabbak/offers", adminTok, { request_id: rq1.id, plumber_id: 2, message: "أجي أعاين", price: 0 });
check("offer with price 0 → 400", zeroPriceOffer.status === 400, `status=${zeroPriceOffer.status}`);
const offer = await req("POST", "/api/sabbak/offers", adminTok, { request_id: rq1.id, plumber_id: 2, message: "أجي أعاين بكرة إن شاء الله", price: 8000, duration_days: 3, material: "مواسير بولي معزولة" });
check("offer from demo plumber (Reda) with price created", offer.status === 200 && offer.ok && offer.id, `status=${offer.status}`);
const offer2 = await req("POST", "/api/sabbak/offers", adminTok, { request_id: rq1.id, plumber_id: 2, message: "عرض تاني أرخص", price: 5000 });
check("second offer with lower price created", offer2.status === 200 && offer2.ok && offer2.id, `status=${offer2.status}`);
const q = await req("POST", `/api/sabbak/offers/${offer.id}/questions`, null, { question: "السعر كام تقريباً؟" });
check("customer question on offer created", q.status === 200 && q.ok && q.id, `status=${q.status}`);
const badAns = await req("POST", `/api/sabbak/offers/${offer.id}/answer`, adminTok, { answer: "بعد المعاينة" });
check("answer without question_id → 400", badAns.status === 400, `status=${badAns.status}`);
const ans = await req("POST", `/api/sabbak/offers/${offer.id}/answer`, adminTok, { question_id: q.id, answer: "السعر بعد المعاينة" });
check("answer with question_id → ok", ans.status === 200 && ans.ok, `status=${ans.status}`);
const noTokAns = await req("POST", `/api/sabbak/offers/${offer.id}/answer`, null, { question_id: q.id, answer: "x" });
check("answer without admin token → 401", noTokAns.status === 401, `status=${noTokAns.status}`);
const mine = await req("GET", `/api/sabbak/requests?token=${encodeURIComponent(rq1.token)}`);
const myRq = (mine.requests || []).find((r) => r.id === rq1.id);
check("my requests show offers + Q&A",
  !!myRq && myRq.offers?.length === 2 && myRq.offers[1].questions?.[0]?.answer === "السعر بعد المعاينة");
check("offers sorted by price ascending (cheapest first)",
  !!myRq && myRq.offers?.[0]?.price === 5000 && myRq.offers?.[1]?.price === 8000,
  `got ${myRq?.offers?.map((o) => o.price)}`);
check("offer carries price + duration + material",
  !!myRq && myRq.offers?.[1]?.duration_days === 3 && myRq.offers?.[1]?.material === "مواسير بولي معزولة");
const choose = await req("POST", `/api/sabbak/requests/${rq1.id}/choose`, null, { offer_id: offer.id, token: rq1.token });
check("choose offer → booking created", choose.status === 200 && choose.ok && choose.booking_id && choose.booking_token, `status=${choose.status}`);
const bkList = await req("GET", `/api/sabbak/bookings?token=${encodeURIComponent(choose.booking_token)}`);
check("my bookings list the new booking", bkList.status === 200 && bkList.bookings?.some((b) => b.id === choose.booking_id));
const earlyRate = await req("POST", `/api/sabbak/bookings/${choose.booking_id}/rate`, null, { stars: 5, token: choose.booking_token });
check("rate before done → 400", earlyRate.status === 400, `status=${earlyRate.status}`);
const noTokDone = await req("POST", `/api/sabbak/bookings/${choose.booking_id}/status`, null, { status: "done", rating_confirmed: true });
check("mark done without admin token → 401 (demo locked)", noTokDone.status === 401, `status=${noTokDone.status}`);
const noConfirmDone = await req("POST", `/api/sabbak/bookings/${choose.booking_id}/status`, adminTok, { status: "done" });
check("mark done without rating confirm → 400", noConfirmDone.status === 400, `status=${noConfirmDone.status}`);
const done = await req("POST", `/api/sabbak/bookings/${choose.booking_id}/status`, adminTok, { status: "done", rating_confirmed: true });
check("mark booking done (admin + confirm) → ok", done.status === 200 && done.ok, `status=${done.status}`);
check("تأسيس done issues certificate SBK-1001",
  done.certificate?.certificate_no === "SBK-1001" && String(done.certificate?.coverage || "").includes("ضمان 50 سنة على التأسيس"),
  `got ${JSON.stringify(done.certificate)}`);
const bkAfter = await req("GET", `/api/sabbak/bookings?token=${encodeURIComponent(choose.booking_token)}`);
const bkDone = (bkAfter.bookings || []).find((b) => b.id === choose.booking_id);
check("customer booking shows certificate + rating_prompted=1",
  !!bkDone && bkDone.certificate?.certificate_no === "SBK-1001" && bkDone.rating_prompted === 1,
  `got cert=${bkDone?.certificate?.certificate_no} prompted=${bkDone?.rating_prompted}`);
const rate = await req("POST", `/api/sabbak/bookings/${choose.booking_id}/rate`, null, { stars: 5, comment: "شغل ممتاز", token: choose.booking_token });
check("rate after done → ok", rate.status === 200 && rate.ok, `status=${rate.status}`);
const profAfter = await req("GET", "/api/sabbak/plumbers/2");
check("profile shows the saved 5-star rating",
  profAfter.status === 200 && (profAfter.ratings || []).some((r) => r.stars === 5 && r.comment === "شغل ممتاز"));

// ---- E2. صيانة done → NO certificate (تأسيس only) ----
const bkS = await req("POST", "/api/sabbak/bookings", null, { plumber_id: 2, customer_name: "عميل صيانة", job_type: "syana", area: "المحلة الكبرى", notes: "حنفية بتنقط" });
check("syana booking created", bkS.status === 200 && bkS.ok && bkS.id, `status=${bkS.status}`);
const doneS = await req("POST", `/api/sabbak/bookings/${bkS.id}/status`, adminTok, { status: "done", rating_confirmed: true });
check("syana done → ok but NO certificate", doneS.status === 200 && doneS.ok && !doneS.certificate, `got ${JSON.stringify(doneS.certificate)}`);
const certsList = await req("GET", "/api/sabbak/admin/certificates", adminTok);
check("admin certificates list has exactly the one تأسيس cert",
  certsList.status === 200 && certsList.certificates?.length === 1 && certsList.certificates[0].certificate_no === "SBK-1001",
  `got ${JSON.stringify(certsList.certificates?.map((c) => c.certificate_no))}`);
const noTokCerts = await req("GET", "/api/sabbak/admin/certificates");
check("admin certificates without token → 401", noTokCerts.status === 401, `status=${noTokCerts.status}`);

// ---- F. Support FAQ vs leak escalation ----
const faq = await req("POST", "/api/sabbak/support", null, { question: "الضمان بيغطي إيه؟" });
check("FAQ ضمان → auto-answer, not escalated",
  faq.status === 200 && faq.escalated === false && String(faq.answer || "").includes("50 سنة على التأسيس"),
  `escalated=${faq.escalated} answer=${String(faq.answer || "").slice(0, 40)}`);
const leakQ = await req("POST", "/api/sabbak/support", null, { question: "عندي تسريب في حيطة الحمام" });
check("leak question → escalated to admin", leakQ.status === 200 && leakQ.escalated === true, `escalated=${leakQ.escalated}`);
const leak = await req("POST", "/api/sabbak/leak-detection", null, { name: "عميل تسريب", description: "رشح في حيطة الحمام" });
check("leak-detection request → ok, area الشعبية",
  leak.status === 200 && leak.ok && leak.area === "المحلة الكبرى – الشعبية", `status=${leak.status} area=${leak.area}`);
const priceFaq = await req("POST", "/api/sabbak/support", null, { question: "السعر كام؟" });
check("FAQ سعر → no numeric range promised, price after inspection",
  priceFaq.status === 200 && !String(priceFaq.answer || "").includes("نطاق تقديري") && String(priceFaq.answer || "").includes("بعد المعاينة"),
  `answer=${String(priceFaq.answer || "").slice(0, 60)}`);
check("support response carries public service number 01010868406",
  faq.support_phone === "01010868406" && priceFaq.support_phone === "01010868406",
  `got ${faq.support_phone}`);
const threads = await req("GET", `/api/sabbak/support?token=${encodeURIComponent(leak.token)}`);
check("support thread visible to customer", threads.status === 200 && threads.threads?.length >= 1);

// ---- G. Admin overview + office CRUD (token from section E) ----
const wrongPw = await req("POST", "/api/sabbak/admin/unlock", null, { password: "غلط" });
check("admin unlock wrong password → 401", wrongPw.status === 401, `status=${wrongPw.status}`);
const noTok = await req("GET", "/api/sabbak/admin/overview");
check("admin overview without token → 401", noTok.status === 401, `status=${noTok.status}`);
{
  const ov = await req("GET", "/api/sabbak/admin/overview", adminTok);
  const c = ov.counts || {};
  check("overview counts 52/21/31/10 core/53 photos",
    ov.status === 200 && c.plumbers === 52 && c.visible_plumbers === 21 && c.hidden_plumbers === 31 && c.jad_core === 10 && c.portfolio_photos === 53,
    `got ${JSON.stringify(c)}`);
  const admPl = await req("GET", "/api/sabbak/admin/plumbers", adminTok);
  check("admin plumber list = 52 rows with full phones",
    admPl.status === 200 && admPl.plumbers?.length === 52 && admPl.plumbers?.some((p) => fullPhoneRe.test(String(p.phone || ""))),
    `count=${admPl.plumbers?.length}`);
  const admSup = await req("GET", "/api/sabbak/admin/support", adminTok);
  check("admin support inbox has leak threads",
    admSup.status === 200 && admSup.threads?.some((t) => t.kind === "leak_detection"));
  const tk = await req("POST", "/api/sabbak/admin/office-tasks", adminTok, { role: "rep", title: "مهمة اختبار — توزيع لوحة" });
  check("office task create → ok", tk.status === 200 && tk.ok && tk.id, `status=${tk.status}`);
  const tkList = await req("GET", "/api/sabbak/admin/office-tasks", adminTok);
  check("office task listed", tkList.status === 200 && tkList.tasks?.some((t) => t.id === tk.id));
  const tkDone = await req("POST", `/api/sabbak/admin/office-tasks/${tk.id}/status`, adminTok, { status: "done" });
  check("office task mark done → ok", tkDone.status === 200 && tkDone.ok);
  const tkDel = await req("DELETE", `/api/sabbak/admin/office-tasks/${tk.id}`, adminTok);
  check("office task delete → ok", tkDel.status === 200 && tkDel.ok);
}

// ---- H. Plumber demo (admin-gated) ----
const noTokDemo = await req("GET", "/api/sabbak/plumber-demo");
check("plumber-demo without admin token → 401", noTokDemo.status === 401, `status=${noTokDemo.status}`);
const demo = await req("GET", "/api/sabbak/plumber-demo", adminTok);
check("plumber-demo with admin token → Reda Ramadan",
  demo.status === 200 && demo.plumber?.name === "رضا رمضان", `status=${demo.status} name=${demo.plumber?.name}`);
check("plumber-demo body: no جاد / Rony / wa.me",
  !hasJad(demo.raw) && !hasRony(demo.raw) && !hasWa(demo.raw));

// ---- J. Public portfolio titles: no customer names; static support page ----
const prof2 = await req("GET", "/api/sabbak/plumbers/2");
const allJobs = [...(prof2.plumber?.portfolio || []).map((g) => g.job), ...(prof2.plumber?.photos_sample || []).map((p) => p.job)];
check("public portfolio titles carry no customer names",
  allJobs.length > 0 && !allJobs.some((j) => /أشرف|البنداري|مسعد|دومه|عزت|اسماعيل|3001/.test(j)),
  `got ${JSON.stringify(allJobs.slice(0, 3))}`);
check("public portfolio keeps the job description (pressure test)",
  allJobs.some((j) => /اختبار ضغط/.test(j)), `got ${JSON.stringify(allJobs.slice(0, 3))}`);
const prof3 = await req("GET", "/api/sabbak/plumbers/3");
check("profile with no ratings → empty ratings list (client shows ☆☆☆☆☆)",
  prof3.status === 200 && Array.isArray(prof3.ratings) && prof3.ratings.length === 0,
  `got ${prof3.ratings?.length}`);
const htmlRes = await fetch(BASE + "/sabbak.html");
const htmlText = await htmlRes.text();
check("sabbak.html: callable tel:01010868406, no masked number, no Rony number, no wa.me",
  htmlText.includes("tel:01010868406") && !htmlText.includes("010••••••06") && !htmlText.includes(RONY) && !htmlText.includes("wa.me"));
const jsRes = await fetch(BASE + "/sabbak.js");
const jsText = await jsRes.text();
check("sabbak.js: prominent rating prompt + empty-stars state present",
  jsText.includes("قيّم شغل السباك بالنجوم") && jsText.includes("☆☆☆☆☆"));
check("sabbak.js: no «بانتظار البيانات» in public strings",
  !jsText.includes("بانتظار البيانات"));
check("sabbak.js: no Rony number, no wa.me",
  !jsText.includes(RONY) && !jsText.includes("wa.me"));

// ---- I. Jad endpoint still alive ----
const coupons = await req("GET", "/api/coupons");
check("GET /api/coupons responds (200 or auth-gated 401, not 404/500)",
  [200, 401].includes(coupons.status), `status=${coupons.status}`);

// ---- K. Per-job sticker pages (Rony 2026-12-09): ?job=<booking id> ----
// Booking 1 = the done تأسيس job from section E (offer material «مواسير بولي
// معزولة», certificate SBK-1001, rated 5 stars). Booking 2 = syana done (E2).
const TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const todayUTC = new Date().toISOString().slice(0, 10);
// Work-photo upload is gated since the accounts build (2026-12-09): the
// admin demo (Rony as Reda) or a real plumber account — never anonymous.
const noTokWp = await req("POST", "/api/sabbak/work-photos", null, { plumber_id: 2, job_title: "اختبار", photo_data: TINY_PNG, phase: "after" });
check("work-photo without login → 401 (gated 2026-12-09)", noTokWp.status === 401, `status=${noTokWp.status}`);
const badPhase = await req("POST", "/api/sabbak/work-photos", adminTok, { plumber_id: 2, job_title: "اختبار", photo_data: TINY_PNG, phase: "wrong" });
check("work-photo invalid phase → 400", badPhase.status === 400, `status=${badPhase.status}`);
const badBk = await req("POST", "/api/sabbak/work-photos", adminTok, { plumber_id: 2, job_title: "اختبار", photo_data: TINY_PNG, phase: "before", booking_id: 999999 });
check("work-photo unknown booking → 400", badBk.status === 400, `status=${badBk.status}`);
const wpB = await req("POST", "/api/sabbak/work-photos", adminTok, { plumber_id: 2, job_title: "تأسيس شقة — قبل الشغل", photo_data: TINY_PNG, phase: "before", booking_id: choose.booking_id });
check("work-photo before for booking 1 → ok", wpB.status === 200 && wpB.ok && wpB.id, `status=${wpB.status}`);
const wpA = await req("POST", "/api/sabbak/work-photos", adminTok, { plumber_id: 2, job_title: "تأسيس شقة — بعد الشغل", photo_data: TINY_PNG, phase: "after", booking_id: choose.booking_id });
check("work-photo after for booking 1 → ok", wpA.status === 200 && wpA.ok && wpA.id, `status=${wpA.status}`);
const apB = await req("POST", `/api/sabbak/admin/work-photos/${wpB.id}/status`, adminTok, { status: "approved" });
check("admin approves before photo → ok", apB.status === 200 && apB.ok, `status=${apB.status}`);
const apA = await req("POST", `/api/sabbak/admin/work-photos/${wpA.id}/status`, adminTok, { status: "approved" });
check("admin approves after photo → ok", apA.status === 200 && apA.ok, `status=${apA.status}`);
const job1 = await req("GET", `/api/sabbak/jobs/${choose.booking_id}`);
check("job page 1 → 200", job1.status === 200 && job1.ok && job1.job, `status=${job1.status}`);
const j1 = job1.job || {};
check("job 1 sticker_number SBK-0001", j1.sticker_number === "SBK-0001", `got ${j1.sticker_number}`);
check("job 1 plumber رضا رمضان + approved + 1 rating, avg 5",
  j1.plumber?.name === "رضا رمضان" && j1.plumber?.badge === "approved" && j1.plumber?.rating_count === 1 && j1.plumber?.rating_avg === 5,
  `got ${JSON.stringify(j1.plumber)}`);
check("job 1 work_date = completion date (today UTC)", j1.work_date === todayUTC, `got ${j1.work_date} today=${todayUTC}`);
check("job 1 materials from chosen offer", j1.materials === "مواسير بولي معزولة", `got ${j1.materials}`);
check("job 1 before/after photos in order, approved URLs only",
  j1.photos?.before?.length === 1 && j1.photos?.after?.length === 1
    && j1.photos.before[0].url === "/sabbak-photos/approved-" + wpB.id + ".jpg"
    && j1.photos.after[0].url === "/sabbak-photos/approved-" + wpA.id + ".jpg",
  `got ${JSON.stringify(j1.photos)}`);
check("job 1 warranty SBK-1001, starts today, ends +50 years",
  j1.warranty?.certificate_no === "SBK-1001" && j1.warranty?.starts_at === todayUTC
    && j1.warranty?.ends_at === `${Number(todayUTC.slice(0, 4)) + 50}${todayUTC.slice(4)}`,
  `got ${JSON.stringify(j1.warranty)}`);
check("job 1 body: no customer name / Rony number / wa.me / full phone",
  !String(job1.raw).includes("عميل اختبار") && !hasRony(job1.raw) && !hasWa(job1.raw) && !fullPhoneRe.test(job1.raw));
const job2 = await req("GET", `/api/sabbak/jobs/${bkS.id}`);
check("job 2 (syana done) → 200, NO warranty, materials null",
  job2.status === 200 && job2.job?.warranty === null && job2.job?.materials === null && job2.job?.sticker_number === "SBK-0002",
  `got warranty=${JSON.stringify(job2.job?.warranty)} materials=${job2.job?.materials} sticker=${job2.job?.sticker_number}`);
const bk3 = await req("POST", "/api/sabbak/bookings", null, { plumber_id: 2, customer_name: "عميل ثالث", job_type: "tasiss", area: "المحلة الكبرى", day: "2026-12-10" });
check("direct tasiss booking 3 created", bk3.status === 200 && bk3.ok && bk3.id, `status=${bk3.status}`);
const job3 = await req("GET", `/api/sabbak/jobs/${bk3.id}`);
check("job 3 (not done) → work_date = scheduled day, NO warranty",
  job3.status === 200 && job3.job?.work_date === "2026-12-10" && job3.job?.warranty === null,
  `got work_date=${job3.job?.work_date} warranty=${JSON.stringify(job3.job?.warranty)}`);
const job404 = await req("GET", "/api/sabbak/jobs/999999");
check("job 999999 → 404", job404.status === 404, `status=${job404.status}`);
const bkBench = await req("POST", "/api/sabbak/bookings", null, { plumber_id: 47, customer_name: "عميل مخفي", job_type: "syana", area: "المحلة الكبرى" });
check("direct booking to bench plumber → 404 (hole closed 2026-12-09)", bkBench.status === 404, `status=${bkBench.status}`);
// The job-page bench guard is now unreachable via the API (no bench booking
// can be created); it is re-verified in section L by hiding a plumber
// whose booking already exists.
const jsRes2 = await fetch(BASE + "/sabbak.js");
const jsText2 = await jsRes2.text();
check("sabbak.js: job deep link (?job=) + «اطلب سباك معتمد» CTA present",
  jsText2.includes('q.get("job")') && jsText2.includes("اطلب سباك معتمد") && jsText2.includes("ستيكر الشغلانة"));

// ---- L. Direct request to THIS plumber (Rony 2026-12-09): job-page CTA ----
// Booking ids so far: 1 = done تأسيس (E), 2 = syana done (E2), 3 = tasiss
// direct booking (K). The bench attempt in K created nothing, so the direct
// lifecycle booking below is id 4 and its certificate is SBK-1002.
const drBadBench = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل مباشر", job_type: "tasiss", description: "تأسيس شقة", direct_plumber_id: 47,
});
check("direct request to bench plumber (47) → 400", drBadBench.status === 400, `status=${drBadBench.status}`);
const drBadUnknown = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل مباشر", job_type: "tasiss", description: "تأسيس شقة", direct_plumber_id: 999,
});
check("direct request to unknown plumber → 400", drBadUnknown.status === 400, `status=${drBadUnknown.status}`);
const drReda = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل مباشر", job_type: "tasiss", area: "المحلة الكبرى",
  timing: "في أقرب وقت", description: "تأسيس شقة — حمامين", bathrooms: 2, direct_plumber_id: 2,
});
check("direct request to Reda (2) → 200 + direct_plumber_id stored",
  drReda.status === 200 && drReda.ok && drReda.direct_plumber_id === 2, `status=${drReda.status} direct=${drReda.direct_plumber_id}`);
const drMah = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل مباشر", job_type: "syana", description: "حنفية بتنقط", direct_plumber_id: 5,
});
check("direct request to Mahmoud (5) → 200", drMah.status === 200 && drMah.ok && drMah.direct_plumber_id === 5, `status=${drMah.status}`);
const open2 = await req("GET", "/api/sabbak/open-requests");
check("open-requests hides direct requests, keeps general ones",
  open2.status === 200 && !open2.requests?.some((r) => r.id === drReda.id) && !open2.requests?.some((r) => r.id === drMah.id)
    && open2.requests?.some((r) => r.id === rqS.id),
  `open=${JSON.stringify(open2.requests?.map((r) => r.id))}`);
const demo2 = await req("GET", "/api/sabbak/plumber-demo", adminTok);
check("Reda's inbox: direct-to-Reda visible, direct-to-Mahmoud hidden, general open visible",
  demo2.status === 200 && demo2.open_requests?.some((r) => r.id === drReda.id)
    && !demo2.open_requests?.some((r) => r.id === drMah.id)
    && demo2.open_requests?.some((r) => r.id === rqS.id),
  `inbox=${JSON.stringify(demo2.open_requests?.map((r) => r.id))}`);
const admReq = await req("GET", "/api/sabbak/admin/requests", adminTok);
check("admin requests list sees direct requests with plumber names",
  admReq.status === 200 && admReq.requests?.some((r) => r.id === drReda.id && r.direct_plumber_name === "رضا رمضان")
    && admReq.requests?.some((r) => r.id === drMah.id && r.direct_plumber_name === "محمود النبوى"),
  `got ${JSON.stringify(admReq.requests?.map((r) => [r.id, r.direct_plumber_name]))}`);
const noTokAdmReq = await req("GET", "/api/sabbak/admin/requests");
check("admin requests without token → 401", noTokAdmReq.status === 401, `status=${noTokAdmReq.status}`);
const offMah = await req("POST", "/api/sabbak/offers", adminTok, { request_id: drMah.id, plumber_id: 2, message: "أجي", price: 3000 });
check("offer on a direct request addressed to another plumber → 403", offMah.status === 403, `status=${offMah.status}`);
const offDr = await req("POST", "/api/sabbak/offers", adminTok, { request_id: drReda.id, plumber_id: 2, message: "أجي أعاين بكرة", price: 6000, duration_days: 4, material: "مواسير بولي أخضر" });
check("offer on direct-to-Reda request → 200", offDr.status === 200 && offDr.ok && offDr.id, `status=${offDr.status}`);
const mineDr = await req("GET", `/api/sabbak/requests?token=${encodeURIComponent(drReda.token)}`);
const myDr = (mineDr.requests || []).find((r) => r.id === drReda.id);
check("my requests show the direct target name + his offer",
  !!myDr && myDr.direct_plumber_id === 2 && myDr.direct_plumber_name === "رضا رمضان" && myDr.offers?.length === 1 && myDr.offers[0].price === 6000,
  `got ${JSON.stringify(myDr && { d: myDr.direct_plumber_id, n: myDr.direct_plumber_name, offers: myDr.offers?.length })}`);
const chooseDr = await req("POST", `/api/sabbak/requests/${drReda.id}/choose`, null, { offer_id: offDr.id, token: drReda.token });
check("choose direct offer → booking created", chooseDr.status === 200 && chooseDr.ok && chooseDr.booking_id, `status=${chooseDr.status}`);
const doneDr = await req("POST", `/api/sabbak/bookings/${chooseDr.booking_id}/status`, adminTok, { status: "done", rating_confirmed: true });
check("direct booking done → certificate SBK-1002",
  doneDr.status === 200 && doneDr.certificate?.certificate_no === "SBK-1002", `got ${JSON.stringify(doneDr.certificate)}`);
const rateDr = await req("POST", `/api/sabbak/bookings/${chooseDr.booking_id}/rate`, null, { stars: 5, comment: "شغل ممتاز من رضا", token: chooseDr.booking_token });
check("rate direct job → ok", rateDr.status === 200 && rateDr.ok, `status=${rateDr.status}`);
const jobDr = await req("GET", `/api/sabbak/jobs/${chooseDr.booking_id}`);
check("direct job page: sticker SBK-0004, materials from his offer, rating_count 2",
  jobDr.status === 200 && jobDr.job?.sticker_number === "SBK-0004" && jobDr.job?.materials === "مواسير بولي أخضر" && jobDr.job?.plumber?.rating_count === 2,
  `got ${JSON.stringify(jobDr.job && { s: jobDr.job.sticker_number, m: jobDr.job.materials, rc: jobDr.job.plumber?.rating_count })}`);
const profAfterDr = await req("GET", "/api/sabbak/plumbers/2");
check("Reda's profile shows the second 5-star rating (his file grows)",
  profAfterDr.status === 200 && (profAfterDr.ratings || []).filter((r) => r.stars === 5).length === 2,
  `got ${profAfterDr.ratings?.length}`);
const bkVis = await req("POST", "/api/sabbak/bookings", null, { plumber_id: 5, customer_name: "عميل ظاهر", job_type: "syana", area: "المحلة الكبرى" });
check("direct booking to a visible plumber → 200", bkVis.status === 200 && bkVis.ok && bkVis.id, `status=${bkVis.status}`);
const hide5 = await req("POST", "/api/sabbak/admin/plumbers/5/flags", adminTok, { visible: 0 });
check("admin hides plumber 5 (test setup)", hide5.status === 200 && hide5.ok, `status=${hide5.status}`);
const jobHidden = await req("GET", `/api/sabbak/jobs/${bkVis.id}`);
check("job page of a now-hidden plumber → 404", jobHidden.status === 404, `status=${jobHidden.status}`);
const show5 = await req("POST", "/api/sabbak/admin/plumbers/5/flags", adminTok, { visible: 1 });
check("admin restores plumber 5 visible", show5.status === 200 && show5.ok, `status=${show5.status}`);
check("sabbak.js: direct-request UI (بتطلب + direct_plumber_id + طلب مباشر ليك)",
  jsText2.includes("بتطلب:") && jsText2.includes("direct_plumber_id") && jsText2.includes("طلب مباشر ليك"));

// ---- M. Two-phase founder carousel (Rony 2026-12-09 09:42-09:43) ----
// The carousel rotates ONLY the 10 Jad-core founders, in Rony's two groups:
// A (6): [5,2,33,46,16,3] for 2 minutes, then B (4): [23,35,44,38] for
// 2 minutes, alternating. Zizo keeps his approved badge but is NOT a
// founder, so he stays out of the carousel.
const FOUNDERS = [5, 2, 33, 46, 16, 3, 23, 35, 44, 38];
const feat = await req("GET", "/api/sabbak/featured");
check("featured → 200 + exactly the 10 founders",
  feat.status === 200 && feat.ok && feat.count === 10 && feat.featured?.length === 10,
  `status=${feat.status} count=${feat.count} ids=${JSON.stringify(feat.featured?.map((f) => f.id))}`);
const featIds = (feat.featured || []).map((f) => f.id);
check("featured ids are exactly Rony's order [5,2,33,46,16,3,23,35,44,38]",
  JSON.stringify(featIds) === JSON.stringify(FOUNDERS), `got ${JSON.stringify(featIds)}`);
check("featured groups: first 6 are A, last 4 are B",
  JSON.stringify((feat.featured || []).map((f) => f.group)) === JSON.stringify(["A", "A", "A", "A", "A", "A", "B", "B", "B", "B"]),
  `got ${JSON.stringify((feat.featured || []).map((f) => f.group))}`);
check("featured: id 16 is «طارق حلاوة سباك» (name fix)",
  feat.featured?.find((f) => f.id === 16)?.name === "طارق حلاوة سباك",
  `got ${feat.featured?.find((f) => f.id === 16)?.name}`);
check("featured excludes Zizo (48) — approved but not a founder",
  !featIds.includes(48));
check("featured excludes the bench approved plumber (Ibrahim Shehab, 47)",
  !featIds.includes(47) && !(feat.featured || []).some((f) => String(f.name).includes("شهاب")));
check("featured entries carry no phone at all (not even masked)",
  (feat.featured || []).every((f) => f.phone === undefined && f.phone_masked === undefined));
check("featured body: no جاد / Rony / wa.me / full phone",
  !hasJad(feat.raw) && !hasRony(feat.raw) && !hasWa(feat.raw) && !fullPhoneRe.test(feat.raw));
check("featured entries have name + badge approved + area + group + photos + stars shape",
  (feat.featured || []).every((f) => f.name && f.badge === "approved" && f.area
    && (f.group === "A" || f.group === "B")
    && typeof f.photos_count === "number" && typeof f.rating_count === "number"
    && (f.rating_avg === null || typeof f.rating_avg === "number")
    && (f.work_photo === null || typeof f.work_photo === "string")));
// Work photos: only Reda (35 seed + 2 approved test photos from section K)
// and Mohsen (4) have real photos; the other 8 founders have none and the
// client shows an initials tile (feat-nophoto) instead of a broken image.
check("featured work photos: Reda 37 + Mohsen 4 have real photos, other 8 have none",
  feat.featured?.find((f) => f.id === 2)?.photos_count === 37 // 35 seed + 2 approved test photos from section K
    && feat.featured?.find((f) => f.id === 2)?.work_photo?.startsWith("/sabbak-photos/")
    && feat.featured?.find((f) => f.id === 46)?.photos_count === 4
    && feat.featured?.find((f) => f.id === 46)?.work_photo?.startsWith("/sabbak-photos/")
    && (feat.featured || []).filter((f) => ![2, 46].includes(f.id)).every((f) => f.photos_count === 0 && f.work_photo === null),
  `got ${JSON.stringify(feat.featured?.map((f) => [f.id, f.photos_count, f.work_photo]))}`);
// A slide's «اطلب» is the direct-request flow: a direct request to the
// featured founder (Mohsen, 46) is accepted and hidden from open-requests.
const drMoh = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل مباشر", job_type: "syana", description: "حنفية بتنقط", direct_plumber_id: 46,
});
check("direct request to featured founder Mohsen (46) → 200",
  drMoh.status === 200 && drMoh.ok && drMoh.direct_plumber_id === 46, `status=${drMoh.status}`);
const open3 = await req("GET", "/api/sabbak/open-requests");
check("direct-to-Mohsen request hidden from open-requests",
  open3.status === 200 && !open3.requests?.some((r) => r.id === drMoh.id));
// Hide ONE founder → he drops out of his group, order otherwise intact.
const hide16 = await req("POST", "/api/sabbak/admin/plumbers/16/flags", adminTok, { visible: 0 });
check("admin hides founder 16 (Tarek) — setup", hide16.status === 200 && hide16.ok, `status=${hide16.status}`);
const feat9 = await req("GET", "/api/sabbak/featured");
check("featured with one founder hidden → 9, order without 16",
  feat9.status === 200 && feat9.count === 9
    && JSON.stringify((feat9.featured || []).map((f) => f.id)) === JSON.stringify([5, 2, 33, 46, 3, 23, 35, 44, 38]),
  `got ${JSON.stringify((feat9.featured || []).map((f) => f.id))}`);
const show16 = await req("POST", "/api/sabbak/admin/plumbers/16/flags", adminTok, { visible: 1 });
check("admin restores founder 16 visible", show16.status === 200 && show16.ok, `status=${show16.status}`);
const featBack = await req("GET", "/api/sabbak/featured");
check("featured back to 10 after restore",
  featBack.status === 200 && featBack.count === 10 && JSON.stringify((featBack.featured || []).map((f) => f.id)) === JSON.stringify(FOUNDERS),
  `got ${featBack.count}`);
// Empty case: hide all 10 founders → featured is an empty list (client
// hides the carousel — no empty box, no pending text).
for (const id of FOUNDERS) {
  const h = await req("POST", `/api/sabbak/admin/plumbers/${id}/flags`, adminTok, { visible: 0 });
  check(`admin hides founder ${id} (empty-case setup)`, h.status === 200 && h.ok, `status=${h.status}`);
}
const featEmpty = await req("GET", "/api/sabbak/featured");
check("featured with zero founders visible → empty list",
  featEmpty.status === 200 && featEmpty.ok && featEmpty.count === 0 && Array.isArray(featEmpty.featured) && featEmpty.featured.length === 0,
  `got count=${featEmpty.count}`);
for (const id of FOUNDERS) {
  const s = await req("POST", `/api/sabbak/admin/plumbers/${id}/flags`, adminTok, { visible: 1 });
  check(`admin restores founder ${id} visible`, s.status === 200 && s.ok, `status=${s.status}`);
}
const featBack2 = await req("GET", "/api/sabbak/featured");
check("featured back to 10 after full restore",
  featBack2.status === 200 && featBack2.count === 10 && JSON.stringify((featBack2.featured || []).map((f) => f.id)) === JSON.stringify(FOUNDERS),
  `got ${featBack2.count}`);
check("sabbak.js: founder carousel (two groups, 2-min switch, dots, swipe, direct order)",
  jsText2.includes("/api/sabbak/featured") && jsText2.includes("featShow") && jsText2.includes("feat-dot") && jsText2.includes("featOrder")
  && jsText2.includes("FEAT_GROUP_MS") && jsText2.includes("120000") && jsText2.includes("featSwitchGroup") && jsText2.includes("featRender")
  && jsText2.includes("feat-nophoto"));
// Regression 2026-12-09 12:20 EET: vHome() declared a LOCAL `const featStart`
// (the first group's slides) that shadowed the GLOBAL `function featStart()`
// (starts the carousel timers) — the `featStart()` call at the end of vHome()
// threw «featStart is not a function» and the show() error boundary wiped
// the whole home view on Rony's phone. No local declaration in the client
// may share a name with a global carousel function.
const fnNames = [...jsText2.matchAll(/^function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map((m) => m[1]);
const shadowed = fnNames.filter((n) =>
  new RegExp(`\\b(?:const|let|var)\\s+${n}\\b`).test(jsText2));
check("sabbak.js: no local declaration shadows a global function (featStart bug)",
  shadowed.length === 0 && jsText2.includes("function featStart()") && jsText2.includes("featFirstSlides"),
  `shadowed=${JSON.stringify(shadowed)}`);

// ---- N. Name fix + founder badges (Rony 2026-12-09 09:42) ----
// The seed file itself must carry the corrected name and the 10 approved
// badges (fresh DBs seed from it). The live DB (seeded from the OLD seed)
// is corrected by the startup migration in sabbak.js — proven live after
// deploy, and on scratch by the pre-seeded old DB (see header).
const seed = JSON.parse(fs.readFileSync(new URL("../data/sabbak-seed.json", import.meta.url), "utf-8"));
const seed16 = seed.plumbers.find((p) => p.id === 16);
check("seed: id 16 is «طارق حلاوة سباك»",
  seed16?.name === "طارق حلاوة سباك", `got ${seed16?.name}`);
check("seed: no «حالوة» anywhere",
  !JSON.stringify(seed).includes("حالوة"));
check("seed: all 10 founders badge approved",
  FOUNDERS.every((id) => seed.plumbers.find((p) => p.id === id)?.badge === "approved"),
  `got ${JSON.stringify(FOUNDERS.map((id) => [id, seed.plumbers.find((p) => p.id === id)?.badge]))}`);
// The roster (live API) must show the corrected name — on a scratch DB
// seeded from the corrected seed this is trivial; on the pre-seeded old
// DB (and on the live DB) it proves the startup migration ran.
const roster16 = (roster.plumbers || []).find((p) => p.id === 16);
check("roster: id 16 is «طارق حلاوة سباك» (migration/seed)",
  roster16?.name === "طارق حلاوة سباك", `got ${roster16?.name}`);
check("roster: no «حالوة» anywhere",
  !JSON.stringify(roster.plumbers || []).includes("حالوة"));

// ---- O. Accounts (Rony 2026-12-09 10:23 «وابنى الحسابات») ----
// Phone is the identity key (last 9 digits); passwords scrypt-hashed
// with a per-account salt; hashes/salts never leave the server.
// A customer account owns «طلباتي»; a plumber account is a CLAIM on a
// roster profile (phone must match the roster phone).
const CUST1_PHONE = "01010000001";
const CUST2_PHONE = "01010000002";
const regBadPw = await req("POST", "/api/sabbak/auth/register", null, { name: "عميل حساب", phone: CUST1_PHONE, password: "123" });
check("register short password → 400", regBadPw.status === 400, `status=${regBadPw.status}`);
const regBadPhone = await req("POST", "/api/sabbak/auth/register", null, { name: "عميل حساب", phone: "123", password: "secret1" });
check("register bad phone → 400", regBadPhone.status === 400, `status=${regBadPhone.status}`);
// Register WITH the anonymous tokens from sections E/F: rq1 (request),
// choose.booking_token (booking 1), leak.token (support thread) → all 3 link.
const reg = await req("POST", "/api/sabbak/auth/register", null, {
  name: "عميل حساب", phone: CUST1_PHONE, password: "secret1",
  tokens: { requests: [rq1.token], bookings: [choose.booking_token], support: [leak.token] },
});
check("register customer → 200 + token + 3 old rows linked",
  reg.status === 200 && reg.ok && reg.token && reg.linked === 3, `status=${reg.status} linked=${reg.linked}`);
const custTok = reg.token || "";
check("register returns masked phone, no password_hash/salt in body",
  reg.account?.phone_masked === "010••••••01" && !reg.raw.includes("password_hash") && !reg.raw.includes('"salt"'),
  `got ${reg.account?.phone_masked}`);
const dup = await req("POST", "/api/sabbak/auth/register", null, { name: "عميل تاني", phone: CUST1_PHONE, password: "secret2" });
check("register duplicate phone → 400", dup.status === 400, `status=${dup.status}`);
const badLogin = await req("POST", "/api/sabbak/auth/login", null, { phone: CUST1_PHONE, password: "غلط" });
check("login wrong password → 401", badLogin.status === 401, `status=${badLogin.status}`);
const login = await req("POST", "/api/sabbak/auth/login", null, { phone: CUST1_PHONE, password: "secret1", role: "customer" });
check("login right password → token", login.status === 200 && login.ok && login.token, `status=${login.status}`);
const me = await req("GET", "/api/sabbak/auth/me", login.token);
check("me → customer account, no hash/salt",
  me.status === 200 && me.account?.role === "customer" && me.account?.name === "عميل حساب" && !me.raw.includes("password_hash"),
  `got ${JSON.stringify(me.account)}`);
const meNoTok = await req("GET", "/api/sabbak/auth/me");
check("me without token → 401", meNoTok.status === 401, `status=${meNoTok.status}`);
const myReq = await req("GET", "/api/sabbak/me/requests", login.token);
check("me/requests shows the linked request with its 2 offers",
  myReq.status === 200 && myReq.requests?.some((r) => r.id === rq1.id && r.offers?.length === 2),
  `got ${JSON.stringify(myReq.requests?.map((r) => [r.id, r.offers?.length]))}`);
const myBk = await req("GET", "/api/sabbak/me/bookings", login.token);
check("me/bookings shows the linked booking + certificate SBK-1001",
  myBk.status === 200 && myBk.bookings?.some((b) => b.id === choose.booking_id && b.certificate?.certificate_no === "SBK-1001"),
  `got ${JSON.stringify(myBk.bookings?.map((b) => [b.id, b.certificate?.certificate_no]))}`);
// Anonymous booking links on later registration with the same phone's tokens.
const bkAnon = await req("POST", "/api/sabbak/bookings", null, { plumber_id: 2, customer_name: "عميل تاني", job_type: "syana", area: "المحلة الكبرى" });
check("anonymous booking created", bkAnon.status === 200 && bkAnon.ok && bkAnon.id, `status=${bkAnon.status}`);
const reg2 = await req("POST", "/api/sabbak/auth/register", null, { name: "عميل تاني", phone: CUST2_PHONE, password: "secret2", tokens: { bookings: [bkAnon.token] } });
check("second customer registers + links the anonymous booking",
  reg2.status === 200 && reg2.ok && reg2.linked === 1, `status=${reg2.status} linked=${reg2.linked}`);
const myBk2 = await req("GET", "/api/sabbak/me/bookings", reg2.token);
check("second customer sees the linked booking",
  myBk2.status === 200 && myBk2.bookings?.some((b) => b.id === bkAnon.id));
const myReq2 = await req("GET", "/api/sabbak/me/requests", reg2.token);
check("second customer sees no requests (isolation)",
  myReq2.status === 200 && myReq2.requests?.length === 0, `got ${myReq2.requests?.length}`);
// Plumber claim: phone must match the roster phone.
const redaPhone = seed.plumbers.find((p) => p.id === 2).phone;
const mahPhone = seed.plumbers.find((p) => p.id === 5).phone;
const claimBad = await req("POST", "/api/sabbak/auth/plumber-claim", null, { phone: "01019999999", password: "secret1" });
check("claim with non-roster phone → 404", claimBad.status === 404, `status=${claimBad.status}`);
const claimShort = await req("POST", "/api/sabbak/auth/plumber-claim", null, { phone: redaPhone, password: "123" });
check("claim short password → 400", claimShort.status === 400, `status=${claimShort.status}`);
const claim = await req("POST", "/api/sabbak/auth/plumber-claim", null, { phone: redaPhone, password: "redapass1" });
check("claim Reda with roster phone → 200, plumber_id 2, roster name",
  claim.status === 200 && claim.ok && claim.account?.plumber_id === 2 && claim.account?.name === "رضا رمضان",
  `got ${JSON.stringify(claim.account)}`);
const redaTok = claim.token || "";
const claimDup = await req("POST", "/api/sabbak/auth/plumber-claim", null, { phone: redaPhone, password: "otherpass" });
check("claim Reda twice → 400", claimDup.status === 400, `status=${claimDup.status}`);
const plLoginBad = await req("POST", "/api/sabbak/auth/login", null, { phone: redaPhone, password: "غلط", role: "plumber" });
check("plumber login wrong password → 401", plLoginBad.status === 401, `status=${plLoginBad.status}`);
const plLogin = await req("POST", "/api/sabbak/auth/login", null, { phone: redaPhone, password: "redapass1", role: "plumber" });
check("plumber login → token", plLogin.status === 200 && plLogin.ok && plLogin.token, `status=${plLogin.status}`);
// Fresh direct request to Reda so the inbox-isolation check has a live target.
const drReda2 = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل مباشر", job_type: "syana", description: "حنفية بتنقط", direct_plumber_id: 2,
});
check("fresh direct request to Reda → 200", drReda2.status === 200 && drReda2.ok, `status=${drReda2.status}`);
const plMe = await req("GET", "/api/sabbak/plumber/me", plLogin.token);
check("plumber/me → Reda; inbox has fresh direct + general open; hides direct-to-Mahmoud/Mohsen",
  plMe.status === 200 && plMe.plumber?.name === "رضا رمضان"
    && plMe.open_requests?.some((r) => r.id === drReda2.id)
    && plMe.open_requests?.some((r) => r.id === rqS.id)
    && !plMe.open_requests?.some((r) => r.id === drMah.id)
    && !plMe.open_requests?.some((r) => r.id === drMoh.id),
  `inbox=${JSON.stringify(plMe.open_requests?.map((r) => r.id))}`);
check("plumber/me bookings + offers are Reda's own",
  plMe.bookings?.some((b) => b.id === choose.booking_id) && plMe.bookings?.some((b) => b.id === chooseDr.booking_id)
    && plMe.my_offers?.some((o) => o.id === offer.id) && plMe.my_offers?.some((o) => o.id === offDr.id),
  `bookings=${JSON.stringify(plMe.bookings?.map((b) => b.id))} offers=${JSON.stringify(plMe.my_offers?.map((o) => o.id))}`);
check("plumber/me jad_points is a number or null (never crashes)",
  plMe.jad_points === null || typeof plMe.jad_points === "number", `got ${plMe.jad_points}`);
check("plumber/me body: no جاد / Rony / wa.me / full phone",
  !hasJad(plMe.raw) && !hasRony(plMe.raw) && !hasWa(plMe.raw) && !fullPhoneRe.test(plMe.raw));
const plMeNoTok = await req("GET", "/api/sabbak/plumber/me");
check("plumber/me without token → 401", plMeNoTok.status === 401, `status=${plMeNoTok.status}`);
const plMeCust = await req("GET", "/api/sabbak/plumber/me", custTok);
check("plumber/me with a customer token → 403", plMeCust.status === 403, `status=${plMeCust.status}`);
// Plumber offers via his own account (no admin token).
const rqNew = await req("POST", "/api/sabbak/requests", custTok, { customer_name: "عميل حساب", job_type: "syana", description: "حنفية بتنقط تاني" });
check("request created with account token → 200", rqNew.status === 200 && rqNew.ok, `status=${rqNew.status}`);
const myReqNew = await req("GET", "/api/sabbak/me/requests", custTok);
check("new request auto-linked to the account",
  myReqNew.requests?.some((r) => r.id === rqNew.id), `got ${JSON.stringify(myReqNew.requests?.map((r) => r.id))}`);
const offNoTok = await req("POST", "/api/sabbak/offers", null, { request_id: rqNew.id, plumber_id: 2, message: "أجي", price: 1000 });
check("offer without login → 401", offNoTok.status === 401, `status=${offNoTok.status}`);
const offNoPrice = await req("POST", "/api/sabbak/offers", redaTok, { request_id: rqNew.id, message: "أجي" });
check("plumber offer without price → 400", offNoPrice.status === 400, `status=${offNoPrice.status}`);
const offReda = await req("POST", "/api/sabbak/offers", redaTok, { request_id: rqNew.id, message: "أجي أعاين", price: 2000, duration_days: 1, material: "جلدة حنفية" });
check("Reda offers via account → 200", offReda.status === 200 && offReda.ok && offReda.id, `status=${offReda.status}`);
const offWrongDirect = await req("POST", "/api/sabbak/offers", redaTok, { request_id: drMah.id, message: "أجي", price: 1000 });
check("Reda offers on direct-to-Mahmoud request → 403", offWrongDirect.status === 403, `status=${offWrongDirect.status}`);
const claimMah = await req("POST", "/api/sabbak/auth/plumber-claim", null, { phone: mahPhone, password: "mahpass1" });
check("claim Mahmoud → 200, plumber_id 5",
  claimMah.status === 200 && claimMah.ok && claimMah.account?.plumber_id === 5, `got ${JSON.stringify(claimMah.account)}`);
const mahTok = claimMah.token || "";
const offMah2 = await req("POST", "/api/sabbak/offers", mahTok, { request_id: rqNew.id, message: "أجي أنا", price: 1500 });
check("Mahmoud offers via account → 200", offMah2.status === 200 && offMah2.ok && offMah2.id, `status=${offMah2.status}`);
const qNew = await req("POST", `/api/sabbak/offers/${offReda.id}/questions`, custTok, { question: "هتيجي إمتى؟" });
check("question on Reda's new offer → ok", qNew.status === 200 && qNew.ok && qNew.id, `status=${qNew.status}`);
const ansMe = await req("POST", `/api/sabbak/offers/${offReda.id}/answer`, redaTok, { question_id: qNew.id, answer: "بكرة الصبح" });
check("Reda answers via account → ok", ansMe.status === 200 && ansMe.ok, `status=${ansMe.status}`);
const ansWrong = await req("POST", `/api/sabbak/offers/${offReda.id}/answer`, mahTok, { question_id: qNew.id, answer: "أنا" });
check("Mahmoud answers Reda's offer question → 404", ansWrong.status === 404, `status=${ansWrong.status}`);
// Customer chooses Reda's offer BY ACCOUNT (no access token passed).
const chooseAcct = await req("POST", `/api/sabbak/requests/${rqNew.id}/choose`, custTok, { offer_id: offReda.id });
check("choose by account (no token) → booking created",
  chooseAcct.status === 200 && chooseAcct.ok && chooseAcct.booking_id, `status=${chooseAcct.status}`);
const doneWrong = await req("POST", `/api/sabbak/bookings/${chooseAcct.booking_id}/status`, mahTok, { status: "done", rating_confirmed: true });
check("Mahmoud marks Reda's booking done → 403", doneWrong.status === 403, `status=${doneWrong.status}`);
const doneMe = await req("POST", `/api/sabbak/bookings/${chooseAcct.booking_id}/status`, redaTok, { status: "done", rating_confirmed: true });
check("Reda marks own booking done → ok, no certificate (syana)",
  doneMe.status === 200 && doneMe.ok && !doneMe.certificate, `got ${JSON.stringify(doneMe.certificate)}`);
const rateAcct = await req("POST", `/api/sabbak/bookings/${chooseAcct.booking_id}/rate`, custTok, { stars: 4, comment: "شغل كويس" });
check("rate by account (no token) → ok", rateAcct.status === 200 && rateAcct.ok, `status=${rateAcct.status}`);
// Admin accounts: list (masked, no secrets) + disable/enable + delete.
const admAccts = await req("GET", "/api/sabbak/admin/accounts", adminTok);
check("admin accounts = 4 (2 customers + Reda + Mahmoud), masked phones, no hash/salt",
  admAccts.status === 200 && admAccts.accounts?.length === 4
    && admAccts.accounts?.every((a) => a.phone_masked && a.phone === undefined)
    && !admAccts.raw.includes("password_hash") && !admAccts.raw.includes('"salt"'),
  `got ${JSON.stringify(admAccts.accounts?.map((a) => [a.role, a.name]))}`);
const noTokAccts = await req("GET", "/api/sabbak/admin/accounts");
check("admin accounts without token → 401", noTokAccts.status === 401, `status=${noTokAccts.status}`);
const dis2 = await req("POST", `/api/sabbak/admin/accounts/${reg2.account.id}/status`, adminTok, { status: "disabled" });
check("admin disables customer 2 → ok", dis2.status === 200 && dis2.ok, `status=${dis2.status}`);
const meDisabled = await req("GET", "/api/sabbak/auth/me", reg2.token);
check("disabled account token → 401", meDisabled.status === 401, `status=${meDisabled.status}`);
const en2 = await req("POST", `/api/sabbak/admin/accounts/${reg2.account.id}/status`, adminTok, { status: "active" });
check("admin re-enables customer 2 → ok", en2.status === 200 && en2.ok, `status=${en2.status}`);
const login2Again = await req("POST", "/api/sabbak/auth/login", null, { phone: CUST2_PHONE, password: "secret2", role: "customer" });
check("re-enabled customer can log in again", login2Again.status === 200 && login2Again.ok, `status=${login2Again.status}`);
const delTest = await req("POST", "/api/sabbak/auth/register", null, { name: "عميل للحذف", phone: "01010000003", password: "secret3" });
check("temp account for delete test → 200", delTest.status === 200 && delTest.ok && delTest.account?.id, `status=${delTest.status}`);
const del = await req("DELETE", `/api/sabbak/admin/accounts/${delTest.account.id}`, adminTok);
check("admin deletes account → ok", del.status === 200 && del.ok, `status=${del.status}`);
const meDeleted = await req("GET", "/api/sabbak/auth/me", delTest.token);
check("deleted account token → 401", meDeleted.status === 401, `status=${meDeleted.status}`);
const logout = await req("POST", "/api/sabbak/auth/logout", custTok);
check("logout → ok", logout.status === 200 && logout.ok, `status=${logout.status}`);
const meLoggedOut = await req("GET", "/api/sabbak/auth/me", custTok);
check("logged-out token → 401", meLoggedOut.status === 401, `status=${meLoggedOut.status}`);

// ---- P. Notifications (Rony 2026-12-09 10:23 «اعمل اشعارات اعرف منها المطلوب») ----
// In-app only — no phone push in this build. Admin gets every event;
// a plumber gets only events scoped to his plumber_id (and only once he
// has an account — events from before his claim are not retro-fitted).
const apNew = await req("POST", "/api/sabbak/apply", null, { name: "سباك جديد اختبار", phone: "01019998888", area: "المحلة الكبرى", specialties: "تأسيس" });
check("apply (notification trigger) → ok", apNew.status === 200 && apNew.ok && apNew.id, `status=${apNew.status}`);
// A plain escalated question (no FAQ match, not a leak) → 'support' type.
const escQ = await req("POST", "/api/sabbak/support", null, { question: "عندي سؤال عن مواعيد الشغل في رمضان" });
check("unmatched support question → escalated (support notification)",
  escQ.status === 200 && escQ.escalated === true, `escalated=${escQ.escalated}`);
const admNtf = await req("GET", "/api/sabbak/admin/notifications", adminTok);
check("admin notifications → 200 + unread > 0",
  admNtf.status === 200 && admNtf.ok && admNtf.unread > 0 && admNtf.notifications?.length > 0,
  `status=${admNtf.status} unread=${admNtf.unread} count=${admNtf.notifications?.length}`);
const ntfTypes = new Set((admNtf.notifications || []).map((n) => n.type));
for (const t of ["request", "direct_request", "offer", "offer_chosen", "job_done", "support", "leak", "application", "work_photo"]) {
  check(`admin notifications include type '${t}'`, ntfTypes.has(t), `got ${JSON.stringify([...ntfTypes])}`);
}
check("admin notifications newest first (ids descending)",
  (admNtf.notifications || []).every((n, i, a) => i === 0 || n.id <= a[i - 1].id));
check("admin notification rows carry type/title/body/ref",
  (admNtf.notifications || []).every((n) => n.type && n.title && n.body && (n.ref_kind === null || typeof n.ref_kind === "string")));
const unreadBefore = admNtf.unread;
const firstNtfId = admNtf.notifications[0].id;
const markOne = await req("POST", `/api/sabbak/admin/notifications/${firstNtfId}/read`, adminTok);
check("mark one notification read → ok", markOne.status === 200 && markOne.ok, `status=${markOne.status}`);
const admNtf2 = await req("GET", "/api/sabbak/admin/notifications", adminTok);
check("unread drops by 1 after mark-read",
  admNtf2.unread === unreadBefore - 1, `was ${unreadBefore} now ${admNtf2.unread}`);
const readAll = await req("POST", "/api/sabbak/admin/notifications/read-all", adminTok);
check("mark all read → ok", readAll.status === 200 && readAll.ok, `status=${readAll.status}`);
const admNtf3 = await req("GET", "/api/sabbak/admin/notifications", adminTok);
check("unread is 0 after read-all", admNtf3.unread === 0, `got ${admNtf3.unread}`);
const noTokNtf = await req("GET", "/api/sabbak/admin/notifications");
check("admin notifications without token → 401", noTokNtf.status === 401, `status=${noTokNtf.status}`);
// Plumber-scoped notifications: Reda has direct_request + offer_chosen +
// question; Mahmoud (claimed after his direct request) has none of Reda's.
const redaNtf = await req("GET", "/api/sabbak/plumber/notifications", redaTok);
const redaTypes = new Set((redaNtf.notifications || []).map((n) => n.type));
check("Reda notifications include direct_request + offer_chosen + question",
  redaTypes.has("direct_request") && redaTypes.has("offer_chosen") && redaTypes.has("question"),
  `got ${JSON.stringify([...redaTypes])}`);
check("Reda notifications are all scoped to plumber 2, no admin-only types",
  (redaNtf.notifications || []).every((n) => n.plumber_id === 2)
    && !redaTypes.has("job_done") && !redaTypes.has("work_photo") && !redaTypes.has("application"),
  `got ${JSON.stringify((redaNtf.notifications || []).map((n) => [n.type, n.plumber_id]))}`);
check("Reda unread equals his notification count",
  redaNtf.unread === (redaNtf.notifications || []).length, `unread=${redaNtf.unread} count=${redaNtf.notifications?.length}`);
const mahNtf = await req("GET", "/api/sabbak/plumber/notifications", mahTok);
check("Mahmoud notifications: empty (his direct request predates his claim)",
  mahNtf.status === 200 && mahNtf.unread === 0 && (mahNtf.notifications || []).length === 0,
  `got unread=${mahNtf.unread} count=${mahNtf.notifications?.length}`);
const noTokPlNtf = await req("GET", "/api/sabbak/plumber/notifications");
check("plumber notifications without token → 401", noTokPlNtf.status === 401, `status=${noTokPlNtf.status}`);
const redaFirstId = redaNtf.notifications[0].id;
const markPl = await req("POST", `/api/sabbak/plumber/notifications/${redaFirstId}/read`, redaTok);
check("plumber mark-read → ok", markPl.status === 200 && markPl.ok, `status=${markPl.status}`);
const redaNtf2 = await req("GET", "/api/sabbak/plumber/notifications", redaTok);
check("plumber unread drops by 1 after mark-read",
  redaNtf2.unread === redaNtf.unread - 1, `was ${redaNtf.unread} now ${redaNtf2.unread}`);
// Client carries the new surfaces (account view, plumber workspace,
// admin bell + notification/account cards, 60s poll).
check("sabbak.js: account view + plumber workspace + admin bell + 60s poll",
  jsText2.includes("vAccount") && jsText2.includes("plumberme") && jsText2.includes("bellCount")
  && jsText2.includes("admNtf") && jsText2.includes("admAccts") && jsText2.includes("ADMIN_POLL")
  && jsText2.includes("60000") && jsText2.includes("plumber-claim") && jsText2.includes("/api/sabbak/me/requests"));
check("sabbak.html: «حسابي» nav button present",
  htmlText.includes('data-nav="account"') && htmlText.includes("حسابي"));

// ---- Q. Alaa Salama (Rony 2026-12-09 12:42-12:43) ----
// «ضيف فنى فلاتر اسمه علاء سلامة رقم تليفونه 01200141967» — specialty
// corrected to «صيانة وتركيب فلاتر وصيانة تكييفات» (filters + AC);
// «اظهره طبعا» — VISIBLE, badge pending (showing ≠ approval), NOT a
// founder, NOT in the featured carousel. AC maintenance is outside the
// app's job types — recorded on his profile only (phone_note).
const ALAA_SPEC = "صيانة وتركيب فلاتر وصيانة تكييفات";
const seed52 = seed.plumbers.find((p) => p.id === 52);
check("seed: 52 plumbers", seed.plumbers.length === 52, `got ${seed.plumbers.length}`);
check("seed: id 52 is علاء سلامة, phone 01200141967, visible, badge pending, not founder",
  seed52?.name === "علاء سلامة" && seed52?.phone === "01200141967" && seed52?.phone_status === "confirmed"
    && seed52?.phone_note === ALAA_SPEC && seed52?.visible === 1 && seed52?.badge === "pending" && seed52?.jad_core === 0,
  `got ${JSON.stringify(seed52)}`);
const alaaPub = (roster.plumbers || []).find((p) => p.id === 52);
check("roster: Alaa (52) is visible, badge pending, phone masked 012••••••67",
  !!alaaPub && alaaPub.name === "علاء سلامة" && alaaPub.badge === "pending" && alaaPub.phone_masked === "012••••••67",
  `got ${JSON.stringify(alaaPub)}`);
const prof52 = await req("GET", "/api/sabbak/plumbers/52");
check("profile 52 → 200 (visible, not bench), 0 photos",
  prof52.status === 200 && prof52.plumber?.name === "علاء سلامة" && prof52.plumber?.photos_count === 0,
  `status=${prof52.status} got ${JSON.stringify(prof52.plumber)}`);
check("profile 52 body: no full phone / Rony / wa.me / جاد",
  !fullPhoneRe.test(prof52.raw) && !hasRony(prof52.raw) && !hasWa(prof52.raw) && !hasJad(prof52.raw));
check("featured still exactly the 10 founders (Alaa NOT in carousel)",
  feat.count === 10 && !featIds.includes(52));
const admPlumb = await req("GET", "/api/sabbak/admin/plumbers", adminTok);
const alaaAdm = (admPlumb.plumbers || []).find((p) => p.id === 52);
check("admin roster: 52 total; Alaa full phone, visible 1, badge pending, specialty in phone_note",
  admPlumb.status === 200 && (admPlumb.plumbers || []).length === 52
    && alaaAdm?.phone === "01200141967" && alaaAdm?.visible === 1 && alaaAdm?.badge === "pending"
    && alaaAdm?.jad_core === 0 && alaaAdm?.phone_note === ALAA_SPEC,
  `got total=${admPlumb.plumbers?.length} ${JSON.stringify(alaaAdm)}`);
const noTokPlumb = await req("GET", "/api/sabbak/admin/plumbers");
check("admin plumbers without token → 401", noTokPlumb.status === 401, `status=${noTokPlumb.status}`);
const ov = await req("GET", "/api/sabbak/admin/overview", adminTok);
check("admin overview counts: 52 plumbers, 21 visible, 31 hidden, 10 core, 12 approved (10 founders + Zizo + Ibrahim Shehab, approved-but-bench)",
  ov.status === 200 && ov.counts?.plumbers === 52 && ov.counts?.visible_plumbers === 21
    && ov.counts?.hidden_plumbers === 31 && ov.counts?.jad_core === 10 && ov.counts?.approved_plumbers === 12,
  `got ${JSON.stringify(ov.counts)}`);
check("sabbak.js: admin plumber rows show phone_note (specialty)",
  jsText2.includes("p.phone_note"));

// ---- R. Admin password reset + eye toggle (Rony 2026-12-09 14:37
// «عاوز زرار اعادة تعيين وعين تورينى الباص ورد») ----
// The registered phone is the Jad «admin» user's phone, seeded by the
// server (server.js seed). The new password is random per run — no test
// password literal lives in this file.
const ADMIN_PHONE = "01559558978";
const NEW_PW = "Rst-" + crypto.randomBytes(6).toString("hex");
const wrongReset = await req("POST", "/api/sabbak/admin/reset-password", null,
  { phone: "01000000000", password: NEW_PW, confirm: NEW_PW });
check("reset wrong phone → 401 generic «البيانات غير صحيحة», no phone leak",
  wrongReset.status === 401 && wrongReset.error === "البيانات غير صحيحة"
    && !fullPhoneRe.test(wrongReset.raw),
  `status=${wrongReset.status} err=${wrongReset.error}`);
const mismatchReset = await req("POST", "/api/sabbak/admin/reset-password", null,
  { phone: ADMIN_PHONE, password: NEW_PW, confirm: NEW_PW + "x" });
check("reset mismatched passwords → 400", mismatchReset.status === 400, `status=${mismatchReset.status}`);
const shortReset = await req("POST", "/api/sabbak/admin/reset-password", null,
  { phone: ADMIN_PHONE, password: "abc", confirm: "abc" });
check("reset short password → 400", shortReset.status === 400, `status=${shortReset.status}`);
const okReset = await req("POST", "/api/sabbak/admin/reset-password", null,
  { phone: "+20" + ADMIN_PHONE.slice(1), password: NEW_PW, confirm: NEW_PW });
check("reset correct phone (+20 prefix) + matching passwords → 200",
  okReset.status === 200 && okReset.ok === true, `status=${okReset.status} ${String(okReset.raw || "").slice(0, 120)}`);
const oldPwUnlock = await req("POST", "/api/sabbak/admin/unlock", null, { password: ADMIN_PW });
check("after reset: OLD (env) password no longer unlocks — DB > env",
  oldPwUnlock.status === 401, `status=${oldPwUnlock.status}`);
const newPwUnlock = await req("POST", "/api/sabbak/admin/unlock", null, { password: NEW_PW });
check("after reset: NEW password unlocks → token",
  newPwUnlock.status === 200 && newPwUnlock.ok && !!newPwUnlock.token, `status=${newPwUnlock.status}`);
const newAdminTok = newPwUnlock.token || "";
const oldTokOv = await req("GET", "/api/sabbak/admin/overview", adminTok);
check("after reset: pre-reset admin session invalidated → 401",
  oldTokOv.status === 401, `status=${oldTokOv.status}`);
const newTokOv = await req("GET", "/api/sabbak/admin/overview", newAdminTok);
check("after reset: new admin token works (overview 200)",
  newTokOv.status === 200 && newTokOv.ok === true, `status=${newTokOv.status}`);
// Rate limit: 1 failure already logged above; 4 more wrong phones hit the
// 5/hour cap, so the next attempt — even with the right data — gets 429.
for (let i = 0; i < 4; i++) {
  await req("POST", "/api/sabbak/admin/reset-password", null,
    { phone: "01000000000", password: NEW_PW, confirm: NEW_PW });
}
const limited = await req("POST", "/api/sabbak/admin/reset-password", null,
  { phone: ADMIN_PHONE, password: NEW_PW, confirm: NEW_PW });
check("reset after 5 failures in an hour → 429 generic",
  limited.status === 429 && limited.error === "البيانات غير صحيحة", `status=${limited.status}`);

// ---- S. Filters tab (Rony 2026-12-09 15:24 «عاوز تبويب للفلاتر والصيانة وتركيبها لوحده» + «وتخلى جواه علاء سلامة») ----
// Job type «filters»: تركيب فلاتر + صيانة فلاتر فقط (no AC tab/type).
// Estimate null («السعر بعد المعاينة»); general filter requests route
// only to filter techs (phone_note has «فلاتر» — today Alaa only);
// completing a filter job issues NO certificate and NO warranty block.
// NOTE: adminTok was invalidated by section R — admin calls use newAdminTok.
const estF = await req("POST", "/api/sabbak/estimate", null, { job_type: "filters", bathrooms: 1 });
check("estimate filters → null + «السعر بعد المعاينة»",
  estF.status === 200 && estF.min === null && estF.max === null && estF.label === "السعر بعد المعاينة",
  `got min=${estF.min} max=${estF.max} label=${estF.label}`);
const rqF = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل فلتر", job_type: "filters", description: "تركيب فلتر 7 مراحل في المطبخ",
});
check("general filter request created + estimate null",
  rqF.status === 200 && rqF.ok && rqF.estimate_min === null && rqF.estimate_max === null,
  `status=${rqF.status} est=${rqF.estimate_min}–${rqF.estimate_max}`);
const ALAA_PHONE = seed.plumbers.find((p) => p.id === 52).phone;
const claimAlaa = await req("POST", "/api/sabbak/auth/plumber-claim", null, { phone: ALAA_PHONE, password: "alaapass1" });
check("claim Alaa with roster phone → 200, plumber_id 52",
  claimAlaa.status === 200 && claimAlaa.ok && claimAlaa.account?.plumber_id === 52,
  `got ${JSON.stringify(claimAlaa.account)}`);
const alaaTok = claimAlaa.token || "";
const alaaMe = await req("GET", "/api/sabbak/plumber/me", alaaTok);
check("Alaa inbox HAS the general filter request (filter tech)",
  alaaMe.status === 200 && alaaMe.open_requests?.some((r) => r.id === rqF.id),
  `inbox=${JSON.stringify(alaaMe.open_requests?.map((r) => r.id))}`);
const demoF = await req("GET", "/api/sabbak/plumber-demo", newAdminTok);
check("Reda demo inbox HIDES the general filter request (not a filter tech)",
  demoF.status === 200 && !demoF.open_requests?.some((r) => r.id === rqF.id),
  `inbox=${JSON.stringify(demoF.open_requests?.map((r) => r.id))}`);
const offRedaF = await req("POST", "/api/sabbak/offers", redaTok, { request_id: rqF.id, message: "أجي", price: 1000 });
check("Reda offers on general filter request → 403",
  offRedaF.status === 403, `status=${offRedaF.status}`);
const offAlaa = await req("POST", "/api/sabbak/offers", alaaTok, { request_id: rqF.id, message: "أجي أركب الفلتر", price: 1500, duration_days: 1, material: "فلتر 7 مراحل" });
check("Alaa offers on general filter request → 200",
  offAlaa.status === 200 && offAlaa.ok && offAlaa.id, `status=${offAlaa.status}`);
const chooseF = await req("POST", `/api/sabbak/requests/${rqF.id}/choose`, null, { offer_id: offAlaa.id, token: rqF.token });
check("choose Alaa's filter offer → booking created",
  chooseF.status === 200 && chooseF.ok && chooseF.booking_id, `status=${chooseF.status}`);
const doneF = await req("POST", `/api/sabbak/bookings/${chooseF.booking_id}/status`, alaaTok, { status: "done", rating_confirmed: true });
check("filter booking done → ok, NO certificate",
  doneF.status === 200 && doneF.ok && !doneF.certificate, `got ${JSON.stringify(doneF.certificate)}`);
const jobF = await req("GET", `/api/sabbak/jobs/${chooseF.booking_id}`);
check("filter job page: type filters, warranty null (تأسيس only)",
  jobF.status === 200 && jobF.job?.job_type === "filters" && jobF.job?.warranty === null,
  `got type=${jobF.job?.job_type} warranty=${JSON.stringify(jobF.job?.warranty)}`);
const drF = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل فلتر مباشر", job_type: "filters", description: "صيانة فلتر", direct_plumber_id: 52,
});
check("direct filter request to Alaa → 200",
  drF.status === 200 && drF.ok && drF.direct_plumber_id === 52, `status=${drF.status}`);
const alaaMe2 = await req("GET", "/api/sabbak/plumber/me", alaaTok);
check("Alaa inbox HAS the direct filter request",
  alaaMe2.status === 200 && alaaMe2.open_requests?.some((r) => r.id === drF.id),
  `inbox=${JSON.stringify(alaaMe2.open_requests?.map((r) => r.id))}`);
const demoF2 = await req("GET", "/api/sabbak/plumber-demo", newAdminTok);
check("Reda demo inbox HIDES the direct-to-Alaa filter request",
  demoF2.status === 200 && !demoF2.open_requests?.some((r) => r.id === drF.id),
  `inbox=${JSON.stringify(demoF2.open_requests?.map((r) => r.id))}`);
const drBenchF = await req("POST", "/api/sabbak/requests", null, {
  customer_name: "عميل فلتر", job_type: "filters", description: "صيانة فلتر", direct_plumber_id: 47,
});
check("direct filter request to bench plumber → 400", drBenchF.status === 400, `status=${drBenchF.status}`);
const rosterF = await req("GET", "/api/sabbak/plumbers");
check("roster still 21 after filters build", rosterF.count === 21 && rosterF.plumbers?.length === 21, `count=${rosterF.count}`);
const featF = await req("GET", "/api/sabbak/featured");
check("featured still exactly the 10 founders",
  featF.status === 200 && featF.count === 10 && JSON.stringify((featF.featured || []).map((f) => f.id)) === JSON.stringify(FOUNDERS),
  `got ${JSON.stringify((featF.featured || []).map((f) => f.id))}`);
const htmlF = await fetch(BASE + "/sabbak.html");
const htmlFText = await htmlF.text();
check("sabbak.html: filters nav button (data-nav=filters, 🚰 فلاتر)",
  htmlFText.includes('data-nav="filters"') && htmlFText.includes("فلاتر"));
const jsF = await fetch(BASE + "/sabbak.js");
const jsFText = await jsF.text();
check("client: vFilters + filterOrder + ?view=filters boot + install/maintenance services + zero جاد",
  jsFText.includes("vFilters") && jsFText.includes("filterOrder") && jsFText.includes('view === "filters"')
    && jsFText.includes("تركيب فلتر جديد") && jsFText.includes("صيانة فلتر") && !jsFText.includes("جاد"),
  `has vFilters=${jsFText.includes("vFilters")} filterOrder=${jsFText.includes("filterOrder")}`);

// ---- Z. Telegram push (Rony 2026-12-09 17:26 «تمام ابنيه») ----
// The mock (top of file) is the Telegram endpoint for this scratch
// server; every push below must land there with the dummy token/chat id.
const TG_CHAT = "1659677015";
const tgNoAuth = await req("POST", "/api/sabbak/admin/test-telegram", null, {});
check("test-telegram without admin token → 401", tgNoAuth.status === 401, `status=${tgNoAuth.status}`);
const hitsBefore = tgHits.length;
// NOTE: adminTok died in section R (password reset invalidates old
// sessions) — admin calls here use newAdminTok, like the rest of the file.
const tgPing = await req("POST", "/api/sabbak/admin/test-telegram", newAdminTok, {});
check("test-telegram → 200 configured:true sent:true", tgPing.status === 200 && tgPing.configured === true && tgPing.sent === true,
  `status=${tgPing.status} configured=${tgPing.configured} sent=${tgPing.sent}`);
check("mock got exactly 1 ping: right path/chat/text, no token leak in body",
  tgHits.length === hitsBefore + 1
    && tgHits[tgHits.length - 1].path === "/bottesttok/sendMessage"
    && String(tgHits[tgHits.length - 1].body.chat_id) === TG_CHAT
    && tgHits[tgHits.length - 1].body.text === "تم ربط تنبيهات سباكك ✅"
    && !JSON.stringify(tgHits[tgHits.length - 1].body).includes("testtok"),
  `hits=${JSON.stringify(tgHits.slice(hitsBefore))}`);
// A new open request fires a push — event + job type + area, NO customer name.
const tgCust = "عميل تيليجرام مميز";
const h1 = tgHits.length;
const rqTg = await req("POST", "/api/sabbak/requests", null, { customer_name: tgCust, job_type: "tasiss", area: "المحلة الكبرى", description: "اختبار تنبيه" });
await new Promise((r) => setTimeout(r, 400)); // fire-and-forget: give the push a beat to land
check("new request → 1 push «طلب سباك جديد — تأسيس» and NO customer name",
  rqTg.status === 200 && tgHits.length === h1 + 1
    && tgHits[h1].body.text.includes("طلب سباك جديد") && tgHits[h1].body.text.includes("تأسيس")
    && tgHits[h1].body.text.includes("المحلة الكبرى") && !tgHits[h1].body.text.includes(tgCust),
  `hits=${JSON.stringify(tgHits.slice(h1))}`);
// A direct request fires a push naming the plumber, still no customer name.
const h2 = tgHits.length;
const rqTgD = await req("POST", "/api/sabbak/requests", null, { customer_name: tgCust, job_type: "syana", area: "المحلة الكبرى", direct_plumber_id: 2 });
await new Promise((r) => setTimeout(r, 400));
check("direct request → push «طلب مباشر — رضا رمضان» and NO customer name",
  rqTgD.status === 200 && tgHits.length === h2 + 1
    && tgHits[h2].body.text.includes("طلب مباشر") && tgHits[h2].body.text.includes("رضا رمضان")
    && !tgHits[h2].body.text.includes(tgCust),
  `hits=${JSON.stringify(tgHits.slice(h2))}`);
// A join application fires a push with the applicant name, NEVER his phone.
const h3 = tgHits.length;
const apTg = await req("POST", "/api/sabbak/apply", null, { name: "سباك تيليجرام", phone: "01099988877", area: "المحلة الكبرى", specialties: "تأسيس" });
await new Promise((r) => setTimeout(r, 400));
check("join application → push «طلب انضمام» with name, NO phone",
  apTg.status === 200 && tgHits.length === h3 + 1
    && tgHits[h3].body.text.includes("طلب انضمام") && tgHits[h3].body.text.includes("سباك تيليجرام")
    && !tgHits[h3].body.text.includes("01099988877"),
  `hits=${JSON.stringify(tgHits.slice(h3))}`);
// Env unset → no-op: a second scratch server booted WITHOUT the TG env
// (BASE_URL2) creates a request and sends NOTHING; its test-telegram
// reports configured:false sent:false and still sends nothing.
if (BASE2) {
  const h4 = tgHits.length;
  const rqB = await req2("POST", "/api/sabbak/requests", null, { customer_name: "عميل بلا تنبيه", job_type: "syana", area: "المحلة الكبرى" });
  await new Promise((r) => setTimeout(r, 500));
  check("env-unset server: request creates, zero telegram hits",
    rqB.status === 200 && tgHits.length === h4, `status=${rqB.status} newHits=${tgHits.length - h4}`);
  const unB = await req2("POST", "/api/sabbak/admin/unlock", null, { password: ADMIN_PW });
  const tgB = await req2("POST", "/api/sabbak/admin/test-telegram", unB.token || "", {});
  check("env-unset server: test-telegram → configured:false sent:false",
    tgB.status === 200 && tgB.configured === false && tgB.sent === false,
    `status=${tgB.status} configured=${tgB.configured} sent=${tgB.sent}`);
  check("env-unset server: still zero telegram hits after test-telegram",
    tgHits.length === h4, `newHits=${tgHits.length - h4}`);
} else {
  console.log("  (skip env-unset no-op checks: BASE_URL2 not set)");
}

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
if (fails.length) console.log("FAILED:", fails.join(" | "));
process.exit(failed ? 1 : 0);
