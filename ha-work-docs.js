/* HA Marketing — رفع الوثائق بطلبات الشغل (2026-12-31)
   السائق: الهوية (وجه وظهر) + إجازة السوق + سنوية السيارة. الفني: الهوية. صاحب المتجر: الهوية + إجازة المحل.
   الصور تنضغط بالجهاز وتنرفع لمخزن خاص (work-docs) ما يشوفه غير صاحبها والإدارة.
   الاستعمال: <script src="ha-work-docs.js" data-role="driver|provider|seller" defer></script> */
(function () {
  'use strict';
  var me = document.currentScript; var ROLE = (me && me.dataset.role) || 'other';
  var API = 'https://marketing.hakrb.cc';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var SLOTS = {
    driver: [['id_front', '🪪 الهوية — الوجه'], ['id_back', '🪪 الهوية — الظهر'], ['license', '🚗 إجازة السوق'], ['car_reg', '📄 سنوية السيارة']],
    provider: [['id_front', '🪪 الهوية — الوجه'], ['id_back', '🪪 الهوية — الظهر']],
    seller: [['id_front', '🪪 الهوية — الوجه'], ['shop_license', '🏪 إجازة المحل (اذا موجودة)']]
  }[ROLE] || [['id_front', '🪪 الهوية']];
  function auth() { try { var s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s && s.access_token ? s : null; } catch (e) { return null; } }
  function css() {
    var s = document.createElement('style');
    s.textContent = '#haDocs{background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:14px;margin:14px 0}#haDocs h3{margin:0 0 4px;font-size:16px}#haDocs p{margin:0 0 10px;color:#64748b;font-size:12.5px;line-height:1.7}' +
      '#haDocs .sl{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid #f1f5f9}#haDocs .sl img{width:52px;height:40px;object-fit:cover;border-radius:8px;background:#f1f5f9;flex:none}#haDocs .sl .ph{width:52px;height:40px;border-radius:8px;background:#f1f5f9;display:flex;align-items:center;justify-content:center;flex:none;font-size:18px}' +
      '#haDocs .sl b{display:block;font-size:13.5px}#haDocs .sl small{display:block;font-size:11.5px;color:#64748b}#haDocs .sl .t{flex:1;min-width:0}' +
      '#haDocs label.up{flex:none;border-radius:10px;padding:7px 12px;background:#078a63;color:#fff;font:800 12.5px inherit;cursor:pointer}#haDocs label.up input{display:none}#haDocs .ok{color:#047857}#haDocs .bad{color:#b91c1c}';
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
        return '<div class="sl"><div class="ph">' + (d ? '📄' : '➕') + '</div><div class="t"><b>' + s[1] + '</b>' + st + '</div>' + (d && d.status === 'ok' ? '' : '<label class="up" data-hm-keep>' + (d ? 'تغيير' : 'رفع') + '<input type="file" accept="image/*" data-k="' + s[0] + '"></label>') + '</div>';
      }).join('');
      box.querySelectorAll('input[type=file]').forEach(function (inp) { inp.onchange = function () { upload(inp, box); }; });
    });
  }
  function upload(inp, box) {
    var a = auth(), f = inp.files && inp.files[0]; if (!a || !f) return;
    if (f.size > 15 * 1024 * 1024) { alert('الصورة كبيرة هواية'); return; }
    var lab = inp.parentElement; lab.firstChild.textContent = 'جاري الرفع…';
    compress(f).then(function (blob) {
      var path = a.user.id + '/' + inp.dataset.k + '-' + Date.now() + '.jpg';
      return fetch(API + '/storage/v1/object/work-docs/' + path, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + a.access_token, 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: blob })
        .then(function (r) { if (!r.ok) throw new Error('upload'); })
        .then(function () { return fetch(API + '/rest/v1/ha_work_docs', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + a.access_token, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ role: ROLE, kind: inp.dataset.k, path: path }) }); })
        .then(function (r) { if (!r.ok) throw new Error('row'); draw(box, a); });
    }).catch(function () { lab.firstChild.textContent = 'رفع'; alert('تعذر رفع الصورة، جرّب مرة ثانية'); });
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
