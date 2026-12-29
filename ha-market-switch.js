/* التسوق والبيع: قسم واحد بزرين بالأعلى. المتاجر (shop.html) وبيع وشراء بين الناس (marketplace.html) */
(function () {
  if (window.__haMarketSwitch) return; window.__haMarketSwitch = 1;
  var page = (location.pathname.split('/').pop() || '').toLowerCase();
  var tabs = [['shop.html', '🏪', 'المتاجر'], ['marketplace.html', '🏷️', 'بيع وشراء'], ['rentals.html', '🏠', 'إيجارات']];
  var css = document.createElement('style');
  css.textContent = '#haMarketSwitch{display:flex;gap:4px;margin:8px 12px 10px;padding:4px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 4px 12px rgba(15,23,42,.06);direction:rtl;position:relative;z-index:30;max-width:1180px}' +
    '@media(min-width:901px){#haMarketSwitch{margin:10px auto;width:calc(100% - 56px)}}' +
    '#haMarketSwitch a{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;padding:10px 4px;border-radius:10px;text-decoration:none;font:800 14px Tahoma,Arial,sans-serif;color:#475569}' +
    '#haMarketSwitch a.on{background:linear-gradient(135deg,#f97316,#c2410c);color:#fff;box-shadow:0 4px 10px rgba(234,88,12,.3)}';
  document.head.appendChild(css);
  function put() {
    if (document.getElementById('haMarketSwitch')) return true;
    var anchor = document.getElementById('haTicker') || document.querySelector('.ha-search-wrap,.ha-header,body > header,header');
    if (!anchor) return false;
    var el = document.createElement('nav');
    el.id = 'haMarketSwitch'; el.setAttribute('data-hm-keep', ''); el.setAttribute('aria-label', 'التسوق والبيع');
    el.innerHTML = tabs.map(function (t) { return '<a href="' + t[0] + '"' + (t[0] === page ? ' class="on" aria-current="page"' : '') + '><span>' + t[1] + '</span>' + t[2] + '</a>'; }).join('');
    anchor.insertAdjacentElement('afterend', el);
    return true;
  }
  function go() {
    put();
    // الشريط الإخباري ينضاف بعدين: نخلي الزر تحته
    var n = 0, t = setInterval(function () {
      var tk = document.getElementById('haTicker'), sw = document.getElementById('haMarketSwitch');
      if (tk && sw && tk.nextElementSibling !== sw) tk.insertAdjacentElement('afterend', sw);
      if (++n > 20) clearInterval(t);
    }, 300);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
