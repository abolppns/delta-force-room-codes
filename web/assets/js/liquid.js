/* ============================================================
   Liquid-glass edge refraction (WebGL fragment shader).
   The shader paints the whole background and knows the rects of
   the glass plates; near each rounded-rect bevel it bends the
   sample point (SDF + Snell-ish), centers stay clear.
   Fallback: CSS glass over animated glow blobs (eco / no WebGL).
   ============================================================ */
(function(){
  "use strict";
  var statusEl = document.getElementById("glStatus");
  function setStatus(t){ if(statusEl) statusEl.textContent = t; }

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var cores = navigator.hardwareConcurrency || 4;
  var mem = navigator.deviceMemory || 4;
  var qTier = new URLSearchParams(location.search).get("quality");
  var tier = (qTier==="full"||qTier==="balanced"||qTier==="eco") ? qTier : (cores <= 2 || mem <= 2) ? "eco"
           : (cores <= 4 || mem <= 4) ? "balanced" : "full";
  if(reduced && tier === "full") tier = "balanced"; /* static frame below */

  var canvas=document.createElement("canvas");canvas.id="gl";canvas.setAttribute("aria-hidden","true");document.body.prepend(canvas);
  var gl = null;
  if(tier !== "eco"){
    try{
      gl = canvas.getContext("webgl", {alpha:false, antialias:false, depth:false, stencil:false, powerPreference:"low-power"})
        || canvas.getContext("experimental-webgl");
    }catch(e){ gl = null; }
  }
  if(!gl){
    setStatus("حالت سبک CSS");
    var el0=document.getElementById("tierStatus"); if(el0) el0.textContent="سبک";
    window.__deltaLiquid={setStrength:function(){},setNight:function(){},addTap:function(){},setTier:function(){ location.reload(); }};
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
  window.__deltaLiquid = {taps:taps, setStrength:function(v){strength=v;}, setNight:function(v){nightTarget=v;}, addTap:function(x,y,st){ taps[tapIdx*4]=x; taps[tapIdx*4+1]=y; taps[tapIdx*4+2]=(performance.now()-startTime)/1000; taps[tapIdx*4+3]=st||1; tapIdx=(tapIdx+1)%3; }};
  var pixelCap = tier === "full" ? 615000 : 255000;
  var startTime = performance.now();

  function fallback(reason){
    running = false;
    if(rafId) cancelAnimationFrame(rafId);
    document.body.classList.remove("gl");
    setStatus("حالت سبک CSS");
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
    rafId = requestAnimationFrame(loop);
    if(document.hidden) return;
    /* FPS watchdog: downgrade tier if many slow frames */
    if(lastRaw){ var gap = now-lastRaw; frameCount++;
      if(gap > 50) slowFrames++;
      if(frameCount >= 22){ if(slowFrames >= 14) downgrade(); slowFrames=0; frameCount=0; } }
    lastRaw = now;
    if(now - lastFrame < frameGap) return;
    var dt = Math.min(0.05, (now-lastFrame)/1000 || 0.016);
    lastFrame = now;
    draw(now);
  }
  function downgrade(){
    if(tier === "full"){ tier="balanced"; pixelCap=255000; frameGap=34; resize(); setTierStatus(); }
    else if(tier === "balanced"){ tier="eco"; fallback("watchdog"); setTierStatus(); }
  }
  function setTierStatus(){
    var el = document.getElementById("tierStatus");
    if(el) el.textContent = tier==="full"?"کامل":tier==="balanced"?"متعادل":"سبک";
    setStatus(tier==="eco" ? "حالت سبک CSS" : "WebGL فعال");
  }
  window.__deltaLiquid.setTier = function(t){
    if(t==="eco"){ tier="eco"; fallback("user"); }
    else { tier=t; pixelCap = t==="full"?615000:255000; frameGap = t==="full"?16:34;
      document.body.classList.add("gl"); resize(); dirty=true;
      if(!running && !reduced){ running=true; rafId=requestAnimationFrame(loop); } }
    setTierStatus();
  };
  setTierStatus();

  document.body.classList.add("gl");
  resize();
  measure();
  draw(performance.now());
  setStatus(reduced ? "WebGL ثابت" : "WebGL فعال");

  if(!reduced){
    running = true;
    rafId = requestAnimationFrame(loop);
  } else {
    /* static/light: one frame, re-draw only when plates move */
    var redrawQueued = false;
    document.addEventListener("delta:plates-dirty", function(){
      if(redrawQueued) return; redrawQueued = true;
      requestAnimationFrame(function(){ redrawQueued = false; dirty = true; draw(performance.now()); });
    });
  }

  function markDirty(){ dirty = true; }
  window.addEventListener("resize", function(){ resize(); }, {passive:true});
  window.addEventListener("scroll", markDirty, {passive:true});
  document.addEventListener("delta:plates-dirty", markDirty);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(markDirty);
  document.addEventListener("visibilitychange", function(){
    if(!document.hidden) dirty = true;
  });
})();
/* Custom glass select: replaces native white dropdown sheet. */
(function(){
  function enhance(sel){
    if(sel.dataset.glass) return; sel.dataset.glass="1";
    var wrap=document.createElement("div");wrap.className="glass-select";
    sel.parentNode.insertBefore(wrap,sel);wrap.appendChild(sel);
    var btn=document.createElement("button");btn.type="button";btn.className="glass-select-btn";
    var list=document.createElement("div");list.className="glass-select-list";list.hidden=true;
    function label(){var o=sel.options[sel.selectedIndex];btn.textContent=o?o.textContent:"";btn.textContent+="  ▾";}
    function build(){list.innerHTML="";Array.prototype.forEach.call(sel.options,function(o){
      var item=document.createElement("button");item.type="button";item.className="glass-select-item"+(o.selected?" sel":"");
      item.textContent=o.textContent;
      item.addEventListener("click",function(){sel.value=o.value;sel.dispatchEvent(new Event("change",{bubbles:true}));label();list.hidden=true;build();});
      list.appendChild(item);});}
    btn.addEventListener("click",function(e){e.stopPropagation();build();list.hidden=!list.hidden;});
    document.addEventListener("click",function(){list.hidden=true;});
    sel.addEventListener("change",label);
    wrap.appendChild(btn);wrap.appendChild(list);label();
    new MutationObserver(function(){label();build();}).observe(sel,{childList:true});
  }
  function run(){document.querySelectorAll("select").forEach(enhance);}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",run);else run();
  setTimeout(run,800);setTimeout(run,2000);
})();
