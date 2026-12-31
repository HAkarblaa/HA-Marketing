/* HA Marketing — تقارير الأعطال: يسجل أخطاء الصفحات (وأعطال تطبيق أندرويد) بالسيرفر حتى نعرف وين يعلّق التطبيق عند الناس.
   ما يرسل أي محتوى شخصي: رسالة الخطأ، الصفحة، نوع الجهاز ونسخة التطبيق بس. (2026-12-31) */
(function () {
  'use strict';
  if (window.__haErrReport) return; window.__haErrReport = true;
  var API = 'https://marketing.hakrb.cc/rest/v1/rpc/ha_report_error';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  if (!/^https:\/\/(hakrb\.cc|www\.hakrb\.cc|hakarblaa\.github\.io)$/.test(location.origin) && !/[?&]errtest=1/.test(location.search)) return;
  var sent = {}, n = 0;
  var IGNORE = /ResizeObserver loop|Script error\.?$|Non-Error promise rejection|AbortError|The play\(\) request was interrupted|NotAllowedError|Load failed|Failed to fetch|NetworkError|chrome-extension:|moz-extension:|adsbygoogle|googlesyndication|Network request failed|The user aborted/i;
  function devKey() { try { var k = localStorage.getItem('ha_err_key'); if (!k) { k = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('ha_err_key', k); } return k; } catch (e) { return 'x'; } }
  function tok() { try { var s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s && s.expires_at * 1000 > Date.now() ? s.access_token : null; } catch (e) { return null; } }
  function appVer() { var m = navigator.userAgent.match(/HAAndroid\/([\d.]+)/); if (m) return 'android ' + m[1]; return /; wv\)/.test(navigator.userAgent) ? 'android-webview' : 'web'; }
  function device() { var ua = navigator.userAgent; var m = ua.match(/Android [\d.]+;[^)]*/); return (m ? m[0] : ua.slice(0, 120)).replace(/\bBuild\/.*$/, '').slice(0, 180); }
  function page() { return (location.pathname.split('/').pop() || 'index.html') + (location.search ? location.search.replace(/([?&](token|code|access_token|refresh_token|password)=)[^&]*/gi, '$1…').slice(0, 80) : ''); }
  function report(kind, msg, stack) {
    msg = String(msg || '').slice(0, 1000); if (!msg || IGNORE.test(msg) || IGNORE.test(stack || '')) return;
    var k = kind + msg; if (sent[k] || ++n > 8) return; sent[k] = 1;
    var t = tok();
    try {
      fetch(API, { method: 'POST', keepalive: true, headers: { apikey: KEY, Authorization: 'Bearer ' + (t || KEY), 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_kind: kind, p_message: msg, p_stack: String(stack || '').slice(0, 6000), p_page: page(), p_app_version: appVer(), p_device: device(), p_key: devKey() }) }).catch(function () {});
    } catch (e) {}
  }
  window.addEventListener('error', function (e) {
    if (e.target && e.target !== window && (e.target.src || e.target.href)) return; // ملفات ما نزلت (صور…) نتجاهلها
    var err = e.error; report('js', (err && err.message) || e.message, (err && err.stack) || (e.filename ? e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason; if (!r) return; var m = r.message || (typeof r === 'string' ? r : ''); if (!m) return;
    if (r.code && /^(PGRST|42|23|P0)/.test(String(r.code))) return; // أخطاء من السيرفر (صلاحيات/بيانات) مو أعطال بالتطبيق
    report('promise', m, r.stack || '');
  });
  // عطل التطبيق (أندرويد) من آخر مرة: الجسر يحتفظ بيه لحد ما نرسله
  setTimeout(function () {
    try {
      var b = window.HAAndroid; if (!b || typeof b.lastCrash !== 'function') return;
Promise.resolve(b.lastCrash()).then(function (c) {
        if (!c) return; var o = {}; try { o = JSON.parse(c); } catch (e) { o = { message: String(c) }; }
        sent = {}; n = 0; report('android', o.message || 'crash', o.stack || '');
        if (typeof b.clearLastCrash === 'function') b.clearLastCrash();
      }).catch(function () {});
    } catch (e) {}
  }, 3000);
  window.HAErrorReport = { report: report };
})();
