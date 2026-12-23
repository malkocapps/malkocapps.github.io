(function(){
'use strict';
var KEY='mapanel-pw', COLORS=['var(--s1)','var(--s2)','var(--s3)','var(--s4)','var(--s5)'];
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
async function decrypt(env,pw){
  var base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  var key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64(env.salt),iterations:env.iter,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
  var raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(env.iv)},key,b64(env.ct));
  var ds=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(ds).text());
}
async function open(pw,remember){
  var err=$('#lerr');err.hidden=true;
  var r=await fetch('data.enc.json?'+Date.now(),{cache:'no-store'});
  if(!r.ok){err.textContent='Henüz veri yok. İlk günlük güncelleme çalıştıktan sonra panel dolacak.';err.hidden=false;return false}
  try{D=await decrypt(await r.json(),pw)}catch(e){err.textContent='Şifre yanlış.';err.hidden=false;try{localStorage.removeItem(KEY)}catch(_){}return false}
  if(remember)try{localStorage.setItem(KEY,pw)}catch(_){}
  try{sessionStorage.setItem(KEY,pw)}catch(_){}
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
function stacked(el,days,series,fmt){
  fmt=fmt||function(v){return nf.format(v)};
  var W=el.clientWidth||600,H=240,L=44,B=22,T=8,pw=W-L-4,ph=H-B-T;
  var tot=days.map(function(_,i){return series.reduce(function(s,x){return s+x.values[i]},0)});
  // iadenin satışı aştığı gün çubuk çizilmez, tutar ipucunda eksi görünür
  var max=Math.max.apply(null,days.map(function(_,i){return series.reduce(function(s,x){return s+Math.max(0,x.values[i])},0)}));
  if(!(max>0)){el.innerHTML='<p class="empty">Bu dönemde veri yok.</p>';return}
  var step=Math.pow(10,Math.floor(Math.log10(max))),nice=Math.ceil(max/step)*step;if(nice/step<3){step/=2}
  var bw=pw/days.length,gap=Math.min(2,bw*.25),svg='';
  for(var v=0;v<=nice;v+=step){var y=T+ph-v/nice*ph;svg+='<line class="gl" x1="'+L+'" x2="'+(W-4)+'" y1="'+y+'" y2="'+y+'"/><text class="ax" x="'+(L-6)+'" y="'+(y+4)+'" text-anchor="end">'+nf.format(v)+'</text>'}
  var lab=Math.ceil(days.length/6);
  days.forEach(function(d,i){
    var x=L+i*bw,y0=T+ph,parts=[];
    series.forEach(function(s){var v=s.values[i];if(!(v>0))return;var h=v/nice*ph;parts.push({y:y0-h,h:h,c:s.color});y0-=h});
    parts.forEach(function(p,k){var top=k===parts.length-1,hh=Math.max(p.h-(top?0:2),1),r=top?Math.min(4,bw/2-gap):0;
      svg+='<path fill="'+p.c+'" d="'+roundTop(x+gap/2,p.y+(top?0:2),bw-gap,hh,r)+'"/>'});
    svg+='<rect class="hit" data-i="'+i+'" x="'+x+'" y="'+T+'" width="'+bw+'" height="'+ph+'" fill="transparent"/>';
    if(i%lab===0)svg+='<text class="ax" x="'+(x+bw/2)+'" y="'+(H-6)+'" text-anchor="middle">'+d.slice(8,10)+'.'+d.slice(5,7)+'</text>';
  });
  el.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Günlük grafik">'+svg+'</svg>';
  el.querySelectorAll('.hit').forEach(function(r){
    r.addEventListener('mousemove',function(e){var i=+r.dataset.i,d=new Date(days[i]+'T00:00:00Z');
      var html='<b>'+d.toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})+'</b><br>';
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
function num(v){return v?nf.format(v):'<span class="z">0</span>'}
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
  var h=location.hash.slice(1),id=APP_ORDER.filter(function(a){return D.apps[a]&&D.apps[a].key===h})[0]||'',tab=id?'app':h==='site'?'site':h==='kontrol'?'check':'home';
  if(id!==state.app){state.app=id;log.cc='';log.n=50}
  state.tab=tab;
  document.querySelectorAll('[data-tab]').forEach(function(x){x.hidden=x.dataset.tab!==tab});
  $('#tabs').hidden=tab==='app';   // uygulama sayfası tek başına gösterilebilsin diye menü gizlenir
  document.querySelectorAll('#tabs a').forEach(function(x){x.classList.toggle('on',x.dataset.t===tab)});
  $('#sales-missing').hidden=!!(D.sales&&D.sales.rows)||(tab!=='home'&&tab!=='app');
  render();
}
function render(){if(state.tab==='app')renderApp();else if(state.tab==='home')renderHome();else if(state.tab==='site')renderSite()}

/* ---------- uygulamalar ---------- */
function spark(v){var max=Math.max.apply(null,v)||1,w=100/v.length;return '<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">'+v.map(function(x,i){var h=Math.max(x>0?x/max*26:0,.8);return '<rect x="'+(i*w+w*.12)+'" y="'+(28-h)+'" width="'+w*.76+'" height="'+h+'"/>'}).join('')+'</svg>'}
function renderHome(){
  var days=daysBack(30,lastDay()),sum=blank(),any=!!(D.views&&D.views.rows&&D.views.rows.length);
  $('#cards').innerHTML=APP_ORDER.filter(function(a){return D.apps[a]}).map(function(a){
    var t=blank(),per={},i=info(a);
    appRows(a).forEach(function(r){tally(t,r);tally(sum,r);if(r[3]==='download')per[r[0]]=(per[r[0]]||0)+r[4]});
    viewRows(a).forEach(function(r){tallyView(t,r);tallyView(sum,r)});
    var hv=viewRows(a).length>0,wait='<small>bekleniyor</small>',cell=function(l,v){return '<div><dt>'+l+'</dt><dd>'+v+'</dd></div>'};
    var last=days.reduce(function(s,d){return s+(per[d]||0)},0);
    return '<a class="appc" href="#'+D.apps[a].key+'" style="--ac:'+COLORS[APP_ORDER.indexOf(a)]+'"><div class="ah">'+icon(a,'big')+'<div><b>'+esc(D.apps[a].name)+'</b><span>'+stars(i)+'</span></div><i class="go">›</i></div>'+
      '<dl>'+cell('Görülme',hv?nf.format(t.seen):wait)+cell('Sayfasına giren',hv?nf.format(t.view):wait)+cell('İndirme',nf.format(t.download))+cell('Ücretli satış',nf.format(t.sold))+cell('Kazanç',tl0(t.earn))+cell('Yorum',revCount(a))+'</dl>'+
      spark(days.map(function(d){return Math.max(0,per[d]||0)}))+'<p>Son 30 günde '+nf.format(last)+' indirme</p></a>'}).join('');
  // ay ay kazanç: satırlar ay, sütunlar uygulama
  var end=lastDay(),apps=APP_ORDER.filter(function(a){return D.apps[a]}),per={},tot={},firstDay=end;
  apps.forEach(function(a){appRows(a).forEach(function(r){if(r[0]<firstDay)firstDay=r[0];if(!r[5])return;var k=r[0].slice(0,7);per[k]=per[k]||{};add(per[k][a]=per[k][a]||{},r[6],r[5]);add(per[k].all=per[k].all||{},r[6],r[5]);add(tot[a]=tot[a]||{},r[6],r[5]);add(tot.all=tot.all||{},r[6],r[5])})});
  $('#hmonths').innerHTML=salesRows().length?'<tr><th>Ay</th>'+apps.map(function(a){return '<th class="n">'+esc(D.apps[a].name)+'</th>'}).join('')+'<th class="n">Toplam</th></tr>'+monthKeys(firstDay,end).map(function(k){var p=per[k]||{};
    return '<tr><td>'+monthName(k,end)+'</td>'+apps.map(function(a){return earnTd(p[a]||{})}).join('')+'<td class="n"><b>'+fmTL(p.all||{})+'</b></td></tr>'}).join('')+'<tr class="sum"><td>Toplam</td>'+apps.map(function(a){return earnTd(tot[a]||{})}).join('')+'<td class="n">'+fmTL(tot.all||{})+'</td></tr>':'<tr><td class="empty">Henüz veri yok.</td></tr>';
  $('#totals').innerHTML=(any?tile("App Store'da görülme",nf.format(sum.seen))+tile('Sayfaya giren',nf.format(sum.view)):'')+tile('Toplam indirme',nf.format(sum.download))+tile('Ücretli satış',nf.format(sum.sold))+tile('Toplam kazanç',tileTL(sum.earn));
}
function tl0(m){var t=toTL(m);return new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:0}).format(t.tl)+(t.rest.length?' +':'')}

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

  $('#ahero').style.setProperty('--ac',color);
  $('#ahero').innerHTML=icon(a,'huge')+'<div class="at"><h1>'+esc(D.apps[a].name)+'</h1><p>'+stars(i)+' · '+revCount(a)+' yorum'+(i.version?' · Sürüm '+esc(i.version)+(i.released?', '+day(i.released):''):'')+'</p></div><div class="al"><a href="https://apps.apple.com/app/id'+a+'" target="_blank" rel="noopener">App Store</a><a href="../'+D.apps[a].key+'/" target="_blank" rel="noopener">Tanıtım sayfası</a></div>';

  // yolculuk
  var step=function(l,v,s){return '<div class="step"><span>'+l+'</span><b>'+v+'</b><em>'+(s||'&nbsp;')+'</em></div>'},left=Math.max(0,cur.left);
  $('#funnel').className='funnel'+(hasV?hasTap?'':' four':' two');
  $('#funnel').innerHTML=(hasV?step("App Store'da görüldü",nf.format(cur.seen),'kez listede ya da aramada')+step('Sayfasına girdi',nf.format(cur.view),'kişi'):'')+step('İndirdi',nf.format(cur.download),dlt(cur.download,prev.download)||'ilk indirme')+step('Satın aldı',nf.format(cur.sold),cur.download?'indirenlere oranı '+pct(cur.sold,cur.download):'')+
    (hasTap?'<div class="step out"><span>Girdi, baktı, indirmedi</span><b>'+nf.format(left)+'</b><em>'+(cur.view?'sayfaya girenlerin yaklaşık '+pct(left,cur.view)+' kadarı':'&nbsp;')+'</em></div>':'');
  var vf=views.length?views[0][0]:'';
  $('#viewnote').innerHTML=hasV?'Görülme ve sayfaya girme sayıları '+day(vf)+' gününden beri var. “Kişi” Apple’ın günlük tekil sayımıdır: aynı kişi iki ayrı gün girerse iki kez sayılır. Apple gizlilik için bu sayılara küçük bir sapma ekler, çok az kişilik verileri göstermez. Aramadan sayfaya girmeden de indirilebildiği için adımlar birbirine tam eşit çıkmaz.':"App Store'da görülme ve sayfaya girme sayıları Apple'dan ilk rapor gelince burada görünecek.";

  // grafik
  $('#metric [data-m=view]').hidden=!hasV;
  var m=state.metric==='view'&&!hasV?'dl':state.metric,V={dl:['İlk indirme',function(x){return x.download}],view:['Sayfaya giren',function(x){return x.view}],earn:['Kazanç',function(x){return toTL(x.earn).tl}]}[m];
  document.querySelectorAll('#metric button').forEach(function(b){b.classList.toggle('on',b.dataset.m===m)});
  stacked($('#chart'),days,[{name:V[0],color:color,values:days.map(function(k){return by[k]?V[1](by[k]):0})}],m==='earn'?function(v){return money(v,'TRY')}:null);

  // ülkeler
  var cl=Object.keys(cc).filter(function(k){return cc[k].download||cc[k].view||cc[k].seen||cc[k].sold}).sort(function(x,y){return cc[y].download-cc[x].download||cc[y].view-cc[x].view||country(x).localeCompare(country(y),'tr')});
  var dc=cl.filter(function(k){return cc[k].download>0}).length;
  $('#ccount').textContent=dc?'· '+dc+' ülkede indirildi':'';
  $('#ctable').innerHTML=cl.length?'<tr><th>Ülke</th>'+(hasV?'<th class="n">Görüldü</th><th class="n">Sayfaya girdi</th>':'')+'<th class="n">İndirdi</th><th class="n">Satış</th><th class="n">Kazanç</th></tr>'+cl.map(function(k){var x=cc[k];
    return '<tr><td>'+esc(country(k))+'</td>'+(hasV?'<td class="n">'+num(x.seen)+'</td><td class="n">'+num(x.view)+'</td>':'')+'<td class="n"><b>'+num(x.download)+'</b></td><td class="n">'+num(x.sold)+'</td><td class="n">'+(Object.keys(x.earn).length?fmTL(x.earn):num(0))+'</td></tr>'}).join(''):'<tr><td class="empty">Bu dönemde veri yok.</td></tr>';
  var SRC={'app store search':"App Store'da arama",'app store browse':"App Store'da gezinirken",'app referrer':'Başka bir uygulamadan','web referrer':'Bir web sitesinden','app clip':'App Clip','notification':'App Store bildirimi','unavailable':'Bilinmiyor'},sl={};
  Object.keys(src).forEach(function(k){var l=SRC[k.toLowerCase()]||k||'Bilinmiyor';sl[l]=(sl[l]||0)+src[k]});
  if(hasV)bars($('#sources'),Object.keys(sl).map(function(k){return [k,sl[k]]}).filter(function(x){return x[1]>0}).sort(function(x,y){return y[1]-x[1]}));else $('#sources').innerHTML='<p class="empty">Apple’dan ilk rapor bekleniyor.</p>';
  var site=((D.site&&D.site.clicks)||[]).filter(function(x){return x[0]===D.apps[a].key}).reduce(function(t,x){return t+x[2].reduce(function(s,y){return s+(on[y[0]]?y[1]:0)},0)},0);
  $('#fromsite').textContent=D.site&&D.site.clicks?"Kendi web sitemizden App Store'a geçen: "+nf.format(site):'';

  // satış ve kazanç
  var paidKnown=salesRows().some(function(r){return r.length>10}),ce=toTL(cur.earn).tl,pe=toTL(prev.earn).tl;
  $('#mtiles').innerHTML=tile('Kazanç <small>(Apple payı ve vergiler düşülmüş)</small>',tileTL(cur.earn),pe>0?dlt(ce,pe):'')+tile('Müşterilerin ödediği',paidKnown?tileTL(cur.paid):'–')+tile('Ücretli satış',nf.format(cur.sold),dlt(cur.sold,prev.sold))+tile('İade',nf.format(cur.refund));
  // ay ay (dönem seçiminden bağımsız)
  var mo={},mt=blank();
  rows.forEach(function(r){tally(mo[r[0].slice(0,7)]=mo[r[0].slice(0,7)]||blank(),r);tally(mt,r)});
  views.forEach(function(r){tallyView(mo[r[0].slice(0,7)]=mo[r[0].slice(0,7)]||blank(),r);tallyView(mt,r)});
  var vm=views.reduce(function(m,r){return r[0]<m?r[0]:m},'9').slice(0,7);   // Apple'ın veri vermeye başladığı ay; öncesi 0 değil, bilinmiyor
  var mrow=function(name,t,cls,k){return '<tr'+(cls||'')+'><td>'+name+'</td>'+earnTd(t.earn)+'<td class="n">'+(paidKnown?Object.keys(t.paid).length?fmTL(t.paid):num(0):'–')+'</td><td class="n">'+num(t.sold)+'</td><td class="n">'+num(t.refund)+'</td><td class="n">'+num(t.download)+'</td>'+(hasV?'<td class="n">'+(k&&k<vm?'–':num(t.view))+'</td>':'')+'</tr>'};
  $('#months').innerHTML=rows.length||views.length?'<tr><th>Ay</th><th class="n">Kazanç</th><th class="n">Müşterilerin ödediği</th><th class="n">Ücretli satış</th><th class="n">İade</th><th class="n">İndirme</th>'+(hasV?'<th class="n">Sayfaya giren</th>':'')+'</tr>'+monthKeys(first,end).map(function(k){return mrow(monthName(k,end),mo[k]||blank(),'',k)}).join('')+mrow('Toplam',mt,' class="sum"'):'<tr><td class="empty">Henüz veri yok.</td></tr>';
  var pl=Object.keys(prods).sort(function(x,y){return toTL(prods[y].earn).tl-toTL(prods[x].earn).tl});
  $('#products').innerHTML=pl.length?'<tr><th>Ürün</th><th class="n">Kazanç</th><th class="n">Müşterilerin ödediği</th><th class="n">Satış</th><th class="n">İade</th></tr>'+pl.map(function(k){var t=prods[k],o=originals(t.earn),os=o?o.split(' · '):[];
    return '<tr><td>'+esc(k)+'</td><td class="n"><b>'+fmTL(t.earn)+'</b>'+(os.length===1?'<br><small>'+o+'</small>':os.length?'<details><summary>'+os.length+' para birimi</summary>'+os.map(function(x){return '<span>'+x+'</span>'}).join('')+'</details>':'')+'</td><td class="n">'+(paidKnown?fmTL(t.paid):'–')+'</td><td class="n">'+num(t.sold)+'</td><td class="n">'+num(t.refund)+'</td></tr>'}).join(''):'<tr><td class="empty">Bu dönemde ücretli satış yok.</td></tr>';
  $('#fxnote').innerHTML=D.fx?'TL tutarları '+day(D.fx.date)+' kuruyla yaklaşık hesaplanır; Apple ödemeyi kendi kuruyla yapar. <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a>':'';

  // puan ve yorumlar (dönemden bağımsız)
  var rt=(D.ratings||{})[a]||{},rk=Object.keys(rt).filter(function(k){return rt[k].count}).sort(function(x,y){return rt[y].count-rt[x].count});
  $('#ratings').innerHTML=rk.length?'<tr><th>Ülke</th><th class="n">Ortalama</th><th class="n">Oy</th></tr>'+rk.map(function(k){return '<tr><td>'+esc(country(k))+'</td><td class="n">'+rt[k].avg.toFixed(1).replace('.',',')+' ★</td><td class="n">'+nf.format(rt[k].count)+'</td></tr>'}).join(''):'<tr><td class="empty">Henüz puan yok.</td></tr>';
  var rv=((D.reviews||{})[a]||[]).slice().sort(function(x,y){return x.date<y.date?1:-1});
  $('#reviews').innerHTML=rv.length?rv.slice(0,30).map(function(r){return '<div class="rv"><div class="h"><span class="st" aria-label="'+r.rating+' yıldız">'+'★'.repeat(r.rating)+'☆'.repeat(5-r.rating)+'</span><span>'+esc(country(r.cc))+' · '+(r.date?day(r.date.slice(0,10)):'')+'</span></div><b>'+esc(r.title)+'</b><p>'+esc(r.text)+'</p></div>'}).join(''):'<p class="empty">Henüz yorum yok.</p>';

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
  box.querySelector('.sum').textContent=L.length?nf.format(L.length)+' kayıt, en yeni üstte':'';
  var amt=function(m){var o=originals(m),t=fmTL(m);return Object.keys(m).length?t+(o&&o!==t?' <small>('+o+')</small>':''):'–'};
  box.querySelector('table').innerHTML=L.length?'<tr><th>Tarih</th><th>Ülke</th><th>İşlem</th><th class="n">Adet</th>'+(cash?'<th class="n">Kazanç</th><th class="n">Müşterinin ödediği</th><th>Ürün</th>':'')+'</tr>'+L.slice(0,log.n).map(function(g){
    return '<tr><td>'+day(g.d)+'</td><td>'+esc(country(g.cc))+'</td><td>'+kindName(g)+'</td><td class="n">'+nf.format(g.n)+'</td>'+(cash?'<td class="n">'+amt(g.earn)+'</td><td class="n">'+amt(g.paid)+'</td><td>'+esc(g.prod||'–')+'</td>':'')+'</tr>'}).join(''):'<tr><td class="empty">Bu dönemde kayıt yok.</td></tr>';
  box.querySelector('.more').hidden=L.length<=log.n;
}
function pick(sel,fn){$(sel).addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});fn(b)})}

/* ---------- web sitesi ---------- */
function renderSite(){
  var s=D.site;$('#site-missing').hidden=!!s;
  if(!s){$('#stiles').innerHTML='';$('#visits-chart').innerHTML='<p class="empty">Veri bekleniyor.</p>';['#pages','#slocs','#refs','#clk-app','#clk-at'].forEach(function(id){$(id).innerHTML=''});return}
  var daily=(s.daily||[]),n=Math.min(state.days||daily.length,daily.length),cur=daily.slice(-n),prev=daily.slice(-2*n,-n);
  var sum=function(a){return a.reduce(function(t,x){return t+x[1]},0)};
  var cc=clicks(s.clicks,cur),cp=clicks(s.clicks,prev);
  $('#stiles').innerHTML=tile('Ziyaretçi ('+n+' gün)',nf.format(sum(cur)),prev.length===n?delta(sum(cur),sum(prev)):'')+(n<daily.length?tile('Ziyaretçi ('+daily.length+' gün)',nf.format(sum(daily))):'')+tile('Günlük ortalama',nf.format(Math.round(sum(cur)/(n||1))))+(s.clicks?tile("App Store'a geçen ("+n+' gün)',nf.format(cc.total),cp.total?delta(cc.total,cp.total):''):'');
  stacked($('#visits-chart'),cur.map(function(x){return x[0]}),[{name:'Ziyaretçi',color:'var(--navy)',values:cur.map(function(x){return x[1]})}]);
  bars($('#pages'),(s.pages||[]).map(function(x){return [x[0]||x[1],x[2]]}).slice(0,10));
  bars($('#slocs'),(s.locations||[]).map(function(x){return [x[0]?country(x[0].split('-')[0]):x[1],x[2]]}).slice(0,10));
  bars($('#refs'),(s.toprefs||[]).map(function(x){return [x[1]||'(doğrudan)',x[2]]}).slice(0,10));
  bars($('#clk-app'),cc.app);bars($('#clk-at'),cc.at);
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
  fetch(R+'/commits?per_page=8').then(function(r){return r.json()}).then(function(c){
    $('#commits').innerHTML=c.map(function(x){var d=new Date(x.commit.author.date);return '<li><a href="'+esc(x.html_url)+'" target="_blank" rel="noopener">'+esc(x.commit.message.split('\n')[0])+'</a><br><small>'+d.toLocaleString('tr-TR',{dateStyle:'medium',timeStyle:'short'})+'</small></li>'}).join('')}).catch(function(){$('#commits').innerHTML='<li class="empty">GitHub şu an yanıt vermedi.</li>'});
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
  $('#logout').addEventListener('click',function(){try{localStorage.removeItem(KEY);sessionStorage.removeItem(KEY)}catch(_){}location.reload()});
  document.querySelectorAll('[data-range]').forEach(function(box){box.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;state.days=+b.dataset.d;log.n=50;
    document.querySelectorAll('[data-range] button').forEach(function(x){x.classList.toggle('on',x.dataset.d===b.dataset.d)});render()})});
  pick('#metric',function(b){state.metric=b.dataset.m;renderApp()});
  pick('#log .seg',function(b){log.kind=b.dataset.k;log.n=50;renderLog()});
  $('#ccf').addEventListener('change',function(){log.cc=this.value;log.n=50;renderLog()});
  $('#log .more').addEventListener('click',function(){log.n+=100;renderLog()});
  addEventListener('hashchange',function(){if(D){route();scrollTo(0,0)}});
  var t;addEventListener('resize',function(){clearTimeout(t);t=setTimeout(function(){if(D)render()},200)});
  var pw=null;try{pw=sessionStorage.getItem(KEY)||localStorage.getItem(KEY)}catch(_){}
  if(pw)open(pw,false);
});
})();
