// صفحات طلب التكسي والتوصيل (2026-12-31): الصفحة تملي الشاشة بالضبط تحت الشريط الأخضر،
// حتى البحث وزر «تثبيت الانطلاق» يبينون تحت الخريطة بدون تمرير، وبدون شريط سفلي يغطيهم.
(function(){
  const css=document.createElement('style');
  css.textContent='.ha-request-steps,nav.ha-bottom,#haRoleBottomNav{display:none!important}body:not(.trip-ready) .app{height:calc(100dvh - var(--ha-fit-top,0px))!important;min-height:0!important}body{padding-bottom:0!important}';
  document.head.appendChild(css);
  function fit(){const a=document.querySelector('.app');if(!a)return;const t=Math.max(0,Math.round(a.getBoundingClientRect().top+scrollY));document.documentElement.style.setProperty('--ha-fit-top',t+'px');try{if(window.map&&map.invalidateSize)map.invalidateSize(false)}catch(e){}}
  addEventListener('load',fit);addEventListener('resize',fit);[300,1000,2500].forEach(t=>setTimeout(fit,t));
  new MutationObserver(()=>requestAnimationFrame(fit)).observe(document.body,{childList:true});
})();
