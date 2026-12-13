/* Delta Force Tracker — Operations map rotation (Season Aurora).
   One module, two surfaces: the full schedule on rotation.html
   (#rotation-root) and the compact "which map is active now?"
   widget on the wiki home (#home-rotation-body). The schedule
   itself lives in data/rotation.json (transcribed seasonal
   schedule with its sources and confidence notes — not live game
   data); this file only works out, from the clock, which block
   is active. All block boundaries are UTC (see the timezone note
   in the data file); Tehran and the reader's own clock are shown
   as conversions. Rendering is textContent / createElement only.
   The pure schedule math (stateAt) is exported for the node test
   in tests/test_rotation.py and as DFT.rotation for reuse. */

"use strict";

(function () {
  var DFT = (typeof window !== "undefined" && window.DFT) || null;

  /* ---------- pure schedule math (no DOM, no clock of its own) ---------- */

  function blockForHour(data, utcHour) {
    var blocks = (data && data.rotating && data.rotating.blocks) || [];
    var best = null;
    blocks.forEach(function (block) {
      if (block.start_utc <= utcHour &&
          (!best || block.start_utc > best.start_utc)) {
        best = block;
      }
    });
    return best || blocks[blocks.length - 1] || null;
  }

  /* Everything the UI needs for one instant. `now` is a Date; all
     day/block decisions are made in UTC, matching the data file. */
  function stateAt(data, now) {
    var blockHours = (data.rotating && data.rotating.block_hours) || 2;
    var utcDay = now.getUTCDay();
    var weekendDays = (data.weekend && data.weekend.days_utc) || [];
    var isWeekend = weekendDays.indexOf(utcDay) !== -1;
    var blockStartHour = Math.floor(now.getUTCHours() / blockHours) *
      blockHours;
    var dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(),
      now.getUTCDate());
    var blockStart = new Date(dayStart + blockStartHour * 3600000);
    var nextChange = new Date(blockStart.getTime() +
      blockHours * 3600000);
    var block = blockForHour(data, blockStartHour);
    var nextBlock = blockForHour(data,
      (blockStartHour + blockHours) % 24);
    var timeline = ((data.rotating && data.rotating.blocks) || [])
      .slice()
      .sort(function (a, b) { return a.start_utc - b.start_utc; })
      .map(function (entry) {
        var start = new Date(dayStart + entry.start_utc * 3600000);
        var end = new Date(start.getTime() + blockHours * 3600000);
        return {
          startUtc: entry.start_utc,
          start: start,
          end: end,
          maps: entry.maps || [],
          isCurrent: entry.start_utc === blockStartHour,
          isPast: end.getTime() <= now.getTime()
        };
      });
    /* Weekend window edges, for the "opens Friday / stays open
       until Monday" line. Weekend is Fri-Sun UTC in the data, so
       the next opening is the next Friday 00:00 UTC and the next
       closing is the next Monday 00:00 UTC. */
    var daysToFriday = (5 - utcDay + 7) % 7;
    var daysToMonday = (1 - utcDay + 7) % 7;
    return {
      now: now,
      utcDay: utcDay,
      isWeekend: isWeekend,
      block: block,
      nextBlock: nextBlock,
      blockStart: blockStart,
      nextChange: nextChange,
      countdownMs: Math.max(0, nextChange.getTime() - now.getTime()),
      activeRotating: (block && block.maps) || [],
      nextRotating: (nextBlock && nextBlock.maps) || [],
      permanent: data.permanent || [],
      weekendMaps: (data.weekend && data.weekend.maps) || [],
      weekendActive: isWeekend
        ? ((data.weekend && data.weekend.maps) || []) : [],
      weekendOpensAt: isWeekend ? null
        : new Date(dayStart + daysToFriday * 86400000),
      weekendClosesAt: isWeekend
        ? new Date(dayStart + daysToMonday * 86400000) : null,
      timeline: timeline
    };
  }

  var api = { stateAt: stateAt, blockForHour: blockForHour };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (!DFT || typeof document === "undefined") return;
  DFT.rotation = api;

  /* ---------- rendering ---------- */

  var data = null;
  var loadFailed = false;

  /* Region timezone selector (rotation page): Tehran by default,
     the reader's own clock, UTC, and a few game regions. The
     choice persists and also drives the home widget's weekend
     line, so both surfaces always speak the same clock. Block
     boundaries themselves never move — they stay UTC in stateAt;
     only the displayed conversions change. */
  var ZONES = {
    tehran: "Asia/Tehran",
    local: undefined,
    utc: "UTC",
    europe: "Europe/Berlin",
    na_east: "America/New_York",
    na_west: "America/Los_Angeles",
    asia: "Asia/Singapore",
    dubai: "Asia/Dubai",
    oceania: "Australia/Sydney"
  };
  var TZ_KEY = "dft-rotation-tz";

  function chosenZone() {
    try {
      var saved = localStorage.getItem(TZ_KEY);
      if (saved && Object.prototype.hasOwnProperty.call(ZONES, saved)) {
        return saved;
      }
    } catch (e) { /* private mode: default below */ }
    return "tehran";
  }

  function zoneLabel(zoneId) {
    return DFT.t("rotation.tz_" + zoneId);
  }

  function label(entry) {
    var map = DFT.t("maps." + entry.map_key);
    if (map === "maps." + entry.map_key) map = entry.map;
    var variant = DFT.t("rotation.variant_" +
      String(entry.variant || "").toLowerCase());
    return variant.indexOf("rotation.") === 0
      ? map : map + " (" + variant + ")";
  }

  function chips(entries, cls) {
    var row = DFT.el("div", "rotation-chips");
    entries.forEach(function (entry) {
      row.appendChild(DFT.el("span",
        "rotation-chip" + (cls ? " " + cls : ""), label(entry)));
    });
    return row;
  }

  function fmtTime(date, timeZone) {
    try {
      return new Intl.DateTimeFormat(
        DFT.lang === "fa" ? "fa-IR" : "en-GB",
        { hour: "2-digit", minute: "2-digit", hourCycle: "h23",
          timeZone: timeZone }).format(date);
    } catch (e) {
      return "";
    }
  }

  function timeRange(start, end, timeZone) {
    var span = DFT.el("span", "rotation-time",
      fmtTime(start, timeZone) + "–" + fmtTime(end, timeZone));
    span.setAttribute("dir", DFT.lang === "fa" ? "rtl" : "ltr");
    return span;
  }

  function countdownText(state) {
    var mins = Math.max(0, Math.ceil(state.countdownMs / 60000));
    var time = mins >= 60
      ? DFT.t("rotation.countdown_hm",
          { h: DFT.fmtNum(Math.floor(mins / 60)),
            m: DFT.fmtNum(mins % 60) })
      : DFT.t("rotation.countdown_m", { m: DFT.fmtNum(mins) });
    return DFT.t("rotation.next_change", { time: time });
  }

  function weekendLine(state) {
    var zoneId = chosenZone();
    var vars = { zone: zoneLabel(zoneId) };
    if (state.isWeekend) {
      vars.time = fmtTime(state.weekendClosesAt, ZONES[zoneId]);
      return DFT.t("rotation.weekend_on") + " " +
        DFT.t("rotation.weekend_until", vars);
    }
    vars.time = fmtTime(state.weekendOpensAt, ZONES[zoneId]);
    return DFT.t("rotation.weekend_off", vars);
  }

  function renderHome(state) {
    var body = document.getElementById("home-rotation-body");
    if (!body) return;
    body.textContent = "";
    if (!state) {
      body.appendChild(DFT.el("p", "muted",
        DFT.t(loadFailed ? "rotation.error_body" : "rotation.loading")));
      return;
    }
    body.appendChild(chips(state.activeRotating, "is-now"));
    var line = DFT.el("p", "rotation-home-line",
      countdownText(state) + " · " +
      DFT.t("rotation.next_maps", {
        maps: state.nextRotating.map(label).join(" + ")
      }));
    body.appendChild(line);
    body.appendChild(DFT.el("p", "muted", weekendLine(state)));
  }

  function renderPage(state) {
    var root = document.getElementById("rotation-root");
    if (!root) return;
    root.textContent = "";
    if (!state) {
      root.appendChild(loadFailed
        ? DFT.stateBox("error", "rotation.error_title",
            "rotation.error_body", true)
        : DFT.el("p", "page-note", DFT.t("rotation.loading")));
      return;
    }

    /* Now: rotating block + countdown + weekend status. */
    var nowCard = DFT.el("article", "card rotation-now");
    nowCard.appendChild(DFT.el("h2", null, DFT.t("rotation.now_title")));
    nowCard.appendChild(DFT.el("p", "muted",
      DFT.t("rotation.today_utc",
        { day: DFT.t("rotation.day_" + state.utcDay) }) + " " +
      DFT.t("rotation.season_line")));
    nowCard.appendChild(DFT.el("h3", null,
      DFT.t("rotation.rotating_now")));
    nowCard.appendChild(chips(state.activeRotating, "is-now"));
    var zoneId = chosenZone();
    nowCard.appendChild(DFT.el("p", "muted",
      DFT.t("rotation.block_range", {
        range: fmtTime(state.blockStart, ZONES[zoneId]) + "–" +
          fmtTime(state.nextChange, ZONES[zoneId]),
        zone: zoneLabel(zoneId)
      }) + " " + DFT.t("rotation.next_at", {
        time: fmtTime(state.nextChange, ZONES[zoneId]),
        zone: zoneLabel(zoneId)
      })));
    var countdown = DFT.el("p", "rotation-countdown",
      countdownText(state));
    countdown.setAttribute("aria-live", "polite");
    nowCard.appendChild(countdown);
    nowCard.appendChild(DFT.el("p", "muted",
      DFT.t("rotation.next_maps", {
        maps: state.nextRotating.map(label).join(" + ")
      })));
    root.appendChild(nowCard);

    /* Permanent maps. */
    var permCard = DFT.el("article", "card");
    permCard.appendChild(DFT.el("h2", null,
      DFT.t("rotation.permanent_title")));
    permCard.appendChild(chips(state.permanent));
    root.appendChild(permCard);

    /* Weekend maps, open or closed right now. */
    var weekendCard = DFT.el("article", "card");
    weekendCard.appendChild(DFT.el("h2", null,
      DFT.t("rotation.weekend_title")));
    weekendCard.appendChild(DFT.el("p", "muted", weekendLine(state)));
    weekendCard.appendChild(chips(state.weekendMaps,
      state.isWeekend ? "is-now" : "is-off"));
    root.appendChild(weekendCard);

    /* 24h timeline: UTC blocks with Tehran + local conversions. */
    root.appendChild(DFT.el("h2", "section-title spaced",
      DFT.t("rotation.timeline_title")));
    root.appendChild(DFT.el("p", "page-note",
      DFT.t("rotation.timeline_note")));
    var table = DFT.el("table", "rotation-table");
    var head = DFT.el("tr");
    var zoneCols = [{ label: zoneLabel(zoneId), tz: ZONES[zoneId] }];
    if (zoneId !== "utc") {
      zoneCols.push({ label: DFT.t("rotation.col_utc"), tz: "UTC" });
    }
    zoneCols.forEach(function (col) {
      var th = DFT.el("th", null, col.label);
      th.setAttribute("scope", "col");
      head.appendChild(th);
    });
    var mapsTh = DFT.el("th", null, DFT.t("rotation.col_maps"));
    mapsTh.setAttribute("scope", "col");
    head.appendChild(mapsTh);
    var thead = DFT.el("thead");
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = DFT.el("tbody");
    state.timeline.forEach(function (row) {
      var tr = DFT.el("tr",
        row.isCurrent ? "rotation-row-now"
          : (row.isPast ? "rotation-row-past" : null));
      if (row.isCurrent) tr.setAttribute("aria-current", "true");
      zoneCols.forEach(function (col) {
        var td = DFT.el("td");
        td.appendChild(timeRange(row.start, row.end, col.tz));
        tr.appendChild(td);
      });
      var mapsCell = DFT.el("td", null,
        row.maps.map(label).join(" + "));
      if (row.isCurrent) {
        mapsCell.appendChild(document.createTextNode(" "));
        mapsCell.appendChild(DFT.el("span",
          "chip chip-fresh rotation-now-badge",
          DFT.t("rotation.now_badge")));
      }
      tr.appendChild(mapsCell);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    var wrap = DFT.el("div", "rotation-table-wrap");
    wrap.appendChild(table);
    root.appendChild(wrap);

    /* Source, confidence and the verify-in-game notice. */
    root.appendChild(DFT.el("h2", "section-title spaced",
      DFT.t("rotation.source_title")));
    var fa = DFT.lang === "fa";
    root.appendChild(DFT.el("p", "page-note",
      (fa ? data.confidence_note_fa : data.confidence_note_en) || ""));
    root.appendChild(DFT.el("p", "page-note",
      (fa ? data.timezone_note_fa : data.timezone_note_en) || ""));
    root.appendChild(DFT.el("p", "page-note",
      (fa ? data.stale_notice_fa : data.stale_notice_en) || ""));
    root.appendChild(DFT.el("p", "page-note",
      DFT.t("rotation.verified_line",
        { date: DFT.fmtNum(data.verified_at || "") })));
    var list = DFT.el("ul", "rotation-sources");
    (data.sources || []).forEach(function (source) {
      var item = DFT.el("li");
      item.appendChild(DFT.externalLink(source.url, source.name));
      if (source.license) {
        item.appendChild(document.createTextNode(
          " (" + source.license + ")"));
      }
      list.appendChild(item);
    });
    root.appendChild(list);
  }

  function render() {
    var state = data ? stateAt(data, new Date()) : null;
    renderHome(state);
    renderPage(state);
  }

  function load() {
    return DFT.fetchFeed("rotation").then(function (result) {
      if (result.data && result.data.rotating) {
        data = result.data;
        loadFailed = false;
      } else {
        loadFailed = true;
      }
      render();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!document.getElementById("rotation-root") &&
        !document.getElementById("home-rotation-body")) {
      return;
    }
    /* Chain, never replace: on the home page wiki.js owns
       onLanguageChange for the codes section and hero. */
    var prev = DFT.onLanguageChange;
    DFT.onLanguageChange = function () {
      if (typeof prev === "function") prev();
      render();
    };
    var tzSelect = document.getElementById("rotation-tz");
    if (tzSelect) {
      tzSelect.value = chosenZone();
      tzSelect.addEventListener("change", function () {
        try { localStorage.setItem(TZ_KEY, tzSelect.value); }
        catch (e) { /* private mode: choice lasts this visit */ }
        render();
      });
    }
    DFT.ready.then(load);
    /* Recompute from the clock twice a minute: the countdown stays
       honest, a block flip or UTC day rollover lands within 30s,
       and a failed first load retries until the data arrives.
       Soft navigation clears page intervals (app.js), so this
       never leaks onto the next page. */
    setInterval(function () {
      if (document.hidden) return;
      if (data) render(); else load();
    }, 30 * 1000);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && data) render();
    });
  });
})();
