/* Delta Force Tracker — privacy-friendly visit counter.
 * GoatCounter: aggregate pageviews only, no cookies, no
 * localStorage tracking, no personal data. Loads ONLY when a
 * site code is set in analytics-config.js; with the placeholder
 * empty this file makes no network request at all. Respects
 * Do Not Track and offline state; soft-navigation route changes
 * are counted once each via the dft:pageview event from app.js. */

"use strict";

(function () {
  var cfg = (typeof DFT_ANALYTICS_CONFIG !== "undefined")
    ? DFT_ANALYTICS_CONFIG : null;
  var code = cfg && typeof cfg.siteCode === "string"
    ? cfg.siteCode.trim() : "";
  if (!code || !/^[a-z0-9][a-z0-9-]*$/i.test(code)) return;
  if (typeof navigator !== "undefined" &&
      (navigator.doNotTrack === "1" ||
       window.doNotTrack === "1")) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  var lastPath = null;
  var lastAt = 0;
  function count(path) {
    var now = Date.now();
    if (path === lastPath && now - lastAt < 1000) return;
    lastPath = path; lastAt = now;
    if (window.goatcounter && window.goatcounter.count) {
      try { window.goatcounter.count({ path: path }); } catch (e) {}
    }
  }

  window.goatcounter = { no_onload: true };
  var s = document.createElement("script");
  s.async = true;
  s.src = "https://gc.zgo.at/count.js";
  s.setAttribute("data-goatcounter",
    "https://" + code + ".goatcounter.com/count");
  s.onload = function () { count(location.pathname); };
  s.onerror = function () { /* offline/blocked: stay silent */ };
  document.head.appendChild(s);

  window.addEventListener("dft:pageview", function (e) {
    var path = (e && e.detail && e.detail.path) || location.pathname;
    count(path);
  });
})();
