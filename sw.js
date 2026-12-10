/* كنزاوي: عامل الخدمة، بيخلي المتجر يفتح من غير نت */
var CACHE = "kanzawy-v54";
var SHELL = [
  "/", "/index.html", "/manifest.webmanifest",
  "/assets/style.css", "/assets/app.js", "/assets/products.js", "/assets/shipping.js",
  "/assets/status.js", "/assets/bundles.js", "/assets/db.js", "/assets/pwa.js",
  "/assets/favicon-32.png", "/assets/favicon-48.png", "/assets/placeholder.svg",
  "/assets/icon-192.png", "/assets/icon-512.png", "/assets/icon-maskable-512.png",
  "/assets/brand-lockup.png", "/assets/brand-lockup-sm.png", "/assets/brand-mark.png",
  "/assets/vendor/leaflet/leaflet.js", "/assets/vendor/leaflet/leaflet.css",
  "/assets/vendor/leaflet/images/marker-icon.png", "/assets/vendor/leaflet/images/marker-icon-2x.png",
  "/assets/vendor/leaflet/images/marker-shadow.png", "/assets/vendor/leaflet/images/layers.png",
  "/assets/vendor/leaflet/images/layers-2x.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: "reload" })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;   /* قاعدة الطلبات على سيرفر تاني: بتروح للنت على طول */

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put("/index.html", copy); });
        return res;
      }).catch(function () {
        return caches.match("/index.html").then(function (r) {
          return r || new Response("<h1>مفيش نت</h1>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
        });
      })
    );
    return;
  }

  /* الكاش الأول للسرعة، والتحديث من النت في الخلفية (stale-while-revalidate) */
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        }
        return res;
      }).catch(function () {
        return hit || caches.match("/assets/placeholder.svg");
      });
      return hit || net;
    })
  );
});
