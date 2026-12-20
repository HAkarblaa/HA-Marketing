/* HA Marketing — بكل الصفحات: عدد الرسائل غير المقروءة على زر «الرسائل»، وتنبيه المكالمة الواردة. */
(() => {
'use strict';
if (window.HAChatNotify) return; window.HAChatNotify = true;
const file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
if (file === 'messages.html') return;
const base = new URL('./', document.currentScript?.src || location.href);
const URL_ = 'https://marketing.hakrb.cc';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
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
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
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
  for (const a of document.querySelectorAll('a[href*="messages.html"]:not([href*="support="])')) {
    const host = a.querySelector('.ha-unav-ic, .ha-rbn-icon, .nicon, .ico, .ic, .i') || a;
    let b = host.querySelector('.ha-chat-badge');
    if (!b) { b = document.createElement('span'); b.className = 'ha-chat-badge'; host.appendChild(b); }
    b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
  }
}
let lastN = 0;
addEventListener('ha:nav-rendered', () => setBadge(lastN));
async function refresh() {
  try { const n = await rpc('ha_chat_unread_total'); lastN = n; setBadge(n); } catch {}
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
  el.querySelector('[data-ok]').onclick = () => { location.href = new URL(`messages.html?call=${c.id}&answer=1`, base).href; };
  el.querySelector('[data-x]').onclick = () => { hideCall(); rpc('ha_chat_call_update', { p_call: c.id, p_state: 'declined' }).catch(() => {}); };
  document.body.appendChild(el);
  if (navigator.vibrate) navigator.vibrate([500, 300, 500, 300, 500]);
}
function hideCall() { document.getElementById('hcBanner')?.remove(); shown = null; }

// الوقت الحقيقي (إذا مكتبة supabase موجودة بالصفحة) وإلا تحديث كل شوية
function realtime() {
  if (!window.supabase?.createClient) return false;
  try {
    const db = window.supabase.createClient(URL_, KEY, { auth: { storageKey: 'ha-marketing-auth', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
    const me = session().user.id;
    // نربط الوقت الحقيقي بحساب المستخدم قبل الاشتراك (وإلا ما توصل التغييرات)
    try { db.realtime.setAuth(session().access_token); } catch {}
    db.channel('ha-notify-' + me)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ha_chat_messages' }, ({ new: m }) => { if (m.sender_id !== me && m.kind !== 'system') { lastN++; setBadge(lastN); } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ha_chat_call_participants', filter: 'user_id=eq.' + me }, () => refresh())
      .subscribe();
    return true;
  } catch { return false; }
}
function startAll() {
  refresh();
  const live = realtime();
  setInterval(() => { if (!document.hidden) refresh(); }, live ? 60000 : 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  new MutationObserver(() => { if (lastN) setBadge(lastN); else ensureLinks(); }).observe(document.body, { childList: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startAll, { once: true }); else startAll();
})();
