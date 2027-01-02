/* تصنيف وفرز موحّد (2027-01-02): أي صفحة بيها 3 مجموعات أو أكثر (عناوين أقسام + مربعات/قوائم)
   يطلع فوكها شريط «✨ الكل + اسم كل قسم» وبحث صغير، حتى الواحد يفرز بضغطة.
   يتعرّف على: لوحة الإدارة (.ap-g / .ap-gt)، صفحات .ps-h (مثل الحساب)، أو أي عنصر [data-cat-group] عليه data-cat-title. */
(function () {
  'use strict';
  if (window.__haCatFilter) return; window.__haCatFilter = 1;
  var page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');
  if (/^(index|login|register|verify|j|messages|diary|study|entertainment|games-lobby)$/.test(page)) return;
  var css = '.hcf{position:sticky;top:var(--hcf-top,52px);z-index:40;background:inherit;padding:6px 0 8px;margin:0 0 8px}' +
    '.hcf .hcf-c{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:0 2px}.hcf .hcf-c::-webkit-scrollbar{display:none}' +
    '.hcf button{flex:none;border:1px solid #dbe4ea;background:#fff;border-radius:99px;padding:7px 12px;font:700 12.5px inherit;font-family:inherit;color:#334155;cursor:pointer;white-space:nowrap}' +
    'html body .hcf button{background:#fff!important;color:#334155!important;border:1px solid #dbe4ea!important;box-shadow:none!important;min-height:0!important;width:auto!important}html body .hcf button.on{background:#078a63!important;border-color:#078a63!important;color:#fff!important}' +
    '.hcf input{width:100%;box-sizing:border-box;border:1px solid #dbe4ea;border-radius:12px;padding:9px 12px;font:600 14px inherit;font-family:inherit;margin-top:6px;background:#fff}' +
    'html.dark .hcf button,html.dark .hcf input{background:#15263a;border-color:#243a52;color:#e2e8f0}';
  function groups() {
    var out = [];
    var ap = document.querySelectorAll('.ap-g');
    if (ap.length >= 3) { ap.forEach(function (g) { var t = g.querySelector('.ap-gt'); if (t) out.push({ title: t.textContent.trim(), nodes: [g], tiles: g.querySelectorAll('a,button') }); }); return out; }
    var dg = document.querySelectorAll('[data-cat-group]');
    if (dg.length >= 3) { dg.forEach(function (g) { out.push({ title: g.getAttribute('data-cat-title') || '', nodes: [g], tiles: g.querySelectorAll('a,button') }); }); return out; }
    var hs = /^(account|rewards|sports-center|admin-study-plus)$/.test(page) ? document.querySelectorAll('.ps-h') : [];
    if (hs.length >= 3) {
      hs.forEach(function (h) { var nodes = [h], n = h.nextElementSibling; while (n && !n.classList.contains('ps-h') && !n.classList.contains('hcf')) { nodes.push(n); n = n.nextElementSibling; } var tiles = []; nodes.forEach(function (x) { tiles = tiles.concat([].slice.call(x.querySelectorAll('a,button'))); }); out.push({ title: h.textContent.trim(), nodes: nodes, tiles: tiles }); });
      return out;
    }
    return out;
  }
  function paint(bar) { bar.querySelectorAll('.hcf-c button').forEach(function (b) { var on = b.classList.contains('on'); b.style.setProperty('background', on ? '#078a63' : '#fff', 'important'); b.style.setProperty('color', on ? '#fff' : '#334155', 'important'); b.style.setProperty('border-color', on ? '#078a63' : '#dbe4ea', 'important'); }); }
  window.HACatPaint = paint;
  var built = false;
  function build() {
    if (built) return true;
    var gs = groups(); if (gs.length < 3) return false;
    var first = gs[0].nodes[0], bar = document.createElement('div'); bar.className = 'hcf'; bar.setAttribute('data-hm-keep', '');
    var key = 'ha_cat_' + page, cur = sessionStorage.getItem(key) || '';
    bar.innerHTML = '<div class="hcf-c"><button data-i="" class="on">✨ الكل</button>' + gs.map(function (g, i) { return '<button data-i="' + i + '">' + g.title.replace(/[<>&]/g, '') + '</button>'; }).join('') + '</div>' +
      (gs.reduce(function (n, g) { return n + g.tiles.length; }, 0) > 12 ? '<input type="search" placeholder="🔎 دوّر…">' : '');
    first.parentNode.insertBefore(bar, first);
    var inp = bar.querySelector('input');
    function apply(i) {
      cur = i; sessionStorage.setItem(key, i);
      bar.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.i === String(i)); }); paint(bar);
      gs.forEach(function (g, k) { var show = i === '' || String(k) === String(i); g.nodes.forEach(function (n) { n.style.display = show ? '' : 'none'; }); });
      if (inp) inp.value = '';
      gs.forEach(function (g) { [].forEach.call(g.tiles, function (t) { t.style.display = ''; }); });
    }
    bar.querySelector('.hcf-c').onclick = function (e) { var b = e.target.closest('button'); if (b) { apply(b.dataset.i); window.scrollTo({ top: Math.max(0, bar.getBoundingClientRect().top + scrollY - 60), behavior: 'smooth' }); } };
    if (inp) inp.oninput = function () {
      var q = inp.value.trim();
      bar.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', !q && b.dataset.i === String(cur)); }); paint(bar);
      gs.forEach(function (g, k) {
        var any = false;
        [].forEach.call(g.tiles, function (t) { var ok = !q || t.textContent.indexOf(q) >= 0; t.style.display = ok ? '' : 'none'; if (ok) any = true; });
        var show = q ? any : (cur === '' || String(k) === String(cur));
        g.nodes.forEach(function (n) { n.style.display = show ? '' : 'none'; });
      });
    };
    if (cur !== '' && gs[+cur]) apply(cur); else paint(bar);
    built = true; return true;
  }
  /* وضع المربعات: حاوية [data-cat-tiles] وكل مربع بيها عليه data-cat="اسم التصنيف" */
  function tiles() {
    document.querySelectorAll('[data-cat-tiles]:not([data-cat-done])').forEach(function (box) {
      var items = [].slice.call(box.querySelectorAll('[data-cat]')), cats = [];
      items.forEach(function (t) { var c = t.getAttribute('data-cat'); if (c && cats.indexOf(c) < 0) cats.push(c); });
      if (cats.length < 2) return;
      box.setAttribute('data-cat-done', '1');
      var key = 'ha_catt_' + page + '_' + (box.id || ''), cur = sessionStorage.getItem(key) || '';
      if (cats.indexOf(cur) < 0) cur = '';
      var bar = document.createElement('div'); bar.className = 'hcf hcf-t'; bar.setAttribute('data-hm-keep', '');
      bar.innerHTML = '<div class="hcf-c"><button data-c="">✨ الكل</button>' + cats.map(function (c) { return '<button data-c="' + c.replace(/["<>&]/g, '') + '">' + c.replace(/[<>&]/g, '') + '</button>'; }).join('') + '</div>' +
        (items.length > 12 ? '<input type="search" placeholder="🔎 دوّر…">' : '');
      box.parentNode.insertBefore(bar, box);
      var inp = bar.querySelector('input');
      function apply(c) {
        cur = c; sessionStorage.setItem(key, c); if (inp) inp.value = '';
        bar.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.c === c); }); paint(bar);
        items.forEach(function (t) { t.style.display = !c || t.getAttribute('data-cat') === c ? '' : 'none'; });
      }
      bar.querySelector('.hcf-c').onclick = function (e) { var b = e.target.closest('button'); if (b) apply(b.dataset.c); };
      if (inp) inp.oninput = function () {
        var q = inp.value.trim();
        bar.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', !q && b.dataset.c === cur); }); paint(bar);
        items.forEach(function (t) { t.style.display = (q ? (t.textContent + ' ' + (t.getAttribute('data-name') || '')).indexOf(q) >= 0 : (!cur || t.getAttribute('data-cat') === cur)) ? '' : 'none'; });
      };
      apply(cur);
    });
  }
  function start() {
    tiles(); var mt = new MutationObserver(tiles); mt.observe(document.body, { childList: true, subtree: true }); setTimeout(function () { mt.disconnect(); }, 8000);
    if (build()) return;
    var mo = new MutationObserver(function () { if (build()) mo.disconnect(); });
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 8000);
  }
  var st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
