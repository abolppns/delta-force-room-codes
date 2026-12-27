/* Delta Watch — shared app core (Phase 5).
   i18n (fa/en), theme, data loading with offline fallback, status chips,
   toast, copy-to-clipboard, relative time. No third-party code.
   External text is rendered with textContent / createElement only —
   never through the inner HTML property anywhere in this app. */

"use strict";

/* Anti-framing (audit sec#11). GitHub Pages cannot send
   X-Frame-Options / frame-ancestors (a <meta> CSP ignores it), so the
   site busts out of any frame. The Telegram mini app (miniapp.html)
   does not load app.js and may still be framed by Telegram Web. */
(function () {
  var framed;
  try { framed = window.top !== window.self; } catch (e) { framed = true; }
  if (!framed) return;
  // Hide first (browsers may silently block a frame-bust without a
  // user gesture), then try to take over the top window.
  document.documentElement.style.visibility = "hidden";
  try { window.top.location.replace(window.self.location.href); }
  catch (e) { /* blocked: the page stays hidden inside the frame */ }
})();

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

  /* Raw lookup: undefined when neither the active nor the fallback
     language has the key (or no strings have loaded yet). */
  function translate(key) {
    var value = strings ? lookup(strings, key) : undefined;
    if (value === undefined && fallbackStrings) {
      value = lookup(fallbackStrings, key);
    }
    return typeof value === "string" ? value : undefined;
  }

  function t(key, vars) {
    var value = translate(key);
    if (value === undefined) {
      // v48 (audit H2): before any strings have loaded (slow or
      // failed i18n fetch) return "" instead of the raw key, so a
      // page never shows "maps.zero_dam" / "common.loading". Once
      // strings exist, a genuinely missing key still shows itself.
      return (strings || fallbackStrings) ? key : "";
    }
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        // replace EVERY occurrence of the placeholder (audit F15)
        value = value.split("{" + k + "}").join(String(vars[k]));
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
    // Nothing loaded (offline first visit before the SW exists):
    // keep the static fallback text in the HTML untouched.
    if (!strings && !fallbackStrings) return;
    // A key with no translation leaves the node's existing text
    // alone instead of overwriting it with the key (audit H2).
    function each(sel, attr, apply) {
      document.querySelectorAll(sel).forEach(function (node) {
        var v = translate(node.getAttribute(attr));
        if (v !== undefined) apply(node, v);
      });
    }
    each("[data-i18n]", "data-i18n", function (n, v) { n.textContent = v; });
    each("[data-i18n-placeholder]", "data-i18n-placeholder",
      function (n, v) { n.setAttribute("placeholder", v); });
    each("[data-i18n-aria]", "data-i18n-aria",
      function (n, v) { n.setAttribute("aria-label", v); });
    /* Photo batch: banner/boss alt text follows the UI language. */
    each("[data-i18n-alt]", "data-i18n-alt",
      function (n, v) { n.setAttribute("alt", v); });
    document.documentElement.lang = lang;
    var dir = translate("meta.dir");
    if (dir === "rtl" || dir === "ltr") document.documentElement.dir = dir;
    var title = pageTitle();
    if (title) document.title = title;
    // Widgets that mirror translated DOM text (glass selects) re-read.
    try { document.dispatchEvent(new CustomEvent("dft:strings", { detail: { lang: lang } })); }
    catch (e) { /* old engine */ }
  }

  /* Per-page document titles (Fixes 8): every page gets its own
     title ("<page> — Delta Watch" in en,
     "<page> — دیده‌بان دلتا" in fa) instead of the bare app name
     on all 26 pages, so browser history, the PWA app switcher and
     tabs each show the page. Keyed by file name; an unknown page
     falls back to the app name. */
  var PAGE_TITLES = {
    "index.html": "title.index",
    "codes.html": "title.codes",
    "rotation.html": "title.rotation",
    "missions.html": "title.missions",
    "tools.html": "title.tools",
    "squad.html": "title.squad",
    "community.html": "title.community",
    "search.html": "title.search",
    "operations.html": "title.operations",
    "ops-zero-dam.html": "title.ops_zero_dam",
    "ops-layali-grove.html": "title.ops_layali_grove",
    "ops-space-city.html": "title.ops_space_city",
    "ops-tide-prison.html": "title.ops_tide_prison",
    "ops-brakkesh.html": "title.ops_brakkesh",
    "ops-az3.html": "title.ops_az3",
    "builds.html": "title.builds",
    "weapons.html": "title.weapons",
    "news.html": "title.news",
    "history.html": "title.history",
    "market.html": "title.market",
    "about.html": "title.about",
    "operators.html": "title.operators",
    "ammo-chart.html": "title.ammo_chart",
    "fishing.html": "title.fishing",
    "blacksite.html": "title.blacksite",
    "collectibles.html": "title.collectibles",
    "crafting.html": "title.crafting",
    "gear.html": "title.gear",
    "consumables.html": "title.consumables",
    "keycards.html": "title.keycards",
    "map.html": "title.map",
    "warfare.html": "title.warfare",
    "warfare-zenith-port.html": "title.warfare_zenith_port",
    "warfare-ascension.html": "title.warfare_ascension",
    "warfare-trench-lines.html": "title.warfare_trench_lines",
    "warfare-threshold.html": "title.warfare_threshold",
    "warfare-shafted.html": "title.warfare_shafted",
    "warfare-the-mog.html": "title.warfare_the_mog",
    "warfare-coliseum.html": "title.warfare_coliseum",
    "warfare-monument.html": "title.warfare_monument",
    "warfare-cyclone.html": "title.warfare_cyclone",
    "warfare-fault.html": "title.warfare_fault",
    "warfare-trainwreck.html": "title.warfare_trainwreck",
    "warfare-knife-edge.html": "title.warfare_knife_edge",
    "warfare-aftershock.html": "title.warfare_aftershock",
    "warfare-cracked.html": "title.warfare_cracked",
    "assistant.html": "title.assistant"
  };

  function pageTitle() {
    var file = window.location.pathname.split("/").pop() || "index.html";
    var key = PAGE_TITLES[file];
    var app = translate("app.name");
    if (!app) return "";
    var page = key ? translate(key) : undefined;
    return page ? page + " — " + app : app;
  }

  var langSeq = 0;
  function setLang(code) {
    var seq = ++langSeq;
    lang = code;
    try { localStorage.setItem("dft-lang", code); } catch (e) { /* private mode */ }
    // v48 (audit H2): fetch the active language and the fallback in
    // PARALLEL (was two round trips in series before anything
    // rendered). A failure of either one is tolerated: whatever
    // arrived is applied, and the static HTML text stays for the
    // rest.
    var needFallback = code !== FALLBACK_LANG && !fallbackStrings;
    var main = loadStrings(code).then(
      function (s) { return s; }, function () { return null; });
    var fb = needFallback ? loadStrings(FALLBACK_LANG).then(
      function (s) { return s; }, function () { return null; }) : Promise.resolve(null);
    return Promise.all([main, fb]).then(function (res) {
      if (seq !== langSeq) return; // a newer toggle won the race
      if (res[1]) fallbackStrings = res[1];
      if (res[0]) {
        strings = res[0];
        if (code === FALLBACK_LANG) fallbackStrings = res[0];
      } else if (code !== FALLBACK_LANG && fallbackStrings && !strings) {
        // Active language failed and nothing was shown yet: show the
        // fallback language rather than nothing.
        strings = fallbackStrings;
        lang = FALLBACK_LANG;
      }
      if (!strings && !fallbackStrings) return; // keep static text
      applyStrings();
      updateLangButton();
      if (window.DFT && typeof window.DFT.onLanguageChange === "function") {
        try { window.DFT.onLanguageChange(); } catch (e) { /* page widget */ }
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
    var visible = lang === "fa" ? "EN" : "فا";
    btn.textContent = visible;
    // Accessible name starts with the visible text so voice control
    // ("tap EN") works (axe label-content-name-mismatch, audit L1).
    var other = lang === "fa" ? "English" : "فارسی";
    btn.setAttribute("aria-label", visible + " — " + other);
  }

  /* ---------- theme ---------- */

  function applyTheme(mode) {
    var root = document.documentElement;
    if (mode === "dark" || mode === "light") {
      root.setAttribute("data-theme", mode);
    } else {
      root.removeAttribute("data-theme"); // follow prefers-color-scheme
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", mode === "light" ? "#eef6f3" : "#000000");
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
    // Identity default (2026-12-12): the approved template is the
    // dark cinematic look; light remains one tap away.
    return "dark";
  }

  function cycleTheme() {
    var next = storedTheme() === "dark" ? "light" : "dark";
    try { localStorage.setItem("dft-theme", next); } catch (e) { /* ignore */ }
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !reduce) {
      document.startViewTransition(function () { applyTheme(next); });
    } else {
      applyTheme(next);
    }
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
  var MUSIC_STATE_KEY = "dft-music-state";
  var MUSIC_VOLUME = 0.7;
  var MUSIC_TRACKS = ["assets/audio/theme.mp3", "assets/audio/theme-2.mp3"];
  var musicOn = false;
  var musicTrack = 0;
  var musicAudio = null;
  // Generation counter for play() attempts: changing the track aborts
  // any still-pending play() promise (its rejection is normal, not a
  // failure), so a stale rejection must never hide the bar.
  var musicPlayToken = 0;
  var musicResumeArmed = false;
  var musicLastSave = 0;

  /* Persist playback across page navigations (MPA: every page is a
     fresh document, so without this the playlist restarted from
     0:00 on every menu tap — Spider, 2026-12-12). State: track
     index, position, playing intent, volume. Saved on timeupdate
     (throttled to 1s), play/pause, track advance, pagehide and
     visibilitychange; restored on load. */
  function saveMusicState() {
    try {
      localStorage.setItem(MUSIC_STATE_KEY, JSON.stringify({
        track: musicTrack,
        time: musicAudio ? musicAudio.currentTime || 0 : 0,
        playing: !!musicOn,
        volume: musicAudio ? musicAudio.volume : MUSIC_VOLUME
      }));
    } catch (e) { /* private mode */ }
  }

  function readMusicState() {
    try {
      var raw = localStorage.getItem(MUSIC_STATE_KEY);
      if (!raw) return null;
      var st = JSON.parse(raw);
      if (!st || typeof st.track !== "number") return null;
      st.track = Math.min(Math.max(0, st.track | 0), MUSIC_TRACKS.length - 1);
      st.time = Math.max(0, Number(st.time) || 0);
      st.volume = Math.min(1, Math.max(0,
        typeof st.volume === "number" ? st.volume : MUSIC_VOLUME));
      return st;
    } catch (e) { return null; }
  }

  /* Autoplay policy: a restore play() may be rejected before any
     gesture on the new page. Keep the intent (toggle stays on, bar
     visible) and resume on the first interaction anywhere. */
  function armMusicResume() {
    if (musicResumeArmed) return;
    musicResumeArmed = true;
    var resume = function () {
      document.removeEventListener("pointerdown", resume, true);
      document.removeEventListener("keydown", resume, true);
      musicResumeArmed = false;
      if (musicOn && musicAudio && musicAudio.paused) tryPlay(true);
    };
    document.addEventListener("pointerdown", resume, true);
    document.addEventListener("keydown", resume, true);
  }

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
    audio.addEventListener("timeupdate", function () {
      var now = Date.now();
      if (now - musicLastSave >= 1000) { musicLastSave = now; saveMusicState(); }
    });
    audio.addEventListener("play", saveMusicState);
    audio.addEventListener("pause", saveMusicState);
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
    saveMusicState();
    if (navigator.onLine !== false) hideMusicBar();
  }

  function tryPlay(keepIntent) {
    var audio = musicAudio;
    if (!audio) return;
    var token = ++musicPlayToken;
    var p = audio.play();
    if (p && p.catch) p.catch(function () {
      // Ignore a rejection superseded by a newer attempt (e.g. the
      // pending play() of the previous track, aborted when the
      // playlist advanced and changed the source).
      if (token !== musicPlayToken) return;
      // Restore-after-navigation rejection is usually just the
      // autoplay policy: keep intent + toggle state, resume on
      // first interaction instead of turning music off.
      if (keepIntent && musicOn) { armMusicResume(); return; }
      handlePlayFailure();
    });
  }

  function advanceTrack() {
    if (!musicOn || !musicAudio) return;
    musicTrack = (musicTrack + 1) % MUSIC_TRACKS.length;
    musicAudio.src = MUSIC_TRACKS[musicTrack];
    try { musicAudio.currentTime = 0; } catch (e) { /* fresh source */ }
    saveMusicState();
    tryPlay(true);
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
    if (!musicOn) { saveMusicState(); hideMusicBar(); return; }
    // Resume where the playlist left off (track + position are
    // restored in initMusic / kept in the shared element) — never
    // restart from the first track on a toggle or navigation.
    showMusicBar();
    saveMusicState();
    tryPlay(true);
  }

  function initMusic() {
    var btn = document.getElementById("music-toggle");
    if (!btn) return;
    updateMusicButton();
    btn.addEventListener("click", function () { setMusic(!musicOn); });
    // Save position when leaving the page (navigation, tab close,
    // app switch) so the next page resumes seamlessly.
    window.addEventListener("pagehide", saveMusicState);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") saveMusicState();
    });
    // Restore track/position/intent from the previous page. If
    // music was playing, resume it at the saved position; if the
    // browser blocks that (autoplay policy), the toggle stays on
    // and playback resumes on the first interaction anywhere.
    // With no saved state, keep the old best-effort autoplay of
    // the first track; an explicit stored "off" stays off.
    var st = readMusicState();
    if (st) {
      musicTrack = st.track;
      var audio = ensureAudio();
      audio.volume = st.volume;
      if (st.time > 0) {
        var seek = function () {
          try { audio.currentTime = st.time; } catch (e) { /* not seekable yet */ }
        };
        if (audio.readyState >= 1) seek();
        else audio.addEventListener("loadedmetadata", seek, { once: true });
      }
      if (st.playing || storedMusic()) {
        musicOn = true;
        updateMusicButton();
        showMusicBar();
        if (navigator.onLine !== false) tryPlay(true);
        else armMusicResume();
      }
    } else if (navigator.onLine !== false &&
               localStorage.getItem(MUSIC_KEY) !== "off") {
      musicTrack = 0;
      var fresh = ensureAudio();
      var p = fresh.play();
      if (p && p.then) {
        p.then(function () {
          musicOn = true;
          try { localStorage.setItem(MUSIC_KEY, "on"); }
          catch (e) { /* private mode */ }
          updateMusicButton();
          showMusicBar();
          saveMusicState();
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

  /* Live door-codes fallback (2026-12-15): GitHub's schedule trigger
     drops almost every event for this repo, so the static feed can
     sit stale past rotation through no fault of the pipeline. When
     the static room-codes feed is not today's (or fails to load),
     ask the Worker, which fetches the same three public sources and
     applies the same 2-of-3 vote server-side. The Worker answer is
     used only when it carries a complete set dated today; anything
     else keeps the static feed and its honest stale badge. */
  var LIVE_CODES_URL =
    "https://delta-assistant-proxy.abwalfdlmhmwdy40.workers.dev/codes";

  function codesAreToday(data) {
    var today = new Date().toISOString().slice(0, 10);
    return !!(data && data.codes && data.codes.length === 6 &&
      data.codes.every(function (c) {
        return c && c.valid_from === today &&
          /^[0-9]{4}$/.test(c.code || "");
      }));
  }

  function fetchLiveCodes() {
    return fetch(LIVE_CODES_URL, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("live codes HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        return codesAreToday(data) ? data : null;
      })
      .catch(function () { return null; });
  }

  /* Live official-news fallback (2026-12-15, same dropped-schedule
     incident as codes): when the static Steam feed is over 12 hours
     old, ask the Worker, which fetches the same public Steam API
     with the same official-only filter. Used only when it carries
     items at least as new as the static feed's newest; otherwise
     the static feed and its honest stale badge stay. Telegram news
     has no live path on purpose — it is draft-approved first. */
  var LIVE_NEWS_URL =
    "https://delta-assistant-proxy.abwalfdlmhmwdy40.workers.dev/news";

  function newsIsStale(data) {
    if (!data || !data.items || !data.items.length) return true;
    var gen = Date.parse(data.generated_at || "");
    return isNaN(gen) || (Date.now() - gen) > 12 * 3600 * 1000;
  }

  function fetchLiveNews(staticData) {
    return fetch(LIVE_NEWS_URL, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("live news HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        if (!data || !data.items || !data.items.length) return null;
        var liveNewest = data.items[0].date || "";
        var staticNewest = (staticData && staticData.items &&
          staticData.items[0] && staticData.items[0].date) || "";
        return liveNewest >= staticNewest ? data : null;
      })
      .catch(function () { return null; });
  }

  /* Returns {data, fromCache, error}. Never throws. */
  function fetchFeed(name) {
    return fetch(DATA_BASE + name + ".json", { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error(name + " HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        if (name === "room-codes" && !codesAreToday(data)) {
          return fetchLiveCodes().then(function (live) {
            var chosen = live || data;
            writeCache(name, chosen);
            return { data: chosen, fromCache: false, error: null };
          });
        }
        if (name === "news-feed" && newsIsStale(data)) {
          return fetchLiveNews(data).then(function (live) {
            var chosen = live || data;
            writeCache(name, chosen);
            return { data: chosen, fromCache: false, error: null };
          });
        }
        writeCache(name, data);
        return { data: data, fromCache: false, error: null };
      })
      .catch(function (err) {
        if (name === "news-feed") {
          return fetchLiveNews(null).then(function (live) {
            if (live) {
              writeCache(name, live);
              return { data: live, fromCache: false, error: null };
            }
            var cachedNews = readCache(name);
            if (cachedNews) {
              return { data: cachedNews, fromCache: true, error: null };
            }
            return { data: null, fromCache: false, error: err };
          });
        }
        if (name === "room-codes") {
          return fetchLiveCodes().then(function (live) {
            if (live) {
              writeCache(name, live);
              return { data: live, fromCache: false, error: null };
            }
            var cachedLive = readCache(name);
            if (cachedLive) {
              return { data: cachedLive, fromCache: true, error: null };
            }
            return { data: null, fromCache: false, error: err };
          });
        }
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
        ? t("common.minute_ago", { n: fmtNum(1) })
        : t("common.minutes_ago", { n: fmtNum(diffMin) });
    }
    var diffH = Math.round(diffMin / 60);
    if (diffH < 24) {
      return diffH === 1
        ? t("common.hour_ago", { n: fmtNum(1) })
        : t("common.hours_ago", { n: fmtNum(diffH) });
    }
    var diffD = Math.round(diffH / 24);
    return diffD === 1
      ? t("common.day_ago", { n: fmtNum(1) })
      : t("common.days_ago", { n: fmtNum(diffD) });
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

  /* One locale-aware number formatter (Fixes 8): fa renders Persian
     digits with the Persian thousands separator, en renders Latin
     digits. Pure numbers go through Intl.NumberFormat; mixed strings
     (e.g. "12 GB") get their digits swapped so a Latin fragment never
     leaks into a Persian sentence. Codes stay Latin — they are rendered
     directly, never through here. */
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  function fmtNum(value) {
    if (typeof value === "number" || /^-?\d+(\.\d+)?$/.test(String(value))) {
      return new Intl.NumberFormat(lang === "fa" ? "fa-IR" : "en-US")
        .format(Number(value));
    }
    if (lang !== "fa") return String(value);
    return String(value).replace(/\d/g, function (d) { return FA_DIGITS[+d]; })
      .replace(/,/g, "٬");
  }

  /* The Database pages call this one; it is the same formatter. */
  function faNum(value) {
    return fmtNum(value);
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
  function showToast(message, ok) {
    var toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = "";
    toast.appendChild(icon(ok === false ? "icon-alert-triangle"
      : "icon-check"));
    toast.appendChild(document.createTextNode(message));
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 2500);
  }

  /* Copy with honest feedback (reviewer point, 2026-12-13): the
     success toast only shows when a copy actually happened. If the
     Clipboard API rejects, the textarea fallback runs; if that also
     fails, the user is told to type the code manually instead of
     being shown a false "copied". */
  function copyText(text, doneMessage) {
    function done() { showToast(doneMessage); }
    function failed() { showToast(t("common.copy_failed"), false); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {
        if (fallbackCopy(text)) done(); else failed();
      });
    } else if (fallbackCopy(text)) {
      done();
    } else {
      failed();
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
    var ok = false;
    try { ok = document.execCommand("copy"); }
    catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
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

  /* ---------- list paging (Fixes 9) ----------
     Long list pages (crafting 232 recipes, gear 115, weapons 70,
     ...) used to dump every card into the DOM at once — a 108,000px
     page on a phone. The shared pager shows LIST_PAGE_SIZE items
     per batch and a "show more" button for the rest; the page
     resets to the first batch when its filter or search changes.
     Collectibles keeps its own prev/next pager (PAGE_SIZE 50) — it
     already paginates, so it only gets the compact cards and the
     sticky filter bar. */
  var LIST_PAGE_SIZE = 20;

  /* Renders the "show more" button into the page's #pager slot (or
     clears the slot when everything is shown). The label carries
     how many the next batch holds, so the user sees what is left.
     onMore advances the page's shown count and re-renders. */
  function renderShowMore(pagerEl, total, shown, onMore, pageSize) {
    pagerEl.textContent = "";
    if (shown >= total) return;
    var n = Math.min(pageSize || LIST_PAGE_SIZE, total - shown);
    var btn = el("button", "btn btn-ghost show-more-btn",
      t("common.show_more", { n: fmtNum(n) }));
    btn.type = "button";
    btn.addEventListener("click", onMore);
    pagerEl.appendChild(btn);
  }

  /* A collapsed "details" section for a card. The summary is the
     toggle ("Details"); the caller appends the secondary content to
     the returned <details>. Native <details>/<summary>: semantic,
     keyboard-accessible, no JS state to keep — and closed by
     default, so the card's compact height is just its header row
     plus the summary line. */
  function cardDetails() {
    var details = el("details", "card-details");
    details.appendChild(el("summary", null, t("common.details")));
    return details;
  }

  /* ---------- shell init ---------- */

  /* Header stays quiet: music and text size live in the drawer
     settings group, so the brand name never has to truncate. */
  function moveHeaderControlsToDrawer() {
    var drawer = document.getElementById("drawer");
    var music = document.getElementById("music-toggle");
    if (!drawer || !music || document.getElementById("drawer-settings")) return;
    var group = el("div", "drawer-group drawer-settings");
    group.id = "drawer-settings";
    var heading = el("p", "drawer-heading", t("nav.settings"));
    heading.setAttribute("data-i18n", "nav.settings");
    group.appendChild(heading);
    music.classList.add("drawer-control");
    var label = el("span", null, t("music.toggle_label"));
    label.setAttribute("data-i18n", "music.toggle_label");
    music.appendChild(label);
    group.appendChild(music);
    var inner = drawer.querySelector(".drawer-inner") || drawer;
    inner.appendChild(group);
  }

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
    moveHeaderControlsToDrawer();
    initMusic();
    // Bottom navigation for phones (Fixes 7): a fixed bar with the
    // five approved destinations, built here so every page gets it
    // from the one shared core (the drawer markup is static HTML per
    // page; this bar is not). Hidden on wide screens by CSS. The
    // labels use data-i18n so the language toggle re-translates them;
    // aria-current marks the active page (the Map item is current on
    // every Operations hub, the Operations hub itself and the old
    // map.html redirect, since all of them are the map).
    var BOTTOM_NAV = [
      { href: "index.html", icon: "icon-home", key: "nav.home",
        match: ["index.html"] },
      { href: "codes.html", icon: "icon-clock", key: "nav.codes",
        match: ["codes.html"] },
      { href: "operations.html", icon: "icon-globe", key: "nav.operations",
        match: ["ops-zero-dam.html", "ops-layali-grove.html",
                "ops-space-city.html", "ops-tide-prison.html",
                "ops-brakkesh.html", "ops-az3.html", "operations.html",
                "map.html", "rotation.html", "keycards.html"] },
      { href: "builds.html", icon: "icon-gear-backpack", key: "nav.loadout",
        match: ["builds.html", "weapons.html", "gear.html"] },
      { href: "assistant.html", icon: "icon-spark", key: "nav.assistant",
        match: ["assistant.html"] }
    ];
    var currentPage = window.location.pathname.split("/").pop() || "index.html";
    var bottomNav = el("nav", "bottom-nav");
    bottomNav.setAttribute("data-i18n-aria", "nav.primary");
    bottomNav.setAttribute("aria-label", "Primary");
    BOTTOM_NAV.forEach(function (item) {
      var link = el("a", "bottom-nav-link", null);
      link.href = item.href;
      link.appendChild(icon(item.icon));
      // No fallback text: applyStrings fills the label from data-i18n
      // once the strings load (t() here would only return the raw key,
      // since initShell runs before setLang).
      var label = el("span");
      label.setAttribute("data-i18n", item.key);
      link.appendChild(label);
      if (item.match.indexOf(currentPage) !== -1) {
        link.setAttribute("aria-current", "page");
      }
      bottomNav.appendChild(link);
    });
    document.body.appendChild(bottomNav);
    document.body.classList.add("has-bottom-nav");
    // Back to top (Fixes 9): one floating button on every page,
    // shown only after scrolling well past the first screen. It sits
    // above the bottom nav on phones (and above the music bar when
    // it is on — see app.css), so it never covers a control.
    var toTop = el("button", "back-to-top");
    toTop.type = "button";
    toTop.setAttribute("data-i18n-aria", "common.back_to_top");
    toTop.setAttribute("aria-label", t("common.back_to_top"));
    toTop.appendChild(icon("icon-arrow-up"));
    toTop.addEventListener("click", function () {
      var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    });
    document.body.appendChild(toTop);
    var toggleToTop = function () {
      toTop.classList.toggle("show", window.scrollY > 800);
    };
    window.addEventListener("scroll", toggleToTop, { passive: true });
    toggleToTop();
    // Hierarchical drawer nav (Phase 9 Part 1). The drawer is hidden
    // with visibility (not display) so the transition runs, and hidden
    // links are unreachable by keyboard while it is closed. Esc closes
    // it and returns focus to the hamburger button.
    var navBtn = document.getElementById("nav-toggle");
    var drawer = document.getElementById("drawer");
    var backdrop = document.getElementById("drawer-backdrop");
    /* Roadmap Phase 1: missions link injected once here instead of
       editing the static drawer markup on every page. */
    if (drawer && !drawer.querySelector('a[href="missions.html"]')) {
      var rot = drawer.querySelector('a[href="rotation.html"]');
      if (rot) {
        var ml = el("a", "nav-link", null);
        ml.href = "missions.html";
        ml.setAttribute("data-i18n", "nav.missions");
        ml.textContent = t("nav.missions");
        if (window.location.pathname.split("/").pop() === "missions.html") {
          ml.setAttribute("aria-current", "page");
        }
        rot.parentNode.insertBefore(ml, rot.nextSibling);
      }
    }
    /* Phase 2: tools link injected the same way, right after the
       missions link (or rotation where missions is static). */
    if (drawer && !drawer.querySelector('a[href="tools.html"]')) {
      var anchor = drawer.querySelector('a[href="missions.html"]') ||
        drawer.querySelector('a[href="rotation.html"]');
      if (anchor) {
        var tl = el("a", "nav-link", null);
        tl.href = "tools.html";
        tl.setAttribute("data-i18n", "nav.tools");
        tl.textContent = t("nav.tools");
        if (window.location.pathname.split("/").pop() === "tools.html") {
          tl.setAttribute("aria-current", "page");
        }
        anchor.parentNode.insertBefore(tl, anchor.nextSibling);
      }
    }
    /* Phase 4: squad link. Static in every drawer; injected here
       too so a page whose markup missed it still gets the link,
       right after the tools link. */
    if (drawer && !drawer.querySelector('a[href="squad.html"]')) {
      var squadAnchor = drawer.querySelector('a[href="tools.html"]') ||
        drawer.querySelector('a[href="missions.html"]') ||
        drawer.querySelector('a[href="rotation.html"]');
      if (squadAnchor) {
        var sl = el("a", "nav-link", null);
        sl.href = "squad.html";
        sl.setAttribute("data-i18n", "nav.squad");
        sl.textContent = t("nav.squad");
        if (window.location.pathname.split("/").pop() === "squad.html") {
          sl.setAttribute("aria-current", "page");
        }
        squadAnchor.parentNode.insertBefore(sl, squadAnchor.nextSibling);
      }
    }
    /* Grouped drawer (2026-12-27): the flat 30-link drawer needed a
       long scroll to reach the end. Links are regrouped here, in the
       one shared core, by the job the player came to do — daily
       checks first and open, then maps, the database, tools and
       settings, each collapsible so the whole menu fits the first
       phone screen. Every destination stays, exactly once; the
       static per-page markup remains the source of the links. The
       group holding the current page starts open. */
    /* Warfare map pages, in hub order (data/warfare-maps.json). The
       static drawer markup only carries the Warfare hub link, so
       the 14 map links are built here to give Warfare the same
       shape as Operations in the menu. */
    var WARFARE_MAPS = [
      ["warfare-zenith-port.html", "Zenith Port"],
      ["warfare-ascension.html", "Ascension"],
      ["warfare-trench-lines.html", "Trench Lines"],
      ["warfare-threshold.html", "Threshold"],
      ["warfare-shafted.html", "Shafted"],
      ["warfare-the-mog.html", "The Mog"],
      ["warfare-coliseum.html", "Coliseum"],
      ["warfare-monument.html", "Monument"],
      ["warfare-cyclone.html", "Cyclone"],
      ["warfare-fault.html", "Fault"],
      ["warfare-trainwreck.html", "Trainwreck"],
      ["warfare-knife-edge.html", "Knife Edge"],
      ["warfare-aftershock.html", "Aftershock"],
      ["warfare-cracked.html", "Cracked"]
    ];
    var DRAWER_GROUPS = [
      { key: "nav.daily", open: true, hrefs: ["index.html", "codes.html",
        "rotation.html", "missions.html", "news.html", "history.html"] },
      { key: "nav.maps", hrefs: ["operations.html", "ops-zero-dam.html",
        "ops-layali-grove.html", "ops-space-city.html",
        "ops-tide-prison.html", "ops-brakkesh.html", "ops-az3.html",
        "warfare.html"] },
      { key: "nav.database", hrefs: ["operators.html", "weapons.html",
        "builds.html", "gear.html", "ammo-chart.html",
        "collectibles.html", "crafting.html", "consumables.html",
        "fishing.html", "blacksite.html", "market.html"] },
      { key: "nav.tools", hrefs: ["tools.html", "squad.html",
        "assistant.html", "search.html"] }
    ];
    function drawerGroup(key, open) {
      var group = el("div", "drawer-group drawer-collapsible");
      var toggle = el("button", "drawer-group-toggle");
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      var label = el("span", "drawer-group-label");
      label.setAttribute("data-i18n", key);
      label.textContent = t(key);
      toggle.appendChild(label);
      var count = el("span", "drawer-count");
      toggle.appendChild(count);
      var chev = el("span", "drawer-chevron");
      chev.setAttribute("aria-hidden", "true");
      toggle.appendChild(chev);
      var body = el("div", "drawer-group-body");
      body.id = "drawer-group-" + key.replace(/\W/g, "-");
      toggle.setAttribute("aria-controls", body.id);
      body.hidden = !open;
      toggle.addEventListener("click", function () {
        var nowOpen = body.hidden;
        body.hidden = !nowOpen;
        toggle.setAttribute("aria-expanded", nowOpen ? "true" : "false");
      });
      group.appendChild(toggle);
      group.appendChild(body);
      group._body = body;
      group._count = count;
      group._toggle = toggle;
      return group;
    }
    if (drawer && !drawer.querySelector(".drawer-collapsible")) {
      var inner = drawer.querySelector(".drawer-inner") || drawer;
      var byHref = {};
      drawer.querySelectorAll("a.nav-link").forEach(function (a) {
        byHref[(a.getAttribute("href") || "").split("/").pop()] = a;
      });
      var placed = {};
      var frag = document.createDocumentFragment();
      DRAWER_GROUPS.forEach(function (spec) {
        var links = spec.hrefs.map(function (h) { return byHref[h]; })
          .filter(Boolean);
        if (!links.length) return;
        var hasCurrent = links.some(function (a) {
          return a.getAttribute("aria-current") === "page";
        });
        var group = drawerGroup(spec.key, !!spec.open || hasCurrent);
        links.forEach(function (a) {
          placed[(a.getAttribute("href") || "").split("/").pop()] = true;
        });
        if (spec.key === "nav.maps") {
          /* Symmetric modes (approved sample 2026-12-27): only two
             rows, Operations and Warfare, each expanding its own
             maps; opening one closes the other. The hub pages stay
             reachable as the first link inside each list. */
          var modes = [];
          var modeRow = function (labelKey, hubHref, hubKey, mapLinks) {
            var row = el("div", "drawer-mode");
            var toggle = el("button", "drawer-mode-toggle");
            toggle.type = "button";
            var label = el("span", "drawer-mode-label");
            label.setAttribute("data-i18n", labelKey);
            label.textContent = t(labelKey);
            toggle.appendChild(label);
            var count = el("span", "drawer-count");
            count.textContent = String(mapLinks.length);
            toggle.appendChild(count);
            var chev = el("span", "drawer-chevron");
            chev.setAttribute("aria-hidden", "true");
            toggle.appendChild(chev);
            var body = el("div", "drawer-mode-body");
            body.id = "drawer-mode-" + labelKey.replace(/\W/g, "-");
            toggle.setAttribute("aria-controls", body.id);
            var hub = byHref[hubHref];
            if (hub && mapLinks.some(function (a) {
              return a.getAttribute("aria-current") === "page";
            })) {
              /* The static markup marks the hub current on map
                 pages; the map link itself is the current page. */
              hub.removeAttribute("aria-current");
            }
            if (hub) {
              hub.setAttribute("data-i18n", hubKey);
              hub.textContent = t(hubKey);
              body.appendChild(hub);
            }
            mapLinks.forEach(function (a) { body.appendChild(a); });
            var startsOpen = mapLinks.concat(hub ? [hub] : []).some(
              function (a) {
                return a.getAttribute("aria-current") === "page";
              });
            body.hidden = !startsOpen;
            toggle.setAttribute("aria-expanded",
              startsOpen ? "true" : "false");
            toggle.classList.toggle("is-open", startsOpen);
            toggle.addEventListener("click", function () {
              var nowOpen = body.hidden;
              modes.forEach(function (m) {
                m.body.hidden = true;
                m.toggle.setAttribute("aria-expanded", "false");
                m.toggle.classList.remove("is-open");
              });
              body.hidden = !nowOpen;
              toggle.setAttribute("aria-expanded",
                nowOpen ? "true" : "false");
              toggle.classList.toggle("is-open", nowOpen);
            });
            row.appendChild(toggle);
            row.appendChild(body);
            modes.push({ toggle: toggle, body: body });
            return row;
          };
          var opsLinks = spec.hrefs.slice(1, 7).map(function (h) {
            return byHref[h];
          }).filter(Boolean);
          var warfareLinks = WARFARE_MAPS.map(function (pair) {
            var a = el("a", "nav-link nav-sub", pair[1]);
            a.href = pair[0];
            a.setAttribute("dir", "ltr");
            if (currentPage === pair[0]) {
              a.setAttribute("aria-current", "page");
            }
            return a;
          });
          group._body.appendChild(modeRow("nav.operations",
            "operations.html", "nav.all_operations", opsLinks));
          group._body.appendChild(modeRow("nav.warfare",
            "warfare.html", "nav.all_warfare", warfareLinks));
          var anyCurrent = warfareLinks.some(function (a) {
            return a.getAttribute("aria-current") === "page";
          });
          if (anyCurrent && group._body.hidden) {
            group._body.hidden = false;
            group._toggle.setAttribute("aria-expanded", "true");
          }
          group._count.textContent = "";
        } else {
          links.forEach(function (a) { group._body.appendChild(a); });
          group._count.textContent = String(links.length);
        }
        frag.appendChild(group);
      });
      /* Anything not in a group (About) keeps its own row; nothing
         is dropped if a page markup ever gains a new link. */
      Object.keys(byHref).forEach(function (h) {
        if (placed[h]) return;
        var row = el("div", "drawer-group drawer-single");
        row.appendChild(byHref[h]);
        frag.appendChild(row);
      });
      /* Settings (music + text size) becomes the last collapsible
         group; its id stays on the body so the font-size control
         appended later still lands inside it. */
      var settings = document.getElementById("drawer-settings");
      if (settings) {
        var sGroup = drawerGroup("nav.settings", false);
        settings.querySelectorAll("button").forEach(function (b) {
          sGroup._body.appendChild(b);
        });
        sGroup._body.id = "drawer-settings";
        sGroup._toggle.setAttribute("aria-controls", "drawer-settings");
        sGroup._count.textContent = "";
        frag.appendChild(sGroup);
        settings.remove();
      }
      /* Today's codes pinned above the groups: one step from any
         page, whatever group is open or closed. It repeats the
         daily group's codes destination on purpose. */
      var pinned = el("div", "drawer-group drawer-pinned");
      var pinnedLink = el("a", "nav-link drawer-pinned-codes", null);
      pinnedLink.href = "codes.html";
      pinnedLink.setAttribute("data-i18n", "nav.codes_today");
      pinnedLink.textContent = t("nav.codes_today");
      if (currentPage === "codes.html") {
        pinnedLink.setAttribute("aria-current", "page");
      }
      pinned.appendChild(pinnedLink);
      inner.textContent = "";
      inner.appendChild(pinned);
      inner.appendChild(frag);
    }
    if (navBtn && drawer) {
      navBtn.insertBefore(icon("icon-menu"), navBtn.firstChild);
      var lastFocus = null;
      var openDrawer = function () {
        lastFocus = document.activeElement;
        drawer.classList.add("open");
        if (backdrop) { backdrop.hidden = false; void backdrop.offsetWidth; backdrop.classList.add("show"); }
        navBtn.setAttribute("aria-expanded", "true");
        var first = drawer.querySelector(".drawer-group-toggle") || drawer.querySelector("a.nav-link");
        if (first) first.focus();
      };
      var closeDrawer = function () {
        drawer.classList.remove("open");
        if (backdrop) {
          backdrop.classList.remove("show");
          setTimeout(function () { if (!drawer.classList.contains("open")) backdrop.hidden = true; }, 160);
        }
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
        if (e.key === "Tab" && drawer.classList.contains("open")) {
          // Focus trap (#42.3): wrap Tab inside the open drawer.
          var focusables = Array.prototype.filter.call(
            drawer.querySelectorAll("a[href], button:not([disabled])"),
            function (n) { return n.offsetParent !== null; });
          if (!focusables.length) return;
          var firstEl = focusables[0];
          var lastEl = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === firstEl) {
            e.preventDefault(); lastEl.focus();
          } else if (!e.shiftKey && document.activeElement === lastEl) {
            e.preventDefault(); firstEl.focus();
          }
        }
      });
    }
    // Service worker (PWA) — same-origin, best effort.
    if ("serviceWorker" in navigator) {
      var hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
        .then(function (reg) {
          reg.update().catch(function () {});
          document.addEventListener("visibilitychange", function () {
            if (document.visibilityState === "visible") {
              reg.update().catch(function () {});
            }
          });
        }).catch(function () { /* offline PWA unavailable */ });
      var updateToastShown = false;
      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (!hadController || updateToastShown) return;
        updateToastShown = true;
        showToast(t("common.update_ready"));
      });
    }
  }

  /* ---------- soft navigation (seamless music) ----------
     Internal page-to-page moves swap only the page content; the
     header, drawer, bottom nav and the music bar (with its <audio>
     element) stay alive, so playback never cuts. Map pages
     (ops-*.html, map.html) and the miniapp keep full navigation —
     Leaflet teardown/re-init is not worth the risk — and fall back
     to the localStorage music resume. Any error also falls back to
     a full navigation. External links are never touched. */
  var pageIntervals = [];
  var nativeSetInterval = window.setInterval;
  window.setInterval = function () {
    var id = nativeSetInterval.apply(window, arguments);
    pageIntervals.push(id);
    return id;
  };
  function clearPageIntervals() {
    pageIntervals.forEach(function (id) { window.clearInterval(id); });
    pageIntervals = [];
  }
  var MAP_PAGE = /(^|\/)(ops-[^\/]+|map|miniapp)\.html$/;
  var softNavBusy = false;
  var softNavQueued = null;

  function isSoftTarget(url) {
    if (url.origin !== window.location.origin) return false;
    if (!/\.html$/.test(url.pathname) && url.pathname.slice(-1) !== "/") return false;
    if (MAP_PAGE.test(url.pathname)) return false;
    if (MAP_PAGE.test(window.location.pathname)) return false;
    return true;
  }
  function shellNode(node) {
    if (node.nodeType !== 1) return true;
    if (node.tagName === "SCRIPT") return true;
    return node.classList.contains("skip-link") ||
      node.classList.contains("site-header") ||
      node.classList.contains("drawer") ||
      node.classList.contains("drawer-backdrop") ||
      node.classList.contains("toast") ||
      node.classList.contains("bottom-nav") ||
      node.classList.contains("back-to-top") ||
      node.classList.contains("music-bar") ||
      node.id === "gl" ||                 /* liquid WebGL canvas: one per document (audit F3) */
      node.id === "soft-nav-live";
  }
  function closeDrawerSoft() {
    var drawer = document.getElementById("drawer");
    var backdrop = document.getElementById("drawer-backdrop");
    var navBtn = document.getElementById("nav-toggle");
    if (drawer) drawer.classList.remove("open");
    if (backdrop) { backdrop.classList.remove("show"); backdrop.hidden = true; }
    if (navBtn) navBtn.setAttribute("aria-expanded", "false");
  }
  function markCurrent(file) {
    document.querySelectorAll(".drawer a.nav-link").forEach(function (a) {
      var href = (a.getAttribute("href") || "").split("/").pop();
      if (href === file) {
        a.setAttribute("aria-current", "page");
        /* Soft nav keeps the drawer alive: open the group that now
           holds the current page so it is never hidden. */
        var body = a.closest(".drawer-group-body");
        if (body && body.hidden) {
          body.hidden = false;
          var tg = body.parentNode.querySelector(".drawer-group-toggle");
          if (tg) tg.setAttribute("aria-expanded", "true");
        }
      } else a.removeAttribute("aria-current");
    });
    var GROUPS = {
      "operations.html": ["ops-zero-dam.html", "ops-layali-grove.html",
        "ops-space-city.html", "ops-tide-prison.html", "ops-brakkesh.html",
        "ops-az3.html", "operations.html", "map.html", "rotation.html",
        "keycards.html"],
      "builds.html": ["builds.html", "weapons.html", "gear.html"]
    };
    document.querySelectorAll(".bottom-nav-link").forEach(function (a) {
      var href = (a.getAttribute("href") || "").split("/").pop();
      var on = href === file || (GROUPS[href] && GROUPS[href].indexOf(file) !== -1);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }
  function syncStyles(doc) {
    var want = [];
    doc.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) {
      want.push(l.getAttribute("href"));
    });
    var jobs = [];
    document.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) {
      if (want.indexOf(l.getAttribute("href")) === -1) l.remove();
    });
    want.forEach(function (href) {
      if (document.querySelector('link[rel="stylesheet"][href="' + href + '"]')) return;
      jobs.push(new Promise(function (resolve) {
        var link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = href;
        link.onload = resolve;
        link.onerror = resolve;
        document.head.appendChild(link);
      }));
    });
    return Promise.all(jobs);
  }
  function loadPageScripts(doc) {
    var srcs = [];
    doc.querySelectorAll("script[src]").forEach(function (s) {
      var src = s.getAttribute("src");
      if (src && src.indexOf("assets/js/app.js") === -1) srcs.push(src);
    });
    document.querySelectorAll("script[data-soft-page]").forEach(function (s) { s.remove(); });
    var handlers = [];
    var nativeAdd = document.addEventListener;
    document.addEventListener = function (type, fn, opts) {
      if (type === "DOMContentLoaded" && typeof fn === "function") {
        handlers.push(fn);
        return;
      }
      return nativeAdd.call(document, type, fn, opts);
    };
    var chain = Promise.resolve();
    srcs.forEach(function (src) {
      chain = chain.then(function () {
        return new Promise(function (resolve, reject) {
          var s = document.createElement("script");
          s.src = src;
          s.async = false;
          s.setAttribute("data-soft-page", "1");
          s.onload = resolve;
          s.onerror = reject;
          document.body.appendChild(s);
        });
      });
    });
    return chain.then(function () {
      document.addEventListener = nativeAdd;
      handlers.forEach(function (fn) {
        try { fn(); } catch (e) { /* page init error: content still shown */ }
      });
    }, function (err) {
      document.addEventListener = nativeAdd;
      throw err;
    });
  }
  function softNavigate(url, opts) {
    opts = opts || {};
    if (softNavBusy) {
      // Queue the latest request (popstate especially: the URL has
      // already changed, dropping it desyncs URL and content).
      softNavQueued = { url: url, opts: opts };
      return Promise.resolve(false);
    }
    softNavBusy = true;
    document.body.classList.add("soft-nav-loading");
    return fetch(url.href, { credentials: "same-origin",
                             headers: { "Accept": "text/html" } })
      .then(function (r) {
        if (!r.ok) throw new Error("soft nav " + r.status);
        return r.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        if (!doc.querySelector("main") || !doc.querySelector(".site-header")) {
          throw new Error("soft nav: unexpected page");
        }
        return syncStyles(doc).then(function () { return doc; });
      })
      .then(function (doc) {
        clearPageIntervals();
        if (window.DFT) window.DFT.onLanguageChange = null;
        var anchor = document.getElementById("toast");
        Array.prototype.slice.call(document.body.children).forEach(function (node) {
          if (!shellNode(node)) node.remove();
        });
        Array.prototype.slice.call(doc.body.children).forEach(function (node) {
          if (!shellNode(node)) {
            document.body.insertBefore(document.importNode(node, true), anchor);
          }
        });
        ["description", "og:title", "og:description"].forEach(function (name) {
          var from = doc.querySelector('meta[name="' + name + '"], meta[property="' + name + '"]');
          var to = document.querySelector('meta[name="' + name + '"], meta[property="' + name + '"]');
          if (from && to) to.setAttribute("content", from.getAttribute("content") || "");
        });
        if (!opts.pop) {
          try {
            var cur = history.state || {};
            cur.dftSoft = true;
            cur.scroll = window.scrollY;
            history.replaceState(cur, "");
            history.pushState({ dftSoft: true, scroll: 0 }, "", url.href);
          } catch (e) { /* history unavailable */ }
        }
        document.documentElement.classList.toggle(
          "has-hero", !!doc.getElementById("hero-slider"));
        closeDrawerSoft();
        markCurrent(url.pathname.split("/").pop() || "index.html");
        applyStrings();
        return loadPageScripts(doc);
      })
      .then(function () {
        applyStrings();
        var y = opts.pop && opts.scroll ? opts.scroll : 0;
        window.scrollTo(0, y);
        var main = document.querySelector("main");
        if (main && !opts.pop) {
          main.setAttribute("tabindex", "-1");
          main.focus({ preventScroll: true });
        }
        var live = document.getElementById("soft-nav-live");
        if (live) live.textContent = document.title;
        try { window.dispatchEvent(new CustomEvent("dft:pageview", { detail: { path: location.pathname } })); } catch (e) {}
        softNavBusy = false;
        document.body.classList.remove("soft-nav-loading");
        if (softNavQueued) {
          var q = softNavQueued; softNavQueued = null;
          softNavigate(q.url, q.opts);
        }
        return true;
      })
      .catch(function () {
        softNavBusy = false;
        document.body.classList.remove("soft-nav-loading");
        window.location.href = url.href;
        return false;
      });
  }
  function initSoftNav() {
    if (!window.fetch || !window.DOMParser || !history.pushState) return;
    if (MAP_PAGE.test(window.location.pathname)) return;
    var live = el("div", "visually-hidden");
    live.id = "soft-nav-live";
    live.setAttribute("aria-live", "polite");
    document.body.appendChild(live);
    try {
      var st = history.state || {};
      st.dftSoft = true;
      if (typeof st.scroll !== "number") st.scroll = 0;
      history.replaceState(st, "");
    } catch (e) { /* ignore */ }
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest ? e.target.closest("a[href]") : null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      var url;
      try { url = new URL(a.href, window.location.href); } catch (err) { return; }
      if (url.pathname === window.location.pathname && url.hash) return;
      if (url.href === window.location.href) { e.preventDefault(); return; }
      if (!isSoftTarget(url)) return;
      e.preventDefault();
      softNavigate(url);
    });
    document.addEventListener("submit", function (e) {
      /* A page form that handled its own submit (e.g. the assistant
         chat composer) must never be soft-navigated: that reloaded
         the page and wiped the conversation (Spider, 2026-12-13). */
      if (e.defaultPrevented) return;
      var form = e.target;
      if (form && form.hasAttribute &&
          form.hasAttribute("data-no-soft-nav")) return;
      if (!form || (form.method && form.method.toLowerCase() !== "get")) return;
      var url;
      try { url = new URL(form.action || window.location.href, window.location.href); }
      catch (err) { return; }
      if (!isSoftTarget(url)) return;
      var data = new FormData(form);
      data.forEach(function (v, k) { url.searchParams.set(k, v); });
      e.preventDefault();
      softNavigate(url);
    });
    window.addEventListener("popstate", function (e) {
      var url = new URL(window.location.href);
      if (!isSoftTarget(url)) { window.location.reload(); return; }
      softNavigate(url, { pop: true,
                          scroll: e.state && e.state.scroll ? e.state.scroll : 0 });
    });
  }


  window.DFT = {
    el: el,
    icon: icon,
    faNum: faNum,
    fmtNum: fmtNum,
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
    readFeedCache: readCache,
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
    LIST_PAGE_SIZE: LIST_PAGE_SIZE,
    renderShowMore: renderShowMore,
    cardDetails: cardDetails,
    focusHashTarget: function () {
      if (!window.location.hash) return;
      var target = document.getElementById(
        decodeURIComponent(window.location.hash.slice(1)));
      if (!target) return;
      target.querySelectorAll("details").forEach(function (d) {
        d.open = true;
      });
      target.classList.add("is-hash-target");
      target.scrollIntoView({ block: "center" });
    },
    initShell: initShell,
    get lang() { return lang; },
    DATA_BASE: DATA_BASE
  };

  document.addEventListener("DOMContentLoaded", function () {
    initShell();
    initSoftNav();
    // Screen modules wait on DFT.ready before their first render.
    DFT.ready = setLang(storedLang());
  });
})();

  /* Section 3: font size, install, weak-internet light mode */
  function initSection3(){
    var fs=parseFloat(localStorage.getItem("dft-font")||"1")||1;
    document.documentElement.style.fontSize=(16*fs)+"px";
    if(navigator.connection&&(navigator.connection.saveData||/2g/.test(navigator.connection.effectiveType||""))){
      document.documentElement.classList.add("lite");
      document.querySelectorAll("img[loading]").forEach(function(i){i.loading="lazy";});
    }
    var host=document.getElementById("drawer-settings")||document.getElementById("theme-toggle");
    if(!host||document.getElementById("font-toggle"))return;
    var b=document.createElement("button");b.id="font-toggle";b.type="button";b.className="icon-btn drawer-control";
    b.textContent="A+ ";
    var fl=document.createElement("span");fl.setAttribute("data-i18n","common.font_size");fl.textContent=(window.DFT&&DFT.t)?DFT.t("common.font_size"):"Text size";b.appendChild(fl);
    b.setAttribute("aria-label","Text size");
    b.onclick=function(){fs=fs>=1.25?0.9:fs+0.125;localStorage.setItem("dft-font",fs);document.documentElement.style.fontSize=(16*fs)+"px";};
    host.appendChild(b);
    var deferred=null;
    window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();deferred=e;
      var ib=document.createElement("button");ib.type="button";ib.className="icon-btn";ib.textContent="⬇";ib.setAttribute("aria-label","Install app");
      ib.onclick=function(){if(deferred){deferred.prompt();deferred=null;ib.remove();}};
      host.appendChild(ib);});
  }
  document.addEventListener("DOMContentLoaded",initSection3);
