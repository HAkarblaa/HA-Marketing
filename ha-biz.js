/* HA Marketing — أدوات مشتركة لـ «زبائني / موظفيني / حساباتي» (2026-12-31) */
(function () {
  'use strict';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var db = window.supabase.createClient('https://marketing.hakrb.cc', KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ha-marketing-auth' } });
  var SITE = 'https://hakrb.cc/HA-Marketing/';
  var PLAY = 'https://play.google.com/store/apps/details?id=com.hamarketing.ap';
  var ICON = { shop: '🏪', taxi: '🚕', delivery: '🛵', line: '🚐', service: '🛠️', sports: '🏟️', teacher: '👨‍🏫', games: '🎮' };
  var LABEL = { shop: 'متجر', taxi: 'تكسي', delivery: 'توصيل', line: 'خط نقل', service: 'خدمات وصيانة', sports: 'رياضة', teacher: 'تدريس', games: 'ألعاب' };
  var WORD = { teacher: { many: 'طلاب', one: 'طالب', my: 'طلابي', his: 'طلابه' }, sports: { many: 'مشتركين', one: 'مشترك', my: 'مشتركيني', his: 'مشتركينه' } };
  function W(kind) { return WORD[kind] || { many: 'زبائن', one: 'زبون', my: 'زبائني', his: 'زبائنه' }; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { return Math.round(+v || 0).toLocaleString('en-US'); }
  function ph(p) { p = String(p || ''); return p.indexOf('964') === 0 ? '0' + p.slice(3) : p.indexOf('98') === 0 ? '0' + p.slice(2) : p; }
  function err(e) { return String((e && e.message) || e || 'صار خطأ').replace(/^.*?ERROR:\s*/, ''); }
  function rpc(n, a) { return db.rpc(n, a || {}).then(function (r) { if (r.error) throw r.error; return r.data; }); }
  function toast(t) { var d = document.createElement('div'); d.className = 'hb-toast'; d.textContent = t; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2800); }
  function sheet(html) {
    var w = document.createElement('div'); w.className = 'hb-sheet'; w.setAttribute('data-hm-keep', '');
    w.innerHTML = '<div class="hb-dim"></div><div class="hb-box">' + html + '</div>';
    document.body.appendChild(w); w.querySelector('.hb-dim').onclick = function () { w.remove(); };
    return w;
  }
  function me() { return db.auth.getSession().then(function (r) { var s = r.data.session; if (!s) { location.replace('login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.search)); return null; } return s.user; }); }
  // ورقة الدعوة: رابط + كود + QR + واتساب
  function invite(opt) {
    var link = SITE + 'j.html?c=' + encodeURIComponent(opt.code);
    var play = PLAY + '&referrer=' + encodeURIComponent('biz=' + opt.code);
    var msg = opt.staff
      ? 'هلا 👋 انضم كموظف عندي (' + opt.name + ') بتطبيق HA Marketing.\nنزّل التطبيق: ' + play + '\nوبعدين افتح هذا الرابط: ' + link + '\nأو اكتب الكود: ' + opt.code
      : opt.kind === 'teacher' ? 'هلا 👋 هذا ' + opt.name + ' صار بتطبيق HA Marketing. نزّل التطبيق وسجّل حتى توصلك أخبار الدروس وتتابع حسابك ويايه:\n' + play + '\nوبعد التسجيل افتح: ' + link + '\nأو اكتب الكود: ' + opt.code
      : 'هلا 👋 هذا ' + opt.name + ' صار بتطبيق HA Marketing. نزّل التطبيق وسجّل حتى تطلب مني وتتابع حسابك:\n' + play + '\nوبعد التسجيل افتح: ' + link + '\nأو اكتب الكود: ' + opt.code;
    if (opt.msg) msg = opt.msg.replace('{play}', play).replace('{link}', link);
    var qr = '';
    try { var q = window.qrcode(0, 'M'); q.addData(link); q.make(); qr = q.createDataURL(6, 8); } catch (e) {}
    var w = sheet('<h3 style="margin:0 0 4px;text-align:center">' + (opt.title ? esc(opt.title) : opt.staff ? '👷 دعوة موظف' : '📲 ادعُ ' + W(opt.kind).many + 'ك') + '</h3>' +
      '<p class="hb-mut" style="text-align:center;margin:0 0 6px">' + (opt.sub ? esc(opt.sub) : opt.staff ? 'الموظف يسجّل بهذا الكود، وإنت توافق عليه وتختار صلاحياته' : 'أي واحد يسجّل من هذا الرابط يصير من ' + W(opt.kind).many + 'ك') + '</p>' +
      (qr ? '<img class="hb-qr" src="' + qr + '" alt="QR">' : '') +
      '<div class="hb-code">' + esc(opt.code) + '</div>' +
      '<a class="hb-btn hb-wa" target="_blank" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">مشاركة بالواتساب</a>' +
      '<button class="hb-btn hb-l" data-a="copy">📋 نسخ الرسالة</button>' +
      (navigator.share ? '<button class="hb-btn hb-l" data-a="share">↗️ مشاركة بتطبيق ثاني</button>' : '') +
      (qr && !opt.staff && !opt.noPrint ? '<button class="hb-btn hb-l" data-a="print">🖨️ طباعة ملصق QR</button>' : '') +
      (opt.onRegen ? '<button class="hb-btn hb-g" data-a="regen">🔄 كود جديد (القديم يبطل)</button>' : ''));
    w.addEventListener('click', function (e) {
      var a = e.target.closest('[data-a]'); if (!a) return; a = a.dataset.a;
      if (a === 'copy') { (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(function () { toast('✅ انْنسخت'); }).catch(function () { prompt('انسخ الرسالة', msg); }); }
      if (a === 'share') navigator.share({ title: opt.name, text: msg }).catch(function () {});
      if (a === 'print') {
        var p = window.open('', '_blank'); if (!p) return;
        p.document.write('<html dir="rtl"><body style="font-family:Tahoma;text-align:center;padding:30px"><h1>' + esc(opt.name) + '</h1><p style="font-size:20px">امسح الكود وانضم ل' + (opt.kind === 'teacher' ? 'طلابنا' : 'زبائننا') + ' بتطبيق HA Marketing</p><img src="' + qr + '" style="width:320px"><h2 style="letter-spacing:4px">' + esc(opt.code) + '</h2><p>حمّل التطبيق من Google Play: HA Marketing</p><script>setTimeout(function(){print()},400)<\/script></body></html>');
        p.document.close();
      }
      if (a === 'regen' && confirm('تسوي كود جديد؟ الكود القديم والرابط القديم يبطلون')) opt.onRegen().then(function () { w.remove(); });
    });
  }
  var st = document.createElement('style');
  st.textContent =
    '.hb-sheet{position:fixed;inset:0;z-index:10080;display:flex;align-items:flex-end;justify-content:center}.hb-dim{position:absolute;inset:0;background:#0007}' +
    '.hb-box{position:relative;background:#fff;width:min(520px,100%);max-height:92vh;overflow:auto;border-radius:22px 22px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom))}' +
    '.hb-qr{display:block;width:180px;height:180px;margin:6px auto;image-rendering:pixelated}.hb-code{font-size:24px;font-weight:800;letter-spacing:4px;text-align:center;background:#f1f5f9;border-radius:12px;padding:6px;margin:6px 0;direction:ltr}' +
    'html body .hb-btn{display:block;width:100%;text-align:center;text-decoration:none;border:0!important;border-radius:12px!important;padding:11px!important;font:800 14px inherit!important;margin-top:8px;background:#078a63!important;color:#fff!important;cursor:pointer;box-shadow:none!important}' +
    'html body .hb-btn.hb-l{background:#e8f5ef!important;color:#065f46!important}html body .hb-btn.hb-wa{background:#25d366!important}html body .hb-btn.hb-g{background:#f1f5f9!important;color:#334155!important}html body .hb-btn.hb-r{background:#fee2e2!important;color:#991b1b!important}' +
    '.hb-mut{color:#64748b;font-size:12.5px;line-height:1.7}.hb-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:10090;background:#0f172a;color:#fff;padding:10px 16px;border-radius:999px;font:700 13px inherit;max-width:90vw}' +
    '.hb-in{width:100%;box-sizing:border-box;height:46px;border:1px solid #cbd5e1;border-radius:12px;padding:0 12px;font:600 15px inherit;margin-top:8px}';
  document.head.appendChild(st);
  window.HABiz = { db: db, rpc: rpc, esc: esc, money: money, ph: ph, err: err, toast: toast, sheet: sheet, me: me, invite: invite, ICON: ICON, LABEL: LABEL, W: W, SITE: SITE, PLAY: PLAY };
})();
