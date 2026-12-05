// اختبار البحث السريع في دليل كروت السباكين (Rony 2026-12-05): اكتب أي حاجة — اسم أو
// تليفون أو اسم مستخدم أو رقم كارت — والنتائج لحظية، ورقم الكارت أول حاجة.
// يقرأ الدالتين (normDigits + cardMatchScore) من public/app.js نفسه ويختبرهما،
// فالاختبار يتحقق من الكود المشحون فعلًا، مش من نسخة.
// التشغيل: node scripts/test_card_search.mjs
import { readFileSync } from "node:fs";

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
const cardMatchScore = eval(`(${extract("cardMatchScore").replace("function cardMatchScore", "function")})`);

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`  ✅ ${name}`); }
  else { failed++; console.log(`  ❌ ${name} ${extra}`); }
}

check("أرقام عادية", normDigits("01012345678") === "01012345678");
check("صيغة +20", normDigits("+20 101 234 5678") === "201012345678");
check("أرقام عربية مشرقية", normDigits("٠١٠١٢٣٤٥٦٧٨") === "01012345678");
check("مسافات وشرطات", normDigits("0101-234 5678") === "01012345678");

const ahmed = { card_id: "GAD-C-AB12", plumber: { name: "أحمد السيد", username: "ahmed", phone: "01012345678" } };
const mohamed = { card_id: "GAD-C-CD34", plumber: { name: "محمد أحمد", username: "mohamed", phone: "01511112222" } };
check("رقم كارت كامل أولًا", cardMatchScore(ahmed, "GAD-C-AB12") === 0);
check("جزء من رقم الكارت أولًا", cardMatchScore(ahmed, "AB12") === 0);
check("اسم يبدأ بالبحث", cardMatchScore(ahmed, "أحمد") === 1);
check("تليفون (أرقام)", cardMatchScore(ahmed, "012345678") === 2);
check("تليفون بصيغة +20", cardMatchScore(ahmed, "+201012345678") === 2);
check("اسم مستخدم", cardMatchScore(ahmed, "ahmed") === 3);
check("اسم يحتوي البحث", cardMatchScore(ahmed, "السيد") === 4);
check("مفيش تطابق", cardMatchScore(ahmed, "محمد") === -1);
check("رقمين بس من التليفون لا يكفيان", cardMatchScore(ahmed, "01") === -1);
// الترتيب: اللي اسمه يبدأ بالبحث قبل اللي اسمه يحتويه
const ranked = [mohamed, ahmed].map(x => [cardMatchScore(x, "أحمد"), x]).filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]);
check("الترتيب: يبدأ بالاسم قبل يحتويه", ranked[0][1] === ahmed && ranked[1][1] === mohamed);
const byPhone = [mohamed, ahmed].map(x => [cardMatchScore(x, "01511"), x]).filter(([s]) => s >= 0);
check("بحث بالتليفون يلاقي صاحبه بس", byPhone.length === 1 && byPhone[0][1] === mohamed);
const byCode = [mohamed, ahmed].map(x => [cardMatchScore(x, "CD34"), x]).filter(([s]) => s >= 0);
check("بحث برقم الكارت يلاقي صاحبه بس", byCode.length === 1 && byCode[0][1] === mohamed);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
