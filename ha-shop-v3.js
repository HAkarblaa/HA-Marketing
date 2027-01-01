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

/* 2026-12-31: عروض اليوم + مفتوح/مسدود + وقت التوصيل + محرر الدوام لصاحب المتجر */
(function () {
  'use strict';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w', API = 'https://marketing.hakrb.cc/rest/v1/';
  var file = (location.pathname.split('/').pop() || '').replace('.html', '');
  function tok() { try { return JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null').access_token; } catch (e) { return null; } }
  function get(path) { return fetch(API + path, { headers: { apikey: KEY, Authorization: 'Bearer ' + (tok() || KEY) } }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }); }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var css = document.createElement('style');
  css.textContent = '.sh3-st{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.sh3-st span{border-radius:999px;padding:2px 8px;font:800 11px Tahoma}.sh3-o{background:#dcfce7;color:#166534}.sh3-c{background:#fee2e2;color:#991b1b}.sh3-d{background:#f1f5f9;color:#475569}' +
    '#sh3Offers{margin:12px 0}#sh3Offers h3{font-size:16px;margin:0 4px 8px}#sh3Offers .r{display:flex;gap:10px;overflow-x:auto;scrollbar-width:none;padding-bottom:6px}#sh3Offers .r::-webkit-scrollbar{display:none}#sh3Offers a{flex:0 0 140px;background:#fff;border-radius:16px;overflow:hidden;text-decoration:none;color:#0f172a;box-shadow:0 2px 10px rgba(15,23,42,.07);position:relative}#sh3Offers img{width:100%;height:100px;object-fit:cover;display:block;background:#f8fafc}#sh3Offers .b{padding:6px 8px;font-size:12.5px;font-weight:800}#sh3Offers .b s{color:#94a3b8;font-weight:600;font-size:11px}#sh3Offers .b em{display:block;color:#dc2626;font-style:normal}#sh3Offers .pc{position:absolute;top:6px;right:6px;background:#dc2626;color:#fff;border-radius:999px;padding:2px 7px;font:900 11px Tahoma}' +
    '.sh3-hours{background:#f8fafc;border:1px dashed #cbd5e1;border-radius:14px;padding:10px;margin-top:8px}.sh3-hours b{font-size:13px}.sh3-hours .g{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:6px}.sh3-hours label{font-size:11px;color:#64748b;display:block}.sh3-hours input{width:100%;height:38px;border:1px solid #d6e1ea;border-radius:10px;padding:0 6px;box-sizing:border-box}.sh3-hours button{margin-top:8px;width:100%;height:40px;border:0;border-radius:12px;background:#078a63!important;color:#fff!important;font-weight:900}';
  document.head.appendChild(css);
  function isOpen(b) {
    if (!b.open_time || !b.close_time) return null;
    var now = new Date(), m = now.getHours() * 60 + now.getMinutes();
    var o = +b.open_time.slice(0, 2) * 60 + +b.open_time.slice(3, 5), c = +b.close_time.slice(0, 2) * 60 + +b.close_time.slice(3, 5);
    return o <= c ? (m >= o && m < c) : (m >= o || m < c);
  }
  function hm(t) { var h = +t.slice(0, 2), mm = t.slice(3, 5); var s = h >= 12 ? 'م' : 'ص'; h = h % 12 || 12; return h + (mm !== '00' ? ':' + mm : '') + ' ' + s; }
  function chips(b) {
    var o = isOpen(b), h = '';
    if (o === true) h += '<span class="sh3-o">🟢 مفتوح</span>';
    else if (o === false) h += '<span class="sh3-c">🔴 مسدود • يفتح ' + hm(b.open_time) + '</span>';
    if (b.delivery_minutes) h += '<span class="sh3-d">🛵 ' + b.delivery_minutes + ' د</span>';
    return h ? '<div class="sh3-st">' + h + '</div>' : '';
  }
  var cache = {};
  function decorate(sel, idOf, where) {
    var els = [].slice.call(document.querySelectorAll(sel)).filter(function (e) { return !e.querySelector('.sh3-st'); });
    var ids = els.map(idOf).filter(Boolean); var need = ids.filter(function (i) { return !(i in cache); });
    (need.length ? get('shop_businesses?select=id,open_time,close_time,delivery_minutes&id=in.(' + need.join(',') + ')') : Promise.resolve([])).then(function (rows) {
      (rows || []).forEach(function (r) { cache[r.id] = r; }); need.forEach(function (i) { if (!(i in cache)) cache[i] = {}; });
      els.forEach(function (e) { var b = cache[idOf(e)]; if (!b) return; var h = chips(b); if (!h || e.querySelector('.sh3-st')) return; var w = where(e); if (w) w.insertAdjacentHTML('beforeend', h); });
    });
  }
  function idFromHref(a) { var m = String(a.getAttribute('href') || '').match(/[?&]id=(\d+)/); return m ? m[1] : null; }
  function run() {
    if (file === 'shop') decorate('a.ha-direct-store-card', idFromHref, function (e) { return e.querySelector('.ha-direct-store-body'); });
    if (file === 'shop-section') decorate('#list > a.card', idFromHref, function (e) { return e.querySelector('.body'); });
    if (file === 'shop-business') { var id = (location.search.match(/[?&]id=(\d+)/) || [])[1]; var box = document.querySelector('#box .body'); if (id && box && !box.querySelector('.sh3-st')) get('shop_businesses?select=id,open_time,close_time,delivery_minutes&id=eq.' + id).then(function (r) { if (r && r[0] && !box.querySelector('.sh3-st')) { var h = chips(r[0]); var t = box.querySelector('h1'); if (h && t) t.insertAdjacentHTML('afterend', h); } }); }
    if (file === 'seller-dashboard') sellerHours();
  }
  function offers() {
    var g = document.getElementById('haShopStoreGroups'); if (!g || document.getElementById('sh3Offers')) return;
    get('products?select=id,name,price,discount_price,image_url&is_active=eq.true&discount_price=not.is.null&order=created_at.desc&limit=30').then(function (rows) {
      rows = (rows || []).filter(function (p) { return +p.discount_price > 0 && +p.discount_price < +p.price; }).slice(0, 12);
      if (!rows.length || document.getElementById('sh3Offers')) return;
      var el = document.createElement('div'); el.id = 'sh3Offers';
      el.innerHTML = '<h3>🔥 عروض اليوم</h3><div class="r">' + rows.map(function (p) { var pc = Math.round(100 - p.discount_price / p.price * 100); var img = /^(https?:|data:image)/.test(p.image_url || '') ? p.image_url : ''; return '<a href="product-details.html?id=' + (+p.id) + '" data-hm-keep><span class="pc">-' + pc + '%</span>' + (img ? '<img loading="lazy" alt="" src="' + esc(img) + '">' : '<img alt="">') + '<div class="b">' + esc(p.name) + '<em>' + Number(p.discount_price).toLocaleString('en-US') + ' د.ع <s>' + Number(p.price).toLocaleString('en-US') + '</s></em></div></a>'; }).join('') + '</div>';
      var st = document.getElementById('haShopStores'); (st || g).parentNode.insertBefore(el, st || g);
    });
  }
  function sellerHours() {
    document.querySelectorAll('a[href^="shop-business.html?id="]').forEach(function (a) {
      var card = a.closest('div[class], .card') ; var holder = a.parentNode; if (!holder || holder.parentNode.querySelector('.sh3-hours')) return;
      var id = idFromHref(a); if (!id) return;
      var f = document.createElement('div'); f.className = 'sh3-hours'; f.setAttribute('data-hm-keep', '');
      f.innerHTML = '<b>⏰ الدوام ووقت التوصيل</b><div class="g"><div><label>يفتح</label><input type="time" class="o"></div><div><label>يسد</label><input type="time" class="c"></div><div><label>التوصيل (دقيقة)</label><input type="number" class="m" min="5" max="600" placeholder="30"></div></div><button type="button">حفظ</button>';
      holder.parentNode.insertBefore(f, holder.nextSibling);
      get('shop_businesses?select=open_time,close_time,delivery_minutes&id=eq.' + id).then(function (r) { r = r && r[0]; if (!r) return; if (r.open_time) f.querySelector('.o').value = r.open_time.slice(0, 5); if (r.close_time) f.querySelector('.c').value = r.close_time.slice(0, 5); if (r.delivery_minutes) f.querySelector('.m').value = r.delivery_minutes; });
      f.querySelector('button').onclick = function () {
        var b = this; b.disabled = true; b.textContent = 'جاري الحفظ…';
        fetch(API + 'rpc/ha_shop_set_hours', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + tok(), 'Content-Type': 'application/json' }, body: JSON.stringify({ p_business: +id, p_open: f.querySelector('.o').value || null, p_close: f.querySelector('.c').value || null, p_minutes: +f.querySelector('.m').value || null }) })
          .then(function (r) { return r.ok ? null : r.json().then(function (j) { throw new Error(j.message || 'تعذر الحفظ'); }); })
          .then(function () { b.textContent = '✅ انحفظ'; setTimeout(function () { b.textContent = 'حفظ'; b.disabled = false; }, 1500); })
          .catch(function (e) { alert(e.message); b.textContent = 'حفظ'; b.disabled = false; });
      };
    });
  }
  function boot() {
    run(); if (file === 'shop') offers();
    new MutationObserver(function () { clearTimeout(boot.t); boot.t = setTimeout(function () { run(); if (file === 'shop') offers(); }, 300); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
/* 2027-01-01: فلاتر المتاجر: مفتوح هسة • توصيل سريع • الكل */
(function () {
  'use strict';
  var file = (location.pathname.split('/').pop() || '').replace('.html', '');
  if (file !== 'shop' && file !== 'shop-section') return;
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var sel = file === 'shop' ? 'a.ha-direct-store-card' : '#list > a.card', F = 'all', info = {};
  function idOf(a) { var m = String(a.getAttribute('href') || '').match(/[?&]id=(\d+)/); return m ? m[1] : null; }
  function open(b) { if (!b || !b.open_time || !b.close_time) return null; var d = new Date(), m = d.getHours() * 60 + d.getMinutes(), o = +b.open_time.slice(0, 2) * 60 + +b.open_time.slice(3, 5), c = +b.close_time.slice(0, 2) * 60 + +b.close_time.slice(3, 5); return o <= c ? (m >= o && m < c) : (m >= o || m < c); }
  function apply() {
    var cards = [].slice.call(document.querySelectorAll(sel)), need = cards.map(idOf).filter(function (i) { return i && !(i in info); });
    var p = need.length ? fetch('https://marketing.hakrb.cc/rest/v1/shop_businesses?select=id,open_time,close_time,delivery_minutes&id=in.(' + need.join(',') + ')', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }) : Promise.resolve([]);
    p.then(function (rows) { (rows || []).forEach(function (r) { info[r.id] = r; }); need.forEach(function (i) { if (!(i in info)) info[i] = {}; });
      var shown = 0; cards.forEach(function (a) { var b = info[idOf(a)] || {}, ok = F === 'all' || (F === 'open' && open(b) === true) || (F === 'fast' && b.delivery_minutes && +b.delivery_minutes <= 60); a.style.display = ok ? '' : 'none'; if (ok) shown++; });
      var e = document.getElementById('sh4Empty'); if (e) e.hidden = shown > 0 || F === 'all'; });
  }
  function mount() {
    var first = document.querySelector(sel); if (!first || document.getElementById('sh4Filter')) return !!first;
    var box = document.createElement('div'); box.id = 'sh4Filter'; box.setAttribute('data-hm-keep', '');
    box.style.cssText = 'display:flex;gap:6px;overflow-x:auto;margin:8px 0;scrollbar-width:none';
    box.innerHTML = [['all', 'كل المتاجر'], ['open', '🟢 مفتوح هسة'], ['fast', '🛵 توصيل خلال ساعة']].map(function (x) { return '<button type="button" data-f="' + x[0] + '" style="flex:none;border:1px solid #e2e8f0;background:' + (x[0] === F ? '#078a63' : '#fff') + ';color:' + (x[0] === F ? '#fff' : '#334155') + ';border-radius:99px;padding:7px 12px;font:800 12.5px inherit">' + x[1] + '</button>'; }).join('') + '<span id="sh4Empty" hidden style="align-self:center;color:#64748b;font-size:12px">ماكو متاجر بهذا الفلتر</span>';
    var host = file === 'shop' ? (document.getElementById('haShopStoreGroups') || first.parentNode) : document.getElementById('list');
    host.parentNode.insertBefore(box, host);
    box.addEventListener('click', function (e) { var b = e.target.closest('[data-f]'); if (!b) return; F = b.dataset.f; box.querySelectorAll('[data-f]').forEach(function (x) { var on = x === b; x.style.background = on ? '#078a63' : '#fff'; x.style.color = on ? '#fff' : '#334155'; }); apply(); });
    return true;
  }
  var t = 0, iv = setInterval(function () { if (mount() || ++t > 60) clearInterval(iv); }, 300);
  var db; new MutationObserver(function () { if (F === 'all') return; clearTimeout(db); db = setTimeout(apply, 400); }).observe(document.documentElement, { childList: true, subtree: true });
})();
