/* HA Marketing — مربعات «زبائني / موظفيني / حساباتي» بالرئيسية (2026-12-31)
   الشغيل: 👥 زبائني، 👷 موظفيني، 📲 ادعُ زبائن. الموظف: 🏢 شغلي عند فلان. الزبون: 📒 حساباتي. */
(function () {
  'use strict';
  if (window.__haBizHome) return; window.__haBizHome = 1;
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var CK = 'ha_biz_home_v1';
  function auth() { try { var s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s && s.access_token && !s.user.is_anonymous ? s : null; } catch (e) { return null; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function css() {
    if (document.getElementById('haBizCss')) return;
    var s = document.createElement('style'); s.id = 'haBizCss';
    s.textContent = '#haBizTiles{display:flex;gap:6px;flex-wrap:wrap;margin:-12px 16px 6px;padding:18px 10px 10px;border-radius:0 0 20px 20px;background:linear-gradient(135deg,#334155,#475569);position:relative;z-index:0}' +
      '#haBizTiles.solo{margin-top:10px;padding-top:10px;border-radius:16px;background:#fff;border:1px solid #e2e8f0}' +
      '#haBizTiles a{position:relative;flex:1 1 auto;display:flex;align-items:center;justify-content:center;gap:5px;text-decoration:none;background:#ffffff1f;border-radius:999px;padding:7px 10px;color:#fff;font-weight:800;font-size:12px;white-space:nowrap}' +
      '#haBizTiles.solo a{background:#ecfdf5;color:#065f46}#haBizTiles a i{font-style:normal;font-size:15px}#haBizTiles a small{opacity:.8;font-size:10.5px;font-weight:700}' +
      '#haBizTiles .bd{position:absolute;top:-4px;left:-2px;background:#ef4444;color:#fff;border-radius:999px;min-width:16px;height:16px;padding:0 4px;font-size:10px;display:grid;place-items:center}' +
      '#workCard{position:relative;z-index:1}';
    document.head.appendChild(s);
  }
  function paint(d) {
    var box = document.getElementById('haBizTiles');
    var owner = (d.owned || []).length || (d.eligible || []).length, staff = d.staff_of || [], acc = +d.accounts || 0;
    if (!owner && !staff.length && !acc) { if (box) box.remove(); return; }
    css();
    if (!box) {
      box = document.createElement('div'); box.id = 'haBizTiles'; box.setAttribute('data-hm-keep', '');
      var anchor = document.getElementById('workCard');
      if (anchor) anchor.insertAdjacentElement('afterend', box);
      else { var m = document.querySelector('main,.wrap') || document.body; m.insertBefore(box, m.firstChild); }
    }
    var cust = (d.owned || []).reduce(function (m, b) { return m + (+b.customers || 0); }, 0);
    var pend = (d.owned || []).reduce(function (m, b) { return m + (+b.pending_staff || 0); }, 0);
    var tOnly = (d.owned || []).concat(d.eligible || []).every(function (b) { return b.kind === 'teacher'; }), wm = tOnly ? 'طلابي' : 'زبائني', wi = tOnly ? 'ادعُ طلاب' : 'ادعُ زبائن', wo = tOnly ? ' طالب' : ' زبون';
    var h = '';
    if (owner) {
      h += '<a href="my-clients.html"><i>' + (tOnly ? '🎓' : '👥') + '</i>' + wm + (cust ? ' <small>' + cust + '</small>' : '') + '</a>' +
           '<a href="my-staff.html">' + (pend ? '<span class="bd">' + pend + '</span>' : '') + '<i>👷</i>موظفيني</a>' +
           '<a href="my-clients.html?invite=1"><i>📲</i>' + wi + '</a>';
    }
    staff.forEach(function (b) { h += '<a href="my-clients.html?b=' + b.id + '"><i>🏢</i>شغلي عند ' + esc(b.name) + '</a>'; });
    if (acc) h += '<a href="my-accounts.html">' + (+d.due > 0 ? '<span class="bd">!</span>' : '') + '<i>📒</i>حساباتي' + (+d.due > 0 ? ' <small>عليك ' + Math.round(d.due).toLocaleString('en-US') + '</small>' : '') + '</a>';
    box.classList.add('solo');
    box.innerHTML = h;
  }
  function load() {
    var a = auth(); if (!a) return;
    try { var c = JSON.parse(localStorage.getItem(CK) || 'null'); if (c && c.u === a.user.id) paint(c.d); } catch (e) {}
    fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_biz_home', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + a.access_token, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (!d) return; paint(d); try { localStorage.setItem(CK, JSON.stringify({ u: a.user.id, d: d })); } catch (e) {} })
      .catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
