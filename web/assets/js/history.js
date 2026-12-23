/* Delta Watch — History screen (Phase 8).

Shows past days' door codes from data/history/: the index lists the
months, each month file holds one entry per published day, newest
first. Old codes are for reference only — a code only opens doors on
its own day. Text is rendered with textContent only, like every other
screen.

Last-7-days table (2026-12-13): the same loaded days, newest first,
as a map x day table above the day cards — at most the 7 most recent
recorded days, fewer while history is still short, and the note says
how many are actually shown. Every cell is a past code and is
labelled as such; nothing here is today's code. */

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
  var query = "";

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

  /* Table column heading: same fa-IR / en-GB pattern, short form so
     seven day columns stay readable on a phone. */
  function formatDateShort(dateStr) {
    var date = new Date(dateStr + "T12:00:00Z");
    if (isNaN(date)) return dateStr;
    return date.toLocaleDateString(DFT.lang === "fa" ? "fa-IR" : "en-GB",
      { month: "short", day: "numeric" });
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
    var copyDay = DFT.el("button", "btn btn-ghost",
      DFT.t("history.copy_day"));
    copyDay.type = "button";
    copyDay.addEventListener("click", function () {
      var lines = [DFT.t("history.title") + " — " + formatDate(day.date)];
      MAP_ORDER.forEach(function (map) {
        if (day.codes && day.codes[map]) {
          lines.push(mapName(map) + ": " + day.codes[map]);
        }
      });
      DFT.copyText(lines.join("\n"), DFT.t("home.all_copied"));
    });
    card.appendChild(copyDay);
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

  /* Map x day table of the last 7 recorded days (days is already
     sorted newest first). Codes stay Latin digits — that is what the
     game accepts — with dir=ltr, like every other code on the site. */
  function renderTable() {
    var wrap = document.getElementById("history-table");
    var note = document.getElementById("history-table-note");
    if (!wrap) return;
    wrap.textContent = "";
    var recent = days.slice(0, 7);
    if (note) {
      note.textContent = recent.length
        ? DFT.t("history.table_days", { n: DFT.fmtNum(recent.length) })
        : "";
    }
    if (!recent.length) return;

    var badge = DFT.el("span", "freshness-badge is-stale",
      DFT.t("history.past_badge"));
    wrap.appendChild(badge);

    var scroll = DFT.el("div", "history-table-wrap");
    var table = DFT.el("table", "history-table");
    var caption = DFT.el("caption", null,
      DFT.t("history.table_title") + " — " + DFT.t("history.past_badge"));
    table.appendChild(caption);

    var thead = document.createElement("thead");
    var headRow = document.createElement("tr");
    var corner = DFT.el("th", null, DFT.t("history.table_map"));
    corner.scope = "col";
    headRow.appendChild(corner);
    recent.forEach(function (day) {
      var th = DFT.el("th", null, formatDateShort(day.date));
      th.scope = "col";
      th.title = formatDate(day.date);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    MAP_ORDER.forEach(function (map) {
      var row = document.createElement("tr");
      var name = DFT.el("th", null, mapName(map));
      name.scope = "row";
      row.appendChild(name);
      recent.forEach(function (day) {
        var code = day.codes && day.codes[map];
        var cell = DFT.el("td", code ? "history-code" : "muted",
          code || "—");
        if (code) {
          cell.setAttribute("dir", "ltr");
          cell.setAttribute("aria-label",
            mapName(map) + " — " + formatDate(day.date) + " — " +
            DFT.t("history.past_badge") + ": " + code);
        } else {
          cell.setAttribute("aria-label",
            mapName(map) + " — " + formatDate(day.date) + " — " +
            DFT.t("history.table_no_code"));
        }
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    scroll.appendChild(table);
    wrap.appendChild(scroll);
  }

  function render() {
    var container = document.getElementById("history");
    container.textContent = "";
    renderTable();
    if (days.length === 0) {
      container.appendChild(DFT.stateBox("empty", "history.empty_title", "history.empty_body", false));
      return;
    }
    var shown = days.filter(function (day) {
      if (!query) return true;
      var hay = [day.date, formatDate(day.date)].concat(
        MAP_ORDER.map(function (map) {
          return map + " " + mapName(map) + " " +
                 ((day.codes && day.codes[map]) || "");
        })).join(" ").toLowerCase();
      return hay.indexOf(query) !== -1;
    });
    var count = document.getElementById("history-search-count");
    if (count) {
      count.textContent = query
        ? DFT.t("history.search_count",
                { n: DFT.fmtNum(shown.length) }) : "";
    }
    if (!shown.length) {
      container.appendChild(DFT.stateBox("empty",
        "history.search_empty", null, false));
      return;
    }
    shown.forEach(function (day) {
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
    var search = document.getElementById("history-search");
    if (search) {
      search.addEventListener("input", function () {
        query = search.value.trim().toLowerCase();
        render();
      });
    }
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
