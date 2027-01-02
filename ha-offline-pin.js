/* يحفظ الصفحة الحالية وكل ملفاتها بذاكرة الموبايل حتى تنفتح بدون نت (2027-01-02).
   يضيفها لنفس كاش service-worker.js (ha-marketing-arcade-*)، فالـ service worker يرجعها من ينقطع النت. */
(function () {
  'use strict';
  if (!('caches' in window) || !navigator.serviceWorker) return;
  function pin() {
    if (!navigator.onLine) return;
    caches.keys().then(function (keys) {
      var name = keys.filter(function (k) { return k.indexOf('ha-marketing-arcade-') === 0; }).sort().pop();
      if (!name) return;
      var here = location.href.split('#')[0], urls = [here];
      (performance.getEntriesByType('resource') || []).forEach(function (e) {
        try { var u = new URL(e.name); if (u.origin === location.origin && /\.(js|css|woff2?|png|webp|svg|jpg)$/i.test(u.pathname) && urls.indexOf(u.href) < 0) urls.push(u.href); } catch (_) {}
      });
      return caches.open(name).then(function (c) {
        return Promise.all(urls.slice(0, 80).map(function (u) {
          return c.match(u).then(function (hit) { if (hit && u !== here) return; return fetch(u, { cache: 'no-cache', credentials: 'same-origin' }).then(function (r) { if (r.ok && !r.redirected) return c.put(u, r); }).catch(function () {}); });
        }));
      });
    }).catch(function () {});
  }
  window.HAOfflinePin = pin;
  if (document.readyState === 'complete') setTimeout(pin, 2500); else addEventListener('load', function () { setTimeout(pin, 2500); });
})();
