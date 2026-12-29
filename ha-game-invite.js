/* HA Marketing — بالألعاب الأونلاين: دخول من رابط دعوة (?join=CODE)، لعب سريع (?quick=1)، وزر «ادعُ صديق» يرسل الرابط بالرسائل. */
(() => {
'use strict';
if (window.__haGameInvite) return; window.__haGameInvite = true;
const URL_ = 'https://marketing.hakrb.cc';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
const page = (location.pathname.split('/').pop() || '').toLowerCase();
const GAME = { 'ludo.html': 'ludo', 'chess.html': 'chess', 'domino.html': 'domino', 'dama.html': 'dama', 'tic-tac-toe.html': 'xo' }[page];
if (!GAME) return;
const NAMES = { ludo: 'لودو 🎲', chess: 'شطرنج ♟️', domino: 'دومينو 🁫', dama: 'دامة ⛀', xo: 'XO ❌⭕' };
const $ = (id) => document.getElementById(id);
const sp = new URLSearchParams(location.search);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function session() { try { const s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s?.access_token && s.user ? s : null; } catch { return null; } }
async function rpc(name, body) {
  const s = session(); if (!s) throw new Error('سجّل دخولك أول');
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.message || String(r.status));
  return j;
}
function toast(t) {
  let el = $('hgiToast'); if (!el) { el = document.createElement('div'); el.id = 'hgiToast'; document.body.appendChild(el); }
  el.textContent = t; el.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(() => { el.className = ''; }, 3000);
}
const code = () => ($('roomCode')?.textContent || '').trim().toUpperCase();
const inRoom = () => /^[A-F0-9]{8}$/.test(code()) && !$('game')?.hidden;

const css = document.createElement('style');
css.textContent = `#hgiBtn{position:fixed;left:12px;bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:9500;border:0;border-radius:22px;padding:11px 16px;background:linear-gradient(135deg,#7c3aed,#db2777);color:#fff;font:bold 14px Tahoma,Arial;box-shadow:0 8px 22px rgba(124,58,237,.35);cursor:pointer}
#hgiBtn[hidden]{display:none}
#hgiSearch{position:fixed;inset:0;z-index:9600;background:rgba(15,23,42,.75);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font:15px Tahoma,Arial;gap:14px;text-align:center;padding:20px}
#hgiSearch .sp{width:74px;height:74px;border-radius:50%;border:6px solid rgba(255,255,255,.25);border-top-color:#fbbf24;animation:hgiSpin 1s linear infinite}
#hgiSearch button{border:0;border-radius:14px;padding:10px 18px;background:#fff;color:#0f172a;font:bold 14px Tahoma;cursor:pointer}
@keyframes hgiSpin{to{transform:rotate(360deg)}}
#hgiSheet{position:fixed;inset:0;z-index:9700;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}
#hgiSheet .box{background:#fff;width:100%;max-width:520px;max-height:75vh;overflow:auto;border-radius:20px 20px 0 0;padding:14px;direction:rtl;font:14px Tahoma,Arial;color:#10243e}
#hgiSheet h3{margin:4px 0 10px;font-size:16px}
#hgiSheet .row{display:flex;align-items:center;gap:10px;width:100%;padding:10px;border:0;background:none;border-radius:12px;text-align:start;font:inherit;cursor:pointer}
#hgiSheet .row:hover{background:#f1f5f9}
#hgiSheet .av{width:40px;height:40px;border-radius:50%;background:#0f62c9;color:#fff;display:grid;place-items:center;font-weight:bold;flex:0 0 auto;overflow:hidden}
#hgiSheet .av img{width:100%;height:100%;object-fit:cover}
#hgiSheet .copy{width:100%;margin-top:8px;border:0;border-radius:12px;padding:12px;background:#e8f1fd;color:#0f62c9;font:bold 14px Tahoma;cursor:pointer}
#hgiToast{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);background:#10243e;color:#fff;padding:9px 14px;border-radius:12px;font:13px Tahoma;z-index:9800;opacity:0;transition:opacity .2s;pointer-events:none}
#hgiToast.on{opacity:1}`;
document.head.appendChild(css);

// زر «ادعُ صديق» يطلع لمن تكون بغرفة تنتظر خصم
const btn = document.createElement('button'); btn.id = 'hgiBtn'; btn.type = 'button'; btn.textContent = '📨 ادعُ صديق'; btn.hidden = true;
btn.onclick = inviteSheet;
document.addEventListener('DOMContentLoaded', () => document.body.appendChild(btn));
setInterval(() => {
  const st = ($('status')?.textContent || '');
  btn.hidden = !(inRoom() && /شارك|بانتظار|انتظار/.test(st));
}, 1000);

async function inviteSheet() {
  const c = code(); if (!c) return;
  const link = new URL(page + '?join=' + c, location.href).href;
  const sh = document.createElement('div'); sh.id = 'hgiSheet';
  sh.innerHTML = `<div class="box"><h3>📨 ادعُ صديق يلعب وياك ${NAMES[GAME]}</h3><div id="hgiList">جاري تحميل محادثاتك…</div><button class="copy" id="hgiCopy">🔗 نسخ رابط الدعوة</button></div>`;
  sh.onclick = (e) => { if (e.target === sh) sh.remove(); };
  document.body.appendChild(sh);
  $('hgiCopy').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('انسخ الرابط'); } catch { prompt('انسخ الرابط:', link); } };
  let list = [];
  try { list = (await rpc('ha_chat_list')).filter((x) => x.kind === 'direct' || x.kind === 'group').slice(0, 30); }
  catch (e) { $('hgiList').textContent = session() ? 'تعذر تحميل المحادثات' : 'سجّل دخولك حتى ترسل دعوة بالرسائل'; return; }
  if (!list.length) { $('hgiList').textContent = 'ماكو محادثات بعد. انسخ الرابط ودزه.'; return; }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  $('hgiList').innerHTML = list.map((x) => `<button class="row" data-c="${x.id}"><span class="av">${x.avatar && /^https:/.test(x.avatar) ? `<img src="${esc(x.avatar)}" alt="">` : esc((x.title || '؟').trim()[0])}</span><b>${esc(x.title)}</b></button>`).join('');
  $('hgiList').onclick = async (e) => {
    const r = e.target.closest('[data-c]'); if (!r) return;
    r.disabled = true;
    try {
      await rpc('ha_chat_send', { conv: r.dataset.c, p_kind: 'text', p_body: `🎮 تعال نلعب ${NAMES[GAME]}!\nاضغط وادخل للغرفة: ${link}`, p_meta: {}, p_reply_to: null });
      toast('انرسلت الدعوة ✓'); r.querySelector('b').textContent += ' ✓';
    } catch (er) { toast('ما انرسلت: ' + er.message); r.disabled = false; }
  };
}

// دخول من رابط دعوة، أو لعب سريع
async function ready() { for (let i = 0; i < 60 && !$('join'); i++) await wait(100); await wait(500); }
async function joinCode(c) {
  await ready();
  const inp = $('roomInput'), j = $('join'); if (!inp || !j) return;
  inp.value = c; j.click();
}
async function quick() {
  await ready();
  const box = document.createElement('div'); box.id = 'hgiSearch';
  box.innerHTML = `<div class="sp"></div><b>جاري البحث عن خصم بـ ${NAMES[GAME]}…</b><small>إذا ماكو أحد هسه، نسويلك غرفة وأول واحد يضغط «لعب سريع» يدخل وياك</small><button type="button">إلغاء</button>`;
  document.body.appendChild(box);
  box.querySelector('button').onclick = () => { box.remove(); rpc('ha_match_cancel').catch(() => {}); };
  try {
    const found = await rpc('ha_match_take', { p_game: GAME });
    if (found) { box.remove(); toast('لكينالك خصم! 🎉'); return joinCode(found); }
    $('create')?.click();
    for (let i = 0; i < 80 && !inRoom(); i++) await wait(150);
    if (!inRoom()) throw new Error('ما انسوت الغرفة');
    await rpc('ha_match_offer', { p_game: GAME, p_code: code() });
    box.querySelector('b').textContent = 'سوينا غرفة، ننتظر خصم يدخل…';
    // لمن يدخل الخصم تتغير الحالة ونشيل شاشة الانتظار
    for (let i = 0; i < 360 && document.body.contains(box); i++) {
      await wait(1000);
      if (!/شارك|بانتظار|انتظار/.test($('status')?.textContent || '')) { box.remove(); toast('دخل خصم! 🎮'); break; }
    }
    if (document.body.contains(box)) { box.querySelector('b').textContent = 'محد دخل بعد. تكدر تدعي صديق أو تنتظر.'; }
  } catch (e) { box.remove(); toast(e.message); }
}
const jc = (sp.get('join') || '').toUpperCase();
if (/^[A-F0-9]{8}$/.test(jc)) joinCode(jc);
else if (sp.get('quick') === '1') quick();
else if (/^[0-9a-f-]{36}$/i.test(sp.get('chat') || '')) (async () => {
  // من الرسائل: نسوي غرفة وندز للمحادثة بطاقة «ادخل اللعبة» (2026-12-31)
  await ready(); $('create')?.click();
  for (let i = 0; i < 80 && !inRoom(); i++) await wait(150);
  if (!inRoom()) return toast('ما انسوت الغرفة، جرّب مرة ثانية');
  try {
    await rpc('ha_chat_send', { conv: sp.get('chat'), p_kind: 'text', p_body: `🎮 تعال نلعب ${NAMES[GAME]}! اضغط «ادخل اللعبة»`, p_meta: { type: 'game_room', game: GAME, code: code() }, p_reply_to: null });
    toast('✅ انرسلت الدعوة بالرسائل، ننتظر صديقك يدخل');
    history.replaceState(null, '', location.pathname);
  } catch (e) { toast(e.message); }
})();
else if (sp.get('friend') === '1') (async () => { await ready(); $('create')?.click(); for (let i = 0; i < 80 && !inRoom(); i++) await wait(150); if (inRoom()) inviteSheet(); })();
})();
