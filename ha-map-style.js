/* شكل الخرائط (2026-12-31): اختيار صاحب التطبيق = «نهارية» (كانت ليلية غامقة، تبدلت بنفس اليوم).
   أي طبقة خريطة (OpenStreetMap أو CARTO) تتبدل بخريطة Esri الغامقة + طبقة الأسماء فوقها.
   حتى تغيّر الشكل لكل الصفحات: بدّل BASE و LABELS هنا بس. */
(function () {
  if (window.__haMapStyle) return; window.__haMapStyle = 1;
  var E = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  var BASE = E + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}';
  var LABELS = ''; // الخريطة النهارية بيها الأسماء أصلاً
  var ATTR = 'Tiles &copy; Esri';
  function boot() {
    var L = window.L;
    if (!L || !L.tileLayer) return setTimeout(boot, 50);
    if (L.__haStyled) return; L.__haStyled = true;
    var orig = L.tileLayer;
    L.tileLayer = function (url, opts) {
      if (typeof url === 'string' && /openstreetmap\.org|cartocdn\.com/.test(url)) {
        var o = L.extend({}, opts || {}, { attribution: ATTR, subdomains: 'abc', maxNativeZoom: 18, maxZoom: Math.max(19, (opts && opts.maxZoom) || 19), detectRetina: false });
        var layer = orig.call(L, BASE, o);
        layer.on('add', function () {
          var map = layer._map;
          if (LABELS && map && !map.__haLabels) { map.__haLabels = orig.call(L, LABELS, { maxNativeZoom: 16, maxZoom: o.maxZoom, pane: 'overlayPane', zIndex: 2 }).addTo(map); }
        });
        return layer;
      }
      return orig.apply(L, arguments);
    };
    var css = document.createElement('style');
    css.textContent = '.leaflet-container{background:#e8eef0}.leaflet-overlay-pane img.leaflet-tile{pointer-events:none}';
    document.head.appendChild(css);
  }
  boot();
})();
