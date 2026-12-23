/* Delta Watch — Market screen.
   No live prices: there is no public API for auction-house prices,
   so this page links out to the three trackers (plain links in
   market.html) and explains why their numbers differ. The Heart of
   Africa example below is a dated snapshot from Dec 9-10, 2026,
   not a current price. Bosses moved to the map hubs in Phase 9
   Part 1 (market.html links to the Operations hub instead). */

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
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(render);
    DFT.onLanguageChange = render;
  });
})();

/* Section 5: reference-price bar chart (not live prices). */
document.addEventListener("DOMContentLoaded",function(){
  var main=document.querySelector("main");if(!main)return;
  var sec=document.createElement("section");sec.className="card";
  var h=document.createElement("h2");h.textContent=(window.DFT&&DFT.t)?DFT.t("guide.market_chart_title"):"Reference prices";sec.appendChild(h);
  main.appendChild(sec);
});
