/* سباكك — واجهة العميل + عرض السباك التجريبي + الإدارة المخفية.
   الواجهة العامة محايدة تماماً: لا اسم ولا شعار ولا رقم خارجي.
   الإدارة لا تظهر إلا بالدخول المخفي (5 نقرات على العنوان + كلمة سر). */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

const JOB_LABELS = { tasiss: "تأسيس", tashteeb: "تشطيب", syana: "صيانة", tasreeb: "تسريب / كشف تسريب" };
const JOB_DESC = {
  tasiss: "مواسير وصرف لشقة جديدة",
  tashteeb: "حمام ومطبخ وخلاطات",
  syana: "إصلاح وتغيير قطع",
  tasreeb: "تسريب مياه أو صرف — مع جهاز كشف التسريب",
};
const EST = {
  base: [2000, 37500],
  baths: { 1: [3750, 12000], 2: [3350, 12000], 3: [800, 30000], 4: [2000, 37500], 5: [700, 65000] },
  oneBath: { "new": [3750, 18000], update: [3500, 10000], other_exposed_noinsul: [4500, 6000] },
};
function estimateRange(job, baths, nature, pipes, insulation) {
  // كل أنواع الشغل: السعر بعد المعاينة فقط (لا نطاق تقديري) — قرار روني
  // 2026-12-09: التشطيب «بعد المعاينة» زي التأسيس والصيانة والتسريب،
  // والفلاتر 2026-12-09 15:24.
  if (job === "tasiss" || job === "tashteeb" || job === "syana" || job === "tasreeb" || job === "filters") return null;
  const b = Number(baths);
  if (b === 1 && nature) {
    if (nature === "new") return EST.oneBath["new"];
    if (nature === "update") return EST.oneBath.update;
    if (nature === "other" && pipes === "exposed" && insulation === "no") return EST.oneBath.other_exposed_noinsul;
    return EST.baths[1];
  }
  if (EST.baths[b]) return EST.baths[b];
  if (b >= 5) return EST.baths[5];
  return EST.base;
}

let VIEW = "home";
let PLUMBERS = null;
let SCROLL_TO_REQ = false; // job page CTA «اطلب سباك معتمد» → home, scrolled to the request card
let PENDING_DIRECT = null; // {id, name} — the request came from a job page: it goes to THAT plumber only
let DIRECT_JOB = null; // plumber of the job page currently open (set by vJob)
function goRequest() {
  PENDING_DIRECT = DIRECT_JOB ? { id: DIRECT_JOB.id, name: DIRECT_JOB.name } : null;
  SCROLL_TO_REQ = true; show("home");
}
let QB = { job: null, baths: null, nature: null, pipes: null, insulation: null };
let TOKENS = JSON.parse(localStorage.getItem("sbk_tokens") || '{"requests":[],"bookings":[],"support":[]}');
function saveTokens() { localStorage.setItem("sbk_tokens", JSON.stringify(TOKENS)); }
/* Account session (Rony 2026-12-09 10:23 «وابنى الحسابات»): phone-keyed
   customer/plumber login, persisted in localStorage (unlike the admin
   token, which lives in sessionStorage and is Rony-only). */
let ACCT = JSON.parse(localStorage.getItem("sbk_account") || "null");
function accountToken() { return (ACCT && ACCT.token) || ""; }
function saveAccount() {
  if (ACCT) localStorage.setItem("sbk_account", JSON.stringify(ACCT));
  else localStorage.removeItem("sbk_account");
}
function adminToken() { return sessionStorage.getItem("sbk_admin") || ""; }

async function api(method, path, body, auth) {
  const headers = { "Content-Type": "application/json" };
  // auth === true → admin token (Rony). Otherwise the account token rides
  // along when logged in, so creates link to the account automatically;
  // public routes simply ignore it.
  const t = auth === true ? adminToken() : accountToken();
  if (t) headers.Authorization = "Bearer " + t;
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ("خطأ " + r.status));
  return j;
}
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3200);
}
function loading() { $("#app").innerHTML = '<div class="card"><div class="skel"></div><div class="skel"></div><div class="skel" style="width:60%"></div></div>'; }
function setNav(v) {
  document.querySelectorAll("#bottomNav button").forEach((b) => b.classList.toggle("on", b.dataset.nav === v));
  $("#bottomNav").classList.toggle("hidden", v === "admin");
  $("#foot").classList.toggle("hidden", v === "admin");
}
function openLb(src) { $("#lbImg").src = src; $("#lightbox").classList.remove("hidden"); }
$("#lbClose").onclick = () => $("#lightbox").classList.add("hidden");
$("#lightbox").onclick = (e) => { if (e.target.id === "lightbox") $("#lightbox").classList.add("hidden"); };
$("#supportBtn").onclick = () => show("support");
document.querySelectorAll("#bottomNav button").forEach((b) => (b.onclick = () => show(b.dataset.nav)));

/* ---------------- hidden admin entry: 5 taps on the title ----------------
   The plumber demo is admin-gated too: the demo button opens this same
   password dialog first, and only after unlock does it load the demo. */
let taps = [];
let pendingDemo = false;
$("#brandTitle").addEventListener("click", () => {
  const now = Date.now();
  taps = taps.filter((t) => now - t < 4000);
  taps.push(now);
  if (taps.length >= 5) {
    taps = [];
    $("#pwModal").classList.remove("hidden");
    setTimeout(() => $("#pwInput").focus(), 50);
  }
});
$("#pwCancel").onclick = () => {
  $("#pwModal").classList.add("hidden");
  $("#pwInput").value = ""; $("#pwErr").classList.add("hidden");
  $("#rsPhone").value = ""; $("#rsPw").value = ""; $("#rsPw2").value = "";
  $("#pwLoginBox").classList.remove("hidden"); $("#pwResetBox").classList.add("hidden");
};
$("#pwInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#pwGo").click(); });
$("#pwGo").onclick = async () => {
  const pw = $("#pwInput").value;
  try {
    const j = await api("POST", "/api/sabbak/admin/unlock", { password: pw });
    sessionStorage.setItem("sbk_admin", j.token);
    $("#pwModal").classList.add("hidden");
    $("#pwInput").value = "";
    $("#pwErr").classList.add("hidden");
    if (pendingDemo) { pendingDemo = false; show("plumber"); }
    else show("admin");
  } catch (e) {
    $("#pwErr").classList.remove("hidden");
  }
};
/* Show/hide eye for password fields (Rony 2026-12-09 «عين تورينى الباص
   ورد»). Never logs a password value. */
function attachEye(btnId, inputId) {
  const btn = document.getElementById(btnId), inp = document.getElementById(inputId);
  if (!btn || !inp) return;
  btn.onclick = () => {
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    btn.textContent = show ? "🙈" : "👁";
    btn.setAttribute("aria-label", show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور");
  };
}
attachEye("pwEye", "pwInput");
attachEye("rsEye", "rsPw");
attachEye("rsEye2", "rsPw2");
/* Phone-verified admin password reset: «نسيت الباسورد؟» → reset form. */
function showResetBox(on) {
  $("#pwLoginBox").classList.toggle("hidden", on);
  $("#pwResetBox").classList.toggle("hidden", !on);
  $("#rsErr").classList.add("hidden");
  if (on) setTimeout(() => $("#rsPhone").focus(), 50);
}
$("#pwForgot").onclick = () => showResetBox(true);
$("#rsBack").onclick = () => showResetBox(false);
$("#rsPw2").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#rsGo").click(); });
$("#rsGo").onclick = async () => {
  const phone = $("#rsPhone").value.trim();
  const pw = $("#rsPw").value, pw2 = $("#rsPw2").value;
  const err = $("#rsErr");
  if (!phone) { err.textContent = "اكتب رقم التليفون"; err.classList.remove("hidden"); return; }
  if (!pw || pw.length < 6) { err.textContent = "كلمة المرور الجديدة 6 أحرف على الأقل"; err.classList.remove("hidden"); return; }
  if (pw !== pw2) { err.textContent = "كلمتا المرور مش متطابقين"; err.classList.remove("hidden"); return; }
  try {
    await api("POST", "/api/sabbak/admin/reset-password", { phone, password: pw, confirm: pw2 });
    $("#rsPhone").value = ""; $("#rsPw").value = ""; $("#rsPw2").value = "";
    showResetBox(false);
    toast("اتغيّرت كلمة المرور — ادخل بيها دلوقتي");
    setTimeout(() => $("#pwInput").focus(), 50);
  } catch (e) {
    err.textContent = e.message || "البيانات غير صحيحة";
    err.classList.remove("hidden");
  }
};
async function adminLogout() {
  try { await api("POST", "/api/sabbak/admin/lock", {}, true); } catch {}
  sessionStorage.removeItem("sbk_admin");
  toast("خرجت من الإدارة");
  show("home");
}

/* The plumber demo is admin-only: no password, no demo. */
function enterPlumberDemo() {
  if (adminToken()) { show("plumber"); return; }
  pendingDemo = true;
  $("#pwModal").classList.remove("hidden");
  setTimeout(() => $("#pwInput").focus(), 50);
}

/* ---------------- shared bits ---------------- */
function badgeHtml(p) {
  // Public cards show only verified data: badge if approved, otherwise nothing.
  if (p.badge === "approved") return '<span class="badge ok">✓ سباك معتمد</span>';
  return "";
}
function phoneHtml(p) {
  if (!p.phone_masked) return `<div class="phone">غير مقروء — بانتظار التأكيد</div>`;
  let h = `<div class="phone">${esc(p.phone_masked)} — تواصل من داخل التطبيق</div>`;
  if (p.phone_status === "unconfirmed" && p.phone_note) h += `<div><span class="badge warn">${esc(p.phone_note)}</span></div>`;
  return h;
}
function plumberCard(p) {
  const initial = (p.name || "?").trim().charAt(0);
  const thumbs = p.photos_count > 0
    ? (p.photos_sample || []).map((ph) => `<img src="${esc(ph.url)}" alt="" loading="lazy" onclick="openLb('${esc(ph.url)}')">`).join("")
    : `<div class="ph">صور<br>مثال</div><div class="ph">صور<br>مثال</div><div class="ph">صور<br>مثال</div>`;
  return `<div class="plumber">
    <div class="avatar">${esc(initial)}</div>
    <div class="info">
      <b>${esc(p.name)}</b>${badgeHtml(p)}
      <div class="meta">${esc(p.area)} (منطقة الإطلاق)</div>
      ${phoneHtml(p)}
      <div class="meta">${p.rating_count > 0 ? `تقييمات موثقة: ${p.rating_count}` : "لسه مفيش تقييم"}${p.jobs_count != null ? ` — شغلانات: ${p.jobs_count}` : ""}</div>
      <div class="thumbs">${thumbs}</div>
      <div class="mt"><button class="btn aqua small" onclick="show('profile', ${p.id})">شوف ملفه واحجز معاد</button></div>
    </div>
  </div>`;
}
async function getPlumbers() {
  if (!PLUMBERS) {
    const j = await api("GET", "/api/sabbak/plumbers");
    PLUMBERS = j.plumbers;
  }
  return PLUMBERS;
}

/* ---------------- rotating «سباك معتمد» showcase (Rony 2026-12-09) --------
   Ad-style hero carousel on home: the 10 Jad-core founders in Rony's two
   groups — group A (6: Mahmoud, Reda, Ahmed, Mohsen, Tarek, Abdullah)
   shows for 2 minutes, then group B (the other 4: El-Saeed, Aqr, Hommos,
   Shar) for 2 minutes, alternating forever. One slide per founder, fades
   every 5s, pauses while the customer touches/swipes it, dots + arrows +
   swipe. Tap the photo → his profile. «اطلب السباك ده» → direct request
   to THAT plumber (the 37267f3 flow — his file grows). The first slide of
   the day rotates (day-of-year % group size) so nobody is pinned first.
   Zero founders visible → no carousel at all (no empty box, no text). */
let FEATURED = null;
let FEAT_TIMER = null;
let FEAT_GROUP_TIMER = null;
let FEAT_IDX = 0;
let FEAT_GROUP = "A";
const FEAT_SLIDE_MS = 5000;
const FEAT_GROUP_MS = 120000; // 2 minutes per group (Rony 2026-12-09 09:43)
function stopFeatTimer() { if (FEAT_TIMER) { clearInterval(FEAT_TIMER); FEAT_TIMER = null; } }
function stopFeatGroupTimer() { if (FEAT_GROUP_TIMER) { clearInterval(FEAT_GROUP_TIMER); FEAT_GROUP_TIMER = null; } }
function stopFeatTimers() { stopFeatTimer(); stopFeatGroupTimer(); }
async function getFeatured() {
  if (!FEATURED) {
    try { const j = await api("GET", "/api/sabbak/featured"); FEATURED = j.featured || []; }
    catch { FEATURED = []; }
  }
  return FEATURED;
}
function featGroupSlides() { return (FEATURED || []).filter((f) => f.group === FEAT_GROUP); }
function featSlide(f, i) {
  const avg = f.rating_avg != null ? Math.round(f.rating_avg) : 0;
  const stars = f.rating_count > 0 ? "★".repeat(avg) + "☆".repeat(5 - avg) : "☆☆☆☆☆";
  const initial = (f.name || "?").trim().charAt(0);
  const media = f.work_photo
    ? `<img src="${esc(f.work_photo)}" alt="" loading="lazy">`
    : `<div class="feat-nophoto"><span>${esc(initial)}</span></div>`;
  return `<div class="feat-slide${i === 0 ? " on" : ""}" data-i="${i}">
    <div class="feat-media" data-id="${f.id}">${media}</div>
    <div class="feat-body">
      <div class="feat-name"><b>${esc(f.name)}</b><span class="badge ok">✓ سباك معتمد</span></div>
      <div class="feat-meta"><span class="stars-gold">${stars}</span>${f.rating_count > 0 ? ` — ${f.rating_count} تقييم موثق` : " — لسه مفيش تقييم"} • ${esc(f.area)}</div>
      <button class="btn aqua feat-order" type="button" data-id="${f.id}" data-name="${esc(f.name)}">اطلب السباك ده</button>
    </div>
  </div>`;
}
function featShow(i) {
  const slides = document.querySelectorAll("#featView .feat-slide");
  const dots = document.querySelectorAll("#featDots .feat-dot");
  if (!slides.length) return;
  FEAT_IDX = ((i % slides.length) + slides.length) % slides.length;
  slides.forEach((s, k) => s.classList.toggle("on", k === FEAT_IDX));
  dots.forEach((d, k) => d.classList.toggle("on", k === FEAT_IDX));
}
function featRestart() {
  stopFeatTimer();
  if (!document.getElementById("featBox") || document.hidden) return;
  FEAT_TIMER = setInterval(() => featShow(FEAT_IDX + 1), FEAT_SLIDE_MS);
}
function featStartGroupTimer() {
  stopFeatGroupTimer();
  if (!document.getElementById("featBox") || document.hidden) return;
  FEAT_GROUP_TIMER = setInterval(featSwitchGroup, FEAT_GROUP_MS);
}
function featStart() {
  stopFeatTimer(); stopFeatGroupTimer();
  if (!document.getElementById("featBox")) return;
  const n = document.querySelectorAll("#featView .feat-slide").length;
  if (!n) return;
  FEAT_IDX = Math.floor(Date.now() / 86400000) % n;
  featShow(FEAT_IDX);
  featRestart();
  featStartGroupTimer();
}
// Group switch: 2 minutes of A, then 2 minutes of B, alternating forever.
// Rebuilds the slides + dots for the new group (same wiring, same fade).
function featSwitchGroup() {
  FEAT_GROUP = FEAT_GROUP === "A" ? "B" : "A";
  featRender();
}
function featWireSlides() {
  document.querySelectorAll("#featDots .feat-dot").forEach((d) => (d.onclick = () => { featShow(Number(d.dataset.i)); featRestart(); }));
  document.querySelectorAll(".feat-media").forEach((m) => (m.onclick = () => show("profile", Number(m.dataset.id))));
  document.querySelectorAll(".feat-order").forEach((b) => (b.onclick = () => featOrder(Number(b.dataset.id), b.dataset.name)));
}
function featRender() {
  const box = document.getElementById("featBox");
  if (!box) return;
  let slides = featGroupSlides();
  if (!slides.length) {
    // This group emptied (a founder was hidden) — try the other group;
    // if both are empty, drop the carousel entirely (no empty box).
    FEAT_GROUP = FEAT_GROUP === "A" ? "B" : "A";
    slides = featGroupSlides();
    if (!slides.length) { box.remove(); stopFeatTimers(); return; }
  }
  document.getElementById("featView").innerHTML = slides.map((f, i) => featSlide(f, i)).join("");
  document.getElementById("featDots").innerHTML = slides.map((f, i) => `<button type="button" class="feat-dot${i === 0 ? " on" : ""}" data-i="${i}" aria-label="السباك ${i + 1} من ${slides.length}"></button>`).join("");
  featWireSlides();
  FEAT_IDX = 0;
  featShow(0);
  featRestart();
  featStartGroupTimer();
}
function featOrder(id, name) { DIRECT_JOB = { id, name }; goRequest(); }
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopFeatTimers();
  else if (document.getElementById("featBox")) { featRestart(); featStartGroupTimer(); }
});

/* ---------------- admin notification poll (60s, admin view only) -------- */
let ADMIN_POLL = null;
function stopAdminPoll() { if (ADMIN_POLL) { clearInterval(ADMIN_POLL); ADMIN_POLL = null; } }

/* ---------------- views ---------------- */
async function show(view, arg) {
  VIEW = view;
  stopFeatTimers(); // the home carousel rotates only while home is on screen
  stopAdminPoll(); // the notification bell polls only while the admin view is open
  document.querySelectorAll(".watermark").forEach((w) => w.remove()); // plumber name watermark lives only on plumber views
  setNav(view);
  window.scrollTo(0, 0);
  try {
    if (view === "home") await vHome();
    else if (view === "plumbers") await vPlumbers();
    else if (view === "filters") await vFilters();
    else if (view === "profile") await vProfile(arg);
    else if (view === "job") await vJob(arg);
    else if (view === "requests") await vRequests();
    else if (view === "bookings") await vBookings();
    else if (view === "support") await vSupport();
    else if (view === "leak") vLeak();
    else if (view === "account") await vAccount();
    else if (view === "plumberme") await vPlumberMe();
    else if (view === "plumber") await vPlumberDemo();
    else if (view === "admin") await vAdmin();
  } catch (e) {
    $("#app").innerHTML = `<div class="card center"><b>حصلت مشكلة</b><p class="muted">${esc(e.message)}</p><button class="btn ghost" onclick="show('home')">رجوع للرئيسية</button></div>`;
  }
}

async function vHome() {
  loading();
  const plumbers = await getPlumbers();
  const featured = await getFeatured();
  const approved = plumbers.filter((p) => p.badge === "approved");
  const photos = plumbers.reduce((s, p) => s + (p.photos_count || 0), 0);
  const top = plumbers.slice(0, 6);
  QB = { job: null, baths: null, nature: null, pipes: null, insulation: null };
  // A request that arrived from a job page is addressed to THAT plumber only.
  // Any other way into home is a general request to all 20 plumbers.
  let directPlumber = SCROLL_TO_REQ ? PENDING_DIRECT : null;
  PENDING_DIRECT = null;
  // Rotating «سباك معتمد» showcase — the 10 founders in Rony's two groups.
  // Group A renders first (or B if A is empty); after 2 minutes the
  // carousel switches groups, then back, alternating. Zero founders
  // visible → nothing renders (no empty box, no pending text).
  const featFirst = featured.filter((f) => f.group === "A");
  // NOTE: this local must NOT be named `featStart` — that is the global
  // function that starts the carousel timers (called below); a local const
  // with the same name shadows it and `featStart()` throws
  // «featStart is not a function», wiping the whole home view (2026-12-09).
  const featFirstSlides = featFirst.length ? featFirst : featured.filter((f) => f.group === "B");
  FEAT_GROUP = featFirst.length ? "A" : "B";
  const featHtml = featFirstSlides.length ? `
  <div class="feat" id="featBox" role="region" aria-label="سباكين معتمدين">
    <div class="feat-viewport" id="featView">
      ${featFirstSlides.map((f, i) => featSlide(f, i)).join("")}
    </div>
    <button class="feat-arrow prev" type="button" id="featPrev" aria-label="السباك اللي قبله">›</button>
    <button class="feat-arrow next" type="button" id="featNext" aria-label="السباك اللي بعده">‹</button>
    <div class="feat-dots" id="featDots">
      ${featFirstSlides.map((f, i) => `<button type="button" class="feat-dot${i === 0 ? " on" : ""}" data-i="${i}" aria-label="السباك ${i + 1} من ${featFirstSlides.length}"></button>`).join("")}
    </div>
  </div>` : "";
  $("#app").innerHTML = `
  ${featHtml}
  <div class="hero">
    <h1>سباك معتمد، خامات معتمدة،<br>وضمان 50 سنة على التأسيس</h1>
    <p>الخامات المعتمدة فقط — مفيش اختيار تاني. شوف شغل السباك وصوره وتقييمه قبل ما تختار.</p>
    <div class="chips">
      <span class="chip">✓ ضمان 50 سنة على التأسيس</span>
      <span class="chip">✓ سباك معتمد</span>
      <span class="chip">✓ السعر بعد المعاينة</span>
    </div>
    <div class="counters">
      <div class="counter"><b>${plumbers.length}</b><span>سباك في المحلة</span></div>
      <div class="counter"><b>50 سنة</b><span>ضمان التأسيس</span></div>
      <div class="counter"><b>${photos}</b><span>صورة شغل حقيقية</span></div>
    </div>
  </div>

  <div class="card">
    <h2>اطلب سباك في ٣ خطوات</h2>
    <div class="steps">
      <div class="step"><div class="n">1</div><b>اوصف طلبك</b><span>جاوب على الأسئلة في دقيقتين — مجاناً</span></div>
      <div class="step"><div class="n">2</div><b>توصلك العروض</b><span>من السباكين المعتمدين المناسبين</span></div>
      <div class="step"><div class="n">3</div><b>قارن واختار</b><span>اسأل، اقرا التقييمات الموثقة، اختار أفضل عرض</span></div>
    </div>
  </div>

  <div class="card" id="reqCard">
    <h2>انشر طلب شغل</h2>
    ${directPlumber ? `<div class="notice ok" id="directBox">بتطلب: <b>${esc(directPlumber.name)}</b> — الطلب ده موجّه للسباك ده بس، وهو اللي هيبعت عرضه. <button class="btn ghost small" type="button" id="clearDirect">إلغاء التوجيه — طلب عام لكل السباكين</button></div>` : ""}
    <div class="field"><label>نوع الشغل</label>
      <div class="opt-grid cols4" id="jobBtns">
        ${Object.entries(JOB_LABELS).map(([k, v]) => `<button type="button" class="opt" data-job="${k}">${v}<small>${esc(JOB_DESC[k])}</small></button>`).join("")}
      </div>
    </div>
    <div id="leakHint"></div>
    <div id="qbBox" class="hidden">
      <div class="opt-label">عدد الحمامات</div>
      <div class="opt-grid cols4" id="bathBtns">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="opt" data-bath="${n}">${n === 5 ? "5+" : n}</button>`).join("")}
      </div>
      <div id="natureBox" class="hidden">
        <div class="opt-label">طبيعة الشغل (حمام واحد)</div>
        <div class="opt-grid" id="natureBtns">
          <button type="button" class="opt" data-nature="new">بناء جديد</button>
          <button type="button" class="opt" data-nature="update">تحديث سباكة قديمة</button>
          <button type="button" class="opt" data-nature="other">أخرى</button>
        </div>
      </div>
      <div class="opt-label">المواسير</div>
      <div class="opt-grid" id="pipeBtns">
        <button type="button" class="opt" data-pipe="buried">دفن</button>
        <button type="button" class="opt" data-pipe="exposed">ظاهر</button>
      </div>
      <div class="opt-label">العزل</div>
      <div class="opt-grid" id="insulBtns">
        <button type="button" class="opt" data-insul="yes">عزل: نعم</button>
        <button type="button" class="opt" data-insul="no">عزل: لا</button>
      </div>
      <div class="estimate" id="estBox"></div>
    </div>
    <div class="field"><label>اسمك</label><input id="rqName" placeholder="مثال: أحمد" value="${ACCT && ACCT.role === "customer" ? esc(ACCT.name) : ""}"></div>
    <div class="field"><label>اوصف اللي محتاجه</label><textarea id="rqDesc" placeholder="مثال: تأسيس سباكة شقة جديدة — حمامين ومطبخ"></textarea></div>
    <div class="field"><label>المنطقة</label><input id="rqArea" value="المحلة الكبرى"></div>
    <div class="field"><label>الوقت المناسب</label>
      <select id="rqTiming">
        <option>في أقرب وقت</option><option>النهاردة</option><option>بكرة</option><option>الأسبوع ده</option>
      </select>
    </div>
    <div class="notice">الطلب مجاني، والسباكين المعتمدين هيبعتوا عروضهم عليه. السعر يحدد بعد المعاينة.</div>
    <button class="btn block mt" id="rqSubmit">انشر الطلب مجاناً</button>
  </div>

  <div class="leak-card">
    <h2>💧 كشف تسريب المياه</h2>
    <p class="muted" style="line-height:1.8;margin:6px 0">
      جهاز كشف تسريب داخل المواسير بيحدد مكان التسريب بالظبط — من غير تكسير عشوائي في الأرضيات والحوائط، وبيوفر وقت ومجهود.
      <br>منطقة الخدمة: <b style="color:#0a2540">المحلة الكبرى – الشعبية</b>
    </p>
    <button class="btn aqua block" onclick="show('leak')">اطلب كشف تسريب</button>
    <p class="small muted" style="margin:8px 0 0">الحجز عن طريق خدمة العملاء في التطبيق — والمسؤول بيرد عليك ويحدد المعاد.</p>
  </div>

  <div class="card">
    <h2>سباكين معتمدين بصور شغل حقيقية</h2>
    ${approved.map(plumberCard).join("")}
    <button class="btn ghost block mt" onclick="show('plumbers')">شوف كل السباكين (${plumbers.length})</button>
  </div>

  <div class="card">
    <h2>سباكين من المحلة</h2>
    ${top.filter((p) => p.badge !== "approved").slice(0, 4).map(plumberCard).join("")}
  </div>

  <div class="card center">
    <h2>إنت سباك؟ انضم لـ«سباكك»</h2>
    <p class="muted" style="line-height:1.8">الشغل يجيلك من التطبيق، والشغل بخامات معتمدة، والعميل بياخد ضمان 50 سنة على التأسيس، وانت بتكسب نقط وكوبونات.</p>
    <div class="field" style="text-align:right"><label>اسمك</label><input id="apName" placeholder="اسمك بالكامل"></div>
    <div class="field" style="text-align:right"><label>تليفونك</label><input id="apPhone" placeholder="01xxxxxxxxx" inputmode="tel"></div>
    <div class="field" style="text-align:right"><label>منطقتك</label><input id="apArea" value="المحلة الكبرى"></div>
    <div class="field" style="text-align:right"><label>تخصصاتك</label><input id="apSpec" placeholder="مثال: تأسيس، تشطيب، صيانة"></div>
    <button class="btn block mt" id="apSubmit">ابعت طلب الانضمام</button>
    <p class="small muted">طلبك بيستنى موافقة الإدارة قبل ما ملفك يظهر.</p>
  </div>

  <div class="card center">
    <button class="btn ghost" onclick="enterPlumberDemo()">دخول السباك (تجريبي)</button>
    <p class="small muted" style="margin:8px 0 0">عرض تجريبي لملف سباك واحد — رضا رمضان — للإدارة فقط.</p>
  </div>`;

  // --- featured carousel wiring (arrows, dots, swipe, pause on touch) ---
  // Arrows + swipe live on elements that survive group re-renders; the
  // dots/media/order buttons are rebuilt per group by featRender, so they
  // are (re)bound by featWireSlides().
  if (featured.length) {
    $("#featNext").onclick = () => { featShow(FEAT_IDX + 1); featRestart(); };
    $("#featPrev").onclick = () => { featShow(FEAT_IDX - 1); featRestart(); };
    featWireSlides();
    const view = $("#featView");
    let sx = 0, sy = 0;
    view.addEventListener("touchstart", (e) => {
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      stopFeatTimers(); // pause slide + group clocks while the customer touches/swipes it
    }, { passive: true });
    view.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) featShow(FEAT_IDX + (dx < 0 ? 1 : -1)); // swipe left = next (RTL)
      featRestart(); featStartGroupTimer();
    }, { passive: true });
    featStart();
  }

  // --- quote builder wiring ---
  const paint = () => {
    document.querySelectorAll("#jobBtns .opt").forEach((b) => b.classList.toggle("on", b.dataset.job === QB.job));
    document.querySelectorAll("#bathBtns .opt").forEach((b) => b.classList.toggle("on", Number(b.dataset.bath) === QB.baths));
    document.querySelectorAll("#natureBtns .opt").forEach((b) => b.classList.toggle("on", b.dataset.nature === QB.nature));
    document.querySelectorAll("#pipeBtns .opt").forEach((b) => b.classList.toggle("on", b.dataset.pipe === QB.pipes));
    document.querySelectorAll("#insulBtns .opt").forEach((b) => b.classList.toggle("on", b.dataset.insul === QB.insulation));
    $("#natureBox").classList.toggle("hidden", QB.baths !== 1);
    const est = estimateRange(QB.job, QB.baths, QB.nature, QB.pipes, QB.insulation);
    $("#estBox").innerHTML = est
      ? `<b>${fmt(est[0])} – ${fmt(est[1])} جنيه</b><span>نطاق تقديري — السعر النهائي بعد المعاينة</span>`
      : `<b>السعر بعد المعاينة</b><span>السباك يبعت عرضه بعد ما يشوف الشغل</span>`;
  };
  document.querySelectorAll("#jobBtns .opt").forEach((b) => (b.onclick = () => {
    QB.job = b.dataset.job;
    $("#qbBox").classList.remove("hidden");
    $("#leakHint").innerHTML = QB.job === "tasreeb"
      ? `<div class="notice">عندك تسريب؟ جهاز كشف التسريب بيحدد مكانه بالظبط من غير تكسير عشوائي. <button class="btn aqua small" type="button" onclick="show('leak')">اطلب كشف تسريب</button></div>`
      : "";
    paint();
  }));
  document.querySelectorAll("#bathBtns .opt").forEach((b) => (b.onclick = () => { QB.baths = Number(b.dataset.bath); if (QB.baths !== 1) QB.nature = null; paint(); }));
  document.querySelectorAll("#natureBtns .opt").forEach((b) => (b.onclick = () => { QB.nature = b.dataset.nature; paint(); }));
  document.querySelectorAll("#pipeBtns .opt").forEach((b) => (b.onclick = () => { QB.pipes = b.dataset.pipe; paint(); }));
  document.querySelectorAll("#insulBtns .opt").forEach((b) => (b.onclick = () => { QB.insulation = b.dataset.insul; paint(); }));
  paint();

  const cd = $("#clearDirect");
  if (cd) cd.onclick = () => { directPlumber = null; const b = $("#directBox"); if (b) b.remove(); };
  $("#rqSubmit").onclick = async () => {
    const name = $("#rqName").value.trim();
    const desc = $("#rqDesc").value.trim();
    if (!QB.job) return toast("اختار نوع الشغل الأول");
    if (!name) return toast("اكتب اسمك");
    if (!desc) return toast("اوصف اللي محتاجه");
    const extra = [];
    if (QB.baths) extra.push(`عدد الحمامات: ${QB.baths === 5 ? "5+" : QB.baths}`);
    if (QB.pipes) extra.push(`المواسير: ${QB.pipes === "buried" ? "دفن" : "ظاهر"}`);
    if (QB.insulation) extra.push(`العزل: ${QB.insulation === "yes" ? "نعم" : "لا"}`);
    try {
      const j = await api("POST", "/api/sabbak/requests", {
        customer_name: name, job_type: QB.job, area: $("#rqArea").value.trim() || "المحلة الكبرى",
        timing: $("#rqTiming").value, description: desc + (extra.length ? ` (${extra.join(" — ")})` : ""),
        bathrooms: QB.baths, job_nature: QB.nature, pipes: QB.pipes, insulation: QB.insulation,
        direct_plumber_id: directPlumber ? directPlumber.id : null,
      });
      TOKENS.requests.push(j.token);
      saveTokens();
      toast(directPlumber ? `اتنشر طلبك لـ ${directPlumber.name} — هيبعت عرضه قريب` : "اتنشر طلبك — السباكين المعتمدين هيبعتوا عروضهم");
      show("requests");
    } catch (e) { toast(e.message); }
  };
  $("#apSubmit").onclick = async () => {
    const name = $("#apName").value.trim();
    const phone = $("#apPhone").value.trim();
    if (!name || !phone) return toast("اكتب اسمك وتليفونك");
    try {
      await api("POST", "/api/sabbak/apply", { name, phone, area: $("#apArea").value.trim(), specialties: $("#apSpec").value.trim() });
      toast("اتبعت طلبك — بيستنى موافقة الإدارة");
      $("#apName").value = ""; $("#apPhone").value = ""; $("#apSpec").value = "";
    } catch (e) { toast(e.message); }
  };
  if (SCROLL_TO_REQ) {
    SCROLL_TO_REQ = false;
    setTimeout(() => { const el = document.getElementById("reqCard"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 80);
  }
}

async function vPlumbers() {
  loading();
  const plumbers = await getPlumbers();
  $("#app").innerHTML = `
  <div class="card">
    <h2>سباكين المحلة الكبرى (${plumbers.length})</h2>
    <div class="field"><input id="plSearch" placeholder="دوّر بالاسم..."></div>
    <div id="plList"></div>
  </div>`;
  const render = (q) => {
    const list = plumbers.filter((p) => !q || p.name.includes(q));
    $("#plList").innerHTML = list.length ? list.map(plumberCard).join("") : `<p class="muted center">مفيش نتيجة مطابقة.</p>`;
  };
  $("#plSearch").oninput = (e) => render(e.target.value.trim());
  render("");
}

/* ---------------- «فلاتر» tab (Rony 2026-12-09 15:24) ----------------
   Filters have their own tab — install + maintenance only, no other
   service, no prices (price after inspection like everything else).
   The techs listed are the roster plumbers whose specialty (phone_note)
   mentions «فلاتر» — general, so a future filter tech joins the tab
   automatically (today: علاء سلامة only). AC maintenance stays
   profile-only (no AC tab, no AC job type). No warranty block and no
   certificate for filter jobs — warranty is تأسيس only. */
const FILTER_SERVICES = { install: "تركيب فلتر جديد", maintenance: "صيانة فلتر" };
let FILTER_DIRECT = null; // {id, name} — request addressed to one filter tech
let FILTER_SERVICE = "install";
function paintFilterDirect() {
  const box = $("#filterDirectBox");
  if (!box) return;
  box.innerHTML = FILTER_DIRECT
    ? `<div class="notice ok">بتطلب: <b>${esc(FILTER_DIRECT.name)}</b> — الطلب ده موجّه للفني ده بس، وهو اللي هيبعت عرضه. <button class="btn ghost small" type="button" id="filterClearDirect">إلغاء التوجيه — طلب عام لفنيي الفلاتر</button></div>`
    : "";
  const cd = $("#filterClearDirect");
  if (cd) cd.onclick = () => { FILTER_DIRECT = null; paintFilterDirect(); };
}
function filterOrder(id, name) {
  FILTER_DIRECT = { id, name };
  paintFilterDirect();
  const el = document.getElementById("filterReqCard");
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}
async function vFilters() {
  loading();
  FILTER_DIRECT = null;
  const plumbers = await getPlumbers();
  const techs = plumbers.filter((p) => String(p.phone_note || "").includes("فلاتر"));
  $("#app").innerHTML = `
  <div class="card">
    <h2>🚰 فلاتر المياه</h2>
    <p class="muted" style="line-height:1.8">تركيب فلاتر جديدة وصيانة الفلاتر الموجودة — بأيدي فنيين متخصصين في المحلة الكبرى. السعر بعد المعاينة.</p>
    ${techs.length ? `
    <h3>فنيو الفلاتر (${techs.length})</h3>
    ${techs.map((p) => `
      ${plumberCard(p)}
      ${p.phone_note ? `<div class="meta" style="margin:2px 0 10px">التخصص: ${esc(p.phone_note)}</div>` : ""}
      <button class="btn aqua block" type="button" onclick="filterOrder(${p.id}, '${esc(p.name)}')">اطلب فني الفلاتر ده</button>
    `).join("")}` : `<p class="muted center">لسه مفيش فني فلاتر متاح دلوقتي — جرّب تاني قريب.</p>`}
  </div>
  ${techs.length ? `
  <div class="card" id="filterReqCard">
    <h2>اطلب فني فلاتر</h2>
    <div id="filterDirectBox"></div>
    <div class="field"><label>الخدمة</label>
      <div class="opt-grid" id="filterSvcBtns">
        ${Object.entries(FILTER_SERVICES).map(([k, v]) => `<button type="button" class="opt${k === FILTER_SERVICE ? " on" : ""}" data-svc="${k}">${v}</button>`).join("")}
      </div>
    </div>
    <div class="field"><label>اسمك</label><input id="fltName" placeholder="مثال: أحمد" value="${ACCT && ACCT.role === "customer" ? esc(ACCT.name) : ""}"></div>
    <div class="field"><label>اوصف اللي محتاجه</label><textarea id="fltDesc" placeholder="مثال: تركيب فلتر 7 مراحل في المطبخ"></textarea></div>
    <div class="field"><label>المنطقة</label><input id="fltArea" value="المحلة الكبرى"></div>
    <div class="field"><label>الوقت المناسب</label>
      <select id="fltTiming">
        <option>في أقرب وقت</option><option>النهاردة</option><option>بكرة</option><option>الأسبوع ده</option>
      </select>
    </div>
    <div class="notice">الطلب مجاني، والسعر يحدد بعد المعاينة. الفلاتر مفيش عليها ضمان 50 سنة — الضمان ده للتأسيس بس.</div>
    <button class="btn block mt" id="fltSubmit">انشر طلب الفلتر مجاناً</button>
  </div>` : ""}`;
  if (!techs.length) return;
  document.querySelectorAll("#filterSvcBtns .opt").forEach((b) => (b.onclick = () => {
    FILTER_SERVICE = b.dataset.svc;
    document.querySelectorAll("#filterSvcBtns .opt").forEach((x) => x.classList.toggle("on", x.dataset.svc === FILTER_SERVICE));
  }));
  paintFilterDirect();
  $("#fltSubmit").onclick = async () => {
    const name = $("#fltName").value.trim();
    const desc = $("#fltDesc").value.trim();
    if (!name) return toast("اكتب اسمك");
    if (!desc) return toast("اوصف اللي محتاجه");
    try {
      const j = await api("POST", "/api/sabbak/requests", {
        customer_name: name, job_type: "filters",
        area: $("#fltArea").value.trim() || "المحلة الكبرى",
        timing: $("#fltTiming").value,
        description: `${FILTER_SERVICES[FILTER_SERVICE]} — ${desc}`,
        direct_plumber_id: FILTER_DIRECT ? FILTER_DIRECT.id : null,
      });
      TOKENS.requests.push(j.token);
      saveTokens();
      toast(FILTER_DIRECT ? `اتنشر طلبك لـ ${FILTER_DIRECT.name} — هيبعت عرضه قريب` : "اتنشر طلبك — فنيو الفلاتر هيبعتوا عروضهم");
      show("requests");
    } catch (e) { toast(e.message); }
  };
}

async function vProfile(id) {
  loading();
  const j = await api("GET", "/api/sabbak/plumbers/" + id);
  const p = j.plumber;
  const initial = (p.name || "?").trim().charAt(0);
  $("#app").innerHTML = `
  <div class="card">
    <button class="btn ghost small" onclick="show('plumbers')">← كل السباكين</button>
    <div class="plumber" style="box-shadow:none;border:0;padding:14px 0 0">
      <div class="avatar">${esc(initial)}</div>
      <div class="info">
        <b>${esc(p.name)}</b>${badgeHtml(p)}
        <div class="meta">${esc(p.area)} (منطقة الإطلاق)</div>
        ${phoneHtml(p)}
        <div class="meta">${p.rating_count > 0 ? `تقييمات موثقة: ${p.rating_count}` : "لسه مفيش تقييم"} — شغلانات: ${p.jobs_count ?? "—"}</div>
      </div>
    </div>
    <h3>صور الشغل ${p.photos_count > 0 ? `(${p.photos_count} صورة حقيقية)` : "(لسه مفيش صور)"}</h3>
    ${p.portfolio && p.portfolio.length ? p.portfolio.map((g) => `
      <div class="opt-label">${esc(g.job)}</div>
      <div class="portfolio-grid">${g.photos.map((u) => `<img src="${esc(u)}" alt="" loading="lazy" onclick="openLb('${esc(u)}')">`).join("")}</div>
    `).join("") : `<p class="muted">صور الشغل لسه مجتش — بتتضاف بعد ما تتبعت وتتوافق عليها.</p>`}
    <h3>تقييمات موثقة</h3>
    ${j.ratings.length ? j.ratings.map((r) => `<div class="qa">{"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)} — ${esc(r.comment || "")}</div>`).join("") : `<div class="qa">☆☆☆☆☆</div>`}
  </div>
  <div class="card">
    <h2>احجز معاد مع ${esc(p.name)}</h2>
    ${p.badge === "approved" ? `<div class="notice ok">سباك معتمد — شغله موثق بالصور${""}</div>` : ""}
    <div id="bkWarranty"></div>
    <div class="field"><label>اسمك</label><input id="bkName" placeholder="اسمك بالكامل"></div>
    <div class="field"><label>نوع الشغل</label>
      <select id="bkJob">
        ${Object.entries(JOB_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}
      </select>
    </div>
    <div class="field"><label>اليوم</label><input id="bkDay" type="date"></div>
    <div class="field"><label>الوقت المناسب</label>
      <select id="bkSlot"><option>صباحاً</option><option>ظهراً</option><option>مساءً</option></select>
    </div>
    <div class="field"><label>ملاحظات</label><textarea id="bkNotes" placeholder="اوصف الشغل باختصار"></textarea></div>
    <button class="btn block mt" id="bkSubmit">احجز المعاد</button>
    <p class="small muted">الحجز مجاني — والسعر النهائي بعد المعاينة.</p>
  </div>`;
  const paintW = () => {
    $("#bkWarranty").innerHTML = $("#bkJob").value === "tasiss"
      ? `<div class="notice ok">الشغل ده تأسيس — بياخد ضمان 50 سنة على التأسيس.</div>` : "";
  };
  $("#bkJob").onchange = paintW;
  paintW();
  $("#bkSubmit").onclick = async () => {
    const name = $("#bkName").value.trim();
    if (!name) return toast("اكتب اسمك");
    try {
      const r = await api("POST", "/api/sabbak/bookings", {
        plumber_id: p.id, customer_name: name, job_type: $("#bkJob").value,
        area: p.area, day: $("#bkDay").value, time_slot: $("#bkSlot").value, notes: $("#bkNotes").value.trim(),
      });
      TOKENS.bookings.push(r.token);
      saveTokens();
      toast("اتحجز معادك — السباك هيأكده");
      show("bookings");
    } catch (e) { toast(e.message); }
  };
}

/* ---------------- per-job page: sticker QR → ?job=<booking id> ----------------
   Exactly Rony's 5 items: (1) plumber name + stars, (2) work date +
   materials, (3) before/after photos, (4) warranty (تأسيس + certificate
   only), (5) big «اطلب سباك معتمد» button. No customer names anywhere. */
async function vJob(id) {
  loading();
  const j = await api("GET", "/api/sabbak/jobs/" + id);
  const job = j.job;
  const p = job.plumber;
  DIRECT_JOB = { id: p.id, name: p.name }; // CTA «اطلب سباك معتمد» goes to THIS plumber only
  const initial = (p.name || "?").trim().charAt(0);
  const avg = p.rating_avg != null ? Math.round(p.rating_avg) : 0;
  const stars = p.rating_count > 0
    ? "★".repeat(avg) + "☆".repeat(5 - avg) + ` — ${p.rating_count} تقييم موثق`
    : "☆☆☆☆☆ — لسه مفيش تقييمات موثقة";
  const photoGrid = (list) => `<div class="portfolio-grid">${list.map((ph) => `<img src="${esc(ph.url)}" alt="" loading="lazy" onclick="openLb('${esc(ph.url)}')">`).join("")}</div>`;
  $("#app").innerHTML = `
  <div class="card">
    <div class="small muted">ستيكر الشغلانة — ${esc(job.sticker_number)}</div>
    <h2 class="mt">شغل ${esc(JOB_LABELS[job.job_type] || job.job_type)}</h2>
    <div class="plumber" style="box-shadow:none;border:0;padding:14px 0 0">
      <div class="avatar">${esc(initial)}</div>
      <div class="info">
        <b>${esc(p.name)}</b>${badgeHtml(p)}
        <div class="meta">${esc(p.area)}</div>
        <div class="qa">${stars}</div>
      </div>
    </div>
    <div class="opt-label">تاريخ الشغل</div>
    <div>${esc(job.work_date)}</div>
    <div class="opt-label">الخامات اللي استخدمت</div>
    <div>${job.materials ? esc(job.materials) : "بانتظار التأكيد"}</div>
  </div>
  <div class="card">
    <h2>صور الشغل — قبل وبعد</h2>
    <div class="opt-label">قبل الشغل</div>
    ${job.photos.before.length ? photoGrid(job.photos.before) : `<p class="muted">لسه مفيش صور قبل الشغل.</p>`}
    <div class="opt-label">بعد الشغل</div>
    ${job.photos.after.length ? photoGrid(job.photos.after) : `<p class="muted">لسه مفيش صور بعد الشغل.</p>`}
  </div>
  ${job.warranty ? `<div class="card">
    <h2>الضمان</h2>
    <div class="cert-card">
      <b>📜 شهادة ضمان «سباكك» — ${esc(job.warranty.certificate_no)}</b>
      <div class="small">ضمان 50 سنة على التأسيس</div>
      <div class="small">الضمان اتحاد إمتى: <b>${esc(job.warranty.starts_at)}</b></div>
      <div class="small">الضمان بينتهي إمتى: <b>${esc(job.warranty.ends_at)}</b></div>
    </div>
  </div>` : ""}
  <div class="card center">
    <p class="muted" style="line-height:1.8">الطلب ده هيروح لـ <b>${esc(p.name)}</b> بس — وهو اللي هيبعت عرضه، وتقييمك بعد الشغل بيبني ملفه.</p>
    <button class="btn aqua block" onclick="goRequest()">اطلب سباك معتمد</button>
    <p class="small muted">الطلب مجاني — والسعر النهائي بعد المعاينة.</p>
  </div>`;
}

async function vRequests() {
  loading();
  let mine = [];
  for (const t of TOKENS.requests) {
    try { const j = await api("GET", "/api/sabbak/requests?token=" + encodeURIComponent(t)); mine.push(...j.requests); } catch {}
  }
  // Logged-in customer: his account requests too (deduped by id — a
  // request made while logged in carries both a token and an account).
  if (ACCT && ACCT.role === "customer") {
    try { const j = await api("GET", "/api/sabbak/me/requests", null, "account"); mine.push(...j.requests); } catch {}
  }
  const seen = new Set();
  mine = mine.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
  mine.sort((a, b) => b.id - a.id);
  $("#app").innerHTML = `
  <div class="card">
    <h2>طلباتي والعروض اللي وصلت</h2>
    ${mine.length ? mine.map((rq) => `
      <div class="offer">
        <div class="who">${esc(JOB_LABELS[rq.job_type] || rq.job_type)} — ${esc(rq.area)}</div>
        ${rq.direct_plumber_id ? `<div class="small"><span class="badge ok">طلب مباشر لـ ${esc(rq.direct_plumber_name || "")}</span></div>` : ""}
        <div class="small muted">${esc(rq.description || "")}</div>
        <div class="small muted">${rq.estimate_min == null ? "السعر بعد المعاينة" : `النطاق التقديري: ${fmt(rq.estimate_min)} – ${fmt(rq.estimate_max)} جنيه — السعر النهائي بعد المعاينة`} • الحالة: ${rq.status === "open" ? "مفتوح — مستني عروض" : rq.status === "chosen" ? "اتختار عرض" : rq.status}</div>
        ${rq.offers.length ? rq.offers.map((o) => `
          <div class="qa">
            <b>${esc(o.plumber_name)}</b> ${o.badge === "approved" ? "✓ سباك معتمد" : ""} — ${esc(o.message)}
            ${o.price != null ? `<div class="offer-price"><b>السعر: ${fmt(o.price)} جنيه</b>${o.duration_days != null ? ` — مدة الشغل: ${o.duration_days} يوم` : ""}${o.material ? ` — الخامة: ${esc(o.material)}` : ""}</div>` : `<div class="small muted">السعر بيتحدد بعد المعاينة — العرض ده رسالة بس.</div>`}
            ${o.questions.map((q) => `<div>س: ${esc(q.question)}${q.answer ? `<br>ج: ${esc(q.answer)}` : "<br><span class='muted'>لسه مردش</span>"}</div>`).join("")}
            <div class="mt" style="display:flex;gap:8px;flex-wrap:wrap">
              <input id="q-${o.id}" placeholder="اسأل السباك سؤال..." style="flex:1;border:1px solid #e2e9f2;border-radius:10px;padding:8px">
              <button class="btn ghost small" onclick="askQ(${o.id})">اسأل</button>
              ${rq.status === "open" ? `<button class="btn aqua small" onclick="chooseOffer(${rq.id}, ${o.id}, '${rq.access_token}')">اختار العرض ده</button>` : ""}
            </div>
          </div>
        `).join("") : `<p class="muted small">لسه موصلش عروض — السباكين المعتمدين هيبعتوا قريب.</p>`}
      </div>
    `).join("") : `<p class="muted">لسه معندكش طلبات — انشر أول طلب من الرئيسية.</p>
    <button class="btn aqua block mt" onclick="show('home')">انشر طلب شغل</button>`}
  </div>`;
}
async function askQ(offerId) {
  const inp = $("#q-" + offerId);
  const q = inp.value.trim();
  if (!q) return;
  try { await api("POST", `/api/sabbak/offers/${offerId}/questions`, { question: q }); toast("اتبعت سؤالك"); show("requests"); }
  catch (e) { toast(e.message); }
}
async function chooseOffer(reqId, offerId, token) {
  try {
    const j = await api("POST", `/api/sabbak/requests/${reqId}/choose`, { offer_id: offerId, token });
    TOKENS.bookings.push(j.booking_token);
    saveTokens();
    toast("اتختار العرض واتعمل الحجز");
    show("bookings");
  } catch (e) { toast(e.message); }
}

async function vBookings() {
  loading();
  let mine = [];
  for (const t of TOKENS.bookings) {
    try { const j = await api("GET", "/api/sabbak/bookings?token=" + encodeURIComponent(t)); mine.push(...j.bookings.map((b) => ({ ...b, _token: t }))); } catch {}
  }
  if (ACCT && ACCT.role === "customer") {
    try { const j = await api("GET", "/api/sabbak/me/bookings", null, "account"); mine.push(...j.bookings.map((b) => ({ ...b, _token: "" }))); } catch {}
  }
  const seen = new Set();
  mine = mine.filter((b) => (seen.has(b.id) ? false : (seen.add(b.id), true)));
  mine.sort((a, b) => b.id - a.id);
  $("#app").innerHTML = `
  <div class="card">
    <h2>حجوزاتي</h2>
    ${mine.length ? mine.map((b) => `
      <div class="offer">
        <div class="who">${esc(b.plumber_name)} — ${esc(b.job_type_label)}</div>
        <div class="small muted">${esc(b.area)} — ${esc(b.day || "اليوم لسه")} — ${esc(b.time_slot || "")}</div>
        <div class="small muted">الحالة: ${b.status === "new" ? "جديد — مستني تأكيد السباك" : b.status === "accepted" ? "اتقبل" : "خلص"}</div>
        ${b.job_type === "tasiss" ? `<div class="small" style="color:#1d9e6c">ضمان 50 سنة على التأسيس</div>` : ""}
        ${b.certificate ? `<div class="cert-card">
          <b>📜 شهادة ضمان «سباكك» — ${esc(b.certificate.certificate_no)}</b>
          <div class="small">${esc(b.certificate.coverage)}</div>
        </div>` : ""}
        <div class="mt"><button class="btn ghost small" onclick="show('job', ${b.id})">صفحة الشغلانة (ستيكر ${"SBK-" + String(b.id).padStart(4, "0")})</button></div>
        ${b.status === "done" ? `
          <div class="rate-prompt">
            <h3>قيّم شغل السباك بالنجوم — تقييمك بيبني ملفه</h3>
            <div class="stars" id="stars-${b.id}">${[1, 2, 3, 4, 5].map((n) => `<span data-n="${n}" onclick="rateStars(${b.id}, ${n})">★</span>`).join("")}</div>
            <div class="field"><input id="rc-${b.id}" placeholder="قول رأيك في الشغل (اختياري)"></div>
            <button class="btn aqua small mt" onclick="sendRate(${b.id}, '${b._token}')">ابعت التقييم</button>
          </div>` : ""}
      </div>
    `).join("") : `<p class="muted">لسه معندكش حجوزات.</p>`}
  </div>`;
}
const RATE_SEL = {};
function rateStars(id, n) {
  RATE_SEL[id] = n;
  document.querySelectorAll(`#stars-${id} span`).forEach((s) => s.classList.toggle("on", Number(s.dataset.n) <= n));
}
async function sendRate(id, token) {
  const stars = RATE_SEL[id];
  if (!stars) return toast("اختار عدد النجوم الأول");
  try {
    await api("POST", `/api/sabbak/bookings/${id}/rate`, { stars, comment: $("#rc-" + id).value.trim(), token });
    toast("شكراً — اتسجل تقييمك");
    show("bookings");
  } catch (e) { toast(e.message); }
}

function vLeak() {
  setNav("home");
  $("#app").innerHTML = `
  <div class="leak-card">
    <h2>💧 كشف تسريب المياه</h2>
    <p class="muted" style="line-height:1.8">
      جهاز كشف تسريب داخل المواسير بيحدد مكان التسريب بالظبط — من غير تكسير عشوائي في الأرضيات والحوائط، وبيوفر وقت ومجهود.
    </p>
    <div class="notice">منطقة الخدمة: <b>المحلة الكبرى – الشعبية</b></div>
    <div class="field"><label>اسمك</label><input id="lkName" placeholder="اسمك بالكامل"></div>
    <div class="field"><label>فين التسريب؟ اوصفه</label><textarea id="lkDesc" placeholder="مثال: رشح في حيطة الحمام، والعداد بيلف والحنفيات مقفولة"></textarea></div>
    <div class="field"><label>المعاد المناسب (اختياري)</label>
      <select id="lkTime"><option>في أقرب وقت</option><option>النهاردة</option><option>بكرة</option><option>الأسبوع ده</option></select>
    </div>
    <button class="btn aqua block mt" id="lkSubmit">ابعت طلب الكشف</button>
    <p class="small muted" style="margin-top:10px">طلبك بيتحول للمسؤول مباشرة — هو اللي بيحجز المعاد معاك، مش رد آلي. وهنرد عليك هنا في التطبيق.</p>
  </div>
  <div class="card center"><button class="btn ghost" onclick="show('home')">← رجوع للرئيسية</button></div>`;
  $("#lkSubmit").onclick = async () => {
    const name = $("#lkName").value.trim();
    const desc = $("#lkDesc").value.trim();
    if (!name || !desc) return toast("اكتب اسمك ووصف التسريب");
    try {
      const j = await api("POST", "/api/sabbak/leak-detection", { name, description: desc, preferred_time: $("#lkTime").value });
      TOKENS.support.push(j.token);
      saveTokens();
      toast("اتحول طلبك للمسؤول وهيرد عليك");
      show("support");
    } catch (e) { toast(e.message); }
  };
}

async function vSupport() {
  loading();
  let threads = [];
  for (const t of TOKENS.support) {
    try { const j = await api("GET", "/api/sabbak/support?token=" + encodeURIComponent(t)); threads.push(...j.threads); } catch {}
  }
  threads.sort((a, b) => b.id - a.id);
  $("#app").innerHTML = `
  <div class="card">
    <h2>خدمة العملاء</h2>
    <p class="muted small" style="margin:0">رقم خدمة العملاء: <a href="tel:01010868406" style="direction:ltr;display:inline-block">01010868406</a> — أو اسأل من هنا من داخل التطبيق. بنرد من بيانات التطبيق الحقيقية، ولو معرفناش نرد سؤالك بيتحول للمسؤول.</p>
    <div class="field"><label>سؤالك</label><textarea id="spQ" placeholder="مثال: الضمان بيغطي إيه؟ أو: عايز أحجز كشف تسريب"></textarea></div>
    <button class="btn aqua block mt" id="spSend">ابعت سؤالك</button>
    <div class="mt" style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn ghost small" onclick="show('leak')">💧 اطلب كشف تسريب</button>
      <button class="btn ghost small" onclick="show('home')">انشر طلب شغل</button>
    </div>
    <h3>أسئلتك اللي فاتت</h3>
    ${threads.length ? threads.map((t) => `
      <div class="qa">
        <div><b>انت:</b> ${esc(t.question)}</div>
        ${t.kind === "leak_detection" ? `<div><span class="badge warn">كشف تسريب — حجز بشري</span></div>` : ""}
        <div><b>الرد:</b> ${t.answer ? esc(t.answer) : "تم تحويل سؤالك للمسؤول وهيرد عليك"}</div>
      </div>
    `).join("") : `<p class="muted small">لسه مبعتش أسئلة.</p>`}
  </div>`;
  $("#spSend").onclick = async () => {
    const q = $("#spQ").value.trim();
    if (!q) return toast("اكتب سؤالك");
    try {
      const j = await api("POST", "/api/sabbak/support", { question: q, token: TOKENS.support[TOKENS.support.length - 1] || undefined });
      if (!TOKENS.support.includes(j.token)) { TOKENS.support.push(j.token); saveTokens(); }
      toast(j.escalated ? "تم تحويل سؤالك للمسؤول وهيرد عليك" : "وصل الرد");
      show("support");
    } catch (e) { toast(e.message); }
  };
}

/* ---------------- my account (customer + plumber login/register/claim) -----
   Identity key = phone. A customer account owns «طلباتي»; a plumber
   account is a CLAIM on a roster profile (phone must match the roster
   phone). Register/login accept the anonymous tokens so old requests /
   bookings made before signing up link to the account. */
async function vAccount() {
  loading();
  if (ACCT) {
    let unread = 0;
    try { const j = await api("GET", "/api/sabbak/auth/me", null, "account"); unread = j.unread_notifications || 0; }
    catch { ACCT = null; saveAccount(); return show("account"); }
    const isPlumber = ACCT.role === "plumber";
    $("#app").innerHTML = `
    <div class="card">
      <h2>حسابي</h2>
      <div class="who" style="font-size:18px">أهلاً ${esc(ACCT.name)} 👋</div>
      <div class="small muted">${isPlumber ? "حساب سباك" : "حساب عميل"} — تليفونك: <span style="direction:ltr">${esc(ACCT.phone_masked || "")}</span></div>
      <div class="mt" style="display:flex;gap:8px;flex-wrap:wrap">
        ${isPlumber
          ? `<button class="btn aqua" onclick="show('plumberme')">شغلي ${unread ? `(${unread} جديد)` : ""}</button>`
          : `<button class="btn aqua" onclick="show('requests')">طلباتي والعروض</button>
             <button class="btn ghost" onclick="show('bookings')">حجوزاتي</button>`}
        <button class="btn ghost" onclick="accountLogout()">تسجيل خروج</button>
      </div>
    </div>`;
    return;
  }
  $("#app").innerHTML = `
  <div class="card">
    <h2>دخول / حساب جديد</h2>
    <p class="muted small" style="line-height:1.8;margin:0">حسابك بتليفونك — الطلبات والحجوزات بتتربط بيه، ولو نشرت طلب قبل ما تسجل، بيتربط بحسابك أول ما تدخل بنفس التليفون.</p>
    <div class="field"><label>تليفونك</label><input id="lgPhone" placeholder="01xxxxxxxxx" inputmode="tel"></div>
    <div class="field"><label>كلمة المرور</label><input id="lgPw" type="password" placeholder="6 حروف على الأقل" autocomplete="current-password"></div>
    <div class="field"><label>داخل كـ</label>
      <select id="lgRole"><option value="customer">عميل</option><option value="plumber">سباك</option></select>
    </div>
    <button class="btn aqua block mt" id="lgGo">دخول</button>
  </div>
  <div class="card">
    <h2>عميل جديد؟ اعمل حساب</h2>
    <div class="field"><label>اسمك</label><input id="rgName" placeholder="اسمك بالكامل"></div>
    <div class="field"><label>تليفونك</label><input id="rgPhone" placeholder="01xxxxxxxxx" inputmode="tel"></div>
    <div class="field"><label>كلمة مرور</label><input id="rgPw" type="password" placeholder="6 حروف على الأقل" autocomplete="new-password"></div>
    <button class="btn block mt" id="rgGo">اعمل حساب عميل</button>
  </div>
  <div class="card">
    <h2>انت سباك في القايمة؟ فعّل ملفك</h2>
    <p class="muted small" style="line-height:1.8;margin:0">دخول السباك بتليفونه المسجل في القايمة — لو تليفونك مش في القايمة، ابعت طلب انضمام من الرئيسية الأول.</p>
    <div class="field"><label>تليفونك المسجل في القايمة</label><input id="clPhone" placeholder="01xxxxxxxxx" inputmode="tel"></div>
    <div class="field"><label>اختار كلمة مرور لملفك</label><input id="clPw" type="password" placeholder="6 حروف على الأقل" autocomplete="new-password"></div>
    <button class="btn block mt" id="clGo">فعّل ملفي</button>
  </div>`;
  $("#lgGo").onclick = async () => {
    const phone = $("#lgPhone").value.trim(), pw = $("#lgPw").value, role = $("#lgRole").value;
    if (!phone || !pw) return toast("اكتب تليفونك وكلمة المرور");
    try {
      const j = await api("POST", "/api/sabbak/auth/login", { phone, password: pw, role, tokens: TOKENS });
      ACCT = { token: j.token, ...j.account };
      saveAccount();
      toast(j.linked ? `أهلاً ${j.account.name} — اتربط ${j.linked} طلب/حجز قديم بحسابك` : `أهلاً ${j.account.name}`);
      if (j.account.role === "plumber") show("plumberme"); else show("account");
    } catch (e) { toast(e.message); }
  };
  $("#rgGo").onclick = async () => {
    const name = $("#rgName").value.trim(), phone = $("#rgPhone").value.trim(), pw = $("#rgPw").value;
    if (!name || !phone || !pw) return toast("اكتب اسمك وتليفونك وكلمة المرور");
    try {
      const j = await api("POST", "/api/sabbak/auth/register", { name, phone, password: pw, tokens: TOKENS });
      ACCT = { token: j.token, ...j.account };
      saveAccount();
      toast(j.linked ? `اتعمل حسابك — اتربط ${j.linked} طلب/حجز قديم بحسابك` : "اتعمل حسابك — أهلاً بيك");
      show("account");
    } catch (e) { toast(e.message); }
  };
  $("#clGo").onclick = async () => {
    const phone = $("#clPhone").value.trim(), pw = $("#clPw").value;
    if (!phone || !pw) return toast("اكتب تليفونك وكلمة المرور");
    try {
      const j = await api("POST", "/api/sabbak/auth/plumber-claim", { phone, password: pw });
      ACCT = { token: j.token, ...j.account };
      saveAccount();
      toast(`اتفعل ملفك — أهلاً ${j.account.name}`);
      show("plumberme");
    } catch (e) { toast(e.message); }
  };
}
async function accountLogout() {
  try { await api("POST", "/api/sabbak/auth/logout", {}, "account"); } catch {}
  ACCT = null; saveAccount();
  toast("خرجت من حسابك");
  show("home");
}

/* ---------------- real plumber workspace («شغلي») ----------------
   Same shape as the admin demo, but fed by the plumber's own account:
   his inbox (general + direct-to-him only), his offers, his bookings,
   his points, his unread notifications. He sees ONLY his own data —
   no roster, no other plumber, no office. */
async function vPlumberMe() {
  if (!ACCT || ACCT.role !== "plumber") { toast("سجّل دخول كسباك الأول"); return show("account"); }
  loading();
  let j, ntf;
  try {
    [j, ntf] = await Promise.all([
      api("GET", "/api/sabbak/plumber/me", null, "account"),
      api("GET", "/api/sabbak/plumber/notifications", null, "account"),
    ]);
  } catch (e) {
    ACCT = null; saveAccount();
    toast("الجلسة خلصت — سجّل دخول تاني");
    return show("account");
  }
  const p = j.plumber;
  const wm = document.createElement("div");
  wm.className = "watermark";
  wm.innerHTML = `<span>${esc(p.name)}</span>`;
  document.body.appendChild(wm);
  const unread = ntf.notifications.filter((n) => !n.is_read);
  $("#app").innerHTML = `
  <div class="card">
    <button class="btn ghost small" onclick="show('home')">← رجوع</button>
    <h2 class="mt">أهلاً ${esc(p.name)} 👋</h2>
    <div class="stat-grid">
      <div class="stat"><b>${p.photos_count}</b><span>صور شغل</span></div>
      <div class="stat"><b>${j.jad_points ?? "—"}</b><span>نقطي</span></div>
      <div class="stat"><b>${j.open_requests.length}</b><span>طلبات مفتوحة</span></div>
    </div>
    ${p.badge === "approved" ? `<div class="notice ok mt">انت سباك معتمد ✓ — ملفك ظاهر للعملاء بصور شغلك.</div>` : ""}
  </div>
  ${unread.length ? `<div class="card">
    <h2>إشعاراتك (${unread.length} جديدة)</h2>
    ${unread.slice(0, 5).map((n) => `
      <div class="ntf unread" onclick="readMyNtf(${n.id})">
        <div class="t">${esc(n.title)}</div>
        <div class="b">${esc(n.body)}</div>
      </div>`).join("")}
    <button class="btn ghost small mt" onclick="readAllMyNtf()">قرأت الكل</button>
  </div>` : ""}
  <div class="card">
    <h2>شغل جايلك — طلبات مفتوحة</h2>
    ${j.open_requests.length ? j.open_requests.map((rq) => `
      <div class="offer">
        <div class="who">${esc(rq.job_type_label)} — ${esc(rq.area)}</div>
        ${rq.direct_plumber_id ? `<div class="small"><span class="badge ok">طلب مباشر ليك</span></div>` : ""}
        <div class="small muted">${esc(rq.description || "")}</div>
        <div class="small muted">${rq.estimate_min == null ? "السعر بعد المعاينة" : `النطاق التقديري: ${fmt(rq.estimate_min)} – ${fmt(rq.estimate_max)} جنيه — السعر النهائي بعد المعاينة`}</div>
        <div class="field"><textarea id="mof-${rq.id}" placeholder="ابعت عرضك — رسالة للعميل"></textarea></div>
        <div class="field"><label>السعر (جنيه) — مطلوب</label><input id="mofp-${rq.id}" type="number" min="1" inputmode="numeric" placeholder="مثال: 5000"></div>
        <div class="field"><label>مدة الشغل (أيام) — اختياري</label><input id="mofd-${rq.id}" type="number" min="1" inputmode="numeric" placeholder="مثال: 3"></div>
        <div class="field"><label>نوع الخامة — اختياري</label><input id="mofm-${rq.id}" placeholder="مثال: مواسير بولي معزولة"></div>
        <button class="btn aqua small mt" onclick="sendOfferMe(${rq.id})">ابعت العرض</button>
      </div>
    `).join("") : `<p class="muted">مفيش طلبات مفتوحة دلوقتي — أول ما عميل ينشر طلب هيظهر هنا.</p>`}
  </div>
  <div class="card">
    <h2>أسئلة العملاء على عروضي</h2>
    ${j.my_offers.length ? j.my_offers.map((o) => `
      <div class="offer">
        <div class="who">${esc(o.customer_name)} — ${esc(o.job_type_label)} — ${esc(o.area)}</div>
        <div class="small muted">عرضك: ${esc(o.message)}${o.price != null ? ` — <b>السعر: ${fmt(o.price)} جنيه</b>${o.duration_days != null ? ` — ${o.duration_days} يوم` : ""}${o.material ? ` — ${esc(o.material)}` : ""}` : ""}</div>
        ${o.questions.length ? o.questions.map((q) => `
          <div class="qa">
            <div><b>س:</b> ${esc(q.question)}</div>
            ${q.answer ? `<div><b>ج:</b> ${esc(q.answer)}</div>` : `
              <div class="mt" style="display:flex;gap:8px;flex-wrap:wrap">
                <input id="maq-${q.id}" placeholder="اكتب ردك..." style="flex:1;border:1px solid #e2e9f2;border-radius:10px;padding:8px">
                <button class="btn aqua small" onclick="answerQMe(${o.id}, ${q.id})">رد</button>
              </div>`}
          </div>
        `).join("") : `<p class="muted small">لسه مفيش أسئلة على العرض ده.</p>`}
      </div>
    `).join("") : `<p class="muted">لسه مبعتش عروض — أول ما تبعت عرض لعميل، أسئلته هتظهر هنا.</p>`}
  </div>
  <div class="card">
    <h2>حجوزاتي</h2>
    ${j.bookings.length ? j.bookings.map((b) => `
      <div class="offer">
        <div class="who">${esc(b.customer_name)} — ${esc(b.job_type_label)}</div>
        <div class="small muted">${esc(b.area)} — ${esc(b.day || "")} ${esc(b.time_slot || "")} — ${esc(b.notes || "")}</div>
        <div class="small muted">الحالة: ${b.status === "new" ? "جديد" : b.status === "accepted" ? "اتقبل" : "خلص"}</div>
        ${b.certificate ? `<div class="cert-card"><b>📜 شهادة ضمان «سباكك» — ${esc(b.certificate.certificate_no)}</b><div class="small">${esc(b.certificate.coverage)}</div></div>` : ""}
        ${b.status !== "done" ? `<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          ${b.status === "new" ? `<button class="btn aqua small" onclick="setBkMe(${b.id}, 'accepted')">قبول</button>` : ""}
          <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="mcf-${b.id}"> أكّدت على الزبون إن التقييم مهم لملفي</label>
          <button class="btn small" onclick="setBkMe(${b.id}, 'done')">تم الشغل</button>
        </div>` : ""}
      </div>
    `).join("") : `<p class="muted">لسه مفيش حجوزات.</p>`}
  </div>
  <div class="card">
    <h2>صوري — شغلي</h2>
    ${(p.portfolio || []).map((g) => `<div class="opt-label">${esc(g.job)}</div><div class="portfolio-grid">${g.photos.map((u) => `<img src="${esc(u)}" loading="lazy" onclick="openLb('${esc(u)}')">`).join("")}</div>`).join("")}
    <div class="field"><label>عنوان الشغلانة</label><input id="mwpJob" placeholder="مثال: تأسيس شقة في الشعبية"></div>
    <div class="field"><label>الصورة دي قبل الشغل ولا بعده؟</label>
      <select id="mwpPhase"><option value="after">بعد الشغل</option><option value="before">قبل الشغل</option></select>
    </div>
    <div class="field"><label>اربطها بحجز (عشان تظهر في صفحة الشغلانة بتاعته)</label>
      <select id="mwpBk"><option value="">من غير حجز — صور الملف بس</option>${j.bookings.map((b) => `<option value="${b.id}">حجز #${b.id} — ${esc(b.job_type_label)} — ${esc(b.customer_name)}</option>`).join("")}</select>
    </div>
    <div class="field"><label>صورة من شغلك</label><input id="mwpFile" type="file" accept="image/jpeg,image/png"></div>
    <button class="btn block mt" id="mwpSubmit">ابعت الصورة للموافقة</button>
    <p class="small muted">الصورة بتستنى موافقة الإدارة قبل ما تظهر في ملفك.</p>
  </div>`;
  $("#mwpSubmit").onclick = async () => {
    const f = $("#mwpFile").files[0];
    const job = $("#mwpJob").value.trim() || "شغل جديد";
    if (!f) return toast("اختار صورة الأول");
    const data = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(f);
    });
    try {
      await api("POST", "/api/sabbak/work-photos", { job_title: job, photo_data: data, phase: $("#mwpPhase").value, booking_id: $("#mwpBk").value || null }, "account");
      toast("اتبعتت الصورة — مستنية موافقة الإدارة");
      show("plumberme");
    } catch (e) { toast(e.message); }
  };
}
async function readMyNtf(id) {
  try { await api("POST", `/api/sabbak/plumber/notifications/${id}/read`, {}, "account"); show("plumberme"); } catch (e) { toast(e.message); }
}
async function readAllMyNtf() {
  try { await api("POST", "/api/sabbak/plumber/notifications/read-all", {}, "account"); show("plumberme"); } catch (e) { toast(e.message); }
}
async function answerQMe(offerId, questionId) {
  const a = $("#maq-" + questionId).value.trim();
  if (!a) return toast("اكتب الرد");
  try {
    await api("POST", `/api/sabbak/offers/${offerId}/answer`, { question_id: questionId, answer: a }, "account");
    toast("اتبعت ردك للعميل");
    show("plumberme");
  } catch (e) { toast(e.message); }
}
async function sendOfferMe(reqId) {
  const msg = $("#mof-" + reqId).value.trim();
  const price = Number($("#mofp-" + reqId).value);
  const durRaw = $("#mofd-" + reqId).value.trim();
  const material = $("#mofm-" + reqId).value.trim();
  if (!msg) return toast("اكتب رسالة العرض");
  if (!Number.isFinite(price) || price <= 0) return toast("اكتب سعر العرض — لازم يكون أكبر من صفر");
  try {
    await api("POST", "/api/sabbak/offers", { request_id: reqId, message: msg, price,
      duration_days: durRaw === "" ? null : Number(durRaw), material: material || null }, "account");
    toast("اتبعت عرضك للعميل");
    show("plumberme");
  } catch (e) { toast(e.message); }
}
async function setBkMe(id, st) {
  const body = { status: st };
  if (st === "done") {
    const cf = $("#mcf-" + id);
    if (!cf || !cf.checked) return toast("أكّد الأول إنك قلت للزبون إن التقييم مهم لملفك");
    body.rating_confirmed = true;
  }
  try { await api("POST", `/api/sabbak/bookings/${id}/status`, body, "account"); toast(st === "done" ? "اتسجل إن الشغل خلص" : "اتقبل الحجز"); show("plumberme"); }
  catch (e) { toast(e.message); }
}

async function vPlumberDemo() {
  if (!adminToken()) { enterPlumberDemo(); return; }
  loading();
  let j;
  try {
    j = await api("GET", "/api/sabbak/plumber-demo", null, true);
  } catch (e) {
    sessionStorage.removeItem("sbk_admin");
    toast("دخول السباك للإدارة بس — ادخل كلمة السر");
    return show("home");
  }
  const p = j.plumber;
  const wm = document.createElement("div");
  wm.className = "watermark";
  wm.innerHTML = `<span>${esc(p.name)}</span>`;
  document.body.appendChild(wm);
  const cleanup = () => wm.remove();
  $("#app").innerHTML = `
  <div class="card">
    <button class="btn ghost small" onclick="show('home')">← رجوع</button>
    <h2 class="mt">أهلاً ${esc(p.name)} 👋</h2>
    <p class="muted small">ده عرض تجريبي لملف سباك واحد — شغلك اللي جايلك ونقطك.</p>
    <div class="stat-grid">
      <div class="stat"><b>${p.photos_count}</b><span>صور شغل</span></div>
      <div class="stat"><b>${j.jad_points ?? "—"}</b><span>نقطي</span></div>
      <div class="stat"><b>${j.open_requests.length}</b><span>طلبات مفتوحة</span></div>
    </div>
    ${p.badge === "approved" ? `<div class="notice ok mt">انت سباك معتمد ✓ — ملفك ظاهر للعملاء بصور شغلك.</div>` : ""}
  </div>
  <div class="card">
    <h2>شغل جايلك — طلبات مفتوحة</h2>
    ${j.open_requests.length ? j.open_requests.map((rq) => `
      <div class="offer">
        <div class="who">${esc(rq.job_type_label)} — ${esc(rq.area)}</div>
        ${rq.direct_plumber_id ? `<div class="small"><span class="badge ok">طلب مباشر ليك</span></div>` : ""}
        <div class="small muted">${esc(rq.description || "")}</div>
        <div class="small muted">${rq.estimate_min == null ? "السعر بعد المعاينة" : `النطاق التقديري: ${fmt(rq.estimate_min)} – ${fmt(rq.estimate_max)} جنيه — السعر النهائي بعد المعاينة`}</div>
        <div class="field"><textarea id="of-${rq.id}" placeholder="ابعت عرضك — رسالة للعميل"></textarea></div>
        <div class="field"><label>السعر (جنيه) — مطلوب</label><input id="ofp-${rq.id}" type="number" min="1" inputmode="numeric" placeholder="مثال: 5000"></div>
        <div class="field"><label>مدة الشغل (أيام) — اختياري</label><input id="ofd-${rq.id}" type="number" min="1" inputmode="numeric" placeholder="مثال: 3"></div>
        <div class="field"><label>نوع الخامة — اختياري</label><input id="ofm-${rq.id}" placeholder="مثال: مواسير بولي معزولة"></div>
        <button class="btn aqua small mt" onclick="sendOffer(${rq.id})">ابعت العرض</button>
      </div>
    `).join("") : `<p class="muted">مفيش طلبات مفتوحة دلوقتي — أول ما عميل ينشر طلب هيظهر هنا. صيد المكتب لسه: بانتظار أول قائمة أهداف.</p>`}
  </div>
  <div class="card">
    <h2>أسئلة العملاء على عروضي</h2>
    ${j.my_offers.length ? j.my_offers.map((o) => `
      <div class="offer">
        <div class="who">${esc(o.customer_name)} — ${esc(o.job_type_label)} — ${esc(o.area)}</div>
        <div class="small muted">عرضك: ${esc(o.message)}${o.price != null ? ` — <b>السعر: ${fmt(o.price)} جنيه</b>${o.duration_days != null ? ` — ${o.duration_days} يوم` : ""}${o.material ? ` — ${esc(o.material)}` : ""}` : ""}</div>
        ${o.questions.length ? o.questions.map((q) => `
          <div class="qa">
            <div><b>س:</b> ${esc(q.question)}</div>
            ${q.answer ? `<div><b>ج:</b> ${esc(q.answer)}</div>` : `
              <div class="mt" style="display:flex;gap:8px;flex-wrap:wrap">
                <input id="aq-${q.id}" placeholder="اكتب ردك..." style="flex:1;border:1px solid #e2e9f2;border-radius:10px;padding:8px">
                <button class="btn aqua small" onclick="answerQ(${o.id}, ${q.id})">رد</button>
              </div>`}
          </div>
        `).join("") : `<p class="muted small">لسه مفيش أسئلة على العرض ده.</p>`}
      </div>
    `).join("") : `<p class="muted">لسه مبعتش عروض — أول ما تبعت عرض لعميل، أسئلته هتظهر هنا.</p>`}
  </div>
  <div class="card">
    <h2>حجوزاتي</h2>
    ${j.bookings.length ? j.bookings.map((b) => `
      <div class="offer">
        <div class="who">${esc(b.customer_name)} — ${esc(b.job_type_label)}</div>
        <div class="small muted">${esc(b.area)} — ${esc(b.day || "")} ${esc(b.time_slot || "")} — ${esc(b.notes || "")}</div>
        <div class="small muted">الحالة: ${b.status === "new" ? "جديد" : b.status === "accepted" ? "اتقبل" : "خلص"}</div>
        ${b.certificate ? `<div class="cert-card"><b>📜 شهادة ضمان «سباكك» — ${esc(b.certificate.certificate_no)}</b><div class="small">${esc(b.certificate.coverage)}</div></div>` : ""}
        ${b.status !== "done" ? `<div class="mt" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          ${b.status === "new" ? `<button class="btn aqua small" onclick="setBk(${b.id}, 'accepted')">قبول</button>` : ""}
          <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="cf-${b.id}"> أكّدت على الزبون إن التقييم مهم لملفي</label>
          <button class="btn small" onclick="setBk(${b.id}, 'done')">تم الشغل</button>
        </div>` : ""}
      </div>
    `).join("") : `<p class="muted">لسه مفيش حجوزات.</p>`}
  </div>
  <div class="card">
    <h2>صوري — شغلي</h2>
    ${(p.portfolio || []).map((g) => `<div class="opt-label">${esc(g.job)}</div><div class="portfolio-grid">${g.photos.map((u) => `<img src="${esc(u)}" loading="lazy" onclick="openLb('${esc(u)}')">`).join("")}</div>`).join("")}
    <div class="field"><label>عنوان الشغلانة</label><input id="wpJob" placeholder="مثال: تأسيس شقة في الشعبية"></div>
    <div class="field"><label>الصورة دي قبل الشغل ولا بعده؟</label>
      <select id="wpPhase"><option value="after">بعد الشغل</option><option value="before">قبل الشغل</option></select>
    </div>
    <div class="field"><label>اربطها بحجز (عشان تظهر في صفحة الشغلانة بتاعته)</label>
      <select id="wpBk"><option value="">من غير حجز — صور الملف بس</option>${j.bookings.map((b) => `<option value="${b.id}">حجز #${b.id} — ${esc(b.job_type_label)} — ${esc(b.customer_name)}</option>`).join("")}</select>
    </div>
    <div class="field"><label>صورة من شغلك</label><input id="wpFile" type="file" accept="image/jpeg,image/png"></div>
    <button class="btn block mt" id="wpSubmit">ابعت الصورة للموافقة</button>
    <p class="small muted">الصورة بتستنى موافقة الإدارة قبل ما تظهر في ملفك.</p>
  </div>`;
  window._plumberCleanup = cleanup;
  $("#wpSubmit").onclick = async () => {
    const f = $("#wpFile").files[0];
    const job = $("#wpJob").value.trim() || "شغل جديد";
    if (!f) return toast("اختار صورة الأول");
    const data = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(f);
    });
    try {
      await api("POST", "/api/sabbak/work-photos", { plumber_id: p.id, job_title: job, photo_data: data, phase: $("#wpPhase").value, booking_id: $("#wpBk").value || null });
      toast("اتبعتت الصورة — مستنية موافقة الإدارة");
      show("plumber");
    } catch (e) { toast(e.message); }
  };
}
async function answerQ(offerId, questionId) {
  const a = $("#aq-" + questionId).value.trim();
  if (!a) return toast("اكتب الرد");
  try {
    await api("POST", `/api/sabbak/offers/${offerId}/answer`, { question_id: questionId, answer: a }, true);
    toast("اتبعت ردك للعميل");
    show("plumber");
  } catch (e) { toast(e.message); }
}
async function sendOffer(reqId) {
  const msg = $("#of-" + reqId).value.trim();
  const price = Number($("#ofp-" + reqId).value);
  const durRaw = $("#ofd-" + reqId).value.trim();
  const material = $("#ofm-" + reqId).value.trim();
  if (!msg) return toast("اكتب رسالة العرض");
  if (!Number.isFinite(price) || price <= 0) return toast("اكتب سعر العرض — لازم يكون أكبر من صفر");
  try {
    await api("POST", "/api/sabbak/offers", { request_id: reqId, plumber_id: 2, message: msg, price,
      duration_days: durRaw === "" ? null : Number(durRaw), material: material || null }, true);
    toast("اتبعت عرضك للعميل");
    show("plumber");
  } catch (e) { toast(e.message); }
}
async function setBk(id, st) {
  const body = { status: st };
  if (st === "done") {
    const cf = $("#cf-" + id);
    if (!cf || !cf.checked) return toast("أكّد الأول إنك قلت للزبون إن التقييم مهم لملفك");
    body.rating_confirmed = true;
  }
  try { await api("POST", `/api/sabbak/bookings/${id}/status`, body, true); toast(st === "done" ? "اتسجل إن الشغل خلص" : "اتقبل الحجز"); show("plumber"); }
  catch (e) { toast(e.message); }
}

/* ---------------- admin ---------------- */
async function vAdmin() {
  if (!adminToken()) { show("home"); return; }
  loading();
  let ov, apps, photos, sup, tasks, plumbersFull, certs, ntf, admReq, accts;
  try {
    [ov, apps, photos, sup, tasks, plumbersFull, certs, ntf, admReq, accts] = await Promise.all([
      api("GET", "/api/sabbak/admin/overview", null, true),
      api("GET", "/api/sabbak/admin/applications", null, true),
      api("GET", "/api/sabbak/admin/work-photos", null, true),
      api("GET", "/api/sabbak/admin/support", null, true),
      api("GET", "/api/sabbak/admin/office-tasks", null, true),
      api("GET", "/api/sabbak/admin/plumbers", null, true),
      api("GET", "/api/sabbak/admin/certificates", null, true),
      api("GET", "/api/sabbak/admin/notifications", null, true),
      api("GET", "/api/sabbak/admin/requests", null, true),
      api("GET", "/api/sabbak/admin/accounts", null, true),
    ]);
  } catch (e) {
    sessionStorage.removeItem("sbk_admin");
    toast("الجلسة خلصت — ادخل تاني");
    return show("home");
  }
  const c = ov.counts;
  $("#app").innerHTML = `
  <div class="admin-bar"><b>${esc(ov.office_title || "الإدارة")}</b><span style="display:flex;gap:8px;align-items:center"><button class="bell" id="bellBtn" type="button" onclick="scrollToNtf()">🔔<span class="bell-count" id="bellCount" style="${ntf.unread ? "" : "display:none"}">${ntf.unread}</span></button><button class="btn small danger" onclick="adminLogout()">خروج من الإدارة</button></span></div>
  <div class="card" id="admNtf">
    <h2>🔔 الإشعارات ${ntf.unread ? `(${ntf.unread} جديدة)` : ""}</h2>
    <p class="muted small" style="margin:0 0 8px;line-height:1.8">كل حاجة محتاجة ردك: طلب شغل جديد، عرض جديد، شغل خلص، سؤال، طلب انضمام، صورة مستنية. دوس على الإشعار يوديك لمكانه.</p>
    ${ntf.unread ? `<div class="mt"><button class="btn ghost small" onclick="readAllNtf()">قرأت الكل</button></div>` : ""}
    ${ntf.notifications.length ? ntf.notifications.map((n) => `
      <div class="ntf${n.is_read ? "" : " unread"}" onclick="openNtf(${n.id}, '${esc(n.ref_kind || "")}')">
        <div class="t">${esc(n.title)}</div>
        <div class="b">${esc(n.body)}</div>
        <div class="tm">${new Date(n.created_at + "Z").toLocaleString("ar-EG")}</div>
      </div>
    `).join("") : `<p class="muted">مفيش إشعارات — أول ما يحصل حاجة محتاجة ردك هتظهر هنا.</p>`}
  </div>
  <div class="card">
    <h2>نظرة سريعة</h2>
    <div class="stat-grid">
      <div class="stat"><b>${c.plumbers}</b><span>سباك في القايمة</span></div>
      <div class="stat"><b>${c.visible_plumbers}</b><span>ظاهر للعملاء</span></div>
      <div class="stat"><b>${c.hidden_plumbers}</b><span>مخفي — احتياطي</span></div>
      <div class="stat"><b>${c.jad_core}</b><span>نواة (من 10)</span></div>
      <div class="stat"><b>${c.approved_plumbers}</b><span>معتمد</span></div>
      <div class="stat"><b>${c.portfolio_photos}</b><span>صور شغل</span></div>
      <div class="stat"><b>${c.open_requests}</b><span>طلبات مفتوحة</span></div>
      <div class="stat"><b>${c.bookings}</b><span>حجوزات</span></div>
      <div class="stat"><b>${c.pending_applications}</b><span>طلبات انضمام</span></div>
      <div class="stat"><b>${c.pending_photos}</b><span>صور مستنية</span></div>
      <div class="stat"><b>${c.open_support}</b><span>أسئلة مفتوحة</span></div>
      <div class="stat"><b>${c.open_leak_requests}</b><span>طلبات كشف تسريب</span></div>
      <div class="stat"><b>${c.accounts ?? 0}</b><span>حساب (عميل/سباك)</span></div>
      <div class="stat"><b>${c.unread_notifications ?? 0}</b><span>إشعارات جديدة</span></div>
    </div>
    <div class="notice warn">صيد اليوم — <b>طلبيات جاية: ${ov.hunt.incoming_orders}</b> — بصراحة لسه صفر. <b>نشاط اتجهّز: ${ov.hunt.prepared_activity}</b> — قوائم ومسودات، مش طلبيات. الأهداف: ${esc(ov.hunt.note)}</div>
    <h3>ملخص الصبح (أرقام موثقة بس)</h3>
    <div class="small" style="line-height:2">
      مبيعات 6 شهور: <b>${fmt(ov.figures.sales)} ج</b> — صافي الربح: <b>${fmt(ov.figures.net)} ج</b><br>
      المخزون: <b>${fmt(ov.figures.inventory)} ج</b> — مديونية التجار: <b>${fmt(ov.figures.receivables)} ج</b> (~${ov.figures.receivablesDays} يوم) — الكاش: <b>${fmt(ov.figures.cash)} ج</b><br>
      الكوبونات: <b>${ov.figures.coupons.total}</b> (قيمة اسمية ${fmt(ov.figures.coupons.nominal)} ج) — الأجور: ${esc(ov.figures.wages)} — الخصومات: ${esc(ov.figures.discounts)}<br>
      الضمان من رقم: <b>${ov.figures.warrantyFrom}</b> — ${esc(ov.figures.hurghadaTrip)}
      ${ov.jad_totals ? `<br>كوبونات متاحة دلوقتي: <b>${ov.jad_totals.couponsAvailable}</b> من ${ov.jad_totals.coupons} — شغل مسجل: <b>${ov.jad_totals.jobs}</b>` : `<br>الأرقام الحية: بانتظار الربط`}
    </div>
  </div>

  <div class="card" id="admCerts">
    <h2>شهادات ضمان «سباكك» (${certs.certificates.length})</h2>
    <p class="muted small" style="margin:0 0 10px;line-height:1.8">بتطلع تلقائياً لما شغل تأسيس يخلص — سلسلة SBK-1001… (مش سلسلة الشهادات الورقية).</p>
    ${certs.certificates.length ? certs.certificates.map((c) => `
      <div class="offer">
        <div class="who">📜 ${esc(c.certificate_no)} — ${esc(c.plumber_name)}</div>
        <div class="small" style="line-height:1.7">${esc(c.coverage)}</div>
        <div class="small muted">العميل: ${esc(c.customer_name)} — حجز #${c.booking_id}</div>
      </div>
    `).join("") : `<p class="muted">لسه مفيش شهادات — أول شهادة بتطلع لما أول شغل تأسيس يخلص.</p>`}
  </div>

  <div class="card" id="admReq">
    <h2>طلبات الشغل (${admReq.requests.length})</h2>
    ${admReq.requests.length ? admReq.requests.map((r) => `
      <div class="offer">
        <div class="who">${esc(r.customer_name)} — ${esc(r.job_type_label)}</div>
        <div class="small muted">${esc(r.area)} — ${r.direct_plumber_id ? `طلب مباشر لـ ${esc(r.direct_plumber_name || "")}` : "طلب عام"} — الحالة: ${r.status === "open" ? "مفتوح" : r.status === "chosen" ? "اتختار عرض" : r.status} — عروض: ${r.offers_count}</div>
        <div class="small muted">${esc(r.description || "")}</div>
      </div>
    `).join("") : `<p class="muted">مفيش طلبات شغل.</p>`}
  </div>

  <div class="card" id="admApp">
    <h2>طلبات انضمام سباكين (${apps.applications.filter((a) => a.status === "pending").length} مستنية)</h2>
    ${apps.applications.length ? apps.applications.map((a) => `
      <div class="offer">
        <div class="who">${esc(a.name)} — <span style="direction:ltr">${esc(a.phone)}</span></div>
        <div class="small muted">${esc(a.area)} — ${esc(a.specialties || "")} — الحالة: ${a.status === "pending" ? "مستنية" : a.status === "approved" ? "اتقبل" : "اترفض"}</div>
        ${a.status === "pending" ? `<div class="mt" style="display:flex;gap:8px">
          <button class="btn aqua small" onclick="setApp(${a.id}, 'approved')">قبول</button>
          <button class="btn danger small" onclick="setApp(${a.id}, 'rejected')">رفض</button>
        </div>` : ""}
      </div>
    `).join("") : `<p class="muted">مفيش طلبات انضمام.</p>`}
  </div>

  <div class="card" id="admPlumb">
    <h2>السباكين — مين ظاهر للعملاء</h2>
    <p class="muted small" style="margin:0 0 10px;line-height:1.8">
      ظاهر للعملاء: <b>${c.visible_plumbers} من ${c.plumbers}</b> — النواة: <b>${c.jad_core} من 10</b> — المخفي (احتياطي): <b>${c.hidden_plumbers}</b>.<br>
      الـ31 المخفيين محفوظين هنا بس — العملاء والسباكين مش بيشوفوهم خالص. علامة «★ نواة» دي لعينك انت بس، ومبتظهرش برّه الإدارة خالص. للعميل، النواة بيبانوا بس كأول سباكين معتمدين في القايمة.
    </p>
    ${plumbersFull.plumbers.map((p) => `
      <div class="offer">
        <div class="who">${esc(p.name)} ${p.jad_core ? '<span class="badge ok">★ نواة</span>' : ""} ${p.badge === "approved" ? '<span class="badge ok">✓ سباك معتمد</span>' : '<span class="badge wait">بانتظار الاعتماد</span>'}</div>
        <div class="small muted"><span style="direction:ltr">${esc(p.phone || "—")}</span> — ${esc(p.phone_status === "confirmed" ? "مؤكد" : p.phone_status === "unconfirmed" ? "يحتاج تأكيد" : "غير مقروء")} — صور شغل: ${p.photos_count}</div>
        ${p.phone_note ? `<div class="small muted">${esc(p.phone_note)}</div>` : ""}
        <div class="mt" style="display:flex;gap:8px;flex-wrap:wrap">
          ${p.visible
            ? `<button class="btn aqua small" onclick="setPlumberFlag(${p.id}, 'visible', 0)">ظاهر للعملاء ✓ — اخفيه</button>`
            : `<button class="btn ghost small" onclick="setPlumberFlag(${p.id}, 'visible', 1)">مخفي (احتياطي) — اظهره</button>`}
          ${p.jad_core
            ? `<button class="btn aqua small" onclick="setPlumberFlag(${p.id}, 'jad_core', 0)">★ نواة — شيل من النواة</button>`
            : `<button class="btn ghost small" onclick="setPlumberFlag(${p.id}, 'jad_core', 1)">تعيين نواة</button>`}
        </div>
      </div>
    `).join("")}
  </div>

  <div class="card" id="admAccts">
    <h2>الحسابات (${accts.accounts.length})</h2>
    <p class="muted small" style="margin:0 0 10px;line-height:1.8">حسابات العملاء والسباكين — التليفونات مخفية جزئياً، وكلمات المرور مش بتظهر أبداً. الإيقاف بيخرّج الحساب فوراً؛ الحذف بيفك ربط طلباته وحجوزاته من الحساب.</p>
    ${accts.accounts.length ? accts.accounts.map((a) => `
      <div class="offer">
        <div class="who">${esc(a.name)} — ${a.role === "plumber" ? "سباك" : "عميل"}${a.plumber_name ? ` — ${esc(a.plumber_name)}` : ""}</div>
        <div class="small muted"><span style="direction:ltr">${esc(a.phone_masked || "")}</span> — الحالة: ${a.status === "active" ? "شغال" : "موقوف"} — اتعمل: ${esc(String(a.created_at || "").slice(0, 10))}</div>
        <div class="mt" style="display:flex;gap:8px;flex-wrap:wrap">
          ${a.status === "active"
            ? `<button class="btn danger small" onclick="setAcct(${a.id}, 'disabled')">إيقاف الحساب</button>`
            : `<button class="btn aqua small" onclick="setAcct(${a.id}, 'active')">تشغيل الحساب</button>`}
          <button class="btn ghost small" onclick="delAcct(${a.id})">حذف</button>
        </div>
      </div>
    `).join("") : `<p class="muted">لسه مفيش حسابات.</p>`}
  </div>

  <div class="card" id="admPhotos">
    <h2>صور شغل مستنية الموافقة</h2>
    ${photos.photos.length ? photos.photos.map((w) => `
      <div class="offer">
        <div class="who">${esc(w.plumber_name)} — ${esc(w.job_title)}</div>
        <div class="small muted">${w.phase === "before" ? "قبل الشغل" : "بعد الشغل"}${w.booking_id ? ` — حجز #${w.booking_id} (صفحة الشغلانة)` : " — صور الملف بس"}</div>
        <div class="small muted">الحالة: ${w.status === "pending" ? "مستنية" : w.status === "approved" ? "اتقبلت" : "اترفضت"}</div>
        <img data-wp="${w.id}" class="hidden" style="width:100%;border-radius:12px;margin-top:8px" alt="">
        ${w.status === "pending" ? `<div class="mt" style="display:flex;gap:8px">
          <button class="btn aqua small" onclick="setWp(${w.id}, 'approved')">قبول ونشر</button>
          <button class="btn danger small" onclick="setWp(${w.id}, 'rejected')">رفض</button>
        </div>` : ""}
      </div>
    `).join("") : `<p class="muted">مفيش صور مستنية.</p>`}
  </div>

  <div class="card" id="admSup">
    <h2>صندوق التصعيد — أسئلة وطلبات كشف تسريب</h2>
    ${sup.threads.length ? sup.threads.map((t) => `
      <div class="offer">
        <div class="who">${t.kind === "leak_detection" ? "💧 طلب كشف تسريب" : "سؤال عميل"}</div>
        <div class="small" style="line-height:1.7">${esc(t.question)}</div>
        <div class="small muted">${new Date(t.created_at + "Z").toLocaleString("ar-EG")} — الحالة: ${t.status === "open" ? "مفتوح" : "اترد عليه"}</div>
        ${t.answer ? `<div class="qa"><b>ردك:</b> ${esc(t.answer)}</div>` : ""}
        <div class="field"><textarea id="rp-${t.id}" placeholder="اكتب ردك هنا...">${t.answer ? esc(t.answer) : ""}</textarea></div>
        <button class="btn aqua small mt" onclick="replySup(${t.id})">ابعت الرد</button>
      </div>
    `).join("") : `<p class="muted">الصندوق فاضي.</p>`}
  </div>

  <div class="card" id="admTasks">
    <h2>مهام المكتب</h2>
    ${Object.entries(tasks.roles).map(([k, label]) => `
      <div class="desk">
        <b>${esc(label)}</b>
        ${tasks.tasks.filter((t) => t.role === k).map((t) => `
          <div class="small" style="margin-top:6px;${t.status === "done" ? "text-decoration:line-through;color:#5b6b7f" : ""}">
            ${esc(t.title)}
            <button class="btn ghost small" onclick="setTask(${t.id}, '${t.status === "done" ? "open" : "done"}')">${t.status === "done" ? "إعادة فتح" : "تم"}</button>
            <button class="btn danger small" onclick="delTask(${t.id})">حذف</button>
          </div>
        `).join("") || `<div class="small muted">مفيش مهام.</div>`}
      </div>
    `).join("")}
    <div class="field"><label>وزّع مهمة جديدة</label>
      <select id="tkRole">${Object.entries(tasks.roles).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
    </div>
    <div class="field"><input id="tkTitle" placeholder="عنوان المهمة"></div>
    <button class="btn block mt" onclick="addTask()">وزّع المهمة</button>
  </div>`;

  // load pending photo previews (admin token → blob)
  document.querySelectorAll("img[data-wp]").forEach(async (img) => {
    try {
      const r = await fetch(`/api/sabbak/admin/work-photos/${img.dataset.wp}/file`, { headers: { Authorization: "Bearer " + adminToken() } });
      if (!r.ok) return;
      img.src = URL.createObjectURL(await r.blob());
      img.classList.remove("hidden");
    } catch {}
  });

  // Bell poll: refresh the unread count every 60s while the admin view
  // is open (light — one small call, no full re-render).
  const pollBell = async () => {
    try {
      const j = await api("GET", "/api/sabbak/admin/notifications", null, true);
      const el = document.getElementById("bellCount");
      if (el) { el.textContent = j.unread; el.style.display = j.unread ? "" : "none"; }
    } catch {}
  };
  ADMIN_POLL = setInterval(pollBell, 60000);
}
function scrollToNtf() { const el = document.getElementById("admNtf"); if (el) el.scrollIntoView({ behavior: "smooth" }); }
async function openNtf(id, refKind) {
  try { await api("POST", `/api/sabbak/admin/notifications/${id}/read`, {}, true); } catch {}
  const map = { request: "admReq", offer: "admReq", offer_chosen: "admReq", question: "admReq", job_done: "admCerts", support: "admSup", leak: "admSup", application: "admApp", work_photo: "admPhotos", plumber: "admPlumb" };
  const el = document.getElementById(map[refKind] || "admNtf");
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  show("admin"); // refresh the list + bell so the read state updates
}
async function readAllNtf() {
  try { await api("POST", "/api/sabbak/admin/notifications/read-all", {}, true); show("admin"); }
  catch (e) { toast(e.message); }
}
async function setAcct(id, st) {
  try { await api("POST", `/api/sabbak/admin/accounts/${id}/status`, { status: st }, true); toast(st === "disabled" ? "اتوقف الحساب" : "اتشغل الحساب"); show("admin"); }
  catch (e) { toast(e.message); }
}
async function delAcct(id) {
  if (!window.confirm("تحذف الحساب ده نهائياً؟ طلباته وحجوزاته هتفضل موجودة بس من غير ربط بالحساب.")) return;
  try { await api("DELETE", `/api/sabbak/admin/accounts/${id}`, null, true); toast("اتحذف الحساب"); show("admin"); }
  catch (e) { toast(e.message); }
}
async function setPlumberFlag(id, field, value) {
  try {
    await api("POST", `/api/sabbak/admin/plumbers/${id}/flags`, { [field]: value ? 1 : 0 }, true);
    toast(field === "visible" ? (value ? "بقى ظاهر للعملاء" : "اتخفى — بقى احتياطي") : (value ? "اتعين في النواة" : "اتشال من النواة"));
    show("admin");
  } catch (e) { toast(e.message); }
}
async function setApp(id, st) {
  try { await api("POST", `/api/sabbak/admin/applications/${id}/status`, { status: st }, true); toast(st === "approved" ? "اتقبل السباك واتضاف للقائمة" : "اترفض الطلب"); show("admin"); }
  catch (e) { toast(e.message); }
}
async function setWp(id, st) {
  try { await api("POST", `/api/sabbak/admin/work-photos/${id}/status`, { status: st }, true); toast(st === "approved" ? "اتقبلت الصورة واتنشرت في الملف" : "اترفضت الصورة"); show("admin"); }
  catch (e) { toast(e.message); }
}
async function replySup(id) {
  const a = $("#rp-" + id).value.trim();
  if (!a) return toast("اكتب الرد");
  try { await api("POST", `/api/sabbak/admin/support/${id}/reply`, { answer: a }, true); toast("اتبعت الرد"); show("admin"); }
  catch (e) { toast(e.message); }
}
async function addTask() {
  const title = $("#tkTitle").value.trim();
  if (!title) return toast("اكتب عنوان المهمة");
  try { await api("POST", "/api/sabbak/admin/office-tasks", { role: $("#tkRole").value, title }, true); toast("اتوزعت المهمة"); show("admin"); }
  catch (e) { toast(e.message); }
}
async function setTask(id, st) {
  try { await api("POST", `/api/sabbak/admin/office-tasks/${id}/status`, { status: st }, true); show("admin"); }
  catch (e) { toast(e.message); }
}
async function delTask(id) {
  try { await api("DELETE", `/api/sabbak/admin/office-tasks/${id}`, null, true); show("admin"); }
  catch (e) { toast(e.message); }
}

/* ---------------- boot: deep links ?job=<booking id> / ?plumber=<id> / ?view=filters ----------------
   The QR on a job sticker opens /sabbak.html?job=<id> straight onto that
   job's page; the QR on a founder plate opens ?plumber=<id> onto the
   plumber's profile; ?view=filters opens the filters tab directly.
   Both ids are validated against PUBLIC data only: unknown ids and bench
   (admin-only) plumbers fall back silently to the home view — the page
   never 404s and no bench data ever leaks. */
(async function boot() {
  let deepJob = null, deepId = null, deepView = null;
  try {
    const q = new URLSearchParams(window.location.search);
    deepJob = Number(q.get("job"));
    deepId = Number(q.get("plumber"));
    deepView = q.get("view");
  } catch {}
  if (deepJob && Number.isInteger(deepJob) && deepJob > 0) {
    try {
      const j = await api("GET", "/api/sabbak/jobs/" + deepJob);
      if (j && j.job) return show("job", deepJob);
    } catch {}
  }
  if (deepId && Number.isInteger(deepId) && deepId > 0) {
    try {
      const list = await getPlumbers();
      if (list.some((p) => p.id === deepId)) return show("profile", deepId);
    } catch {}
  }
  if (deepView === "filters") return show("filters");
  show("home");
})();

/* ---------------- PWA: install as «سباكك» only ----------------
   Registers the سباكك service worker (scope /sabbak — it never touches
   the Jad app). With sabbak-manifest.json this makes the browser offer
   «تثبيت التطبيق» under the name and icon of سباكك alone. */
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sabbak-sw.js", { scope: "/sabbak" }).catch(() => {});
}
