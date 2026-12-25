/* HA Marketing — شكل «يلا لودو» داخل اللعبة: مقاعد اللاعبين بصورهم، دور مضيء، نرد كبير، إيموجي ومايك، وشاشة فوز. */
(() => {
'use strict';
if (window.__haYalla) return; window.__haYalla = true;
const $ = (id) => document.getElementById(id);
const page = (location.pathname.split('/').pop() || '').toLowerCase();
const TITLE = { 'ludo.html': 'لودو 🎲', 'chess.html': 'شطرنج ♟️', 'domino.html': 'دومينو', 'dama.html': 'دامة', 'tic-tac-toe.html': 'XO' }[page] || 'لعبة';
const EMO = ['😂', '😍', '😡', '😭', '👏', '🔥', '😎', '🤝', '👋', '🙏', '😱', '💪'];
const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ec4899'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let me = null, built = false, lastWin = '', top, bottom;

function session() { try { const s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s?.access_token && s.user && !s.user.is_anonymous ? s : null; } catch { return null; } }
async function loadMe() {
  const s = session(); if (!s) return;
  try {
    const r = await fetch('https://marketing.hakrb.cc/rest/v1/rpc/ha_chat_profile', { method: 'POST', headers: { apikey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w', Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: s.user.id }) });
    if (r.ok) me = await r.json();
  } catch {}
}
function seat(cls) {
  const d = document.createElement('div'); d.className = 'yl-seat ' + cls;
  d.innerHTML = '<span class="av"></span><span class="who"><b></b><small></small></span><span class="sc"></span>';
  return d;
}
function paintSeat(el, name, score, isMe, color) {
  const av = el.querySelector('.av');
  const key = (isMe && me?.avatar ? me.avatar : '') + '|' + name;
  if (av.dataset.k !== key) {
    av.dataset.k = key; av.style.background = color;
    if (isMe) { const l = +me?.level || 0; av.classList.remove('fr-bronze','fr-silver','fr-gold','fr-diamond'); const f = l>=20?'fr-diamond':l>=10?'fr-gold':l>=6?'fr-silver':l>=3?'fr-bronze':''; if (f) av.classList.add(f); }
    av.innerHTML = isMe && me?.avatar && /^https:/.test(me.avatar) ? `<img src="${esc(me.avatar)}" alt="">` : esc((name || '؟').trim()[0] || '؟');
  }
  el.querySelector('b').textContent = name || (isMe ? 'أنت' : 'الخصم');
  el.querySelector('small').textContent = isMe ? (me?.level ? '⭐ المستوى ' + me.level : 'أنت') : (/الجهاز/.test(name) ? '🤖 الجهاز' : 'خصمك');
  el.querySelector('.sc').textContent = score || '';
  el.querySelector('.sc').hidden = !score;
}
function bubble(el, emoji) {
  const b = document.createElement('span'); b.className = 'bubble'; b.textContent = emoji;
  el.querySelector('.av').appendChild(b); setTimeout(() => b.remove(), 2500);
}
function build() {
  const game = $('game'); if (!game) return;
  built = true;
  // الشريط العلوي
  const bar = document.createElement('div'); bar.className = 'yl-top';
  bar.innerHTML = `<button type="button" data-y="exit" aria-label="خروج">→</button><span class="t">${TITLE}<small id="ylSub"></small></span><button type="button" data-y="sound" aria-label="الصوت">🔊</button>`;
  bar.onclick = (e) => { const a = e.target.closest('[data-y]')?.dataset.y; if (a === 'exit') $('menu')?.click(); if (a === 'sound') { $('sound')?.click(); e.target.textContent = e.target.textContent === '🔊' ? '🔇' : '🔊'; } };
  document.body.appendChild(bar);
  // المقاعد
  top = seat('top'); bottom = seat('bottom');
  game.prepend(top);
  const anchor = game.querySelector('.dice-row') || game.querySelector('.actions');
  if (anchor) anchor.before(bottom); else game.appendChild(bottom);
  // الإيموجي والمايك
  const tools = document.createElement('div'); tools.className = 'yl-bar';
  tools.innerHTML = '<button type="button" data-t="emo" aria-label="إيموجي">😀</button><button type="button" data-t="mic" class="wide">🎤 المايك</button><button type="button" data-t="again" class="wide">↻ جولة جديدة</button>';
  const emo = document.createElement('div'); emo.className = 'yl-emo'; emo.hidden = true;
  emo.innerHTML = EMO.map((e) => `<button type="button">${e}</button>`).join('');
  (game.querySelector('.actions') || game.lastChild).before(tools, emo);
  tools.onclick = (e) => {
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (t === 'emo') emo.hidden = !emo.hidden;
    if (t === 'again') $('again')?.click();
    if (t === 'mic') { const m = document.querySelector('.ha-comms .ha-mic'); if (m && !m.disabled) m.click(); else alert('المايك يشتغل لمن تلعب أونلاين ويا صديق'); }
  };
  emo.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    emo.hidden = true; bubble(bottom, b.textContent);
    const send = [...document.querySelectorAll('.ha-comms .ha-emojis button')].find((x) => x.textContent.trim() === b.textContent);
    if (send && !send.disabled) send.click();
  };
  // إيموجي الخصم من نظام التواصل
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const t = n.textContent || ''; if (/^اللاعب: /.test(t)) bubble(top, t.replace('اللاعب: ', '').trim()); } })
    .observe(document.body, { childList: true, subtree: true });
}
function tick() {
  const game = $('game'); if (!game) return;
  const on = !game.hidden;
  document.body.classList.toggle('yl-on', on);
  document.querySelector('.yl-top')?.toggleAttribute('hidden', !on);
  if (!on) return;
  if (!built) build();
  const p1 = $('p1')?.textContent.trim(), p2 = $('p2')?.textContent.trim();
  paintSeat(bottom, p1, $('s1')?.textContent.trim(), true, COLORS[0]);
  paintSeat(top, p2, $('s2')?.textContent.trim(), false, COLORS[1]);
  const st = ($('status')?.textContent || '').trim();
  const mine = /دورك|اختر|ارمِ|ارم /.test(st) && !/دور صديقك|دور الخصم|الجهاز/.test(st);
  const theirs = /دور صديقك|دور الخصم|الجهاز يفكر|يفكّر|بانتظار/.test(st);
  bottom.classList.toggle('turn', mine); top.classList.toggle('turn', theirs && !mine);
  const code = ($('roomCode')?.textContent || '').trim();
  const sub = $('ylSub'); if (sub) sub.textContent = code ? 'غرفة ' + code : (/الجهاز/.test(p2 || '') ? 'ضد الجهاز' : '');
  // شاشة الفوز
  const won = /فزت|فاز/.test(st) ? st : '';
  if (won && won !== lastWin) {
    lastWin = won;
    const iWon = /فزت/.test(st) || (p1 && st.startsWith(p1));
    const w = document.createElement('div'); w.className = 'yl-win';
    w.innerHTML = `<span class="crown">${iWon ? '👑' : '🎲'}</span><b>${iWon ? 'فزت! مبروك 🎉' : 'خلصت الجولة'}</b><small>${esc(st)}</small><button type="button">↻ جولة جديدة</button><button type="button" style="background:rgba(255,255,255,.15);color:#fff">إغلاق</button>`;
    const [again, close] = w.querySelectorAll('button');
    again.onclick = () => { w.remove(); $('again')?.click(); }; close.onclick = () => w.remove();
    document.body.appendChild(w);
  }
  if (!won) lastWin = '';
}
const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('ha-game-yalla.css?v=20261225-1', document.currentScript?.src || location.href).href;
document.head.appendChild(link);
loadMe();
setInterval(tick, 400);
})();
