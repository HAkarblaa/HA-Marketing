/* HA Marketing — الرحلة لحظة بلحظة للزبون (2026-12-31)
   فوق خريطة متابعة الطلب: «🚕 السائق يوصل خلال X دقيقة • Y كم» (حسب الشوارع، يتحدث ويا حركة السائق)،
   بعدين «📍 السائق وصل» و«🚗 باقي X دقيقة للوصول». وزر «⚠️ بلّغ عن مشكلة» يوصل للإدارة.
   يشتغل بصفحتي taxi.html و delivery.html (يقرا نفس سجل الرحلة بـ Firebase). */
(function () {
  'use strict';
  if (window.__haRideLive) return; window.__haRideLive = 1;
  var isDelivery = /delivery\.html/.test(location.pathname);
  var KEY = isDelivery ? 'ha_active_delivery' : 'ha_active_ride';
  var MAP_ID = isDelivery ? 'deliveryPostMap' : 'postMap';
  var WHO = isDelivery ? 'المندوب' : 'السائق';
  var ref = null, curId = null, lastCalc = 0, lastPos = null, chip = null, rep = null;

  function css() {
    if (document.getElementById('haRideLiveCss')) return;
    var s = document.createElement('style'); s.id = 'haRideLiveCss';
    s.textContent = '#haEtaChip{position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:900;background:#fff;color:#0f172a;border-radius:999px;padding:8px 14px;font:800 13.5px inherit;box-shadow:0 4px 16px rgba(15,23,42,.22);white-space:nowrap;display:flex;align-items:center;gap:6px;pointer-events:none}' +
      '#haEtaChip b{color:#047857}#haEtaChip.arr{background:#078a63;color:#fff}#haEtaChip.arr b{color:#fff}' +
      '#haRideReport{position:absolute;bottom:10px;left:10px;z-index:900;border:0;border-radius:999px;padding:7px 12px;background:#fff;color:#b91c1c;font:800 12px inherit;box-shadow:0 3px 12px rgba(0,0,0,.18);cursor:pointer}' +
      '#haRepSheet{position:fixed;inset:0;z-index:10060;background:#0007;display:flex;align-items:flex-end}#haRepSheet>div{background:#fff;width:100%;max-width:640px;margin:auto auto 0;border-radius:20px 20px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom))}' +
      '#haRepSheet h3{margin:0 0 10px;font-size:16px}#haRepSheet .g{display:grid;grid-template-columns:1fr 1fr;gap:8px}#haRepSheet button{padding:11px!important;border-radius:12px!important;border:1px solid #e2e8f0!important;background:#f8fafc!important;color:#0f172a!important;font:700 13px inherit!important}#haRepSheet textarea{width:100%;box-sizing:border-box;margin:10px 0;border:1px solid #e2e8f0;border-radius:12px;padding:10px;font:inherit;min-height:70px}#haRepSheet .go{background:#b91c1c!important;color:#fff!important;border:0!important;width:100%}';
    document.head.appendChild(s);
  }
  function host() { return document.getElementById(MAP_ID); }
  function setChip(html, arrived) {
    var h = host(); if (!h) return; css();
    if (getComputedStyle(h).position === 'static') h.style.position = 'relative';
    if (!chip || !h.contains(chip)) { chip = document.createElement('div'); chip.id = 'haEtaChip'; h.appendChild(chip); }
    chip.className = arrived ? 'arr' : ''; chip.innerHTML = html; chip.hidden = !html;
  }
  function fm(min) { min = Math.max(1, Math.round(min)); return min < 60 ? min + ' دقيقة' : Math.floor(min / 60) + ' س ' + (min % 60) + ' د'; }
  function km(m) { return m < 1000 ? Math.round(m / 10) * 10 + ' م' : (m / 1000).toFixed(1) + ' كم'; }
  function osrm(a, b) {
    return fetch('https://router.project-osrm.org/route/v1/driving/' + a.lng + ',' + a.lat + ';' + b.lng + ',' + b.lat + '?overview=false')
      .then(function (r) { return r.json(); }).then(function (j) { if (j.code !== 'Ok') throw 0; return j.routes[0]; });
  }
  function straight(a, b) { // احتياط بدون نت للطرق: خط مستقيم ×1.3 بسرعة ~28 كم/س
    var R = 6371000, toR = Math.PI / 180, dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    var d = 2 * R * Math.asin(Math.sqrt(x)) * 1.3; return { distance: d, duration: d / (28000 / 3600) };
  }
  function update(ride) {
    if (!ride) return;
    var st = ride.status, dl = ride.driverLocation;
    showReport(['accepted', 'arrived', 'started'].indexOf(st) >= 0);
    if (st === 'searching') { setChip(''); return; }
    if (st === 'arrived') { setChip('📍 ' + WHO + ' <b>وصل</b> — اطلع عليه', true); return; }
    if (st === 'finished' || st === 'cancelled' || st === 'rejected') { setChip(''); showReport(false); return; }
    if (!dl) { if (st === 'accepted') setChip('✅ ' + WHO + ' قبل طلبك وبالطريق'); return; }
    var target = st === 'started' ? ride.destination : ride.pickup; if (!target) return;
    var p = { lat: +dl.lat, lng: +dl.lng };
    var moved = !lastPos || Math.abs(p.lat - lastPos.lat) + Math.abs(p.lng - lastPos.lng) > 0.0004;
    var now = Date.now();
    var est = straight(p, target);
    render(st, est);
    if (moved && now - lastCalc > 12000) {
      lastCalc = now; lastPos = p;
      osrm(p, target).then(function (r) { render(st, r); }).catch(function () {});
    }
  }
  function render(st, r) {
    if (st === 'started') setChip('🚗 باقي <b>' + fm(r.duration / 60) + '</b> للوصول • ' + km(r.distance));
    else setChip((isDelivery ? '🛵 ' : '🚕 ') + WHO + ' يوصل خلال <b>' + fm(r.duration / 60) + '</b> • ' + km(r.distance));
  }
  function showReport(on) {
    var h = host(); if (!h) return; css();
    if (!on) { if (rep) rep.hidden = true; return; }
    if (!rep || !h.contains(rep)) { rep = document.createElement('button'); rep.id = 'haRideReport'; rep.type = 'button'; rep.setAttribute('data-hm-keep', ''); rep.textContent = '⚠️ بلّغ عن مشكلة'; rep.onclick = report; h.appendChild(rep); }
    rep.hidden = false;
  }
  function report() {
    var s = document.createElement('div'); s.id = 'haRepSheet';
    var reasons = ['تأخر كثير', 'السلوك أو الكلام', 'السعر مختلف', 'السيارة مو نفسها', 'سياقة خطرة', 'شي ثاني'];
    s.innerHTML = '<div><h3>⚠️ شنو صار؟</h3><div class="g">' + reasons.map(function (r) { return '<button type="button" data-r="' + r + '">' + r + '</button>'; }).join('') + '</div><textarea id="haRepTx" maxlength="500" placeholder="اكتب التفاصيل (اختياري)"></textarea><button type="button" class="go" id="haRepGo" disabled>إرسال للإدارة</button></div>';
    document.body.appendChild(s);
    var pick = '';
    s.onclick = function (e) {
      if (e.target === s) { s.remove(); return; }
      var b = e.target.closest('[data-r]'); if (b) { pick = b.dataset.r; s.querySelectorAll('[data-r]').forEach(function (x) { x.style.setProperty('border-color', x === b ? '#b91c1c' : '#e2e8f0', 'important'); }); s.querySelector('#haRepGo').disabled = false; }
    };
    s.querySelector('#haRepGo').onclick = function () {
      var btn = this; btn.disabled = true; btn.textContent = 'جاري الإرسال…';
      send(pick, s.querySelector('#haRepTx').value.trim()).then(function () { s.remove(); toast('✅ وصل بلاغك للإدارة، راح نتابعه'); })
        .catch(function () { btn.disabled = false; btn.textContent = 'تعذر الإرسال، جرّب مرة ثانية'; });
    };
  }
  function toast(t) { var d = document.createElement('div'); d.textContent = t; d.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:10070;background:#0f172a;color:#fff;padding:9px 16px;border-radius:999px;font:700 13px inherit'; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3000); }
  function send(reason, details) {
    var KEYA = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
    var tok = null; try { tok = JSON.parse(localStorage.getItem('ha-marketing-auth')).access_token; } catch (e) {}
    if (!tok) return Promise.reject(0);
    return fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_report', {
      method: 'POST', headers: { apikey: KEYA, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_type: isDelivery ? 'delivery_ride' : 'taxi_ride', p_id: String(curId || '') + (window.__haRideDriverSb ? '|' + window.__haRideDriverSb : ''), p_reason: reason, p_details: (details || '') + (window.__haRideDriver ? '\nالسائق: ' + window.__haRideDriver : '') })
    }).then(function (r) { if (!r.ok) throw 0; });
  }
  function watch() {
    var id = localStorage.getItem(KEY);
    if (id === curId) return;
    if (ref) { try { ref.off('value'); } catch (e) {} ref = null; }
    curId = id; lastCalc = 0; lastPos = null; setChip(''); showReport(false);
    if (!id || !window.firebase || !firebase.database) return;
    ref = firebase.database().ref('rides/' + id);
    ref.on('value', function (s) { var r = s.val(); if (r && r.driverSbId) window.__haRideDriverSb = r.driverSbId; if (r && r.driver) window.__haRideDriver = (r.driver.name || '') + ' ' + (r.driver.phone || '') + ' ' + (r.driver.plate || ''); update(r); }, function () {});
  }
  function boot() {
    if (!window.firebase || !firebase.database) return setTimeout(boot, 800);
    var go = function () { try { (window.HA_FirebaseAuth && HA_FirebaseAuth.ready ? HA_FirebaseAuth.ready() : Promise.resolve()).then(watch).catch(watch); } catch (e) { watch(); } };
    go(); setInterval(go, 3000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
