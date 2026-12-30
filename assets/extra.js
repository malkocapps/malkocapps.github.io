// Yalnızca bazı sayfalarda gereken etkileşimler (defer ile yüklenir): Yenilikler zaman çizelgesi,
// ana sayfa vitrini, nefes egzersizi, günün sorusu ve sınav takvimindeki geri sayım. Metinler HTML'den okunur; burada dil yoktur.
(function(){
  'use strict';
  var H=document.documentElement,L=H.lang||'en';
  var LOC={tr:'tr-TR',en:'en-GB',de:'de-DE',es:'es-ES',fr:'fr-FR',ar:'ar'}[L]||'en-GB';
  var CODE={'fluent-speak':'ak',heybe:'hb','goz-kulak':'gk',minises:'ms',kadroya:'kd'};
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
  // Sayfadaki gizli sözlükten (.i18n [data-k]) o dilin metni
  function T(k,root){var e=$('.i18n [data-k="'+k+'"]',root);return e?e.textContent.trim():''}
  function fmt(d,o){try{return new Date(d+'T12:00:00Z').toLocaleDateString(LOC,o)}catch(e){return d}}

  // ---------------------------------------------------------------- Yenilikler (assets/versions.json)
  function updates(){
    var box=$('[data-versions]');if(!box||!window.fetch)return;
    fetch('/assets/versions.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():null}).then(function(d){
      if(!d||!d.apps)return;
      var rows=[],order=Object.keys(CODE);
      order.forEach(function(app){
        var list=d.apps[app]||[],rel=(d.released||{})[app],has=false;
        list.forEach(function(r){var first=!!rel&&r.d===rel&&list[list.length-1]===r;if(first)has=true;
          rows.push({app:app,v:r.v,d:r.d,x:(r[L]||'').trim(),first:first})});
        // Apple yalnızca son 25 sürümü listeler: ilk yayın günü listede yoksa ayrı satır olarak eklenir
        if(rel&&!has&&list.length)rows.push({app:app,v:'',d:rel,x:'',first:true});
      });
      if(!rows.length)return;
      rows.sort(function(a,b){return a.d<b.d?1:a.d>b.d?-1:order.indexOf(a.app)-order.indexOf(b.app)});
      var month='',n=0,FIRST=12;
      rows.forEach(function(r,i){
        var m=r.d.slice(0,7),old=i>=FIRST;
        if(m!==month){month=m;var h=el('h2','tl-m'+(old?' old':''),fmt(m+'-15',{month:'long',year:'numeric'}));h.dataset.m=m;box.appendChild(h)}
        var a=el('article','tl-i'+(old?' old':''));a.dataset.app=r.app;a.dataset.m=m;
        var ic=el('a','tl-ic');ic.href=r.app+'/';ic.tabIndex=-1;ic.setAttribute('aria-hidden','true');
        var im=el('img');im.src='/assets/store/'+CODE[r.app]+'_icon.webp';im.alt='';im.width=52;im.height=52;im.loading='lazy';ic.appendChild(im);
        var b=el('div','tl-b'),hd=el('div','tl-h'),nm=el('a','tl-n',T('n-'+r.app));nm.href=r.app+'/';
        hd.appendChild(nm);
        if(r.v){hd.appendChild(el('span','tl-v',T('ver')+' '+r.v));n++}
        var tm=el('time',null,fmt(r.d,{day:'numeric',month:'long',year:'numeric'}));tm.dateTime=r.d;hd.appendChild(tm);
        b.appendChild(hd);
        if(r.first)b.appendChild(el('span','tl-f',r.v?T('first'):T('launch')));
        if(r.x){var p=el('p','tl-x',r.x);b.appendChild(p)}
        a.appendChild(ic);a.appendChild(b);box.appendChild(a);
      });
      // uzun notlar kısaltılır, düğmeyle açılır (gizli satırların yüksekliği ölçülemez: göründüklerinde bakılır)
      function clamp(){$$('.tl-x:not(.ck)',box).forEach(function(p){if(!p.offsetParent)return;p.classList.add('ck');if(p.scrollHeight<=p.clientHeight+4)return;
        var bt=el('button','tl-more',T('more'));bt.type='button';bt.setAttribute('aria-expanded','false');
        bt.addEventListener('click',function(){var o=p.classList.toggle('open');bt.textContent=T(o?'less':'more');bt.setAttribute('aria-expanded',o?'true':'false')});
        p.parentNode.appendChild(bt)})}
      // ilk açılışta son sürümler görünür; eskiler düğmeyle ya da bir uygulama seçilince açılır
      var all=null;
      function openAll(){box.classList.add('all');if(all){all.remove();all=null}clamp()}
      if(rows.length>FIRST){all=el('button','btn line tl-all',T('older')+' ('+(rows.length-FIRST)+')');all.type='button';all.addEventListener('click',openAll);box.parentNode.insertBefore(all,box.nextSibling)}
      else box.classList.add('all');
      clamp();
      var set=function(k,v){var e=$('[data-u="'+k+'"]');if(e)e.textContent=v};
      set('count',n);set('apps',order.filter(function(a){return (d.apps[a]||[]).length}).length);
      set('last',fmt(rows[0].d,{day:'numeric',month:'long',year:'numeric'}));
      $$('.upd-sum,.upd-tabs,.upd-src').forEach(function(e){e.hidden=false});
      $$('.upd-tabs button').forEach(function(bt){bt.addEventListener('click',function(){
        var k=bt.dataset.app,seen={};openAll();
        $$('.upd-tabs button').forEach(function(x){x.classList.toggle('on',x===bt)});
        $$('.tl-i',box).forEach(function(a){var hide=k!=='all'&&a.dataset.app!==k;a.hidden=hide;if(!hide)seen[a.dataset.m]=1});
        $$('.tl-m',box).forEach(function(h){h.hidden=!seen[h.dataset.m]});
      })});
    }).catch(function(){});
  }

  // Hikâyemiz: canlı sayılar (ülke sayısı public-stats.json'dan, sürüm sayısı versions.json'dan); gelmezse sayfadaki değer kalır
  function live(){
    var els=$$('[data-live]');if(!els.length||!window.fetch)return;
    function put(k,v){els.forEach(function(el){if(el.dataset.live!==k||!(v>0))return;el.dataset.count=v;
      if(!('IntersectionObserver' in window)||el.classList.contains('done'))el.textContent=v+(el.dataset.suffix||'')})}
    function get(u,fn){fetch(u,{cache:'no-cache'}).then(function(r){return r.ok?r.json():null}).then(function(d){if(d)fn(d)}).catch(function(){})}
    get('/assets/public-stats.json',function(d){put('countries',+d.countries)});
    get('/assets/versions.json',function(d){var n=0;Object.keys(d.apps||{}).forEach(function(k){n+=d.apps[k].length});put('releases',n)});
  }

  // ---------------------------------------------------------------- Nefes egzersizi (Akıcı Konuş sayfası)
  // Süreler uygulamadaki egzersizlerle aynıdır (4-7-8 ve 7+11); burada üç tur yapılır, yaklaşık bir dakika sürer.
  function breath(){
    var box=$('[data-breath]');if(!box)return;
    var tabs=$$('.br-tabs button',box),disc=$('.br-ring i',box),ph=$('.br-ph',box),sec=$('.br-s',box),go=$('.br-go',box),dots=$$('.br-dots i',box),end=$('.br-end',box);
    var ROUNDS=dots.length||3,SMALL=.46,plan=[],total=0,t0=0,timer=0,cur=-1;
    function now(){return window.performance&&performance.now?performance.now():Date.now()}
    function build(){
      var b=tabs.filter(function(x){return x.classList.contains('on')})[0]||tabs[0],one=[['in',+b.dataset.in,1]];
      if(+b.dataset.hold)one.push(['hold',+b.dataset.hold,1]);
      one.push(['out',+b.dataset.out,SMALL]);
      plan=[];total=0;
      for(var r=0;r<ROUNDS;r++)one.forEach(function(p){plan.push({k:p[0],d:p[1],to:p[2],r:r,at:total});total+=p[1]});
    }
    function size(v,d){disc.style.transitionDuration=d+'s';disc.style.transform='scale('+v+')'}
    function idle(k){
      clearInterval(timer);timer=0;cur=-1;size(SMALL,.6);
      ph.textContent=T(k||'ready',box);sec.textContent='';go.textContent=T(k==='done'?'again':'start',box);
      dots.forEach(function(d){d.classList.toggle('on',k==='done')});
      box.classList.remove('run');if(end)end.hidden=k!=='done';
    }
    function tick(){
      var t=(now()-t0)/1000,i=0;
      if(t>=total){idle('done');return}
      while(i<plan.length-1&&t>=plan[i].at+plan[i].d)i++;
      var p=plan[i],left=p.at+p.d-t;
      if(i!==cur){cur=i;ph.textContent=T(p.k,box);size(p.to,Math.max(left,.05));
        dots.forEach(function(d,n){d.classList.toggle('on',n<p.r)})}
      sec.textContent=Math.max(1,Math.ceil(left));
    }
    function run(){build();t0=now();cur=-1;box.classList.add('run');go.textContent=T('stop',box);if(end)end.hidden=true;tick();timer=setInterval(tick,100)}
    go.addEventListener('click',function(){if(timer)idle();else run()});
    tabs.forEach(function(b){b.addEventListener('click',function(){
      tabs.forEach(function(x){var on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on?'true':'false')});
      idle();
    })});
  }

  // ---------------------------------------------------------------- Günün sorusu (Kadroya sayfası)
  // Sorular uygulamanın soru bankasından seçilmiştir (assets/kadroya-quiz.json); her gün sıradaki soru gelir.
  function quiz(){
    var sec=$('[data-quiz]');if(!sec||!window.fetch)return;
    fetch('/assets/kadroya-quiz.json').then(function(r){return r.ok?r.json():null}).then(function(d){
      var Q=d&&d.q;if(!Q||!Q.length)return;
      var n=new Date(),day=Math.floor(Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5),first=day%Q.length,i=first;
      var lab=$('.qz-l',sec),ders=$('.qz-d',sec),konu=$('.qz-k',sec),q=$('.qz-q',sec),box=$('.qz-o',sec),res=$('.qz-r',sec),ver=$('.qz-v',sec),coz=$('.qz-c',sec),next=$('.qz-n',sec);
      function show(){
        var s=Q[i];
        lab.textContent=i===first?T('today',sec)+' · '+n.toLocaleDateString(LOC,{day:'numeric',month:'long'}):T('extra',sec);
        ders.textContent=s.d;konu.textContent=s.k;q.textContent=s.m;
        box.textContent='';res.hidden=true;next.hidden=true;
        s.s.forEach(function(t,k){
          var b=el('button','qz-b');b.type='button';b.appendChild(el('i',null,'ABCDE'.charAt(k)));b.appendChild(el('span',null,t));
          b.addEventListener('click',function(){
            $$('.qz-b',box).forEach(function(x,m){x.disabled=true;if(m===s.a)x.classList.add('ok')});
            var ok=k===s.a;if(!ok)b.classList.add('no');
            ver.className='qz-v'+(ok?' ok':'');ver.textContent=ok?T('right',sec):T('wrong',sec)+' '+'ABCDE'.charAt(s.a);
            coz.textContent=T('sol',sec)+' '+s.c;res.hidden=false;next.hidden=false;
          });
          box.appendChild(b);
        });
      }
      next.addEventListener('click',function(){i=(i+1)%Q.length;show();q.scrollIntoView&&q.scrollIntoView({block:'nearest'})});
      show();sec.hidden=false;
    }).catch(function(){});
  }

  // ---------------------------------------------------------------- Ana sayfa vitrini
  // Geniş ekranda tek pano görünür (.pin): görünürken uygulamalar sırayla kendiliğinden değişir, yazıların üstüne gelince durur,
  // simgeye basınca o uygulamada kalır. Sayfanın kaydırılmasını tutmaz. Dar ekranda yana kaydırılan kartlardır.
  function showcase(){
    var sw=$('[data-show]');if(!sw)return;
    var stage=$('.sw-stage',sw),panes=$$('.sw-pane',sw),dbox=$('.sw-dots',sw),dots=$$('.sw-dots button',sw),n=panes.length,cur=0,pin=false,tm=0,auto=0,seen=false,over=false,focus=false,picked=false,STEP=5000;
    var calm=window.matchMedia?matchMedia('(prefers-reduced-motion:reduce)'):null;
    var mq=window.matchMedia?matchMedia('(min-width:1024px) and (min-height:640px)'):null;
    function mark(i){dots.forEach(function(d,k){d.classList.toggle('on',k===i)});if(dbox)dbox.classList.toggle('light',panes[i].classList.contains('light'))}
    function set(i){
      if(i===cur)return;
      panes.forEach(function(p,k){p.classList.toggle('was',k===cur);p.classList.toggle('on',k===i)});
      cur=i;mark(i);
      // geçiş bitince alttaki eski pano kaldırılır (yuvarlak köşelerde rengi sızmasın)
      clearTimeout(tm);tm=setTimeout(function(){panes.forEach(function(p){p.classList.remove('was')})},650);
    }
    function play(){
      clearInterval(auto);auto=0;
      if(pin&&seen&&!over&&!focus&&!picked&&!document.hidden&&!(calm&&calm.matches))auto=setInterval(function(){set((cur+1)%n)},STEP);
    }
    function mode(){
      pin=!!(mq&&mq.matches);sw.classList.toggle('pin',pin);
      if(pin){stage.scrollLeft=0;panes.forEach(function(p,k){p.classList.toggle('on',k===cur)});mark(cur)}
      else panes.forEach(function(p){p.classList.remove('was')});
      play();
    }
    // fare çoğu zaman büyük panonun üstünde durur; yalnızca yazıların ve simgelerin üstünde durdurulur
    $$('.sw-t',sw).concat(dbox?[dbox]:[]).forEach(function(e){
      e.addEventListener('mouseenter',function(){over=true;play()});
      e.addEventListener('mouseleave',function(){over=false;play()});
    });
    sw.addEventListener('focusin',function(){focus=true;play()});
    sw.addEventListener('focusout',function(){focus=false;play()});
    document.addEventListener('visibilitychange',play);
    if(mq){if(mq.addEventListener)mq.addEventListener('change',mode);else if(mq.addListener)mq.addListener(mode)}
    dots.forEach(function(d,i){d.addEventListener('click',function(){
      if(pin){picked=true;set(i);play();return}
      var smooth=calm&&calm.matches?'auto':'smooth';
      stage.scrollTo({left:panes[i].offsetLeft-(stage.clientWidth-panes[i].offsetWidth)/2,behavior:smooth});
    })});
    // kart düzeninde ortadaki kart işaretlenir
    if('IntersectionObserver' in window){
      var io=new IntersectionObserver(function(es){if(pin)return;es.forEach(function(e){if(e.isIntersecting){cur=panes.indexOf(e.target);mark(cur)}})},{root:stage,threshold:.6});
      panes.forEach(function(p){io.observe(p)});
      new IntersectionObserver(function(es){seen=es[es.length-1].isIntersecting;play()},{threshold:.5}).observe(stage);
    }
    mode();
  }

  // ---------------------------------------------------------------- Sınav takvimi: kalan gün (Türkiye saatine göre)
  function countdown(){
    var cells=$$('.gcd[data-date]');if(!cells.length)return;
    var today;try{today=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Istanbul'})}catch(e){return}
    if(!/^\d{4}-\d\d-\d\d$/.test(today))return;
    cells.forEach(function(c){
      var n=Math.round((Date.parse(c.dataset.date)-Date.parse(today))/864e5);
      $('b',c).textContent=n<0?T('cd-past'):n===0?T('cd-today'):n+' '+T(n===1?'cd-day':'cd-days');
      if(n<0)c.parentNode.classList.add('past');
    });
    $$('.gcd').forEach(function(c){c.hidden=false});
  }

  function start(){updates();live();breath();quiz();showcase();countdown()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
