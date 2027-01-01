/* 2027-01-01: شريط علوي موحّد لصفحات الدراسة اللي بيها ha-header: رجوع + عنوان (مثل باقي الصفحات) */
(function(){'use strict';
  var f=(location.pathname.split('/').pop()||'').replace('.html','');
  var C={'study':['📚 الدراسة','index.html'],'file-tools':['🧰 أدوات الملفات','study.html']}[f];if(!C)return;
  var st=document.createElement('style');st.textContent='html body header.ha-header .ha-topline>:not(.hb-back):not(.hb-t){display:none!important}'+
   'html body header.ha-header .ha-topline{display:flex!important;align-items:center!important;gap:10px!important;justify-content:flex-start!important}'+
   'html body header.ha-header .hb-back{width:36px;height:36px;border-radius:11px;background:#ffffff26!important;color:#fff!important;display:grid!important;place-items:center;text-decoration:none;font-size:19px;flex:none}'+
   'html body header.ha-header .hb-t{color:#fff!important;font-size:17px;font-weight:800;flex:1;min-width:0}';
  document.head.appendChild(st);
  function go(){var t=document.querySelector('header.ha-header .ha-topline');if(!t)return false;if(t.querySelector('.hb-t'))return true;
    t.insertAdjacentHTML('afterbegin','<a class="hb-back" href="'+C[1]+'" aria-label="رجوع" data-hm-keep>→</a><b class="hb-t">'+C[0]+'</b>');[].forEach.call(t.children,function(c){if(!c.classList.contains('hb-back')&&!c.classList.contains('hb-t'))c.style.setProperty('display','none','important')});return true}
  if(!go()){var n=0,iv=setInterval(function(){if(go()||++n>40)clearInterval(iv)},200)}
})();
