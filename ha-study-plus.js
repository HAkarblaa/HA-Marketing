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
        .forEach((x) => chips.push(`<a class="sp-chip sp-ex" href="ministerial-questions.html"><span class="e">⏳</span><span><b>${x.d === 0 ? 'اليوم!' : x.d + ' يوم'}</b><small>على وزاري ${esc(x.label)}</small></span></a>`));
    } catch {}
    try {
      const { data: { session } } = await db.auth.getSession();
      if (session) {
        const { data: s } = await db.rpc('ha_study_stats');
        if (s) chips.unshift(`<a class="sp-chip sp-fire" href="study-focus.html"><span class="e">🔥</span><span><b>${s.streak} ${s.streak === 1 ? 'يوم' : 'أيام'}</b><small>${s.studied_today ? 'درست اليوم ' + s.today + ' دقيقة 👏' : 'ادرس اليوم حتى ما تنقطع'}</small></span></a>`);
      }
    } catch {}
    row.innerHTML = chips.join('');
    row.parentNode.hidden = !chips.length;
  }
  function boot() { if (!addCards()) return setTimeout(boot, 300); data(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
