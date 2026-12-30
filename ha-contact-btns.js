/* أزرار «💬 راسل / 📞 / 🎥» من نظام رسائل HA (الرياضة وغيرها، 2026-12-31).
   haCt(userId,'راسل صاحب القاعة') ترجع HTML، والضغط يفتح messages.html?to=…&start=voice|video */
(function(){
  if(window.haCt)return;
  const css=document.createElement('style');
  css.textContent='.ha-ct{display:grid;grid-template-columns:1fr 46px 46px;gap:6px;margin-top:8px}html body .ha-ct button[data-hachat]{height:42px;border:0!important;border-radius:12px!important;background:#e7f6ef!important;color:#066b4d!important;font:800 13px inherit!important;cursor:pointer;box-shadow:none!important;padding:0 8px!important}html body .ha-ct button.c[data-hachat]{font-size:18px!important;padding:0!important}';
  document.head.appendChild(css);
  window.haCt=function(uid,label){if(!/^[0-9a-f-]{36}$/i.test(uid||''))return '';
    return '<div class="ha-ct" data-hm-keep><button type="button" class="go" data-hm-keep data-hachat="'+uid+'" data-a="">💬 '+(label||'راسل')+'</button><button type="button" class="c go" data-hm-keep data-hachat="'+uid+'" data-a="voice" aria-label="اتصال صوتي داخل التطبيق">📞</button><button type="button" class="c go" data-hm-keep data-hachat="'+uid+'" data-a="video" aria-label="مكالمة فيديو">🎥</button></div>';};
  document.addEventListener('click',function(ev){const b=ev.target.closest&&ev.target.closest('[data-hachat]');if(!b)return;ev.preventDefault();ev.stopPropagation();location.href='messages.html?to='+b.dataset.hachat+(b.dataset.a?'&start='+b.dataset.a:'');},true);
})();
