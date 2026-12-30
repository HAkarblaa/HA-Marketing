/* مراسلة واتصال داخل التطبيق بين الزبون والسائق (التكسي والتوصيل، 2026-12-31).
   الرحلة تحمل حساب HA للطرفين (customerSbId / driverSbId)، والأزرار تفتح نظام الرسائل:
   💬 رسالة، 📞 اتصال صوتي، 🎥 فيديو. */
(function () {
  if (window.haRideParty) return;
  window.haSbUid = function () { try { return JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null').user.id || ''; } catch (e) { return ''; } };
  var css = document.createElement('style');
  css.textContent = 'html body .ha-rc button.go{background:#e7f6ef!important;color:#066b4d!important}.ha-rc{display:grid;grid-template-columns:1fr 52px 52px;gap:8px;margin:10px 0}.ha-rc button{height:46px;border:0!important;border-radius:14px!important;font:800 14px inherit!important;cursor:pointer;background:#e7f6ef!important;color:#066b4d!important;box-shadow:none!important}.ha-rc button.c{font-size:20px!important;padding:0!important}';
  document.head.appendChild(css);
  var current = '';
  function host(role) {
    if (role === 'driver') { var b = document.getElementById('driverDirectCallBtn'); return b && b.parentElement; }
    return document.querySelector('.post-actions,.delivery-post-actions');
  }
  window.haRideParty = function (uid, label, role) {
    if (!/^[0-9a-f-]{36}$/i.test(uid || '') || uid === window.haSbUid()) return;
    var h = host(role); if (!h) return;
    var box = h.parentElement.querySelector('.ha-rc');
    if (box && current === uid) return;
    current = uid;
    if (!box) { box = document.createElement('div'); box.className = 'ha-rc'; box.setAttribute('data-hm-keep', ''); h.before(box); }
    box.innerHTML = '<button type="button" class="go" data-a="">💬 ' + label + '</button><button type="button" class="c go" data-a="voice" aria-label="اتصال صوتي داخل التطبيق">📞</button><button type="button" class="c go" data-a="video" aria-label="مكالمة فيديو">🎥</button>';
    ['chatDriverBtn', 'deliveryChatBtn'].forEach(function (id) { var o = document.getElementById(id); if (o) o.style.display = 'none'; }); // الدردشة القديمة: بدّلناها بنظام الرسائل
    box.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; e.preventDefault(); location.href = 'messages.html?to=' + uid + (b.dataset.a ? '&start=' + b.dataset.a : ''); };
  };
  // صفحة السائق: الطلب الحالي موجود بمتغير currentRide
  if (/driver\.html$/.test(location.pathname)) setInterval(function () {
    try { if (typeof currentRide !== 'undefined' && currentRide && currentRide.status !== 'searching' && currentRide.customerSbId) window.haRideParty(currentRide.customerSbId, 'راسل الزبون', 'driver'); } catch (e) {}
  }, 1500);
})();
