/* أدوات الذكاء الاصطناعي تنخفي إذا السيرفر ما بيه ذكاء مضبوط.
   2026-12-31: الصفحة تسأل السيرفر بنفسها (GET على ai-assistant)، وإذا جاهز ترجع الأدوات تلقائياً. */
(function () {
  var cached = null; try { cached = JSON.parse(sessionStorage.getItem('ha_ai_ready') || 'null'); } catch (e) {}
  var HA_AI_ENABLED = !!(cached && cached.ready && Date.now() - cached.at < 36e5);
  if (!cached || Date.now() - cached.at >= 36e5) {
    fetch('https://marketing.hakrb.cc/functions/v1/ai-assistant', { headers: { apikey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var ready = !!(j && j.ready);
        try { sessionStorage.setItem('ha_ai_ready', JSON.stringify({ ready: ready, at: Date.now() })); } catch (e) {}
        if (ready && !HA_AI_ENABLED) { var st = document.getElementById('haAiSoonCss'); if (st) st.remove(); var o = document.getElementById('haAiSoon'); if (o) o.remove(); if (document.body) document.body.classList.remove('ha-ai-soon-on'); window.HA_AI_ENABLED = true; }
      }).catch(function () {});
  }
  window.HA_AI_ENABLED = HA_AI_ENABLED;
  if (HA_AI_ENABLED) return;
  var css = document.createElement('style'); css.id = 'haAiSoonCss';
  var H = 'html:root body:not(#ha0) ';
  css.textContent = H + '.ha-cat[href^="study-summary.html"],' + H + '.ha-cat[href^="study-exam.html"],' + H + '.ha-cat[href^="study-language.html"],' + H + '[data-ha-ai]{display:none!important}' +
    'html:root body.ha-ai-soon-on:not(#ha0) > *:not(#haAiSoon){display:none!important}' +
    H + '#haAiSoon{all:initial;display:flex!important;min-height:100vh;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;direction:rtl;font:16px Tahoma,Arial,sans-serif!important;background:#f5f8fc!important}' +
    H + '#haAiSoon .b{all:initial;display:block;max-width:360px;width:100%;box-sizing:border-box;background:#fff!important;border-radius:22px;padding:28px 22px;text-align:center;box-shadow:0 10px 30px #0f2a4a1f;font:16px Tahoma,Arial,sans-serif;direction:rtl}' +
    H + '#haAiSoon .e{all:initial;display:block;text-align:center;font-size:58px}' + H + '#haAiSoon h2{all:initial;display:block;text-align:center;margin:8px 0;color:#10243e!important;font:700 22px Tahoma,Arial}' +
    H + '#haAiSoon p{all:initial;display:block;text-align:center;color:#5b6b7f!important;line-height:1.8;margin:0 0 18px;font:15px/1.8 Tahoma,Arial}' +
    H + '#haAiSoon a{all:initial;display:block;margin-top:8px;padding:12px;border-radius:14px;text-decoration:none;font:700 15px Tahoma,Arial;background:#0f62c9!important;color:#fff!important;cursor:pointer;text-align:center}' +
    H + '#haAiSoon a.l{background:#e8f0fb!important;color:#0f62c9!important}';
  document.head.appendChild(css);
  var page = location.pathname.split('/').pop();
  if (!/^study-(summary|exam|language)/.test(page)) return;
  function show() {
    if (document.getElementById('haAiSoon')) return;
    var d = document.createElement('div');
    d.id = 'haAiSoon';
    d.innerHTML = '<div class="b"><div class="e">🔜</div><h2>قريباً</h2><p>أدوات الذكاء الاصطناعي (التلخيص والترجمة وإنشاء الأسئلة) دا نجهزها وترجع قريباً إن شاء الله.</p>' +
      '<a href="study-focus.html">⏱️ مؤقت الدراسة</a><a href="study-flashcards.html" class="l">📇 بطاقات الحفظ</a><a href="study.html" class="l">→ رجوع للدراسة</a></div>';
    document.body.appendChild(d);
    document.body.classList.add('ha-ai-soon-on');
  }
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
})();
