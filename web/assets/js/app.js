/* Delta Force Tracker — shared app core (Phase 5).
   i18n (fa/en), theme, data loading with offline fallback, status chips,
   toast, copy-to-clipboard, relative time. No third-party code.
   External text is rendered with textContent / createElement only —
   never through the inner HTML property anywhere in this app. */

"use strict";

(function () {
  var ICONS_URL = "assets/icons/icons.svg";
  var I18N_URL = "i18n/";
  var DEFAULT_LANG = "fa";
  var FALLBACK_LANG = "en";

  /* The site is deployed at the repo root (GitHub Pages staging copies
     web/ to the site root and data/ alongside it). In local development
     the pages live under web/, so data is one level up. */
  var DATA_BASE = window.location.pathname.indexOf("/web/") !== -1
    ? "../data/"
    : "data/";

  var strings = null;      // active language strings
  var fallbackStrings = null;
  var lang = DEFAULT_LANG;

  /* ---------- small DOM helpers ---------- */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function icon(name, cls) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", cls || "icon");
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", ICONS_URL + "#" + name);
    svg.appendChild(use);
    return svg;
  }

  /* ---------- i18n ---------- */

  function lookup(obj, key) {
    var parts = key.split(".");
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function t(key, vars) {
    var value = strings ? lookup(strings, key) : undefined;
    if (value === undefined && fallbackStrings) {
      value = lookup(fallbackStrings, key);
    }
    if (value === undefined) return key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        value = value.replace("{" + k + "}", String(vars[k]));
      });
    }
    return value;
  }

  function loadStrings(code) {
    return fetch(I18N_URL + code + ".json", { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("i18n " + code + " " + r.status);
        return r.json();
      });
  }

  function applyStrings() {
    document.querySelectorAll("[data-i18n]").forEach(function (node) {
      node.textContent = t(node.getAttribute("data-i18n"));
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (node) {
      node.setAttribute("placeholder", t(node.getAttribute("data-i18n-placeholder")));
    });
    document.querySelectorAll("[data-i18n-aria]").forEach(function (node) {
      node.setAttribute("aria-label", t(node.getAttribute("data-i18n-aria")));
    });
    document.documentElement.lang = lang;
    document.documentElement.dir = t("meta.dir");
    document.title = t("app.name");
  }

  function setLang(code) {
    lang = code;
    try { localStorage.setItem("dft-lang", code); } catch (e) { /* private mode */ }
    var p = loadStrings(code);
    if (code !== FALLBACK_LANG && !fallbackStrings) {
      p = p.then(function (s) {
        strings = s;
        return loadStrings(FALLBACK_LANG);
      }).then(function (s) {
        fallbackStrings = s;
        return strings;
      });
    } else {
      p = p.then(function (s) { strings = s; return s; });
    }
    return p.then(function () {
      applyStrings();
      updateLangButton();
      if (window.DFT && typeof window.DFT.onLanguageChange === "function") {
        window.DFT.onLanguageChange();
      }
    });
  }

  function storedLang() {
    try {
      var v = localStorage.getItem("dft-lang");
      if (v === "fa" || v === "en") return v;
    } catch (e) { /* ignore */ }
    return DEFAULT_LANG;
  }

  function updateLangButton() {
    var btn = document.getElementById("lang-toggle");
    if (!btn) return;
    btn.textContent = lang === "fa" ? "EN" : "فا";
    btn.setAttribute("aria-label", t("common.language") + ": " + t("meta.name"));
  }

  /* ---------- theme ---------- */

  function applyTheme(mode) {
    var root = document.documentElement;
    if (mode === "dark" || mode === "light") {
      root.setAttribute("data-theme", mode);
    } else {
      root.removeAttribute("data-theme"); // follow prefers-color-scheme
    }
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", mode === "dark" ? "true" : "false");
      var ic = btn.querySelector("svg");
      if (ic) ic.remove();
      btn.insertBefore(icon(mode === "dark" ? "icon-sun" : "icon-moon"), btn.firstChild);
    }
  }

  function storedTheme() {
    try {
      var v = localStorage.getItem("dft-theme");
      if (v === "dark" || v === "light" || v === "system") return v;
    } catch (e) { /* ignore */ }
    return "system";
  }

  function cycleTheme() {
    var next = storedTheme() === "dark" ? "light" : "dark";
    try { localStorage.setItem("dft-theme", next); } catch (e) { /* ignore */ }
    applyTheme(next);
  }

  /* ---------- music (Fixes 2, item 3; Fixes 6: local playlist) ----------
     Two background tracks supplied by Spider (his own music), hosted
     locally as MP3 and played in order, then looped from the first:
     "assets/audio/theme.mp3" (2:51), "assets/audio/theme-2.mp3"
     (4:52). No third party, no invented track titles.
     Volume 0.7 for both tracks (one shared <audio> element).
     Autoplay: on load the player attempts to play the first track,
     but phone browsers block audible autoplay until the visitor taps
     something, so the attempt is best-effort and its rejection is
     caught silently — the music toggle is the reliable start. The
     toggle shows the real state: it is on only while audio is
     actually playing. The choice is remembered in localStorage
     ("dft-music": "on"/"off"); a stored "on" retries playback on
     the next visit (still subject to the browser's gesture rule).
     Nothing is fetched before playback starts (preload "none"); the
     service worker runtime-caches each track on first fetch, so
     after one play the playlist also works offline. */
  var MUSIC_KEY = "dft-music";
  var MUSIC_VOLUME = 0.7;
  var MUSIC_TRACKS = ["assets/audio/theme.mp3", "assets/audio/theme-2.mp3"];
  var musicOn = false;
  var musicTrack = 0;
  var musicAudio = null;
  // Generation counter for play() attempts: changing the track aborts
  // any still-pending play() promise (its rejection is normal, not a
  // failure), so a stale rejection must never hide the bar.
  var musicPlayToken = 0;

  function storedMusic() {
    try { return localStorage.getItem(MUSIC_KEY) === "on"; }
    catch (e) { return false; }
  }

  function updateMusicButton() {
    var btn = document.getElementById("music-toggle");
    if (!btn) return;
    btn.setAttribute("aria-pressed", musicOn ? "true" : "false");
    var ic = btn.querySelector("svg");
    if (ic) ic.remove();
    btn.insertBefore(icon("icon-music"), btn.firstChild);
  }

  /* One shared <audio> element for the whole playlist, created on
     first use. No loop attribute: the playlist loops by advancing
     to the next track on "ended" and wrapping to the first. */
  function ensureAudio() {
    if (musicAudio) return musicAudio;
    var audio = document.createElement("audio");
    audio.setAttribute("preload", "none");
    audio.volume = MUSIC_VOLUME;
    audio.src = MUSIC_TRACKS[musicTrack];
    audio.addEventListener("ended", function () { advanceTrack(); });
    musicAudio = audio;
    return audio;
  }

  /* A play() rejection means either the browser blocked the attempt
     (no user gesture yet) or the file is unavailable (offline and
     never cached). Either way, stop honestly instead of showing
     "on" while silent. Offline, the bar stays visible so its note
     can say why nothing plays; online, the bar goes away too. */
  function handlePlayFailure() {
    musicOn = false;
    try { localStorage.setItem(MUSIC_KEY, "off"); }
    catch (e) { /* private mode — choice just won't persist */ }
    updateMusicButton();
    if (navigator.onLine !== false) hideMusicBar();
  }

  function tryPlay() {
    var audio = musicAudio;
    if (!audio) return;
    var token = ++musicPlayToken;
    var p = audio.play();
    if (p && p.catch) p.catch(function () {
      // Ignore a rejection superseded by a newer attempt (e.g. the
      // pending play() of the previous track, aborted when the
      // playlist advanced and changed the source).
      if (token !== musicPlayToken) return;
      handlePlayFailure();
    });
  }

  function advanceTrack() {
    if (!musicOn || !musicAudio) return;
    musicTrack = (musicTrack + 1) % MUSIC_TRACKS.length;
    musicAudio.src = MUSIC_TRACKS[musicTrack];
    tryPlay();
  }

  /* Builds the fixed player bar with createElement/textContent only.
     The <audio> element lives inside the bar while music is on;
     it has no controls — the header toggle starts/pauses it and
     the close button turns it off. */
  function buildMusicBar() {
    var bar = el("div", "music-bar");
    bar.id = "music-bar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", t("music.player_title"));
    var text = el("div", "music-text");
    var title = el("strong", null, t("music.player_title"));
    title.setAttribute("data-i18n", "music.player_title");
    text.appendChild(title);
    var online = navigator.onLine !== false;
    var note = el("p", "music-note", t(online ? "music.note" : "music.offline_note"));
    note.setAttribute("data-i18n", online ? "music.note" : "music.offline_note");
    text.appendChild(note);
    bar.appendChild(text);
    bar.appendChild(ensureAudio());
    var closeBtn = el("button", "icon-btn music-close");
    closeBtn.type = "button";
    closeBtn.setAttribute("data-i18n-aria", "music.close");
    closeBtn.setAttribute("aria-label", t("music.close"));
    closeBtn.appendChild(icon("icon-close"));
    closeBtn.addEventListener("click", function () { setMusic(false); });
    bar.appendChild(closeBtn);
    return bar;
  }

  function removeBar() {
    var old = document.getElementById("music-bar");
    if (old) old.remove();
    document.body.classList.remove("has-music");
  }

  function showMusicBar() {
    // Remove any old bar WITHOUT pausing: the autoplay path shows
    // the bar around an audio element that is already playing.
    removeBar();
    document.body.appendChild(buildMusicBar());
    document.body.classList.add("has-music");
  }

  function hideMusicBar() {
    if (musicAudio && !musicAudio.paused) musicAudio.pause();
    removeBar();
  }

  function setMusic(on) {
    musicOn = !!on;
    try { localStorage.setItem(MUSIC_KEY, musicOn ? "on" : "off"); }
    catch (e) { /* private mode — choice just won't persist */ }
    updateMusicButton();
    if (!musicOn) { hideMusicBar(); return; }
    // Restart the playlist from the first track — but only touch
    // the source when it actually changes, so a pending play()
    // promise is never aborted for nothing.
    if (musicTrack !== 0) {
      musicTrack = 0;
      if (musicAudio) musicAudio.src = MUSIC_TRACKS[0];
    }
    showMusicBar();
    tryPlay();
  }

  function initMusic() {
    var btn = document.getElementById("music-toggle");
    if (!btn) return;
    updateMusicButton();
    btn.addEventListener("click", function () { setMusic(!musicOn); });
    // Autoplay attempt on load, best-effort — and only while online,
    // so an offline load never fires a doomed request (it would show
    // up as a failed request in the browser smoke test's error gate).
    // If the browser lets the first track play, the bar appears and
    // the toggle turns on; if it blocks the attempt, nothing is shown
    // and music stays off. A stored "on" choice is the same attempt —
    // it cannot force playback without a user gesture either.
    if (navigator.onLine !== false) {
      musicTrack = 0;
      var audio = ensureAudio();
      var p = audio.play();
      if (p && p.then) {
        p.then(function () {
          musicOn = true;
          try { localStorage.setItem(MUSIC_KEY, "on"); }
          catch (e) { /* private mode */ }
          updateMusicButton();
          showMusicBar();
        }).catch(function () { /* blocked: stay off, show nothing */ });
      }
    }
    // Coming back online after an offline failure kept the bar
    // visible: retry the cached track. The toggle stays off until
    // playback actually starts, so this only fires for a pending
    // bar left behind by a failed offline attempt.
    window.addEventListener("online", function () {
      if (document.getElementById("music-bar") && musicAudio && musicAudio.paused) {
        musicOn = true;
        try { localStorage.setItem(MUSIC_KEY, "on"); }
        catch (e) { /* private mode */ }
        updateMusicButton();
        tryPlay();
      }
    });
  }

  /* ---------- data loading (network, then localStorage cache) ---------- */

  function cacheKey(name) { return "dft-cache-" + name; }

  function readCache(name) {
    try {
      var raw = localStorage.getItem(cacheKey(name));
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeCache(name, data) {
    try { localStorage.setItem(cacheKey(name), JSON.stringify(data)); }
    catch (e) { /* storage full / private mode — offline fallback just won't work */ }
  }

  /* Returns {data, fromCache, error}. Never throws. */
  function fetchFeed(name) {
    return fetch(DATA_BASE + name + ".json", { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error(name + " HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        writeCache(name, data);
        return { data: data, fromCache: false, error: null };
      })
      .catch(function (err) {
        var cached = readCache(name);
        if (cached) return { data: cached, fromCache: true, error: null };
        return { data: null, fromCache: false, error: err };
      });
  }

  /* ---------- time ---------- */

  function relativeTime(iso) {
    if (!iso) return "";
    var then = new Date(iso).getTime();
    if (isNaN(then)) return "";
    var diffMin = Math.max(0, Math.round((Date.now() - then) / 60000));
    if (diffMin < 1) return t("common.just_now");
    if (diffMin < 60) {
      return diffMin === 1
        ? t("common.minute_ago", { n: 1 })
        : t("common.minutes_ago", { n: diffMin });
    }
    var diffH = Math.round(diffMin / 60);
    if (diffH < 24) {
      return diffH === 1
        ? t("common.hour_ago", { n: 1 })
        : t("common.hours_ago", { n: diffH });
    }
    var diffD = Math.round(diffH / 24);
    return diffD === 1
      ? t("common.day_ago", { n: 1 })
      : t("common.days_ago", { n: diffD });
  }

  /* Hours/minutes until next UTC midnight — the reset is "around
     midnight UTC", so this is shown as an approximation, never exact. */
  function timeToMidnightUTC() {
    var now = new Date();
    var next = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
    var mins = Math.max(0, Math.round((next - now) / 60000));
    return { h: Math.floor(mins / 60), m: mins % 60 };
  }

  /* Persian digits for counts shown in the fa UI (BUG 36/37: feed
     counts such as "6 changes" or "25,542 times" must not render as
     bare Latin fragments inside Persian sentences — the bidi
     algorithm scrambles them). Commas become the Persian separator. */
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  function faNum(value) {
    return String(value).replace(/\d/g, function (d) { return FA_DIGITS[+d]; })
      .replace(/,/g, "٬");
  }

  /* Weapon class -> own line-art icon (BUG 38). The feed's SenseOS
     image URLs are never rendered; these placeholders are the weapon
     pictures. Unknown classes fall back to the rifle. */
  var CLASS_ICONS = {
    assault: "icon-rifle",
    smg: "icon-smg",
    lmg: "icon-lmg",
    marksman: "icon-marksman",
    sniper: "icon-sniper",
    shotgun: "icon-shotgun",
    pistol: "icon-pistol"
  };
  function classIcon(cls) { return CLASS_ICONS[cls] || "icon-rifle"; }

  /* ---------- status ---------- */

  var STATUS_ICONS = {
    verified: "icon-check-circle",
    unverified: "icon-clock",
    stale: "icon-clock",
    conflict: "icon-alert-triangle",
    paused: "icon-pause-circle",
    error: "icon-x-circle"
  };

  function statusChip(status) {
    var chip = el("span", "chip chip-" + status);
    chip.appendChild(icon(STATUS_ICONS[status] || "icon-info"));
    chip.appendChild(document.createTextNode(t("status." + status)));
    return chip;
  }

  function banner(kind, strongKey, bodyKey) {
    var box = el("div", "banner banner-" + kind);
    box.setAttribute("role", "status");
    box.appendChild(icon(kind === "danger" ? "icon-alert-triangle"
      : kind === "info" ? "icon-info" : "icon-clock"));
    var text = el("div");
    text.appendChild(el("strong", null, t(strongKey)));
    text.appendChild(document.createTextNode(t(bodyKey)));
    box.appendChild(text);
    return box;
  }

  /* ---------- links ---------- */

  /* Defense in depth: the schema validator already rejects non-URI
     values, but a link href must never be able to become a
     javascript: URL even if a feed is ever tampered with. Only
     http(s) links get an href; anything else renders as plain text. */
  function safeUrl(url) {
    if (typeof url !== "string") return null;
    try {
      var parsed = new URL(url, window.location.href);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch (e) { /* malformed URL */ }
    return null;
  }

  function externalLink(url, text) {
    var href = safeUrl(url);
    if (!href) return document.createTextNode(text);
    var link = el("a", null, text);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener";
    return link;
  }

  /* ---------- toast / copy ---------- */

  var toastTimer = null;
  function showToast(message) {
    var toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = "";
    toast.appendChild(icon("icon-check"));
    toast.appendChild(document.createTextNode(message));
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 2500);
  }

  function copyText(text, doneMessage) {
    function done() { showToast(doneMessage); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {
        fallbackCopy(text); done();
      });
    } else {
      fallbackCopy(text); done();
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "absolute";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* clipboard unavailable */ }
    document.body.removeChild(ta);
  }

  /* ---------- states ---------- */

  function stateBox(kind, titleKey, bodyKey, showRetry) {
    var box = el("div", "state-box" + (kind === "error" ? " state-error" : ""));
    box.appendChild(el("h2", null, t(titleKey)));
    if (bodyKey) box.appendChild(el("p", null, t(bodyKey)));
    if (showRetry) {
      var btn = el("button", "btn btn-ghost", t("common.retry"));
      btn.type = "button";
      btn.addEventListener("click", function () { window.location.reload(); });
      box.appendChild(btn);
    }
    return box;
  }

  function skeletonCards(container, n) {
    container.textContent = "";
    for (var i = 0; i < n; i++) {
      container.appendChild(el("div", "skeleton skeleton-card"));
    }
  }

  /* ---------- shell init ---------- */

  function initShell() {
    var themeBtn = document.getElementById("theme-toggle");
    if (themeBtn) {
      themeBtn.addEventListener("click", cycleTheme);
      applyTheme(storedTheme());
    }
    var langBtn = document.getElementById("lang-toggle");
    if (langBtn) {
      langBtn.addEventListener("click", function () {
        setLang(lang === "fa" ? "en" : "fa");
      });
    }
    initMusic();
    // Hierarchical drawer nav (Phase 9 Part 1). The drawer is hidden
    // with visibility (not display) so the transition runs, and hidden
    // links are unreachable by keyboard while it is closed. Esc closes
    // it and returns focus to the hamburger button.
    var navBtn = document.getElementById("nav-toggle");
    var drawer = document.getElementById("drawer");
    var backdrop = document.getElementById("drawer-backdrop");
    if (navBtn && drawer) {
      navBtn.insertBefore(icon("icon-menu"), navBtn.firstChild);
      var lastFocus = null;
      var openDrawer = function () {
        lastFocus = document.activeElement;
        drawer.classList.add("open");
        if (backdrop) backdrop.hidden = false;
        navBtn.setAttribute("aria-expanded", "true");
        var first = drawer.querySelector("a.nav-link");
        if (first) first.focus();
      };
      var closeDrawer = function () {
        drawer.classList.remove("open");
        if (backdrop) backdrop.hidden = true;
        navBtn.setAttribute("aria-expanded", "false");
        if (lastFocus && lastFocus.focus) lastFocus.focus();
      };
      navBtn.addEventListener("click", function () {
        if (drawer.classList.contains("open")) closeDrawer();
        else openDrawer();
      });
      if (backdrop) backdrop.addEventListener("click", closeDrawer);
      drawer.addEventListener("click", function (e) {
        if (e.target.closest("a")) closeDrawer();
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && drawer.classList.contains("open")) {
          closeDrawer();
        }
      });
    }
    // Service worker (PWA) — same-origin, best effort.
    if ("serviceWorker" in navigator) {
      var swPath = window.location.pathname.indexOf("/web/") !== -1
        ? "sw.js" : "sw.js";
      navigator.serviceWorker.register(swPath).catch(function () { /* offline PWA unavailable */ });
    }
  }

  window.DFT = {
    el: el,
    icon: icon,
    faNum: faNum,
    classIcon: classIcon,
    t: t,
    setLang: setLang,
    storedLang: storedLang,
    updateLangButton: updateLangButton,
    applyTheme: applyTheme,
    storedTheme: storedTheme,
    setMusic: setMusic,
    storedMusic: storedMusic,
    fetchFeed: fetchFeed,
    relativeTime: relativeTime,
    timeToMidnightUTC: timeToMidnightUTC,
    statusChip: statusChip,
    banner: banner,
    showToast: showToast,
    copyText: copyText,
    safeUrl: safeUrl,
    externalLink: externalLink,
    stateBox: stateBox,
    skeletonCards: skeletonCards,
    initShell: initShell,
    get lang() { return lang; },
    DATA_BASE: DATA_BASE
  };

  document.addEventListener("DOMContentLoaded", function () {
    initShell();
    // Screen modules wait on DFT.ready before their first render.
    DFT.ready = setLang(storedLang());
  });
})();
