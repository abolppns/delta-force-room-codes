/* Delta Force Tracker — Wiki home screen (Phase 9 Part 1).
   Static wiki content, plus the live door-codes section (Fixes 7):
   the same six codes as the codes page, rendered by the shared
   renderer (web/assets/js/codes-shared.js) from the same feed — no
   duplicated logic, no second copy of the data. All other strings
   come from i18n via app.js. The module exists so every page has a
   screen module, as the shell test requires. */

"use strict";

(function () {
  var DFT = window.DFT;

  document.addEventListener("DOMContentLoaded", function () {
    var view = DFT.renderDoorCodes({
      codesEl: document.getElementById("home-codes-list"),
      statusEl: document.getElementById("home-statusbar"),
      bannerEl: document.getElementById("home-banner-slot"),
      offlineEl: document.getElementById("home-offline-bar"),
      countdownEl: document.getElementById("home-countdown"),
      copyAllEl: document.getElementById("home-copy-all")
    });
    DFT.ready.then(function () { view.load(); });
    DFT.onLanguageChange = function () { view.render(); };
  });
})();
