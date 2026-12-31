// واجهة السائق v2 (2026-12-31): ترتيب بطاقة الحالة والأرقام. ما يغيّر منطق الصفحة، بس الشكل.
(function(){
  const b=document.body;if(!b||!b.classList.contains('ha-driver-layout'))return;b.classList.add('ha-dv2');
  const hero=document.querySelector('.driver-simple-hero'),btn=document.getElementById('availabilityBtn');if(!hero||!btn)return;
  const h1=document.querySelector('.head h1'),sub=document.querySelector('.head small');if(h1)h1.textContent='واجهة السائق';if(sub)sub.remove();
  const status=hero.querySelector('.driver-profile-box span');
  const lbl=document.createElement('span');lbl.className='dv2-toggle-lbl';btn.after(lbl);
  const stats=document.createElement('div');stats.className='dv2-stats';
  stats.innerHTML='<div><small>طلبات قريبة</small><b id="dv2Near">0</b></div><div><small>المسافة</small><b id="dv2Dist">—</b></div><div><small>السعر</small><b id="dv2Fare">—</b></div>';
  hero.appendChild(stats);
  const set=(el,v)=>{if(el&&el.textContent!==v)el.textContent=v;};
  const copy=(from,to)=>{const f=document.getElementById(from);set(document.getElementById(to),f?((f.textContent||'').trim()||'—'):'—');};
  function sync(){
    const off=btn.classList.contains('off');hero.classList.toggle('dv2-off',off);
    set(status,off?'متوقف • ما توصلك طلبات':'متصل • تستقبل الطلبات');
    set(lbl,off?'متوقف':'شغّال');
    copy('nearbyCount','dv2Near');copy('toCustomer','dv2Dist');copy('fare','dv2Fare');
  }
  new MutationObserver(sync).observe(btn,{attributes:true,attributeFilter:['class'],childList:true,characterData:true,subtree:true});
  ['nearbyCount','toCustomer','fare'].forEach(id=>{const e=document.getElementById(id);if(e)new MutationObserver(sync).observe(e,{childList:true,characterData:true,subtree:true});});
  sync();
})();
