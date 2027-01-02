// تحسين الأقسام (2026-12-31): الخدمات، المتاجر، بيع وشراء، طلب خدمة. شكل وترتيب فقط.
(function(){
  const page=(location.pathname.split('/').pop()||'').replace('.html','');
  const css=document.createElement('style');
  css.textContent=`
.sx-h{display:flex;align-items:center;justify-content:space-between;margin:18px 4px 10px;font-weight:900;font-size:17px;color:#16302a}
.sx-h small{font-weight:700;font-size:12px;color:#078a63}
.sx-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.sx-grid a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:96px;padding:10px 4px;border-radius:18px;background:#fff;border:1px solid #e1ebe7;box-shadow:0 2px 8px #0000000b;text-decoration:none;color:#16302a!important;font-weight:800;font-size:12.5px;text-align:center;line-height:1.35}
.sx-grid a span{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-size:26px;background:var(--bg,#eef6f3)}
.sx-grid a:active{transform:scale(.96)}
/* طلب خدمة: بدون شريط الخطوات، ومربعات 3 بالصف */
body.sx-contact .ha-request-steps{display:none!important}
body.sx-contact .service-grid{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:10px!important}
body.sx-contact .service-grid .service-card{min-height:96px!important;padding:10px 4px!important;border-radius:18px!important;font-size:12.5px!important;flex-direction:column!important;gap:6px!important;justify-content:center!important;text-align:center!important}
body.sx-contact .service-grid .service-card img,body.sx-contact .service-grid .service-card svg,body.sx-contact .service-grid .service-card .ico{width:42px!important;height:42px!important;margin:0 auto!important;position:static!important}
/* بيع وشراء: الإعلان الكبير أصغر */
body.sx-market .hero{padding:14px 16px!important;min-height:0!important;border-radius:20px!important}
body.sx-market .hero h1,body.sx-market .hero h2{font-size:19px!important;margin:4px 0!important}
body.sx-market .hero p{display:none!important}
body.sx-market .hero .heroArt{width:22%!important;max-width:110px!important}
/* المتاجر: حالة فارغة أوضح */
.sx-empty{text-align:center;padding:22px 14px;border-radius:18px;background:#f7faf9;border:1px dashed #cfe3da;color:#5f736e;font-size:13.5px;line-height:1.8}
.sx-empty b{display:block;font-size:16px;color:#16302a}

html body.sx-contact .service-grid .service-card{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;position:relative!important;overflow:hidden!important}
html body.sx-contact .service-grid .service-card .ico{position:static!important;inset:auto!important;transform:none!important;width:48px!important;height:48px!important;min-width:0!important;margin:0 auto 4px!important;font-size:30px!important;line-height:48px!important;background-size:contain!important;background-position:center!important;border-radius:14px!important;float:none!important}
html body.sx-contact .service-grid .service-card .name{position:static!important;display:block!important;width:100%!important;font-size:12.5px!important;line-height:1.35!important;white-space:normal!important;text-align:center!important;margin:0!important;padding:0!important}
html body.sx-market section.hero{padding:12px 14px!important;min-height:0!important;border-radius:20px!important}
html body.sx-market section.hero h1,html body.sx-market section.hero h2{font-size:17px!important;line-height:1.5!important;margin:2px 0 6px!important}
html body.sx-market section.hero p{display:none!important}
html body.sx-market section.hero .heroArt{width:20%!important;max-width:90px!important}
html body.sx-market section.hero button,html body.sx-market section.hero a{padding:8px 14px!important;font-size:13px!important}
`;
  document.head.appendChild(css);
  const SVC=[['🔌','كهربائي','#fff4d6'],['🚿','سباك','#e0f2fe'],['❄️','تبريد وتكييف','#e0f2fe'],['🎨','صباغ','#fde7f3'],['🪚','نجار','#fdeee3'],['🧱','بناء','#f1eee8'],['🪣','لباخ','#f1eee8'],['⬜','بلاط وسيراميك','#eef2f7'],['🪟','ألمنيوم وزجاج','#e0f2fe'],['🛠️','صيانة أجهزة','#eef6f3'],['📱','صيانة موبايلات','#e8f5e9'],['🖨️','صيانة طابعات','#e0ecff'],['🚚','نقل وتركيب','#fff1e6'],['🧹','تنظيف','#effaf5'],['🏠','صيانة منزلية','#effaf5'],['🔧','سلك مجاري','#eef2f7'],['⚒️','حداد','#f1eee8'],['💈','حلاق','#fde7f3']];
  const svcCat=(n)=>/كهربائي|سباك|تبريد|مجاري/.test(n)?'🔌 كهرباء وماي وتبريد':/صباغ|نجار|بناء|لباخ|بلاط|ألمنيوم|حداد/.test(n)?'🧱 بناء وتشطيب':/صيانة (أجهزة|موبايلات|طابعات)/.test(n)?'📱 صيانة أجهزة':/نقل|تنظيف|منزلية/.test(n)?'🏠 البيت':'💈 شخصية';
  const svcLink=(n)=>'contact.html?service='+encodeURIComponent(n);
  function services(){const cats=document.querySelector('.ha-main .ha-cats');if(!cats||document.getElementById('sxAll'))return;
    const top=document.createElement('div');top.className='sx-h';top.innerHTML='⭐ الأكثر طلباً';cats.before(top);
    const box=document.createElement('section');box.id='sxAll';
    box.innerHTML='<div class="sx-h">🧰 كل الخدمات <small>'+SVC.length+' خدمة</small></div><div class="sx-grid" id="sxGrid" data-cat-tiles>'+SVC.map(([e,n,bg])=>`<a href="${svcLink(n)}" data-hm-keep data-cat="${svcCat(n)}" style="--bg:${bg}"><span>${e}</span>${n}</a>`).join('')+`<a href="contact.html?service=${encodeURIComponent('خدمة أخرى')}" data-hm-keep style="--bg:#e7f6ef"><span>➕</span>خدمة أخرى</a></div>`;
    cats.after(box)}
  const SHOPS=[['📱','إلكترونيات','devices','#e0ecff'],['👗','ملابس','clothes','#fde7f3'],['🏠','المنزل والمطبخ','home_appliances','#fff4d6'],['💊','صيدليات','pharmacies','#e8f5e9'],['📚','مكتبات','library','#f1e8ff'],['🖨️','طابعات','printers','#e0f2fe']];
  function shop(){const sec=document.getElementById('haShopStores');if(!sec||document.getElementById('sxShopCats'))return;
    const box=document.createElement('section');box.id='sxShopCats';
    box.innerHTML='<div class="sx-h">🛍️ أقسام المتاجر</div><div class="sx-grid">'+SHOPS.map(([e,n,k,bg])=>`<a href="shop-section.html?section=${k}" data-hm-keep style="--bg:${bg}"><span>${e}</span>${n}</a>`).join('')+'</div>';
    sec.before(box);
    const st=document.getElementById('haShopStoreStatus');
    const fix=()=>{if(st&&/تعذر|تعذّر|لا توجد|ماكو/.test(st.textContent)&&!st.querySelector('.sx-empty')){st.innerHTML='<div class="sx-empty"><b>🏪 ماكو متاجر هنا بعد</b>اختار قسم من فوق، أو سجّل متجرك وصير أول بائع بمنطقتك.</div>'}};
    if(st)new MutationObserver(fix).observe(st,{childList:true,characterData:true,subtree:true});fix()}
  function market(){document.body.classList.add('sx-market');
    const set=()=>{const h=document.querySelector('.ha-hm-bar h1');if(h&&h.textContent!=='بيع وشراء')h.textContent='بيع وشراء'};
    set();new MutationObserver(set).observe(document.body,{childList:true,subtree:true})}
  function boot(){
    if(page==='services')services();
    if(page==='shop')shop();
    if(page==='marketplace')market();
    if(page==='contact')document.body.classList.add('sx-contact');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
  setTimeout(boot,1200);
})();
