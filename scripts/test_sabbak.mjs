// سباكك — full verification against a SCRATCH server only.
// Run: DB_PATH=/tmp/sabbak-test5/jadtherm.db PORT=3100 node server.js &
//      BASE_URL=http://localhost:3100 ADMIN_PW=<pw> node scripts/test_sabbak.mjs
// ADMIN_PW is required (env only — never in source): the demo lock, priced
// offers, certificates and the rating-confirm step all need the admin token.
// Checks the NEW honest behavior (2026-12-09): تأسيس estimates null, offers
// require a price, demo endpoints admin-gated, SBK certificates on تأسيس-done
// only, rating needs the plumber confirm flag, public portfolio titles carry
// no customer names, support number is the public 01010868406 tel link.
const BASE = process.env.BASE_URL || "http://localhost:3100";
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
const hasJad = (s) => String(s).includes("جاد");
const hasRony = (s) => String(s).includes(RONY);
const hasWa = (s) => String(s).includes("wa.me");
const fullPhoneRe = /\b01[0-9]{9}\b/;
const maskedRe = /^\d{3}••••••\d{2}$/;

console.log("== سباكك — verification ==");
console.log(`BASE=${BASE}`);

// ---- A. Roster: exactly 20, core-first, masked, no leaks ----
const roster = await req("GET", "/api/sabbak/plumbers");
check("roster 200 + ok", roster.status === 200 && roster.ok === true, `status=${roster.status}`);
check("roster count exactly 20", roster.count === 20 && roster.plumbers?.length === 20, `count=${roster.count}`);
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
  check("overview counts 51/20/31/10 core/53 photos",
    ov.status === 200 && c.plumbers === 51 && c.visible_plumbers === 20 && c.hidden_plumbers === 31 && c.jad_core === 10 && c.portfolio_photos === 53,
    `got ${JSON.stringify(c)}`);
  const admPl = await req("GET", "/api/sabbak/admin/plumbers", adminTok);
  check("admin plumber list = 51 rows with full phones",
    admPl.status === 200 && admPl.plumbers?.length === 51 && admPl.plumbers?.some((p) => fullPhoneRe.test(String(p.phone || ""))),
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

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
if (fails.length) console.log("FAILED:", fails.join(" | "));
process.exit(failed ? 1 : 0);
