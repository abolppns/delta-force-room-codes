/* Delta Watch home v4 (2026-12-27): live operations center,
   discovery chain, "what changed today", daily/random discovery,
   "my operation" checklist and archive counts — all from the
   site's real feeds (DFT.fetchFeed), nothing invented. Rendering
   is createElement/textContent only. Suggestions in the chain are
   labelled as suggestions, never as certain recommendations. */

"use strict";

(function () {
  var DFT = window.DFT;
  if (!DFT) return;

  /* marker: first code_room marker in data/maps/<slug>.json, or
     null where the site data has none (honest gap, never guessed). */
  var MAPS = [
    { map: "Zero Dam", key: "zero_dam", href: "ops-zero-dam.html", slug: "zero-dam", marker: "-776416,318866" },
    { map: "Layali Grove", key: "layali", href: "ops-layali-grove.html", slug: "layali-grove", marker: null },
    { map: "Space City", key: "space_city", href: "ops-space-city.html", slug: "space-city", marker: "-469376,647843" },
    { map: "Tide Prison", key: "tide_prison", href: "ops-tide-prison.html", slug: "tide-prison", marker: null },
    { map: "Brakkesh", key: "brakkesh", href: "ops-brakkesh.html", slug: "brakkesh", marker: null },
    { map: "AZ3", key: "az3", href: "ops-az3.html", slug: "az3", marker: null }
  ];
  var OP_KEY = "dft-my-operation";
  var state = { codes: null, rotation: null, operators: [], keycards: [],
    weapons: [], gear: [], news: null, discoveryIdx: 0, chainMap: "Zero Dam" };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function t(key, vars) { return DFT.t("home." + key, vars); }
  function langName(obj) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return obj[DFT.lang] || obj.en || obj.fa || "";
  }
  function mapName(map) {
    var m = MAPS.filter(function (x) { return x.map === map; })[0];
    return m ? (DFT.t("maps." + m.key) || map) : map;
  }
  function fmtCountdown(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return DFT.fmtNum(pad(h) + ":" + pad(m) + ":" + pad(sec));
  }
  function nextMidnightUTC() {
    var now = new Date();
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(),
      now.getUTCDate() + 1, 0, 0, 0);
  }

  /* ---------- live operations center ---------- */
  function variantLabel(entry) {
    var variant = DFT.t("rotation.variant_" +
      String(entry.variant || "").toLowerCase());
    return mapName(entry.map) +
      (variant.indexOf("rotation.") === 0 ? "" : " (" + variant + ")");
  }
  function opsBox(labelKey, entries, emptyKey) {
    var box = el("div", "v4-op");
    box.appendChild(el("span", "v4-live", t(labelKey)));
    box.appendChild(el("b", null, entries.length
      ? entries.map(variantLabel).join(" · ")
      : t(emptyKey || "v4_loading")));
    return box;
  }
  function renderOps() {
    var host = document.getElementById("v4-ops-body");
    if (!host) return;
    host.textContent = "";
    var grid = el("div", "v4-ops v4-ops-groups");
    var rotMs = null;
    if (state.rotation && DFT.rotation) {
      var st = DFT.rotation.stateAt(state.rotation, new Date());
      grid.appendChild(opsBox("v4_permanent", st.permanent || []));
      grid.appendChild(opsBox("v4_rotating_now", st.activeRotating || []));
      grid.appendChild(opsBox("v4_weekend", st.weekendActive || [],
        "v4_weekend_closed"));
      var next = opsBox("v4_next_rotation", st.nextRotating || []);
      rotMs = st.countdownMs;
      next.appendChild(el("span", null,
        rotMs == null ? "" : t("v4_in", { time: fmtCountdown(rotMs) })));
      grid.appendChild(next);
    } else {
      grid.appendChild(opsBox("v4_active_now", []));
    }
    host.appendChild(grid);
    var note = el("p", null, t("v4_code_reset", {
      time: fmtCountdown(nextMidnightUTC() - Date.now()) }));
    note.id = "v4-reset-note";
    host.appendChild(note);
  }

  /* ---------- discovery chain (every map, from data) ---------- */
  function chainFor(m) {
    var code = (state.codes && state.codes.codes || []).filter(
      function (c) { return c.map === m.map; })[0];
    var card = state.keycards.filter(function (c) {
      return c.map === m.slug &&
        langName(c.name).indexOf("?") === -1 &&
        langName(c.name).indexOf("؟") === -1;
    })[0];
    return [
      { href: "codes.html", title: t("v4_chain_code", {
          map: mapName(m.map), code: code ? code.code : "----" }),
        sub: code ? t("v4_chain_code_sub") : t("v4_chain_code_missing") },
      { href: m.marker ? m.href + "?focus=" + m.marker : m.href + "#map",
        title: t("v4_chain_map", { map: mapName(m.map) }),
        sub: m.marker ? t("v4_chain_map_sub")
                      : t("v4_chain_map_unconfirmed") },
      card
        ? { href: m.href + "#keycard-" + card.slug,
            title: t("v4_chain_keycard", { name: langName(card.name) }),
            sub: t("v4_chain_keycard_sub", { area: langName(card.area) }) }
        : { href: m.href, title: t("v4_chain_keycard_none"),
            sub: t("v4_chain_keycard_none_sub") }
    ];
  }
  function renderChain() {
    var host = document.getElementById("v4-chain-list");
    var picker = document.getElementById("v4-chain-maps");
    if (!host) return;
    if (picker) {
      picker.textContent = "";
      MAPS.forEach(function (m) {
        var chip = el("button", "v4-chain-chip", mapName(m.map));
        chip.type = "button";
        chip.setAttribute("aria-pressed",
          m.map === state.chainMap ? "true" : "false");
        if (m.map === state.chainMap) chip.classList.add("is-active");
        chip.addEventListener("click", function () {
          state.chainMap = m.map;
          renderChain();
        });
        picker.appendChild(chip);
      });
    }
    host.textContent = "";
    var m = MAPS.filter(function (x) {
      return x.map === state.chainMap;
    })[0] || MAPS[0];
    chainFor(m).forEach(function (step, i) {
      var li = el("li");
      var a = el("a", "v4-step");
      a.href = step.href;
      a.appendChild(el("span", "v4-num", DFT.fmtNum(i + 1)));
      var grow = el("span");
      grow.appendChild(el("b", null, step.title));
      grow.appendChild(el("span", null, step.sub));
      a.appendChild(grow);
      li.appendChild(a);
      host.appendChild(li);
    });
  }

  /* ---------- what changed today ---------- */
  function renderChanged() {
    var host = document.getElementById("v4-changed-list");
    if (!host) return;
    host.textContent = "";
    var items = [];
    if (state.codes) {
      items.push(t("v4_changed_codes", {
        date: state.codes.generated_at
          ? new Date(state.codes.generated_at).toLocaleString(
              DFT.lang === "fa" ? "fa-IR" : "en-GB",
              { timeZone: "Asia/Tehran" }) : "—" }));
    }
    if (state.rotation && DFT.rotation) {
      var st = DFT.rotation.stateAt(state.rotation, new Date());
      items.push(t("v4_changed_rotation", {
        maps: st.activeRotating.map(function (m) {
          return mapName(m.map);
        }).join(" · ") || "—" }));
    }
    var newsItems = (state.news && state.news.items) || [];
    if (newsItems.length) {
      var first = newsItems[0];
      items.push(t("v4_changed_news", {
        title: first.title_fa && DFT.lang === "fa"
          ? first.title_fa : (first.title || "—"),
        date: first.date ? new Date(first.date).toLocaleDateString(
          DFT.lang === "fa" ? "fa-IR" : "en-GB") : "—" }));
    }
    if (!items.length) items.push(t("v4_loading"));
    items.forEach(function (text) {
      host.appendChild(el("li", null, text));
    });
  }

  /* ---------- daily / random discovery ---------- */
  function discoveryPool() {
    var pool = [];
    state.operators.forEach(function (o) {
      pool.push({ kind: t("v4_kind_operator"), name: langName(o.name),
        sub: DFT.t("operators.classes." + o.class) || o.class || "",
        img: "assets/img/operators/" + o.slug + ".webp",
        href: "operators.html#operator-" + o.slug });
    });
    state.keycards.forEach(function (c) {
      pool.push({ kind: t("v4_kind_keycard"), name: langName(c.name),
        sub: langName(c.area), img: c.image || "",
        href: "ops-" + c.map + ".html#keycard-" + c.slug });
    });
    state.weapons.forEach(function (w) {
      pool.push({ kind: t("v4_kind_weapon"), name: w.name || "",
        sub: w.class || "", img: "", href: "weapons.html#weapon-" + w.slug });
    });
    return pool;
  }
  function renderDiscovery() {
    var host = document.getElementById("v4-discovery-body");
    if (!host) return;
    host.textContent = "";
    var pool = discoveryPool();
    if (!pool.length) {
      host.appendChild(el("p", null, t("v4_loading")));
      return;
    }
    var item = pool[state.discoveryIdx % pool.length];
    var wrap = el("div", "v4-discovery");
    if (item.img) {
      var img = el("img");
      img.src = item.img; img.alt = ""; img.loading = "lazy";
      img.width = 92; img.height = 92;
      wrap.appendChild(img);
    }
    var grow = el("div", "v4-grow");
    grow.appendChild(el("span", "v4-live", item.kind));
    grow.appendChild(el("h3", null, item.name));
    if (item.sub) grow.appendChild(el("p", null, item.sub));
    grow.appendChild(el("p", null, t("v4_discovery_why")));
    var actions = el("div", "v4-actions");
    var open = el("a", "btn btn-primary", t("v4_open_dossier"));
    open.href = item.href;
    var again = el("button", "btn btn-ghost", t("v4_discover_random"));
    again.type = "button";
    again.addEventListener("click", function () {
      state.discoveryIdx = Math.floor(Math.random() * pool.length);
      renderDiscovery();
    });
    actions.appendChild(open); actions.appendChild(again);
    grow.appendChild(actions);
    wrap.appendChild(grow);
    host.appendChild(wrap);
  }

  /* ---------- my operation ---------- */
  function loadOp() {
    try {
      return JSON.parse(localStorage.getItem(OP_KEY)) || {};
    } catch (e) { return {}; }
  }
  function saveOp(op) {
    try { localStorage.setItem(OP_KEY, JSON.stringify(op)); }
    catch (e) { /* private mode */ }
  }
  function fillSelect(id, options, value) {
    var sel = document.getElementById(id);
    if (!sel) return;
    sel.textContent = "";
    options.forEach(function (opt) {
      var o = el("option", null, opt.label);
      o.value = opt.value;
      sel.appendChild(o);
    });
    if (value) sel.value = value;
  }
  function renderChecklist(op) {
    var host = document.getElementById("v4-op-checklist");
    if (!host) return;
    host.textContent = "";
    var rows = [
      t("v4_check_code", { map: op.map || "—" }),
      t("v4_check_operator", { name: op.operator || "—" }),
      t("v4_check_weapon", { name: op.weapon || "—" }),
      t("v4_check_gear", { name: op.gear || "—" }),
      t("v4_check_keycard", { name: op.keycard || t("v4_none") }),
      t("v4_check_extract")
    ];
    rows.forEach(function (text, i) {
      var label = el("label");
      var box = el("input");
      box.type = "checkbox";
      box.checked = !!(op.checked && op.checked[i]);
      box.addEventListener("change", function () {
        var cur = loadOp();
        cur.checked = cur.checked || [];
        cur.checked[i] = box.checked;
        saveOp(cur);
      });
      label.appendChild(box);
      label.appendChild(el("span", null, text));
      host.appendChild(label);
    });
  }
  function draftOperation() {
    /* Prefilled draft from today's rotating map (else a permanent
       map, else Zero Dam) so the empty state is a starting point,
       never three zeroes. Nothing is saved until the player taps
       "start with this". */
    var map = "Zero Dam";
    if (state.rotation && DFT.rotation) {
      var st = DFT.rotation.stateAt(state.rotation, new Date());
      var pick = (st.activeRotating || [])[0] ||
        (st.permanent || [])[0] || (st.weekendActive || [])[0];
      if (pick && pick.map) map = pick.map;
    }
    var m = MAPS.filter(function (x) { return x.map === map; })[0] || MAPS[0];
    var card = state.keycards.filter(function (c) {
      return c.map === m.slug &&
        langName(c.name).indexOf("?") === -1 &&
        langName(c.name).indexOf("؟") === -1;
    })[0];
    return { map: mapName(m.map), mapEn: m.map,
      operator: state.operators.length ? langName(state.operators[0].name) : "",
      weapon: state.weapons.length ? state.weapons[0].name : "",
      gear: state.gear.length ? langName(state.gear[0].name) : "",
      keycard: card ? langName(card.name) : "", checked: [] };
  }
  function renderMyOperation() {
    var op = loadOp();
    fillSelect("v4-op-map", MAPS.map(function (m) {
      return { value: mapName(m.map), label: mapName(m.map) };
    }), op.map);
    fillSelect("v4-op-operator", state.operators.map(function (o) {
      return { value: langName(o.name), label: langName(o.name) };
    }), op.operator);
    fillSelect("v4-op-weapon", state.weapons.map(function (w) {
      return { value: w.name, label: w.name };
    }), op.weapon);
    fillSelect("v4-op-gear", state.gear.map(function (g) {
      return { value: langName(g.name), label: langName(g.name) };
    }), op.gear);
    fillSelect("v4-op-keycard",
      [{ value: "", label: t("v4_none") }].concat(
        state.keycards.map(function (c) {
          return { value: langName(c.name), label: langName(c.name) };
        })), op.keycard);
    var note = document.getElementById("v4-op-draft-note");
    var startBtn = document.getElementById("v4-op-draft-start");
    if (!op.map) {
      op = draftOperation();
      /* Reflect the draft in the selects so one tap saves exactly
         what the player sees. */
      [["v4-op-map", op.map], ["v4-op-operator", op.operator],
       ["v4-op-weapon", op.weapon], ["v4-op-gear", op.gear],
       ["v4-op-keycard", op.keycard]].forEach(function (pair) {
        var n = document.getElementById(pair[0]);
        if (n && pair[1]) n.value = pair[1];
      });
      if (note) note.textContent = t("v4_op_draft_note",
        { map: op.map });
      if (startBtn) startBtn.hidden = false;
    } else {
      if (note) note.textContent = "";
      if (startBtn) startBtn.hidden = true;
    }
    renderChecklist(op);
  }
  function bindMyOperation() {
    var start = document.getElementById("v4-op-draft-start");
    if (start) start.addEventListener("click", function () {
      function val(id) {
        var n = document.getElementById(id);
        return n ? n.value : "";
      }
      var op = { map: val("v4-op-map"), operator: val("v4-op-operator"),
        weapon: val("v4-op-weapon"), gear: val("v4-op-gear"),
        keycard: val("v4-op-keycard"), checked: [] };
      saveOp(op);
      renderMyOperation();
      renderContinue();
      if (DFT.showToast) DFT.showToast(t("v4_op_saved"));
    });
    var save = document.getElementById("v4-op-save");
    var clear = document.getElementById("v4-op-clear");
    if (save) save.addEventListener("click", function () {
      function val(id) {
        var n = document.getElementById(id);
        return n ? n.value : "";
      }
      var op = { map: val("v4-op-map"), operator: val("v4-op-operator"),
        weapon: val("v4-op-weapon"), gear: val("v4-op-gear"),
        keycard: val("v4-op-keycard"), checked: [] };
      saveOp(op);
      renderChecklist(op);
      renderContinue();
      if (DFT.showToast) DFT.showToast(t("v4_op_saved"));
    });
    if (clear) clear.addEventListener("click", function () {
      try { localStorage.removeItem(OP_KEY); } catch (e) { /* ignore */ }
      renderMyOperation();
      renderContinue();
    });
  }

  /* ---------- continue / saved ---------- */
  function storedCount(key) {
    try {
      var v = JSON.parse(localStorage.getItem(key));
      return Array.isArray(v) ? v.length : 0;
    } catch (e) { return 0; }
  }
  function renderContinue() {
    var host = document.getElementById("v4-continue-body");
    if (!host) return;
    host.textContent = "";
    var op = loadOp();
    var favs = storedCount("dft-favorites");
    var builds = storedCount("dft-build-favorites");
    var list = el("ul", "v4-list");
    if (!op.map && !favs && !builds) {
      var draft = draftOperation();
      list.appendChild(el("li", null, t("v4_continue_draft",
        { map: draft.map })));
    } else {
      if (op.map) list.appendChild(el("li", null,
        t("v4_continue_op", { map: op.map })));
      if (favs) list.appendChild(el("li", null,
        t("v4_continue_favorites", { n: DFT.fmtNum(favs) })));
      if (builds) list.appendChild(el("li", null,
        t("v4_continue_builds", { n: DFT.fmtNum(builds) })));
    }
    host.appendChild(list);
    var actions = el("div", "v4-actions");
    var squad = el("a", "btn btn-ghost", t("v4_open_squad"));
    squad.href = "squad.html";
    actions.appendChild(squad);
    host.appendChild(actions);
  }

  /* ---------- archive counts ---------- */
  function renderCounts() {
    var host = document.getElementById("v4-counts");
    if (!host) return;
    host.textContent = "";
    [
      { n: state.operators.length, label: t("v4_count_operators"),
        href: "operators.html" },
      { n: MAPS.length, label: t("v4_count_maps"),
        href: "operations.html" },
      { n: state.keycards.length, label: t("v4_count_keycards"),
        href: "operations.html" },
      { n: state.weapons.length, label: t("v4_count_weapons"),
        href: "weapons.html" }
    ].forEach(function (item) {
      var a = el("a", "v4-count");
      a.href = item.href;
      a.appendChild(el("b", null, item.n ? DFT.fmtNum(item.n) : "…"));
      a.appendChild(el("span", null, item.label));
      host.appendChild(a);
    });
  }

  function renderAll() {
    renderOps(); renderChain(); renderChanged();
    renderDiscovery(); renderMyOperation();
    renderContinue(); renderCounts();
  }

  function load() {
    var jobs = [
      ["room-codes", function (d) { state.codes = d; }],
      ["rotation", function (d) { state.rotation = d; }],
      ["operators", function (d) { state.operators = (d && d.operators) || []; }],
      ["keycards", function (d) { state.keycards = (d && d.cards) || []; }],
      ["weapon-stats", function (d) { state.weapons = (d && d.weapons) || []; }],
      ["gear", function (d) { state.gear = (d && d.gear) || []; }],
      ["news-feed", function (d) { state.news = d; }]
    ];
    return Promise.all(jobs.map(function (job) {
      return DFT.fetchFeed(job[0]).then(function (result) {
        if (result && result.data) job[1](result.data);
      }).catch(function () { /* section stays honest-empty */ });
    })).then(function () {
      var pool = discoveryPool();
      if (pool.length) {
        var now = new Date();
        var day = Math.floor(Date.UTC(now.getUTCFullYear(),
          now.getUTCMonth(), now.getUTCDate()) / 86400000);
        state.discoveryIdx = day % pool.length;
      }
      renderAll();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!document.getElementById("v4-ops-body")) return;
    bindMyOperation();
    renderAll();
    DFT.ready.then(load);
    setInterval(renderOps, 1000);
    var previous = DFT.onLanguageChange;
    DFT.onLanguageChange = function () {
      if (previous) previous();
      renderAll();
    };
  });
})();
