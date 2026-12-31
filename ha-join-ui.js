/* HA Marketing — طبقة موحّدة لصفحات تسجيل الشغل (2026-12-31)
   السائق، مقدم الخدمة، صاحب المتجر، الرياضة، مدير الألعاب.
   - الأرقام تطلع 07… بدل 9647…
   - شريط خطوات فوك (بياناتك ← شغلك ← الوثائق ← إرسال)
   - بطاقة حالة الطلب فوك (تنتظر / مقبول / مرفوض + السبب + الوثائق المرفوضة)
   - مربع "أوافق على الشروط" قبل الإرسال
   - زر 📷 تصوير جنب أي حقل صور (ha-camera.js)
   - اقتراحات المحافظات بحقل المحافظة النصي */
(function () {
  'use strict';
  if (window.__haJoinUi) return; window.__haJoinUi = 1;
  var API = 'https://marketing.hakrb.cc';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var file = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
  var CFG = {
    'transport-registration': { steps: [['#stPersonal', 'بياناتك'], ['#stVehicle', 'المركبة'], ['#haDocs', 'الوثائق'], ['#drvSubmit', 'إرسال']], submit: '#drvSubmit', match: function () { return false; }, transport: true },
    'service-provider-registration': { steps: [['#regName', 'بياناتك'], ['#regServiceType', 'شغلك'], ['#haDocs', 'الوثائق'], ['#regSubmit', 'إرسال']], submit: '#regSubmit', match: function (r) { return r === 'service_provider'; } },
    'seller-registration': { steps: [['#sellerName', 'بياناتك'], ['#storeSection', 'المتجر'], ['#haDocs', 'الوثائق'], ['#submitSeller', 'إرسال']], submit: '#submitSeller', match: function (r) { return /sell|shop|store|merchant/.test(r); } },
    'sports-registration': { steps: [['#regName', 'بياناتك'], ['#regDetails', 'نشاطك'], ['#regSubmit', 'إرسال']], submit: '#regSubmit', match: function (r) { return /sport/.test(r); } },
    'games-manager-registration': { steps: [['#regName', 'بياناتك'], ['#regDetails', 'خبرتك'], ['#regSubmit', 'إرسال']], submit: '#regSubmit', match: function (r) { return /game/.test(r); } }
  }[file];
  if (!CFG) return;
  var GOVS = ['بغداد', 'البصرة', 'نينوى', 'أربيل', 'النجف', 'كربلاء', 'بابل', 'ذي قار', 'ديالى', 'الأنبار', 'كركوك', 'صلاح الدين', 'واسط', 'ميسان', 'المثنى', 'القادسية', 'دهوك', 'السليمانية', 'حلبجة', 'إيران', 'خارج العراق'];
  function auth() { try { var s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s && s.access_token ? s : null; } catch (e) { return null; } }
  function get(path, a) { return fetch(API + '/rest/v1/' + path, { headers: { apikey: KEY, Authorization: 'Bearer ' + a.access_token } }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function css() {
    var s = document.createElement('style');
    s.textContent =
      '#haJoinSteps{position:sticky;top:0;z-index:30;display:flex;gap:4px;background:#fffffff2;backdrop-filter:blur(6px);padding:8px 6px;margin:0 0 10px;border-radius:14px;border:1px solid #e2e8f0;box-shadow:0 4px 14px #0f172a0d}' +
      '#haJoinSteps button{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:2px;border:0!important;background:none!important;color:#94a3b8!important;font:800 11.5px inherit!important;padding:2px!important;box-shadow:none!important}' +
      '#haJoinSteps button i{font-style:normal;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:#f1f5f9;color:#64748b;font-size:12px}' +
      '#haJoinSteps button.on{color:#065f46!important}#haJoinSteps button.on i{background:#078a63;color:#fff}#haJoinSteps button.dn i{background:#d1fae5;color:#047857}' +
      '#haJoinStatus{border-radius:16px;padding:12px 14px;margin:0 0 10px;border:1px solid #e2e8f0;background:#fff;font-size:13.5px;line-height:1.8}' +
      '#haJoinStatus b{font-size:15px}#haJoinStatus.p{background:#fffbeb;border-color:#fde68a}#haJoinStatus.a{background:#ecfdf5;border-color:#a7f3d0}#haJoinStatus.r{background:#fef2f2;border-color:#fecaca}' +
      '#haJoinStatus a{display:inline-block;margin-top:6px;background:#078a63;color:#fff;text-decoration:none;border-radius:10px;padding:7px 14px;font-weight:800}' +
      '#haJoinTerms{display:flex;gap:8px;align-items:flex-start;margin:10px 0;padding:10px 12px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;line-height:1.7;cursor:pointer}' +
      '#haJoinTerms input{width:20px;height:20px;flex:none;margin-top:2px;accent-color:#078a63}#haJoinTerms a{color:#078a63;font-weight:800}#haJoinTerms.need{border-color:#ef4444;background:#fef2f2}';
    document.head.appendChild(s);
  }
  // 1) الأرقام: 9647XXXXXXXXX → 07XXXXXXXXX ، 989XXXXXXXXX → 09XXXXXXXXX
  function fixPhones() {
    document.querySelectorAll('input').forEach(function (i) {
      var v = String(i.value || '').replace(/\s/g, '');
      if (/^\+?9647\d{9}$/.test(v)) i.value = '0' + v.replace(/^\+?964/, '');
      else if (/^\+?989\d{9}$/.test(v)) i.value = '0' + v.replace(/^\+?98/, '');
      if (i.value === 'undefined' || i.value === 'null') i.value = '';
    });
  }
  // 2) المحافظة النصية: قائمة اقتراحات
  function govList() {
    var g = document.getElementById('regGov'); if (!g || g.tagName !== 'INPUT' || document.getElementById('haGovList')) return;
    var dl = document.createElement('datalist'); dl.id = 'haGovList'; dl.innerHTML = GOVS.map(function (x) { return '<option value="' + x + '">'; }).join('');
    document.body.appendChild(dl); g.setAttribute('list', 'haGovList');
    if (g.value && GOVS.indexOf(g.value) < 0 && g.value.length < 3) g.value = '';
  }
  // 3) شريط الخطوات
  function steps() {
    var list = CFG.steps.map(function (s) { return [document.querySelector(s[0]), s[1]]; }).filter(function (s) { return s[0]; });
    if (list.length < 2 || document.getElementById('haJoinSteps')) return;
    var bar = document.createElement('div'); bar.id = 'haJoinSteps'; bar.setAttribute('data-hm-keep', '');
    bar.innerHTML = list.map(function (s, i) { return '<button type="button" data-i="' + i + '"><i>' + (i + 1) + '</i>' + s[1] + '</button>'; }).join('');
    var first = list[0][0], host = first.closest('section,.card,.ha-reg-card,.ha-card') || first;
    host.parentElement.insertBefore(bar, host);
    bar.onclick = function (e) { var b = e.target.closest('[data-i]'); if (!b) return; var t = list[+b.dataset.i][0]; var y = t.getBoundingClientRect().top + scrollY - 90; scrollTo({ top: y, behavior: 'smooth' }); };
    function mark() {
      var cur = 0; list.forEach(function (s, i) { if (s[0].getBoundingClientRect().top < innerHeight * 0.45) cur = i; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 8) cur = list.length - 1;
      bar.querySelectorAll('button').forEach(function (b, i) { b.classList.toggle('on', i === cur); b.classList.toggle('dn', i < cur); });
    }
    addEventListener('scroll', mark, { passive: true }); mark();
  }
  // 4) الموافقة على الشروط
  function terms() {
    var btn = document.querySelector(CFG.submit); if (!btn || document.getElementById('haJoinTerms')) return;
    var ok = localStorage.getItem('ha_join_terms_ok') === '1';
    var lab = document.createElement('label'); lab.id = 'haJoinTerms'; lab.setAttribute('data-hm-keep', '');
    lab.innerHTML = '<input type="checkbox"' + (ok ? ' checked' : '') + '><span>أتعهد إن معلوماتي ووثائقي صحيحة، وأوافق على <a href="privacy-policy.html" target="_blank">شروط الاستخدام وسياسة الخصوصية</a>، وأعرف إن الإدارة تكدر ترفض الطلب أو توقف الحساب إذا طلعت المعلومات غلط.</span>';
    btn.parentElement.insertBefore(lab, btn);
    var cb = lab.querySelector('input');
    cb.onchange = function () { lab.classList.remove('need'); try { localStorage.setItem('ha_join_terms_ok', cb.checked ? '1' : '0'); } catch (e) {} };
    btn.addEventListener('click', function (e) { if (cb.checked) return; e.preventDefault(); e.stopImmediatePropagation(); lab.classList.add('need'); lab.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, true);
  }
  // 5) بطاقة الحالة
  function status() {
    var a = auth(); if (!a) return;
    var uid = a.user.id;
    var pA = CFG.transport ? get('transport_profiles?select=status,role_type,updated_at&user_id=eq.' + uid, a).then(function (r) { return r[0] ? { status: r[0].status, note: '' } : null; })
      : get('marketplace_applications?select=role_type,status,admin_note,created_at&order=created_at.desc&limit=20&user_id=eq.' + uid, a).then(function (r) { var x = (r || []).filter(function (y) { return CFG.match(String(y.role_type || '')); })[0]; return x ? { status: x.status, note: x.admin_note } : null; });
    var pD = get('ha_work_docs?select=kind,status,note,created_at&order=created_at.desc&user_id=eq.' + uid, a);
    Promise.all([pA, pD]).then(function (v) {
      var app = v[0], docs = v[1] || [], seen = {}, bad = [];
      docs.forEach(function (d) { if (seen[d.kind]) return; seen[d.kind] = 1; if (d.status === 'rejected') bad.push(d); });
      if (!app && !bad.length) return;
      var st = app ? app.status : 'pending', box = document.getElementById('haJoinStatus') || document.createElement('div');
      box.id = 'haJoinStatus'; box.setAttribute('data-hm-keep', '');
      var h;
      if (st === 'approved') { box.className = 'a'; h = '<b>✅ طلبك مقبول</b><br>تكدر تبدي شغلك هسه.' + (document.body.dataset.approvedHref ? '<br><a href="' + esc(document.body.dataset.approvedHref) + '">افتح واجهة الشغل</a>' : CFG.transport ? '<br><a href="driver.html">افتح واجهة السائق</a>' : ''); }
      else if (st === 'rejected') { box.className = 'r'; h = '<b>❌ طلبك انرفض</b>' + (app && app.note ? '<br>السبب: ' + esc(app.note) : '') + '<br>صحّح المعلومات وأرسل الطلب مرة ثانية.'; }
      else { box.className = 'p'; h = '<b>⏳ طلبك ينتظر المراجعة</b><br>الإدارة راح تراجع معلوماتك ووثائقك، ويوصلك إشعار بالنتيجة.'; }
      if (bad.length) h += '<br><span style="color:#b91c1c;font-weight:800">⚠️ ' + bad.length + (bad.length === 1 ? ' وثيقة مرفوضة' : ' وثائق مرفوضة') + ' — ارفعها من جديد بقسم الوثائق</span>';
      box.innerHTML = h;
      if (!box.parentElement) { var bar = document.getElementById('haJoinSteps'); if (bar) bar.parentElement.insertBefore(box, bar); else { var f = document.querySelector(CFG.steps[0][0]); var host = f && (f.closest('section,.card,.ha-reg-card') || f); if (host) host.parentElement.insertBefore(box, host); } }
    });
  }
  // 6) زر تصوير لحقول الصور (غير الوثائق)
  function cams() {
    var ins = [].slice.call(document.querySelectorAll('input[type=file]')).filter(function (i) { return /image/.test(i.accept || '') && !i.closest('#haDocs') && !i.dataset.haCam; });
    if (!ins.length) return;
    var go = function () { ins.forEach(function (i) { window.HACamera.attach(i, { facing: 'environment' }); }); };
    if (window.HACamera) return go();
    var s = document.createElement('script'); s.src = 'ha-camera.js?v=20261231-1'; s.onload = go; document.head.appendChild(s);
  }
  // الإقرار لازم يكون فوك زر الإرسال مباشرة (خانة الوثائق تنضاف بعده)
  function placeTerms() { var t = document.getElementById('haJoinTerms'), b = document.querySelector(CFG.submit); if (t && b && t.nextElementSibling !== b) b.parentElement.insertBefore(t, b); }
  // صفحة السائق: الاسم والرقم من الحساب إذا فارغة
  function prefill() {
    if (!CFG.transport) return; var a = auth(); if (!a) return;
    var n = document.getElementById('name'), p = document.getElementById('phone'); if (!n || !p || (n.value && p.value)) return;
    get('profiles?select=full_name,phone&id=eq.' + a.user.id, a).then(function (r) { var x = r && r[0]; if (!x) return; if (!n.value && x.full_name) n.value = x.full_name; if (!p.value && x.phone) { p.value = x.phone; fixPhones(); } });
  }
  function boot() {
    css(); govList(); terms();
    var n = 0, t = setInterval(function () { fixPhones(); if (++n > 12) clearInterval(t); }, 500);
    setTimeout(function () { steps(); status(); cams(); placeTerms(); prefill(); }, 1500); setTimeout(placeTerms, 3500); // بعد ما تنضاف خانة الوثائق
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
