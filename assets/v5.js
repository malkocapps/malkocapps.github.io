(function(){
  var H=document.documentElement,saved=null;try{saved=localStorage.getItem('lang')}catch(e){}
  var fixed=H.getAttribute('data-fixed'),alt=H.getAttribute('data-alt');
  var lang=fixed||saved||((navigator.language||'en').toLowerCase().indexOf('tr')===0?'tr':'en');
  // Her dilin kendi adresi var (/ ve /tr/). Türkçe isteyen ziyaretçi İngilizce adrese gelirse /tr/ sürümüne gider.
  if(alt&&!fixed&&lang==='tr'){location.replace(alt+location.search+location.hash);return}
  if(alt)lang=H.getAttribute('data-lang');
  function pick(l){
    if(alt&&l!==H.getAttribute('data-lang')){try{localStorage.setItem('lang',l)}catch(e){}location.href=alt+location.hash;return}
    set(l);
  }
  function set(l){
    document.documentElement.setAttribute('data-lang',l);document.documentElement.lang=l;
    try{localStorage.setItem('lang',l)}catch(e){}
    document.querySelectorAll('.lang button').forEach(function(b){b.classList.toggle('on',b.dataset.l===l)});
    var t=document.querySelector('meta[name="title-'+l+'"]');if(t)document.title=t.content;
  }
  set(lang);
  document.addEventListener('DOMContentLoaded',function(){
    set(document.documentElement.getAttribute('data-lang'));
    document.querySelectorAll('.lang button').forEach(function(b){b.addEventListener('click',function(){pick(b.dataset.l)})});
    var IO='IntersectionObserver' in window;
    // counters
    var io=IO&&new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;io.unobserve(e.target);
      var el=e.target,n=+el.dataset.count,suf=el.dataset.suffix||'',t0=performance.now();
      (function step(t){var p=Math.min(1,(t-t0)/1400),v=Math.round(+el.dataset.count*(1-Math.pow(1-p,3)));el.textContent=v+(p===1?suf:'');if(p<1)requestAnimationFrame(step);else el.classList.add('done')})(t0);});},{threshold:.6});
    if(io)document.querySelectorAll('[data-count]').forEach(function(el){io.observe(el)});
    // canlı ülke verisi: sadece ülke/kıta (adet ve kazanç yok)
    var mapSvg=document.querySelector('.world .map svg');
    if(mapSvg&&window.fetch)fetch('/assets/public-stats.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():null}).then(function(d){
      if(!d||!d.countries)return;
      document.querySelectorAll('[data-pub]').forEach(function(el){var k=el.dataset.pub,v=d[k];if(v==null)return;
        if(k==='updated'){var f=function(l){try{return new Date(v+'T12:00:00Z').toLocaleDateString(l,{day:'numeric',month:'long',year:'numeric'})}catch(e){return v}};el.innerHTML='<span lang="en">'+f('en-GB')+'</span><span lang="tr">'+f('tr-TR')+'</span>';return}
        if(el.dataset.count){el.dataset.count=v;if(!IO||el.classList.contains('done'))el.textContent=v+(el.dataset.suffix||'')}else el.textContent=v});
      var live=document.querySelector('.world .live');live&&(live.hidden=false);
      var NS='http://www.w3.org/2000/svg',first=mapSvg.querySelector('.mk'),marked={TR:1,US:1,BR:1,DE:1,JP:1};
      (d.points||[]).forEach(function(p,i){if(marked[p[0]])return;
        var c=document.createElementNS(NS,'circle');c.setAttribute('class','dc');c.setAttribute('cx',p[1]);c.setAttribute('cy',p[2]);c.setAttribute('r',8);c.style.setProperty('--d',(i*0.06).toFixed(2)+'s');
        var tt=document.createElementNS(NS,'title');try{tt.textContent=new Intl.DisplayNames([document.documentElement.lang],{type:'region'}).of(p[0])}catch(e){tt.textContent=p[0]}c.appendChild(tt);
        mapSvg.insertBefore(c,first)});
    }).catch(function(){});
    // reveal
    var rv=IO&&new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');rv.unobserve(e.target)}})},{threshold:.1});
    document.querySelectorAll('.reveal').forEach(function(el){rv?rv.observe(el):el.classList.add('in')});
    // nav
    var nv=document.querySelector('.nav');addEventListener('scroll',function(){nv&&nv.classList.toggle('sc',scrollY>8)},{passive:true});
    var bg=document.querySelector('.burger');bg&&bg.addEventListener('click',function(){nv.classList.toggle('open')});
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
    if(g){var st=function(d){g.scrollBy({left:d*(g.clientWidth*.8),behavior:'smooth'})};
      document.querySelector('.gp').addEventListener('click',function(){st(-1)});
      document.querySelector('.gn').addEventListener('click',function(){st(1)});}
  });
})();
