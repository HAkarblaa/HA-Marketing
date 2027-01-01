// حسابات متجري: طلبات التطبيق الموصلة تنضاف تلقائياً كفواتير بيع بقائمة «بانتظار الاعتماد».
// ما تنزل بالمخزون والصندوق إلا من صاحب المتجر يعتمدها.
(function(){
  'use strict';
  var DEVICE={id:'ha-app-orders',label:'🛒 طلب من التطبيق'};
  var busy=false,lastRun=0;

  function token(){
    try{var a=JSON.parse((window.HA_RAW_STORAGE||localStorage).getItem('ha-marketing-auth')||'null');return a&&a.access_token||'';}catch(_){return '';}
  }
  function cfg(){var c=window.HA_SUPABASE_CONFIG||window.SUPABASE_CONFIG||{};return {url:c.url||'https://marketing.hakrb.cc',key:c.publishableKey||c.anonKey||''};}
  var A=function(){return window.HAStorePro;};
  function ready(){
    try{var a=A();return !!(a&&a.data&&a.allowed());}catch(_){return false;}
  }
  function norm(s){return String(s||'').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toLowerCase();}
  function findProduct(name,opt){
    var list=(A().data.products||[]),a=norm(name),b=norm(name+' '+(opt||''));
    return list.find(function(p){return norm(p.name)===b;})||list.find(function(p){return norm(p.name)===a;})||list.find(function(p){return p.barcode&&norm(p.barcode)===a;})||null;
  }
  function day(at){try{return new Date(at).toLocaleDateString('en-CA',{timeZone:'Asia/Baghdad'});}catch(_){return String(at||'').slice(0,10);}}
  function buildItems(raw){
    var matched=raw.map(function(i){return findProduct(i.name,i.opt);}),direct=matched.some(function(p){return !p;});
    var items=raw.map(function(i,k){
      var qty=Math.max(1,+i.qty||1),price=Math.max(0,+i.price||0),label=i.name+(i.opt?' ('+i.opt+')':''),p=matched[k];
      return direct?{expiryDate:'',productId:'',name:label,unit:'قطعة',qty:qty,price:price,currencyPrice:price,cost:0,directSale:true}
                   :{expiryDate:'',productId:p.id,name:p.name,unit:p.unit||'قطعة',qty:qty,price:price,currencyPrice:price,cost:+p.cost||0};
    });
    return {items:items,direct:direct};
  }
  function buildDoc(o){
    var b=buildItems(o.items||[]),sub=b.items.reduce(function(n,i){return n+i.qty*i.price;},0),date=day(o.at),wallet=o.pay==='wallet',ch=wallet?'bank':'cash';
    return {id:'app-'+o.id,number:'APP-'+o.id,kind:'sale',date:date,party:(o.name||'').trim()||'زبون التطبيق',processorContactId:null,
      memo:'طلب من تطبيق HA Marketing رقم #'+o.id+(wallet?' · مدفوع من رصيد HA (ينزل برصيدك بالتطبيق)':' · دفع عند الاستلام')+(o.phone?' · '+o.phone:''),
      representative:'',currency:'IQD',exchangeRate:1,exchangeRateMissing:false,foreignSubtotal:sub,foreignDiscount:0,foreignTaxAmount:0,foreignDeliveryFee:0,deliveryFee:0,
      deliveryPaymentStatus:'invoice',deliveryMode:'invoice',deliverySeparate:false,deliveryInTotal:true,goodsAmount:sub,foreignGoodsAmount:sub,foreignAmount:sub,foreignPaid:sub,
      subtotal:sub,discount:0,taxRate:0,taxAmount:0,amount:sub,paid:sub,downPayment:sub,paymentMode:'cash',firstDue:date,installmentCount:0,installments:[],
      paymentChannel:ch,paymentChannels:[ch],items:b.items,payments:sub>0?[{date:date,amount:sub,channel:ch,invoicePayment:true}]:[],
      createdAt:Date.now(),batchTracked:!b.direct,directSale:b.direct,appOrderId:String(o.id),appRaw:o.items||[]};
  }
  function pendingApp(){
    try{return A().reviews().filter(function(r){return r.status==='pending'&&r.origin==='app';}).length;}catch(_){return 0;}
  }

  async function pull(force){
    if(busy||!ready()||!navigator.onLine)return;
    if(!force&&Date.now()-lastRun<60000)return;
    var t=token();if(!t)return;
    busy=true;lastRun=Date.now();
    try{
      var c=cfg(),r=await fetch(c.url+'/rest/v1/rpc/ha_store_app_orders',{method:'POST',headers:{'content-type':'application/json',apikey:c.key,authorization:'Bearer '+t},body:JSON.stringify({p_days:60})});
      if(!r.ok)return;
      var list=await r.json();if(!Array.isArray(list)||!ready())return;
      var a=A();a.ensure();
      var seen=new Set((a.data.appOrderIds||[]).map(String));
      a.reviews().forEach(function(x){if(x.doc&&x.doc.appOrderId)seen.add(String(x.doc.appOrderId));});
      (a.data.docs||[]).forEach(function(d){if(d.appOrderId)seen.add(String(d.appOrderId));});
      var fresh=list.filter(function(o){return o&&o.id&&!seen.has(String(o.id))&&(o.items||[]).length;});
      if(!fresh.length){badge();return;}
      a.atomic(function(){
        var d0=a.data,rows=a.reviews().slice();
        fresh.slice().reverse().forEach(function(o){
          var d=buildDoc(o);d.reviewHeld=true;
          rows.push({id:d.id,status:'pending',origin:'app',doc:d,device:DEVICE,originalNumber:'طلب التطبيق #'+o.id,heldAt:Date.now()});
        });
        d0.invoiceReviews=rows;
        d0.appOrderIds=Array.from(new Set((d0.appOrderIds||[]).concat(fresh.map(function(o){return String(o.id);})))).slice(-3000);
      });
      badge(fresh.length);
    }catch(e){console.warn('app orders',e);}
    finally{busy=false;}
  }

  // عند الاعتماد: نعيد مطابقة المواد ويا المخزون (يمكن ضفت المنتج بعد ما وصل الطلب).
  window.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[data-pr-review-approve]');if(!b||!ready())return;
    try{
      var id=b.getAttribute('data-pr-review-approve'),r=A().reviews().find(function(x){return x.id===id&&x.origin==='app'&&x.status==='pending';});
      if(r&&r.doc&&r.doc.directSale&&Array.isArray(r.doc.appRaw)){
        var nb=buildItems(r.doc.appRaw);
        if(!nb.direct){r.doc.items=nb.items;r.doc.directSale=false;r.doc.batchTracked=true;}
      }
    }catch(_){}
    setTimeout(badge,400);
  },true);

  function badge(added){
    var n=pendingApp(),el=document.getElementById('haAppOrders');
    if(!n||!ready()){if(el)el.remove();return;}
    if(!el){
      el=document.createElement('button');el.type='button';el.id='haAppOrders';
      el.setAttribute('data-invoice-review-open','');
      el.style.cssText='position:fixed;inset-inline-start:12px;bottom:118px;z-index:60;border:0;border-radius:999px;padding:10px 16px;background:#b45309;color:#fff;font:700 14px inherit;font-family:inherit;box-shadow:0 6px 18px #0003;cursor:pointer';
      document.body.appendChild(el);
    }
    el.textContent='🛒 طلبات التطبيق: '+n+' تنتظر اعتمادك';
    if(added){el.animate&&el.animate([{transform:'scale(1)'},{transform:'scale(1.08)'},{transform:'scale(1)'}],{duration:600,iterations:2});}
  }

  // نص قائمة المراجعة صار يشمل طلبات التطبيق.
  function patchNotice(){
    var m=document.getElementById('modal');if(!m)return;
    m.querySelectorAll('p.notice').forEach(function(p){
      if(/والجهاز بدون إنترنت\. ما تنزل بالمخزون/.test(p.textContent)&&!p.dataset.haApp){
        p.dataset.haApp='1';
        p.textContent='هذني فواتير بيع تنتظر اعتمادك: طلبات التطبيق الي توصلت للزبون 🛒، والفواتير الي انحفظت والجهاز بدون إنترنت. ما تنزل بالمخزون والصندوق إلا من تعتمدها، وتاخذ رقم فاتورة جديد وقت الاعتماد. إذا اسم المنتج بالتطبيق نفس اسمه بالمخزون، ينخصم من المخزون؛ وإلا تنسجل بيع مباشر.';
      }
    });
  }

  function tick(){if(ready()){pull(false);badge();}}
  document.addEventListener('DOMContentLoaded',function(){
    setTimeout(tick,2500);setInterval(tick,20000);
    window.addEventListener('online',function(){pull(true);});
    document.addEventListener('visibilitychange',function(){if(!document.hidden)pull(false);});
    new MutationObserver(patchNotice).observe(document.body,{childList:true,subtree:true});
  });
  window.HAStoreAppOrders={pull:function(){return pull(true);}};
})();
