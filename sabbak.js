/**
 * سباكك — SABBAK (managed from inside Jad, public face is neutral «سباكك»)
 * ---------------------------------------------------------------------------
 * Public customer/plumber surfaces NEVER mention Jad: no Jad name, no Jad
 * branding, no Jad phone, no wa.me links. Full plumber phones live
 * server-side only; public responses carry masked phones (first 3 +
 * "••••••" + last 2). Admin is Rony only, reached two ways:
 *   1. from inside the Jad app (Jad admin JWT), or
 *   2. hidden entry inside سباكك (5 taps on the title) + password verified
 *      server-side by SHA-256 hash (the password itself is never in source).
 * Leak detection (كشف تسريب المياه) is a first-class service: device-based
 * pinpointing inside pipes, area المحلة الكبرى – الشعبية; booking requests
 * go to the admin-only escalation inbox (a human books it, not auto-answer).
 * No invented prices/plumbers/jobs/ratings: everything starts at honest 0
 * except the 48 real plumbers + 53 real portfolio photos from the seed.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const SEED_PATH = path.join(__dirname, "data", "sabbak-seed.json");
const UPLOADS_DIR = path.join(__dirname, "data", "uploads", "sabbak");

// SHA-256 of the hidden-entry admin password (password itself never in source).
// Precedence (see adminPasswordMatches inside initSabbak): DB setting set by
// the phone-verified reset (scrypt) > env SABBAK_ADMIN_PASSWORD (plaintext
// in env only, hashed at boot) > this constant.
const ADMIN_PASSWORD_HASH = "106c7577156bc98d43eb927a0a9ff549b2967a9e54a0cc36a6ada680220d7241";
const LEAK_AREA = "المحلة الكبرى – الشعبية";

const JOB_TYPES = {
  tasiss: "تأسيس",
  tashteeb: "تشطيب",
  syana: "صيانة",
  tasreeb: "تسريب / كشف تسريب",
  // فلاتر (Rony 2026-12-09 15:24 «عاوز تبويب للفلاتر والصيانة وتركيبها
  // لوحده»): تركيب فلاتر + صيانة فلاتر فقط — لا صيانة تكييفات هنا
  // (التكييفات بتفضل على الملف بس). السعر بعد المعاينة زي كل الأنواع،
  // ولا شهادة ضمان ولا بلوك ضمان لشغل الفلاتر (الضمان تأسيس بس).
  filters: "فلاتر",
};

const OFFICE_ROLES = {
  manager: "المدير",
  supervisor: "مشرف المبيعات",
  rep: "المندوب",
  warehouse: "أمين المخزن",
  accountant: "المحاسب",
};

// Admin-only office figures (Rony's own documented numbers — never public).
const OFFICE_FIGURES = {
  period: "1 مايو – 29 أكتوبر 2026",
  sales: 1121233, net: 221883, inventory: 2068000, receivables: 435083,
  receivablesDays: 70, cash: 15000,
  radwan: { items: 2409, debtCustomers: 134, debtTotal: 1193695.24, plumbers: 27 },
  coupons: { total: 300, nominal: 100000 },
  wages: "القطع 18.5% — المواسير/الصرف/الجوان 6%",
  discounts: "البولي 20% — الأبيض/الجوان 18%",
  warrantyFrom: 3001,
  hurghadaTrip: "رحلة الغردقة على 600,000 ج مسحوبات (قرار معلق — لم تُنفذ بعد)",
};

// Verified HomeRun estimate ranges (EGP) — lookup table, NOT a formula.
// The ranges wobble (2 baths min < 1 bath min): historical averages.
// RETIRED 2026-12-09 (Rony: تشطيب «بعد المعاينة»): ALL job types now return
// null («السعر بعد المعاينة») — no invented prices. Table kept for reference only.
const ESTIMATE = {
  base: [2000, 37500],
  baths: { 1: [3750, 12000], 2: [3350, 12000], 3: [800, 30000], 4: [2000, 37500], 5: [700, 65000] },
  oneBath: { "new": [3750, 18000], update: [3500, 10000], other_exposed_noinsul: [4500, 6000] },
};
function sabbakEstimate(jobType, bathrooms, nature, pipes, insulation) {
  // No numeric range for ANY job type (Rony 2026-12-09: تشطيب «بعد المعاينة»
  // like تأسيس / صيانة / تسريب — and فلاتر 2026-12-09 15:24): price after
  // inspection only. Unknown types fall through to the retired table
  // below, so every real type MUST be listed here.
  if (jobType === "tasiss" || jobType === "tashteeb" || jobType === "syana" || jobType === "tasreeb" || jobType === "filters") return null;
  const b = Number(bathrooms);
  if (b === 1 && nature) {
    if (nature === "new") return ESTIMATE.oneBath["new"];
    if (nature === "update") return ESTIMATE.oneBath.update;
    if (nature === "other" && pipes === "exposed" && insulation === "no")
      return ESTIMATE.oneBath.other_exposed_noinsul;
    return ESTIMATE.baths[1];
  }
  if (ESTIMATE.baths[b]) return ESTIMATE.baths[b];
  if (b >= 5) return ESTIMATE.baths[5];
  return ESTIMATE.base;
}

function maskPhone(p) {
  const d = String(p || "").replace(/\D/g, "");
  if (d.length < 7) return null;
  return d.slice(0, 3) + "••••••" + d.slice(-2);
}
function newToken() { return crypto.randomBytes(16).toString("hex"); }
function hashPw(pw) { return crypto.createHash("sha256").update(String(pw || "")).digest("hex"); }

function initSabbak(app, db, deps) {
  const { auth, requireRole, buildReportData } = deps;
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  // ---------------------------------------------------------- tables + seed
  db.exec(`
    CREATE TABLE IF NOT EXISTS sabbak_plumbers (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT, phone_status TEXT DEFAULT 'confirmed',
      phone_note TEXT DEFAULT '', area TEXT DEFAULT 'المحلة الكبرى', badge TEXT DEFAULT 'pending',
      visible INTEGER DEFAULT 0, jad_core INTEGER DEFAULT 0,
      jobs_count INTEGER, rating_count INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_portfolio (
      id INTEGER PRIMARY KEY AUTOINCREMENT, plumber_id INTEGER NOT NULL, job_title TEXT NOT NULL,
      photo_path TEXT NOT NULL, sort_order INTEGER DEFAULT 0,
      phase TEXT DEFAULT 'after', booking_id INTEGER);
    CREATE TABLE IF NOT EXISTS sabbak_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT, access_token TEXT NOT NULL, customer_name TEXT NOT NULL,
      job_type TEXT NOT NULL, area TEXT DEFAULT 'المحلة الكبرى', timing TEXT DEFAULT '',
      description TEXT DEFAULT '', bathrooms INTEGER, job_nature TEXT, pipes TEXT, insulation TEXT,
      estimate_min INTEGER, estimate_max INTEGER, direct_plumber_id INTEGER, status TEXT DEFAULT 'open',
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL, plumber_id INTEGER NOT NULL,
      message TEXT NOT NULL, status TEXT DEFAULT 'sent', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, offer_id INTEGER NOT NULL, question TEXT NOT NULL,
      answer TEXT, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT, access_token TEXT NOT NULL, plumber_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL, job_type TEXT NOT NULL, area TEXT DEFAULT 'المحلة الكبرى',
      day TEXT DEFAULT '', time_slot TEXT DEFAULT '', notes TEXT DEFAULT '',
      request_id INTEGER, offer_id INTEGER, completed_at TEXT,
      status TEXT DEFAULT 'new', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER NOT NULL, stars INTEGER NOT NULL,
      comment TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL,
      area TEXT DEFAULT 'المحلة الكبرى', specialties TEXT DEFAULT '',
      status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_work_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT, plumber_id INTEGER NOT NULL, job_title TEXT NOT NULL,
      file_path TEXT NOT NULL, status TEXT DEFAULT 'pending',
      phase TEXT DEFAULT 'after', booking_id INTEGER, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_support (
      id INTEGER PRIMARY KEY AUTOINCREMENT, access_token TEXT NOT NULL, kind TEXT DEFAULT 'question',
      question TEXT NOT NULL, answer TEXT, status TEXT DEFAULT 'open',
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_office_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, title TEXT NOT NULL,
      status TEXT DEFAULT 'open', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_admin_sessions (
      token TEXT PRIMARY KEY, expires_at TEXT NOT NULL);
    -- Admin password reset (Rony 2026-12-09 «عاوز زرار اعادة تعيين وعين
    -- تورينى الباص ورد»): sabbak_settings holds the scrypt hash set by the
    -- phone-verified reset; sabbak_admin_audit logs resets (masked phone
    -- only, never a password); sabbak_admin_reset_attempts rate-limits
    -- failed resets (5/hour per IP).
    CREATE TABLE IF NOT EXISTS sabbak_settings (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_admin_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, phone_masked TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_admin_reset_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS sabbak_certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT, certificate_no TEXT UNIQUE NOT NULL,
      booking_id INTEGER NOT NULL UNIQUE, plumber_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL, job_type TEXT NOT NULL, area TEXT DEFAULT 'المحلة الكبرى',
      issued_at TEXT DEFAULT (datetime('now')));
    -- Accounts (Rony 2026-12-09 10:23 «وابنى الحسابات»): phone is the
    -- identity key (last-9-digits, same style as the Jad app). No SMS/OTP
    -- — there is no SMS provider; phone + password, scrypt-hashed with a
    -- per-account salt (same approach as Jad users). A customer account
    -- sees «طلباتي»; a plumber account is a CLAIM on a roster profile
    -- (phone must match the roster phone) and sees «شغلي». A phone that
    -- is not on the roster cannot self-create a plumber profile.
    CREATE TABLE IF NOT EXISTS sabbak_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL,
      name TEXT NOT NULL, phone TEXT NOT NULL, phone_key TEXT NOT NULL,
      password_hash TEXT NOT NULL, salt TEXT NOT NULL,
      plumber_id INTEGER UNIQUE, status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now')), last_login_at TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_sabbak_accounts_key_role ON sabbak_accounts(phone_key, role);
    CREATE TABLE IF NOT EXISTS sabbak_sessions (
      token TEXT PRIMARY KEY, account_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL);
    -- Notifications (Rony 2026-12-09 10:23 «اعمل اشعارات اعرف منها
    -- المطلوب»): in-app only — NO phone push in this build (Telegram /
    -- WhatsApp push needs Rony's channel choice). Admin sees everything;
    -- a plumber sees only notifications scoped to his plumber_id.
    CREATE TABLE IF NOT EXISTS sabbak_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT, audience TEXT NOT NULL,
      plumber_id INTEGER, type TEXT NOT NULL, title TEXT NOT NULL,
      body TEXT NOT NULL, ref_kind TEXT, ref_id INTEGER,
      is_read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));
  `);

  // Migration for DBs created before the visibility rule (Rony 2026-12-08 23:11):
  // visible = shown to customers (20), jad_core = Jad-core plumber (admin eyes only, max 10).
  try {
    const cols = db.prepare("PRAGMA table_info(sabbak_plumbers)").all().map(c => c.name);
    if (!cols.includes("visible")) db.exec("ALTER TABLE sabbak_plumbers ADD COLUMN visible INTEGER DEFAULT 0");
    if (!cols.includes("jad_core")) db.exec("ALTER TABLE sabbak_plumbers ADD COLUMN jad_core INTEGER DEFAULT 0");
  } catch (e) { console.error("[sabbak] visibility migration failed:", e.message); }

  // Migration (2026-12-09): offers carry a price; bookings track the rating
  // prompt; certificates table (created above for fresh DBs).
  try {
    const oCols = db.prepare("PRAGMA table_info(sabbak_offers)").all().map(c => c.name);
    if (!oCols.includes("price")) db.exec("ALTER TABLE sabbak_offers ADD COLUMN price REAL");
    if (!oCols.includes("duration_days")) db.exec("ALTER TABLE sabbak_offers ADD COLUMN duration_days INTEGER");
    if (!oCols.includes("material")) db.exec("ALTER TABLE sabbak_offers ADD COLUMN material TEXT");
    const bCols = db.prepare("PRAGMA table_info(sabbak_bookings)").all().map(c => c.name);
    if (!bCols.includes("rating_prompted")) db.exec("ALTER TABLE sabbak_bookings ADD COLUMN rating_prompted INTEGER DEFAULT 0");
    if (!bCols.includes("request_id")) db.exec("ALTER TABLE sabbak_bookings ADD COLUMN request_id INTEGER");
    if (!bCols.includes("offer_id")) db.exec("ALTER TABLE sabbak_bookings ADD COLUMN offer_id INTEGER");
    if (!bCols.includes("completed_at")) db.exec("ALTER TABLE sabbak_bookings ADD COLUMN completed_at TEXT");
    const wCols = db.prepare("PRAGMA table_info(sabbak_work_photos)").all().map(c => c.name);
    if (!wCols.includes("phase")) db.exec("ALTER TABLE sabbak_work_photos ADD COLUMN phase TEXT DEFAULT 'after'");
    if (!wCols.includes("booking_id")) db.exec("ALTER TABLE sabbak_work_photos ADD COLUMN booking_id INTEGER");
    // Migration (2026-12-09): direct requests — a request addressed to ONE
    // plumber (from his job page) so his file grows and he gets known.
    const rqCols = db.prepare("PRAGMA table_info(sabbak_requests)").all().map(c => c.name);
    if (!rqCols.includes("direct_plumber_id")) db.exec("ALTER TABLE sabbak_requests ADD COLUMN direct_plumber_id INTEGER");
    const pfCols = db.prepare("PRAGMA table_info(sabbak_portfolio)").all().map(c => c.name);
    if (!pfCols.includes("phase")) db.exec("ALTER TABLE sabbak_portfolio ADD COLUMN phase TEXT DEFAULT 'after'");
    if (!pfCols.includes("booking_id")) db.exec("ALTER TABLE sabbak_portfolio ADD COLUMN booking_id INTEGER");
  } catch (e) { console.error("[sabbak] offers/bookings migration failed:", e.message); }

  // Seed once, from data/sabbak-seed.json (48 real plumbers + 53 real photos).
  try {
    const n = db.prepare("SELECT COUNT(*) c FROM sabbak_plumbers").get().c;
    if (n === 0 && fs.existsSync(SEED_PATH)) {
      const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf-8"));
      const insP = db.prepare("INSERT INTO sabbak_plumbers (id,name,phone,phone_status,phone_note,area,badge,visible,jad_core,jobs_count,rating_count) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
      for (const p of seed.plumbers)
        insP.run(p.id, p.name, p.phone, p.phone_status, p.phone_note || "", p.area, p.badge, p.visible ? 1 : 0, p.jad_core ? 1 : 0, p.jobs_count ?? null, p.rating_count || 0);
      const nameToId = new Map(seed.plumbers.map(p => [p.name, p.id]));
      const insF = db.prepare("INSERT INTO sabbak_portfolio (plumber_id,job_title,photo_path,sort_order) VALUES (?,?,?,?)");
      seed.portfolio.forEach((f, i) => insF.run(nameToId.get(f.plumber), f.job_title, f.photo, i));
      console.log(`[sabbak] seeded ${seed.plumbers.length} plumbers, ${seed.portfolio.length} portfolio photos`);
    }
  } catch (e) { console.error("[sabbak] seed failed:", e.message); }

  // Migration (2026-12-09): founder name fix + founders grandfathered
  // as «سباك معتمد». Rony: «طارق حلاوة مش طارق حالوة» — id 16 was seeded
  // with the wrong spelling; putting the 10 founders in the approved
  // carousel IS the badge approval. Idempotent (WHERE clauses match only
  // the old spelling / non-approved rows), so a second boot changes 0 rows.
  try {
    db.prepare("UPDATE sabbak_plumbers SET name='طارق حلاوة سباك' WHERE id=16 AND name='طارق حالوة سباك'").run();
    db.prepare("UPDATE sabbak_plumbers SET badge='approved' WHERE id IN (5,2,33,46,16,3,23,35,44,38) AND badge != 'approved'").run();
  } catch (e) { console.error("[sabbak] founder migration failed:", e.message); }

  // Migration (2026-12-09): new plumber Alaa Salama (Rony 2026-12-09
  // 12:42 «ضيف فنى فلاتر اسمه علاء سلامة رقم تليفونه 01200141967»,
  // specialty corrected 12:43 to «صيانة وتركيب فلاتر وصيانة تكييفات»,
  // VISIBLE 12:43 «اظهره طبعا»). VISIBLE (not bench), badge pending —
  // showing him is NOT badge approval; NOT a founder, NOT in the
  // founders-only featured carousel. His specialty lives in phone_note
  // (the only free-text field on the row; the admin view renders it).
  // NOTE: AC maintenance is outside the app's job types
  // (تأسيس/تشطيب/صيانة/تسريب) — recorded on his profile only; no new
  // job type unless Rony asks. Idempotent: INSERT ... WHERE NOT EXISTS,
  // so a second boot adds no duplicate row.
  try {
    db.prepare(`INSERT INTO sabbak_plumbers (id,name,phone,phone_status,phone_note,area,badge,visible,jad_core,jobs_count,rating_count)
      SELECT 52,'علاء سلامة','01200141967','confirmed','صيانة وتركيب فلاتر وصيانة تكييفات','المحلة الكبرى','pending',1,0,NULL,0
      WHERE NOT EXISTS (SELECT 1 FROM sabbak_plumbers WHERE id=52)`).run();
  } catch (e) { console.error("[sabbak] alaa migration failed:", e.message); }

  // Migration (2026-12-09): accounts — anonymous requests/bookings/
  // support threads link to the account that owns them (account_id).
  // A logged-in customer creates rows already linked; a later register/
  // login links the rows whose access_token the client presents (the
  // token IS the proof of ownership). Idempotent (column check first).
  try {
    for (const [table] of [["sabbak_requests"], ["sabbak_bookings"], ["sabbak_support"]]) {
      const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
      if (!cols.includes("account_id")) db.exec(`ALTER TABLE ${table} ADD COLUMN account_id INTEGER`);
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_sabbak_requests_account ON sabbak_requests(account_id)");
    db.exec("CREATE INDEX IF NOT EXISTS idx_sabbak_bookings_account ON sabbak_bookings(account_id)");
    db.exec("CREATE INDEX IF NOT EXISTS idx_sabbak_support_account ON sabbak_support(account_id)");
    db.exec("CREATE INDEX IF NOT EXISTS idx_sabbak_notif_audience ON sabbak_notifications(audience, plumber_id, is_read)");
  } catch (e) { console.error("[sabbak] accounts migration failed:", e.message); }

  // ---------------------------------------------------------- helpers
  // Public portfolio titles show job type + area ONLY: real customer names
  // are stripped (stored titles are untouched — admin keeps the originals).
  function publicPortfolioTitle(title) {
    let t = String(title || "");
    t = t.replace(/شهادة الضمان\s*\d+/g, ""); // Jad paper series — never in سباكك public views
    t = t.replace(/أستاذ\s+أشرف\s+البنداري|أشرف\s+البنداري/g, "");
    t = t.replace(/الاستاذ\s+مسعد\s+دومه|مسعد\s+دومه/g, "");
    t = t.replace(/الحاج\s+عزت\s+اسماعيل|عزت\s+اسماعيل/g, "");
    t = t.replace(/أستاذ\s+\S+|الاستاذ\s+\S+|الحاج\s+\S+/g, ""); // any leftover «أستاذ/الحاج …» name fragment
    t = t.replace(/—\s*،/g, "—").replace(/،\s*—/g, "—").replace(/،{2,}/g, "،"); // stray commas left by the removals
    t = t.replace(/\s*[—–-]\s*[—–-]\s*/g, " — ").replace(/\s{2,}/g, " ").trim();
    t = t.replace(/^[—–-]\s*/, "").replace(/\s*[—–-]\s*$/, "").trim();
    return t || "شغل سباكة";
  }
  function publicPlumber(row, withPhotos, fullTitles) {
    const out = {
      id: row.id, name: row.name, badge: row.badge, area: row.area,
      phone_masked: maskPhone(row.phone), phone_status: row.phone_status,
      phone_note: row.phone_note || "",
      jobs_count: row.jobs_count, rating_count: row.rating_count || 0,
      photos_count: 0, photos_sample: [],
    };
    if (withPhotos) {
      const photos = db.prepare("SELECT job_title, photo_path FROM sabbak_portfolio WHERE plumber_id=? ORDER BY sort_order").all(row.id);
      out.photos_count = photos.length;
      out.photos_sample = photos.slice(0, 3).map(p => ({ url: p.photo_path, job: fullTitles ? p.job_title : publicPortfolioTitle(p.job_title), verified: true }));
      // group portfolio by job for the profile view
      out.portfolio = [];
      for (const p of photos) {
        const title = fullTitles ? p.job_title : publicPortfolioTitle(p.job_title);
        let g = out.portfolio.find(x => x.job === title);
        if (!g) { g = { job: title, photos: [] }; out.portfolio.push(g); }
        g.photos.push(p.photo_path);
      }
    } else {
      out.photos_count = db.prepare("SELECT COUNT(*) c FROM sabbak_portfolio WHERE plumber_id=?").get(row.id).c;
    }
    return out;
  }
  function leakIntent(text) {
    const t = String(text || "");
    return /تسريب|تسرب|تنقيط|رشح|كشف|جهاز|مياه بتنقط|نقط/.test(t);
  }
  function faqAnswer(text) {
    const t = String(text || "");
    if (/ضمان/.test(t))
      return "الضمان 50 سنة على التأسيس بس — مش على التشطيب ولا الصيانة. شهادة ضمان «سباكك» بتطلع تلقائياً برقم (SBK-…) لما شغل التأسيس يخلص، وبتبقى ظاهرة على الحجز باسم السباك اللي نفذه وتاريخ الشغل.";
    if (/سعر|أسعار|بكام|تكلفة|فلوس/.test(t))
      return "السعر النهائي بيتحدد بعد المعاينة — مفيش سعر تقديري قبلها. السباك بيبعت عرضه بالسعر ومدة الشغل بعد ما يشوف الشغل، وتقدر تقارن العروض بالسعر وتختار.";
    if (/احجز|اطلب|عايز سباك|محتاج سباك/.test(t))
      return "اطلب سباك في ٣ خطوات: اوصف اللي محتاجه، السباكين المعتمدين يبعتوا عروضهم، قارن العروض والتقييمات واختار. الطلب مجاني، والسعر بعد المعاينة.";
    if (/سباك|معتمد/.test(t))
      return "في التطبيق 20 سباك ظاهرين في المحلة الكبرى، منهم 11 سباك معتمد بيظهروا في العرض الدوّار على الرئيسية.";
    if (/كشف|تسريب|تنقيط/.test(t))
      return "خدمة كشف تسريب المياه: جهاز بيحدد مكان التسريب بالظبط جوّه المواسير من غير تكسير عشوائي في الأرضيات والحوائط — وبيوفر وقت ومجهود. منطقة الخدمة: المحلة الكبرى – الشعبية. لو عايز تحجز معاد، ابعت طلبك وهيتحول للمسؤول يحجز معاك.";
    return null;
  }

  // Warranty certificates (سباكك series SBK-1001… — NOT the Jad paper series).
  // Issued automatically only when a تأسيس booking flips to done.
  function certificateCoverage(cert, plumberName) {
    return `ضمان 50 سنة على التأسيس — تنفيذ: ${plumberName} — ${JOB_TYPES[cert.job_type] || cert.job_type} — ${cert.area} — بتاريخ ${String(cert.issued_at || "").slice(0, 10)}`;
  }
  function issueCertificate(bk) {
    const existing = db.prepare("SELECT * FROM sabbak_certificates WHERE booking_id=?").get(bk.id);
    if (existing) return existing;
    const last = db.prepare("SELECT certificate_no FROM sabbak_certificates ORDER BY id DESC LIMIT 1").get();
    let n = 1001;
    if (last) { const m = String(last.certificate_no).match(/(\d+)$/); if (m) n = Number(m[1]) + 1; }
    const no = `SBK-${n}`;
    db.prepare(`INSERT INTO sabbak_certificates (certificate_no,booking_id,plumber_id,customer_name,job_type,area)
      VALUES (?,?,?,?,?,?)`).run(no, bk.id, bk.plumber_id, bk.customer_name, bk.job_type, bk.area);
    return db.prepare("SELECT * FROM sabbak_certificates WHERE booking_id=?").get(bk.id);
  }
  function certificateForBooking(bookingId) {
    const cert = db.prepare("SELECT * FROM sabbak_certificates WHERE booking_id=?").get(bookingId);
    if (!cert) return null;
    const pl = db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(cert.plumber_id);
    return { ...cert, plumber_name: pl ? pl.name : "", coverage: certificateCoverage(cert, pl ? pl.name : "") };
  }

  // Sticker number (fixed scheme — Rony 2026-12-09): SBK-<booking id, 4 digits>.
  // NOTE: certificates are a different series (SBK-1001…) — the two only
  // collide if bookings ever reach id 1001; flag it then, don't change now.
  function stickerNumber(bookingId) { return "SBK-" + String(bookingId).padStart(4, "0"); }
  function addYears(dateStr, years) {
    const [y, m, d] = String(dateStr).slice(0, 10).split("-").map(Number);
    return `${y + years}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  // Admin gate: Jad admin JWT OR hidden-entry sabbak token. Rony is sole admin.
  function sabbakAdmin(req, res, next) {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : null;
    if (token) {
      const s = db.prepare("SELECT * FROM sessions WHERE token=?").get(token);
      if (s) {
        const u = db.prepare("SELECT * FROM users WHERE id=?").get(s.user_id);
        if (u && u.role === "admin") { req.user = { id: u.id, name: u.name, role: "admin", via: "jad" }; return next(); }
      }
      const st = db.prepare("SELECT * FROM sabbak_admin_sessions WHERE token=? AND expires_at > datetime('now')").get(token);
      if (st) { req.user = { id: 0, name: "sabbak-admin", role: "admin", via: "sabbak" }; return next(); }
    }
    return res.status(401).json({ ok: false, error: "غير مسموح" });
  }

  // ---------------------------------------------------------- accounts
  // Identity key is the phone (last 9 digits — same style as the Jad
  // app's phone matching). Passwords are scrypt-hashed with a per-account
  // salt, exactly like Jad users; hashes/salts never leave the server.
  function normPhone(p) { return String(p || "").replace(/\D/g, ""); }
  function phoneKey(p) {
    const d = normPhone(p);
    if (d.length < 9) return null;
    return d.slice(-9);
  }
  function hashAccountPw(pw, salt) { return crypto.scryptSync(String(pw || ""), salt, 64).toString("hex"); }
  function publicAccount(a) {
    return {
      id: a.id, role: a.role, name: a.name, phone_masked: maskPhone(a.phone),
      plumber_id: a.plumber_id || null, status: a.status, created_at: a.created_at,
    };
  }
  function newAccountSession(accountId) {
    const token = crypto.randomBytes(32).toString("hex");
    db.prepare("INSERT INTO sabbak_sessions (token,account_id,expires_at) VALUES (?,? ,datetime('now','+30 days'))")
      .run(token, accountId);
    db.prepare("UPDATE sabbak_accounts SET last_login_at=datetime('now') WHERE id=?").run(accountId);
    return token;
  }
  // Link anonymous rows (proved by their access_token) to an account.
  // Only rows that are still unlinked are claimed — a token the client
  // holds IS the ownership proof, same as the public token-scoped reads.
  function linkTokensToAccount(accountId, tokens) {
    const t = tokens || {};
    let n = 0;
    for (const tk of (t.requests || [])) {
      const r = db.prepare("UPDATE sabbak_requests SET account_id=? WHERE access_token=? AND account_id IS NULL").run(accountId, String(tk));
      n += r.changes;
    }
    for (const tk of (t.bookings || [])) {
      const r = db.prepare("UPDATE sabbak_bookings SET account_id=? WHERE access_token=? AND account_id IS NULL").run(accountId, String(tk));
      n += r.changes;
    }
    for (const tk of (t.support || [])) {
      const r = db.prepare("UPDATE sabbak_support SET account_id=? WHERE access_token=? AND account_id IS NULL").run(accountId, String(tk));
      n += r.changes;
    }
    return n;
  }
  // Strict account gate: Bearer sabbak_sessions token, account active.
  function sabbakAccount(req, res, next) {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : null;
    if (token) {
      const s = db.prepare("SELECT * FROM sabbak_sessions WHERE token=? AND expires_at > datetime('now')").get(token);
      if (s) {
        const a = db.prepare("SELECT * FROM sabbak_accounts WHERE id=? AND status='active'").get(s.account_id);
        if (a) { req.account = a; return next(); }
      }
    }
    return res.status(401).json({ ok: false, error: "سجّل دخول الأول" });
  }
  // Soft account gate: fills req.account when a valid account token is
  // present, never rejects — public creates (request/booking/support)
  // link to the account when logged in, stay anonymous otherwise.
  function sabbakAccountSoft(req, res, next) {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : null;
    if (token) {
      const s = db.prepare("SELECT * FROM sabbak_sessions WHERE token=? AND expires_at > datetime('now')").get(token);
      if (s) {
        const a = db.prepare("SELECT * FROM sabbak_accounts WHERE id=? AND status='active'").get(s.account_id);
        if (a) req.account = a;
      }
    }
    next();
  }
  // Who is acting as a plumber: the admin demo (Rony as Reda, id 2) or a
  // real plumber account (his own roster id). Returns null when neither.
  function resolvePlumberActor(req) {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : null;
    if (token) {
      const s = db.prepare("SELECT * FROM sessions WHERE token=?").get(token);
      if (s) {
        const u = db.prepare("SELECT * FROM users WHERE id=?").get(s.user_id);
        if (u && u.role === "admin") return { kind: "admin", plumber_id: DEMO_PLUMBER_ID };
      }
      const st = db.prepare("SELECT * FROM sabbak_admin_sessions WHERE token=? AND expires_at > datetime('now')").get(token);
      if (st) return { kind: "admin", plumber_id: DEMO_PLUMBER_ID };
      const as = db.prepare("SELECT * FROM sabbak_sessions WHERE token=? AND expires_at > datetime('now')").get(token);
      if (as) {
        const a = db.prepare("SELECT * FROM sabbak_accounts WHERE id=? AND status='active' AND role='plumber'").get(as.account_id);
        if (a && a.plumber_id) return { kind: "plumber", plumber_id: a.plumber_id, account: a };
      }
    }
    return null;
  }

  // ---------------------------------------------------------- notifications
  // In-app only (no phone push in this build). Admin gets every event;
  // a plumber gets only events scoped to his plumber_id AND only when he
  // actually has an account (otherwise nobody would ever read it).
  // notify() never breaks the main flow — a failure is logged, not thrown.
  function notify(audience, ev) {
    try {
      let plumberId = ev.plumber_id || null;
      if (audience === "plumber") {
        if (!plumberId) return;
        const hasAccount = db.prepare("SELECT id FROM sabbak_accounts WHERE role='plumber' AND plumber_id=? AND status='active'").get(plumberId);
        if (!hasAccount) return;
      }
      db.prepare("INSERT INTO sabbak_notifications (audience,plumber_id,type,title,body,ref_kind,ref_id) VALUES (?,?,?,?,?,?,?)")
        .run(audience, plumberId, ev.type, ev.title, ev.body, ev.ref_kind || null, ev.ref_id || null);
      // Telegram push copy for the ADMIN bell only — fire-and-forget, and
      // never from ev.body (it carries customer names, applicant phones
      // and raw customer questions). See telegramAdminText below.
      if (audience === "admin") void sendTelegramAdmin(telegramAdminText(ev));
    } catch (e) { console.error("[sabbak] notify failed:", e.message); }
  }
  function notifyAdmin(ev) { notify("admin", ev); }
  function notifyPlumber(plumberId, ev) { notify("plumber", { ...ev, plumber_id: plumberId }); }

  // ---------------------------------------------------------- Telegram push to the admin (Rony 2026-12-09 17:26 «تمام ابنيه»)
  // The in-app admin bell stays the source of truth; Telegram is a
  // fire-and-forget push copy for the admin only, so Rony hears about a
  // new request even when he is not inside the app. Env-only secrets:
  //   SABBAK_TELEGRAM_BOT_TOKEN — a dedicated «سباكك تنبيهات» bot made in
  //   @BotFather (NOT the Quran bot, NOT the game bot);
  //   SABBAK_TELEGRAM_ADMIN_CHAT_ID — Rony's Telegram chat id.
  // SABBAK_TELEGRAM_API_BASE overrides the API host for tests only
  // (default https://api.telegram.org). The token is NEVER logged.
  // Env missing → no-op (one log line per process). Telegram down/slow →
  // 5s timeout, failure logged, and the request path never breaks.
  let tgMissingLogged = false;
  async function sendTelegramAdmin(text) {
    try {
      const token = process.env.SABBAK_TELEGRAM_BOT_TOKEN || "";
      const chatId = process.env.SABBAK_TELEGRAM_ADMIN_CHAT_ID || "";
      if (!token || !chatId) {
        if (!tgMissingLogged) {
          tgMissingLogged = true;
          console.log("[sabbak] telegram push not configured (SABBAK_TELEGRAM_BOT_TOKEN / SABBAK_TELEGRAM_ADMIN_CHAT_ID missing) — in-app notifications only");
        }
        return false;
      }
      const base = (process.env.SABBAK_TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/+$/, "");
      const r = await fetch(`${base}/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text }),
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) { console.error("[sabbak] telegram push failed: HTTP", r.status); return false; }
      return true;
    } catch (e) { console.error("[sabbak] telegram push failed:", e.message); return false; }
  }
  // Safe Telegram line for an admin event: derived from the DB row, never
  // from ev.body. Minimal by design: event + job type + area (+ plumber
  // name where it is the point). NO customer names, NO phones, NO raw
  // customer questions — those stay inside the app only.
  function telegramAdminText(ev) {
    const tail = "افتح لوحة الأدمن للتفاصيل";
    const jt = (t) => JOB_TYPES[t] || t || "";
    try {
      if (ev.ref_kind === "request" && ev.ref_id) {
        const rq = db.prepare("SELECT job_type,area,direct_plumber_id FROM sabbak_requests WHERE id=?").get(ev.ref_id);
        if (rq) {
          if (ev.type === "offer") {
            const of = db.prepare("SELECT o.plumber_id, p.name FROM sabbak_offers o JOIN sabbak_plumbers p ON p.id=o.plumber_id WHERE o.request_id=? ORDER BY o.id DESC LIMIT 1").get(ev.ref_id);
            return `🔔 عرض جديد — ${of ? of.name : "سباك"} — ${jt(rq.job_type)} — ${rq.area}\n${tail}`;
          }
          if (rq.direct_plumber_id) {
            const dp = db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(rq.direct_plumber_id);
            return `🔔 طلب مباشر — ${dp ? dp.name : "سباك"} — ${jt(rq.job_type)} — ${rq.area}\n${tail}`;
          }
          return `🔔 طلب سباك جديد — ${jt(rq.job_type)} — ${rq.area}\n${tail}`;
        }
      }
      if (ev.ref_kind === "booking" && ev.ref_id) {
        const bk = db.prepare("SELECT b.job_type, b.area, p.name FROM sabbak_bookings b JOIN sabbak_plumbers p ON p.id=b.plumber_id WHERE b.id=?").get(ev.ref_id);
        if (bk) {
          if (ev.type === "job_done")
            return `🔔 شغل خلص — ${bk.name} — ${jt(bk.job_type)} — حجز #${ev.ref_id}${bk.job_type === "tasiss" ? " — شهادة ضمان طلعت" : ""}\n${tail}`;
          return `🔔 عميل اختار عرض — ${bk.name} — ${jt(bk.job_type)} — حجز #${ev.ref_id}\n${tail}`;
        }
      }
      if (ev.type === "application" && ev.ref_id) {
        const ap = db.prepare("SELECT name,area FROM sabbak_applications WHERE id=?").get(ev.ref_id);
        if (ap) return `🔔 طلب انضمام سباك جديد — ${ap.name} — ${ap.area}\n${tail}`;
      }
      if (ev.type === "work_photo" && ev.ref_id) {
        const wp = db.prepare("SELECT w.plumber_id, w.booking_id, p.name FROM sabbak_work_photos w JOIN sabbak_plumbers p ON p.id=w.plumber_id WHERE w.id=?").get(ev.ref_id);
        if (wp) return `🔔 صورة شغل جديدة — ${wp.name}${wp.booking_id ? ` — حجز #${wp.booking_id}` : ""}\n${tail}`;
      }
      if (ev.type === "leak") return `🔔 طلب كشف تسريب — ${LEAK_AREA}\n${tail}`;
      if (ev.type === "support") return `🔔 سؤال محتاج رد من العميل\n${tail}`;
    } catch (e) { console.error("[sabbak] telegram text failed:", e.message); }
    return `🔔 ${ev.title || "تنبيه جديد من سباكك"}\n${tail}`;
  }
  function notifRow(n) {
    return {
      id: n.id, audience: n.audience, plumber_id: n.plumber_id, type: n.type,
      title: n.title, body: n.body, ref_kind: n.ref_kind, ref_id: n.ref_id,
      is_read: n.is_read === 1, created_at: n.created_at,
    };
  }
  const short = (s, n = 80) => { const t = String(s || "").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };

  // ---------------------------------------------------------- PUBLIC routes
  // Roster (masked phones only — never full numbers, never Jad).
  // VISIBILITY RULE (Rony 2026-12-08 23:11; Alaa added visible 2026-12-09 12:43):
  // only visible=1 plumbers (21) reach customers; the other 31 are admin-only.
  // to customers they just look like the top / «سباك معتمد» plumbers.
  app.get("/api/sabbak/plumbers", (req, res) => {
    const rows = db.prepare("SELECT * FROM sabbak_plumbers WHERE visible=1 ORDER BY jad_core DESC, CASE WHEN badge='approved' THEN 0 ELSE 1 END, id").all();
    res.json({ ok: true, count: rows.length, plumbers: rows.map(r => publicPlumber(r, false)) });
  });
  app.get("/api/sabbak/plumbers/:id", (req, res) => {
    const row = db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(req.params.id);
    if (!row || !row.visible) return res.status(404).json({ ok: false, error: "سباك غير موجود" });
    const ratings = db.prepare("SELECT r.stars, r.comment, r.created_at FROM sabbak_ratings r JOIN sabbak_bookings b ON b.id=r.booking_id WHERE b.plumber_id=? ORDER BY r.id DESC").all(row.id);
    res.json({ ok: true, plumber: publicPlumber(row, true), ratings });
  });

  // Featured carousel (Rony 2026-12-09 09:42-09:43): the 10 Jad-core
  // founders ONLY, in Rony's two groups — group A (first 6) shows for
  // 2 minutes, then group B (the other 4) for 2 minutes, alternating
  // (the client owns the timer; the server owns the order + group).
  // Zizo keeps his approved badge but is NOT a founder, so he stays out
  // of the carousel (he stays visible in the roster). A founder who is
  // hidden later drops out of his group automatically (visible=1 filter).
  // No phone at all here (not even masked — the carousel needs no phone).
  const FOUNDER_ORDER = [5, 2, 33, 46, 16, 3, 23, 35, 44, 38];
  const FOUNDER_GROUP_A = FOUNDER_ORDER.slice(0, 6);
  app.get("/api/sabbak/featured", (req, res) => {
    const orderSql = FOUNDER_ORDER.map((id, i) => `WHEN ${id} THEN ${i + 1}`).join(" ");
    const rows = db.prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM sabbak_portfolio WHERE plumber_id=p.id) AS photos_count,
        (SELECT photo_path FROM sabbak_portfolio WHERE plumber_id=p.id ORDER BY sort_order LIMIT 1) AS work_photo
      FROM sabbak_plumbers p WHERE p.visible=1 AND p.badge='approved' AND p.jad_core=1
      ORDER BY CASE p.id ${orderSql} ELSE 99 END`).all();
    const out = rows.map((r) => {
      const agg = db.prepare("SELECT COUNT(*) c, AVG(stars) a FROM sabbak_ratings r JOIN sabbak_bookings b ON b.id=r.booking_id WHERE b.plumber_id=?").get(r.id);
      return {
        id: r.id, name: r.name, badge: r.badge, area: r.area,
        group: FOUNDER_GROUP_A.includes(r.id) ? "A" : "B",
        rating_count: agg.c || 0,
        rating_avg: agg.a == null ? null : Math.round(agg.a * 10) / 10,
        photos_count: r.photos_count || 0,
        work_photo: r.work_photo || null,
      };
    });
    res.json({ ok: true, count: out.length, featured: out });
  });

  // Per-job public page (sticker QR → /sabbak.html?job=<booking id>).
  // Shows exactly Rony's 5 items: plumber + stars, work date + materials,
  // before/after photos, warranty (تأسيس + certificate only), and the
  // «اطلب سباك معتمد» CTA lives client-side. No customer names, no phones,
  // no notes/description (they can identify a home). Unknown id or a job
  // whose plumber is bench/hidden → 404, never leak bench data.
  app.get("/api/sabbak/jobs/:id", (req, res) => {
    const bk = db.prepare("SELECT * FROM sabbak_bookings WHERE id=?").get(req.params.id);
    if (!bk) return res.status(404).json({ ok: false, error: "الشغلانة غير موجودة" });
    const pl = db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(bk.plumber_id);
    if (!pl || !pl.visible) return res.status(404).json({ ok: false, error: "الشغلانة غير موجودة" });
    const agg = db.prepare("SELECT COUNT(*) c, AVG(stars) a FROM sabbak_ratings r JOIN sabbak_bookings b ON b.id=r.booking_id WHERE b.plumber_id=?").get(pl.id);
    let materials = null;
    if (bk.offer_id) {
      const o = db.prepare("SELECT material FROM sabbak_offers WHERE id=?").get(bk.offer_id);
      if (o && o.material) materials = o.material;
    }
    const photos = db.prepare("SELECT photo_path, job_title, phase FROM sabbak_portfolio WHERE booking_id=? ORDER BY sort_order").all(bk.id);
    const pub = (ph) => ({ url: ph.photo_path, job: publicPortfolioTitle(ph.job_title) });
    const workDate = bk.completed_at ? String(bk.completed_at).slice(0, 10) : (bk.day || String(bk.created_at).slice(0, 10));
    let warranty = null;
    if (bk.job_type === "tasiss") {
      const cert = certificateForBooking(bk.id);
      if (cert) {
        const starts = String(cert.issued_at).slice(0, 10);
        warranty = { certificate_no: cert.certificate_no, starts_at: starts, ends_at: addYears(starts, 50) };
      }
    }
    res.json({
      ok: true,
      job: {
        id: bk.id, sticker_number: stickerNumber(bk.id),
        job_type: bk.job_type, job_type_label: JOB_TYPES[bk.job_type],
        area: bk.area, work_date: workDate, status: bk.status,
        plumber: {
          id: pl.id, name: pl.name, badge: pl.badge, area: pl.area,
          rating_count: agg.c || 0,
          rating_avg: agg.a == null ? null : Math.round(agg.a * 10) / 10,
        },
        materials,
        photos: {
          before: photos.filter(p => p.phase === "before").map(pub),
          after: photos.filter(p => p.phase !== "before").map(pub),
        },
        warranty,
      },
    });
  });

  // Quote estimate (lookup table — same numbers the client shows).
  app.post("/api/sabbak/estimate", (req, res) => {
    const { job_type, bathrooms, nature, pipes, insulation } = req.body || {};
    const est = sabbakEstimate(job_type, bathrooms, nature, pipes, insulation);
    if (!est) return res.json({ ok: true, min: null, max: null, label: "السعر بعد المعاينة" });
    const [min, max] = est;
    res.json({ ok: true, min, max, label: "نطاق تقديري — السعر النهائي بعد المعاينة" });
  });

  // Job requests (HomeRun-style): publish, list own (token-scoped), choose offer.
  // direct_plumber_id (optional): a request addressed to ONE plumber — from
  // his job page («اطلب سباك معتمد») — so only he sees it and his file grows.
  // It must be a VISIBLE plumber; bench/hidden/unknown → 400.
  app.post("/api/sabbak/requests", sabbakAccountSoft, (req, res) => {
    const b = req.body || {};
    const name = String(b.customer_name || "").trim();
    if (!name || !JOB_TYPES[b.job_type]) return res.status(400).json({ ok: false, error: "الاسم ونوع الشغل مطلوبين" });
    let directId = null;
    if (b.direct_plumber_id !== undefined && b.direct_plumber_id !== null && b.direct_plumber_id !== "") {
      directId = Number(b.direct_plumber_id);
      if (!Number.isInteger(directId)) return res.status(400).json({ ok: false, error: "سباك غير موجود" });
      const dp = db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(directId);
      if (!dp || !dp.visible) return res.status(400).json({ ok: false, error: "السباك غير موجود أو مش متاح للطلب المباشر" });
    }
    const est = sabbakEstimate(b.job_type, b.bathrooms, b.job_nature, b.pipes, b.insulation);
    const emin = est ? est[0] : null, emax = est ? est[1] : null;
    const token = newToken();
    const accountId = req.account ? req.account.id : null;
    const r = db.prepare(`INSERT INTO sabbak_requests
      (access_token,customer_name,job_type,area,timing,description,bathrooms,job_nature,pipes,insulation,estimate_min,estimate_max,direct_plumber_id,account_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(token, name, b.job_type, String(b.area || "المحلة الكبرى"),
      String(b.timing || ""), String(b.description || ""), b.bathrooms ?? null, b.job_nature || null,
      b.pipes || null, b.insulation || null, emin, emax, directId, accountId);
    const reqId = r.lastInsertRowid;
    if (directId) {
      const dp = db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(directId);
      notifyAdmin({ type: "direct_request", title: "طلب مباشر لسباك",
        body: `${name} طلب ${dp ? dp.name : ""} مباشرة — ${JOB_TYPES[b.job_type]} — ${String(b.area || "المحلة الكبرى")}`,
        ref_kind: "request", ref_id: reqId });
      notifyPlumber(directId, { type: "direct_request", title: "طلب مباشر ليك",
        body: `${name} طلبك مباشرة — ${JOB_TYPES[b.job_type]} — ${String(b.area || "المحلة الكبرى")}`,
        ref_kind: "request", ref_id: reqId });
    } else {
      notifyAdmin({ type: "request", title: "طلب شغل جديد",
        body: `${name} — ${JOB_TYPES[b.job_type]} — ${String(b.area || "المحلة الكبرى")}`,
        ref_kind: "request", ref_id: reqId });
    }
    res.json({ ok: true, id: reqId, token, estimate_min: emin, estimate_max: emax, direct_plumber_id: directId });
  });
  app.get("/api/sabbak/requests", (req, res) => {
    const token = String(req.query.token || "");
    if (!token) return res.json({ ok: true, requests: [] });
    const rows = db.prepare("SELECT * FROM sabbak_requests WHERE access_token=? ORDER BY id DESC").all(token);
    const out = rows.map(rq => {
      const dp = rq.direct_plumber_id ? db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(rq.direct_plumber_id) : null;
      const offers = db.prepare("SELECT o.*, p.name AS plumber_name, p.badge FROM sabbak_offers o JOIN sabbak_plumbers p ON p.id=o.plumber_id WHERE o.request_id=? ORDER BY CASE WHEN o.price IS NULL THEN 1 ELSE 0 END, o.price ASC, o.id").all(rq.id)
        .map(o => ({
          ...o, plumber_name: o.plumber_name, badge: o.badge,
          questions: db.prepare("SELECT * FROM sabbak_questions WHERE offer_id=? ORDER BY id").all(o.id),
        }));
      return { ...rq, direct_plumber_name: dp ? dp.name : null, job_type_label: JOB_TYPES[rq.job_type], offers };
    });
    res.json({ ok: true, requests: out });
  });
  // Open requests (plumber inbox view — no customer contact data, no phones).
  // Direct requests are NEVER here: they belong to their plumber only.
  app.get("/api/sabbak/open-requests", (req, res) => {
    const rows = db.prepare("SELECT id,customer_name,job_type,area,timing,description,bathrooms,estimate_min,estimate_max,created_at FROM sabbak_requests WHERE status='open' AND direct_plumber_id IS NULL ORDER BY id DESC").all();
    res.json({ ok: true, requests: rows.map(r => ({ ...r, job_type_label: JOB_TYPES[r.job_type] })) });
  });
  app.post("/api/sabbak/requests/:id/choose", sabbakAccountSoft, (req, res) => {
    const rq = db.prepare("SELECT * FROM sabbak_requests WHERE id=?").get(req.params.id);
    if (!rq) return res.status(404).json({ ok: false, error: "الطلب غير موجود" });
    // Owner is the access_token holder OR the logged-in account that owns it.
    const ownsByAccount = req.account && rq.account_id === req.account.id;
    if (!ownsByAccount && rq.access_token !== String((req.body || {}).token || "")) return res.status(403).json({ ok: false, error: "غير مسموح" });
    const offer = db.prepare("SELECT * FROM sabbak_offers WHERE id=? AND request_id=?").get((req.body || {}).offer_id, rq.id);
    if (!offer) return res.status(404).json({ ok: false, error: "العرض غير موجود" });
    db.prepare("UPDATE sabbak_requests SET status='chosen' WHERE id=?").run(rq.id);
    db.prepare("UPDATE sabbak_offers SET status='chosen' WHERE id=?").run(offer.id);
    db.prepare("UPDATE sabbak_offers SET status='not_chosen' WHERE request_id=? AND id!=?").run(rq.id, offer.id);
    const token = newToken();
    const bk = db.prepare(`INSERT INTO sabbak_bookings (access_token,plumber_id,customer_name,job_type,area,day,time_slot,notes,request_id,offer_id,account_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(token, offer.plumber_id, rq.customer_name, rq.job_type, rq.area, "", "", rq.description || "", rq.id, offer.id, rq.account_id ?? null);
    const pl = db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(offer.plumber_id);
    notifyPlumber(offer.plumber_id, { type: "offer_chosen", title: "اتختار عرضك",
      body: `${rq.customer_name} اختار عرضك على طلب ${JOB_TYPES[rq.job_type]} — حجز جديد #${bk.lastInsertRowid}`,
      ref_kind: "booking", ref_id: bk.lastInsertRowid });
    notifyAdmin({ type: "offer_chosen", title: "عميل اختار عرض",
      body: `${rq.customer_name} اختار عرض ${pl ? pl.name : ""} على طلب ${JOB_TYPES[rq.job_type]} — حجز #${bk.lastInsertRowid}`,
      ref_kind: "booking", ref_id: bk.lastInsertRowid });
    res.json({ ok: true, booking_id: bk.lastInsertRowid, booking_token: token });
  });

  // Offers: price is required (single number, > 0) + optional duration/material.
  // Two actors may send an offer:
  //   1. the admin demo (Rony as Reda, id 2) — the old locked demo path;
  //   2. a real plumber account — his own roster id, and only on requests
  //      in his inbox (general open ones, or direct ones addressed to him).
  // A plumber whose profile is hidden (bench) cannot offer — his offers
  // would leak a hidden plumber to customers.
  const DEMO_PLUMBER_ID = 2;
  app.post("/api/sabbak/offers", (req, res) => {
    const actor = resolvePlumberActor(req);
    if (!actor) return res.status(401).json({ ok: false, error: "سجّل دخول الأول" });
    const b = req.body || {};
    const rq = db.prepare("SELECT * FROM sabbak_requests WHERE id=? AND status='open'").get(b.request_id);
    if (!rq) return res.status(404).json({ ok: false, error: "الطلب غير موجود أو مغلق" });
    // A direct request belongs to its plumber only — nobody else may offer on it.
    if (rq.direct_plumber_id && rq.direct_plumber_id !== actor.plumber_id)
      return res.status(403).json({ ok: false, error: "الطلب ده موجّه لسباك تاني" });
    // A GENERAL filter request belongs to filter techs only — a plumber
    // whose specialty doesn't mention «فلاتر» never sees it in his inbox
    // and cannot offer on it even with the id. (Direct filter requests
    // are already restricted to their plumber by the check above.)
    if (rq.job_type === "filters" && !rq.direct_plumber_id) {
      const me = db.prepare("SELECT phone_note FROM sabbak_plumbers WHERE id=?").get(actor.plumber_id);
      if (!isFilterTech(me)) return res.status(403).json({ ok: false, error: "طلبات الفلاتر لفنيي الفلاتر بس" });
    }
    if (actor.kind === "admin" && Number(b.plumber_id) !== DEMO_PLUMBER_ID)
      return res.status(403).json({ ok: false, error: "العرض التجريبي لرضا رمضان بس — السباكين الحقيقيين بيدخلوا بحسابهم" });
    if (actor.kind === "plumber") {
      const me = db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(actor.plumber_id);
      if (!me || !me.visible) return res.status(403).json({ ok: false, error: "ملفك مخفي — استنى التفعيل من الإدارة" });
    }
    if (!String(b.message || "").trim()) return res.status(400).json({ ok: false, error: "اكتب رسالة العرض" });
    const price = Number(b.price);
    if (!Number.isFinite(price) || price <= 0) return res.status(400).json({ ok: false, error: "السعر مطلوب — اكتب سعر العرض (أكبر من صفر)" });
    const duration = b.duration_days === undefined || b.duration_days === null || b.duration_days === ""
      ? null : Number(b.duration_days);
    if (duration !== null && (!Number.isInteger(duration) || duration <= 0)) return res.status(400).json({ ok: false, error: "مدة الشغل لازم تكون عدد أيام صحيح" });
    const material = String(b.material || "").trim() || null;
    const r = db.prepare("INSERT INTO sabbak_offers (request_id,plumber_id,message,price,duration_days,material) VALUES (?,?,?,?,?,?)")
      .run(rq.id, actor.plumber_id, String(b.message).trim(), price, duration, material);
    const pl = db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(actor.plumber_id);
    notifyAdmin({ type: "offer", title: "عرض جديد على طلب",
      body: `${pl ? pl.name : ""} بعت عرض بـ ${price} جنيه على طلب ${JOB_TYPES[rq.job_type]} — ${rq.customer_name}`,
      ref_kind: "request", ref_id: rq.id });
    res.json({ ok: true, id: r.lastInsertRowid });
  });
  app.post("/api/sabbak/offers/:id/questions", sabbakAccountSoft, (req, res) => {
    const offer = db.prepare("SELECT * FROM sabbak_offers WHERE id=?").get(req.params.id);
    if (!offer) return res.status(404).json({ ok: false, error: "العرض غير موجود" });
    if (!String((req.body || {}).question || "").trim()) return res.status(400).json({ ok: false, error: "اكتب سؤالك" });
    const r = db.prepare("INSERT INTO sabbak_questions (offer_id,question) VALUES (?,?)").run(offer.id, String(req.body.question).trim());
    const pl = db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(offer.plumber_id);
    notifyPlumber(offer.plumber_id, { type: "question", title: "سؤال جديد على عرضك",
      body: `عميل سأل على عرضك (${pl ? pl.name : ""}): ${short((req.body || {}).question, 80)}`,
      ref_kind: "offer", ref_id: offer.id });
    res.json({ ok: true, id: r.lastInsertRowid });
  });
  // Answering a customer question: the plumber who owns the offer (admin
  // demo as Reda, or the real plumber account). Admin path kept as before.
  app.post("/api/sabbak/offers/:id/answer", (req, res) => {
    const actor = resolvePlumberActor(req);
    if (!actor) return res.status(401).json({ ok: false, error: "سجّل دخول الأول" });
    const offer = db.prepare("SELECT * FROM sabbak_offers WHERE id=?").get(req.params.id);
    if (!offer || offer.plumber_id !== actor.plumber_id) return res.status(404).json({ ok: false, error: "العرض غير موجود" });
    const qid = Number((req.body || {}).question_id);
    if (!qid) return res.status(400).json({ ok: false, error: "رقم السؤال مطلوب" });
    const q = db.prepare("SELECT * FROM sabbak_questions WHERE id=? AND offer_id=?").get(qid, offer.id);
    if (!q) return res.status(404).json({ ok: false, error: "السؤال غير موجود" });
    if (!String((req.body || {}).answer || "").trim()) return res.status(400).json({ ok: false, error: "اكتب الرد" });
    db.prepare("UPDATE sabbak_questions SET answer=? WHERE id=?").run(String(req.body.answer).trim(), q.id);
    res.json({ ok: true });
  });

  // Bookings: create, list own (token-scoped), rate finished ones.
  // Direct booking accepts VISIBLE plumbers only — a bench/hidden plumber
  // id is a 404, same as his (non-existent) public profile. This closes the
  // hole flagged in the job-page build (Rony 2026-12-09).
  app.post("/api/sabbak/bookings", sabbakAccountSoft, (req, res) => {
    const b = req.body || {};
    const pl = db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(b.plumber_id);
    if (!pl || !pl.visible) return res.status(404).json({ ok: false, error: "سباك غير موجود" });
    if (!String(b.customer_name || "").trim() || !JOB_TYPES[b.job_type]) return res.status(400).json({ ok: false, error: "الاسم ونوع الشغل مطلوبين" });
    const token = newToken();
    const r = db.prepare(`INSERT INTO sabbak_bookings (access_token,plumber_id,customer_name,job_type,area,day,time_slot,notes,account_id)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(token, pl.id, String(b.customer_name).trim(), b.job_type,
      String(b.area || "المحلة الكبرى"), String(b.day || ""), String(b.time_slot || ""), String(b.notes || ""),
      req.account ? req.account.id : null);
    res.json({ ok: true, id: r.lastInsertRowid, token });
  });
  app.get("/api/sabbak/bookings", (req, res) => {
    const token = String(req.query.token || "");
    if (!token) return res.json({ ok: true, bookings: [] });
    const rows = db.prepare(`SELECT b.*, p.name AS plumber_name, p.badge FROM sabbak_bookings b
      JOIN sabbak_plumbers p ON p.id=b.plumber_id WHERE b.access_token=? ORDER BY b.id DESC`).all(token);
    res.json({ ok: true, bookings: rows.map(r => ({ ...r, job_type_label: JOB_TYPES[r.job_type], certificate: certificateForBooking(r.id) })) });
  });
  // Marking a booking done/accepted: the plumber who owns it — admin demo
  // as Reda, or the real plumber account. Marking done requires the
  // plumber's confirmation that he told the customer the rating matters
  // for his file (rating_confirmed) — stored as rating_prompted.
  // A تأسيس booking flipping to done issues a سباكك certificate (SBK-1001…).
  app.post("/api/sabbak/bookings/:id/status", (req, res) => {
    const actor = resolvePlumberActor(req);
    if (!actor) return res.status(401).json({ ok: false, error: "سجّل دخول الأول" });
    const bk = db.prepare("SELECT * FROM sabbak_bookings WHERE id=?").get(req.params.id);
    if (!bk) return res.status(404).json({ ok: false, error: "الحجز غير موجود" });
    if (bk.plumber_id !== actor.plumber_id) return res.status(403).json({ ok: false, error: "غير مسموح" });
    const st = String((req.body || {}).status || "");
    if (!["accepted", "done"].includes(st)) return res.status(400).json({ ok: false, error: "حالة غير صحيحة" });
    if (st === "done" && !(req.body || {}).rating_confirmed)
      return res.status(400).json({ ok: false, error: "أكّد الأول إنك قلت للزبون إن التقييم مهم لملفك" });
    db.prepare("UPDATE sabbak_bookings SET status=? WHERE id=?").run(st, bk.id);
    let certificate = null;
    if (st === "done") {
      db.prepare("UPDATE sabbak_bookings SET rating_prompted=1 WHERE id=?").run(bk.id);
      // First completion date only — this is the job page's «تاريخ الشغل»
      // and the warranty start for تأسيس (via the certificate's issued_at).
      db.prepare("UPDATE sabbak_bookings SET completed_at=datetime('now') WHERE id=? AND completed_at IS NULL").run(bk.id);
      if (bk.job_type === "tasiss") { issueCertificate(bk); certificate = certificateForBooking(bk.id); }
      const pl = db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(bk.plumber_id);
      notifyAdmin({ type: "job_done", title: "شغل خلص",
        body: `${pl ? pl.name : ""} خلّص شغل ${JOB_TYPES[bk.job_type]} — حجز #${bk.id}${bk.job_type === "tasiss" ? " — شهادة ضمان طلعت، والتقييم مستني" : " — التقييم مستني"}`,
        ref_kind: "booking", ref_id: bk.id });
    }
    res.json({ ok: true, certificate });
  });
  app.post("/api/sabbak/bookings/:id/rate", sabbakAccountSoft, (req, res) => {
    const bk = db.prepare("SELECT * FROM sabbak_bookings WHERE id=?").get(req.params.id);
    if (!bk) return res.status(404).json({ ok: false, error: "الحجز غير موجود" });
    const ownsByAccount = req.account && bk.account_id === req.account.id;
    if (!ownsByAccount && bk.access_token !== String((req.body || {}).token || "")) return res.status(403).json({ ok: false, error: "غير مسموح" });
    if (bk.status !== "done") return res.status(400).json({ ok: false, error: "التقييم بعد ما الشغل يخلص" });
    const stars = Number((req.body || {}).stars);
    if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ ok: false, error: "قيّم من نجمة لـ 5 نجوم" });
    db.prepare("INSERT INTO sabbak_ratings (booking_id,stars,comment) VALUES (?,?,?)")
      .run(bk.id, stars, String((req.body || {}).comment || "").trim());
    db.prepare("UPDATE sabbak_plumbers SET rating_count = rating_count + 1 WHERE id=?").run(bk.plumber_id);
    res.json({ ok: true });
  });

  // Join as plumber (waits in admin approvals).
  app.post("/api/sabbak/apply", (req, res) => {
    const b = req.body || {};
    if (!String(b.name || "").trim() || !String(b.phone || "").trim()) return res.status(400).json({ ok: false, error: "الاسم والتليفون مطلوبين" });
    const r = db.prepare("INSERT INTO sabbak_applications (name,phone,area,specialties) VALUES (?,?,?,?)")
      .run(String(b.name).trim(), String(b.phone).trim(), String(b.area || "المحلة الكبرى"), String(b.specialties || ""));
    notifyAdmin({ type: "application", title: "طلب انضمام سباك جديد",
      body: `${String(b.name).trim()} — ${String(b.phone).trim()} — ${String(b.area || "المحلة الكبرى")}${String(b.specialties || "").trim() ? " — " + String(b.specialties).trim() : ""}`,
      ref_kind: "application", ref_id: r.lastInsertRowid });
    res.json({ ok: true, id: r.lastInsertRowid });
  });

  // Work-photo submission (the plumber who owns the photo — admin demo as
  // Reda, or the real plumber account). Was unauthenticated before this
  // build (anyone could post as plumber 2); the account gate closes it.
  // phase: 'before' | 'after' (default 'after'). booking_id (optional)
  // ties the photo to one job so it shows on that job's sticker page —
  // the booking must exist and belong to the same plumber.
  app.post("/api/sabbak/work-photos", (req, res) => {
    const actor = resolvePlumberActor(req);
    if (!actor) return res.status(401).json({ ok: false, error: "سجّل دخول الأول" });
    const b = req.body || {};
    const phase = String(b.phase || "after");
    if (!["before", "after"].includes(phase)) return res.status(400).json({ ok: false, error: "المرحلة لازم تكون «قبل» أو «بعد»" });
    let bookingId = null;
    if (b.booking_id !== undefined && b.booking_id !== null && b.booking_id !== "") {
      bookingId = Number(b.booking_id);
      const bk = db.prepare("SELECT * FROM sabbak_bookings WHERE id=?").get(bookingId);
      if (!bk || bk.plumber_id !== actor.plumber_id) return res.status(400).json({ ok: false, error: "الحجز غير موجود" });
    }
    const data = String(b.photo_data || "");
    const m = data.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return res.status(400).json({ ok: false, error: "ابعت صورة JPG أو PNG" });
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > 1500000) return res.status(400).json({ ok: false, error: "الصورة كبيرة — أقل من 1.5 ميجا" });
    const r = db.prepare("INSERT INTO sabbak_work_photos (plumber_id,job_title,file_path,phase,booking_id) VALUES (?,?,?,?,?)")
      .run(actor.plumber_id, String(b.job_title || "شغل جديد").trim(), "pending-file", phase, bookingId);
    const file = path.join(UPLOADS_DIR, `sabbak-wp-${r.lastInsertRowid}.jpg`);
    fs.writeFileSync(file, buf);
    db.prepare("UPDATE sabbak_work_photos SET file_path=? WHERE id=?").run(file, r.lastInsertRowid);
    const pl = db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(actor.plumber_id);
    notifyAdmin({ type: "work_photo", title: "صورة شغل مستنية الموافقة",
      body: `${pl ? pl.name : ""} بعت صورة: ${short(b.job_title || "شغل جديد", 60)}${bookingId ? ` — حجز #${bookingId}` : ""}`,
      ref_kind: "work_photo", ref_id: r.lastInsertRowid });
    res.json({ ok: true, id: r.lastInsertRowid });
  });

  // Customer service: virtual number → in-app chat. Auto-answer from real
  // app facts first; leak-detection booking intents go straight to the admin
  // inbox (a human books it). No real phone anywhere in these responses.
  app.post("/api/sabbak/support", sabbakAccountSoft, (req, res) => {
    const q = String((req.body || {}).question || "").trim();
    if (!q) return res.status(400).json({ ok: false, error: "اكتب سؤالك" });
    const token = String((req.body || {}).token || "") || newToken();
    const isLeak = leakIntent(q);
    const answer = isLeak ? null : faqAnswer(q);
    const kind = isLeak ? "leak_detection" : "question";
    const r = db.prepare("INSERT INTO sabbak_support (access_token,kind,question,answer,status,account_id) VALUES (?,?,?,?,?,?)")
      .run(token, kind, q, answer, answer ? "replied" : "open", req.account ? req.account.id : null);
    if (!answer) {
      notifyAdmin({ type: isLeak ? "leak" : "support", title: isLeak ? "طلب كشف تسريب" : "سؤال محتاج رد",
        body: short(q, 100), ref_kind: "support", ref_id: r.lastInsertRowid });
    }
    res.json({
      ok: true, id: r.lastInsertRowid, token,
      escalated: !answer,
      answer: answer || "تم تحويل سؤالك للمسؤول وهيرد عليك",
      support_phone: "01010868406",
      notice: isLeak ? "طلب كشف التسريب بيحتاج حجز بشري — اتحول للمسؤول." : null,
    });
  });
  app.get("/api/sabbak/support", (req, res) => {
    const token = String(req.query.token || "");
    if (!token) return res.json({ ok: true, threads: [] });
    const rows = db.prepare("SELECT * FROM sabbak_support WHERE access_token=? ORDER BY id DESC").all(token);
    res.json({ ok: true, threads: rows });
  });

  // Leak-detection service request (device pinpointing, area الشعبية).
  // Goes to the admin-only escalation inbox — a booking needs a human.
  app.post("/api/sabbak/leak-detection", sabbakAccountSoft, (req, res) => {
    const b = req.body || {};
    const name = String(b.name || "").trim();
    const desc = String(b.description || "").trim();
    if (!name || !desc) return res.status(400).json({ ok: false, error: "الاسم ووصف التسريب مطلوبين" });
    const token = newToken();
    const q = `طلب كشف تسريب — ${name} — ${LEAK_AREA} — ${desc}` +
      (b.preferred_time ? ` — المعاد المناسب: ${String(b.preferred_time)}` : "");
    const r = db.prepare("INSERT INTO sabbak_support (access_token,kind,question,status,account_id) VALUES (?,?,?,?,?)")
      .run(token, "leak_detection", q, "open", req.account ? req.account.id : null);
    notifyAdmin({ type: "leak", title: "طلب كشف تسريب",
      body: short(q, 100), ref_kind: "support", ref_id: r.lastInsertRowid });
    res.json({ ok: true, id: r.lastInsertRowid, token, area: LEAK_AREA,
      notice: "تم تحويل طلبك للمسؤول وهيرد عليك" });
  });

  // Plumber demo state (Reda Ramadan only — id 2): admin-gated (Rony only).
  // A «filter tech» is any roster plumber whose free-text specialty
  // (phone_note) mentions «فلاتر» — general, never hardcoded to one id
  // (today that is علاء سلامة only; a future filter tech joins
  // automatically). General «فلاتر» requests route ONLY to them: they
  // are hidden from every other plumber's inbox and no one else may
  // offer on them. Direct filter requests belong to their plumber only
  // (the existing direct rule below).
  function isFilterTech(row) { return String(row?.phone_note || "").includes("فلاتر"); }

  // Full original portfolio titles here: this view is admin-only.
  // Inbox rule: a direct request shows ONLY to its plumber — Reda sees his
  // own direct requests plus all general (open) ones, never another
  // plumber's direct request. General «فلاتر» requests are the one
  // exception: only filter techs see them (Reda is not one).
  app.get("/api/sabbak/plumber-demo", sabbakAdmin, (req, res) => {
    const row = db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(DEMO_PLUMBER_ID);
    const open = db.prepare(`SELECT id,customer_name,job_type,area,timing,description,bathrooms,estimate_min,estimate_max,direct_plumber_id,created_at FROM sabbak_requests WHERE status='open' AND (direct_plumber_id=? OR (direct_plumber_id IS NULL${isFilterTech(row) ? "" : " AND job_type != 'filters'"})) ORDER BY id DESC`).all(DEMO_PLUMBER_ID);
    const bookings = db.prepare(`SELECT b.*, p.name AS plumber_name FROM sabbak_bookings b JOIN sabbak_plumbers p ON p.id=b.plumber_id WHERE b.plumber_id=? ORDER BY b.id DESC`).all(DEMO_PLUMBER_ID);
    const myOffers = db.prepare(`SELECT o.*, r.customer_name, r.job_type, r.area FROM sabbak_offers o
      JOIN sabbak_requests r ON r.id=o.request_id WHERE o.plumber_id=? ORDER BY o.id DESC`).all(DEMO_PLUMBER_ID);
    for (const o of myOffers)
      o.questions = db.prepare("SELECT * FROM sabbak_questions WHERE offer_id=? ORDER BY id").all(o.id);
    let jadPoints = null;
    try {
      const u = db.prepare("SELECT points FROM users WHERE role='technician' AND name LIKE '%رضا رمضان%'").get();
      if (u) jadPoints = u.points;
    } catch {}
    res.json({
      ok: true,
      plumber: publicPlumber(row, true, true),
      open_requests: open.map(r => ({ ...r, job_type_label: JOB_TYPES[r.job_type] })),
      my_offers: myOffers.map(o => ({ ...o, job_type_label: JOB_TYPES[o.job_type] })),
      bookings: bookings.map(b => ({ ...b, job_type_label: JOB_TYPES[b.job_type], certificate: certificateForBooking(b.id) })),
      jad_points: jadPoints,
    });
  });

  // ---------------------------------------------------------- ACCOUNTS
  // Customer register/login + plumber claim. Identity key = phone
  // (last 9 digits). A customer account owns «طلباتي»; a plumber account
  // is a claim on a roster profile (phone must match the roster phone).
  // Register/login accept the client's anonymous tokens and link those
  // rows to the account — the token IS the ownership proof.
  app.post("/api/sabbak/auth/register", (req, res) => {
    const b = req.body || {};
    const name = String(b.name || "").trim();
    const key = phoneKey(b.phone);
    const pw = String(b.password || "");
    if (name.length < 2) return res.status(400).json({ ok: false, error: "اكتب اسمك" });
    if (!key) return res.status(400).json({ ok: false, error: "اكتب تليفون صحيح (11 رقم)" });
    if (pw.length < 6) return res.status(400).json({ ok: false, error: "كلمة المرور 6 حروف على الأقل" });
    const dup = db.prepare("SELECT id FROM sabbak_accounts WHERE phone_key=? AND role='customer'").get(key);
    if (dup) return res.status(400).json({ ok: false, error: "التليفون ده مسجّل قبل كده — سجّل دخول" });
    const salt = crypto.randomBytes(16).toString("hex");
    const r = db.prepare("INSERT INTO sabbak_accounts (role,name,phone,phone_key,password_hash,salt) VALUES ('customer',?,?,?,?,?)")
      .run(name, normPhone(b.phone), key, hashAccountPw(pw, salt), salt);
    const linked = linkTokensToAccount(r.lastInsertRowid, b.tokens);
    const token = newAccountSession(r.lastInsertRowid);
    const a = db.prepare("SELECT * FROM sabbak_accounts WHERE id=?").get(r.lastInsertRowid);
    res.json({ ok: true, token, linked, account: publicAccount(a) });
  });
  app.post("/api/sabbak/auth/login", (req, res) => {
    const b = req.body || {};
    const key = phoneKey(b.phone);
    const pw = String(b.password || "");
    if (!key || !pw) return res.status(401).json({ ok: false, error: "التليفون أو كلمة المرور غلط" });
    const role = String(b.role || "");
    let accounts = [];
    if (role === "customer" || role === "plumber") {
      accounts = db.prepare("SELECT * FROM sabbak_accounts WHERE phone_key=? AND role=?").all(key, role);
    } else {
      accounts = db.prepare("SELECT * FROM sabbak_accounts WHERE phone_key=?").all(key);
      if (accounts.length > 1)
        return res.status(409).json({ ok: false, error: "التليفون ده ليه حسابين — اختار: عميل ولا سباك", roles: accounts.map(a => a.role) });
    }
    const a = accounts[0];
    if (!a || a.status !== "active" || hashAccountPw(pw, a.salt) !== a.password_hash)
      return res.status(401).json({ ok: false, error: "التليفون أو كلمة المرور غلط" });
    const linked = linkTokensToAccount(a.id, b.tokens);
    const token = newAccountSession(a.id);
    res.json({ ok: true, token, linked, account: publicAccount(a) });
  });
  // A roster plumber claims his profile: phone must match the roster
  // phone (last 9 digits) and the profile must not be claimed yet. The
  // account name comes from the roster (source of truth), not the client.
  app.post("/api/sabbak/auth/plumber-claim", (req, res) => {
    const b = req.body || {};
    const key = phoneKey(b.phone);
    const pw = String(b.password || "");
    if (!key) return res.status(400).json({ ok: false, error: "اكتب تليفون صحيح (11 رقم)" });
    if (pw.length < 6) return res.status(400).json({ ok: false, error: "كلمة المرور 6 حروف على الأقل" });
    const roster = db.prepare("SELECT * FROM sabbak_plumbers WHERE phone IS NOT NULL AND phone != ''").all();
    const pl = roster.find(p => phoneKey(p.phone) === key);
    if (!pl) return res.status(404).json({ ok: false, error: "التليفون ده مش في قايمة السباكين — ابعت طلب انضمام من الرئيسية" });
    const dup = db.prepare("SELECT id FROM sabbak_accounts WHERE plumber_id=?").get(pl.id);
    if (dup) return res.status(400).json({ ok: false, error: "الملف ده متفعل قبل كده — سجّل دخول" });
    const salt = crypto.randomBytes(16).toString("hex");
    const r = db.prepare("INSERT INTO sabbak_accounts (role,name,phone,phone_key,password_hash,salt,plumber_id) VALUES ('plumber',?,?,?,?,?,?)")
      .run(pl.name, normPhone(pl.phone), key, hashAccountPw(pw, salt), salt, pl.id);
    const token = newAccountSession(r.lastInsertRowid);
    const a = db.prepare("SELECT * FROM sabbak_accounts WHERE id=?").get(r.lastInsertRowid);
    res.json({ ok: true, token, linked: 0, account: publicAccount(a) });
  });
  app.post("/api/sabbak/auth/logout", sabbakAccount, (req, res) => {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : null;
    if (token) db.prepare("DELETE FROM sabbak_sessions WHERE token=?").run(token);
    res.json({ ok: true });
  });
  app.get("/api/sabbak/auth/me", sabbakAccount, (req, res) => {
    let unread = 0;
    if (req.account.role === "plumber" && req.account.plumber_id) {
      unread = db.prepare("SELECT COUNT(*) c FROM sabbak_notifications WHERE audience='plumber' AND plumber_id=? AND is_read=0").get(req.account.plumber_id).c;
    }
    res.json({ ok: true, account: publicAccount(req.account), unread_notifications: unread });
  });

  // Logged-in customer's own requests/bookings (account-scoped — same
  // shape as the token-scoped public reads, so the client merges them).
  function enrichRequests(rows) {
    return rows.map(rq => {
      const dp = rq.direct_plumber_id ? db.prepare("SELECT name FROM sabbak_plumbers WHERE id=?").get(rq.direct_plumber_id) : null;
      const offers = db.prepare("SELECT o.*, p.name AS plumber_name, p.badge FROM sabbak_offers o JOIN sabbak_plumbers p ON p.id=o.plumber_id WHERE o.request_id=? ORDER BY CASE WHEN o.price IS NULL THEN 1 ELSE 0 END, o.price ASC, o.id").all(rq.id)
        .map(o => ({
          ...o, plumber_name: o.plumber_name, badge: o.badge,
          questions: db.prepare("SELECT * FROM sabbak_questions WHERE offer_id=? ORDER BY id").all(o.id),
        }));
      return { ...rq, direct_plumber_name: dp ? dp.name : null, job_type_label: JOB_TYPES[rq.job_type], offers };
    });
  }
  app.get("/api/sabbak/me/requests", sabbakAccount, (req, res) => {
    const rows = db.prepare("SELECT * FROM sabbak_requests WHERE account_id=? ORDER BY id DESC").all(req.account.id);
    res.json({ ok: true, requests: enrichRequests(rows) });
  });
  app.get("/api/sabbak/me/bookings", sabbakAccount, (req, res) => {
    const rows = db.prepare(`SELECT b.*, p.name AS plumber_name, p.badge FROM sabbak_bookings b
      JOIN sabbak_plumbers p ON p.id=b.plumber_id WHERE b.account_id=? ORDER BY b.id DESC`).all(req.account.id);
    res.json({ ok: true, bookings: rows.map(r => ({ ...r, job_type_label: JOB_TYPES[r.job_type], certificate: certificateForBooking(r.id) })) });
  });

  // Real plumber workspace — the account's own inbox, offers, bookings,
  // points. A plumber sees ONLY his own data (no roster, no other
  // plumber, no office). Same shape as the admin demo, scoped by account.
  app.get("/api/sabbak/plumber/me", sabbakAccount, (req, res) => {
    if (req.account.role !== "plumber" || !req.account.plumber_id)
      return res.status(403).json({ ok: false, error: "الحساب ده مش حساب سباك" });
    const row = db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(req.account.plumber_id);
    if (!row) return res.status(404).json({ ok: false, error: "الملف غير موجود" });
    const pid = row.id;
    const open = db.prepare(`SELECT id,customer_name,job_type,area,timing,description,bathrooms,estimate_min,estimate_max,direct_plumber_id,created_at FROM sabbak_requests WHERE status='open' AND (direct_plumber_id=? OR (direct_plumber_id IS NULL${isFilterTech(row) ? "" : " AND job_type != 'filters'"})) ORDER BY id DESC`).all(pid);
    const bookings = db.prepare(`SELECT b.*, p.name AS plumber_name FROM sabbak_bookings b JOIN sabbak_plumbers p ON p.id=b.plumber_id WHERE b.plumber_id=? ORDER BY b.id DESC`).all(pid);
    const myOffers = db.prepare(`SELECT o.*, r.customer_name, r.job_type, r.area FROM sabbak_offers o
      JOIN sabbak_requests r ON r.id=o.request_id WHERE o.plumber_id=? ORDER BY o.id DESC`).all(pid);
    for (const o of myOffers)
      o.questions = db.prepare("SELECT * FROM sabbak_questions WHERE offer_id=? ORDER BY id").all(o.id);
    let jadPoints = null;
    try {
      const key = phoneKey(row.phone);
      const techs = db.prepare("SELECT points, phone, name FROM users WHERE role='technician'").all();
      const u = techs.find(t => (key && phoneKey(t.phone) === key) || String(t.name || "").includes(row.name.replace(" سباك", "")));
      if (u) jadPoints = u.points;
    } catch {}
    const unread = db.prepare("SELECT COUNT(*) c FROM sabbak_notifications WHERE audience='plumber' AND plumber_id=? AND is_read=0").get(pid).c;
    res.json({
      ok: true,
      plumber: publicPlumber(row, true, true),
      open_requests: open.map(r => ({ ...r, job_type_label: JOB_TYPES[r.job_type] })),
      my_offers: myOffers.map(o => ({ ...o, job_type_label: JOB_TYPES[o.job_type] })),
      bookings: bookings.map(b => ({ ...b, job_type_label: JOB_TYPES[b.job_type], certificate: certificateForBooking(b.id) })),
      jad_points: jadPoints,
      unread_notifications: unread,
    });
  });
  app.get("/api/sabbak/plumber/notifications", sabbakAccount, (req, res) => {
    if (req.account.role !== "plumber" || !req.account.plumber_id)
      return res.status(403).json({ ok: false, error: "الحساب ده مش حساب سباك" });
    const rows = db.prepare("SELECT * FROM sabbak_notifications WHERE audience='plumber' AND plumber_id=? ORDER BY id DESC LIMIT 100").all(req.account.plumber_id);
    const unread = db.prepare("SELECT COUNT(*) c FROM sabbak_notifications WHERE audience='plumber' AND plumber_id=? AND is_read=0").get(req.account.plumber_id).c;
    res.json({ ok: true, unread, notifications: rows.map(notifRow) });
  });
  app.post("/api/sabbak/plumber/notifications/:id/read", sabbakAccount, (req, res) => {
    if (req.account.role !== "plumber" || !req.account.plumber_id)
      return res.status(403).json({ ok: false, error: "الحساب ده مش حساب سباك" });
    db.prepare("UPDATE sabbak_notifications SET is_read=1 WHERE id=? AND audience='plumber' AND plumber_id=?").run(req.params.id, req.account.plumber_id);
    res.json({ ok: true });
  });
  app.post("/api/sabbak/plumber/notifications/read-all", sabbakAccount, (req, res) => {
    if (req.account.role !== "plumber" || !req.account.plumber_id)
      return res.status(403).json({ ok: false, error: "الحساب ده مش حساب سباك" });
    db.prepare("UPDATE sabbak_notifications SET is_read=1 WHERE audience='plumber' AND plumber_id=? AND is_read=0").run(req.account.plumber_id);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------- ADMIN routes
  // Admin password check. Precedence: DB setting (scrypt hash set by the
  // phone-verified reset) > env SABBAK_ADMIN_PASSWORD (SHA-256) > code
  // constant (SHA-256). Once a reset has stored a DB hash, the env value
  // and the old constant no longer unlock anything.
  function adminPasswordMatches(pw) {
    const row = db.prepare("SELECT value FROM sabbak_settings WHERE key='admin_password_hash'").get();
    if (row && row.value) {
      const parts = String(row.value).split(":");
      if (parts.length !== 2) return false;
      return hashAccountPw(pw, parts[0]) === parts[1];
    }
    if (process.env.SABBAK_ADMIN_PASSWORD) return hashPw(pw) === hashPw(process.env.SABBAK_ADMIN_PASSWORD);
    return hashPw(pw) === ADMIN_PASSWORD_HASH;
  }

  // Hidden-entry unlock: password verified server-side by hash only.
  app.post("/api/sabbak/admin/unlock", (req, res) => {
    if (!adminPasswordMatches((req.body || {}).password))
      return res.status(401).json({ ok: false, error: "كلمة المرور غير صحيحة" });
    const token = newToken() + newToken();
    db.prepare("INSERT INTO sabbak_admin_sessions (token,expires_at) VALUES (?,datetime('now','+12 hours'))").run(token);
    res.json({ ok: true, token });
  });
  app.post("/api/sabbak/admin/lock", sabbakAdmin, (req, res) => {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : null;
    if (token) db.prepare("DELETE FROM sabbak_admin_sessions WHERE token=?").run(token);
    res.json({ ok: true });
  });

  // Phone-verified admin password reset (Rony 2026-12-09: forgot the
  // hidden-entry password — «عاوز زرار اعادة تعيين وعين تورينى الباص ورد»).
  // The phone must match the Jad «admin» user's REGISTERED phone (last 9
  // digits — the same source Jad's own user reset uses); the phone is
  // never hardcoded anywhere. Every failure returns ONE generic error —
  // it never says whether the phone or the password was wrong, and never
  // reveals the registered phone. Max 5 failed attempts per hour per IP.
  // On success the new password is stored as a scrypt hash in
  // sabbak_settings (precedence: DB > env > constant, so the reset wins
  // even if SABBAK_ADMIN_PASSWORD is set), ALL admin sessions are
  // invalidated, and the reset is audit-logged (masked phone only).
  // LIMIT (stated plainly): phone-only verification — anyone holding
  // Rony's registered number could use this reset. Mitigations here are
  // the rate limit, the session invalidation and the audit log; a
  // Telegram-code second factor is a possible later step, not this build.
  app.post("/api/sabbak/admin/reset-password", (req, res) => {
    const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0] || req.ip || "").trim() || "unknown";
    const fails = db.prepare("SELECT COUNT(*) c FROM sabbak_admin_reset_attempts WHERE ip=? AND created_at > datetime('now','-1 hour')").get(ip).c;
    if (fails >= 5) return res.status(429).json({ ok: false, error: "البيانات غير صحيحة" });
    const fail = () => {
      db.prepare("INSERT INTO sabbak_admin_reset_attempts (ip) VALUES (?)").run(ip);
      return res.status(401).json({ ok: false, error: "البيانات غير صحيحة" });
    };
    const { phone, password, confirm } = req.body || {};
    // Password-format problems are the user's own typed input — safe to
    // name them; the phone is never mentioned in any error here.
    if (!password || String(password).length < 6 || String(password) !== String(confirm || ""))
      return res.status(400).json({ ok: false, error: "كلمة المرور الجديدة 6 أحرف على الأقل ولازم تتطابق في الخانتين" });
    const key = phoneKey(phone);
    if (!key) return fail();
    const admin = db.prepare("SELECT phone FROM users WHERE username='admin' AND role='admin'").get();
    const stored = admin ? phoneKey(admin.phone) : null;
    if (!stored || stored !== key) return fail();
    const salt = crypto.randomBytes(16).toString("hex");
    const value = salt + ":" + hashAccountPw(password, salt);
    db.prepare("INSERT OR REPLACE INTO sabbak_settings (key,value,updated_at) VALUES ('admin_password_hash',?,datetime('now'))").run(value);
    db.prepare("DELETE FROM sabbak_admin_sessions").run();
    db.prepare("INSERT INTO sabbak_admin_audit (action,phone_masked) VALUES ('admin_password_reset',?)").run(maskPhone(phone));
    return res.json({ ok: true });
  });

  app.get("/api/sabbak/admin/overview", sabbakAdmin, (req, res) => {
    let jadTotals = null;
    try { jadTotals = buildReportData().totals; } catch {}
    res.json({
      ok: true,
      office_title: "مكتب جاد ثيرم",
      counts: {
        plumbers: db.prepare("SELECT COUNT(*) c FROM sabbak_plumbers").get().c,
        visible_plumbers: db.prepare("SELECT COUNT(*) c FROM sabbak_plumbers WHERE visible=1").get().c,
        hidden_plumbers: db.prepare("SELECT COUNT(*) c FROM sabbak_plumbers WHERE visible=0").get().c,
        jad_core: db.prepare("SELECT COUNT(*) c FROM sabbak_plumbers WHERE jad_core=1").get().c,
        approved_plumbers: db.prepare("SELECT COUNT(*) c FROM sabbak_plumbers WHERE badge='approved'").get().c,
        portfolio_photos: db.prepare("SELECT COUNT(*) c FROM sabbak_portfolio").get().c,
        open_requests: db.prepare("SELECT COUNT(*) c FROM sabbak_requests WHERE status='open'").get().c,
        bookings: db.prepare("SELECT COUNT(*) c FROM sabbak_bookings").get().c,
        pending_applications: db.prepare("SELECT COUNT(*) c FROM sabbak_applications WHERE status='pending'").get().c,
        pending_photos: db.prepare("SELECT COUNT(*) c FROM sabbak_work_photos WHERE status='pending'").get().c,
        open_support: db.prepare("SELECT COUNT(*) c FROM sabbak_support WHERE status='open'").get().c,
        open_leak_requests: db.prepare("SELECT COUNT(*) c FROM sabbak_support WHERE status='open' AND kind='leak_detection'").get().c,
        open_tasks: db.prepare("SELECT COUNT(*) c FROM sabbak_office_tasks WHERE status='open'").get().c,
        accounts: db.prepare("SELECT COUNT(*) c FROM sabbak_accounts").get().c,
        customer_accounts: db.prepare("SELECT COUNT(*) c FROM sabbak_accounts WHERE role='customer'").get().c,
        plumber_accounts: db.prepare("SELECT COUNT(*) c FROM sabbak_accounts WHERE role='plumber'").get().c,
        unread_notifications: db.prepare("SELECT COUNT(*) c FROM sabbak_notifications WHERE audience='admin' AND is_read=0").get().c,
      },
      hunt: { targets: 0, note: "بانتظار أول قائمة أهداف", incoming_orders: 0, prepared_activity: 0 },
      jad_totals: jadTotals,
      figures: OFFICE_FIGURES,
    });
  });

  // Admin notification center (Rony 2026-12-09 10:23): bell + unread
  // count + newest-first list. Each row carries type + Arabic text + a
  // ref into the admin view (request/job/plumber/application/photo/inbox).
  app.get("/api/sabbak/admin/notifications", sabbakAdmin, (req, res) => {
    const rows = db.prepare("SELECT * FROM sabbak_notifications WHERE audience='admin' ORDER BY id DESC LIMIT 100").all();
    const unread = db.prepare("SELECT COUNT(*) c FROM sabbak_notifications WHERE audience='admin' AND is_read=0").get().c;
    res.json({ ok: true, unread, notifications: rows.map(notifRow) });
  });
  app.post("/api/sabbak/admin/notifications/:id/read", sabbakAdmin, (req, res) => {
    db.prepare("UPDATE sabbak_notifications SET is_read=1 WHERE id=? AND audience='admin'").run(req.params.id);
    res.json({ ok: true });
  });
  app.post("/api/sabbak/admin/notifications/read-all", sabbakAdmin, (req, res) => {
    db.prepare("UPDATE sabbak_notifications SET is_read=1 WHERE audience='admin' AND is_read=0").run();
    res.json({ ok: true });
  });

  // Telegram push test (Rony 2026-12-09 17:26 «تمام ابنيه»): sends one
  // ping to the admin so the BotFather-token + chat-id wiring can be
  // verified WITHOUT creating a fake job in the live DB. Admin-only.
  // configured=false when the env vars are missing (live until Rony adds
  // them in Railway); sent=false when Telegram itself refuses the send.
  app.post("/api/sabbak/admin/test-telegram", sabbakAdmin, async (req, res) => {
    const configured = !!(process.env.SABBAK_TELEGRAM_BOT_TOKEN && process.env.SABBAK_TELEGRAM_ADMIN_CHAT_ID);
    const sent = await sendTelegramAdmin("تم ربط تنبيهات سباكك ✅");
    res.json({ ok: true, configured, sent });
  });

  // Admin account management: read-only list + disable/enable + delete.
  // Passwords are hashed and never returned; no password reset here
  // (the Jad app has its own phone-verified admin reset — out of scope).
  // Delete also unlinks the account's rows (they fall back to token access).
  app.get("/api/sabbak/admin/accounts", sabbakAdmin, (req, res) => {
    const rows = db.prepare(`SELECT a.*, p.name AS plumber_name FROM sabbak_accounts a
      LEFT JOIN sabbak_plumbers p ON p.id=a.plumber_id ORDER BY a.id DESC`).all();
    res.json({
      ok: true,
      accounts: rows.map(a => ({ ...publicAccount(a), plumber_name: a.plumber_name || null, last_login_at: a.last_login_at || null })),
    });
  });
  app.post("/api/sabbak/admin/accounts/:id/status", sabbakAdmin, (req, res) => {
    const a = db.prepare("SELECT * FROM sabbak_accounts WHERE id=?").get(req.params.id);
    if (!a) return res.status(404).json({ ok: false, error: "الحساب غير موجود" });
    const st = String((req.body || {}).status || "");
    if (!["active", "disabled"].includes(st)) return res.status(400).json({ ok: false, error: "حالة غير صحيحة" });
    db.prepare("UPDATE sabbak_accounts SET status=? WHERE id=?").run(st, a.id);
    if (st === "disabled") db.prepare("DELETE FROM sabbak_sessions WHERE account_id=?").run(a.id);
    res.json({ ok: true });
  });
  app.delete("/api/sabbak/admin/accounts/:id", sabbakAdmin, (req, res) => {
    const a = db.prepare("SELECT * FROM sabbak_accounts WHERE id=?").get(req.params.id);
    if (!a) return res.status(404).json({ ok: false, error: "الحساب غير موجود" });
    db.prepare("DELETE FROM sabbak_sessions WHERE account_id=?").run(a.id);
    db.prepare("UPDATE sabbak_requests SET account_id=NULL WHERE account_id=?").run(a.id);
    db.prepare("UPDATE sabbak_bookings SET account_id=NULL WHERE account_id=?").run(a.id);
    db.prepare("UPDATE sabbak_support SET account_id=NULL WHERE account_id=?").run(a.id);
    db.prepare("DELETE FROM sabbak_accounts WHERE id=?").run(a.id);
    res.json({ ok: true });
  });

  // All job requests, incl. direct ones (with the addressed plumber's name)
  // — admin only. This is how Rony sees a direct request: the public
  // open-requests list never shows it, and the demo inbox only shows the
  // requests addressed to Reda (or general ones).
  app.get("/api/sabbak/admin/requests", sabbakAdmin, (req, res) => {
    const rows = db.prepare(`SELECT r.*, p.name AS direct_plumber_name FROM sabbak_requests r
      LEFT JOIN sabbak_plumbers p ON p.id=r.direct_plumber_id ORDER BY r.id DESC`).all();
    res.json({
      ok: true,
      requests: rows.map(r => ({
        ...r, job_type_label: JOB_TYPES[r.job_type],
        offers_count: db.prepare("SELECT COUNT(*) c FROM sabbak_offers WHERE request_id=?").get(r.id).c,
      })),
    });
  });

  // Full plumber data (incl. real phones + visibility/core flags) — admin only.
  app.get("/api/sabbak/admin/plumbers", sabbakAdmin, (req, res) => {
    const rows = db.prepare(`SELECT p.*,
      (SELECT COUNT(*) FROM sabbak_portfolio WHERE plumber_id=p.id) AS photos_count
      FROM sabbak_plumbers p ORDER BY p.jad_core DESC, p.visible DESC, p.id`).all();
    res.json({ ok: true, plumbers: rows });
  });

  // Toggle a plumber's visibility / Jad-core mark — admin only.
  // jad_core is capped at 10 (Rony's rule); visible has no cap, but the launch
  // set is 20 and any change is Rony's call from the admin screen.
  app.post("/api/sabbak/admin/plumbers/:id/flags", sabbakAdmin, (req, res) => {
    const row = db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: "السباك غير موجود" });
    const b = req.body || {};
    const sets = [];
    if (b.visible !== undefined) {
      if (![0, 1, true, false].includes(b.visible)) return res.status(400).json({ ok: false, error: "قيمة ظهور غير صحيحة" });
      sets.push(["visible", b.visible ? 1 : 0]);
    }
    if (b.jad_core !== undefined) {
      if (![0, 1, true, false].includes(b.jad_core)) return res.status(400).json({ ok: false, error: "قيمة نواة غير صحيحة" });
      if (b.jad_core && !row.jad_core) {
        const n = db.prepare("SELECT COUNT(*) c FROM sabbak_plumbers WHERE jad_core=1").get().c;
        if (n >= 10) return res.status(400).json({ ok: false, error: "النواة 10 بس — شيل واحد الأول" });
      }
      sets.push(["jad_core", b.jad_core ? 1 : 0]);
    }
    if (!sets.length) return res.status(400).json({ ok: false, error: "مفيش حاجة تتغير" });
    for (const [col, v] of sets) db.prepare(`UPDATE sabbak_plumbers SET ${col}=? WHERE id=?`).run(v, row.id);
    res.json({ ok: true, plumber: db.prepare("SELECT * FROM sabbak_plumbers WHERE id=?").get(row.id) });
  });

  app.get("/api/sabbak/admin/applications", sabbakAdmin, (req, res) => {
    res.json({ ok: true, applications: db.prepare("SELECT * FROM sabbak_applications ORDER BY id DESC").all() });
  });
  app.post("/api/sabbak/admin/applications/:id/status", sabbakAdmin, (req, res) => {
    const ap = db.prepare("SELECT * FROM sabbak_applications WHERE id=?").get(req.params.id);
    if (!ap) return res.status(404).json({ ok: false, error: "الطلب غير موجود" });
    const st = String((req.body || {}).status || "");
    if (!["approved", "rejected"].includes(st)) return res.status(400).json({ ok: false, error: "حالة غير صحيحة" });
    db.prepare("UPDATE sabbak_applications SET status=? WHERE id=?").run(st, ap.id);
    if (st === "approved") {
      const exists = db.prepare("SELECT id FROM sabbak_plumbers WHERE name=?").get(ap.name);
      if (!exists) {
        // New joiners start on the bench (visible=0) until Rony promotes them.
        db.prepare("INSERT INTO sabbak_plumbers (name,phone,phone_status,phone_note,area,badge,visible,jad_core) VALUES (?,?,?,?,?,?,0,0)")
          .run(ap.name, ap.phone, "unconfirmed", "من طلب انضمام — للتأكيد", ap.area || "المحلة الكبرى", "pending");
      }
    }
    res.json({ ok: true });
  });

  app.get("/api/sabbak/admin/work-photos", sabbakAdmin, (req, res) => {
    const rows = db.prepare(`SELECT w.*, p.name AS plumber_name FROM sabbak_work_photos w
      JOIN sabbak_plumbers p ON p.id=w.plumber_id ORDER BY w.id DESC`).all();
    res.json({ ok: true, photos: rows });
  });
  app.get("/api/sabbak/admin/work-photos/:id/file", sabbakAdmin, (req, res) => {
    const w = db.prepare("SELECT * FROM sabbak_work_photos WHERE id=?").get(req.params.id);
    if (!w || !fs.existsSync(w.file_path)) return res.status(404).json({ ok: false, error: "الصورة غير موجودة" });
    res.sendFile(path.resolve(w.file_path));
  });
  app.post("/api/sabbak/admin/work-photos/:id/status", sabbakAdmin, (req, res) => {
    const w = db.prepare("SELECT * FROM sabbak_work_photos WHERE id=?").get(req.params.id);
    if (!w) return res.status(404).json({ ok: false, error: "الصورة غير موجودة" });
    const st = String((req.body || {}).status || "");
    if (!["approved", "rejected"].includes(st)) return res.status(400).json({ ok: false, error: "حالة غير صحيحة" });
    db.prepare("UPDATE sabbak_work_photos SET status=? WHERE id=?").run(st, w.id);
    if (st === "approved") {
      const pub = `/sabbak-photos/approved-${w.id}.jpg`;
      fs.copyFileSync(w.file_path, path.join(__dirname, "public", pub));
      const maxSort = db.prepare("SELECT COALESCE(MAX(sort_order),-1) m FROM sabbak_portfolio WHERE plumber_id=?").get(w.plumber_id).m;
      db.prepare("INSERT INTO sabbak_portfolio (plumber_id,job_title,photo_path,sort_order,phase,booking_id) VALUES (?,?,?,?,?,?)")
        .run(w.plumber_id, w.job_title, pub, maxSort + 1, w.phase === "before" ? "before" : "after", w.booking_id ?? null);
    }
    res.json({ ok: true });
  });

  // Warranty certificates issued by سباكك (SBK-1001…) — admin only.
  app.get("/api/sabbak/admin/certificates", sabbakAdmin, (req, res) => {
    const rows = db.prepare(`SELECT c.*, p.name AS plumber_name FROM sabbak_certificates c
      JOIN sabbak_plumbers p ON p.id=c.plumber_id ORDER BY c.id DESC`).all();
    res.json({ ok: true, certificates: rows.map(c => ({ ...c, coverage: certificateCoverage(c, c.plumber_name) })) });
  });

  // Escalation inbox (support questions + leak-detection requests).
  app.get("/api/sabbak/admin/support", sabbakAdmin, (req, res) => {
    const rows = db.prepare("SELECT * FROM sabbak_support ORDER BY id DESC").all();
    res.json({ ok: true, threads: rows });
  });
  app.post("/api/sabbak/admin/support/:id/reply", sabbakAdmin, (req, res) => {
    const th = db.prepare("SELECT * FROM sabbak_support WHERE id=?").get(req.params.id);
    if (!th) return res.status(404).json({ ok: false, error: "غير موجود" });
    const answer = String((req.body || {}).answer || "").trim();
    if (!answer) return res.status(400).json({ ok: false, error: "اكتب الرد" });
    db.prepare("UPDATE sabbak_support SET answer=?, status='replied' WHERE id=?").run(answer, th.id);
    res.json({ ok: true });
  });

  // Office tasks (5 role desks).
  app.get("/api/sabbak/admin/office-tasks", sabbakAdmin, (req, res) => {
    res.json({ ok: true, roles: OFFICE_ROLES, tasks: db.prepare("SELECT * FROM sabbak_office_tasks ORDER BY id DESC").all() });
  });
  app.post("/api/sabbak/admin/office-tasks", sabbakAdmin, (req, res) => {
    const b = req.body || {};
    if (!OFFICE_ROLES[b.role] || !String(b.title || "").trim()) return res.status(400).json({ ok: false, error: "الدور والعنوان مطلوبين" });
    const r = db.prepare("INSERT INTO sabbak_office_tasks (role,title) VALUES (?,?)").run(b.role, String(b.title).trim());
    res.json({ ok: true, id: r.lastInsertRowid });
  });
  app.post("/api/sabbak/admin/office-tasks/:id/status", sabbakAdmin, (req, res) => {
    const st = String((req.body || {}).status || "");
    if (!["open", "done"].includes(st)) return res.status(400).json({ ok: false, error: "حالة غير صحيحة" });
    db.prepare("UPDATE sabbak_office_tasks SET status=? WHERE id=?").run(st, req.params.id);
    res.json({ ok: true });
  });
  app.delete("/api/sabbak/admin/office-tasks/:id", sabbakAdmin, (req, res) => {
    db.prepare("DELETE FROM sabbak_office_tasks WHERE id=?").run(req.params.id);
    res.json({ ok: true });
  });

  // Keep the Jad-side admin panel working with the same endpoints.
  return { DEMO_PLUMBER_ID, LEAK_AREA };
}

module.exports = { initSabbak };
