/* أسعار التكسي والتوصيل من السيرفر (ha_transport_fares). إذا ما وصلت تبقى الأسعار المكتوبة بالصفحة. */
(function(){
  var kind=/delivery/.test(location.pathname)?'delivery':'taxi';
  var K='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var CK='ha_fares_'+kind;
  function apply(rows){
    if(!rows||!rows.length)return;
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
  fetch('https://marketing.hakrb.cc/rest/v1/ha_transport_fares?select=code,label,note,base,per_km,per_min,min_fare,active&kind=eq.'+kind,{headers:{apikey:K}})
    .then(function(r){return r.ok?r.json():null}).then(function(d){if(d&&d.length){try{localStorage.setItem(CK,JSON.stringify(d))}catch(e){}apply(d)}}).catch(function(){});
})();
