(function(){
'use strict';if(window.__haNativePush)return;window.__haNativePush=true;
const BASE='https://marketing.hakrb.cc',KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
const TOKEN='ha_native_push_token',OWNER='ha_native_push_owner',ENABLED='ha_native_push_enabled';
let db,session=null,sequence=0,busy=false,active=false;
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
function buttons(){return document.querySelectorAll('[data-ha-push-button],#haPushButton')}
function draw(){buttons().forEach(b=>{b.disabled=busy;b.classList.toggle('on',active);const label=active?'🔔 الإشعارات الخارجية مفعّلة':'🔕 تشغيل إشعارات الموبايل';if(b.textContent!==label)b.textContent=label;b.onclick=toggle;});}
async function disableOld(s,token,owner){if(!s?.access_token||!token||!owner)return;const q=new URLSearchParams({token:'eq.'+token,user_id:'eq.'+owner});const r=await fetch(BASE+'/rest/v1/push_tokens?'+q,{method:'PATCH',keepalive:true,headers:{apikey:KEY,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({enabled:false})});if(!r.ok)throw Error('تعذر إيقاف توكن الحساب السابق. حاول مرة أخرى.');}
async function register(s,ticket,requestPermission){
 if(!s?.user||s.user.is_anonymous)throw Error('سجّل الدخول أولاً.');
 if(!requestPermission&&!await HAAndroid.notificationsAllowed())return;
 const token=await HAAndroid.getPushToken();if(ticket!==sequence)return;
 // نفس التلفون ممكن انفتح بيه حساب ثاني قبل: السيرفر ينقل الجهاز لهذا الحساب
 let result=await db.rpc('ha_push_register',{p_token:token,p_platform:'android',p_ua:navigator.userAgent});
 if(result.error&&/ha_push_register|function|PGRST202/i.test(result.error.message+result.error.code))result=await db.from('push_tokens').upsert({user_id:s.user.id,token,platform:'android',user_agent:navigator.userAgent,enabled:true,last_seen_at:new Date().toISOString()},{onConflict:'token'});
 if(result.error)throw result.error;if(ticket!==sequence)return;
 await HAAndroid.setPushOwner(s.user.id);if(ticket!==sequence){await HAAndroid.clearPushOwner();return;}
 localStorage.setItem(TOKEN,token);localStorage.setItem(OWNER,s.user.id);localStorage.setItem(ENABLED,'1');active=true;draw();
}
async function changed(s){
 const previous=session;session=s;const ticket=++sequence;
 const oldOwner=localStorage.getItem(OWNER),token=localStorage.getItem(TOKEN);
 // نشيل صاحب الإشعارات من التطبيق بس إذا طلع من الحساب أو بدّل حساب (قبل كانت تنشال بكل فتحة صفحة وترجع، وإذا صار خطأ تبقى منشالة وما يوصل أي إشعار)
 if(!s?.user||s.user.is_anonymous||(oldOwner&&oldOwner!==s.user.id)){active=false;draw();await HAAndroid.clearPushOwner();}
 if(oldOwner&&oldOwner!==s?.user?.id){
  try{await disableOld(previous,token,oldOwner);}catch(e){console.warn('Previous notification device needs cleanup');}
  await HAAndroid.deletePushToken();
  localStorage.removeItem(TOKEN);localStorage.removeItem(OWNER);localStorage.setItem(ENABLED,'0');
 }
 if(ticket!==sequence)return;
 // التطبيق يشغّل إشعارات الموبايل تلقائياً بعد تسجيل الدخول (يطلب الإذن مرة وحدة)، إلا إذا المستخدم طفّاها بنفسه
 const pref=localStorage.getItem(ENABLED);
 if(s?.user&&!s.user.is_anonymous)setTimeout(()=>maybePrompt(s).catch(()=>{}),2500);
 if(s?.user&&!s.user.is_anonymous&&pref!=='0'){
  // ما نطلب الإذن من النظام مباشرة: أول نسأل المستخدم بنافذة «موافق / لاحقاً» (maybePrompt)
  try{await register(s,ticket,false)}catch(e){console.warn('push register failed',e&&e.message);/* نعيد المحاولة الفتحة الجاية، ما نطفيها للأبد */}
 }
}
// ---------- نافذة «تسمح بالتفعيل؟» (موافق / لاحقاً) للإشعارات وبعدها الفقاعات ----------
const SNOOZE='ha_np_snooze',BSNOOZE='ha_bub_snooze',DAY=864e5;let prompted=false;
function snoozed(k){const t=+localStorage.getItem(k)||0;return Date.now()<t}
function skipPage(){return /(login|register|forgot-password|ludo|chess|domino|dama|tic-tac-toe|penalt|snake|car-|bird-game|brick|coin-runner|jumper|level-devil|piano|sniper|stoota|tower-builder|war-game|yugioh|backgammon)/.test(location.pathname)||/HABubble/.test(navigator.userAgent)}
function ask(o){return new Promise(done=>{
 const w=document.createElement('div');w.id='haAsk';w.setAttribute('role','dialog');
 w.innerHTML='<style>#haAsk{position:fixed;inset:0;z-index:2147483600;background:rgba(6,20,30,.5);display:flex;align-items:flex-end;justify-content:center;direction:rtl;font-family:Tahoma,Arial,sans-serif;animation:haAskF .2s}#haAsk .bx{background:#fff;color:#10243e;width:min(460px,100%);border-radius:24px 24px 0 0;padding:22px 20px calc(18px + env(safe-area-inset-bottom,0px));text-align:center;box-shadow:0 -10px 40px rgba(0,0,0,.25);animation:haAskU .28s cubic-bezier(.2,.9,.3,1.1)}#haAsk .ic{width:68px;height:68px;margin:0 auto 10px;border-radius:22px;background:#e7f6ef;display:grid;place-items:center;font-size:34px}#haAsk h3{margin:0 0 6px;font-size:19px}#haAsk p{margin:0 0 18px;color:#64748b;font-size:14px;line-height:1.7}#haAsk button{display:block;width:100%;border:0;border-radius:14px;padding:14px;font:bold 16px Tahoma,Arial;cursor:pointer}#haAsk .ok{background:linear-gradient(135deg,#078a63,#06a271);color:#fff;box-shadow:0 8px 20px rgba(7,138,99,.3)}#haAsk .no{background:none;color:#64748b;margin-top:6px;font-weight:normal;font-size:15px}@keyframes haAskF{from{opacity:0}}@keyframes haAskU{from{transform:translateY(100%)}}</style><div class="bx"><div class="ic"></div><h3></h3><p></p><button class="ok" type="button"></button>'+(o.later?'<button class="no" type="button"></button>':'')+'</div>';
 w.querySelector('.ic').textContent=o.icon;w.querySelector('h3').textContent=o.title;w.querySelector('p').textContent=o.text;w.querySelector('.ok').textContent=o.ok;if(o.later)w.querySelector('.no').textContent=o.later;
 const end=v=>{w.remove();done(v)};w.querySelector('.ok').onclick=()=>end(true);if(o.later)w.querySelector('.no').onclick=()=>end(false);w.onclick=e=>{if(e.target===w)end(false)};
 document.body.appendChild(w);});}
async function maybePrompt(s){
 if(prompted||!s?.user||s.user.is_anonymous||skipPage()||document.hidden||document.getElementById('haAsk'))return;
 let allowed=false;try{allowed=await HAAndroid.notificationsAllowed()}catch(e){return}
 if(!allowed){
  if(snoozed(SNOOZE))return;prompted=true;
  const yes=await ask({icon:'🔔',title:'تفعيل الإشعارات',text:'حتى توصلك الرسائل والمكالمات وانت برّة التطبيق. تسمح بتفعيل الإشعارات؟',ok:'موافق',later:'لاحقاً'});
  if(!yes){localStorage.setItem(SNOOZE,String(Date.now()+3*DAY));return}
  localStorage.removeItem(ENABLED);
  try{await register(session||s,++sequence,true)}catch(e){}
  let now=false;try{now=await HAAndroid.notificationsAllowed()}catch(e){}
  if(!now){const can=typeof HAAndroid.openBubbleSettings==='function';
   const go=await ask({icon:'⚙️',title:'الإشعارات مطفية من التلفون',text:'التلفون مانع الإشعارات لهذا التطبيق. افتح الإعدادات ← الإشعارات وشغّلها.',ok:can?'فتح الإعدادات':'تمام',later:can?'لاحقاً':null});
   if(go&&can)HAAndroid.openBubbleSettings();else localStorage.setItem(SNOOZE,String(Date.now()+DAY));}
  return;
 }
 if(HAAndroid.chatHeadApiVersion>=1){if(snoozed(BSNOOZE))return;let h=null;try{h=await HAAndroid.chatHeadState()}catch(e){return}
  if(!h||!h.supported||(h.granted&&h.on))return;prompted=true;
  const ok=await ask({icon:'💬',title:'فقاعة المحادثات',text:'تريد الرسائل تطلعلك فقاعة فوق الشاشة مثل الماسنجر حتى وانت بتطبيق ثاني؟ بالصفحة الجاية اختار HA Marketing وفعّل «السماح بالظهور فوق التطبيقات».',ok:'موافق',later:'لاحقاً'});
  localStorage.setItem(BSNOOZE,String(Date.now()+(ok?1:3)*DAY));if(ok){try{if(!h.on)await HAAndroid.setChatHeads(true)}catch(e){}HAAndroid.openChatHeadSettings();}return;}
 if(!(HAAndroid.bubbleApiVersion>=1)||snoozed(BSNOOZE))return;
 let st=null;try{st=await HAAndroid.bubbleState()}catch(e){return}
 if(!st||!st.supported||st.all)return;prompted=true;
 const yes=await ask({icon:'💬',title:'فقاعات المحادثات',text:'تريد الرسائل تطلعلك فقاعة فوق الشاشة مثل الماسنجر وترد منها مباشرة؟ بالصفحة الجاية اختار «كل المحادثات».',ok:'موافق',later:'لاحقاً'});
 localStorage.setItem(BSNOOZE,String(Date.now()+(yes?1:3)*DAY));if(yes)HAAndroid.openBubbleSettings();
}
async function toggle(){if(busy)return;busy=true;draw();try{
 if(active){if(!confirm('تريد إيقاف إشعارات الموبايل؟'))return;await disableOld(session,localStorage.getItem(TOKEN),localStorage.getItem(OWNER));await HAAndroid.deletePushToken();localStorage.setItem(ENABLED,'0');localStorage.removeItem(TOKEN);localStorage.removeItem(OWNER);active=false;}
 else{const r=await db.auth.getSession();if(r.error)throw r.error;session=r.data.session;if(localStorage.getItem(OWNER)&&localStorage.getItem(OWNER)!==session?.user?.id)await changed(session);await register(session,++sequence,true);}
 }catch(e){alert('تعذر تغيير الإشعارات: '+(e.message||''))}finally{busy=false;draw();}}
(async()=>{try{
 for(let n=0;n<50&&!window.HAAndroid;n++)await sleep(100);
 if(window.HAAndroid&&!window.supabase?.createClient){const v=document.createElement('script');v.src=new URL('ha-vendor-supabase.js',document.currentScript?.src||location.href).href;document.head.appendChild(v);}
 for(let n=0;n<200&&(!window.HAAndroid||!window.supabase?.createClient);n++)await sleep(100);
 if(!window.HAAndroid||!window.supabase?.createClient)throw Error('Native bridge unavailable');
 db=supabase.createClient(BASE,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'ha-marketing-auth'}});
 window.HA_EnableNotifications=()=>register(session,++sequence,true);window.HA_ToggleNotifications=toggle;
 db.auth.onAuthStateChange((_event,s)=>setTimeout(()=>changed(s).catch(()=>{active=false;draw()}),0));const r=await db.auth.getSession();await changed(r.data?.session);
 window.addEventListener('ha:native-resume',()=>{if(!busy)changed(session).catch(()=>{active=false;draw()});});
 const observer=new MutationObserver(()=>{if(!busy)draw()});if(document.body)observer.observe(document.body,{childList:true,subtree:true});else document.addEventListener('DOMContentLoaded',()=>{draw();observer.observe(document.body,{childList:true,subtree:true});},{once:true});
 }catch(e){console.warn('Native notification setup requires attention');draw();}})();
})();
