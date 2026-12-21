/* Pitch Monitor offline support.
   - The page itself: always asks the network first, so a new version shows up on the next
     open. If there is no signal (or it takes too long), the saved copy is used.
   - Everything else it loads (instrument samples, MP3 encoder, fonts, add-on libraries):
     served from the saved copy straight away and refreshed in the background.
   Nothing here touches your recordings or settings; those live in the browser's own storage. */
var CACHE = "pm-app-v1";
var CORE = ["./", "manifest.webmanifest", "pm-tap.js", "lib/WasmMediaEncoder.min.js", "lib/mp3.wasm",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
var HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com"];
var WAIT = 4000;

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(CORE.map(function (u) {
      return fetch(u, { cache: "no-cache" }).then(function (r) { if (r.ok) return c.put(u, r); }).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("pm-app-") === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function page(req) {
  return caches.open(CACHE).then(function (c) {
    var net = fetch(req, { cache: "no-cache" }).then(function (r) {
      if (r.ok) c.put("./", r.clone());
      return r;
    });
    var saved = new Promise(function (res) {
      setTimeout(function () { c.match("./").then(res); }, WAIT);
    });
    var fallback = function () { return c.match("./").then(function (r) { return r || net; }); };
    // whichever comes first: the fresh page, or (after a few seconds of nothing) the saved one
    return Promise.race([net.catch(fallback), saved.then(function (r) { return r || net; })]);
  });
}

function asset(req) {
  return caches.open(CACHE).then(function (c) {
    return c.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r.ok || r.type === "opaque") c.put(req, r.clone());
        return r;
      });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    });
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  var u = new URL(req.url);
  if (u.origin === self.location.origin) {
    if (req.mode === "navigate") { e.respondWith(page(req)); return; }
    if (u.pathname.slice(-6) === "/sw.js") return;
    e.respondWith(asset(req));
  } else if (HOSTS.indexOf(u.hostname) >= 0) {
    e.respondWith(asset(req));
  }
});
