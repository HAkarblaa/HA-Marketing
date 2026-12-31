/* HA Marketing — خادم TURN مشترك للمكالمات (مكالمات HA، التكسي والتوصيل، صوت الألعاب).
   يجيب كلمة سر مؤقتة (12 ساعة) من function «turn-credentials» ويحفظها لحد ما تقرب تنتهي.
   بدون حساب أو لو فشل: يرجع STUN بس مثل قبل. (2026-12-31) */
(function () {
  'use strict';
  if (window.HATurn) return;
  var URL = 'https://marketing.hakrb.cc/functions/v1/turn-credentials';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  var CACHE = 'ha_turn_v1', loading = null;
  function token() { try { var s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s && s.access_token; } catch (e) { return null; } }
  function cached() {
    try { var c = JSON.parse(sessionStorage.getItem(CACHE) || 'null'); if (c && c.exp * 1000 - Date.now() > 3600e3 && Array.isArray(c.ice)) return c.ice; } catch (e) {}
    return null;
  }
  function get(timeoutMs) {
    var c = cached(); if (c) return Promise.resolve(c);
    var t = token(); if (!t) return Promise.resolve(STUN);
    if (!loading) {
      loading = fetch(URL, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && Array.isArray(d.iceServers) && d.iceServers.length) {
            try { sessionStorage.setItem(CACHE, JSON.stringify({ ice: d.iceServers, exp: Number(d.expires_at) || 0 })); } catch (e) {}
            return d.iceServers;
          }
          return STUN;
        })
        .catch(function () { return STUN; })
        .then(function (v) { loading = null; return v; });
    }
    // لا نخلي المكالمة تنتظر هواية: بعد 4 ثواني نكمل بـ STUN
    return Promise.race([loading, new Promise(function (res) { setTimeout(function () { res(cached() || STUN); }, timeoutMs || 4000); })]);
  }
  window.HATurn = { get: get, stun: STUN };
  // نجهزها من وقت فتح الصفحة حتى تكون حاضرة وقت الاتصال
  setTimeout(function () { if (token()) get(15000).then(function (ice) { window.HACallsConfig = Object.assign({}, window.HACallsConfig, { iceServers: ice }); }); }, 800);
})();
