/* جاد ثيرم — واجهة التطبيق */
/* شعار جاد ثيرم — فيكتور مطابق للوجو الحقيقي في الكتالوج:
   حرف G من ماسورة زرقاء (تدرّج أزرق ملكي ← كحلي غامق) مع وصلة في الأعلى،
   ولهب أحمر-برتقالي أعلى اليمين، وقطرة مياه زرقاء داخل الـ G،
   وشريط G الأفقي بتدرّج برتقالي ← أحمر. بدون أي لون ذهبي. */
const LOGO_SVG = `<svg width="46" height="46" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
<defs>
    <linearGradient id="pipeGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3F5EB4"/>
      <stop offset="0.5" stop-color="#304CA7"/>
      <stop offset="1" stop-color="#202554"/>
    </linearGradient>
    <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#F96D00"/>
      <stop offset="1" stop-color="#E8110F"/>
    </linearGradient>
    <linearGradient id="flameGrad" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#F58611"/>
      <stop offset="0.5" stop-color="#F15918"/>
      <stop offset="1" stop-color="#EB1F23"/>
    </linearGradient>
    <linearGradient id="dropGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6CA1D9"/>
      <stop offset="0.5" stop-color="#4461B6"/>
      <stop offset="1" stop-color="#28317E"/>
    </linearGradient>
  </defs>
  <!-- pipe arc: G opening top-right -->
  <path d="M 61 26 A 30 30 0 1 0 72 72" fill="none" stroke="url(#pipeGrad)" stroke-width="12" stroke-linecap="round"/>
  <!-- specular highlight along pipe top edge -->
  <path d="M 20.1 42.1 A 33 33 0 0 1 61.3 24.9" fill="none" stroke="#5FC1EE" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>
  <!-- coupling collar at pipe top end -->
  <g transform="rotate(22 59 23.5)">
    <rect x="50" y="16" width="18" height="15" rx="3" fill="url(#pipeGrad)" stroke="#202554" stroke-width="1" opacity="0.98"/>
    <line x1="55" y1="17" x2="55" y2="30" stroke="#202554" stroke-width="1.4" opacity="0.6"/>
    <line x1="62" y1="17" x2="62" y2="30" stroke="#202554" stroke-width="1.4" opacity="0.6"/>
  </g>
  <!-- coupling collar on upper-left diagonal (arc segment hugging the pipe) -->
  <path d="M 34.1 28.5 A 30 30 0 0 0 24.5 38.1" fill="none" stroke="url(#pipeGrad)" stroke-width="14.5" stroke-linecap="butt"/>
  <line x1="20.7" y1="31" x2="32.1" y2="40" stroke="#202554" stroke-width="1.3" opacity="0.6"/>
  <line x1="27" y1="24.7" x2="36" y2="36.1" stroke="#202554" stroke-width="1.3" opacity="0.6"/>
  <!-- red-orange horizontal bar + down stem -->
  <path d="M 46 48 h 31 a 3 3 0 0 1 3 3 v 3 h -6 v 15 a 3 3 0 0 1 -3 3 h -4 a 3 3 0 0 1 -3 -3 v -12 h -18 a 3 3 0 0 1 -3 -3 v -3 a 3 3 0 0 1 3 -3 z" fill="url(#barGrad)"/>
  <!-- flame -->
  <g transform="translate(-2 4)">
    <path d="M 81 6 C 87 14 92 19 92 26 a 11 11 0 1 1 -22 0 c 0 -5 3 -8 4 -12 c 2 3 3 4 4 4 c -1 -5 0 -8 3 -12 z" fill="url(#flameGrad)"/>
    <path d="M 81 20 c 3 3 5 5 5 8 a 5 5 0 1 1 -10 0 c 0 -2 1 -3 2 -5 c 1 1 2 2 3 2 c 0 -2 0 -3 0 -5 z" fill="#F58611" opacity="0.9"/>
  </g>
  <!-- droplet (taller, per catalog: ~48% of G height) -->
  <path d="M 36 30 C 41 40 43 48 43 59 a 7 7 0 1 1 -14 0 C 29 48 31 40 36 30 z" fill="url(#dropGrad)"/>
  <ellipse cx="32.5" cy="50" rx="2" ry="4" fill="#ffffff" opacity="0.85" transform="rotate(-15 32.5 50)"/>
</svg>`;
document.getElementById("logoLogin").innerHTML = LOGO_SVG.replace('width="46" height="46"', 'width="90" height="90"');
document.getElementById("logoHead").innerHTML = LOGO_SVG;

let TOKEN = localStorage.getItem("jt_token") || "";
let ME = null;
let TAB = "home";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

async function api(method, path, body) {
  const r = await fetch(path, {
    method, headers: { "Content-Type": "application/json", ...(TOKEN ? { Authorization: "Bearer " + TOKEN } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ("خطأ " + r.status));
  return j;
}

const ROLE_AR = { admin: "الأدمن", distributor: "موزع", merchant: "تاجر", technician: "فني (سباك)", salesrep: "مندوب" };
const SECTION_AR = { gasket: "الجوان ولوازمه PPH", ppr: "البولي (لحام) PPR", white: "الصرف الصحي الأبيض uPVC", other: "لوازم عامة" };

async function doLogin() {
  const u = $("#loginUser").value.trim(), p = $("#loginPass").value;
  const err = $("#loginErr");
  try {
    const j = await api("POST", "/api/auth/login", { username: u, password: p });
    TOKEN = j.token; localStorage.setItem("jt_token", TOKEN); ME = j.user;
    enter();
  } catch (e) { err.textContent = e.message; err.classList.remove("hidden"); }
}
async function doLogout() {
  try { await api("POST", "/api/auth/logout"); } catch {}
  TOKEN = ""; ME = null; localStorage.removeItem("jt_token");
  $("#app").classList.add("hidden"); $("#loginScreen").classList.remove("hidden");
}
function enter() {
  $("#loginScreen").classList.add("hidden"); $("#app").classList.remove("hidden");
  $("#roleLabel").textContent = `${ME.name} — ${ROLE_AR[ME.role] || ME.role}`;
  buildTabs(); refreshBell(); showTab("home");
  // فتح رابط QR: ?coupon=CODE يعرض صفحة الاستبدال بعد الدخول
  const code = new URLSearchParams(location.search).get("coupon");
  if (code) setTimeout(() => showCouponLanding(code), 100);
  // فتح رابط QR الكارت: ?card=GAD-C-XXXX يعرض شاشة التحقق من الكارت بعد الدخول
  const cardCode = new URLSearchParams(location.search).get("card");
  if (cardCode) setTimeout(() => showCardScan(cardCode), 150);
}
function buildTabs() {
  const all = {
    home: ["🏠", "الرئيسية"], coupons: ["🎟️", "الكوبونات"], requests: ["📩", "طلبات الكوبونات"], calc: ["🧮", "حساب السباك"],
    cards: ["💳", "كروت السباكين"],
    offers: ["⭐", "عروضي ونقاطي"], gifts: ["🎁", "كتالوج الهدايا"], prices: ["🏷️", "الأسعار"], route: ["🗺️", "خط السير"],
    invoices: ["🧾", "الفواتير"], merchants: ["🏪", "التجار"], users: ["👥", "المستخدمون"],
    reports: ["📊", "التقارير"], warranty: ["🛡️", "الضمان"], inspect: ["🏠", "معاينة الشقة"], sabbak: ["🔧", "سباكك"], account: ["👤", "حسابي"],
  };
  const byRole = {
    admin: ["home", "coupons", "requests", "cards", "gifts", "calc", "prices", "route", "invoices", "merchants", "reports", "warranty", "inspect", "sabbak", "users", "account"],
    distributor: ["home", "coupons", "prices", "warranty", "account"],
    merchant: ["home", "coupons", "cards", "prices", "invoices", "warranty", "account"],
    technician: ["home", "coupons", "cards", "offers", "gifts", "prices", "warranty", "inspect", "account"],
    salesrep: ["home", "calc", "requests", "cards", "gifts", "prices", "route", "invoices", "merchants", "warranty", "inspect", "account"],
  };
  const tabs = byRole[ME.role] || ["home", "account"];
  $("#tabs").innerHTML = tabs.map(t => `<button data-tab="${t}" onclick="showTab('${t}')"><span class="ic">${all[t][0]}</span>${all[t][1]}</button>`).join("");
}
async function showTab(t) {
  TAB = t;
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === t));
  const m = $("#main");
  m.innerHTML = `<div class="card center muted">جاري التحميل...</div>`;
  try {
    if (t === "home") m.innerHTML = await vHome();
    else if (t === "coupons") m.innerHTML = await vCoupons();
    else if (t === "cards") m.innerHTML = await vCards();
    else if (t === "requests") m.innerHTML = await vRequests();
    else if (t === "calc") m.innerHTML = await vCalc();
    else if (t === "offers") m.innerHTML = await vOffers();
    else if (t === "gifts") m.innerHTML = await vGifts();
    else if (t === "prices") m.innerHTML = await vPrices();
    else if (t === "route") m.innerHTML = await vRoute();
    else if (t === "invoices") m.innerHTML = await vInvoices();
    else if (t === "merchants") m.innerHTML = await vMerchants();
    else if (t === "users") m.innerHTML = await vUsers();
    else if (t === "reports") m.innerHTML = await vReports();
    else if (t === "warranty") m.innerHTML = await vWarranty();
    else if (t === "inspect") m.innerHTML = await vInspections();
    else if (t === "sabbak") m.innerHTML = await vSabbakAdmin();
    else if (t === "account") m.innerHTML = await vAccount();
    refreshPhotoBoxes();
    window.scrollTo(0, 0);
  } catch (e) { m.innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

// ---------------- الكاميرا والمرفقات ----------------
function photoInputHTML(entityType, entityId) {
  return `<label class="btn small" style="cursor:pointer">📷 تصوير / إرفاق صورة
    <input type="file" accept="image/*" capture="environment" style="display:none" onchange="uploadPhoto('${entityType}', ${entityId}, this)">
  </label>`;
}
async function uploadPhoto(entityType, entityId, inputEl) {
  const f = inputEl.files && inputEl.files[0];
  if (!f) return;
  if (f.size > 8 * 1024 * 1024) { alert("الصورة كبيرة — أقصى 8 ميجا"); return; }
  try {
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(f);
    });
    await uploadPhotoData(entityType, entityId, dataUrl, f.name || "photo.jpg", f.type || "image/jpeg");
    alert("تم حفظ الصورة ✅");
    refreshPhotoBoxes();
  } catch (e) { alert(e.message); }
  inputEl.value = "";
}
// رفع صورة من DataURL (يُستخدم من تدفق "صوّر قطعة" — الصورة تُرفَق والسجل يُنشأ بعدها)
async function uploadPhotoData(entityType, entityId, dataUrl, filename, mime) {
  const base64 = String(dataUrl).includes(",") ? String(dataUrl).split(",").pop() : String(dataUrl);
  return api("POST", "/api/attachments", { entityType, entityId, kind: "photo", filename: filename || "photo.jpg", mime: mime || "image/jpeg", data: base64 });
}
function readFileAsDataURL(f) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(f);
  });
}
async function refreshPhotoBoxes() {
  for (const box of document.querySelectorAll(".photos[data-entity]")) {
    const [type, id] = box.dataset.entity.split(":");
    try {
      const r = await api("GET", `/api/attachments?entityType=${type}&entityId=${id}`);
      box.innerHTML = r.attachments.map(a => `<a href="${a.url}?token=${TOKEN}" target="_blank"><img src="${a.url}?token=${TOKEN}" alt="صورة" style="width:90px;height:90px;object-fit:cover;border-radius:8px;border:1px solid var(--line);margin:2px"></a>`).join("") || `<span class="muted">لا توجد صور بعد</span>`;
    } catch { box.innerHTML = ""; }
  }
}

// ---------------- الرئيسية ----------------
async function vHome() {
  const d = await api("GET", "/api/dashboard");
  const u = d.user;
  let h = `<div class="card"><h2>أهلاً ${esc(u.name)} 👋</h2>
    <div class="grid">
      <div class="stat"><b>${fmt(u.points)}</b><span>رصيد النقاط (النقطة = 1 ج)</span></div>
      <div class="stat"><b>${d.couponsAvailable}</b><span>كوبونات متاحة</span></div>
      <div class="stat"><b>${d.myJobs}</b><span>عروض سباك</span></div>
    </div></div>`;
  if (d.totals) h += `<div class="card"><h2>نظرة عامة (أدمن)</h2><div class="grid">
    <div class="stat"><b>${d.totals.users}</b><span>مستخدمون</span></div>
    <div class="stat"><b>${d.totals.coupons}</b><span>كوبونات</span></div>
    <div class="stat"><b>${d.totals.jobs}</b><span>حسابات سباك</span></div>
    <div class="stat"><b>${d.totals.invoices}</b><span>فواتير</span></div></div></div>`;
  h += `<div class="card"><h2>آخر الحركات</h2>${d.transactions.length ? `<table>${d.transactions.map(t => `<tr><td>${esc(t.note)}</td><td>${fmt(t.amount)} ج</td><td class="muted">${esc(t.created_at.slice(0, 16))}</td></tr>`).join("")}</table>` : `<p class="muted">لا توجد حركات بعد</p>`}</div>`;
  return h;
}

// ---------------- الكوبونات ----------------
const COUPON_STATUS_AR = { available: "متاح", partial: "متبقٍ جزئي", redeemed: "مستبدل بالكامل", disabled: "🔒 مغلق" };
// فلاتر قائمة الكوبونات (بحث + حالة) — تحفظ بين مرات عرض التبويب
// البحث لحظي (Rony 2026-12-05): اكتب جزء من رقم الكوبون أو اسم صاحبه أو تليفونه
// والكوبونات الشبهه تظهر علطول، من غير زرار بحث — والترتيب: رقم مطابق أولًا،
// ثم اسم يبدأ بالبحث، ثم تليفون، ثم اسم يحتوي البحث، ثم منتج.
let cpFilterQ = "", cpFilterStatus = "";
let ALL_COUPONS = [], COUPON_USERS = [];
function couponRowHTML(x) {
  const remaining = x.remaining_value != null ? x.remaining_value : x.value;
  const isOwner = x.owner_id === ME.id;
  // المتبقي بعد التحويل بنسبة زيادة التأخير الحالية — يظهر مباشرة على الكارت
  const bonus = x.bonus || { valuePct: 0, days: 0 };
  const converted = Math.round(remaining * (1 + (bonus.valuePct || 0) / 100) * 100) / 100;
  const canRedeem = (x.status === "available" || x.status === "partial") && (isOwner || ME.role === "admin");
  return `<div class="coupon"><code>${esc(x.code)}</code> — <b>${fmt(x.value)} ج</b> ${tierBadgeHTML(x.tier)} ${sectionLabelHTML(x.section)} ${x.product ? "— " + esc(x.product) : ""}${x.owner_id !== ME.id && x.owner_name ? ` — 👤 ${esc(x.owner_name)}` : ""}
    <span class="badge ${x.status === "redeemed" ? "grey" : x.status === "partial" ? "amber" : x.status === "disabled" ? "red" : "green"}">${COUPON_STATUS_AR[x.status] || x.status}</span>
    ${x.status === "partial" ? `<br>المتبقي: <b>${fmt(remaining)} ج</b> من ${fmt(x.value)} ج${bonus.valuePct > 0 ? ` — بعد زيادة التأخير (+${bonus.valuePct}%): <b>${fmt(converted)} ج</b>` : ""}` : ""}
    ${x.status === "redeemed" && x.redeemed_value ? `<br>تم صرف: <b>${fmt(x.redeemed_value)} ج</b>` : ""}
    <div id="qr-${x.id}" class="mt"></div>
    <div class="row mt">
      <button class="btn small" onclick="showQr(${x.id})">🔳 QR</button>
      ${canRedeem ? `<input type="number" id="redeemAmt${x.id}" min="1" max="${remaining}" step="1" style="max-width:120px" placeholder="المبلغ الجزئي">
      <button class="btn small" onclick="redeemPart(${x.id}, ${remaining})">💰 صرف جزء من الكوبون</button>
      ${x.status === "available" ? `<button class="btn small green" onclick="redeemAll(${x.id}, 'الإجمالي')">💰 صرف الإجمالي (${fmt(converted)} ج)</button>` : ""}
      ${x.status === "partial" ? `<button class="btn small green" onclick="redeemAll(${x.id}, 'المتبقي')">💰 صرف المتبقي (${fmt(converted)} ج)</button>` : ""}` : ""}
      ${x.status !== "redeemed" && x.status !== "disabled" && (isOwner || ME.role === "admin") ? `<select id="sendTo${x.id}" style="max-width:220px">${COUPON_USERS.filter(u => u.id !== ME.id).map(u => `<option value="${u.id}">${esc(u.name)} (${ROLE_AR[u.role]})</option>`).join("")}</select>
      <button class="btn small" onclick="sendCoupon(${x.id})">إرسال</button>
      <button class="btn small" onclick="shareCouponWA(${x.id}, '${esc(x.code)}', ${x.value}, ${remaining})">📲 واتساب</button>` : ""}
      ${ME.role === "admin" && (x.status === "available" || x.status === "disabled") ? `<button class="btn small" onclick="toggleCoupon(${x.id}, '${esc(x.code)}', ${x.status === "disabled"})">${x.status === "disabled" ? "🔓 فتح" : "🔒 إغلاق"}</button>` : ""}
      ${ME.role === "admin" ? `<button class="btn small danger" onclick="deleteCoupon(${x.id}, '${esc(x.code)}')">🗑️ حذف</button>` : ""}
    </div></div>`;
}
function couponsListHTML(list) {
  return list.map(x => couponRowHTML(x)).join("") || `<p class="muted">لا توجد كوبونات مطابقة</p>`;
}
function couponMatchScore(x, q) {
  const code = (x.code || "").toUpperCase();
  const name = (x.owner_name || "").trim();
  const phone = canonPhone(x.owner_phone || "");
  const prod = (x.product || "").trim();
  const qUp = q.toUpperCase();
  const qDig = canonPhone(q);
  if (code.includes(qUp)) return 0;
  if (name.startsWith(q)) return 1;
  if (qDig.length >= 3 && phone.includes(qDig)) return 2;
  if (name.includes(q)) return 3;
  if (prod.includes(q)) return 4;
  return -1;
}
function applyCouponFilter(list) {
  let out = list;
  if (cpFilterStatus) out = out.filter(x => x.status === cpFilterStatus);
  const q = cpFilterQ;
  if (q) out = out.map(x => [couponMatchScore(x, q), x]).filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  return out;
}
function filterCoupons() {
  cpFilterQ = ($("#cpQ")?.value || "").trim();
  cpFilterStatus = $("#cpStatus")?.value || "";
  const box = $("#couponsList");
  if (box) box.innerHTML = couponsListHTML(applyCouponFilter(ALL_COUPONS));
}
async function vCoupons() {
  const [c, users] = await Promise.all([api("GET", "/api/coupons?limit=500"), ME.role === "admin" || ME.role === "distributor" ? api("GET", "/api/users").catch(() => ({ users: [] })) : { users: [] }]);
  ALL_COUPONS = c.coupons || [];
  COUPON_USERS = users.users || [];
  let h = "";
  if (ME.role === "admin") {
    h += `<div class="card"><h2>إنشاء كوبون (الأدمن فقط)</h2><div class="row">
      <input id="cpVal" type="number" placeholder="قيمة الكوبون بالجنيه">
      <input id="cpProd" placeholder="المنتج (اختياري)">
      <button class="btn" onclick="createCoupon()">إنشاء كوبون</button></div></div>`;
    h += `<div class="card"><h2>🔒 إغلاق / فتح الكوبونات التسلسلية</h2>
      <div class="row">
        <input id="cpQ" placeholder="ابحث برقم الكوبون أو اسم صاحبه (مثال: 500-0007 أو أحمد)" value="${esc(cpFilterQ)}" oninput="filterCoupons()" style="flex:1">
        <select id="cpStatus" style="max-width:180px" onchange="filterCoupons()">
          <option value="">كل الحالات</option>
          <option value="available"${cpFilterStatus === "available" ? " selected" : ""}>متاح</option>
          <option value="partial"${cpFilterStatus === "partial" ? " selected" : ""}>متبقٍ جزئي</option>
          <option value="redeemed"${cpFilterStatus === "redeemed" ? " selected" : ""}>مستبدل بالكامل</option>
          <option value="disabled"${cpFilterStatus === "disabled" ? " selected" : ""}>مغلق</option>
        </select></div>
      <div class="row mt">
        <select id="cpBulkSeries" style="max-width:180px"><option value="">كل السلاسل</option><option value="W">أبيض/جوان (W)</option><option value="P">بولي (P)</option></select>
        <select id="cpBulkTier" style="max-width:140px"><option value="">كل الفئات</option><option value="200">200 ج</option><option value="300">300 ج</option><option value="500">500 ج</option></select>
        <button class="btn small danger" onclick="bulkToggleCoupons(true)">🔒 إغلاق المحدد</button>
        <button class="btn small green" onclick="bulkToggleCoupons(false)">🔓 فتح المحدد</button></div>
      <p class="muted">الكوبون المغلق لا يُصرف ولا يُرسل حتى يُفتح تاني — والمستبدل والمصروف جزئيًا لا يُغلق.</p></div>`;
  }
  h += `<div class="card"><h2>الكوبونات</h2><div id="couponsList">${couponsListHTML(applyCouponFilter(ALL_COUPONS))}</div></div>`;
  return h;
}
async function createCoupon() {
  try { await api("POST", "/api/coupons", { value: +$("#cpVal").value, product: $("#cpProd").value }); showTab("coupons"); }
  catch (e) { alert(e.message); }
}
async function sendCoupon(id) {
  try { await api("POST", `/api/coupons/${id}/send`, { toUserId: +$("#sendTo" + id).value }); showTab("coupons"); }
  catch (e) { alert(e.message); }
}
async function showQr(id) {
  const box = $("#qr-" + id);
  if (!box) return;
  if (box.dataset.loaded) { box.innerHTML = ""; delete box.dataset.loaded; return; }
  try {
    const r = await api("GET", `/api/coupons/${id}/qr`);
    box.dataset.loaded = "1";
    box.innerHTML = `<img src="${r.qr}" alt="QR" style="width:180px;height:180px;background:#fff;padding:6px;border:1px solid var(--line);border-radius:8px">
    <div class="muted">امسح الكود لفتح صفحة استبدال الكوبون ${esc(r.code)}</div>
    <div class="muted" style="word-break:break-all">${esc(r.url)}</div>`;
  } catch (e) { alert(e.message); }
}
function waLink(phone, text) {
  const d = String(phone || "").replace(/\D/g, "");
  const intl = d ? (d.startsWith("00") ? d.slice(2) : d.startsWith("0") ? "20" + d.slice(1) : d) : "";
  return intl ? `https://wa.me/${intl}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
}
async function shareCouponWA(id, code, value, remaining) {
  const sel = $("#sendTo" + id);
  let phone = "";
  if (sel) {
    try {
      const us = await api("GET", "/api/users");
      const u = (us.users || []).find(x => x.id === +sel.value);
      phone = u ? u.phone || "" : "";
    } catch {}
  }
  const r = await api("GET", `/api/coupons/${id}/qr`).catch(() => null);
  const text = `كوبون جاد ثيرم 🎟️\nالكود: ${code}\nالقيمة: ${value} ج${remaining < value ? `\nالمتبقي: ${remaining} ج` : ""}\nللاستبدال امسح QR أو افتح الرابط: ${r ? r.url : ""}`;
  window.open(waLink(phone, text), "_blank");
}
function showRedeemResult(r) {
  const d = r.redeemed || {};
  alert(`تم الصرف ${d.fully ? "بالكامل ✅" : "جزئيًا 💰"}\nالكوبون: ${d.code}\nالمبلغ المصروف: ${fmt(d.amount)} ج${d.valuePct > 0 ? `\nزيادة التأخير: +${d.valuePct}% (بعد ${d.days} يوم)` : ""}\nالمبلغ المستلم: ${fmt(d.payout)} ج${d.extraPoints > 0 ? `\nزيادة النقاط: +${fmt(d.extraPoints)} نقطة (+${d.pointsPct}%)` : ""}\nالمتبقي في الكوبون: ${fmt(d.remaining)} ج`);
}
// صرف جزء من الكوبون: المبلغ المكتوب في الخانة — لازم يكون أقل من المتبقي
async function redeemPart(id, remaining) {
  const amount = +(($("#redeemAmt" + id) || {}).value) || 0;
  if (!amount || amount <= 0) { alert("اكتب المبلغ الجزئي المراد صرفه"); return; }
  if (amount >= remaining) { alert("المبلغ ده يساوي المتبقي كله — استخدم زرار صرف الإجمالي أو صرف المتبقي"); return; }
  if (!confirm(`تأكيد صرف جزء ${amount} ج من الكوبون؟`)) return;
  try { const r = await api("POST", `/api/coupons/${id}/redeem`, { amount }); showRedeemResult(r); showTab("coupons"); }
  catch (e) { alert(e.message); }
}
// صرف الإجمالي (كوبون جديد) أو صرف المتبقي (بعد صرف جزئي): كل ما تبقّى دفعة واحدة
// مع زيادة التأخير المستحقة — المتبقي يتحول بالنسبة مباشرة
async function redeemAll(id, label) {
  if (!confirm(`تأكيد صرف ${label} بالكامل؟`)) return;
  try { const r = await api("POST", `/api/coupons/${id}/redeem`, {}); showRedeemResult(r); showTab("coupons"); }
  catch (e) { alert(e.message); }
}
async function redeemCoupon(id) {
  const amtInput = $("#redeemAmt" + id) || $("#landAmt");
  const amount = amtInput ? +amtInput.value : undefined;
  if (amount != null && (!amount || amount <= 0)) { alert("أدخل مبلغًا صحيحًا للصرف"); return; }
  if (!confirm(amount ? `تأكيد صرف ${amount} ج من الكوبون؟` : "تأكيد استبدال الكوبون بالكامل؟")) return;
  try {
    const r = await api("POST", `/api/coupons/${id}/redeem`, amount != null ? { amount } : {});
    showRedeemResult(r);
    showTab("coupons");
  } catch (e) { alert(e.message); }
}
async function deleteCoupon(id, code) {
  if (!confirm(`حذف الكوبون ${code} نهائيًا؟ لا يمكن التراجع.`)) return;
  try { await api("DELETE", `/api/coupons/${id}`); showTab("coupons"); }
  catch (e) { alert(e.message); }
}
// بحث الكوبونات لحظي — يقرأ الخانات ويفلتر القايمة من غير إعادة تحميل
function applyCpFilter() { filterCoupons(); }
// إغلاق/فتح كوبون واحد (الأدمن فقط)
async function toggleCoupon(id, code, isDisabled) {
  if (!confirm(`${isDisabled ? "فتح" : "إغلاق"} الكوبون ${code}؟`)) return;
  try { await api("POST", `/api/coupons/${id}/toggle`, {}); showTab("coupons"); }
  catch (e) { alert(e.message); }
}
// إغلاق/فتح جماعي للكوبونات التسلسلية حسب السلسلة والفئة (الأدمن فقط)
async function bulkToggleCoupons(disabled) {
  const series = (document.getElementById("cpBulkSeries") || {}).value || "";
  const tier = (document.getElementById("cpBulkTier") || {}).value || "";
  const scope = `${series ? (series === "W" ? "سلسلة الأبيض/جوان (W)" : "سلسلة البولي (P)") : "كل السلاسل"} — ${tier ? "فئة " + tier + " ج" : "كل الفئات"}`;
  if (!confirm(`${disabled ? "إغلاق" : "فتح"} كل كوبونات ${scope}؟\n(المستبدل والمصروف جزئيًا مش هيتأثروا)`)) return;
  try {
    const r = await api("POST", "/api/coupons/serial-toggle", { series: series || null, tier: tier ? +tier : null, disabled });
    alert(`تم ${disabled ? "إغلاق" : "فتح"} ${r.changed} كوبون ✅`);
    showTab("coupons");
  } catch (e) { alert(e.message); }
}

// ---------------- كروت السباكين البلاستيكية ----------------
// فئات الكوبونات الثابتة (روني 2026-11-29): 200/300/500 ج — لون مميز لكل فئة، ولون القسم يحدد النسخة المطبوعة
const TIER_META = { 200: { label: "فئة 200 جنيه", color: "#B87333", colorName: "برونزي" }, 300: { label: "فئة 300 جنيه", color: "#7A8A99", colorName: "فضي" }, 500: { label: "فئة 500 جنيه", color: "#D4A017", colorName: "ذهبي" } };
const SECTION_META = { ppr: { label: "🟢 بولي PPR", color: "#1E7A34" }, white: { label: "⚪ أبيض / صرف UPVC", color: "#1F4E79" } };
function tierBadgeHTML(tier) {
  if (!tier || !TIER_META[tier]) return "";
  const m = TIER_META[tier];
  return `<span class="badge" style="background:${m.color};color:#fff" title="${m.label} — لون الفئة: ${m.colorName}">${m.label}</span>`;
}
function sectionLabelHTML(section) {
  if (!section || !SECTION_META[section]) return "";
  return `<span class="badge" style="background:${SECTION_META[section].color};color:#fff">${SECTION_META[section].label}</span>`;
}
const CARD_STATUS_AR = { locked: "🔒 مقفول", unlocked: "🔓 مفتوح (فيه رصيد)", frozen: "🧊 مجمد" };
function redemptionTableHTML(rows) {
  if (!rows || !rows.length) return `<p class="muted">لا توجد عمليات صرف بعد</p>`;
  return `<table><tr><th>التاريخ</th><th>الكود</th><th>السباك</th><th>أكد الصرف</th><th>الفرع</th><th>المبلغ</th><th>المدفوع</th><th>النقاط</th></tr>${rows.map(x => `<tr><td class="muted">${esc((x.created_at || "").slice(0, 16))}</td><td><code>${esc(x.coupon_code || "")}</code></td><td>${esc(x.plumber_name || "")}</td><td>${esc(x.confirmed_by_name || "")}</td><td>${esc(x.branch || "—")}</td><td>${fmt(x.amount)} ج</td><td><b>${fmt(x.payout)} ج</b></td><td>${fmt(x.points)} نقطة</td></tr>`).join("")}</table>`;
}
function cardRowHTML(x) {
  const a = x.activeCoupon;
  return `<div class="coupon"><code>${esc(x.card_id)}</code> — <b>${esc(x.plumber?.name || "")}</b> (${esc(x.plumber?.phone || "بدون تليفون")})
    <span class="badge ${x.status === "unlocked" ? "green" : x.status === "frozen" ? "grey" : "amber"}">${CARD_STATUS_AR[x.status] || x.status}</span>
    ${a ? `<br>الرصيد: <b>${fmt(a.remaining)} ج</b> من ${fmt(a.value)} ج ${tierBadgeHTML(a.tier)} ${sectionLabelHTML(a.section)} — كوبون: <code>${esc(a.code)}</code>${a.bonus?.valuePct ? ` — زيادة التأخير: +${a.bonus.valuePct}%` : ""}` : `<br><span class="muted">مفيش رصيد حالي</span>`}
    <div id="cardqr-${x.id}" class="mt"></div>
    <div class="row mt">
      <button class="btn small" onclick="showCardQr(${x.id})">🔳 QR</button>
      <button class="btn small" onclick="showCardScan('${esc(x.card_id)}')">🔍 تحقق</button>
      <button class="btn small" onclick="showCardHistory(${x.id}, 'cardHistoryBox-${x.id}')">🧾 سجل الصرف</button>
      ${ME.role === "admin" ? (x.status === "frozen"
        ? `<button class="btn small green" onclick="unfreezeCard(${x.id})">فك التجميد</button>`
        : `<button class="btn small danger" onclick="freezeCard(${x.id})">🧊 تجميد</button>`) : ""}
    </div><div id="cardHistoryBox-${x.id}" class="mt"></div></div>`;
}
// بحث سريع في دليل كروت السباكين (Rony 2026-12-05): اكتب أي حاجة — اسم السباك أو
// تليفونه أو اسم المستخدم أو رقم الكارت — والنتائج تظهر لحظيًا، ورقم الكارت أول حاجة.
// الترتيب (تفضيلات): رقم كارت مطابق أولًا، ثم اسم يبدأ بالبحث، ثم تليفون، ثم اسم يحتوي البحث.
let ALL_CARDS = [];
function cardsListHTML(list) {
  return list.map(x => cardRowHTML(x)).join("") || `<p class="muted">لا توجد كروت مطابقة</p>`;
}
function normDigits(s) {
  return String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "");
}
// توحيد رقم التليفون لصيغة 01XXXXXXXXX عشان البحث يقبل 01 / +20 / 20
function canonPhone(s) {
  let d = normDigits(s);
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("20") && d.length === 12) d = "0" + d.slice(2);
  return d;
}
function cardMatchScore(x, q) {
  const name = (x.plumber?.name || "").trim();
  const user = (x.plumber?.username || "").trim().toLowerCase();
  const phone = canonPhone(x.plumber?.phone || "");
  const code = (x.card_id || "").toUpperCase();
  const qUp = q.toUpperCase();
  const qDig = canonPhone(q);
  if (code.includes(qUp)) return 0;
  if (name.startsWith(q)) return 1;
  if (qDig.length >= 3 && phone.includes(qDig)) return 2;
  if (user && user.includes(q.toLowerCase())) return 3;
  if (name.includes(q)) return 4;
  return -1;
}
function filterCards() {
  const q = ($("#cardSearch")?.value || "").trim();
  const box = $("#cardsList");
  if (!box) return;
  if (!q) { box.innerHTML = cardsListHTML(ALL_CARDS); return; }
  const scored = ALL_CARDS.map(x => [cardMatchScore(x, q), x]).filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]);
  box.innerHTML = cardsListHTML(scored.map(([, x]) => x));
}
async function vCards() {
  let h = "";
  // صندوق المسح — للمحاسب/التاجر والأدمن والمندوب (الفني يشوف كارته هو بس تحت)
  if (ME.role !== "technician") {
    h += `<div class="card"><h2>🔍 مسح كارت سباك (للتحقق والصرف)</h2>
      <p class="muted">امسح QR الكارت أو اكتب رقم الكارت (مثال: GAD-C-AB12) — يظهر اسم السباك والرصيد، ولو الكارت مفتوح تقدر تأكد الصرف من هنا.</p>
      <div class="row"><input id="scanCardCode" placeholder="رقم الكارت — GAD-C-...." style="text-transform:uppercase">
      <button class="btn" onclick="showCardScan(document.getElementById('scanCardCode').value)">بحث عن الكارت</button></div>
      <div id="scanResult" class="mt"></div></div>`;
  }
  if (ME.role === "admin") {
    const [cards, users] = await Promise.all([api("GET", "/api/cards"), api("GET", "/api/users")]);
    const techs = (users.users || []).filter(u => u.role === "technician");
    h += `<div class="card"><h2>إصدار كارت جديد (الأدمن فقط)</h2><div class="row">
      <select id="newCardTech" style="max-width:260px">${techs.map(u => `<option value="${u.id}">${esc(u.name)} (${esc(u.phone || "بدون تليفون")})</option>`).join("")}</select>
      <button class="btn" onclick="createCard()">💳 إصدار كارت بلاستيك</button></div>
      <p class="muted">الكارت يتصدر مرة واحدة لكل سباك، ويبقى مقفول لحين شحنه من أول شغل يعتمده الأدمن.</p></div>`;
    ALL_CARDS = cards.cards;
    h += `<div class="card"><h2>🔍 بحث في دليل الكروت</h2>
      <p class="muted">اكتب أي حاجة: اسم السباك أو تليفونه أو اسم المستخدم أو رقم الكارت — النتائج بتظهر لحظيًا، ورقم الكارت أول حاجة في كل نتيجة.</p>
      <div class="row"><input id="cardSearch" placeholder="اسم / تليفون / اسم مستخدم / رقم كارت..." oninput="filterCards()" style="flex:1"></div></div>`;
    h += `<div class="card"><h2>كروت السباكين</h2><div id="cardsList">${cardsListHTML(cards.cards)}</div></div>`;
  } else if (ME.role === "technician") {
    const r = await api("GET", "/api/cards/mine").catch(() => ({ card: null }));
    h += r.card ? `<div class="card"><h2>💳 كارتي</h2>${cardRowHTML(r.card)}</div>`
      : `<div class="card"><h2>💳 كارتي</h2><p class="muted">ليس لديك كارت بعد — الأدمن يصدر لك كارتًا عند اعتماد أول شغل.</p></div>`;
    const hist = await api("GET", "/api/redemptions").catch(() => ({ redemptions: [] }));
    h += `<div class="card"><h2>🧾 سجل صرفي</h2>${redemptionTableHTML(hist.redemptions)}</div>`;
  } else if (ME.role === "salesrep") {
    const cards = await api("GET", "/api/cards");
    ALL_CARDS = cards.cards;
    h += `<div class="card"><h2>🔍 بحث في دليل الكروت</h2>
      <p class="muted">اكتب أي حاجة: اسم السباك أو تليفونه أو اسم المستخدم أو رقم الكارت — النتائج بتظهر لحظيًا، ورقم الكارت أول حاجة في كل نتيجة.</p>
      <div class="row"><input id="cardSearch" placeholder="اسم / تليفون / اسم مستخدم / رقم كارت..." oninput="filterCards()" style="flex:1"></div></div>`;
    h += `<div class="card"><h2>كروت السباكين</h2><div id="cardsList">${cardsListHTML(cards.cards)}</div></div>`;
  }
  return h;
}
async function createCard() {
  const techId = +($("#newCardTech") || {}).value || 0;
  if (!techId) { alert("اختر الفني"); return; }
  try {
    const r = await api("POST", "/api/cards", { plumberId: techId });
    alert(`تم إصدار الكارت ✅\nرقم الكارت: ${r.card.card_id}\nالحالة: مقفول — يتشحن تلقائيًا عند اعتماد شغل جديد`);
    showTab("cards");
  } catch (e) { alert(e.message); }
}
async function freezeCard(id) {
  if (!confirm("تجميد الكارت؟ لن يمكن شحنه أو صرفه حتى إلغاء التجميد.")) return;
  try { await api("POST", `/api/cards/${id}/freeze`); showTab("cards"); }
  catch (e) { alert(e.message); }
}
async function unfreezeCard(id) {
  try { await api("POST", `/api/cards/${id}/unfreeze`); showTab("cards"); }
  catch (e) { alert(e.message); }
}
async function showCardQr(id) {
  const box = $("#cardqr-" + id);
  if (!box) return;
  if (box.dataset.loaded) { box.innerHTML = ""; delete box.dataset.loaded; return; }
  try {
    const r = await api("GET", `/api/cards/${id}/qr`);
    box.dataset.loaded = "1";
    box.innerHTML = `<img src="${r.qr}" alt="QR" style="width:180px;height:180px;background:#fff;padding:6px;border:1px solid var(--line);border-radius:8px">
    <div class="muted">امسح الكود لفتح صفحة التحقق من الكارت ${esc(r.code)}</div>
    <div class="muted" style="word-break:break-all">${esc(r.url)}</div>`;
  } catch (e) { alert(e.message); }
}
// شاشة التحقق من الكارت (للمحاسب عند الكاشير): تعرض السباك والرصيد،
// ولو الكارت مفتوح تسمح بتأكيد الصرف — كل مسح يُسجَّل في السيستم.
async function showCardScan(code) {
  code = String(code || "").trim().toUpperCase();
  if (!code) { alert("اكتب رقم الكارت"); return; }
  const target = $("#scanResult") || $("#main");
  target.innerHTML = `<div class="card center muted">جاري التحقق من الكارت...</div>`;
  try {
    const r = await api("GET", `/api/cards/by-code/${encodeURIComponent(code)}`);
    const c = r.card, a = c.activeCoupon;
    const canConfirm = c.status === "unlocked" && ["merchant", "distributor", "admin"].includes(ME.role);
    target.innerHTML = `<div class="card"><h2>💳 كارت ${esc(c.card_id)}</h2>
      <p>السباك: <b>${esc(c.plumber?.name || "")}</b> — التليفون: <b>${esc(c.plumber?.phone || "—")}</b></p>
      <p>الحالة: <b>${CARD_STATUS_AR[c.status] || c.status}</b></p>
      ${c.status === "locked" ? `<div class="err">🔒 الكارت مقفول — مفيش رصيد. لا يمكن الصرف.</div>` : ""}
      ${c.status === "frozen" ? `<div class="err">🧊 الكارت مجمد — لا يمكن الصرف حتى يفك الأدمن التجميد.</div>` : ""}
      ${a ? `<p>الرصيد: <b>${fmt(a.remaining)} ج</b> من ${fmt(a.value)} ج ${tierBadgeHTML(a.tier)} ${sectionLabelHTML(a.section)} — كود الكوبون: <code>${esc(a.code)}</code>${a.bonus?.valuePct ? ` — زيادة التأخير الحالية: +${a.bonus.valuePct}%` : ""}</p>` : ""}
      ${canConfirm && a ? `<div class="row"><input type="number" id="cardRedeemAmt" value="${a.remaining}" min="1" max="${a.remaining}" step="1" style="max-width:150px" placeholder="مبلغ الصرف">
      <input id="cardBranch" placeholder="الفرع (مثال: المحلة — الشعبية)" style="max-width:220px">
      <button class="btn green" onclick="confirmCardRedeem(${a.id}, '${esc(c.card_id)}')">💰 تأكيد الصرف</button></div>
      <p class="muted">تأكيد الصرف يصرف المبلغ للسباك، ويقفل الكارت فورًا لو اتصرف كله، ويسجل إيصال صرف كامل (مين أكد، الفرع، المبلغ، النقاط).</p>` : ""}
      ${c.status === "unlocked" && !canConfirm ? `<p class="muted">الصرف يتم من عند المحاسب/التاجر أو الأدمن.</p>` : ""}
      <div class="row mt"><button class="btn ghost" onclick="showCardHistory(${c.id})">🧾 سجل صرف الكارت</button></div>
      <div id="cardHistoryBox" class="mt"></div></div>`;
  } catch (e) {
    target.innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`;
  }
}
async function confirmCardRedeem(couponId, cardCode) {
  const amt = +($("#cardRedeemAmt") || {}).value || 0;
  const branch = ($("#cardBranch") || {}).value || "";
  if (!amt || amt <= 0) { alert("اكتب مبلغ الصرف"); return; }
  if (!confirm(`تأكيد صرف ${amt} ج من كارت ${cardCode}؟`)) return;
  try {
    const r = await api("POST", `/api/coupons/${couponId}/redeem`, { amount: amt, branch });
    const d = r.redeemed || {};
    alert(`تم الصرف ${d.fully ? "بالكامل ✅" : "جزئيًا 💰"}\nالكوبون: ${d.code}\nالمبلغ المصروف: ${fmt(d.amount)} ج\nالمبلغ المستلم: ${fmt(d.payout)} ج${d.extraPoints > 0 ? `\nزيادة النقاط: +${fmt(d.extraPoints)} نقطة` : ""}\nالمتبقي: ${fmt(d.remaining)} ج${d.cardLocked ? "\n🔒 الكارت اتقفل تاني" : ""}`);
    showCardScan(cardCode);
  } catch (e) { alert(e.message); }
}
async function showCardHistory(cardId, boxId) {
  const box = (boxId && document.getElementById(boxId)) || $("#cardHistoryBox") || $("#main");
  box.innerHTML = `<div class="card center muted">جاري تحميل سجل الصرف...</div>`;
  try {
    const r = await api("GET", `/api/cards/${cardId}/history`);
    box.innerHTML = `<div class="card"><h3>🧾 سجل صرف الكارت</h3>${redemptionTableHTML(r.redemptions)}</div>`;
  } catch (e) { box.innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

// ---------------- طلبات الكوبونات ----------------
async function vRequests() {
  const r = await api("GET", "/api/coupon-requests");
  const STATUS_AR = { pending: "⏳ معلّق", approved: "✅ معتمد", rejected: "❌ مرفوض" };
  return `<div class="card"><h2>📩 طلبات الكوبونات</h2>
    <p class="muted">حفظ شغل سباك ينشئ تلقائيًا طلب كوبون للأدمن — وقيمة الكوبون = أجرة السباك كاملة المحسوبة بنفس معادلة الحاسبة، وتتحول لفئة ثابتة 200 / 300 / 500 ج (فوق 500: 500 + فئة الباقي).</p>
    ${r.requests.map(x => `<div class="coupon"><b>طلب #${x.id}</b> — عرض سباك #${x.job_id} — الفني: ${esc(x.technician?.name || "")} — المندوب: ${esc(x.requestedBy?.name || "")}
    <span class="badge ${x.status === "pending" ? "amber" : x.status === "approved" ? "green" : "grey"}">${STATUS_AR[x.status] || x.status}</span>
    <br>أجرة السباك: <b>${fmt(x.laborTotal)} ج</b> — الفئات: <b>${(x.tiers || []).map(t => fmt(t) + " ج").join(" + ")}</b> ${sectionLabelHTML(x.section)}
    ${x.coupon ? `<br>الكوبون: <code>${esc(x.coupon.code)}</code> — ${fmt(x.coupon.value)} ج` : ""}
    ${x.note ? `<br><span class="muted">ملاحظة: ${esc(x.note)}</span>` : ""}
    <pre class="lines">${x.items.map(i => `${i.qty} ${i.unit === "meter" ? "متر" : "قطعة"} ${i.name} ${i.size} — ${fmt(i.labor)} ج`).join("\n")}</pre>
    ${x.status === "pending" && ME.role === "admin" ? `<div class="row mt">
      <input id="tiersInput${x.id}" placeholder="فئات مخصصة: 500,300 (اختياري — بدل التقسيم التلقائي)" style="max-width:280px">
      ${!x.card ? `<button class="btn small green" onclick="approveRequest(${x.id}, {createCard:true})">✅ اعتماد + إصدار كارت وشحنه (${fmt((x.tiers || [0])[0])} ج)</button>
      <button class="btn small" onclick="approveRequest(${x.id}, {toCard:false})">اعتماد كوبون ورقي</button>`
      : x.card.status === "unlocked" ? `<span class="muted">الكارت ${esc(x.card.card_id)} مفتوح وفيه رصيد — لازم يتصرف الأول.</span>
      <button class="btn small" onclick="approveRequest(${x.id}, {toCard:false})">اعتماد كوبون ورقي</button>`
      : x.card.status === "frozen" ? `<span class="muted">الكارت ${esc(x.card.card_id)} مجمد — الاعتماد هيكون كوبونات ورقية.</span>
      <button class="btn small" onclick="approveRequest(${x.id}, {toCard:false})">اعتماد كوبون ورقي</button>`
      : `<button class="btn small green" onclick="approveRequest(${x.id})">✅ اعتماد وشحن الكارت ${esc(x.card.card_id)} (${fmt((x.tiers || [0])[0])} ج)</button>
      <button class="btn small" onclick="approveRequest(${x.id}, {toCard:false})">اعتماد كوبون ورقي</button>`}
      <button class="btn small danger" onclick="rejectRequest(${x.id})">❌ رفض</button></div>` : ""}
    <div class="muted">${esc(x.created_at.slice(0, 16))}</div></div>`).join("") || `<p class="muted">لا توجد طلبات كوبونات</p>`}</div>`;
}
async function approveRequest(id, opts) {
  opts = opts || {};
  // الفئات المخصصة (اختياري): الأدمن يكتب 500,300 مثلًا فيختر التقسيم بنفسه بدل التلقائي
  const tiersEl = document.getElementById("tiersInput" + id);
  const tiersTxt = tiersEl ? tiersEl.value.trim() : "";
  if (tiersTxt) {
    const tiers = tiersTxt.split(/[,\s]+/).map(s => +s).filter(n => n > 0);
    if (!tiers.length) { alert("اكتب الفئات بالأرقام مفصولة بفاصلة، مثال: 500,300"); return; }
    opts.tiers = tiers;
  }
  const label = opts.createCard ? "اعتماد الطلب وإصدار كارت بلاستيك جديد للفني وشحنه بأول فئة؟" :
    opts.toCard === false ? "اعتماد الطلب وإصدار كوبونات ورقية بالفئات؟" :
    "اعتماد الطلب وشحن كارت الفني بأول فئة؟";
  if (!confirm(label)) return;
  try {
    const j = await api("POST", `/api/coupon-requests/${id}/approve`, opts);
    const couponsTxt = (j.coupons || [j.coupon]).map(c => `${c.code} (${fmt(c.value)} ج)`).join("، ");
    alert(`تم الاعتماد ✅\nالكوبونات: ${couponsTxt}${j.loadedOnCard ? `\nتم شحن الكارت: ${j.card.card_id} بفئة ${fmt(j.coupons[0].value)} ج${j.coupons.length > 1 ? " — وباقي الفئات كوبونات ورقية" : ""}` : ""}${j.cardNote ? `\n${j.cardNote}` : ""}`);
    showTab("requests");
  } catch (e) { alert(e.message); }
}
async function rejectRequest(id) {
  const note = prompt("سبب الرفض (اختياري):", "") || "";
  try { await api("POST", `/api/coupon-requests/${id}/reject`, { note }); showTab("requests"); }
  catch (e) { alert(e.message); }
}

// ---------------- الإشعارات ----------------
async function refreshBell() {
  try {
    const r = await api("GET", "/api/notifications");
    const b = $("#bellBadge");
    if (r.unread > 0) { b.textContent = r.unread; b.classList.remove("hidden"); }
    else b.classList.add("hidden");
  } catch {}
}
async function showNotifications() {
  const m = $("#main");
  m.innerHTML = `<div class="card center muted">جاري التحميل...</div>`;
  try {
    const r = await api("GET", "/api/notifications");
    m.innerHTML = `<div class="card"><h2>🔔 الإشعارات</h2>${r.notifications.map(n => `<div class="coupon" style="${n.is_read ? "opacity:.65" : ""}"><b>${esc(n.title)}</b><br>${esc(n.body)}<br><span class="muted">${esc(n.created_at.slice(0, 16))}</span></div>`).join("") || `<p class="muted">لا توجد إشعارات</p>`}</div>`;
    await api("POST", "/api/notifications/read", {});
    refreshBell();
  } catch (e) { m.innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`; }
}

// ---------------- حاسبة السباك ----------------
let calcLines = [];
let calcSec = ""; // مجموعة الأصناف المختارة في الحاسبة (فارغ = الكل)
async function vCalc() {
  const techs = await api("GET", "/api/users").catch(() => ({ users: [] }));
  const techList = (techs.users || []).filter(u => u.role === "technician");
  return `<div class="card"><h2>🧮 حساب السباك (للمندوب فقط)</h2>
    <p class="muted">المواسير 6% من المدفوع — القطع 18.5% من المدفوع — الصرف والجوان 6% — المعزول بنسبة اللستة أو +10% — الخصم: بولي 20%، أبيض/جوان 18% — المدفوع = سعر اللستة بعد الخصم</p>
    <div class="searchbox"><input id="calcSearch" placeholder="ابحث في اللستة: كوع 4/3، ماسورة 25..."><button class="btn" onclick="calcSearch()">بحث</button></div>
    <div class="row mt" id="calcGroups">
      <button class="btn small" data-sec="ppr" onclick="calcGroup('ppr')">🟢 البولي (لحام)</button>
      <button class="btn small" data-sec="white" onclick="calcGroup('white')">⚪ الصرف الصحي الأبيض</button>
      <button class="btn small" data-sec="gasket" onclick="calcGroup('gasket')">🔵 الجوان ولوازمه</button>
      <button class="btn small" data-sec="other" onclick="calcGroup('other')">🧰 لوازم عامة</button>
      <button class="btn small green" data-sec="" onclick="calcGroup('')">الكل</button></div>
    <div class="card" style="background:#F0F6FF">
      <h3>📷 صوّر قطعة وادخلها في الحساب</h3>
      <p class="muted">صوّر القطعة بالكاميرا، وبعدها اختارها من اللستة — والقطعة المختارة تدخل في حساب أجرة السباك، والصورة بتترفق بالعرض عند الحفظ. ملحوظة: البرنامج مش بيتعرف على القطعة من الصورة لوحده (محتاج إنترنت) — انت اللي بتختارها من اللستة.</p>
      <div class="row"><label class="btn" style="cursor:pointer">📷 صوّر قطعة
        <input type="file" accept="image/*" capture="environment" style="display:none" onchange="photoPartCalc(this)">
      </label><button class="btn ghost" onclick="clearPartPhoto()">إلغاء الصورة</button></div>
      <div id="partPhotoBox" class="mt"></div>
      <div id="partPicker" class="mt"></div>
    </div>
    <div id="calcResults" class="mt"></div>
    <h3>بنود الحساب</h3>
    <div id="calcLines"><p class="muted">لا توجد بنود بعد</p></div>
    <div class="row mt">
      <select id="calcTech">${techList.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select>
    </div>
    <p class="muted mt">عند الحفظ يتبعت تلقائيًا "طلب كوبون" للأدمن بقيمة أجرة السباك كاملة — والأدمن يعتمد الطلب فيصدر الكوبون للفني.</p>
    <div id="calcTotal" class="mt"></div>
    <button class="btn green mt" onclick="saveJob()">💾 حفظ الحساب وإضافة النقاط</button>
  </div>
  <div class="card"><h3>جدول المصنعية المعتمد</h3><table>
    <tr><th>البند</th><th>الأجرة</th></tr>
    <tr><td>مواسير بولي (أي مقاس) — بالمتر</td><td>6% من المدفوع (بعد خصم 20%)</td></tr>
    <tr><td>قطع بولي (لحام / بسن / محبس دفن / كرنك) — بالقطعة</td><td>18.5% من المدفوع (بعد خصم 20%)</td></tr>
    <tr><td>أبيض / جوان (مواسير وقطع — الصرف)</td><td>6% من المدفوع (بعد خصم 18%)</td></tr>
    <tr><td>لوازم عامة (غراء / شحم / عازل)</td><td>بلا أجرة</td></tr>
    <tr><td>معزول</td><td>نسبة المعزول/الأخضر من اللستة أو +10%</td></tr>
    <tr><td>النقاط</td><td>25% من الأجرة — المواسير 1.5% فقط — النقطة = 1 ج</td></tr>
  </table></div>`;
}
function calcGroup(sec) {
  calcSec = sec;
  document.querySelectorAll("#calcGroups .btn").forEach(b => b.classList.toggle("green", b.getAttribute("data-sec") === sec));
  calcSearch();
}
async function calcSearch() {
  const q = $("#calcSearch").value.trim();
  const r = await api("GET", `/api/catalog?q=${encodeURIComponent(q)}${calcSec ? `&section=${calcSec}` : ""}`);
  $("#calcResults").innerHTML = r.items.slice(0, 20).map(i => `
    <div class="row" style="border-bottom:1px solid var(--line);padding:8px 0">
      <div><b>${esc(i.name)}</b> ${esc(i.size)} ${i.insulated ? '<span class="badge amber">معزول</span>' : ""}<br>
      <span class="muted">${SECTION_AR[i.section]} — ${fmt(i.price)} ج${i.unit === "meter" ? "/متر" : ""}</span></div>
      <input type="number" id="qty${i.id}" value="1" min="0.5" step="0.5" style="max-width:90px" placeholder="${i.unit === "meter" ? "متر" : "قطعة"}">
      <button class="btn small" onclick="calcAdd(${i.id})">+ إضافة</button>
    </div>`).join("") || `<p class="muted">لا نتائج</p>`;
}
function calcAdd(id) {
  const qty = +($("#qty" + id).value || 1);
  const ex = calcLines.find(l => l.catalogId === id);
  if (ex) ex.qty += qty; else calcLines.push({ catalogId: id, qty });
  refreshCalc();
}
async function refreshCalc() {
  if (!calcLines.length) { $("#calcLines").innerHTML = `<p class="muted">لا توجد بنود بعد</p>`; $("#calcTotal").innerHTML = ""; return; }
  const r = await api("POST", "/api/plumber-jobs/preview", { items: calcLines });
  $("#calcLines").innerHTML = `<table><tr><th>البند</th><th>الكمية</th><th>الأجرة</th><th></th></tr>${r.lines.map((l, i) => `<tr><td>${esc(l.name)} ${esc(l.size)} ${l.insulated ? "🔶" : ""}<br><span class="muted">${l.multNote || ""}</span></td><td>${l.qty} ${l.unit === "meter" ? "متر" : "قطعة"}</td><td>${fmt(l.labor)} ج</td><td><button class="btn small danger" onclick="calcRemove(${i})">✕</button></td></tr>`).join("")}</table>`;
  $("#calcTotal").innerHTML = `<div class="stat"><b>${fmt(r.laborTotal)} ج</b><span>إجمالي أجرة السباك — النقاط: ${fmt(r.points)} نقطة</span></div>`;
}
function calcRemove(i) { calcLines.splice(i, 1); refreshCalc(); }
// ---------------- تصوير قطعة وإدخالها في حساب السباك ----------------
let _partPhoto = null; // {dataUrl, name, mime} — صورة القطعة المصوَّرة (تُرفَق بالعرض عند الحفظ)
async function photoPartCalc(inputEl) {
  const f = inputEl.files && inputEl.files[0];
  inputEl.value = "";
  if (!f) return;
  if (f.size > 8 * 1024 * 1024) { alert("الصورة كبيرة — أقصى 8 ميجا"); return; }
  _partPhoto = { dataUrl: await readFileAsDataURL(f), name: f.name || "part.jpg", mime: f.type || "image/jpeg" };
  $("#partPhotoBox").innerHTML = `<img src="${_partPhoto.dataUrl}" style="width:160px;height:160px;object-fit:cover;border-radius:8px;border:2px solid var(--line)"><p class="muted">الصورة دي للقطعة — دلوقتي اختارها من اللستة تحت 👇</p>`;
  $("#partPicker").innerHTML = `<div class="searchbox"><input id="partQ" placeholder="ابحث عن القطعة في اللستة: كوع، ماسورة..."><button class="btn" onclick="partSearch()">بحث</button></div><div id="partResults" class="mt"></div>`;
  partSearch();
}
function clearPartPhoto() {
  _partPhoto = null;
  const b = $("#partPhotoBox"); if (b) b.innerHTML = "";
  const p = $("#partPicker"); if (p) p.innerHTML = "";
}
async function partSearch() {
  const q = ($("#partQ") ? $("#partQ").value : "").trim();
  const r = await api("GET", `/api/catalog?q=${encodeURIComponent(q)}${calcSec ? `&section=${calcSec}` : ""}`);
  $("#partResults").innerHTML = r.items.slice(0, 15).map(i => `
    <div class="row" style="border-bottom:1px solid var(--line);padding:8px 0">
      <div><b>${esc(i.name)}</b> ${esc(i.size)} ${i.insulated ? '<span class="badge amber">معزول</span>' : ""}<br>
      <span class="muted">${SECTION_AR[i.section]} — ${fmt(i.price)} ج${i.unit === "meter" ? "/متر" : ""}</span></div>
      <input type="number" id="pq${i.id}" value="1" min="0.5" step="0.5" style="max-width:90px" placeholder="${i.unit === "meter" ? "متر" : "قطعة"}">
      <button class="btn small green" onclick="partPick(${i.id})">✅ اختيار وإضافة للحساب</button>
    </div>`).join("") || `<p class="muted">لا نتائج — جرّب كلمة تانية</p>`;
}
function partPick(id) {
  const qty = +($("#pq" + id).value || 1);
  const ex = calcLines.find(l => l.catalogId === id);
  if (ex) ex.qty += qty; else calcLines.push({ catalogId: id, qty });
  refreshCalc();
  alert(`تمت إضافة القطعة للحساب${_partPhoto ? " — والصورة هتترفق بالعرض عند الحفظ ✅" : ""}`);
}
async function saveJob() {
  try {
    const j = await api("POST", "/api/plumber-jobs", { technicianId: +$("#calcTech").value, items: calcLines });
    let photoNote = "";
    if (_partPhoto) {
      try { await uploadPhotoData("job", j.job.id, _partPhoto.dataUrl, _partPhoto.name, _partPhoto.mime); photoNote = "\n📷 تم إرفاق صورة القطعة بالعرض"; }
      catch (e) { photoNote = "\n⚠️ لم تُرفَق صورة القطعة: " + e.message; }
      _partPhoto = null;
    }
    alert(`تم الحفظ ✅\nأجرة السباك: ${j.job.laborTotal} ج\nالنقاط: ${j.job.points} نقطة\n📩 تم إرسال طلب كوبون #${j.couponRequest.id} للأدمن بقيمة ${j.couponRequest.value} ج — في انتظار الاعتماد${photoNote}`);
    calcLines = []; showTab("calc");
  } catch (e) { alert(e.message); }
}

// ---------------- عروضي ونقاطي (فني) ----------------
async function vOffers() {
  const [jobs, me, red] = await Promise.all([api("GET", "/api/plumber-jobs"), api("GET", "/api/me"), api("GET", "/api/redemptions").catch(() => ({ redemptions: [] }))]);
  return `<div class="card"><h2>⭐ عروضي ونقاطي</h2>
    <div class="stat"><b>${fmt(me.user.points)}</b><span>رصيد نقاطك (النقطة = 1 ج)</span></div>
    <h3 class="mt">عروض السباك الخاصة بي</h3>
    ${jobs.jobs.map(j => `<div class="coupon"><b>عرض #${j.id}</b> — أجرة ${fmt(j.labor_total)} ج — نقاط ${fmt(j.points)} ${j.coupon_code ? `— كوبون: <code>${esc(j.coupon_code)}</code>` : ""}<br><span class="muted">${esc(j.created_at.slice(0, 16))}</span><pre class="lines">${j.items.map(i => `${i.qty} ${i.unit === "meter" ? "متر" : "قطعة"} ${i.name} ${i.size} — ${fmt(i.labor)} ج`).join("\n")}</pre>
    <div class="row mt">${photoInputHTML("job", j.id)}</div>
    <div class="photos mt" data-entity="job:${j.id}"></div></div>`).join("") || `<p class="muted">لا توجد عروض بعد</p>`}
  </div>
  <div class="card"><h2>🧾 سجل صرفي</h2>${redemptionTableHTML(red.redemptions)}</div>`;
}

// ---------------- كتالوج الهدايا (فني + أدمن + مندوب) ----------------
// أيقونات مرسومة SVG — بدون صور أو علامات تجارية.
function giftIcon(icon) {
  const s = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`;
  const e = `</svg>`;
  if (icon === "scissors") return s + `<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/>` + e;
  if (icon === "bag") return s + `<path d="M5 8h14l-1.2 12.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3L5 8z"/><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10"/><path d="M9.5 13.5h5"/>` + e;
  if (icon === "welder") return s + `<rect x="2.5" y="7" width="13" height="10" rx="2"/><circle cx="9" cy="12" r="2.6"/><path d="M12.2 12h.01"/><path d="M15.5 10.5H18l2.5 2.5v4.5"/><path d="M6 7V4.5h6V7"/>` + e;
  if (icon === "drill") return s + `<path d="M3 8.5h8.5v5H9.5l-.8 4.5a1 1 0 0 1-1 .8h-.9a1 1 0 0 1-1-.8L6.6 13.5H3z"/><path d="M11.5 9.5H18l2.5 2-2.5 2h-6.5"/><path d="M20.5 11.5h.01"/>` + e;
  // motorcycle — موتوسيكل فيجوري VLR 200 CBF
  if (icon === "motorcycle") return s + `<circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M5.5 17 8.5 9.5H12l3 7.5"/><path d="M12 9.5 14 6.5h2.5"/><path d="M15.5 9.5 18.5 17"/>` + e;
  // beach — رحلة الغردقة (شمس + موج)
  if (icon === "beach") return s + `<circle cx="17" cy="5.5" r="2.5"/><path d="M17 1.5v1M17 8.5v1M13 5.5h1M20 5.5h1"/><path d="M2.5 15.5c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0"/><path d="M2.5 20c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0"/>` + e;
  // card — كروت شخصية للسباك (كارت + سطور)
  if (icon === "card") return s + `<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 9.5h19"/><circle cx="6.5" cy="14.5" r="1.6"/><path d="M11 13.5h7M11 16.5h4.5"/>` + e;
  // mosque — رحلة العمرة
  return s + `<path d="M12 2.5c1.9 1.9 3.8 3.4 3.8 5.7H8.2c0-2.3 1.9-3.8 3.8-5.7z"/><path d="M12 2.5V1.8"/><path d="M3.5 21v-7.5h17V21"/><path d="M5.5 13.5V9.8M18.5 13.5V9.8"/><path d="M8.2 16.5h7.6"/>` + e;
}
const GIFT_STATUS_AR = { pending: "قيد الانتظار", approved: "تم الاعتماد ✅", rejected: "مرفوض" };
async function vGifts() {
  const d = await api("GET", "/api/gifts");
  const isTech = ME.role === "technician";
  const badge = (s) => `<span class="badge ${s === "approved" ? "green" : s === "rejected" ? "red" : "amber"}">${GIFT_STATUS_AR[s] || s}</span>`;
  let h = `<div class="card"><h2>🎁 كتالوج الهدايا</h2>
    <div class="stat"><b>${fmt(d.myPoints)}</b><span>رصيد نقاطك</span></div>
    <div class="gift-grid">${d.gifts.map(g => {
      const pct = Math.min(100, Math.round(d.myPoints / g.points * 100));
      const can = isTech && d.myPoints >= g.points;
      const pending = d.myRequests.some(r => r.gift_key === g.key && r.status === "pending");
      return `<div class="gift-card">
        <div class="gift-icon">${giftIcon(g.icon)}</div>
        <b>${esc(g.name)}</b>
        <div class="gift-points">${fmt(g.points)} نقطة</div>
        <div class="progress"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="muted">${fmt(d.myPoints)} / ${fmt(g.points)} نقطة — ${pct}%</div>
        ${isTech
          ? (pending ? `<button class="btn small mt" disabled>⏳ طلبك قيد الانتظار</button>`
            : `<button class="btn mt ${can ? "green" : ""}" ${can ? "" : "disabled"} onclick="requestGift('${g.key}')">🎁 اطلب الهدية</button>`)
          : `<div class="muted mt">الطلب متاح للفنيين</div>`}
      </div>`;
    }).join("")}</div></div>`;
  h += `<div class="card"><h2>طلباتي</h2>${d.myRequests.length ? `<table><tr><th>الهدية</th><th>النقاط</th><th>الحالة</th><th>التاريخ</th></tr>${d.myRequests.map(r => `<tr><td>${esc(r.gift_name)}</td><td>${fmt(r.points_cost)} نقطة</td><td>${badge(r.status)}</td><td class="muted">${esc(r.created_at.slice(0, 16))}</td></tr>`).join("")}</table>` : `<p class="muted">لم تطلب أي هدية بعد</p>`}</div>`;
  if (ME.role === "admin" && d.allRequests) {
    h += `<div class="card"><h2>كل طلبات الهدايا (الأدمن)</h2>${d.allRequests.length ? `<table><tr><th>الفني</th><th>الهدية</th><th>النقاط</th><th>الحالة</th><th>التاريخ</th><th></th></tr>${d.allRequests.map(r => `<tr><td>${esc(r.user_name || r.user_username || "")}</td><td>${esc(r.gift_name)}</td><td>${fmt(r.points_cost)} نقطة</td><td>${badge(r.status)}${r.status !== "pending" && r.decided_name ? `<br><span class="muted">${esc(r.decided_name)}</span>` : ""}</td><td class="muted">${esc(r.created_at.slice(0, 16))}</td><td>${r.status === "pending" ? `<div class="row"><button class="btn small green" onclick="approveGift(${r.id})">اعتماد ✅</button><button class="btn small danger" onclick="rejectGift(${r.id})">رفض</button></div>` : ""}</td></tr>`).join("")}</table>` : `<p class="muted">لا توجد طلبات هدايا بعد</p>`}</div>`;
  }
  return h;
}
async function requestGift(key) {
  if (!confirm("تأكيد طلب هذه الهدية؟ النقاط تُخصم فقط بعد اعتماد الأدمن للطلب.")) return;
  try {
    const r = await api("POST", "/api/gifts/request", { giftKey: key });
    alert(`تم إرسال طلب الهدية #${r.request.id} للأدمن ✅`);
    showTab("gifts");
  } catch (e) { alert(e.message); }
}
async function approveGift(id) {
  if (!confirm("اعتماد هذه الهدية وخصم النقاط من رصيد الفني؟")) return;
  try {
    await api("POST", `/api/gifts/${id}/approve`);
    alert("تم الاعتماد وخصم النقاط من الفني ✅");
    showTab("gifts");
  } catch (e) { alert(e.message); }
}
async function rejectGift(id) {
  const note = prompt("سبب الرفض (اختياري):");
  if (note === null) return;
  try {
    await api("POST", `/api/gifts/${id}/reject`, { note });
    alert("تم رفض الطلب — لم يتم خصم أي نقاط");
    showTab("gifts");
  } catch (e) { alert(e.message); }
}

// ---------------- الأسعار ----------------
// لستة الأسعار مقسّمة 4 مجموعات منفصلة — كل مجموعة لوحدها (طلب روني):
// البولي (لحام) / الصرف الصحي الأبيض / الجوان ولوازمه / لوازم عامة.
let priceSec = "";
async function vPrices() {
  const c = await api("GET", "/api/company");
  return `<div class="card"><h2>🏷️ لستة الأسعار</h2>
    <div class="searchbox"><input id="priceQ" placeholder="ابحث: كوع، ماسورة 25، بلاعة..."><button class="btn" onclick="priceSearch()">بحث</button></div>
    <div class="row mt" id="priceGroups">
      <button class="btn" data-sec="ppr" onclick="priceGroup('ppr')">🟢 البولي (لحام)</button>
      <button class="btn" data-sec="white" onclick="priceGroup('white')">⚪ الصرف الصحي الأبيض</button>
      <button class="btn" data-sec="gasket" onclick="priceGroup('gasket')">🔵 الجوان ولوازمه</button>
      <button class="btn" data-sec="other" onclick="priceGroup('other')">🧰 لوازم عامة</button></div>
    <div id="priceResults" class="mt"><p class="muted">اختر مجموعة لعرض أصنافها لوحدها</p></div></div>
  <div class="card"><h2>🏢 بيانات الشركة</h2>
    <p><b>${esc(c.company.name)}</b> — ${esc(c.company.tagline)}</p>
    <p>📞 ${esc(c.company.phone)} &nbsp; 📍 ${esc(c.company.address)}<br>🌐 ${esc(c.company.website)} &nbsp; 🛡️ ${esc(c.company.warranty)} — ${esc(c.company.slogan)}</p>
    <h3>الشهادات</h3>
    ${c.certificates.map(x => `<div class="flag"><b>${esc(x.title)}</b> — ${esc(x.issuer)} ${x.no ? `(${esc(x.no)})` : ""}<br>${esc(x.details)}</div>`).join("")}
    <p><span class="badge green">ISO Certified</span> <span class="badge blue">ضمان 50 سنة</span></p></div>`;
}
function priceGroup(sec) {
  priceSec = sec;
  document.querySelectorAll("#priceGroups .btn").forEach(b => b.classList.toggle("green", b.getAttribute("data-sec") === sec));
  priceSearch();
}
async function priceSearch() {
  const q = $("#priceQ").value.trim(), s = priceSec;
  const r = await api("GET", `/api/catalog?q=${encodeURIComponent(q)}&section=${s}`);
  $("#priceResults").innerHTML = `<p class="muted">${r.count} بند</p><table><tr><th>الصنف</th><th>المقاس</th><th>السعر</th></tr>${r.items.map(i => `<tr><td>${esc(i.name)} ${i.insulated ? '<span class="badge amber">معزول</span>' : ""}<br><span class="muted">${SECTION_AR[i.section]}</span></td><td>${esc(i.size)}</td><td>${fmt(i.price)} ج${i.unit === "meter" ? "/متر" : ""}</td></tr>`).join("")}</table>`;
}

// ---------------- خط السير ----------------
async function vRoute() {
  const r = await api("GET", "/api/route");
  const report = ME.role === "admin" ? await api("GET", "/api/route/report").catch(() => null) : null;
  let h = `<div class="card"><h2>🗺️ خط سير المندوب — أسبوع ${esc(r.week)}</h2>
    <p class="muted">يتحدث تلقائيًا كل أسبوع — الأماكن غير المزارة تظهر مميزة وتتقدم الأسبوع التالي</p>`;
  if (report) h += `<div class="grid"><div class="stat"><b>${report.visited}/${report.merchantsTotal}</b><span>زيارات تمت هذا الأسبوع</span></div>
    <div class="stat"><b>${report.invoicesWeek}</b><span>فواتير هذا الأسبوع</span></div>
    <div class="stat"><b>${fmt(report.invoicesTotal)} ج</b><span>مسحوبات الأسبوع</span></div></div>`;
  for (const day of r.days) {
    h += `<h3>${day}</h3>`;
    const list = r.plan[day] || [];
    h += list.map(p => {
      const v = r.visits[`${day}:${p.merchantId}`] || {};
      return `<div class="card" style="margin-bottom:8px;${p.priority ? "border:2px solid var(--orange-deep);background:var(--warn-bg)" : ""}">
        <b>${esc(p.name)}</b> — <span class="muted">${esc(p.area)} — ${esc(p.address)}</span>
        ${p.priority ? `<span class="badge amber">⚠️ ${esc(p.priority)}</span>` : ""}
        ${v.done ? `<span class="badge green">✅ تمت الزيارة</span>` : `<span class="badge red">لم تُزر بعد</span>`}
        <div class="row mt">
          <button class="btn small green" onclick="markVisit('${r.week}',${p.merchantId},'${day}',true)">✅ تسجيل وصول</button>
          <input id="note-${day}-${p.merchantId}" placeholder="ملاحظة الزيارة..." value="${esc(v.note || "")}">
          <button class="btn small" onclick="saveNote('${r.week}',${p.merchantId},'${day}')">حفظ الملاحظة</button>
          ${v.id ? photoInputHTML("visit", v.id) : `<span class="muted">سجّل الوصول أولًا لإرفاق صور</span>`}
        </div>
        ${v.id ? `<div class="photos mt" data-entity="visit:${v.id}"></div>` : ""}</div>`;
    }).join("") || `<p class="muted">لا توجد أماكن هذا اليوم</p>`;
  }
  return h + `</div>`;
}
async function markVisit(week, merchantId, day, done) {
  try { await api("POST", "/api/route/visit", { week, merchantId, day, done, checkin: true }); showTab("route"); }
  catch (e) { alert(e.message); }
}
async function saveNote(week, merchantId, day) {
  try { await api("POST", "/api/route/visit", { week, merchantId, day, done: false, note: $("#note-" + day + "-" + merchantId).value }); alert("تم حفظ الملاحظة"); }
  catch (e) { alert(e.message); }
}

// ---------------- الفواتير ----------------
async function vInvoices() {
  const isRep = ME.role === "salesrep" || ME.role === "admin";
  const [inv, merch] = await Promise.all([api("GET", "/api/invoices"), isRep ? api("GET", "/api/merchants") : { merchants: [] }]);
  let h = "";
  if (isRep) h += `<div class="card"><h2>🧾 فاتورة جديدة للتاجر</h2>
    <select id="invMerchant">${merch.merchants.map(m => `<option value="${m.id}">${esc(m.name)} — ${esc(m.area)}</option>`).join("")}</select>
    <textarea id="invText" rows="5" class="mt" placeholder="اكتب كل بند في سطر، مثال:&#10;5 كوع 2 بوصة&#10;20 م ماسورة 4 جوان&#10;3 ماسورة 1 بوصة أبيض"></textarea>
    <p class="muted">النظام يعرف أطوال المواسير: الأخضر والمعزول 4م، الأبيض 6م، الجوان 3م — اكتب بالماسورة أو بالمتر وهيتحسب أوتوماتيك مع خصم القسم (بولي 20%، أبيض 18%)</p>
    <div class="row"><button class="btn" onclick="parseInvoice()">حساب الفاتورة</button></div>
    <div id="invPreview" class="mt"></div></div>`;
  h += `<div class="card"><h2>الفواتير</h2>${inv.invoices.map(v => `
    <div class="coupon"><b>فاتورة #${v.id}</b> — ${esc(v.merchant_name)} — قبل الخصم ${fmt(v.total_before)} ج — <b>بعد الخصم ${fmt(v.total_after)} ج</b>
    <span class="muted">${esc(v.created_at.slice(0, 16))}</span>
    <div class="row mt"><button class="btn small" onclick='shareInvoiceWA(${JSON.stringify(v)})'>📲 واتساب</button>${photoInputHTML("invoice", v.id)}</div>
    <div class="photos mt" data-entity="invoice:${v.id}"></div>
    <pre class="lines">${v.lines.map(l => `${l.qty} ${l.item.name} ${l.item.size} — ${fmt(l.priceAfter)} ج${l.note ? " (" + l.note + ")" : ""}`).join("\n")}</pre></div>`).join("") || `<p class="muted">لا توجد فواتير</p>`}</div>`;
  return h;
}
let lastInvoice = null;
async function parseInvoice() {
  try {
    const r = await api("POST", "/api/invoices/parse", { text: $("#invText").value });
    lastInvoice = r;
    $("#invPreview").innerHTML = `<table><tr><th>البند</th><th>الكمية</th><th>قبل الخصم</th><th>بعد الخصم</th></tr>
      ${r.lines.map(l => `<tr><td>${l.error ? `<span style="color:red">${esc(l.raw)} — ${esc(l.error)}</span>` : `${esc(l.item.name)} ${esc(l.item.size)}`}${l.note ? `<br><span class="muted">${esc(l.note)}</span>` : ""}</td><td>${l.effQty ?? l.qty}</td><td>${fmt(l.priceBefore || 0)}</td><td>${fmt(l.priceAfter || 0)}</td></tr>`).join("")}</table>
      <div class="stat mt"><b>${fmt(r.totalAfter)} ج</b><span>الإجمالي بعد الخصم (قبل الخصم ${fmt(r.totalBefore)} ج)</span></div>
      <button class="btn green mt" onclick="saveInvoice()">💾 حفظ الفاتورة في مسحوبات التاجر</button>`;
  } catch (e) { alert(e.message); }
}
async function saveInvoice() {
  try {
    const j = await api("POST", "/api/invoices", { merchantId: +$("#invMerchant").value, text: $("#invText").value });
    alert(`تم حفظ الفاتورة #${j.invoice.id} — ${fmt(j.invoice.totalAfter)} ج`);
    showTab("invoices");
  } catch (e) { alert(e.message); }
}
function shareInvoiceWA(v) {
  const text = `فاتورة جاد ثيرم #${v.id}\n${v.merchant_name}\n` + v.lines.map(l => `${l.qty} ${l.item.name} ${l.item.size} — ${l.priceAfter} ج`).join("\n") + `\nالإجمالي بعد الخصم: ${v.total_after} ج`;
  window.open(waLink(v.merchant_phone || "", text), "_blank");
}
function shareWA(v) { shareInvoiceWA(v); }

// ---------------- التجار ----------------
async function vMerchants() {
  const r = await api("GET", "/api/merchants");
  return `<div class="card"><h2>🏪 التجار</h2>
    <div class="row"><input id="mName" placeholder="اسم التاجر"><input id="mArea" placeholder="المنطقة"><input id="mAddr" placeholder="العنوان"><button class="btn" onclick="addMerchant()">+ إضافة تاجر</button></div>
    ${r.merchants.map(m => `<div class="coupon"><b>${esc(m.name)}</b> — ${esc(m.area)} — ${esc(m.address)}
    <br><span class="muted">مسحوبات: ${m.withdrawals} فاتورة — إجمالي ${fmt(m.totalWithdrawn)} ج</span>
    <button class="btn small" onclick="merchantDetail(${m.id})">عرض المسحوبات</button></div>`).join("")}
    <div id="mDetail"></div></div>`;
}
async function addMerchant() {
  try { await api("POST", "/api/merchants", { name: $("#mName").value, area: $("#mArea").value, address: $("#mAddr").value }); showTab("merchants"); }
  catch (e) { alert(e.message); }
}
async function merchantDetail(id) {
  const r = await api("GET", `/api/merchants/${id}`);
  $("#mDetail").innerHTML = `<h3>مسحوبات ${esc(r.merchant.name)}</h3>${r.invoices.map(v => `<div>فاتورة #${v.id} — ${fmt(v.total_after)} ج — ${esc(v.created_at.slice(0, 10))}</div>`).join("") || `<p class="muted">لا توجد مسحوبات</p>`}`;
}

// ---------------- المستخدمون (أدمن) ----------------
async function vUsers() {
  const r = await api("GET", "/api/users");
  return `<div class="card"><h2>👥 المستخدمون</h2>
    <div class="row"><input id="uUser" placeholder="اسم المستخدم"><input id="uName" placeholder="الاسم"><input id="uPass" placeholder="كلمة المرور">
    <select id="uRole"><option value="distributor">موزع</option><option value="merchant">تاجر</option><option value="technician">فني</option><option value="salesrep">مندوب</option><option value="admin">أدمن</option></select>
    <button class="btn" onclick="addUser()">+ إضافة مستخدم</button></div>
    <div id="userEditBox" class="mt"></div>
    <table class="mt"><tr><th>الاسم</th><th>المستخدم</th><th>الدور</th><th>العنوان</th><th>التليفون</th><th>النقاط</th><th></th></tr>
    ${r.users.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.username)}</td><td>${ROLE_AR[u.role] || u.role}</td><td>${esc(u.address || "—")}</td><td>${esc(u.phone || "—")}</td><td>${fmt(u.points)}</td><td><button class="btn small" onclick="editUserForm(${u.id}, ${JSON.stringify(u.name)}, ${JSON.stringify(u.company || "")}, ${JSON.stringify(u.address || "")}, ${JSON.stringify(u.phone || "")})">تعديل</button> <button class="btn small" onclick="resetUserPwForm(${u.id}, ${JSON.stringify(u.name)}, ${JSON.stringify(u.username)}, ${JSON.stringify(u.phone || "")})">🔑 تغيير الباسورد</button></td></tr>`).join("")}</table></div>`;
}
async function addUser() {
  try { await api("POST", "/api/users", { username: $("#uUser").value, name: $("#uName").value, password: $("#uPass").value, role: $("#uRole").value }); showTab("users"); }
  catch (e) { alert(e.message); }
}
function editUserForm(id, name, company, address, phone) {
  $("#userEditBox").innerHTML = `<div class="card" style="background:#F0F6FF"><h3>تعديل بيانات المستخدم</h3>
    <div class="row"><input id="euName" value="${esc(name)}" placeholder="الاسم"><input id="euCompany" value="${esc(company)}" placeholder="الشركة / المحل"></div>
    <div class="row mt"><input id="euAddress" value="${esc(address)}" placeholder="العنوان"><input id="euPhone" value="${esc(phone)}" placeholder="رقم التليفون"></div>
    <div class="row mt"><button class="btn green" onclick="saveUserEdit(${id})">💾 حفظ التعديلات</button></div></div>`;
  window.scrollTo(0, 0);
}
async function saveUserEdit(id) {
  try {
    await api("PUT", `/api/users/${id}`, { name: $("#euName").value, company: $("#euCompany").value, address: $("#euAddress").value, phone: $("#euPhone").value });
    alert("تم حفظ التعديلات ✅"); showTab("users");
  } catch (e) { alert(e.message); }
}
// تغيير باسورد أي مستخدم — أدمن فقط، مربوط برقم تليفونه (Rony 2026-12-05)
function resetUserPwForm(id, name, username, phone) {
  $("#userEditBox").innerHTML = `<div class="card" style="background:#FFF4E0"><h3>🔑 تغيير باسورد ${esc(name)} (${esc(username)})</h3>
    <p class="muted">لازم رقم التليفون يطابق الرقم المسجل للمستخدم — لو مش مسجل رقم، الرقم اللي هتكتبه هيتسجل له.</p>
    <div class="row"><input id="rpPass" type="password" placeholder="كلمة المرور الجديدة (6 أحرف على الأقل)"><input id="rpPhone" value="${esc(phone)}" placeholder="رقم تليفون المستخدم"></div>
    <div class="row mt"><button class="btn green" onclick="saveUserPwReset(${id}, ${JSON.stringify(username)}, ${JSON.stringify(name)})">💾 تغيير الباسورد</button></div>
    <div id="rpMsg" class="mt"></div></div>`;
  window.scrollTo(0, 0);
}
async function saveUserPwReset(id, username, name) {
  const pw = $("#rpPass").value, phone = $("#rpPhone").value;
  try {
    await api("POST", `/api/users/${id}/password`, { password: pw, phone });
    const text = `باسوردك الجديد في برنامج جاد ثيرم 🔑\nاسم المستخدم: ${username}\nكلمة المرور الجديدة: ${pw}`;
    $("#rpMsg").innerHTML = `<div class="flag" style="background:#dff3e6">تم تغيير كلمة المرور ✅</div><div class="row mt"><a class="btn green" href="${waLink(phone, text)}" target="_blank">📲 ابعت الباسورد واتساب لـ${esc(name)}</a></div>`;
  } catch (e) { alert(e.message); }
}

// ---------------- حسابي ----------------
async function vAccount() {
  return `<div class="card"><h2>👤 حسابي</h2>
    <p>الاسم: <b>${esc(ME.name)}</b> — الدور: ${ROLE_AR[ME.role]} — اسم المستخدم: <code>${esc(ME.username)}</code></p>
    <p>العنوان: ${esc(ME.address || "—")} — التليفون: ${esc(ME.phone || "—")}</p>
    <h3>تغيير كلمة المرور</h3>
    <input id="pwCur" type="password" placeholder="كلمة المرور الحالية" class="mb">
    <input id="pwNew" type="password" placeholder="كلمة المرور الجديدة (6 أحرف على الأقل)" class="mb">
    <button class="btn" onclick="changePw()">تغيير كلمة المرور</button>
    <h3 class="mt">تعديل بيانات التواصل (العنوان والتليفون)</h3>
    <input id="myAddr" value="${esc(ME.address || "")}" placeholder="العنوان">
    <input id="myPhone" value="${esc(ME.phone || "")}" placeholder="رقم التليفون" class="mt">
    <button class="btn mt" onclick="saveContact()">حفظ العنوان والتليفون</button>
    <div id="accMsg" class="mt"></div></div>`;
}
async function changePw() {
  try { await api("POST", "/api/me/password", { current: $("#pwCur").value, next: $("#pwNew").value }); $("#accMsg").innerHTML = `<div class="flag" style="background:#dff3e6">تم تغيير كلمة المرور ✅</div>`; }
  catch (e) { alert(e.message); }
}
async function saveAddr() { saveContact(); }
async function saveContact() {
  try {
    const j = await api("POST", "/api/me/contact", { address: $("#myAddr").value, phone: $("#myPhone").value });
    ME.address = j.user.address; ME.phone = j.user.phone;
    alert("تم حفظ العنوان والتليفون ✅");
  } catch (e) { alert(e.message); }
}

// ---------------- التقارير (أدمن) ----------------
async function vReports() {
  const r = await api("GET", "/api/admin/reports");
  const d = r.report, t = d.totals;
  return `<div class="card"><h2>📊 تقارير الأدمن</h2>
    <p class="muted">تاريخ التقرير: ${esc(new Date(d.generatedAt).toLocaleString("ar-EG"))}</p>
    <div class="row">
      <button class="btn" onclick="exportReport('pdf')">📄 تصدير PDF</button>
      <button class="btn green" onclick="exportReport('xlsx')">📊 تصدير Excel</button>
      <button class="btn" onclick="shareReportWA()">📲 مشاركة واتساب</button>
    </div></div>
  <div class="card"><h3>الملخص العام</h3><div class="grid">
    <div class="stat"><b>${t.users}</b><span>مستخدمون</span></div>
    <div class="stat"><b>${t.coupons}</b><span>كوبونات (${t.couponsAvailable} متاح / ${t.couponsRedeemed} مستبدل)</span></div>
    <div class="stat"><b>${t.jobs}</b><span>حسابات سباك</span></div>
    <div class="stat"><b>${t.invoices}</b><span>فواتير — ${fmt(t.invoicesTotal)} ج</span></div>
    <div class="stat"><b>${fmt(t.pointsTotal)}</b><span>إجمالي النقاط</span></div></div></div>
  <div class="card"><h3>نشاط المندوب</h3><table><tr><th>المندوب</th><th>عروض سباك</th><th>أجرة السباك</th><th>فواتير</th><th>مسحوبات</th><th>طلبات كوبونات</th></tr>
    ${d.reps.map(x => `<tr><td>${esc(x.name)}</td><td>${x.jobs}</td><td>${fmt(x.labor)} ج</td><td>${x.invoices}</td><td>${fmt(x.invoicesTotal)} ج</td><td>${x.couponRequests}</td></tr>`).join("")}</table></div>
  <div class="card"><h3>ملخص التجار</h3><table><tr><th>التاجر</th><th>المنطقة</th><th>التليفون</th><th>فواتير</th><th>إجمالي المسحوبات</th></tr>
    ${d.merchants.map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.area || "—")}</td><td>${esc(m.phone || "—")}</td><td>${m.invoices}</td><td>${fmt(m.total)} ج</td></tr>`).join("")}</table></div>
  <div class="card"><h3>الأصناف الأكثر طلبًا</h3><table><tr><th>الصنف</th><th>المقاس</th><th>القسم</th><th>الكمية</th></tr>
    ${d.topItems.map(i => `<tr><td>${esc(i.name)}</td><td>${esc(i.size || "—")}</td><td>${esc(i.section)}</td><td>${i.qty}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">لا توجد بيانات كافية بعد</td></tr>`}</table></div>
  <div class="card"><h3>الأصناف الراكدة (بدون طلب)</h3><table><tr><th>الصنف</th><th>المقاس</th><th>القسم</th><th>السعر</th></tr>
    ${d.stagnant.slice(0, 50).map(i => `<tr><td>${esc(i.name)}</td><td>${esc(i.size || "—")}</td><td>${esc(i.section)}</td><td>${fmt(i.price)} ج</td></tr>`).join("")}</table>
    <p class="muted">إجمالي الراكدة: ${d.stagnant.length} صنف</p></div>`;
}
async function exportReport(kind) {
  try {
    const r = await fetch(`/api/admin/reports.${kind}`, { headers: { Authorization: "Bearer " + TOKEN } });
    if (!r.ok) throw new Error("تعذر التصدير");
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `jad-therm-report-${new Date().toISOString().slice(0, 10)}.${kind}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) { alert(e.message); }
}
async function shareReportWA() {
  try {
    const r = await api("GET", "/api/admin/reports");
    const d = r.report, t = d.totals;
    const text = `تقرير جاد ثيرم 📊\nالمستخدمون: ${t.users} — الكوبونات: ${t.coupons} (${t.couponsAvailable} متاح / ${t.couponsRedeemed} مستبدل)\nحسابات سباك: ${t.jobs} — فواتير: ${t.invoices} بإجمالي ${t.invoicesTotal} ج\nالأكثر طلبًا: ${d.topItems.slice(0, 3).map(i => `${i.name} ${i.size} (${i.qty})`).join("، ") || "لا توجد بيانات"}\nالأصناف الراكدة: ${d.stagnant.length} صنف`;
    window.open(waLink("", text), "_blank");
  } catch (e) { alert(e.message); }
}

// ---------------- الضمان ----------------
async function vWarranty() {
  const w = await api("GET", "/api/warranty");
  return `<div class="card"><h2>🛡️ ضمان جاد ثيرم — ${esc(w.warranty)}</h2>
    <p>${esc(w.warrantyText)}</p>
    <p><span class="badge green">ضمان 50 سنة</span> <span class="badge blue">ISO 9001:2015</span></p>
    <p class="muted">📞 ${esc(w.company.phone)} — 📍 ${esc(w.company.address)} — 🌐 ${esc(w.company.website)}</p></div>
  <div class="card"><h3>الشهادات</h3>
    ${w.certificates.map(x => `<div class="flag"><b>${esc(x.title)}</b> — ${esc(x.issuer)} ${x.no ? `(${esc(x.no)})` : ""}<br>${esc(x.details)}</div>`).join("")}</div>
  <div class="card"><h3>📁 مكتبة شهادات الضمان</h3>
    ${ME.role === "admin" ? `<div class="row"><input id="wfTitle" placeholder="عنوان الشهادة (مثال: شهادة ضمان شقة العميل أحمد)">
      <label class="btn small" style="cursor:pointer">📎 رفع ملف شهادة
        <input type="file" accept=".pdf,image/*" style="display:none" onchange="uploadWarrantyFile(this)"></label>
      <label class="btn small" style="cursor:pointer">📷 صوّر الشهادة
        <input type="file" accept="image/*" capture="environment" style="display:none" onchange="photoWarrantyFile(this)"></label></div>` : ""}
    <div id="wfList" class="mt">${w.files.map(f => `<div class="coupon"><b>${esc(f.title)}</b> — <span class="muted">${esc(f.created_at.slice(0, 16))}</span><br>
      <a class="btn small" href="${f.url}?token=${TOKEN}" target="_blank">👁️ عرض الملف</a>
      <a class="btn small" href="${f.url}?token=${TOKEN}" download>⬇️ تحميل</a>
      ${ME.role === "admin" ? `<button class="btn small danger" onclick="deleteWarrantyFile(${f.id})">حذف</button>` : ""}
    </div>`).join("") || `<p class="muted">لا توجد شهادات محفوظة بعد</p>`}</div></div>`;
}
async function uploadWarrantyFile(inputEl) {
  const f = inputEl.files && inputEl.files[0];
  const title = $("#wfTitle").value.trim();
  if (!f) return;
  if (!title) { alert("اكتب عنوان الشهادة أولًا"); return; }
  if (f.size > 8 * 1024 * 1024) { alert("الملف كبير — أقصى 8 ميجا"); return; }
  try {
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f);
    });
    await api("POST", "/api/warranty-files", { title, filename: f.name, mime: f.type || "", data: String(dataUrl).split(",")[1] || "" });
    alert("تم حفظ شهادة الضمان ✅"); showTab("warranty");
  } catch (e) { alert(e.message); }
  inputEl.value = "";
}
async function photoWarrantyFile(inputEl) {
  const f = inputEl.files && inputEl.files[0];
  if (!f) return;
  if (f.size > 8 * 1024 * 1024) { alert("الملف كبير — أقصى 8 ميجا"); return; }
  const title = ($("#wfTitle").value || "").trim()
    || ("شهادة ضمان — " + new Date().toLocaleString("ar-EG"));
  try {
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f);
    });
    await api("POST", "/api/warranty-files", { title, filename: f.name, mime: f.type || "image/jpeg", data: String(dataUrl).split(",")[1] || "" });
    alert("تم حفظ صورة الشهادة ✅"); showTab("warranty");
  } catch (e) { alert(e.message); }
  inputEl.value = "";
}
async function deleteWarrantyFile(id) {
  if (!confirm("حذف شهادة الضمان هذه؟")) return;
  try { await api("DELETE", `/api/warranty-files/${id}`); showTab("warranty"); }
  catch (e) { alert(e.message); }
}

// ---------------- معاينة الشقة ----------------
async function vInspections() {
  const [ins, wf, techs] = await Promise.all([
    api("GET", "/api/inspections"),
    api("GET", "/api/warranty-files").catch(() => ({ files: [] })),
    ME.role === "salesrep" || ME.role === "admin" ? api("GET", "/api/users").catch(() => ({ users: [] })) : { users: [] },
  ]);
  const techList = (techs.users || []).filter(u => u.role === "technician");
  return `<div class="card"><h2>🏠 معاينة الشقة</h2>
    <p class="muted">سجل معاينة لكل شقة: صور بالكاميرا + العنوان والموقع + الملاحظات + ربطها بشهادة الضمان الخاصة بالشقة.</p>
    <div class="row"><input id="inApt" placeholder="اسم الشقة / العميل *"><input id="inAddr" placeholder="العنوان *"></div>
    <div class="row mt"><input id="inLoc" placeholder="الموقع (مثال: المحلة — الشعبية، بجوار...)"><button class="btn small" onclick="getLocation()">📍 تحديد موقعي (GPS)</button></div>
    <div class="row mt"><input id="inNotes" placeholder="ملاحظات المعاينة...">
      ${techList.length ? `<select id="inTech"><option value="">الفني (اختياري)</option>${techList.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select>` : ""}
      <select id="inWf"><option value="">شهادة الضمان (اختياري)</option>${(wf.files || []).map(f => `<option value="${f.id}">${esc(f.title)}</option>`).join("")}</select></div>
    <div class="row mt"><button class="btn green" onclick="saveInspection()">💾 حفظ المعاينة</button></div>
    <div id="inMsg" class="mt"></div></div>
  <div class="card"><h3>المعاينات السابقة</h3>
    ${ins.inspections.map(x => `<div class="coupon"><b>${esc(x.apartment)}</b> — ${esc(x.address)} <span class="muted">${esc(x.created_at.slice(0, 16))} — بواسطة ${esc(x.createdByName)}</span>
    <br>${x.location ? `📍 ${esc(x.location)}<br>` : ""}${x.warranty ? `🛡️ شهادة الضمان: <b>${esc(x.warranty.title)}</b><br>` : ""}
    <span class="muted">الصور: ${x.photos} صورة — قطع مسجلة: ${x.itemsCount || 0}</span>
    <div class="row mt"><button class="btn small" onclick="showInspection(${x.id})">عرض التفاصيل والصور</button>${photoInputHTML("inspection", x.id)}</div>
    <div class="photos mt" data-entity="inspection:${x.id}"></div>
    <div class="row mt"><label class="btn small" style="cursor:pointer">📷 صوّر قطعة وسجّلها في المعاينة
      <input type="file" accept="image/*" capture="environment" style="display:none" onchange="photoPartInspection(this, ${x.id})">
    </label></div>
    <div id="inspPick-${x.id}" class="mt"></div>
    <div id="insp-${x.id}" class="mt"></div></div>`).join("") || `<p class="muted">لا توجد معاينات بعد</p>`}</div>`;
}
function getLocation() {
  if (!navigator.geolocation) { alert("المتصفح لا يدعم تحديد الموقع"); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => { $("#inLoc").value = `GPS: ${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`; window._gps = { lat: p.coords.latitude, lng: p.coords.longitude }; },
    () => alert("تعذر تحديد الموقع — اكتب الموقع يدويًا"),
    { timeout: 10000 });
}
async function saveInspection() {
  const apt = $("#inApt").value.trim(), addr = $("#inAddr").value.trim();
  if (!apt || !addr) { alert("اسم الشقة والعنوان مطلوبان"); return; }
  try {
    const j = await api("POST", "/api/inspections", {
      apartment: apt, address: addr, location: $("#inLoc").value.trim(),
      lat: window._gps ? window._gps.lat : undefined, lng: window._gps ? window._gps.lng : undefined,
      notes: $("#inNotes").value.trim(),
      technicianId: $("#inTech") ? +$("#inTech").value || undefined : undefined,
      warrantyFileId: $("#inWf") ? +$("#inWf").value || undefined : undefined,
    });
    window._gps = null;
    $("#inMsg").innerHTML = `<div class="flag" style="background:#dff3e6">تم حفظ المعاينة #${j.id} ✅ — صوّر الشقة بالكاميرا من زر "تصوير / إرفاق صورة" أسفل المعاينة</div>`;
    showTab("inspect");
  } catch (e) { alert(e.message); }
}
async function showInspection(id) {
  try {
    const r = await api("GET", `/api/inspections/${id}`);
    const x = r.inspection;
    $("#insp-" + id).innerHTML = `<div class="card" style="background:#F0F6FF">
      <b>${esc(x.apartment)}</b> — ${esc(x.address)}<br>
      ${x.location ? `📍 الموقع: ${esc(x.location)}<br>` : ""}
      ${x.notes ? `📝 ملاحظات: ${esc(x.notes)}<br>` : ""}
      <span class="muted">التاريخ: ${esc(x.created_at.slice(0, 16))} — بواسطة: ${esc(x.createdByName)}${x.technicianName ? ` — الفني: ${esc(x.technicianName)}` : ""}</span><br>
      ${x.warranty ? `🛡️ شهادة الضمان المرتبطة: <b>${esc(x.warranty.title)}</b> <a class="btn small" href="${x.warranty.url}?token=${TOKEN}" target="_blank">عرض الشهادة</a><br>` : `<span class="muted">بدون شهادة ضمان مرتبطة</span><br>`}
      <div class="mt">${x.photos.map(p => `<a href="${p.url}?token=${TOKEN}" target="_blank"><img src="${p.url}?token=${TOKEN}" style="width:120px;height:120px;object-fit:cover;border-radius:8px;margin:2px"></a>`).join("") || `<span class="muted">لا توجد صور</span>`}</div>
      <h3 class="mt">🔧 قطع مسجلة في المعاينة</h3>
      ${(x.items || []).map(it => `<div class="row" style="border-bottom:1px solid var(--line);padding:6px 0">
        ${it.url ? `<img src="${it.url}?token=${TOKEN}" style="width:60px;height:60px;object-fit:cover;border-radius:8px">` : ""}
        <div><b>${esc(it.name)}</b> ${esc(it.size)} — الكمية: ${it.qty}${it.note ? `<br><span class="muted">${esc(it.note)}</span>` : ""}</div></div>`).join("") || `<p class="muted">لا توجد قطع مسجلة بعد — صوّر قطعة من زر "صوّر قطعة وسجّلها" فوق</p>`}
      ${(x.items && x.items.length) ? `<div class="row mt"><button class="btn green" onclick="inspToCalc(${x.id})">🧮 أضف قطع المعاينة لحساب أجرة السباك</button></div>` : ""}
    </div>`;
  } catch (e) { alert(e.message); }
}

// ---------------- تصوير قطعة وتسجيلها في المعاينة ----------------
let _inspPhoto = {}; // inspectionId -> {dataUrl, name, mime}
async function photoPartInspection(inputEl, inspId) {
  const f = inputEl.files && inputEl.files[0];
  inputEl.value = "";
  if (!f) return;
  if (f.size > 8 * 1024 * 1024) { alert("الصورة كبيرة — أقصى 8 ميجا"); return; }
  _inspPhoto[inspId] = { dataUrl: await readFileAsDataURL(f), name: f.name || "part.jpg", mime: f.type || "image/jpeg" };
  const box = $("#inspPick-" + inspId);
  box.innerHTML = `<div class="card" style="background:#F0F6FF">
    <img src="${_inspPhoto[inspId].dataUrl}" style="width:140px;height:140px;object-fit:cover;border-radius:8px;border:2px solid var(--line)">
    <p class="muted">الصورة دي للقطعة — اختارها من اللستة، واكتب الكمية وأي بيانات إضافية:</p>
    <div class="searchbox"><input id="inspQ-${inspId}" placeholder="ابحث عن القطعة: كوع، ماسورة..."><button class="btn" onclick="inspPartSearch(${inspId})">بحث</button></div>
    <div class="row mt"><input id="inspNote-${inspId}" placeholder="ملاحظة / بيانات إضافية (اختياري)"></div>
    <div id="inspResults-${inspId}" class="mt"></div></div>`;
  inspPartSearch(inspId);
}
async function inspPartSearch(inspId) {
  const q = ($("#inspQ-" + inspId) ? $("#inspQ-" + inspId).value : "").trim();
  const r = await api("GET", `/api/catalog?q=${encodeURIComponent(q)}`);
  $("#inspResults-" + inspId).innerHTML = r.items.slice(0, 15).map(i => `
    <div class="row" style="border-bottom:1px solid var(--line);padding:8px 0">
      <div><b>${esc(i.name)}</b> ${esc(i.size)} ${i.insulated ? '<span class="badge amber">معزول</span>' : ""}<br>
      <span class="muted">${SECTION_AR[i.section]} — ${fmt(i.price)} ج${i.unit === "meter" ? "/متر" : ""}</span></div>
      <input type="number" id="iq${inspId}-${i.id}" value="1" min="0.5" step="0.5" style="max-width:90px" placeholder="${i.unit === "meter" ? "متر" : "قطعة"}">
      <button class="btn small green" onclick="inspPartPick(${inspId}, ${i.id})">✅ تسجيل القطعة</button>
    </div>`).join("") || `<p class="muted">لا نتائج — جرّب كلمة تانية</p>`;
}
async function inspPartPick(inspId, catalogId) {
  const qty = +($("#iq" + inspId + "-" + catalogId).value || 1);
  const note = $("#inspNote-" + inspId) ? $("#inspNote-" + inspId).value.trim() : "";
  const ph = _inspPhoto[inspId] || null;
  try {
    await api("POST", `/api/inspections/${inspId}/items`, { catalogId, qty, photo: ph ? ph.dataUrl : undefined, filename: ph ? ph.name : undefined, mime: ph ? ph.mime : undefined, note });
    delete _inspPhoto[inspId];
    $("#inspPick-" + inspId).innerHTML = `<div class="flag" style="background:#dff3e6">تم تسجيل القطعة في المعاينة ✅ — تقدر تصوّر قطعة تانية، أو تشوف القطع المسجلة من "عرض التفاصيل والصور"</div>`;
    showInspection(inspId);
    refreshPhotoBoxes();
  } catch (e) { alert(e.message); }
}
async function inspToCalc(inspId) {
  try {
    const r = await api("GET", `/api/inspections/${inspId}`);
    const items = r.inspection.items || [];
    if (!items.length) { alert("لا توجد قطع مسجلة في المعاينة"); return; }
    calcLines = items.map(it => ({ catalogId: it.catalog_id, qty: it.qty }));
    await showTab("calc");
    await refreshCalc();
    alert(`تمت إضافة ${items.length} قطعة من المعاينة لحساب السباك ✅ — راجع البنود واحفظ الحساب`);
  } catch (e) { alert(e.message); }
}

// ---------------- صفحة الاستبدال من مسح QR ----------------
async function showCouponLanding(code) {
  const m = $("#main");
  m.innerHTML = `<div class="card center muted">جاري تحميل الكوبون...</div>`;
  try {
    const r = await api("GET", `/api/coupons/by-code/${encodeURIComponent(code)}`);
    const c = r.coupon, b = r.bonus || {};
    m.innerHTML = `<div class="card"><h2>🎟️ استبدال كوبون ${esc(c.code)}</h2>
      <p>القيمة: <b>${fmt(c.value)} ج</b> — المتبقي: <b>${fmt(r.remaining)} ج</b> — الحالة: ${COUPON_STATUS_AR[c.status] || c.status}</p>
      <p class="muted">زيادة التأخير الحالية: +${b.valuePct || 0}% قيمة / +${b.pointsPct || 0}% نقاط (بعد ${b.days || 0} يوم من الإصدار)</p>
      ${((c.status === "available" || c.status === "partial") && c.owner_id === ME.id) ? `
      <div class="row"><input type="number" id="landAmt" value="${r.remaining}" min="1" max="${r.remaining}" step="1" style="max-width:150px" placeholder="مبلغ الصرف">
      <button class="btn green" onclick="redeemCoupon(${c.id})">💰 صرف (كلي أو جزئي)</button></div>` : `<p class="muted">${c.status === "redeemed" ? "الكوبون مستبدل بالكامل" : c.status === "disabled" ? "الكوبون مغلق حاليًا — لا يمكن صرفه حتى يفتحه الأدمن" : "هذا الكوبون ليس ملكك"}</p>`}
      <div class="row mt"><button class="btn ghost" onclick="showTab('coupons')">عرض كل الكوبونات</button></div>
    </div>`;
  } catch (e) {
    m.innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div></div>`;
  }
}

// ---------------- بحث صوتي ----------------
// الترتيب: (1) البلجن الأصلي للتعرف الصوتي داخل تطبيق الأندرويد (WebView لا يدعم Web Speech API)،
// (2) Web Speech API في المتصفح (كروم)، (3) رسالة واضحة لو مفيش أي وسيلة متاحة.
let recog = null;
let nativeSR = null, nativeListeners = [];
function toggleMic() { $("#micModal").classList.remove("hidden"); }
async function closeMic() {
  $("#micModal").classList.add("hidden");
  if (recog) { try { recog.stop(); } catch {} recog = null; }
  if (nativeSR) { try { await nativeSR.stop(); } catch {} nativeSR = null; }
  try { for (const h of nativeListeners) h.remove(); } catch {}
  nativeListeners = [];
  $("#micBtn").classList.remove("rec");
}
function getNativeSpeech() {
  try {
    const Cap = window.Capacitor;
    if (Cap && Cap.isNativePlatform && Cap.isNativePlatform())
      return Cap.registerPlugin("SpeechRecognition");
  } catch {}
  return null;
}
async function startListeningNative(st) {
  const plugin = getNativeSpeech();
  if (!plugin) return false;
  try {
    const avail = await plugin.available();
    if (!avail || !avail.available) {
      st.textContent = "التعرف الصوتي غير متاح على هذا الجهاز — اكتب سؤالك في الخانة.";
      return true;
    }
    let perm = await plugin.checkPermissions();
    if (perm.speechRecognition !== "granted") perm = await plugin.requestPermissions();
    if (perm.speechRecognition !== "granted") {
      st.innerHTML = "إذن الميكروفون مرفوض — فعّله من إعدادات الموبايل ← التطبيقات ← جاد ثيرم ← الأذونات ← الميكروفون، وبعدها جرّب تاني.";
      return true;
    }
    nativeSR = plugin;
    $("#micBtn").classList.add("rec");
    st.innerHTML = `<span class="mic-live">🎙️ بتسمع... تكلم دلوقتي، واسكت لما تخلص</span>`;
    const r = await plugin.start({ language: "ar-EG", maxResults: 1, partialResults: false, popup: false });
    if (r && r.matches && r.matches[0]) { $("#voiceText").value = r.matches[0]; runVoiceSearch(); }
    else st.textContent = "ما سمعتش حاجة — جرّب تاني بصوت أوضح.";
  } catch (e) {
    const msg = String((e && e.message) || e || "");
    if (/not implemented|unimplemented|no such|not found|NOT_IMPLEMENTED/i.test(msg)) return false; // البلجن مش مثبّت في النسخة دي — جرّب Web Speech
    st.textContent = "تعذر الاستماع: " + msg + " — لو المشكلة مستمرة، اسمح للميكروفون من إعدادات الموبايل ← التطبيقات ← جاد ثيرم ← الأذونات.";
  } finally {
    $("#micBtn").classList.remove("rec");
    try { for (const h of nativeListeners) h.remove(); } catch {}
    nativeListeners = [];
  }
  return true;
}
function startListeningWeb(st) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    st.innerHTML = "البحث الصوتي مش شغال هنا — WebView داخل تطبيق الأندرويد لا يدعم التعرف الصوتي من المتصفح، ونسخة التطبيق دي لسه من غير البلجن الأصلي. جرّب من متصفح كروم على الموبايل (أو ثبّت التطبيق من الرابط)، أو اكتب سؤالك في الخانة.";
    return;
  }
  recog = new SR(); recog.lang = "ar-EG"; recog.interimResults = false; recog.maxAlternatives = 1;
  $("#micBtn").classList.add("rec");
  st.innerHTML = `<span class="mic-live">🎙️ بتسمع... تكلم دلوقتي</span>`;
  recog.onresult = (e) => { $("#voiceText").value = e.results[0][0].transcript; runVoiceSearch(); };
  recog.onerror = (e) => {
    st.textContent = e.error === "not-allowed"
      ? "المتصفح رفض الميكروفون — اسمح له من إعدادات المتصفح (أيقونة القفل جنب الرابط ← الميكروفون)."
      : "تعذر الاستماع: " + e.error;
    $("#micBtn").classList.remove("rec");
  };
  recog.onend = () => $("#micBtn").classList.remove("rec");
  try { recog.start(); } catch (e) { st.textContent = "تعذر تشغيل الميكروفون: " + e.message; $("#micBtn").classList.remove("rec"); }
}
async function startListening() {
  const st = $("#micStatus");
  st.textContent = "";
  if (await startListeningNative(st)) return;
  startListeningWeb(st);
}
async function runVoiceSearch() {
  const q = $("#voiceText").value.trim();
  if (!q) return;
  try {
    const r = await api("POST", "/api/search", { q });
    $("#voiceResults").innerHTML = r.cards.map(c => `<div class="card" style="margin-bottom:8px"><b>${c.icon || ""} ${esc(c.title)}</b><pre class="lines">${esc(c.value)}</pre>${c.sub ? `<div class="muted">${esc(c.sub)}</div>` : ""}</div>`).join("");
  } catch (e) { $("#voiceResults").innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}

// ---------------- سباكك — إدارة من داخل جاد (أدمن بس) ----------------
// واجهة العميل/السباك العامة في /sabbak.html باسم «سباكك» فقط — بلا أي ذكر لجاد.
// هنا، داخل تطبيق جاد، روني بيدير سباكك: الظهور للعملاء، النواة، الموافقات، التصعيد، مهام المكتب.
async function vSabbakAdmin() {
  const [ov, apps, photos, sup, tasks, plumbers] = await Promise.all([
    api("GET", "/api/sabbak/admin/overview"),
    api("GET", "/api/sabbak/admin/applications"),
    api("GET", "/api/sabbak/admin/work-photos"),
    api("GET", "/api/sabbak/admin/support"),
    api("GET", "/api/sabbak/admin/office-tasks"),
    api("GET", "/api/sabbak/admin/plumbers"),
  ]);
  const c = ov.counts;
  const stat = (n, l) => `<div class="card center" style="margin:0"><b style="font-size:20px">${n}</b><div class="muted">${l}</div></div>`;
  return `
  <div class="card">
    <h2>🔧 سباكك — إدارة</h2>
    <div class="muted">الواجهة العامة للعملاء والسباكين باسم «سباكك» بس — من غير أي ذكر لجاد. هنا انت بتديرها من جاد.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      <a class="btn" href="/sabbak.html" target="_blank">افتح واجهة سباكك (عميل)</a>
      <a class="btn" href="/sabbak.html" target="_blank" onclick="sessionStorage.setItem('sbk_open_admin','1')">افتح إدارة سباكك المخفية</a>
    </div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-bottom:12px">
    ${stat(c.plumbers, "سباك في القايمة")}${stat(c.visible_plumbers, "ظاهر للعملاء")}${stat(c.hidden_plumbers, "مخفي — احتياطي")}${stat(c.jad_core, "نواة (من 10)")}${stat(c.approved_plumbers, "معتمد")}${stat(c.portfolio_photos, "صور شغل")}${stat(c.open_requests, "طلبات مفتوحة")}${stat(c.bookings, "حجوزات")}${stat(c.pending_applications, "طلبات انضمام")}${stat(c.pending_photos, "صور مستنية")}${stat(c.open_support, "أسئلة مفتوحة")}${stat(c.open_leak_requests, "طلبات كشف تسريب")}
  </div>
  <div class="card"><b>صيد اليوم:</b> طلبيات جاية <b>${ov.hunt.incoming_orders}</b> — بصراحة لسه صفر. نشاط اتجهّز <b>${ov.hunt.prepared_activity}</b> — قوائم ومسودات، مش طلبيات. الأهداف: ${esc(ov.hunt.note)}</div>
  <div class="card">
    <h3>السباكين — مين ظاهر للعملاء</h3>
    <div class="muted" style="margin-bottom:8px">ظاهر للعملاء: <b>${c.visible_plumbers} من ${c.plumbers}</b> — النواة: <b>${c.jad_core} من 10</b>. الـ${c.hidden_plumbers} المخفيين احتياطي — العملاء والسباكين مش بيشوفوهم خالص. علامة «★ نواة» لعينك انت بس ومبتظهرش برّه الإدارة.</div>
    ${plumbers.plumbers.map(p => `<div class="lines" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid #eef2f7">
      <b>${esc(p.name)}</b>
      ${p.jad_core ? '<span class="badge ok">★ نواة</span>' : ""}
      ${p.badge === "approved" ? '<span class="badge ok">✓ سباك معتمد</span>' : '<span class="badge wait">بانتظار الاعتماد</span>'}
      <span class="muted" style="direction:ltr">${esc(p.phone || "—")}</span>
      <span class="muted">صور: ${p.photos_count}</span>
      <button class="btn small ${p.visible ? "" : "ghost"}" onclick="sbkSetFlag(${p.id},'visible',${p.visible ? 0 : 1})">${p.visible ? "ظاهر ✓ — اخفيه" : "مخفي — اظهره"}</button>
      <button class="btn small ${p.jad_core ? "" : "ghost"}" onclick="sbkSetFlag(${p.id},'jad_core',${p.jad_core ? 0 : 1})">${p.jad_core ? "★ نواة — شيل" : "تعيين نواة"}</button>
    </div>`).join("")}
  </div>
  <div class="card">
    <h3>طلبات انضمام سباكين (${apps.applications.filter(a => a.status === "pending").length} مستنية)</h3>
    ${apps.applications.length ? apps.applications.map(a => `<div class="lines" style="padding:6px 0;border-bottom:1px solid #eef2f7">
      <b>${esc(a.name)}</b> — <span style="direction:ltr">${esc(a.phone)}</span> — ${esc(a.area)} — ${esc(a.specialties || "")} — ${a.status === "pending" ? "مستنية" : a.status === "approved" ? "اتقبل" : "اترفض"}
      ${a.status === "pending" ? `<div style="margin-top:6px;display:flex;gap:8px"><button class="btn small" onclick="sbkSetApp(${a.id},'approved')">قبول</button><button class="btn small danger" onclick="sbkSetApp(${a.id},'rejected')">رفض</button></div>` : ""}
    </div>`).join("") : `<div class="muted">مفيش طلبات انضمام.</div>`}
  </div>
  <div class="card">
    <h3>صور شغل مستنية الموافقة</h3>
    ${photos.photos.length ? photos.photos.map(w => `<div class="lines" style="padding:6px 0;border-bottom:1px solid #eef2f7">
      <b>${esc(w.plumber_name)}</b> — ${esc(w.job_title)} — ${w.status === "pending" ? "مستنية" : w.status === "approved" ? "اتقبلت" : "اترفضت"}
      <img data-wp="${w.id}" class="hidden" style="width:100%;border-radius:12px;margin-top:8px" alt="">
      ${w.status === "pending" ? `<div style="margin-top:6px;display:flex;gap:8px"><button class="btn small" onclick="sbkSetWp(${w.id},'approved')">قبول ونشر</button><button class="btn small danger" onclick="sbkSetWp(${w.id},'rejected')">رفض</button></div>` : ""}
    </div>`).join("") : `<div class="muted">مفيش صور مستنية.</div>`}
  </div>
  <div class="card">
    <h3>صندوق التصعيد — أسئلة وطلبات كشف تسريب</h3>
    ${sup.threads.length ? sup.threads.map(t => `<div class="lines" style="padding:6px 0;border-bottom:1px solid #eef2f7">
      <b>${t.kind === "leak_detection" ? "💧 طلب كشف تسريب" : "سؤال عميل"}</b> — ${esc(t.question)}
      <div class="muted">${new Date(t.created_at + "Z").toLocaleString("ar-EG")} — ${t.status === "open" ? "مفتوح" : "اترد عليه"}</div>
      ${t.answer ? `<div><b>ردك:</b> ${esc(t.answer)}</div>` : ""}
      <div style="margin-top:6px;display:flex;gap:8px"><input id="sbkRp${t.id}" style="flex:1" placeholder="اكتب ردك هنا..." value="${esc(t.answer || "")}"><button class="btn small" onclick="sbkReplySup(${t.id})">ابعت الرد</button></div>
    </div>`).join("") : `<div class="muted">الصندوق فاضي.</div>`}
  </div>
  <div class="card">
    <h3>مهام المكتب</h3>
    ${Object.entries(tasks.roles).map(([k, label]) => `<div style="margin-bottom:10px"><b>${esc(label)}</b>
      ${tasks.tasks.filter(t => t.role === k).map(t => `<div class="lines" style="margin-top:4px;${t.status === "done" ? "text-decoration:line-through;color:#5b6b7f" : ""}">
        ${esc(t.title)}
        <button class="btn small ghost" onclick="sbkSetTask(${t.id},'${t.status === "done" ? "open" : "done"}')">${t.status === "done" ? "إعادة فتح" : "تم"}</button>
        <button class="btn small danger" onclick="sbkDelTask(${t.id})">حذف</button>
      </div>`).join("") || `<div class="muted">مفيش مهام.</div>`}
    </div>`).join("")}
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <select id="sbkTkRole">${Object.entries(tasks.roles).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
      <input id="sbkTkTitle" style="flex:1" placeholder="عنوان المهمة">
      <button class="btn" onclick="sbkAddTask()">وزّع المهمة</button>
    </div>
  </div>`;
}
async function sbkSetFlag(id, field, value) {
  try { await api("POST", `/api/sabbak/admin/plumbers/${id}/flags`, { [field]: value }); alert("تم ✅"); showTab("sabbak"); }
  catch (e) { alert(e.message); }
}
async function sbkSetApp(id, st) {
  try { await api("POST", `/api/sabbak/admin/applications/${id}/status`, { status: st }); showTab("sabbak"); } catch (e) { alert(e.message); }
}
async function sbkSetWp(id, st) {
  try { await api("POST", `/api/sabbak/admin/work-photos/${id}/status`, { status: st }); showTab("sabbak"); } catch (e) { alert(e.message); }
}
async function sbkReplySup(id) {
  const a = $("#sbkRp" + id).value.trim();
  if (!a) return alert("اكتب الرد");
  try { await api("POST", `/api/sabbak/admin/support/${id}/reply`, { answer: a }); showTab("sabbak"); } catch (e) { alert(e.message); }
}
async function sbkAddTask() {
  const title = $("#sbkTkTitle").value.trim();
  if (!title) return alert("اكتب عنوان المهمة");
  try { await api("POST", "/api/sabbak/admin/office-tasks", { role: $("#sbkTkRole").value, title }); showTab("sabbak"); } catch (e) { alert(e.message); }
}
async function sbkSetTask(id, st) {
  try { await api("POST", `/api/sabbak/admin/office-tasks/${id}/status`, { status: st }); showTab("sabbak"); } catch (e) { alert(e.message); }
}
async function sbkDelTask(id) {
  try { await api("DELETE", `/api/sabbak/admin/office-tasks/${id}`); showTab("sabbak"); } catch (e) { alert(e.message); }
}

// boot
(async () => {
  if (!TOKEN) return;
  try { const j = await api("GET", "/api/me"); ME = j.user; enter(); } catch { localStorage.removeItem("jt_token"); TOKEN = ""; }
})();
$("#loginPass")?.addEventListener("keydown", e => { if (e.key === "Enter") doLogin(); });
