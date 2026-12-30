// أماكن مفضلة ومقترحات (التكسي والتوصيل، 2026-12-31)
// فوق مربع البحث: 🏠 البيت، 💼 الشغل، أماكن محفوظة، وآخر الأماكن اللي رحتلها. ضغطة وحدة تثبّت المكان.
// «⭐ احفظ مكان» يحفظ مكان الدبوس الحالي. ضغطة مطوّلة على مكان محفوظ تحذفه. المحفوظ يبقى على نفس التلفون.
(function(){
  if(typeof setPoint!=='function'||typeof map==='undefined'||typeof L==='undefined')return;
  const FK='ha_fav_places_v1',RK='ha_recent_places_v1';
  const load=k=>{try{const v=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(v)?v:[]}catch(e){return[]}};
  const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
  const ok=p=>p&&Number.isFinite(+p.lat)&&Number.isFinite(+p.lng);
  const near=(a,b)=>{try{return map.distance([a.lat,a.lng],[b.lat,b.lng])<150}catch(e){return false}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const say=t=>{try{if(typeof notice!=='undefined'&&notice)notice.textContent=t}catch(e){}};

  const css=document.createElement('style');
  css.textContent='#haPlaceChips{display:flex;gap:7px;overflow-x:auto;padding:2px 0 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch}#haPlaceChips::-webkit-scrollbar{display:none}'+
    '#haPlaceChips button{flex:0 0 auto;display:flex;align-items:center;gap:5px;max-width:170px;padding:7px 12px!important;border-radius:18px!important;border:1px solid #d9e7e1!important;background:#fff!important;color:#24443b!important;font:700 12.5px/1.3 inherit!important;white-space:nowrap;box-shadow:0 1px 3px #0000000d!important;min-height:0!important}'+
    '#haPlaceChips button span{overflow:hidden;text-overflow:ellipsis}#haPlaceChips button.fav{border-color:#b9e3d1!important;background:#effaf5!important;color:#066b4d!important}'+
    '#haPlaceChips button.add{border-style:dashed!important;color:#078a63!important}'+
    '#haPlaceSheet{position:fixed;inset:0;z-index:10050;background:#0007;display:flex;align-items:flex-end}#haPlaceSheet>div{background:#fff;width:100%;border-radius:20px 20px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom))}'+
    '#haPlaceSheet h3{margin:0 0 4px;font-size:16px}#haPlaceSheet p{margin:0 0 12px;color:#6b7f79;font-size:12.5px}#haPlaceSheet .g{display:grid;grid-template-columns:1fr 1fr;gap:8px}'+
    '#haPlaceSheet button{padding:12px!important;border-radius:14px!important;border:1px solid #d9e7e1!important;background:#f6faf8!important;color:#16302a!important;font:800 14px inherit!important}#haPlaceSheet input{width:100%;box-sizing:border-box;margin:10px 0;padding:11px;border:1px solid #d9e7e1;border-radius:12px;font:inherit}'+
    '#haPlaceSheet .x{grid-column:1/-1;background:#fff!important;color:#6b7f79!important}';
  document.head.appendChild(css);

  const wrap=document.querySelector('.single-search-wrap');if(!wrap)return;
  const row=document.createElement('div');row.id='haPlaceChips';row.setAttribute('aria-label','أماكن مقترحة ومفضلة');wrap.prepend(row);

  function render(){
    const favs=load(FK).filter(ok),recents=load(RK).filter(ok).filter(r=>!favs.some(f=>near(f,r))).slice(0,5);
    const order={home:0,work:1};favs.sort((a,b)=>(order[a.kind]??2)-(order[b.kind]??2));
    let h=favs.map((f,i)=>`<button type="button" class="fav" data-f="${i}" data-hm-keep>${f.kind==='home'?'🏠':f.kind==='work'?'💼':'⭐'}<span>${esc(f.name)}</span></button>`).join('');
    h+=recents.map((r,i)=>`<button type="button" data-r="${i}" data-hm-keep>🕘<span>${esc(r.name)}</span></button>`).join('');
    h+='<button type="button" class="add" data-add data-hm-keep>⭐<span>احفظ مكان</span></button>';
    row.innerHTML=h;
    row.querySelectorAll('[data-f]').forEach(b=>{const f=favs[+b.dataset.f];b.onclick=()=>go(f);holdToDelete(b,f);});
    row.querySelectorAll('[data-r]').forEach(b=>{b.onclick=()=>go(recents[+b.dataset.r]);});
    row.querySelector('[data-add]').onclick=addSheet;
  }

  // ضغطة وحدة: ينقل الخريطة ويثبّت النقطة (انطلاق أو وصول حسب الخطوة)
  function go(pl){
    const p=L.latLng(+pl.lat,+pl.lng);map.setView(p,17);
    if(typeof haExtraAddressMode!=='undefined'&&haExtraAddressMode){say('تم نقل المؤشر إلى '+pl.name+'. اضغط تثبيت العنوان الثاني.');return;}
    try{if(typeof detectProvinceFromPoint==='function')detectProvinceFromPoint(p)}catch(e){}
    const kind=typeof mode!=='undefined'?mode:'start';
    setPoint(kind,p,pl.name);
    try{history.pushState({taxiStep:kind},'',location.href)}catch(e){}
  }

  function holdToDelete(b,f){
    let t=null;const del=()=>{if(confirm('تحذف «'+f.name+'» من الأماكن المحفوظة؟')){save(FK,load(FK).filter(x=>!(x.name===f.name&&near(x,f))));render();}};
    b.addEventListener('contextmenu',e=>{e.preventDefault();del();});
    b.addEventListener('touchstart',()=>{t=setTimeout(()=>{t=null;del();},650)},{passive:true});
    ['touchend','touchmove','touchcancel'].forEach(ev=>b.addEventListener(ev,()=>{if(t){clearTimeout(t);t=null}},{passive:true}));
  }

  function addSheet(){
    const c=map.getCenter();
    const s=document.createElement('div');s.id='haPlaceSheet';
    s.innerHTML='<div><h3>⭐ حفظ هذا المكان</h3><p>يتحفظ مكان الدبوس اللي بنص الخريطة هسه.</p><div class="g"><button data-k="home">🏠 البيت</button><button data-k="work">💼 الشغل</button></div><input id="haPlaceName" placeholder="أو اكتب اسم (مثلاً: بيت أهلي)" maxlength="30"><div class="g"><button data-k="other">حفظ بالاسم</button><button class="x" data-k="x">إلغاء</button></div></div>';
    document.body.appendChild(s);
    s.onclick=e=>{
      const k=e.target.closest('[data-k]')?.dataset.k;if(e.target===s||k==='x'){s.remove();return}if(!k)return;
      let name=k==='home'?'البيت':k==='work'?'الشغل':(s.querySelector('#haPlaceName').value||'').trim();
      if(!name){s.querySelector('#haPlaceName').focus();return}
      let favs=load(FK).filter(f=>!(k!=='other'&&f.kind===k)&&!(f.name===name));
      favs.push({kind:k,name,lat:+c.lat.toFixed(6),lng:+c.lng.toFixed(6)});save(FK,favs.slice(-12));
      s.remove();render();say('⭐ انحفظ «'+name+'». بالمرة الجاية اضغطه فوق البحث.');
    };
  }

  // كل مكان يتثبّت ينحفظ بآخر الأماكن، باسم المنطقة
  const orig=setPoint;
  window.setPoint=function(kind,p,label){
    const r=orig.apply(this,arguments);
    try{if(kind==='start'||kind==='end')remember(p,label)}catch(e){}
    return r;
  };
  function remember(p,label){
    if(!ok(p))return;
    const generic=!label||/^تم تحديد/.test(label);
    const item={name:generic?'مكان سابق':String(label).split(/[،,]/).slice(0,2).join('،').trim().slice(0,40),lat:+(+p.lat).toFixed(6),lng:+(+p.lng).toFixed(6),t:Date.now()};
    const list=load(RK).filter(x=>!near(x,item));list.unshift(item);save(RK,list.slice(0,8));render();
    if(generic){
      fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=ar&lat='+item.lat+'&lon='+item.lng)
        .then(r=>r.json()).then(j=>{const a=j&&j.address||{};const n=a.road||a.neighbourhood||a.suburb||a.quarter||a.village||a.town||a.city||'';if(!n)return;
          const l=load(RK);const x=l.find(y=>near(y,item)&&y.name==='مكان سابق');if(x){x.name=String(n).slice(0,40);save(RK,l);render();}}).catch(()=>{});
    }
  }
  render();
})();
