/* HA Marketing — توحيد شكل كل الصفحات:
   - شريط علوي واحد صغير بالصفحات الداخلية (رجوع + اسم الصفحة + الرئيسية) بدل الأشرطة المتراكمة
   - أزرار وحقول ونصوص بنفس الألوان (أخضر HA)
   الألعاب والرسائل وتسجيل الدخول ما تتغير. التنسيق بـ ha-ui-unified.css (قسم HARMONY). */
(function () {
  if (window.__haHm) return; window.__haHm = 1;
  var file = (location.pathname.split('/').pop() || 'index.html').toLowerCase().replace(/\.html$/, '');
  var NOBAR = /^(login|register|forgot-password|verify|coming-soon)$/.test(file);
  var SKIP = /^(index|login|index-.*|messages|chat|ha-calls|ha-entertainment-offline|games-lobby|games-daily|games-league|tournaments|game-center|games|games-hub|games-ranking|game-leaderboard|backgammon|bird-game|brick-breaker|car-dodge|car-racing|chess|coin-runner|dama|domino|jumper|level-devil|ludo|penaltie|penalties|piano|snake|sniper-battle|sniper-lobby|stoota|tic-tac-toe|tower-builder|war-game|yugioh|ha-generator)$/;
  if (SKIP.test(file)) return;
  var root = document.documentElement;
  root.classList.add('ha-hm');

  var NAV = /^[\s←→⟵⟶➜➔⬅➡↩↪🏠⌂«»‹›<>|•·]*(رجوع|الرجوع|ارجع|عودة|العودة|دراسة|ترفيه|العودة للرئيسية|العودة إلى الرئيسية|الرئيسية|الصفحة الرئيسية|الدراسة|الترفيه|الخدمات|التسوق|الأقسام|الدورات|الرياضة|الدينية|الأخبار|النقل|back|home)?[\s←→⟵⟶➜➔⬅➡↩↪🏠⌂«»‹›<>|•·]*$/i;
  var txt = function (el) { return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim(); };
  var isNavLink = function (a) { var t = txt(a); return (a.matches('a[href],button') && NAV.test(t) && t.length <= 30) || a.matches('a.back,a.home,.back-btn,.home-btn,[data-back]'); };
  // النص اللي بالعنصر بدون روابط الرجوع/الرئيسية
  function restText(el) {
    var c = el.cloneNode(true);
    c.querySelectorAll('a,button').forEach(function (a) { if (NAV.test(txt(a)) && txt(a).length <= 30) a.remove(); });
    var out = [], w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); while (w.nextNode()) out.push(w.currentNode.nodeValue);
    return out.join(' ').replace(/\s+/g, ' ').trim();
  }
  function colored(el) {
    var cs = getComputedStyle(el);
    if (cs.backgroundImage && cs.backgroundImage !== 'none' && /gradient/.test(cs.backgroundImage)) return true;
    var m = cs.backgroundColor.match(/[\d.]+/g); if (!m) return false;
    var a = m[3] === undefined ? 1 : +m[3]; if (a < .5) return false;
    var r = +m[0], g = +m[1], b = +m[2]; return Math.max(r, g, b) - Math.min(r, g, b) > 40;
  }

  function buildBar() {
    if (NOBAR) return;
    if (document.querySelector('.ha-header,.ps-top,.ha-hm-bar')) {
      root.classList.add(document.querySelector('.ha-header') ? 'ha-hm-hub' : 'ha-hm-ps');
      return;
    }
    root.classList.add('ha-hm-inner');
    var title = '', back = '';
    var fam = document.querySelector('.ha-family-strip');
    if (fam) {
      var fb = fam.querySelector('b'); if (fb) title = txt(fb);
      var fa = fam.querySelector('a[href]'); if (fa) back = fa.getAttribute('href');
    }
    // أشرطة الرجوع/الرئيسية المكررة داخل الصفحة
    var tops = [], scanned = new Set();
    document.querySelectorAll('body a[href], body button').forEach(function (a) {
      if (a.querySelector('img,canvas,video') || a.getBoundingClientRect().height > 58) return;
      if (!isNavLink(a) || a.closest('#haNav,.ha-hm-bar,.ha-family-strip,.ha-global-shell,.ha-modern-appbar,.ha-modern-bottomnav,nav.ha-bottom')) return;
      var r = a.getBoundingClientRect(); if (r.top + scrollY > 700) return;
      if (!back && a.matches('a[href]') && !/index\.html$/.test(a.getAttribute('href')) && /رجوع|الرجوع|عودة|←|→|الدراسة|الترفيه|الخدمات|الدورات/.test(txt(a)) && !/رئيسية/.test(txt(a))) back = a.getAttribute('href');
      // نصعد لأكبر عنصر بيه بس روابط رجوع
      var el = a, p = a.parentElement;
      while (p && p !== document.body && !p.matches('main,.wrap,.container,.page,.app') && !scanned.has(p)) {
        if (restText(p) !== '' || p.querySelector('input,select,textarea,img,svg:not(a svg),canvas,video')) break;
        el = p; p = p.parentElement;
      }
      scanned.add(el);
      // شريط عنوان ملوّن قصير فوق (سهم + عنوان + رئيسية)
      if (p && p !== document.body && !scanned.has(p)) {
        var pr = p.getBoundingClientRect(), rt = restText(p);
        if (pr.top + scrollY < 520 && pr.height < 130 && rt.length > 0 && rt.length <= 48 && !p.querySelector('input,select,textarea') && (colored(p) || p.matches('header,.top,.topbar,.page-head,.head,.appbar,.hero-top'))) {
          if (!title) title = rt.replace(/^[^\p{L}\p{N}]+/u, '');
          tops.push(p); scanned.add(p); return;
        }
      }
      tops.push(el);
    });
    tops.forEach(function (e) { e.classList.add('ha-hm-dup'); });
    if (!title) { var h = document.querySelector('main h1, .wrap h1, .container h1, h1'); if (h && txt(h).length < 50) title = txt(h); }
    if (!title) title = (document.title || '').split(/\s[-|–]\s/)[0] || 'HA Marketing';
    title = (title.replace(/HA\s*Marketing/gi, '').replace(/\s+/g, ' ').trim() || title).replace(/^[^\p{L}\p{N}]+/u, '').replace(/[\s\-–—|:•·]+$/u, '').slice(0, 40);
    if (!back) back = /^(study|course|ministerial|teacher|student|parent)/.test(file) ? 'study.html' : /^(religious|quran|duas|ziyarat|adhkar|tasbeeh|qibla|prayer|asmaa|tajweed|hussaini|worship)/.test(file) ? 'religious.html' : 'index.html';
    var bar = document.createElement('header');
    bar.className = 'ha-hm-bar';
    bar.innerHTML = '<a class="ha-hm-back" aria-label="رجوع"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a><h1></h1><a class="ha-hm-home" href="index.html" aria-label="الرئيسية"><svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg></a>';
    bar.querySelector('h1').textContent = title;
    var bl = bar.querySelector('.ha-hm-back');
    bl.href = back;
    bl.addEventListener('click', function (e) {
      // إذا جاي من صفحة بنفس الموقع نرجع لها
      try { if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) { e.preventDefault(); history.back(); } } catch (_) {}
    });
    document.body.insertBefore(bar, document.body.firstChild);
  }

  // الأزرار: نوحّد ألوانها حسب لونها الحالي
  function hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, s = 0, h = 0, d = mx - mn;
    if (d) { s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
    return [h, s, l];
  }
  function firstColor(cs) {
    var src = cs.backgroundImage && cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor;
    var m = src.match(/rgba?\(([^)]+)\)/); if (!m) return null;
    var p = m[1].split(',').map(parseFloat); if (p.length > 3 && p[3] < .4) return null; return p;
  }
  var BTN = 'button,input[type=submit],input[type=button],a.btn,a.button,.btn,[class*="-btn"],[class*="btn-"],[role=button],a.primary,a.cta,[class*="cta"]';
  var NOT = '#haNav,#haStudyPlus,.sp-chip,.ha-hm-bar,.ha-header,.ha-cat,.ha-global-shell,.ha-modern-appbar,.ha-modern-bottomnav,nav.ha-bottom,.ps-top,[class^="hc-"],[class*=" hc-"],#haChatHeads,.ha-chat-head,[data-hm-keep],.hi-entry,#haIdentityEntry,.ha-lang-option,.ha-smart-slider,.ha-home-slider';
  function heroes() {
    if (!root.classList.contains('ha-hm-inner') && !root.classList.contains('ha-hm-ps')) return;
    var h = document.querySelector('body h1:not(.ha-hm-bar *):not(.ps-top *), body h2:not(.ha-hm-bar *):not(.ps-top *)'); if (!h) return;
    for (var e = h.parentElement, i = 0; e && e !== document.body && i < 4; e = e.parentElement, i++) {
      var r = e.getBoundingClientRect(); if (r.top + scrollY > 520) return;
      if (r.height > 300) return;
      if (colored(e)) { var c = firstColor(getComputedStyle(e)); if (c) { var x = hsl(c[0], c[1], c[2]); if (x[1] > .25 && x[2] < .75) e.classList.add('ha-hm-hero'); } return; }
    }
  }
  function paint() {
    document.querySelectorAll('a[href]').forEach(function (a) {
      if (a.dataset.hm || a.matches(BTN) || a.closest(NOT)) return;
      var r = a.getBoundingClientRect(); if (!r.width || r.height < 28 || r.height > 60 || a.querySelector('img,canvas,video')) return;
      var cs = getComputedStyle(a); if (!firstColor(cs) && parseFloat(cs.borderTopWidth) < 1) return;
      if (parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) < 8) return;
      if ((a.innerText || '').trim().length > 60) return;
      a.classList.add('ha-hm-btnlike');
    });
    document.querySelectorAll(BTN + ',.ha-hm-btnlike').forEach(function (el) {
      if (el.dataset.hm || el.closest(NOT)) return;
      var r = el.getBoundingClientRect(); if (!r.width || r.height > 76 || r.height < 24) return;
      var c = firstColor(getComputedStyle(el));
      if (!c) { el.dataset.hmn = (+el.dataset.hmn || 0) + 1; if (el.dataset.hmn > 3) el.dataset.hm = '0'; return; }
      el.dataset.hm = '1';
      var x = hsl(c[0], c[1], c[2]), h = x[0], s = x[1], l = x[2];
      if ((h < 14 || h > 340) && s > .45 && l > .3 && l < .7) el.classList.add('ha-hm-danger');
      else if (l < .2 || (s > .3 && l >= .2 && l <= .68)) el.classList.add('ha-hm-pri');
      else if (l > .84 && s > .25 && h > 150 && h < 300) el.classList.add('ha-hm-soft');
      else if (l > .9) { var bc = (getComputedStyle(el).borderTopColor.match(/[\d.]+/g) || []).map(Number); if (bc.length >= 3 && parseFloat(getComputedStyle(el).borderTopWidth) >= 1) { var y = hsl(bc[0], bc[1], bc[2]); if (y[1] > .45 && y[0] > 180 && y[0] < 290) el.classList.add('ha-hm-outline'); } }
    });
  }
  // بطاقات غامقة ونصها غامق (ما يبين): نخليها فاتحة
  function lum(p) { return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255; }
  function darkfix() {
    var n = 0;
    document.querySelectorAll('body section, body article, body div, body a, body li, body button').forEach(function (el) {
      if (n > 80 || el.dataset.hmd || el.closest(NOT)) return;
      var r = el.getBoundingClientRect(); if (r.width < 70 || r.height < 50) return;
      var cs = getComputedStyle(el), c = firstColor(cs); if (!c || lum(c) > .26) return;
      if (/url\(/.test(cs.backgroundImage)) return;
      var dark = [].slice.call(el.querySelectorAll('h1,h2,h3,h4,b,strong,p,small,span')).concat([el]).some(function (t) {
        if (!/\p{L}{2}/u.test(t.textContent || '')) return false;
        var tc = (getComputedStyle(t).color.match(/[\d.]+/g) || []).map(Number);
        return tc.length >= 3 && (tc[3] === 0 || lum(tc) < .45);
      });
      if (!dark) return;
      el.dataset.hmd = '1'; el.classList.add('ha-hm-light'); n++;
    });
  }
  // عنوان مكرر: إذا أول عنوان بالصفحة نفس اسم الشريط الأخضر نخفيه (2026-12-31)
  function norm(x) { return String(x || '').replace(/[^\u0600-\u06FFa-zA-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim(); }
  function dedupe() {
    var bar = document.querySelector('.ha-hm-bar h1'); if (!bar) return;
    var want = norm(bar.textContent); if (!want) return;
    var hs = [].slice.call(document.querySelectorAll('body h1, body h2')).filter(function (h) { return !h.closest('.ha-hm-bar,.ps-top,#haNav,nav,[data-hm-keep]'); }).slice(0, 2);
    hs.forEach(function (h) { if (norm(h.textContent) === want && !h.dataset.hmDup) { h.dataset.hmDup = '1'; h.style.display = 'none'; } });
  }
  var t;
  function later() { clearTimeout(t); t = setTimeout(function () { paint(); try { darkfix(); } catch (e) {} }, 250); }
  function boot() {
    if (!document.body) return setTimeout(boot, 30);
    // صفحات ألعاب ما بالقائمة
    if (document.querySelector('script[src*="ha-game-yalla"],link[href*="ha-arcade-menu"],link[href*="ha-games-style"]')) { root.classList.remove('ha-hm'); return; }
    try { buildBar(); } catch (e) { console.warn('ha-hm bar', e); }
    try { heroes(); darkfix(); } catch (e) {}
    paint();
    try { dedupe(); setTimeout(dedupe, 1200); } catch (e) {}
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    setTimeout(paint, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); }); else setTimeout(boot, 60);
})();
