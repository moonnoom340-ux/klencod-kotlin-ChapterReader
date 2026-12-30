/* © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved */
(function(){
var AB=window.AndroidBridge;
if(!AB||!AB.setReminder)return;                       /* Android app only */
var E=function(i){return document.getElementById(i)};
function mk(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!==undefined)e.innerHTML=html;return e}
function pad(n){n=+n||0;return (n<10?"0":"")+n}
var setv=E("setview"),card1=setv&&setv.querySelector(".card");
var rc=mk("div","card","<b>تذكير القراءة اليومي</b>"+
 '<div class="row2"><label for="rmon">تفعيل التذكير</label><input type="checkbox" id="rmon"></div>'+
 '<div class="row2"><span>الوقت</span><input type="time" id="rmt" value="20:00" style="font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink)"></div>'+
 '<p class="o-note" style="margin:6px 0 0">يصلك إشعار في هذا الوقت كل يوم يذكّرك بورد اليوم وبآخر كتاب قرأته.</p>');
rc.style.marginTop="14px";
if(setv){var after=card1?card1.nextSibling:null;setv.insertBefore(rc,after)}
var st0={};try{st0=JSON.parse(AB.reminderState())}catch(e){}
E("rmon").checked=!!st0.on;E("rmt").value=pad(st0.h==null?20:st0.h)+":"+pad(st0.m||0);
function applyRem(){var p=(E("rmt").value||"20:00").split(":");AB.setReminder(E("rmon").checked,+p[0]||0,+p[1]||0)}
E("rmon").onchange=function(){applyRem();if(E("rmon").checked&&window.toast)toast("سيصلك التذكير كل يوم في "+E("rmt").value)};
E("rmt").onchange=function(){if(E("rmon").checked)applyRem()};
})();
