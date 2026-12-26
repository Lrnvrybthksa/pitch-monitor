/* Pitch Monitor offline support.
   - The page itself: opens from the saved copy straight away, however slow the internet is, and checks for a new
     version behind the scenes. If there is one it is saved and the page is told, so it can offer "Refresh now"
     (otherwise the new version shows on the next open).
   - Everything else it loads (instrument samples, MP3 encoder, fonts, add-on libraries):
     served from the saved copy straight away and refreshed in the background.
   Nothing here touches your recordings or settings; those live in the browser's own storage. */
var CACHE = "pm-app-v1";
var CORE = ["./", "manifest.webmanifest", "pm-tap.js", "pm-words.js?v=3", "lib/WasmMediaEncoder.min.js", "lib/mp3.wasm",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
var HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com"];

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

/* tell the page that is opening that a newer version has been saved */
function tell(id) {
  return self.clients.get(id).then(function (c) { if (c) c.postMessage({ pm: "new-version" }); });
}

function page(e) {
  return caches.open(CACHE).then(function (c) {
    return c.match("./").then(function (saved) {
      var old = saved && saved.clone();
      var net = fetch(e.request, { cache: "no-cache" }).then(function (r) {
        if (!r.ok) return r;
        var fresh = r.clone();
        if (!old) return c.put("./", fresh).then(function () { return r; });
        return Promise.all([old.text(), r.clone().text()]).then(function (t) {
          if (t[0] === t[1]) return r;
          return c.put("./", fresh).then(function () { return e.resultingClientId ? tell(e.resultingClientId) : null; }).then(function () { return r; });
        });
      });
      if (!saved) return net;
      e.waitUntil(net.catch(function () {}));
      return saved;
    });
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
    if (req.mode === "navigate") {
      if (/(\/|\/index\.html)$/.test(u.pathname)) e.respondWith(page(e));
      return;
    }
    if (u.pathname.slice(-6) === "/sw.js") return;
    e.respondWith(asset(req));
  } else if (HOSTS.indexOf(u.hostname) >= 0) {
    e.respondWith(asset(req));
  }
});
