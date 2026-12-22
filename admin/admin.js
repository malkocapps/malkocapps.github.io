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
var D=null, state={days:30,app:''};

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
  render();siteControl();return true;
}

/* ---------- yardımcılar ---------- */
function iso(d){return d.toISOString().slice(0,10)}
function daysBack(n,end){var out=[],e=new Date(end+'T00:00:00Z');for(var i=n-1;i>=0;i--){out.push(iso(new Date(e.getTime()-i*864e5)))}return out}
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
function stacked(el,days,series){
  var W=el.clientWidth||600,H=240,L=34,B=22,T=8,pw=W-L-4,ph=H-B-T;
  var tot=days.map(function(_,i){return series.reduce(function(s,x){return s+x.values[i]},0)});
  var max=Math.max.apply(null,tot);
  if(!max){el.innerHTML='<p class="empty">Bu dönemde veri yok.</p>';return}
  var step=Math.pow(10,Math.floor(Math.log10(max))),nice=Math.ceil(max/step)*step;if(nice/step<3){step/=2}
  var bw=pw/days.length,gap=Math.min(2,bw*.25),svg='';
  for(var v=0;v<=nice;v+=step){var y=T+ph-v/nice*ph;svg+='<line class="gl" x1="'+L+'" x2="'+(W-4)+'" y1="'+y+'" y2="'+y+'"/><text class="ax" x="'+(L-6)+'" y="'+(y+4)+'" text-anchor="end">'+nf.format(v)+'</text>'}
  var lab=Math.ceil(days.length/6);
  days.forEach(function(d,i){
    var x=L+i*bw,y0=T+ph,parts=[];
    series.forEach(function(s){var v=s.values[i];if(!v)return;var h=v/nice*ph;parts.push({y:y0-h,h:h,c:s.color});y0-=h});
    parts.forEach(function(p,k){var top=k===parts.length-1,hh=Math.max(p.h-(top?0:2),1),r=top?Math.min(4,bw/2-gap):0;
      svg+='<path fill="'+p.c+'" d="'+roundTop(x+gap/2,p.y+(top?0:2),bw-gap,hh,r)+'"/>'});
    svg+='<rect class="hit" data-i="'+i+'" x="'+x+'" y="'+T+'" width="'+bw+'" height="'+ph+'" fill="transparent"/>';
    if(i%lab===0)svg+='<text class="ax" x="'+(x+bw/2)+'" y="'+(H-6)+'" text-anchor="middle">'+d.slice(8,10)+'.'+d.slice(5,7)+'</text>';
  });
  el.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Günlük grafik">'+svg+'</svg>';
  el.querySelectorAll('.hit').forEach(function(r){
    r.addEventListener('mousemove',function(e){var i=+r.dataset.i,d=new Date(days[i]+'T00:00:00Z');
      var html='<b>'+d.toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})+'</b><br>';
      html+=series.filter(function(s){return s.values[i]}).map(function(s){return '<i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:'+s.color+';margin-right:6px"></i>'+esc(s.name)+': '+nf.format(s.values[i])}).join('<br>')||'0';
      if(series.length>1)html+='<br>Toplam: '+nf.format(tot[i]);showTip(e,html)});
    r.addEventListener('mouseleave',hideTip);
  });
}
function roundTop(x,y,w,h,r){r=Math.max(0,Math.min(r,h,w/2));return 'M'+x+','+(y+h)+'V'+(y+r)+'Q'+x+','+y+' '+(x+r)+','+y+'H'+(x+w-r)+'Q'+(x+w)+','+y+' '+(x+w)+','+(y+r)+'V'+(y+h)+'Z'}

/* ---------- App Store ---------- */
function render(){
  var S=D.sales, appIds=state.app?[state.app]:APP_ORDER;
  $('#sales-missing').hidden=!!(S&&S.rows);
  var end=lastDay(),days=daysBack(state.days,end),prevDays=daysBack(state.days*2,end).slice(0,state.days);
  var inCur={},inPrev={};days.forEach(function(d){inCur[d]=1});prevDays.forEach(function(d){inPrev[d]=1});
  var rows=(S&&S.rows)||[],skuMap={};rows.forEach(function(r){if(D.apps[r[1]]&&r[7])skuMap[r[7]]=r[1]});
  var agg={cur:{download:0,redownload:0,update:0,iap:0},prev:{download:0}},money={},byDay={},byCountry={},byApp={};
  rows.forEach(function(r){
    var a=appOf(r,skuMap);if(!a||appIds.indexOf(a)<0)return;
    if(inPrev[r[0]]&&r[3]==='download')agg.prev.download+=r[4];
    if(!inCur[r[0]])return;
    if(agg.cur[r[3]]!=null)agg.cur[r[3]]+=r[4];
    if(r[5]&&r[6])money[r[6]]=(money[r[6]]||0)+r[5];
    var ba=byApp[a]=byApp[a]||{download:0,redownload:0,update:0,iap:0,money:{}};if(ba[r[3]]!=null)ba[r[3]]+=r[4];if(r[5]&&r[6])ba.money[r[6]]=(ba.money[r[6]]||0)+r[5];
    if(r[3]==='download'){(byDay[a]=byDay[a]||{})[r[0]]=((byDay[a]||{})[r[0]]||0)+r[4];byCountry[r[2]]=(byCountry[r[2]]||0)+r[4]}
  });
  var fm=function(m){var k=Object.keys(m);return k.length?k.map(function(c){return new Intl.NumberFormat('tr-TR',{style:'currency',currency:c,maximumFractionDigits:2}).format(m[c])}).join(' · '):'0'};
  if(S&&S.rows){
    $('#tiles').innerHTML=tile('İlk indirme',nf.format(agg.cur.download),delta(agg.cur.download,agg.prev.download))+tile('Yeniden indirme',nf.format(agg.cur.redownload))+tile('Güncelleme',nf.format(agg.cur.update))+tile('Uygulama içi satın alma',nf.format(agg.cur.iap))+tile('Gelir (Apple payı düşülmüş)',fm(money));
  }else $('#tiles').innerHTML='';
  var series=appIds.map(function(a){return {name:D.apps[a].name,color:COLORS[APP_ORDER.indexOf(a)],values:days.map(function(d){return (byDay[a]||{})[d]||0})}});
  if(S&&S.rows){stacked($('#dl-chart'),days,series);
    $('#dl-legend').innerHTML=series.length>1?series.map(function(s){return '<span><i style="background:'+s.color+'"></i>'+esc(s.name)+'</span>'}).join(''):'';}
  else{$('#dl-chart').innerHTML='<p class="empty">Veri bekleniyor.</p>';$('#dl-legend').innerHTML=''}
  $('#ccount').textContent=Object.keys(byCountry).length?'· toplam '+Object.keys(byCountry).length+' ülke':'';
  bars($('#countries'),Object.keys(byCountry).map(function(c){return [country(c),byCountry[c]]}).sort(function(a,b){return b[1]-a[1]}).slice(0,15));
  // uygulama tablosu
  var th='<tr><th>Uygulama</th><th class="n">İlk indirme</th><th class="n">Yeniden</th><th class="n">Güncelleme</th><th class="n">Satın alma</th><th class="n">Gelir</th><th class="n">Puan (TR)</th><th class="n">Puan (ABD)</th><th></th></tr>';
  $('#apptable').innerHTML=th+appIds.map(function(a){var b=byApp[a]||{download:0,redownload:0,update:0,iap:0,money:{}},rt=(D.ratings||{})[a]||{};
    var rs=function(cc){var x=rt[cc];return x&&x.count?(x.avg.toFixed(1)+' ★ <small>('+nf.format(x.count)+')</small>'):'–'};
    return '<tr><td><img class="ic" src="../assets/store/'+ICON[a]+'_icon.webp" alt="">'+esc(D.apps[a].name)+'</td><td class="n">'+nf.format(b.download)+'</td><td class="n">'+nf.format(b.redownload)+'</td><td class="n">'+nf.format(b.update)+'</td><td class="n">'+nf.format(b.iap)+'</td><td class="n">'+fm(b.money)+'</td><td class="n">'+rs('tr')+'</td><td class="n">'+rs('us')+'</td><td><a href="https://apps.apple.com/app/id'+a+'" target="_blank" rel="noopener">Mağaza</a></td></tr>'}).join('');
  // puanlar
  var rr=[];appIds.forEach(function(a){var rt=(D.ratings||{})[a]||{};Object.keys(rt).forEach(function(cc){if(rt[cc].count)rr.push([a,cc,rt[cc]])})});
  rr.sort(function(x,y){return y[2].count-x[2].count});
  $('#ratings').innerHTML=rr.length?'<tr><th>Uygulama</th><th>Ülke</th><th class="n">Ortalama</th><th class="n">Puan sayısı</th><th>Sürüm</th></tr>'+rr.map(function(x){return '<tr><td>'+esc(D.apps[x[0]].name)+'</td><td>'+esc(country(x[1]))+'</td><td class="n">'+x[2].avg.toFixed(1)+' ★</td><td class="n">'+nf.format(x[2].count)+'</td><td>'+esc(x[2].version||'')+'</td></tr>'}).join(''):'<tr><td class="empty">Henüz puan yok.</td></tr>';
  // yorumlar
  var rv=[];appIds.forEach(function(a){((D.reviews||{})[a]||[]).forEach(function(r){rv.push([a,r])})});
  rv.sort(function(x,y){return x[1].date<y[1].date?1:-1});
  $('#reviews').innerHTML=rv.length?rv.slice(0,30).map(function(x){var r=x[1];return '<div class="rv"><div class="h"><span>'+esc(D.apps[x[0]].name)+' · '+esc(country(r.cc))+'</span><span>'+esc((r.date||'').slice(0,10))+'</span></div><span class="st" aria-label="'+r.rating+' yıldız">'+'★'.repeat(r.rating)+'☆'.repeat(5-r.rating)+'</span><b>'+esc(r.title)+'</b><p>'+esc(r.text)+'</p></div>'}).join(''):'<p class="empty">Henüz yorum yok.</p>';
  renderSite();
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
  $('#range').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;state.days=+b.dataset.d;this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});render()});
  $('#appf').addEventListener('change',function(){state.app=this.value;render()});
  var t;addEventListener('resize',function(){clearTimeout(t);t=setTimeout(function(){if(D)render()},200)});
  var pw=null;try{pw=sessionStorage.getItem(KEY)||localStorage.getItem(KEY)}catch(_){}
  if(pw)open(pw,false);
});
})();
