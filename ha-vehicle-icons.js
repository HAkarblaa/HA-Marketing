/* أيقونات السيارات والتكسي (2026-12-31): رسم من فوق، تتدوّر حسب اتجاه السير.
   تبدّل الإيموجي (🚕 🚗 🛵 🛺 🛻 🚚) بالخرائط وبقائمة أنواع السيارات، وتبدّل نقطتي الانطلاق والوصول. */
(function () {
  if (window.HAVehicle) return;
  function car(body, roof, extra) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 72">' +
      '<ellipse cx="20" cy="38" rx="17" ry="31" fill="#000" opacity=".18"/>' +
      '<rect x="4" y="9" width="5" height="12" rx="2" fill="#1f2937"/><rect x="31" y="9" width="5" height="12" rx="2" fill="#1f2937"/>' +
      '<rect x="4" y="48" width="5" height="12" rx="2" fill="#1f2937"/><rect x="31" y="48" width="5" height="12" rx="2" fill="#1f2937"/>' +
      '<rect x="6" y="3" width="28" height="64" rx="11" fill="' + body + '" stroke="rgba(0,0,0,.25)" stroke-width="1"/>' +
      '<path d="M10 22 Q20 16 30 22 L28 30 Q20 27 12 30 Z" fill="#1e293b" opacity=".85"/>' +
      '<path d="M12 52 Q20 55 28 52 L29 58 Q20 62 11 58 Z" fill="#1e293b" opacity=".8"/>' +
      '<rect x="12" y="31" width="16" height="20" rx="4" fill="' + roof + '"/>' +
      '<rect x="9" y="4" width="6" height="3" rx="1.5" fill="#fef9c3"/><rect x="25" y="4" width="6" height="3" rx="1.5" fill="#fef9c3"/>' +
      '<rect x="9" y="64" width="6" height="2.5" rx="1.2" fill="#ef4444"/><rect x="25" y="64" width="6" height="2.5" rx="1.2" fill="#ef4444"/>' +
      (extra || '') + '</svg>';
  }
  var SVG = {
    taxi: car('#facc15', '#fde047', '<rect x="14" y="37" width="12" height="7" rx="1.5" fill="#111827"/><text x="20" y="42.6" font-size="4.6" font-weight="900" text-anchor="middle" fill="#facc15" font-family="Arial">TAXI</text>'),
    car: car('#f8fafc', '#e2e8f0'),
    green: car('#078a63', '#0ea371'),
    vip: car('#111827', '#1f2937', '<rect x="16" y="38" width="8" height="6" rx="1" fill="#d4af37"/>'),
    pickup: car('#e2e8f0', '#cbd5e1', '<rect x="10" y="47" width="20" height="16" rx="2" fill="#94a3b8"/>'),
    tuktuk: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 72"><ellipse cx="20" cy="40" rx="16" ry="27" fill="#000" opacity=".18"/><rect x="17" y="6" width="6" height="10" rx="2" fill="#1f2937"/><rect x="3" y="50" width="6" height="12" rx="2" fill="#1f2937"/><rect x="31" y="50" width="6" height="12" rx="2" fill="#1f2937"/><path d="M14 12 Q20 6 26 12 L33 60 Q20 66 7 60 Z" fill="#16a34a" stroke="rgba(0,0,0,.25)"/><rect x="10" y="30" width="20" height="26" rx="5" fill="#facc15"/><path d="M15 18 L25 18 L27 28 L13 28 Z" fill="#1e293b" opacity=".85"/></svg>',
    bike: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 72"><ellipse cx="20" cy="38" rx="10" ry="30" fill="#000" opacity=".18"/><rect x="17" y="4" width="6" height="14" rx="3" fill="#1f2937"/><rect x="17" y="54" width="6" height="14" rx="3" fill="#1f2937"/><rect x="11" y="16" width="18" height="4" rx="2" fill="#334155"/><rect x="14" y="18" width="12" height="38" rx="6" fill="#ef4444" stroke="rgba(0,0,0,.25)"/><rect x="11" y="38" width="18" height="14" rx="4" fill="#078a63"/><circle cx="20" cy="30" r="5" fill="#f59e0b"/></svg>',
    van: car('#f1f5f9', '#e2e8f0', '<rect x="9" y="26" width="22" height="38" rx="5" fill="#e2e8f0" stroke="#cbd5e1"/>')
  };
  function uri(k) { return 'data:image/svg+xml;utf8,' + encodeURIComponent(SVG[k] || SVG.car); }
  function kindOf(emoji) {
    var e = String(emoji || '');
    if (/🚕|🚖/.test(e)) return 'taxi';
    if (/🛵|🏍|🚲/.test(e)) return 'bike';
    if (/🛺/.test(e)) return 'tuktuk';
    if (/🛻/.test(e)) return 'pickup';
    if (/🚚|🚐|🚛/.test(e)) return 'van';
    if (/🚘/.test(e)) return 'vip';
    if (/🚗|🚙/.test(e)) return 'car';
    return '';
  }
  window.HAVehicle = { svg: SVG, uri: uri, kindOf: kindOf };

  var css = document.createElement('style');
  css.textContent =
    '.hv-veh{width:30px;height:54px;display:block;transform:rotate(var(--hd,0deg));transition:transform .6s ease;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}' +
    '.ha-live-entity.hv-on{background:none!important;border:0!important;box-shadow:none!important;width:42px!important;height:56px!important;display:flex;align-items:center;justify-content:center}' +
    '.ha-live-entity.hv-on::after,.ha-live-entity.hv-on::before{display:none!important}' +
    '.hv-me{width:22px;height:22px;border-radius:50%;background:#2563eb;border:4px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.25),0 2px 6px rgba(0,0,0,.4)}' +
    '.hv-pin{width:30px;height:40px;position:relative}.hv-pin i{position:absolute;left:3px;top:0;width:24px;height:24px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4)}.hv-pin b{position:absolute;left:11px;top:8px;width:8px;height:8px;border-radius:50%;background:#fff}' +
    '.hv-start{width:22px;height:22px;border-radius:50%;background:#078a63;border:5px solid #fff;box-shadow:0 2px 7px rgba(0,0,0,.45)}' +
    '.type .vehicle img.hv-list{width:24px;height:44px;transform:rotate(-90deg);display:block;margin:auto;filter:drop-shadow(0 2px 2px rgba(0,0,0,.25))}';
  (document.head || document.documentElement).appendChild(css);

  // نلف L.divIcon حتى أي أيقونة فيها إيموجي سيارة تتبدل، حتى لو انصنعت قبل ما هذا الملف يشتغل بالصفحة
  function patch() {
    var L = window.L;
    if (!L || !L.divIcon) return false;
    if (L.divIcon.__hv) return true;
    var orig = L.divIcon;
    L.divIcon = function (o) {
      o = o || {};
      var h = String(o.html || '');
      var m = h.match(/<div class="ha-live-entity ([a-z_ ]+)"><span>([^<]*)<\/span><\/div>/);
      if (m) {
        var kind = m[1].trim(), k = kindOf(m[2]);
        if (kind === 'customer') return orig.call(L, L.extend({}, o, { html: '<div class="ha-live-entity customer hv-on"><span class="hv-me"></span></div>', iconSize: [42, 56], iconAnchor: [21, 28] }));
        if (kind === 'destination') return orig.call(L, L.extend({}, o, { html: '<div class="ha-live-entity destination hv-on"><div class="hv-pin"><i style="background:#dc2626"></i><b></b></div></div>', iconSize: [42, 56], iconAnchor: [21, 50] }));
        if (k) return orig.call(L, L.extend({}, o, { html: '<div class="ha-live-entity ' + kind + ' hv-on"><img class="hv-veh" alt="" src="' + uri(k) + '"></div>', iconSize: [42, 56], iconAnchor: [21, 28], popupAnchor: [0, -26] }));
      }
      if (/#ef6c00/.test(h) && /border-radius:50%/.test(h)) return orig.call(L, L.extend({}, o, { html: '<div class="hv-start"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }));
      if (/#2563eb/.test(h) && /rotate\(45deg\)/.test(h)) return orig.call(L, L.extend({}, o, { html: '<div class="hv-pin"><i style="background:#dc2626"></i><b></b></div>', iconSize: [30, 40], iconAnchor: [15, 38] }));
      return orig.apply(L, arguments);
    };
    L.divIcon.__hv = 1;
    return true;
  }
  (function early() { if (!patch()) setTimeout(early, 30); })();
  function listIcons() {
    document.querySelectorAll('.type .vehicle').forEach(function (v) {
      if (v.querySelector('img')) return; var k = kindOf(v.textContent); if (!k) return;
      var name = (v.closest('.type') || {}).dataset ? v.closest('.type').dataset.name || '' : '';
      if (/VIP|مميز/i.test(name)) k = 'vip'; else if (/عادي|عائلي/.test(name)) k = 'car';
      v.textContent = ''; var im = new Image(); im.className = 'hv-list'; im.alt = ''; im.src = uri(k); v.appendChild(im);
    });
  }
  function boot() { patch(); listIcons(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  addEventListener('load', boot);
  setTimeout(boot, 1500);
})();
