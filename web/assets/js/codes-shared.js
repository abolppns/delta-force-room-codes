/* Delta Watch — shared door-codes renderer (Fixes 7;
   freshness + auto-refresh added 2026-12-13 after a reviewer asked
   for unmistakable stale marking and refresh without reload).
   The codes page (codes.html) and the wiki home (index.html) show the
   same codes from the same feed, so the render logic lives here once
   — a page calls DFT.renderDoorCodes() with its own containers and
   gets load()/render()/refresh() back. No duplicated render logic,
   no second copy of the data.

   Freshness is derived only from real feed fields: per-code
   `valid_from` vs today (UTC — codes rotate around midnight UTC),
   the feed `status`, and whether the data came from the offline
   cache. A code whose valid_from is before today is ALWAYS marked
   «قدیمی — کد امروز نیست» (old — not today's code), whatever the
   feed status says, so yesterday's code can never look like today's.
   The status line shows the last successful fetch in Tehran time
   plus a relative time. Nothing is invented: a missing timestamp
   renders as "unknown", never as a made-up time.

   Auto-refresh: the feed is re-fetched every 5 minutes while the
   tab is visible and online (the pipeline itself runs every 30
   minutes, so 5 minutes catches a rotation quickly without hammering
   a static file). Failures back off (5 → 10 → 20 → 30 min cap).
   The UI only re-renders when the codes/status actually changed,
   with a subtle «به‌روز شد» note — no skeleton, no layout jump. */

"use strict";

(function () {
  var DFT = window.DFT;
  var MAP_SLUGS = {
    "Zero Dam": "zero_dam",
    "Layali Grove": "layali",
    "Brakkesh": "brakkesh",
    "Space City": "space_city",
    "Tide Prison": "tide_prison",
    "AZ3": "az3"
  };
  var MAP_ICONS = {
    "Zero Dam": "map-zero-dam",
    "Layali Grove": "map-layali",
    "Brakkesh": "map-brakkesh",
    "Space City": "map-space-city",
    "Tide Prison": "map-tide-prison",
    "AZ3": "map-az3"
  };
  var POLL_MS = 5 * 60 * 1000;
  var POLL_MAX_MS = 30 * 60 * 1000;

  function todayUtc() {
    return new Date().toISOString().slice(0, 10);
  }

  /* One code's freshness: "fresh" | "unverified" | "failed" | "stale".
     Stale wins over everything: an old code must never look current,
     even if the fetch also failed. */
  function codeFreshness(code, data, fromCache) {
    var validFrom = code && code.valid_from;
    if (validFrom && validFrom < todayUtc()) return "stale";
    if (data && data.status === "stale") return "stale";
    if (code && code.status === "stale") return "stale";
    if (fromCache || (data && (data.status === "conflict" ||
        data.status === "paused"))) return "failed";
    if ((data && data.status === "unverified") ||
        (code && code.status === "unverified")) return "unverified";
    if (!validFrom) return "unverified";
    return "fresh";
  }

  var RANK = { fresh: 0, unverified: 1, failed: 2, stale: 3 };

  function overallFreshness(data, fromCache) {
    var codes = (data && data.codes) || [];
    if (!codes.length) {
      return data && data.status === "stale" ? "stale" : "failed";
    }
    var worst = "fresh";
    codes.forEach(function (code) {
      var f = codeFreshness(code, data, fromCache);
      if (RANK[f] > RANK[worst]) worst = f;
    });
    return worst;
  }

  function tehranTime(iso) {
    if (!iso) return "";
    var date = new Date(iso);
    if (isNaN(date)) return "";
    try {
      return new Intl.DateTimeFormat(
        DFT.lang === "fa" ? "fa-IR" : "en-GB",
        { timeZone: "Asia/Tehran", dateStyle: "medium",
          timeStyle: "short" }).format(date);
    } catch (e) {
      return "";
    }
  }

  function validFromLabel(dateStr) {
    if (!dateStr) return "";
    var date = new Date(dateStr + "T12:00:00Z");
    if (isNaN(date)) return dateStr;
    return date.toLocaleDateString(DFT.lang === "fa" ? "fa-IR" : "en-GB",
      { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  }

  function mapName(code) {
    var slug = MAP_SLUGS[code.map];
    return slug ? DFT.t("maps." + slug) : code.map;
  }

  /* One shared message for the clipboard: the page title, then one
     line per map ("Map name: CODE") in the current language. Codes
     stay Latin digits — that is what the game accepts. */
  function copyAllText(codes) {
    var lines = [DFT.t("home.title")];
    var day = codes && codes[0] && codes[0].valid_from;
    if (day) lines.push(validFromLabel(day));
    codes.forEach(function (code) {
      lines.push(mapName(code) + ": " + code.code);
    });
    return lines.join("\n");
  }

  function codesUrl() {
    try { return new URL("codes.html", window.location.href).href; }
    catch (e) { return "codes.html"; }
  }

  /* Share via the phone share sheet when available; otherwise the
     same text lands on the clipboard so Telegram/WhatsApp paste
     still works everywhere. */
  function shareText(text) {
    if (navigator.share) {
      navigator.share({ title: DFT.t("home.title"), text: text,
                        url: codesUrl() }).catch(function () {});
    } else {
      DFT.copyText(text + "\n" + codesUrl(), DFT.t("home.share_copied"));
    }
  }

  /* New-code notification (Section 2): opt-in, shared with the
     squad page settings (dft-notify). No push server exists on
     GitHub Pages, so this fires while a codes/home tab is open
     (including hidden) or on the next visit after a rotation —
     never while the site is fully closed. The button label and
     toast say exactly that. */
  function notifyEnabled() {
    try {
      var v = JSON.parse(localStorage.getItem("dft-notify") || "null");
      return !v || v.codes !== false;
    } catch (e) { return true; }
  }
  function setNotifyEnabled(on) {
    try {
      var v = JSON.parse(localStorage.getItem("dft-notify") || "null") || {};
      v.codes = on;
      if (v.news === undefined) v.news = true;
      localStorage.setItem("dft-notify", JSON.stringify(v));
    } catch (e) { /* private mode */ }
  }
  function showCodesNotification(codes) {
    if (!("Notification" in window) ||
        Notification.permission !== "granted" || !notifyEnabled()) return;
    var title = DFT.t("squad.notify_codes_title");
    var options = {
      body: DFT.t("squad.notify_codes_body", { codes: (codes || []).map(
        function (c) { return mapName(c) + " " + c.code; }).join(" · ") }),
      tag: "dft-codes", icon: "assets/icons/icon-192.png"
    };
    function fallback() {
      try { new Notification(title, options); } catch (e) { /* denied */ }
    }
    if ("serviceWorker" in navigator &&
        navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg && reg.showNotification) {
          return reg.showNotification(title, options);
        }
        fallback();
      }).catch(fallback);
    } else { fallback(); }
  }

  function signature(data) {
    if (!data) return "";
    return JSON.stringify({
      status: data.status,
      generated_at: data.generated_at,
      codes: (data.codes || []).map(function (c) {
        return [c.map, c.code, c.valid_from, c.status];
      })
    });
  }

  /* cfg: { codesEl, statusEl, bannerEl, offlineEl, countdownEl,
     copyAllEl } — any element may be null when the page does not
     have it (the home page has no offline bar of its own). */
  function renderDoorCodes(cfg) {
    var lastResult = null;
    var lastSignature = "";
    var renderedDay = todayUtc();
    var pollDelay = POLL_MS;
    var pollTimer = null;
    var minuteTimer = null;
    var secondTimer = null;
    var updatedTimer = null;
    var showUpdated = false;
    var alive = true;

    function cleanup() {
      alive = false;
      if (pollTimer) clearTimeout(pollTimer);
      if (minuteTimer) clearInterval(minuteTimer);
      if (secondTimer) clearInterval(secondTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    }

    /* Soft navigation swaps the page body; when our container leaves
       the document this view is dead and its timers must stop. */
    function stillAlive() {
      if (alive && cfg.codesEl && !document.contains(cfg.codesEl)) {
        cleanup();
      }
      return alive;
    }

    /* The time to the next codes uses home.countdown_time, whose
       units live in the string — no hardcoded "h"/"m", and the
       numbers go through DFT.fmtNum, so the fa UI shows Persian
       digits ("حدود ۲۱ ساعت و ۳۲ دقیقه دیگر") instead of "~21h 32m". */
    function renderCountdown() {
      var node = cfg.countdownEl;
      if (!node) return;
      var left = DFT.timeToMidnightUTC();
      var text = DFT.t("home.countdown_label") + " (" +
        DFT.t("home.countdown_time",
              { h: DFT.fmtNum(left.h), m: DFT.fmtNum(left.m),
                s: DFT.fmtNum(left.s || 0) }) + ")";
      node.textContent = "";
      node.appendChild(document.createTextNode(text));
      var note = DFT.el("span", null, " — " + DFT.t("home.countdown_note"));
      node.appendChild(note);
      var bar = DFT.el("span", "countdown-progress");
      bar.setAttribute("aria-hidden", "true");
      var fill = DFT.el("i");
      var elapsed = 86400 - (left.totalSeconds || 0);
      fill.style.width = Math.min(100, Math.max(0,
        elapsed / 864)) + "%";
      bar.appendChild(fill);
      node.appendChild(bar);
    }

    function renderStatus(result) {
      var data = result.data;
      var fresh = overallFreshness(data, result.fromCache);
      var bar = cfg.statusEl;
      if (bar) {
        bar.textContent = "";
        var chip = DFT.el("span", "chip chip-" + fresh);
        chip.appendChild(DFT.icon(fresh === "fresh" ? "icon-check-circle"
          : fresh === "failed" ? "icon-x-circle" : "icon-clock"));
        chip.appendChild(document.createTextNode(
          DFT.t("home." + fresh + "_badge")));
        bar.appendChild(chip);
        var lastIso = data.last_success_at || data.generated_at;
        var absolute = tehranTime(lastIso);
        var last = DFT.el("span", "last-checked", absolute
          ? DFT.t("home.last_success", {
              time: absolute,
              relative: DFT.relativeTime(lastIso) })
          : DFT.t("home.last_success_unknown"));
        bar.appendChild(last);
        if (showUpdated) {
          var upd = DFT.el("span", "auto-updated",
            DFT.t("home.auto_updated"));
          upd.setAttribute("role", "status");
          bar.appendChild(upd);
        }
      }

      var slot = cfg.bannerEl;
      if (slot) {
        slot.textContent = "";
        if (fresh === "stale") {
          slot.appendChild(DFT.banner("warning", "status.stale",
            "home.stale_banner_strong"));
        } else if (data.status === "conflict") {
          slot.appendChild(DFT.banner("danger", "status.conflict", "home.conflict_banner"));
        } else if (fresh === "failed") {
          slot.appendChild(DFT.banner("danger", "status.failed",
            "home.failed_banner"));
        } else if (data.status === "unverified") {
          slot.appendChild(DFT.banner("warning", "status.unverified", "home.unverified_banner"));
        } else if (data.status === "paused") {
          slot.appendChild(DFT.banner("info", "status.paused", "home.paused_banner"));
        }
      }

      var offline = cfg.offlineEl;
      if (offline) {
        if (result.fromCache || navigator.onLine === false) {
          offline.textContent = "";
          offline.appendChild(DFT.icon("icon-info"));
          offline.appendChild(document.createTextNode(DFT.t("common.offline")));
          offline.classList.add("show");
        } else {
          offline.classList.remove("show");
        }
      }
    }

    function renderCodes(codes, data, fromCache) {
      var container = cfg.codesEl;
      container.textContent = "";
      if (!codes || codes.length === 0) {
        container.appendChild(DFT.stateBox("empty", "home.empty_title", "home.empty_body", false));
        return;
      }
      codes.forEach(function (code) {
        var fresh = codeFreshness(code, data, fromCache);
        var card = DFT.el("article",
          "card code-card is-" + fresh);

        var top = DFT.el("div", "code-card-top");
        top.appendChild(DFT.icon(MAP_ICONS[code.map] || "icon-key", "icon icon-lg map-icon"));
        top.appendChild(DFT.el("h2", null, mapName(code)));
        card.appendChild(top);

        var badge = DFT.el("span", "freshness-badge is-" + fresh,
          DFT.t("home." + fresh + "_badge"));
        card.appendChild(badge);

        var row = DFT.el("div", "code-row");
        var value = DFT.el("div", "code-value", code.code);
        value.setAttribute("dir", "ltr");
        if (fresh === "stale") {
          value.setAttribute("aria-label",
            code.code + " — " + DFT.t("home.stale_badge"));
        }
        row.appendChild(value);
        var btn = DFT.el("button", "btn btn-primary", null);
        btn.type = "button";
        btn.appendChild(DFT.icon("icon-copy"));
        btn.appendChild(document.createTextNode(DFT.t("home.copy_code")));
        btn.addEventListener("click", function () {
          DFT.copyText(code.code, DFT.t("home.code_copied"));
          btn.setAttribute("aria-pressed", "true");
          // Copy feedback on the code itself (#42.2) + temporary check icon.
          value.classList.remove("copied");
          void value.offsetWidth; // restart animation on repeat clicks
          value.classList.add("copied");
          value.addEventListener("animationend", function () {
            value.classList.remove("copied");
          }, { once: true });
          var svg = btn.querySelector("svg");
          if (svg) {
            var check = DFT.icon("icon-check");
            svg.replaceWith(check);
            setTimeout(function () { check.replaceWith(DFT.icon("icon-copy")); }, 1500);
          }
          setTimeout(function () { btn.removeAttribute("aria-pressed"); }, 2500);
        });
        row.appendChild(btn);
        var shareBtn = DFT.el("button", "btn btn-ghost code-share", null);
        shareBtn.type = "button";
        shareBtn.setAttribute("aria-label",
          DFT.t("home.share_code") + ": " + mapName(code));
        shareBtn.appendChild(DFT.icon("icon-share"));
        shareBtn.appendChild(document.createTextNode(
          DFT.t("home.share_code")));
        shareBtn.addEventListener("click", function () {
          shareText(DFT.t("home.title") + "\n" +
                    mapName(code) + ": " + code.code);
        });
        row.appendChild(shareBtn);
        card.appendChild(row);

        var metaParts = [];
        if (code.valid_from) {
          metaParts.push(DFT.t("home.valid_from",
            { date: validFromLabel(code.valid_from) }));
        }
        if (code.fetched_at && DFT.relativeTime(code.fetched_at)) {
          metaParts.push(DFT.t("home.fetched_at",
            { time: DFT.relativeTime(code.fetched_at) }));
        }
        if (metaParts.length) {
          card.appendChild(DFT.el("p", "code-meta",
            metaParts.join(" · ")));
        }

        /* "Wrong code?" (Fixes 8) — the repo's issue form already
           exists (.github/ISSUE_TEMPLATE/wrong-code.yml); this only
           links to it, with the map, the shown code, the valid-from
           date and the title prefilled from the real feed values. */
        var wrong = DFT.el("a", "wrong-code-link", DFT.t("home.wrong_code"));
        var params = "template=wrong-code.yml" +
          "&map=" + encodeURIComponent(code.map) +
          "&shown=" + encodeURIComponent(code.code) +
          "&title=" + encodeURIComponent("[wrong code] " + code.map + " " + code.code);
        if (code.valid_from) {
          params += "&date=" + encodeURIComponent(code.valid_from);
        }
        wrong.href = "https://github.com/abolppns/delta-force-room-codes/issues/new?" + params;
        wrong.target = "_blank";
        wrong.rel = "noopener";
        card.appendChild(wrong);

        container.appendChild(card);
      });
    }

      function wireShareNotify() {
      var codes = lastResult && lastResult.data
        ? lastResult.data.codes : [];
      var share = cfg.shareEl;
      if (share) {
        share.disabled = !codes || codes.length === 0;
        share.onclick = function () {
          if (codes && codes.length) shareText(copyAllText(codes));
        };
      }
      var notify = cfg.notifyEl;
      if (notify) {
        var supported = "Notification" in window;
        var on = supported && notifyEnabled() &&
                 Notification.permission === "granted";
        notify.setAttribute("aria-pressed", on ? "true" : "false");
        notify.textContent = "";
        notify.appendChild(DFT.icon("icon-bell"));
        notify.appendChild(document.createTextNode(DFT.t(
          !supported ? "home.notify_unsupported"
          : on ? "home.notify_on" : "home.notify_off")));
        notify.onclick = function () {
          if (!supported) {
            DFT.showToast(DFT.t("home.notify_unsupported")); return;
          }
          if (on) {
            setNotifyEnabled(false);
            DFT.showToast(DFT.t("home.notify_disabled_note"));
            wireShareNotify(); return;
          }
          Notification.requestPermission().then(function (perm) {
            if (perm === "granted") {
              setNotifyEnabled(true);
              DFT.showToast(DFT.t("home.notify_enabled_note"));
            } else {
              DFT.showToast(DFT.t("squad.notify_denied_toast"));
            }
            wireShareNotify();
          });
        };
      }
    }

    function wireCopyAll() {
      var btn = cfg.copyAllEl;
      if (!btn) return;
      var codes = lastResult && lastResult.data ? lastResult.data.codes : [];
      btn.disabled = !codes || codes.length === 0;
      // onclick (not addEventListener): render() runs again on every
      // language change, and the handler must never be wired twice.
      btn.onclick = function () {
        if (!codes || codes.length === 0) return;
        DFT.copyText(copyAllText(codes), DFT.t("home.all_copied"));
      };
    }

    function render() {
      renderedDay = todayUtc();
      renderCountdown();
      if (lastResult && lastResult.data) {
        renderStatus(lastResult);
        renderCodes(lastResult.data.codes, lastResult.data,
          lastResult.fromCache);
        wireCopyAll();
        wireShareNotify();
      }
    }

    function schedulePoll() {
      if (!alive) return;
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(function () { refresh(); }, pollDelay);
    }

    /* Silent re-fetch: no skeleton, no re-render unless the codes or
       status actually changed, so an open page never jumps.
       v48 (audit F11): poll, visibilitychange, online and the minute
       timer can all fire together. One fetch at a time (callers
       share the in-flight promise), and a sequence number drops any
       answer that a newer load() superseded, so an older cached
       answer can never overwrite a fresher live one. */
    var inflight = null;
    var fetchSeq = 0;
    function refresh() {
      if (!stillAlive()) return Promise.resolve();
      if (inflight) return inflight;
      if (document.hidden || navigator.onLine === false) {
        schedulePoll();
        return Promise.resolve();
      }
      var mySeq = fetchSeq;
      inflight = DFT.fetchFeed("room-codes").then(function (result) {
        if (!stillAlive() || mySeq !== fetchSeq) return;
        if (!result.data || result.fromCache) {
          pollDelay = Math.min(pollDelay * 2, POLL_MAX_MS);
          if (result.data && !lastResult) {
            lastResult = result;
            lastSignature = signature(result.data);
            render();
          } else if (result.data && lastResult &&
                     !lastResult.fromCache) {
            /* We had live data and now only the cache answers: the
               fetch is failing — say so instead of looking fresh. */
            lastResult = result;
            render();
            if (cfg.onData) cfg.onData(result);
          }
          schedulePoll();
          return;
        }
        pollDelay = POLL_MS;
        var sig = signature(result.data);
        var changed = sig !== lastSignature;
        var hadCodes = !!(lastResult && lastResult.data &&
                          lastResult.data.codes &&
                          lastResult.data.codes.length);
        lastResult = result;
        lastSignature = sig;
        if (changed) {
          if (hadCodes && result.data.codes &&
              result.data.codes.length &&
              overallFreshness(result.data, false) === "fresh") {
            showCodesNotification(result.data.codes);
          }
          showUpdated = true;
          render();
          if (cfg.onData) cfg.onData(result);
          clearTimeout(updatedTimer);
          updatedTimer = setTimeout(function () {
            showUpdated = false;
            if (stillAlive() && lastResult) renderStatus(lastResult);
          }, 5000);
        } else {
          renderStatus(result);
        }
        schedulePoll();
      }).then(function () { inflight = null; },
              function () { inflight = null; schedulePoll(); });
      return inflight;
    }

    function onVisible() {
      if (!document.hidden && stillAlive()) refresh();
    }
    function onOnline() {
      if (stillAlive()) refresh();
    }

    function load() {
      var container = cfg.codesEl;
      DFT.skeletonCards(container, 6);
      var mySeq = ++fetchSeq;
      DFT.fetchFeed("room-codes").then(function (result) {
        if (mySeq !== fetchSeq) return;
        lastResult = result;
        if (!result.data) {
          container.textContent = "";
          container.appendChild(DFT.stateBox("error", "home.error_title", "home.error_body", true));
          schedulePoll();
          return;
        }
        lastSignature = signature(result.data);
        render();
        if (cfg.onData) cfg.onData(result);
        schedulePoll();
      });
    }

    secondTimer = setInterval(function () {
      if (!stillAlive() || document.hidden) return;
      renderCountdown();
    }, 1000);
    minuteTimer = setInterval(function () {
      if (!stillAlive()) return;
      renderCountdown();
      if (!lastResult || !lastResult.data) return;
      if (todayUtc() !== renderedDay) {
        /* Rotation boundary crossed while the page sat open: codes
           from yesterday must flip to «قدیمی» at once, and a fresh
           fetch is due immediately. */
        render();
        refresh();
      } else {
        renderStatus(lastResult);
      }
    }, 60000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return { load: load, render: render, refresh: refresh };
  }

  DFT.renderDoorCodes = renderDoorCodes;
  DFT.codeFreshness = codeFreshness;
  DFT.codesPollMs = POLL_MS;
})();
