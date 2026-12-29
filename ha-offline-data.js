/* وضع بدون نت لأدوات الدراسة (2026-12-31).
   - كل قراءة من السيرفر تنحفظ بالجهاز، وإذا النت مقطوع نرجّع آخر نسخة محفوظة.
   - الحفظ (مراجعة بطاقة، جلسة تركيز، نتيجة اختبار) إذا ما عنده نت ينحفظ بطابور ويندز وحده لمن يرجع النت.
   يشتغل بس على الطلبات المذكورة هنا، وكل حساب إله نسخته. */
(function () {
  if (window.__haOffline) return; window.__haOffline = 1;
  var API = 'https://marketing.hakrb.cc/rest/v1/';
  var READ_TABLES = /^(ha_flash_decks|ha_flash_cards|ha_study_reminders|ha_quiz_questions)\b/;
  var READ_RPC = /^rpc\/(ha_study_stats|ha_quiz_catalog)\b/;
  var WRITE_RPC = /^rpc\/(ha_flash_review|ha_study_log|ha_quiz_submit)\b/;
  var QKEY = 'ha_off_queue';
  var orig = window.fetch.bind(window);

  function uid() { try { return JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null').user.id || 'x'; } catch (e) { return 'x'; } }
  function key(path, body) { return 'ha_off:' + uid() + ':' + path + (body ? '|' + body : ''); }
  function save(k, text) { if (text.length > 300000) return; try { localStorage.setItem(k, JSON.stringify({ at: Date.now(), t: text })); } catch (e) { prune(); } }
  function prune() { try { Object.keys(localStorage).filter(function (k) { return k.indexOf('ha_off:') === 0; }).slice(0, 20).forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {} }
  function load(k) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v && v.t; } catch (e) { return null; } }
  function queue() { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch (e) { return []; } }
  function setQueue(q) { try { localStorage.setItem(QKEY, JSON.stringify(q.slice(-300))); } catch (e) {} }
  function headersOf(init) { var h = {}; try { new Headers((init && init.headers) || {}).forEach(function (v, k) { h[k] = v; }); } catch (e) {} return h; }
  function cachedResponse(text) { return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json', 'X-HA-Offline': '1' } }); }

  var bar;
  function banner(on) {
    if (!document.body) return;
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'haOfflineBar';
      bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483000;background:#0f172a;color:#fff;text-align:center;font:700 13px Tahoma,Arial;padding:7px 10px;direction:rtl';
      document.body.appendChild(bar);
    }
    var n = queue().length;
    bar.textContent = '📴 بدون نت: تشتغل من آخر نسخة محفوظة' + (n ? ' • ' + n + ' شغلة تنتظر النت حتى تنحفظ' : '');
    bar.hidden = !on;
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf(API) !== 0) return orig(input, init);
    var path = url.slice(API.length), method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var body = init && typeof init.body === 'string' ? init.body : '';
    var isRead = (method === 'GET' && READ_TABLES.test(path)) || (method === 'POST' && READ_RPC.test(path));
    var isWrite = method === 'POST' && WRITE_RPC.test(path);
    if (!isRead && !isWrite) return orig(input, init);
    var k = key(path, isRead && method === 'POST' ? body : '');
    if (isWrite && !navigator.onLine) {
      var q = queue(); q.push({ path: path, body: body, headers: headersOf(init), at: Date.now() }); setQueue(q); banner(true);
      return Promise.resolve(cachedResponse('null'));
    }
    return orig(input, init).then(function (r) {
      if (isRead && r.ok) r.clone().text().then(function (t) { save(k, t); }).catch(function () {});
      return r;
    }).catch(function (err) {
      if (isRead) { var t = load(k); if (t != null) { banner(true); return cachedResponse(t); } }
      if (isWrite) { var q2 = queue(); q2.push({ path: path, body: body, headers: headersOf(init), at: Date.now() }); setQueue(q2); banner(true); return cachedResponse('null'); }
      throw err;
    });
  };

  // لمن يرجع النت: ندز الطابور بالترتيب (بتوكن الدخول الحالي)
  var flushing = false;
  function flush() {
    if (flushing || !navigator.onLine) return; var q = queue(); if (!q.length) { banner(false); return; }
    flushing = true;
    var a = null; try { a = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); } catch (e) {}
    (function next() {
      var item = q[0]; if (!item) { setQueue([]); flushing = false; banner(false); return; }
      var h = item.headers || {}; if (a && a.access_token) h.authorization = 'Bearer ' + a.access_token;
      orig(API + item.path, { method: 'POST', headers: h, body: item.body }).then(function (r) {
        if (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 401)) { q.shift(); setQueue(q); next(); }
        else { flushing = false; }
      }).catch(function () { flushing = false; });
    })();
  }
  window.addEventListener('online', function () { setTimeout(flush, 1500); });
  window.addEventListener('offline', function () { banner(true); });
  document.addEventListener('DOMContentLoaded', function () { if (!navigator.onLine) banner(true); setTimeout(flush, 3000); });
})();
