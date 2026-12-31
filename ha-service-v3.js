/* طلب خدمة بخطوات (2026-12-31): المشكلة بضغطة، الوقت، تأكيد قبل الإرسال. نفس طريقة الإرسال القديمة. */
(function () {
  'use strict';
  var PROB = {
    'كهربائي': ['الكهرباء طافية', 'تركيب ثريا', 'سويچ أو بلك عاطل', 'تأسيس جديد', 'مولدة / خط'],
    'سباك': ['تسريب ماء', 'انسداد', 'تركيب حنفية', 'سخان ماء', 'خزان'],
    'سلك مجاري': ['انسداد مجاري', 'طفح', 'تنظيف بالوعة'],
    'تبريد وتكييف': ['سبلت ما يبرد', 'تعبئة گاز', 'تركيب سبلت', 'تنظيف وصيانة', 'مبردة هواء'],
    'نجار': ['باب', 'شباك', 'كاونتر', 'غرفة نوم', 'تصليح أثاث'],
    'حداد': ['باب حديد', 'شبابيك حماية', 'مظلة', 'لحيم'],
    'صباغ': ['صبغ غرفة', 'صبغ بيت كامل', 'ديكور', 'معالجة رطوبة'],
    'بناء': ['بناء جدار', 'ترميم', 'صب سقف', 'تشطيب'],
    'لباخ': ['لبخ جدران', 'تصليح تشققات'],
    'بلاط وسيراميك': ['تركيب سيراميك', 'تبديل كاشي', 'مرمر'],
    'ألمنيوم وزجاج': ['شباك ألمنيوم', 'باب ألمنيوم', 'زجاج مكسور', 'سكريت'],
    'صيانة أجهزة': ['غسالة', 'ثلاجة', 'طباخ', 'تلفزيون', 'مكيف'],
    'نقل وتركيب': ['نقل أثاث', 'فك وتركيب', 'تركيب ستائر'],
    'تنظيف': ['تنظيف بيت', 'تنظيف سجاد', 'تنظيف خزان', 'تنظيف بعد بناء'],
    'صيانة منزلية': ['تصليحات عامة', 'تعليق أغراض', 'تبديل أقفال']
  };
  var PRICE = { 'كهربائي': 10000, 'سباك': 10000, 'سلك مجاري': 15000, 'تبريد وتكييف': 15000, 'نجار': 15000, 'حداد': 15000, 'صباغ': 25000, 'بناء': 25000, 'لباخ': 25000, 'بلاط وسيراميك': 20000, 'ألمنيوم وزجاج': 15000, 'صيانة أجهزة': 10000, 'نقل وتركيب': 15000, 'تنظيف': 20000, 'صيانة منزلية': 10000 };
  var ICON = {};
  var TIMES = ['هسة', 'اليوم العصر', 'اليوم بالليل', 'باچر', '📅 موعد'];
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var picked = [], when = 'هسة', whenDate = '', confirmed = false, userText = '';

  function boot() {
    var form = $('formBox'), sub = $('submitBtn');
    if (!form || !sub || form.__sv3) return;
    form.__sv3 = 1; document.body.classList.add('sv3');
    document.querySelectorAll('.service-card .ico').forEach(function (i) { var b = i.closest('.service-card'); if (b) ICON[b.dataset.service] = i.textContent; });
    var grid = form.querySelector('.req-grid');
    var top = document.createElement('div');
    top.innerHTML = '<div class="sv3-steps"><div class="ok" id="sv3Back">✓ الخدمة</div><div class="on">2 التفاصيل</div><div>3 تأكيد</div></div>' +
      '<div class="sv3-head"><span class="e" id="sv3Ico">🛠️</span><b id="sv3Name">الخدمة</b><a id="sv3Change">تغيير</a></div>' +
      '<div class="sv3-card"><h4>شنو المشكلة؟</h4><div class="sv3-chips" id="sv3Prob"></div></div>';
    form.insertBefore(top, grid);
    var desc = $('description'), descBox = desc.closest('div'), addrBox = $('address').closest('div'), fileBox = $('attachments').closest('div');
    desc.placeholder = 'اكتب تفاصيل إذا تحب… (اختياري)'; setTimeout(function(){desc.placeholder='اكتب تفاصيل إذا تحب… (اختياري)';},1500);
    var probCard = top.querySelector('.sv3-card'); probCard.appendChild(desc);
    descBox.style.display = 'none';
    var meCard = document.createElement('div'); meCard.className = 'sv3-card'; meCard.innerHTML = '<div class="sv3-me">📞 <span id="sv3Me">—</span><a id="sv3Edit">تعديل</a></div>';
    grid.insertBefore(meCard, grid.firstChild);
    [['📷 صور أو فيديو (اختياري)', fileBox], ['📍 العنوان', addrBox]].forEach(function (x) { var c = document.createElement('div'); c.className = 'sv3-card'; c.innerHTML = '<h4>' + x[0] + '</h4>'; x[1].parentNode.insertBefore(c, x[1]); c.appendChild(x[1]); x[1].classList.add('full'); });
    var tc = document.createElement('div'); tc.className = 'sv3-card full'; tc.innerHTML = '<h4>🕒 الوقت</h4><div class="sv3-chips" id="sv3When"></div><input id="sv3Date" type="datetime-local" style="display:none;margin-top:8px">';
    grid.appendChild(tc);
    $('sv3When').innerHTML = TIMES.map(function (t) { return '<button type="button" data-hm-keep class="' + (t === when ? 'on' : '') + '">' + t + '</button>'; }).join('');
    $('sv3When').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; when = b.textContent; [].forEach.call(this.children, function (x) { x.classList.toggle('on', x === b); }); $('sv3Date').style.display = when.indexOf('موعد') > -1 ? 'block' : 'none'; };
    $('sv3Date').onchange = function () { whenDate = this.value; };
    $('sv3Change').onclick = $('sv3Back').onclick = function () { $('changeServiceBtn').click(); };
    $('sv3Edit').onclick = function () { document.body.classList.toggle('sv3-edit'); };
    sub.textContent = 'التالي ←';
    function me() { var p = $('phone').value, g = $('governorate').value; $('sv3Me').textContent = (p || 'رقمك') + (g ? ' • ' + g : ''); if (!p || !g) document.body.classList.add('sv3-edit'); }
    ['input', 'change'].forEach(function (ev) { $('phone').addEventListener(ev, me); $('governorate').addEventListener(ev, me); });
    setTimeout(me, 800); setTimeout(me, 2500);
    // الخدمة المختارة
    function service() { var s = $('serviceType').value; $('sv3Name').textContent = s || 'الخدمة'; $('sv3Ico').textContent = ICON[s] || '🛠️'; var list = PROB[s] || []; $('sv3Prob').innerHTML = list.map(function (p) { return '<button type="button" data-hm-keep>' + esc(p) + '</button>'; }).join('') + '<button type="button" data-hm-keep>ثاني</button>'; picked = []; }
    new MutationObserver(service).observe(form, { attributes: true, attributeFilter: ['class'] }); service();
    $('sv3Prob').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; b.classList.toggle('on'); var t = b.textContent; var i = picked.indexOf(t); if (i > -1) picked.splice(i, 1); else picked.push(t); };
    // «التالي» يفتح التأكيد، وبعد التأكيد يرسل بالطريقة القديمة
    document.addEventListener('click', function (e) {
      if (e.target !== sub && !sub.contains(e.target)) return;
      if (confirmed) { confirmed = false; return; }
      e.stopPropagation(); e.preventDefault();
      if (desc.dataset.sv3 !== '1') userText = desc.value.trim();
      var parts = [];
      if (picked.length) parts.push('🔧 ' + picked.join('، '));
      if (userText) parts.push(userText);
      var w = when.indexOf('موعد') > -1 ? (whenDate ? whenDate.replace('T', ' ') : 'موعد يتفق عليه') : when;
      parts.push('🕒 الوقت: ' + w);
      if (!picked.length && !userText) { alert('اختار المشكلة أو اكتب شنو تحتاج'); return; }
      desc.value = parts.join('\n'); desc.dataset.sv3 = '1';
      sheet(w);
    }, true);
    desc.addEventListener('input', function () { desc.dataset.sv3 = ''; });
    function sheet(w) {
      var s = $('serviceType').value, n = (document.querySelectorAll('#fileList > *') || []).length, pr = PRICE[s];
      var el = document.createElement('div'); el.className = 'sv3-sheet'; el.setAttribute('data-hm-keep', '');
      el.innerHTML = '<div><div class="sv3-steps"><div class="ok">✓ الخدمة</div><div class="ok">✓ التفاصيل</div><div class="on">3 تأكيد</div></div>' +
        '<div class="sv3-card"><div class="sv3-row"><span class="i">' + (ICON[s] || '🛠️') + '</span>الخدمة<b>' + esc(s) + '</b></div>' +
        (picked.length ? '<div class="sv3-row"><span class="i">🔧</span>المشكلة<b>' + esc(picked.join('، ')) + '</b></div>' : '') +
        '<div class="sv3-row"><span class="i">📍</span>العنوان<b>' + esc($('address').value || '—') + '</b></div>' +
        '<div class="sv3-row"><span class="i">🕒</span>الوقت<b>' + esc(w) + '</b></div>' +
        (n ? '<div class="sv3-row"><span class="i">📷</span>صور<b>' + n + '</b></div>' : '') +
        '<div class="sv3-row"><span class="i">📞</span>رقمك<b>' + esc($('phone').value) + '</b></div></div>' +
        (pr ? '<div class="sv3-card" style="background:#ecfdf5"><div class="sv3-row"><span class="i" style="background:#fff">💵</span>السعر التقريبي<b style="color:#078a63;font-size:17px">يبدأ من ' + pr.toLocaleString('en-US') + ' د.ع</b></div><div style="font-size:12px;color:#475569">السعر النهائي يتفق عليه الفني وياك بعد ما يشوف الشغل. الدفع نقداً.</div></div>' : '') +
        '<button type="button" id="sv3Go" class="sv3-go" data-hm-keep>✓ أرسل الطلب</button><button type="button" id="sv3Bk" class="sv3-back" data-hm-keep>رجوع وتعديل</button></div>';
      document.body.appendChild(el);
      el.querySelector('.sv3-back').onclick = function () { el.remove(); };
      el.onclick = function (e) { if (e.target === el) el.remove(); };
      el.querySelector('.sv3-go').onclick = function () { el.remove(); confirmed = true; sub.textContent = 'جاري الإرسال…'; sub.click(); };
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  setTimeout(boot, 1200);
})();
