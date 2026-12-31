/* الفني المفضل (2026-12-31): ❤️ على بطاقة الفني بطلباتي، وسطر «فنيّيني المفضلين» فوق الطلبات. */
(function () {
  'use strict';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w', API = 'https://marketing.hakrb.cc/rest/v1/';
  function sess() { try { return JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); } catch (e) { return null; } }
  function req(path, opt) { var s = sess(); if (!s) return Promise.resolve(null); opt = opt || {}; opt.headers = Object.assign({ apikey: KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, opt.headers || {}); return fetch(API + path, opt).then(function (r) { return r.ok ? (r.status === 204 ? true : r.json().catch(function () { return true; })) : null; }).catch(function () { return null; }); }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var favs = new Set();
  var css = document.createElement('style');
  css.textContent = '#svFavs{margin:0 0 12px}#svFavs h4{margin:0 4px 8px;font-size:15px}#svFavs .row{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}#svFavs .row::-webkit-scrollbar{display:none}#svFavs a{flex:none;display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #fde2e2;border-radius:16px;padding:8px 12px;text-decoration:none;color:#0f172a;font-weight:800;font-size:13px}#svFavs a i{font-style:normal;width:32px;height:32px;border-radius:50%;background:#f59e0b;color:#fff;display:grid;place-items:center}';
  document.head.appendChild(css);
  function paint() { document.querySelectorAll('[data-fav]').forEach(function (b) { var on = favs.has(+b.dataset.fav); b.textContent = on ? '❤️' : '🤍'; b.title = on ? 'شيل من المفضلين' : 'احفظ الفني'; }); }
  function list() {
    req('service_favorites?select=provider_id,service_providers(id,name,full_name)&order=created_at.desc&limit=20').then(function (rows) {
      if (!Array.isArray(rows)) return; favs = new Set(rows.map(function (r) { return +r.provider_id; })); paint();
      var host = document.getElementById('box') || document.getElementById('orders'); if (!host) return;
      var el = document.getElementById('svFavs'); if (!rows.length) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('div'); el.id = 'svFavs'; host.parentNode.insertBefore(el, host); }
      el.innerHTML = '<h4>❤️ فنيّيني المفضلين</h4><div class="row">' + rows.map(function (r) { var p = r.service_providers || {}, n = p.name || p.full_name || 'فني'; return '<a href="service-provider.html?id=' + (+r.provider_id) + '" data-hm-keep><i>' + esc(n.charAt(0)) + '</i>' + esc(n) + '</a>'; }).join('') + '</div>';
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fav]'); if (!b) return; e.preventDefault();
    var id = +b.dataset.fav, s = sess(); if (!s || !id) return; var on = !favs.has(id);
    (on ? req('service_favorites', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify({ user_id: s.user.id, provider_id: id }) }) : req('service_favorites?provider_id=eq.' + id + '&user_id=eq.' + s.user.id, { method: 'DELETE' }))
      .then(function (ok) { if (!ok) return; if (on) favs.add(id); else favs.delete(id); paint(); list(); });
  });
  function boot() { list(); var o = document.getElementById('box') || document.getElementById('orders'); if (o) new MutationObserver(paint).observe(o, { childList: true }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
