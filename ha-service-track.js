/* موقع الفني وهو بالطريق (2026-12-31)
   لوحة الفني: إذا عنده شغلة «بالطريق» يدز موقعه كل 15 ثانية.
   طلبات الزبون: الطلب اللي حالته «بالطريق» تطلع بيه خريطة صغيرة بيها الفني. */
(function () {
  'use strict';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  function tok() { try { return JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null').access_token; } catch (e) { return null; } }
  function rpc(fn, args) { var t = tok(); if (!t) return Promise.resolve(null); return fetch('https://marketing.hakrb.cc/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  var css = document.createElement('style');
  css.textContent = '.st-map{height:170px;border-radius:16px;overflow:hidden;margin:8px 0;position:relative;background:#1f2124}.st-chip{position:absolute;top:8px;right:8px;z-index:500;background:#fff;border-radius:999px;padding:5px 10px;font:800 12px Tahoma;box-shadow:0 3px 10px rgba(0,0,0,.25)}.st-send{display:inline-flex;align-items:center;gap:6px;background:#ecfdf5;color:#065f46;border-radius:999px;padding:5px 10px;font:800 12px Tahoma;margin-top:6px}';
  document.head.appendChild(css);

  // ===== الفني =====
  function provider() {
    var box = document.getElementById('requests'); if (!box) return;
    var watch = null, last = 0, pos = null;
    function jobs() { return [].slice.call(box.querySelectorAll('[data-provider-request][data-provider-status="on_the_way"]')); }
    function send(force) {
      var js = jobs(); if (!pos || !js.length) return; if (!force && Date.now() - last < 15000) return; last = Date.now();
      js.forEach(function (c) { rpc('ha_service_track_set', { p_source: c.dataset.providerSource, p_order: +c.dataset.providerRequest, p_lat: pos.lat, p_lng: pos.lng }); if (!c.querySelector('.st-send')) { var s = document.createElement('div'); s.className = 'st-send'; s.textContent = '📡 موقعك يوصل للزبون هسة'; c.querySelector('.pv-acts') ? c.insertBefore(s, c.querySelector('.pv-acts')) : c.appendChild(s); } });
    }
    function sync() {
      var need = jobs().length > 0;
      if (need && watch === null && navigator.geolocation) { watch = navigator.geolocation.watchPosition(function (p) { var first = !pos; pos = { lat: p.coords.latitude, lng: p.coords.longitude }; send(first); }, function () {}, { enableHighAccuracy: true, maximumAge: 5000 }); }
      if (!need && watch !== null) { navigator.geolocation.clearWatch(watch); watch = null; }
      send(false);
    }
    new MutationObserver(sync).observe(box, { childList: true, subtree: true }); sync(); setInterval(sync, 15000);
  }

  // ===== الزبون =====
  var leaflet = null;
  function needLeaflet() {
    if (leaflet) return leaflet;
    leaflet = new Promise(function (ok) {
      if (window.L) return ok();
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l);
      var s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = function () { var a = document.createElement('script'); a.src = 'ha-map-style.js?v=20261231-1'; a.onload = function () { var b = document.createElement('script'); b.src = 'ha-vehicle-icons.js?v=20261231-2'; b.onload = ok; b.onerror = ok; document.head.appendChild(b); }; a.onerror = ok; document.head.appendChild(a); };
      document.head.appendChild(s);
    });
    return leaflet;
  }
  var maps = {};
  function customer() {
    var box = document.getElementById('box') || document.getElementById('orders') || document.body;
    function tick() {
      document.querySelectorAll('[data-service-order][data-st="on_the_way"]').forEach(function (c) {
        var id = +c.dataset.serviceOrder, src = c.dataset.src || 'orders', k = src + id;
        rpc('ha_service_track_get', { p_source: src, p_order: id }).then(function (d) {
          if (!d || !d.lat) return;
          needLeaflet().then(function () {
            var m = maps[k];
            if (!m || !document.body.contains(m.el)) {
              var el = document.createElement('div'); el.className = 'st-map'; el.innerHTML = '<span class="st-chip">🛵 الفني بالطريق</span>';
              var anchor = c.querySelector('.sv-tl') || c.lastElementChild; c.insertBefore(el, anchor);
              var map = L.map(el, { zoomControl: false, attributionControl: false }).setView([d.lat, d.lng], 15);
              L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
              var mk = L.marker([d.lat, d.lng], { icon: L.divIcon({ className: 'ha-live-entity-icon', html: '<div class="ha-live-entity driver"><span>🛵</span></div>', iconSize: [42, 48], iconAnchor: [21, 46] }) }).addTo(map);
              m = maps[k] = { el: el, map: map, mk: mk };
            } else { m.mk.setLatLng([d.lat, d.lng]); m.map.panTo([d.lat, d.lng]); }
            var mins = Math.round((Date.now() - Date.parse(d.at)) / 60000);
            m.el.querySelector('.st-chip').textContent = '🛵 ' + (d.name || 'الفني') + ' بالطريق • ' + (mins < 1 ? 'هسة' : 'قبل ' + mins + ' د');
          });
        });
      });
    }
    tick(); setInterval(tick, 10000); new MutationObserver(function () { setTimeout(tick, 300); }).observe(box, { childList: true });
  }

  function boot() { if (document.getElementById('requests') && /provider-dashboard/.test(location.pathname)) provider(); if (/service-orders/.test(location.pathname)) customer(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
