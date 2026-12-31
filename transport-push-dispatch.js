// Retry the notification for the saved ride, never create a second ride.
(function(){
 if(window.HA_TransportPush)return;
 const URL='https://marketing.hakrb.cc',KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w',QUEUE='ha_transport_push_pending_v2';
 let db=null,flushing=false,last=null;const active=new Map();
 const client=()=>db||(db=window.supabase.createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'ha-marketing-auth'}}));
 function bounded(p,ms=20000){let t;return Promise.race([p,new Promise((_,bad)=>t=setTimeout(()=>bad(new Error('timeout')),ms))]).finally(()=>clearTimeout(t));}
 function isInServiceArea(p){return !!p&&p.lat!=null&&p.lng!=null&&String(p.lat).trim()!==''&&String(p.lng).trim()!==''&&Number.isFinite(Number(p.lat))&&Number.isFinite(Number(p.lng))&&Number(p.lat)>=-90&&Number(p.lat)<=90&&Number(p.lng)>=-180&&Number(p.lng)<=180;}
 function validateRouteArea(a,b){return !isInServiceArea(a)?{ok:false,reason:'invalid_pickup'}:!isInServiceArea(b)?{ok:false,reason:'invalid_destination'}:{ok:true};}
 function showAreaMessage(r){if(r?.reason==='invalid_pickup')alert('حدد نقطة الانطلاق على الخريطة.');if(r?.reason==='invalid_destination')alert('حدد نقطة الوصول على الخريطة.');}
 function normalizeDispatch(r){if(r?.dispatchType)return String(r.dispatchType);const s=String(r?.serviceType||'').toLowerCase(),v=String(r?.vehicleType||'').toLowerCase();if(['taxi','tuktuk','stoota','cargo'].includes(s))return s;if(s==='delivery')return /تكتك|tuktuk/.test(v)?'delivery_tuktuk':/سيارة|car/.test(v)?'delivery_car':'delivery_courier';return '';}
 function read(){try{return JSON.parse(localStorage.getItem(QUEUE)||'[]').filter(x=>Date.now()-x.created<10*60000).slice(-10)}catch(e){return [];}}
 function write(q){try{localStorage.setItem(QUEUE,JSON.stringify(q));}catch(e){}}
 function remove(id,uid){write(read().filter(x=>x.rideId!==id||x.uid!==uid));}
 // 2026-12-31: رسالة صغيرة فوق تختفي لوحدها؛ إعادة التبليغ صارت أوتوماتيك بدل زر مزعج
 let autoT=null;
 function status(msg,retry){
  if(!document.body)return;
  let box=document.getElementById('haTransportDispatchStatus');
  if(!box){box=document.createElement('div');box.id='haTransportDispatchStatus';box.setAttribute('role','status');box.setAttribute('data-hm-keep','');box.style.cssText='position:fixed;top:calc(64px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);z-index:9995;max-width:92vw;padding:7px 14px;border-radius:999px;background:rgba(15,23,42,.88);color:#fff;font:700 12.5px inherit;box-shadow:0 4px 14px #0003;pointer-events:none;text-align:center;transition:opacity .3s';document.body.appendChild(box);}
  clearTimeout(status.timer);box.hidden=false;box.style.display='block';box.style.opacity='1';box.textContent=msg;
  status.timer=setTimeout(()=>{box.style.opacity='0';setTimeout(()=>{box.hidden=true;box.style.display='none'},350)},retry?4500:3500);
  if(retry){clearTimeout(autoT);autoT=setTimeout(()=>{flush().catch(()=>{})},45000);}
 }
 async function send(item){
  const {data,error}=await bounded(client().rpc('transport_notify_nearby_drivers_v2',{p_ride_id:item.rideId,p_dispatch_type:normalizeDispatch(item.ride),p_pickup_lat:Number(item.ride.pickup.lat),p_pickup_lng:Number(item.ride.pickup.lng),p_destination_lat:Number(item.ride.destination.lat),p_destination_lng:Number(item.ride.destination.lng),p_vehicle_type:String(item.ride.vehicleType||'')}));
  if(error)throw error;
  if(data?.ok===false){remove(item.rideId,item.uid);return data;}
  if(Number(data?.notified)>0){remove(item.rideId,item.uid);status('✅ وصل طلبك للسواق القريبين',false);return data;}
  status('🔎 ندوّر لك على سائق قريب…',true);
  return data||{ok:false,reason:'empty_response'};
 }
 async function dispatch(rideId,ride){
  const valid=validateRouteArea(ride?.pickup,ride?.destination);if(!valid.ok)return valid;
  if(!rideId||!normalizeDispatch(ride))return {ok:false,reason:'missing_data'};
  const id=String(rideId);if(active.has(id))return active.get(id);
  const task=(async()=>{
   let item;
   try{
    const {data:{session}}=await bounded(client().auth.getSession());if(!session?.user||session.user.is_anonymous)return {ok:false,reason:'no_session'};
    const old=read().find(x=>x.rideId===id&&x.uid===session.user.id);
    item=old||{rideId:id,uid:session.user.id,created:Date.now(),ride:{pickup:ride.pickup,destination:ride.destination,dispatchType:normalizeDispatch(ride),vehicleType:ride.vehicleType||''}};
    write([...read().filter(x=>x.rideId!==id||x.uid!==item.uid),item]);last=item;
    return await send(item);
   }catch(e){status('طلبك محفوظ، راح نعيد تبليغ السواق تلقائياً',true);console.warn('transport notification pending',e);return {ok:false,reason:'notification_pending'};}
  })().finally(()=>active.delete(id));active.set(id,task);return task;
 }
 async function flush(){
  if(flushing||navigator.onLine===false)return;flushing=true;
  try{
   const {data:{session}}=await bounded(client().auth.getSession());if(!session?.user||session.user.is_anonymous)return;
   for(const item of read().filter(x=>x.uid===session.user.id)){
    if(active.has(item.rideId))continue;
    // Check the real Firebase status before retrying a request after navigation/reload.
    if(!window.firebase?.database)continue;
    try{
     const snap=await bounded(window.firebase.database().ref('rides/'+item.rideId).once('value'),8000);
     if(snap.val()?.status!=='searching'){remove(item.rideId,item.uid);continue;}
     await dispatch(item.rideId,item.ride);
    }catch(e){status('طلبك محفوظ، راح نعيد تبليغ السواق تلقائياً',true);}
   }
  }finally{flushing=false;}
 }
 window.HA_TransportPush={dispatch,flush,normalizeDispatch,isInServiceArea,validateRouteArea,showAreaMessage,serviceArea:{name:'Iraq',nationwide:true,notificationRadiusKm:1}};
 setInterval(flush,15000);window.addEventListener('online',flush);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')flush();});
})();
