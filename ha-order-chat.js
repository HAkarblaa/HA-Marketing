/* دردشة الطلب (2026-12-31): بكل طلب أزرار «💬 راسل» و«📞» و«🎥» للطرف الثاني (البائع أو الزبون أو الفني).
   الطرف الثاني ينجاب من السيرفر (ha_order_party) حتى محد يراسل غير صاحب الطلب. */
(function () {
  if (window.__haOrderChat) return; window.__haOrderChat = 1;
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var SEL = [
    ['[data-shop-order]', 'shop', 'shopOrder', 'راسل البائع'],
    ['.card.order[data-seller-order]', 'shop', 'sellerOrder', 'راسل الزبون'],
    ['[data-service-order][data-has-provider="1"]', 'service', 'serviceOrder', 'راسل الفني'],
    ['[data-provider-request][data-provider-source="requests"]:not([data-provider-status="new"]):not([data-provider-status="pending"])', 'service', 'providerRequest', 'راسل الزبون']
  ];
  var css = document.createElement('style');
  css.textContent = '.ha-oc{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}.ha-oc button{border:0;border-radius:12px;height:38px;padding:0 12px;font:800 13px Tahoma,Arial;cursor:pointer;background:#e0f2fe;color:#0369a1}.ha-oc button.c{background:#dcfce7;color:#166534;width:44px;padding:0}.ha-oc button[disabled]{opacity:.6}';
  document.head.appendChild(css);
  function token() { try { return JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null').access_token; } catch (e) { return null; } }
  function party(src, id) {
    var t = token(); if (!t) return Promise.reject(new Error('سجّل دخول'));
    return fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_order_party', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_src: src, p_id: String(id) }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.message || 'تعذر'); return j; }); });
  }
  function go(btn, src, id, start) {
    btn.disabled = true;
    party(src, id).then(function (uid) {
      if (!uid) throw new Error('بعد ماكو طرف ثاني لهذا الطلب');
      var q = 'messages.html?to=' + uid + '&order=' + src + ':' + id + ':' + encodeURIComponent('طلب #' + id) + (start ? '&start=' + start : '');
      location.href = q;
    }).catch(function (e) { alert(e.message || 'تعذر فتح المحادثة'); btn.disabled = false; });
  }
  function scan() {
    SEL.forEach(function (s) {
      document.querySelectorAll(s[0]).forEach(function (card) {
        if (card.querySelector('.ha-oc')) return;
        var id = card.dataset[s[2]]; if (!id) return;
        var box = document.createElement('div'); box.className = 'ha-oc'; box.setAttribute('data-hm-keep', '');
        box.innerHTML = '<button type="button" data-a="">💬 ' + s[3] + '</button><button type="button" class="c" data-a="voice" aria-label="اتصال صوتي">📞</button><button type="button" class="c" data-a="video" aria-label="مكالمة فيديو">🎥</button>';
        box.onclick = function (e) { var b = e.target.closest('button'); if (b) { e.preventDefault(); e.stopPropagation(); go(b, s[1], id, b.dataset.a); } };
        card.appendChild(box);
      });
    });
  }
  var t; new MutationObserver(function () { clearTimeout(t); t = setTimeout(scan, 200); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
})();
