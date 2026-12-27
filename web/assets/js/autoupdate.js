/* Auto-update: poll codes/news, refresh UI without manual reload. */
(function(){
  "use strict";
  var lastCodes=null,lastNews=null,reloaded=false;
  /* Same data base as the shared core: deployed at the site root
     it is data/, in local development under web/ it is ../data/.
     Hard-coding data/ 404ed every poll in local development. */
  var BASE=(window.DFT&&DFT.DATA_BASE)||"data/";
  /* News poll target is telegram-news.json: data/news.json never
     existed, so the news half of auto-update 404ed on every poll. */
  function stamp(d){return d&&(d.generated_at||d.updated_at||d.fetched_at||JSON.stringify(d).length);}
  function toast(msg){
    var el=document.createElement("div");el.textContent=msg;
    el.style.cssText="position:fixed;inset-inline:16px;bottom:96px;z-index:9999;padding:14px 18px;border-radius:18px;background:rgba(0,20,16,.92);color:#eafff6;border:1px solid rgba(94,234,212,.5);font-weight:700;text-align:center;backdrop-filter:blur(16px)";
    document.body.appendChild(el);setTimeout(function(){el.remove();},5000);
  }
  function check(url,last,set,label){
    fetch(url+"?t="+Date.now(),{cache:"no-store"}).then(function(r){return r.ok?r.json():null;}).then(function(d){
      if(!d)return;var s=stamp(d);
      if(last&&s!==last&&!reloaded){
        var ae=document.activeElement;
        if(ae&&(ae.tagName==="INPUT"||ae.tagName==="TEXTAREA")){toast(label);return;}
        reloaded=true;toast(label);setTimeout(function(){location.reload();},1200);
      }
      set(s);
    }).catch(function(){});
  }
  function poll(){
    if(document.hidden)return;
    check(BASE+"room-codes.json",lastCodes,function(s){lastCodes=s;},"کدهای تازه رسیدند، صفحه به‌روز می‌شود…");
    check(BASE+"telegram-news.json",lastNews,function(s){lastNews=s;},"خبر تازه رسید، صفحه به‌روز می‌شود…");
  }
  setTimeout(poll,15000);setInterval(poll,60000);
  document.addEventListener("visibilitychange",function(){if(!document.hidden)poll();});
  if("serviceWorker" in navigator){
    navigator.serviceWorker.getRegistration().then(function(reg){
      if(!reg)return;setInterval(function(){reg.update().catch(function(){});},3600000);
    }).catch(function(){});
    var refreshing=false;
    var hadController=!!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange",function(){
      if(!hadController||refreshing)return;refreshing=true;location.reload();
    });
  }
})();
