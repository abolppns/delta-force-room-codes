/* Delta Force Tracker — Codes screen: today's door codes (Phase 5; moved from index.html to codes.html in Phase 9 Part 1).
   Thin wrapper around the shared renderer (web/assets/js/codes-shared.js,
   Fixes 7) — the wiki home renders the same codes from the same feed. */

"use strict";

(function () {
  var DFT = window.DFT;

  document.addEventListener("DOMContentLoaded", function () {
    var view = DFT.renderDoorCodes({
      codesEl: document.getElementById("codes"),
      statusEl: document.getElementById("statusbar"),
      bannerEl: document.getElementById("banner-slot"),
      offlineEl: document.getElementById("offline-bar"),
      countdownEl: document.getElementById("countdown"),
      copyAllEl: document.getElementById("copy-all")
    });
    DFT.ready.then(function () { view.load(); });
    DFT.onLanguageChange = function () { view.render(); };
  });
})();
