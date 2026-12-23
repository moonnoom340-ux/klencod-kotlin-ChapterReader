/* © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved */
(function(){
var AB=window.AndroidBridge;
if(!AB||!AB.backupFolder)return;                       /* Android app only */
var CH=786432,running=false,timer=0,LS=null;
try{LS=window.localStorage}catch(e){}
function ls(k,v){try{if(v===undefined)return LS.getItem(k);LS.setItem(k,v)}catch(e){}return null}
var E=function(i){return document.getElementById(i)};
function mk(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!==undefined)e.innerHTML=html;return e}
function pad(n){n=+n||0;return (n<10?"0":"")+n}
function enabled(){return !!AB.backupFolder()&&ls("bkauto")!=="0"}
function setStatus(t){var e=E("bks");if(e)e.textContent=t||""}
function stamp(){var d=new Date(+ls("bklast")||Date.now());return pad(d.getDate())+"/"+pad(d.getMonth()+1)+" "+pad(d.getHours())+":"+pad(d.getMinutes())}

/* ---------- settings: backup + reminder ---------- */
var setv=E("setview"),card1=setv&&setv.querySelector(".card");
var bc=mk("div","card","<b>النسخة الاحتياطية</b>"+
 '<p class="o-note" style="margin:6px 0 4px">يحفظ التطبيق كتبك وتقدّمك وتظليلاتك في مجلد تختاره على هاتفك، فتبقى هناك حتى لو حذفت التطبيق. الأفضل إنشاء مجلد جديد (مثلاً: قارئ_الفصول) من نافذة الاختيار.</p>'+
 '<div class="row2"><span>المجلد</span><b id="bkn">لم يُحدَّد</b></div>'+
 '<div class="row2"><label for="bkauto">نسخ تلقائي</label><input type="checkbox" id="bkauto"></div>'+
 '<div class="sg" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button id="bkpick">اختيار المجلد</button><button id="bknow">نسخ الآن</button><button id="bkrest">استعادة</button></div>'+
 '<div id="bks" class="o-note" style="margin:8px 0 0"></div>');
bc.style.marginTop="14px";
var rc=mk("div","card","<b>تذكير القراءة اليومي</b>"+
 '<div class="row2"><label for="rmon">تفعيل التذكير</label><input type="checkbox" id="rmon"></div>'+
 '<div class="row2"><span>الوقت</span><input type="time" id="rmt" value="20:00" style="font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink)"></div>'+
 '<p class="o-note" style="margin:6px 0 0">يصلك إشعار في هذا الوقت كل يوم يذكّرك بورد اليوم وبآخر كتاب قرأته.</p>');
rc.style.marginTop="14px";
if(setv){
  var after=card1?card1.nextSibling:null;
  setv.insertBefore(rc,after);setv.insertBefore(bc,after);
}

/* reminder */
var st0={};try{st0=JSON.parse(AB.reminderState())}catch(e){}
E("rmon").checked=!!st0.on;E("rmt").value=pad(st0.h==null?20:st0.h)+":"+pad(st0.m||0);
function applyRem(){var p=(E("rmt").value||"20:00").split(":");AB.setReminder(E("rmon").checked,+p[0]||0,+p[1]||0)}
E("rmon").onchange=function(){applyRem();if(E("rmon").checked&&window.toast)toast("سيصلك التذكير كل يوم في "+E("rmt").value)};
E("rmt").onchange=function(){if(E("rmon").checked)applyRem()};

/* ---------- copying books to the folder ---------- */
function b64(blob){
  return blob.arrayBuffer().then(function(buf){
    var u8=new Uint8Array(buf),s="",i;
    for(i=0;i<u8.length;i+=32768)s+=String.fromCharCode.apply(null,u8.subarray(i,i+32768));
    return btoa(s);
  });
}
function tick(){return new Promise(function(r){setTimeout(r,0)})}
function sizeOf(id){return +id.slice(id.lastIndexOf("|")+1)}
function fname(b){return sizeOf(b.id)+"_"+b.name}
async function writeBlob(name,blob,meta,onp){
  if(!AB.backupBegin(name,!!meta))throw new Error("begin");
  for(var o=0;o<blob.size;o+=CH){
    var s=await b64(blob.slice(o,o+CH));
    if(!AB.backupChunk(s)){AB.backupEnd();throw new Error("chunk")}
    if(onp)onp(o/Math.max(1,blob.size));
    await tick();
  }
  AB.backupEnd();
}
async function sync(){
  if(running||!enabled())return;
  running=true;setStatus("جارٍ النسخ الاحتياطي…");
  try{
    var books=await window.__dbAll(),n=books.length,i;
    for(i=0;i<n;i++){
      var b=books[i],fn=fname(b);
      if(AB.backupHas(fn,sizeOf(b.id)))continue;
      var blob=await window.__fileBlob(b.id);if(!blob)continue;
      var k=i;
      await writeBlob(fn,blob,false,function(p){setStatus("جارٍ النسخ… كتاب "+(k+1)+" من "+n+" · "+Math.round(p*100)+"%")});
    }
    var meta=JSON.stringify({v:1,saved:Date.now(),books:books.map(function(b){return{id:b.id,name:b.name,at:b.at,pos:b.pos,chs:b.chs,split:b.split,hl:b.hl}})});
    await writeBlob("library.json",new Blob([meta]),true);
    ls("bklast",String(Date.now()));
    setStatus("آخر نسخة: "+stamp()+" · "+n+" كتاب");
  }catch(e){
    setStatus("تعذّر النسخ الاحتياطي. تأكد أن المجلد موجود وأن هناك مساحة كافية.");
  }
  running=false;
}
window.__bkSync=sync;
window.__bkSchedule=function(){if(!enabled())return;clearTimeout(timer);timer=setTimeout(sync,12000)};
window.__bkDelete=function(m){if(!AB.backupFolder())return;try{AB.backupDelete(sizeOf(m.id)+"_"+m.name)}catch(e){}};

/* ---------- restoring ---------- */
function restore(){
  var list=[];try{list=JSON.parse(AB.backupList())}catch(e){}
  list=list.filter(function(it){return /\.(pdf|docx|txt|md|epub)$/i.test(it.n)});
  if(!list.length){if(window.toast)toast("لا توجد كتب في هذا المجلد");return}
  list.forEach(function(it){var m=/^(\d+)_([\s\S]*)$/.exec(it.n);if(m)it.n=m[2];it.c="restore"});
  var meta=AB.backupReadMeta();
  try{window.__restoreMeta=meta?JSON.parse(meta):null}catch(e){window.__restoreMeta=null}
  window.onNativePicked(list);
}
window.__bkRestoreStart=function(){
  if(AB.backupFolder())restore();else{window.__restoreAfterPick=true;AB.chooseBackupFolder()}
};
window.onBackupFolder=function(){
  refreshUi();
  if(window.__restoreAfterPick){window.__restoreAfterPick=false;restore();return}
  if(window.toast)toast("تم اختيار مجلد النسخة الاحتياطية");
  ls("bkauto","1");refreshUi();
  setTimeout(sync,800);
};

/* ---------- ui wiring ---------- */
function refreshUi(){
  var f=AB.backupFolder();
  E("bkn").textContent=f||"لم يُحدَّد";
  E("bkauto").checked=ls("bkauto")!=="0";
  E("bknow").disabled=!f;
  if(f&&ls("bklast"))setStatus("آخر نسخة: "+stamp());
  updBanner();
}
E("bkpick").onclick=function(){AB.chooseBackupFolder()};
E("bknow").onclick=function(){sync()};
E("bkrest").onclick=function(){window.__bkRestoreStart()};
E("bkauto").onchange=function(){ls("bkauto",E("bkauto").checked?"1":"0");if(E("bkauto").checked)sync()};

var ban=mk("div","card",'<b>احمِ كتبك من الضياع</b><p class="o-note" style="margin:6px 0 10px">إن حذفت التطبيق فستضيع الكتب. اختر مجلداً ليحفظ فيه التطبيق نسخة من كتبك وتقدّمك تلقائياً.</p><button class="cta" id="bkban">تفعيل النسخ الاحتياطي</button>');
ban.id="bkbanner";ban.style.cssText="display:none;margin-bottom:12px";
var ll=E("liblist");if(ll&&ll.parentNode)ll.parentNode.insertBefore(ban,ll);
ban.querySelector("button").onclick=function(){AB.chooseBackupFolder()};
function updBanner(){
  if(!window.__dbAll)return;
  window.__dbAll().then(function(a){ban.style.display=(!AB.backupFolder()&&a.length)?"block":"none"}).catch(function(){});
}
var gl=E("goLib");if(gl)gl.addEventListener("click",function(){setTimeout(updBanner,300)});
var gs=E("goSet");if(gs)gs.addEventListener("click",function(){setTimeout(refreshUi,100)});
setTimeout(refreshUi,1500);
window.__bkTest={sync:sync,restore:restore,fname:fname};
})();
