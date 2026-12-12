/* Delta Force Tracker — shared door-codes renderer (Fixes 7).
   The codes page (codes.html) and the wiki home (index.html) show the
   same codes from the same feed, so the render logic lives here once
   — a page calls DFT.renderDoorCodes() with its own containers and
   gets load()/render() back. No duplicated render logic, no second
   copy of the data.

   The status line uses only real fields from data/room-codes.json:
   the top-level `status` (verified / unverified / stale / conflict /
   paused) and `last_success_at` (falling back to `generated_at`);
   per-code `status` / `valid_from` / `fetched_at` are shown on the
   codes page already and are not re-invented here. Nothing is
   invented: when the feed has no usable timestamp, the last-checked
   line renders empty (DFT.relativeTime("") returns ""). */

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

  function mapName(code) {
    var slug = MAP_SLUGS[code.map];
    return slug ? DFT.t("maps." + slug) : code.map;
  }

  /* One shared message for the clipboard: the page title, then one
     line per map ("Map name: CODE") in the current language. Codes
     stay Latin digits — that is what the game accepts. */
  function copyAllText(codes) {
    var lines = [DFT.t("home.title")];
    codes.forEach(function (code) {
      lines.push(mapName(code) + ": " + code.code);
    });
    return lines.join("\n");
  }

  /* cfg: { codesEl, statusEl, bannerEl, offlineEl, countdownEl,
     copyAllEl } — any element may be null when the page does not
     have it (the home page has no offline bar of its own). */
  function renderDoorCodes(cfg) {
    var lastResult = null;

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
              { h: DFT.fmtNum(left.h), m: DFT.fmtNum(left.m) }) + ")";
      node.textContent = "";
      node.appendChild(document.createTextNode(text));
      var note = DFT.el("span", null, " — " + DFT.t("home.countdown_note"));
      node.appendChild(note);
    }

    function renderStatus(result) {
      var data = result.data;
      var bar = cfg.statusEl;
      if (bar) {
        bar.textContent = "";
        bar.appendChild(DFT.statusChip(data.status));
        var last = DFT.el("span", "last-checked",
          DFT.t("common.last_checked", { time: DFT.relativeTime(data.last_success_at || data.generated_at) }));
        bar.appendChild(last);
      }

      var slot = cfg.bannerEl;
      if (slot) {
        slot.textContent = "";
        if (data.status === "stale") {
          slot.appendChild(DFT.banner("warning", "status.stale", "home.stale_banner"));
        } else if (data.status === "conflict") {
          slot.appendChild(DFT.banner("danger", "status.conflict", "home.conflict_banner"));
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

    function renderCodes(codes) {
      var container = cfg.codesEl;
      container.textContent = "";
      if (!codes || codes.length === 0) {
        container.appendChild(DFT.stateBox("empty", "home.empty_title", "home.empty_body", false));
        return;
      }
      codes.forEach(function (code) {
        var card = DFT.el("article", "card code-card");

        var top = DFT.el("div", "code-card-top");
        top.appendChild(DFT.icon(MAP_ICONS[code.map] || "icon-key", "icon icon-lg map-icon"));
        top.appendChild(DFT.el("h2", null, mapName(code)));
        card.appendChild(top);

        var row = DFT.el("div", "code-row");
        var value = DFT.el("div", "code-value", code.code);
        value.setAttribute("dir", "ltr");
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
        card.appendChild(row);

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
      renderCountdown();
      if (lastResult && lastResult.data) {
        renderStatus(lastResult);
        renderCodes(lastResult.data.codes);
        wireCopyAll();
      }
    }

    function load() {
      var container = cfg.codesEl;
      DFT.skeletonCards(container, 6);
      DFT.fetchFeed("room-codes").then(function (result) {
        lastResult = result;
        if (!result.data) {
          container.textContent = "";
          container.appendChild(DFT.stateBox("error", "home.error_title", "home.error_body", true));
          return;
        }
        render();
      });
    }

    setInterval(renderCountdown, 60000);
    return { load: load, render: render };
  }

  DFT.renderDoorCodes = renderDoorCodes;
})();
