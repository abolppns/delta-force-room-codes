/* Delta Watch — 2026-12-21 in-game screenshot snapshot sections.
   Renders data/missions.json sections into [data-snapshot] roots.
   All strings go through textContent (DFT.el), never as raw HTML. */
"use strict";
(function () {
  var DFT = window.DFT, last = null;
  function loc(o) { return o ? ((DFT.lang === "fa" ? o.fa : o.en) || o.en || o.fa || "") : ""; }
  function render() {
    if (!last || !last.data) return;
    document.querySelectorAll("[data-snapshot]").forEach(function (root) {
      var cards = (last.data.sections || {})[root.getAttribute("data-snapshot")] || [];
      root.textContent = "";
      if (!cards.length) return;
      var details = DFT.el("details", "card");
      var summary = DFT.el("summary", "section-title", DFT.t("snapshot." + root.getAttribute("data-snapshot")));
      details.appendChild(summary);
      details.appendChild(DFT.el("p", "page-note", DFT.t("snapshot.note")));
      var box = DFT.el("div", "cards cols-2");
      cards.forEach(function (c) {
        var card = DFT.el("article", "card");
        card.appendChild(DFT.el("h3", null, loc(c.title)));
        card.appendChild(DFT.el("p", null, loc(c.body)));
        if (c.meta) card.appendChild(DFT.el("p", "muted", c.meta));
        box.appendChild(card);
      });
      details.appendChild(box);
      root.appendChild(details);
    });
  }
  window.DFTSnapshotRender = function (r) { last = r; render(); };
  document.addEventListener("DOMContentLoaded", function () {
    if (!document.querySelector("[data-snapshot]")) return;
    DFT.ready.then(function () {
      DFT.fetchFeed("missions").then(function (r) { last = r; render(); });
    });
    var prior = DFT.onLanguageChange;
    DFT.onLanguageChange = function () { if (typeof prior === "function") prior(); render(); };
  });
})();
