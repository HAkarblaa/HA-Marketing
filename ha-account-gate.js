/* رقم الجهاز (يبقى حتى بعد تسجيل الخروج) — للدخول من جهاز جديد بكود من الإدارة (2026-12-31) */
(function(){if(window.HADevice)return;function id(){try{let v=localStorage.getItem('ha_device_id');if(!v){v=(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));localStorage.setItem('ha_device_id',v)}return v}catch(e){return 'nostore'}}
function label(){const u=navigator.userAgent;const app=/HAAndroid\//.test(u)?'تطبيق HA':/Android/.test(u)?'متصفح أندرويد':/iPhone|iPad/.test(u)?'آيفون':/Windows/.test(u)?'كمبيوتر ويندوز':/Mac/.test(u)?'ماك':'متصفح';const m=u.match(/Android [\d.]+; ([^;)]+)/);return (app+(m?' • '+m[1].replace(/ Build.*$/,''):'')).slice(0,110)}
window.HADevice={id:id,label:label}})();
/* مكتبة الاتصال مرة وحدة بس لكل صفحة (2026-12-31): قبلها كل ملف يحمّل نسخته (213KB) فتنزل 2-4 مرات */
(function(){if(window.HASupabaseReady)return;var base=(document.currentScript&&document.currentScript.src)||location.href,p=null;
function have(){return !!(window.supabase&&window.supabase.createClient)}
function inject(){return new Promise(function(ok,bad){var t=document.querySelector('script[src*="ha-vendor-supabase.js"]');if(t&&!t.dataset.haShared&&document.readyState!=='loading'){if(have())return ok();t.addEventListener('load',function(){have()?ok():bad(Error('sdk_missing'))},{once:true});t.addEventListener('error',function(){bad(Error('sdk_unavailable'))},{once:true});setTimeout(function(){have()?ok():0},50);return}
var s=document.createElement('script');s.src=new URL('ha-vendor-supabase.js',base).href;s.dataset.haShared='1';s.onload=function(){have()?ok():bad(Error('sdk_missing'))};s.onerror=function(){bad(Error('sdk_unavailable'))};(document.head||document.documentElement).appendChild(s)})}
window.HASupabaseReady=function(){if(have())return Promise.resolve(window.supabase);if(!p){p=(document.readyState==='loading'?new Promise(function(r){document.addEventListener('DOMContentLoaded',r,{once:true})}):Promise.resolve()).then(function(){return have()?null:inject()}).then(function(){return window.supabase}).catch(function(e){p=null;throw e})}return p}})();
(function(){try{if(document.querySelector('script[src*="ha-error-report.js"]'))return;const s=document.createElement("script");s.src=new URL("ha-error-report.js?v=20261231-1",document.currentScript.src).href;s.async=true;(document.head||document.documentElement).append(s)}catch(e){}})();
/* 2027-01-01: شريط علوي أخضر صغير وموحّد بكل التطبيق. داخل تطبيق الأندرويد ما نضيف فراغ شريط الحالة (التطبيق يتركه أصلاً) */
(function(){try{if(document.getElementById('haTopCompact'))return;var d=document.documentElement;d.classList.add('ha-tc');
 if(/; wv\)|HAAndroid|Android/.test(navigator.userAgent)||window.HAAndroid)d.classList.add('ha-in-app');
 var G='linear-gradient(135deg,#087b59,#06946a 55%,#08a974)',T='env(safe-area-inset-top,0px)';
 var c='html.ha-tc:root body:not(#ha0) .ha-hm-bar{padding-top:calc(6px + '+T+')!important;padding-bottom:6px!important;margin-bottom:8px!important;border-radius:0 0 16px 16px!important}'+
 'html.ha-tc:root body:not(#ha0) .ha-hm-bar a{width:34px!important;height:34px!important;border-radius:11px!important}html.ha-tc:root body:not(#ha0) .ha-hm-bar h1{font-size:16px!important}'+
 'html.ha-tc body .ps-top{padding-top:calc(6px + '+T+')!important;padding-bottom:6px!important;background:'+G+'!important}'+
 'html.ha-tc body.hm3 .bar{padding:calc(8px + '+T+') 14px 10px!important;border-radius:0 0 20px 20px!important;gap:8px!important}'+
 'html.ha-tc body.hm3 .bar .av{width:40px!important;height:40px!important;font-size:14px!important}html.ha-tc body.hm3 .bar .ib{width:38px!important;height:38px!important;font-size:17px!important}'+
 'html.ha-tc body.hm3 .bar .hi b{font-size:16px!important}html.ha-tc body.hm3 .bar .hi small{font-size:11.5px!important}'+
 'html.ha-tc body.hm3 .bar .hi{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;align-items:center!important;gap:1px 8px!important;line-height:1.35!important}html.ha-tc body.hm3 .bar .hi small{order:1}html.ha-tc body.hm3 .bar #hmPts{order:2;margin:0!important;padding:1px 8px!important;font-size:11px!important}html.ha-tc body.hm3 .bar .hi b{order:3;flex-basis:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'+
 'html.ha-tc body.hm3 .bar .av{width:38px!important;height:38px!important}html.ha-tc body.hm3 .bar .ib{width:36px!important;height:36px!important;border-radius:12px!important}'+
 'html.ha-tc:root body:not(#ha0) header.ha-header{background:'+G+'!important;padding:calc(8px + '+T+') 12px 34px!important;border-radius:0 0 20px 20px!important;box-shadow:0 6px 18px rgba(8,120,85,.18)!important}'+
 'html.ha-tc:root body:not(#ha0) header.ha-header .ha-brand-text strong,html.ha-tc:root body:not(#ha0) header.ha-header .ha-brand-text{color:#fff!important;-webkit-text-fill-color:#fff!important}'+
 'html.ha-tc:root body:not(#ha0) header.ha-header .ha-bell,html.ha-tc:root body:not(#ha0) header.ha-header .ha-page-menu{background:rgba(255,255,255,.18)!important;color:#fff!important;border:0!important;box-shadow:none!important}'+
 'html.ha-tc:root body:not(#ha0) header.ha-header .ha-logo{background:#fff!important}'+
 'html.ha-in-app.ha-tc:root body:not(#ha0) .ha-hm-bar{padding-top:6px!important}html.ha-in-app.ha-tc body .ps-top{padding-top:6px!important}'+
 'html.ha-in-app.ha-tc body.hm3 .bar{padding-top:8px!important}html.ha-in-app.ha-tc:root body:not(#ha0) header.ha-header{padding-top:8px!important}'+
 'html.ha-in-app.ha-tc body.hm3 .dr{padding-top:16px!important}'+
 'html.ha-in-app.ha-tc body .hc-hd{padding-top:8px!important}html.ha-in-app.ha-tc body .hc-ch{padding-top:8px!important}html.ha-in-app.ha-tc body .hc-story .bars{padding-top:8px!important}html.ha-in-app.ha-tc body .hc-call{padding-top:30px!important}'+
 'html.ha-in-app.ha-tc body .hc-viewer button,html.ha-in-app.ha-tc body .hc-min{top:12px!important}html.ha-in-app.ha-tc body .hc-self{top:70px!important}html.ha-in-app.ha-tc body .hc-banner{top:10px!important}'+
 'html.ha-in-app.ha-tc body .qz .hd{padding-top:12px!important}html.ha-in-app.ha-tc body .lg3 .hd,html.ha-in-app.ha-tc body .fp .hd{padding-top:22px!important}html.ha-in-app.ha-tc body .lg3 .back,html.ha-in-app.ha-tc body .fp a.back{top:14px!important}'+
 'html.ha-in-app.ha-tc body.gm-top-fix .top{padding-top:10px!important}'+
 'html.ha-in-app.ha-tc:root body:not(#ha0) #haNav{padding-bottom:6px!important}html.ha-in-app.ha-tc.ha-unav:root body{padding-bottom:76px!important}html.ha-in-app.ha-tc body #haWorkSheet .ws-box{padding-bottom:20px!important}html.ha-in-app.ha-tc body .ps-toast{bottom:90px!important}'+
 'html.ha-tc body .hc-hd{padding-bottom:8px!important}html.ha-tc body .hc-tabs{padding-bottom:8px!important}html.ha-tc body .hc-tabs button{padding:6px!important}';
 var st=document.createElement('style');st.id='haTopCompact';st.textContent=c;(document.head||d).appendChild(st);
 addEventListener('ha:native-ready',function(){d.classList.add('ha-in-app')});}catch(_){}})();
/* خط التطبيق الموحّد (2026-12-31) */(function(){try{if(document.getElementById('haFontCss'))return;var s=document.currentScript&&document.currentScript.src||location.href;var l=document.createElement('link');l.id='haFontCss';l.rel='stylesheet';l.href=new URL('ha-font.css?v=20261231-1',s).href;(document.head||document.documentElement).appendChild(l);var p=document.createElement('link');p.rel='preload';p.as='font';p.type='font/woff2';p.crossOrigin='anonymous';p.href=new URL('fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2',s).href;(document.head||document.documentElement).appendChild(p)}catch(e){}})();
/* أرقام إنگليزية بكل التطبيق (2026-12-31): التواريخ والأسعار والأوقات تطلع 0-9 بدل ٠-٩. */
(function(){if(window.__haLatn)return;window.__haLatn=1;
var AR=/^(ar|fa|ckb|ku|ur|ps)\b/i;
function L(x){x=String(x);if(!AR.test(x)||/-nu-/.test(x))return x;return x+(/-u-/.test(x)?'-nu-latn':'-u-nu-latn');}
function fix(l){if(l==null||l==='')l=(document.documentElement.getAttribute('lang')||navigator.language||'ar');return Array.isArray(l)?l.map(L):L(l);}
function wrap(obj,k){var o=obj[k];if(typeof o!=='function')return;obj[k]=function(l,opt){if(opt&&opt.numberingSystem)return o.call(this,l,opt);try{return o.call(this,fix(l),opt)}catch(e){return o.call(this,l,opt)}};}
wrap(Number.prototype,'toLocaleString');wrap(BigInt&&BigInt.prototype||{},'toLocaleString');
['toLocaleString','toLocaleDateString','toLocaleTimeString'].forEach(function(k){wrap(Date.prototype,k)});
['NumberFormat','DateTimeFormat','RelativeTimeFormat','ListFormat'].forEach(function(k){var O=Intl[k];if(!O)return;
 var W=function(l,opt){var a=(opt&&opt.numberingSystem)?l:fix(l);try{return new O(a,opt)}catch(e){return new O(l,opt)}};
 W.prototype=O.prototype;W.supportedLocalesOf=O.supportedLocalesOf;try{Intl[k]=W}catch(e){}});
// أي رقم عربي مكتوب بالنص يتحول
var RX=/[\u0660-\u0669\u06F0-\u06F9]/g,MAP=function(c){var n=c.charCodeAt(0);return String.fromCharCode(48+(n>=0x6F0?n-0x6F0:n-0x660));};
if(/(^|\/)(quran|tajweed|duas|ziyarat|hussaini-poems)\.html$/i.test(location.pathname))return; // نصوص دينية تبقى مثل ما هي
var SKIP={SCRIPT:1,STYLE:1,TEXTAREA:1,INPUT:1,CODE:1,PRE:1};
function txt(n){if(n.nodeValue&&RX.test(n.nodeValue)){RX.lastIndex=0;n.nodeValue=n.nodeValue.replace(RX,MAP);}RX.lastIndex=0;}
function walk(r){if(!r)return;if(r.nodeType===3){var p=r.parentNode;if(p&&!SKIP[p.nodeName]&&!(p.isContentEditable))txt(r);return;}
 if(r.nodeType!==1||SKIP[r.nodeName]||r.isContentEditable)return;var w=document.createTreeWalker(r,4,null),n;while(n=w.nextNode()){var q=n.parentNode;if(q&&!SKIP[q.nodeName]&&!q.isContentEditable)txt(n);}}
function start(){walk(document.body);new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];if(m.type==='characterData')walk(m.target);else for(var j=0;j<m.addedNodes.length;j++)walk(m.addedNodes[j]);}}).observe(document.body,{childList:true,subtree:true,characterData:true});
 document.addEventListener('input',function(e){var t=e.target;if(t&&(t.type==='tel'||t.type==='number'||t.inputMode==='numeric'||t.inputMode==='tel'||t.inputMode==='decimal')&&RX.test(t.value)){RX.lastIndex=0;var s=t.selectionStart;t.value=t.value.replace(RX,MAP);try{t.setSelectionRange(s,s)}catch(_){}}RX.lastIndex=0;},true);}
if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
})();
(function(){try{if(localStorage.getItem("ha_dark")==="1")document.documentElement.setAttribute("data-ha-dark","")}catch(e){}})();
/* HA Marketing - public sections open without a main account; other sections keep the account gate.
   UI gate only: database RLS and existing role checks remain authoritative. */
(function(){
  'use strict';
  if(window.HA_AccountGate)return;
  const root=document.documentElement;
  const base=new URL('./',document.currentScript.src);
  const STORAGE='ha-marketing-auth';
  const GUEST='ha_guest_mode';
  const guestPages=["j.html","ha-identity.html","match-predictions.html","marketplace.html","dama.html","tic-tac-toe.html","ha-contact.html","ha-study-file-viewer.html","", "backgammon.html", "bird-game.html", "brick-breaker.html", "car-dodge.html", "car-racing.html", "chess.html", "coin-runner.html", "courses-both.html", "courses-inperson.html", "courses-online.html", "courses.html", "domino.html", "drawing-camera.html", "education-news.html", "entertainment.html", "file-tools.html", "football-match-details.html", "football-matches.html", "football-news.html", "football-player.html", "football-statistics.html", "football-team.html", "football-teams.html", "football.html", "game-center.html", "game-leaderboard.html", "games-hub.html", "games-ranking.html", "games.html", "gym.html", "ha-generator.html", "higher-education-news.html", "index.html", "jumper.html", "level-devil.html", "ludo.html", "ministerial-distinguished.html", "ministerial-middle.html", "ministerial-preparatory.html", "ministerial-primary.html", "ministerial-questions.html", "ministerial-vocational.html", "movies.html", "penalties.html", "piano.html", "series.html", "snake.html", "sports-center.html", "sports.html", "study-directory.html", "study-exam.html", "study-grade-hub.html", "study-language.html", "study-library.html", "study-middle.html", "study-my-files.html", "study-notes.html", "study-planner.html", "study-preparatory.html", "study-primary.html", "study-summary.html", "study-summary[1].html", "study.html", "tower-builder.html", "war-game.html"];
  const guestPage=guestPages.includes(location.pathname.slice(base.pathname.length));
  const NEXT='ha_account_return_to';
  const VERIFIED='ha_account_verified_session';
  const publicPages=['login.html','register.html','forgot-password.html','privacy-policy.html','delete-account.html'];
  const relative=location.pathname.slice(base.pathname.length);
  const isPublic=location.origin===base.origin && publicPages.includes(relative);
  let client=null,sdkPromise=null,run=0,expiryTimer=null,subscription=null,inFlight=null,lastAllowedUser=null;
  let state=isPublic?'public':'checking';

  function store(storage,key,value){try{storage.setItem(key,value);}catch(_){}}
  function read(storage,key){try{return storage.getItem(key);}catch(_){return null;}}
  function remove(storage,key){try{storage.removeItem(key);}catch(_){}}
  function safeNext(value){
    try{
      if(!value || /[\\\u0000-\u001f]/.test(value))return new URL('index.html',base).href;
      const url=new URL(value,base),path=decodeURIComponent(url.pathname);
      if(url.origin!==base.origin || !path.startsWith(base.pathname) ||
         path.split('/').some(p=>p==='.'||p==='..') || !/\.html$/i.test(path) ||
         publicPages.includes(path.slice(base.pathname.length)))return new URL('index.html',base).href;
      return url.href;
    }catch(_){return new URL('index.html',base).href;}
  }
  function nextURL(){
    const value=new URL(location.href).searchParams.get('next') || read(sessionStorage,NEXT);
    return safeNext(value);
  }
  function rememberPage(){
    if(!isPublic)store(sessionStorage,NEXT,relative+location.search+location.hash);
  }
  function loginURL(){
    const url=new URL('login.html',base);
    const next=safeNext(relative+location.search+location.hash);
    url.searchParams.set('next',next.slice(base.href.length));
    return url.href;
  }
  function lock(){
    if(isPublic)return;
    root.setAttribute('data-ha-account-lock','1');
  }
  function panel(message,error=false){
    if(!document.body)return;
    let box=document.getElementById('haAccountGate');
    if(!box){
      box=document.createElement('section');box.id='haAccountGate';box.setAttribute('role','status');box.setAttribute('aria-live','polite');
      const title=document.createElement('strong');title.textContent='HA Marketing';
      const text=document.createElement('p');text.id='haAccountGateText';
      const retry=document.createElement('button');retry.id='haAccountGateRetry';retry.type='button';retry.textContent='إعادة المحاولة';retry.onclick=()=>check();
      const login=document.createElement('a');login.href=loginURL();login.textContent='تسجيل الدخول';
      box.append(title,text,retry,login);document.body.appendChild(box);
    }
    box.querySelector('#haAccountGateText').textContent=message;
    box.querySelector('#haAccountGateRetry').hidden=!error;
    box.querySelector('a').hidden=!error;
  }
  function redirect(){
    if(guestPage){allowGuest();return;}
    state='redirecting';run++;lock();rememberPage();clearTimeout(expiryTimer);
    remove(localStorage,'ha_logged_in');remove(sessionStorage,VERIFIED);
    location.replace(loginURL());
  }
  function validSession(session){
    return !!(session?.access_token && session?.user?.id &&
      session.user.is_anonymous!==true && Number(session.expires_at)>Date.now()/1000);
  }
  function savedSession(){
    // A login flag alone never opens the app. Require the saved account and its unexpired token.
    try{
      const session=JSON.parse(read(localStorage,STORAGE)||'null');
      if(!validSession(session))return null;
      const part=session.access_token.split('.')[1];
      const claim=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));
      if(claim.sub!==session.user.id || claim.role!=='authenticated' ||
         claim.is_anonymous===true || !Number.isFinite(Number(claim.exp)) || Number(claim.exp)<=Date.now()/1000)return null;
      return session;
    }catch(_){return null;}
  }
  function allow(session){
    const changed=state!=='allowed'||lastAllowedUser!==session.user.id;
    state='allowed';lastAllowedUser=session.user.id;clearTimeout(expiryTimer);
    store(localStorage,'ha_logged_in','1');
    root.removeAttribute('data-ha-account-lock');
    document.getElementById('haAccountGate')?.remove();
    document.getElementById('haSplash')?.classList.add('hide');
    // Refresh expired sessions without an inter-page verification overlay.
    expiryTimer=setTimeout(()=>{check();},Math.min(2147483647,Math.max(1000,Number(session.expires_at)*1000-Date.now())));
    if(changed)window.dispatchEvent(new CustomEvent('ha:account-ready',{detail:{user:session.user}}));
  }
  function timeout(promise,ms){
    let timer;
    return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('account_check_timeout')),ms);})]).finally(()=>clearTimeout(timer));
  }
  async function sdk(){
    if(window.supabase?.createClient)return window.supabase;
    if(sdkPromise)return sdkPromise;
    sdkPromise=timeout(window.HASupabaseReady(),10000).catch(e=>{sdkPromise=null;throw e;});
    return sdkPromise;
  }
  async function getClient(){
    if(client)return client;
    const lib=await sdk();
    client=lib.createClient('https://marketing.hakrb.cc','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w',{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:STORAGE}
    });
    if(!subscription){
      subscription=client.auth.onAuthStateChange((event,session)=>{
        document.documentElement.setAttribute('data-ha-print-admin','0');
        setTimeout(()=>window.dispatchEvent(new Event('ha:print-auth-change')),0);
        if(event==='SIGNED_OUT' || (event==='SIGNED_IN' && session?.user?.is_anonymous===true)){
          redirect();return;
        }
        // Run Supabase calls outside the auth callback to avoid holding its session lock.
        if(['SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED'].includes(event)){
          if(session?.user?.id&&session.user.id!==lastAllowedUser){run++;inFlight=null;remove(sessionStorage,VERIFIED);}
          // Never call Supabase while its auth callback holds the session lock.
          setTimeout(()=>check(),0);
        }
      }).data.subscription;
    }
    return client;
  }
  function hasCallback(){return new URL(location.href).searchParams.has('code') || /access_token=/.test(location.hash);}
  function wasVerified(session){
    try{const v=JSON.parse(read(sessionStorage,VERIFIED)||'null');return v?.user_id===session.user.id&&v.expires_at===session.expires_at;}catch(_){return false;}
  }
  function check(){
    if(isPublic || state==='redirecting')return Promise.resolve();
    if(guestPage && !savedSession()){allowGuest();return Promise.resolve();}
    const cached=savedSession();
    if(cached)allow(cached);
    else if(!navigator.onLine || (!read(localStorage,STORAGE)&&!hasCallback())){redirect();return Promise.resolve();}
    else{state='checking';lock();}
    if(!navigator.onLine)return Promise.resolve();
    if(inFlight)return inFlight;
    const current=++run;
    const pending=reconcile(current).finally(()=>{if(inFlight===pending)inFlight=null;});
    inFlight=pending;return pending;
  }
  async function reconcile(current){
    try{
      const db=await getClient();
      if(current!==run)return;
      const {data,error}=await timeout(db.auth.getSession(),12000);
      if(current!==run)return;
      if(error){
        if([400,401,403].includes(error.status) || error.name==='AuthSessionMissingError'){redirect();return;}
        throw error;
      }
      const session=data?.session;
      if(!validSession(session)){redirect();return;}
      // Open first; verify identity once for this token in this tab, in the background.
      allow(session);
      if(wasVerified(session))return;
      const verified=await timeout(db.auth.getUser(),12000);
      if(current!==run)return;
      if(verified.error){
        if([400,401,403].includes(verified.error.status) || verified.error.name==='AuthSessionMissingError'){redirect();return;}
        throw verified.error;
      }
      if(!verified.data?.user || verified.data.user.is_anonymous===true || verified.data.user.id!==session.user.id){redirect();return;}
      if(!validSession(session)){setTimeout(()=>check(),0);return;}
      store(sessionStorage,VERIFIED,JSON.stringify({user_id:session.user.id,expires_at:session.expires_at}));
      allow({...session,user:verified.data.user});
    }catch(e){
      if(current!==run)return;
      const cached=savedSession();
      if(cached){allow(cached);return;}
      state='error';lock();panel('تعذر تجديد تسجيل الدخول. اتصل بالإنترنت وحاول مجدداً أو سجّل الدخول.',true);
    }
  }
  function allowGuest(){
    state='guest';clearTimeout(expiryTimer);root.removeAttribute('data-ha-account-lock');
    document.getElementById('haAccountGate')?.remove();
    document.getElementById('haSplash')?.classList.add('hide');
    const ready=()=>{document.getElementById('haSplash')?.classList.add('hide');};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
  }
  function guestPrompt(target){
    let dialog=document.getElementById('haGuestDialog');if(dialog){dialog.showModal();return;}
    dialog=document.createElement('dialog');dialog.id='haGuestDialog';dialog.dir='rtl';
    dialog.style.cssText='border:0;border-radius:24px;padding:24px;width:min(88vw,380px);text-align:center;color:#16324f;font-family:Tahoma,Arial;background:white;box-shadow:0 20px 80px #0004';
    const title=document.createElement('h2');title.textContent='يجب إنشاء حساب';
    const text=document.createElement('p');text.textContent='لاستخدام التسوق أو النقل أو طلب خدمة، أنشئ حساباً أو سجّل الدخول. الدراسة والترفيه والرياضة والبيع والشراء متاحة بدون حساب. المولدة تستخدم بيانات دخولها الخاصة.';text.style.lineHeight='1.8';
    dialog.append(title,text);
    for(const [label,page,color] of [['إنشاء حساب','register.html','#07996f'],['تسجيل الدخول','login.html','#087de1']]){
      const a=document.createElement('a');const url=new URL(page,base);url.searchParams.set('next',target);a.href=url.href;a.textContent=label;a.style.cssText='display:block;margin:10px 0;padding:13px;border-radius:13px;color:white;text-decoration:none;background:'+color;dialog.append(a);
    }
    const close=document.createElement('button');close.type='button';close.textContent='متابعة كضيف';close.style.cssText='border:0;background:transparent;color:#087de1;padding:12px;font:inherit';close.onclick=()=>{dialog.close();dialog.remove();};dialog.append(close);document.body.append(dialog);dialog.showModal();
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  }
  document.addEventListener('click',event=>{
    if(savedSession())return;
    const a=event.target.closest?.('a[href]');if(!a||a.closest('#haGuestDialog'))return;
    const url=new URL(a.href,location.href);if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return;
    const page=url.pathname.slice(base.pathname.length);
    if(!page.endsWith('.html')||guestPages.includes(page)||publicPages.includes(page))return;
    event.preventDefault();event.stopImmediatePropagation();guestPrompt(page+url.search+url.hash);
  },true);
  function publicLinks(){
    const next=nextURL();
    document.querySelectorAll('a[href]').forEach(a=>{
      const url=new URL(a.getAttribute('href'),location.href);
      if(url.origin===base.origin && ['login.html','register.html','forgot-password.html'].some(p=>url.pathname===new URL(p,base).pathname)){
        url.searchParams.set('next',next.slice(base.href.length));a.href=url.href;
      }
    });
  }
  window.HA_AccountGate={check,nextURL,safeNext,getClient,get state(){return state;},
    async isMainAdmin(){
      try{
        const c=await getClient(),u=await c.auth.getUser();
        const id=u.data?.user?.id;if(u.error||!id||u.data.user.is_anonymous)return false;
        const r=await c.rpc('is_super_admin');
        let allowed=!r.error&&r.data===true;
        if(!allowed){const a=await c.from('app_admins').select('is_super_admin,is_active').eq('user_id',id).maybeSingle();allowed=!a.error&&a.data?.is_active===true&&a.data?.is_super_admin===true;}
        const current=await c.auth.getUser();
        return !!(allowed&&!current.error&&current.data?.user?.id===id);
      }catch(_){return false;}
    }
  };
  if(isPublic){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',publicLinks,{once:true});else publicLinks();
    return;
  }
  rememberPage();
  // Synchronous local session check removes the boot lock before the page is painted.
  const initial=savedSession();
  if(!initial && guestPage){allowGuest();return;}
  if(initial)allow(initial);
  else if(!read(localStorage,STORAGE)&&!hasCallback()){redirect();return;}
  else lock();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',check,{once:true});else check();
  window.addEventListener('pageshow',event=>{if(event.persisted)check();});
  window.addEventListener('online',check);
  window.addEventListener('offline',check);
  window.addEventListener('storage',event=>{
    if(event.key===STORAGE || event.key===null){
      if(!read(localStorage,STORAGE)){redirect();return;}
      // Discard an in-flight response for a previous account/token.
      run++;inFlight=null;check();
    }
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
})();

// Install static caching after the first paint; leave specialized map workers alone.
(function(){
  if(!('serviceWorker' in navigator)||window.__haStaticCacheRequested)return;
  window.__haStaticCacheRequested=true;
  const base=new URL('./',document.currentScript.src);
  async function install(){
    try{
      const reg=await navigator.serviceWorker.getRegistration(base.href);
      const worker=reg?.active||reg?.waiting||reg?.installing;
      if(worker&&new URL(worker.scriptURL).pathname!==new URL('service-worker.js',base).pathname)return;
      await navigator.serviceWorker.register(new URL('service-worker.js',base).href,{scope:base.pathname,updateViaCache:'none'});
    }catch(_e){}
  }
  function schedule(){if(window.requestIdleCallback)requestIdleCallback(install,{timeout:2000});else setTimeout(install,500);}
  if(document.readyState==='complete')schedule();else window.addEventListener('load',schedule,{once:true});
})();

/* Website-controlled update gate for native HAAndroid versioned clients. */
(function(){
'use strict';if(window.__haUpdateGate)return;window.__haUpdateGate=true;
const base=new URL('./',document.currentScript.src);
const match=navigator.userAgent.match(/\bHAAndroid\/(\d+(?:\.\d+){0,3})(?=\s|$)/);
if(!match)return; // Browsers and legacy clients without a version marker are not identifiable.
const installed=match[1],store='https://play.google.com/store/apps/details?id=com.hamarketing.ap';
let running=false,last=0;
function compare(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return Math.sign(d);}return 0;}
function unblock(){document.getElementById('haRequiredUpdate')?.remove();}
function show(c){
 const render=()=>{
  let box=document.getElementById('haRequiredUpdate');if(box)return;
  const style=document.createElement('style');style.textContent='#haRequiredUpdate::backdrop{background:rgba(12,32,55,.82)}';document.head.append(style);
  box=document.createElement('dialog');box.id='haRequiredUpdate';box.dir='rtl';box.setAttribute('aria-labelledby','haRequiredUpdateTitle');
  box.style.cssText='border:0;border-radius:24px;padding:28px 22px;width:min(88vw,390px);background:white;color:#16324f;text-align:center;font-family:Tahoma,Arial;box-shadow:0 20px 70px #0005';
  const title=document.createElement('h2');title.id='haRequiredUpdateTitle';title.textContent='تحديث التطبيق مطلوب';
  const message=document.createElement('p');message.textContent=c.message||'حتى تستمر باستخدام التطبيق، حدّثه إلى النسخة الجديدة من سوق بلي.';message.style.lineHeight='1.8';
  const version=document.createElement('p');version.textContent='نسختك '+installed+' — الحد الأدنى '+c.minimum_version;version.style.cssText='font-size:12px;color:#64748b';
  const link=document.createElement('a');link.href=store;link.textContent='حدّث من سوق بلي';link.style.cssText='display:block;padding:15px;border-radius:14px;background:#087de1;color:white;text-decoration:none;font-weight:bold;margin-top:18px';
  const retry=document.createElement('button');retry.type='button';retry.textContent='إعادة التحقق';retry.style.cssText='margin-top:12px;padding:10px;border:0;background:transparent;color:#087de1;font:inherit';retry.onclick=()=>check(true);
  box.append(title,message,version,link,retry);box.addEventListener('cancel',e=>e.preventDefault());document.body.append(box);box.showModal();
 };
 if(document.body)render();else document.addEventListener('DOMContentLoaded',render,{once:true});
}
async function check(force=false){
 if(running||(!force&&Date.now()-last<30000))return;running=true;last=Date.now();
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),7000);
 try{
  const url=new URL('ha-update-config.json',base);url.searchParams.set('t',Date.now());
  const response=await fetch(url,{cache:'no-store',credentials:'omit',signal:controller.signal});if(!response.ok)return;
  const c=await response.json();if(typeof c.enabled!=='boolean'||!/^\d+(?:\.\d+){0,3}$/.test(c.minimum_version||''))return;
  if(c.enabled&&compare(installed,c.minimum_version)<0)show(c);else unblock();
 }catch(_){/* Network/config failures must not lock out everyone. */}
 finally{clearTimeout(timer);running=false;}
}
check(true);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check(true)});window.addEventListener('online',()=>check(true));setInterval(()=>{if(!document.hidden)check()},60000);
})();

/* HA interstitial requests at content navigation boundaries. */
(function(){
 'use strict';
 if(window.__haNavigationAds)return;window.__haNavigationAds=true;
 const targets=new Set(['index.html','shop.html','services.html','study.html','taxi-delivery.html','entertainment.html','sports-center.html','snake.html','level-devil.html','bird-game.html','penalties.html','chess.html','royal-chess.html','piano.html','war-game.html','tower-builder.html','file-tools.html','football-matches.html','football-statistics.html','football-teams.html','football-team.html','football-player.html','football-match-details.html']);
 let lastRequest=-Infinity,navigating=false;
 document.addEventListener('click',function(event){
  if(event.defaultPrevented||event.button>0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest&&event.target.closest('a[href]');
  if(!link||link.hasAttribute('download')||(link.target&&link.target!=='_self'))return;
  let destination;try{destination=new URL(link.href,location.href);}catch(_){return;}
  if(destination.origin!==location.origin||!destination.pathname.startsWith('/HA-Marketing/'))return;
  if(destination.pathname===location.pathname)return;
  if(!targets.has(destination.pathname.split('/').pop().toLowerCase()))return;
  const native=window.HAAndroid;if(!native||typeof native.adBreak!=='function')return;
  if(navigating&&native.adsApiVersion>=2){event.preventDefault();event.stopImmediatePropagation();return;}
  const now=performance.now();if(now-lastRequest<1500)return;lastRequest=now;
  // v2 replies after dismissal. Keep the next page/game paused until then.
  if(native.adsApiVersion>=2){
   event.preventDefault();event.stopImmediatePropagation();
   if(navigating)return;navigating=true;
   Promise.resolve().then(()=>native.adBreak()).catch(()=>null).finally(()=>location.assign(destination.href));
  }else{
   // Older app versions keep their existing bridge behavior and cooldown.
   try{Promise.resolve(native.adBreak()).catch(function(){});}catch(_){}
  }
 },true);
})();

/* Print entry visibility: verified main admin only, fail closed. UI restriction only. */
(function(){
'use strict';if(window.HAPrintAccess)return;
const root=document.documentElement;root.setAttribute('data-ha-print-admin','0');
const css=document.createElement('style');css.textContent='html:not([data-ha-print-admin="1"]) #haNativePrinterEntry,html:not([data-ha-print-admin="1"]) a[href*="image-print.html"]{display:none!important}html[data-ha-print-page]:not([data-ha-print-admin="1"]) main{display:none!important}';document.head.appendChild(css);
let revision=0,allowed=false,mainAdmin=false;
function wrapBridge(){
 const n=window.HAAndroid;if(!n||typeof n.openPrinters!=='function'||n.openPrinters.__haAdminGuard)return;
 const original=n.openPrinters.bind(n);
 function guarded(){if(!allowed){alert('الطباعة متاحة للأدمن الرئيسي فقط');return;}return original();}
 guarded.__haAdminGuard=true;n.openPrinters=guarded;
}
function update(ok,main=false){allowed=ok;mainAdmin=main;root.setAttribute('data-ha-print-admin',ok?'1':'0');root.setAttribute('data-ha-print-main-admin',main?'1':'0');wrapBridge();window.dispatchEvent(new CustomEvent('ha:print-access',{detail:{allowed:ok,mainAdmin:main}}));}
async function refresh(){const current=++revision;const business=["ha-generator.html","my-generator.html","ha-accounting.html","store-accounting.html"].includes(location.pathname.split("/").pop());update(business,false);const main=await window.HA_AccountGate.isMainAdmin();const ok=business||main;if(current===revision)update(ok,main);return current===revision&&ok;}
window.HAPrintAccess={refresh,get allowed(){return allowed;},get mainAdmin(){return mainAdmin;}};
document.addEventListener('click',e=>{const el=e.target.closest?.('#haNativePrinterEntry,a[href*="image-print.html"]');if(el&&!allowed){e.preventDefault();e.stopImmediatePropagation();}},true);
window.addEventListener('ha:native-ready',wrapBridge);
window.addEventListener('ha:print-auth-change',refresh);
window.addEventListener('pageshow',refresh);

document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
wrapBridge();refresh();
})();

/* Explicit completion boundary for study tools; never called on download/print taps. */
window.HAContentAds={breakAfterWork:async function(){
 const api=window.HAAndroid;if(api?.adsApiVersion<2||!api?.adBreak)return;
 try{await api.adBreak();}catch(_){}
}};

/* Website policy: disable the ad-free reward; game rewards remain available. */
(function(){
'use strict';
function apply(){
 const api=window.HAAndroid;if(!api||typeof api.showRewarded!=='function'||api.showRewarded.__haNoFocus)return;
 const original=api.showRewarded;
 const wrapped=function(options){if(options?.purpose==='focus')return Promise.resolve({status:'disabled',earned:false});return original.apply(this,arguments);};
 wrapped.__haNoFocus=true;api.showRewarded=wrapped;
}
addEventListener('ha:native-ready',apply);addEventListener('ha:native-resume',apply);apply();
})();

/* Shared website enhancements, loaded once without delaying the existing interface. */
(function(){
 if(window.__haGrowthLoading)return;window.__haGrowthLoading=true;
 const script=document.createElement('script');script.src=new URL('ha-growth.js?v=20261024-hide-entry2',document.currentScript.src).href;script.async=true;document.head.appendChild(script);
})();

/* Compact section navigation; the home navigation keeps its current design. */
(function(){
 if(window.__haCompactBottomRequested)return;window.__haCompactBottomRequested=true;
 const script=document.createElement('script');script.src=new URL('ha-bottom-compact.js?v=20261101-predictions9',document.currentScript.src).href;script.async=true;document.head.appendChild(script);
})();

/* Independent business modules; installing either package preserves the other. */
(function(){const base=new URL('./',document.currentScript.src);for(const name of ['ha-generator-entry.js','ha-accounting-entry.js']){const s=document.createElement('script');s.src=new URL(name+'?v=split1',base).href;s.async=true;s.onerror=()=>s.remove();document.head.append(s);}})();

(function(){'use strict';if(window.__haEntertainmentOfflineBoot)return;window.__haEntertainmentOfflineBoot=true;const s=document.createElement('script');s.src=new URL('ha-entertainment-offline.js?v=20261222-1',document.currentScript.src).href;s.defer=true;document.head.append(s);})();

(function(){const s=document.createElement("script");s.src=new URL("ha-uniform-cards.js?v=20261220-1",document.currentScript.src).href;s.defer=true;document.head.append(s)})();

(function(){if(window.HAIdentityReady)return;const path=new URL('ha-identity.js?v=20261229-1',document.currentScript.src).href;window.HAIdentityReady=new Promise(resolve=>{if(window.HAIdentity){resolve(window.HAIdentity);return}const s=document.createElement('script');s.src=path;s.onload=()=>resolve(window.HAIdentity||null);s.onerror=()=>resolve(null);document.head.append(s)});})();

/* One main-admin print command for every section using this shared gate. */
(function(){
'use strict';
if(window.HASectionPrint)return;
const printBase=new URL('./',document.currentScript.src);
const excluded=['login.html','register.html','forgot-password.html','delete-account.html','messages.html'];
if(excluded.includes(location.pathname.split('/').pop()))return;
let button=null,panel=null,verified=false;
const style=document.createElement('style');style.textContent=`
#haSectionPrintEntry{position:fixed;right:12px;bottom:calc(96px + env(safe-area-inset-bottom,0px));z-index:9000;display:flex;gap:7px;align-items:center;border:1px solid #fff9;border-radius:25px;padding:10px 14px;background:#086e79;color:white;box-shadow:0 4px 16px #153d4940;font:700 14px Tahoma,Arial;cursor:pointer}
#haSectionPrintDialog{direction:rtl;width:min(410px,calc(100vw - 30px));max-height:85vh;overflow:auto;border:1px solid #cbdde3;border-radius:20px;padding:20px;background:#fff;color:#173b4b;box-shadow:0 10px 50px #0005;font:16px/1.7 Tahoma,Arial;z-index:2147483647}
#haSectionPrintDialog::backdrop{background:#001b2e88}#haSectionPrintDialog h2{margin:0 0 12px;font-size:21px}#haSectionPrintDialog button,#haSectionPrintDialog a{display:block;width:100%;box-sizing:border-box;text-align:center;margin:9px 0;border:0;border-radius:11px;padding:12px;background:#087e89;color:white;font:700 15px/1.6 Tahoma,Arial;text-decoration:none;cursor:pointer}#haSectionPrintDialog .close{background:#e8f0f3;color:#274d60}#haSectionPrintNotice{min-height:1.7em;font-size:13px;color:#526c78;margin:10px 0 0}
html:not([data-ha-print-main-admin="1"]) #haSectionPrintEntry#haSectionPrintEntry.ha-section-print-home,html:not([data-ha-print-main-admin="1"]) #haSectionPrintEntry{display:none!important}
#haSectionPrintEntry.ha-section-print-home{position:relative!important;inset:auto!important;bottom:auto!important;right:auto!important;display:block!important;width:100%!important;min-width:0!important;min-height:0!important;aspect-ratio:1.85/1!important;padding:0!important;overflow:hidden!important;border-radius:20px!important;background:#087bcf!important;box-shadow:0 10px 24px #164b6719!important;z-index:auto!important;text-decoration:none!important}
#haSectionPrintEntry.ha-section-print-home::before{display:none!important}
#haSectionPrintEntry.ha-section-print-home>img{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;object-fit:cover!important;display:block!important}
#haSectionPrintEntry.ha-section-print-home>strong{position:absolute!important;right:18px!important;bottom:35px!important;color:white!important;font:800 clamp(19px,2.2vw,29px)/1.3 Tahoma,Arial!important;text-shadow:0 2px 5px #032d56!important;z-index:2!important;margin:0!important}
#haSectionPrintEntry.ha-section-print-home>small{position:absolute!important;right:18px!important;bottom:14px!important;color:#fff!important;font:13px/1.5 Tahoma,Arial!important;text-shadow:0 1px 3px #032d56!important;z-index:2!important}
#haSectionPrintEntry.ha-section-print-home>.ha-feature-chevron{position:absolute!important;left:13px!important;bottom:17px!important;display:grid!important;place-items:center!important;width:37px!important;height:37px!important;border-radius:50%!important;background:#043b70b0!important;color:white!important;font:700 31px/1 Tahoma!important;z-index:2!important}
@media(max-width:600px){#haSectionPrintEntry.ha-section-print-home>strong{right:10px!important;bottom:28px!important;font-size:17px!important}#haSectionPrintEntry.ha-section-print-home>small{right:10px!important;bottom:9px!important;font-size:9px!important}#haSectionPrintEntry.ha-section-print-home>.ha-feature-chevron{width:28px!important;height:28px!important;left:8px!important;bottom:10px!important}}
@media print{#haSectionPrintEntry,#haSectionPrintDialog,dialog::backdrop{display:none!important}html[data-ha-section-printing] body{background:#fff!important}html[data-ha-section-printing] [data-ha-print-hide],html[data-ha-section-printing] nav,html[data-ha-section-printing] #bottomNav,html[data-ha-section-printing] .bottom-nav,html[data-ha-section-printing] .bottom-bar,html[data-ha-section-printing] #haArcadeToolbar{display:none!important}}
`;
document.head.appendChild(style);
function close(){const dialog=panel;panel=null;if(dialog){if(dialog.open)dialog.close();dialog.remove();}document.documentElement.removeAttribute('data-ha-section-printing');}
function setAccess(ok){verified=ok===true;if(!verified){close();button?.remove();button=null;return;}mount();}
function mount(){
 if(!verified||!document.body||button)return;
 const page=location.pathname.split('/').pop(),home=page===''||page==='index.html',grid=home?document.querySelector('.ha-main #all.ha-cats'):null;
 if(home&&!grid)return;
 button=document.createElement(grid?'a':'button');button.id='haSectionPrintEntry';
 if(grid){
  button.className='ha-cat ha-home-feature ha-section-print-home';button.href=new URL('image-print.html',printBase).href;button.setAttribute('data-search','طباعة طابعات بلوتوث واي فاي صور ملفات PDF');button.setAttribute('data-no-i18n','');
  const image=document.createElement('img');image.className='ha-feature-art';image.src=new URL('ha-print-home-card.svg',printBase).href;image.alt='';image.width=960;image.height=520;image.decoding='async';
  const title=document.createElement('strong');title.textContent='الطابعات والطباعة';const subtitle=document.createElement('small');subtitle.textContent='طباعة الصور وPDF وإعدادات الطابعات';
  const arrow=document.createElement('span');arrow.className='ha-feature-chevron';arrow.textContent='‹';arrow.setAttribute('aria-hidden','true');button.append(image,title,subtitle,arrow);grid.prepend(button);
 }else{button.type='button';button.textContent='🖨 طباعة';document.body.appendChild(button);}
 button.setAttribute('aria-label','فتح قائمة الطابعات والطباعة');button.setAttribute('aria-haspopup','dialog');button.addEventListener('click',e=>{e.preventDefault();open();});
}
async function requireAdmin(){if(!verified)return false;const ok=await window.HA_AccountGate?.isMainAdmin?.();if(!ok)setAccess(false);return ok===true;}
function open(){if(!verified)return;close();panel=document.createElement('dialog');panel.id='haSectionPrintDialog';panel.setAttribute('aria-labelledby','haSectionPrintTitle');
 const title=document.createElement('h2');title.id='haSectionPrintTitle';title.textContent='الطباعة';panel.appendChild(title);
 const notice=document.createElement('p');notice.id='haSectionPrintNotice';notice.setAttribute('role','status');notice.textContent='اختار طباعة هذا القسم أو صورة وملف PDF.';
 const action=(text,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',async()=>{b.disabled=true;try{if(await requireAdmin())await fn();}catch{if(notice.isConnected)notice.textContent='تعذّر فتح الطباعة. أعد المحاولة أو افتح إعدادات الطابعة.';}finally{b.disabled=false}});panel.appendChild(b);return b;};
 action('طباعة القسم الحالي',()=>{close();document.documentElement.setAttribute('data-ha-section-printing','1');try{const api=window.HAAndroid;if(typeof api?.print==='function')api.print();else if(typeof window.HAPort?.postMessage==='function')window.HAPort.postMessage(JSON.stringify({id:'print-section-'+Date.now(),action:'print'}));else window.print();}catch(e){document.documentElement.removeAttribute('data-ha-section-printing');throw e;}});
 action('اختيار صورة أو ملف PDF للطباعة',()=>{location.href=new URL('image-print.html',printBase).href;});
 if(typeof window.HAAndroid?.openPrinters==='function')action('إعدادات الطابعة • بلوتوث / واي فاي',()=>window.HAAndroid.openPrinters());
 const cancel=action('إغلاق',close);cancel.className='close';panel.appendChild(notice);const dialog=panel;dialog.addEventListener('close',()=>{dialog.remove();if(panel===dialog)panel=null;button?.focus();},{once:true});document.body.appendChild(panel);panel.showModal();
}
window.HASectionPrint={get allowed(){return verified;},open};
addEventListener('ha:print-access',e=>setAccess(e.detail?.mainAdmin===true));
addEventListener('afterprint',()=>document.documentElement.removeAttribute('data-ha-section-printing'));
addEventListener('pagehide',()=>{setAccess(false);});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});
setAccess(window.HAPrintAccess?.mainAdmin===true);
})();
(function(){const s=document.createElement("script");s.src=new URL("ha-chat-notify.js?v=20261228-2",document.currentScript.src).href;s.defer=true;document.head.append(s)})();
(function(){const b=document.currentScript.src,d=document;if(!d.querySelector('link[data-ha-ui-unified]')){const l=d.createElement("link");l.rel="stylesheet";l.href=new URL("ha-ui-unified.css?v=20270101-1",b).href;l.dataset.haUiUnified="1";(d.head||d.documentElement).append(l)}if(!d.querySelector('script[src*="ha-ui-harmony.js"]')){const h=d.createElement("script");h.src=new URL("ha-ui-harmony.js?v=20270101-1",b).href;h.defer=true;d.head.append(h)}if(!d.querySelector('script[src*="ha-contrast.js"]')){const c=d.createElement("script");c.src=new URL("ha-contrast.js?v=20261231-1",b).href;c.defer=true;d.head.append(c)}if(!d.querySelector('script[src*="ha-cat-filter.js"]')){const cf=d.createElement("script");cf.src=new URL("ha-cat-filter.js?v=20270102-4",b).href;cf.defer=true;d.head.append(cf)}if(!d.querySelector('script[src*="ha-top-ticker.js"]')){const k=d.createElement("script");k.src=new URL("ha-top-ticker.js?v=20261231-1",b).href;k.defer=true;d.head.append(k)}const nav=()=>{if(!d.querySelector('script[src*="ha-role-bottom-nav.js"]')){const s=d.createElement("script");s.src=new URL("ha-role-bottom-nav.js?v=20261231-2",b).href;s.defer=true;s.dataset.auto="1";d.head.append(s)}};d.readyState==="loading"?d.addEventListener("DOMContentLoaded",nav,{once:true}):nav();})();
(function(){if(!/HAAndroid\//.test(navigator.userAgent)||window.__haNativePush)return;const s=document.createElement("script");s.src=new URL("ha-native-notifications.js?v=20261231-1",document.currentScript.src).href;s.defer=true;document.head.append(s)})();

/* سياسة الإعلانات (2027-01-01): حدود يحددها الأدمن (ha_ad_settings): افتراضي 10 باليوم = 5 ألعاب (إعلان حتى يكمل اللعبة)
   + 5 دراسة (بعد ما يخلص شغلة: تحويل ملف، امتحان، ملخص)، 3 دقايق بين إعلان وإعلان، باقة الطالب بدون إعلانات دراسة.
   بدون جوائز. أي adBreak ثاني ينلغى. التطبيق 1.6.5 ياخذ نفس الحدود عبر setAdLimits. */
(function(){
 'use strict';if(window.HAAdPolicy)return;
 const DEF={enabled:true,game_max:5,study_max:5,total_max:10,gap_min:3,student_exempt:true};
 let CFG=DEF;try{const c=JSON.parse(localStorage.getItem('ha_ad_cfg')||'null');if(c&&c.cfg)CFG=Object.assign({},DEF,c.cfg);}catch(_){}
 const K='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
 function tok(){try{return JSON.parse(localStorage.getItem('ha-marketing-auth')||'null')?.access_token||'';}catch(_){return ''}}
 function rpc(n,a){const t=tok();return fetch('https://marketing.hakrb.cc/rest/v1/rpc/'+n,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+(t||K),'Content-Type':'application/json'},body:JSON.stringify(a||{})}).then(r=>r.ok?r.json():null).catch(()=>null);}
 function day(){const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();}
 function uid(){try{return (JSON.parse(localStorage.getItem('ha-marketing-auth')||'null')?.user?.id)||'guest';}catch(_){return 'guest';}}
 function key(k){return 'ha_ads_'+k+'_'+uid()+'_'+day();}
 function used(k){return +(localStorage.getItem(key(k))||0);}
 function bump(k){try{localStorage.setItem(key(k),String(used(k)+1));localStorage.setItem('ha_ads_last_'+uid(),String(Date.now()));}catch(_){}rpc('ha_ad_log',{p_kind:k==='reward'?'game':'study'}).then(st=>{if(st)sync(st)});}
 function sync(st){try{if(st.game>used('reward'))localStorage.setItem(key('reward'),String(st.game));if(st.study>used('files'))localStorage.setItem(key('files'),String(st.study));}catch(_){}}
 function gapOk(){const l=+(localStorage.getItem('ha_ads_last_'+uid())||0);return !l||Date.now()-l>=CFG.gap_min*60000;}
 function totalLeft(){return Math.max(0,CFG.total_max-used('reward')-used('files'));}
 function gameLeft(){return CFG.enabled?Math.min(Math.max(0,CFG.game_max-used('reward')),totalLeft()):0;}
 function studyLeft(){return CFG.enabled?Math.min(Math.max(0,CFG.study_max-used('files')),totalLeft()):0;}
 function native(){const api=window.HAAndroid;if(api&&api.adsApiVersion>=4&&typeof api.setAdLimits==='function'){try{api.setAdLimits({total:CFG.enabled?CFG.total_max:0,reward:CFG.enabled?CFG.game_max:0,break:CFG.enabled?CFG.study_max:0,gap:Math.max(30,CFG.gap_min*60)});}catch(_){}}}
 function load(){let c=null;try{c=JSON.parse(localStorage.getItem('ha_ad_cfg')||'null');}catch(_){}
  if(c&&Date.now()-c.at<36e5){native();return;}
  rpc('ha_ad_state').then(st=>{if(!st)return;CFG=Object.assign({},DEF,{enabled:st.enabled,game_max:st.game_max,study_max:st.study_max,total_max:st.total_max,gap_min:st.gap_min,student_exempt:st.student_exempt});
   try{localStorage.setItem('ha_ad_cfg',JSON.stringify({at:Date.now(),cfg:CFG}));}catch(_){}sync(st);native();});}
 let breakTurn=false;
 const page=(location.pathname.split('/').pop()||'index.html').toLowerCase();
 const STUDY=/^(file-tools|open-file|study-|ha-summary|summary|ministerial|eclass)/.test(page);
 async function plans(){
  const k='ha_plans_'+uid();try{const c=JSON.parse(localStorage.getItem(k)||'null');if(c&&Date.now()-c.at<36e5)return c.kinds;}catch(_){}
  let kinds=[];
  try{const t=tok();if(!t)return kinds;
   const r=await fetch('https://marketing.hakrb.cc/rest/v1/ha_user_plans?select=kind&active_until=gt.'+encodeURIComponent(new Date().toISOString()),{headers:{apikey:K,Authorization:'Bearer '+t}});
   if(r.ok)kinds=(await r.json()).map(x=>x.kind);
  }catch(_){}
  try{localStorage.setItem(k,JSON.stringify({at:Date.now(),kinds}));}catch(_){}
  return kinds;
 }
 window.HAAdPolicy={rewardedLeft:gameLeft,filesLeft:studyLeft,studyLeft,gameLeft,plans,config:()=>CFG,used:()=>({game:used('reward'),study:used('files')})};
 /* بعد ما يخلص شغلة: دراسة (أو حد مرحلة بلعبة مثل البرج = ألعاب) */
 window.HAContentAds={breakAfterWork:async function(){
  const api=window.HAAndroid;if(!api||api.adsApiVersion<2||!api.adBreak)return;
  const kind=STUDY?'files':'reward';
  if(!gapOk()||(kind==='files'?studyLeft():gameLeft())<=0)return;
  if(kind==='files'&&CFG.student_exempt){const pk=await plans();if(pk.includes('student')||pk.includes('premium'))return;}
  breakTurn=true;try{const r=await api.adBreak();if(r&&(r.status==='dismissed'||r.status==='shown'))bump(kind);}catch(_){}finally{breakTurn=false;}
 }};
 function apply(){
  const api=window.HAAndroid;if(!api)return;native();
  if(typeof api.adBreak==='function'&&!api.__haPolicyAd){api.__haPolicyAd=true;
   const orig=api.adBreak;
   const w=function(){if(!breakTurn)return Promise.resolve({status:'skipped'});return orig.apply(this,arguments);};
   w.__haPolicy=true;api.adBreak=w;
  }
  if(typeof api.showRewarded==='function'&&!api.__haPolicyRw){api.__haPolicyRw=true;
   const orig=api.showRewarded;
   const w=async function(options){
    if(options?.purpose==='focus')return {status:'disabled',earned:false};
    if(gameLeft()<=0)return {status:'limit',earned:false};
    const r=await orig.apply(this,arguments);
    if(r&&(r.earned||r.status==='dismissed'))bump('reward');
    return r;
   };
   w.__haPolicy=true;w.__haNoFocus=true;api.showRewarded=w;
  }
 }
 load();addEventListener('ha:native-ready',apply);addEventListener('ha:native-resume',apply);apply();setTimeout(apply,1500);
})();

/* كود الدعوة من رابط Google Play (2026-12-31، التطبيق 1.6.4): التطبيق يقرا referrer=biz=CODE أو ref=CODE بعد التثبيت،
   نحفظه هنا ونفس كود الربط اللي تحت يكمّل الانضمام بعد التسجيل (زبائن، موظفين، طلاب، دوري، دعوة صديق) */
(function(){'use strict';if(window.__haInstallRef)return;window.__haInstallRef=1;
 function take(){const b=window.HAAndroid;if(!b||typeof b.installReferrer!=='function')return;
  try{if(localStorage.getItem('ha_install_ref_done')==='1')return;}catch(_){return}
  Promise.resolve(b.installReferrer()).then(function(r){
   r=String(r||'');const m=r.match(/^(biz|ref)=([A-Z0-9]{5,10})$/);
   try{localStorage.setItem('ha_install_ref_done','1');}catch(_){}
   try{b.clearInstallReferrer&&b.clearInstallReferrer();}catch(_){}
   if(!m)return;
   const v=JSON.stringify({code:m[2],at:Date.now()});
   try{localStorage.setItem(m[1]==='ref'?'ha_ref_code':'ha_biz_join',v);}catch(_){}
   dispatchEvent(new Event('ha:pending-invite'));
   const t=document.createElement('div');t.textContent='🎁 دعوتك انحفظت، سجّل حساب وتنضاف تلقائياً';
   t.style.cssText='position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:2147483000;background:#065f46;color:#fff;padding:12px 16px;border-radius:14px;font:800 14px inherit;box-shadow:0 8px 24px #0004;direction:rtl;max-width:90vw;text-align:center';
   (document.body||document.documentElement).appendChild(t);setTimeout(()=>t.remove(),5000);
  }).catch(function(){});}
 addEventListener('ha:native-ready',take);setTimeout(take,1200);setTimeout(take,4000);
})();

/* زبائني (2026-12-31): إذا فتح رابط دعوة شغيل (j.html?c=) قبل ما يسجّل، نربطه بعد التسجيل مرة وحدة */
(function(){'use strict';if(window.__haBizJoin)return;window.__haBizJoin=1;
 const K='ha_biz_join';if(/(^|\/)j\.html$/.test(location.pathname))return;
 function go(){let s=null,a=null;try{s=JSON.parse(localStorage.getItem(K)||'null');a=JSON.parse(localStorage.getItem('ha-marketing-auth')||'null');}catch(_){}
  if(!s||!s.code)return;if(Date.now()-s.at>14*864e5){localStorage.removeItem(K);return;}
  if(!a?.access_token||a.user?.is_anonymous)return;
  const key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  if(/^F[A-Z2-9]{6}$/.test(s.code)){fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_circle_join',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_code:s.code})}).then(r=>r.ok?r.json():null).then(r=>{if(!r||r.why==='login')return;localStorage.removeItem(K);if(r.ok&&!r.already&&r.id)location.href='diary.html#c='+r.id;}).catch(()=>{});return;}
  if(/^[GWK][A-Z2-9]{6}$/.test(s.code)){localStorage.removeItem(K);location.href='j.html?c='+encodeURIComponent(s.code);return;}
  if(/^P[A-Z2-9]{6}$/.test(s.code)){fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_app_join',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_code:s.code,p_info:{}})}).then(r=>r.ok?r.json():null).then(r=>{if(!r||r.why==='login')return;localStorage.removeItem(K);if(r.ok&&!r.already)location.href='my-gen-bill.html';}).catch(()=>{});return;}
  const lg=/^L[A-Z0-9]{6}$/.test(s.code),ec=/^E[A-Z2-9]{6}$/.test(s.code);
  fetch('https://marketing.hakrb.cc/rest/v1/rpc/'+(ec?'ha_eclass_join':lg?'ha_fleague_join':'ha_biz_join'),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_code:s.code})})
   .then(r=>r.ok?r.json():null).then(r=>{if(!r||r.why==='login')return;localStorage.removeItem(K);
    if(ec){if(r.ok&&!r.already)location.href='eclass.html?id='+r.id;return}
    if(lg){if(r.why==='team')location.href='j.html?c='+encodeURIComponent(s.code);else if(r.ok&&!r.already)location.href='friend-league.html?id='+r.id;return}
    if(r.ok&&!r.already){const t=document.createElement('div');t.textContent=r.staff?'👷 انبعث طلبك كموظف عند '+r.name:'🤝 صرت من زبائن '+r.name+' — تلگاه بـ «حساباتي»';
     t.style.cssText='position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:2147483000;background:#065f46;color:#fff;padding:12px 16px;border-radius:14px;font:800 14px inherit;box-shadow:0 8px 24px #0004;direction:rtl;max-width:90vw;text-align:center';
     document.body.appendChild(t);setTimeout(()=>t.remove(),5000);}}).catch(()=>{});}
 addEventListener('ha:account-ready',go);addEventListener('ha:pending-invite',go);setTimeout(go,2500);
})();

/* ادعُ صديق (2026-12-30): نحفظ كود الدعوة من الرابط، وبعد ما الصديق يسجّل نثبّته مرة وحدة */
(function(){
 'use strict';if(window.__haRef)return;window.__haRef=1;
 const K='ha_ref_code';
 try{const c=new URLSearchParams(location.search).get('ref');if(c&&/^[A-Za-z2-9]{6}$/.test(c))localStorage.setItem(K,JSON.stringify({code:c.toUpperCase(),at:Date.now()}));}catch(_){}
 function claim(){
  let s=null,a=null;try{s=JSON.parse(localStorage.getItem(K)||'null');a=JSON.parse(localStorage.getItem('ha-marketing-auth')||'null');}catch(_){}
  if(!s)return;if(Date.now()-s.at>14*864e5){localStorage.removeItem(K);return;}
  if(!a?.access_token||a.user?.is_anonymous)return;
  const key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_ref_claim',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_code:s.code})})
   .then(r=>r.ok?r.json():null).then(r=>{
    if(!r)return;if(r.why!=='login')localStorage.removeItem(K);
    if(r.ok){const t=document.createElement('div');t.textContent='🎁 أخذت هدية لأنك سجّلت بدعوة صديق';
     t.style.cssText='position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:2147483000;background:#4c1d95;color:#fff;padding:12px 16px;border-radius:14px;font:800 14px Tahoma,Arial;box-shadow:0 8px 24px #0004;direction:rtl;max-width:90%';
     document.body.appendChild(t);setTimeout(()=>t.remove(),5000);}
   }).catch(()=>{});
 }
 setTimeout(claim,3500);addEventListener('ha:pending-invite',claim);addEventListener('ha:account-ready',claim);
})();

/* تذكير السلة (2026-12-31): إذا بالسلة غراض من ساعتين وأكثر، يطلع شريط صغير مرة باليوم */
(function(){
 'use strict';if(window.__haCartNudge)return;window.__haCartNudge=1;
 const page=(location.pathname.split('/').pop()||'index.html').toLowerCase();
 if(/^(cart|checkout|login|register|messages)\.html$/.test(page)||/ludo|chess|domino|dama|tic-tac|penalties|snake/.test(page))return;
 let cart=[];try{cart=JSON.parse(localStorage.getItem('ha_cart')||'[]');}catch(_){}
 const sig=JSON.stringify(cart);
 if(!cart.length){try{localStorage.removeItem('ha_cart_sig');}catch(_){}return;}
 let st={};try{st=JSON.parse(localStorage.getItem('ha_cart_sig')||'{}');}catch(_){}
 if(st.sig!==sig){st={sig,at:Date.now(),shown:0};try{localStorage.setItem('ha_cart_sig',JSON.stringify(st));}catch(_){}return;}
 if(Date.now()-st.at<2*36e5||Date.now()-(st.shown||0)<864e5)return;
 function show(){
  st.shown=Date.now();try{localStorage.setItem('ha_cart_sig',JSON.stringify(st));}catch(_){}
  const n=cart.reduce((m,x)=>m+(+x.qty||1),0);
  const el=document.createElement('a');el.href='cart.html';el.id='haCartNudge';
  el.innerHTML='🛒 <span>عندك <b>'+n+'</b> غرض بالسلة ما كملت طلبه</span><em>كمّل ←</em><button type="button" aria-label="إغلاق">✕</button>';
  el.style.cssText='position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:2147482000;display:flex;align-items:center;gap:8px;background:#f97316;color:#fff;padding:11px 12px;border-radius:16px;font:700 14px Tahoma,Arial;text-decoration:none;box-shadow:0 10px 24px #f9731655;direction:rtl;max-width:560px;margin:0 auto';
  el.querySelector('em').style.cssText='font-style:normal;background:#fff;color:#c2410c;border-radius:999px;padding:5px 10px;margin-inline-start:auto;white-space:nowrap';
  const x=el.querySelector('button');x.style.cssText='border:0;background:#ffffff33;color:#fff;width:26px;height:26px;border-radius:50%;cursor:pointer';
  x.onclick=e=>{e.preventDefault();e.stopPropagation();el.remove();};
  document.body.appendChild(el);setTimeout(()=>el.remove(),12000);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(show,2500));else setTimeout(show,2500);
})();

/* 2026-12-31: نرسل كود الدعوة المحفوظ ويا طلب التفعيل حتى الأدمن يشوف منو دعاه */
window.HASendInvite=function(token){try{let c=null;for(const k of ['ha_biz_join','ha_ref_code']){const v=JSON.parse(localStorage.getItem(k)||'null');if(v&&v.code){c=v.code;break}}
 if(!c||!token||localStorage.getItem('ha_invite_sent')===c)return;
 fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_signup_set_invite',{method:'POST',keepalive:true,headers:{apikey:'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({p_code:c})})
  .then(r=>{if(r.ok)localStorage.setItem('ha_invite_sent',c)}).catch(()=>{});}catch(_){}};

/* تفعيل الحساب الجديد بكود من الإدارة (2026-12-31): إذا الحساب ينتظر الكود نوديه لصفحة verify.html */
(function(){
 'use strict';if(window.__haSignupGate)return;window.__haSignupGate=1;
 const file=(location.pathname.split('/').pop()||'index.html').replace(/\.html$/,'');
 if(/^(verify|login|register|forgot-password|privacy-policy|terms)$/.test(file))return;
 const key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
 let busy=false;
 function check(){
  let a=null;try{a=JSON.parse(localStorage.getItem('ha-marketing-auth')||'null');}catch(_){}
  if(!a?.access_token||!a.user?.id||a.user.is_anonymous||busy)return;
  const ok='ha_signup_ok_'+a.user.id;
  if(localStorage.getItem(ok)==='1')return;
  // الحسابات الأقدم من يومين ما تحتاج فحص
  const born=Date.parse(a.user.created_at||'');if(born&&Date.now()-born>2*864e5){localStorage.setItem(ok,'1');return;}
  busy=true;
  fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_signup_status',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:'{}'})
   .then(r=>r.ok?r.json():null).then(st=>{busy=false;
    if(st==='pending'||st==='rejected'){window.HASendInvite&&HASendInvite(a.access_token);location.replace('verify.html');return;}
    if(st==='verified'){localStorage.setItem(ok,'1');return;}
    // 2026-12-31: حساب جديد بدون طلب تفعيل (مثلاً انسوى بس التسجيل ما كمل): نسوّيله طلب هسة
    if(st==='none'){busy=true;fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_signup_request',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:'{}'})
      .then(r=>r.ok?r.json():null).then(x=>{busy=false;if(x&&x.status==='pending'){location.replace('verify.html');return;}if(x&&(x.status==='none'||x.status==='verified'))localStorage.setItem(ok,'1');}).catch(()=>{busy=false;});}
   }).catch(()=>{busy=false;});
 }
 addEventListener('ha:account-ready',check);setTimeout(check,800);
})();

/* الدخول من جهاز جديد يحتاج كود من الإدارة (2026-12-31) */
(function(){'use strict';if(window.__haDeviceGate)return;window.__haDeviceGate=1;
 const file=(location.pathname.split('/').pop()||'index.html').replace(/\.html$/,'');
 if(/^(verify|login|register|forgot-password|privacy-policy|terms)$/.test(file))return;
 const key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
 let busy=false;
 function call(fn,a){return fetch('https://marketing.hakrb.cc/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_device:HADevice.id(),p_label:HADevice.label()})}).then(r=>r.ok?r.json():null)}
 function check(){
  let a=null;try{a=JSON.parse(localStorage.getItem('ha-marketing-auth')||'null');}catch(_){}
  if(!a?.access_token||!a.user?.id||a.user.is_anonymous||busy||!window.HADevice)return;
  const flag='ha_devchk_'+a.user.id,ok='ha_devok_'+a.user.id+'_'+HADevice.id();
  const need=localStorage.getItem(flag)==='1';
  if(!need&&localStorage.getItem(ok)==='1')return;
  busy=true;
  call(need?'ha_device_check':'ha_device_trust',a).then(st=>{busy=false;
    if(st==='trusted'){localStorage.setItem(ok,'1');localStorage.removeItem(flag);return}
    if(st==='pending'||st==='rejected'){localStorage.setItem(flag,'1');location.replace('verify.html?login=1');}
  }).catch(()=>{busy=false;});
 }
 addEventListener('ha:account-ready',check);setTimeout(check,900);
})();

/* 2026-12-31: رمز الأدمن الثاني (PIN): صفحات الإدارة ما تنفتح إلا بعد الرمز (كل 12 ساعة بكل جهاز) */
(function(){'use strict';if(window.__haPinGate)return;window.__haPinGate=1;
 const file=(location.pathname.split('/').pop()||'index.html').replace(/\.html$/,'');
 if(!/^admin/.test(file)||file==='admin-pin')return;
 const key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
 let a=null;try{a=JSON.parse(localStorage.getItem('ha-marketing-auth')||'null');}catch(_){}
 if(!a?.access_token||!a.user?.id||!window.HADevice)return;
 const ck='ha_pin_ok_'+a.user.id;let t=0;try{t=+sessionStorage.getItem(ck)||0}catch(_){}
 if(Date.now()-t<30*60e3)return;
 const st=document.createElement('style');st.id='haPinHide';st.textContent='body{visibility:hidden!important}';(document.head||document.documentElement).appendChild(st);
 const show=()=>{const s=document.getElementById('haPinHide');if(s)s.remove()};
 fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_admin_pin_state',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_device:HADevice.id()})})
  .then(r=>r.ok?r.json():null).then(x=>{const s=x&&x.state;
   if(s==='ok'){try{sessionStorage.setItem(ck,String(Date.now()))}catch(_){}show();return}
   if(s==='setup'||s==='need'||s==='locked'){location.replace('admin-pin.html?next='+encodeURIComponent(location.pathname.split('/').pop()+location.search));return}
   show();// مو أدمن أو الدالة بعد ما موجودة: الصفحة نفسها تفحص الصلاحية
  }).catch(show);
})();

/* 2026-12-31: المصادقة بتطبيق انشالت بطلب صاحب التطبيق؛ الحماية الثانية = كود الإدارة للجهاز الجديد */


/* 2027-01-01: من تزيد نقاط المستخدم يطلعله «+N نقطة ⭐» صغير يختفي وحده (يقارن نقاط الحساب كل 45 ثانية) */
(function(){'use strict';if(window.__haPtsToast)return;window.__haPtsToast=1;
 var f=(location.pathname.split('/').pop()||'index.html');if(/^(login|register|verify|j|admin)/.test(f))return;
 var K='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
 function auth(){try{var s=JSON.parse(localStorage.getItem('ha-marketing-auth')||'null');return s&&s.access_token&&s.user&&!s.user.is_anonymous?s:null}catch(e){return null}}
 function toast(n){var d=document.createElement('a');d.href='points.html';d.setAttribute('data-hm-keep','');d.textContent='🎉 ربحت '+(n>0?'+':'')+n;
  d.style.cssText='position:fixed;top:calc(70px + env(safe-area-inset-top,0px));left:50%;transform:translate(-50%,-20px);opacity:0;z-index:2147483000;background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff;padding:9px 18px;border-radius:99px;font:800 15px inherit;box-shadow:0 8px 24px #0003;text-decoration:none;transition:all .35s;direction:rtl';
  document.body.appendChild(d);requestAnimationFrame(function(){d.style.opacity='1';d.style.transform='translate(-50%,0)'});
  setTimeout(function(){d.style.opacity='0';d.style.transform='translate(-50%,-20px)';setTimeout(function(){d.remove()},400)},2600)}
 function check(){var a=auth();if(!a||document.hidden)return;
  fetch('https://marketing.hakrb.cc/rest/v1/profiles?select=points&id=eq.'+a.user.id,{headers:{apikey:K,Authorization:'Bearer '+a.access_token}}).then(function(r){return r.ok?r.json():null}).then(function(rows){
   var p=rows&&rows[0]&&rows[0].points;if(p==null)return;p=+p;var key='ha_pts_seen_'+a.user.id,old=null;try{old=localStorage.getItem(key)}catch(e){}
   try{localStorage.setItem(key,String(p))}catch(e){}
   if(old!=null&&p>+old&&document.body)toast(p-(+old));
   
  }).catch(function(){})}
 setTimeout(check,2500);setInterval(check,45000);document.addEventListener('visibilitychange',function(){if(!document.hidden)setTimeout(check,800)});
})();
