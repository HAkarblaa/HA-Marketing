/* "أنا لست روبوت" (Cloudflare Turnstile) + رسائل أخطاء الدخول بالعربي.
   المفتاح العام (site key) مو سري، ينحط هنا. المفتاح السري بالسيرفر فقط (TURNSTILE_SECRET).
   إذا المفتاح فارغ ما يطلع المربع والدخول يشتغل مثل قبل. */
(function () {
  var SITEKEY = window.HA_TURNSTILE_SITEKEY || '0x4AAAAAAHLDMKgT0Vitialf';
  var box = null, widget = null, current = '', waiters = [], failed = false;

  function loadApi(cb) {
    if (window.turnstile) return cb();
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = cb; s.onerror = function () { failed = true; waiters.splice(0).forEach(function (w) { w(undefined); }); };
    document.head.appendChild(s);
  }

  function mount(el) {
    if (!SITEKEY || !el) return;
    box = el;
    box.classList.add('ha-hc');
    if (!document.getElementById('haHcStyle')) {
      var st = document.createElement('style'); st.id = 'haHcStyle';
      st.textContent = '.ha-hc{display:flex;justify-content:center;min-height:68px;margin:10px 0}';
      document.head.appendChild(st);
    }
    loadApi(function () {
      widget = window.turnstile.render(box, {
        sitekey: SITEKEY,
        language: (localStorage.getItem('ha_language_v1') === 'en') ? 'en' : 'ar',
        theme: 'light',
        callback: function (t) { current = t; waiters.splice(0).forEach(function (w) { w(t); }); },
        'expired-callback': function () { current = ''; },
        'error-callback': function () { current = ''; failed = true; waiters.splice(0).forEach(function (w) { w(undefined); }); }
      });
    });
  }

  /* يرجّع التوكن، أو undefined إذا الميزة مطفية. إذا المستخدم بعده ما أكّد يرمي خطأ. */
  function token() {
    if (!SITEKEY || !box) return Promise.resolve(undefined);
    if (current) return Promise.resolve(current);
    if (failed) return Promise.resolve(undefined); // المربع ما اشتغل (نت/حجب): السيرفر يقرر
    return new Promise(function (ok, no) {
      var t = setTimeout(function () { no(new Error('أكّد أنك مو روبوت ✅ بالمربع فوق زر الدخول.')); }, 12000);
      waiters.push(function (v) { clearTimeout(t); ok(v); });
    });
  }

  /* كل توكن يشتغل مرة وحدة، فبعد أي محاولة نجدده */
  function reset() {
    current = '';
    try { if (widget !== null && window.turnstile) window.turnstile.reset(widget); } catch (e) {}
  }

  function message(err, fallback) {
    var code = (err && (err.code || err.error_code)) || '';
    var m = String((err && err.message) || '');
    var mins = (/in (\d+) minutes/.exec(m) || [])[1];
    if (code === 'over_request_rate_limit' || /Too many failed/i.test(m))
      return 'حاولت هواية مرات بكلمة سر غلط 🔒 انتظر ' + (mins || 15) + ' دقيقة وجرّب مرة ثانية، أو استعمل "نسيت الرقم السري".';
    if (code === 'user_banned' || /banned/i.test(m))
      return 'هذا الحساب موقوف من الإدارة ⛔ إذا تعتقد أكو غلط تواصل ويا الدعم.';
    if (code === 'captcha_failed' || /captcha/i.test(m))
      return 'لازم تأكد أنك مو روبوت ✅ ثم جرّب مرة ثانية.';
    return fallback || m || 'صار خطأ، حاول مرة ثانية.';
  }

  window.HAHumanCheck = { enabled: !!SITEKEY, mount: mount, token: token, reset: reset, message: message };
})();
