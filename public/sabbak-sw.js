// Service worker لـ«سباكك» فقط — النطاق /sabbak.
// نطاقه /sabbak فلا يتحكم إلا في صفحات سباكك وملفاتها، ولا يلمس أي صفحة أخرى.
// الشبكة أولاً دائماً (حتى لا تُقدَّم نسخة قديمة بعد أي تحديث)،
// والكاش احتياطي عند انقطاع الشبكة فقط. طلبات الـ API لا تُخزَّن.
const CACHE = "sabbak-v1";
const CORE = ["/sabbak.html", "/sabbak.css", "/sabbak.js", "/sabbak-manifest.json",
  "/sabbak-icon-192.png", "/sabbak-icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // خارج نطاق سباكك أو طلبات API أو غير GET: لا نتدخل إطلاقاً.
  if (!url.pathname.startsWith("/sabbak") || url.pathname.startsWith("/api") || e.request.method !== "GET") return;
  // الشبكة أولاً، والكاش عند انقطاع الشبكة فقط.
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request))
  );
});
