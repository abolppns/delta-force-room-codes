/* Delta Watch — Wiki home screen.
   Static wiki content, the live door-codes section (shared renderer
   in codes-shared.js), and the mockup-13 hero slider: the six
   Operations maps crossfade full-bleed, each with today's code as
   a stencil badge (copy on tap) and a poster strip whose active
   poster is centered, larger and amber-glowing. No dots, no
   arrows. Auto-advance pauses on hover/touch/focus and never runs
   under prefers-reduced-motion. Codes come from the same
   room-codes feed the codes section loads (DFT.fetchFeed, with its
   offline cache) — no second copy of the data, nothing invented:
   until the feed answers, the badge stays "----" and disabled. */

"use strict";

(function () {
  var DFT = window.DFT;

  /* Slide order matches the static markup in index.html. `map` is
     the feed's map name; `key` is the i18n name; `href` the hub. */
  var MAPS = [
    { map: "Zero Dam", key: "zero_dam", href: "ops-zero-dam.html",
      focus: "-776416,318866" },
    { map: "Layali Grove", key: "layali", href: "ops-layali-grove.html" },
    { map: "Space City", key: "space_city", href: "ops-space-city.html",
      focus: "-469376,647843" },
    { map: "Tide Prison", key: "tide_prison", href: "ops-tide-prison.html" },
    { map: "Brakkesh", key: "brakkesh", href: "ops-brakkesh.html" },
    { map: "AZ3", key: "az3", href: "ops-az3.html" }
  ];
  var ADVANCE_MS = 3600;
  var RESUME_MS = 4000;

  function initHero() {
    var hero = document.getElementById("hero-slider");
    if (!hero) return null;
    document.documentElement.classList.add("has-hero");

    var slides = hero.querySelectorAll(".hero-slide");
    var posters = hero.querySelectorAll(".hero-poster");
    var strip = document.getElementById("hero-strip");
    var track = document.getElementById("hero-track");
    var box = document.getElementById("hero-in");
    var title = document.getElementById("hero-title");
    var titleEn = document.getElementById("hero-title-en");
    var badge = document.getElementById("hero-codebadge");
    var codeEl = document.getElementById("hero-code");
    var copyBtn = document.getElementById("hero-copy");
    var mapLink = document.getElementById("hero-map-link");
    var doorEl = document.getElementById("hero-door");
    var sourceEl = document.getElementById("hero-source");
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    var codes = {};       // feed map name -> code string
    var entries = {};     // feed map name -> full feed entry
    var feedData = null;
    var feedFromCache = false;
    var idx = 0;
    var timer = null;
    var resumeTimer = null;
    var swapTimer = null;

    function currentCode() {
      return codes[MAPS[idx].map] || null;
    }

    /* v48 (audit H2): before the strings load DFT.t() returns "";
       never blank or key-ify the static Persian hero text then. */
    function setText(node, value) {
      if (node && value) node.textContent = value;
    }

    function renderText() {
      setText(title, DFT.t("maps." + MAPS[idx].key));
      titleEn.textContent = MAPS[idx].map.toUpperCase();
      var code = currentCode();
      codeEl.textContent = code || (feedData ? "----" : "\u2026");
      badge.disabled = !code;
      /* The badge must never call yesterday's code "today's code":
         the label follows the same freshness rule as the cards. */
      var entry = entries[MAPS[idx].map];
      var fresh = entry && DFT.codeFreshness
        ? DFT.codeFreshness(entry, feedData, feedFromCache) : "fresh";
      var label = document.getElementById("hero-code-label");
      setText(label, !code && !feedData
          ? DFT.t("common.loading")
          : fresh === "fresh"
            ? DFT.t("home.hero_today_code")
            : DFT.t("home." + fresh + "_badge"));
      badge.classList.toggle("is-stale", fresh === "stale");
      copyBtn.disabled = !code;
      mapLink.href = MAPS[idx].href +
        (MAPS[idx].focus ? "?focus=" + MAPS[idx].focus : "");
      setText(doorEl, DFT.t(MAPS[idx].focus
        ? "home.hero_door" : "home.hero_door_map",
        { map: DFT.t("maps." + MAPS[idx].key) }));
      var checked = entry && (entry.fetched_at ||
        (feedData && (feedData.updated_at || feedData.generated_at)));
      setText(sourceEl, entry && (entry.source || (entry.sources || []).length) && checked
        ? DFT.t("home.hero_source", {
            source: entry.source || entry.sources.join(" + "),
            time: new Date(checked).toLocaleString(
              DFT.lang === "fa" ? "fa-IR" : "en-GB",
              { timeZone: "Asia/Tehran" }) })
        : DFT.t("home.hero_source_unknown"));
      posters.forEach(function (poster, i) {
        var name = DFT.t("maps." + MAPS[i].key);
        if (name) poster.setAttribute("aria-label",
          DFT.t("home.hero_select", { map: name }));
      });
    }

    function centerStrip() {
      var active = posters[idx];
      if (!active || !strip || !track) return;
      var stripRect = strip.getBoundingClientRect();
      var activeRect = active.getBoundingClientRect();
      var current = 0;
      var transform = window.getComputedStyle(track).transform;
      if (transform && transform !== "none") {
        current = new DOMMatrixReadOnly(transform).m41;
      }
      var shift = current +
        (stripRect.left + stripRect.width / 2) -
        (activeRect.left + activeRect.width / 2);
      track.style.transform = "translateX(" + shift + "px)";
    }

    function show(n, instant) {
      idx = ((n % MAPS.length) + MAPS.length) % MAPS.length;
      slides.forEach(function (slide, i) {
        slide.classList.toggle("on", i === idx);
      });
      posters.forEach(function (poster, i) {
        poster.classList.toggle("on", i === idx);
        poster.setAttribute("aria-pressed", i === idx ? "true" : "false");
      });
      centerStrip();
      if (instant || reduced.matches) {
        renderText();
        return;
      }
      box.classList.add("swap");
      clearTimeout(swapTimer);
      swapTimer = setTimeout(function () {
        renderText();
        box.classList.remove("swap");
      }, 320);
    }

    /* Soft navigation removes the hero and clears page intervals
       (but not our `timer` variable). Never restart on a detached
       hero (audit F10): tear down the document/window listeners. */
    function alive() { return document.contains(hero); }
    function teardown() {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", centerStrip);
    }
    function start() {
      if (!alive()) { teardown(); return; }
      if (reduced.matches || timer) return; // never auto-advance reduced
      timer = setInterval(function () {
        if (!alive()) { teardown(); return; }
        show(idx + 1);
      }, ADVANCE_MS);
    }
    function onVisibility() {
      if (!alive()) { teardown(); return; }
      if (document.hidden) stop(); else start();
    }
    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
      clearTimeout(resumeTimer);
    }
    function restart() { stop(); start(); }
    function resumeLater() {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(start, RESUME_MS);
    }

    posters.forEach(function (poster) {
      poster.addEventListener("click", function () {
        show(Number(poster.getAttribute("data-index")));
        restart();
      });
    });
    hero.addEventListener("mouseenter", stop);
    hero.addEventListener("mouseleave", start);
    hero.addEventListener("focusin", stop);
    hero.addEventListener("focusout", resumeLater);
    hero.addEventListener("touchstart", stop, { passive: true });
    hero.addEventListener("touchend", resumeLater, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    if (reduced.addEventListener) {
      reduced.addEventListener("change", function () {
        if (reduced.matches) stop(); else start();
      });
    }
    window.addEventListener("resize", centerStrip);

    function copyCurrent() {
      var code = currentCode();
      if (code) DFT.copyText(code, DFT.t("home.code_copied"));
    }
    badge.addEventListener("click", copyCurrent);
    copyBtn.addEventListener("click", copyCurrent);

    show(0, true);
    start();

    return {
      /* Codes arrive from the shared feed load in the caller. */
      setCodes: function (list, data, fromCache) {
        codes = {};
        entries = {};
        feedData = data || null;
        feedFromCache = !!fromCache;
        (list || []).forEach(function (entry) {
          if (entry && entry.map && entry.code) {
            codes[entry.map] = entry.code;
            entries[entry.map] = entry;
          }
        });
        renderText();
      },
      render: renderText
    };
  }

  document.addEventListener("DOMContentLoaded", function () {
    var hero = initHero();
    var view = DFT.renderDoorCodes({
      codesEl: document.getElementById("home-codes-list"),
      statusEl: document.getElementById("home-statusbar"),
      bannerEl: document.getElementById("home-banner-slot"),
      offlineEl: document.getElementById("home-offline-bar"),
      countdownEl: document.getElementById("home-countdown"),
      copyAllEl: document.getElementById("home-copy-all"),
      shareEl: document.getElementById("home-share-all"),
      notifyEl: document.getElementById("home-notify-codes"),
      onData: function (result) {
        if (hero && result.data) {
          hero.setCodes(result.data.codes, result.data,
            result.fromCache);
        }
      }
    });
    if (hero && DFT.readFeedCache) {
      var cached = DFT.readFeedCache("room-codes");
      if (cached && cached.codes) hero.setCodes(cached.codes, cached, true);
    }
    DFT.ready.then(function () {
      if (hero) hero.render();   // hero text only once strings exist
      view.load();
    });
    DFT.onLanguageChange = function () {
      view.render();
      if (hero) hero.render();
    };
  });
})();
