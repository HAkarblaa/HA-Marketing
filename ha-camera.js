/* HA Marketing — كاميرا داخل الصفحة (2026-12-31)
   HACamera.capture({facing:'environment'|'user', title}) → Promise<File|null>
   تشتغل بالمتصفح وبتطبيق الأندرويد (التطبيق يعطي صلاحية الكاميرا للموقع).
   إذا الكاميرا ما متوفرة يفتح اختيار ملف بخاصية capture كبديل. */
(function () {
  'use strict';
  if (window.HACamera) return;
  function css() {
    if (document.getElementById('haCamCss')) return;
    var s = document.createElement('style'); s.id = 'haCamCss';
    s.textContent = '#haCam{position:fixed;inset:0;z-index:2147483000;background:#000;display:flex;flex-direction:column;color:#fff;font-family:inherit}' +
      '#haCam video,#haCam canvas{flex:1;width:100%;min-height:0;object-fit:contain;background:#000}#haCam canvas{display:none}' +
      '#haCam .tp{position:absolute;top:0;left:0;right:0;padding:14px 16px;display:flex;justify-content:space-between;align-items:center;background:linear-gradient(#000a,transparent);font:800 15px inherit}' +
      '#haCam .tp button{background:#ffffff26;border:0;color:#fff;width:38px;height:38px;border-radius:50%;font-size:18px}' +
      '#haCam .bt{display:flex;justify-content:space-around;align-items:center;padding:18px 10px calc(18px + env(safe-area-inset-bottom));background:#000}' +
      '#haCam .sh{width:74px;height:74px;border-radius:50%;border:5px solid #fff;background:#ffffff33}#haCam .sh:active{background:#fff}' +
      '#haCam .sm{background:#ffffff26;border:0;color:#fff;min-width:64px;height:44px;border-radius:22px;font:800 14px inherit;padding:0 14px}' +
      '#haCam .ok{background:#078a63}#haCam .msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:30px;font:700 15px/1.8 inherit}' +
      '#haCam .fr{position:absolute;left:8%;right:8%;top:22%;bottom:30%;border:2px dashed #ffffffaa;border-radius:16px;pointer-events:none}#haCam.user .fr{left:18%;right:18%;top:16%;bottom:28%;border-radius:50%}';
    document.head.appendChild(s);
  }
  function fallback(facing) {
    return new Promise(function (res) {
      var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', facing === 'user' ? 'user' : 'environment');
      i.onchange = function () { res(i.files && i.files[0] || null); }; i.click();
    });
  }
  function capture(opt) {
    opt = opt || {}; var facing = opt.facing === 'user' ? 'user' : 'environment';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fallback(facing);
    css();
    return new Promise(function (res) {
      var box = document.createElement('div'); box.id = 'haCam'; box.className = facing; box.setAttribute('data-hm-keep', '');
      box.innerHTML = '<video playsinline autoplay muted></video><canvas></canvas><div class="fr"></div>' +
        '<div class="tp"><span>' + (opt.title || '📷 صوّر') + '</span><button type="button" data-a="x" aria-label="إغلاق">✕</button></div>' +
        '<div class="bt"><button type="button" class="sm" data-a="flip">🔄</button><button type="button" class="sh" data-a="shot" aria-label="صوّر"></button><span style="min-width:64px"></span></div>';
      document.body.appendChild(box);
      var v = box.querySelector('video'), c = box.querySelector('canvas'), bt = box.querySelector('.bt'), stream = null, done = false;
      function stop() { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
      function end(f) { if (done) return; done = true; stop(); box.remove(); res(f); }
      function start() {
        stop();
        navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
          .then(function (s) { stream = s; v.srcObject = s; v.style.transform = facing === 'user' ? 'scaleX(-1)' : ''; })
          .catch(function () {
            var m = document.createElement('div'); m.className = 'msg';
            m.innerHTML = 'ما كدرنا نفتح الكاميرا.<br>اسمح للتطبيق يستخدم الكاميرا من الإعدادات، أو اختار صورة من المعرض.<br><br><button type="button" class="sm ok" data-a="pick">🖼️ من المعرض</button>';
            box.appendChild(m);
          });
      }
      function preview() {
        var w = v.videoWidth, h = v.videoHeight; if (!w) return;
        c.width = w; c.height = h; var g = c.getContext('2d');
        if (facing === 'user') { g.translate(w, 0); g.scale(-1, 1); }
        g.drawImage(v, 0, 0, w, h); stop(); v.style.display = 'none'; c.style.display = 'block';
        bt.innerHTML = '<button type="button" class="sm" data-a="again">↩️ إعادة</button><button type="button" class="sm ok" data-a="use">✅ استخدم الصورة</button>';
      }
      box.addEventListener('click', function (e) {
        var a = e.target.closest('[data-a]'); if (!a) return; a = a.dataset.a;
        if (a === 'x') end(null);
        else if (a === 'shot') preview();
        else if (a === 'flip') { facing = facing === 'user' ? 'environment' : 'user'; box.className = facing; start(); }
        else if (a === 'again') { c.style.display = 'none'; v.style.display = ''; bt.innerHTML = '<button type="button" class="sm" data-a="flip">🔄</button><button type="button" class="sh" data-a="shot" aria-label="صوّر"></button><span style="min-width:64px"></span>'; start(); }
        else if (a === 'use') c.toBlob(function (b) { end(b ? new File([b], 'photo-' + Date.now() + '.jpg', { type: 'image/jpeg' }) : null); }, 'image/jpeg', 0.88);
        else if (a === 'pick') { var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = function () { end(i.files && i.files[0] || null); }; i.click(); }
      });
      start();
    });
  }
  // يضيف زر "📷 تصوير" جنب أي حقل صور: الصورة تنحط بالحقل نفسه كأنها مختارة من المعرض
  function attach(input, opt) {
    if (!input || input.dataset.haCam) return; input.dataset.haCam = '1';
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ha-cam-btn'; b.setAttribute('data-hm-keep', '');
    b.textContent = '📷 تصوير'; b.style.cssText = 'border:0;border-radius:10px;padding:8px 12px;background:#078a63;color:#fff;font:800 13px inherit;margin:6px 0 6px 6px;cursor:pointer';
    b.onclick = function () {
      capture(opt).then(function (f) {
        if (!f) return;
        try { var dt = new DataTransfer(); dt.items.add(f); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); }
        catch (e) { alert('ما كدرنا نحط الصورة، اختارها من المعرض'); }
      });
    };
    input.insertAdjacentElement('afterend', b);
    return b;
  }
  window.HACamera = { capture: capture, attach: attach };
})();
