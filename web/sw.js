/* Delta Force Tracker — service worker (Phase 5).
   Cache-first for the app shell and assets, stale-while-revalidate
   for data feeds. No third-party requests ever pass through here.
   Bump CACHE when the shell changes. */

"use strict";

var CACHE = "dft-v3";

var SHELL = [
  "./",
  "./index.html",
  "./builds.html",
  "./weapons.html",
  "./news.html",
  "./history.html",
  "./about.html",
  "./keycards.html",
  "./market.html",
  "./manifest.webmanifest",
  "./assets/css/tokens.css",
  "./assets/css/app.css",
  "./assets/js/app.js",
  "./assets/js/home.js",
  "./assets/js/builds.js",
  "./assets/js/weapons.js",
  "./assets/js/news.js",
  "./assets/js/history.js",
  "./assets/js/about.js",
  "./assets/js/keycards.js",
  "./assets/js/market.js",
  "./assets/js/map.js",
  "./assets/css/map.css",
  "./assets/leaflet/leaflet.js",
  "./assets/leaflet/leaflet.css",
  "./assets/leaflet/images/layers.png",
  "./assets/leaflet/images/layers-2x.png",
  "./assets/leaflet/images/marker-icon.png",
  "./assets/leaflet/images/marker-icon-2x.png",
  "./assets/leaflet/images/marker-shadow.png",
  "./map.html",
  "./assets/img/keycards/kc-east-mgr.webp",
  "./assets/img/keycards/kc-west-ctrl.webp",
  "./assets/img/keycards/kc-west-mon.webp",
  "./assets/img/keycards/kc-equip.webp",
  "./assets/img/keycards/kc-west-inf.webp",
  "./assets/img/keycards/kc-east-sup.webp",
  "./assets/img/keycards/kc-sub-tech.webp",
  "./assets/img/keycards/kc-sub-dorm.webp",
  "./assets/img/keycards/kc-barracks.webp",
  "./assets/img/keycards/kc-cement-office.webp",
  "./assets/img/keycards/kc-cement-dorm.webp",
  "./assets/img/keycards/kc-ticket.webp",
  "./assets/img/keycards/kc-vip.webp",
  "./assets/img/keycards/kc-underground.webp",
  "./assets/img/keycards/kc-david.webp",
  "./assets/img/keycards/kc-saeed.webp",
  "./assets/img/keycards/kc-d1.webp",
  "./assets/img/keycards/kc-d2.webp",
  "./assets/img/keycards/kc-d3.webp",
  "./assets/icons/icons.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./i18n/fa.json",
  "./i18n/en.json"
];

function isDataRequest(url) {
  return url.pathname.indexOf("/data/") !== -1
    || url.pathname.indexOf("/feeds/") !== -1;
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never cache third parties

  if (isDataRequest(url)) {
    // Stale-while-revalidate: answer from cache immediately, refresh behind.
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(req).then(function (cached) {
          var network = fetch(req).then(function (res) {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          }).catch(function () { return cached; });
          return cached || network;
        });
      })
    );
    return;
  }

  // Cache-first for the shell and assets; network fills the cache.
  event.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) return cached;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () {
        // Offline navigation with nothing cached: fall back to the home page.
        if (req.mode === "navigate") return caches.match("./index.html");
        return new Response("", { status: 504, statusText: "Offline" });
      });
    })
  );
});
