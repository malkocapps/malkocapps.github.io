(function(){
  var H=document.documentElement,saved=null,picked=null;try{saved=localStorage.getItem('lang');picked=localStorage.getItem('langPick')}catch(e){}
  if(saved!=='en'&&saved!=='tr')saved=null;
  var fixed=H.getAttribute('data-fixed'),alt=H.getAttribute('data-alt'),more=H.getAttribute('data-more');
  var lang=fixed||saved||((navigator.language||'en').toLowerCase().indexOf('tr')===0?'tr':'en');
  // Her dilin kendi adresi var (/ ve /tr/). Türkçe isteyen ziyaretçi İngilizce adrese gelirse /tr/ sürümüne gider.
  if(alt&&!fixed&&lang==='tr'){location.replace(alt+location.search+location.hash);return}
  // Bazı sayfaların başka dilleri de var (/de/, /es/, /fr/, /ar/). Tarayıcısı o dilde olan ve elle dil seçmemiş ziyaretçi oraya gider.
  var nl=(navigator.language||'').toLowerCase().slice(0,2);
  if(more&&!fixed&&!picked&&more.split(',').indexOf(nl)>=0){location.replace('/'+nl+location.pathname.replace(/index\.html$/,'')+location.search+location.hash);return}
  if(alt)lang=H.getAttribute('data-lang');
  function pick(l){
    try{localStorage.setItem('langPick','1')}catch(e){}
    if(alt&&l!==H.getAttribute('data-lang')){try{localStorage.setItem('lang',l)}catch(e){}location.href=alt+location.hash;return}
    set(l);
  }
  function set(l){
    document.documentElement.setAttribute('data-lang',l);document.documentElement.lang=l;
    if(l==='en'||l==='tr')try{localStorage.setItem('lang',l)}catch(e){} // diğer diller yalnızca kendi sayfalarında geçerli
    document.querySelectorAll('.lang button').forEach(function(b){b.classList.toggle('on',b.dataset.l===l)});
    var t=document.querySelector('meta[name="title-'+l+'"]');if(t)document.title=t.content;
  }
  set(lang);

  // App Store puanı (ortalama 4+) ve seçili yorumlar. Adet gösterilmez.
  var APPN={'fluent-speak':['Fluent Speak AI','Akıcı Konuş AI','ak'],heybe:['Heybe','Heybe','hb'],'goz-kulak':['Göz Kulak','Göz Kulak','gk'],minises:['MiniSes','MiniSes','ms'],kadroya:['Kadroya','Kadroya','kd']};
  function showReviews(d){
    var L=document.documentElement.getAttribute('data-lang')==='tr'?'tr':'en',R=d.ratings||{};
    document.querySelectorAll('[data-rt]').forEach(function(el){var v=R[el.dataset.rt];if(!v)return;
      var n=v.toFixed(1);if(/^(tr|de|es|fr)$/.test(document.documentElement.lang))n=n.replace('.',',');
      el.innerHTML='<i>★</i> '+n+(el.classList.contains('rt-chip')?' · App Store':'');el.hidden=false});
    var all=(d.reviews||{})[L]||[];
    document.querySelectorAll('[data-revs]').forEach(function(sec){
      var k=sec.dataset.revs,list;
      if(k==='all'){var by={},o=[];all.forEach(function(r){(by[r.app]=by[r.app]||[]).push(r)});
        for(var round=0;round<3&&o.length<6;round++)Object.keys(by).forEach(function(a){if(by[a][round]&&o.length<6)o.push(by[a][round])});list=o}
      else list=all.filter(function(r){return r.app===k}).slice(0,3);
      if(!list.length)return;
      var box=sec.querySelector('.revs');
      list.forEach(function(r){var a=APPN[r.app];if(!a)return;
        var f=document.createElement('figure');f.className='rv';
        var st=document.createElement('div');st.className='stars';st.setAttribute('role','img');st.setAttribute('aria-label',r.r+'/5');st.textContent='★★★★★'.slice(0,r.r);
        var b=document.createElement('b');b.textContent=r.t;
        var q=document.createElement('blockquote');q.textContent=r.x;
        var c=document.createElement('figcaption');var im=document.createElement('img');im.src='/assets/store/'+a[2]+'_icon.webp';im.alt='';im.loading='lazy';
        var flag=(r.cc||'').toUpperCase().replace(/./g,function(ch){return String.fromCodePoint(127397+ch.charCodeAt(0))});
        c.appendChild(im);c.appendChild(document.createTextNode(a[L==='tr'?1:0]+' · '+flag+' App Store'));
        f.appendChild(st);if(r.t)f.appendChild(b);f.appendChild(q);f.appendChild(c);box.appendChild(f)});
      sec.hidden=false});
    // Yenilikler: App Store'daki son sürüm notu
    document.querySelectorAll('[data-wn]').forEach(function(el){var w=(d.whatsnew||{})[el.dataset.wn];if(!w)return;
      var txt=(w[L]||'').trim();if(!txt)return;if(txt.length>600)txt=txt.slice(0,600).replace(/\s+\S*$/,'')+'…';
      var dt='';try{dt=new Date(w.d+'T12:00:00Z').toLocaleDateString(L==='tr'?'tr-TR':'en-GB',{day:'numeric',month:'long',year:'numeric'})}catch(e){}
      var h=document.createElement('div');h.className='wnh';
      var t=document.createElement('b');t.textContent=L==='tr'?'Yenilikler':"What's new";h.appendChild(t);
      var m=document.createElement('span');m.textContent=(L==='tr'?'Sürüm ':'Version ')+w.v+(dt?' · '+dt:'');h.appendChild(m);
      var p=document.createElement('p');p.textContent=txt;el.appendChild(h);el.appendChild(p);
      // bütün sürümlerin listesi: Yenilikler sayfası
      var a=document.createElement('a');a.className='wna';a.href=(L==='tr'?'/tr':'')+'/updates.html';a.textContent=(L==='tr'?'Bütün sürümleri gör':'See every release')+' →';el.appendChild(a);
      el.hidden=false});
  }
  // App Store bağlantısına tıklayanlar: GoatCounter olayı (çerez yok, kişi tanımlanmaz). Ad: app-store/<uygulama>/<yer>
  var STORE={6760704475:'fluent-speak',6826683851:'minises',6824279128:'heybe',6830566861:'goz-kulak',6834295057:'kadroya',1885822012:'all'};
  function storeClick(e){
    if(e.type==='auxclick'&&e.button!==1)return; // orta tuş bağlantıyı açar, sağ tuş açmaz
    var a=e.target.closest&&e.target.closest('a[href*="apps.apple.com"]'),id=a&&a.href.match(/\/id(\d+)/),app=id&&STORE[id[1]],gc=window.goatcounter;
    if(!app||!gc||!gc.count)return;
    var p=location.pathname.replace(/^\/(tr|de|es|fr|ar)(?=\/)/,'').replace(/index\.html$/,'');
    var at=p==='/'?'home':/^\/guides\//.test(p)?'guide':(p.match(/^\/(press|support)\.html/)||[0,'app'])[1];
    try{gc.count({event:true,path:'app-store/'+app+'/'+at,title:'App Store: '+app,referrer:''})}catch(x){}
  }
  document.addEventListener('click',storeClick);document.addEventListener('auxclick',storeClick);

  document.addEventListener('DOMContentLoaded',function(){
    set(document.documentElement.getAttribute('data-lang'));
    document.querySelectorAll('.lang button').forEach(function(b){b.addEventListener('click',function(){
      // data-href: tek dilli sayfadan (ör. /de/...) İngilizce ya da Türkçe sürüme geçiş
      if(b.dataset.href){try{localStorage.setItem('lang',b.dataset.l);localStorage.setItem('langPick','1')}catch(e){}location.href=b.dataset.href;return}
      pick(b.dataset.l)})});
    // sayfa altındaki dil bağlantıları da elle seçim sayılır (tarayıcı diline geri yönlendirilmez)
    document.querySelectorAll('.pagelangs a').forEach(function(a){a.addEventListener('click',function(){
      try{localStorage.setItem('langPick','1');if(a.hreflang==='en'||a.hreflang==='tr')localStorage.setItem('lang',a.hreflang)}catch(e){}})});
    var IO='IntersectionObserver' in window;
    // counters
    var io=IO&&new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;io.unobserve(e.target);
      var el=e.target,n=+el.dataset.count,suf=el.dataset.suffix||'',t0=performance.now();
      (function step(t){var p=Math.min(1,(t-t0)/1400),v=Math.round(+el.dataset.count*(1-Math.pow(1-p,3)));el.textContent=v+(p===1?suf:'');if(p<1)requestAnimationFrame(step);else el.classList.add('done')})(t0);});},{threshold:.6});
    if(io)document.querySelectorAll('[data-count]').forEach(function(el){io.observe(el)});
    // canlı ülke verisi: sadece ülke/kıta (adet ve kazanç yok)
    var mapSvg=document.querySelector('.world .map svg');
    var needPub=mapSvg||document.querySelector('[data-rt],[data-revs]');
    if(needPub&&window.fetch)fetch('/assets/public-stats.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():null}).then(function(d){
      if(!d)return;showReviews(d);
      if(!d.countries||!mapSvg)return;
      document.querySelectorAll('[data-pub]').forEach(function(el){var k=el.dataset.pub,v=d[k];if(v==null)return;
        if(k==='updated'){var f=function(l){try{return new Date(v+'T12:00:00Z').toLocaleDateString(l,{day:'numeric',month:'long',year:'numeric'})}catch(e){return v}};var pl=document.documentElement.lang;
          // İngilizce ve Türkçe sayfada iki dil de yazılır (CSS birini gizler); diğer dillerde tek tarih, o dilde
          if(pl==='en'||pl==='tr')el.innerHTML='<span lang="en">'+f('en-GB')+'</span><span lang="tr">'+f('tr-TR')+'</span>';else el.textContent=f(pl==='ar'?'ar-u-nu-latn':pl);return}
        if(el.dataset.count){el.dataset.count=v;if(!IO||el.classList.contains('done'))el.textContent=v+(el.dataset.suffix||'')}else el.textContent=v});
      var live=document.querySelector('.world .live');live&&(live.hidden=false);
      var NS='http://www.w3.org/2000/svg',first=mapSvg.querySelector('.mk'),marked={TR:1,US:1,BR:1,DE:1,JP:1};
      (d.points||[]).forEach(function(p,i){if(marked[p[0]])return;
        var c=document.createElementNS(NS,'circle');c.setAttribute('class','dc');c.setAttribute('cx',p[1]);c.setAttribute('cy',p[2]);c.setAttribute('r',8);c.style.setProperty('--d',(i*0.06).toFixed(2)+'s');
        var tt=document.createElementNS(NS,'title');try{tt.textContent=new Intl.DisplayNames([document.documentElement.lang],{type:'region'}).of(p[0])}catch(e){tt.textContent=p[0]}c.appendChild(tt);
        mapSvg.insertBefore(c,first)});
    }).catch(function(){});
    // reveal
    // aynı anda ekrana giren öğeler (kartlar, sayılar) art arda belirir; gecikme bitince silinir ki üzerine gelme efekti gecikmesin
    var rv=IO&&new IntersectionObserver(function(es){var k=0;es.forEach(function(e){if(!e.isIntersecting)return;var el=e.target;rv.unobserve(el);
      var d=Math.min(k++,5)*90;if(d){el.style.transitionDelay=d+'ms';setTimeout(function(){el.style.transitionDelay=''},d+900)}el.classList.add('in')})},{threshold:.1,rootMargin:'0px 0px -6% 0px'});
    document.querySelectorAll('.reveal').forEach(function(el){rv?rv.observe(el):el.classList.add('in')});
    // nav
    var nv=document.querySelector('.nav');addEventListener('scroll',function(){nv&&nv.classList.toggle('sc',scrollY>8)},{passive:true});
    var bg=document.querySelector('.burger');
    function menu(on){nv.classList.toggle('open',on);bg.setAttribute('aria-expanded',on?'true':'false')}
    if(bg){menu(false);bg.addEventListener('click',function(){menu(!nv.classList.contains('open'))});
      // sayfa içi bağlantı seçilince menü kapanır, yoksa gidilen bölümün üstünü örter
      nv.querySelectorAll('.links a').forEach(function(a){a.addEventListener('click',function(){menu(false)})});
      document.addEventListener('keydown',function(e){if(e.key==='Escape'&&nv.classList.contains('open')){menu(false);bg.focus()}})}
    document.getElementById('y')&&(document.getElementById('y').textContent=new Date().getFullYear());
    // carousel
    var c=document.querySelector('.carousel');
    if(c){
      var sl=c.querySelectorAll('.slide'),ds=c.querySelectorAll('.dots button'),i=0,tm,D=6500;
      function go(n){
        sl[i].classList.remove('on');ds[i].classList.remove('on');
        i=(n+sl.length)%sl.length;
        sl[i].classList.add('on');var d=ds[i];d.classList.remove('on');void d.offsetWidth;d.classList.add('on');
        c.classList.toggle('light-ui',sl[i].classList.contains('light'));
        clearTimeout(tm);tm=setTimeout(function(){if(!c.classList.contains('paused'))go(i+1);else wait()},D);
      }
      function wait(){tm=setTimeout(function(){c.classList.contains('paused')?wait():go(i+1)},500)}
      ds.forEach(function(d,n){d.addEventListener('click',function(){go(n)})});
      c.querySelector('.prev').addEventListener('click',function(){go(i-1)});
      c.querySelector('.next').addEventListener('click',function(){go(i+1)});
      c.addEventListener('mouseenter',function(){c.classList.add('paused')});
      c.addEventListener('mouseleave',function(){c.classList.remove('paused')});
      var x0=null;c.addEventListener('touchstart',function(e){x0=e.touches[0].clientX},{passive:true});
      c.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0;if(Math.abs(dx)>45)go(i+(dx<0?1:-1));x0=null});
      go(0);
    }
    // tabs
    document.querySelectorAll('.tabs button').forEach(function(b){b.addEventListener('click',function(){
      document.querySelectorAll('.tabs button').forEach(function(x){x.classList.toggle('on',x===b)});
      document.querySelectorAll('.card').forEach(function(cd){cd.classList.toggle('hide',b.dataset.cat!=='all'&&cd.dataset.cat!==b.dataset.cat)});
    })});
    // gallery arrows
    var g=document.querySelector('.gallery');
    if(g){g.tabIndex=0;g.setAttribute('role','region');g.setAttribute('aria-label',{tr:'Ekran görüntüleri',de:'Screenshots',es:'Capturas de pantalla',fr:"Captures d'écran",ar:'لقطات الشاشة'}[H.lang]||'Screenshots'); // klavyeyle de kaydırılabilsin
      var st=function(d){g.scrollBy({left:d*(g.clientWidth*.8),behavior:'smooth'})};
      var gp=document.querySelector('.gp'),gn=document.querySelector('.gn');
      gp.addEventListener('click',function(){st(-1)});gn.addEventListener('click',function(){st(1)});
      // sağdan sola sayfada sol ok ileri gider: düğme adları yer değiştirir
      if(H.dir==='rtl'){var pl=gp.getAttribute('aria-label');gp.setAttribute('aria-label',gn.getAttribute('aria-label'));gn.setAttribute('aria-label',pl)}}
  });
})();
