/* التسوق بشكل جديد (2026-12-31) */
(function () {
  'use strict';
  var file = (location.pathname.split('/').pop() || '').replace('.html', '');
  var cls = { 'shop': 'shp3', 'shop-section': 'shp3-sec', 'shop-business': 'shp3-biz', 'product-details': 'shp3-prod', 'cart': 'shp3-cart' }[file];
  if (!cls) return;
  document.documentElement.classList.add('shp3-on');
  function cart() { try { var c = JSON.parse(localStorage.getItem('ha_cart') || '[]'); if (!Array.isArray(c)) c = c.items || []; var n = 0, t = 0; c.forEach(function (x) { var q = Number(x.qty || x.quantity || 1); n += q; t += q * Number(x.price || x.unit_price || 0); }); return { n: n, t: t }; } catch (e) { return { n: 0, t: 0 }; } }
  function bar() {
    var b = document.getElementById('shp3Bar');
    if (!b) { b = document.createElement('a'); b.id = 'shp3Bar'; b.className = 'shp3-bar'; b.href = 'cart.html'; b.setAttribute('data-hm-keep', ''); document.body.appendChild(b); }
    var c = cart(); b.hidden = !c.n;
    b.innerHTML = '<span>🛒 ' + c.n + ' منتج</span><span>عرض السلة' + (c.t ? ' • ' + c.t.toLocaleString('en-US') + ' د.ع' : '') + '</span>';
  }
  function shopHome() {
    var g = document.getElementById('haShopStoreGroups'); if (!g) return;
    var tidy = function () {
      g.querySelectorAll('.ha-store-category').forEach(function (s) {
        var h = s.querySelector('.ha-store-category-title'); if (!h || h.querySelector('a')) return;
        var a = document.createElement('a'); a.href = 'shop-section.html?section=' + encodeURIComponent(s.dataset.storeSection || ''); a.textContent = 'الكل ‹'; h.appendChild(a);
      });
    };
    tidy(); new MutationObserver(tidy).observe(g, { childList: true });
    if (!document.querySelector('.shp3-add')) {
      var st = document.getElementById('haShopStores'); var add = document.createElement('a'); add.className = 'shp3-add'; add.href = 'seller-registration.html'; add.setAttribute('data-hm-keep', '');
      add.innerHTML = '🏪 عندك محل؟ أضف متجرك بـ HA<span>ابدأ ‹</span>';
      if (st) st.parentNode.insertBefore(add, st.nextSibling);
    }
  }
  function boot() {
    document.body.classList.add(cls);
    if (cls === 'shp3') shopHome();
    if (cls === 'shp3-biz') {
      var sp = document.getElementById('spList'); var lab = function () { if (!sp) return; sp.querySelectorAll('.cart-btn').forEach(function (b) { var t = b.disabled ? 'نفد' : '🛒 أضف'; if (b.textContent.trim() !== t) b.textContent = t; }); sp.querySelectorAll('.product-actions a.btn').forEach(function (a) { if (a.textContent.trim() !== 'التفاصيل') a.textContent = 'التفاصيل'; }); sp.querySelectorAll('.product-info .muted').forEach(function (m) { m.textContent = m.textContent.replace(/\s*—\s*متوفر.*$/, ''); }); };
      if (sp) { lab(); new MutationObserver(lab).observe(sp, { childList: true }); }
      bar(); addEventListener('storage', bar); setInterval(bar, 1500); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
