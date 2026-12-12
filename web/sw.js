/* Delta Force Tracker — service worker (Phase 5).
   Cache-first for the app shell and assets, stale-while-revalidate
   for data feeds. Background-music MP3s (Fixes 6) are NOT precached:
   they are runtime-cached on first fetch, so the playlist also works
   offline after one play. No third-party requests ever pass through
   here. Bump CACHE when the shell changes — except that Fixes 7 only
   ADDS files to the shell (search page, search scripts, search
   index): the sw.js byte change itself triggers a service-worker
   update whose install re-runs addAll into the existing dft-v8
   cache, so the new entries land there without a bump. Photo
   batch: the 9 new operator renders join the precache (parity
   with the existing 27); boss photos and the og-image are
   runtime-cached on first fetch, not precached. Mockup-13
   identity: cache bumped to dft-v11 and the six map banners join
   the precache — the home hero slider needs them offline.
   Big-move (2026-12-12): seamless music + all-rights-reserved
   license + approved Telegram news + Warfare skeleton (hub + 14
   typographic map pages) + assistant model wiring (disabled);
   cache bumped to dft-v14 so phones drop the dft-v11/v12 shell
   that cut the music on navigation. */

"use strict";

var CACHE = "dft-v14";

var SHELL = [
  "./",
  "./index.html",
  "./builds.html",
  "./weapons.html",
  "./news.html",
  "./assistant.html",
  "./history.html",
  "./about.html",
  "./keycards.html",
  "./codes.html",
  "./search.html",
  "./operations.html",
  "./warfare.html",
  "./warfare-zenith-port.html",
  "./warfare-ascension.html",
  "./warfare-trench-lines.html",
  "./warfare-threshold.html",
  "./warfare-shafted.html",
  "./warfare-the-mog.html",
  "./warfare-coliseum.html",
  "./warfare-monument.html",
  "./warfare-cyclone.html",
  "./warfare-fault.html",
  "./warfare-trainwreck.html",
  "./warfare-knife-edge.html",
  "./warfare-aftershock.html",
  "./warfare-cracked.html",
  "./ops-zero-dam.html",
  "./ops-layali-grove.html",
  "./ops-space-city.html",
  "./ops-tide-prison.html",
  "./ops-brakkesh.html",
  "./ops-az3.html",
  "./market.html",
  "./operators.html",
  "./ammo-chart.html",
  "./fishing.html",
  "./blacksite.html",
  "./collectibles.html",
  "./crafting.html",
  "./gear.html",
  "./consumables.html",
  "./manifest.webmanifest",
  "./assets/css/tokens.css",
  "./assets/css/app.css",
  "./assets/css/assistant.css",
  "./assets/css/news.css",
  "./assets/css/warfare.css",
  "./assets/img/maps/warfare-coliseum-banner.webp",
  "./assets/js/app.js",
  "./assets/js/assistant.js",
  "./assets/js/assistant-config.js",
  "./assets/js/warfare.js",
  "./assets/js/codes.js",
  "./assets/js/codes-shared.js",
  "./assets/js/search.js",
  "./assets/js/builds.js",
  "./assets/js/weapons.js",
  "./assets/js/news.js",
  "./assets/js/history.js",
  "./assets/js/about.js",
  "./assets/js/hub.js",
  "./assets/js/wiki.js",
  "./assets/js/ops.js",
  "./assets/js/market.js",
  "./assets/js/map-engine.js",
  "./assets/js/operators.js",
  "./assets/js/ammo-chart.js",
  "./assets/js/fishing.js",
  "./assets/js/blacksite.js",
  "./assets/js/collectibles.js",
  "./assets/js/crafting.js",
  "./assets/js/gear.js",
  "./assets/js/consumables.js",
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
  "./assets/img/keycards/kc-layali-q-l0-0.webp",
  "./assets/img/keycards/kc-layali-q-l1-3.webp",
  "./assets/img/keycards/kc-layali-q-l2-3.webp",
  "./assets/img/keycards/kc-layali-q-l3-3.webp",
  "./assets/img/keycards/kc-layali-cargo-conf.webp",
  "./assets/img/keycards/kc-layali-checkpoint.webp",
  "./assets/img/keycards/kc-layali-diamonds.webp",
  "./assets/img/keycards/kc-layali-farm-admin.webp",
  "./assets/img/keycards/kc-layali-generals.webp",
  "./assets/img/keycards/kc-layali-kings-suite.webp",
  "./assets/img/keycards/kc-layali-lab-archive.webp",
  "./assets/img/keycards/kc-layali-lab-office.webp",
  "./assets/img/keycards/kc-layali-princes-suite.webp",
  "./assets/img/keycards/kc-layali-radar-conf.webp",
  "./assets/img/keycards/kc-layali-radar-control.webp",
  "./assets/img/keycards/kc-layali-radar-data.webp",
  "./assets/img/keycards/kc-layali-radar-side.webp",
  "./assets/img/keycards/kc-layali-radar-uav.webp",
  "./assets/img/keycards/kc-layali-reis-black.webp",
  "./assets/img/keycards/kc-layali-train-ticket.webp",
  "./assets/img/keycards/kc-layali-spades.webp",
  "./assets/img/keycards/kc-layali-town-diner.webp",
  "./assets/img/keycards/kc-sc-assembly-lab.webp",
  "./assets/img/keycards/kc-sc-black-chamber.webp",
  "./assets/img/keycards/kc-sc-buoyancy.webp",
  "./assets/img/keycards/kc-sc-central-3f.webp",
  "./assets/img/keycards/kc-sc-ceo-reception.webp",
  "./assets/img/keycards/kc-sc-ceo-screening.webp",
  "./assets/img/keycards/kc-sc-east-bridge.webp",
  "./assets/img/keycards/kc-sc-employee-passage.webp",
  "./assets/img/keycards/kc-sc-dorm-3.webp",
  "./assets/img/keycards/kc-sc-badge-a.webp",
  "./assets/img/keycards/kc-sc-master.webp",
  "./assets/img/keycards/kc-sc-test-core.webp",
  "./assets/img/keycards/kc-sc-test-data.webp",
  "./assets/img/keycards/kc-sc-test-glass.webp",
  "./assets/img/keycards/kc-sc-west-gate.webp",
  "./assets/img/keycards/kc-tide-bio-sample.webp",
  "./assets/img/keycards/kc-tide-cafeteria.webp",
  "./assets/img/keycards/kc-tide-ghroth.webp",
  "./assets/img/keycards/kc-tide-mannequin.webp",
  "./assets/img/keycards/kc-tide-access-1.webp",
  "./assets/img/keycards/kc-tide-access-2.webp",
  "./assets/img/keycards/kc-tide-access-3.webp",
  "./assets/img/keycards/kc-tide-interrogation.webp",
  "./assets/img/keycards/kc-tide-medical.webp",
  "./assets/img/keycards/kc-tide-server.webp",
  "./assets/img/keycards/kc-tide-master.webp",
  "./assets/img/keycards/kc-tide-top-office.webp",
  "./assets/img/keycards/kc-tide-wardens.webp",
  "./assets/img/keycards/kc-tide-warehouse.webp",
  "./assets/img/keycards/kc-tide-water-level.webp",
  "./assets/img/keycards/kc-brak-bio-data.webp",
  "./assets/img/keycards/kc-brak-master.webp",
  "./assets/img/keycards/kc-brak-ceo-conf.webp",
  "./assets/img/keycards/kc-brak-east-bedroom.webp",
  "./assets/img/keycards/kc-brak-hotel-dining.webp",
  "./assets/img/keycards/kc-brak-hotel-break.webp",
  "./assets/img/keycards/kc-brak-interrogation-1.webp",
  "./assets/img/keycards/kc-brak-medical-conf.webp",
  "./assets/img/keycards/kc-brak-museum-abandoned.webp",
  "./assets/img/keycards/kc-brak-museum-suite.webp",
  "./assets/img/keycards/kc-brak-museum-surv.webp",
  "./assets/img/keycards/kc-brak-power-access.webp",
  "./assets/img/keycards/kc-brak-ocean-hall.webp",
  "./assets/img/keycards/kc-brak-bath-diner.webp",
  "./assets/img/keycards/kc-brak-bath-vip.webp",
  "./assets/img/keycards/kc-brak-outpatient.webp",
  "./assets/img/keycards/kc-brak-relink.webp",
  "./assets/img/keycards/kc-brak-vault.webp",
  "./assets/img/keycards/kc-brak-west-bedroom.webp",
  "./assets/img/keycards/kc-az3-master.webp",
  "./assets/img/keycards/kc-az3-h1000.webp",
  "./assets/img/keycards/kc-az3-pwr-server.webp",
  "./assets/img/keycards/kc-az3-railway.webp",
  "./assets/img/keycards/kc-az3-reactor-core.webp",
  "./assets/img/keycards/kc-az3-spent-server.webp",
  "./assets/img/keycards/kc-az3-stellarator.webp",
  "./assets/img/keycards/kc-az3-tokamak.webp",
  "./assets/img/keycards/kc-az3-turbine.webp",
  "./assets/img/keycards/kc-master.webp",
  "./assets/img/keycards/kc-emergency-access.webp",
  "./assets/img/operators/d-wolf.webp",
  "./assets/img/operators/vyron.webp",
  "./assets/img/operators/nox.webp",
  "./assets/img/operators/stinger.webp",
  "./assets/img/operators/shepherd.webp",
  "./assets/img/operators/sineva.webp",
  "./assets/img/operators/uluru.webp",
  "./assets/img/operators/hackclaw.webp",
  "./assets/img/operators/luna.webp",
  "./assets/img/operators/gizmo.webp",
  "./assets/img/operators/martelo.webp",
  "./assets/img/operators/morse.webp",
  "./assets/img/operators/n-two.webp",
  "./assets/img/operators/raptor.webp",
  "./assets/img/operators/toxik.webp",
  "./assets/img/operators/vlinder.webp",
  "./assets/img/operators/tempest.webp",
  "./assets/img/operators/rover.webp",
  "./assets/img/operators/d-wolf-head.webp",
  "./assets/img/operators/gizmo-head.webp",
  "./assets/img/operators/hackclaw-head.webp",
  "./assets/img/operators/luna-head.webp",
  "./assets/img/operators/martelo-head.webp",
  "./assets/img/operators/morse-head.webp",
  "./assets/img/operators/n-two-head.webp",
  "./assets/img/operators/nox-head.webp",
  "./assets/img/operators/raptor-head.webp",
  "./assets/img/operators/rover-head.webp",
  "./assets/img/operators/shepherd-head.webp",
  "./assets/img/operators/sineva-head.webp",
  "./assets/img/operators/stinger-head.webp",
  "./assets/img/operators/tempest-head.webp",
  "./assets/img/operators/toxik-head.webp",
  "./assets/img/operators/uluru-head.webp",
  "./assets/img/operators/vlinder-head.webp",
  "./assets/img/operators/vyron-head.webp",
  "./assets/img/maps/zero-dam-banner.webp",
  "./assets/img/maps/layali-grove-banner.webp",
  "./assets/img/maps/space-city-banner.webp",
  "./assets/img/maps/tide-prison-banner.webp",
  "./assets/img/maps/brakkesh-banner.webp",
  "./assets/img/maps/az3-banner.webp",
  "./assets/icons/icons.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./i18n/fa.json",
  "./i18n/en.json",
  // The search index is data, not web/: it lives under data/ at the
  // site root. The "../" prefix is what makes this entry resolve in
  // BOTH layouts — on live the SW sits at /sw.js (scope /) and
  // data/ is copied to the site root by deploy-pages.yml, while in
  // the test server the SW sits at /web/sw.js (scope /web/) and
  // data/ is the repo root's data/. A ./data/ entry would
  // resolve to /web/data/ in the test server, 404, and fail the
  // whole addAll — which is exactly what broke the offline smoke
  // test (the SW never installed, so the offline reload showed no
  // codes). Keep the "../" form.
  "../data/search-index.json"
];

function isDataRequest(url) {
  return url.pathname.indexOf("/data/") !== -1
    || url.pathname.indexOf("/feeds/") !== -1;
}

/* Background music (Fixes 6): the two MP3 tracks are NOT in SHELL —
   they are fetched only when playback starts, then runtime-cached
   here so the playlist also works offline after one play. The match
   is by suffix so it works both at the repo root and under the
   GitHub Pages subpath (/delta-force-room-codes/). */
var AUDIO_TRACKS = ["assets/audio/theme.mp3", "assets/audio/theme-2.mp3"];

function isAudioRequest(url) {
  var path = url.pathname;
  return AUDIO_TRACKS.some(function (track) {
    return path.slice(-track.length) === track;
  });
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

  if (isAudioRequest(url)) {
    // Runtime cache for the music tracks: cache-first; the network
    // fills the cache on first playback.
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(req).then(function (cached) {
          if (cached) return cached;
          return fetch(req).then(function (res) {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          });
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
