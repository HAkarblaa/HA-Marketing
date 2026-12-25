/* HA Marketing — داخل الألعاب الأونلاين:
   - نسجل إنك موجود (كل 15 ثانية)، وإذا الخصم طلع أكثر من دقيقة ونص تقدر «تاخذ الفوز»
   - مباريات البطولات (?tm=رقم المباراة): نسوي الغرفة ونربطها بالمباراة، والنتيجة تنحسب تلقائياً */
(() => {
'use strict';
if (window.__haGamePlus) return; window.__haGamePlus = true;
const URL_ = 'https://marketing.hakrb.cc';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
const page = (location.pathname.split('/').pop() || '').toLowerCase();
const GAME = { 'ludo.html': 'ludo', 'chess.html': 'chess', 'domino.html': 'domino', 'dama.html': 'dama', 'tic-tac-toe.html': 'xo' }[page];
if (!GAME) return;
const $ = (id) => document.getElementById(id);
const sp = new URLSearchParams(location.search);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function session() { try { const s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s?.access_token && s.user ? s : null; } catch { return null; } }
async function rpc(name, body) {
  const s = session(); if (!s) throw new Error('سجّل دخولك أول');
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.message || String(r.status));
  return j;
}
const roomCodeEl = () => ($('roomCode')?.textContent || '').trim().toUpperCase();
const inRoom = () => /^[A-F0-9]{8}$/.test(roomCodeEl()) && !$('game')?.hidden;

const css = document.createElement('style');
css.textContent = `#hgpBar{position:fixed;left:50%;transform:translateX(-50%);top:calc(64px + env(safe-area-inset-top,0px));z-index:9400;width:min(94vw,460px);border-radius:16px;padding:10px 12px;background:rgba(15,23,42,.92);color:#fff;font:13px/1.6 Tahoma,Arial;direction:rtl;display:flex;align-items:center;gap:10px;box-shadow:0 10px 26px rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.15)}
#hgpBar[hidden]{display:none}#hgpBar .ic{font-size:22px}#hgpBar .tx{flex:1;min-width:0}#hgpBar b{display:block;font-size:14px}
#hgpBar button,#hgpBar a{border:0;border-radius:12px;padding:8px 12px;font:bold 13px Tahoma;cursor:pointer;text-decoration:none;white-space:nowrap}
#hgpBar .win{background:linear-gradient(135deg,#22c55e,#15803d);color:#fff}#hgpBar .win:disabled{opacity:.5}
#hgpBar .tm{background:linear-gradient(135deg,#fbbf24,#d97706);color:#3b0a1e}
#hgpBar.tmbar{background:linear-gradient(135deg,#5b0a2e,#8a1538);border-color:#fbbf24}`;
document.head.appendChild(css);
const bar = document.createElement('div'); bar.id = 'hgpBar'; bar.hidden = true;
document.addEventListener('DOMContentLoaded', () => document.body.appendChild(bar));

// نعرف الغرفة الحالية من HAGameComms.attach (تنادى بكل تحديث)
let room = null;
(function hook() {
  const c = window.HAGameComms;
  if (!c || !c.attach) return setTimeout(hook, 200);
  if (c.__hgp) return; c.__hgp = true;
  const orig = c.attach;
  c.attach = function (game, r) { try { if (r && r.code) room = { game, code: String(r.code).toUpperCase(), status: r.status }; } catch (e) {} return orig.apply(this, arguments); };
})();

// ===== الحضور وأخذ الفوز =====
let away = 0, claimBusy = false, tmInfo = null;
async function ping() {
  if (!room || !session() || !['playing', 'waiting'].includes(room.status)) return showAway(null);
  try {
    const r = await rpc('ha_game_ping', { p_game: GAME, p_code: room.code });
    if (!r) return;
    room.status = r.status;
    showAway(r.status === 'playing' ? r.opp_seen : null);
  } catch (e) { /* نجرب بعدين */ }
}
function showAway(secs) {
  if (tmInfo && !bar.dataset.claim) return; // شريط البطولة ظاهر
  if (secs == null || secs < 60) { if (bar.dataset.claim) { bar.hidden = true; delete bar.dataset.claim; } return; }
  away = secs;
  const left = Math.max(0, 90 - secs);
  bar.className = ''; bar.dataset.claim = '1'; bar.hidden = false;
  bar.innerHTML = `<span class="ic">📴</span><span class="tx"><b>الخصم طلع من اللعبة</b>${left ? `إذا ما رجع خلال ${left} ثانية تكدر تاخذ الفوز` : 'ما رجع… تكدر تاخذ الفوز هسه'}</span><button class="win" ${left ? 'disabled' : ''}>🏆 خذ الفوز</button>`;
  bar.querySelector('.win').onclick = claim;
}
async function claim() {
  if (claimBusy || !room) return; claimBusy = true;
  try { await rpc('ha_game_claim', { p_game: GAME, p_code: room.code }); bar.innerHTML = '<span class="ic">🏆</span><span class="tx"><b>أخذت الفوز!</b>الخصم ما رجع</span>'; setTimeout(() => { bar.hidden = true; delete bar.dataset.claim; }, 4000); }
  catch (e) { bar.querySelector('.tx').innerHTML = '<b>ما صار</b>' + esc(e.message); }
  finally { claimBusy = false; }
}
setInterval(ping, 15000);
setInterval(() => { if (bar.dataset.claim && away) { away += 1; showAway(away); } }, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });

// ===== مباريات البطولات =====
const tm = parseInt(sp.get('tm') || '', 10);
function tmBar(html) { bar.className = 'tmbar'; bar.hidden = false; delete bar.dataset.claim; bar.innerHTML = html; }
async function tournament() {
  if (!tm) return;
  for (let i = 0; i < 60 && !$('create'); i++) await wait(100);
  await wait(500);
  try { tmInfo = await rpc('ha_tm_my_match', { p_match: tm }); } catch (e) { return; }
  if (!tmInfo) return;
  const back = `<a class="tm" href="tournaments.html?id=${tmInfo.tid}">البطولة ←</a>`;
  tmBar(`<span class="ic">🏆</span><span class="tx"><b>${esc(tmInfo.title)}</b>مباراتك ضد ${esc(tmInfo.opponent || '؟')}</span>${back}`);
  if (sp.get('join')) return; // ha-game-invite يدخل الغرفة
  if (tmInfo.status === 'done') { tmBar(`<span class="ic">✅</span><span class="tx"><b>المباراة خلصت</b>شوف النتيجة بصفحة البطولة</span>${back}`); return; }
  // نسوي غرفة ونربطها بالمباراة
  $('create')?.click();
  for (let i = 0; i < 80 && !inRoom(); i++) await wait(150);
  if (!inRoom()) return;
  try { await rpc('ha_tm_set_room', { p_match: tm, p_code: roomCodeEl() }); tmBar(`<span class="ic">⏳</span><span class="tx"><b>ننتظر خصمك يدخل</b>وصله إشعار إنك جاهز</span>${back}`); }
  catch (e) { tmBar(`<span class="ic">⚠️</span><span class="tx"><b>ما انربطت الغرفة</b>${esc(e.message)}</span>${back}`); }
}
tournament();
// لمن تخلص الجولة نرجعه للبطولة
setInterval(() => {
  if (!tmInfo || !room) return;
  if (room.status === 'finished' && !bar.dataset.done) {
    bar.dataset.done = '1';
    tmBar(`<span class="ic">🏁</span><span class="tx"><b>خلصت المباراة</b>النتيجة انحسبت بالبطولة</span><a class="tm" href="tournaments.html?id=${tmInfo.tid}">شوف الترتيب ←</a>`);
  }
}, 1500);
})();
