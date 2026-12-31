/* لودو (2026-12-31): من تنأكل قطعة يطلع انفجار 💥 بمكانها وتهتز اللوحة */
(function () {
  var pos = new Map(), lastMsg = '';
  function css() { var s = document.createElement('style'); s.textContent = '.lc-boom{position:absolute;z-index:50;font-size:42px;pointer-events:none;transform:translate(-50%,-50%) scale(.3);animation:lcBoom .8s ease-out forwards}@keyframes lcBoom{40%{transform:translate(-50%,-50%) scale(1.4);opacity:1}100%{transform:translate(-50%,-90%) scale(1.1);opacity:0}}.lc-shake{animation:lcShake .45s}@keyframes lcShake{20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}.token.lc-hit{animation:lcHit .7s}@keyframes lcHit{30%{filter:brightness(2) drop-shadow(0 0 8px #ef4444)}}.lc-tip{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);z-index:60;background:rgba(15,23,42,.85);color:#fff;font:900 18px Tahoma;padding:10px 18px;border-radius:16px;pointer-events:none;animation:lcTip 1.4s forwards}@keyframes lcTip{0%{opacity:0;transform:translate(-50%,-30%)}15%,75%{opacity:1;transform:translate(-50%,-50%)}100%{opacity:0}}'; document.head.appendChild(s); }
  function boot() {
    var board = document.getElementById('board'), msg = document.getElementById('lastAction');
    if (!board || !msg) return setTimeout(boot, 400);
    css();
    function snap() { board.querySelectorAll('.token').forEach(function (t) { var p = pos.get(t) || {}; var l = t.style.left, tp = t.style.top; if (p.l !== l || p.t !== tp) { pos.set(t, { l: l, t: tp, pl: p.l, pt: p.t, at: Date.now() }); } }); }
    new MutationObserver(snap).observe(board, { subtree: true, attributes: true, attributeFilter: ['style'] });
    snap();
    new MutationObserver(function () {
      var m = msg.textContent || ''; if (m === lastMsg) return; lastMsg = m;
      if (m.indexOf('أرجعت') < 0) return;
      setTimeout(function () {
        var best = null, bestD = 0, now = Date.now();
        pos.forEach(function (p, t) { if (!p.pl || now - p.at > 2500) return; var d = Math.abs(parseFloat(p.l) - parseFloat(p.pl)) + Math.abs(parseFloat(p.t) - parseFloat(p.pt)); if (d > bestD) { bestD = d; best = { t: t, p: p }; } });
        board.classList.remove('lc-shake'); void board.offsetWidth; board.classList.add('lc-shake');
        if (best) {
          var b = document.createElement('div'); b.className = 'lc-boom'; b.textContent = '💥'; b.style.left = best.p.pl; b.style.top = best.p.pt; board.appendChild(b); setTimeout(function () { b.remove(); }, 900);
          best.t.classList.add('lc-hit'); setTimeout(function () { best.t.classList.remove('lc-hit'); }, 800);
        }
        var tip = document.createElement('div'); tip.className = 'lc-tip'; tip.textContent = '💥 أكل! رجعت للبيت'; board.appendChild(tip); setTimeout(function () { tip.remove(); }, 1500);
        try { navigator.vibrate && navigator.vibrate([40, 30, 60]); } catch (e) {}
      }, 120);
    }).observe(msg, { childList: true, characterData: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
