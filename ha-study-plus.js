/* صفحة الدراسة: عدّاد الوزاري + سلسلة الدراسة + بطاقات الأدوات الجديدة */
(function () {
  if (window.__haStudyPlus) return; window.__haStudyPlus = 1;
  const URL_ = 'https://marketing.hakrb.cc', KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const css = document.createElement('style');
  css.textContent = `
#haStudyPlus{margin:0 0 14px;display:flex;flex-direction:column;gap:8px}
#haStudyPlus .sp-row{display:flex;flex-wrap:wrap;gap:8px}
#haStudyPlus .sp-chip{flex:1 1 44%;box-sizing:border-box;display:flex;align-items:center;gap:10px;border-radius:16px;padding:10px 14px;text-decoration:none;color:#fff!important;min-width:0}
#haStudyPlus .sp-chip b{display:block;font-size:22px;line-height:1.1;color:#fff!important}
#haStudyPlus .sp-chip small{display:block;font-size:12px;opacity:.95;color:#fff!important}
#haStudyPlus .sp-chip .e{font-size:26px}
#haStudyPlus .sp-ex{background:linear-gradient(135deg,#dc2626,#9f1239)}
#haStudyPlus .sp-fire{background:linear-gradient(135deg,#f97316,#c2410c)}
html body .ha-cat.ha-plus-card{display:flex!important;flex-direction:column;align-items:center;justify-content:center;text-align:center;min-height:150px}
html body .ha-cat.ha-plus-card::before{background-image:none!important}
html body .ha-cat.ha-plus-card .ico{font-size:46px;line-height:1;margin-bottom:8px;display:block}
html body .ha-cat.ha-plus-card strong,html body .ha-cat.ha-plus-card small{color:#fff!important;opacity:1!important}
html body .ha-cat.ha-plus-card[href="study-mine.html"]{background:linear-gradient(135deg,#0ea5e9,#0369a1)!important}
html body .ha-cat.ha-plus-card[href="ministerial.html"]{background:linear-gradient(135deg,#0284c7,#1d4ed8)!important}
html body .ha-cat.ha-plus-card[href="eclasses.html"]{background:linear-gradient(135deg,#078a63,#065f46)!important}
html body .ha-cat.ha-plus-card[href="study-focus.html"]{background:linear-gradient(135deg,#f97316,#c2410c)!important}
html body .ha-cat.ha-plus-card[href="ministerial-questions.html"]{background:linear-gradient(135deg,#0284c7,#1d4ed8)!important}
html body .ha-cat.ha-plus-card[href="study-library.html"]{background:linear-gradient(135deg,#7c3aed,#4338ca)!important}
html body .ha-cat.ha-plus-card[href="study-notes.html"]{background:linear-gradient(135deg,#0d9488,#0f766e)!important}
html body #haStudyToolsGrid a[href="study-my-files.html"],html body #haStudyToolsGrid a[href="study-flashcards.html"]{display:none!important}`;
  document.head.appendChild(css);

  // 2026-12-31: شلنا بطاقات الحفظ وملفاتي الدراسية، وضفنا الكتب والملازم، والوزاري صار «الحلول الوزارية»
  const CARDS = [
    ['study-mine.html', '🎒', 'دراستي حسب صفي', 'كتب • ملازم • وزاري • صفوف', 'صفي دراستي كتب ملازم وزاري'],
    ['eclasses.html', '🏫', 'الصفوف الإلكترونية', 'صفك ومدرسك وامتحاناتك', 'صف صفوف الكترونية مدرس امتحان تبليغ'],
    ['study-focus.html', '⏱️', 'مؤقت الدراسة', 'مؤقت أو حساب وقت دراستك', 'مؤقت بومودورو دراسة حساب وقت ساعة'],
    ['ministerial.html', '📝', 'الأسئلة الوزارية', 'كل مادة • كل سنة • كل دور', 'وزاري أسئلة وزارية حلول امتحان'],
    ['study-library.html', '📚', 'الكتب', 'الكتب المنهجية والمصادر', 'كتب منهج مكتبة مصادر'],
    ['study-notes.html', '📒', 'الملازم والملخصات', 'ملازم وملخصات لكل مرحلة', 'ملازم ملخصات ملزمة'],
  ];
  function addCards() {
    const grid = document.getElementById('haStudyToolsGrid');
    if (grid) grid.querySelectorAll('a[href="study-my-files.html"],a[href="study-flashcards.html"]').forEach((a) => { a.hidden = true; a.style.setProperty('display', 'none', 'important'); });
    if (!grid || grid.querySelector('.ha-plus-card')) return !!grid;
    CARDS.slice().reverse().forEach(([href, ico, t, s, q]) => {
      const a = document.createElement('a');
      a.className = 'ha-cat ha-plus-card'; a.href = href; a.dataset.search = q;
      a.innerHTML = `<span class="ico" aria-hidden="true">${ico}</span><strong>${t}</strong><small>${s}</small>`;
      grid.prepend(a);
    });
    return true;
  }
  function strip() {
    const grid = document.getElementById('haStudyToolsGrid');
    if (!grid) return null;
    let el = document.getElementById('haStudyPlus');
    if (!el) { el = document.createElement('div'); el.id = 'haStudyPlus'; el.innerHTML = '<div class="sp-row"></div>'; grid.parentNode.insertBefore(el, grid); }
    return el.firstChild;
  }
  async function data() {
    if (!window.supabase) await new Promise((ok) => { const s = document.createElement('script'); s.src = 'ha-vendor-supabase.js'; s.onload = ok; s.onerror = ok; document.head.appendChild(s); });
    if (!window.supabase) return;
    const db = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: false, storageKey: 'ha-marketing-auth' } });
    const row = strip(); if (!row) return;
    const chips = [];
    try {
      const { data } = await db.from('ha_study_settings').select('value').eq('key', 'exam_dates').maybeSingle();
      const now = new Date(); now.setHours(0, 0, 0, 0);
      (data?.value || []).map((x) => ({ ...x, d: Math.round((new Date(x.date + 'T00:00:00') - now) / 864e5) })).filter((x) => x.d >= 0).sort((a, b) => a.d - b.d)
        .forEach((x) => chips.push(`<a class="sp-chip sp-ex" href="ministerial-questions.html"><span class="e">⏳</span><span><b>${x.d === 0 ? 'اليوم!' : x.d + ' يوم'}</b><small>وزاري ${esc(String(x.label||'').replace(/\s*(الإعدادي|الاعدادي|المتوسط|الابتدائي)\s*/g,' ').trim())}</small></span></a>`));
    } catch {}
    try {
      const { data: { session } } = await db.auth.getSession();
      if (session) {
        const { data: s } = await db.rpc('ha_study_stats');
        if (s) chips.unshift(`<a class="sp-chip sp-fire" href="study-focus.html"><span class="e">🔥</span><span><b>${s.streak} ${s.streak === 1 ? 'يوم' : 'أيام'}</b><small>${s.studied_today ? 'درست اليوم ' + s.today + ' دقيقة 👏' : 'ادرس اليوم'}</small></span></a>`);
      }
    } catch {}
    row.innerHTML = chips.join('');
    row.parentNode.hidden = !chips.length;
  }
  function boot() { if (!addCards()) return setTimeout(boot, 300); data(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
/* 2027-01-01: قسم الدراسة مصنّف (صفي ومدرستي • المصادر • الأدوات) + فلتر + عدادات صغيرة */
(function () {
  'use strict';
  if (window.__haStudyCat) return; window.__haStudyCat = 1;
  var URL_ = 'https://marketing.hakrb.cc', KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var css = document.createElement('style');
  css.textContent =
    'html body #haStudyToolsGrid{display:none!important}' +
    '#haStudyPlus .sp-row{flex-wrap:nowrap!important;gap:6px!important}#haStudyPlus .sp-chip{flex:1 1 0!important;padding:7px 8px!important;border-radius:12px!important;gap:6px!important}' +
    '#haStudyPlus .sp-chip b{font-size:15px!important}#haStudyPlus .sp-chip small{font-size:10.5px!important;line-height:1.35}#haStudyPlus .sp-chip .e{font-size:18px!important}' +
    'html body.ha-family-study [data-ha-slider="study"]{display:none!important}' +
    '#haStudyCat{margin:4px 0 16px}#haStudyCat .sc-chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin-bottom:10px}#haStudyCat .sc-chips::-webkit-scrollbar{display:none}' +
    'html body #haStudyCat .sc-chips button{flex:none;border:1px solid #e2e8f0!important;background:#fff!important;color:#334155!important;border-radius:99px!important;padding:7px 13px!important;font:800 13px inherit!important;box-shadow:none!important}' +
    'html body #haStudyCat .sc-chips button.on{background:#078a63!important;color:#fff!important;border-color:#078a63!important}' +
    '#haStudyCat .sc-sec{margin-bottom:12px}#haStudyCat .sc-sec[hidden]{display:none}#haStudyCat h3{display:flex;align-items:center;gap:6px;font-size:15px;margin:0 2px 8px;color:#0f172a}#haStudyCat h3 small{margin-inline-start:auto;color:#64748b;font-weight:600;font-size:11.5px}' +
    '#haStudyCat .sc-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}' +
    'html body #haStudyCat a.sc-t{display:block;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:12px 4px;text-align:center;text-decoration:none;color:#0f172a!important;font-weight:800;font-size:12.5px;line-height:1.35;box-shadow:0 2px 8px #0f172a0a}' +
    '#haStudyCat a.sc-t i{display:block;font-style:normal;font-size:30px;margin-bottom:6px}#haStudyCat a.sc-t small{display:block;color:#64748b;font-weight:600;font-size:10.5px;margin-top:2px}#haStudyCat a.sc-t.dim{opacity:.55;pointer-events:none}' +
    '#haStudyCat a.sc-t.src{background:linear-gradient(135deg,#ecfdf5,#fff)}' +
    'html body #haStudyCat a.sc-big{display:flex;align-items:center;gap:12px;border-radius:18px;padding:13px 14px;color:#fff!important;text-decoration:none;margin-bottom:8px;box-shadow:0 8px 20px #0f172a1a}' +
    '#haStudyCat a.sc-big i{font-style:normal;font-size:32px}#haStudyCat a.sc-big b{display:block;font-size:15.5px;color:#fff!important}#haStudyCat a.sc-big small{display:block;font-size:12px;opacity:.93;color:#fff!important}' +
    '#haStudyCat a.sc-big em{margin-inline-start:auto;font-style:normal;background:#ffffff30;border-radius:99px;padding:5px 11px;font-size:12px;font-weight:800;white-space:nowrap}' +
    '#haStudyCat .sc-hide{display:none!important}'+
    'html body #haStudyCat .sc-pick{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;border:2px dashed #38bdf8!important;background:#f0f9ff!important;border-radius:16px!important;padding:12px!important;margin-bottom:10px;color:#0c4a6e!important;font:800 13.5px inherit!important;text-align:start;box-shadow:none!important}'+
    '#haStudyCat .sc-pick i{font-style:normal;font-size:28px}#haStudyCat .sc-pick small{display:block;font-weight:600;font-size:11.5px;color:#0369a1}#haStudyCat .sc-pick em{margin-inline-start:auto;font-style:normal;background:#0284c7;color:#fff;border-radius:99px;padding:6px 12px;font-size:12px}'+
    '.sc-sheet{position:fixed;inset:0;background:#0f172a88;z-index:2147483600;display:flex;align-items:flex-end}.sc-sheet .in{background:#fff;width:100%;max-width:560px;margin:0 auto;border-radius:22px 22px 0 0;padding:16px 16px calc(18px + env(safe-area-inset-bottom));max-height:85vh;overflow:auto;direction:rtl}'+
    '.sc-sheet .r{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}html body .sc-sheet .r button{border:1px solid #e2e8f0!important;background:#fff!important;color:#334155!important;border-radius:99px!important;padding:8px 13px!important;font:800 13px inherit!important;box-shadow:none!important}html body .sc-sheet .r button.on{background:#078a63!important;color:#fff!important;border-color:#078a63!important}';
  document.head.appendChild(css);
  var AI = !!window.HA_AI_ENABLED;
  var MINE = [['study-mine.html', '🎒', 'دراستي حسب صفي', 'كتب • ملازم • وزاري حسب صفك', 'linear-gradient(135deg,#0ea5e9,#0369a1)', 'صفي دراستي'],
              ['eclasses.html', '🏫', 'الصفوف الإلكترونية', 'صفك ومدرسك وامتحاناتك', 'linear-gradient(135deg,#078a63,#065f46)', 'صف صفوف مدرس امتحان تبليغ']];
  var SRC = [['study-mine.html?t=books', '📚', 'الكتب', 'كتب المنهج', 'linear-gradient(135deg,#7c3aed,#4338ca)', 'كتب كتاب منهج مكتبة', 'books'],
             ['study-mine.html?t=notes', '📒', 'الملازم والملخصات', 'ملازم المدرسين', 'linear-gradient(135deg,#0d9488,#0f766e)', 'ملازم ملخصات ملزمة', 'notes'],
             ['ministerial.html', '📝', 'الأسئلة الوزارية', 'كل مادة • كل سنة • كل دور', 'linear-gradient(135deg,#0284c7,#1d4ed8)', 'وزاري اسئلة حلول امتحان', 'years']];
  var TOOLS = [['study-focus.html', '⏱️', 'مؤقت الدراسة', 'مؤقت بومودورو دراسة ساعة'], ['study-quiz.html', '❓', 'بنك الأسئلة', 'اسئلة اختبار بنك'],
               ['file-tools.html', '🔄', 'تحويل الملفات', 'تحويل pdf word ملفات'], ['open-file.html', '📂', 'فتح ملف', 'فتح ملف pdf صورة'],
               ['drawing-camera.html', '🎨', 'الرسم بالكاميرا', 'رسم كاميرا'], ['study-summary.html', '🤖', 'التلخيص', 'تلخيص ذكاء', !AI]];
  var F = 'all', C = {};
  function big(t, count) { return '<a class="sc-big" href="' + t[0] + '" style="background:' + t[4] + '" data-search="' + esc(t[2] + ' ' + (t[5] || '')) + '"><i>' + t[1] + '</i><span><b>' + t[2] + '</b><small>' + esc(t[3]) + '</small></span><em>' + (count || 'افتح ←') + '</em></a>'; }
  function tile(t, cls) { return '<a class="sc-t ' + (cls || '') + (t[4] === true ? ' dim' : '') + '" href="' + t[0] + '" data-search="' + esc(t[2] + ' ' + (t[3] || '') + ' ' + (t[5] || '')) + '"><i>' + t[1] + '</i>' + t[2] + (t[4] === true ? '<small>قريباً</small>' : '') + '</a>'; }
  function cnt(k) { var v = C[k]; if (!v) return ''; return k === 'years' ? v + ' سنة' : String(v); }
  function render() {
    var box = document.getElementById('haStudyCat'); if (!box) return;
    var mine = MINE.map(function (t, i) { var s = t.slice(); if (i === 0 && C.grade) s[3] = C.grade + ' • كتب، ملازم، وزاري'; if (i === 1 && C.classes) s[3] = C.classes + ' صف' + (C.unread ? ' • 📢 ' + C.unread + ' تبليغ جديد' : ''); if (i === 1 && C.teacherNew) s[3] = '👨‍🏫 سوّي صفك وادعُ طلابك بالباركود'; return big(s, i === 1 && C.unread ? '📢 ' + C.unread : ''); }).join('');
    var src = F === 'src' ? SRC.map(function (t) { return big(t, cnt(t[6])); }).join('') : '<div class="sc-g3">' + SRC.map(function (t) { return tile([t[0], t[1], t[2], t[5]], 'src'); }).join('') + '</div>';
    var noLeaf = !(+localStorage.getItem('ha_my_leaf')) && !!tok();
    box.querySelector('[data-s=mine] .sc-b').innerHTML = (noLeaf ? '<button type="button" class="sc-pick" data-pick><i>🎒</i><span>اختار صفك مرة وحدة<small>حتى تطلعلك الكتب والملازم والوزاري حسب صفك</small></span><em>اختار ←</em></button>' : '') + mine;
    box.querySelector('[data-s=src] .sc-b').innerHTML = src;
    box.querySelector('[data-s=src] h3 small').textContent = C.grade ? 'حسب صفك: ' + C.grade : 'حسب صفك';
    box.querySelector('[data-s=tools] .sc-b').innerHTML = '<div class="sc-g3">' + TOOLS.map(function (t) { return tile([t[0], t[1], t[2], t[3], t[4]]); }).join('') + '</div>';
    box.querySelectorAll('.sc-sec').forEach(function (s) { s.hidden = F !== 'all' && s.dataset.s !== F; });
    search();
  }
  function search() {
    var q = ((document.getElementById('haSearch') || {}).value || '').trim(); var box = document.getElementById('haStudyCat'); if (!box) return;
    box.querySelectorAll('[data-search]').forEach(function (a) { a.classList.toggle('sc-hide', !!q && (a.getAttribute('data-search') || '').indexOf(q) < 0); });
  }
  function mount() {
    var grid = document.getElementById('haStudyToolsGrid'); if (!grid) return false; if (document.getElementById('haStudyCat')) return true;
    var box = document.createElement('div'); box.id = 'haStudyCat'; box.setAttribute('data-hm-keep', '');
    box.innerHTML = '<div class="sc-chips">' + [['all', 'الكل'], ['mine', '🎒 صفي'], ['src', '📚 المصادر'], ['tools', '🛠️ الأدوات']].map(function (x) { return '<button type="button" data-f="' + x[0] + '" class="' + (x[0] === F ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="sc-sec" data-s="mine"><h3>🎒 صفي ومدرستي</h3><div class="sc-b"></div></div>' +
      '<div class="sc-sec" data-s="src"><h3>📚 المصادر <small></small></h3><div class="sc-b"></div></div>' +
      '<div class="sc-sec" data-s="tools"><h3>🛠️ أدوات الدراسة</h3><div class="sc-b"></div></div>';
    grid.insertAdjacentElement('afterend', box); grid.style.setProperty('display', 'none', 'important');
    box.querySelector('.sc-chips').addEventListener('click', function (e) { var b = e.target.closest('[data-f]'); if (!b) return; F = b.dataset.f; box.querySelectorAll('.sc-chips button').forEach(function (x) { x.classList.toggle('on', x === b); }); render(); });
    box.addEventListener('click', function (e) { if (e.target.closest('[data-pick]')) { e.preventDefault(); pick(); } });
    var s = document.getElementById('haSearch'); if (s) s.addEventListener('input', search);
    render(); counts(); return true;
  }
  function pick() {
    rpc('ha_edu_tree').then(function (T) {
      if (!T || !T.nodes) return;
      var sel = { stage: null, grade: null, branch: null }, w = document.createElement('div'); w.className = 'sc-sheet'; w.setAttribute('data-hm-keep', ''); document.body.appendChild(w);
      function kids(p, k) { return T.nodes.filter(function (n) { return n.parent === p && (!k || n.kind === k); }); }
      function row(list, cur, key) { return list.length ? '<div class="r" data-k="' + key + '">' + list.map(function (n) { return '<button type="button" data-id="' + n.id + '" class="' + (n.id === cur ? 'on' : '') + '">' + esc(n.icon) + ' ' + esc(n.name) + '</button>'; }).join('') + '</div>' : ''; }
      function leaf() { return sel.branch || (sel.grade && !kids(sel.grade, 'branch').length ? sel.grade : null); }
      function draw() {
        var L = leaf();
        w.innerHTML = '<div class="in"><b style="display:block;text-align:center;font-size:17px">🎒 شنو صفك؟</b><div style="text-align:center;color:#64748b;font-size:12.5px;margin-top:4px">تختاره مرة وحدة، وتگدر تغيّره بعدين من «دراستي»</div>' +
          row(kids(null, 'stage'), sel.stage, 'stage') + (sel.stage ? row(kids(sel.stage, 'grade'), sel.grade, 'grade') : '') + (sel.grade ? row(kids(sel.grade, 'branch'), sel.branch, 'branch') : '') +
          '<button type="button" data-save>' + (L ? 'حفظ صفي' : 'كمّل الاختيار') + '</button></div>';
        var sv = w.querySelector('[data-save]'), st = { display: 'block', width: '100%', 'margin-top': '10px', border: '0', 'border-radius': '12px', padding: '12px', 'font-weight': '800', 'font-size': '14.5px', background: L ? '#078a63' : '#cbd5e1', color: '#fff' };
        Object.keys(st).forEach(function (k) { sv.style.setProperty(k, st[k], 'important'); });
        w.querySelectorAll('.r button.on').forEach(function (b) { b.style.setProperty('background', '#078a63', 'important'); b.style.setProperty('color', '#fff', 'important'); b.style.setProperty('border-color', '#078a63', 'important'); });
      }
      w.addEventListener('click', function (e) {
        if (e.target === w) return w.remove();
        var b = e.target.closest('[data-id]');
        if (b) { var k = b.parentNode.dataset.k, id = +b.dataset.id; sel[k] = id; if (k === 'stage') { sel.grade = null; sel.branch = null; } if (k === 'grade') sel.branch = null; draw(); return; }
        if (e.target.closest('[data-save]') && leaf()) { try { localStorage.setItem('ha_my_leaf', String(leaf())); } catch (x) {} rpc('ha_set_my_leaf', { p_leaf: leaf() }); w.remove(); C = {}; render(); counts(); }
      });
      draw();
    });
  }
  function tok() { try { var a = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return a && a.access_token && !(a.user && a.user.is_anonymous) ? a.access_token : null; } catch (e) { return null; } }
  function rpc(n, b) { var t = tok(); return fetch(URL_ + '/rest/v1/rpc/' + n, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + (t || KEY), 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function counts() {
    if (!tok()) return;
    var leaf = +localStorage.getItem('ha_my_leaf') || 0;
    if (!leaf && !counts.tried) { counts.tried = 1; rpc('ha_my_leaf').then(function (v) { if (v) { try { localStorage.setItem('ha_my_leaf', String(v)); } catch (x) {} render(); counts(); } }); }
    rpc('ha_eclass_mine').then(function (m) { if (!m) return; var L = (m.learning || []).filter(function (x) { return x.status === 'active'; }); C.classes = L.length + (m.teaching || []).length; C.teacherNew = !!m.teacher && !(m.teaching || []).length; C.unread = L.reduce(function (a, x) { return a + (+x.unread || 0); }, 0); render(); });
    if (!leaf) return;
    Promise.all([rpc('ha_edu_tree'), rpc('ha_study_grade_summary', { p_leaf: leaf })]).then(function (r) {
      var T = r[0], S = r[1] || []; if (T && T.nodes) { var n = T.nodes.find(function (x) { return x.id === leaf; }), p = n && T.nodes.find(function (x) { return x.id === n.parent; }); C.grade = n ? (n.kind === 'branch' && p ? p.name.replace(' الإعدادي', '') + ' ' + n.name.replace('ال', '') : n.name) : ''; }
      C.books = S.reduce(function (a, s) { return a + (+s.books || 0); }, 0); C.notes = S.reduce(function (a, s) { return a + (+s.notes || 0); }, 0); C.years = S.reduce(function (a, s) { return Math.max(a, +s.years || 0); }, 0); render();
    });
  }
  if (!mount()) { var t = 0, iv = setInterval(function () { if (mount() || ++t > 50) clearInterval(iv); }, 250); }
})();
