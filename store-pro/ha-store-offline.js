/* حسابات متجري بدون نت (2027-01-02): شريط حالة النت + تنبيه الفواتير الي انحفظت وقت انقطاع النت.
   البرنامج الأصلي يحفظ فاتورة البيع بدون نت «معلّقة» (origin offline) وما ينقص المخزن لحد ما تنعتمد بالنت،
   والموظف (الكاشير) عمليّاته تنحفظ وتنرسل وحدها. هنا نخلي الحالة واضحة ونذكّر بالاعتماد من يرجع النت. */
(function () {
  'use strict';
  function pending() {
    try { var P = window.HAStorePro; if (!P || !P.allowed || !P.allowed()) return 0; return (P.reviews() || []).filter(function (r) { return r.status === 'pending' && r.origin === 'offline'; }).length; } catch (_) { return 0; }
  }
  function bar() {
    var b = document.getElementById('spNet');
    if (!b) { b = document.createElement('div'); b.id = 'spNet'; b.style.cssText = 'position:sticky;top:0;z-index:2000;display:none;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;font:700 13px inherit;font-family:inherit;direction:rtl'; document.body.prepend(b); }
    var n = pending(), staff = document.body.classList.contains('ha-staff-mode');
    if (!navigator.onLine) {
      b.style.display = 'flex'; b.style.background = '#fee2e2'; b.style.color = '#991b1b';
      b.innerHTML = '<span>🔴 بدون نت — ' + (staff ? 'عملياتك تنحفظ وتنرسل من يرجع النت' : 'فواتير البيع تنحفظ معلّقة وما تنقص المخزن لحد ما تنعتمد') + '</span>' + (n ? '<b style="background:#fff;border-radius:99px;padding:1px 9px;white-space:nowrap">⏳ ' + n + '</b>' : '');
      return;
    }
    if (n) {
      b.style.display = 'flex'; b.style.background = '#fef3c7'; b.style.color = '#92400e';
      b.innerHTML = '<span>🧾 ' + n + ' فاتورة من وقت انقطاع النت تنتظر الاعتماد</span><button type="button" data-invoice-review-open style="border:0;border-radius:99px;padding:5px 12px;background:#f59e0b;color:#fff;font:800 12.5px inherit;font-family:inherit;cursor:pointer">اعتمدها ←</button>';
      return;
    }
    b.style.display = 'none';
  }
  addEventListener('online', function () { setTimeout(bar, 800); setTimeout(bar, 4000); });
  addEventListener('offline', bar);
  setInterval(bar, 15000);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(bar, 1500); }); else setTimeout(bar, 1500);
  window.HAStoreNet = bar;
})();
