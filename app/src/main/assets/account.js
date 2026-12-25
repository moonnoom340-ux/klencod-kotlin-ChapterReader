/* © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved */
(function(){
var LS=null;try{LS=window.localStorage}catch(e){}
function ls(k,v){try{if(v===undefined)return LS.getItem(k);if(v===null)LS.removeItem(k);else LS.setItem(k,v)}catch(e){}return null}
var E=function(i){return document.getElementById(i)};
function mk(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function pad(n){return (n<10?"0":"")+n}
var running=false,timer=0,ghosts=[],ghostMap={};

/* ---------- configuration (pasted once from the Firebase console) ---------- */
function cfg(){try{return JSON.parse(ls("fbcfg"))}catch(e){return null}}
function parseConfig(t){
  t=String(t||"");
  var k=/apiKey["']?\s*[:=]\s*["']([^"']+)["']/.exec(t),p=/projectId["']?\s*[:=]\s*["']([^"']+)["']/.exec(t);
  return k&&p?{apiKey:k[1],projectId:p[1]}:null;
}
function tok(){try{return JSON.parse(ls("fbtok"))}catch(e){return null}}
function signedIn(){return !!(cfg()&&tok())}

/* ---------- Firebase Auth (REST) ---------- */
var AM={EMAIL_EXISTS:"هذا البريد مسجّل من قبل. جرّب تسجيل الدخول.",INVALID_LOGIN_CREDENTIALS:"البريد أو كلمة المرور غير صحيحة.",INVALID_PASSWORD:"كلمة المرور غير صحيحة.",EMAIL_NOT_FOUND:"لا يوجد حساب بهذا البريد.",WEAK_PASSWORD:"كلمة المرور ضعيفة. استعمل 6 أحرف أو أكثر.",INVALID_EMAIL:"البريد الإلكتروني غير صحيح.",MISSING_PASSWORD:"اكتب كلمة المرور.",TOO_MANY_ATTEMPTS_TRY_LATER:"محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.",OPERATION_NOT_ALLOWED:"فعّل «البريد وكلمة المرور» من Authentication في Firebase.",CONFIGURATION_NOT_FOUND:"إعدادات Firebase غير صحيحة أو لم تفعّل Authentication.",API_KEY_INVALID:"مفتاح Firebase (apiKey) غير صحيح.",PERMISSION_DENIED:"الوصول مرفوض. تأكد من نشر قواعد Firestore كما في الخطوات.",NOT_FOUND:"أنشئ قاعدة بيانات Firestore من لوحة Firebase.",UNAUTHENTICATED:"انتهت الجلسة. سجّل الدخول من جديد.",NOT_SIGNED_IN:"سجّل الدخول أولاً.",TOKEN_EXPIRED:"انتهت الجلسة. سجّل الدخول من جديد.",USER_DISABLED:"هذا الحساب موقوف."};
function arMsg(e){var c=String(e&&e.message||e);return AM[c]||("تعذّر الاتصال ("+c+"). تحقق من الإنترنت.")}
function errCode(j){var m=(j&&j.error&&(j.error.status&&j.error.status!=="INVALID_ARGUMENT"?j.error.status:j.error.message))||"";return String(m).split(/[ :]/)[0]||"UNKNOWN"}
function saveTok(j){
  var old=tok()||{},t={idToken:j.idToken||j.id_token,refreshToken:j.refreshToken||j.refresh_token,uid:j.localId||j.user_id||old.uid,email:j.email||old.email||"",exp:Date.now()+(+(j.expiresIn||j.expires_in)||3600)*1000-60000};
  ls("fbtok",JSON.stringify(t));return t;
}
async function authCall(ep,body){
  var r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:"+ep+"?key="+cfg().apiKey,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  var j={};try{j=await r.json()}catch(e){}
  if(!r.ok)throw new Error(errCode(j));
  return j;
}
async function ensureToken(){
  var t=tok();if(!t)throw new Error("NOT_SIGNED_IN");
  if(Date.now()<t.exp)return t;
  var r=await fetch("https://securetoken.googleapis.com/v1/token?key="+cfg().apiKey,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=refresh_token&refresh_token="+encodeURIComponent(t.refreshToken)});
  var j={};try{j=await r.json()}catch(e){}
  if(!r.ok)throw new Error(errCode(j));
  return saveTok(j);
}

/* ---------- Firestore (REST) ---------- */
function base(){return "https://firestore.googleapis.com/v1/projects/"+cfg().projectId+"/databases/(default)/documents"}
async function fsCall(method,path,body){
  var t=await ensureToken();
  var r=await fetch(base()+path,{method:method,headers:{"Authorization":"Bearer "+t.idToken,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  var j={};try{j=await r.json()}catch(e){}
  if(!r.ok)throw new Error(errCode(j));
  return j;
}
function sha(s){
  if(window.crypto&&crypto.subtle&&window.TextEncoder)return crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)).then(function(b){return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,"0")}).join("").slice(0,32)});
  var h=5381,i;for(i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return Promise.resolve("h"+h);
}
function J(o){return o?JSON.stringify(o):""}
function toFields(b){
  var hl=J(b.hl);
  if(hl.length>800000){var h2=JSON.parse(hl);h2.ink={};hl=JSON.stringify(h2)}   /* keep text highlights only if too big */
  return{id:{stringValue:b.id},name:{stringValue:b.name},at:{integerValue:String(b.at||0)},chs:{integerValue:String(b.chs||0)},pos:{stringValue:J(b.pos)},split:{stringValue:J(b.split)},hl:{stringValue:hl},src:{stringValue:J(b.src)}};
}
function fromDoc(d){
  var f=d.fields||{};
  function s(k){return f[k]&&f[k].stringValue||""}
  function n(k){return f[k]?+(f[k].integerValue||0):0}
  function p(k){try{return s(k)?JSON.parse(s(k)):null}catch(e){return null}}
  return{id:s("id"),name:s("name"),at:n("at"),chs:n("chs"),pos:p("pos"),split:p("split"),hl:p("hl"),src:p("src")};
}
async function cloudList(){
  var out=[],pt="",t=tok(),j;
  do{
    j=await fsCall("GET","/users/"+t.uid+"/books?pageSize=300"+(pt?"&pageToken="+encodeURIComponent(pt):""));
    (j.documents||[]).forEach(function(d){var b=fromDoc(d);if(b.id)out.push(b)});
    pt=j.nextPageToken||"";
  }while(pt);
  return out;
}
async function cloudPut(b){
  var t=tok(),id=await sha(b.id);
  await fsCall("PATCH","/users/"+t.uid+"/books/"+id,{fields:toFields(b)});
}

/* ---------- syncing ---------- */
function status(t){var e=E("acs");if(e)e.textContent=t||""}
function stamp(){var d=new Date(+ls("fblast")||Date.now());return pad(d.getDate())+"/"+pad(d.getMonth()+1)+" "+pad(d.getHours())+":"+pad(d.getMinutes())}
async function sync(){
  if(running||!signedIn())return;
  running=true;status("جارٍ المزامنة…");
  try{
    var cloud=await cloudList(),local=await window.__dbAll(),cm={},lm={},down=0,up=0,i;
    cloud.forEach(function(c){cm[c.id]=c});local.forEach(function(l){lm[l.id]=l});
    for(i=0;i<local.length;i++){
      var l=local[i],c=cm[l.id];
      if(!c||(l.at||0)>(c.at||0)){await cloudPut(l);up++}
      else if((c.at||0)>(l.at||0)){
        var rec=await window.__bookGet(l.id);
        if(rec){rec.pos=c.pos||rec.pos;rec.split=c.split||rec.split;rec.hl=c.hl||rec.hl;rec.chs=c.chs||rec.chs;rec.at=c.at;rec.src=rec.src||c.src;await window.__bookPut(rec);down++}
      }
    }
    ghosts=cloud.filter(function(c){return !lm[c.id]});
    ghostMap={};ghosts.forEach(function(g){ghostMap[g.id]=g});
    renderGhosts();
    ls("fblast",String(Date.now()));
    if(down&&window.__refreshLib)window.__refreshLib();
    status("آخر مزامنة: "+stamp()+" · "+local.length+" كتاب على هذا الجهاز"+(ghosts.length?" · "+ghosts.length+" في حسابك فقط":""));
  }catch(e){status("تعذّرت المزامنة: "+arMsg(e))}
  running=false;
}
window.__cloudSync=sync;
window.__cloudSchedule=function(){if(!signedIn())return;clearTimeout(timer);timer=setTimeout(sync,8000)};
window.__cloudDelete=function(m){
  if(!signedIn())return;
  var t=tok();
  sha(m.id).then(function(id){return fsCall("DELETE","/users/"+t.uid+"/books/"+id)}).catch(function(){});
};
/* a file that matches a book from the account comes back with its progress and highlights */
window.__cloudPrefill=function(id){
  var g=ghostMap[id];if(!g)return Promise.resolve(false);
  return window.__bookPut({id:g.id,name:g.name,at:g.at||Date.now(),pos:g.pos,chs:g.chs,split:g.split,hl:g.hl,src:g.src}).then(function(){
    delete ghostMap[id];ghosts=ghosts.filter(function(x){return x.id!==id});renderGhosts();return true;
  }).catch(function(){return false});
};

/* ---------- books that are in the account but not on this phone ---------- */
var gbox=mk("div","card");gbox.id="ghosts";gbox.style.cssText="display:none;margin-bottom:12px";
var ll=E("liblist");if(ll&&ll.parentNode)ll.parentNode.insertBefore(gbox,ll);
function renderGhosts(){
  gbox.innerHTML="";
  if(!ghosts.length){gbox.style.display="none";return}
  gbox.style.display="block";
  gbox.appendChild(mk("b","","كتب في حسابك وليست على هذا الجهاز ("+ghosts.length+")"));
  gbox.appendChild(mk("p","o-note","أضف الملف نفسه (بالاسم نفسه) وسيعود إليك مكانك في القراءة وتظليلاتك تلقائياً."));
  ghosts.forEach(function(g){
    var r=mk("div","od-f"),tx=mk("div","tx");
    tx.appendChild(mk("b","",g.name.replace(/\.[^.]+$/,"")));
    tx.appendChild(mk("small","",g.pos&&g.pos.pct!=null?"وصلت إلى "+Math.round(g.pos.pct*100)+"%":"لم تبدأ بعد"));
    r.appendChild(tx);
    if(g.src&&window.__redownload){var b1=mk("button","p","تحميل");b1.onclick=function(){window.__redownload(g.src,g.name)};r.appendChild(b1)}
    var b2=mk("button","","من هاتفي");
    b2.onclick=function(){
      if(window.AndroidBridge&&window.AndroidBridge.pickBooks){window.__pickCtx="lib";window.AndroidBridge.pickBooks()}
      else{var fm=E("fileMany");if(fm)fm.click()}
    };
    r.appendChild(b2);
    var b3=mk("button","","✕");b3.setAttribute("aria-label","حذف من الحساب");
    b3.onclick=function(){
      if(!b3.dataset.c){b3.dataset.c=1;b3.textContent="تأكيد؟";setTimeout(function(){b3.dataset.c="";b3.textContent="✕"},3000);return}
      window.__cloudDelete(g);ghosts=ghosts.filter(function(x){return x.id!==g.id});delete ghostMap[g.id];renderGhosts();
    };
    r.appendChild(b3);
    gbox.appendChild(r);
  });
}

/* ---------- the account screen ---------- */
var V=E("accview");
var RULES="rules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /users/{uid}/{document=**} {\n      allow read, write: if request.auth != null && request.auth.uid == uid;\n    }\n  }\n}";
function copy(t,b){
  var ok=function(){var o=b.textContent;b.textContent="تم النسخ ✓";setTimeout(function(){b.textContent=o},1600)};
  var fb=function(){var a=document.createElement("textarea");a.value=t;a.style.cssText="position:fixed;opacity:0";document.body.appendChild(a);a.select();try{document.execCommand("copy")}catch(e){}a.remove();ok()};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(ok).catch(fb);else fb();
}
function head(){
  var top=mk("div","top"),b=mk("button","ib");b.setAttribute("aria-label","رجوع");b.innerHTML='<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
  b.onclick=function(){showView("setview")};top.appendChild(b);top.appendChild(mk("h2","","الحساب والمزامنة"));return top;
}
function field(type,ph,id,ltr){
  var i=document.createElement("input");i.type=type;i.placeholder=ph;i.id=id;i.autocomplete=type==="password"?"current-password":"email";
  i.style.cssText="width:100%;margin:6px 0;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);font:inherit"+(ltr?";direction:ltr;text-align:left":"");
  return i;
}
function render(){
  if(!V)return;
  V.innerHTML="";V.appendChild(head());
  var c=cfg(),t=tok();
  if(!c){
    var card=mk("div","card");
    card.appendChild(mk("b","","الخطوة الأولى: إعداد الخدمة (مرة واحدة)"));
    var ol=mk("div","o-note");
    ol.style.whiteSpace="pre-line";
    ol.textContent="1) افتح console.firebase.google.com بحسابك في جوجل واضغط «Create a project» (يمكنك إيقاف Analytics).\n2) من القائمة: Build ← Authentication ← Get started ← Email/Password ← فعّلها.\n3) Build ← Firestore Database ← Create database ← اختر أقرب موقع ← «Production mode». ثم افتح تبويب Rules والصق القواعد أدناه واضغط Publish.\n4) من ⚙ Project settings ← Your apps ← أيقونة الويب </> ← سجّل تطبيقاً ← انسخ الجزء الذي فيه firebaseConfig والصقه في الخانة أدناه.";
    card.appendChild(ol);
    var rb=mk("button","o-m","نسخ قواعد Firestore");rb.onclick=function(){copy(RULES,rb)};card.appendChild(rb);
    var ta=document.createElement("textarea");ta.id="acc-cfg";ta.rows=6;ta.dir="ltr";ta.placeholder='const firebaseConfig = {\n  apiKey: "...",\n  projectId: "...",\n  ...\n};';
    ta.style.cssText="width:100%;margin:6px 0;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);font:13px monospace";
    card.appendChild(ta);
    var sv=mk("button","cta","حفظ الإعدادات");
    sv.onclick=function(){
      var p=parseConfig(ta.value);
      if(!p){status("لم أجد apiKey وprojectId في النص. الصق الجزء الذي فيه firebaseConfig كاملاً.");return}
      ls("fbcfg",JSON.stringify(p));render();
    };
    card.appendChild(sv);
    V.appendChild(card);
    V.appendChild(mk("div","o-note","")).id="acs";
    return;
  }
  if(!t){
    var f=mk("div","card");
    f.appendChild(mk("b","","تسجيل الدخول أو إنشاء حساب"));
    f.appendChild(mk("p","o-note","يحفظ حسابك قائمة كتبك ومكانك في القراءة وتظليلاتك وتقسيماتك. (ملفات الكتب نفسها لا تُرفع.)"));
    var em=field("email","البريد الإلكتروني","acc-email",true),pw=field("password","كلمة المرور (6 أحرف على الأقل)","acc-pass",true);
    f.appendChild(em);f.appendChild(pw);
    var row=mk("div","");row.style.cssText="display:flex;gap:8px;margin-top:8px";
    var bi=mk("button","cta","دخول"),bs=mk("button","","إنشاء حساب");bi.style.flex="1";bs.style.flex="1";
    async function go(kind){
      var e=em.value.trim(),p=pw.value;
      if(!e||!p){status("اكتب البريد وكلمة المرور.");return}
      status("جارٍ الاتصال…");
      try{
        var j=await authCall(kind==="up"?"signUp":"signInWithPassword",{email:e,password:p,returnSecureToken:true});
        saveTok(j);status("");render();sync();
      }catch(x){status(arMsg(x))}
    }
    bi.onclick=function(){go("in")};bs.onclick=function(){go("up")};
    row.appendChild(bi);row.appendChild(bs);f.appendChild(row);
    var fg=mk("button","o-m","نسيت كلمة المرور");
    fg.onclick=async function(){
      var e=em.value.trim();if(!e){status("اكتب بريدك أولاً.");return}
      try{await authCall("sendOobCode",{requestType:"PASSWORD_RESET",email:e});status("أرسلنا رابط استعادة كلمة المرور إلى بريدك.")}catch(x){status(arMsg(x))}
    };
    f.appendChild(fg);
    V.appendChild(f);
    var rs=mk("button","o-m","إعادة ضبط إعدادات Firebase");rs.onclick=function(){ls("fbcfg",null);render()};V.appendChild(rs);
    var st=mk("div","o-note","");st.id="acs";V.appendChild(st);
    return;
  }
  var u=mk("div","card");
  u.appendChild(mk("b","","أنت مسجّل الدخول"));
  u.appendChild(mk("p","o-note",t.email||""));
  var sy=mk("button","cta","مزامنة الآن");sy.onclick=function(){sync()};u.appendChild(sy);
  var so=mk("button","o-m","تسجيل الخروج");so.onclick=function(){ls("fbtok",null);ghosts=[];ghostMap={};renderGhosts();render()};u.appendChild(so);
  var dl=mk("button","o-m","حذف حسابي وبياناتي من السحابة");
  dl.style.color="#e11d48";
  dl.onclick=async function(){
    if(!dl.dataset.c){dl.dataset.c=1;dl.textContent="اضغط مرة أخرى للتأكيد (لا يمكن التراجع)";setTimeout(function(){dl.dataset.c="";dl.textContent="حذف حسابي وبياناتي من السحابة"},4000);return}
    try{
      status("جارٍ الحذف…");
      var list=await cloudList();
      for(var i=0;i<list.length;i++){var id=await sha(list[i].id);await fsCall("DELETE","/users/"+tok().uid+"/books/"+id)}
      var tk=await ensureToken();await authCall("delete",{idToken:tk.idToken});
      ls("fbtok",null);ghosts=[];ghostMap={};renderGhosts();render();status("تم حذف الحساب وبياناته.");
    }catch(x){status(arMsg(x))}
  };
  u.appendChild(dl);
  V.appendChild(u);
  var s2=mk("div","o-note","");s2.id="acs";V.appendChild(s2);
  if(ls("fblast"))s2.textContent="آخر مزامنة: "+stamp();
}
var gs=E("goSet"),sv0=E("setview");
if(sv0){
  var cardS=sv0.querySelector(".card");
  if(cardS){
    var row2=mk("div","row2");row2.appendChild(mk("span","","الحساب والمزامنة"));
    var ga=mk("button","","فتح");ga.id="goAcc";ga.onclick=function(){render();showView("accview")};
    row2.appendChild(ga);cardS.appendChild(row2);
  }
}
window.__acctOpen=function(){render();showView("accview")};
if(signedIn())setTimeout(sync,2500);
window.__acctTest={parseConfig:parseConfig,toFields:toFields,fromDoc:fromDoc,sync:sync,render:render};
})();
