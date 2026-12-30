/* © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved */
(function(){
var AB=window.AndroidBridge,HAS=!!(AB&&AB.googleAuth);
var PKG="com.chapterreader.app",DRIVE="https://www.googleapis.com/drive/v3/files",UP="https://www.googleapis.com/upload/drive/v3/files";
var LS=null;try{LS=window.localStorage}catch(e){}
function ls(k,v){try{if(v===undefined)return LS.getItem(k);if(v===null)LS.removeItem(k);else LS.setItem(k,v)}catch(e){}return null}
var E=function(i){return document.getElementById(i)};
function mk(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function pad(n){return (n<10?"0":"")+n}
function mb(n){return n>=1048576?(n/1048576).toFixed(n>=10485760?0:1)+" MB":Math.max(1,Math.round(n/1024))+" KB"}
var running=false,timer=0,ghosts=[],ghostMeta={},tokenCache={t:"",exp:0},waiter=null;

/* ---------- Google account (native sign-in in the Android app) ---------- */
function signedIn(){return HAS&&ls("gdon")==="1"}
function authMsg(e){
  var m=String(e&&e.message||e);
  if(/10:|28444|DEVELOPER_ERROR/.test(m))return "إعدادات Google Cloud غير مطابقة. تأكد من اسم الحزمة وبصمة SHA-1 في بيانات اعتماد Android ثم أعد المحاولة.";
  if(/12501|cancel|16:/i.test(m))return "أُلغي تسجيل الدخول.";
  if(/7:|network/i.test(m))return "لا يوجد اتصال بالإنترنت.";
  if(m==="timeout")return "انتهت مهلة الانتظار.";
  return "تعذّر الدخول ("+m+")";
}
function getToken(force){
  if(!HAS)return Promise.reject(new Error("هذه الميزة متاحة في تطبيق أندرويد فقط."));
  if(!force&&tokenCache.t&&Date.now()<tokenCache.exp)return Promise.resolve(tokenCache.t);
  return new Promise(function(res,rej){
    waiter={res:res,rej:rej};
    AB.googleAuth();
    setTimeout(function(){if(waiter&&waiter.rej===rej){waiter=null;rej(new Error("timeout"))}},180000);
  });
}
window.onGoogleAuth=function(r){
  var w=waiter;waiter=null;
  if(r&&r.ok&&r.token){
    tokenCache={t:r.token,exp:Date.now()+50*60000};
    if(r.email)ls("gdemail",r.email);
    ls("gdon","1");
    if(w)w.res(r.token);
  }else if(w)w.rej(new Error((r&&r.error)||"failed"));
};

/* ---------- Google Drive (hidden app folder of the user's own account) ---------- */
function derr(j,r){
  var m=(j&&j.error&&j.error.message)||"",reason=(j&&j.error&&j.error.errors&&j.error.errors[0]&&j.error.errors[0].reason)||"";
  if(reason==="accessNotConfigured"||/has not been used|is disabled/i.test(m))return "فعّل Google Drive API في مشروعك على Google Cloud.";
  if(reason==="storageQuotaExceeded")return "مساحة Google Drive ممتلئة.";
  if(r&&r.status===401)return "انتهت الجلسة. اربط الحساب من جديد.";
  if(r&&r.status===403)return "الوصول مرفوض. تأكد من إعداد Google Cloud ومن إضافة بريدك كمستخدم تجريبي.";
  return "خطأ من Google Drive ("+(r?r.status:"?")+")";
}
function msgOf(e){var m=String(e&&e.message||e);return /[\u0600-\u06FF]/.test(m)?m:"تعذّر الاتصال ("+m+"). تحقق من الإنترنت."}
async function dfetch(url,opt,retried){
  var t=await getToken();opt=opt||{};
  opt.headers=Object.assign({"Authorization":"Bearer "+t},opt.headers||{});
  var r=await fetch(url,opt);
  if(r.status===401&&!retried){tokenCache.t="";return dfetch(url,opt,true)}
  return r;
}
async function jsonOk(r){var j={};try{j=await r.json()}catch(e){}if(!r.ok)throw new Error(derr(j,r));return j}
async function listFiles(){
  var out=[],pt="",j;
  do{
    j=await jsonOk(await dfetch(DRIVE+"?spaces=appDataFolder&pageSize=1000&fields="+encodeURIComponent("nextPageToken,files(id,name,size,description)")+(pt?"&pageToken="+encodeURIComponent(pt):"")));
    out=out.concat(j.files||[]);pt=j.nextPageToken||"";
  }while(pt);
  return out;
}
async function readLibrary(f){
  var r=await dfetch(DRIVE+"/"+f.id+"?alt=media");
  if(!r.ok)throw new Error(derr({},r));
  var j={};try{j=await r.json()}catch(e){}
  return j&&j.books?j:{books:[]};
}
async function putLibrary(existing,obj){
  var body=JSON.stringify(obj);
  if(existing){
    await jsonOk(await dfetch(UP+"/"+existing.id+"?uploadType=media",{method:"PATCH",headers:{"Content-Type":"application/json"},body:body}));
    return existing;
  }
  var b="cr"+Date.now(),meta=JSON.stringify({name:"library.json",parents:["appDataFolder"]});
  var mp="--"+b+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+meta+"\r\n--"+b+"\r\nContent-Type: application/json\r\n\r\n"+body+"\r\n--"+b+"--";
  var j=await jsonOk(await dfetch(UP+"?uploadType=multipart&fields=id,name,size",{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+b},body:mp}));
  return j;
}
async function uploadBook(blob,name,desc,onp){
  var init=await dfetch(UP+"?uploadType=resumable",{method:"POST",headers:{"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":blob.type||"application/octet-stream","X-Upload-Content-Length":String(blob.size)},body:JSON.stringify({name:name,parents:["appDataFolder"],description:desc})});
  if(!init.ok){var j={};try{j=await init.json()}catch(e){}throw new Error(derr(j,init))}
  var loc=init.headers.get("Location");if(!loc)throw new Error("تعذّر بدء الرفع إلى Google Drive.");
  var CH=8*1024*1024,off=0;
  while(off<blob.size){
    var end=Math.min(off+CH,blob.size);
    var r=await fetch(loc,{method:"PUT",headers:{"Content-Range":"bytes "+off+"-"+(end-1)+"/"+blob.size},body:blob.slice(off,end)});
    if(r.status===308){var rg=r.headers.get("Range");off=rg?(+rg.split("-")[1]+1):end}
    else if(r.ok)off=blob.size;
    else throw new Error("فشل رفع الملف ("+r.status+")");
    if(onp)onp(off/blob.size);
  }
}
async function downloadBook(f,onp){
  var r=await dfetch(DRIVE+"/"+f.id+"?alt=media");
  if(!r.ok){var j={};try{j=await r.json()}catch(e){}throw new Error(derr(j,r))}
  var total=+f.size||+r.headers.get("content-length")||0;
  if(!r.body||!r.body.getReader)return r.blob();
  var rd=r.body.getReader(),chunks=[],got=0;
  for(;;){var x=await rd.read();if(x.done)break;chunks.push(x.value);got+=x.value.length;if(onp&&total)onp(got/total)}
  return new Blob(chunks);
}
async function delFile(id){await dfetch(DRIVE+"/"+id,{method:"DELETE"})}
function sha(s){
  if(window.crypto&&crypto.subtle&&window.TextEncoder)return crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)).then(function(b){return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,"0")}).join("").slice(0,32)});
  var h=5381,i;for(i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return Promise.resolve("h"+h);
}
function sizeOf(id){return +id.slice(id.lastIndexOf("|")+1)}
function metaOf(l){return{id:l.id,name:l.name,at:l.at||0,chs:l.chs||0,pos:l.pos||null,split:l.split||null,hl:l.hl||null,src:l.src||null,size:sizeOf(l.id)}}

/* ---------- syncing ---------- */
function status(t){var e=E("gds");if(e)e.textContent=t||""}
function stamp(){var d=new Date(+ls("gdlast")||Date.now());return pad(d.getDate())+"/"+pad(d.getMonth()+1)+" "+pad(d.getHours())+":"+pad(d.getMinutes())}
async function sync(){
  if(running||!signedIn())return;
  running=true;status("جارٍ المزامنة…");
  try{
    var files=await listFiles(),byName={},i;
    files.forEach(function(f){byName[f.name]=f});
    var libFile=byName["library.json"],cloud={books:[]};
    if(libFile)try{cloud=await readLibrary(libFile)}catch(e){}
    var cm={},merged={},local=await window.__dbAll(),lm={};
    cloud.books.forEach(function(b){cm[b.id]=b;merged[b.id]=b});
    for(i=0;i<local.length;i++){
      var l=local[i],c=cm[l.id];lm[l.id]=l;
      if(!c||(l.at||0)>(c.at||0))merged[l.id]=metaOf(l);
      else if((c.at||0)>(l.at||0)){
        var rec=await window.__bookGet(l.id);
        if(rec){rec.pos=c.pos||rec.pos;rec.split=c.split||rec.split;rec.hl=c.hl||rec.hl;rec.chs=c.chs||rec.chs;rec.at=c.at;rec.src=rec.src||c.src;await window.__bookPut(rec)}
      }
    }
    for(i=0;i<local.length;i++){                       /* upload the book files that are not in Drive yet */
      var b=local[i],hn="b_"+await sha(b.id),f=byName[hn],size=sizeOf(b.id);
      if(f&&+f.size===size)continue;
      if(f){await delFile(f.id)}
      var blob=await window.__fileBlob(b.id);if(!blob)continue;
      var k=i;
      await uploadBook(blob,hn,JSON.stringify({id:b.id,name:b.name}),function(p){status("جارٍ رفع كتبك… "+(k+1)+" من "+local.length+" · "+Math.round(p*100)+"%")});
    }
    await putLibrary(libFile,{v:2,saved:Date.now(),books:Object.keys(merged).map(function(id){return merged[id]})});
    /* books that exist in the account but not on this phone */
    ghosts=[];ghostMeta={};
    for(var id in merged){
      if(lm[id])continue;
      var m=merged[id],h2="b_"+await sha(id),df=byName[h2];
      var g=Object.assign({},m,{fileId:df?df.id:null,fileSize:df?+df.size:0});
      ghosts.push(g);ghostMeta[id]=g;
    }
    renderGhosts();
    ls("gdlast",String(Date.now()));
    if(window.__refreshLib)window.__refreshLib();
    status("آخر مزامنة: "+stamp()+" · "+local.length+" كتاب على هذا الجهاز"+(ghosts.length?" · "+ghosts.length+" في حسابك فقط":""));
  }catch(e){status(msgOf(e))}
  running=false;
}
window.__cloudSync=sync;
window.__cloudSchedule=function(){if(!signedIn())return;clearTimeout(timer);timer=setTimeout(sync,10000)};
window.__cloudDelete=function(m){
  if(!signedIn())return;
  (async function(){
    try{
      var files=await listFiles(),hn="b_"+await sha(m.id),f=files.filter(function(x){return x.name===hn})[0],lf=files.filter(function(x){return x.name==="library.json"})[0];
      if(f)await delFile(f.id);
      if(lf){var lib=await readLibrary(lf);lib.books=lib.books.filter(function(b){return b.id!==m.id});await putLibrary(lf,lib)}
    }catch(e){}
  })();
};
/* a file that matches a book from the account comes back with its progress and highlights */
window.__cloudPrefill=function(id){
  var g=ghostMeta[id];if(!g)return Promise.resolve(false);
  return window.__bookPut({id:g.id,name:g.name,at:g.at||Date.now(),pos:g.pos,chs:g.chs,split:g.split,hl:g.hl,src:g.src}).then(function(){
    delete ghostMeta[id];ghosts=ghosts.filter(function(x){return x.id!==id});renderGhosts();return true;
  }).catch(function(){return false});
};

/* ---------- restoring books from the account ---------- */
async function restoreOne(g,tag){
  if(!g.fileId){
    if(g.src&&window.__redownload){window.__redownload(g.src,g.name);return}
    throw new Error("ملف هذا الكتاب غير موجود في حسابك. أضفه من هاتفك وسيعود تقدمك.");
  }
  var blob=await downloadBook({id:g.fileId,size:g.fileSize},function(p){loading(true,"جارٍ استعادة "+(tag||"")+g.name.replace(/\.[^.]+$/,"")+" · "+Math.round(p*100)+"%")});
  await window.importFile(new File([blob],g.name,{type:blob.type||""}),{open:false});
}
async function restoreAll(){
  var list=ghosts.filter(function(g){return g.fileId}),tot=list.reduce(function(a,g){return a+g.fileSize},0);
  if(!list.length){if(window.toast)toast("لا توجد كتب قابلة للاستعادة");return}
  var done=0;
  try{
    for(var i=0;i<list.length;i++){await restoreOne(list[i],(i+1)+"/"+list.length+" · ");done++}
    loading(false);
    if(window.toast)toast("تمت استعادة "+done+" كتاب ("+mb(tot)+")");
  }catch(e){loading(false);if(window.toast)toast(msgOf(e))}
  if(window.__refreshLib)window.__refreshLib();
}

/* ---------- books in the account but not on this phone ---------- */
var gbox=mk("div","card");gbox.id="ghosts";gbox.style.cssText="display:none;margin-bottom:12px";
var ll=E("liblist");if(ll&&ll.parentNode)ll.parentNode.insertBefore(gbox,ll);
function renderGhosts(){
  gbox.innerHTML="";
  if(!ghosts.length){gbox.style.display="none";return}
  gbox.style.display="block";
  gbox.appendChild(mk("b","","كتب في حسابك وليست على هذا الجهاز ("+ghosts.length+")"));
  var rest=ghosts.filter(function(g){return g.fileId});
  if(rest.length){
    var tot=rest.reduce(function(a,g){return a+g.fileSize},0),ra=mk("button","cta","استعادة الكل ("+rest.length+" كتاب · "+mb(tot)+")");
    ra.style.margin="10px 0";ra.onclick=restoreAll;gbox.appendChild(ra);
  }
  gbox.appendChild(mk("p","o-note","يمكنك استعادة كتاب واحد، أو إضافة ملفه من هاتفك فيعود إليك مكانك في القراءة وتظليلاتك."));
  ghosts.forEach(function(g){
    var r=mk("div","od-f"),tx=mk("div","tx");
    tx.appendChild(mk("b","",g.name.replace(/\.[^.]+$/,"")));
    tx.appendChild(mk("small","",(g.pos&&g.pos.pct!=null?"وصلت إلى "+Math.round(g.pos.pct*100)+"%":"لم تبدأ بعد")+(g.fileId?" · "+mb(g.fileSize):"")));
    r.appendChild(tx);
    if(g.fileId||g.src){var b1=mk("button","p","استعادة");b1.onclick=function(){restoreOne(g).then(function(){loading(false);if(window.__refreshLib)window.__refreshLib()}).catch(function(e){loading(false);if(window.toast)toast(msgOf(e))})};r.appendChild(b1)}
    var b2=mk("button","","من هاتفي");
    b2.onclick=function(){if(AB&&AB.pickBooks){window.__pickCtx="lib";AB.pickBooks()}else{var fm=E("fileMany");if(fm)fm.click()}};
    r.appendChild(b2);
    gbox.appendChild(r);
  });
}

/* ---------- the account screen ---------- */
var V=E("accview");
function copy(t,b){
  var ok=function(){var o=b.textContent;b.textContent="تم النسخ ✓";setTimeout(function(){b.textContent=o},1600)};
  var fb=function(){var a=document.createElement("textarea");a.value=t;a.style.cssText="position:fixed;opacity:0";document.body.appendChild(a);a.select();try{document.execCommand("copy")}catch(e){}a.remove();ok()};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(ok).catch(fb);else fb();
}
function head(){
  var top=mk("div","top"),b=mk("button","ib");b.setAttribute("aria-label","رجوع");b.innerHTML='<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
  b.onclick=function(){showView("setview")};top.appendChild(b);top.appendChild(mk("h2","","الحساب"));return top;
}
function codeRow(label,val){
  var d=mk("div","");d.style.cssText="margin:8px 0";
  d.appendChild(mk("div","o-note",label));
  var c=mk("div","","");c.textContent=val;c.dir="ltr";
  c.style.cssText="font:13px monospace;word-break:break-all;background:var(--tint);padding:10px;border-radius:12px;margin:4px 0";
  d.appendChild(c);var b=mk("button","","نسخ");b.onclick=function(){copy(val,b)};d.appendChild(b);return d;
}
function render(){
  if(!V)return;
  V.innerHTML="";V.appendChild(head());
  if(!HAS){
    var c0=mk("div","card");c0.appendChild(mk("b","","غير متاح هنا"));
    c0.appendChild(mk("p","o-note","الحساب المرتبط بجوجل متاح حالياً في تطبيق أندرويد فقط."));V.appendChild(c0);return;
  }
  if(!signedIn()){
    var c1=mk("div","card");
    c1.appendChild(mk("b","","اربط حساب جوجل (Gmail)"));
    c1.appendChild(mk("p","o-note","يحفظ حسابك كتبك نفسها وتقدّمك وتظليلاتك في مساحة خاصة بتطبيقك داخل Google Drive الخاص بك، فتعود كلها إن حذفت التطبيق. لا يستطيع التطبيق رؤية ملفاتك الأخرى في Drive."));
    var bg=mk("button","cta","الدخول بحساب جوجل");
    bg.onclick=async function(){
      status("جارٍ الاتصال بجوجل…");
      try{await getToken(true);render();sync()}catch(e){status(authMsg(e))}
    };
    c1.appendChild(bg);V.appendChild(c1);
    var st=mk("div","o-note","");st.id="gds";V.appendChild(st);
    var c2=mk("div","card");c2.style.marginTop="14px";
    c2.appendChild(mk("b","","إعداد مرة واحدة على Google Cloud"));
    var ol=mk("div","o-note","");ol.style.whiteSpace="pre-line";
    ol.textContent="1) افتح console.cloud.google.com بحسابك وأنشئ مشروعاً جديداً (New Project).\n2) APIs & Services ← Library ← ابحث عن «Google Drive API» ← Enable.\n3) OAuth consent screen ← External ← اكتب اسم التطبيق وبريدك ← Save. ثم Add or remove scopes وأضف نطاق drive.appdata. ثم Test users وأضف بريدك. وفي النهاية اضغط «Publish app» حتى لا ينتهي الربط كل أسبوع.\n4) Credentials ← Create credentials ← OAuth client ID ← نوع التطبيق: Android، ثم الصق اسم الحزمة وبصمة SHA-1 أدناه ← Create.\n5) ارجع هنا واضغط «الدخول بحساب جوجل».";
    c2.appendChild(ol);
    c2.appendChild(codeRow("اسم الحزمة (Package name)",PKG));
    var sha1="";try{sha1=AB.signingSha1()}catch(e){}
    c2.appendChild(codeRow("بصمة SHA-1 لتطبيقك",sha1||"(تعذّر قراءتها)"));
    V.appendChild(c2);
    return;
  }
  var u=mk("div","card");
  u.appendChild(mk("b","","مرتبط بحساب جوجل"));
  u.appendChild(mk("p","o-note",ls("gdemail")||""));
  var sy=mk("button","cta","مزامنة الآن");sy.onclick=function(){sync()};u.appendChild(sy);
  var ra=mk("button","o-m","استعادة كل كتبي من الحساب");ra.onclick=function(){sync().then(restoreAll)};u.appendChild(ra);
  var so=mk("button","o-m","فك الربط على هذا الجهاز");so.onclick=function(){ls("gdon",null);ls("gdemail",null);tokenCache={t:"",exp:0};ghosts=[];ghostMeta={};renderGhosts();render()};u.appendChild(so);
  var dl=mk("button","o-m","حذف نسختي من Google Drive");dl.style.color="#e11d48";
  dl.onclick=async function(){
    if(!dl.dataset.c){dl.dataset.c=1;dl.textContent="اضغط مرة أخرى للتأكيد (لا يمكن التراجع)";setTimeout(function(){dl.dataset.c="";dl.textContent="حذف نسختي من Google Drive"},4000);return}
    try{status("جارٍ الحذف…");var fs=await listFiles();for(var i=0;i<fs.length;i++)await delFile(fs[i].id);ghosts=[];ghostMeta={};renderGhosts();status("تم حذف نسخة كتبك من حسابك.")}catch(e){status(msgOf(e))}
  };
  u.appendChild(dl);V.appendChild(u);
  var s2=mk("div","o-note","");s2.id="gds";V.appendChild(s2);
  if(ls("gdlast"))s2.textContent="آخر مزامنة: "+stamp();
}
var sv0=E("setview");
if(sv0){
  var cardS=sv0.querySelector(".card");
  if(cardS){
    var row2=mk("div","row2");row2.appendChild(mk("span","","الحساب (جوجل)"));
    var ga=mk("button","","فتح");ga.id="goAcc";ga.onclick=function(){render();showView("accview")};
    row2.appendChild(ga);cardS.appendChild(row2);
  }
}
/* library hint + empty-library restore button */
var ban=mk("div","card");ban.id="gdban";ban.style.cssText="display:none;margin-bottom:12px";
ban.appendChild(mk("b","","احمِ كتبك من الضياع"));
ban.appendChild(mk("p","o-note","اربط حساب جوجل ليحفظ كتبك وتقدّمك، فتعود إن حذفت التطبيق."));
var bb=mk("button","cta","ربط حساب جوجل");bb.onclick=function(){render();showView("accview")};ban.appendChild(bb);
if(ll&&ll.parentNode)ll.parentNode.insertBefore(ban,ll);
function updBanner(){
  if(!HAS||!window.__dbAll)return;
  window.__dbAll().then(function(a){ban.style.display=(!signedIn()&&a.length)?"block":"none"}).catch(function(){});
}
var gl=E("goLib");if(gl)gl.addEventListener("click",function(){setTimeout(updBanner,300)});
window.__bkRestoreStart=function(){render();showView("accview")};
window.__acctOpen=function(){render();showView("accview")};
if(HAS){setTimeout(updBanner,1500);if(signedIn())setTimeout(sync,3000)}
window.__gdTest={sync:sync,restoreAll:restoreAll,metaOf:metaOf};
})();
