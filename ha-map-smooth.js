/* حركة السائق على الخريطة (2026-12-30):
   - السيارة تتحرك بنعومة بدل ما تقفز من مكان لمكان، ويمها سهم يبين اتجاهها
   - شريط فوك الخريطة: كم يبعد السائق، تقريباً شكد يوصل، وآخر تحديث
   - زر 🎯 يخلي الخريطة تتبع السيارة
   يشتغل على أي ماركر أيقونته "ha-live-entity driver" (cargo.html و driver.html). */
(function () {
  if (window.__haMapSmooth) return; window.__haMapSmooth = 1;

  function boot() {
    var L = window.L;
    if (!L || !L.Marker) return setTimeout(boot, 300);
    if (L.Marker.prototype.__haSmooth) return;
    L.Marker.prototype.__haSmooth = true;

    var css = document.createElement('style');
    css.textContent =
      '.ha-live-entity.driver{position:relative}' +
      '.ha-live-entity.driver::before{content:"";position:absolute;left:50%;top:50%;width:0;height:0;margin:-34px 0 0 -7px;border:7px solid transparent;border-bottom:12px solid #078a63;transform-origin:7px 34px;transform:rotate(var(--hd,0deg));opacity:var(--hdo,0);transition:transform .6s ease,opacity .3s;filter:drop-shadow(0 1px 1px #0005)}' +
      '.ha-trk{position:absolute;top:10px;right:10px;left:56px;z-index:800;display:flex;gap:6px;align-items:center;flex-wrap:wrap;direction:rtl;pointer-events:none}' +
      '.ha-trk .c{background:#fff;border-radius:999px;padding:6px 11px;font:800 13px Tahoma,Arial,sans-serif;color:#0f172a;box-shadow:0 4px 12px #0f172a26;white-space:nowrap}' +
      '.ha-trk .c.eta{background:#078a63;color:#fff}.ha-trk .c.old{background:#fef3c7;color:#92400e}' +
      '.ha-follow{position:absolute;bottom:14px;left:10px;z-index:800;width:44px;height:44px;border-radius:50%;border:0;background:#fff;box-shadow:0 4px 12px #0f172a33;font-size:20px;cursor:pointer}' +
      '.ha-follow.on{background:#078a63;box-shadow:0 0 0 3px #078a6355}';
    document.head.appendChild(css);

    var isDriver = function (m) { var o = m.options && m.options.icon && m.options.icon.options; return !!(o && /ha-live-entity driver/.test(o.html || '')); };
    var rad = Math.PI / 180;
    function bearing(a, b) {
      var y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
      var x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
      return (Math.atan2(y, x) / rad + 360) % 360;
    }
    var orig = L.Marker.prototype.setLatLng;
    L.Marker.prototype.setLatLng = function (ll) {
      var to = L.latLng(ll);
      if (!isDriver(this) || !this._map || !this._latlng) { orig.call(this, to); if (isDriver(this)) track(this); return this; }
      var from = this._latlng, d = from.distanceTo(to);
      if (d < 0.5) return this;
      var self = this;
      if (d > 3 && this._icon) {
        this._icon.style.setProperty('--hd', bearing(from, to).toFixed(0) + 'deg');
        this._icon.style.setProperty('--hdo', '1');
      }
      cancelAnimationFrame(this.__haRaf);
      if (d > 3000) { orig.call(this, to); track(this); return this; } // قفزة كبيرة: بدون حركة
      var now = Date.now(), gap = this.__haLast ? now - this.__haLast : 1500;
      this.__haLast = now;
      var dur = Math.max(400, Math.min(2500, gap * 0.9));
      this.__haTarget = to;
      var seq = this.__haSeq = (this.__haSeq || 0) + 1;
      // 2026-12-31: السيارة تمشي على الشوارع (طريق OSRM بين النقطتين)، وإذا ما وصل الطريق تمشي خط مستقيم
      roadPath(from, to, d, function (path) {
        if (seq !== self.__haSeq) return; // وصل موقع أحدث
        animate(self, path || [from, to], dur);
      });
      return this;
    };

    function animate(m, path, dur) {
      var segs = [], total = 0;
      for (var i = 1; i < path.length; i++) { var l = path[i - 1].distanceTo(path[i]); segs.push(l); total += l; }
      if (!total) { orig.call(m, path[path.length - 1]); track(m); return; }
      var t0 = performance.now(), lastHd = null;
      (function step(t) {
        var k = Math.min(1, (t - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        var dist = total * e, j = 0;
        while (j < segs.length - 1 && dist > segs[j]) { dist -= segs[j]; j++; }
        var a = path[j], b = path[j + 1], f = segs[j] ? Math.min(1, dist / segs[j]) : 1;
        orig.call(m, L.latLng(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f));
        if (m._icon && segs[j] > 2) { var hd = bearing(a, b).toFixed(0); if (hd !== lastHd) { m._icon.style.setProperty('--hd', hd + 'deg'); lastHd = hd; } }
        if (k < 1) m.__haRaf = requestAnimationFrame(step); else track(m);
      })(t0);
    }

    var lastAsk = 0, busy = false;
    function roadPath(from, to, d, cb) {
      // نسأل عن الطريق بس إذا الحركة أكثر من 20 م، ومو أكثر من مرة كل 3 ثواني
      if (d < 20 || d > 2500 || busy || Date.now() - lastAsk < 3000 || !window.fetch) return cb(null);
      lastAsk = Date.now(); busy = true;
      var done = false, timer = setTimeout(function () { if (!done) { done = true; busy = false; cb(null); } }, 2500);
      fetch('https://router.project-osrm.org/route/v1/driving/' + from.lng + ',' + from.lat + ';' + to.lng + ',' + to.lat + '?overview=full&geometries=geojson')
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (done) return; done = true; clearTimeout(timer); busy = false;
          var c = j && j.routes && j.routes[0] && j.routes[0].geometry && j.routes[0].geometry.coordinates;
          var len = j && j.routes && j.routes[0] && j.routes[0].distance;
          // نرفض الطريق إذا طويل بشكل غريب (مثلاً لفّة كاملة بسبب خطأ GPS)
          if (!c || c.length < 2 || !len || len > d * 2.5 + 60) return cb(null);
          var path = c.map(function (p) { return L.latLng(p[1], p[0]); });
          path.unshift(from);
          cb(path);
        })
        .catch(function () { if (!done) { done = true; clearTimeout(timer); busy = false; cb(null); } });
    }

    // ── الشريط والمتابعة ──
    function goal(map, drv) {
      var pts = [];
      map.eachLayer(function (l) {
        var o = l.options && l.options.icon && l.options.icon.options;
        var m = o && /ha-live-entity (customer|goods|destination)/.exec(o.html || '');
        if (m && l.getLatLng && l !== drv) pts.push({ k: m[1], ll: l.getLatLng() });
      });
      if (!pts.length) return null;
      // أول نقطة الاستلام (زبون/أغراض)، وإذا وصلها السائق نحسب للوجهة
      var pick = pts.filter(function (p) { return p.k !== 'destination'; })[0];
      var dest = pts.filter(function (p) { return p.k === 'destination'; })[0];
      var here = drv.__haTarget || drv.getLatLng();
      if (pick && (!dest || here.distanceTo(pick.ll) > 80 && !drv.__haPicked)) return pick;
      if (pick && here.distanceTo(pick.ll) <= 80) drv.__haPicked = true;
      return dest || pick;
    }
    function fmtKm(m) { return m < 1000 ? Math.round(m / 10) * 10 + ' م' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' كم'; }
    function track(drv) {
      var map = drv._map; if (!map) return;
      var box = map.getContainer();
      if (!box.__haTrk) {
        var bar = document.createElement('div'); bar.className = 'ha-trk'; box.appendChild(bar);
        var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'ha-follow on'; btn.title = 'تتبع السيارة'; btn.textContent = '🎯';
        btn.onclick = function (e) { e.stopPropagation(); box.__haFollow = !box.__haFollow; btn.classList.toggle('on', box.__haFollow); if (box.__haFollow && box.__haDrv) map.panTo(box.__haDrv.getLatLng()); };
        L.DomEvent.disableClickPropagation(btn);
        box.appendChild(btn);
        box.__haFollow = true;
        map.on('dragstart', function () { box.__haFollow = false; btn.classList.remove('on'); });
        box.__haTrk = bar;
        setInterval(function () { paint(box); }, 5000);
      }
      box.__haDrv = drv; box.__haSeen = Date.now();
      var p = drv.__haTarget || drv.getLatLng();
      if (box.__haFollow && !map.getBounds().pad(-0.25).contains(p)) map.panTo(p, { animate: true, duration: 0.8 });
      paint(box);
    }
    function paint(box) {
      var drv = box.__haDrv, bar = box.__haTrk; if (!drv || !bar || !drv._map) return;
      var g = goal(drv._map, drv), here = drv.__haTarget || drv.getLatLng(), html = '';
      if (g) {
        var d = here.distanceTo(g.ll) * 1.3; // الطرق مو خط مستقيم
        var min = Math.max(1, Math.round(d / 8.3 / 60)); // ~30 كم/س داخل المدينة
        var to = g.k === 'destination' ? 'للوجهة' : g.k === 'goods' ? 'لمكان الاستلام' : 'إلك';
        html += d < 120 ? '<span class="c eta">📍 السائق وصل ' + to + '</span>' : '<span class="c eta">🚗 ' + fmtKm(d) + ' ' + to + ' • ~' + min + ' دقيقة</span>';
      }
      var age = Math.round((Date.now() - (box.__haSeen || Date.now())) / 1000);
      html += age > 60 ? '<span class="c old">⚠️ آخر تحديث قبل ' + Math.round(age / 60) + ' دقيقة</span>' : '<span class="c">🟢 مباشر</span>';
      bar.innerHTML = html;
    }
  }
  boot();
})();
