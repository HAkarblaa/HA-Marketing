/* أسعار التكسي والتوصيل من السيرفر (ha_transport_fares). إذا ما وصلت تبقى الأسعار المكتوبة بالصفحة. */
(function(){
  var kind=/delivery/.test(location.pathname)?'delivery':'taxi';
  var K='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var CK='ha_fares_'+kind;
  function apply(rows){
    if(!rows||!rows.length)return;
    var ex=rows.filter(function(x){return x.code.charAt(0)==='+'});rows=rows.filter(function(x){return x.code.charAt(0)!=='+'});
    if(ex.length){var IDS={extraDestination:'extraDestinationCheck',extraPickup:'stopCheck',fragile:'luggageCheck',package:'passengersCheck'};
      var doEx=function(){var P=window.HA_Pricing;ex.forEach(function(x){var k=x.code.slice(1);if(P&&P.EXTRA_FEES&&P.EXTRA_FEES[kind])P.EXTRA_FEES[kind][k]=x.active?(+x.base||0):0;
        var cb=document.getElementById(IDS[k]);if(!cb)return;var lab=cb.closest('label');if(!lab)return;
        if(!x.active){lab.style.display='none';if(cb.checked){cb.checked=false;cb.dispatchEvent(new Event('change'))}return}lab.style.display='';
        var sp=lab.querySelector('span');if(sp){sp.textContent=(x.icon?x.icon+' ':'')+x.label+((+x.base)>0?' (+'+Number(x.base).toLocaleString('en-US')+' د.ع)':'')}});
        try{if(typeof window.refreshFinalPrices==='function')window.refreshFinalPrices()}catch(e){}};
      if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',doEx);else doEx();}
    var apply1=function(){
      var els=document.querySelectorAll('.type[data-name]');if(!els.length)return false;
      els.forEach(function(el){var r=rows.find(function(x){return x.code===el.dataset.name});if(!r)return;
        el.dataset.base=r.base;el.dataset.km=r.per_km;el.dataset.min=r.per_min;el.dataset.minfare=r.min_fare||0;
        var b=el.querySelector('.info b'),s=el.querySelector('.info small');if(b&&r.label)b.textContent=r.label;if(s&&r.note!=null)s.textContent=r.note||'';
        if(!r.active){el.style.display='none';if(el.classList.contains('selected')){el.classList.remove('selected');var f=[].find.call(document.querySelectorAll('.type[data-name]'),function(x){return x.style.display!=='none'});if(f)f.classList.add('selected')}}
        else el.style.display='';});
      return true};
    if(!apply1())document.addEventListener('DOMContentLoaded',apply1);
  }
  try{apply(JSON.parse(localStorage.getItem(CK)||'null'))}catch(e){}
  fetch('https://marketing.hakrb.cc/rest/v1/ha_transport_fares?select=code,icon,label,note,base,per_km,per_min,min_fare,active&kind=eq.'+kind,{headers:{apikey:K}})
    .then(function(r){return r.ok?r.json():null}).then(function(d){if(d&&d.length){try{localStorage.setItem(CK,JSON.stringify(d))}catch(e){}apply(d)}}).catch(function(){});
})();
