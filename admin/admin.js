(function(){
'use strict';
var KEY='mapanel-pw', SES='mapanel-s', COLORS=['var(--s1)','var(--s2)','var(--s3)','var(--s4)','var(--s5)'];
var APP_ORDER=['6760704475','6826683851','6824279128','6830566861','6834295057'];
var ICON={'6760704475':'ak','6826683851':'ms','6824279128':'hb','6830566861':'gk','6834295057':'kd'};
var $=function(s){return document.querySelector(s)};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var nf=new Intl.NumberFormat('tr-TR');
var cn;try{cn=new Intl.DisplayNames(['tr'],{type:'region'})}catch(e){}
function country(cc){if(!cc)return '?';try{return (cn&&cn.of(cc.toUpperCase()))||cc}catch(e){return cc}}
var D=null, state={days:0,app:'',metric:'dl'}, LOG=[], log={kind:'first',cc:'',n:50};

/* ---------- şifre çözme ---------- */
function b64(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}
async function deriveKey(env,pw){
  var base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:b64(env.salt),iterations:env.iter,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
}
async function decrypt(env,key){
  var raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(env.iv)},key,b64(env.ct));
  var ds=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(ds).text());
}
/* Şifrenin kendisi tarayıcıda saklanmaz. Saklanan, şifreden türetilen ve dışa aktarılamayan anahtardır (IndexedDB).
   Kayıt: {key, salt, iter, keep, ts}. keep: "Bu cihazda hatırla" seçildi mi. Tarayıcı saklamaya izin vermezse
   panel yine açılır, yalnızca sayfa yenilenince şifre yeniden sorulur. */
function store(mode,fn){return new Promise(function(res,rej){
  var o;try{o=indexedDB.open('mapanel',1)}catch(e){return rej(e)}
  o.onupgradeneeded=function(){o.result.createObjectStore('k')};
  o.onerror=function(){rej(o.error)};
  o.onsuccess=function(){var db=o.result;try{var tx=db.transaction('k',mode),rq=fn(tx.objectStore('k'));
    tx.oncomplete=function(){db.close();res(rq.result)};tx.onabort=tx.onerror=function(){db.close();rej(tx.error)}}catch(e){db.close();rej(e)}};
})}
function saved(){return store('readonly',function(s){return s.get('key')}).catch(function(){return null})}
function save(rec){return store('readwrite',function(s){return s.put(rec,'key')}).catch(function(){})}
function forget(){try{sessionStorage.removeItem(SES);sessionStorage.removeItem(KEY);localStorage.removeItem(KEY)}catch(_){}
  return store('readwrite',function(s){return s.delete('key')}).catch(function(){})}
async function open(pw,remember,rec){
  var err=$('#lerr');err.hidden=true;
  var r=await fetch('data.enc.json?'+Date.now(),{cache:'no-store'});
  if(!r.ok){err.textContent='Henüz veri yok. İlk günlük güncelleme çalıştıktan sonra panel dolacak.';err.hidden=false;return false}
  var env=await r.json(),key;
  try{
    if(rec){if(rec.salt!==env.salt||rec.iter!==env.iter)throw new Error('anahtar eski');key=rec.key}
    else key=await deriveKey(env,pw);
    D=await decrypt(env,key);
  }catch(e){await forget();if(!rec){err.textContent='Şifre yanlış.';err.hidden=false}return false}
  if(!rec)await save({key:key,salt:env.salt,iter:env.iter,keep:!!remember,ts:Date.now()});
  try{sessionStorage.setItem(SES,'1')}catch(_){}
  $('#login').hidden=true;$('#app').hidden=false;$('#logout').hidden=false;
  var g=new Date(D.generated_at);$('#updated').textContent='Son güncelleme: '+g.toLocaleString('tr-TR',{dateStyle:'medium',timeStyle:'short'});
  route();siteControl();return true;
}

/* ---------- yardımcılar ---------- */
function iso(d){return d.toISOString().slice(0,10)}
function daysBack(n,end){var out=[],e=new Date(end+'T00:00:00Z');for(var i=n-1;i>=0;i--){out.push(iso(new Date(e.getTime()-i*864e5)))}return out}
function lastDay(){var ds=Object.keys((D.sales&&D.sales.days)||{}).sort();return ds.length?ds[ds.length-1]:iso(new Date(Date.now()-864e5))}
function appOf(row,skuMap){if(D.apps[row[1]])return row[1];return skuMap[row[8]]||skuMap[row[7]]||null}
function tile(label,val,sub){return '<div class="tile"><span>'+label+'</span><b>'+val+'</b>'+(sub?'<em>'+sub+'</em>':'')+'</div>'}
function delta(cur,prev){if(!prev)return cur?'önceki dönemde 0':'';var p=Math.round((cur-prev)/prev*100);return 'önceki döneme göre '+(p>0?'+':'')+p+'%'}
function bars(el,items,fmt){
  if(!items.length){el.innerHTML='<p class="empty">Bu dönemde veri yok.</p>';return}
  var max=Math.max.apply(null,items.map(function(x){return x[1]}))||1;
  el.innerHTML=items.map(function(x){return '<div class="r"><span title="'+esc(x[0])+'">'+esc(x[0])+'</span><b>'+(fmt?fmt(x[1]):nf.format(x[1]))+'</b><div class="bar"><i style="width:'+(x[1]/max*100)+'%"></i></div></div>'}).join('');
}
var tip=$('#tip');
function showTip(e,html){tip.innerHTML=html;tip.hidden=false;var x=e.clientX+14,y=e.clientY+14;var w=tip.offsetWidth,h=tip.offsetHeight;if(x+w>innerWidth-8)x=e.clientX-w-14;if(y+h>innerHeight-8)y=e.clientY-h-14;tip.style.left=x+'px';tip.style.top=y+'px'}
function hideTip(){tip.hidden=true}

/* Yığılmış sütun grafiği: days[], series [{name,color,values[]}] */
function stacked(el,days,series,fmt,opt){
  opt=opt||{};var whole=!fmt;fmt=fmt||function(v){return nf.format(v)};
  var W=el.clientWidth||600,H=240,L=44,B=22,T=8,pw=W-L-4,ph=H-B-T;
  var tot=days.map(function(_,i){return series.reduce(function(s,x){return s+x.values[i]},0)});
  // iadenin satışı aştığı gün çubuk çizilmez, tutar ipucunda eksi görünür
  var max=Math.max.apply(null,days.map(function(_,i){return series.reduce(function(s,x){return s+Math.max(0,x.values[i])},0)}));
  if(!(max>0)){el.innerHTML='<p class="empty">Bu dönemde veri yok.</p>';return}
  var step=Math.pow(10,Math.floor(Math.log10(max)));if(Math.ceil(max/step)<3)step/=2;if(whole&&step<1)step=1;var nice=Math.ceil(max/step)*step;
  var bw=pw/days.length,gap=Math.min(2,bw*.25),svg='';
  for(var v=0;v<=nice;v+=step){var y=T+ph-v/nice*ph;svg+='<line class="gl" x1="'+L+'" x2="'+(W-4)+'" y1="'+y+'" y2="'+y+'"/><text class="ax" x="'+(L-6)+'" y="'+(y+4)+'" text-anchor="end">'+nf.format(v)+'</text>'}
  var lab=Math.ceil(days.length/(opt.dense?Math.max(3,Math.floor(pw/46)):6)),axl=opt.lab||function(d){return d.slice(8,10)+'.'+d.slice(5,7)};
  days.forEach(function(d,i){
    var x=L+i*bw,y0=T+ph,parts=[];
    series.forEach(function(s){var v=s.values[i];if(!(v>0))return;var h=v/nice*ph;parts.push({y:y0-h,h:h,c:s.color});y0-=h});
    parts.forEach(function(p,k){var top=k===parts.length-1,hh=Math.max(p.h-(top?0:2),1),r=top?Math.min(4,bw/2-gap):0;
      var bwid=Math.min(bw-gap,64);svg+='<path fill="'+p.c+'" d="'+roundTop(x+(bw-bwid)/2,p.y+(top?0:2),bwid,hh,Math.min(r,bwid/2))+'"/>'});
    svg+='<rect class="hit" data-i="'+i+'" x="'+x+'" y="'+T+'" width="'+bw+'" height="'+ph+'" fill="transparent"/>';
    if(i%lab===0)svg+='<text class="ax" x="'+(x+bw/2)+'" y="'+(H-6)+'" text-anchor="middle">'+axl(d)+'</text>';
  });
  el.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Grafik">'+svg+'</svg>'+(series.length>1?'<div class="legend">'+series.map(function(s){return '<span><i style="background:'+s.color+'"></i>'+esc(s.name)+'</span>'}).join('')+'</div>':'');
  el.querySelectorAll('.hit').forEach(function(r){
    r.addEventListener('mousemove',function(e){var i=+r.dataset.i;
      var html='<b>'+(opt.tip?opt.tip(days[i]):day(days[i],{day:'numeric',month:'long',year:'numeric'}))+'</b><br>';
      html+=series.filter(function(s){return s.values[i]}).map(function(s){return '<i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:'+s.color+';margin-right:6px"></i>'+esc(s.name)+': '+fmt(s.values[i])}).join('<br>')||'0';
      if(series.length>1)html+='<br>Toplam: '+fmt(tot[i]);showTip(e,html)});
    r.addEventListener('mouseleave',hideTip);
  });
}
function roundTop(x,y,w,h,r){r=Math.max(0,Math.min(r,h,w/2));return 'M'+x+','+(y+h)+'V'+(y+r)+'Q'+x+','+y+' '+(x+r)+','+y+'H'+(x+w-r)+'Q'+(x+w)+','+y+' '+(x+w)+','+(y+r)+'V'+(y+h)+'Z'}

/* ---------- para ---------- */
function money(v,c){return new Intl.NumberFormat('tr-TR',{style:'currency',currency:c,maximumFractionDigits:2}).format(v)}
function add(m,c,v){if(c&&v)m[c]=(m[c]||0)+v}
function rate(c){var u=D.fx&&D.fx.usd;return u&&u.TRY&&u[c]?u.TRY/u[c]:c==='TRY'?1:0}
/* {para birimi: tutar} -> TL toplamı; kuru bilinmeyen para birimleri rest içinde kalır */
function toTL(m){var o={tl:0,rest:[]};Object.keys(m).forEach(function(c){var r=rate(c);if(r)o.tl+=m[c]*r;else o.rest.push(money(m[c],c))});return o}
function fmTL(m){var t=toTL(m);return (t.tl||!t.rest.length?[money(t.tl,'TRY')]:[]).concat(t.rest).join(' + ')}
function tileTL(m){var t=toTL(m);return money(t.tl,'TRY')+(t.rest.length?'<small>+ '+t.rest.join(' + ')+'</small>':'')}
function originals(m){var k=Object.keys(m).filter(function(c){return Math.abs(m[c])>=.005});return !k.length||(k.length===1&&k[0]==='TRY')?'':k.sort(function(a,b){return Math.abs(m[b])*rate(b)-Math.abs(m[a])*rate(a)}).map(function(c){return money(m[c],c)}).join(' · ')}

/* ---------- App Store ---------- */
/* Satış satırı: [gün, uygulama, ülke, tür, adet, kazanç, para birimi, sku, üst sku, ürün, ödenen, ödeme para birimi]
   Görüntülenme satırı: [gün, uygulama, ülke, kaynak, görülme, gören kişi, sayfa açılışı, giren kişi, Al'a basan, zaten yüklü olan] */
function blank(){return {download:0,redownload:0,update:0,sold:0,refund:0,paid:{},earn:{},seen:0,view:0,left:0}}
function tally(o,r){
  if(o[r[3]]!=null)o[r[3]]+=r[4];
  if(r[5]||r[10]){if(r[4]<0)o.refund-=r[4];else o.sold+=r[4];add(o.paid,r[11],r[10]);add(o.earn,r[6],r[5])}
}
function tallyView(o,r){o.seen+=r[4];o.view+=r[7];o.left+=r[7]-r[8]-r[9]}
function day(d,o){return new Date(d+'T00:00:00Z').toLocaleDateString('tr-TR',Object.assign({timeZone:'UTC'},o||{day:'numeric',month:'short',year:'numeric'}))}
function num(v){return v?nf.format(v):'<span class="z">–</span>'}
function pct(a,b){return b?'%'+new Intl.NumberFormat('tr-TR',{maximumFractionDigits:a/b<.1?1:0}).format(a/b*100):''}
function icon(a,c){return '<img class="'+c+'" src="../assets/store/'+ICON[a]+'_icon.webp" alt="">'}
function salesRows(){return (D.sales&&D.sales.rows)||[]}
function viewRows(a){return ((D.views&&D.views.rows)||[]).filter(function(r){return r[1]===a})}
function appRows(a){var all=salesRows(),m={};all.forEach(function(r){if(D.apps[r[1]]&&r[7])m[r[7]]=r[1]});return all.filter(function(r){return appOf(r,m)===a})}
function info(a){var t=(D.ratings||{})[a]||{},n=0,s=0;Object.keys(t).forEach(function(c){if(t[c].count){n+=t[c].count;s+=t[c].avg*t[c].count}});var b=t.tr||t.us||{};return {n:n,avg:n?s/n:0,version:b.version,released:(b.released||'').slice(0,10)}}
function revCount(a){var n=((D.reviews||{})[a]||[]).length;return n>=20?'20+':nf.format(n)}   // günlük iş uygulama başına en yeni 20 yorumu saklar
function stars(i){return i.n?i.avg.toFixed(1).replace('.',',')+' ★ <small>('+nf.format(i.n)+' oy)</small>':'Henüz puan yok'}

/* ---------- ay ay ---------- */
function monthName(k,end){return new Date(k+'-01T00:00:00Z').toLocaleDateString('tr-TR',{month:'long',year:'numeric',timeZone:'UTC'})+(k===end.slice(0,7)?' <small>(devam ediyor)</small>':'')}
/* ilk kayıttan son güne kadar bütün aylar, en yenisi üstte; kaydı olmayan ay da sıfır olarak görünür */
function monthKeys(first,end){var out=[],y=+first.slice(0,4),m=+first.slice(5,7);while(true){var k=y+'-'+(m<10?'0':'')+m;if(k>end.slice(0,7))break;out.unshift(k);if(++m>12){m=1;y++}}return out}
function earnTd(m){return '<td class="n">'+(Object.keys(m).length?fmTL(m):num(0))+'</td>'}

/* ---------- sayfa seçimi: # = uygulamalar, #<anahtar> = tek uygulama, #site, #kontrol ---------- */
function route(){
  var h=location.hash.slice(1),id=APP_ORDER.filter(function(a){return D.apps[a]&&D.apps[a].key===h})[0]||'',tab=id?'app':h==='site'?'site':h==='kontrol'?'check':h==='gunluk'?'day':'home';
  if(id!==state.app){state.app=id;log.cc='';log.n=50}
  state.tab=tab;
  document.querySelectorAll('[data-tab]').forEach(function(x){x.hidden=x.dataset.tab!==tab});
  $('#tabs').hidden=tab==='app';   // uygulama sayfası tek başına gösterilebilsin diye menü gizlenir
  document.querySelectorAll('#tabs a').forEach(function(x){x.classList.toggle('on',x.dataset.t===tab)});
  $('#sales-missing').hidden=!!(D.sales&&D.sales.rows)||(tab!=='home'&&tab!=='app'&&tab!=='day');
  render();
}
function render(){if(state.tab==='app')renderApp();else if(state.tab==='home')renderHome();else if(state.tab==='day')renderDay();else if(state.tab==='site')renderSite()}

/* ---------- uygulamalar ---------- */
function spark(v){var max=Math.max.apply(null,v)||1,w=100/v.length;return '<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">'+v.map(function(x,i){var h=Math.max(x>0?x/max*26:0,.8);return '<rect x="'+(i*w+w*.12)+'" y="'+(28-h)+'" width="'+w*.76+'" height="'+h+'"/>'}).join('')+'</svg>'}
function dash(v){return v?nf.format(v):'–'}
function mshort(k){return new Date(k+'-01T00:00:00Z').toLocaleDateString('tr-TR',{month:'short',timeZone:'UTC'})}
function mlong(k){return new Date(k+'-01T00:00:00Z').toLocaleDateString('tr-TR',{month:'long',year:'numeric',timeZone:'UTC'})}
function renderHome(){
  var end=lastDay(),mk=end.slice(0,7),days=daysBack(30,end),sum=blank(),any=!!(D.views&&D.views.rows&&D.views.rows.length);
  var apps=APP_ORDER.filter(function(a){return D.apps[a]}),ccAll={},mdl={},mAll=0,mEarn={},firstDay=end,per={},tot={},acts=[],idx={};
  $('#cards').innerHTML=apps.map(function(a){
    var t=blank(),daily={},i=info(a),ccs={},tm=0;
    appRows(a).forEach(function(r){
      tally(t,r);tally(sum,r);if(r[0]<firstDay)firstDay=r[0];
      var k=r[0].slice(0,7),sale=!!(r[5]||r[10]);
      if(r[3]==='download'){daily[r[0]]=(daily[r[0]]||0)+r[4];ccs[r[2]]=(ccs[r[2]]||0)+r[4];ccAll[r[2]]=(ccAll[r[2]]||0)+r[4];(mdl[k]=mdl[k]||{})[a]=(mdl[k][a]||0)+r[4];if(k===mk)tm+=r[4]}
      if(r[5]){per[k]=per[k]||{};add(per[k][a]=per[k][a]||{},r[6],r[5]);add(per[k].all=per[k].all||{},r[6],r[5]);add(tot[a]=tot[a]||{},r[6],r[5]);add(tot.all=tot.all||{},r[6],r[5]);if(k===mk)add(mEarn,r[6],r[5])}
      if(r[3]==='download'||sale){var key=[r[0],a,r[2],r[3],sale,r[4]<0].join('|'),g=idx[key];if(!g){g=idx[key]={d:r[0],a:a,cc:r[2],kind:r[3],sale:sale,n:0};acts.push(g)}g.n+=r[4]}
    });
    viewRows(a).forEach(function(r){tallyView(t,r);tallyView(sum,r)});
    mAll+=tm;
    var hv=viewRows(a).length>0,cell=function(l,v){return '<div><dt>'+l+'</dt><dd>'+v+'</dd></div>'};
    var last=days.reduce(function(s,d){return s+(daily[d]||0)},0),nc=Object.keys(ccs).filter(function(k){return ccs[k]>0}).length;
    return '<a class="appc" href="#'+D.apps[a].key+'" style="--ac:'+COLORS[APP_ORDER.indexOf(a)]+'"><div class="ah">'+icon(a,'big')+'<div><b>'+esc(D.apps[a].name)+'</b><span>'+stars(i)+'</span></div><i class="go">›</i></div>'+
      '<dl>'+(hv?cell('Görülme',nf.format(t.seen))+cell('Sayfasına giren',nf.format(t.view))+cell('İndirme',nf.format(t.download)):cell('İndirme',nf.format(t.download))+cell('Bu ay',nf.format(tm))+cell('Ülke',nf.format(nc)))+cell('Ücretli satış',dash(t.sold))+cell('Kazanç',t.sold||Object.keys(t.earn).length?tl0(t.earn):'–')+cell('Yorum',revCount(a))+'</dl>'+
      spark(days.map(function(d){return Math.max(0,daily[d]||0)}))+'<p>Son 30 günde '+nf.format(last)+' indirme</p></a>'}).join('');
  var ncAll=Object.keys(ccAll).filter(function(k){return ccAll[k]>0}),me=toTL(mEarn).tl;
  $('#totals').innerHTML=(any?tile("App Store'da görülme",nf.format(sum.seen))+tile('Sayfaya giren',nf.format(sum.view)):'')+tile('Toplam indirme',nf.format(sum.download),'bu ay '+nf.format(mAll))+tile('İndirildiği ülke',nf.format(ncAll.length))+tile('Ücretli satış',nf.format(sum.sold),sum.refund?nf.format(sum.refund)+' iade':'')+tile('Toplam kazanç',tileTL(sum.earn),me?'bu ay '+money(me,'TRY'):'');
  dayLine();
  var has=salesRows().length>0,mks=has?monthKeys(firstDay,end):[];
  $('#hover').hidden=!has;
  if(!has)return;
  // ay ay indirme: her ay bir sütun, uygulamalar üst üste
  stacked($('#hchart'),mks.slice().reverse(),apps.map(function(a){return {name:D.apps[a].name,color:COLORS[APP_ORDER.indexOf(a)],values:mks.slice().reverse().map(function(k){return Math.max(0,(mdl[k]||{})[a]||0)})}}),null,{lab:mshort,tip:mlong,dense:1});
  bars($('#hcc'),ncAll.map(function(k){return [country(k),ccAll[k]]}).sort(function(x,y){return y[1]-x[1]||x[0].localeCompare(y[0],'tr')}).slice(0,8));
  $('#hccn').textContent=ncAll.length>8?'· '+ncAll.length+' ülkenin ilk 8’i':'';
  acts.sort(function(x,y){return x.d<y.d?1:x.d>y.d?-1:(y.sale-x.sale)||y.n-x.n});
  $('#hacts').innerHTML='<tr><th>Tarih</th><th>Uygulama</th><th>Ülke</th><th>İşlem</th><th class="n">Adet</th></tr>'+acts.slice(0,8).map(function(g){return '<tr><td>'+day(g.d,{day:'numeric',month:'short'})+'</td><td>'+icon(g.a,'ic')+esc(D.apps[g.a].name)+'</td><td>'+esc(country(g.cc))+'</td><td>'+kindName(g)+'</td><td class="n">'+nf.format(g.n)+'</td></tr>'}).join('');
  // ay ay kazanç: satırlar ay, sütunlar satışı olan uygulamalar
  var sold=apps.filter(function(a){return tot[a]}),none=apps.filter(function(a){return !tot[a]}).map(function(a){return D.apps[a].name});
  $('#hmonths').innerHTML='<tr><th>Ay</th><th class="n">İndirme</th>'+sold.map(function(a){return '<th class="n">'+esc(D.apps[a].name)+'</th>'}).join('')+'<th class="n">Toplam kazanç</th></tr>'+mks.map(function(k){var p=per[k]||{},dl=apps.reduce(function(s,a){return s+((mdl[k]||{})[a]||0)},0);
    return '<tr><td>'+monthName(k,end)+'</td><td class="n">'+num(dl)+'</td>'+sold.map(function(a){return earnTd(p[a]||{})}).join('')+'<td class="n"><b>'+(p.all?fmTL(p.all):num(0))+'</b></td></tr>'}).join('')+'<tr class="sum"><td>Toplam</td><td class="n">'+num(sum.download)+'</td>'+sold.map(function(a){return earnTd(tot[a]||{})}).join('')+'<td class="n">'+(tot.all?fmTL(tot.all):num(0))+'</td></tr>';
  $('#hnone').textContent='Her ay yalnızca o ayın rakamıdır, önceki aylar eklenmez. Kazanç, Apple payı ve vergiler düşülmüş tutardır.'+(sold.length&&none.length?' Henüz ücretli satışı olmayan uygulamalar tabloda yer almaz: '+none.join(', ')+'.':'');
}
function tl0(m){var t=toTL(m);return new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:0}).format(t.tl)+(t.rest.length?' +':'')}

/* ---------- dünden bugüne: bir gün ile ondan önceki gün ---------- */
/* Apple'ın raporu gelmemiş gün 0 değil "bilinmiyor"dur: sales.days içinde yoksa gösterilmez ve karşılaştırılmaz. */
function shift(d,n){return iso(new Date(new Date(d+'T00:00:00Z').getTime()+n*864e5))}
function dayBook(){
  var m={},all=salesRows(),sku={},first='',b={first:'',last:'',at:{},list:[]};
  all.forEach(function(r){if(D.apps[r[1]]&&r[7])sku[r[7]]=r[1];if(!first||r[0]<first)first=r[0]});
  if(!first)return b;
  Object.keys(D.sales.days||{}).filter(function(d){return d>=first}).sort().forEach(function(d){b.at[d]={all:blank(),app:{},rows:[]};b.list.push(d)});
  all.forEach(function(r){var x=b.at[r[0]],a=appOf(r,sku);if(!x||!a)return;tally(x.all,r);tally(x.app[a]=x.app[a]||blank(),r);x.rows.push([a,r])});
  b.first=b.list[0];b.last=b.list[b.list.length-1];
  // görülme: en yeni rapor günü sonradan tamamlanabildiği için ancak ardından bir gün daha gelince gösterilir
  var vd={},vl='';Object.keys((D.views&&D.views.days)||{}).forEach(function(a){Object.keys(D.views.days[a]).forEach(function(d){vd[d]=1;if(d>vl)vl=d})});
  b.list.forEach(function(d){b.at[d].hasView=!!vd[d]&&d<vl});
  ((D.views&&D.views.rows)||[]).forEach(function(r){if(b.at[r[0]])tallyView(b.at[r[0]].all,r)});
  // site: sayım başlamadan önceki günler ve henüz bitmemiş gün bilinmiyor sayılır
  var s=D.site||{},from='',cf='',v={},c={};
  (s.daily||[]).forEach(function(x){v[x[0]]=x[1];if(x[1]>0&&(!from||x[0]<from))from=x[0]});
  (s.clicks||[]).forEach(function(x){x[2].forEach(function(y){c[y[0]]=(c[y[0]]||0)+y[1];if(!cf||y[0]<cf)cf=y[0]})});
  b.list.forEach(function(d){var x=b.at[d];if(from&&d>=from&&d<s.end)x.visit=v[d]||0;if(cf&&d>=cf&&d<s.end)x.click=c[d]||0});
  return b;
}
/* fark: artış yeşil, azalış kırmızı; önceki gün bilinmiyorsa boş */
function diff(c,p,fmt){if(c==null||p==null)return '';var x=c-p;if(Math.abs(x)<.005)return '<span class="df">aynı</span>';return '<span class="df '+(x>0?'up':'dn')+'">'+(x>0?'▲ ':'▼ ')+(fmt||nf.format)(Math.abs(x))+(x>0?' fazla':' az')+'</span>'}
var LONG={day:'numeric',month:'long',weekday:'long'};
function dayLine(){
  var b=dayBook(),x=b.at[b.last],p=x&&b.at[shift(b.last,-1)],el=$('#dayline');el.hidden=!x;if(!x)return;
  el.innerHTML='<span>En son gün: <b>'+day(b.last,LONG)+'</b></span><span><b>'+nf.format(x.all.download)+'</b> indirme '+(p?diff(x.all.download,p.all.download):'')+'</span><i>Önceki günle karşılaştır ›</i>';
}
function renderDay(){
  var b=dayBook();$('#dnone').hidden=!!b.last;$('#dbox').hidden=!b.last;if(!b.last)return;
  if(!b.at[state.day])state.day=b.last;
  var d=state.day,pd=shift(d,-1),x=b.at[d],p=b.at[pd],i=b.list.indexOf(d);
  $('#dtitle').textContent=day(d,LONG);
  $('#dsub').textContent=p?day(pd,LONG)+' ile karşılaştırılıyor':'Önceki günün verisi yok, karşılaştırma yapılamıyor';
  $('#dprev').disabled=i<=0;$('#dnext').disabled=i>=b.list.length-1;$('#dprev').dataset.d=b.list[i-1]||'';$('#dnext').dataset.d=b.list[i+1]||'';
  var pk=$('#dpick');pk.min=b.first;pk.max=b.last;pk.value=d;
  var tl=function(v){return money(v,'TRY')};
  var cmp=function(l,c,q,fmt){fmt=fmt||nf.format;return tile(l,fmt(c),q==null?'':'<span class="was">Önceki gün '+fmt(q)+'</span>'+diff(c,q,fmt))};
  var P=function(f){return p?f(p):null},E=function(y){return toTL(y.all.earn).tl};
  $('#dtiles').innerHTML=cmp('İndirme',x.all.download,P(function(y){return y.all.download}))+cmp('Ücretli satış',x.all.sold,P(function(y){return y.all.sold}))+cmp('Kazanç',E(x),P(E),tl)+
    (x.hasView?cmp("App Store'da görülme",x.all.seen,P(function(y){return y.hasView?y.all.seen:null}))+cmp('Sayfaya giren',x.all.view,P(function(y){return y.hasView?y.all.view:null})):'')+
    (x.visit!=null?cmp('Site ziyaretçisi',x.visit,P(function(y){return y.visit})):'')+(x.click!=null?cmp("Siteden App Store'a geçen",x.click,P(function(y){return y.click})):'');
  var g=function(y,a){return ((y&&y.app[a])||blank()).download};
  $('#dapps').innerHTML='<tr><th>Uygulama</th><th class="n">'+day(d,{day:'numeric',month:'short'})+'</th><th class="n">'+day(pd,{day:'numeric',month:'short'})+'</th><th class="n">Değişim</th></tr>'+APP_ORDER.filter(function(a){return D.apps[a]}).map(function(a){
    return '<tr><td>'+icon(a,'ic')+'<a href="#'+D.apps[a].key+'">'+esc(D.apps[a].name)+'</a></td><td class="n"><b>'+nf.format(g(x,a))+'</b></td><td class="n">'+(p?nf.format(g(p,a)):'–')+'</td><td class="n">'+(p?diff(g(x,a),g(p,a)):'–')+'</td></tr>'}).join('');
  var idx={},L=[];
  x.rows.forEach(function(z){var a=z[0],r=z[1],sale=!!(r[5]||r[10]);if(r[3]!=='download'&&!sale)return;var k=[a,r[2],r[3],sale,r[4]<0].join('|');if(!idx[k]){idx[k]={a:a,cc:r[2],kind:r[3],sale:sale,n:0};L.push(idx[k])}idx[k].n+=r[4]});
  L.sort(function(y,z){return (z.sale-y.sale)||z.n-y.n||APP_ORDER.indexOf(y.a)-APP_ORDER.indexOf(z.a)});
  $('#dacts').innerHTML=L.length?'<tr><th>Uygulama</th><th>Ülke</th><th>İşlem</th><th class="n">Adet</th></tr>'+L.map(function(k){return '<tr><td>'+icon(k.a,'ic')+esc(D.apps[k.a].name)+'</td><td>'+esc(country(k.cc))+'</td><td>'+kindName(k)+'</td><td class="n">'+nf.format(k.n)+'</td></tr>'}).join(''):'<tr><td class="empty">O gün indirme ya da satış olmadı.</td></tr>';
  var n=state.hist||14,H=b.list.slice().reverse(),site=H.some(function(k){return b.at[k].visit!=null});
  $('#dhist').innerHTML='<tr><th>Gün</th><th class="n">İndirme</th><th class="n">Değişim</th><th class="n">Satış</th><th class="n">Kazanç</th>'+(site?'<th class="n">Site ziyaretçisi</th>':'')+'</tr>'+H.slice(0,n).map(function(k){var y=b.at[k],q=b.at[shift(k,-1)];
    return '<tr'+(k===d?' class="cur"':'')+'><td><button class="dl" data-d="'+k+'">'+day(k,{day:'numeric',month:'short',weekday:'short'})+'</button></td><td class="n"><b>'+nf.format(y.all.download)+'</b></td><td class="n">'+(q?diff(y.all.download,q.all.download):'–')+'</td><td class="n">'+num(y.all.sold)+'</td><td class="n">'+(Object.keys(y.all.earn).length?fmTL(y.all.earn):num(0))+'</td>'+(site?'<td class="n">'+(y.visit!=null?nf.format(y.visit):'–')+'</td>':'')+'</tr>'}).join('');
  $('#dmore').hidden=H.length<=n;
  $('#dnote').textContent='Veriler her sabah ve her akşam yenilenir. Apple bir günün rakamlarını ertesi gün yayımlar: dünün rakamları çoğu gün akşam güncellemesiyle gelir, sabah en yeni gün genellikle iki gün öncesidir. Apple son günlerin rakamlarını sonradan düzeltebilir.';
}
function goDay(d){if(!d)return;state.day=d;renderDay()}

/* ---------- tek uygulama ---------- */
function renderApp(){
  var a=state.app,rows=appRows(a),views=viewRows(a),i=info(a),end=lastDay();
  var first=rows.concat(views).reduce(function(m,r){return r[0]<m?r[0]:m},end),n=state.days||Math.round((new Date(end)-new Date(first))/864e5)+1;
  var days=daysBack(n,end),prevDays=daysBack(n*2,end).slice(0,n),on={},was={};days.forEach(function(d){on[d]=1});prevDays.forEach(function(d){was[d]=1});
  var hasPrev=!!state.days&&first<=prevDays[0],dlt=function(c,p){return hasPrev?delta(c,p):''};
  var cur=blank(),prev=blank(),by={},cc={},src={},prods={},idx={};LOG=[];
  var c=function(k){return cc[k]=cc[k]||blank()},d=function(k){return by[k]=by[k]||blank()};
  rows.forEach(function(r){
    if(was[r[0]])tally(prev,r);
    if(!on[r[0]])return;
    tally(cur,r);tally(c(r[2]),r);tally(d(r[0]),r);
    var sale=!!(r[5]||r[10]),prod=r[3]==='iap'||r[3]==='restore'?(r[9]||r[7]):'';
    if(sale){var p=prod||'Uygulamanın kendisi';tally(prods[p]=prods[p]||blank(),r)}
    // aynı gün, ülke ve işlem tek satırda toplanır (Apple cihaz ve sürüme göre ayırıyor)
    var k=[r[0],r[2],r[3],prod,sale,r[4]<0,r[6],r[11]].join('|'),g=idx[k];
    if(!g){g=idx[k]={d:r[0],cc:r[2],kind:r[3],prod:prod,sale:sale,n:0,paid:{},earn:{}};LOG.push(g)}
    g.n+=r[4];add(g.paid,r[11],r[10]);add(g.earn,r[6],r[5]);
  });
  LOG.sort(function(x,y){return x.d<y.d?1:x.d>y.d?-1:y.n-x.n});
  views.forEach(function(r){
    if(was[r[0]])tallyView(prev,r);
    if(!on[r[0]])return;
    tallyView(cur,r);tallyView(c(r[2]),r);tallyView(d(r[0]),r);src[r[3]]=(src[r[3]]||0)+r[7];
  });
  // Apple dokunma satırlarını göndermezse "indirmedi" sayısı hesaplanamaz; yanlış göstermektense hiç gösterilmez
  var hasTap=views.some(function(r){return r[8]+r[9]>0});
  var hasV=views.length>0,color=COLORS[APP_ORDER.indexOf(a)];

  $('#ahero').style.setProperty('--ac',color);$('#ctable').style.setProperty('--ac',color);
  $('#ahero').innerHTML=icon(a,'huge')+'<div class="at"><h1>'+esc(D.apps[a].name)+'</h1><p>'+stars(i)+' · '+revCount(a)+' yorum'+(i.version?' · Sürüm '+esc(i.version)+(i.released?', '+day(i.released):''):'')+'</p></div><div class="al"><a href="https://apps.apple.com/app/id'+a+'" target="_blank" rel="noopener">App Store</a><a href="../'+D.apps[a].key+'/" target="_blank" rel="noopener">Tanıtım sayfası</a></div>';

  // ay ay (dönem seçiminden bağımsız)
  var mo={},mt=blank();
  rows.forEach(function(r){tally(mo[r[0].slice(0,7)]=mo[r[0].slice(0,7)]||blank(),r);tally(mt,r)});
  views.forEach(function(r){tallyView(mo[r[0].slice(0,7)]=mo[r[0].slice(0,7)]||blank(),r);tallyView(mt,r)});
  var everSold=!!(mt.sold||mt.refund||Object.keys(mt.earn).length||Object.keys(mt.paid).length);
  var cl=Object.keys(cc).filter(function(k){return cc[k].download||cc[k].view||cc[k].seen||cc[k].sold}).sort(function(x,y){return cc[y].download-cc[x].download||cc[y].view-cc[x].view||country(x).localeCompare(country(y),'tr')});
  var dc=cl.filter(function(k){return cc[k].download>0}).length;

  // yolculuk
  var step=function(l,v,s){return '<div class="step"><span>'+l+'</span><b>'+v+'</b><em>'+(s||'&nbsp;')+'</em></div>'},left=Math.max(0,cur.left);
  $('#jh').textContent=hasV?'App Store yolculuğu':'Özet';
  $('#funnel').className='funnel'+(hasV?hasTap?'':' four':' four plain');
  $('#funnel').innerHTML=(hasV?step("App Store'da görüldü",nf.format(cur.seen),'kez listede ya da aramada')+step('Sayfasına girdi',nf.format(cur.view),'kişi'):'')+step('İndirdi',nf.format(cur.download),dlt(cur.download,prev.download)||'ilk indirme')+
    (hasV?'':step('Ülke',nf.format(dc),dc?'ülkede indirildi':''))+
    step('Satın aldı',everSold?nf.format(cur.sold):'–',everSold?(cur.download&&cur.sold?'indirenlere oranı '+pct(cur.sold,cur.download):dlt(cur.sold,prev.sold)):'henüz ücretli satış yok')+
    (hasV?'':step('Kazanç',everSold?tileTL(cur.earn):'–',everSold?'Apple payı ve vergiler düşülmüş':''))+
    (hasTap?'<div class="step out"><span>Girdi, baktı, indirmedi</span><b>'+nf.format(left)+'</b><em>'+(cur.view?'sayfaya girenlerin yaklaşık '+pct(left,cur.view)+' kadarı':'&nbsp;')+'</em></div>':'');
  var vf=views.length?views[0][0]:'';
  $('#viewnote').innerHTML=hasV?'Görülme ve sayfaya girme sayıları '+day(vf)+' gününden beri var. “Kişi” Apple’ın günlük tekil sayımıdır: aynı kişi iki ayrı gün girerse iki kez sayılır. Apple gizlilik için bu sayılara küçük bir sapma ekler, çok az kişilik verileri göstermez. Aramadan sayfaya girmeden de indirilebildiği için adımlar birbirine tam eşit çıkmaz.':"App Store'da kaç kez görüldüğü ve sayfasına kaç kişinin girdiği, Apple'ın ilk raporuyla birlikte bu bölüme eklenecek.";

  // grafik
  $('#metric [data-m=view]').hidden=!hasV;
  var m=state.metric==='view'&&!hasV?'dl':state.metric,V={dl:['İlk indirme',function(x){return x.download}],view:['Sayfaya giren',function(x){return x.view}],earn:['Kazanç',function(x){return toTL(x.earn).tl}]}[m];
  document.querySelectorAll('#metric button').forEach(function(b){b.classList.toggle('on',b.dataset.m===m)});
  var wk=days.length>92,keys=[],vals=[],span={};
  if(wk){for(var e=days.length;e>0;e-=7){var g=days.slice(Math.max(0,e-7),e);keys.unshift(g[0]);span[g[0]]=g[g.length-1];vals.unshift(g.reduce(function(s,k){return s+(by[k]?V[1](by[k]):0)},0))}}
  else{keys=days;vals=days.map(function(k){return by[k]?V[1](by[k]):0})}
  $('#charth').innerHTML=wk?'Hafta hafta <small>(her sütun 7 gün)</small>':'Gün gün';
  stacked($('#chart'),keys,[{name:V[0],color:color,values:vals}],m==='earn'?function(v){return money(v,'TRY')}:null,wk?{tip:function(k){return day(k,{day:'numeric',month:'short'})+' – '+day(span[k])}}:null);

  // ülkeler
  $('#ccount').textContent=dc?'· '+dc+' ülkede indirildi':'';
  var cs=cur.sold>0||cur.refund>0||Object.keys(cur.earn).length>0;
  $('#ctable').innerHTML=cl.length?'<tr><th>Ülke</th>'+(hasV?'<th class="n">Görüldü</th><th class="n">Sayfaya girdi</th>':'')+'<th class="n">İndirdi</th>'+(cs?'<th class="n">Satış</th><th class="n">Kazanç</th>':'')+'<th class="n">Pay</th></tr>'+cl.map(function(k){var x=cc[k];
    return '<tr><td>'+esc(country(k))+'</td>'+(hasV?'<td class="n">'+num(x.seen)+'</td><td class="n">'+num(x.view)+'</td>':'')+'<td class="n"><b>'+num(x.download)+'</b></td>'+(cs?'<td class="n">'+num(x.sold)+'</td><td class="n">'+(Object.keys(x.earn).length?fmTL(x.earn):num(0))+'</td>':'')+'<td class="n sh">'+(cur.download>0&&x.download>0?'<i style="width:'+Math.round(x.download/cur.download*40)+'px"></i>'+pct(x.download,cur.download):'')+'</td></tr>'}).join(''):'<tr><td class="empty">Bu dönemde veri yok.</td></tr>';
  var SRC={'app store search':"App Store'da arama",'app store browse':"App Store'da gezinirken",'app referrer':'Başka bir uygulamadan','web referrer':'Bir web sitesinden','app clip':'App Clip','notification':'App Store bildirimi','unavailable':'Bilinmiyor'},sl={};
  Object.keys(src).forEach(function(k){var l=SRC[k.toLowerCase()]||k||'Bilinmiyor';sl[l]=(sl[l]||0)+src[k]});
  $('#srccard').hidden=!hasV;
  if(hasV)bars($('#sources'),Object.keys(sl).map(function(k){return [k,sl[k]]}).filter(function(x){return x[1]>0}).sort(function(x,y){return y[1]-x[1]}));
  var site=((D.site&&D.site.clicks)||[]).filter(function(x){return x[0]===D.apps[a].key}).reduce(function(t,x){return t+x[2].reduce(function(s,y){return s+(on[y[0]]?y[1]:0)},0)},0);
  // öne çıkanlar
  var best='',fd='';days.forEach(function(k){if(by[k]&&by[k].download>0&&(!best||by[k].download>by[best].download))best=k});
  rows.forEach(function(r){if(r[3]==='download'&&r[4]>0&&(!fd||r[0]<fd))fd=r[0]});
  var mk=end.slice(0,7),pk=monthKeys(first,end)[1],kv=function(l,v){return '<div><dt>'+l+'</dt><dd>'+v+'</dd></div>'};
  $('#facts').innerHTML=(fd?kv('İlk indirme',day(fd)):'')+kv('Bu ay',nf.format((mo[mk]||blank()).download)+' indirme')+(pk?kv('Geçen ay',nf.format((mo[pk]||blank()).download)+' indirme'):'')+
    kv('Günlük ortalama <small>(seçilen dönem)</small>',new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1}).format(cur.download/days.length)+' indirme')+
    (best?kv('En iyi gün <small>(seçilen dönem)</small>',day(best)+' · '+nf.format(by[best].download)+' indirme'):'')+
    kv('Yeniden indirme <small>(seçilen dönem)</small>',dash(cur.redownload))+kv('Güncelleme <small>(seçilen dönem)</small>',dash(cur.update))+
    (D.site&&D.site.clicks?kv("Web sitemizden App Store'a geçen",dash(site)):'');

  // satış ve kazanç
  var paidKnown=salesRows().some(function(r){return r.length>10}),ce=toTL(cur.earn).tl,pe=toTL(prev.earn).tl;
  $('#sh').textContent=everSold?'Satış ve kazanç':'Ay ay';$('#mtiles').hidden=$('#prodcard').hidden=!everSold;
  $('#mh').innerHTML=everSold?'Ay ay <small>(her ay yalnızca o ayın rakamı; yukarıdaki dönem seçiminden etkilenmez)</small>':'İndirmeler <small>(her ay yalnızca o ayın rakamı; yukarıdaki dönem seçiminden etkilenmez)</small>';
  $('#mtiles').innerHTML=tile('Kazanç <small>(Apple payı ve vergiler düşülmüş)</small>',tileTL(cur.earn),pe>0?dlt(ce,pe):'')+tile('Müşterilerin ödediği',paidKnown?tileTL(cur.paid):'–')+tile('Ücretli satış',nf.format(cur.sold),dlt(cur.sold,prev.sold))+tile('İade',nf.format(cur.refund));
  var vm=views.reduce(function(m,r){return r[0]<m?r[0]:m},'9').slice(0,7);   // Apple'ın veri vermeye başladığı ay; öncesi 0 değil, bilinmiyor
  var mrow=function(name,t,cls,k){return '<tr'+(cls||'')+'><td>'+name+'</td>'+(everSold?earnTd(t.earn)+'<td class="n">'+(paidKnown?Object.keys(t.paid).length?fmTL(t.paid):num(0):'–')+'</td><td class="n">'+num(t.sold)+'</td><td class="n">'+num(t.refund)+'</td>':'')+'<td class="n">'+num(t.download)+'</td>'+(hasV?'<td class="n">'+(k&&k<vm?'–':num(t.view))+'</td>':'')+'</tr>'};
  $('#months').innerHTML=rows.length||views.length?'<tr><th>Ay</th>'+(everSold?'<th class="n">Kazanç</th><th class="n">Müşterilerin ödediği</th><th class="n">Ücretli satış</th><th class="n">İade</th>':'')+'<th class="n">İndirme</th>'+(hasV?'<th class="n">Sayfaya giren</th>':'')+'</tr>'+monthKeys(first,end).map(function(k){return mrow(monthName(k,end),mo[k]||blank(),'',k)}).join('')+mrow('Toplam',mt,' class="sum"'):'<tr><td class="empty">Henüz veri yok.</td></tr>';
  var pl=Object.keys(prods).sort(function(x,y){return toTL(prods[y].earn).tl-toTL(prods[x].earn).tl});
  $('#products').innerHTML=pl.length?'<tr><th>Ürün</th><th class="n">Kazanç</th><th class="n">Müşterilerin ödediği</th><th class="n">Satış</th><th class="n">İade</th></tr>'+pl.map(function(k){var t=prods[k],o=originals(t.earn),os=o?o.split(' · '):[];
    return '<tr><td>'+esc(k)+'</td><td class="n"><b>'+fmTL(t.earn)+'</b>'+(os.length===1?'<br><small>'+o+'</small>':os.length?'<details><summary>'+os.length+' para birimi</summary>'+os.map(function(x){return '<span>'+x+'</span>'}).join('')+'</details>':'')+'</td><td class="n">'+(paidKnown?fmTL(t.paid):'–')+'</td><td class="n">'+num(t.sold)+'</td><td class="n">'+num(t.refund)+'</td></tr>'}).join(''):'<tr><td class="empty">Bu dönemde ücretli satış yok.</td></tr>';
  $('#fxnote').innerHTML=D.fx?'TL tutarları '+day(D.fx.date)+' kuruyla yaklaşık hesaplanır; Apple ödemeyi kendi kuruyla yapar. <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a>':'';

  // puan ve yorumlar (dönemden bağımsız)
  var rt=(D.ratings||{})[a]||{},rk=Object.keys(rt).filter(function(k){return rt[k].count}).sort(function(x,y){return rt[y].count-rt[x].count});
  $('#ratings').innerHTML=rk.length?'<tr><th>Ülke</th><th class="n">Ortalama</th><th class="n">Oy</th></tr>'+rk.map(function(k){return '<tr><td>'+esc(country(k))+'</td><td class="n">'+rt[k].avg.toFixed(1).replace('.',',')+' ★</td><td class="n">'+nf.format(rt[k].count)+'</td></tr>'}).join(''):'<tr><td class="empty">Henüz puan yok.</td></tr>';
  var rv=((D.reviews||{})[a]||[]).slice().sort(function(x,y){return x.date<y.date?1:-1});
  $('#reviews').innerHTML=rv.length?rv.slice(0,30).map(function(r){return '<div class="rv"><div class="h"><span class="st" aria-label="'+r.rating+' yıldız">'+'★'.repeat(r.rating)+'☆'.repeat(5-r.rating)+'</span><span>'+esc(country(r.cc))+' · '+(r.date?day(r.date.slice(0,10)):'')+'</span></div><b>'+esc(r.title)+'</b><p>'+esc(r.text)+'</p></div>'}).join(''):'<p class="empty">Henüz yorum yok.</p>';

  $('#ratcard').hidden=!rk.length;$('#revcard').hidden=!rv.length;$('#rgrid').hidden=!rk.length&&!rv.length;$('#rgrid').classList.toggle('one',!rk.length||!rv.length);$('#rnone').hidden=!!(rk.length||rv.length);
  var lc={};LOG.forEach(function(g){if(g.cc)lc[g.cc]=1});if(log.cc)lc[log.cc]=1;
  $('#ccf').innerHTML='<option value="">Tüm ülkeler</option>'+Object.keys(lc).map(function(k){return [k,country(k)]}).sort(function(x,y){return x[1].localeCompare(y[1],'tr')}).map(function(x){return '<option value="'+esc(x[0])+'">'+esc(x[1])+'</option>'}).join('');$('#ccf').value=log.cc;
  renderLog();
}

/* ---------- kayıtlar ---------- */
function kindName(g){
  if(g.kind==='iap'||g.sale)return g.n<0?'İade':g.sale?'Satış':'Ücretsiz deneme / hediye';
  return {download:'İlk indirme',redownload:'Yeniden indirme',update:'Güncelleme',restore:'Satın almayı geri yükleme'}[g.kind]||'Diğer';
}
function renderLog(){
  var box=$('#log'),cash=log.kind!=='first',L=LOG.filter(function(g){return (!log.cc||g.cc===log.cc)&&(log.kind==='first'?g.kind==='download':log.kind==='sale'?g.sale||g.kind==='iap':true)});
  log.L=L;$('#csv').hidden=!L.length;
  box.querySelector('.sum').textContent=L.length?nf.format(L.length)+' kayıt, en yeni üstte':'';
  var amt=function(m){var o=originals(m),t=fmTL(m);return Object.keys(m).length?t+(o&&o!==t?' <small>('+o+')</small>':''):'–'};
  box.querySelector('table').innerHTML=L.length?'<tr><th>Tarih</th><th>Ülke</th><th>İşlem</th><th class="n">Adet</th>'+(cash?'<th class="n">Kazanç</th><th class="n">Müşterinin ödediği</th><th>Ürün</th>':'')+'</tr>'+L.slice(0,log.n).map(function(g){
    return '<tr><td>'+day(g.d)+'</td><td>'+esc(country(g.cc))+'</td><td>'+kindName(g)+'</td><td class="n">'+nf.format(g.n)+'</td>'+(cash?'<td class="n">'+amt(g.earn)+'</td><td class="n">'+amt(g.paid)+'</td><td>'+esc(g.prod||'–')+'</td>':'')+'</tr>'}).join(''):'<tr><td class="empty">Bu dönemde kayıt yok.</td></tr>';
  box.querySelector('.more').hidden=L.length<=log.n;
}
/* Görünen kayıtları Excel'in açtığı CSV olarak indirir (noktalı virgül, ondalık virgül) */
function exportLog(){
  var tl=function(m){return Object.keys(m).length?toTL(m).tl.toFixed(2).replace('.',','):''},q=function(v){v=String(v==null?'':v);if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
  var out=[['Tarih','Ülke','İşlem','Adet','Kazanç (TL, yaklaşık)','Müşterinin ödediği (TL, yaklaşık)','Ürün']].concat((log.L||[]).map(function(g){return [g.d,country(g.cc),kindName(g),g.n,tl(g.earn),tl(g.paid),g.prod||'']}));
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+out.map(function(r){return r.map(q).join(';')}).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  a.download=D.apps[state.app].key+'-kayitlar-'+lastDay()+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},1000);
}
function pick(sel,fn){$(sel).addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});fn(b)})}

/* ---------- web sitesi ---------- */
function renderSite(){
  var s=D.site;$('#site-missing').hidden=!!s;
  if(!s){$('#stiles').innerHTML='';$('#visits-chart').innerHTML='<p class="empty">Veri bekleniyor.</p>';['#pages','#slocs','#refs','#clk-app','#clk-at'].forEach(function(id){$(id).innerHTML=''});return}
  var all=(s.daily||[]),z=0;while(z<all.length-1&&!(all[z][1]>0))z++;   // sayım başlamadan önceki boş günler gösterilmez
  var daily=all.slice(z),n=Math.min(state.days||daily.length,daily.length),cur=daily.slice(-n),prev=daily.slice(-2*n,-n);
  var sum=function(a){return a.reduce(function(t,x){return t+x[1]},0)},since=daily.length?day(daily[0][0])+' gününden beri':'';
  var cc=clicks(s.clicks,cur),cp=clicks(s.clicks,prev),full=n===daily.length,span=full?since:'son '+n+' gün';
  $('#stiles').innerHTML=tile('Ziyaretçi',nf.format(sum(cur)),prev.length===n?delta(sum(cur),sum(prev)):span)+(full?'':tile('Toplam ziyaretçi',nf.format(sum(daily)),since))+tile('Günlük ortalama',new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1}).format(sum(cur)/(n||1)),span)+(s.clicks?tile("App Store'a geçen",nf.format(cc.total),cp.total?delta(cc.total,cp.total):span)+tile('Geçiş oranı',sum(cur)?pct(cc.total,sum(cur)):'–','ziyaretçilerin App Store’a geçen kısmı'):'');
  stacked($('#visits-chart'),cur.map(function(x){return x[0]}),[{name:'Ziyaretçi',color:'var(--navy)',values:cur.map(function(x){return x[1]})}]);
  bars($('#pages'),merge((s.pages||[]).map(function(x){return [pageName(x[0]||x[1]||''),x[2]]})).slice(0,10));
  bars($('#slocs'),(s.locations||[]).map(function(x){return [x[0]?country(x[0].split('-')[0]):x[1],x[2]]}).slice(0,10));
  bars($('#refs'),merge((s.toprefs||[]).map(function(x){return [refName(x[1]||''),x[2]]})).slice(0,10));
  bars($('#clk-app'),cc.app);bars($('#clk-at'),cc.at);
}
function merge(list){var o={};list.forEach(function(x){o[x[0]]=(o[x[0]]||0)+(x[1]||0)});return Object.keys(o).map(function(k){return [k,o[k]]}).sort(function(x,y){return y[1]-x[1]})}
/* /tr/heybe/index.html -> "Heybe (Türkçe)" */
var LANGS={tr:'Türkçe',de:'Almanca',es:'İspanyolca',fr:'Fransızca',ar:'Arapça'},SECT={privacy:'Gizlilik',support:'Destek',terms:'Kullanım koşulları',press:'Basın kiti',deck:'Sunum isteme',guides:'Rehberler',admin:'Yönetim paneli','404':'Bulunamayan sayfa'};
function pageName(path){
  var parts=String(path).split(/[?#]/)[0].replace(/index\.html$/,'').replace(/\.html$/,'').split('/').filter(Boolean),lang='İngilizce';
  if(LANGS[parts[0]])lang=LANGS[parts.shift()];
  var names={};Object.keys(D.apps).forEach(function(id){names[D.apps[id].key]=D.apps[id].name});
  var h=parts[0],rest=parts.slice(1).join('/'),label=!h?'Ana sayfa':names[h]?names[h]+(rest==='legal'?' · gizlilik':rest?' · '+rest:''):SECT[h]?SECT[h]+(rest?' · '+rest:''):'/'+parts.join('/');
  return label+' ('+lang+')';
}
function refName(r){
  var h=String(r).toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0];
  if(!h)return 'Doğrudan (adresi yazarak ya da uygulamadan)';
  var known=[[/instagram|^ig$/,'Instagram'],[/google/,'Google'],[/youtube|youtu\.be/,'YouTube'],[/facebook|^fb/,'Facebook'],[/^t\.co$|twitter|^x\.com$/,'X (Twitter)'],[/bing/,'Bing'],[/yandex/,'Yandex'],[/duckduckgo/,'DuckDuckGo'],[/linkedin|lnkd/,'LinkedIn'],[/whatsapp|wa\.me/,'WhatsApp'],[/apple\.com/,'App Store'],[/github/,'GitHub']];
  for(var i=0;i<known.length;i++)if(known[i][0].test(h))return known[i][1];
  return h;
}
/* Verilen günlerde App Store bağlantısına tıklayanlar: list = [[uygulama, yer, [[gün, kişi], ...]], ...] */
var AT={home:'Ana sayfa',app:'Uygulama sayfası',guide:'Rehberler',press:'Basın kiti',support:'Destek sayfası'};
function clicks(list,days){
  var on={},name={all:'Tüm uygulamalar'},app={},at={},total=0;
  days.forEach(function(d){on[d[0]]=1});
  Object.keys(D.apps).forEach(function(id){name[D.apps[id].key]=D.apps[id].name});
  (list||[]).forEach(function(c){
    var n=c[2].reduce(function(t,d){return t+(on[d[0]]?d[1]:0)},0);if(!n)return;
    var a=name[c[0]]||c[0],w=AT[c[1]]||c[1];total+=n;app[a]=(app[a]||0)+n;at[w]=(at[w]||0)+n;
  });
  var top=function(o){return Object.keys(o).map(function(k){return [k,o[k]]}).sort(function(x,y){return y[1]-x[1]})};
  return {total:total,app:top(app),at:top(at)};
}

/* ---------- site kontrolü ---------- */
function siteControl(){
  var R='https://api.github.com/repos/malkocapps/malkocapps.github.io';
  fetch(R+'/commits?per_page=40').then(function(r){return r.json()}).then(function(c){var auto=0;c=c.filter(function(x){var m=x.commit.message;if(/^Merge /.test(m))return false;if(/^Admin verileri güncellendi/.test(m))return !auto++;return true}).slice(0,8);
    $('#commits').innerHTML=c.map(function(x){var d=new Date(x.commit.author.date);return '<li><a href="'+esc(x.html_url)+'" target="_blank" rel="noopener">'+esc(x.commit.message.split('\n')[0].replace(/^Admin verileri güncellendi$/,'Günlük veri güncellemesi'))+'</a><br><small>'+d.toLocaleString('tr-TR',{dateStyle:'medium',timeStyle:'short'})+'</small></li>'}).join('')}).catch(function(){$('#commits').innerHTML='<li class="empty">GitHub şu an yanıt vermedi.</li>'});
  fetch(R+'/pulls?state=open').then(function(r){return r.json()}).then(function(p){$('#prs').innerHTML=p.length?'<b>('+p.length+' bekliyor)</b>':'<small>(bekleyen yok)</small>'}).catch(function(){});
  var pages=[['Ana sayfa','../'],['Akıcı Konuş AI','../fluent-speak/'],['MiniSes','../minises/'],['Heybe','../heybe/'],['Göz Kulak','../goz-kulak/'],['Kadroya','../kadroya/'],['Gizlilik','../privacy.html'],['Destek','../support.html'],['Kullanım koşulları','../terms.html']];
  var yes='<span class="ok" aria-label="var">✓</span>',no='<span class="no" aria-label="yok">✗</span>';
  $('#pcheck').innerHTML='<tr><th>Sayfa</th><th>Açılıyor</th><th>Başlık + açıklama</th><th>Asıl adres</th><th>Paylaşım görseli</th><th>Sayaç</th><th>App Store bandı</th></tr>';
  pages.forEach(function(p,i){
    var tr=document.createElement('tr');tr.innerHTML='<td><a href="'+p[1]+'" target="_blank">'+esc(p[0])+'</a></td><td colspan="6" class="empty">kontrol ediliyor…</td>';$('#pcheck').appendChild(tr);
    fetch(p[1],{cache:'no-store'}).then(function(r){return r.text().then(function(t){return [r.ok,t]})}).then(function(x){
      var doc=new DOMParser().parseFromString(x[1],'text/html'),q=function(s){return !!doc.querySelector(s)};
      var app=i>=1&&i<=5;
      tr.innerHTML='<td><a href="'+p[1]+'" target="_blank">'+esc(p[0])+'</a></td><td>'+(x[0]?yes:no)+'</td><td>'+(doc.title&&q('meta[name=description]')?yes:no)+'</td><td>'+(q('link[rel=canonical]')?yes:no)+'</td><td>'+(q('meta[property="og:image"]')?yes:no)+'</td><td>'+(q('script[data-goatcounter]')?yes:no)+'</td><td>'+(app?(q('meta[name=apple-itunes-app]')?yes:no):'–')+'</td>';
    }).catch(function(){tr.innerHTML='<td>'+esc(p[0])+'</td><td>'+no+'</td><td colspan="5"></td>'});
  });
}

/* ---------- olaylar ---------- */
document.addEventListener('DOMContentLoaded',function(){
  $('#lf').addEventListener('submit',function(e){e.preventDefault();open($('#pw').value,$('#rem').checked)});
  $('#logout').addEventListener('click',function(){forget().then(function(){location.reload()})});
  document.querySelectorAll('[data-range]').forEach(function(box){box.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;state.days=+b.dataset.d;log.n=50;
    document.querySelectorAll('[data-range] button').forEach(function(x){x.classList.toggle('on',x.dataset.d===b.dataset.d)});render()})});
  pick('#metric',function(b){state.metric=b.dataset.m;renderApp()});
  pick('#log .seg',function(b){log.kind=b.dataset.k;log.n=50;renderLog()});
  $('#ccf').addEventListener('change',function(){log.cc=this.value;log.n=50;renderLog()});
  $('#csv').addEventListener('click',exportLog);
  $('#log .more').addEventListener('click',function(){log.n+=100;renderLog()});
  ['#dprev','#dnext'].forEach(function(s){$(s).addEventListener('click',function(){goDay(this.dataset.d)})});
  $('#dpick').addEventListener('change',function(){if(this.value)goDay(this.value)});
  $('#dhist').addEventListener('click',function(e){var x=e.target.closest('.dl');if(x){goDay(x.dataset.d);scrollTo(0,0)}});
  $('#dmore').addEventListener('click',function(){state.hist=(state.hist||14)+30;renderDay()});
  addEventListener('hashchange',function(){if(D){route();scrollTo(0,0)}});
  var t;addEventListener('resize',function(){clearTimeout(t);t=setTimeout(function(){if(D)render()},200)});
  (async function(){
    // Eski sürümden kalan düz şifre varsa bir kez kullanılır ve hemen silinir; yerine anahtar saklanır.
    var old=null,keep=false;
    try{old=localStorage.getItem(KEY);keep=!!old;old=old||sessionStorage.getItem(KEY);localStorage.removeItem(KEY);sessionStorage.removeItem(KEY)}catch(_){}
    if(old)return open(old,keep);
    var rec=await saved(),ses=false;try{ses=sessionStorage.getItem(SES)==='1'}catch(_){}
    if(rec&&(rec.keep||ses))return open(null,false,rec);
    if(rec&&!(Date.now()-rec.ts<432e5))forget();   // kapatılmış bir oturumdan kalan anahtar 12 saat sonra silinir
  })();
});
})();
