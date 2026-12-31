/* HA Marketing — وضوح الكتابة بكل الصفحات (2026-12-31)
   يفحص كل كتابة ويا لون الخلفية اللي وراها (حتى التدرّج اللوني). اذا الفرق قليل وما تنقرا،
   يخليها بيضة على الخلفيات الغامقة أو غامقة على الفاتحة. ما يلمس الصور والخرائط والألعاب. */
(function () {
  'use strict';
  if (window.__haContrast) return; window.__haContrast = 1;
  var file = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');
  if (/^(messages|ludo|chess|domino|dama|xo|tic-tac-toe|penalties|penalties-3d|snake|bird-game|brick-breaker|car-dodge|car-racing|coin-runner|backgammon|open-file|study-view|image-print)$/.test(file)) return;

  function parse(c) {
    var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null;
    var p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function lum(c) {
    function ch(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function mix(top, under) { var a = top.a; return { r: top.r * a + under.r * (1 - a), g: top.g * a + under.g * (1 - a), b: top.b * a + under.b * (1 - a), a: 1 }; }

  var cache = new WeakMap();
  // لون الخلفية الفعلي ورا العنصر. null = صورة/شي ما نعرفه (نتركه)
  function bgOf(el) {
    var stack = [];
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (cache.has(e)) { var c0 = cache.get(e); if (c0 === null) return null; return stack.reduceRight(function (u, t) { return mix(t, u); }, c0); }
      var cs = getComputedStyle(e);
      var img = cs.backgroundImage;
      if (img && img !== 'none') {
        if (/url\(/.test(img)) { cache.set(e, null); return null; }
        var g = img.match(/rgba?\([^)]+\)/g);
        if (g && g.length) {
          // معدل ألوان التدرّج
          var cols = g.map(parse).filter(Boolean), avg = { r: 0, g: 0, b: 0, a: 0 };
          cols.forEach(function (c) { avg.r += c.r; avg.g += c.g; avg.b += c.b; avg.a += c.a; });
          avg.r /= cols.length; avg.g /= cols.length; avg.b /= cols.length; avg.a /= cols.length;
          if (avg.a > 0.6) { avg.a = 1; cache.set(e, avg); return stack.reduceRight(function (u, t) { return mix(t, u); }, avg); }
        }
      }
      var bc = parse(cs.backgroundColor);
      if (bc && bc.a > 0) {
        if (bc.a >= 0.99) { cache.set(e, bc); return stack.reduceRight(function (u, t) { return mix(t, u); }, bc); }
        stack.push(bc);
      }
    }
    var white = { r: 255, g: 255, b: 255, a: 1 };
    return stack.reduceRight(function (u, t) { return mix(t, u); }, white);
  }

  var SKIP = 'svg,canvas,video,img,iframe,input,textarea,select,option,.leaflet-container,[data-contrast-skip],#haAccountGate,.ha-top-ticker,#haTopTicker,code,pre';
  var touched = [];
  var DARK = { r: 15, g: 23, b: 42, a: 1 }, WHITE = { r: 255, g: 255, b: 255, a: 1 };
  function hasText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim().length > 0) return true;
    return false;
  }
  // كرت بيه صورة كبيرة (الكتابة فوق الصورة): ما نعرف لونها، نتركها
  function overImage(el) {
    for (var e = el.parentElement, k = 0; e && k < 3; e = e.parentElement, k++) {
      var r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
      var im = e.querySelectorAll('img,picture,video,canvas');
      for (var i = 0; i < im.length; i++) { var q = im[i].getBoundingClientRect(); if (q.width * q.height >= 0.45 * r.width * r.height) return true; }
      var cs = getComputedStyle(e, '::before'); if (cs && cs.backgroundImage && cs.backgroundImage !== 'none' && cs.content !== 'none') return true;
      cs = getComputedStyle(e, '::after'); if (cs && cs.backgroundImage && cs.backgroundImage !== 'none' && cs.content !== 'none') return true;
    }
    return false;
  }
  function fix(el) {
    if (el.__haCt) return; el.__haCt = 1;
    if (el.closest(SKIP)) return;
    var cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    var fg = parse(cs.color); if (!fg) return;
    var bg = bgOf(el); if (!bg) return;
    var op = parseFloat(cs.opacity) || 1;
    var eff = mix({ r: fg.r, g: fg.g, b: fg.b, a: (fg.a == null ? 1 : fg.a) * op }, bg);
    var big = parseFloat(cs.fontSize) >= 18 || (parseFloat(cs.fontSize) >= 14 && +cs.fontWeight >= 700);
    if (ratio(eff, bg) >= (big ? 3 : 3.6)) return;
    var toWhite = ratio(WHITE, bg) >= ratio(DARK, bg);
    if (overImage(el)) return;
    touched.push(el);
    el.style.setProperty('color', toWhite ? (lum(bg) < 0.12 ? '#ffffff' : 'rgba(255,255,255,.96)') : '#0f172a', 'important');
    if (op < 1) el.style.setProperty('opacity', '1', 'important');
    if (toWhite && lum(bg) > 0.18) el.style.setProperty('text-shadow', '0 1px 2px rgba(0,0,0,.28)', 'important');
  }
  function run(root) {
    var all = (root || document.body).querySelectorAll('*'), n = 0;
    for (var i = 0; i < all.length && n < 4000; i++) { var el = all[i]; if (!el.__haCt && hasText(el)) { n++; fix(el); } }
  }
  var t = null;
  function soon() { clearTimeout(t); t = setTimeout(function () { cache = new WeakMap(); run(); }, 400); }
  function boot() {
    setTimeout(run, 600); setTimeout(soon, 2200);
    // الوضع الليلي يغيّر الألوان: نرجّع اللي غيّرناه ونعيد الفحص
    try { new MutationObserver(function () { touched.splice(0).forEach(function (e) { e.style.removeProperty('color'); e.style.removeProperty('opacity'); e.style.removeProperty('text-shadow'); }); document.querySelectorAll('*').forEach(function (e) { e.__haCt = 0; }); soon(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] }); } catch (e) {}
    try { new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) return soon(); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
