/* HA Marketing — الألعاب بحجم الشاشة بالضبط: بدون سحب، والرقعة تاخذ أكبر مساحة ممكنة.
   يشتغل ويا ha-game-yalla. الرقعة المربعة (لودو، شطرنج، دامة، XO) تنحسب لأكبر مربع يدخل. */
(function () {
  if (window.__haGameFit) return; window.__haGameFit = 1;
  var page = (location.pathname.split('/').pop() || '').toLowerCase().replace(/\.html$/, '');
  var square = page !== 'domino';
  var css = document.createElement('style');
  css.textContent =
    'html.gfit,html.gfit body{height:100%!important;overflow:hidden!important;overscroll-behavior:none}' +
    'html.gfit body{padding-bottom:0!important}html.gfit #haNav,html.gfit #haTicker{display:none!important}' +
    'html.gfit body.yl-on #game{position:fixed!important;inset:0!important;z-index:10;margin:0 auto!important;max-width:560px;width:100%;box-sizing:border-box;' +
      'padding:calc(56px + env(safe-area-inset-top,0px)) 10px calc(8px + env(safe-area-inset-bottom,0px))!important;gap:6px!important;overflow:hidden!important;display:flex!important;flex-direction:column!important}' +
    'html.gfit #game>*{flex:0 0 auto;margin-top:0!important;margin-bottom:0!important}' +
    'html.gfit .yl-seat{padding:5px 10px!important;border-radius:16px!important}html.gfit .yl-seat .av{width:38px!important;height:38px!important;font-size:15px!important}' +
    'html.gfit #lastAction,html.gfit #connection,html.gfit #ruleHint,html.gfit #hintReward,html.gfit .moves-panel,html.gfit footer,html.gfit #game .actions{display:none!important}' +
    'html.gfit #status{font-size:14px!important;line-height:1.4!important;padding:0!important;min-height:0!important;text-align:center}' +
    'html.gfit #roomInfo:not([hidden]){display:flex!important;justify-content:center;gap:8px;padding:2px!important;font-size:13px}' +
    'html.gfit #game #board{margin:0 auto!important;flex:0 0 auto!important;max-width:none!important}' +
    'html.gfit .yl-bar{padding:5px!important}html.gfit .yl-bar button{padding:7px 12px!important;min-height:0!important}' +
    'html.gfit .dice-row{gap:12px!important}' +
    // الدومينو: الطاولة تكبر وتاخذ الباقي
    'html.gfit.gfit-domino #game .table{flex:1 1 auto!important;min-height:0!important;display:flex!important;flex-direction:column;margin:0!important}' +
    'html.gfit.gfit-domino #game .table .board{flex:1 1 auto!important;min-height:0!important}' +
    'html.gfit.gfit-domino #game .board svg{max-height:100%!important}' +
    'html.gfit.gfit-domino #game .hand{position:static!important;padding:12px 6px 4px!important;background:none!important}' +
    'html.gfit.gfit-domino #handHint{display:block!important;font-size:11px!important;margin:0!important}' +
    'html.gfit.gfit-domino #game .draw-actions{bottom:calc(112px + env(safe-area-inset-bottom,0px))!important}';
  document.head.appendChild(css);
  var root = document.documentElement, raf = 0;
  function fit() {
    raf = 0;
    var g = document.getElementById('game');
    var on = g && !g.hidden && getComputedStyle(g).display !== 'none' && document.body.classList.contains('yl-on');
    root.classList.toggle('gfit', !!on); root.classList.toggle('gfit-' + page, !!on);
    if (!on || !square) return;
    var b = g.querySelector('#board'); if (!b) return;
    var cs = getComputedStyle(g), gap = parseFloat(cs.rowGap || cs.gap) || 6;
    var availH = g.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    var availW = g.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var used = 0, n = 0;
    for (var i = 0; i < g.children.length; i++) {
      var k = g.children[i]; if (k === b) continue;
      var ks = getComputedStyle(k); if (ks.display === 'none' || ks.position === 'fixed' || ks.position === 'absolute' || k.hidden) continue;
      used += k.getBoundingClientRect().height; n++;
    }
    var size = Math.floor(Math.max(160, Math.min(availW, availH - used - gap * n)));
    if (b.style.width !== size + 'px') { b.style.width = size + 'px'; b.style.height = size + 'px'; }
  }
  function later() { if (!raf) raf = requestAnimationFrame(fit); }
  addEventListener('resize', later);
  function boot() {
    var g = document.getElementById('game'); if (!g) return setTimeout(boot, 200);
    new MutationObserver(later).observe(g, { attributes: true, childList: true, subtree: true, attributeFilter: ['hidden', 'class', 'style'] });
    new MutationObserver(later).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    later(); setTimeout(later, 600); setTimeout(later, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
