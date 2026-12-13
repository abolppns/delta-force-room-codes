/* Delta Force Tracker — Phase 4: squad planner, favorites hub,
   code/news notifications and personal-data backup.

   Everything here is personal and local: squads, favorites and
   settings live in localStorage only, operator/keycard facts come
   from the same data files the wiki pages render, and nothing is
   invented. Notifications are honest about their limits — there is
   no push server, so a check runs on page visit and every 30
   minutes while this page stays open, and the page says exactly
   that. The backup export is an explicit allowlist of personal
   keys: API keys (BYOK), music state and feed caches are never
   exported, and import refuses them too.

   The pure helpers (analyzeSquad, parseSquadParam, buildExport,
   validateImport, mergeValue, codesSignature, latestNews) are
   exported for the node checks in tests/test_squad.py and as
   DFT.squad. Rendering is textContent / createElement only. */

"use strict";

(function () {
  var DFT = (typeof window !== "undefined" && window.DFT) || null;

  var CLASSES = ["assault", "support", "engineer", "recon"];
  var MIN_SLOTS = 1;
  var MAX_SLOTS = 4;

  /* ---------- pure squad analysis ---------- */

  /* members: operator slugs (empty strings = empty slots).
     operators: data/operators.json rows with slug + class.
     Returns present/missing classes in CLASSES order plus the
     duplicate-operator and duplicate-class warnings. Unknown
     slugs are ignored, never guessed. */
  function analyzeSquad(members, operators) {
    var bySlug = {};
    (operators || []).forEach(function (op) {
      if (op && op.slug) bySlug[op.slug] = op;
    });
    var picked = (members || []).filter(function (slug) {
      return slug && bySlug[slug];
    });
    var classCount = {};
    var slugCount = {};
    picked.forEach(function (slug) {
      slugCount[slug] = (slugCount[slug] || 0) + 1;
      var cls = bySlug[slug].class;
      if (CLASSES.indexOf(cls) !== -1) {
        classCount[cls] = (classCount[cls] || 0) + 1;
      }
    });
    return {
      members: picked,
      present: CLASSES.filter(function (c) { return classCount[c]; }),
      missing: CLASSES.filter(function (c) { return !classCount[c]; }),
      duplicateOperators: Object.keys(slugCount).filter(function (s) {
        return slugCount[s] > 1;
      }),
      duplicateClasses: CLASSES.filter(function (c) {
        return classCount[c] > 1;
      })
    };
  }

  /* "?squad=slug,slug,slug" -> validated slug list (1..4 slots).
     Anything that is not a real operator slug is dropped. */
  function parseSquadParam(raw, operators) {
    if (!raw) return [];
    var valid = {};
    (operators || []).forEach(function (op) {
      if (op && op.slug) valid[op.slug] = true;
    });
    return String(raw).split(",").map(function (s) {
      return s.trim();
    }).filter(function (s) {
      return valid[s];
    }).slice(0, MAX_SLOTS);
  }

  /* ---------- pure backup export / import ---------- */

  /* The ONLY keys a backup may carry. Explicit on purpose: a new
     personal key joins the backup by being added here, and secrets
     can never slip in through a prefix scan. */
  var EXPORT_KEYS = [
    "dft-squads",
    "dft-favorites",
    "dft-build-favorites",
    "dft-personal-builds",
    "dft-tools-routes",
    "dft-tools-scenarios",
    "dft-tools-calc",
    "dft-missions-done",
    "dft-notify",
    "dft-notify-seen",
    "dft-lang",
    "dft-theme",
    "dft-rotation-tz",
    "dft-assistant-history",
    "dft-assistant-draft",
    "dft-assistant-mode",
    "dft-assistant-last-model",
    "dft-assistant-last-layer",
    "dft-assistant-after-quota",
    "dft-assistant-device"
  ];
  /* Named so import can report them as refused, never applied:
     the BYOK API key, music state and feed caches stay out. */
  var NEVER_EXPORT = [
    "dft-assistant-byok",
    "dft-music",
    "dft-music-state"
  ];

  /* store: {key: parsedValue}. Only allowlisted keys that are
     present are copied; everything else is left behind. */
  function buildExport(store, nowIso) {
    var data = {};
    EXPORT_KEYS.forEach(function (key) {
      if (store && Object.prototype.hasOwnProperty.call(store, key) &&
          store[key] !== undefined && store[key] !== null) {
        data[key] = store[key];
      }
    });
    return {
      app: "delta-force-tracker",
      kind: "personal-backup",
      version: 1,
      exported_at: nowIso || new Date().toISOString(),
      data: data
    };
  }

  /* Validate an imported file. Returns {ok, data, ignored} where
     data holds only allowlisted keys and ignored lists every
     refused key (unknown, forbidden or feed-cache). */
  function validateImport(obj) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj) ||
        obj.kind !== "personal-backup" || obj.version !== 1 ||
        !obj.data || typeof obj.data !== "object" ||
        Array.isArray(obj.data)) {
      return { ok: false, data: {}, ignored: [] };
    }
    var data = {};
    var ignored = [];
    Object.keys(obj.data).forEach(function (key) {
      if (EXPORT_KEYS.indexOf(key) !== -1) {
        data[key] = obj.data[key];
      } else {
        ignored.push(key);
      }
    });
    return { ok: true, data: data, ignored: ignored };
  }

  function isPlainObject(v) {
    return !!v && typeof v === "object" && !Array.isArray(v);
  }

  function unionList(current, incoming) {
    var seen = {};
    var out = [];
    (current || []).concat(incoming || []).forEach(function (item) {
      var sig = JSON.stringify(item);
      if (!seen[sig]) { seen[sig] = true; out.push(item); }
    });
    return out;
  }

  /* Merge one imported value into the current one: lists union
     (favorites, squads, builds…), plain objects merge per field
     with list fields unioned (dft-favorites), scalars take the
     imported value. */
  function mergeValue(current, incoming) {
    if (Array.isArray(current) && Array.isArray(incoming)) {
      return unionList(current, incoming);
    }
    if (isPlainObject(current) && isPlainObject(incoming)) {
      var out = {};
      Object.keys(current).forEach(function (k) { out[k] = current[k]; });
      Object.keys(incoming).forEach(function (k) {
        out[k] = (Array.isArray(out[k]) && Array.isArray(incoming[k]))
          ? unionList(out[k], incoming[k])
          : incoming[k];
      });
      return out;
    }
    return incoming;
  }

  /* ---------- pure notification signatures ---------- */

  /* Stable signature of the current door codes, so a rotation is
     detected even if the feed order changes. */
  function codesSignature(codes) {
    return (codes || []).map(function (c) {
      return String(c.map || "") + ":" + String(c.code || "");
    }).sort().join("|");
  }

  /* Newest approved news item (rejected drafts never notify). */
  function latestNews(items) {
    var best = null;
    (items || []).forEach(function (item) {
      if (!item || item.status !== "approved" || !item.id) return;
      if (!best || String(item.date || "") > String(best.date || "")) {
        best = item;
      }
    });
    return best;
  }

  var api = {
    CLASSES: CLASSES,
    MIN_SLOTS: MIN_SLOTS,
    MAX_SLOTS: MAX_SLOTS,
    EXPORT_KEYS: EXPORT_KEYS,
    NEVER_EXPORT: NEVER_EXPORT,
    analyzeSquad: analyzeSquad,
    parseSquadParam: parseSquadParam,
    buildExport: buildExport,
    validateImport: validateImport,
    mergeValue: mergeValue,
    codesSignature: codesSignature,
    latestNews: latestNews
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (!DFT || typeof document === "undefined") return;
  DFT.squad = api;

  /* ---------- persistence (this browser only) ---------- */

  var SQUADS_KEY = "dft-squads";
  var FAVORITES_KEY = "dft-favorites";
  var BUILD_FAVORITES_KEY = "dft-build-favorites";
  var PERSONAL_BUILDS_KEY = "dft-personal-builds";
  var ROUTES_KEY = "dft-tools-routes";
  var SCENARIOS_KEY = "dft-tools-scenarios";
  var NOTIFY_KEY = "dft-notify";
  var NOTIFY_SEEN_KEY = "dft-notify-seen";
  var NOTIFY_INTERVAL_MS = 30 * 60 * 1000;
  var MAP_NAME_KEY = {
    "zero-dam": "maps.zero_dam", "layali-grove": "maps.layali",
    "space-city": "maps.space_city", "tide-prison": "maps.tide_prison",
    "brakkesh": "maps.brakkesh", "az3": "maps.az3"
  };

  function readJson(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key) || "null");
      return v === null || v === undefined ? fallback : v;
    } catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { /* private mode */ }
  }
  function readList(key) {
    var v = readJson(key, []);
    return Array.isArray(v) ? v : [];
  }
  function readFavorites() {
    var v = readJson(FAVORITES_KEY, null);
    return {
      operators: v && Array.isArray(v.operators) ? v.operators : [],
      keycards: v && Array.isArray(v.keycards) ? v.keycards : []
    };
  }

  /* ---------- page state ---------- */

  var operators = [];
  var keycards = [];
  var slots = ["", "", ""];
  var pendingImport = null;

  function localized(name) {
    if (!name) return "";
    if (typeof name === "string") return name;
    return name[DFT.lang] || name.en || name.fa || "";
  }
  function operatorBySlug(slug) {
    for (var i = 0; i < operators.length; i++) {
      if (operators[i].slug === slug) return operators[i];
    }
    return null;
  }
  function keycardBySlug(slug) {
    for (var i = 0; i < keycards.length; i++) {
      if (keycards[i].slug === slug) return keycards[i];
    }
    return null;
  }
  function classLabel(cls) { return DFT.t("operators.classes." + cls); }

  /* ---------- squad planner ---------- */

  function syncSquadUrl() {
    var picked = slots.filter(function (s) { return s; });
    try {
      var url = new URL(window.location.href);
      url.searchParams.delete("squad");
      var query = url.searchParams.toString();
      if (picked.length) {
        /* Literal commas (?squad=slug,slug) instead of %2C. */
        query = (query ? query + "&" : "") + "squad=" + picked.join(",");
      }
      url.search = query;
      history.replaceState(history.state, "", url.href);
    } catch (e) { /* file:// or old browser: sharing still copies */ }
  }

  function renderSlots() {
    var root = document.getElementById("squad-slots");
    if (!root) return;
    root.textContent = "";
    slots.forEach(function (slug, idx) {
      var field = DFT.el("div", "tools-field");
      var label = DFT.el("label", null,
        DFT.t("squad.member_label", { n: DFT.fmtNum(idx + 1) }));
      label.setAttribute("for", "squad-slot-" + idx);
      field.appendChild(label);
      var select = DFT.el("select", "tools-input");
      select.id = "squad-slot-" + idx;
      var empty = DFT.el("option", null, DFT.t("squad.empty_slot"));
      empty.value = "";
      select.appendChild(empty);
      CLASSES.forEach(function (cls) {
        var group = document.createElement("optgroup");
        group.label = classLabel(cls);
        operators.filter(function (op) { return op.class === cls; })
          .forEach(function (op) {
            var opt = DFT.el("option", null, localized(op.name));
            opt.value = op.slug;
            group.appendChild(opt);
          });
        select.appendChild(group);
      });
      select.value = slug || "";
      select.addEventListener("change", function () {
        slots[idx] = select.value;
        renderCoverage();
        syncSquadUrl();
      });
      field.appendChild(select);
      root.appendChild(field);
    });
    document.getElementById("squad-add").disabled =
      slots.length >= MAX_SLOTS;
    document.getElementById("squad-remove").disabled =
      slots.length <= MIN_SLOTS;
  }

  function chipRow(labelKey, classes) {
    var row = DFT.el("p", "squad-chip-row");
    row.appendChild(DFT.el("strong", null, DFT.t(labelKey) + " "));
    if (!classes.length) {
      row.appendChild(document.createTextNode("—"));
    }
    classes.forEach(function (cls) {
      row.appendChild(DFT.el("span", "chip squad-chip", classLabel(cls)));
    });
    return row;
  }

  function renderCoverage() {
    var root = document.getElementById("squad-coverage");
    if (!root) return;
    root.textContent = "";
    root.appendChild(DFT.el("h3", "tools-subhead",
      DFT.t("squad.coverage_title")));
    var result = analyzeSquad(slots, operators);
    if (!result.members.length) {
      root.appendChild(DFT.el("p", "muted tools-empty",
        DFT.t("squad.pick_hint")));
      return;
    }
    root.appendChild(chipRow("squad.present_label", result.present));
    if (result.missing.length) {
      root.appendChild(chipRow("squad.missing_label", result.missing));
    } else {
      root.appendChild(DFT.el("p", "muted",
        DFT.t("squad.none_missing")));
    }
    if (result.duplicateOperators.length) {
      root.appendChild(DFT.el("p", "tools-note",
        DFT.t("squad.dup_operator")));
    }
    if (result.duplicateClasses.length) {
      root.appendChild(DFT.el("p", "tools-note", DFT.t("squad.dup_class", {
        classes: result.duplicateClasses.map(classLabel).join("، ")
      })));
    }
  }

  function squadSummary(members) {
    return members.map(function (slug) {
      var op = operatorBySlug(slug);
      return op ? localized(op.name) : slug;
    }).join(" · ");
  }

  function renderSavedSquads() {
    var root = document.getElementById("squad-saved");
    if (!root) return;
    root.textContent = "";
    var list = readList(SQUADS_KEY).filter(function (s) {
      return s && Array.isArray(s.members) && s.members.length;
    });
    if (!list.length) {
      root.appendChild(DFT.el("p", "muted tools-empty",
        DFT.t("squad.saved_empty")));
      return;
    }
    list.forEach(function (squad, idx) {
      var row = DFT.el("div", "tools-row");
      var main = DFT.el("div", "tools-row-main");
      main.appendChild(DFT.el("strong", null, squad.name || ""));
      main.appendChild(DFT.el("span", "muted",
        squadSummary(squad.members)));
      row.appendChild(main);
      var load = DFT.el("button", "btn btn-ghost tools-row-btn",
        DFT.t("squad.load"));
      load.type = "button";
      load.addEventListener("click", function () {
        slots = parseSquadParam(squad.members.join(","), operators);
        while (slots.length < MIN_SLOTS) slots.push("");
        renderSlots();
        renderCoverage();
        syncSquadUrl();
      });
      row.appendChild(load);
      var del = DFT.el("button", "btn btn-ghost tools-row-btn",
        DFT.t("squad.delete"));
      del.type = "button";
      del.addEventListener("click", function () {
        var next = readList(SQUADS_KEY);
        next.splice(idx, 1);
        writeJson(SQUADS_KEY, next);
        renderSavedSquads();
        renderFavorites();
        DFT.showToast(DFT.t("squad.squad_deleted"));
      });
      row.appendChild(del);
      root.appendChild(row);
    });
  }

  function saveSquad() {
    var members = slots.filter(function (s) { return s; });
    if (!members.length) {
      DFT.showToast(DFT.t("squad.squad_empty_pick"), false);
      return;
    }
    var list = readList(SQUADS_KEY);
    var nameInput = document.getElementById("squad-name");
    var name = nameInput.value.trim() ||
      DFT.t("squad.squad_default", { n: DFT.fmtNum(list.length + 1) });
    list.unshift({ name: name, members: members, ts: Date.now() });
    writeJson(SQUADS_KEY, list.slice(0, 30));
    nameInput.value = "";
    renderSavedSquads();
    renderFavorites();
    DFT.showToast(DFT.t("squad.squad_saved"));
  }

  /* ---------- favorites hub ---------- */

  function fillPickers() {
    var opSelect = document.getElementById("fav-operator");
    var kcSelect = document.getElementById("fav-keycard");
    if (!opSelect || !kcSelect) return;
    var opValue = opSelect.value;
    var kcValue = kcSelect.value;
    opSelect.textContent = "";
    CLASSES.forEach(function (cls) {
      var group = document.createElement("optgroup");
      group.label = classLabel(cls);
      operators.filter(function (op) { return op.class === cls; })
        .forEach(function (op) {
          var opt = DFT.el("option", null, localized(op.name));
          opt.value = op.slug;
          group.appendChild(opt);
        });
      opSelect.appendChild(group);
    });
    kcSelect.textContent = "";
    keycards.slice().sort(function (a, b) {
      var ma = String(a.map || ""), mb = String(b.map || "");
      if (ma !== mb) return ma < mb ? -1 : 1;
      return localized(a.name) < localized(b.name) ? -1 : 1;
    }).forEach(function (card) {
      var mapName = card.map && MAP_NAME_KEY[card.map]
        ? DFT.t(MAP_NAME_KEY[card.map]) : "";
      var opt = DFT.el("option", null,
        localized(card.name) + (mapName ? " · " + mapName : ""));
      opt.value = card.slug;
      kcSelect.appendChild(opt);
    });
    if (opValue) opSelect.value = opValue;
    if (kcValue) kcSelect.value = kcValue;
  }

  function addFavorite(kind, slug) {
    if (!slug) return;
    var favs = readFavorites();
    if (favs[kind].indexOf(slug) !== -1) {
      DFT.showToast(DFT.t("squad.fav_already"), false);
      return;
    }
    favs[kind].push(slug);
    writeJson(FAVORITES_KEY, favs);
    renderFavorites();
    DFT.showToast(DFT.t("squad.fav_added"));
  }

  function favRow(title, sub, href, onRemove) {
    var row = DFT.el("div", "tools-row");
    var main = DFT.el("div", "tools-row-main");
    main.appendChild(DFT.el("strong", null, title));
    if (sub) main.appendChild(DFT.el("span", "muted", sub));
    row.appendChild(main);
    if (href) {
      var open = DFT.el("a", "btn btn-ghost tools-row-btn",
        DFT.t("squad.open"));
      open.href = href;
      row.appendChild(open);
    }
    var remove = DFT.el("button", "btn btn-ghost tools-row-btn",
      DFT.t("squad.remove"));
    remove.type = "button";
    remove.addEventListener("click", function () {
      onRemove();
      renderFavorites();
      renderSavedSquads();
      DFT.showToast(DFT.t("squad.removed"));
    });
    row.appendChild(remove);
    return row;
  }

  function favGroup(root, titleKey, emptyKey, rows) {
    root.appendChild(DFT.el("h3", "tools-subhead", DFT.t(titleKey)));
    if (!rows.length) {
      root.appendChild(DFT.el("p", "muted tools-empty",
        DFT.t(emptyKey)));
      return;
    }
    rows.forEach(function (row) { root.appendChild(row); });
  }

  function removeFromList(key, idx) {
    var list = readList(key);
    list.splice(idx, 1);
    writeJson(key, list);
  }

  function renderFavorites() {
    var root = document.getElementById("fav-groups");
    if (!root) return;
    root.textContent = "";
    var favs = readFavorites();

    favGroup(root, "squad.group_operators", "squad.empty_operators",
      favs.operators.map(function (slug) {
        var op = operatorBySlug(slug);
        return favRow(op ? localized(op.name) : slug,
          op ? classLabel(op.class) : "", "operators.html",
          function () {
            var f = readFavorites();
            f.operators = f.operators.filter(function (s) {
              return s !== slug;
            });
            writeJson(FAVORITES_KEY, f);
          });
      }));

    favGroup(root, "squad.group_keycards", "squad.empty_keycards",
      favs.keycards.map(function (slug) {
        var card = keycardBySlug(slug);
        var href = card && card.map
          ? "ops-" + card.map + ".html" : "keycards.html";
        var sub = card
          ? [card.map && MAP_NAME_KEY[card.map]
              ? DFT.t(MAP_NAME_KEY[card.map]) : "",
             localized(card.area)].filter(Boolean).join(" · ")
          : "";
        return favRow(card ? localized(card.name) : slug, sub, href,
          function () {
            var f = readFavorites();
            f.keycards = f.keycards.filter(function (s) {
              return s !== slug;
            });
            writeJson(FAVORITES_KEY, f);
          });
      }));

    favGroup(root, "squad.group_squads", "squad.empty_squads",
      readList(SQUADS_KEY).map(function (squad, idx) {
        var members = (squad && squad.members) || [];
        return favRow((squad && squad.name) || "",
          squadSummary(members),
          "squad.html?squad=" + members.join(","),
          function () { removeFromList(SQUADS_KEY, idx); });
      }));

    favGroup(root, "squad.group_builds", "squad.empty_builds",
      readList(BUILD_FAVORITES_KEY).map(function (code, idx) {
        return favRow(String(code), "", "builds.html",
          function () { removeFromList(BUILD_FAVORITES_KEY, idx); });
      }));

    favGroup(root, "squad.group_personal", "squad.empty_personal",
      readList(PERSONAL_BUILDS_KEY).map(function (entry, idx) {
        return favRow((entry && entry.name) || "",
          (entry && entry.code) || "", "builds.html",
          function () { removeFromList(PERSONAL_BUILDS_KEY, idx); });
      }));

    favGroup(root, "squad.group_routes", "squad.empty_routes",
      readList(ROUTES_KEY).map(function (route, idx) {
        var label = route && MAP_NAME_KEY[route.map]
          ? DFT.t(MAP_NAME_KEY[route.map]) : ((route && route.map) || "");
        var href = "tools.html?map=" + encodeURIComponent(route.map || "") +
          "&goal=" + encodeURIComponent(route.goal || "") +
          "&time=" + encodeURIComponent(route.time || "") +
          "&risk=" + encodeURIComponent(route.risk || "");
        return favRow(label,
          [route && route.goal, route && route.risk]
            .filter(Boolean).join(" · "),
          href, function () { removeFromList(ROUTES_KEY, idx); });
      }));

    favGroup(root, "squad.group_scenarios", "squad.empty_scenarios",
      readList(SCENARIOS_KEY).map(function (scenario, idx) {
        return favRow((scenario && scenario.name) || "",
          scenario ? DFT.fmtNum(Number(scenario.loot) || 0) : "",
          "tools.html",
          function () { removeFromList(SCENARIOS_KEY, idx); });
      }));
  }

  /* ---------- notifications (no push server) ---------- */

  function notifySettings() {
    var v = readJson(NOTIFY_KEY, null);
    return {
      codes: !v || v.codes !== false,
      news: !v || v.news !== false
    };
  }

  function renderNotify() {
    var status = document.getElementById("notify-status");
    if (!status) return;
    var settings = notifySettings();
    document.getElementById("notify-codes").checked = settings.codes;
    document.getElementById("notify-news").checked = settings.news;
    var key = "squad.notify_status_unsupported";
    if ("Notification" in window) {
      key = "squad.notify_status_" + Notification.permission;
    }
    status.textContent = DFT.t(key);
  }

  function showNotification(title, body, tag) {
    var options = { body: body, tag: tag,
                    icon: "assets/icons/icon-192.png" };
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
    } else {
      fallback();
    }
  }

  /* One check: fetch codes/news, compare with the last seen
     signature, notify only on a real change. The first check
     after enabling just records the baseline — no spam for
     things that were already there. */
  function checkNotifications() {
    if (!("Notification" in window) ||
        Notification.permission !== "granted") {
      return Promise.resolve(false);
    }
    var settings = notifySettings();
    var seen = readJson(NOTIFY_SEEN_KEY, null) || {};
    var next = { codes: seen.codes || null, news: seen.news || null };
    var jobs = [];
    if (settings.codes) {
      jobs.push(DFT.fetchFeed("room-codes").then(function (result) {
        if (!result.data || !result.data.codes) return;
        var sig = codesSignature(result.data.codes);
        if (seen.codes && seen.codes !== sig) {
          showNotification(DFT.t("squad.notify_codes_title"),
            DFT.t("squad.notify_codes_body", {
              codes: result.data.codes.map(function (c) {
                return c.map + " " + c.code;
              }).join(" · ")
            }), "dft-codes");
        }
        next.codes = sig;
      }));
    }
    if (settings.news) {
      jobs.push(DFT.fetchFeed("telegram-news").then(function (result) {
        if (!result.data) return;
        var latest = latestNews(result.data.items);
        if (!latest) return;
        if (seen.news && seen.news !== latest.id) {
          showNotification(DFT.t("squad.notify_news_title"),
            localized({ fa: latest.title_fa, en: latest.title_en }),
            "dft-news");
        }
        next.news = latest.id;
      }));
    }
    return Promise.all(jobs).then(function () {
      writeJson(NOTIFY_SEEN_KEY, next);
      return true;
    });
  }

  function enableNotifications() {
    if (!("Notification" in window)) {
      DFT.showToast(DFT.t("squad.notify_status_unsupported"), false);
      return;
    }
    var done = function (permission) {
      renderNotify();
      if (permission === "granted") {
        DFT.showToast(DFT.t("squad.notify_enabled_toast"));
        checkNotifications();
      } else {
        DFT.showToast(DFT.t("squad.notify_denied_toast"), false);
      }
    };
    try {
      var p = Notification.requestPermission(done);
      if (p && p.then) p.then(done);
    } catch (e) {
      Notification.requestPermission(done);
    }
  }

  /* ---------- backup export / import ---------- */

  /* Stored values are a mix: lists/objects are JSON, plain
     preferences (language, theme…) are raw strings. Export the
     parsed form when possible, the raw string otherwise. */
  function readStoredValue(key) {
    var raw;
    try { raw = localStorage.getItem(key); } catch (e) { return undefined; }
    if (raw === null) return undefined;
    try { return JSON.parse(raw); } catch (e) { return raw; }
  }
  function writeStoredValue(key, value) {
    try {
      localStorage.setItem(key,
        typeof value === "string" ? value : JSON.stringify(value));
    } catch (e) { /* private mode */ }
  }

  function exportData() {
    var store = {};
    EXPORT_KEYS.forEach(function (key) {
      var value = readStoredValue(key);
      if (value !== undefined) store[key] = value;
    });
    var payload = buildExport(store);
    var blob = new Blob([JSON.stringify(payload, null, 2)],
      { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "delta-force-backup.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    DFT.showToast(DFT.t("squad.export_done"));
  }

  function applyImport(mode) {
    if (!pendingImport) return;
    var data = pendingImport.data;
    if (mode === "replace") {
      EXPORT_KEYS.forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(data, key)) {
          try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
        }
      });
    }
    Object.keys(data).forEach(function (key) {
      var value = mode === "merge"
        ? mergeValue(readStoredValue(key), data[key])
        : data[key];
      writeStoredValue(key, value);
    });
    pendingImport = null;
    document.getElementById("import-panel").textContent = "";
    document.getElementById("data-import").value = "";
    renderAll();
    DFT.showToast(DFT.t("squad.import_done"));
  }

  function renderImportPanel(result) {
    var panel = document.getElementById("import-panel");
    panel.textContent = "";
    var keys = Object.keys(result.data);
    panel.appendChild(DFT.el("p", "tools-note", DFT.t(
      "squad.import_summary",
      { n: DFT.fmtNum(keys.length), keys: keys.join("، ") })));
    if (result.ignored.length) {
      panel.appendChild(DFT.el("p", "muted", DFT.t(
        "squad.import_ignored",
        { n: DFT.fmtNum(result.ignored.length) })));
    }
    var actions = DFT.el("div", "tools-actions");
    [["merge", "squad.import_merge", "btn btn-primary"],
     ["replace", "squad.import_replace", "btn btn-ghost"]
    ].forEach(function (spec) {
      var btn = DFT.el("button", spec[2], DFT.t(spec[1]));
      btn.type = "button";
      btn.addEventListener("click", function () {
        applyImport(spec[0]);
      });
      actions.appendChild(btn);
    });
    var cancel = DFT.el("button", "btn btn-ghost",
      DFT.t("squad.import_cancel"));
    cancel.type = "button";
    cancel.addEventListener("click", function () {
      pendingImport = null;
      panel.textContent = "";
      document.getElementById("data-import").value = "";
    });
    actions.appendChild(cancel);
    panel.appendChild(actions);
  }

  function onImportFile(file) {
    if (!file) return;
    var read = file.text ? file.text() : new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsText(file);
    });
    read.then(function (text) {
      var parsed;
      try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
      var result = validateImport(parsed);
      if (!result.ok || !Object.keys(result.data).length) {
        pendingImport = null;
        DFT.showToast(DFT.t("squad.import_invalid"), false);
        return;
      }
      pendingImport = result;
      renderImportPanel(result);
    }).catch(function () {
      DFT.showToast(DFT.t("squad.import_invalid"), false);
    });
  }

  /* ---------- init ---------- */

  function renderAll() {
    renderSlots();
    renderCoverage();
    renderSavedSquads();
    fillPickers();
    renderFavorites();
    renderNotify();
  }

  function loadData() {
    return Promise.all([
      DFT.fetchFeed("operators"),
      DFT.fetchFeed("keycards")
    ]).then(function (results) {
      operators = (results[0].data && results[0].data.operators) || [];
      keycards = (results[1].data && results[1].data.cards) || [];
      if (!operators.length) {
        var root = document.getElementById("squad-coverage");
        if (root) {
          root.textContent = "";
          root.appendChild(DFT.el("p", "tools-note",
            DFT.t("squad.load_error")));
        }
      }
      /* Shared squad link (?squad=slug,slug,slug) wins on open. */
      try {
        var param = new URLSearchParams(window.location.search)
          .get("squad");
        var shared = parseSquadParam(param, operators);
        if (shared.length) slots = shared;
      } catch (e) { /* no URLSearchParams: keep empty slots */ }
      renderAll();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!document.getElementById("squad-slots")) return;
    document.getElementById("squad-add")
      .addEventListener("click", function () {
        if (slots.length < MAX_SLOTS) {
          slots.push("");
          renderSlots();
          renderCoverage();
        }
      });
    document.getElementById("squad-remove")
      .addEventListener("click", function () {
        if (slots.length > MIN_SLOTS) {
          slots.pop();
          renderSlots();
          renderCoverage();
          syncSquadUrl();
        }
      });
    document.getElementById("squad-save")
      .addEventListener("click", saveSquad);
    document.getElementById("squad-copy")
      .addEventListener("click", function () {
        syncSquadUrl();
        DFT.copyText(window.location.href, DFT.t("squad.link_copied"));
      });
    document.getElementById("fav-add-operator")
      .addEventListener("click", function () {
        addFavorite("operators",
          document.getElementById("fav-operator").value);
      });
    document.getElementById("fav-add-keycard")
      .addEventListener("click", function () {
        addFavorite("keycards",
          document.getElementById("fav-keycard").value);
      });
    document.getElementById("notify-enable")
      .addEventListener("click", enableNotifications);
    document.getElementById("notify-check")
      .addEventListener("click", function () {
        checkNotifications().then(function () {
          renderNotify();
          DFT.showToast(DFT.t("squad.notify_checked"));
        });
      });
    ["notify-codes", "notify-news"].forEach(function (id) {
      document.getElementById(id)
        .addEventListener("change", function () {
          writeJson(NOTIFY_KEY, {
            codes: document.getElementById("notify-codes").checked,
            news: document.getElementById("notify-news").checked
          });
        });
    });
    document.getElementById("data-export")
      .addEventListener("click", exportData);
    document.getElementById("data-import")
      .addEventListener("change", function (event) {
        onImportFile(event.target.files && event.target.files[0]);
      });
    DFT.ready.then(function () {
      loadData();
      /* Visit check + 30-minute re-check while the page is open.
         No push server exists; this is the whole mechanism and
         the page labels it as such. */
      checkNotifications();
      setInterval(checkNotifications, NOTIFY_INTERVAL_MS);
    });
    var prior = DFT.onLanguageChange;
    DFT.onLanguageChange = function () {
      if (typeof prior === "function") prior();
      if (document.getElementById("squad-slots")) renderAll();
    };
  });
})();
