/* HA Marketing — شريط أخبار متحرك فوق (مثل القنوات). المحتوى من جدول home_ticker_news،
   والأدمن الرئيسي يغيّره من admin-home-ticker.html. يتحرك من اليسار لليمين مثل القنوات العربية، ويوكف إذا لمسته. */
(function () {
  if (window.__haTicker) return; window.__haTicker = 1;
  var file = (location.pathname.split('/').pop() || 'index.html').toLowerCase().replace(/\.html$/, '');
  if (/^(login|register|forgot-password|verify|admin-panel|notifications-center|messages|chat|ha-calls|index-offline|ha-entertainment-offline|backgammon|bird-game|brick-breaker|car-dodge|car-racing|chess|coin-runner|dama|domino|jumper|level-devil|ludo|penaltie|penalties|piano|snake|sniper-battle|sniper-lobby|stoota|tic-tac-toe|tower-builder|war-game|yugioh|ha-generator|my-generator|taxi|delivery)$/.test(file)) return;
  var URL_ = 'https://marketing.hakrb.cc', KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
  var CACHE = 'ha_ticker_v1';
  var css = document.createElement('style');
  css.textContent =
    '#haTicker{position:relative;z-index:40;display:flex;align-items:stretch;height:36px;margin:8px 12px 10px;border-radius:12px;overflow:hidden;background:linear-gradient(135deg,#087b59,#06946a 55%,#08a974);box-shadow:0 6px 16px rgba(8,120,85,.22);direction:rtl;font:600 14px/36px Tahoma,Arial,sans-serif;max-width:1180px}' +
    '@media(min-width:901px){#haTicker{margin:10px auto 12px;width:calc(100% - 56px)}}' +
    '#haTicker .lbl{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:0 12px;background:linear-gradient(135deg,#dc2626,#b91c1c);color:#fff;font-weight:800;font-size:13px;position:relative;z-index:2;box-shadow:-6px 0 12px rgba(0,0,0,.25)}' +
    '#haTicker .lbl i{width:8px;height:8px;border-radius:50%;background:#fff;animation:haTkBlink 1.2s infinite}' +
    '#haTicker .vp{flex:1;position:relative;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent);mask-image:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent)}' +
    '#haTicker .tr{position:absolute;top:0;right:0;display:flex;white-space:nowrap;will-change:transform;animation:haTkMove var(--d,30s) linear infinite}' +
    '#haTicker:hover .tr,#haTicker.hold .tr{animation-play-state:paused}' +
    '#haTicker .it{color:#fff;padding:0 6px}#haTicker .sep{color:#fbbf24;padding:0 14px;font-size:11px}' +
    '@keyframes haTkMove{from{transform:translateX(calc(-1 * var(--vw,100vw)))}to{transform:translateX(var(--tw,100%))}}' +
    '@keyframes haTkBlink{50%{opacity:.25}}' +
    'html[data-ha-dark] #haTicker{filter:invert(1) hue-rotate(180deg)}';
  document.head.appendChild(css);

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function anchor() {
    var a = document.querySelector('.ha-hm-bar,.ps-top,.ha-search-wrap,.ha-modern-appbar,body > .ha-app > header,.ha-header,header.top,body > header');
    return a;
  }
  function render(items) {
    var old = document.getElementById('haTicker');
    if (!items || !items.length) { if (old) old.remove(); return; }
    var el = old || document.createElement('div');
    el.id = 'haTicker';
    var one = items.map(function (t) { return '<span class="it">' + esc(t) + '</span>'; }).join('<span class="sep">◆</span>') + '<span class="sep">◆</span>';
    el.innerHTML = '<span class="lbl"><i></i>أخبار HA</span><div class="vp"><div class="tr">' + one + '</div></div>';
    if (!old) {
      var a = anchor();
      if (a && a.parentNode) {
        // جوّا الهيدر الكبير نحطه بعد مربع البحث
        if (a.classList.contains('ha-header')) { var sw = document.querySelector('.ha-search-wrap'); if (sw) a = sw; }
        a.parentNode.insertBefore(el, a.nextSibling);
      } else document.body.insertBefore(el, document.body.firstChild);
      el.addEventListener('touchstart', function () { el.classList.add('hold'); }, { passive: true });
      el.addEventListener('touchend', function () { el.classList.remove('hold'); });
    }
    // سرعة ثابتة تقريباً 60 بكسل بالثانية مهما طال النص
    requestAnimationFrame(function () {
      var tr = el.querySelector('.tr'), vp = el.querySelector('.vp');
      var tw = tr.scrollWidth, vw = vp.clientWidth;
      tr.style.setProperty('--vw', vw + 'px');
      tr.style.setProperty('--tw', tw + 'px');
      var d = Math.max(10, (tw + vw) / 60); tr.style.setProperty('--d', d + 's');
      // نبدي والكتابة ظاهرة (مو شريط فاضي أول ما تفتح الصفحة)
      tr.style.animationDelay = (-d * vw / (tw + vw)) + 's';
    });
  }
  function load() {
    try { var c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c && c.items) render(c.items); } catch (e) {}
    fetch(URL_ + '/rest/v1/home_ticker_news?select=text&is_active=eq.true&order=created_at.desc&limit=12', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        if (!rows) return;
        var items = rows.map(function (r) { return String(r.text || '').trim(); }).filter(Boolean);
        try { localStorage.setItem(CACHE, JSON.stringify({ items: items, at: Date.now() })); } catch (e) {}
        render(items);
      }).catch(function () {});
  }
  window.HATicker = { reload: load, preview: render };
  function boot() { if (!document.body) return setTimeout(boot, 50); setTimeout(load, 120); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  setInterval(load, 5 * 60 * 1000);
})();
