/* Delta Watch — service worker (Phase 5).
   Cache-first for the app shell and assets, stale-while-revalidate
   for data feeds. Background-music MP3s (Fixes 6) are NOT precached:
   they are runtime-cached on first fetch, so the playlist also works
   offline after one play. No third-party requests ever pass through
   here. Bump CACHE when the shell changes — except that Fixes 7 only
   ADDS files to the shell (search page, search scripts, search
   index): the sw.js byte change itself triggers a service-worker
   update whose install re-runs addAll into the existing dft-v9
   cache, so the new entries land there without a bump. Photo
   batch: the 9 new operator renders join the precache (parity
   with the existing 27); boss photos and the og-image are
   runtime-cached on first fetch, not precached. Mockup-13
   identity: cache bumped to dft-v11 and the six map banners join
   the precache — the home hero slider needs them offline.
   Big-move (2026-12-12): seamless music + all-rights-reserved
   license + approved Telegram news + Warfare skeleton (hub + 14
   typographic map pages) + assistant model wiring (enabled
   2026-12-13 via the Worker proxy); cache bumped to dft-v17 so
   phones drop the dft-v11/v12 shell that cut the music on
   navigation.
   dft-v18 (2026-12-13): the search-index precache entry is now
   layout-aware and install is resilient per entry. The old
   "../data/search-index.json" entry resolved ABOVE the live
   GitHub Pages subpath (/delta-force-room-codes/sw.js ->
   /data/search-index.json), 404'd, and the atomic cache.addAll
   rejected — the new worker never installed and phones stayed on
   the old shell. Room codes are network-first now (a stale code
   is worse than a slow one); other data stays
   stale-while-revalidate. Music lives in the separate unversioned
   dft-audio cache so shell bumps no longer throw the tracks away.
   dft-v20 (2026-12-13): chat order + model chain + quota menu.
   dft-v22 (2026-12-13): 4-layer assistant (settings panel, BYOK,
   on-device WebLLM) + CSP origins on every shell page.
   dft-v23 (2026-12-13): on-device cancel takes effect at once,
   warm tone, FreeModel BYOK preset + freemodel.in in the CSP of
   every page, specific BYOK error messages. The
   dft-v24 (2026-12-13): optional GoatCounter visit counter
   (disabled until site code set; no cookies/tracking).
   dft-v25 (2026-12-13): codes freshness badges (stale codes marked
   «قدیمی — کد امروز نیست» on cards, hero, hubs and miniapp),
   Tehran last-success time, 5-minute auto-refresh without reload,
   history past-code badges.
   dft-v26 (2026-12-13): map rotation page + home widget + timezone
   selector, builds upgrade, code-room guides + 7-day code table,
   assistant local answers for rotation/builds/code-room guides;
   rotation schedule precached via the layout-aware entry below.
   dft-v27 (2026-12-13): opaque sticky header (title no longer
   ghosts through), search result cards + page entries in index.
   dft-v29 (2026-12-13): tools page (loot profit calculator +
   marker-based route planner) joins the shell; route markers are
   the existing data/maps/*.json files, runtime-cached on fetch
   like the map pages, so no new data entries are precached.
   dft-v31 (2026-12-13): Phase 4 squad page (squad planner,
   favorites hub, honest no-push-server notifications, personal
   data backup) joins the shell; operators/keycards data stays
   runtime-cached like the wiki pages.
   dft-v30 (2026-12-13): Phase 3 assistant intelligence — map
   marker focus links (?focus=lat,lng&floor=), safe/extract/boss
   marker answers, route/gear/team suggestions, topic news
   search and in-chat build/gear comparison. The six map marker
   files load as lazy assistant extras and stay runtime-cached,
   so the precache list is unchanged.
   dft-v34 (2026-12-13): project renamed Delta Force Tracker ->
   Delta Watch (FA: دیده‌بان دلتا); brand text only, URLs and
   storage keys unchanged.
   The on-device model itself lives in WebLLM's own caches, which the
   activate cleanup below must not treat as shell caches — it
   only deletes dft-* names, so model caches survive bumps. */

"use strict";

/* dft-v35 (2026-12-13): glass-theme bugfixes — has-hero home-only
   on soft nav, opaque-enough glass header/nav, light glass tokens,
   cache-first hero codes. */
/* dft-v36 (2026-12-13): English news note i18n. */
/* dft-v37 (2026-12-14): tools hub overview (live rotation timers,
   today's codes, organized tool cards) on tools.html. */
/* dft-v38 (2026-12-15): friend-audit fixes — assistant help,
   player-facing text, map fit/controls, route stop details. */
/* dft-v39 (2026-12-15): live door-codes fallback via the Worker when
   the static feed is not today's (GitHub schedule drops events). */
/* dft-v41 (2026-12-15): live official-news fallback via the Worker
   when the static Steam feed is over 12 hours old. */
/* dft-v48 (2026-12-22, audit fixes): liquid.js runs once per
   document (no WebGL leak on soft navigation), accessible glass
   selects, light theme fixed, i18n keeps static text on failure.
   Precache now bypasses the HTTP cache (cache:"reload") so a new
   version never stores the previous deploy's bytes (GitHub Pages
   serves max-age=600), and every offline miss answers an honest
   504 instead of an undefined response. */
/* dft-v62 (2026-12-27): home v4 operations center, discovery
   chain, daily discovery and my-operation checklist. */
/* dft-v62 (2026-12-27): map loot filter fix and symmetric
   Operations/Warfare map menu on top of deepseek-three. */
/* dft-v63 (2026-12-27): Warfare map images for all 14 maps
   (Liquipedia, stored locally, credited per map page). */
var CACHE = "dft-v63";
/* Unversioned on purpose: preserved across shell bumps (activate
   keeps it), so downloaded music survives every update. */
var AUDIO_CACHE = "dft-audio";
/* Layout-aware search-index entry: live, the worker sits at the
   site root next to data/ (./data/...); in the repo/test layout it
   sits under web/ with data/ one level up (../data/...). A fixed
   "../" entry escapes the live subpath and 404s. */
var SEARCH_INDEX = self.location.pathname.indexOf("/web/") !== -1
  ? "../data/search-index.json"
  : "./data/search-index.json";
/* Same layout-aware treatment for the rotation schedule, so the
   rotation page and home widget work offline on a first visit. */
var ROTATION_DATA = self.location.pathname.indexOf("/web/") !== -1
  ? "../data/rotation.json"
  : "./data/rotation.json";

var SHELL = [
  "./",
  "./index.html",
  "./builds.html",
  "./weapons.html",
  "./news.html",
  "./assistant.html",
  "./miniapp.html",
  "./assets/js/miniapp.js",
  "./assets/css/miniapp.css",
  "./history.html",
  "./about.html",
  "./keycards.html",
  "./codes.html",
  "./rotation.html",
  "./missions.html",
  "./tools.html",
  "./community.html",
  "./squad.html",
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
  "./assets/css/liquid.css",
  "./assets/css/home-v4.css",
  "./assets/js/liquid.js",
  "./assets/js/autoupdate.js",
  "./assets/css/assistant.css",
  "./assets/css/news.css",
  "./assets/css/warfare.css",
  "./assets/img/maps/warfare-coliseum-banner.webp",
  "./assets/img/maps/warfare-zenith-port-banner.webp",
  "./assets/img/maps/warfare-ascension-banner.webp",
  "./assets/img/maps/warfare-trench-lines-banner.webp",
  "./assets/img/maps/warfare-threshold-banner.webp",
  "./assets/img/maps/warfare-shafted-banner.webp",
  "./assets/img/maps/warfare-the-mog-banner.webp",
  "./assets/img/maps/warfare-monument-banner.webp",
  "./assets/img/maps/warfare-cyclone-banner.webp",
  "./assets/img/maps/warfare-fault-banner.webp",
  "./assets/img/maps/warfare-trainwreck-banner.webp",
  "./assets/img/maps/warfare-knife-edge-banner.webp",
  "./assets/img/maps/warfare-aftershock-banner.webp",
  "./assets/img/maps/warfare-cracked-banner.webp",
  "./assets/js/analytics-config.js",
  "./assets/js/analytics.js",
  "./assets/js/app.js",
  "./assets/js/assistant.js",
  "./assets/js/assistant-config.js",
  "./assets/js/warfare.js",
  "./assets/js/codes.js",
  "./assets/js/rotation.js",
  "./assets/js/missions.js",
  "./assets/js/snapshot.js",
  "./assets/js/tools.js",
  "./assets/js/tools-hub.js",
  "./assets/js/squad.js",
  "./assets/js/codes-shared.js",
  "./assets/js/search.js",
  "./assets/js/builds.js",
  "./assets/js/weapons.js",
  "./assets/js/news.js",
  "./assets/js/history.js",
  "./assets/js/about.js",
  "./assets/js/hub.js",
  "./assets/js/wiki.js",
  "./assets/js/home-v4.js",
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
  /* v48: Warfare hub posters precached so warfare.html is complete offline (audit F9). */
  "./assets/img/maps/warfare-poster-01.webp",
  "./assets/img/maps/warfare-poster-02.webp",
  "./assets/img/maps/warfare-poster-03.webp",
  "./assets/img/maps/warfare-poster-04.webp",
  "./assets/img/maps/warfare-poster-05.webp",
  "./assets/img/maps/warfare-poster-06.webp",
  "./assets/img/maps/warfare-poster-07.webp",
  "./assets/img/maps/warfare-poster-08.webp",
  "./assets/img/maps/warfare-poster-09.webp",
  "./assets/img/maps/warfare-poster-10.webp",
  "./assets/img/maps/warfare-poster-11.webp",
  "./assets/img/maps/warfare-poster-12.webp",
  "./assets/img/maps/warfare-poster-13.webp",
  "./assets/img/maps/warfare-poster-14.webp",
  "./assets/img/maps/warfare-poster-15.webp",
  "./assets/img/maps/warfare-poster-17.webp",
  "./assets/img/maps/warfare-poster-18.webp",
  "./assets/img/maps/warfare-poster-19.webp",
  "./assets/icons/icons.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./i18n/fa.json",
  "./i18n/en.json",
  // Search index + rotation schedule: layout-aware entries
  // computed above (SEARCH_INDEX / ROTATION_DATA).
  SEARCH_INDEX,
  ROTATION_DATA
];

function isDataRequest(url) {
  return url.pathname.indexOf("/data/") !== -1
    || url.pathname.indexOf("/feeds/") !== -1;
}

/* Door codes rotate daily: they get network-first (fresh code or an
   honest cached fallback), never stale-while-revalidate. */
function isRoomCodesRequest(url) {
  return url.pathname.slice(-"/room-codes.json".length) ===
    "/room-codes.json";
}

/* A 206 partial response (or any answer to a Range request) must
   never go into the cache: cache.put would store a slice as if it
   were the whole file and break later playback/fetches. */
function isCacheable(req, res) {
  return !!res && res.ok && res.status !== 206 &&
    !(req.headers && req.headers.get("range"));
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
  /* Resilient install: cache each shell entry on its own so one
     missing/renamed file can never reject the whole install (the
     old atomic addAll did exactly that on live). skipWaiting runs
     either way, so a fixed worker always takes over. */
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.allSettled(SHELL.map(function (entry) {
        // cache:"reload" skips the browser HTTP cache: without it a
        // worker installed within 10 min of the last visit stored
        // the OLD app.js/liquid.js under the new version (audit F6).
        return cache.add(new Request(entry, { cache: "reload" }));
      }));
    }).catch(function () { /* shell fills in at runtime instead */ })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      /* Only OUR shell caches are deleted. The on-device model
         (WebLLM) keeps its weights in its own caches on this
         origin; deleting those on a shell bump would force a
         ~0.5-1 GB re-download the user never asked for. */
      var old = keys.filter(function (k) {
        return k.indexOf("dft-") === 0 &&
          k !== CACHE && k !== AUDIO_CACHE;
      });
      /* Rescue music tracks cached in an old shell cache before
         deleting it, so the move to dft-audio loses nothing. */
      return caches.open(AUDIO_CACHE).then(function (audioCache) {
        return Promise.allSettled(old.map(function (k) {
          return caches.open(k).then(function (oldCache) {
            return oldCache.keys().then(function (requests) {
              return Promise.allSettled(requests
                .filter(function (req) {
                  return isAudioRequest(new URL(req.url));
                })
                .map(function (req) {
                  return oldCache.match(req).then(function (res) {
                    if (res) return audioCache.put(req, res);
                  });
                }));
            });
          });
        }));
      }).then(function () {
        return Promise.allSettled(old.map(function (k) {
          return caches.delete(k);
        }));
      });
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never cache third parties

  if (isRoomCodesRequest(url)) {
    // Network-first: today's code if reachable, cache only as the
    // offline fallback.
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return fetch(req).then(function (res) {
          if (isCacheable(req, res)) cache.put(req, res.clone());
          return res;
        }).catch(function () {
          return cache.match(req).then(function (cached) {
            return cached || new Response("", {
              status: 504, statusText: "Offline"
            });
          });
        });
      })
    );
    return;
  }

  if (isDataRequest(url)) {
    // Stale-while-revalidate: answer from cache immediately, refresh behind.
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(req).then(function (cached) {
          var network = fetch(req).then(function (res) {
            if (isCacheable(req, res)) cache.put(req, res.clone());
            return res;
          }).catch(function () {
            // Offline with nothing cached: an honest 504, never
            // respondWith(undefined) (audit F8).
            return cached || new Response("", { status: 504, statusText: "Offline" });
          });
          return cached || network;
        });
      })
    );
    return;
  }

  if (isAudioRequest(url)) {
    // Runtime cache for the music tracks in the unversioned audio
    // cache: cache-first; the network fills it on first playback.
    // Range/206 answers are passed through uncached.
    event.respondWith(
      caches.open(AUDIO_CACHE).then(function (cache) {
        return cache.match(req).then(function (cached) {
          if (cached) return cached;
          return fetch(req).then(function (res) {
            if (isCacheable(req, res)) cache.put(req, res.clone());
            return res;
          }).catch(function () {
            return new Response("", { status: 504, statusText: "Offline" });
          });
        });
      })
    );
    return;
  }

  // Cache-first for the shell and assets; network fills the cache.
  // Navigations match ignoring the query string, so deep links like
  // assistant.html?q=... still hit the precached page offline.
  var matchOptions = req.mode === "navigate"
    ? { ignoreSearch: true } : undefined;
  event.respondWith(
    caches.match(req, matchOptions).then(function (cached) {
      if (cached) return cached;
      return fetch(req).then(function (res) {
        if (isCacheable(req, res)) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () {
        // Offline navigation with nothing cached: fall back to the home page.
        if (req.mode === "navigate") {
          return caches.match("./index.html", { ignoreSearch: true })
            .then(function (home) {
              return home || new Response("Offline", {
                status: 504, statusText: "Offline",
                headers: { "Content-Type": "text/plain; charset=utf-8" }
              });
            });
        }
        return new Response("", { status: 504, statusText: "Offline" });
      });
    })
  );
});
