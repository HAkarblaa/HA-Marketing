/* HA Marketing — بكل الصفحات: عدد الرسائل غير المقروءة على زر «الرسائل»، وتنبيه المكالمة الواردة. */
(() => {
'use strict';
if (window.HAChatNotify) return; window.HAChatNotify = true;
const file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
if (file === 'messages.html') return;
const base = new URL('./', document.currentScript?.src || location.href);
const URL_ = window.HA_CHAT_URL || 'https://marketing.hakrb.cc';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
const KEY_ = window.HA_CHAT_KEY || KEY;
function session() { try { const s = JSON.parse(localStorage.getItem('ha-marketing-auth') || 'null'); return s?.access_token && s.user && !s.user.is_anonymous ? s : null; } catch { return null; } }
if (!session()) return;

const css = document.createElement('style');
css.textContent = `.ha-chat-badge{position:absolute;top:-6px;left:-8px;min-width:18px;height:18px;border-radius:9px;background:#ef4444;color:#fff;font:bold 10px/18px Tahoma,Arial;text-align:center;padding:0 4px;border:2px solid #fff;z-index:2}
.ha-rbn-icon,.ha-bottom .nicon{position:relative}
.hc-banner{position:fixed;top:calc(10px + env(safe-area-inset-top,0px));left:10px;right:10px;max-width:520px;margin:0 auto;z-index:2147483000;background:#10243e;color:#fff;border-radius:18px;padding:12px;display:flex;align-items:center;gap:10px;box-shadow:0 12px 34px rgba(0,0,0,.35);font-family:Tahoma,Arial,sans-serif;direction:rtl}
.hc-banner .av{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-weight:bold;background:#f59e0b;flex:none}
html body .hc-banner b,html body .hc-banner small{color:#fff!important}.hc-banner b{display:block;font-size:14px}.hc-banner small{font-size:12px;opacity:.85}
.hc-banner button{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-size:19px;flex:none;border:0;color:#fff;cursor:pointer}`;
document.head.appendChild(css);

async function rpc(name, body) {
  const s = session(); if (!s) throw new Error('no session');
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: KEY_, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// زر «الرسائل» + الشارة
function ensureLinks() {
  for (const nav of document.querySelectorAll('.ha-bottom-inner, .ha-modern-bottominner, .bottom-inner')) {
    if (nav.querySelector('a[href*="messages.html"]')) continue;
    const tpl = nav.querySelector('a[href*="account"]') || nav.querySelector('a:last-child'); if (!tpl) continue;
    const a = tpl.cloneNode(true); a.classList.remove('active', 'on'); a.href = new URL('messages.html', base).href;
    const label = [...a.querySelectorAll('span')].pop(); if (label) label.textContent = 'الرسائل';
    const icon = a.querySelector('.nicon, .ico, span'); if (icon && icon !== label) icon.innerHTML = '💬';
    nav.insertBefore(a, tpl);
  }
}
function setBadge(n) {
  ensureLinks();
  for (const a of document.querySelectorAll('a[href*="messages.html"]:not([href*="support="]):not([href*="privacy="])')) {
    const host = a.querySelector('.ha-unav-ic, .ha-rbn-icon, .nicon, .ico, .ic, .i') || a;
    let b = host.querySelector('.ha-chat-badge');
    if (!b) { b = document.createElement('span'); b.className = 'ha-chat-badge'; host.appendChild(b); }
    b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
  }
}
let lastN = 0, refreshed = false;
addEventListener('ha:nav-rendered', () => setBadge(lastN));
async function refresh() {
  rpc('ha_touch_seen').catch(() => {}); // متصل + «وصلت» للرسائل + نقاط اليوم
  try { const n = await rpc('ha_chat_unread_total'); if (n > lastN && refreshed) bumpHeads(); lastN = n; setBadge(n); refreshed = true; } catch {}
  try { const ring = await rpc('ha_chat_ringing'); if (ring[0]) showCall(ring[0]); else hideCall(); } catch {}
}

// تنبيه المكالمة الواردة
let shown = null;
function showCall(c) {
  if (shown === c.id) return; hideCall(); shown = c.id;
  const name = c.kind === 'direct' ? (c.from?.name || 'مكالمة') : (c.title || 'مجموعة');
  const el = document.createElement('div'); el.className = 'hc-banner'; el.id = 'hcBanner';
  el.innerHTML = `<span class="av">${(name || '؟').trim()[0]}</span><span style="flex:1;min-width:0"><b></b><small>${c.media === 'video' ? '📹 مكالمة فيديو واردة' : '📞 مكالمة صوتية واردة'}</small></span>
    <button style="background:#ef4444" data-x aria-label="رفض">✕</button><button style="background:#22c55e" data-ok aria-label="رد">📞</button>`;
  el.querySelector('b').textContent = name;
  el.querySelector('[data-ok]').onclick = () => { nativeStop(); location.href = new URL(`messages.html?call=${c.id}&answer=1`, base).href; };
  el.querySelector('[data-x]').onclick = () => { hideCall(); rpc('ha_chat_call_update', { p_call: c.id, p_state: 'declined' }).catch(() => {}); };
  document.body.appendChild(el);
  if (!nativeRing() && navigator.vibrate) navigator.vibrate([500, 300, 500, 300, 500]);
}
function nativeRing() { return !!(window.HAAndroid && window.HAAndroid.callRingApiVersion >= 1); }
function nativeStop() { try { if (window.HAAndroid && window.HAAndroid.stopCallRing) window.HAAndroid.stopCallRing(); } catch {} }
function hideCall() { if (shown) nativeStop(); document.getElementById('hcBanner')?.remove(); shown = null; }

// الوقت الحقيقي (إذا مكتبة supabase موجودة بالصفحة) وإلا تحديث كل شوية
let delivT = null; // «وصلت» (صحين) للمرسل حتى لو احنا بصفحة ثانية
function realtime() {
  if (!window.supabase?.createClient) return false;
  try {
    const db = window.supabase.createClient(URL_, KEY_, { auth: { storageKey: 'ha-marketing-auth', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
    const me = session().user.id;
    // نربط الوقت الحقيقي بحساب المستخدم قبل الاشتراك (وإلا ما توصل التغييرات)
    try { db.realtime.setAuth(session().access_token); } catch {}
    db.channel('ha-notify-' + me)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ha_chat_messages' }, ({ new: m }) => { if (m.sender_id !== me && m.kind !== 'system') { lastN++; setBadge(lastN); if (m.kind !== 'call') bumpHeads(); clearTimeout(delivT); delivT = setTimeout(() => rpc('ha_chat_mark_delivered').catch(() => {}), 700); } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ha_chat_call_participants', filter: 'user_id=eq.' + me }, () => refresh())
      .subscribe();
    return true;
  } catch { return false; }
}
// ---------- فقاعات المحادثات (مثل الماسنجر): 3 أشخاص + ⚙️ ----------
const HK = 'ha_chat_heads', SK = 'ha_chat_heads_seen', OFF = 'ha_chat_heads_off';
const ss = { get(k, d) { try { return JSON.parse(sessionStorage.getItem(k) || 'null') ?? d; } catch { return d; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const headsOff = () => { try { return localStorage.getItem(OFF) === '1'; } catch { return false; } };
let heads = ss.get(HK, []), convs = {}, pullT = null;
const hcss = document.createElement('style');
hcss.textContent = `#hcHeads{position:fixed;right:10px;top:34%;z-index:2147482000;display:flex;flex-direction:column;gap:10px;direction:rtl}
#hcHeads button{position:relative;width:56px;height:56px;border-radius:50%;border:3px solid #fff;padding:0;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.28)!important;background:#0f62c9!important;color:#fff!important;font:bold 22px Tahoma,Arial!important;display:grid!important;place-items:center;animation:hcPop .25s ease-out;overflow:visible!important}
#hcHeads button img{width:100%;height:100%;border-radius:50%;object-fit:cover}
#hcHeads .gear{background:#fff!important;color:#334155!important;font-size:22px;width:46px;height:46px;margin-inline-start:5px}
#hcHeads .n{position:absolute;top:-4px;left:-4px;min-width:20px;height:20px;border-radius:10px;background:#ef4444;color:#fff;font:bold 11px/20px Tahoma;padding:0 5px;border:2px solid #fff}
@keyframes hcPop{from{transform:scale(.3);opacity:0}to{transform:scale(1);opacity:1}}
#hcHeadMenu{position:fixed;right:76px;z-index:2147482001;background:#fff;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.25);padding:6px;min-width:210px;font:14px Tahoma,Arial;direction:rtl}
#hcHeadMenu button{display:block;width:100%;text-align:start;border:0;background:none;padding:11px 12px;border-radius:10px;font:inherit;color:#10243e;cursor:pointer}
#hcHeadMenu button:hover{background:#f1f5f9}
#hcPanel{position:fixed;inset:auto 0 0 0;height:min(86vh,760px);z-index:2147482002;background:#fff;border-radius:20px 20px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.3);display:flex;flex-direction:column;overflow:hidden;max-width:560px;margin:0 auto}
#hcPanel .bar{display:flex;align-items:center;justify-content:space-between;padding:6px 10px;background:#0f62c9;color:#fff;font:bold 13px Tahoma;direction:rtl}
#hcPanel .bar button{border:0;background:rgba(255,255,255,.2);color:#fff;border-radius:10px;height:30px;padding:0 10px;font:inherit;cursor:pointer}
#hcPanel iframe{flex:1;border:0;width:100%}
#hcDim{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:2147482001}`;
document.head.appendChild(hcss);
const convTitle = (c) => (c.kind === 'support' && c.role === 'member') ? 'دعم HA Marketing' : (c.title || 'محادثة');
function drawHeads() {
  let box = document.getElementById('hcHeads');
  if (headsOff() || !heads.length || document.getElementById('hcPanel')) { box?.remove(); return; }
  if (!box) { box = document.createElement('div'); box.id = 'hcHeads'; document.body.appendChild(box); }
  box.innerHTML = '';
  for (const id of heads.slice(0, 3)) {
    const c = convs[id] || { id, title: 'محادثة' }, t = convTitle(c);
    const b = document.createElement('button'); b.type = 'button'; b.title = t;
    const col = ['#0f62c9', '#0b8f7a', '#f59e0b', '#7c3aed', '#db2777', '#0891b2'][[...String(id)].reduce((h, ch) => h + ch.charCodeAt(0), 0) % 6]; b.style.setProperty('background', col, 'important'); b.setAttribute('aria-label', 'محادثة ' + t);
    if (c.avatar && /^https:\/\//.test(c.avatar)) { const im = new Image(); im.alt = ''; im.src = c.avatar; im.onerror = () => { b.textContent = t.trim()[0] || '؟'; }; b.appendChild(im); } else b.textContent = t.trim()[0] || '؟';
    if (c.unread) { const n = document.createElement('span'); n.className = 'n'; n.textContent = c.unread > 99 ? '99+' : c.unread; b.appendChild(n); }
    b.onclick = () => openPanel(id);
    box.appendChild(b);
  }
  const g = document.createElement('button'); g.type = 'button'; g.className = 'gear'; g.textContent = '⚙️'; g.setAttribute('aria-label', 'إعدادات الفقاعات');
  g.onclick = (e) => headMenu(e.currentTarget); box.appendChild(g);
}
function headMenu(anchor) {
  document.getElementById('hcHeadMenu')?.remove();
  const m = document.createElement('div'); m.id = 'hcHeadMenu';
  m.style.top = Math.max(10, anchor.getBoundingClientRect().top - 60) + 'px';
  m.innerHTML = '<button data-a="all">💬 فتح كل الرسائل</button><button data-a="hide">✕ إخفاء الفقاعات هسه</button><button data-a="off">🔕 إيقاف الفقاعات نهائياً</button>';
  m.onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; m.remove(); if (!a) return;
    if (a === 'all') location.href = new URL('messages.html', base).href;
    if (a === 'hide') { heads = []; ss.set(HK, heads); drawHeads(); }
    if (a === 'off') { try { localStorage.setItem(OFF, '1'); } catch {} heads = []; ss.set(HK, heads); drawHeads(); }
  };
  document.body.appendChild(m);
  setTimeout(() => document.addEventListener('click', function close(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('click', close, true); } }, true), 0);
}
function openPanel(id) {
  closePanel();
  const c = convs[id] || {}; c.unread = 0;
  const dim = document.createElement('div'); dim.id = 'hcDim'; dim.onclick = closePanel;
  const p = document.createElement('div'); p.id = 'hcPanel';
  p.innerHTML = '<div class="bar"><span></span><span><button data-x="full">فتح بالكامل ⤢</button> <button data-x="close">تصغير ⌄</button></span></div>';
  p.querySelector('.bar span').textContent = convTitle(c);
  const f = document.createElement('iframe'); f.allow = 'microphone; camera; autoplay; clipboard-write';
  f.src = new URL('messages.html?embed=1&c=' + encodeURIComponent(id), base).href; p.appendChild(f);
  p.querySelector('[data-x="close"]').onclick = closePanel;
  p.querySelector('[data-x="full"]').onclick = () => { location.href = new URL('messages.html?c=' + encodeURIComponent(id), base).href; };
  document.body.append(dim, p); drawHeads();
}
function closePanel() { document.getElementById('hcPanel')?.remove(); document.getElementById('hcDim')?.remove(); drawHeads(); refresh(); }
async function pullHeads(first) {
  let list; try { list = await rpc('ha_chat_list'); } catch { return; }
  const seen = ss.get(SK, null), next = {};
  convs = {}; for (const c of list || []) { convs[c.id] = c; if (c.last) next[c.id] = c.last.id; }
  if (seen && !first) {
    const fresh = (list || []).filter((c) => c.unread > 0 && !c.muted && c.kind !== 'channel' && c.last && c.last.id !== seen[c.id] && c.last.sender !== session().user.id)
      .sort((a, b) => String(b.last_at).localeCompare(String(a.last_at)));
    for (const c of fresh.reverse()) { heads = [c.id, ...heads.filter((x) => x !== c.id)]; }
    heads = heads.slice(0, 3);
  }
  // اللي انقرت كلها تبقى فقاعة بدون رقم؛ اللي انحذفت من القائمة تنشال
  heads = heads.filter((id) => convs[id]);
  ss.set(SK, next); ss.set(HK, heads); drawHeads();
}
function bumpHeads() { if (headsOff()) return; clearTimeout(pullT); pullT = setTimeout(() => pullHeads(false), 700); }

function startAll() {
  refresh();
  pullHeads(!ss.get(SK, null));
  const live = realtime();
  setInterval(() => { if (!document.hidden) refresh(); }, live ? 60000 : 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  new MutationObserver(() => { if (lastN) setBadge(lastN); else ensureLinks(); }).observe(document.body, { childList: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startAll, { once: true }); else startAll();
})();
