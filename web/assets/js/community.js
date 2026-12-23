(function(){"use strict";
var $=function(id){return document.getElementById(id)};
function load(k,d){try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}}
function save(k,v){localStorage.setItem(k,JSON.stringify(v))}
function renderFav(){var f=load("dw-favs",[]),box=$("fav-list");box.textContent="";
f.forEach(function(x,i){var p=document.createElement("p"),a=document.createElement("a"),b=document.createElement("button");
a.href=x.url;a.textContent=x.name;b.textContent="حذف";b.type="button";
b.onclick=function(){f.splice(i,1);save("dw-favs",f);renderFav()};
p.append(a,document.createTextNode(" "),b);box.append(p)});
if(!f.length)box.textContent="هنوز موردی نیست."}
$("fav-add").onclick=function(){var n=$("fav-name").value.trim(),u=$("fav-url").value.trim()||"#";
if(!n)return;var f=load("dw-favs",[]);f.push({name:n,url:u});save("dw-favs",f);renderFav()};
$("fav-export").onclick=function(){var a=document.createElement("a");
a.href=URL.createObjectURL(new Blob([JSON.stringify(load("dw-favs",[]))],{type:"application/json"}));
a.download="delta-watch-favorites.json";a.click()};
$("fav-import").onchange=function(e){var file=e.target.files[0];if(!file)return;
file.text().then(function(t){save("dw-favs",JSON.parse(t));renderFav()})};
var challenges=["امروز کد یک نقشه را کپی کن","یک خبر تازه بخوان","یک اسلحه را در جستجو پیدا کن","یک مأموریت را بررسی کن","نقشه چرخش امروز را ببین"];
var today=new Date().toISOString().slice(0,10);
var idx=0;for(var i=0;i<today.length;i++)idx+=today.charCodeAt(i);
$("challenge").textContent=challenges[idx%challenges.length];
function renderPoints(){var p=load("dw-points",0),done=load("dw-challenge-done","");
$("points").textContent="امتیاز تو: "+p;
$("badges").textContent="نشان‌ها: "+(p>=50?"🏆 حرفه‌ای":p>=20?"🥈 فعال":p>=10?"🥉 شروع خوب":"هنوز نشانی نداری");
$("leaderboard").textContent="امتیاز محلی تو: "+p;
$("challenge-done").disabled=(done===today);
if(done===today)$("challenge-done").textContent="چالش امروز انجام شده"}
$("challenge-done").onclick=function(){if(load("dw-challenge-done","")===today)return;
save("dw-points",load("dw-points",0)+10);save("dw-challenge-done",today);renderPoints()};
$("team-make").onclick=function(){$("team-text").value="دنبال تیم دلتا فورس هستم. نام بازی: "+$("team-name").value+" | حالت یا نقشه: "+$("team-mode").value};
$("team-copy").onclick=function(){navigator.clipboard&&navigator.clipboard.writeText($("team-text").value)};
$("report-text").oninput=function(){$("report-link").href="https://github.com/abolppns/delta-force-room-codes/issues/new?title="+encodeURIComponent("گزارش خطا")+"&body="+encodeURIComponent($("report-text").value)};
renderFav();renderPoints();
})();
