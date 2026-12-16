/* © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved */
(function(){
var css=document.createElement("style");
css.textContent=".sbn{display:flex;align-items:center;justify-content:space-between;gap:6px 12px;flex-wrap:wrap;max-width:46rem;margin:0 auto 14px;padding:11px 14px;border-radius:16px;background:hsl(var(--h) 62% 46%);color:#fff;box-shadow:0 10px 20px -12px hsl(var(--h) 70% 30%)}.sbn b{font-size:16px;line-height:1.5}.sbn span{font-size:13px;opacity:.93}"+
"#plan{max-height:84vh;overflow-y:auto}.pl-sum{color:var(--muted);font-size:14px;line-height:1.7;margin:0 0 12px}.pl-today{background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;border-radius:18px;padding:12px 14px;margin-bottom:12px;line-height:1.8}.pl-today b{font-size:17px}"+
".pl-r{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:16px;background:var(--card);border:1px solid var(--line);margin-bottom:8px;cursor:pointer}.pl-r .dt{width:14px;height:14px;border-radius:50%;flex:none}.pl-r .tx{flex:1;min-width:0}.pl-r .tx b{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pl-r .tx small{color:var(--muted);font-size:12.5px}"+
".pl-r.now{border-color:#7c3aed;box-shadow:0 0 0 2px rgba(124,58,237,.35)}.pl-r .bd{font-size:11px;background:#4f46e5;color:#fff;border-radius:999px;padding:2px 10px;flex:none}.pl-r.plain .dt{background:var(--line)}";
document.head.appendChild(css);

/* shared helper: a bottom sheet that cooperates with the back button, backdrop and scroll lock */
window.__sheet=function(S){
  var oCA=window.closeAllPanels,oCS=window.closeSplit,oSO=window.sheetOpen,oSV=window.showView;
  function bd(){return document.getElementById("bd")}
  function close(){S.classList.remove("on");var b=bd();if(b)b.classList.remove("on")}
  function open(){
    ["sp","tp"].forEach(function(i){var e=document.getElementById(i);if(e)e.classList.remove("on")});
    S.classList.add("on");
    setTimeout(function(){var b=bd();if(b&&S.classList.contains("on"))b.classList.add("on")},0);
  }
  window.closeAllPanels=function(){if(S.classList.contains("on")){close();return}if(oCA)oCA()};
  window.closeSplit=function(){if(S.classList.contains("on")){close();return true}return oCS?oCS():false};
  window.sheetOpen=function(){return S.classList.contains("on")||(oSO?oSO():false)};
  window.showView=function(n){if(n!=="reader")close();return oSV.apply(this,arguments)};
  document.addEventListener("touchmove",function(e){
    if(!S.classList.contains("on"))return;
    if(e.touches.length===1&&e.target.closest&&e.target.closest(".sheet")===S&&S.scrollHeight>S.clientHeight+1)return;
    if(e.cancelable)e.preventDefault();
  },{passive:false});
  return{open:open,close:close,isOpen:function(){return S.classList.contains("on")}};
};

/* ---------- reading schedule ---------- */
var S=document.createElement("div");S.id="plan";S.className="sheet";
S.innerHTML='<div class="grip"></div><div class="sh-head"><h3>جدول القراءة</h3><button class="ib" id="plx" aria-label="إغلاق"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div id="plt"></div><div class="pl-sum" id="pls"></div><div id="pll"></div><div class="foot"><button id="plreset">ابدأ الخطة من اليوم</button></div>';
document.body.appendChild(S);
var SH=window.__sheet(S);

function rangeText(pg){
  return (pg.approx?"≈ ":"")+pg.count+" صفحة"+(pg.to>pg.from?" · من "+pg.from+" إلى "+pg.to:" · صفحة "+pg.from);
}
function build(){
  var B=window.BOOK;if(!B)return;
  var L=document.getElementById("pll"),sm=document.getElementById("pls"),td=document.getElementById("plt");
  L.innerHTML="";td.innerHTML="";
  var days=B.split.mode==="days",tot=B.colored,secs=document.querySelectorAll("#book>section");
  var totalPages=B.type==="pdf"?B.n:Math.max(1,Math.round(B.totalWt));
  var today=-1;
  if(days&&B.split.start&&tot){today=Math.max(0,Math.min(tot-1,Math.floor((Date.now()-B.split.start)/864e5)))}
  document.getElementById("plreset").style.display=days?"":"none";
  sm.textContent=tot+" قسماً ملوّناً · الكتاب "+(B.type==="text"?"≈ ":"")+totalPages+" صفحة"+(tot?" · بمتوسط "+(Math.round(totalPages/tot*10)/10)+" صفحة للقسم":"");
  var ci=0,todayIdx=-1,curCol=-1,k=0,colIdxOfSection=[];
  secs.forEach(function(s,i){if(s.getBoundingClientRect().top<=160)k=i});
  B.bounds.forEach(function(b,i){
    var pg=window.__pagesOf(i),r=document.createElement("div"),dt=document.createElement("span"),tx=document.createElement("div"),t1=document.createElement("b"),t2=document.createElement("small");
    r.className="pl-r"+(b.colored?"":" plain");dt.className="dt";tx.className="tx";
    if(b.colored){
      dt.style.background="hsl("+hueOf(ci)+" 70% 52%)";
      t1.textContent=b.title+(days?" من "+tot:"");
      t2.textContent=rangeText(pg);
      if(ci===today){r.className+=" now";var bd=document.createElement("span");bd.className="bd";bd.textContent="اليوم";r.appendChild(dt);r.appendChild(tx);r.appendChild(bd);todayIdx=i}
      if(i<=k)curCol=ci;
      ci++;
    }else{
      t1.textContent="غير ملوّن";t2.textContent="مقدمة أو فهرس أو خاتمة · "+rangeText(pg);
    }
    tx.appendChild(t1);tx.appendChild(t2);
    if(!r.firstChild){r.appendChild(dt);r.appendChild(tx)}
    r.onclick=function(){
      var s=secs[i];if(!s)return;
      SH.close();
      window.scrollTo(0,Math.max(0,s.getBoundingClientRect().top+scrollY-120));
    };
    L.appendChild(r);
  });
  if(days&&today>=0){
    var colSecs=B.bounds.map(function(b,i){return b.colored?i:-1}).filter(function(i){return i>=0});
    var pgT=window.__pagesOf(colSecs[today]),box=document.createElement("div"),st="";
    box.className="pl-today";
    if(curCol>today)st="أنت متقدّم بـ "+(curCol-today)+" يوماً 👏";
    else if(curCol===today)st="أنت على الموعد ✅";
    else st="متأخر بـ "+(today-curCol)+" يوماً، تستطيع اللحاق بقراءة أكثر اليوم";
    box.innerHTML='<b></b><br><span></span><br><span></span>';
    box.querySelector("b").textContent="اليوم "+(today+1)+" من "+tot;
    box.querySelectorAll("span")[0].textContent="هدف اليوم: "+rangeText(pgT);
    box.querySelectorAll("span")[1].textContent=st;
    td.appendChild(box);
  }
}
document.getElementById("plx").onclick=SH.close;
document.getElementById("plreset").onclick=function(){
  var B=window.BOOK;if(!B)return;
  B.split.start=Date.now();B.ver=(B.ver||0)+1;if(window.saveNow)window.saveNow();build();
  if(window.toast)toast("بدأت الخطة من اليوم");
};
var open=document.getElementById("spn");
if(open)open.onclick=function(){build();SH.open()};
window.__planBuild=build;
})();
