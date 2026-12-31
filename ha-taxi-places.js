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
  css.textContent+='html body #haPlaceChips#haPlaceChips{display:block!important;overflow:visible!important;padding:0 0 6px!important}'+
    'html body #haPlaceChips#haPlaceChips .favs{display:flex;gap:14px;overflow-x:auto;padding:4px 2px 10px;scrollbar-width:none}#haPlaceChips .favs::-webkit-scrollbar{display:none}'+
    'html body #haPlaceChips#haPlaceChips .fv{flex:0 0 auto;display:flex!important;flex-direction:column!important;align-items:center;gap:5px;width:64px;max-width:64px;min-height:0!important;height:auto!important;padding:0!important;outline:0!important;border:0!important;background:none!important;box-shadow:none!important;color:#1e293b!important;font:700 12px/1.3 inherit!important;white-space:normal!important}'+
    'html body #haPlaceChips#haPlaceChips .fv i{display:flex;align-items:center;justify-content:center;width:50px;height:50px;border-radius:50%;background:#e8f5ef;font-style:normal;font-size:22px;box-shadow:inset 0 0 0 1px #cfe9dd}'+
    'html body #haPlaceChips#haPlaceChips .fv.add i{background:#fff;box-shadow:inset 0 0 0 2px #9bd3bd;color:#078a63;font-size:24px}'+
    'html body #haPlaceChips#haPlaceChips .fv span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;max-width:68px;overflow:hidden;white-space:normal;text-align:center;line-height:1.25}'+
    'html body #haPlaceChips#haPlaceChips .often{border-top:1px solid #eef2f1;margin:0 -2px}'+
    'html body #haPlaceChips#haPlaceChips .oft{display:flex!important;align-items:center;gap:12px;width:100%;padding:10px 4px!important;border:0!important;border-bottom:1px solid #eef2f1!important;border-radius:0!important;background:none!important;box-shadow:none!important;text-align:start;max-width:none!important;min-height:0!important;white-space:normal!important;color:inherit!important}'+
    'html body #haPlaceChips#haPlaceChips .oft i{flex:none;font-style:normal;font-size:18px;width:34px;height:34px;border-radius:50%;background:#f1f5f9;display:flex;align-items:center;justify-content:center}'+
    'html body #haPlaceChips#haPlaceChips .oft b{display:block;font-size:14px;color:#0f172a}#haPlaceChips .oft small{display:block;font-size:12px;color:#64748b;font-weight:600}';
  css.textContent+='html body #haPlaceChips#haPlaceChips .favs{gap:8px;padding:2px 2px 6px;align-items:flex-start}'+
    'html body #haPlaceChips#haPlaceChips .fv{width:48px;max-width:48px;gap:2px;font-size:10.5px!important}'+
    'html body #haPlaceChips#haPlaceChips .fv i{width:34px;height:34px;font-size:16px}'+
    'html body #haPlaceChips#haPlaceChips .fv span{max-width:50px;-webkit-line-clamp:1}'+
    'html body #haPlaceChips#haPlaceChips .fv.add i{font-size:18px}'+
    'html body #haPlaceChips#haPlaceChips .op{flex:0 0 auto;align-self:center;display:flex!important;align-items:center;gap:4px;max-width:150px;padding:6px 10px!important;border-radius:999px!important;border:1px solid #e2e8f0!important;background:#fff!important;box-shadow:none!important;color:#334155!important;font:700 12px/1.2 inherit!important;white-space:nowrap!important;min-height:0!important}'+
    'html body #haPlaceChips#haPlaceChips .op span{overflow:hidden;text-overflow:ellipsis}';
  document.head.appendChild(css);

  const wrap=document.querySelector('.single-search-wrap');if(!wrap)return;
  const row=document.createElement('div');row.id='haPlaceChips';row.setAttribute('aria-label','أماكن مقترحة ومفضلة');wrap.prepend(row);

  // 2026-12-31: المفضلة دوائر بأسمائها، وتحتها «تروح عليها هواية» (أكثر مكانين-ثلاثة استعمالاً)
  function render(){
    const favs=load(FK).filter(ok);
    const order={home:0,work:1};favs.sort((a,b)=>(order[a.kind]??2)-(order[b.kind]??2));
    const rec=load(RK).filter(ok).filter(r=>r.name&&r.name!=='مكان سابق'&&!/موقعك الحالي/.test(r.name)&&!favs.some(f=>near(f,r)));
    const often=rec.slice().sort((a,b)=>((b.n||1)-(a.n||1))||((b.t||0)-(a.t||0))).slice(0,3);
    let h='<div class="favs">'+favs.map((f,i)=>`<button type="button" class="fv" data-f="${i}" data-hm-keep title="${esc(f.name)}"><i>${f.kind==='home'?'🏠':f.kind==='work'?'💼':'⭐'}</i><span>${esc(f.name)}</span></button>`).join('')+
      '<button type="button" class="fv add" data-add data-hm-keep title="احفظ مكان"><i>＋</i><span>حفظ</span></button>'+
      often.map((r,i)=>`<button type="button" class="op" data-r="${i}" data-hm-keep title="${esc(r.name)}">🕘<span>${esc(String(r.name).split('،')[0])}</span></button>`).join('')+'</div>';
    row.innerHTML=h;
    row.querySelectorAll('[data-f]').forEach(b=>{const f=favs[+b.dataset.f];b.onclick=()=>go(f);holdToDelete(b,f);});
    row.querySelectorAll('[data-r]').forEach(b=>{b.onclick=()=>go(often[+b.dataset.r]);});
    row.querySelector('[data-add]').onclick=addSheet;
    // أماكن قديمة بلا اسم: نجيب اسم المنطقة
    load(RK).filter(r=>r.name==='مكان سابق').slice(0,2).forEach(nameIt);
  }
  function nameIt(item){
    if(nameIt.busy&&nameIt.busy[item.lat+','+item.lng])return;(nameIt.busy=nameIt.busy||{})[item.lat+','+item.lng]=1;
    fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=ar&lat='+item.lat+'&lon='+item.lng)
      .then(r=>r.json()).then(j=>{const a=j&&j.address||{};const n=a.road||a.neighbourhood||a.suburb||a.quarter||a.village||a.town||a.city||'';if(!n)return;
        const sub=[a.suburb||a.neighbourhood,a.city||a.town||a.state].filter(Boolean).filter(v=>v!==n).slice(0,2).join('، ');
        const l=load(RK);const x=l.find(y=>near(y,item)&&y.name==='مكان سابق');if(x){x.name=String(n).slice(0,40);x.sub=sub;save(RK,l);render();}}).catch(()=>{});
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
    const generic=!label||/^تم تحديد/.test(label)||/موقعك الحالي/.test(label);
    const parts=generic?[]:String(label).split(/[،,]/).map(x=>x.trim()).filter(Boolean);
    const item={name:generic?'مكان سابق':parts[0].slice(0,40),sub:parts.slice(1,3).join('، ').slice(0,60),lat:+(+p.lat).toFixed(6),lng:+(+p.lng).toFixed(6),t:Date.now(),n:1};
    const list=load(RK);const old=list.find(x=>near(x,item));
    if(old){item.n=(old.n||1)+1;if(generic&&old.name!=='مكان سابق'){item.name=old.name;item.sub=old.sub||''}}
    const rest=list.filter(x=>!near(x,item));rest.unshift(item);save(RK,rest.slice(0,15));render();
    if(item.name==='مكان سابق')nameIt(item);
  }
  render();
})();
