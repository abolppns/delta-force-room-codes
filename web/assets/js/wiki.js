/* Delta Force Tracker — Wiki home screen (Phase 9 Part 1).
   Static content only: the game wiki (platforms, sizes, system
   requirements, modes) and the link to today's codes. No feed to
   load — all strings come from i18n via app.js. The module exists so
   every page has a screen module, as the shell test requires. */

"use strict";

(function () {
  document.addEventListener("DOMContentLoaded", function () {
    window.DFT.ready.then(function () { /* static page: nothing to load */ });
  });
})();
