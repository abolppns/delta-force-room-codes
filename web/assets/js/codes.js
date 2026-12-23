/* Delta Watch — Codes screen: today's door codes (Phase 5; moved from index.html to codes.html in Phase 9 Part 1).
   Thin wrapper around the shared renderer (web/assets/js/codes-shared.js,
   Fixes 7) — the wiki home renders the same codes from the same feed.

   Code-room route guides (2026-12-13): one card per Operations map,
   written only from data we already have — the code_room markers in
   data/maps/*.json, the key areas on the ops hub pages and the
   door-code explainer. Only Zero Dam and Space City carry code_room
   markers in that data (2 each, ground layer, no building/floor
   label); the other four maps have none. No in-building route is
   verifiable from our data for any map, so every card ends with the
   pending state «مسیر دقیق نیازمند تأیید با اسکرین‌شات داخل بازی»
   instead of invented steps. Text is rendered with textContent only.
   The shared renderer (also used by index.html) is untouched: each
   code card gets its guide anchor link injected here, on this page
   only, whenever the shared renderer re-renders the cards. */

"use strict";

(function () {
  var DFT = window.DFT;

  /* slug: guide anchor; key: maps.* name + guides.verified_* suffix;
     areas: hub.areas_* key areas; page: ops hub with the interactive
     map; marker: code_room markers exist in data/maps/<slug>.json
     (verified 2026-12-13). */
  var GUIDES = [
    { slug: "zero-dam", key: "zero_dam", areas: "hub.areas_zero_dam",
      page: "ops-zero-dam.html", marker: true },
    { slug: "layali-grove", key: "layali", areas: "hub.areas_layali_grove",
      page: "ops-layali-grove.html", marker: false },
    { slug: "brakkesh", key: "brakkesh", areas: "hub.areas_brakkesh",
      page: "ops-brakkesh.html", marker: false },
    { slug: "space-city", key: "space_city", areas: "hub.areas_space_city",
      page: "ops-space-city.html", marker: true },
    { slug: "tide-prison", key: "tide_prison", areas: "hub.areas_tide_prison",
      page: "ops-tide-prison.html", marker: false },
    { slug: "az3", key: "az3", areas: "hub.areas_az3",
      page: "ops-az3.html", marker: false }
  ];

  function renderGuide(guide) {
    var card = DFT.el("article", "card guide-card");
    card.id = "guide-" + guide.slug;

    var top = DFT.el("div", "code-card-top");
    top.appendChild(DFT.el("h3", null, DFT.t("maps." + guide.key)));
    card.appendChild(top);

    var badges = DFT.el("div", "guide-badges");
    badges.appendChild(DFT.el("span",
      "freshness-badge " + (guide.marker ? "is-fresh" : "is-stale"),
      DFT.t(guide.marker ? "guides.marker_badge"
                         : "guides.no_marker_badge")));
    badges.appendChild(DFT.el("span", "freshness-badge is-stale",
      DFT.t("guides.pending_badge")));
    card.appendChild(badges);

    card.appendChild(DFT.el("p", "guide-verified-label",
      DFT.t("guides.verified_label")));
    card.appendChild(DFT.el("p", "guide-verified",
      DFT.t("guides.verified_" + guide.key)));

    var steps = DFT.el("ol", "guide-steps");
    steps.appendChild(DFT.el("li", null, DFT.t("guides.step_code")));
    steps.appendChild(DFT.el("li", null, DFT.t(guide.marker
      ? "guides.step_map_marker" : "guides.step_map_no_marker")));
    steps.appendChild(DFT.el("li", null, DFT.t("guides.step_pending")));
    card.appendChild(steps);

    card.appendChild(DFT.el("p", "muted",
      DFT.t("guides.areas_label") + ": " + DFT.t(guide.areas)));

    var link = DFT.el("a", "guide-map-link", DFT.t("guides.open_map"));
    link.href = guide.page + "#map";
    card.appendChild(link);
    return card;
  }

  function renderGuides() {
    var container = document.getElementById("guides");
    if (!container) return;
    container.textContent = "";
    GUIDES.forEach(function (guide) {
      container.appendChild(renderGuide(guide));
    });
  }

  /* One anchor link per code card, matched by the map name the shared
     renderer already put in the card heading (current language), so
     feed order never matters. Idempotent: a card that already has
     the link is left alone, which also stops the MutationObserver
     below from looping on its own injection. */
  function injectGuideLinks() {
    var container = document.getElementById("codes");
    if (!container) return;
    container.querySelectorAll(".code-card").forEach(function (card) {
      if (card.querySelector(".guide-card-link")) return;
      var heading = card.querySelector("h2");
      if (!heading) return;
      var guide = null;
      GUIDES.forEach(function (g) {
        if (DFT.t("maps." + g.key) === heading.textContent) guide = g;
      });
      if (!guide) return;
      var link = DFT.el("a", "guide-card-link",
        DFT.t("guides.card_link"));
      link.href = "#guide-" + guide.slug;
      card.appendChild(link);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var view = DFT.renderDoorCodes({
      codesEl: document.getElementById("codes"),
      statusEl: document.getElementById("statusbar"),
      bannerEl: document.getElementById("banner-slot"),
      offlineEl: document.getElementById("offline-bar"),
      countdownEl: document.getElementById("countdown"),
      copyAllEl: document.getElementById("copy-all"),
      shareEl: document.getElementById("share-all"),
      notifyEl: document.getElementById("notify-codes")
    });
    var codesEl = document.getElementById("codes");
    if (codesEl && window.MutationObserver) {
      new MutationObserver(injectGuideLinks)
        .observe(codesEl, { childList: true });
    }
    DFT.ready.then(function () {
      renderGuides();
      view.load();
    });
    DFT.onLanguageChange = function () {
      view.render();
      renderGuides();
      injectGuideLinks();
    };
  });
})();
