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
var D=null, state={days:30,app:'',cc:''}, LOG=[], LOGS={dlog:{kind:'first',n:50},slog:{kind:'sale',n:50}};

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
  var sel=$('#appf');APP_ORDER.forEach(function(id){if(D.apps[id]){var o=document.createElement('option');o.value=id;o.textContent=D.apps[id].name;sel.appendChild(o)}});
  fillCountries();render();siteControl();return true;
}

/* ---------- yardımcılar ---------- */
function iso(d){return d.toISOString().slice(0,10)}
function daysBack(n,end){var out=[],e=new Date(end+'T00:00:00Z');for(var i=n-1;i>=0;i--){out.push(iso(new Date(e.getTime()-i*864e5)))}return out}
function sinceFirst(){var d=lastDay(),f=((D.sales&&D.sales.rows)||[]).reduce(function(m,r){return r[0]<m?r[0]:m},d);return Math.max(1,Math.round((new Date(d)-new Date(f))/864e5)+1)}
function lastDay(){var ds=Object.keys((D.sales&&D.sales.days)||{}).sort();return ds.length?ds[ds.length-1]:iso(new Date(Date.now()-864e5))}
function appOf(row,skuMap){if(D.apps[row[1]])return row[1];return skuMap[row[8]]||skuMap[row[7]]||null}
function tile(label,val,sub){return '<div class="tile"><span>'+esc(label)+'</span><b>'+val+'</b>'+(sub?'<em>'+sub+'</em>':'')+'</div>'}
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
/* Satır: [gün, uygulama, ülke, tür, adet, kazanç, para birimi, sku, üst sku, ürün, ödenen, ödeme para birimi] */
function blank(){return {download:0,redownload:0,update:0,sold:0,refund:0,paid:{},earn:{}}}
function tally(o,r){
  if(o[r[3]]!=null)o[r[3]]+=r[4];
  if(r[5]||r[10]){if(r[4]<0)o.refund-=r[4];else o.sold+=r[4];add(o.paid,r[11],r[10]);add(o.earn,r[6],r[5])}
}
function day(d,o){return new Date(d+'T00:00:00Z').toLocaleDateString('tr-TR',Object.assign({timeZone:'UTC'},o||{day:'numeric',month:'short',year:'numeric'}))}
function fillCountries(){
  var n={};((D.sales&&D.sales.rows)||[]).forEach(function(r){if(r[2])n[r[2]]=1});
  Object.keys(n).map(function(c){return [c,country(c)]}).sort(function(a,b){return a[1].localeCompare(b[1],'tr')}).forEach(function(x){var o=document.createElement('option');o.value=x[0];o.textContent=x[1];$('#ccf').appendChild(o)});
}
function legend(el,series){el.innerHTML=series.length>1?series.map(function(s){return '<span><i style="background:'+s.color+'"></i>'+esc(s.name)+'</span>'}).join(''):''}
function appCell(a){return '<img class="ic" src="../assets/store/'+ICON[a]+'_icon.webp" alt="">'+esc(D.apps[a].name)}
function num(v){return v?nf.format(v):'<span class="z">0</span>'}

function render(){
  var S=D.sales,has=!!(S&&S.rows),appIds=state.app?[state.app]:APP_ORDER;
  $('#sales-missing').hidden=has;
  var end=lastDay(),days=daysBack(state.days,end),prevDays=daysBack(state.days*2,end).slice(0,state.days);
  var inCur={},inPrev={};days.forEach(function(d){inCur[d]=1});prevDays.forEach(function(d){inPrev[d]=1});
  var all=(S&&S.rows)||[],skuMap={};all.forEach(function(r){if(D.apps[r[1]]&&r[7])skuMap[r[7]]=r[1]});
  var cur=blank(),prev=blank(),dl={},earnDay={},byCountry={},byApp={},prods={};
  LOG=[];var logIdx={},hasPrev=!!(S&&S.days&&S.days[prevDays[0]]),dlt=function(c,p){return hasPrev?delta(c,p):''};
  all.forEach(function(r){
    var a=appOf(r,skuMap);if(!a||appIds.indexOf(a)<0||(state.cc&&r[2]!==state.cc))return;
    if(inPrev[r[0]])tally(prev,r);
    if(!inCur[r[0]])return;
    tally(cur,r);tally(byApp[a]=byApp[a]||blank(),r);
    var c=byCountry[r[2]]=byCountry[r[2]]||{all:blank(),apps:{},last:''};tally(c.all,r);
    if(r[3]==='download'){
      var x=dl[a]=dl[a]||{};x[r[0]]=(x[r[0]]||0)+r[4];
      c.apps[a]=(c.apps[a]||0)+r[4];if(r[4]>0&&r[0]>c.last)c.last=r[0];
    }
    var sale=!!(r[5]||r[10]),prod=r[3]==='iap'||r[3]==='restore'?(r[9]||r[7]):'';
    if(sale){
      var e=earnDay[a]=earnDay[a]||{};add(e[r[0]]=e[r[0]]||{},r[6],r[5]);
      var pk=a+'|'+prod;tally((prods[pk]=prods[pk]||{app:a,name:prod||'Uygulamanın kendisi',t:blank()}).t,r);
    }
    // aynı gün, uygulama, ülke ve işlem tek satırda toplanır (Apple cihaz ve sürüme göre ayırıyor)
    var k=[r[0],a,r[2],r[3],prod,sale,r[4]<0,r[6],r[11]].join('|'),g=logIdx[k];
    if(!g){g=logIdx[k]={d:r[0],a:a,cc:r[2],kind:r[3],prod:prod,sale:sale,n:0,paid:{},earn:{}};LOG.push(g)}
    g.n+=r[4];add(g.paid,r[11],r[10]);add(g.earn,r[6],r[5]);
  });
  LOG.sort(function(x,y){return x.d<y.d?1:x.d>y.d?-1:y.n-x.n});

  // indirmeler
  $('#tiles').innerHTML=has?tile('İlk indirme',nf.format(cur.download),dlt(cur.download,prev.download))+tile('Yeniden indirme',nf.format(cur.redownload))+tile('Güncelleme',nf.format(cur.update)):'';
  var series=appIds.map(function(a){return {name:D.apps[a].name,color:COLORS[APP_ORDER.indexOf(a)],values:days.map(function(d){return (dl[a]||{})[d]||0})}});
  var wait='<p class="empty">Veri bekleniyor.</p>';
  if(has){stacked($('#dl-chart'),days,series);legend($('#dl-legend'),series)}else{$('#dl-chart').innerHTML=wait;$('#dl-legend').innerHTML=''}
  var cl=Object.keys(byCountry).filter(function(c){return byCountry[c].all.download}).sort(function(a,b){return byCountry[b].all.download-byCountry[a].all.download||country(a).localeCompare(country(b),'tr')});
  $('#ccount').textContent=cl.length?'· toplam '+cl.length+' ülke':'';
  bars($('#countries'),cl.slice(0,15).map(function(c){return [country(c),byCountry[c].all.download]}));
  $('#pivot').innerHTML=cl.length?'<tr><th>Ülke</th>'+(appIds.length>1?appIds.map(function(a){return '<th class="n">'+esc(D.apps[a].name)+'</th>'}).join(''):'')+'<th class="n">Toplam</th><th class="n">Son indirme</th></tr>'+cl.map(function(c){var x=byCountry[c];
    return '<tr><td><button class="cc" data-cc="'+esc(c)+'">'+esc(country(c))+'</button></td>'+(appIds.length>1?appIds.map(function(a){return '<td class="n">'+num(x.apps[a])+'</td>'}).join(''):'')+'<td class="n"><b>'+nf.format(x.all.download)+'</b></td><td class="n">'+(x.last?day(x.last):'–')+'</td></tr>'}).join(''):'<tr><td class="empty">Bu dönemde indirme yok.</td></tr>';

  // satış ve kazanç
  var paidKnown=all.some(function(r){return r.length>10});
  var paidOf=function(t){return paidKnown?fmTL(t.paid):'–'};
  $('#mtiles').innerHTML=has?tile('Ücretli satış',nf.format(cur.sold),dlt(cur.sold,prev.sold))+tile('Müşterilerin ödediği',paidKnown?tileTL(cur.paid):'–')+tile('Kazancın (Apple payı düşülmüş)',tileTL(cur.earn),toTL(prev.earn).tl>0?dlt(toTL(cur.earn).tl,toTL(prev.earn).tl):'')+tile('İade',nf.format(cur.refund)):'';
  var ms=appIds.map(function(a){return {name:D.apps[a].name,color:COLORS[APP_ORDER.indexOf(a)],values:days.map(function(d){return toTL((earnDay[a]||{})[d]||{}).tl})}});
  if(has){stacked($('#m-chart'),days,ms,function(v){return money(v,'TRY')});legend($('#m-legend'),ms)}else{$('#m-chart').innerHTML=wait;$('#m-legend').innerHTML=''}
  bars($('#m-countries'),Object.keys(byCountry).map(function(c){return [country(c)+' ('+nf.format(byCountry[c].all.sold)+' satış)',toTL(byCountry[c].all.earn).tl]}).filter(function(x){return x[1]>0}).sort(function(a,b){return b[1]-a[1]}).slice(0,15),function(v){return money(v,'TRY')});
  var earnCell=function(t){var o=originals(t.earn);return '<td class="n"><b>'+fmTL(t.earn)+'</b>'+(o?o.indexOf(' · ')<0?'<br><small>'+o+'</small>':'<details><summary>'+o.split(' · ').length+' para birimi</summary>'+o.split(' · ').map(function(x){return '<span>'+x+'</span>'}).join('')+'</details>':'')+'</td>'};
  // bugüne kadar toplam: dönem, uygulama ve ülke süzgeçlerine bakmaz
  var life={},sum=blank(),first={};
  all.forEach(function(r){var a=appOf(r,skuMap);if(!a)return;tally(life[a]=life[a]||blank(),r);tally(sum,r);if((r[5]||r[10])&&r[4]>0&&(!first[a]||r[0]<first[a]))first[a]=r[0]});
  var lifeRow=function(name,t,f,cls){return '<tr'+(cls||'')+'><td>'+name+'</td>'+earnCell(t)+'<td class="n">'+paidOf(t)+'</td><td class="n">'+num(t.sold)+'</td><td class="n">'+num(t.refund)+'</td><td class="n">'+(f?day(f):'–')+'</td></tr>'};
  $('#lifetime').innerHTML='<tr><th>Uygulama</th><th class="n">Kazancın</th><th class="n">Müşterilerin ödediği</th><th class="n">Ücretli satış</th><th class="n">İade</th><th class="n">İlk satış</th></tr>'+APP_ORDER.map(function(a){return lifeRow(appCell(a),life[a]||blank(),first[a])}).join('')+lifeRow('Toplam',sum,'',' class="sum"');
  $('#apptable').innerHTML='<tr><th>Uygulama</th><th class="n">Kazancın</th><th class="n">Müşterilerin ödediği</th><th class="n">Ücretli satış</th><th class="n">İade</th></tr>'+appIds.map(function(a){var b=byApp[a]||blank();
    return '<tr><td>'+appCell(a)+'</td>'+earnCell(b)+'<td class="n">'+paidOf(b)+'</td><td class="n">'+num(b.sold)+'</td><td class="n">'+num(b.refund)+'</td></tr>'}).join('');
  var pl=Object.keys(prods).map(function(k){return prods[k]}).sort(function(x,y){return toTL(y.t.earn).tl-toTL(x.t.earn).tl});
  $('#products').innerHTML=pl.length?'<tr><th>Ürün</th><th>Uygulama</th><th class="n">Kazancın</th><th class="n">Müşterilerin ödediği</th><th class="n">Satış</th><th class="n">İade</th></tr>'+pl.map(function(p){return '<tr><td>'+esc(p.name)+'</td><td>'+esc(D.apps[p.app].name)+'</td>'+earnCell(p.t)+'<td class="n">'+paidOf(p.t)+'</td><td class="n">'+num(p.t.sold)+'</td><td class="n">'+num(p.t.refund)+'</td></tr>'}).join(''):'<tr><td class="empty">Bu dönemde ücretli satış yok.</td></tr>';
  $('#fxnote').innerHTML=D.fx?'TL tutarları '+day(D.fx.date)+' kuruyla yaklaşık hesaplanır; Apple ödemeyi kendi kuruyla yapar. <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a>':'TL dışındaki satışların TL karşılığı bir sonraki günlük güncellemeden sonra görünecek.';
  Object.keys(LOGS).forEach(function(id){LOGS[id].n=50;renderLog(id)});

  // puanlar
  var rr=[];appIds.forEach(function(a){var rt=(D.ratings||{})[a]||{};Object.keys(rt).forEach(function(cc){if(rt[cc].count&&inCC(cc))rr.push([a,cc,rt[cc]])})});
  rr.sort(function(x,y){return y[2].count-x[2].count});
  $('#ratings').innerHTML=rr.length?'<tr><th>Uygulama</th><th>Ülke</th><th class="n">Ortalama</th><th class="n">Puan sayısı</th><th>Sürüm</th></tr>'+rr.map(function(x){return '<tr><td>'+esc(D.apps[x[0]].name)+'</td><td>'+esc(country(x[1]))+'</td><td class="n">'+x[2].avg.toFixed(1)+' ★</td><td class="n">'+nf.format(x[2].count)+'</td><td>'+esc(x[2].version||'')+'</td></tr>'}).join(''):'<tr><td class="empty">Henüz puan yok.</td></tr>';
  // yorumlar
  var rv=[];appIds.forEach(function(a){((D.reviews||{})[a]||[]).forEach(function(r){if(inCC(r.cc))rv.push([a,r])})});
  rv.sort(function(x,y){return x[1].date<y[1].date?1:-1});
  $('#reviews').innerHTML=rv.length?rv.slice(0,30).map(function(x){var r=x[1];return '<div class="rv"><div class="h"><span>'+esc(D.apps[x[0]].name)+' · '+esc(country(r.cc))+'</span><span>'+esc((r.date||'').slice(0,10))+'</span></div><span class="st" aria-label="'+r.rating+' yıldız">'+'★'.repeat(r.rating)+'☆'.repeat(5-r.rating)+'</span><b>'+esc(r.title)+'</b><p>'+esc(r.text)+'</p></div>'}).join(''):'<p class="empty">Henüz yorum yok.</p>';
  renderSite();
}

/* ---------- gün gün kayıtlar ---------- */
function inCC(cc){return !state.cc||String(cc).toUpperCase()===state.cc}
function kindName(g){
  if(g.kind==='iap'||g.sale)return g.n<0?'İade':g.sale?'Satış':'Ücretsiz deneme / hediye';
  return {download:'İlk indirme',redownload:'Yeniden indirme',update:'Güncelleme',restore:'Satın almayı geri yükleme'}[g.kind]||'Diğer';
}
var SHOW={
  first:function(g){return g.kind==='download'},
  all:function(g){return /^(download|redownload|update)$/.test(g.kind)},
  sale:function(g){return g.sale},
  free:function(g){return g.kind==='iap'&&!g.sale}
};
function renderLog(id){
  var v=LOGS[id],box=$('#'+id),L=LOG.filter(SHOW[v.kind]),cash=id==='slog';
  box.querySelector('.sum').textContent=L.length?nf.format(L.length)+' kayıt, en yeni üstte':'';
  var amt=function(m){var o=originals(m),t=fmTL(m);return Object.keys(m).length?t+(o&&o!==t?' <small>('+o+')</small>':''):'–'};
  box.querySelector('table').innerHTML=L.length?'<tr><th>Tarih</th><th>Uygulama</th><th>Ülke</th><th>İşlem</th><th class="n">Adet</th>'+(cash?'<th class="n">Kazancın</th><th class="n">Müşterinin ödediği</th><th>Ürün</th>':'')+'</tr>'+L.slice(0,v.n).map(function(g){
    return '<tr><td>'+day(g.d,state.days>90?null:{day:'numeric',month:'short',weekday:'short'})+'</td><td>'+appCell(g.a)+'</td><td>'+esc(country(g.cc))+'</td><td>'+kindName(g)+'</td><td class="n">'+nf.format(g.n)+'</td>'+(cash?'<td class="n">'+amt(g.earn)+'</td><td class="n">'+amt(g.paid)+'</td><td>'+esc(g.prod||'–')+'</td>':'')+'</tr>'}).join(''):'<tr><td class="empty">Bu dönemde kayıt yok.</td></tr>';
  box.querySelector('.more').hidden=L.length<=v.n;
}

/* ---------- web sitesi ---------- */
function renderSite(){
  var s=D.site;$('#site-missing').hidden=!!s;
  if(!s){$('#stiles').innerHTML='';$('#visits-chart').innerHTML='<p class="empty">Veri bekleniyor.</p>';['#pages','#slocs','#refs','#clk-app','#clk-at'].forEach(function(id){$(id).innerHTML=''});return}
  var daily=(s.daily||[]),n=Math.min(state.days,daily.length),cur=daily.slice(-n),prev=daily.slice(-2*n,-n);
  var sum=function(a){return a.reduce(function(t,x){return t+x[1]},0)};
  var cc=clicks(s.clicks,cur),cp=clicks(s.clicks,prev);
  $('#stiles').innerHTML=tile('Ziyaretçi ('+n+' gün)',nf.format(sum(cur)),prev.length===n?delta(sum(cur),sum(prev)):'')+(n<daily.length?tile('Ziyaretçi ('+daily.length+' gün)',nf.format(sum(daily))):'')+tile('Günlük ortalama',nf.format(Math.round(sum(cur)/(n||1))))+(s.clicks?tile("App Store'a geçen ("+n+' gün)',nf.format(cc.total),cp.total?delta(cc.total,cp.total):''):'');
  stacked($('#visits-chart'),cur.map(function(x){return x[0]}),[{name:'Ziyaretçi',color:'var(--navy)',values:cur.map(function(x){return x[1]})}]);
  var note=state.days<90?'':'';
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
  $('#range').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;state.days=+b.dataset.d||sinceFirst();this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});render()});
  $('#appf').addEventListener('change',function(){state.app=this.value;render()});
  $('#ccf').addEventListener('change',function(){state.cc=this.value;render()});
  $('#pivot').addEventListener('click',function(e){var b=e.target.closest('.cc');if(!b)return;state.cc=state.cc===b.dataset.cc?'':b.dataset.cc;$('#ccf').value=state.cc;render()});
  Object.keys(LOGS).forEach(function(id){var box=$('#'+id),v=LOGS[id];
    box.querySelector('.seg').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;v.kind=b.dataset.k;v.n=50;this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});renderLog(id)});
    box.querySelector('.more').addEventListener('click',function(){v.n+=100;renderLog(id)})});
  $('#tabs').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var t=b.dataset.t;
    this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});
    document.querySelectorAll('[data-tab]').forEach(function(x){x.hidden=x.dataset.tab!==t});
    document.querySelector('.filters').hidden=t==='check';$('#range').hidden=t==='rev';$('#appf').hidden=$('#ccf').hidden=t==='site';
    scrollTo(0,0);render()});   // grafikler ancak görünürken doğru genişliği alır
  var t;addEventListener('resize',function(){clearTimeout(t);t=setTimeout(function(){if(D)render()},200)});
  var pw=null;try{pw=sessionStorage.getItem(KEY)||localStorage.getItem(KEY)}catch(_){}
  if(pw)open(pw,false);
});
})();
