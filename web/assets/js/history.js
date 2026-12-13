/* Delta Force Tracker — History screen (Phase 8).

Shows past days' door codes from data/history/: the index lists the
months, each month file holds one entry per published day, newest
first. Old codes are for reference only — a code only opens doors on
its own day. Text is rendered with textContent only, like every other
screen. */

"use strict";

(function () {
  var DFT = window.DFT;
  var MAP_ORDER = ["Zero Dam", "Layali Grove", "Brakkesh", "Space City", "Tide Prison", "AZ3"];
  var MAP_SLUGS = {
    "Zero Dam": "zero_dam",
    "Layali Grove": "layali",
    "Brakkesh": "brakkesh",
    "Space City": "space_city",
    "Tide Prison": "tide_prison",
    "AZ3": "az3"
  };
  var days = [];

  function mapName(map) {
    var slug = MAP_SLUGS[map];
    return slug ? DFT.t("maps." + slug) : map;
  }

  function formatDate(dateStr) {
    var date = new Date(dateStr + "T12:00:00Z");
    if (isNaN(date)) return dateStr;
    return date.toLocaleDateString(DFT.lang === "fa" ? "fa-IR" : "en-GB",
      { year: "numeric", month: "long", day: "numeric" });
  }

  function tehranTime(iso) {
    var date = new Date(iso);
    if (isNaN(date)) return "";
    try {
      return new Intl.DateTimeFormat(
        DFT.lang === "fa" ? "fa-IR" : "en-GB",
        { timeZone: "Asia/Tehran", dateStyle: "medium",
          timeStyle: "short" }).format(date);
    } catch (e) { return ""; }
  }

  function renderDay(day) {
    var card = DFT.el("article", "card code-card is-stale");
    var top = DFT.el("div", "code-card-top");
    top.appendChild(DFT.el("h2", null, formatDate(day.date)));
    top.appendChild(DFT.statusChip(day.status));
    card.appendChild(top);
    /* Every history day is a past code — say so on the card itself,
       not only in the page note. */
    card.appendChild(DFT.el("span", "freshness-badge is-stale",
      DFT.t("history.past_badge")));
    var metaParts = [];
    var agreement = typeof day.agreement === "number"
      ? day.agreement
      : (Array.isArray(day.sources) ? day.sources.length : null);
    if (agreement) {
      metaParts.push(DFT.t("history.agreement",
        { n: DFT.fmtNum(agreement) }));
    }
    if (day.fetched_at && tehranTime(day.fetched_at)) {
      metaParts.push(DFT.t("history.fetched_at",
        { time: tehranTime(day.fetched_at) }));
    }
    if (metaParts.length) {
      card.appendChild(DFT.el("p", "code-meta", metaParts.join(" · ")));
    }
    MAP_ORDER.forEach(function (map) {
      var code = day.codes && day.codes[map];
      if (!code) return;
      var row = DFT.el("div", "code-row");
      row.appendChild(DFT.el("span", "muted", mapName(map)));
      var value = DFT.el("span", "code-value", code);
      value.setAttribute("dir", "ltr");
      row.appendChild(value);
      var btn = DFT.el("button", "btn btn-ghost", DFT.t("common.copy"));
      btn.type = "button";
      btn.setAttribute("aria-label", DFT.t("home.copy_code") + ": " + mapName(map));
      btn.addEventListener("click", function () {
        DFT.copyText(code, DFT.t("home.code_copied"));
      });
      row.appendChild(btn);
      card.appendChild(row);
    });
    return card;
  }

  function render() {
    var container = document.getElementById("history");
    container.textContent = "";
    if (days.length === 0) {
      container.appendChild(DFT.stateBox("empty", "history.empty_title", "history.empty_body", false));
      return;
    }
    days.forEach(function (day) {
      container.appendChild(renderDay(day));
    });
  }

  function load() {
    var container = document.getElementById("history");
    DFT.skeletonCards(container, 3);
    DFT.fetchFeed("history/index").then(function (indexResult) {
      if (!indexResult.data || !indexResult.data.months) {
        container.textContent = "";
        container.appendChild(DFT.stateBox("error", "history.error_title", null, true));
        return;
      }
      var months = indexResult.data.months.slice().reverse();
      var loaded = [];
      var remaining = months.length;
      if (remaining === 0) {
        render();
        return;
      }
      months.forEach(function (month) {
        DFT.fetchFeed("history/" + month).then(function (result) {
          if (result.data && result.data.days) {
            loaded = loaded.concat(result.data.days);
          }
          remaining -= 1;
          if (remaining === 0) {
            loaded.sort(function (a, b) { return b.date < a.date ? -1 : 1; });
            days = loaded;
            render();
          }
        });
      });
      var offline = document.getElementById("offline-bar");
      if (indexResult.fromCache || navigator.onLine === false) {
        offline.textContent = "";
        offline.appendChild(DFT.icon("icon-info"));
        offline.appendChild(document.createTextNode(DFT.t("common.offline")));
        offline.classList.add("show");
      } else {
        offline.classList.remove("show");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
