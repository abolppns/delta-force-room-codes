/* ============================================================
   Liquid-glass edge refraction (WebGL fragment shader).
   The shader paints the whole background and knows the rects of
   the glass plates; near each rounded-rect bevel it bends the
   sample point (SDF + Snell-ish), centers stay clear.
   Fallback: CSS glass over animated glow blobs (eco / no WebGL).

   Runs ONCE per document (v48 audit fix F3): soft navigation
   re-executes page scripts, so a second run only re-attaches the
   existing #gl canvas and marks the plates dirty. Before this, each
   in-app page change added another WebGL context, another rAF loop
   and another set of window listeners on a detached canvas.
   The canvas is appended at the END of <body> so the skip link
   stays the first focusable element (a11y, CI smoke check).
   ============================================================ */
(function(){
  "use strict";
  var existing = window.__deltaLiquid;
  if (existing && existing.canvas) {
    if (!existing.canvas.isConnected) document.body.appendChild(existing.canvas);
    if (typeof existing.kick === "function") existing.kick();
    return;
  }

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var cores = navigator.hardwareConcurrency || 4;
  var mem = navigator.deviceMemory || 4;
  var qTier = new URLSearchParams(location.search).get("quality");
  var tier = (qTier==="full"||qTier==="balanced"||qTier==="eco") ? qTier : (cores <= 2 || mem <= 2) ? "eco"
           : (cores <= 4 || mem <= 4) ? "balanced" : "full";
  if(reduced && tier === "full") tier = "balanced"; /* static frame below */

  var canvas = document.createElement("canvas");
  canvas.id = "gl";
  canvas.setAttribute("aria-hidden", "true");
  canvas.setAttribute("role", "presentation");
  document.body.appendChild(canvas);
  var gl = null;
  if(tier !== "eco"){
    try{
      gl = canvas.getContext("webgl", {alpha:false, antialias:false, depth:false, stencil:false, powerPreference:"low-power"})
        || canvas.getContext("experimental-webgl");
    }catch(e){ gl = null; }
  }
  if(!gl){
    window.__deltaLiquid = {canvas:canvas, tier:"eco", kick:function(){},
      setStrength:function(){}, setNight:function(){}, addTap:function(){}};
    return;
  }

  var MAX_PLATES = 12;
  var VERT = "attribute vec2 aPos; void main(){ gl_Position = vec4(aPos,0.0,1.0); }";
  var FRAG = [
    "precision highp float;",
    "uniform vec2 uCssRes;      /* viewport size, CSS px */",
    "uniform float uScale;      /* canvas px per CSS px */",
    "uniform float uTime;",
    "uniform float uStrength;   /* refraction strength */",
    "uniform float uChroma;     /* 1 = chromatic fringe at rim */",
    "uniform float uCount;",
    "uniform float uNight;     /* 0 day .. 1 night */",
    "uniform vec4 uTaps[3];    /* x, y, startTime, strength */",
    "uniform vec4 uPlates[" + MAX_PLATES + "];  /* cx, cy, halfW, halfH (CSS px, y down) */",
    "uniform float uPlateR[" + MAX_PLATES + "]; /* corner radius */",
    "",
    "float lorentz(float x){ return 1.0/(1.0+x*x); }",
    "",
    "/* background world: animated wave bands, navy/amber/teal */",
    "vec3 world(vec2 p){",
    "  vec2 uv = p / uCssRes;",
    "  float t = uTime;",
    "  vec3 col = mix(mix(vec3(0.78,0.88,1.0), vec3(0.62,0.78,0.98), uv.y), mix(vec3(0.0,0.020,0.016), vec3(0.020,0.031,0.027), uv.y), uNight);",
    "  /* amber glow, top corner */",
    "  vec2 ga = (uv - vec2(0.88,-0.05)) * vec2(1.0,1.4);",
    "  col += vec3(0.0,0.784,0.588) * exp(-dot(ga,ga)*3.2) * 0.14;",
    "  /* teal glow, lower side */",
    "  vec2 gt = (uv - vec2(0.05,1.02)) * vec2(1.0,1.3);",
    "  col += vec3(0.078,0.722,0.651) * exp(-dot(gt,gt)*3.6) * 0.12;",
    "  /* violet wash, mid */",
    "  vec2 gv = (uv - vec2(0.15,0.55)) * vec2(1.2,1.0);",
    "  col += vec3(0.078,0.722,0.651) * exp(-dot(gv,gv)*4.5) * 0.07;",
    "  /* horizontal sine-warped wave bands with bright crest lines */",
    "  float warp = sin(uv.x*5.2 + t*0.30)*0.038 + sin(uv.x*11.0 - t*0.19)*0.016;",
    "  float band = fract((uv.y + warp)*4.2 - t*0.018);",
    "  float crest = lorentz((band-0.5)*13.0);",
    "  float trough = lorentz((band-0.08)*6.0);",
    "  vec3 bandCol = mix(vec3(0.078,0.722,0.651), vec3(0.0,0.784,0.588), clamp(uv.y*1.15,0.0,1.0));",
    "  col += bandCol * crest * 0.18;",
    "  col *= 1.0 - trough*0.22;",
    "  /* diagonal finer streaks so vertical edges bend visibly too */",
    "  float diag = fract((uv.x*0.85 + uv.y*0.55 + warp*1.6)*3.1 - t*0.012);",
    "  col += vec3(0.600,0.965,0.894) * lorentz((diag-0.5)*20.0) * 0.07;",
    "  /* soft vignette */",
    "  vec2 vc = uv - 0.5;",
    "  col *= 1.0 - dot(vc,vc)*0.55;",
    "  return col;",
    "}",
    "",
    "float sdRoundRect(vec2 p, vec2 c, vec2 half_, float r){",
    "  vec2 q = abs(p-c) - (half_ - r);",
    "  return length(max(q,0.0)) + min(max(q.x,q.y),0.0) - r;",
    "}",
    "",
    "void main(){",
    "  vec2 p = gl_FragCoord.xy / uScale;",
    "  p.y = uCssRes.y - p.y;               /* to CSS coords, y down */",
    "  float bevel = 34.0;                  /* bevel width, CSS px */",
    "  vec2 offset = vec2(0.0);",
    "  vec2 bestNormal = vec2(0.0);",
    "  float bestBend = 0.0;",
    "  float sheen = 0.0;",
    "  float darkRim = 0.0;",
    "  float inside = 0.0;",
    "  vec2 lightDir = normalize(vec2(-0.55,-0.83)); /* light from top-start */",
    "  for(int i=0;i<" + MAX_PLATES + ";i++){",
    "    if(float(i) >= uCount) break;",
    "    vec4 pl = uPlates[i];",
    "    float r = uPlateR[i];",
    "    vec2 c = pl.xy; vec2 half_ = pl.zw;",
    "    float d = sdRoundRect(p, c, half_, r);",
    "    if(d < 0.0) inside = 1.0;",
    "    if(d > 2.0 || d < -bevel-14.0) continue;",
    "    /* outward normal = SDF gradient (analytic, no sign flip) */",
    "    vec2 rel = p - c;",
    "    vec2 q = abs(rel) - (half_ - r);",
    "    vec2 nrm;",
    "    if(q.x > 0.0 && q.y > 0.0) nrm = sign(rel) * normalize(q);",
    "    else if(q.x > q.y) nrm = vec2(sign(rel.x), 0.0);",
    "    else nrm = vec2(0.0, sign(rel.y));",
    "    /* refraction: only inside the bevel band, clear center */",
    "    float edge = clamp(1.0 - (-d)/bevel, 0.0, 1.0);   /* 0 deep, 1 at rim */",
    "    if(d <= 0.0 && edge > 0.0){",
    "      float ray = asin(min(0.98*pow(edge,1.15), 0.999));",
    "      float bend = tan(ray - asin(sin(ray)/1.46)) * bevel * 1.22 * uStrength;",
    "      if(bend > bestBend){",
    "        bestBend = bend;",
    "        bestNormal = nrm;",
    "        offset = -nrm * bend;    /* sample point pulled inward */",
    "      }",
    "    }",
    "    /* sheen lobe facing the light, tight to the rim */",
    "    float rimBand = exp(-abs(d+1.5)/5.0);",
    "    float facing = pow(max(dot(nrm, lightDir), 0.0), 3.0);",
    "    sheen = max(sheen, rimBand * (0.25 + 0.75*facing));",
    "    /* faint dark line just inside the rim */",
    "    darkRim = max(darkRim, exp(-abs(d + bevel*0.55)/4.5));",
    "  }",

    "  /* tap ripples: expanding rings displace sample */",
    "  float rippleGleam = 0.0;",
    "  for(int i=0;i<3;i++){",
    "    float age = uTime - uTaps[i].z;",
    "    if(uTaps[i].w > 0.0 && age > 0.0 && age < 1.6){",
    "      vec2 rc = p - uTaps[i].xy; float rd = length(rc);",
    "      float ring = rd - age*260.0;",
    "      float fall = exp(-abs(ring)/26.0) * exp(-age*2.4) * uTaps[i].w;",
    "      offset += (rd>0.001? rc/rd : vec2(0.0)) * sin(ring*0.35) * fall * 7.0;",
    "      rippleGleam += fall*0.25;",
    "    }",
    "  }",
    "  vec3 col;",
    "  if(uChroma > 0.5 && bestBend > 0.5){",
    "    float ca = min(bestBend*0.06, 2.2);",
    "    col.r = world(p + offset + bestNormal*ca).r;",
    "    col.g = world(p + offset).g;",
    "    col.b = world(p + offset - bestNormal*ca).b;",
    "  } else {",
    "    col = world(p + offset);",
    "  }",
    "  col *= 1.0 - darkRim*0.16*inside;",
    "  col += vec3(1.0,0.96,0.88) * sheen * 0.12;",
    "  col += vec3(1.0,0.97,0.9) * rippleGleam;",
    "  col += vec3(0.05,0.045,0.03) * inside;   /* slight glass lift */",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  function compile(type, src){
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
      throw new Error(gl.getShaderInfoLog(s) || "shader error");
    }
    return s;
  }

  var prog, uni = {}, rafId = 0, running = false, dirty = true, lastFrame = 0;
  var cssW = 0, cssH = 0, scale = 1;
  var plates = new Float32Array(MAX_PLATES*4);
  var radii = new Float32Array(MAX_PLATES);
  var plateCount = 0;
  var frameGap = tier === "full" ? 16 : 34;
  var strength = 1.35, night = 1, nightTarget = 1;
  var taps = new Float32Array(12); var tapIdx = 0;
  var api = window.__deltaLiquid = {canvas:canvas, tier:tier, taps:taps,
    setStrength:function(v){strength=v;},
    setNight:function(v){nightTarget=v;},
    addTap:function(x,y,st){ taps[tapIdx*4]=x; taps[tapIdx*4+1]=y; taps[tapIdx*4+2]=(performance.now()-startTime)/1000; taps[tapIdx*4+3]=st||1; tapIdx=(tapIdx+1)%3; },
    kick:function(){}};
  var pixelCap = tier === "full" ? 615000 : 255000;
  var startTime = performance.now();

  var dead = false;
  function fallback(reason){
    running = false;
    dead = true;
    if(rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    document.body.classList.remove("gl");
    api.tier = "eco";
    /* Free the GPU context instead of leaving it to the GC. */
    try{
      var lose = gl && gl.getExtension("WEBGL_lose_context");
      if(lose && reason !== "context-lost") lose.loseContext();
    }catch(e){ /* ignore */ }
  }

  try{
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link failed");
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ["uCssRes","uScale","uTime","uStrength","uChroma","uCount","uNight"].forEach(function(n){
      uni[n] = gl.getUniformLocation(prog, n);
    });
    uni.uPlates = gl.getUniformLocation(prog, "uPlates[0]");
    uni.uPlateR = gl.getUniformLocation(prog, "uPlateR[0]");
    uni.uTaps = gl.getUniformLocation(prog, "uTaps[0]");
  }catch(e){
    fallback("shader");
    return;
  }

  canvas.addEventListener("webglcontextlost", function(ev){
    ev.preventDefault();
    fallback("context-lost");
  });

  function resize(){
    cssW = window.innerWidth; cssH = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.35);
    scale = Math.min(dpr, Math.sqrt(pixelCap / Math.max(1, cssW*cssH)));
    scale = Math.max(scale, 0.35);
    canvas.width = Math.max(2, Math.round(cssW*scale));
    canvas.height = Math.max(2, Math.round(cssH*scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    dirty = true;
  }

  /* Measure visible glass plates (nav first, then DOM order).
     Called on scroll/resize/tab change via dirty flag — not per frame. */
  function measure(){
    var els = [];
    var nav = document.querySelector("nav.bottom");
    if(nav) els.push(nav);
    document.querySelectorAll(".bottom-nav,.dash-card").forEach(function(el){
      if(el !== nav) els.push(el);
    });
    plateCount = 0;
    for(var i=0;i<els.length && plateCount<MAX_PLATES;i++){
      var r = els[i].getBoundingClientRect();
      if(r.width < 8 || r.height < 8) continue;
      if(r.bottom < -60 || r.top > cssH+60 || r.right < -60 || r.left > cssW+60) continue;
      var rad = parseFloat(getComputedStyle(els[i]).borderTopLeftRadius) || 26;
      plates[plateCount*4+0] = r.left + r.width/2;
      plates[plateCount*4+1] = r.top + r.height/2;
      plates[plateCount*4+2] = r.width/2;
      plates[plateCount*4+3] = r.height/2;
      radii[plateCount] = Math.min(rad, r.width/2, r.height/2);
      plateCount++;
    }
    dirty = false;
  }

  function draw(now){
    if(dirty) measure();
    gl.uniform2f(uni.uCssRes, cssW, cssH);
    gl.uniform1f(uni.uScale, scale);
    gl.uniform1f(uni.uTime, reduced ? 7.0 : (now - startTime)/1000);
    night += (nightTarget-night)*0.08;
    gl.uniform1f(uni.uStrength, strength);
    gl.uniform1f(uni.uNight, night);
    gl.uniform4fv(uni.uTaps, taps);
    gl.uniform1f(uni.uChroma, tier === "full" ? 1 : 0);
    gl.uniform1f(uni.uCount, plateCount);
    gl.uniform4fv(uni.uPlates, plates);
    gl.uniform1fv(uni.uPlateR, radii);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  var slowFrames = 0, frameCount = 0, lastRaw = 0;
  function loop(now){
    if(!running) return;
    /* Never draw into a detached canvas: stop until kick() re-attaches. */
    if(!canvas.isConnected){ running = false; rafId = 0; return; }
    rafId = requestAnimationFrame(loop);
    if(document.hidden) return;
    /* FPS watchdog: downgrade tier if many slow frames */
    if(lastRaw){ var gap = now-lastRaw; frameCount++;
      if(gap > 50) slowFrames++;
      if(frameCount >= 22){ if(slowFrames >= 14) downgrade(); slowFrames=0; frameCount=0; } }
    lastRaw = now;
    if(now - lastFrame < frameGap) return;
    /* Light theme hides the canvas (liquid.css): skip the GPU work. */
    if(document.documentElement.getAttribute("data-theme") === "light") return;
    lastFrame = now;
    draw(now);
  }
  function downgrade(){
    if(tier === "full"){ tier="balanced"; api.tier=tier; pixelCap=255000; frameGap=34; resize(); }
    else if(tier === "balanced"){ tier="eco"; fallback("watchdog"); }
  }
  function start(){
    if(dead || reduced || running) return;
    running = true;
    lastRaw = 0;
    rafId = requestAnimationFrame(loop);
  }

  document.body.classList.add("gl");
  resize();
  measure();
  draw(performance.now());

  var redrawQueued = false;
  function redrawStatic(){
    if(redrawQueued || dead) return; redrawQueued = true;
    requestAnimationFrame(function(){ redrawQueued = false; dirty = true; draw(performance.now()); });
  }
  if(!reduced){
    start();
  } else {
    /* static/light: one frame, re-draw only when plates move */
    document.addEventListener("delta:plates-dirty", redrawStatic);
  }
  /* Called when a soft navigation re-runs this script. */
  api.kick = function(){
    if(dead) return;
    if(!canvas.isConnected) document.body.appendChild(canvas);
    document.body.classList.add("gl");
    dirty = true;
    if(reduced) redrawStatic(); else start();
  };

  function markDirty(){ dirty = true; }
  window.addEventListener("resize", function(){ resize(); }, {passive:true});
  window.addEventListener("scroll", markDirty, {passive:true});
  document.addEventListener("delta:plates-dirty", markDirty);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(markDirty);
  document.addEventListener("visibilitychange", function(){
    if(!document.hidden) dirty = true;
  });
})();
/* ============================================================
   Glass select (v48 rewrite, audit F4/F5/H3).
   A select-only combobox that replaces the native white dropdown
   sheet but keeps the real <select> as the source of truth:
   - the label always mirrors the selected option's CURRENT text:
     it re-reads on change, on option text mutations (i18n), on the
     app's "dft:strings" event (language change) and when page code
     sets .value / .selectedIndex directly (tools.js "load route");
   - ARIA: role=combobox + aria-haspopup=listbox + aria-expanded +
     aria-controls + aria-activedescendant, labelled by the page's
     own <label for>; the list is role=listbox with role=option /
     aria-selected items;
   - keyboard: Enter/Space/ArrowDown/ArrowUp open; arrows, Home,
     End move; Enter/Space pick; Esc closes and returns focus; Tab
     closes;
   - the native select leaves the tab order (tabindex=-1) and the
     accessibility tree (aria-hidden);
   - the open list is opaque, lives at body level (position:fixed,
     above the bottom nav), flips upward when there is no room and
     is capped to the visible viewport;
   - only one list is open at a time; an outside tap closes it and
     is swallowed, so it never activates whatever lies underneath;
   - selects added later (squad slots, weapon compare, assistant
     provider) are enhanced by one body-level MutationObserver.
   Runs once per document; a soft-nav re-run just rescans.
   ============================================================ */
(function(){
  "use strict";
  if (window.__deltaGlassSelect) { window.__deltaGlassSelect.scan(); return; }

  var proto = HTMLSelectElement.prototype;
  var valueDesc = Object.getOwnPropertyDescriptor(proto, "value");
  var indexDesc = Object.getOwnPropertyDescriptor(proto, "selectedIndex");
  var uid = 0;
  var open = null;          /* the currently open instance */
  var instances = [];

  function nextId(prefix){ uid += 1; return prefix + "-" + uid; }

  function enhance(sel){
    if (sel.dataset.glass || sel.multiple || sel.size > 1 ||
        sel.hasAttribute("data-native")) return;
    sel.dataset.glass = "1";
    var wrap = document.createElement("div");
    wrap.className = "glass-select";
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);

    if (!sel.id) sel.id = nextId("gsel");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "glass-select-btn";
    btn.id = sel.id + "-btn";
    btn.setAttribute("role", "combobox");
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    var text = document.createElement("span");
    text.className = "glass-select-text";
    btn.appendChild(text);

    var list = document.createElement("div");
    list.className = "glass-select-list";
    list.id = sel.id + "-list";
    list.setAttribute("role", "listbox");
    list.hidden = true;
    btn.setAttribute("aria-controls", list.id);

    /* Name: the page's own <label for=...>, else the select's
       aria-label. The hidden select leaves the tab order and the
       accessibility tree. */
    var lab = sel.id ? document.querySelector('label[for="' + sel.id + '"]') : null;
    if (lab) {
      if (!lab.id) lab.id = sel.id + "-label";
      btn.setAttribute("aria-labelledby", lab.id + " " + btn.id);
      lab.addEventListener("click", function(e){ e.preventDefault(); btn.focus(); });
    } else if (sel.getAttribute("aria-label")) {
      btn.setAttribute("aria-label", sel.getAttribute("aria-label"));
    }
    sel.setAttribute("tabindex", "-1");
    sel.setAttribute("aria-hidden", "true");

    var inst = { sel: sel, wrap: wrap, btn: btn, list: list, text: text, active: -1 };

    function label(){
      var o = sel.options[indexDesc.get.call(sel)];
      text.textContent = o ? o.textContent : "";
      btn.disabled = !!sel.disabled;
    }
    inst.label = label;

    function build(){
      list.replaceChildren();
      var cur = indexDesc.get.call(sel);
      Array.prototype.forEach.call(sel.options, function(o, i){
        var item = document.createElement("div");
        item.className = "glass-select-item" + (i === cur ? " sel" : "");
        item.id = list.id + "-o" + i;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", i === cur ? "true" : "false");
        if (o.disabled) item.setAttribute("aria-disabled", "true");
        item.textContent = o.textContent;
        item.addEventListener("click", function(e){
          e.stopPropagation();
          if (o.disabled) return;
          pick(i);
          close(true);
        });
        list.appendChild(item);
      });
    }
    inst.build = build;

    function setActive(i){
      var items = list.children;
      if (!items.length) return;
      i = Math.max(0, Math.min(items.length - 1, i));
      if (inst.active >= 0 && items[inst.active]) items[inst.active].classList.remove("active");
      inst.active = i;
      items[i].classList.add("active");
      btn.setAttribute("aria-activedescendant", items[i].id);
      if (items[i].scrollIntoView) items[i].scrollIntoView({ block: "nearest" });
    }

    function pick(i){
      if (i < 0 || i >= sel.options.length || sel.options[i].disabled) return;
      if (indexDesc.get.call(sel) !== i) {
        indexDesc.set.call(sel, i);
        sel.dispatchEvent(new Event("input", { bubbles: true }));
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      label();
    }

    function place(){
      var r = btn.getBoundingClientRect();
      var vh = window.innerHeight;
      var nav = document.querySelector(".bottom-nav");
      var navTop = vh;
      if (nav) {
        var nr = nav.getBoundingClientRect();
        if (nr.height && getComputedStyle(nav).display !== "none") navTop = Math.min(vh, nr.top);
      }
      var header = document.querySelector(".site-header");
      var headBottom = 0;
      if (header) {
        var hr = header.getBoundingClientRect();
        if (hr.bottom > 0 && getComputedStyle(header).position !== "static") headBottom = Math.max(0, hr.bottom);
      }
      var gap = 8;
      var below = navTop - r.bottom - gap * 2;
      var above = r.top - headBottom - gap * 2;
      var want = Math.min(320, list.scrollHeight || 320);
      var up = below < Math.min(want, 200) && above > below;
      var room = Math.max(120, up ? above : below);
      list.style.maxHeight = Math.min(320, room) + "px";
      list.style.left = Math.round(r.left) + "px";
      list.style.width = Math.round(r.width) + "px";
      if (up) {
        list.style.top = "";
        list.style.bottom = Math.round(vh - r.top + gap) + "px";
      } else {
        list.style.bottom = "";
        list.style.top = Math.round(r.bottom + gap) + "px";
      }
      list.classList.toggle("up", up);
    }
    inst.place = place;

    function openList(){
      if (sel.disabled) return;
      if (open && open !== inst) open.close(false);
      build();
      list.dir = getComputedStyle(wrap).direction;
      document.body.appendChild(list);
      list.hidden = false;
      place();
      btn.setAttribute("aria-expanded", "true");
      wrap.classList.add("open");
      open = inst;
      setActive(Math.max(0, indexDesc.get.call(sel)));
    }
    function close(focusBtn){
      if (list.hidden) return;
      list.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      btn.removeAttribute("aria-activedescendant");
      wrap.classList.remove("open");
      if (list.parentNode) list.parentNode.removeChild(list);
      if (open === inst) open = null;
      inst.active = -1;
      if (focusBtn) btn.focus();
    }
    inst.close = close;

    btn.addEventListener("click", function(){
      if (list.hidden) openList(); else close(false);
    });
    btn.addEventListener("keydown", function(e){
      var k = e.key;
      var isOpen = !list.hidden;
      if (!isOpen) {
        if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " " || k === "Spacebar") {
          e.preventDefault(); openList();
        }
        return;
      }
      var n = list.children.length;
      if (k === "Escape" || k === "Esc") { e.preventDefault(); close(true); }
      else if (k === "Tab") { close(false); }
      else if (k === "ArrowDown") { e.preventDefault(); setActive(inst.active + 1); }
      else if (k === "ArrowUp") { e.preventDefault(); setActive(inst.active - 1); }
      else if (k === "Home") { e.preventDefault(); setActive(0); }
      else if (k === "End") { e.preventDefault(); setActive(n - 1); }
      else if (k === "PageDown") { e.preventDefault(); setActive(inst.active + 5); }
      else if (k === "PageUp") { e.preventDefault(); setActive(inst.active - 5); }
      else if (k === "Enter" || k === " " || k === "Spacebar") {
        e.preventDefault(); pick(inst.active); close(true);
      }
    });
    sel.addEventListener("change", label);

    /* Page code that sets .value/.selectedIndex without firing
       "change" (tools.js load-route, squad.js) must still update
       the visible label. Instance-level accessors wrap the native
       ones; behaviour of the real select is unchanged. */
    try {
      Object.defineProperty(sel, "value", {
        configurable: true,
        get: function(){ return valueDesc.get.call(sel); },
        set: function(v){ valueDesc.set.call(sel, v); label(); }
      });
      Object.defineProperty(sel, "selectedIndex", {
        configurable: true,
        get: function(){ return indexDesc.get.call(sel); },
        set: function(v){ indexDesc.set.call(sel, v); label(); }
      });
    } catch (e) { /* very old engine: change/mutation paths still work */ }

    /* Option list or option TEXT changed (i18n writes option
       textContent): re-label, and rebuild the open list. */
    new MutationObserver(function(){
      label();
      if (!list.hidden) { build(); setActive(Math.max(0, indexDesc.get.call(sel))); }
    }).observe(sel, { childList: true, subtree: true, characterData: true,
                      attributes: true, attributeFilter: ["disabled", "selected"] });

    wrap.appendChild(btn);
    label();
    instances.push(inst);
  }

  function prune(){
    instances = instances.filter(function(inst){
      if (inst.sel.isConnected) return true;
      inst.close(false);
      return false;
    });
  }
  function scan(root){
    prune();
    (root || document).querySelectorAll("select").forEach(enhance);
  }
  function relabelAll(){
    instances.forEach(function(inst){ inst.label(); if (!inst.list.hidden) inst.build(); });
  }

  /* One set of document listeners for every select. */
  document.addEventListener("click", function(e){
    if (!open) return;
    var inst = open;
    if (inst.wrap.contains(e.target) || inst.list.contains(e.target)) return;
    /* Outside tap: close and swallow, so it never activates the
       control under the finger (the old "tap trap"). */
    e.preventDefault();
    e.stopPropagation();
    inst.close(false);
  }, true);
  window.addEventListener("resize", function(){ if (open) open.place(); }, { passive: true });
  window.addEventListener("scroll", function(){ if (open) open.place(); }, { passive: true, capture: true });
  document.addEventListener("dft:strings", relabelAll);

  window.__deltaGlassSelect = { scan: scan, relabel: relabelAll };

  function boot(){
    scan();
    new MutationObserver(function(muts){
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType !== 1) continue;
          if (n.tagName === "SELECT") enhance(n);
          else if (n.querySelector && n.querySelector("select")) scan(n);
        }
        if (muts[i].removedNodes.length) prune();
      }
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  if (window.DFT && window.DFT.ready && window.DFT.ready.then) window.DFT.ready.then(relabelAll);
})();
