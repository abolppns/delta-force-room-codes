/* Delta Force Tracker — Operations hub screen (Phase 9 Part 1).
   Static content only: the mode overview, the six map cards, the
   shared door-code / keycard explainers and the global Master
   Keycard. No feed to load — all strings come from i18n via app.js.
   The module exists so every page has a screen module, as the shell
   test requires. */

"use strict";

(function () {
  document.addEventListener("DOMContentLoaded", function () {
    window.DFT.ready.then(function () { /* static page: nothing to load */ });
  });
})();
