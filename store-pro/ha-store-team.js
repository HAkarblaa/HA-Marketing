// حسابات متجري: «👷 موظفيني» لصاحب المتجر (إضافة باليوزر أو بكود/رابط، قبول الطلبات، الصلاحيات) + شريط الاشتراك.
(function(){
  'use strict';
  var L={sales_create:'🧾 إنشاء فاتورة بيع (نقطة البيع)',sales_credit:'بيع آجل وأقساط',sales_discount:'خصم بالبيع',sales_edit:'تعديل فاتورة بيع',sales_delete:'حذف فاتورة بيع',sales_return:'ترجيع مبيعات',
    purchases_create:'🛒 فاتورة شراء',purchases_edit:'تعديل فاتورة شراء',purchases_delete:'حذف فاتورة شراء',purchases_return:'ترجيع مشتريات',customers_add:'إضافة زبون أو مجهز',
    inventory_view:'📦 عرض المخزون',costs_view:'عرض الكلفة وسعر الشراء',reports_view:'📊 إجماليات المبيعات والمشتريات',profit_view:'عرض الربح',debts_view:'عرض الديون',
    receipt_create:'💵 سند قبض وتسديد زبون',payment_create:'سند دفع وتسديد مجهز',invoices_all:'يشوف فواتير بقية الموظفين',products_manage:'✏️ إضافة وتعديل المواد والأسعار',
    stock_adjust:'جرد وتعديل المخزون',expenses_create:'تسجيل مصروفات',statements_view:'كشف حساب الزبون والمجهز',shift_close:'تسليم الوردية والصندوق'};
  var T={cashier:['🧾 كاشير',['sales_create','customers_add','inventory_view','receipt_create','shift_close']],
    store:['📦 أمين مخزن',['inventory_view','purchases_create','costs_view','products_manage','stock_adjust']],
    accountant:['📊 محاسب',['receipt_create','payment_create','debts_view','statements_view','expenses_create','reports_view','invoices_all','inventory_view']],
    all:['⭐ كل الصلاحيات',Object.keys(L)]};
  var PLAY='https://play.google.com/store/apps/details?id=com.hamarketing.ap';
  function cfg(){var c=window.HA_SUPABASE_CONFIG||{};return {url:c.url||'https://marketing.hakrb.cc',key:c.publishableKey||''};}
  function token(){try{var a=JSON.parse((window.HA_RAW_STORAGE||localStorage).getItem('ha-marketing-auth')||'null');return a&&a.access_token||'';}catch(_){return ''}}
  async function rpc(fn,args){var c=cfg(),r=await fetch(c.url+'/rest/v1/rpc/'+fn,{method:'POST',headers:{'content-type':'application/json',apikey:c.key,authorization:'Bearer '+token()},body:JSON.stringify(args||{})});
    var j=null;try{j=await r.json()}catch(_){}if(!r.ok)throw Error((j&&(j.message||j.error))||'خطأ');if(j&&j.error)throw Error(j.error);return j;}
  function e(t){return String(t==null?'':t).replace(/[&<>"']/g,function(x){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]})}
  function owner(){return document.querySelector('.layout.authenticated')&&!document.body.classList.contains('ha-staff-mode');}
  var css=document.createElement('style');css.textContent=
   '#stTeamBtn{position:fixed;inset-inline-start:12px;bottom:66px;z-index:60;border:0;border-radius:999px;padding:9px 14px;background:#0f766e;color:#fff;font:700 13px inherit;font-family:inherit;box-shadow:0 6px 18px #0003;cursor:pointer}'+
   '#stSubChip{position:fixed;inset-inline-end:12px;bottom:12px;z-index:60;border-radius:999px;padding:7px 12px;background:#fff;border:1px solid #e2e8f0;font:600 12px inherit;font-family:inherit;color:#334155;text-decoration:none;box-shadow:0 4px 12px #0001}#stSubChip.warn{background:#fffbeb;border-color:#fcd34d;color:#92400e}'+
   '#stTeam{position:fixed;inset:0;z-index:2000;background:#0f172a88;display:flex;align-items:flex-end;justify-content:center}#stTeam .bx{background:#f8fafc;width:min(640px,100%);max-height:92vh;overflow:auto;border-radius:22px 22px 0 0;padding:16px;direction:rtl;font-family:inherit}'+
   '#stTeam h3{margin:0 0 10px;font-size:18px;display:flex;justify-content:space-between;align-items:center}#stTeam .x{border:0;background:#e2e8f0;border-radius:10px;width:34px;height:34px;font-size:16px;cursor:pointer}'+
   '#stTeam .cd{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:12px;margin-bottom:10px}#stTeam .cd b{font-size:14.5px}#stTeam .mu{color:#64748b;font-size:12.5px;line-height:1.7}'+
   '#stTeam .code{font-size:24px;font-weight:800;letter-spacing:3px;text-align:center;background:#f0fdf4;border:2px dashed #86efac;border-radius:14px;padding:8px;color:#065f46;margin:8px 0}'+
   '#stTeam .row{display:flex;gap:6px;flex-wrap:wrap}#stTeam .b{border:0;border-radius:10px;padding:8px 12px;font:700 13px inherit;font-family:inherit;cursor:pointer;background:#0f766e;color:#fff;text-decoration:none;display:inline-block}#stTeam .b.l{background:#e2e8f0;color:#334155}#stTeam .b.r{background:#fee2e2;color:#b91c1c}'+
   '#stTeam input[type=text]{flex:1;min-width:150px;border:1px solid #cbd5e1;border-radius:10px;padding:9px;font-family:inherit;font-size:14px}'+
   '#stTeam .pm{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin:8px 0;font-size:12.5px}#stTeam .pm label{display:flex;gap:6px;align-items:center}'+
   '#stTeam .tp{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}#stTeam .tp button{border:1px solid #cbd5e1;background:#fff;border-radius:999px;padding:4px 10px;font:600 12px inherit;font-family:inherit;cursor:pointer}'+
   '#stTeam .off{opacity:.6}#stTeam .msg{font-weight:700;font-size:13px;color:#065f46;margin-top:6px}@media(max-width:520px){#stTeam .pm{grid-template-columns:1fr}}';
  document.head.appendChild(css);
  function perms(pref,p){return '<div class="tp">'+Object.keys(T).map(function(k){return '<button type="button" data-tpl="'+k+'">'+T[k][0]+'</button>'}).join('')+'</div><div class="pm">'+
    Object.keys(L).map(function(k){return '<label><input type="checkbox" data-'+pref+'="'+k+'"'+(p&&p[k]?' checked':'')+'> '+L[k]+'</label>'}).join('')+'</div>';}
  function read(root,pref){var o={};root.querySelectorAll('[data-'+pref+']').forEach(function(i){if(i.checked)o[i.getAttribute('data-'+pref)]=true});return o}
  function wireTpl(root,pref){root.querySelectorAll('[data-tpl]').forEach(function(b){b.onclick=function(){var list=T[b.getAttribute('data-tpl')][1];root.querySelectorAll('[data-'+pref+']').forEach(function(i){i.checked=list.indexOf(i.getAttribute('data-'+pref))>=0})}})}
  async function open(msg){
    var w=document.getElementById('stTeam');if(!w){w=document.createElement('div');w.id='stTeam';document.body.appendChild(w);w.onclick=function(ev){if(ev.target===w)w.remove()}}
    w.innerHTML='<div class="bx"><h3>👷 موظفيني <button class="x" type="button">✕</button></h3><div class="mu">جاري التحميل…</div></div>';w.querySelector('.x').onclick=function(){w.remove()};
    var d;try{d=await rpc('ha_store_team')}catch(err){w.querySelector('.mu').textContent=err.message;return}
    var link=location.origin+location.pathname.replace(/store-pro\/.*$/,'')+'j.html?c='+d.code;
    var wa='https://wa.me/?text='+encodeURIComponent('تعال اشتغل ويانا بـ«حسابات متجري» على تطبيق HA Marketing 👷\nكود الموظفين: '+d.code+'\n'+link+'\nحمّل التطبيق: '+PLAY+'&referrer='+encodeURIComponent('biz='+d.code));
    var h='<div class="bx"><h3>👷 موظفيني <button class="x" type="button">✕</button></h3>'+(msg?'<div class="msg">'+e(msg)+'</div>':'')+
      '<div class="cd"><b>📨 كود الموظفين</b><div class="mu">دزه للموظف. يفتح الرابط، يسجّل بحسابه، ويوصلك طلبه توافق عليه وتختار صلاحياته.</div><div class="code">'+e(d.code)+'</div>'+
      '<div class="row"><a class="b" target="_blank" href="'+wa+'">واتساب</a><button class="b l" type="button" data-copy>نسخ الرابط</button></div></div>'+
      '<div class="cd" id="stAddCard"><b>➕ ضيف باليوزر</b><div class="row" style="margin-top:6px"><input type="text" id="stU" placeholder="@يوزر الموظف"><button class="b" type="button" id="stAdd">إضافة</button></div>'+perms('np',{sales_create:true,inventory_view:true})+'</div>';
    (d.requests||[]).forEach(function(r){var i=r.info||{};h+='<div class="cd" data-req="'+r.id+'" style="border-color:#fcd34d"><b>🆕 طلب: '+e(i.name)+'</b><div class="mu">@'+e(i.username||'')+(i.job?' · '+e(i.job):'')+'</div>'+perms('rq',{sales_create:true,inventory_view:true})+
      '<div class="row"><button class="b" type="button" data-ok>✅ وافق</button><button class="b r" type="button" data-no>✖ رفض</button></div></div>'});
    (d.staff||[]).forEach(function(s){h+='<div class="cd'+(s.active?'':' off')+'" data-u="'+e(s.user_id)+'" data-act="'+(s.active?1:0)+'"><b>👷 '+e(s.name)+'</b><div class="mu">@'+e(s.username||'')+(s.active?'':' · موقوف')+'</div>'+perms('p',s.permissions||{})+
      '<div class="row"><button class="b" type="button" data-save>💾 حفظ</button><button class="b l" type="button" data-tog>'+(s.active?'⏸️ إيقاف':'▶️ تفعيل')+'</button><button class="b r" type="button" data-del>🗑️ حذف</button></div></div>'});
    if(!(d.staff||[]).length&&!(d.requests||[]).length)h+='<div class="mu" style="text-align:center;padding:8px">ماكو موظفين بعد.</div>';
    if((d.log||[]).length)h+='<div class="cd"><b>🕘 آخر عمليات الموظفين</b>'+d.log.slice(0,10).map(function(l){return '<div class="mu">'+e(l.actor_name)+' · '+e(l.action)+' · '+e(String(l.created_at).slice(0,16).replace('T',' '))+'</div>'}).join('')+'</div>';
    w.innerHTML=h+'</div>';w.querySelector('.x').onclick=function(){w.remove()};
    w.querySelectorAll('.cd').forEach(function(c){wireTpl(c,c.dataset.req?'rq':c.dataset.u?'p':'np')});
    var cp=w.querySelector('[data-copy]');cp.onclick=function(){try{navigator.clipboard.writeText(link);cp.textContent='✅ انتسخ'}catch(_){prompt('انسخ الرابط',link)}};
    w.querySelector('#stAdd').onclick=async function(){var u=w.querySelector('#stU').value.trim();if(!u)return;try{var r=await rpc('ha_store_staff_add',{p_username:u,p_perms:read(w.querySelector('#stAddCard'),'np')});open('✅ انضاف '+(r.name||''))}catch(err){alert(err.message)}};
    w.querySelectorAll('[data-req]').forEach(function(c){var id=+c.dataset.req;
      c.querySelector('[data-ok]').onclick=async function(){try{await rpc('ha_store_request_decide',{p_id:id,p_ok:true,p_perms:read(c,'rq')});open('✅ انقبل')}catch(err){alert(err.message)}};
      c.querySelector('[data-no]').onclick=async function(){try{await rpc('ha_store_request_decide',{p_id:id,p_ok:false});open('انرفض الطلب')}catch(err){alert(err.message)}};});
    w.querySelectorAll('[data-u]').forEach(function(c){var uid=c.dataset.u,act=c.dataset.act==='1';
      c.querySelector('[data-save]').onclick=async function(){try{await rpc('ha_store_staff_set',{p_user:uid,p_perms:read(c,'p'),p_active:act});open('✅ انحفظت الصلاحيات')}catch(err){alert(err.message)}};
      c.querySelector('[data-tog]').onclick=async function(){try{await rpc('ha_store_staff_set',{p_user:uid,p_perms:read(c,'p'),p_active:!act});open('✅ تم')}catch(err){alert(err.message)}};
      c.querySelector('[data-del]').onclick=async function(){if(!confirm('نحذف هذا الموظف؟'))return;try{await rpc('ha_store_staff_remove',{p_user:uid});open('✅ انحذف')}catch(err){alert(err.message)}};});
  }
  var stateDone=false;
  async function tick(){
    var b=document.getElementById('stTeamBtn');
    if(!owner()){if(b)b.remove();return}
    if(!b){b=document.createElement('button');b.id='stTeamBtn';b.type='button';b.textContent='👷 موظفيني';b.onclick=function(){open()};document.body.appendChild(b)}
    if(!stateDone&&navigator.onLine&&token()){stateDone=true;try{var s=await rpc('ha_app_state',{p_app:'store'});if(s&&!s.free&&s.expires_at){
      var days=Math.ceil((new Date(s.expires_at)-Date.now())/864e5),a=document.createElement('a');a.id='stSubChip';a.href='../app-activate.html?app=store';
      a.textContent=days<=3?'⏰ اشتراكك يخلص بعد '+Math.max(0,days)+' يوم · جدّد':'✅ فعّال لغاية '+String(s.expires_at).slice(0,10);if(days<=3)a.className='warn';document.body.appendChild(a);}}catch(_){stateDone=false}}
  }
  document.addEventListener('DOMContentLoaded',function(){setInterval(tick,3000);setTimeout(tick,1500)});
  window.HAStoreTeam={open:open};
})();
