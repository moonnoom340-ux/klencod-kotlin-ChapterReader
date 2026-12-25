/* © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved */
(function(){
var API="https://archive.org/";
var CATS=["إسلاميات","تفسير","حديث","فقه","تاريخ","سيرة","أدب","شعر","فلسفة","علوم","روايات","تنمية"];
var LANGS=[["ara","عربي"],["eng","English"],["","الكل"]];
var Q={q:"",lang:"ara",cat:"",page:1,end:false,busy:false,token:0},SEEN={};

var css=document.createElement("style");
css.textContent=".act.big2{grid-column:1/-1;flex-direction:row;align-items:center;gap:14px;background:linear-gradient(135deg,hsl(175 70% 38%),hsl(205 80% 46%));color:#fff;border:0}.act.big2 .tile{background:rgba(255,255,255,.22);color:#fff}.act.big2 .tx{flex:1;display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:start}.act.big2 small{color:#fff;opacity:.85}"+
".o-s{display:flex;gap:8px;margin:0 0 12px}.o-s input{flex:1;min-width:0;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);font:inherit}.o-s .ib{background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff}"+
".o-ch{display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none}.o-ch::-webkit-scrollbar{display:none}.o-ch button{flex:none;padding:7px 14px;border-radius:999px;font-size:14px}.o-ch button.on{background:var(--ink);color:var(--paper)}"+
".o-r{display:flex;gap:12px;padding:10px;border-radius:18px;background:var(--card);border:1px solid var(--line);margin-bottom:10px;cursor:pointer;align-items:center}.o-r img{width:58px;height:78px;object-fit:cover;border-radius:8px;background:var(--tint);flex:none}.o-r .tx{flex:1;min-width:0}.o-r .tx b{display:block;font-size:15px;line-height:1.55;max-height:3.2em;overflow:hidden}.o-r .tx small{display:block;color:var(--muted);font-size:12.5px;margin-top:3px;line-height:1.5}"+
".o-m{width:100%;margin:6px 0 14px;padding:12px}.o-u{margin-top:6px}.o-u .o-s{margin:8px 0 0}.o-note{color:var(--muted);font-size:13px;line-height:1.8;margin:14px 4px}"+
"#odet{max-height:86vh;overflow-y:auto}.od-h{display:flex;gap:12px;align-items:flex-start;margin-bottom:12px}.od-h img{width:72px;height:98px;object-fit:cover;border-radius:10px;background:var(--tint);flex:none}.od-h b{font-size:17px;line-height:1.55}.od-h small{display:block;color:var(--muted);margin-top:4px}.od-d{color:var(--muted);font-size:13.5px;line-height:1.8;margin:0 0 12px;max-height:5.4em;overflow:hidden}"+
".od-f{display:flex;align-items:center;gap:10px;padding:12px;border-radius:16px;background:var(--tint);margin-bottom:8px}.od-f .tx{flex:1;min-width:0}.od-f .tx b{display:block;font-size:15px}.od-f .tx small{color:var(--muted);font-size:12.5px}.od-f .big{color:#d97706}.od-f button{padding:9px 14px;font-size:14px}.od-f button.p{background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff}";
document.head.appendChild(css);

/* ---------- home tile ---------- */
var grid=document.querySelector("#start .grid"),lib=document.getElementById("goLib");
var tile=document.createElement("button");tile.className="act big2";tile.id="goOn";
tile.innerHTML='<span class="tile"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg></span><span class="tx"><b>المكتبة الإلكترونية</b><small>ابحث وحمّل كتباً مجانية</small></span>';
if(grid&&lib)grid.insertBefore(tile,lib);

/* ---------- view ---------- */
var V=document.getElementById("onview");
V.innerHTML='<div class="top"><button class="ib" id="back4" aria-label="رجوع"><span class="i" data-ic="back"></span></button><h2>المكتبة الإلكترونية</h2></div>'+
'<div class="o-s"><input id="oq" type="search" placeholder="ابحث عن كتاب أو مؤلف…"><button class="ib" id="ogo" aria-label="بحث"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg></button></div>'+
'<div class="o-ch" id="olang"></div><div class="o-ch" id="ocat"></div>'+
'<div id="ost" class="muted"></div><div id="olist"></div><button class="o-m" id="omore" style="display:none">عرض المزيد</button>'+
'<div class="card o-u"><b>إضافة من رابط مباشر</b><div class="o-note" style="margin:4px 0 0">رابط ملف PDF أو EPUB أو Word أو TXT</div><div class="o-s"><input id="ourl" type="url" dir="ltr" placeholder="https://…"><button class="ib" id="ourlgo" aria-label="تحميل"><svg viewBox="0 0 24 24"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg></button></div></div>'+
'<p class="o-note">المصدر: Internet Archive (archive.org). تتوفر الكتب المفتوحة والمتاحة للتحميل فقط. تأكد من حق استخدام أي كتاب في بلدك.</p>';
var backIc=document.querySelector("#start .brand .logo");
var E=function(i){return document.getElementById(i)};
var bk=V.querySelector('[data-ic="back"]');if(window.icon&&bk)bk.innerHTML=window.icon("back");

if(window.AndroidBridge&&window.AndroidBridge.openSite){
  var nb=document.createElement("div");nb.className="card o-u";nb.style.marginBottom="12px";
  var nt=document.createElement("b");nt.textContent="تصفّح مكتبة نور داخل التطبيق";
  var nd=document.createElement("div");nd.className="o-note";nd.style.margin="6px 0 10px";
  nd.textContent="يفتح موقع مكتبة نور هنا. سجّل الدخول بحسابك المجاني في الموقع نفسه، وعندما تحمّل أي كتاب يُضاف تلقائياً إلى «كتبي». الأفضل اختيار الكتب المعلَّمة «ملكية عامة» أو «الناشر هو المؤلف»، والموقع يطلب عدم استعمال كتبه للربح أو التجارة.";
  var nbtn=document.createElement("button");nbtn.className="o-m";nbtn.style.margin="0";nbtn.textContent="فتح مكتبة نور";
  nbtn.onclick=function(){window.AndroidBridge.openSite("https://www.noor-book.com/")};
  nb.appendChild(nt);nb.appendChild(nd);nb.appendChild(nbtn);
  V.insertBefore(nb,V.querySelector(".o-s"));
}
function chips(box,items,cur,on){
  box.innerHTML="";
  items.forEach(function(it){
    var v=Array.isArray(it)?it[0]:it,t=Array.isArray(it)?it[1]:it,b=document.createElement("button");
    b.textContent=t;if(cur()===v)b.className="on";
    b.onclick=function(){on(cur()===v&&box.id==="ocat"?"":v);chips(box,items,cur,on);run(true)};
    box.appendChild(b);
  });
}
function one(x){return Array.isArray(x)?x[0]:x}
function qstr(){
  var p=["mediatype:texts","NOT access-restricted-item:true"];
  if(Q.lang==="ara")p.push("language:(ara OR Arabic OR ar)");
  else if(Q.lang==="eng")p.push("language:(eng OR English OR en)");
  var t=(Q.q+" "+Q.cat).replace(/["():\[\]{}\\\/!^~*?]/g," ").replace(/\s+/g," ").trim();
  if(t){var w=t.split(" ").join(" AND ");p.push("(title:("+w+") OR creator:("+w+") OR subject:("+w+"))")}
  return p.join(" AND ");
}
function searchUrl(){
  return API+"advancedsearch.php?q="+encodeURIComponent(qstr())+"&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=year&fl%5B%5D=downloads&sort%5B%5D=downloads+desc&rows=20&page="+Q.page+"&output=json";
}
function mkEl(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function status(t){E("ost").textContent=t||""}
function render(docs){
  var L=E("olist");
  docs.forEach(function(d){
    if(!d.identifier||SEEN[d.identifier])return;SEEN[d.identifier]=1;
    var it={identifier:d.identifier,title:one(d.title)||d.identifier,creator:one(d.creator)||"",year:one(d.year)||"",downloads:d.downloads||0};
    var r=mkEl("div","o-r"),img=document.createElement("img"),tx=mkEl("div","tx");
    img.loading="lazy";img.alt="";img.src=API+"services/img/"+encodeURIComponent(it.identifier);
    tx.appendChild(mkEl("b","",it.title));
    tx.appendChild(mkEl("small","",(it.creator||"مؤلف غير معروف")));
    tx.appendChild(mkEl("small","",[it.year,it.downloads?(it.downloads+" تحميل"):""].filter(Boolean).join(" · ")));
    r.appendChild(img);r.appendChild(tx);r.onclick=function(){openDetail(it)};
    L.appendChild(r);
  });
}
function run(reset){
  if(reset){Q.page=1;Q.end=false;SEEN={};E("olist").innerHTML="";E("omore").style.display="none"}
  var my=++Q.token;Q.busy=true;status("جارٍ البحث…");
  return fetch(searchUrl()).then(function(r){if(!r.ok)throw new Error("http");return r.json()}).then(function(j){
    if(my!==Q.token)return;
    var docs=(j.response&&j.response.docs)||[];
    render(docs);Q.busy=false;Q.end=docs.length<20;
    status(E("olist").children.length?"":"لا توجد نتائج. جرّب كلمات أخرى أو غيّر اللغة.");
    E("omore").style.display=Q.end||!E("olist").children.length?"none":"block";
  }).catch(function(){
    if(my!==Q.token)return;Q.busy=false;
    status("تعذّر الاتصال بالمكتبة. تحقق من الإنترنت ثم أعد المحاولة.");
  });
}
chips(E("olang"),LANGS,function(){return Q.lang},function(v){Q.lang=v});
chips(E("ocat"),CATS,function(){return Q.cat},function(v){Q.cat=v});
E("ogo").onclick=function(){Q.q=E("oq").value;run(true)};
E("oq").onkeydown=function(e){if(e.key==="Enter"){Q.q=E("oq").value;run(true);E("oq").blur()}};
E("omore").onclick=function(){if(Q.busy||Q.end)return;Q.page++;run(false)};
E("back4").onclick=function(){showView("start")};
tile.onclick=function(){showView("onview");if(!E("olist").children.length&&!Q.busy)run(true)};

/* ---------- details + download ---------- */
var D=document.createElement("div");D.id="odet";D.className="sheet";
D.innerHTML='<div class="grip"></div><div class="sh-head"><h3>تفاصيل الكتاب</h3><button class="ib" id="odx" aria-label="إغلاق"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div id="odb"></div>';
document.body.appendChild(D);
var SH=window.__sheet(D);
E("odx").onclick=SH.close;
window.onBack=function(){if(SH.isOpen()){SH.close();return true}return false};

function mb(n){return n>=1048576?(n/1048576).toFixed(n>=10485760?0:1)+" MB":Math.max(1,Math.round(n/1024))+" KB"}
function safeName(t){return String(t).replace(/[\\\/:*?"<>|%#\n\r]+/g," ").replace(/\s+/g," ").trim().slice(0,80)||"book"}
function plain(h){try{return new DOMParser().parseFromString(String(h||""),"text/html").body.textContent.replace(/\s+/g," ").trim()}catch(e){return""}}
function pick(files){
  var out=[],txt=0,pdf=0,epb=0;
  (files||[]).forEach(function(f){
    var n=f.name||"",low=n.toLowerCase(),size=+f.size||0;
    if(!size||f.private==="true")return;
    if(/\.epub$/.test(low)){out.push({name:n,kind:"epub",size:size,label:"EPUB · نص قابل للتشكيل والتظليل"})}
    else if(/\.pdf$/.test(low)){out.push({name:n,kind:"pdf",size:size,label:/image/i.test(f.format||"")?"PDF مصوّر":"PDF"})}
    else if(/_djvu\.txt$/.test(low)){out.push({name:n,kind:"txt",size:size,label:"نص مستخرج (OCR) · خفيف وسريع"})}
    else if(/\.docx$/.test(low)){out.push({name:n,kind:"docx",size:size,label:"Word"})}
  });
  out.sort(function(a,b){var o={epub:0,pdf:1,txt:2,docx:3};return o[a.kind]-o[b.kind]||(a.label==="PDF"?0:1)-(b.label==="PDF"?0:1)||b.size-a.size});
  return out.filter(function(f){if(f.kind==="epub"){return ++epb<=1}if(f.kind==="pdf"){return ++pdf<=2}if(f.kind==="txt"){return ++txt<=1}return true}).slice(0,5);
}
function dl(url,signal,prog){
  return fetch(url,{signal:signal}).then(function(r){
    if(!r.ok)throw new Error("http "+r.status);
    var total=+r.headers.get("content-length")||0,type=r.headers.get("content-type")||"";
    if(/text\/html/i.test(type)&&!/\.txt$/i.test(url))throw new Error("html");
    if(!r.body||!r.body.getReader)return r.blob();
    var rd=r.body.getReader(),chunks=[],got=0;
    function pump(){return rd.read().then(function(x){if(x.done)return new Blob(chunks,{type:type});chunks.push(x.value);got+=x.value.length;prog(got,total);return pump()})}
    return pump();
  });
}
function download(url,name,open,from,src){
  var ctl=typeof AbortController!=="undefined"?new AbortController():null;
  var cancel=function(){if(ctl)ctl.abort();loading(false)};
  loading(true,"جارٍ التحميل…",cancel);
  return dl(url,ctl&&ctl.signal,function(got,total){loading(true,"جارٍ التحميل… "+mb(got)+(total?" من "+mb(total):""),cancel)}).then(function(blob){
    if(!blob||!blob.size)throw new Error("empty");
    loading(false);SH.close();
    var f=new File([blob],name,{type:blob.type||""});
    return window.importFile(f,{open:open,from:"onview",src:src||null}).then(function(){if(!open)toast("تمت إضافة الكتاب إلى كتبي")});
  }).catch(function(e){
    loading(false);
    if(e&&e.name==="AbortError")return;
    var box=E("odb");
    toast("تعذّر تحميل الملف. جرّب ملفاً آخر أو تحقق من الاتصال.");
    if(box&&SH.isOpen()){var m=mkEl("div","o-note","تعذّر التحميل من داخل التطبيق. يمكنك نسخ الرابط وفتحه في المتصفح لتحميل الملف ثم إضافته من «كتاب جديد».");var b=mkEl("button","o-m","نسخ رابط التحميل");b.onclick=function(){copy(url,b)};box.appendChild(m);box.appendChild(b)}
  });
}
function copy(t,b){
  var ok=function(){var o=b.textContent;b.textContent="تم النسخ ✓";setTimeout(function(){b.textContent=o},1600)};
  var fb=function(){var a=document.createElement("textarea");a.value=t;a.style.cssText="position:fixed;opacity:0";document.body.appendChild(a);a.select();try{document.execCommand("copy")}catch(e){}a.remove();ok()};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(ok).catch(fb);else fb();
}
function fileUrl(id,name){return API+"download/"+encodeURIComponent(id)+"/"+name.split("/").map(encodeURIComponent).join("/")}
function ext(k){return k==="pdf"?".pdf":k==="docx"?".docx":k==="epub"?".epub":".txt"}
function openDetail(it){
  var box=E("odb");box.innerHTML="";
  var h=mkEl("div","od-h"),img=document.createElement("img"),t=mkEl("div");
  img.alt="";img.src=API+"services/img/"+encodeURIComponent(it.identifier);
  t.appendChild(mkEl("b","",it.title));t.appendChild(mkEl("small","",it.creator||"مؤلف غير معروف"));
  if(it.year)t.appendChild(mkEl("small","",it.year));
  h.appendChild(img);h.appendChild(t);box.appendChild(h);
  var ld=mkEl("div","o-note","جارٍ جلب الملفات المتاحة…");box.appendChild(ld);
  SH.open();
  fetch(API+"metadata/"+encodeURIComponent(it.identifier)).then(function(r){if(!r.ok)throw new Error("http");return r.json()}).then(function(m){
    ld.remove();
    var d=plain(m.metadata&&one(m.metadata.description));
    if(d)box.appendChild(mkEl("p","od-d",d));
    var fs=pick(m.files);
    if(!fs.length){
      box.appendChild(mkEl("div","o-note","لا توجد ملفات PDF أو نصية متاحة للتحميل لهذا الكتاب (قد يكون متاحاً للاستعارة فقط)."));
      return;
    }
    fs.forEach(function(f){
      var row=mkEl("div","od-f"),tx=mkEl("div","tx"),b1=mkEl("button","p","تحميل وقراءة"),b2=mkEl("button","","إلى كتبي"),big=f.size>80*1048576;
      tx.appendChild(mkEl("b","",f.label));
      tx.appendChild(mkEl("small",big?"big":"",mb(f.size)+(big?" · حجم كبير":"")));
      var name=safeName(it.title)+ext(f.kind),url=fileUrl(it.identifier,f.name);
      function go(open){return function(){
        if(big&&!this.dataset.c){var s=this;s.dataset.c=1;var o=s.textContent;s.textContent="تأكيد؟";setTimeout(function(){s.dataset.c="";s.textContent=o},3000);return}
        download(url,name,open,"onview",{t:"ia",id:it.identifier,f:f.name});
      }}
      b1.onclick=go(true);b2.onclick=go(false);
      row.appendChild(tx);row.appendChild(b1);row.appendChild(b2);box.appendChild(row);
    });
    var lk=mkEl("button","o-m","نسخ رابط صفحة الكتاب");lk.onclick=function(){copy(API+"details/"+it.identifier,lk)};box.appendChild(lk);
  }).catch(function(){
    ld.textContent="تعذّر جلب تفاصيل الكتاب. تحقق من الإنترنت ثم أعد المحاولة.";
  });
}

/* ---------- direct link ---------- */
E("ourlgo").onclick=function(){
  var u=E("ourl").value.trim();
  if(!/^https?:\/\//i.test(u)){toast("اكتب رابطاً صحيحاً يبدأ بـ https://");return}
  var nm=decodeURIComponent((u.split("?")[0].split("/").pop()||"book"));
  var m=nm.match(/\.(pdf|docx|txt|epub)$/i);
  if(!m){toast("الرابط يجب أن ينتهي بـ pdf أو epub أو docx أو txt");return}
  download(u,safeName(nm.replace(/\.[^.]+$/,""))+"."+m[1].toLowerCase(),true,"onview",{t:"url",u:u});
};
window.__redownload=function(src,name){
  if(!src)return;
  if(src.t==="ia")download(fileUrl(src.id,src.f),name,false,"libview",src);
  else if(src.t==="url")download(src.u,name,false,"libview",src);
};
window.__onTest={pick:pick,qstr:qstr,Q:Q,fileUrl:fileUrl};
})();
