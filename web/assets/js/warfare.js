/* Delta Force Tracker — Warfare hub screen (big-move 2026-12-12).
   Static typographic cards + a name filter. No map data is fetched
   or invented here: every card says «در حال تکمیل» until Spider's
   screenshots land (docs/warfare-screenshots-fa.md). Strings come
   from web/i18n warfare.* via DFT.t; textContent only. */

"use strict";

(function () {
  document.addEventListener("DOMContentLoaded", function () {
    var input = document.getElementById("wf-map-search");
    if (!input || !window.DFT) return;
    var cards = Array.prototype.slice.call(
      document.querySelectorAll("[data-map-name]"));
    var out = document.getElementById("wf-result-count");
    var none = document.getElementById("wf-no-results");
    function render() {
      var q = input.value.trim().toLowerCase();
      var n = 0;
      cards.forEach(function (card) {
        var show = !q ||
          card.getAttribute("data-map-name").toLowerCase().indexOf(q) !== -1;
        card.hidden = !show;
        if (show) n++;
      });
      if (out) {
        out.textContent = window.DFT.fmtNum(n) + " " +
          window.DFT.t("warfare.results");
      }
      if (none) none.hidden = n !== 0;
    }
    input.addEventListener("input", render);
    window.DFT.ready.then(render);
    var prev = window.DFT.onLanguageChange;
    window.DFT.onLanguageChange = function () {
      if (typeof prev === "function") prev();
      render();
    };
  });
})();
