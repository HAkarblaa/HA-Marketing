/* HA Marketing — شريط سفلي واحد موحّد لكل الصفحات.
   خمس أزرار دائماً: الرئيسية | القسم | زر حسب الدور | الرسائل | حسابي
   (والصفحات العامة: الرئيسية | طلباتي | الرسائل | الإشعارات | حسابي). */
(function(){
  'use strict';
  if(window.__haUnifiedNav)return; window.__haUnifiedNav=true;

  const SB_URL='https://marketing.hakrb.cc';
  const SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  const STORAGE_KEY='ha-marketing-auth';
  const me=document.currentScript;
  const base=new URL('./',me?.src||location.href);
  const auto=me?.dataset.auto==='1';

  const file=(location.pathname.split('/').pop()||'index.html').toLowerCase();

  const SKIP=new Set(['messages.html','chat.html','taxi.html','delivery.html','login.html','register.html','forgot-password.html','verify.html','ha-generator.html','my-generator.html','ha-accounting.html']);
  if(SKIP.has(file))return;

  const GROUPS={
    shop:new Set(['shop.html','shop-section.html','shop-business.html','cart.html','shop-orders.html','order-receipt.html','seller-dashboard.html','shop-store-suggestion.html','seller-registration.html','seller-store-request.html','marketplace.html','rentals.html']),
    services:new Set(['services.html','add-service.html','service-orders.html','track-service.html','provider-dashboard.html','service-provider.html','employee-orders.html','service-provider-registration.html']),
    transport:new Set(['transport.html','taxi-delivery.html','taxi.html','delivery.html','tuktuk.html','cargo.html','driver.html','transport-registration.html','transport-my-rides.html','transport-directory.html','student-transport.html','employee-student-transport.html','shop-courier.html']),
    sports:new Set(['sports-center.html','sports.html','sports-owner.html','sports-registration.html','gym.html','football.html','football-news.html']),
    entertainment:new Set(['entertainment.html','games.html','games-hub.html','games-lobby.html','games-ranking.html','games-manager-registration.html']),
    news:new Set(['news.html']),
    religious:new Set(['religious.html'])
  };

  function sectionOf(){
    if(file.startsWith('study-')||file.startsWith('teacher-')||file.startsWith('student-my-')||file==='study.html'||file==='courses.html') return 'study';
    for(const [k,set] of Object.entries(GROUPS)) if(set.has(file)) return k;
    return 'general';
  }

  function loadSupabase(){
    if(window.supabase?.createClient)return Promise.resolve();if(window.HASupabaseReady)return window.HASupabaseReady();
    return new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.src=new URL('ha-vendor-supabase.js',base).href;
      s.onload=resolve; s.onerror=reject;
      document.head.appendChild(s);
    });
  }
  const safe=async(fn,def=null)=>{try{const v=await fn();return v??def}catch(_e){return def}};
  const roleApp=(apps,role)=>apps.some(x=>x.role_type===role&&x.status==='approved');
  function hasSession(){try{const s=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');return !!(s?.access_token&&s.user&&!s.user.is_anonymous)}catch(_e){return false}}

  async function context(){
    if(!hasSession())return {guest:true,apps:[]};
    await loadSupabase();
    const db=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,storageKey:STORAGE_KEY}});
    const {data:{session}}=await db.auth.getSession();
    if(!session)return {guest:true,apps:[]};
    const uid=session.user.id;
    const [profileR,appsR,transportR,teacherR,adminR,sportsR]=await Promise.all([
      safe(()=>db.from('profiles').select('account_type,employee_status').eq('id',uid).maybeSingle(),{}),
      safe(()=>db.from('marketplace_applications').select('role_type,status').eq('user_id',uid),{}),
      safe(()=>db.from('transport_profiles').select('role_type,status').eq('user_id',uid).maybeSingle(),{}),
      safe(()=>db.from('study_teachers').select('is_approved,is_active').eq('user_id',uid).maybeSingle(),{}),
      safe(()=>db.rpc('is_super_admin'),{}),
      safe(()=>db.rpc('can_manage_sports'),{})
    ]);
    return {profile:profileR?.data||null,apps:appsR?.data||[],transport:transportR?.data||null,teacher:teacherR?.data||null,isAdmin:adminR?.data===true,canSports:sportsR?.data===true};
  }

  const it=(key,label,href)=>({key,label,href});
  const SECTION={
    shop:it('shop','التسوق','shop.html'),
    services:it('services','الخدمات','services.html'),
    study:it('study','الدراسة','study.html'),
    transport:it('transport','النقل','transport.html'),
    sports:it('sports','الرياضة','sports-center.html'),
    entertainment:it('fun','الترفيه','entertainment.html'),
    news:it('news','الأخبار','news.html'),
    religious:it('religious','الدينية','religious.html')
  };
  const ADMIN_MANAGE={shop:'admin-shop.html',services:'admin-services.html',study:'admin-study.html',transport:'admin-transport.html',sports:'sports-owner.html',entertainment:'admin-content.html?section=entertainment',news:'admin-content.html?section=news',religious:'admin-content.html?section=religious'};

  function roleItem(section,c){
    const apps=c.apps||[];
    const employee=c.profile?.account_type==='employee'&&c.profile?.employee_status==='approved';
    if(c.isAdmin)return it('manage','إدارة القسم',ADMIN_MANAGE[section]||'admin-panel.html');
    if(section==='shop')return roleApp(apps,'seller')?it('store','متجري','seller-dashboard.html#store'):it('cart','السلة','cart.html');
    if(section==='services'){
      if(roleApp(apps,'service_provider'))return it('requests','الطلبات','provider-dashboard.html?view=requests');
      if(employee)return it('jobs','مهامي','employee-orders.html');
      return it('orders','طلباتي','service-orders.html');
    }
    if(section==='study'){
      const teacher=!!(c.teacher?.is_approved&&c.teacher?.is_active!==false);
      return it('classes','صفوفي',teacher?'teacher-my-classes.html':'student-my-classes.html');
    }
    if(section==='transport'){
      let role=c.transport?.status==='approved'?(c.transport.role_type||''):'';
      if(!role)role=apps.find(x=>x.status==='approved'&&/_driver$/.test(x.role_type||''))?.role_type||'';
      if(role)return it('driver',role==='delivery_driver'?'واجهة المندوب':'واجهة السائق','driver.html');
      if(employee&&file==='employee-student-transport.html')return it('student','نقل الطلاب','employee-student-transport.html');
      return it('rides','رحلاتي','transport-my-rides.html');
    }
    if(section==='sports')return (roleApp(apps,'sports_manager')||c.canSports)?it('manage','إدارتي','sports-owner.html'):it('gyms','الملاعب','gym.html');
    if(section==='entertainment')return roleApp(apps,'games_manager')?it('manage','إدارة الألعاب','work-center.html'):it('games','ساحة الألعاب','games-lobby.html');
    if(section==='religious')return it('quran','القرآن','quran.html');
    return it('notify','الإشعارات','notifications-center.html');
  }

  // واجهات الشغل: سائق، مندوب، متجر، فني، موظف، مدرّس، ملاعب، ألعاب، إدارة
  function workRoles(c){
    if(!c||c.guest)return [];
    const apps=c.apps||[],out=[];
    let tr=c.transport?.status==='approved'?(c.transport.role_type||''):'';
    if(!tr)tr=apps.find(x=>x.status==='approved'&&/_driver$/.test(x.role_type||''))?.role_type||'';
    if(tr)out.push({key:'driver',icon:'🚕',label:tr==='delivery_driver'?'واجهة المندوب':'واجهة السائق',href:'driver.html',sub:tr==='delivery_driver'?'طلبات التوصيل':'طلبات النقل والتكسي'});
    if(roleApp(apps,'seller'))out.push({key:'store',icon:'🏪',label:'متجري',href:'seller-dashboard.html#store',sub:'طلبات المتجر والمنتجات'});
    if(roleApp(apps,'service_provider'))out.push({key:'requests',icon:'🛠️',label:'طلبات الصيانة',href:'provider-dashboard.html?view=requests',sub:'طلبات الخدمة اللي توصلك'});
    if(c.profile?.account_type==='employee'&&c.profile?.employee_status==='approved')out.push({key:'jobs',icon:'🧰',label:'مهامي',href:'employee-orders.html',sub:'مهام الموظف'});
    if(c.teacher?.is_approved&&c.teacher?.is_active!==false)out.push({key:'classes',icon:'👨‍🏫',label:'صفوفي',href:'teacher-my-classes.html',sub:'صفوفك وطلابك'});
    if(roleApp(apps,'sports_manager')||c.canSports)out.push({key:'manage',icon:'🏟️',label:'ملاعبي',href:'sports-owner.html',sub:'الحجوزات والملاعب'});
    if(roleApp(apps,'games_manager'))out.push({key:'games',icon:'🎮',label:'إدارة الألعاب',href:'work-center.html',sub:'الألعاب والبطولات'});
    if(out.length)out.push({key:'clients',icon:'👥',label:'زبائني وموظفيني',href:'my-clients.html',sub:'ادعُ زبائنك، دفتر الديون، الموظفين'});
    if(c.isAdmin)out.push({key:'manage',icon:'🛡️',label:'لوحة الإدارة',href:'admin-panel.html',sub:'كل الأقسام'});
    return out;
  }
  function workSheet(roles){
    let w=document.getElementById('haWorkSheet');if(w){w.remove();return;}
    w=document.createElement('div');w.id='haWorkSheet';
    w.innerHTML='<div class="ws-dim"></div><div class="ws-box" role="dialog" aria-label="اختار واجهتك"><b class="ws-h">💼 اختار واجهتك</b><small class="ws-s">عندك أكثر من شغلة، اختار وحدة</small>'+roles.map(r=>`<a class="ws-o" href="${new URL(r.href,base).href}"><i>${r.icon}</i><span><b>${r.label}</b><small>${r.sub||''}</small></span><em>←</em></a>`).join('')+`<a class="ws-o" href="${new URL('my-earnings.html',base).href}"><i>📊</i><span><b>أرباحي</b><small>مبيعاتك وشغلك باليوم والأسبوع والشهر</small></span><em>←</em></a>`+'</div>';
    document.body.appendChild(w);w.querySelector('.ws-dim').onclick=()=>w.remove();
  }
  function choose(section,c){
    const home=it('home','الرئيسية','index.html'),msg=it('messages','الرسائل','messages.html'),acc=it('account','حسابي','account.html');
    if(section==='general'){
      const roles=workRoles(c);window.HAWorkRoles=roles;dispatchEvent(new CustomEvent('ha:work-roles',{detail:roles}));
      let job=null;
      if(roles.length===1)job={...it(roles[0].key,roles[0].label,roles[0].href),job:true};
      else if(roles.length>1)job={...it('jobs','شغلي','#work'),job:true,work:roles};
      return [home,job||it('orders','طلباتي','orders-center.html'),msg,it('notify','الإشعارات','notifications-center.html'),acc];
    }
    return [home,SECTION[section],roleItem(section,c),msg,acc];
  }

  function activeKey(section,items){
    const hf=h=>String(h||'').split('#')[0].split('?')[0].toLowerCase();
    const loose=items.find(x=>hf(x.href)===file);
    if(loose)return loose.key;
    if(file==='personal-center.html'||file==='account-security.html')return 'account';
    if(section!=='general')return SECTION[section].key;
    return 'home';
  }

  function iconSvg(key){
    const map={
      home:'<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5v9a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H4.5A1.5 1.5 0 0 1 3 19.5z"/></svg>',
      account:'<svg viewBox="0 0 24 24"><circle cx="12" cy="7.5" r="4"/><path d="M4.5 21c.6-5 3.1-7.5 7.5-7.5S18.9 16 19.5 21z"/></svg>',
      notify:'<svg viewBox="0 0 24 24"><path d="M6 17h12l-1.5-2.5V10a4.5 4.5 0 0 0-9 0v4.5z"/><path d="M10 19a2 2 0 0 0 4 0"/></svg>',
      orders:'<svg viewBox="0 0 24 24"><rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
      requests:'<svg viewBox="0 0 24 24"><rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
      cart:'<svg viewBox="0 0 24 24"><path d="M3 4h2l2.2 10h9.8l2-7H7"/><circle cx="9" cy="19" r="1.6"/><circle cx="17" cy="19" r="1.6"/></svg>',
      shop:'<svg viewBox="0 0 24 24"><path d="M4 9h16l-1-5H5z"/><path d="M5 9v11h14V9"/><path d="M9 20v-6h6v6"/></svg>',
      store:'<svg viewBox="0 0 24 24"><path d="M4 9h16l-1-5H5z"/><path d="M5 9v11h14V9"/><path d="M9 20v-6h6v6"/></svg>',
      add:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></svg>',
      join:'<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3.5 20c.5-4 2.4-6 5.5-6 1.8 0 3.1.6 4 1.5M18 10v7M14.5 13.5h7"/></svg>',
      services:'<svg viewBox="0 0 24 24"><path d="m14.5 5.5 4 4-9 9-4 1 1-4z"/><path d="m13 7 4 4M5 5l4 4"/></svg>',
      profile:'<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="9" r="3"/><path d="M8.5 17c.5-2.4 1.7-3.6 3.5-3.6s3 1.2 3.5 3.6"/></svg>',
      jobs:'<svg viewBox="0 0 24 24"><rect x="3.5" y="6" width="17" height="13" rx="2"/><path d="M9 6V4h6v2M3.5 11h17"/></svg>',
      track:'<svg viewBox="0 0 24 24"><path d="M12 21s6-5.3 6-11a6 6 0 1 0-12 0c0 5.7 6 11 6 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
      study:'<svg viewBox="0 0 24 24"><path d="m3 8 9-5 9 5-9 5z"/><path d="M6 10.5V16c3.5 2.4 8.5 2.4 12 0v-5.5"/></svg>',
      classes:'<svg viewBox="0 0 24 24"><path d="M4 5h7v14H4zM13 5h7v14h-7z"/></svg>',
      library:'<svg viewBox="0 0 24 24"><path d="M4 4h5v16H4zM10 4h5v16h-5zM16 4h4v16h-4z"/></svg>',
      transport:'<svg viewBox="0 0 24 24"><path d="M5 7h14l2 6v5H3v-5z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
      driver:'<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3"/><path d="M5 20c.7-4.2 3-6.3 7-6.3s6.3 2.1 7 6.3"/></svg>',
      rides:'<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>',
      taxi:'<svg viewBox="0 0 24 24"><path d="M6 8h12l2 5v5H4v-5z"/><path d="M9 8V6h6v2"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
      delivery:'<svg viewBox="0 0 24 24"><path d="M3 10h11v7H3zM14 12h4l3 3v2h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
      sports:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m12 7 3 2-.8 3.5h-4.4L9 9z"/></svg>',
      fun:'<svg viewBox="0 0 24 24"><path d="M7 8h10a4 4 0 0 1 4 4v3a3 3 0 0 1-5.2 2l-1.3-1.5h-5L8.2 17A3 3 0 0 1 3 15v-3a4 4 0 0 1 4-4z"/></svg>',
      games:'<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="4"/><path d="M8 10v4M6 12h4"/></svg>',
      rank:'<svg viewBox="0 0 24 24"><path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M12 13v4M8 21h8M9 17h6"/></svg>',
      news:'<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
      religious:'<svg viewBox="0 0 24 24"><path d="M4 20h16M6 20v-9l6-5 6 5v9M9 20v-5h6v5"/></svg>',
      quran:'<svg viewBox="0 0 24 24"><path d="M4 5c3-1 5-.5 8 1v14c-3-1.5-5-2-8-1zM20 5c-3-1-5-.5-8 1v14c3-1.5 5-2 8-1z"/></svg>',
      duas:'<svg viewBox="0 0 24 24"><path d="M7 13c-1-3 0-5 2-6 1 0 2 1 2 3v3M17 13c1-3 0-5-2-6-1 0-2 1-2 3v3"/></svg>',
      manage:'<svg viewBox="0 0 24 24"><path d="M12 3 5 6v5c0 4.7 2.7 8 7 10 4.3-2 7-5.3 7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>',
      section:'<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/></svg>',
      courier:'<svg viewBox="0 0 24 24"><path d="M3 9h11v7H3zM14 11h4l3 3v2h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
      student:'<svg viewBox="0 0 24 24"><rect x="4" y="7" width="16" height="10" rx="2"/></svg>',
      gyms:'<svg viewBox="0 0 24 24"><path d="M3 9h3v6H3zM18 9h3v6h-3zM6 7h3v10H6zM15 7h3v10h-3zM9 11h6v2H9z"/></svg>',
      football:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>',
      messages:'<svg viewBox="0 0 24 24"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 20l1.1-4.2A8.4 8.4 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5z"/></svg>'
    };
    return map[key]||map.section;
  }

  let last='';
  function render(items,section){
    const sig=items.map(x=>x.key+x.href).join('|');
    let el=document.getElementById('haNav');
    if(el&&sig===last)return;
    last=sig;
    const active=activeKey(section,items);
    if(!el){el=document.createElement('nav');el.id='haNav';el.setAttribute('aria-label','الشريط السفلي');document.body.appendChild(el);}
    el.dataset.section=section;
    el.innerHTML='<div class="ha-unav-in">'+items.map(x=>
      `<a class="ha-unav-a${x.key===active?' active':''}${x.job?' ha-unav-job':''}" href="${x.work?'#work':new URL(x.href,base).href}"${x.work?' data-work="1"':''}${x.key===active?' aria-current="page"':''}><span class="ha-unav-ic">${iconSvg(x.key)}</span><span class="ha-unav-t">${x.label}</span></a>`
    ).join('')+'</div>';
    const wk=items.find(x=>x.work);const wa=el.querySelector('[data-work]');if(wk&&wa)wa.onclick=e=>{e.preventDefault();workSheet(wk.work)};
    if(!document.getElementById('haWorkStyle')){const st=document.createElement('style');st.id='haWorkStyle';st.textContent='#haNav .ha-unav-a.ha-unav-job{background:#1e293b!important;color:#facc15!important;border-radius:14px}#haNav .ha-unav-a.ha-unav-job svg{stroke:#facc15!important}#haWorkSheet{position:fixed;inset:0;z-index:2147482500;direction:rtl;font-family:Tahoma,Arial,sans-serif}#haWorkSheet .ws-dim{position:absolute;inset:0;background:rgba(6,20,30,.45)}#haWorkSheet .ws-box{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:22px 22px 0 0;padding:16px 14px calc(20px + env(safe-area-inset-bottom,0px));max-width:560px;margin:0 auto}#haWorkSheet .ws-h{display:block;font-size:17px;color:#10243e}#haWorkSheet .ws-s{display:block;color:#64748b;font-size:13px;margin:2px 0 12px}#haWorkSheet .ws-o{display:flex;align-items:center;gap:12px;padding:12px;border-radius:16px;background:#f8fafc;border:1px solid #e2e8f0;margin-bottom:8px;text-decoration:none;color:#10243e}#haWorkSheet .ws-o i{font-style:normal;width:46px;height:46px;border-radius:14px;background:#fff;display:grid;place-items:center;font-size:24px;box-shadow:0 2px 6px rgba(0,0,0,.06)}#haWorkSheet .ws-o span{flex:1}#haWorkSheet .ws-o b{display:block}#haWorkSheet .ws-o small{color:#64748b;font-size:12px}#haWorkSheet .ws-o em{font-style:normal;color:#078a63;font-weight:bold}';document.head.appendChild(st);}
    document.documentElement.classList.add('ha-unav');
    document.body.classList.add('ha-role-bottom-active');
    dispatchEvent(new CustomEvent('ha:nav-rendered'));
  }

  const NAV_SEL='nav.ha-bottom,.ha-modern-bottomnav,nav.bottom,nav.bottom-nav,.ha-bottom-nav';
  function wanted(){return !auto||!!document.querySelector(NAV_SEL)||!!document.querySelector('script[src*="ha-role-bottom-nav.js"]:not([data-auto])')}

  async function start(){
    const sec=sectionOf();
    if(!wanted())return;
    render(choose(sec,{guest:true,apps:[]}),sec);
    try{render(choose(sec,await context()),sec)}catch(_e){}
  }
  function boot(){
    if(wanted())return start();
    if(!auto)return;
    // بعض الصفحات تبني شريطها بالجافاسكربت بعد التحميل
    const mo=new MutationObserver(()=>{if(document.querySelector(NAV_SEL)){mo.disconnect();start();}});
    mo.observe(document.body,{childList:true,subtree:true});
    setTimeout(()=>mo.disconnect(),4000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();

/* اللودرات التالية كانت تشتغل بس بالصفحات اللي تحمّل هذا الملف مباشرة */
if(!(document.currentScript&&document.currentScript.dataset.auto==='1')){
/* HA Marketing multilingual loader */
(function(){
  if(window.__haI18nRequested||window.__haI18nLoaded)return;
  /* العربي ما يحتاج ملف الترجمة (117KB): يتحمّل بس للغات الثانية */
  try{var L=localStorage.getItem('ha_language_v1');if(!L||L==='ar')return;}catch(_e){}
  window.__haI18nRequested=true;
  var s=document.createElement('script');
  s.src='ha-i18n.js?v=20270101-ku1';
  s.defer=true;
  document.head.appendChild(s);
})();

/* Daily activity reporting */
(function(){if(document.querySelector('script[data-ha-daily-activity]'))return;var s=document.createElement('script');s.src='ha-daily-activity.js?v=20261012-daily1';s.defer=true;s.dataset.haDailyActivity='1';document.head.appendChild(s);})();
}
