/* © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved */
(function(){
var TD=new TextDecoder("utf-8");
var BLOCK={P:1,H1:1,H2:1,H3:1,H4:1,H5:1,H6:1,LI:1,BLOCKQUOTE:1,PRE:1,FIGCAPTION:1,DT:1,DD:1,TD:1,TH:1};
var SKIP={SCRIPT:1,STYLE:1,HEAD:1,SVG:1,IMG:1,IMAGE:1,AUDIO:1,VIDEO:1,CANVAS:1,NOSCRIPT:1,MATH:1};
var INL={B:1,STRONG:1,I:1,EM:1,U:1,SUP:1,SUB:1,MARK:1,SMALL:1};
var FRONT=/^(الغلاف|غلاف|حقوق الطبع|حقوق النشر|صفحة العنوان|cover|copyright|title page|contents|table of contents|toc|nav)\s*$/i;

function dec(s){
  return String(s).replace(/&#x([0-9a-f]+);/gi,function(_,h){return String.fromCodePoint(parseInt(h,16))})
    .replace(/&#(\d+);/g,function(_,d){return String.fromCodePoint(+d)})
    .replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&");
}
function stripTags(s){return dec(String(s).replace(/<[^>]*>/g," ")).replace(/\s+/g," ").trim()}
function attrs(tag){var o={},re=/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g,m;while((m=re.exec(tag)))o[m[1]]=m[3]!==undefined?m[3]:m[4];return o}
function dirname(p){var i=p.lastIndexOf("/");return i<0?"":p.slice(0,i+1)}
function resolve(base,href){
  href=String(href).split("#")[0];try{href=decodeURIComponent(href)}catch(e){}
  var out=[];(base+href).split("/").forEach(function(x){if(x==="..")out.pop();else if(x!=="."&&x!=="")out.push(x)});
  return out.join("/");
}

/* ---- tiny ZIP reader (central directory + deflate-raw) ---- */
function readZip(buf){
  var dv=new DataView(buf),u8=new Uint8Array(buf),e=-1,i;
  for(i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-65557);i--){if(dv.getUint32(i,true)===0x06054b50){e=i;break}}
  if(e<0)throw new Error("zip");
  var n=dv.getUint16(e+10,true),p=dv.getUint32(e+16,true),files={};
  for(var k=0;k<n;k++){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    var method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),usize=dv.getUint32(p+24,true),
      nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
    files[TD.decode(u8.subarray(p+46,p+46+nl))]={method:method,csize:csize,usize:usize,lo:lo};
    p+=46+nl+xl+cl;
  }
  return files;
}
async function entryBytes(buf,f){
  var dv=new DataView(buf),nl=dv.getUint16(f.lo+26,true),xl=dv.getUint16(f.lo+28,true),start=f.lo+30+nl+xl;
  var data=new Uint8Array(buf,start,f.csize);
  if(f.method===0)return data;
  var stream=new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* ---- HTML chapter → clean blocks ---- */
function hasBlock(el){return !!el.querySelector("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,div,table,ul,ol,section,article,dt,dd")}
function copyInline(src,dst){
  src.childNodes.forEach(function(c){
    if(c.nodeType===3){var t=c.nodeValue.replace(/\s+/g," ");if(t)dst.appendChild(document.createTextNode(t))}
    else if(c.nodeType===1){
      var tg=c.tagName.toUpperCase();
      if(SKIP[tg])return;
      if(tg==="BR"){dst.appendChild(document.createElement("br"));return}
      if(INL[tg]){var e=document.createElement(tg.toLowerCase());copyInline(c,e);dst.appendChild(e)}
      else copyInline(c,dst);
    }
  });
}
function addBlock(el,tg,out){
  var t=/^H[1-2]$/.test(tg)?"h2":/^H[3-6]$/.test(tg)?"h3":"p",n=document.createElement(t);
  n.dir="auto";copyInline(el,n);
  if(!(n.textContent||"").replace(/\s+/g,"").length)return;
  var f=n.firstChild,l=n.lastChild;
  if(f&&f.nodeType===3)f.nodeValue=f.nodeValue.replace(/^\s+/,"");
  if(l&&l.nodeType===3)l.nodeValue=l.nodeValue.replace(/\s+$/,"");
  out.push({node:n,kind:null});
}
function walk(root,out){
  root.childNodes.forEach(function(c){
    if(c.nodeType===3){
      var t=c.nodeValue.trim();
      if(t&&!/^(UL|OL|TABLE|TBODY|TR)$/.test((root.tagName||"").toUpperCase())){var p=document.createElement("p");p.dir="auto";p.textContent=t;out.push({node:p,kind:null})}
      return;
    }
    if(c.nodeType!==1)return;
    var tg=c.tagName.toUpperCase();
    if(SKIP[tg])return;
    if(BLOCK[tg]){if(tg==="BLOCKQUOTE"&&hasBlock(c))walk(c,out);else addBlock(c,tg,out);return}
    if(!hasBlock(c))addBlock(c,"P",out);else walk(c,out);
  });
}
function extract(html,out){
  var doc=new DOMParser().parseFromString(html,"text/html");
  if(doc&&doc.body)walk(doc.body,out);
}

/* ---- the whole book ---- */
async function parseEpub(buf,progress){
  var zip=readZip(buf);
  async function text(name){var f=zip[name];return f?TD.decode(await entryBytes(buf,f)):null}
  var cont=await text("META-INF/container.xml");if(!cont)throw new Error("container");
  var rf=/<rootfile\b[^>]*>/i.exec(cont);if(!rf)throw new Error("rootfile");
  var opfPath=attrs(rf[0])["full-path"],opf=await text(opfPath);if(!opf)throw new Error("opf");
  var base=dirname(opfPath),man={},list=[];
  (opf.match(/<item\b[^>]*>/gi)||[]).forEach(function(t){var a=attrs(t);if(a.id){man[a.id]={href:resolve(base,a.href||""),type:a["media-type"]||"",props:a.properties||""};list.push(man[a.id])}});
  var spine=[];
  (opf.match(/<itemref\b[^>]*>/gi)||[]).forEach(function(t){var a=attrs(t);if(a.idref&&man[a.idref])spine.push(man[a.idref])});
  spine=spine.filter(function(x){return /html/i.test(x.type)&&zip[x.href]});
  if(!spine.length)throw new Error("spine");

  /* table of contents: EPUB3 nav, else NCX */
  var toc=[],mm;
  var navItem=list.filter(function(x){return /\bnav\b/.test(x.props)})[0];
  if(navItem&&zip[navItem.href]){
    var nt=await text(navItem.href),nb=dirname(navItem.href);
    var nm=/<nav\b[^>]*epub:type\s*=\s*["'][^"']*toc[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i.exec(nt),seg=nm?nm[1]:nt,re=/<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    while((mm=re.exec(seg))){var a=attrs(mm[1]);if(a.href)toc.push({href:resolve(nb,a.href),t:stripTags(mm[2])})}
  }
  if(!toc.length){
    var ncx=list.filter(function(x){return /ncx/i.test(x.type)})[0];
    if(ncx&&zip[ncx.href]){
      var xt=await text(ncx.href),xb=dirname(ncx.href),re2=/<navLabel\b[^>]*>\s*<text\b[^>]*>([\s\S]*?)<\/text>\s*<\/navLabel>\s*<content\b([^>]*)>/gi;
      while((mm=re2.exec(xt))){var a2=attrs(mm[2]);if(a2.src)toc.push({href:resolve(xb,a2.src),t:stripTags(mm[1])})}
    }
  }

  var items=[],docStart=[];
  for(var d=0;d<spine.length;d++){
    if(progress)progress(d+1,spine.length);
    var html=await text(spine[d].href),start=items.length;
    if(html)extract(html,items);
    docStart.push(items.length>start?start:-1);
    if(d%4===3)await new Promise(function(r){setTimeout(r,0)});
  }
  var hrefDoc={},byDoc={};
  spine.forEach(function(s,i){hrefDoc[s.href]=i});
  toc.forEach(function(e){var di=hrefDoc[e.href];if(di===undefined||docStart[di]<0||byDoc[di]!==undefined)return;byDoc[di]=e.t});
  var starts=Object.keys(byDoc).map(Number).sort(function(a,b){return a-b}).map(function(di){
    var t=byDoc[di]||"فصل";
    return{u:docStart[di],t:t,plain:(window.kindOf&&kindOf(t)==="plain")||FRONT.test(t)};
  });
  var tm=/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf);
  return{items:items,starts:starts,title:tm?stripTags(tm[1]):""};
}
window.openEpub=function(f,name){
  if(typeof DecompressionStream==="undefined"){fail("نظام هاتفك لا يدعم قراءة EPUB. حدّث تطبيق Android System WebView (أو Safari) ثم أعد المحاولة.");return}
  f.arrayBuffer().then(function(buf){return parseEpub(buf,function(i,n){loading(true,"جارٍ قراءة الكتاب "+i+" / "+n)})}).then(function(r){
    if(!r.items.length)throw new Error("empty");
    loadBook({type:"text",items:r.items,starts:r.starts,name:name});
  }).catch(function(){fail("تعذّر قراءة ملف EPUB هذا. قد يكون محمياً بقفل النشر (DRM).")});
};
window.__epubTest={parseEpub:parseEpub,readZip:readZip};
})();
