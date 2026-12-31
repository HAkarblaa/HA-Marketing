/* HA Marketing — رفع الوثائق بطلبات الشغل (2026-12-31)
   السائق: سيلفي + الهوية (وجه وظهر) + إجازة السوق + سنوية السيارة. الفني: سيلفي + الهوية. كل وثيقة: 📷 تصوير مباشر (ha-camera.js) أو 🖼️ من المعرض. صاحب المتجر: الهوية + إجازة المحل.
   الصور تنضغط بالجهاز وتنرفع لمخزن خاص (work-docs) ما يشوفه غير صاحبها والإدارة.
   الاستعمال: <script src="ha-work-docs.js" data-role="driver|provider|seller" defer></script> */
(function () {
  'use strict';
  var me = document.currentScript; var ROLE = (me && me.dataset.role) || 'other';
  var API = 'https://marketing.hakrb.cc';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var SLOTS = {
    driver: [['selfie', '🤳 صورتك الشخصية'], ['id_front', '🪪 الهوية — الوجه'], ['id_back', '🪪 الهوية — الظهر'], ['license', '🚗 إجازة السوق'], ['car_reg', '📄 سنوية السيارة']],
    provider: [['selfie', '🤳 صورتك الشخصية'], ['id_front', '🪪 الهوية — الوجه'], ['id_back', '🪪 الهوية — الظهر']],
    seller: [['id_front', '🪪 الهوية — الوجه'], ['shop_license', '🏪 إجازة المحل (اذا موجودة)']]
  }[ROLE] || [['id_front', '🪪 الهوية']];
  function auth() { try { var s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s && s.access_token ? s : null; } catch (e) { return null; } }
  function css() {
    var s = document.createElement('style');
    s.textContent = '#haDocs{background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:14px;margin:14px 0}#haDocs h3{margin:0 0 4px;font-size:16px}#haDocs p{margin:0 0 10px;color:#64748b;font-size:12.5px;line-height:1.7}' +
      '#haDocs .sl{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid #f1f5f9}#haDocs .sl img{width:52px;height:40px;object-fit:cover;border-radius:8px;background:#f1f5f9;flex:none}#haDocs .sl .ph{width:52px;height:40px;border-radius:8px;background:#f1f5f9;display:flex;align-items:center;justify-content:center;flex:none;font-size:18px}' +
      '#haDocs .sl b{display:block;font-size:13.5px}#haDocs .sl small{display:block;font-size:11.5px;color:#64748b}#haDocs .sl .t{flex:1;min-width:0}' +
      '#haDocs .sl{flex-wrap:wrap}#haDocs .bx{display:flex;gap:6px;flex:1 1 100%;padding-right:62px}#haDocs label.up,html body #haDocs button.cam{flex:1;text-align:center;border:0!important;border-radius:10px!important;padding:8px 10px!important;background:#078a63!important;color:#fff!important;font:800 12.5px inherit!important;cursor:pointer;box-shadow:none!important;min-height:0!important;width:auto!important}html body #haDocs label.up{background:#e8f5ef!important;color:#065f46!important}#haDocs label.up input{display:none}#haDocs .sl img.pv{width:52px;height:40px}#haDocs .busy{opacity:.6;pointer-events:none}#haDocs .ok{color:#047857}#haDocs .bad{color:#b91c1c}';
    document.head.appendChild(s);
  }
  function compress(file) {
    return new Promise(function (res) {
      if (!/^image\//.test(file.type)) return res(file);
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var m = 1600, w = img.width, h = img.height, k = Math.min(1, m / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { res(b || file); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { res(file); }; img.src = url;
    });
  }
  var rows = {};
  function load(a) {
    return fetch(API + '/rest/v1/ha_work_docs?select=id,kind,status,note,path,created_at&order=created_at.desc&user_id=eq.' + a.user.id, { headers: { apikey: KEY, Authorization: 'Bearer ' + a.access_token } })
      .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
  }
  function draw(box, a) {
    load(a).then(function (list) {
      rows = {}; (list || []).forEach(function (d) { if (!rows[d.kind]) rows[d.kind] = d; });
      box.querySelector('.list').innerHTML = SLOTS.map(function (s) {
        var d = rows[s[0]], st = !d ? '<small>ما مرفوعة بعد</small>' : d.status === 'ok' ? '<small class="ok">✅ تمت الموافقة</small>' : d.status === 'rejected' ? '<small class="bad">❌ ' + (d.note || 'ارفعها مرة ثانية') + '</small>' : '<small>⏳ مرفوعة، تنتظر المراجعة</small>';
        var pv = PV[s[0]] ? '<img class="pv" src="' + PV[s[0]] + '" alt="">' : '<div class="ph">' + (d ? '📄' : '➕') + '</div>';
        return '<div class="sl" data-k="' + s[0] + '">' + pv + '<div class="t"><b>' + s[1] + '</b>' + st + '</div>' + (d && d.status === 'ok' ? '' :
          '<div class="bx" data-hm-keep><button type="button" class="cam" data-k="' + s[0] + '">📷 تصوير</button><label class="up">🖼️ ' + (d ? 'تغيير' : 'المعرض') + '<input type="file" accept="image/*" data-k="' + s[0] + '"></label></div>') + '</div>';
      }).join('');
      box.querySelectorAll('input[type=file]').forEach(function (inp) { inp.onchange = function () { var f = inp.files && inp.files[0]; if (f) send(f, inp.dataset.k, box); }; });
      box.querySelectorAll('button.cam').forEach(function (b) { b.onclick = function () {
        var k = b.dataset.k;
        cam().then(function (C) { return C.capture({ facing: k === 'selfie' ? 'user' : 'environment', title: k === 'selfie' ? '🤳 صوّر وجهك بوضوح' : '📷 خلّي الوثيقة داخل الإطار' }); })
          .then(function (f) { if (f) send(f, k, box); });
      }; });
    });
  }
  var PV = {};
  function cam() {
    if (window.HACamera) return Promise.resolve(window.HACamera);
    return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'ha-camera.js?v=20261231-1'; s.onload = function () { ok(window.HACamera); }; s.onerror = no; document.head.appendChild(s); });
  }
  function send(f, kind, box) {
    var a = auth(); if (!a || !f) return;
    if (f.size > 15 * 1024 * 1024) { alert('الصورة كبيرة هواية'); return; }
    var row = box.querySelector('.sl[data-k="' + kind + '"]'); if (row) { row.classList.add('busy'); var sm = row.querySelector('.t small'); if (sm) sm.textContent = 'جاري الرفع…'; }
    try { PV[kind] = URL.createObjectURL(f); } catch (e) {}
    compress(f).then(function (blob) {
      var path = a.user.id + '/' + kind + '-' + Date.now() + '.jpg';
      return fetch(API + '/storage/v1/object/work-docs/' + path, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + a.access_token, 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: blob })
        .then(function (r) { if (!r.ok) throw new Error('upload'); })
        .then(function () { return fetch(API + '/rest/v1/ha_work_docs', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + a.access_token, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ role: ROLE, kind: kind, path: path }) }); })
        .then(function (r) { if (!r.ok) throw new Error('row'); draw(box, a); });
    }).catch(function () { delete PV[kind]; if (row) row.classList.remove('busy'); alert('تعذر رفع الصورة، جرّب مرة ثانية'); draw(box, a); });
  }
  function mount() {
    var a = auth(); if (!a || document.getElementById('haDocs')) return;
    css();
    var box = document.createElement('section'); box.id = 'haDocs'; box.setAttribute('data-hm-keep', '');
    box.innerHTML = '<h3>📎 الوثائق</h3><p>حتى نتأكد منك قبل الموافقة ونحمي الزبائن. الصور ما يشوفها غيرك وغير الإدارة.</p><div class="list">جاري التحميل…</div>';
    var btns = [].slice.call(document.querySelectorAll('main button, form button, .wrap button, button')).filter(function (b) { return b.offsetParent && /إرسال|تسجيل|تقديم|ارسال|حفظ الطلب|طلب الانضمام/.test(b.textContent); });
    var anchor = btns.length ? btns[btns.length - 1] : null;
    if (anchor) anchor.parentElement.insertBefore(box, anchor); else (document.querySelector('main') || document.body).appendChild(box);
    draw(box, a);
  }
  function boot() { setTimeout(mount, 1200); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
