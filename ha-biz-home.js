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
    s.textContent = '#haBizTiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 16px 4px}' +
      '#haBizTiles a{position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;text-decoration:none;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:11px 4px;color:#0f172a;font-weight:800;font-size:12.5px;box-shadow:0 2px 8px #0f172a0a}' +
      '#haBizTiles a i{font-style:normal;font-size:22px}#haBizTiles a small{color:#64748b;font-size:10.5px;font-weight:700}' +
      '#haBizTiles a.w{grid-column:1/-1;flex-direction:row;justify-content:flex-start;gap:10px;padding:11px 14px;text-align:right}#haBizTiles a.w small{display:block}' +
      '#haBizTiles .bd{position:absolute;top:6px;left:6px;background:#ef4444;color:#fff;border-radius:999px;min-width:18px;height:18px;padding:0 5px;font-size:10.5px;display:grid;place-items:center}';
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
      h += '<a href="my-clients.html"><i>' + (tOnly ? '🎓' : '👥') + '</i>' + wm + '<small>' + (cust ? cust + wo : 'ابدي ادعُ') + '</small></a>' +
           '<a href="my-staff.html">' + (pend ? '<span class="bd">' + pend + '</span>' : '') + '<i>👷</i>موظفيني<small>' + (pend ? pend + ' ينتظر' : 'ضيف موظف') + '</small></a>' +
           '<a href="my-clients.html?invite=1"><i>📲</i>' + wi + '<small>رابط + QR</small></a>';
    }
    staff.forEach(function (b) { h += '<a class="w" href="my-clients.html?b=' + b.id + '"><i>🏢</i><span>شغلي عند ' + esc(b.name) + '<small>' + esc(b.title || 'موظف') + '</small></span></a>'; });
    if (acc) h += '<a class="w" href="my-accounts.html">' + (+d.due > 0 ? '<span class="bd">!</span>' : '') + '<i>📒</i><span>حساباتي<small>' + acc + (acc === 1 ? ' محل/سايق' : ' محلات وسواق') + (+d.due > 0 ? ' • عليك ' + Math.round(d.due).toLocaleString('en-US') + ' د.ع' : '') + '</small></span></a>';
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
