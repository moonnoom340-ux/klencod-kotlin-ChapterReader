/* © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved */
(function(){
var DB=null,cur=null,tmr=null,LS=null;
try{LS=window.localStorage}catch(e){}
function ls(k,v){try{if(v===undefined)return LS.getItem(k);LS.setItem(k,v)}catch(e){}return null}
function st(n,m){return DB.transaction(n,m).objectStore(n)}
function rq(r){return new Promise(function(a,b){r.onsuccess=function(){a(r.result)};r.onerror=function(){b(r.error)}})}
function init(){return new Promise(function(a,b){
  var r=indexedDB.open("chapter-reader",2);
  r.onupgradeneeded=function(){var d=r.result;["books","files","cache"].forEach(function(n){if(!d.objectStoreNames.contains(n))d.createObjectStore(n,{keyPath:"id"})})};
  r.onsuccess=function(){DB=r.result;a()};r.onerror=function(){b(r.error)};
})}
function shown(){return el("reader").style.display==="block"&&document.querySelector("#book>section")}
function whenShown(cb){var n=0,t=setInterval(function(){n++;if(shown()){clearInterval(t);cb()}else if(n>480)clearInterval(t)},250)}

/* ---- position ---- */
function pos(){
  var secs=document.querySelectorAll("#book>section");if(!secs.length)return null;
  var k=0;secs.forEach(function(s,i){if(s.getBoundingClientRect().top<=140)k=i});
  var s=secs[k],top=s.getBoundingClientRect().top,m=document.documentElement.scrollHeight-innerHeight;
  return{ch:k,f:Math.max(0,140-top)/Math.max(1,s.offsetHeight),pct:m>0?scrollY/m:0};
}
var lastSig="";
function saveNow(){
  if(!DB||!cur||!cur.ready||!shown())return;
  var p=pos();if(!p)return;
  var sig=cur.id+"|"+p.ch+"|"+Math.round(p.f*300)+"|"+(window.BOOK?window.BOOK.ver||0:0);
  if(sig===lastSig)return;lastSig=sig;
  try{st("books","readwrite").put({id:cur.id,name:cur.name,at:Date.now(),pos:p,chs:document.querySelectorAll(".ch").length,split:window.BOOK?window.BOOK.split:null,hl:window.BOOK?window.BOOK.hl:null,src:cur.src||null})}catch(e){}
  try{
    if(window.AndroidBridge&&window.AndroidBridge.setReminderText){
      var rt=window.__reminderText?window.__reminderText():"";
      window.AndroidBridge.setReminderText((rt?rt+" · ":"")+"تابع «"+cur.name.replace(/\.[^.]+$/,"")+"» — وصلت إلى "+Math.round(p.pct*100)+"%");
    }
  }catch(e){}
}
window.saveNow=function(){saveNow()};
window.__dbAll=function(){return all()};
window.__fileBlob=function(id){return rq(st("files","readonly").get(id)).then(function(r){return r&&r.blob})};
window.__bookGet=function(id){return rq(st("books","readonly").get(id))};
window.__bookPut=function(r){return rq(st("books","readwrite").put(r))};
window.__refreshLib=function(){return refresh()};
function bk(){if(window.__bkSchedule)window.__bkSchedule();if(window.__cloudSchedule)window.__cloudSchedule()}
function restore(p){
  var go=function(){
    var secs=document.querySelectorAll("#book>section"),s=secs[Math.min(p.ch,secs.length-1)];if(!s)return;
    window.scrollTo(0,Math.max(0,s.getBoundingClientRect().top+scrollY+p.f*s.offsetHeight-140));
  };
  go();setTimeout(go,600);
  var c=cur;setTimeout(function(){if(c)c.ready=true},1500);
}
function openSaved(m,from){
  window.__from=from||"start";
  rq(st("files","readonly").get(m.id)).then(function(r){
    if(!r){fail("تعذّر العثور على ملف الكتاب.");return}
    var f=new File([r.blob],m.name,{type:r.blob.type});
    var c=cur={id:m.id,name:m.name,ready:false,src:m.src||null};
    whenShown(function(){if(c!==cur)return;if(m.pos)restore(m.pos);else c.ready=true});
    window.__pendingSplit=m.split||null;window.splitReady=Promise.resolve();window.__pendingHl=m.hl||null;
    openBook(f);
  }).catch(function(){fail("تعذّر فتح الكتاب.")});
}

/* ---- UI ---- */
function hh(s){var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%360;return h}
function kind(n){var x=(n.split(".").pop()||"").toLowerCase();return x==="pdf"?"PDF":x==="docx"?"Word":x==="epub"?"EPUB":"TXT"}
function ago(t){var d=Math.floor((Date.now()-t)/864e5);return d<1?"اليوم":d<2?"أمس":"قبل "+d+" أيام"}
function mk(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function pct(m){return m.pos?Math.round(m.pos.pct*100):0}
function strip(m){
  var d=mk("div","seg"),cap=Math.min(m.chs||1,30),p=m.pos?m.pos.pct:0;
  for(var i=0;i<cap;i++){
    var s=document.createElement("i"),f=p*cap;
    s.style.setProperty("--c",m.chs?hueOf(i):210);
    s.style.opacity=i+1<=f?1:(i<f?.6:.25);d.appendChild(s);
  }
  return d;
}
function card(m,del){
  var d=mk("div","bk"),n=mk("div","n");
  d.style.setProperty("--h",hh(m.name));
  n.appendChild(mk("b","",m.name.replace(/\.[^.]+$/,"")));
  n.appendChild(mk("small","",(m.pos?"وصلت إلى \u200E"+pct(m)+"%\u200E":"لم تبدأ بعد")+" · "+ago(m.at)+" · "+kind(m.name)));
  n.appendChild(strip(m));d.appendChild(n);
  if(del){
    var x=mk("button","x","حذف");
    x.onclick=function(ev){
      ev.stopPropagation();
      if(!x.dataset.c){x.dataset.c=1;x.textContent="تأكيد الحذف؟";setTimeout(function(){x.dataset.c="";x.textContent="حذف"},3000)}
      else Promise.all([rq(st("books","readwrite").delete(m.id)),rq(st("files","readwrite").delete(m.id)),rq(st("cache","readwrite").delete(m.id))]).then(function(){if(window.__bkDelete)window.__bkDelete(m);if(window.__cloudDelete)window.__cloudDelete(m);bk()}).then(refresh);
    };
    d.appendChild(x);
  }
  d.onclick=function(){openSaved(m,del?"libview":"start")};
  return d;
}
function hero(a){
  var h=el("hero");h.innerHTML="";
  var c=mk("div","card hero");
  if(!a.length){
    c.appendChild(mk("h2","","ابدأ بكتابك الأول"));
    c.appendChild(mk("small","","ارفع كتاباً فيلوّن لك كل فصل بلون مختلف، ويحفظ مكانك تلقائياً."));
    if(window.__bkRestoreStart){var rb=mk("button","cta","استعادة كتبي من نسخة احتياطية");rb.style.marginTop="12px";rb.onclick=function(){window.__bkRestoreStart()};c.appendChild(rb)}
  }else{
    var m=a[0];
    c.appendChild(mk("small","","متابعة القراءة"));
    c.appendChild(mk("h2","",m.name.replace(/\.[^.]+$/,"")));
    c.appendChild(strip(m));
    c.appendChild(mk("small","",(m.pos?"وصلت إلى \u200E"+pct(m)+"%\u200E":"لم تبدأ بعد")+" · "+ago(m.at)+" · "+kind(m.name)));
    var b=mk("button","cta","تابع القراءة");b.onclick=function(){openSaved(m)};c.appendChild(b);
  }
  h.appendChild(c);
}
var libBooks=[],libQ="";
function renderLib(){
  var l=el("liblist");l.innerHTML="";
  var q=libQ.trim().toLowerCase(),a=q?libBooks.filter(function(m){return m.name.toLowerCase().indexOf(q)>=0}):libBooks;
  if(!libBooks.length)l.appendChild(mk("p","muted","لا توجد كتب بعد. اضغط «كتاب جديد» أو زر + في الأعلى لإضافة عدة كتب دفعة واحدة."));
  else if(!a.length)l.appendChild(mk("p","muted","لا توجد نتائج مطابقة."));
  a.forEach(function(m){l.appendChild(card(m,true))});
}
window.__cacheGet=function(id){return DB?rq(st("cache","readonly").get(id)).catch(function(){return null}):Promise.resolve(null)};
window.__cacheSet=function(id,o){if(!DB)return Promise.resolve();o.id=id;return rq(st("cache","readwrite").put(o)).catch(function(){})};
function all(){return rq(st("books","readonly").getAll()).then(function(a){a.sort(function(x,y){return y.at-x.at});return a})}
function refresh(){
  if(!DB)return Promise.resolve();
  return all().then(function(a){
    hero(a);
    el("libCount").textContent=a.length?a.length+" كتاب":"فارغة";
    var r=el("recent");r.innerHTML="";
    if(a.length>1){r.appendChild(mk("h3","sec-t","آخر الكتب"));a.slice(1,4).forEach(function(m){r.appendChild(card(m,false))})}
    libBooks=a;renderLib();
  });
}

/* ---- settings ---- */
function theme(v){
  var r=document.documentElement;
  if(v==="light"||v==="dark")r.setAttribute("data-theme",v);else r.removeAttribute("data-theme");
  document.querySelectorAll("#thm button").forEach(function(b){b.classList.toggle("on",b.dataset.v===v)});
}
var tv=ls("theme")||"auto";theme(tv);
document.querySelectorAll("#thm button").forEach(function(b){b.onclick=function(){theme(b.dataset.v);ls("theme",b.dataset.v)}});
var f0=+ls("fs");if(f0>=14&&f0<=44){window.fs=f0;document.documentElement.style.setProperty("--fs",f0+"px")}
var fr=el("fsr");fr.value=window.fs;
fr.oninput=function(){window.fs=+fr.value;document.documentElement.style.setProperty("--fs",fr.value+"px");ls("fs",fr.value)};
var au=el("auto");au.checked=ls("auto")==="1";au.onchange=function(){ls("auto",au.checked?"1":"0")};

/* ---- navigation ---- */
el("goLib").onclick=function(){showView("libview");refresh()};
el("goSet").onclick=function(){showView("setview")};
el("back1").onclick=el("back2").onclick=function(){showView("start");refresh()};
el("again").addEventListener("click",function(){saveNow();cur=null;bk();setTimeout(refresh,400)},true);

/* ---- phone back button ---- */
window.goBack=function(){
  if(window.closeSplit&&window.closeSplit())return true;
  var tp=document.getElementById("tp");
  if(tp&&tp.classList.contains("on")){tp.classList.remove("on");return true}
  if(el("reader").style.display==="block"){var to=(window.__from==="libview"||window.__from==="onview")?window.__from:"start";saveNow();cur=null;bk();window.__from="start";showView(to);setTimeout(refresh,300);return true}
  if(el("onview")&&el("onview").style.display==="block"){if(window.onBack&&window.onBack())return true;showView("start");refresh();return true}
  if(el("accview")&&el("accview").style.display==="block"){showView("setview");return true}
  if(el("aboutview").style.display==="block"){showView("setview");return true}
  if(el("hlview")&&el("hlview").style.display==="block"){window.closeHl();return true}
  if(el("libview").style.display==="block"||el("setview").style.display==="block"){showView("start");refresh();return true}
  return false;
};

/* ---- adding many books at once ---- */
window.importMany=function(files){
  var arr=Array.prototype.slice.call(files),n=arr.length,i=0,added=0,dup=0,bad=0;
  if(!n)return Promise.resolve();
  if(!DB){fail("تعذّر الوصول إلى التخزين.");return Promise.resolve()}
  function next(){
    if(i>=n)return Promise.resolve();
    var f=arr[i++];
    loading(true,"جارٍ إضافة الكتب "+i+" / "+n);
    var ext=(f.name.split(".").pop()||"").toLowerCase();
    if(["pdf","docx","txt","md","epub"].indexOf(ext)<0){bad++;return next()}
    var id=f.name+"|"+f.size;
    return rq(st("books","readonly").get(id)).then(function(old){
      if(old){dup++;return}
      return rq(st("files","readwrite").put({id:id,blob:f})).then(function(){
        return (window.__cloudPrefill?window.__cloudPrefill(id):Promise.resolve(false)).then(function(done){if(done)return;return rq(st("books","readwrite").put({id:id,name:f.name,at:Date.now()-(n-i),pos:null,chs:0,split:null,hl:null}))});
      }).then(function(){added++});
    }).catch(function(){bad++}).then(next);
  }
  return next().then(function(){
    loading(false);showView("libview");refresh();bk();
    toast("تمت إضافة "+added+" كتاب"+(dup?" · "+dup+" موجود مسبقاً":"")+(bad?" · "+bad+" غير مدعوم":""));
  });
};
(function(){
  var top=document.querySelector("#libview .top");if(!top)return;
  var lb=document.createElement("label");lb.className="ib";lb.setAttribute("aria-label","إضافة عدة كتب");lb.style.cursor="pointer";
  lb.innerHTML='<input type="file" id="fileMany" multiple accept=".docx,.pdf,.epub,.txt,.md,text/plain,application/pdf,application/epub+zip" style="position:absolute;opacity:0;width:1px;height:1px"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
  top.appendChild(lb);
  var q=document.createElement("input");q.type="search";q.id="libq";q.placeholder="ابحث في كتبي…";
  q.style.cssText="width:100%;margin:0 0 12px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);font:inherit";
  top.parentNode.insertBefore(q,top.nextSibling);
  q.oninput=function(){libQ=q.value;renderLib()};
  document.getElementById("fileMany").onchange=function(e){var fl=e.target.files;if(fl&&fl.length)window.importMany(fl);e.target.value=""};
  /* Android app: use the native multi-file picker (reliable for dozens of files) */
  if(window.AndroidBridge&&window.AndroidBridge.pickBooks){
    [el("file"),document.getElementById("fileMany")].forEach(function(inp,ix){
      if(!inp)return;
      inp.addEventListener("click",function(e){e.preventDefault();window.__pickCtx=ix===0?"home":"lib";window.AndroidBridge.pickBooks()});
    });
  }
})();
window.onNativePicked=function(list){
  var go=function(){importNative(list)};
  if(DB)go();else if(window.__initP)window.__initP.then(go);
};
function importNative(list){
  var OK=["pdf","docx","txt","md","epub"],n=list.length,i=0,added=0,dup=0,bad=0,ctx=window.__pickCtx||"home",addedIds={};
  function extOf(x){return(x.n.split(".").pop()||"").toLowerCase()}
  function fetchFile(it){return fetch(it.u).then(function(r){if(!r.ok)throw new Error("http");return r.blob()}).then(function(b){return new File([b],it.n,{type:it.m||b.type})})}
  if(n===1&&ctx==="home"&&list[0].c!=="site"&&list[0].c!=="restore"&&OK.indexOf(extOf(list[0]))>=0){
    loading(true,"جارٍ فتح الكتاب…");
    return fetchFile(list[0]).then(function(f){window.importFile(f,{open:true,from:"start"})}).catch(function(){fail("تعذّر قراءة الملف المختار.")});
  }
  function next(){
    if(i>=n)return Promise.resolve();
    var it=list[i++];
    loading(true,"جارٍ إضافة الكتب "+i+" / "+n);
    if(OK.indexOf(extOf(it))<0){bad++;return next()}
    var pre=it.s>0?rq(st("books","readonly").get(it.n+"|"+it.s)):Promise.resolve(null);
    return pre.then(function(old){
      if(old){dup++;return}
      return fetchFile(it).then(function(f){
        var id=f.name+"|"+f.size;
        return rq(st("files","readwrite").put({id:id,blob:f})).then(function(){
          return (window.__cloudPrefill?window.__cloudPrefill(id):Promise.resolve(false)).then(function(done){if(done)return;return rq(st("books","readwrite").put({id:id,name:f.name,at:Date.now()-(n-i),pos:null,chs:0,split:null,hl:null}))});
        }).then(function(){added++;addedIds[id]=1});
      });
    }).catch(function(){bad++}).then(next);
  }
  function applyRestoreMeta(){
    var m=window.__restoreMeta;window.__restoreMeta=null;
    if(!m||!m.books)return Promise.resolve();
    var chain=Promise.resolve();
    m.books.forEach(function(b){
      if(!addedIds[b.id])return;
      chain=chain.then(function(){return rq(st("books","readonly").get(b.id))}).then(function(rec){
        if(!rec)return;
        rec.pos=b.pos||rec.pos;rec.split=b.split||rec.split;rec.hl=b.hl||rec.hl;rec.chs=b.chs||rec.chs;rec.at=b.at||rec.at;
        return rq(st("books","readwrite").put(rec));
      }).catch(function(){});
    });
    return chain;
  }
  var restoring=list[0]&&list[0].c==="restore";
  var fromSite=list[0]&&list[0].c==="site";
  return next().then(function(){return restoring?applyRestoreMeta():null}).then(function(){
    loading(false);
    if(fromSite){refresh();bk();return}
    showView("libview");refresh();bk();
    toast((restoring?"تمت استعادة ":"تمت إضافة ")+added+" كتاب"+(dup?" · "+dup+" موجود مسبقاً":"")+(bad?" · "+bad+" تعذّرت أو غير مدعومة":""));
  });
}

/* ---- importing a downloaded / picked file ---- */
window.importFile=function(f,o){
  o=o||{};
  var id=f.name+"|"+f.size;
  var put=rq(st("files","readwrite").put({id:id,blob:f}));
  if(!o.open){
    return put.then(function(){return window.__cloudPrefill?window.__cloudPrefill(id):false}).then(function(){return rq(st("books","readonly").get(id))}).then(function(old){
      if(old)return;
      return rq(st("books","readwrite").put({id:id,name:f.name,at:Date.now(),pos:null,chs:0,split:null,hl:null,src:o.src||null}));
    }).then(refresh).then(bk);
  }
  put.then(bk);
  window.__from=o.from||"start";
  window.__pendingSplit=null;window.__pendingHl=null;
  var c=cur={id:id,name:f.name,ready:false,src:o.src||null};
  window.splitReady=put.then(function(){return window.__cloudPrefill?window.__cloudPrefill(id):false}).then(function(){return rq(st("books","readonly").get(id))}).then(function(old){
    if(old&&old.src&&!c.src)c.src=old.src;
    window.__pendingSplit=old&&old.split||null;window.__pendingHl=old&&old.hl||null;
    var p=old&&old.pos;
    whenShown(function(){if(c!==cur)return;if(p)restore(p);else setTimeout(function(){c.ready=true},800)});
  }).catch(function(){});
  openBook(f);
  return window.splitReady;
};

/* ---- saving a newly picked book ---- */
el("file").addEventListener("change",function(e){
  if(e.target.files&&e.target.files.length>1)return;
  window.splitReady=null;window.__pendingSplit=null;window.__pendingHl=null;window.__from="start";
  var f=e.target.files[0];if(!f||!DB)return;
  var id=f.name+"|"+f.size,c=cur={id:id,name:f.name,ready:false};
  try{st("files","readwrite").put({id:id,blob:f})}catch(x){}
  window.splitReady=rq(st("books","readonly").get(id)).then(function(old){
    window.__pendingSplit=old&&old.split||null;window.__pendingHl=old&&old.hl||null;
    var p=old&&old.pos;
    whenShown(function(){if(c!==cur)return;if(p)restore(p);else setTimeout(function(){c.ready=true},800)});
  }).catch(function(){});
});
addEventListener("scroll",function(){clearTimeout(tmr);tmr=setTimeout(saveNow,700)});
document.addEventListener("visibilitychange",function(){if(document.hidden)saveNow()});
addEventListener("pagehide",saveNow);
setInterval(saveNow,3000);

window.__initP=init();
window.__initP.then(refresh).then(all).then(function(a){
  if(a[0]&&ls("auto")==="1")openSaved(a[0]);
}).catch(function(){});
})();
