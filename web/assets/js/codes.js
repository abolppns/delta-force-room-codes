/* Delta Force Tracker — Codes screen: today's door codes (Phase 5; moved from index.html to codes.html in Phase 9 Part 1). */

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

  var lastResult = null;
  var countdownTimer = null;

  function mapName(code) {
    var slug = MAP_SLUGS[code.map];
    return slug ? DFT.t("maps." + slug) : code.map;
  }

  function renderCountdown() {
    var node = document.getElementById("countdown");
    if (!node) return;
    var left = DFT.timeToMidnightUTC();
    var text = DFT.t("home.countdown_label") + " (~" + left.h + "h " + left.m + "m)";
    node.textContent = "";
    node.appendChild(document.createTextNode(text));
    var note = DFT.el("span", null, " — " + DFT.t("home.countdown_note"));
    node.appendChild(note);
  }

  function renderStatus(result) {
    var data = result.data;
    var bar = document.getElementById("statusbar");
    bar.textContent = "";
    bar.appendChild(DFT.statusChip(data.status));
    var last = DFT.el("span", "last-checked",
      DFT.t("common.last_checked", { time: DFT.relativeTime(data.last_success_at || data.generated_at) }));
    bar.appendChild(last);

    var slot = document.getElementById("banner-slot");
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

    var offline = document.getElementById("offline-bar");
    if (result.fromCache || navigator.onLine === false) {
      offline.textContent = "";
      offline.appendChild(DFT.icon("icon-info"));
      offline.appendChild(document.createTextNode(DFT.t("common.offline")));
      offline.classList.add("show");
    } else {
      offline.classList.remove("show");
    }
  }

  function renderCodes(codes) {
    var container = document.getElementById("codes");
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
        setTimeout(function () { btn.removeAttribute("aria-pressed"); }, 2500);
      });
      row.appendChild(btn);
      card.appendChild(row);

      container.appendChild(card);
    });
  }

  function render() {
    renderCountdown();
    if (lastResult && lastResult.data) {
      renderStatus(lastResult);
      renderCodes(lastResult.data.codes);
    }
  }

  function load() {
    var container = document.getElementById("codes");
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

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
    countdownTimer = setInterval(renderCountdown, 60000);
  });
})();
