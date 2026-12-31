/* التكسي والتوصيل (2026-12-31): زر الطلب يبين النوع والسعر، والأزرار أقصر. */
(function () {
  function sync() {
    var t = document.querySelector('#vehicleStep .type.selected'), o = document.getElementById('order');
    if (!t || !o || o.dataset.busy) return;
    var p = (t.querySelector('.price') || {}).textContent || '';
    var n = t.dataset.name || '';
    if (p && p !== '—') { var txt = 'اطلب ' + n + ' • ' + p; if (o.textContent !== txt) o.textContent = txt; }
  }
  function tidy() {
    var x = document.getElementById('extraOptionsBtn'); if (x && x.textContent.indexOf('خيارات إضافية') > -1) x.textContent = '⚙️ خيارات';
    var c = document.getElementById('callDriverBtn'); if (c) c.textContent = '📞 اتصال';
    var w = document.getElementById('whatsappDriverBtn'); if (w) w.textContent = '🟢 واتساب';
    var m = document.getElementById('chatDriverBtn'); if (m) m.textContent = '💬 رسالة';
    var s = document.querySelector('#searchingBox .status-sub'); if (s) s.textContent = 'عادةً أقل من دقيقة';
  }
  function boot() {
    tidy(); sync();
    var vs = document.getElementById('vehicleStep');
    if (vs) new MutationObserver(sync).observe(vs, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
