/* Delta Force Tracker — Market + Boss screen.
   No live prices: there is no public API for auction-house prices,
   so this page links out to the three trackers (plain links in
   market.html) and explains why their numbers differ. The Heart of
   Africa example below is a dated snapshot from Dec 9-10, 2026,
   not a current price. Boss facts are static; no respawn schedule
   is ever shown, because no reliable source publishes one. */

"use strict";

(function () {
  var DFT = window.DFT;

  /* Dated snapshot only — the same item, three readings.
     Source: v2.0 page + research report, Dec 9-10, 2026.
     Tracker URLs live in market.html as plain <a href> links:
     test_no_external_urls forbids scheme URLs in JS files. */
  var SPREAD = [
    { value: "13.1M", when: "Arenyze · Dec 9, 10:41 UTC" },
    { value: "14.5M", when: "Arenyze · Dec 9, 19:47 UTC" },
    { value: "13.8M", when: "Delta Force Tools · Dec 10, 01:08 GMT+8" }
  ];

  /* Boss facts, grouped. Prose comes from i18n (market.boss_*);
     only the grouping and icons live here. */
  var BOSS_GROUPS = [
    { icon: "icon-globe", titleKey: "market.boss_where_title", bodyKey: "market.boss_where_body" },
    { icon: "icon-shield", titleKey: "market.boss_guards_title", bodyKey: "market.boss_guards_body" },
    { icon: "icon-rifle", titleKey: "market.boss_weapons_title", bodyKey: "market.boss_weapons_body" },
    { icon: "icon-key", titleKey: "market.boss_drops_title", bodyKey: "market.boss_drops_body" }
  ];

  function renderSpread() {
    var box = document.getElementById("spread");
    box.textContent = "";
    SPREAD.forEach(function (row) {
      var card = DFT.el("article", "card");
      card.appendChild(DFT.el("h3", null, row.value));
      card.appendChild(DFT.el("p", "muted", row.when));
      box.appendChild(card);
    });
  }

  function renderBoss() {
    var box = document.getElementById("boss-groups");
    box.textContent = "";
    BOSS_GROUPS.forEach(function (group) {
      var card = DFT.el("article", "card");
      var title = DFT.el("h3");
      title.appendChild(DFT.icon(group.icon));
      title.appendChild(document.createTextNode(" " + DFT.t(group.titleKey)));
      card.appendChild(title);
      card.appendChild(DFT.el("p", null, DFT.t(group.bodyKey)));
      box.appendChild(card);
    });

    var bannerSlot = document.getElementById("boss-banner");
    bannerSlot.textContent = "";
    bannerSlot.appendChild(
      DFT.banner("warning", "market.boss_no_schedule_title", "market.boss_no_schedule_body"));
  }

  function render() {
    var slot = document.getElementById("banner-slot");
    slot.textContent = "";
    slot.appendChild(DFT.banner("info", "market.no_live_title", "market.no_live_body"));

    var offline = document.getElementById("offline-bar");
    if (navigator.onLine === false) {
      offline.textContent = "";
      offline.appendChild(DFT.icon("icon-info"));
      offline.appendChild(document.createTextNode(DFT.t("common.offline")));
      offline.classList.add("show");
    } else {
      offline.classList.remove("show");
    }

    renderSpread();
    renderBoss();
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(render);
    DFT.onLanguageChange = render;
  });
})();
