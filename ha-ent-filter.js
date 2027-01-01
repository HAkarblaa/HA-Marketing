/* الترفيه: تصنيف الألعاب (طريقة اللعب + النوع) وشارات وكم واحد يلعب هسة (2027-01-01) */
(function(){'use strict';
  var G={'ludo.html':{m:['on'],t:'board',v:1,k:'ludo'},'domino.html':{m:['on'],t:'board',v:1,k:'domino'},'chess.html':{m:['on','tw'],t:'board',k:'chess'},
    'dama.html':{m:['on','tw'],t:'board',k:'dama'},'tic-tac-toe.html':{m:['on','tw'],t:'board',k:'xo'},'snake.html':{m:['off'],t:'action'},'level-devil.html':{m:['off'],t:'action'},
    'bird-game.html':{m:['off'],t:'action'},'penalties.html':{m:['off'],t:'sport'},'piano.html':{m:['off'],t:'music'},'war-game.html':{m:['off'],t:'action'},'tower-builder.html':{m:['off'],t:'brain'}};
  var MODES=[['all','الكل'],['on','🌐 أونلاين'],['tw','👥 ويا صديق'],['off','📴 بدون نت']];
  var TYPES=[['all','كل الأنواع'],['board','🎲 لوحية'],['action','⚡ أكشن'],['brain','🧠 ذكاء'],['sport','⚽ رياضة'],['music','🎵 موسيقى']];
  var BD={on:'<span class="b-on">🌐 أونلاين</span>',tw:'<span class="b-tw">👥 ويا صديق</span>',off:'<span class="b-of">📴 بدون نت</span>'};
  var mode='all',type='all';
  function run(){
    var grid=document.getElementById('haEntertainmentDirect')||document.getElementById('entCats');if(!grid||document.getElementById('haEntFilter'))return !!document.getElementById('haEntFilter');if(!document.getElementById('entCats')&&(window.__entWait=(window.__entWait||0)+1)<12)return false;
    var st=document.createElement('style');st.textContent='#haEntFilter{margin:8px 0 10px}#haEntFilter .r{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;scrollbar-width:none}#haEntFilter .r::-webkit-scrollbar{display:none}'
      +'html body #haEntFilter button{flex:none;border:1px solid #ddd6fe!important;background:#fff!important;color:#4c1d95!important;border-radius:99px!important;padding:7px 12px!important;font:800 12.5px inherit!important;box-shadow:none!important}'
      +'html body #haEntFilter button.on{background:#6d28d9!important;color:#fff!important;border-color:#6d28d9!important}'
      +'.ha-ent-badges{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 6px}.ha-ent-badges span{font-size:10.5px;font-weight:800;border-radius:99px;padding:2px 7px;background:#f1f5f9;color:#334155}'
      +'.ha-ent-badges .b-on{background:#dcfce7;color:#166534}.ha-ent-badges .b-tw{background:#e0e7ff;color:#3730a3}.ha-ent-badges .b-of{background:#fef3c7;color:#92400e}.ha-ent-badges .b-vo{background:#fce7f3;color:#9d174d}.ha-ent-badges .b-live{background:#16a34a;color:#fff}'
      +'.ha-ent-direct-card.ha-f-hide,.ent-grp.ha-f-hide{display:none!important}#entCats .ent-chips{display:none!important}';
    document.head.appendChild(st);
    var f=document.createElement('div');f.id='haEntFilter';f.setAttribute('data-hm-keep','');
    f.innerHTML='<div class="r" data-g="m">'+MODES.map(function(x){return '<button data-v="'+x[0]+'" class="'+(x[0]===mode?'on':'')+'">'+x[1]+'</button>'}).join('')+'</div>'
      +'<div class="r" data-g="t">'+TYPES.map(function(x){return '<button data-v="'+x[0]+'" class="'+(x[0]===type?'on':'')+'">'+x[1]+'</button>'}).join('')+'</div>';
    var q=document.querySelector('#entCats .ent-q');if(q)q.insertAdjacentElement('afterend',f);else grid.parentNode.insertBefore(f,grid);
    document.querySelectorAll('.ha-ent-direct-card').forEach(function(a){var g=G[(a.getAttribute('href')||'').split('?')[0]];if(!g)return;a.dataset.m=g.m.join(' ');a.dataset.t=g.t;
      var b=document.createElement('div');b.className='ha-ent-badges';b.innerHTML=g.m.map(function(m){return BD[m]}).join('')+(g.v?'<span class="b-vo">🎙️ صوت</span>':'');
      var body=a.querySelector('.ha-ent-direct-body h2');if(body)body.insertAdjacentElement('afterend',b);if(g.k)b.dataset.k=g.k});
    f.addEventListener('click',function(e){var btn=e.target.closest('button[data-v]');if(!btn)return;var grp=btn.parentNode.dataset.g;
      if(grp==='m')mode=btn.dataset.v;else type=btn.dataset.v;btn.parentNode.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===btn)});apply()});
    live();return true}
  function apply(){document.querySelectorAll('.ha-ent-direct-card').forEach(function(a){
    var ok=(mode==='all'||(' '+(a.dataset.m||'')+' ').indexOf(' '+mode+' ')>=0)&&(type==='all'||a.dataset.t===type);a.classList.toggle('ha-f-hide',!ok)});
    document.querySelectorAll('.ent-grp').forEach(function(g){var all=g.querySelectorAll('.ha-ent-direct-card'),vis=g.querySelectorAll('.ha-ent-direct-card:not(.ha-f-hide)');g.classList.toggle('ha-f-hide',all.length>0&&!vis.length);var sm=g.querySelector('h3 small');if(sm)sm.textContent=vis.length+' ألعاب'})}
  function live(){var K='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
    fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_games_online',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+K,'Content-Type':'application/json'},body:'{}'}).then(function(r){return r.ok?r.json():null}).then(function(d){if(!d)return;
      document.querySelectorAll('.ha-ent-badges[data-k]').forEach(function(b){var n=d[b.dataset.k]||(b.dataset.k==='xo'?d.tictactoe:0);if(n>0&&!b.querySelector('.b-live'))b.insertAdjacentHTML('afterbegin','<span class="b-live">🟢 '+n+' يلعبون هسة</span>')})}).catch(function(){})}
  if(!run()){var t=0,iv=setInterval(function(){if(run()||++t>40)clearInterval(iv)},250)}
})();
