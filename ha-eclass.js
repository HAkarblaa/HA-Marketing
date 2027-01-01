/* HA Marketing — الصفوف الإلكترونية: أدوات مشتركة (2027-01-01). يعتمد على ha-biz.js (HABiz) */
(function () {
  'use strict';
  var H = window.HABiz, esc = H.esc;
  var css = document.createElement('style'); css.id = 'haEcCss';
  css.textContent = [
    '.ec-hero{background:linear-gradient(135deg,#078a63,#065f46);color:#fff;border-radius:18px;padding:14px;margin-bottom:10px}',
    '.ec-hero b{display:block;font-size:17px}.ec-hero small{display:block;opacity:.92;font-size:12.5px;line-height:1.7}',
    '.ec-card{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:11px 12px;margin-bottom:8px;text-decoration:none;color:#0f172a}',
    '.ec-card .i{font-size:26px;width:42px;height:42px;border-radius:12px;background:#ecfdf5;display:grid;place-items:center;flex:none}',
    '.ec-card .t{flex:1;min-width:0}.ec-card .t b{display:block;font-size:14px}.ec-card .t small{display:block;color:#64748b;font-size:12px;line-height:1.6}',
    '.ec-pill{font-size:11.5px;font-weight:800;border-radius:99px;padding:3px 9px;background:#ecfdf5;color:#065f46;white-space:nowrap}.ec-pill.w{background:#fef3c7;color:#92400e}.ec-pill.r{background:#fee2e2;color:#991b1b}',
    '.ec-chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:8px;scrollbar-width:none}.ec-chips::-webkit-scrollbar{display:none}',
    'html body .ec-chips button{flex:none;border:1px solid #e2e8f0!important;background:#fff!important;color:#334155!important;border-radius:99px!important;padding:7px 12px!important;font:800 12.5px inherit!important;box-shadow:none!important}',
    'html body .ec-chips button.on{background:#078a63!important;color:#fff!important;border-color:#078a63!important}',
    '.ec-tabs{display:flex;gap:5px;overflow-x:auto;margin:0 0 10px;scrollbar-width:none}.ec-tabs::-webkit-scrollbar{display:none}',
    'html body .ec-tabs button{flex:none;border:1px solid #e2e8f0!important;background:#fff!important;color:#334155!important;border-radius:99px!important;padding:8px 12px!important;font:800 13px inherit!important;box-shadow:none!important;position:relative}',
    'html body .ec-tabs button.on{background:#078a63!important;color:#fff!important;border-color:#078a63!important}',
    '.ec-tabs i{font-style:normal;background:#ef4444;color:#fff;border-radius:99px;font-size:10px;padding:0 5px;margin-inline-start:4px}',
    'html body .ec-btn{display:block;width:100%;border:0!important;border-radius:12px!important;padding:11px!important;font:800 14px inherit!important;background:#078a63!important;color:#fff!important;text-align:center;text-decoration:none;box-shadow:none!important;margin-top:8px}',
    'html body .ec-btn.l{background:#e8f5ef!important;color:#065f46!important}html body .ec-btn.o{background:#fff!important;border:1.5px solid #078a63!important;color:#078a63!important}html body .ec-btn.r{background:#fee2e2!important;color:#991b1b!important}',
    '.ec-row2{display:flex;gap:8px}.ec-row2>*{flex:1}',
    '.ec-box{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:12px;margin-bottom:10px}.ec-box h3{margin:0 0 8px;font-size:15px}',
    '.ec-li{display:flex;align-items:center;gap:8px;padding:9px 0;border-top:1px solid #f1f5f9;font-size:13.5px}.ec-li:first-of-type{border-top:0}.ec-li .t{flex:1;min-width:0}.ec-li small{display:block;color:#64748b;font-size:11.5px}',
    'html body .ec-x{border:0!important;background:#f1f5f9!important;color:#475569!important;border-radius:9px!important;padding:5px 9px!important;font:800 12px inherit!important;box-shadow:none!important}',
    'html body .ec-x.g{background:#dcfce7!important;color:#166534!important}html body .ec-x.r{background:#fee2e2!important;color:#991b1b!important}',
    '.ec-f input,.ec-f select,.ec-f textarea{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:12px;padding:10px 12px;font:600 14px inherit;margin-top:6px;background:#fff}',
    '.ec-f textarea{min-height:90px;resize:vertical}.ec-f label{display:block;font-weight:800;font-size:13px;margin-top:10px}',
    '.ec-empty{text-align:center;color:#64748b;padding:18px;font-size:13.5px}',
    '.ec-code{font-size:24px;font-weight:900;letter-spacing:4px;text-align:center;direction:ltr;color:#065f46}',
    '.ec-scan{position:fixed;inset:0;background:#000;z-index:2147483600;display:flex;flex-direction:column}.ec-scan video{flex:1;width:100%;object-fit:cover}',
    '.ec-scan .fr{position:absolute;top:50%;left:50%;width:230px;height:230px;transform:translate(-50%,-50%);border:3px solid #22c55e;border-radius:20px;box-shadow:0 0 0 9999px #0008}',
    '.ec-scan .bt{position:absolute;bottom:calc(24px + env(safe-area-inset-bottom));left:16px;right:16px;text-align:center;color:#fff;font-weight:800}',
    'html body .ec-scan button{margin-top:10px;border:0!important;border-radius:12px!important;padding:12px 20px!important;background:#fff!important;color:#0f172a!important;font:800 14px inherit!important}'
  ].join('');
  document.head.appendChild(css);

  var PRE_E = /^E[A-Z2-9]{6}$/;
  function cleanCode(v) {
    v = String(v || '').trim();
    var m = v.match(/[?&]c=([A-Za-z0-9]+)/); if (m) v = m[1];
    return v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  // انضمام بالكود → يروح للصف
  function join(code) {
    code = cleanCode(code);
    if (!PRE_E.test(code)) { H.toast('الكود لازم يبدي بـ E وبعده 6 حروف/أرقام'); return Promise.resolve(null); }
    return H.rpc('ha_eclass_join', { p_code: code }).then(function (r) {
      if (!r || !r.ok) { H.toast(r && r.why === 'removed' ? 'المدرس شالك من هذا الصف' : r && r.why === 'full' ? 'الصف مليان' : 'الكود غلط أو الصف انحذف'); return null; }
      try { localStorage.removeItem('ha_biz_join'); } catch (_) {}
      H.toast(r.already ? 'انت بالصف من قبل' : '✅ انضميت للصف');
      setTimeout(function () { location.href = 'eclass.html?id=' + r.id; }, 700);
      return r;
    }).catch(function (e) { H.toast(H.err(e)); });
  }
  // مسح الباركود بالكاميرا (BarcodeDetector)؛ إذا ما مدعوم نقول يمسحه بكاميرا التلفون
  function scan() {
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      H.toast('افتح كاميرا التلفون ووجّهها على الباركود، أو اكتب الكود'); return codeSheet();
    }
    var det; try { det = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { return codeSheet(); }
    var w = document.createElement('div'); w.className = 'ec-scan'; w.setAttribute('data-hm-keep', '');
    w.innerHTML = '<video playsinline muted autoplay></video><div class="fr"></div><div class="bt">وجّه الكاميرا على باركود الصف<br><button type="button">إلغاء</button></div>';
    document.body.appendChild(w);
    var v = w.querySelector('video'), stream = null, done = false;
    function stop() { done = true; if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); w.remove(); }
    w.querySelector('button').onclick = stop;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(function (s) {
      stream = s; v.srcObject = s;
      (function loop() {
        if (done) return;
        det.detect(v).then(function (codes) {
          var c = codes && codes[0] && cleanCode(codes[0].rawValue);
          if (c && PRE_E.test(c)) { stop(); join(c); } else setTimeout(loop, 250);
        }).catch(function () { setTimeout(loop, 400); });
      })();
    }).catch(function () { stop(); H.toast('ما انسمح للكاميرا. اكتب الكود'); codeSheet(); });
  }
  function codeSheet(pre) {
    var w = H.sheet('<h3 style="margin:0 0 6px;text-align:center">🔑 عندي كود صف</h3><p class="hb-mut" style="text-align:center;margin:0 0 8px">اكتب الكود اللي دزه المدرس (مثل E4K7Q2M)</p>' +
      '<div class="ec-f"><input id="ecCodeIn" dir="ltr" maxlength="40" autocapitalize="characters" placeholder="E……" style="text-align:center;font-size:20px;letter-spacing:3px"></div>' +
      '<button class="ec-btn" id="ecCodeGo" data-hm-keep>انضم</button><button class="ec-btn l" id="ecCodeScan" data-hm-keep>📷 امسح الباركود</button>');
    var i = w.querySelector('#ecCodeIn'); if (pre) i.value = pre; setTimeout(function () { i.focus(); }, 100);
    w.querySelector('#ecCodeGo').onclick = function () { join(i.value).then(function (r) { if (r) w.remove(); }); };
    w.querySelector('#ecCodeScan').onclick = function () { w.remove(); scan(); };
  }
  function invite(c) {
    H.invite({ name: c.subject + ' — ' + c.title, code: c.code, kind: 'teacher', title: '🔗 دعوة لصف ' + c.subject,
      sub: 'الطالب يمسح الباركود أو يفتح الرابط أو يكتب الكود، ويدخل الصف مباشرة',
      msg: 'هلا 👋 انضم لصف ' + c.subject + ' (' + c.title + ') بتطبيق HA Marketing.\nنزّل التطبيق: {play}\nكود الصف: ' + c.code,
      onRegen: c.onRegen });
  }
  function size(n) { n = +n || 0; return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function ago(t) { var s = (Date.now() - new Date(t)) / 1000; if (s < 60) return 'هسة'; if (s < 3600) return 'قبل ' + Math.floor(s / 60) + ' د'; if (s < 86400) return 'قبل ' + Math.floor(s / 3600) + ' س'; return new Date(t).toLocaleDateString('en-GB'); }
  window.HAEclass = { join: join, scan: scan, codeSheet: codeSheet, invite: invite, cleanCode: cleanCode, size: size, ago: ago, PRE_E: PRE_E };
})();
/* اختيار الصف (مرحلة ← صف ← فرع) — يحفظ ha_my_leaf (2027-01-01) */
(function(){'use strict';var H=window.HABiz,esc=H.esc;
  function Picker(T,boxes,onLeaf,opt){opt=opt||{};var sel={stage:null,grade:null,branch:null};
    function kids(p,k){return T.nodes.filter(function(n){return n.parent===p&&(!k||n.kind===k)})}
    function chips(el,list,cur,on){el.innerHTML=list.map(function(n){return '<button class="'+(n.id===cur?'on':'')+'" data-id="'+n.id+'">'+esc(n.icon)+' '+esc(n.name)+'</button>'}).join('');el.hidden=!list.length;el.onclick=function(e){var b=e.target.closest('[data-id]');if(b)on(+b.dataset.id)}}
    function leaf(){return sel.branch||((sel.grade&&!kids(sel.grade,'branch').length)?sel.grade:null)}
    function paint(){var st=kids(null,'stage');if(opt.grades)st=st.filter(function(s){return kids(s.id).some(function(g){return opt.grades.test(g.name)})});
      chips(boxes[0],st,sel.stage,function(id){sel={stage:id,grade:null,branch:null};paint()});
      var gr=sel.stage?kids(sel.stage,'grade'):[];if(opt.grades)gr=gr.filter(function(g){return opt.grades.test(g.name)});
      chips(boxes[1],gr,sel.grade,function(id){sel.grade=id;sel.branch=null;paint()});
      chips(boxes[2],sel.grade?kids(sel.grade,'branch'):[],sel.branch,function(id){sel.branch=id;paint()});
      var L=leaf();if(L){var prev=null;try{prev=localStorage.getItem('ha_my_leaf');localStorage.setItem('ha_my_leaf',String(L))}catch(_){}if(String(prev)!==String(L)&&!opt.grades)H.rpc('ha_set_my_leaf',{p_leaf:L}).catch(function(){})}onLeaf(L,sel)}
    function set(L){var n=T.nodes.find(function(x){return x.id===+L});if(!n)return false;var path=[];while(n){path.unshift(n);n=T.nodes.find(function(x){return x.id===n.parent})}
      sel={stage:null,grade:null,branch:null};path.forEach(function(p){sel[p.kind]=p.id});return true}
    var saved=null;try{saved=+localStorage.getItem('ha_my_leaf')}catch(_){}
    if(opt.start&&set(opt.start)){}else if(saved&&set(saved)){if(opt.grades){var g=T.nodes.find(function(x){return x.id===sel.grade});if(!g||!opt.grades.test(g.name))sel={stage:null,grade:null,branch:null}}}
    paint();return{paint:paint,leaf:leaf,sel:sel}}
  /* صفي من الحساب إذا هذا التلفون ما بي */
  function syncLeaf(){var have=null;try{have=localStorage.getItem('ha_my_leaf')}catch(_){}if(have)return Promise.resolve(+have);
    return H.rpc('ha_my_leaf').then(function(v){if(v){try{localStorage.setItem('ha_my_leaf',String(v))}catch(_){}}return v||null}).catch(function(){return null})}
  window.HAEclass.Picker=Picker;window.HAEclass.syncLeaf=syncLeaf;
})();
