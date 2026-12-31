/* HA Marketing — الرسائل: محادثات، مجموعات، قنوات، دعم، مرفقات، رسائل صوتية، ومكالمات (ha-chat-call.js). */
(() => {
'use strict';
const SUPA_URL = 'https://marketing.hakrb.cc';
const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6ImhhLW1hcmtldGluZyIsImlhdCI6MTc5NzI4NjQxMiwiZXhwIjoyMTEyNjQ2NDEyfQ.P3gzWv_hQ47FSYFoixb9AMR3996L-YPP2mTLn4RjA_w';
const BUCKET = 'ha-chat';
// وضع الفقاعة (فقاعة أندرويد أو نافذة المحادثة الصغيرة بالموقع): بدون الشريط السفلي
const SP0 = new URLSearchParams(location.search);
const BUBBLE = SP0.get('bubble') === '1' || SP0.get('embed') === '1';
if (BUBBLE) document.documentElement.classList.add('hc-bubble');
const PAGE = 40;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const db = window.HA_CHAT_DB || supabase.createClient(window.HA_CHAT_URL || SUPA_URL, window.HA_CHAT_KEY || SUPA_KEY, {
  auth: { storageKey: 'ha-marketing-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
window.HA_CHAT_DB = db;

const S = { me: null, convs: [], tab: 'chats', filter: 'all', open: null, msgs: new Map(), members: [], oldest: null, hasMore: false,
  reply: null, reacts: new Map(), live: null, online: new Set(), typingTimer: null, lastTyping: 0, urls: new Map(), rec: null, readTimer: null, newKind: 'group', picked: new Map() };

// ---------- أدوات ----------
const ICON = {
  send: '<svg viewBox="0 0 24 24"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/></svg>',
};
const COLORS = ['#f59e0b', '#ec4899', '#7c3aed', '#0ea5e9', '#16a34a', '#ef4444', '#0f766e', '#2563eb', '#d97706', '#64748b'];
const colorOf = (s) => { let h = 0; for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const initials = (t) => { const w = String(t || '؟').trim().split(/\s+/); return (w[0]?.[0] || '؟') + (w.length > 1 && w[0].length < 3 ? (w[1]?.[0] || '') : ''); };
function avatar(title, url, cls = '', online = false) {
  const style = url ? `background-image:url('${esc(url)}')` : `background:${colorOf(title)}`;
  return `<span class="hc-av ${cls}" style="${style}">${url ? '' : esc(initials(title))}${online ? '<span class="dot"></span>' : ''}</span>`;
}
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }
function errMsg(e) { const m = e?.message || String(e || ''); return /fetch|network|Failed/i.test(m) ? 'تحقق من النت وحاول مرة ثانية' : m.replace(/^.*?: /, '') || 'صار خطأ'; }
async function rpc(name, args) { const { data, error } = await db.rpc(name, args || {}); if (error) throw error; return data; }
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('ar-IQ', { hour: 'numeric', minute: '2-digit' });
function fmtWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso), now = new Date(), days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  if (days === 0) return fmtTime(iso);
  if (days === 1) return 'أمس';
  if (days < 7) return d.toLocaleDateString('ar-IQ', { weekday: 'long' });
  return d.toLocaleDateString('ar-IQ', { day: 'numeric', month: 'numeric', year: '2-digit' });
}
function dayLabel(iso) { const w = fmtWhen(iso); return /:/.test(w) ? 'اليوم' : w; }
const fmtDur = (s) => { s = Math.max(0, Math.round(s || 0)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };
function tagOf(p) {
  if (!p) return '';
  if (p.admin) return 'إدارة';
  const r = `${p.type || ''} ${p.role || ''}`.toLowerCase();
  if (/driver|taxi|delivery|tuktuk|stoota|cargo|سائق|مندوب/.test(r)) return 'سائق';
  if (/seller|store|shop|متجر/.test(r)) return 'متجر';
  if (/provider|service|خدمة/.test(r)) return 'مقدّم خدمة';
  if (/teacher|مدرس/.test(r)) return 'مدرّس';
  if (r.includes('employee')) return 'موظف';
  return '';
}
function preview(m, conv) {
  if (!m) return conv?.kind === 'channel' ? 'قناة' : conv?.kind === 'group' ? 'مجموعة' : '';
  if (m.deleted) return '🚫 انحذفت هاي الرسالة';
  const who = conv && conv.kind === 'group' && m.sender_name ? m.sender_name.split(' ')[0] + ': ' : '';
  const k = { image: '📷 صورة', voice: '🎤 رسالة صوتية', video: '🎬 فيديو', file: '📄 ' + (m.meta?.name || 'ملف'), location: '📍 موقع',
    order: '📦 ' + (m.meta?.title || 'طلب'), contact: '👤 ' + (m.meta?.name || 'جهة اتصال'), call: (m.meta?.media === 'video' ? '📹 ' : '📞 ') + (m.body || 'مكالمة'), game: '❌⭕ تحدي XO', gift: '🎁 ' + (m.meta?.name || 'هدية') };
  if (m.kind === 'system') return m.body || '';
  return who + (k[m.kind] ? k[m.kind] + (m.kind === 'image' && m.body ? ': ' + m.body : '') : (m.body || ''));
}
function linkify(t) {
  return esc(t).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
}
async function signed(path) {
  if (!path) return '';
  const c = S.urls.get(path);
  if (c && c.exp > Date.now()) return c.url;
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) return '';
  const url = /^https?:/.test(data.signedUrl) ? data.signedUrl : (window.HA_CHAT_URL || SUPA_URL) + '/storage/v1' + data.signedUrl;
  S.urls.set(path, { url, exp: Date.now() + 3300e3 });
  return url;
}

// ---------- التنقّل (زر الرجوع بالتلفون يرجع خطوة) ----------
const VIEWS = ['vList', 'vSearch', 'vChat', 'vInfo', 'vNew'];
function show(view) {
  for (const v of VIEWS) $(v).classList.toggle('on', v === view);
  $('nav').hidden = view !== 'vList';
  if (view !== 'vChat') { closeEmoji(); }
}
function go(hash) { if (location.hash !== hash) history.pushState(null, '', hash || location.pathname + location.search); route(); }
function back() { if (history.length > 1 && location.hash) history.back(); else go(''); }
async function route() {
  const h = location.hash.slice(1), p = new URLSearchParams(h);
  closeSheet();
  if (p.get('c')) return openChat(p.get('c'));
  S.open = null; unsubscribeTyping();
  if (h === 'search') { show('vSearch'); setTimeout(() => $('q').focus(), 50); return; }
  if (p.get('info')) return openInfo(p.get('info'));
  if (h === 'new-group' || h === 'new-channel') { openNew(h === 'new-channel' ? 'channel' : 'group'); return; }
  show('vList'); renderList();
  try { const B = window.HABubble; if (B && typeof B.list === 'function') B.list(); } catch {}
}
window.addEventListener('popstate', route);
document.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) { e.preventDefault(); back(); } });

// ---------- الشيت (قوائم منبثقة) ----------
function openSheet(html) { $('sheet').onclick = null; $('sheet').innerHTML = html; $('sheet').classList.add('on'); $('dim').classList.add('on'); }
function closeSheet() { $('sheet').classList.remove('on'); $('dim').classList.remove('on'); }
$('dim').onclick = closeSheet;
function menu(items) {
  openSheet('<div class="hc-menu">' + items.map((it, i) => `<button data-i="${i}" class="${it.red ? 'red' : ''}">${it.icon || ''} ${esc(it.t)}</button>`).join('') + '</div>');
  $('sheet').querySelectorAll('button[data-i]').forEach((b) => { b.onclick = () => { closeSheet(); items[+b.dataset.i].fn(); }; });
}
// ⚙️ إعدادات الفقاعات (داخل فقاعة أندرويد)
function bubbleSettings() {
  const B = window.HABubble; if (!B) return;
  const on = (() => { try { return B.enabled(); } catch { return true; } })();
  menu([
    { icon: on ? '🔕' : '💬', t: on ? 'إيقاف فقاعات المحادثات' : 'تشغيل فقاعات المحادثات', fn: () => { try { B.setEnabled(!on); } catch {} toast(on ? 'وقفت الفقاعات' : 'اشتغلت الفقاعات'); } },
    { icon: '⚙️', t: 'إعدادات الفقاعات بالتلفون (منو يطلع بفقاعة)', fn: () => { try { B.settings(); } catch {} } },
    { icon: '📱', t: 'فتح التطبيق', fn: () => { try { B.openApp(); } catch {} } },
  ]);
}
if (window.HABubble) {
  // بالمحادثة ماكو ⚙️ (صارت داخل ⋮)، بس بالقائمة يبقى
  for (const h of document.querySelectorAll('#vList .hc-hd')) {
    const g = document.createElement('button'); g.className = 'hc-ib plain hc-gear'; g.setAttribute('aria-label', 'إعدادات الفقاعات'); g.textContent = '⚙️'; g.onclick = bubbleSettings; h.appendChild(g);
  }
}
function confirmBox(text, yes, fn) {
  openSheet(`<h3>${esc(text)}</h3><div style="display:flex;gap:8px"><button class="hc-btn danger" id="cfYes" style="flex:1">${esc(yes)}</button><button class="hc-btn ghost" id="cfNo" style="flex:1">إلغاء</button></div>`);
  $('cfYes').onclick = () => { closeSheet(); fn(); }; $('cfNo').onclick = closeSheet;
}

// ---------- قائمة المحادثات ----------
async function loadList() {
  try { S.convs = await rpc('ha_chat_list'); renderList(); updateBadge(); }
  catch (e) { $('list').innerHTML = `<div class="hc-empty"><b>ما انفتحت الرسائل</b>${esc(errMsg(e))}</div>`; }
}
function convRow(c) {
  const peerOnline = c.kind === 'direct' && c.peer && S.online.has(c.peer.id);
  const last = c.last, mine = last && last.sender === S.me.id && !['system', 'call'].includes(last.kind);
  const tick = mine && !last.deleted ? (c.kind === 'direct' ? tickHtml(last.id, c.peer_read || 0, c.peer_delivered || 0) : '<span class="hc-tick">✓</span>') : '';
  const tag = c.kind === 'direct' ? tagOf(c.peer) : c.kind === 'channel' ? 'قناة' : c.kind === 'support' ? '' : '';
  const verified = c.kind === 'support' || (c.peer && c.peer.admin);
  const title = c.kind === 'support' && c.role === 'member' ? 'دعم HA Marketing' : c.title;
  const av = c.kind === 'support' && c.role === 'member' ? '<span class="hc-av" style="background:linear-gradient(135deg,#078a63,#08a974)">HA</span>' : avatar(title, c.avatar, '', peerOnline);
  return `<button class="hc-row" data-c="${c.id}">${av}<span class="hc-rb"><span class="hc-rt"><b>${esc(title)}${verified ? '<span class="hc-vf">✓</span>' : ''}${tag ? `<span class="hc-tag">${tag}</span>` : ''}${c.muted ? '<span class="hc-ico">🔕</span>' : ''}${c.pinned ? '<span class="hc-ico">📌</span>' : ''}</b><time class="${c.unread ? 'new' : ''}">${fmtWhen(c.last_at)}</time></span>
    <span class="hc-rs"><p>${tick}${esc(preview(last, c))}</p>${c.unread ? `<span class="hc-cnt ${c.muted ? 'muted' : ''}">${c.unread > 99 ? '99+' : c.unread}</span>` : ''}</span></span></button>`;
}
function renderList() {
  if (!S.me) return;
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  $('chips').hidden = S.tab === 'calls' || S.tab === 'contacts';
  $('stories').hidden = S.tab !== 'chats';
  if (S.tab === 'calls') return renderCalls();
  if (S.tab === 'contacts') return renderContacts();
  try { drawChips(); } catch {}
  const reqs = S.convs.filter((c) => c.request);
  let rows = S.convs.filter((c) => S.tab === 'groups' ? ['group', 'channel'].includes(c.kind) : true);
  if (S.filter === 'requests') rows = reqs; else rows = rows.filter((c) => !c.request);
  if (S.filter === 'requests') {}
  else if (S.filter === 'archived') rows = rows.filter((c) => c.archived); else rows = rows.filter((c) => !c.archived);
  if (S.filter === 'unread') rows = rows.filter((c) => c.unread > 0);
  if (S.filter === 'pinned') rows = rows.filter((c) => c.pinned);
  if (String(S.filter).startsWith('f:')) { const f = folders().find((x) => 'f:' + x.id === S.filter); rows = f ? rows.filter((c) => f.convs.includes(c.id)) : rows; }
  let html = '';
  if (S.tab === 'chats' && S.filter === 'requests') html += `<button class="hc-reqbar" data-reqback>→ رجوع • طلبات المراسلة (${reqs.length})</button>`;
  else if (S.tab === 'chats' && reqs.length) html += `<button class="hc-reqbar" data-reqs>📩 طلبات المراسلة <b>${reqs.length}</b></button>`;
  if (S.tab === 'groups') {
    html += `<div style="display:flex;gap:8px;padding:12px 14px 4px"><button class="hc-btn ghost" data-new="group" style="flex:1">👥 مجموعة جديدة</button><button class="hc-btn ghost" data-new="channel" style="flex:1">📢 قناة جديدة</button></div>`;
  }
  if (!rows.length) {
    html += S.tab === 'groups'
      ? '<div class="hc-empty"><b>ماكو مجموعات بعد</b>سوّي مجموعة لأصدقائك أو قناة تنشر بيها، أو ابحث عن مجموعة عامة.</div>'
      : S.filter !== 'all' ? '<div class="hc-empty">ماكو محادثات هنا.</div>'
      : '<div class="hc-empty"><b>ماكو محادثات بعد</b>دوس زر ➕ أو ابحث عن شخص باليوزر أو الاسم أو الرقم وابدي.<br><br><button class="hc-btn ghost" data-support>💬 راسل دعم HA Marketing</button></div>';
  }
  const pins = S.filter === 'all' ? rows.filter((c) => c.pinned) : [];
  if (pins.length && pins.length < rows.length) html += '<div class="hc-sec2">📌 المثبّتة</div>' + pins.map(convRow).join('') + '<div class="hc-sec2">الكل</div>' + rows.filter((c) => !c.pinned).map(convRow).join('');
  else html += rows.map(convRow).join('');
  $('list').innerHTML = html;
  const tb = document.querySelector('[data-tab="chats"]');
  if (tb) { const n = S.convs.filter((c) => !c.archived && !c.request && c.unread > 0).length; tb.innerHTML = 'المحادثات' + (n ? `<i class="hc-tbn">${n > 99 ? '99+' : n}</i>` : ''); }
}
$('list').addEventListener('click', async (e) => {
  if (e.target.closest('[data-reqs]')) { S.filter = 'requests'; return renderList(); }
  if (e.target.closest('[data-reqback]')) { S.filter = 'all'; $('chips').querySelectorAll('.hc-chip').forEach((x) => x.classList.toggle('on', x.dataset.f === 'all')); return renderList(); }
  if (e.target.closest('[data-cadd]')) return addContactSheet();
  const cm = e.target.closest('[data-cmsg]'); if (cm) { e.stopPropagation(); try { return go('#c=' + await openDirect(cm.dataset.cmsg)); } catch (er) { return toast(errMsg(er)); } }
  const cc = e.target.closest('[data-ccall]'); if (cc) { e.stopPropagation(); return callContact(cc.dataset.ccall, 'voice'); }
  const ct = e.target.closest('[data-contact]'); if (ct) return contactMenu(ct.dataset.contact);
  const row = e.target.closest('[data-c]'); if (row) { if (Date.now() - (S.lpAt || 0) < 700) return; return go('#c=' + row.dataset.c); }
  const nw = e.target.closest('[data-new]'); if (nw) return go('#new-' + nw.dataset.new);
  if (e.target.closest('[data-support]')) return openSupport();
  const call = e.target.closest('[data-recall]'); if (call) { e.stopPropagation(); return window.HAChatCall.start(call.dataset.recall, call.dataset.media); }
  const open = e.target.closest('[data-open]'); if (open) return go('#c=' + open.dataset.open);
});
document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { S.tab = b.dataset.tab; renderList(); }; });
// 2026-12-31: مجلدات يسويها المستخدم بنفسه (الأهل، الدراسة، العمل…) بدل «غير مقروءة/المثبّتة/المؤرشفة». محفوظة على هذا الجهاز.
const FKEY = 'ha_chat_folders_v1';
function folders() { try { const v = JSON.parse(localStorage.getItem(FKEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
function saveFolders(v) { try { localStorage.setItem(FKEY, JSON.stringify(v)); } catch {} drawChips(); prefsDirty(); }
function drawChips() {
  const fs = folders(), cur = S.filter;
  $('chips').innerHTML = `<button class="hc-chip ${cur === 'all' ? 'on' : ''}" data-f="all">الكل</button>` +
    fs.map((f) => { const n = S.convs.filter((c) => f.convs.includes(c.id) && c.unread > 0).length; return `<button class="hc-chip ${cur === 'f:' + f.id ? 'on' : ''}" data-f="f:${f.id}">${esc(f.emoji || '📁')} ${esc(f.name)}${n ? ` <em>${n}</em>` : ''}</button>`; }).join('') +
    '<button class="hc-chip hc-chip-add" data-fadd>＋ مجلد</button>';
}
function folderSheet(conv) {
  const fs = folders();
  const sug = [['👨‍👩‍👧', 'الأهل'], ['📚', 'الدراسة'], ['💼', 'العمل'], ['🤝', 'الأصدقاء']].filter(([, n]) => !fs.some((f) => f.name === n));
  openSheet(`<h3>${conv ? '📁 أضف «' + esc(conv.title) + '» لمجلد' : '📁 مجلد جديد'}</h3>` +
    (conv && fs.length ? '<div class="hc-menu">' + fs.map((f) => `<button data-ft="${f.id}">${f.convs.includes(conv.id) ? '✅' : '⬜'} ${esc(f.emoji || '📁')} ${esc(f.name)}</button>`).join('') + '</div>' : '') +
    (sug.length ? '<div class="hc-fsug">' + sug.map(([e, n]) => `<button data-fs="${e}|${n}">${e} ${n}</button>`).join('') + '</div>' : '') +
    '<div class="hc-fnew"><input id="fName" maxlength="20" placeholder="أو اكتب اسم مجلد"><button class="hc-btn" id="fMake">إضافة</button></div>');
  const make = (emoji, name) => { name = (name || '').trim(); if (!name) return; const v = folders(); if (v.some((f) => f.name === name)) return toast('المجلد موجود'); v.push({ id: Date.now().toString(36), name, emoji, convs: conv ? [conv.id] : [] }); saveFolders(v); closeSheet(); toast(conv ? '✅ انضافت للمجلد' : '✅ انضاف المجلد'); renderList(); };
  $('sheet').onclick = (e) => {
    const t = e.target.closest('[data-ft]'), sg = e.target.closest('[data-fs]');
    if (t) { const v = folders(), f = v.find((x) => x.id === t.dataset.ft); if (f) { f.convs = f.convs.includes(conv.id) ? f.convs.filter((x) => x !== conv.id) : [...f.convs, conv.id]; saveFolders(v); } closeSheet(); renderList(); return; }
    if (sg) { const [e2, n] = sg.dataset.fs.split('|'); make(e2, n); return; }
    if (e.target.id === 'fMake') make('📁', $('fName').value);
  };
}
function folderMenu(id) {
  const v = folders(), f = v.find((x) => x.id === id); if (!f) return;
  menu([
    { icon: '✏️', t: 'تغيير الاسم', fn: () => { const n = prompt('اسم المجلد', f.name); if (n && n.trim()) { f.name = n.trim().slice(0, 20); saveFolders(v); } } },
    { icon: '🗑️', t: 'حذف المجلد (المحادثات تبقى)', red: true, fn: () => { saveFolders(v.filter((x) => x.id !== id)); if (S.filter === 'f:' + id) S.filter = 'all'; drawChips(); renderList(); } },
  ]);
}
$('chips').addEventListener('click', (e) => {
  if (e.target.closest('[data-fadd]')) return folderSheet(null);
  const c = e.target.closest('[data-f]'); if (!c) return; S.filter = c.dataset.f; $('chips').querySelectorAll('.hc-chip').forEach((x) => x.classList.toggle('on', x === c)); renderList(); });
$('chips').addEventListener('contextmenu', (e) => { const c = e.target.closest('[data-f^="f:"]'); if (!c) return; e.preventDefault(); folderMenu(c.dataset.f.slice(2)); });
{ let t = null; $('chips').addEventListener('touchstart', (e) => { const c = e.target.closest('[data-f^="f:"]'); if (!c) return; t = setTimeout(() => { t = null; folderMenu(c.dataset.f.slice(2)); }, 600); }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach((ev) => $('chips').addEventListener(ev, () => { if (t) { clearTimeout(t); t = null; } }, { passive: true })); }
drawChips();
$('openSearch').onclick = () => go('#search'); $('btnSearch').onclick = () => storyComposer();
$('fab').onclick = () => menu([
  { icon: '👤', t: 'إضافة جهة اتصال', fn: () => addContactSheet() },
  { icon: '💬', t: 'محادثة جديدة', fn: () => go('#search') },
  { icon: '👥', t: 'مجموعة جديدة', fn: () => go('#new-group') },
  { icon: '📢', t: 'قناة جديدة (مثل التلكرام)', fn: () => go('#new-channel') },
  { icon: '🛟', t: 'راسل الدعم', fn: openSupport },
]);
// ضغطة مطوّلة على المحادثة: الخيارات (كتم، تثبيت، أرشفة، حظر…)
(() => {
  let t = null;
  const start = (e) => { const row = e.target.closest('[data-c]'); if (!row) return; t = setTimeout(() => { S.lpAt = Date.now(); rowMenu(row.dataset.c); }, 550); };
  const stop = () => clearTimeout(t);
  $('list').addEventListener('touchstart', start, { passive: true }); $('list').addEventListener('touchend', stop); $('list').addEventListener('touchmove', stop, { passive: true });
  $('list').addEventListener('contextmenu', (e) => { const row = e.target.closest('[data-c]'); if (!row) return; e.preventDefault(); S.lpAt = Date.now(); rowMenu(row.dataset.c); });
})();
async function clearChat(c) {
  const name = c.kind === 'support' && c.role === 'member' ? 'دعم HA Marketing' : c.title;
  confirmBox('تحذف المحادثة ويا ' + name + '؟ تنمسح الرسائل من عندك بس، والطرف الثاني تبقى عنده.', 'حذف', async () => {
    try { await rpc('ha_chat_clear', { conv: c.id }); if (S.open?.id === c.id) go('#'); await loadList(); toast('انحذفت المحادثة 🗑️'); }
    catch (e) { toast(/ha_chat_clear|PGRST202|function/i.test(String(e?.message || e)) ? 'الحذف بعده يتجهز، جرّب بعد شوية' : errMsg(e)); }
  });
}
function rowMenu(id) {
  const c = S.convs.find((x) => x.id === id); if (!c) return;
  const prefs = async (p) => { const muted = 'muted_until' in p ? p.muted_until : (c.muted ? '2999-01-01T00:00:00Z' : null); try { await rpc('ha_chat_set_prefs', { conv: c.id, p_muted_until: muted, p_archived: p.archived ?? null, p_pinned: p.pinned ?? null }); await loadList(); toast('تم'); } catch (e) { toast(errMsg(e)); } };
  const items = [{ icon: '💬', t: 'فتح المحادثة', fn: () => go('#c=' + c.id) }];
  if (c.kind === 'direct' && c.peer) items.push({ icon: '👤', t: 'الملف الشخصي', fn: () => showProfile(c.peer.id) });
  items.push(c.muted ? { icon: '🔔', t: 'إلغاء الكتم', fn: () => prefs({ muted_until: null }) } : { icon: '🔕', t: 'كتم الإشعارات', fn: () => prefs({ muted_until: '2999-01-01T00:00:00Z' }) });
  items.push({ icon: '📌', t: c.pinned ? 'إلغاء التثبيت' : 'تثبيت فوق', fn: () => prefs({ pinned: !c.pinned }) });
  items.push({ icon: '📁', t: 'إضافة لمجلد', fn: () => folderSheet(c) });
  items.push({ icon: '🗂️', t: c.archived ? 'إرجاع من الأرشيف' : 'أرشفة', fn: () => prefs({ archived: !c.archived }) });
  if (c.unread && c.last) items.push({ icon: '✅', t: 'تعليم كمقروءة', fn: async () => { await rpc('ha_chat_mark_read', { conv: c.id, upto: c.last.id }).catch(() => {}); loadList(); } });
  if (c.kind === 'direct' && c.peer) items.push(c.peer.blocked
    ? { icon: '✅', t: 'إلغاء الحظر', fn: () => setBlock(c.peer.id, false) }
    : { icon: '⛔', t: 'حظر ' + c.title, red: true, fn: () => confirmBox('تحظر ' + c.title + '؟ ما يكدر يراسلك أو يتصل بيك أو يتابعك.', 'حظر', () => setBlock(c.peer.id, true)) });
  if (c.kind === 'direct' && c.peer) items.push({ icon: '🚩', t: 'إبلاغ عن ' + c.title, red: true, fn: () => reportSheet('user', c.peer.id, c.title) });
  else if (['group', 'channel'].includes(c.kind)) items.push({ icon: '🚩', t: 'إبلاغ عن ' + c.title, red: true, fn: () => reportSheet('conversation', c.id, c.title) });
  items.push({ icon: '🗑️', t: 'حذف المحادثة', red: true, fn: () => clearChat(c) });
  if (['group', 'channel'].includes(c.kind)) items.push({ icon: '🚪', t: 'مغادرة', red: true, fn: () => confirmBox('تطلع من ' + c.title + '؟', 'مغادرة', async () => { try { await rpc('ha_chat_leave', { conv: c.id }); await loadList(); } catch (e) { toast(errMsg(e)); } }) });
  menu(items);
}
// إطار الصورة حسب المستوى
function frameOf(level) { const l = +level || 1; return l >= 20 ? 'fr-diamond' : l >= 10 ? 'fr-gold' : l >= 6 ? 'fr-silver' : l >= 3 ? 'fr-bronze' : ''; }
// الإبلاغ (Google Play يطلبه لتطبيقات المحادثة)
const REASONS = [['spam', 'إزعاج أو رسائل مكررة'], ['abuse', 'إساءة أو تنمّر'], ['sexual', 'محتوى غير لائق'], ['violence', 'عنف أو تهديد'], ['scam', 'احتيال أو نصب'], ['fake', 'حساب وهمي أو انتحال'], ['other', 'شي ثاني']];
function reportSheet(type, id, label) {
  openSheet(`<h3>🚩 إبلاغ عن ${esc(label)}</h3><div class="hc-sec" style="text-align:start">شنو السبب؟</div>` + REASONS.map(([k, t]) => `<label class="hc-switch"><span>${t}</span><input type="radio" name="rpR" value="${k}"></label>`).join('') +
    `<label class="hc-field"><span>تفاصيل (اختياري)</span><textarea id="rpD" rows="2" maxlength="500"></textarea></label><button class="hc-btn block danger" id="rpS">إرسال البلاغ</button><p style="font-size:12px;color:var(--hc-mut);text-align:center">البلاغ يوصل للإدارة بدون ما يعرف الشخص منو بلّغ.</p>`);
  $('rpS').onclick = async () => {
    const r = document.querySelector('[name="rpR"]:checked')?.value; if (!r) return toast('اختار السبب');
    try { await rpc('ha_report', { p_type: type, p_id: String(id), p_reason: r, p_details: $('rpD').value || null }); closeSheet(); toast('وصل البلاغ للإدارة، شكراً 🙏'); } catch (e) { toast(errMsg(e)); }
  };
}
// الهدايا (تنشرى بالنقاط)
async function giftSheet() {
  const c = S.open; if (!c || c.kind !== 'direct') return toast('الهدايا بالمحادثات الخاصة بس');
  openSheet('<div class="hc-loading">جاري التحميل…</div>');
  const [cat, me] = await Promise.all([rpc('ha_gift_catalog').catch(() => []), rpc('ha_chat_profile', { uid: S.me.id }).catch(() => ({}))]);
  openSheet(`<h3>🎁 دز هدية لـ ${esc(c.title)}</h3><p style="margin:0 0 8px;font-size:13px;color:var(--hc-mut)">نقاطك: ⭐ ${me.points || 0} • نص قيمة الهدية تنضاف لنقاط صديقك</p><div class="hc-gifts">` +
    cat.map((g) => `<button data-g="${g.id}" ${me.points >= g.cost ? '' : 'disabled'}><span>${g.emoji}</span><b>${esc(g.name)}</b><small>⭐ ${g.cost}</small></button>`).join('') + '</div>');
  $('sheet').onclick = async (e) => { const b = e.target.closest('[data-g]'); if (!b || b.disabled) return; b.disabled = true; try { await rpc('ha_send_gift', { conv: c.id, p_gift: b.dataset.g }); closeSheet(); loadMessagesNew(); toast('وصلت الهدية 🎉'); } catch (er) { toast(errMsg(er)); b.disabled = false; } };
}
async function setBlock(uid, on) { try { await rpc('ha_chat_block', { target: uid, do_block: on }); toast(on ? 'انحظر' : 'انلغى الحظر'); await loadList(); } catch (e) { toast(errMsg(e)); } }

// الملف الشخصي (متابعة، مراسلة، حظر)
async function showProfile(uid) {
  if (!uid) return;
  openSheet('<div class="hc-loading">جاري التحميل…</div>');
  let p; try { p = await rpc('ha_chat_profile', { uid }); } catch (e) { return openSheet(`<div class="hc-empty">${esc(errMsg(e))}</div>`); }
  if (!p) return openSheet('<div class="hc-empty">ما انلكى الحساب</div>');
  const me = uid === S.me.id;
  openSheet(`<div class="hc-prof"><span class="hc-frame ${frameOf(p.level)}">${avatar(p.name, p.avatar, '', S.online.has(uid))}</span><h3>${esc(p.name)}${p.admin ? ' <span class="hc-vf">✓</span>' : ''}</h3>
    <p dir="ltr">${p.username ? '@' + esc(p.username) : ''}</p>${p.bio ? `<p class="hc-bio">${esc(p.bio)}</p>` : ''}
    <div class="hc-fstats"><button data-fl="followers"><b>${p.followers || 0}</b>متابِع</button><button data-fl="following"><b>${p.following || 0}</b>يتابع</button><div><b>⭐${p.level || 1}</b>المستوى</div><div><b>🎁${p.gifts || 0}</b>هدايا</div></div>
    <p class="hc-seen">${S.online.has(uid) ? '🟢 متصل الآن' : esc(lastSeen(p.last_seen) || '')}${p.follows_me && !me ? ' • يتابعك' : ''}</p>
    ${me ? '<a class="hc-btn block" href="account.html">✏️ تعديل ملفي</a>' : `<div class="hc-actions">
      ${p.blocked ? '' : `<button class="hc-btn ${p.i_follow ? 'ghost' : ''}" data-pa="follow">${p.i_follow ? '✓ تتابعه' : '➕ متابعة'}</button><button class="hc-btn ghost" data-pa="msg">💬 مراسلة</button><button class="hc-btn ghost" data-pa="page">📄 صفحته</button><button class="hc-btn ghost" data-pa="contact">${S.contacts.has(uid) ? '✓ بجهات اتصالك' : '👤 إضافة لجهات الاتصال'}</button>`}
      <button class="hc-btn ghost" data-pa="block" style="color:#c81e1e">${p.blocked ? '✅ إلغاء الحظر' : '⛔ حظر'}</button><button class="hc-btn ghost" data-pa="report" style="color:#c81e1e">🚩 إبلاغ</button></div>`}</div>`);
  $('sheet').onclick = async (e) => {
    const a = e.target.closest('[data-pa]')?.dataset.pa, fl = e.target.closest('[data-fl]')?.dataset.fl;
    if (fl) { const list = await rpc('ha_follow_list', { target: uid, p_kind: fl }).catch(() => []); openSheet(`<h3>${fl === 'followers' ? 'المتابعين' : 'يتابع'} (${list.length})</h3>` + (list.length ? list.map((x) => `<button class="hc-row" data-prof="${x.id}">${avatar(x.name, x.avatar, 'sm')}<span class="hc-rb"><b>${esc(x.name)}</b><span class="hc-rs"><p dir="ltr" style="text-align:end">${x.username ? '@' + esc(x.username) : ''}</p></span></span></button>`).join('') : '<div class="hc-empty">ماكو بعد</div>')); $('sheet').onclick = (ev) => { const r = ev.target.closest('[data-prof]'); if (r) showProfile(r.dataset.prof); }; return; }
    if (a === 'page') { location.href = 'profile.html?u=' + encodeURIComponent(uid); return; }
    if (a === 'follow') { try { await rpc('ha_follow', { target: uid, do_follow: !p.i_follow }); showProfile(uid); } catch (er) { toast(errMsg(er)); } }
    if (a === 'contact') { if (S.contacts.has(uid)) return contactMenu(uid); await addContact(uid, p.name); return showProfile(uid); }
    if (a === 'report') return reportSheet('user', uid, p.name);
    if (a === 'msg') { closeSheet(); try { go('#c=' + await rpc('ha_chat_open_direct', { other: uid })); } catch (er) { toast(errMsg(er)); } }
    if (a === 'block') { if (p.blocked) { await setBlock(uid, false); showProfile(uid); } else confirmBox('تحظر ' + p.name + '؟', 'حظر', async () => { await setBlock(uid, true); }); }
  };
}

// الخصوصية: إخفاء الرقم، منو يراسلني، المحظورين
async function privacySheet() {
  let me = {}; try { const { data } = await db.from('profiles').select('hide_phone,dm_policy').eq('id', S.me.id).maybeSingle(); me = data || {}; } catch {}
  openSheet(`<h3>🔒 الخصوصية</h3>
    <label class="hc-switch"><span>إخفاء رقمي (محد يلكاني بالبحث برقمي)</span><input type="checkbox" id="pvPhone" ${me.hide_phone ? 'checked' : ''}></label>
    <div class="hc-sec" style="text-align:start">منو يكدر يراسلني مباشرة؟</div>
    <label class="hc-switch"><span>الكل يراسلني مباشرة</span><input type="radio" name="pvDm" value="everyone" ${me.dm_policy !== 'requests' ? 'checked' : ''}></label>
    <label class="hc-switch"><span>اللي أتابعهم بس، والباقي يوصلني «طلب مراسلة»</span><input type="radio" name="pvDm" value="requests" ${me.dm_policy === 'requests' ? 'checked' : ''}></label>
    <button class="hc-btn block" id="pvSave">حفظ</button>
    <button class="hc-btn ghost block" id="pvBlocked" style="margin-top:8px">⛔ المحظورين</button>`);
  $('pvSave').onclick = async () => { try { await rpc('ha_set_privacy', { p_hide_phone: $('pvPhone').checked, p_dm_policy: document.querySelector('[name="pvDm"]:checked').value }); closeSheet(); toast('انحفظت الخصوصية'); } catch (e) { toast(errMsg(e)); } };
  $('pvBlocked').onclick = async () => {
    const list = await rpc('ha_chat_blocked_list').catch(() => []);
    openSheet(`<h3>⛔ المحظورين (${list.length})</h3>` + (list.length ? list.map((x) => `<div class="hc-row">${avatar(x.name, x.avatar, 'sm')}<span class="hc-rb"><b>${esc(x.name)}</b></span><button class="hc-btn ghost" data-unb="${x.id}" style="padding:6px 10px">إلغاء الحظر</button></div>`).join('') : '<div class="hc-empty">ماكو محظورين</div>'));
    $('sheet').onclick = async (e) => { const b = e.target.closest('[data-unb]'); if (b) { await setBlock(b.dataset.unb, false); b.closest('.hc-row').remove(); } };
  };
}
$('btnListMenu').onclick = () => menu([
  { icon: '🔒', t: 'الخصوصية والمحظورين', fn: privacySheet },
  { icon: '👤', t: 'ملفي الشخصي', fn: () => showProfile(S.me.id) },
  { icon: '✅', t: 'تعليم الكل كمقروء', fn: async () => { for (const c of S.convs.filter((x) => x.unread && x.last)) await rpc('ha_chat_mark_read', { conv: c.id, upto: c.last.id }).catch(() => {}); loadList(); } },
  { icon: '🛟', t: 'راسل الدعم', fn: openSupport },
  { icon: '🗂️', t: 'المحادثات المؤرشفة', fn: () => { S.filter = 'archived'; $('chips').querySelectorAll('.hc-chip').forEach((x) => x.classList.toggle('on', x.dataset.f === 'archived')); renderList(); } },
]);
async function openSupport() { try { const id = await rpc('ha_chat_open_support'); await loadList(); go('#c=' + id); } catch (e) { toast(errMsg(e)); } }

async function renderCalls() {
  $('list').innerHTML = '<div class="hc-loading">جاري التحميل…</div>';
  try {
    const log = await rpc('ha_chat_calls_log');
    if (!log.length) { $('list').innerHTML = '<div class="hc-empty"><b>ماكو مكالمات بعد</b>افتح أي محادثة ودوس 📞 أو 📹 حتى تتصل. تكدر تسوي مكالمة جماعية من المجموعة.</div>'; return; }
    $('list').innerHTML = log.map((c) => {
      const missed = !c.outgoing && ['missed', 'ringing'].includes(c.my_state) || (!c.outgoing && c.status === 'missed');
      const dir = c.outgoing ? '↗ صادرة' : missed ? '↙ فائتة' : c.my_state === 'declined' ? '↙ مرفوضة' : '↙ واردة';
      const col = missed ? 'var(--hc-red)' : 'var(--hc-green)';
      return `<div class="hc-row" data-open="${c.conversation_id}" role="button">${avatar(c.title, c.avatar)}<span class="hc-rb"><span class="hc-rt"><b>${esc(c.title || 'مكالمة')}${c.kind === 'group' ? '<span class="hc-tag">جماعية</span>' : ''}</b><time>${c.duration ? fmtDur(c.duration) : ''}</time></span>
        <span class="hc-rs"><p style="color:${col}">${dir} • ${fmtWhen(c.at)}</p></span></span>
        <button class="hc-ib" style="background:#eef6f2;color:#0aa978" data-recall="${c.conversation_id}" data-media="${c.media}" aria-label="اتصال">${c.media === 'video' ? '📹' : '📞'}</button></div>`;
    }).join('');
  } catch (e) { $('list').innerHTML = `<div class="hc-empty">${esc(errMsg(e))}</div>`; }
}

// ---------- جهات الاتصال ----------
S.contacts = new Map(); S.contactsOk = true;
async function loadContacts() {
  try { const l = await rpc('ha_contacts_list'); S.contacts = new Map(l.map((c) => [c.id, c])); S.contactsOk = true; }
  catch (e) { S.contactsOk = !/ha_contacts_list|PGRST202|function/i.test(String(e?.message || e)); }
  return S.contacts;
}
async function renderContacts() {
  $('list').innerHTML = '<div class="hc-loading">جاري التحميل…</div>';
  await loadContacts();
  if (S.tab !== 'contacts') return;
  if (!S.contactsOk) { $('list').innerHTML = '<div class="hc-empty"><b>جهات الاتصال بعدها تتجهز</b>جرّب بعد شوية.</div>'; return; }
  const list = [...S.contacts.values()];
  let html = '<div class="hc-ctop"><button class="hc-btn block" data-cadd>👤 إضافة جهة اتصال</button>' + (list.length > 6 ? '<label class="hc-srch hc-cq"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg><input id="cq" type="search" placeholder="دوّر بجهات اتصالك…" autocomplete="off"></label>' : '') + '</div>';
  if (!list.length) html += '<div class="hc-empty"><b>ماكو جهات اتصال بعد</b>ضيف أصدقائك باليوزر أو الاسم أو رقم الموبايل الكامل، حتى توصلهم بسرعة وتراسلهم أو تتصل بيهم بضغطة.</div>';
  html += '<div id="clist">' + list.map(contactRow).join('') + '</div>';
  if (list.length) html += `<div class="hc-ccount">${list.length} جهة اتصال</div>`;
  $('list').innerHTML = html;
  $('cq')?.addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); $('clist').innerHTML = list.filter((c) => !q || (c.name + ' ' + (c.username || '') + ' ' + c.real_name).toLowerCase().includes(q)).map(contactRow).join('') || '<div class="hc-empty">ما لكينا.</div>'; });
}
function contactRow(c) {
  const on = S.online.has(c.id);
  const sub = on ? '<span style="color:#078a63;font-weight:bold">متصل الآن</span>' : esc(lastSeen(c.last_seen) || (c.username ? '@' + c.username : ''));
  return `<div class="hc-row" data-contact="${c.id}" role="button">${avatar(c.real_name, c.avatar, '', on)}<span class="hc-rb"><span class="hc-rt"><b>${esc(c.name)}${c.admin ? '<span class="hc-vf">✓</span>' : ''}</b></span><span class="hc-rs"><p>${sub}</p></span></span>
    <button class="hc-ib hc-cact" data-cmsg="${c.id}" aria-label="مراسلة">💬</button><button class="hc-ib hc-cact" data-ccall="${c.id}" aria-label="اتصال">📞</button></div>`;
}
async function openDirect(uid) { return rpc('ha_chat_open_direct', { other: uid }); }
async function addContact(uid, name) {
  try { await rpc('ha_contact_add', { p_user: uid, p_name: null }); await loadContacts(); toast('انضاف ' + (name || '') + ' لجهات الاتصال ✅'); return true; }
  catch (e) { toast(errMsg(e)); return false; }
}
function contactMenu(uid) {
  const c = S.contacts.get(uid); if (!c) return;
  menu([
    { icon: '💬', t: 'مراسلة', fn: async () => { try { go('#c=' + await openDirect(uid)); } catch (e) { toast(errMsg(e)); } } },
    { icon: '📞', t: 'اتصال صوتي', fn: () => callContact(uid, 'voice') },
    { icon: '📹', t: 'مكالمة فيديو', fn: () => callContact(uid, 'video') },
    { icon: '✏️', t: 'تغيير الاسم', fn: () => renameContact(uid) },
    { icon: '👤', t: 'الملف الشخصي', fn: () => showProfile(uid) },
    { icon: '🗑️', t: 'حذف من جهات الاتصال', red: true, fn: () => confirmBox('تحذف ' + c.name + ' من جهات الاتصال؟', 'حذف', async () => { await rpc('ha_contact_remove', { p_user: uid }).catch(() => {}); await loadContacts(); if (S.tab === 'contacts') renderContacts(); toast('انحذف'); }) },
  ]);
}
function renameContact(uid) {
  const c = S.contacts.get(uid); if (!c) return;
  openSheet(`<h3>✏️ اسم جهة الاتصال</h3><label class="hc-field"><span>الاسم اللي يطلعلك (اسمه الحقيقي: ${esc(c.real_name)})</span><input id="cnName" maxlength="60" value="${esc(c.nickname || '')}" placeholder="${esc(c.real_name)}"></label><button class="hc-btn block" id="cnSave">حفظ</button>`);
  $('cnSave').onclick = async () => { await rpc('ha_contact_rename', { p_user: uid, p_name: $('cnName').value }).catch((e) => toast(errMsg(e))); closeSheet(); await loadContacts(); if (S.tab === 'contacts') renderContacts(); };
}
async function callContact(uid, media) { try { const id = await openDirect(uid); await loadList(); window.HAChatCall.start(id, media); } catch (e) { toast(errMsg(e)); } }
function addContactSheet() {
  openSheet(`<h3>👤 إضافة جهة اتصال</h3><p class="hc-cnote">اكتب اليوزر (مثل @ahmed) أو الاسم، أو رقم الموبايل كامل.</p>
    <label class="hc-srch" style="margin:0 0 8px;width:100%"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg><input id="acQ" type="search" placeholder="اليوزر أو الاسم أو 07XXXXXXXXX" autocomplete="off"></label>
    <div class="hc-box" id="acRes"><div class="hc-empty">اكتب حرفين أو أكثر.</div></div>`);
  let t; const q = $('acQ'); setTimeout(() => q.focus(), 60);
  const draw = (people) => { $('acRes').innerHTML = people.length ? people.map((p) => `<div class="hc-row">${avatar(p.name, p.avatar, 'sm', S.online.has(p.id))}<span class="hc-rb"><b>${esc(p.name)}</b><span class="hc-rs"><p dir="ltr" style="text-align:start">${p.username ? '@' + esc(p.username) : ''}</p></span></span>${S.contacts.has(p.id) ? '<span class="hc-cadded">✓ مضاف</span>' : `<button class="hc-btn" data-acadd="${p.id}" data-n="${esc(p.name)}">➕ إضافة</button>`}</div>`).join('') : (/^[+0-9 ()-]{6,}$/.test(q.value.trim()) ? '<div class="hc-empty">ما لكينا أحد بهذا الرقم. اكتب الرقم كامل، مثل 07701234567.</div>' : '<div class="hc-empty">ما لكينا أحد.</div>'); };
  let last = [];
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => { const v = q.value.trim(); if (v.length < 2) { $('acRes').innerHTML = '<div class="hc-empty">اكتب حرفين أو أكثر.</div>'; return; } try { last = (await rpc('ha_chat_search_people', { q: v })).filter((p) => p.id !== S.me.id); draw(last); } catch (e) { $('acRes').innerHTML = `<div class="hc-empty">${esc(errMsg(e))}</div>`; } }, 300); });
  $('sheet').onclick = async (e) => { const b = e.target.closest('[data-acadd]'); if (!b) return; b.disabled = true; if (await addContact(b.dataset.acadd, b.dataset.n)) { draw(last); if (S.tab === 'contacts') renderContacts(); } else b.disabled = false; };
}

// ---------- البحث ----------
let qTimer;
$('q').addEventListener('input', () => { clearTimeout(qTimer); qTimer = setTimeout(doSearch, 300); });
async function doSearch() {
  const q = $('q').value.trim();
  if (q.length < 2) { $('results').innerHTML = '<div class="hc-empty">اكتب حرفين أو أكثر.</div>'; return; }
  $('results').innerHTML = '<div class="hc-loading">جاري البحث…</div>';
  try {
    const [people, pub] = await Promise.all([rpc('ha_chat_search_people', { q }), rpc('ha_chat_search_public', { q })]);
    let html = '';
    if (people.length) html += '<div class="hc-sec">الأشخاص</div>' + people.map((p) => `<button class="hc-row" data-person="${p.id}">${avatar(p.name, p.avatar, '', S.online.has(p.id))}<span class="hc-rb"><span class="hc-rt"><b>${esc(p.name)}${p.admin ? '<span class="hc-vf">✓</span>' : ''}${tagOf(p) ? `<span class="hc-tag">${tagOf(p)}</span>` : ''}</b></span><span class="hc-rs"><p dir="ltr" style="text-align:end">${p.username ? '@' + esc(p.username) : ''}</p></span></span></button>`).join('');
    if (pub.length) html += '<div class="hc-sec">مجموعات وقنوات عامة</div>' + pub.map((g) => `<button class="hc-row" data-pub="${g.id}" data-joined="${g.joined}">${avatar(g.title, g.avatar)}<span class="hc-rb"><span class="hc-rt"><b>${esc(g.title)}<span class="hc-tag">${g.kind === 'channel' ? 'قناة' : 'مجموعة'}</span></b><time>${g.members} عضو</time></span><span class="hc-rs"><p dir="ltr" style="text-align:end">@${esc(g.handle || '')}</p>${g.joined ? '' : '<span class="hc-cnt" style="background:var(--hc-b1)">انضم</span>'}</span></span></button>`).join('');
    if (!html) html = /^[+0-9 ()-]{6,}$/.test(q) ? '<div class="hc-empty">ما لكينا أحد بهذا الرقم. لازم تكتب الرقم كامل، مثل 07701234567.</div>' : '<div class="hc-empty">ما لكينا نتائج.</div>';
    $('results').innerHTML = html;
  } catch (e) { $('results').innerHTML = `<div class="hc-empty">${esc(errMsg(e))}</div>`; }
}
$('results').addEventListener('click', async (e) => {
  const p = e.target.closest('[data-person]');
  if (p) { try { const id = await rpc('ha_chat_open_direct', { other: p.dataset.person }); history.replaceState(null, '', '#c=' + id); route(); } catch (er) { toast(errMsg(er)); } return; }
  const g = e.target.closest('[data-pub]');
  if (g) {
    if (g.dataset.joined === 'true') { history.replaceState(null, '', '#c=' + g.dataset.pub); route(); return; }
    history.replaceState(null, '', '#info=' + g.dataset.pub); route();
  }
});

// ---------- المحادثة ----------
let chatChannel = null;
function unsubscribeTyping() { if (chatChannel) { db.removeChannel(chatChannel); chatChannel = null; } }
async function openChat(id) {
  show('vChat');
  if (S.open?.id !== id) {
    S.msgs = new Map(); S.oldest = null; S.hasMore = false; S.reply = null; S.members = []; renderReply();
    $('wall').innerHTML = '<div class="hc-loading">جاري التحميل…</div>';
    $('text').value = ''; autosize(); setSendIcon();
  }
  let conv = S.convs.find((c) => c.id === id);
  if (!conv) { await loadList(); conv = S.convs.find((c) => c.id === id); }
  if (!conv) { $('wall').innerHTML = '<div class="hc-empty"><b>ما تكدر تفتح هاي المحادثة</b>يمكن طلعت منها أو انحذفت.</div>'; return; }
  S.open = conv;
  renderHeader();
  // فقاعة التطبيق (1.6.1): المحادثة اللي تنفتح من القائمة تصير فقاعة
  try { const B = window.HABubble; if (B && typeof B.opened === 'function') B.opened(conv.id, conv.kind === 'support' && conv.role === 'member' ? 'دعم HA Marketing' : (conv.title || ''), conv.avatar || ''); } catch {}
  const canPost = conv.kind !== 'channel' || ['owner', 'admin'].includes(conv.role);
  $('bar').hidden = !canPost; $('readonly').hidden = canPost;
  if (!canPost) $('readonly').innerHTML = conv.muted ? '🔕 القناة مكتومة • <button class="hc-btn ghost" id="roUnmute" style="padding:5px 10px">إلغاء الكتم</button>' : '📢 قناة: بس المشرفين ينشرون • <button class="hc-btn ghost" id="roMute" style="padding:5px 10px">كتم</button>';
  if ($('roUnmute')) $('roUnmute').onclick = () => setPrefs({ muted_until: null });
  if ($('roMute')) $('roMute').onclick = () => setPrefs({ muted_until: '2999-01-01T00:00:00Z' });
  $('btnVoice').hidden = $('btnVideo').hidden = conv.kind === 'channel';
  let rq = $('reqBanner'); if (rq) rq.remove();
  if (conv.request) {
    rq = document.createElement('div'); rq.id = 'reqBanner'; rq.className = 'hc-reqban';
    rq.innerHTML = `<b>📩 ${esc(conv.title)} يريد يراسلك</b><small>ما يعرف إذا شفت الرسالة لحد ما تقبل.</small><div><button class="hc-btn" data-rq="ok">قبول</button><button class="hc-btn ghost" data-rq="no">حذف</button><button class="hc-btn ghost" data-rq="block" style="color:#c81e1e">حظر</button></div>`;
    $('bar').before(rq);
    rq.onclick = async (e) => {
      const a = e.target.closest('[data-rq]')?.dataset.rq; if (!a) return;
      if (a === 'block') return confirmBox('تحظر ' + conv.title + '؟', 'حظر', async () => { await rpc('ha_chat_request_answer', { conv: conv.id, p_accept: false }).catch(() => {}); await setBlock(conv.peer.id, true); go(''); });
      try { await rpc('ha_chat_request_answer', { conv: conv.id, p_accept: a === 'ok' }); await loadList(); if (a === 'ok') { conv.request = false; rq.remove(); markRead(); } else go(''); } catch (er) { toast(errMsg(er)); }
    };
  }
  unsubscribeTyping();
  chatChannel = db.channel('typing:' + id, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'typing' }, ({ payload }) => showTyping(payload)).subscribe();
  rpc('ha_chat_members_info', { conv: id }).then((m) => { S.members = m; renderHeader(); renderTicks(); }).catch(() => {});
  if (!S.msgs.size) await loadMessages();
  markRead();
}
function renderHeader() {
  const c = S.open; if (!c) return;
  const support = c.kind === 'support' && c.role === 'member';
  const title = support ? 'دعم HA Marketing' : c.title;
  $('chatAv').outerHTML = support ? '<span class="hc-av sm" id="chatAv" style="background:linear-gradient(135deg,#078a63,#08a974)">HA</span>' : avatar(title, c.avatar, 'sm" id="chatAv', c.kind === 'direct' && c.peer && S.online.has(c.peer.id));
  $('chatTitle').textContent = title;
  let sub = '';
  if (c.kind === 'direct') sub = c.peer && S.online.has(c.peer.id) ? 'متصل الآن' : (lastSeen(peerOf(c)?.last_seen || c.peer?.last_seen) || tagOf(c.peer) || (c.peer?.username ? '@' + c.peer.username : ''));
  else if (c.kind === 'support') sub = support ? 'نرد عليك بأقرب وقت' : 'محادثة دعم';
  else sub = (c.members || S.members.length || '') + (c.kind === 'channel' ? ' مشترك' : ' عضو');
  if (c.disappear) sub = '⏱️ ' + sub;
  if (S.typingName) sub = S.typingName + ' يكتب…';
  $('chatSub').textContent = sub;
}
function showTyping(p) {
  if (!S.open || !p || p.u === S.me.id) return;
  S.typingName = S.open.kind === 'direct' ? '' : (p.n || '').split(' ')[0];
  if (S.open.kind === 'direct') S.typingName = 'هسه';
  renderHeader(); if (S.open.kind === 'direct') $('chatSub').textContent = 'يكتب…';
  const te = $('typingEl'); if (te) { const w = $('wall'), atEnd = w.scrollHeight - w.scrollTop - w.clientHeight < 80;
    if (typeof p.t === 'string' && !p.t.trim()) { S.typingName = ''; renderHeader(); te.classList.remove('on', 'live'); return; }
    const who = S.open.kind === 'direct' ? '' : `<b>${esc(S.typingName)}</b>`;
    te.innerHTML = typeof p.t === 'string' ? who + `<span class="hc-livetxt">${esc(p.t)}<u></u></span>` : who + '<i></i><i></i><i></i>';
    te.classList.add('on'); te.classList.toggle('live', typeof p.t === 'string'); if (atEnd) w.scrollTop = w.scrollHeight; }
  clearTimeout(S.typingTimer); S.typingTimer = setTimeout(() => { S.typingName = ''; renderHeader(); $('typingEl')?.classList.remove('on', 'live'); }, 6000);
}
// 2026-12-31: الطرف الثاني يشوف شنو تكتب حرف حرف (مثل imo)، ويختفي لمن تمسح أو ترسل
function sendTyping(force) {
  if (!chatChannel) return;
  const now = Date.now(), wait = 220 - (now - S.lastTyping);
  clearTimeout(S.typingSendT);
  if (wait > 0 && !force) { S.typingSendT = setTimeout(() => sendTyping(true), wait); return; }
  S.lastTyping = now;
  const t = ($('text')?.value || '').slice(-160);
  chatChannel.send({ type: 'broadcast', event: 'typing', payload: { u: S.me.id, n: S.myName, t } }).catch(() => {});
}
async function loadMessages(before) {
  const id = S.open.id;
  let q = db.from('ha_chat_messages').select('*').eq('conversation_id', id).order('id', { ascending: false }).limit(PAGE);
  if (S.open.cleared) q = q.gt('id', S.open.cleared); // «حذف المحادثة» عندي
  if (before) q = q.lt('id', before);
  const { data, error } = await q;
  if (S.open?.id !== id) return;
  if (error) { $('wall').innerHTML = `<div class="hc-empty">${esc(errMsg(error))}</div>`; return; }
  for (const m of data) S.msgs.set(m.id, m);
  await loadReacts(data.map((m) => m.id)).catch(() => {});
  S.hasMore = data.length === PAGE;
  S.oldest = data.length ? data[data.length - 1].id : S.oldest;
  const wall = $('wall'), h0 = wall.scrollHeight, top0 = wall.scrollTop;
  renderMessages();
  if (before) wall.scrollTop = wall.scrollHeight - h0 + top0; else wall.scrollTop = wall.scrollHeight;
}
$('wall').addEventListener('scroll', () => { const w = $('wall'); if (w.scrollTop < 60 && S.hasMore && !S.loadingMore) { S.loadingMore = true; loadMessages(S.oldest).finally(() => { S.loadingMore = false; }); } });
function senderName(uid) { if (uid === S.me.id) return 'أنت'; const m = S.members.find((x) => x.id === uid); return m ? m.name : (S.open?.kind === 'direct' ? S.open.title : 'عضو'); }
function peerRead() {
  const c = S.open; if (!c) return 0;
  if (c.kind === 'direct') { const p = S.members.find((m) => m.id !== S.me.id); return p ? p.last_read : (c.peer_read || 0); }
  if (c.kind === 'group' || c.kind === 'support') { const o = S.members.filter((m) => m.id !== S.me.id && m.last_read != null); return o.length ? Math.min(...o.map((m) => m.last_read)) : 0; }
  return Infinity;
}
function peerOf(c) { return S.members.find((m) => m.id !== S.me.id) || null; }
function peerDelivered() {
  const c = S.open; if (!c) return 0;
  if (c.kind === 'direct') { const p = peerOf(c); return Math.max(p ? (p.last_delivered || 0) : (c.peer_delivered || 0), peerRead()); }
  if (c.kind === 'group' || c.kind === 'support') { const o = S.members.filter((m) => m.id !== S.me.id && m.last_delivered != null); return o.length ? Math.max(Math.min(...o.map((m) => m.last_delivered)), peerRead()) : 0; }
  return Infinity;
}
// صح واحد = انرسلت، صحين = وصلت (الشخص متصل)، صحين زرق = شافها
function tickHtml(id, read, delivered) {
  if (read >= id) return `<span class="hc-tick read" data-tick="${id}">✓✓</span>`;
  if (delivered >= id) return `<span class="hc-tick" data-tick="${id}">✓✓</span>`;
  return `<span class="hc-tick one" data-tick="${id}">✓</span>`;
}
function lastSeen(t) {
  if (!t) return '';
  const d = new Date(t), mins = (Date.now() - d) / 60000;
  if (mins < 2) return 'متصل الآن';
  if (mins < 60) return 'آخر ظهور قبل ' + Math.round(mins) + ' دقيقة';
  const today = new Date().toDateString() === d.toDateString();
  return 'آخر ظهور ' + (today ? 'اليوم ' : d.toLocaleDateString('ar-IQ', { day: 'numeric', month: 'short' }) + ' ') + d.toLocaleTimeString('ar-IQ', { hour: 'numeric', minute: '2-digit' });
}
const REACTS = ['❤️', '😂', '👍', '😮', '😢', '🙏', '🔥', '👏'];
function reactsHtml(m) {
  const list = S.reacts.get(m.id); if (!list || !list.length) return '';
  const counts = new Map(); for (const r of list) counts.set(r.emoji, (counts.get(r.emoji) || 0) + 1);
  const mine = list.find((r) => r.user_id === S.me.id)?.emoji;
  return `<div class="hc-reacts">${[...counts].map(([e, n]) => `<button data-react="${m.id}" data-e="${e}" class="${mine === e ? 'mine' : ''}">${e}${n > 1 ? ' ' + n : ''}</button>`).join('')}</div>`;
}
async function loadReacts(ids) {
  if (!ids.length) return;
  const { data } = await db.from('ha_chat_reactions').select('message_id,user_id,emoji').in('message_id', ids);
  for (const id of ids) S.reacts.delete(id);
  for (const r of data || []) { if (!S.reacts.has(r.message_id)) S.reacts.set(r.message_id, []); S.reacts.get(r.message_id).push(r); }
}
async function react(id, e) {
  const mine = (S.reacts.get(id) || []).find((r) => r.user_id === S.me.id);
  try { await rpc('ha_chat_react', { p_id: id, p_emoji: mine?.emoji === e ? null : e }); await loadReacts([id]); const m = S.msgs.get(id); if (m) appendMessage(m); } catch (er) { toast(errMsg(er)); }
}
function gameHtml(m, me) {
  const g = m.meta || {}, b = String(g.board || '.........');
  const iAmX = g.x === S.me.id, iAmO = g.o === S.me.id;
  const myTurn = !g.winner && (g.turn === S.me.id || (g.turn === 'o' && !iAmX));
  let st;
  if (g.winner === 'draw') st = '🤝 تعادل';
  else if (g.winner) st = '🏆 فاز ' + ((g.winner === 'X' ? g.x : g.o) === S.me.id ? 'أنت' : senderName(g.winner === 'X' ? g.x : g.o));
  else st = myTurn ? '👉 دورك' : (iAmX || iAmO ? '⏳ دور الثاني' : 'تفرّج');
  return `<div class="hc-xo"><div class="hc-xo-h">❌⭕ تحدي XO</div><div class="hc-xo-g">${[...b].map((c, i) => `<button data-xo="${m.id}" data-cell="${i + 1}" ${c !== '.' || !myTurn ? 'disabled' : ''} class="${c === 'X' ? 'x' : c === 'O' ? 'o' : ''}">${c === '.' ? '' : c === 'X' ? '❌' : '⭕'}</button>`).join('')}</div><div class="hc-xo-s">${st}</div></div>`;
}
function liveHtml(meta, me, id) {
  const on = meta.live && meta.until && Date.parse(meta.until) > Date.now();
  const at = meta.at ? new Date(meta.at).toLocaleTimeString('ar-IQ', { hour: 'numeric', minute: '2-digit' }) : '';
  return `<a class="hc-card" href="https://www.google.com/maps?q=${+meta.lat},${+meta.lng}" target="_blank" rel="noopener"><span class="ci" style="background:linear-gradient(135deg,${on ? '#ef4444,#b91c1c' : '#94a3b8,#64748b'})">📡</span><span><b>${on ? '🔴 موقع مباشر' : 'الموقع المباشر انتهى'}</b><small>${on ? 'يتحدث' + (at ? ' • ' + at : '') : 'آخر موقع'} • افتح بالخريطة</small></span></a>${on && me ? `<button class="hc-btn ghost" data-stoplive="${id}" style="margin-top:6px;padding:6px 12px">⏹️ إيقاف المشاركة</button>` : ''}`;
}
function msgHtml(m) {
  const me = m.sender_id === S.me.id;
  if (m.expires_at && Date.parse(m.expires_at) < Date.now()) return '';
  if (m.kind === 'system') return `<div class="hc-sys" data-id="${m.id}">${esc(m.body)}</div>`;
  const group = ['group', 'support'].includes(S.open.kind) && !me;
  const lvl = group ? S.members.find((x) => x.id === m.sender_id)?.level : null;
  const nm = group ? `<div class="nm" style="color:${colorOf(m.sender_id)}">${esc(senderName(m.sender_id))}${lvl ? ` <span class="hc-lvl">⭐${lvl}</span>` : ''}</div>` : '';
  let inner = '';
  if (m.deleted_at) inner = '<div class="txt">🚫 انحذفت هاي الرسالة</div>';
  else {
    if (m.reply_to) { const r = S.msgs.get(m.reply_to); inner += `<button class="hc-rep" data-jump="${m.reply_to}"><b>${esc(r ? senderName(r.sender_id) : 'رسالة')}</b>${esc(r ? preview({ ...r, deleted: !!r.deleted_at }) : '…')}</button>`; }
    const meta = m.meta || {};
    switch (m.kind) {
      case 'image': inner += `<img class="hc-img" data-path="${esc(meta.path)}" data-view alt="صورة" ${meta.w ? `style="aspect-ratio:${meta.w}/${meta.h}"` : ''}>`; break;
      case 'video': inner += `<video class="hc-video" data-path="${esc(meta.path)}" controls preload="metadata" playsinline></video>`; break;
      case 'voice': inner += `<div class="hc-voice" data-voice="${esc(meta.path)}"><button class="hc-play" aria-label="تشغيل">▶</button><span class="hc-wave"><i></i></span><small>${fmtDur(meta.dur)}</small></div>`; break;
      case 'file': inner += `<button class="hc-card" data-file="${esc(meta.path)}" data-name="${esc(meta.name)}"><span class="ci" style="background:linear-gradient(135deg,#60a5fa,#2563eb)">📄</span><span><b>${esc(meta.name || 'ملف')}</b><small>${meta.size ? (meta.size / 1048576).toFixed(1) + ' MB • ' : ''}اضغط للتنزيل</small></span></button>`; break;
      case 'location': if (meta.live) { inner += liveHtml(meta, me, m.id); break; } inner += `<a class="hc-card" href="https://www.google.com/maps?q=${+meta.lat},${+meta.lng}" target="_blank" rel="noopener"><span class="ci" style="background:linear-gradient(135deg,#34d399,#059669)">📍</span><span><b>${me ? 'موقعي' : 'موقع'}</b><small>افتح بالخريطة</small></span></a>`; break;
      case 'order': inner += `<a class="hc-card" href="${me ? 'orders-center.html' : '#'}" ${me ? '' : 'data-noop'}><span class="ci">${{ shop: '🛒', service: '🛠️' }[meta.src] || '📦'}</span><span><b>${esc(meta.title || 'طلب')} #${esc(String(meta.id || '').slice(0, 8))}</b><small>${esc(meta.status || '')}</small></span></a>`; break;
      case 'contact': inner += `<button class="hc-card" data-contact="${esc(meta.id)}">${avatar(meta.name, meta.avatar, 'xs')}<span><b>${esc(meta.name)}</b><small>${meta.username ? '@' + esc(meta.username) + ' • ' : ''}اضغط للمراسلة</small></span></button>`; break;
      case 'game': inner += gameHtml(m, me); break;
      case 'gift': inner += `<div class="hc-gift"><span>${esc(meta.emoji || '🎁')}</span><b>${me ? 'دزيت' : 'وصلتك'} هدية: ${esc(meta.name || '')}</b></div>`; break;
      case 'call': inner += `<div class="hc-call-row"><i>${meta.media === 'video' ? '📹' : '📞'}</i><span>${esc(m.body || 'مكالمة')}</span></div>`; break;
    }
    if (m.body && !['call', 'game', 'gift'].includes(m.kind)) inner += `<div class="txt">${linkify(m.body)}</div>`;
    if (meta.type === 'game_room' && !m.deleted_at) inner += gameCard(meta, me);
    if (meta.type === 'code_request' && !me && !m.deleted_at) {
      const done = [...S.msgs.values()].find((x) => x.meta?.type === 'code_review' && x.meta?.request_id === meta.request_id);
      inner += done ? `<div class="hc-cr-done">${done.meta.accepted ? '✅ انقبل' : '❌ انرفض'}</div>`
        : `<div class="hc-cr"><button data-cr="${+meta.request_id}" data-ok="1">✅ قبول</button><button data-cr="${+meta.request_id}" data-ok="0">❌ رفض</button></div>`;
    }
  }
  const tick = me && !m.deleted_at && S.open.kind !== 'channel' ? tickHtml(m.id, peerRead(), peerDelivered()) : '';
  const exp = m.expires_at ? '⏱️ ' : '';
  return `<div class="hc-msg ${me ? 'me' : 'th'} ${m.deleted_at ? 'del' : ''} ${m.kind === 'game' ? 'game' : ''}" data-id="${m.id}">${nm}${inner}<div class="hc-meta">${exp}${m.edited_at && !m.deleted_at && !['game', 'location'].includes(m.kind) ? 'معدّلة • ' : ''}${fmtTime(m.created_at)} ${tick}</div>${m.deleted_at ? '' : reactsHtml(m)}</div>`;
}
function renderMessages() {
  const list = [...S.msgs.values()].sort((a, b) => a.id - b.id);
  let html = S.hasMore ? '<div class="hc-more">⬆ اسحب لفوق للرسائل الأقدم</div>' : '';
  let lastDay = '';
  if (!list.length) html += `<div class="hc-empty">${S.open.kind === 'channel' ? 'ماكو منشورات بعد.' : 'ابدي المحادثة 👋'}</div>`;
  for (const m of list) {
    const d = new Date(m.created_at).toDateString();
    if (d !== lastDay) { html += `<div class="hc-day">${dayLabel(m.created_at)}</div>`; lastDay = d; }
    html += msgHtml(m);
  }
  html += '<div class="hc-typing" id="typingEl"></div>';
  $('wall').innerHTML = html;
  hydrate($('wall'));
}
function appendMessage(m) {
  const wall = $('wall'), near = wall.scrollHeight - wall.scrollTop - wall.clientHeight < 140;
  const existing = wall.querySelector(`[data-id="${m.id}"]`);
  S.msgs.set(m.id, m);
  if (existing) { const tmp = document.createElement('div'); tmp.innerHTML = msgHtml(m); const el = tmp.firstElementChild; if (el) existing.replaceWith(el); else existing.remove(); hydrate(wall); return; }
  if (wall.querySelector('.hc-empty')) return renderMessages();
  const last = [...wall.querySelectorAll('[data-id]')].pop();
  const lastMsg = last && S.msgs.get(+last.dataset.id);
  const tmp = document.createElement('div');
  if (!lastMsg || new Date(lastMsg.created_at).toDateString() !== new Date(m.created_at).toDateString()) tmp.innerHTML += `<div class="hc-day">${dayLabel(m.created_at)}</div>`;
  tmp.innerHTML += msgHtml(m);
  const typing = $('typingEl');
  while (tmp.firstChild) wall.insertBefore(tmp.firstChild, typing);
  hydrate(wall);
  if (near || m.sender_id === S.me.id) wall.scrollTop = wall.scrollHeight;
}
function renderTicks() {
  const r = peerRead(), d = peerDelivered();
  $('wall').querySelectorAll('[data-tick]').forEach((t) => { const tmp = document.createElement('span'); tmp.innerHTML = tickHtml(+t.dataset.tick, r, d); t.replaceWith(tmp.firstChild); });
}
async function hydrate(root) {
  for (const img of root.querySelectorAll('img[data-path]:not([src])')) signed(img.dataset.path).then((u) => { if (u) img.src = u; });
  for (const v of root.querySelectorAll('video[data-path]:not([src])')) signed(v.dataset.path).then((u) => { if (u) v.src = u; });
}

// النقر داخل الرسائل
let audio = null, audioBtn = null;
$('wall').addEventListener('click', async (e) => {
  const img = e.target.closest('[data-view]'); if (img && img.src) { $('viewerImg').src = img.src; $('viewer').classList.add('on'); return; }
  const j = e.target.closest('[data-jump]'); if (j) { const el = $('wall').querySelector(`.hc-msg[data-id="${j.dataset.jump}"]`); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } return; }
  const f = e.target.closest('[data-file]'); if (f) { const u = await signed(f.dataset.file); if (u) window.open(u + (u.includes('?') ? '&' : '?') + 'download=' + encodeURIComponent(f.dataset.name || 'file'), '_blank'); return; }
  const c = e.target.closest('[data-contact]'); if (c) { if (c.dataset.contact === S.me.id) return; try { const id = await rpc('ha_chat_open_direct', { other: c.dataset.contact }); go('#c=' + id); } catch (er) { toast(errMsg(er)); } return; }
  if (e.target.closest('[data-noop]')) { e.preventDefault(); return; }
  const cr = e.target.closest('[data-cr]');
  if (cr) {
    const ok = cr.dataset.ok === '1'; let note = null;
    if (!ok) { note = prompt('سبب الرفض (اختياري):', ''); if (note === null) return; }
    try { await rpc('ha_code_review', { p_id: +cr.dataset.cr, p_accept: ok, p_days: null, p_note: note }); cr.parentElement.outerHTML = `<div class="hc-cr-done">${ok ? '✅ انقبل وتفعّلت الباقة' : '❌ انرفض'}</div>`; }
    catch (er) { toast(errMsg(er)); }
    return;
  }
  const rx = e.target.closest('[data-react]'); if (rx) return react(+rx.dataset.react, rx.dataset.e);
  const xo = e.target.closest('[data-xo]'); if (xo) { try { await rpc('ha_chat_game_move', { p_id: +xo.dataset.xo, p_cell: +xo.dataset.cell }); } catch (er) { toast(errMsg(er)); } return; }
  const sl = e.target.closest('[data-stoplive]'); if (sl) return stopLive(+sl.dataset.stoplive);
  const st = e.target.closest('[data-stt]'); if (st) return transcribe(+st.dataset.stt, st);
  const v = e.target.closest('[data-voice]');
  if (v) {
    const btn = v.querySelector('.hc-play'), bar = v.querySelector('.hc-wave i');
    if (audioBtn === btn && audio) { if (audio.paused) { audio.play(); btn.textContent = '❚❚'; } else { audio.pause(); btn.textContent = '▶'; } return; }
    if (audio) { audio.pause(); if (audioBtn) audioBtn.textContent = '▶'; }
    const u = await signed(v.dataset.voice); if (!u) return toast('ما انفتح الملف');
    audio = new Audio(u); audioBtn = btn; btn.textContent = '❚❚';
    audio.ontimeupdate = () => { if (audio.duration) bar.style.width = (audio.currentTime / audio.duration * 100) + '%'; };
    audio.onended = () => { btn.textContent = '▶'; bar.style.width = '0'; };
    audio.play().catch(() => { btn.textContent = '▶'; toast('ما اشتغل الصوت'); });
    return;
  }
  if (e.target.closest('a,button,video')) return;
  const msg = e.target.closest('.hc-msg'); if (msg) msgStrip(msg);
});
$('wall').addEventListener('contextmenu', (e) => { const msg = e.target.closest('.hc-msg'); if (msg) { e.preventDefault(); msgMenu(+msg.dataset.id); } });
$('viewerX').onclick = () => $('viewer').classList.remove('on');
function msgMenu(id) {
  const m = S.msgs.get(id); if (!m || m.deleted_at) return;
  const me = m.sender_id === S.me.id, admin = ['owner', 'admin'].includes(S.open.role);
  const items = [];
  if (!(S.open.kind === 'channel' && !admin)) items.push({ icon: '↩️', t: 'رد', fn: () => { S.reply = m; renderReply(); $('text').focus(); } });
  if (m.body) items.push({ icon: '📋', t: 'نسخ', fn: () => navigator.clipboard?.writeText(m.body).then(() => toast('انسخت')) });
  if (me && m.kind === 'text' && Date.now() - Date.parse(m.created_at) < 48 * 3600e3) items.push({ icon: '✏️', t: 'تعديل', fn: () => editMsg(m) });
  if (!me && m.kind !== 'system') items.push({ icon: '🚩', t: 'إبلاغ عن الرسالة', red: true, fn: () => reportSheet('message', m.id, 'الرسالة') });
  if (m.body && m.kind === 'text') items.push({ icon: '🌐', t: 'ترجمة', fn: () => translateMsg(m) });
  items.push({ icon: '🙈', t: 'حذف عندي بس', red: true, fn: () => hideForMe(m) });
  if (me || (admin && S.open.kind !== 'direct')) items.push({ icon: '🗑️', t: 'حذف للجميع', red: true, fn: () => confirmBox('تحذف الرسالة للجميع؟', 'حذف', async () => { try { await rpc('ha_chat_delete', { p_id: id }); } catch (e) { toast(errMsg(e)); } }) });
  if (S.open.kind === 'channel' && !admin && !items.length) return;
  menu(items);
  const bar = document.createElement('div'); bar.className = 'hc-react-bar';
  bar.innerHTML = REACTS.map((e) => `<button data-e="${e}">${e}</button>`).join('');
  bar.onclick = (ev) => { const b = ev.target.closest('[data-e]'); if (!b) return; closeSheet(); react(id, b.dataset.e); };
  $('sheet').prepend(bar);
}
function editMsg(m) {
  openSheet(`<h3>تعديل الرسالة</h3><label class="hc-field"><textarea id="edT" rows="4" maxlength="4000">${esc(m.body)}</textarea></label><button class="hc-btn block" id="edS">حفظ</button>`);
  $('edS').onclick = async () => { try { await rpc('ha_chat_edit', { p_id: m.id, p_body: $('edT').value }); closeSheet(); } catch (e) { toast(errMsg(e)); } };
}
function renderReply() {
  const r = S.reply; $('replyBar').classList.toggle('on', !!r);
  if (r) $('replyQ').innerHTML = `<b>${esc(senderName(r.sender_id))}</b>${esc(preview({ ...r, deleted: false }))}`;
}
$('replyX').onclick = () => { S.reply = null; renderReply(); };

// قائمة المحادثة (⋮)
$('btnChatMenu').onclick = () => {
  const c = S.open; if (!c) return;
  const items = [{ icon: 'ℹ️', t: c.kind === 'direct' ? 'معلومات الشخص' : 'معلومات ' + (c.kind === 'channel' ? 'القناة' : 'المجموعة'), fn: () => go('#info=' + c.id) }];
  items.push(c.muted ? { icon: '🔔', t: 'إلغاء الكتم', fn: () => setPrefs({ muted_until: null }) } : { icon: '🔕', t: 'كتم الإشعارات', fn: muteMenu });
  items.push({ icon: '📌', t: c.pinned ? 'إلغاء التثبيت' : 'تثبيت فوق', fn: () => setPrefs({ pinned: !c.pinned }) });
  if (c.kind !== 'channel' && (c.kind === 'direct' || ['owner', 'admin'].includes(c.role))) items.push({ icon: '⏱️', t: 'رسائل تختفي' + (c.disappear ? ' (شغّالة)' : ''), fn: disappearMenu });
  items.push({ icon: '🗂️', t: c.archived ? 'إرجاع من الأرشيف' : 'أرشفة', fn: () => setPrefs({ archived: !c.archived }) });
  items.push({ icon: '🗑️', t: 'حذف المحادثة', red: true, fn: () => clearChat(c) });
  if (c.kind === 'direct' && c.peer) items.push({ icon: '⛔', t: 'حظر', red: true, fn: () => confirmBox('تحظر ' + c.title + '؟ ما يكدر يراسلك أو يتصل بيك.', 'حظر', async () => { try { await rpc('ha_chat_block', { target: c.peer.id, do_block: true }); toast('انحظر'); } catch (e) { toast(errMsg(e)); } }) });
  if (['group', 'channel'].includes(c.kind)) items.push({ icon: '🚪', t: 'مغادرة', red: true, fn: () => confirmBox('تطلع من ' + c.title + '؟', 'مغادرة', async () => { try { await rpc('ha_chat_leave', { conv: c.id }); await loadList(); go(''); } catch (e) { toast(errMsg(e)); } }) });
  // 2026-12-31: إعدادات الفقاعة صارت هنا بدل زر ⚙️
  if (window.HABubble) { const B = window.HABubble; const on = (() => { try { return B.enabled(); } catch { return true; } })();
    items.push({ icon: on ? '🔕' : '💬', t: on ? 'إيقاف الفقاعات' : 'تشغيل الفقاعات', fn: () => { try { B.setEnabled(!on); } catch {} toast(on ? 'وقفت الفقاعات' : 'اشتغلت الفقاعات'); } });
    items.push({ icon: '⚙️', t: 'إعدادات الفقاعات بالتلفون', fn: () => { try { B.settings(); } catch {} } });
    items.push({ icon: '📱', t: 'فتح التطبيق', fn: () => { try { B.openApp(); } catch {} } }); }
  menu(items);
};
$('chatWho').onclick = () => { if (S.open) go('#info=' + S.open.id); };
function disappearMenu() {
  const c = S.open; const set = async (sec) => { try { await rpc('ha_chat_set_disappear', { conv: c.id, p_seconds: sec }); c.disappear = sec; renderHeader(); toast(sec ? 'الرسائل الجديدة راح تختفي' : 'انطفت'); } catch (e) { toast(errMsg(e)); } };
  menu([{ t: '24 ساعة', fn: () => set(86400) }, { t: '7 أيام', fn: () => set(604800) }, { t: '90 يوم', fn: () => set(7776000) }, { t: 'إطفاء', fn: () => set(null) }]);
}
function muteMenu() {
  const h = (n) => new Date(Date.now() + n * 3600e3).toISOString();
  menu([{ t: '8 ساعات', fn: () => setPrefs({ muted_until: h(8) }) }, { t: 'أسبوع', fn: () => setPrefs({ muted_until: h(168) }) }, { t: 'دائماً', fn: () => setPrefs({ muted_until: '2999-01-01T00:00:00Z' }) }]);
}
async function setPrefs(p) {
  const c = S.open || {}; const muted = 'muted_until' in p ? p.muted_until : (c.muted ? '2999-01-01T00:00:00Z' : null);
  try { await rpc('ha_chat_set_prefs', { conv: c.id, p_muted_until: muted, p_archived: p.archived ?? null, p_pinned: p.pinned ?? null }); await loadList(); S.open = S.convs.find((x) => x.id === c.id) || S.open; if (location.hash.includes('c=')) openChat(c.id); toast('تم'); }
  catch (e) { toast(errMsg(e)); }
}

// ---------- الكتابة والإرسال ----------
const text = $('text');
function autosize() { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight, 130) + 'px'; }
function setSendIcon() { $('btnSend').innerHTML = text.value.trim() ? ICON.send : ICON.mic; $('btnSend').setAttribute('aria-label', text.value.trim() ? 'إرسال' : 'رسالة صوتية'); }
text.addEventListener('input', () => { autosize(); setSendIcon(); sendTyping(); });
text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); sendText(); } });
$('qr').onclick = (e) => { const b = e.target.closest('button'); if (!b || !S.open) return; text.value = b.textContent; sendText(); };
function syncQr() { const q = $('qr'); if (!q) return; q.hidden = !!(text.value.trim() || S.rec || !S.open || ($('readonly') && !$('readonly').hidden) || S.open.kind === 'channel'); }
text.addEventListener('input', syncQr); setInterval(syncQr, 800);
$('btnSend').onclick = () => { if (S.rec) return stopRecording(true); if (text.value.trim()) sendText(); else startRecording(); };
async function send(kind, body, meta) {
  const conv = S.open; if (!conv) return;
  const reply = S.reply; S.reply = null; renderReply();
  try {
    const { data, error } = await db.rpc('ha_chat_send', { conv: conv.id, p_kind: kind, p_body: body || null, p_meta: meta || {}, p_reply_to: reply?.id || null });
    if (error) throw error;
    if (S.open?.id === conv.id) appendMessage(data);
    bumpConv(conv.id, data);
  } catch (e) { toast(errMsg(e)); if (kind === 'text' && !text.value) { text.value = body; autosize(); setSendIcon(); } }
}
function sendText() { const t = text.value.trim(); if (!t) return; text.value = ''; autosize(); setSendIcon(); closeEmoji(); send('text', t); }
function bumpConv(id, m) {
  const c = S.convs.find((x) => x.id === id); if (!c) return;
  c.last = { id: m.id, kind: m.kind, body: m.body, sender: m.sender_id, deleted: !!m.deleted_at, meta: m.meta, at: m.created_at, sender_name: m.sender_id === S.me.id ? null : senderNameFor(c, m.sender_id) };
  c.last_at = m.created_at;
  S.convs.sort((a, b) => (b.pinned - a.pinned) || (b.last_at > a.last_at ? 1 : -1));
}
function senderNameFor(c, uid) { if (S.open?.id === c.id) return senderName(uid); return c.kind === 'direct' ? c.title : ''; }

// إيموجي
const EMOJI = '😀 😂 🤣 😊 😍 😘 😎 🤩 🥳 😇 🙂 😉 😅 😢 😭 😡 😱 🤔 🙄 😴 🤝 👍 👎 👏 🙏 💪 👌 ✌️ 👋 ❤️ 💚 💙 🔥 ✨ 🎉 🌹 ⭐ ✅ ❌ ⚽ 🚕 🛒 📦 📚 🎮 ☕ 🍕 🏠 📍 📞 ⏰ 💰'.split(' ');
$('emoji').innerHTML = EMOJI.map((e) => `<button>${e}</button>`).join('');
$('emoji').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const s = text.selectionStart ?? text.value.length; text.value = text.value.slice(0, s) + b.textContent + text.value.slice(text.selectionEnd ?? s); autosize(); setSendIcon(); };
$('btnEmoji').onclick = () => $('emoji').classList.toggle('on');
function closeEmoji() { $('emoji').classList.remove('on'); }

// ---------- غرفة لعبة من المحادثة (2026-12-31) ----------
const GAMES = [['ludo', 'ludo.html', '🎲', 'لودو'], ['chess', 'chess.html', '♟️', 'شطرنج'], ['domino', 'domino.html', '🁫', 'دومينو'], ['dama', 'dama.html', '⛀', 'دامة'], ['xo', 'tic-tac-toe.html', '❌', 'XO']];
function gameRoom() {
  if (!S.open) return;
  openSheet('<div style="font-weight:800;font-size:17px;margin-bottom:4px">🎮 اختار اللعبة</div><p style="margin:0 0 10px;color:#64748b;font-size:13px">نسوي غرفة ونرسل لصاحبك زر يدخل بيه مباشرة</p><div class="hc-grid3">' +
    GAMES.map(([k, u, e, t]) => `<button class="hc-op" data-g="${u}"><i style="background:#0ea5e9">${e}</i>${t}</button>`).join('') + '</div>');
  $('sheet').querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => { closeSheet(); location.href = b.dataset.g + '?chat=' + encodeURIComponent(S.open.id); }; });
}
function gameCard(meta, me) {
  const g = GAMES.find((x) => x[0] === meta.game); const c = String(meta.code || '').toUpperCase();
  if (!g || !/^[A-F0-9]{8}$/.test(c)) return '';
  return `<a class="hc-gamecard" href="${g[1]}?join=${c}"><span>${g[2]}</span><b>${me ? 'غرفتك جاهزة' : 'ادخل اللعبة'}</b><small>${g[3]} • كود ${c}</small></a>`;
}

// ---------- المرفقات ----------
$('btnAttach').onclick = () => {
  openSheet('<div class="hc-grid3">' + [['img', '🖼️', 'صورة', '#8b5cf6'], ['cam', '📷', 'كاميرا', '#ec4899'], ['file', '📄', 'ملف', '#3b82f6'], ['loc', '📍', 'الموقع', '#16a34a'], ['order', '📦', 'طلب من طلباتي', '#f59e0b'], ['contact', '👤', 'جهة اتصال', '#0ea5e9'], ['video', '🎬', 'فيديو', '#ef4444'], ['live', '📡', 'موقع مباشر', '#dc2626'], ['xo', '❌', 'تحدي XO', '#7c3aed'], ['gift', '🎁', 'هدية', '#db2777'], ['game', '🎮', 'غرفة لعبة', '#0ea5e9']]
    .map(([k, e, t, c]) => `<button class="hc-op" data-a="${k}"><i style="background:${c}">${e}</i>${t}</button>`).join('') + '</div>');
  $('sheet').querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => { closeSheet(); attach(b.dataset.a); }; });
};
$('btnCam').onclick = () => $('fCamera').click();
function attach(k) {
  if (k === 'img') $('fImage').click();
  else if (k === 'cam') $('fCamera').click();
  else if (k === 'file') $('fFile').click();
  else if (k === 'video') $('fVideo').click();
  else if (k === 'loc') shareLocation();
  else if (k === 'order') shareOrder();
  else if (k === 'game') gameRoom();
  else if (k === 'contact') shareContact();
  else if (k === 'live') shareLive();
  else if (k === 'gift') giftSheet();
  else if (k === 'xo') rpc('ha_chat_game_new', { conv: S.open.id }).then(() => loadMessagesNew()).catch((e) => toast(errMsg(e)));
}
for (const id of ['fImage', 'fCamera']) $(id).onchange = async (e) => { for (const f of [...e.target.files].slice(0, 10)) await sendImage(f); e.target.value = ''; };
$('fFile').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await sendFile(f, 'file'); };
$('fVideo').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await sendFile(f, 'video'); };
async function upload(blob, ext, type) {
  const path = `${S.open.id}/${S.me.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from(BUCKET).upload(path, blob, { contentType: type, upsert: false });
  if (error) throw error;
  return path;
}
async function sendImage(file) {
  if (!/^image\//.test(file.type)) return toast('هذا مو صورة');
  toast('جاري إرسال الصورة…');
  try {
    const bmp = await createImageBitmap(file).catch(() => null);
    let blob = file, w = 0, h = 0, type = file.type, ext = (file.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    if (bmp && file.type !== 'image/gif') {
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)); w = Math.round(bmp.width * k); h = Math.round(bmp.height * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
      blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.82)); type = 'image/jpeg'; ext = 'jpg';
    }
    if (blob.size > 25 * 1048576) return toast('الصورة كبيرة');
    const path = await upload(blob, ext, type);
    await send('image', '', { path, w, h });
  } catch (e) { toast(errMsg(e)); }
}
async function sendFile(file, kind) {
  if (file.size > 25 * 1048576) return toast('الملف أكبر من 25 MB');
  toast('جاري الإرسال…');
  try {
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
    const path = await upload(file, ext, file.type || 'application/octet-stream');
    await send(kind, '', { path, name: file.name.slice(0, 120), size: file.size });
  } catch (e) { toast(/mime|type/i.test(e?.message || '') ? 'نوع الملف غير مسموح' : errMsg(e)); }
}
function shareLocation() {
  if (!navigator.geolocation) return toast('الموقع غير مدعوم');
  toast('جاري تحديد موقعك…');
  navigator.geolocation.getCurrentPosition((p) => send('location', '', { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }),
    () => toast('اسمح بالموقع من الإعدادات'), { enableHighAccuracy: true, timeout: 15000 });
}
// موقع مباشر لمدة ساعة (يتحدث وانت فاتح التطبيق)
function shareLive() {
  if (!navigator.geolocation) return toast('الموقع غير مدعوم');
  if (S.live) return toast('عندك مشاركة موقع شغّالة');
  toast('جاري تحديد موقعك…');
  navigator.geolocation.getCurrentPosition(async (p) => {
    const until = new Date(Date.now() + 3600e3).toISOString();
    const { data, error } = await db.rpc('ha_chat_send', { conv: S.open.id, p_kind: 'location', p_body: null, p_meta: { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), live: true, until, at: new Date().toISOString() }, p_reply_to: null });
    if (error) return toast(errMsg(error));
    appendMessage(data);
    let last = 0;
    const watch = navigator.geolocation.watchPosition((q) => {
      if (Date.now() - last < 15000) return; last = Date.now();
      if (Date.now() > Date.parse(until)) return stopLive(data.id);
      rpc('ha_chat_live_location', { p_id: data.id, p_lat: q.coords.latitude, p_lng: q.coords.longitude, p_stop: false }).catch(() => {});
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000 });
    S.live = { id: data.id, watch };
  }, () => toast('اسمح بالموقع من الإعدادات'), { enableHighAccuracy: true, timeout: 15000 });
}
async function stopLive(id) {
  if (S.live) { navigator.geolocation.clearWatch(S.live.watch); S.live = null; }
  await rpc('ha_chat_live_location', { p_id: id, p_lat: 0, p_lng: 0, p_stop: true }).catch(() => {});
}
async function loadMessagesNew() { const max = Math.max(0, S.open.cleared || 0, ...S.msgs.keys()); const { data } = await db.from('ha_chat_messages').select('*').eq('conversation_id', S.open.id).gt('id', max).order('id'); for (const m of data || []) appendMessage(m); }
// الرسالة الصوتية لنص
async function transcribe(id, btn) {
  btn.disabled = true; btn.textContent = '⏳ جاري التحويل…';
  try {
    const { data, error } = await db.functions.invoke('ha-chat-transcribe', { body: { message_id: id } });
    if (error || !data?.text) throw new Error(data?.error || 'ما انحولت');
    const m = S.msgs.get(id); if (m) { m._stt = data.text; appendMessage(m); }
  } catch (e) { btn.disabled = false; btn.textContent = '📝 حوّل لنص'; toast(e.message === 'stt_not_configured' ? 'التحويل لنص بعده ما مفعّل بالسيرفر' : errMsg(e)); }
}
async function shareOrder() {
  openSheet('<h3>اختار طلب</h3><div class="hc-loading">جاري التحميل…</div>');
  try {
    const orders = await rpc('ha_chat_my_orders');
    if (!orders.length) { openSheet('<h3>طلباتي</h3><div class="hc-empty">ماكو طلبات بعد.</div>'); return; }
    openSheet('<h3>اختار طلب</h3><div class="hc-menu">' + orders.map((o, i) => `<button data-o="${i}">${{ shop: '🛒', service: '🛠️' }[o.src] || '📦'} ${esc(o.title)} <small style="color:var(--hc-mut);margin-inline-start:auto">${esc(o.status || '')} • ${fmtWhen(o.at)}</small></button>`).join('') + '</div>');
    $('sheet').querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => { const o = orders[+b.dataset.o]; closeSheet(); send('order', '', { src: o.src, id: o.id, title: o.title, status: o.status }); }; });
  } catch (e) { closeSheet(); toast(errMsg(e)); }
}
function shareContact() {
  openSheet('<h3>شارك جهة اتصال</h3><label class="hc-srch" style="margin:0 0 8px;width:100%"><input id="ctQ" type="search" placeholder="اليوزر أو الاسم أو الرقم"></label><div class="hc-box" id="ctR"></div>');
  let t; $('ctQ').oninput = () => { clearTimeout(t); t = setTimeout(async () => {
    const q = $('ctQ').value.trim(); if (q.length < 2) return;
    const people = await rpc('ha_chat_search_people', { q }).catch(() => []);
    $('ctR').innerHTML = people.map((p, i) => `<button class="hc-row" data-p="${i}">${avatar(p.name, p.avatar, 'sm')}<span class="hc-rb"><b>${esc(p.name)}</b></span></button>`).join('') || '<div class="hc-empty">ماكو نتائج</div>';
    $('ctR').querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { const p = people[+b.dataset.p]; closeSheet(); send('contact', '', { id: p.id, name: p.name, username: p.username, avatar: p.avatar }); }; });
  }, 300); };
  setTimeout(() => $('ctQ').focus(), 50);
}

// ---------- الرسائل الصوتية ----------
async function micPermission() {
  // التطبيق يطلب إذن المايك بنفسه لمن الصفحة تطلبه (getUserMedia)
  return true;
}
async function startRecording() {
  if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) return toast('التسجيل غير مدعوم هنا');
  if (!(await micPermission())) return;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return toast('اسمح بالمايك حتى تسجّل'); }
  const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
  const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
  const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  S.rec = { rec, stream, chunks, start: Date.now(), timer: setInterval(() => { $('recT').textContent = fmtDur((Date.now() - S.rec.start) / 1000); if (Date.now() - S.rec.start > 300e3) stopRecording(true); }, 300) };
  rec.start(250);
  $('inp').hidden = true; $('rec').classList.add('on'); $('btnSend').innerHTML = ICON.send;
}
async function stopRecording(sendIt) {
  const r = S.rec; if (!r) return; S.rec = null;
  clearInterval(r.timer); $('inp').hidden = false; $('rec').classList.remove('on'); setSendIcon(); $('recT').textContent = '0:00';
  await new Promise((res) => { r.rec.onstop = res; try { r.rec.stop(); } catch { res(); } });
  r.stream.getTracks().forEach((t) => t.stop());
  const dur = (Date.now() - r.start) / 1000;
  if (!sendIt || dur < 1) return;
  const type = (r.rec.mimeType || 'audio/webm').split(';')[0];
  const blob = new Blob(r.chunks, { type });
  try { const path = await upload(blob, type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm', type); await send('voice', '', { path, dur: Math.round(dur) }); }
  catch (e) { toast(errMsg(e)); }
}
$('recX').onclick = () => stopRecording(false);

// ---------- علامات القراءة ----------
let delivT;
function markDelivered() { clearTimeout(delivT); delivT = setTimeout(() => rpc('ha_chat_mark_delivered').catch(() => {}), 800); }
function markRead() {
  clearTimeout(S.readTimer);
  S.readTimer = setTimeout(async () => {
    const c = S.open; if (!c || c.request || document.hidden || !$('vChat').classList.contains('on')) return;
    const ids = [...S.msgs.keys()]; if (!ids.length) return;
    const max = Math.max(...ids);
    const conv = S.convs.find((x) => x.id === c.id);
    if (conv && conv.unread === 0 && (conv.last?.id || 0) <= max && conv._read >= max) return;
    try { await rpc('ha_chat_mark_read', { conv: c.id, upto: max }); if (conv) { conv.unread = 0; conv._read = max; } updateBadge(); } catch {}
  }, 400);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { markRead(); loadList(); } });

// ---------- الستوري (الحالات) ----------
const STORY_BG = ['#0f62c9', '#0b8f7a', '#7c3aed', '#db2777', '#f59e0b', '#0f172a'];
S.stories = [];
async function loadStories() {
  try { S.stories = await rpc('ha_story_feed'); } catch { S.stories = []; }
  renderStories();
}
function renderStories() {
  const box = $('stories'); if (!box) return;
  const mine = S.stories.find((u) => u.me);
  let html = `<button class="hc-st add" data-st="me">${avatar(S.myName || 'أنا', S.myAvatar, '')}<span class="plus">+</span><small>${mine ? 'حالتي' : 'أضف حالة'}</small></button>`;
  if (mine) html = `<button class="hc-st ${mine.unseen ? 'new' : 'seen'}" data-st="${mine.user.id}">${avatar(mine.user.name, mine.user.avatar, '')}<small>حالتي</small></button><button class="hc-st add only" data-st="add"><span class="hc-av" style="background:#e2e8f0;color:#0f62c9">+</span><small>جديدة</small></button>`;
  for (const u of S.stories.filter((x) => !x.me)) html += `<button class="hc-st ${u.unseen ? 'new' : 'seen'}" data-st="${u.user.id}">${avatar(u.user.name, u.user.avatar, '')}<small>${esc(String(u.user.name).split(' ')[0])}</small></button>`;
  box.innerHTML = html;
}
$('stories').onclick = (e) => {
  const b = e.target.closest('[data-st]'); if (!b) return;
  const k = b.dataset.st;
  if (k === 'add' || (k === 'me' && !S.stories.find((u) => u.me))) return storyComposer();
  if (k === 'me') return storyComposer();
  viewStories(S.stories.findIndex((u) => u.user.id === k));
};
function storyComposer() {
  let bg = STORY_BG[0];
  openSheet(`<h3>حالة جديدة (تختفي بعد 24 ساعة)</h3>
    <div class="hc-stc" id="stPrev" style="background:${bg}"><textarea id="stText" maxlength="300" placeholder="اكتب حالتك…"></textarea></div>
    <div class="hc-stbg">${STORY_BG.map((c) => `<button data-bg="${c}" style="background:${c}"></button>`).join('')}</div>
    <div style="display:flex;gap:8px;margin-top:10px"><button class="hc-btn" id="stSend" style="flex:1">نشر النص</button><button class="hc-btn ghost" id="stImg" style="flex:1">🖼️ صورة</button></div>
    <input type="file" id="stFile" accept="image/*" hidden>`);
  $('sheet').querySelector('.hc-stbg').onclick = (e) => { const b = e.target.closest('[data-bg]'); if (b) { bg = b.dataset.bg; $('stPrev').style.background = bg; } };
  $('stSend').onclick = async () => { const t = $('stText').value.trim(); if (!t) return toast('اكتب شي'); try { await rpc('ha_story_post', { p_kind: 'text', p_body: t, p_path: null, p_bg: bg }); closeSheet(); toast('انشرت حالتك'); loadStories(); } catch (er) { toast(errMsg(er)); } };
  $('stImg').onclick = () => $('stFile').click();
  $('stFile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      toast('جاري الرفع…');
      const blob = await compress(f, 1280);
      const path = `${S.me.id}/${crypto.randomUUID()}.webp`;
      const { error } = await db.storage.from('ha-stories').upload(path, blob, { contentType: 'image/webp' });
      if (error) throw error;
      await rpc('ha_story_post', { p_kind: 'image', p_body: $('stText').value.trim() || null, p_path: path, p_bg: bg });
      closeSheet(); toast('انشرت حالتك'); loadStories();
    } catch (er) { toast(errMsg(er)); }
  };
}
function compress(file, max) {
  return new Promise((ok, bad) => { const img = new Image(); img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => b ? ok(b) : bad(new Error('ما انضغطت الصورة')), 'image/webp', 0.85); URL.revokeObjectURL(img.src); }; img.onerror = () => bad(new Error('الصورة غير صالحة')); img.src = URL.createObjectURL(file); });
}
let stTimer = null;
function viewStories(ui, ii = 0) {
  const u = S.stories[ui]; if (!u) { closeStories(); return; }
  if (ii === 0 && !u.me) { const first = u.items.findIndex((x) => !x.seen); if (first > 0) ii = first; }
  const it = u.items[ii]; if (!it) return viewStories(ui + 1, 0);
  let el = $('hcStory'); if (!el) { el = document.createElement('div'); el.id = 'hcStory'; el.className = 'hc-story'; document.body.appendChild(el); }
  el.innerHTML = `<div class="bars">${u.items.map((_, i) => `<i class="${i < ii ? 'done' : i === ii ? 'run' : ''}"></i>`).join('')}</div>
    <div class="top">${avatar(u.user.name, u.user.avatar, 'sm')}<b>${esc(u.me ? 'حالتي' : u.user.name)}</b><small>${fmtWhen(it.at)}</small><button data-sx="close">✕</button></div>
    <div class="body" style="background:${esc(it.bg || '#0f172a')}">${it.kind === 'image' ? '<img alt="">' : ''}${it.body ? `<p>${esc(it.body)}</p>` : ''}</div>
    <button class="nav prev" data-sx="prev" aria-label="السابقة"></button><button class="nav next" data-sx="next" aria-label="التالية"></button>
    ${u.me ? `<div class="foot"><button data-sx="views">👁️ ${it.views || 0} مشاهدة</button><button data-sx="del">🗑️ حذف</button></div>` : `<div class="foot"><input id="stReply" placeholder="رد على ${esc(String(u.user.name).split(' ')[0])}…" maxlength="500"><button data-sx="reply">➤</button><button data-sx="report" aria-label="إبلاغ">🚩</button></div>`}`;
  if (it.kind === 'image') db.storage.from('ha-stories').createSignedUrl(it.path, 3600).then(({ data }) => { const im = el.querySelector('.body img'); if (im && data) im.src = data.signedUrl; });
  if (!u.me && !it.seen) { it.seen = true; rpc('ha_story_view', { p_id: it.id }).catch(() => {}); }
  clearTimeout(stTimer); stTimer = setTimeout(() => viewStories(ui, ii + 1), it.kind === 'image' ? 6000 : 5000);
  el.onclick = async (e) => {
    const a = e.target.closest('[data-sx]')?.dataset.sx;
    if (a === 'close') return closeStories();
    if (a === 'next') return viewStories(ui, ii + 1);
    if (a === 'prev') return viewStories(ui, Math.max(0, ii - 1));
    if (a === 'del') { clearTimeout(stTimer); await rpc('ha_story_delete', { p_id: it.id }).catch(() => {}); closeStories(); return loadStories(); }
    if (a === 'views') { clearTimeout(stTimer); const v = await rpc('ha_story_viewers', { p_id: it.id }).catch(() => []); closeStories(); openSheet(`<h3>👁️ شافوا حالتك (${v.length})</h3>` + (v.length ? v.map((p) => `<div class="hc-row">${avatar(p.name, p.avatar, 'sm')}<span class="hc-rb"><b>${esc(p.name)}</b></span></div>`).join('') : '<div class="hc-empty">بعد محد شافها</div>')); return; }
    if (a === 'report') { clearTimeout(stTimer); closeStories(); return reportSheet('story', it.id, 'الستوري'); }
    if (a === 'reply') {
      const t = $('stReply').value.trim(); if (!t) return;
      clearTimeout(stTimer);
      try { const id = await rpc('ha_chat_open_direct', { other: u.user.id }); await db.rpc('ha_chat_send', { conv: id, p_kind: 'text', p_body: '↩️ رد على حالتك: ' + t, p_meta: {}, p_reply_to: null }); closeStories(); toast('انرسل الرد'); } catch (er) { toast(errMsg(er)); }
    }
  };
  const inp = $('stReply'); if (inp) inp.onfocus = () => clearTimeout(stTimer);
}
function closeStories() { clearTimeout(stTimer); $('hcStory')?.remove(); renderStories(); }

// ---------- معلومات المحادثة ----------
async function openInfo(id) {
  show('vInfo');
  $('info').innerHTML = '<div class="hc-loading">جاري التحميل…</div>';
  let c = S.convs.find((x) => x.id === id);
  if (!c) {
    const { data } = await db.from('ha_chat_conversations').select('*').eq('id', id).maybeSingle();
    if (!data) { $('info').innerHTML = '<div class="hc-empty">ما انلكت.</div>'; return; }
    const members = (await rpc('ha_chat_search_public', { q: data.handle || data.title }).catch(() => [])).find((g) => g.id === id)?.members || '';
    $('info').innerHTML = `${avatar(data.title, data.avatar_url)}<h2>${esc(data.title)}</h2><p dir="ltr">@${esc(data.handle || '')}</p><p>${esc(data.about || '')}</p><p>${members} ${data.kind === 'channel' ? 'مشترك' : 'عضو'}</p><div class="hc-actions"><button class="hc-btn" id="joinBtn">${data.kind === 'channel' ? 'اشترك بالقناة' : 'انضم للمجموعة'}</button></div>`;
    $('joinBtn').onclick = async () => { try { await rpc('ha_chat_join', { conv: id }); await loadList(); history.replaceState(null, '', '#c=' + id); route(); } catch (e) { toast(errMsg(e)); } };
    return;
  }
  const admin = ['owner', 'admin'].includes(c.role);
  let members = [];
  try { members = await rpc('ha_chat_members_info', { conv: id }); } catch {}
  const support = c.kind === 'support' && c.role === 'member';
  let html = support ? '<span class="hc-av" style="background:linear-gradient(135deg,#078a63,#08a974);width:96px;height:96px;font-size:34px;margin:0 auto 10px">HA</span>' : avatar(c.title, c.avatar);
  html += `<h2>${esc(support ? 'دعم HA Marketing' : c.title)}</h2>`;
  if (c.kind === 'direct' && c.peer) {
    const pm = members.find((m) => m.id !== S.me.id) || c.peer;
    html += `<p dir="ltr">${c.peer.username ? '@' + esc(c.peer.username) : ''}</p><p>${esc(tagOf(c.peer))}</p>`;
    if (pm.bio) html += `<p class="hc-bio">${esc(pm.bio)}</p>`;
    html += `<p class="hc-seen">${S.online.has(c.peer.id) ? '🟢 متصل الآن' : esc(lastSeen(pm.last_seen) || '')}${pm.level ? ` • <span class="hc-lvl">⭐ المستوى ${pm.level}</span>` : ''}</p>`;
    html += `<div class="hc-fstats"><div><b>${pm.followers || 0}</b>متابِع</div><div><b>${pm.following || 0}</b>يتابع</div></div><div class="hc-actions"><button class="hc-btn ${pm.i_follow ? 'ghost' : ''}" data-act="follow">${pm.i_follow ? '✓ تتابعه' : '➕ متابعة'}</button><button class="hc-btn ghost" data-act="profile">👤 الملف الشخصي</button></div>`;
  }
  if (c.handle) html += `<p dir="ltr">@${esc(c.handle)}</p>`;
  if (c.about) html += `<p>${esc(c.about)}</p>`;
  html += '<div class="hc-actions">';
  if (c.kind !== 'channel') html += `<button class="hc-btn ghost" data-act="voice">📞 اتصال</button><button class="hc-btn ghost" data-act="video">📹 فيديو</button>`;
  html += `<button class="hc-btn ghost" data-act="chat">💬 مراسلة</button>`;
  if (admin && ['group', 'channel'].includes(c.kind)) html += `<button class="hc-btn ghost" data-act="edit">✏️ تعديل</button><button class="hc-btn ghost" data-act="add">➕ إضافة أعضاء</button>`;
  if (c.handle) html += `<button class="hc-btn ghost" data-act="link">🔗 نسخ الرابط</button>`;
  html += '</div>';
  if (['group', 'channel', 'support'].includes(c.kind) && members.length) {
    html += `<div class="hc-sec" style="text-align:start">${c.kind === 'channel' && !admin ? 'المشرفين' : members.length + ' عضو'}</div><div class="hc-box">` + members.map((m) => `<div class="hc-row" data-mem="${m.id}" role="button">${avatar(m.name, m.avatar, 'sm', S.online.has(m.id))}<span class="hc-rb"><span class="hc-rt"><b>${esc(m.id === S.me.id ? 'أنت' : m.name)}</b><time>${m.member_role === 'owner' ? 'المالك' : m.member_role === 'admin' ? 'مشرف' : ''}</time></span><span class="hc-rs"><p dir="ltr" style="text-align:end">${m.username ? '@' + esc(m.username) : ''}</p></span></span></div>`).join('') + '</div>';
  }
  if (c.kind === 'direct' && c.peer) html += `<div class="hc-box"><button class="hc-row" data-act="block" style="color:#c81e1e">${c.peer.blocked ? '✅ إلغاء حظر ' : '⛔ حظر '}${esc(c.title)}</button></div>`;
  if (['group', 'channel'].includes(c.kind)) html += `<div class="hc-box"><button class="hc-row" data-act="leave" style="color:#c81e1e">🚪 مغادرة</button></div>`;
  $('info').innerHTML = html;
  $('info').onclick = async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'voice' || a === 'video') return window.HAChatCall.start(c.id, a);
    if (a === 'chat') return go('#c=' + c.id);
    if (a === 'profile') return showProfile(c.peer.id);
    if (a === 'follow') { const pm = members.find((m) => m.id !== S.me.id) || c.peer; try { await rpc('ha_follow', { target: c.peer.id, do_follow: !pm.i_follow }); openInfo(c.id); } catch (er) { toast(errMsg(er)); } return; }
    if (a === 'edit') return editInfo(c);
    if (a === 'add') return addMembers(c);
    if (a === 'link') { navigator.clipboard?.writeText('@' + c.handle).then(() => toast('انسخ: @' + c.handle)); return; }
    if (a === 'block') return c.peer.blocked ? setBlock(c.peer.id, false).then(() => openInfo(c.id)) : confirmBox('تحظر ' + c.title + '؟', 'حظر', async () => { await setBlock(c.peer.id, true); openInfo(c.id); });
    if (a === 'leave') return confirmBox('تطلع من ' + c.title + '؟', 'مغادرة', async () => { try { await rpc('ha_chat_leave', { conv: c.id }); await loadList(); go(''); } catch (er) { toast(errMsg(er)); } });
    const mem = e.target.closest('[data-mem]');
    if (mem && mem.dataset.mem !== S.me.id) {
      const m = members.find((x) => x.id === mem.dataset.mem); const items = [{ icon: '👤', t: 'الملف الشخصي', fn: () => showProfile(m.id) }, { icon: '💬', t: 'مراسلة ' + m.name, fn: async () => { try { go('#c=' + await rpc('ha_chat_open_direct', { other: m.id })); } catch (er) { toast(errMsg(er)); } } }];
      if (c.role === 'owner' && m.member_role !== 'owner') items.push({ icon: '⭐', t: m.member_role === 'admin' ? 'شيل الإشراف' : 'خلّيه مشرف', fn: async () => { try { await rpc('ha_chat_set_admin', { conv: c.id, target: m.id, make_admin: m.member_role !== 'admin' }); openInfo(c.id); } catch (er) { toast(errMsg(er)); } } });
      if (admin && m.member_role === 'member' || c.role === 'owner' && m.member_role === 'admin') items.push({ icon: '🚫', t: 'إزالة من المجموعة', red: true, fn: async () => { try { await rpc('ha_chat_remove_member', { conv: c.id, target: m.id }); openInfo(c.id); } catch (er) { toast(errMsg(er)); } } });
      menu(items);
    }
  };
}
function editInfo(c) {
  openSheet(`<h3>تعديل</h3><label class="hc-field"><span>الاسم</span><input id="eiT" value="${esc(c.title)}" maxlength="80"></label><label class="hc-field"><span>الوصف</span><textarea id="eiA" rows="2" maxlength="500">${esc(c.about || '')}</textarea></label>
    <label class="hc-switch"><span>عامة (تنلكى بالبحث)</span><input type="checkbox" id="eiP" ${c.is_public ? 'checked' : ''}></label><label class="hc-field"><span>المعرّف</span><input id="eiH" dir="ltr" value="${esc(c.handle || '')}" maxlength="32"></label><button class="hc-btn block" id="eiS">حفظ</button>`);
  $('eiS').onclick = async () => { try { await rpc('ha_chat_update_info', { conv: c.id, p_title: $('eiT').value, p_about: $('eiA').value, p_avatar: c.avatar || '', p_public: $('eiP').checked, p_handle: $('eiH').value }); closeSheet(); await loadList(); openInfo(c.id); toast('انحفظ'); } catch (e) { toast(errMsg(e)); } };
}
function addMembers(c) {
  const picked = new Map();
  openSheet('<h3>إضافة أعضاء</h3><div class="hc-pick" id="amP"></div><label class="hc-srch" style="margin:0 0 8px;width:100%"><input id="amQ" type="search" placeholder="اليوزر أو الاسم أو الرقم"></label><div class="hc-box" id="amR"></div><button class="hc-btn block" id="amS">إضافة</button>');
  let t; $('amQ').oninput = () => { clearTimeout(t); t = setTimeout(async () => {
    const people = await rpc('ha_chat_search_people', { q: $('amQ').value.trim() }).catch(() => []);
    $('amR').innerHTML = people.map((p, i) => `<button class="hc-row" data-p="${i}">${avatar(p.name, p.avatar, 'sm')}<span class="hc-rb"><b>${esc(p.name)}</b></span></button>`).join('');
    $('amR').querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { const p = people[+b.dataset.p]; picked.set(p.id, p); $('amP').innerHTML = [...picked.values()].map((x) => `<span>${esc(x.name)}</span>`).join(''); }; });
  }, 300); };
  $('amS').onclick = async () => { if (!picked.size) return; try { const n = await rpc('ha_chat_add_members', { conv: c.id, p_members: [...picked.keys()] }); closeSheet(); toast('انضاف ' + n); openInfo(c.id); } catch (e) { toast(errMsg(e)); } };
}

// ---------- مجموعة / قناة جديدة ----------
function openNew(kind) {
  S.newKind = kind; S.picked = new Map();
  show('vNew');
  $('newTitle').textContent = kind === 'channel' ? 'قناة جديدة' : 'مجموعة جديدة';
  $('newNameL').textContent = kind === 'channel' ? 'اسم القناة' : 'اسم المجموعة';
  $('newName').value = ''; $('newAbout').value = ''; $('newHandle').value = ''; $('newPublic').checked = kind === 'channel'; $('newHandleBox').hidden = !$('newPublic').checked;
  $('newPicked').innerHTML = ''; $('newResults').innerHTML = ''; $('newQ').value = '';
  setTimeout(() => $('newName').focus(), 50);
}
$('newPublic').onchange = () => { $('newHandleBox').hidden = !$('newPublic').checked; };
let nTimer; $('newQ').oninput = () => { clearTimeout(nTimer); nTimer = setTimeout(async () => {
  const q = $('newQ').value.trim(); if (q.length < 2) { $('newResults').innerHTML = ''; return; }
  const people = await rpc('ha_chat_search_people', { q }).catch(() => []);
  $('newResults').innerHTML = people.map((p, i) => `<button class="hc-row" data-p="${i}">${avatar(p.name, p.avatar, 'sm')}<span class="hc-rb"><span class="hc-rt"><b>${esc(p.name)}</b><time>${S.picked.has(p.id) ? '✅' : '➕'}</time></span></span></button>`).join('') || '<div class="hc-empty">ماكو نتائج</div>';
  $('newResults').querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { const p = people[+b.dataset.p]; if (S.picked.has(p.id)) S.picked.delete(p.id); else S.picked.set(p.id, p); b.querySelector('time').textContent = S.picked.has(p.id) ? '✅' : '➕'; $('newPicked').innerHTML = [...S.picked.values()].map((x) => `<span>${esc(x.name)}</span>`).join(''); }; });
}, 300); };
$('newCreate').onclick = async () => {
  const b = $('newCreate'); b.disabled = true;
  try {
    const id = await rpc('ha_chat_create', { p_kind: S.newKind, p_title: $('newName').value, p_about: $('newAbout').value, p_members: [...S.picked.keys()], p_public: $('newPublic').checked, p_handle: $('newHandle').value });
    await loadList(); history.replaceState(null, '', '#c=' + id); route();
  } catch (e) { toast(errMsg(e)); } finally { b.disabled = false; }
};

// ---------- الشارة (عدد غير المقروءة) ----------
function updateBadge() {
  const n = S.convs.filter((c) => !c.muted).reduce((s, c) => s + (c.unread || 0), 0);
  $('navBadge').hidden = !n; $('navBadge').textContent = n > 99 ? '99+' : n;
  document.title = (n ? `(${n}) ` : '') + 'الرسائل - HA Marketing';
}

// ---------- الوقت الحقيقي ----------
let refreshTimer;
function scheduleListRefresh() { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { loadList(); }, 350); }
function subscribe() {
  db.channel('ha-chat-' + S.me.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ha_chat_messages' }, ({ new: m }) => {
      if (S.open?.id === m.conversation_id) { appendMessage(m); if (m.sender_id !== S.me.id) { markRead(); if (m.kind === 'text') S.typingName = ''; renderHeader(); } }
      if (m.sender_id !== S.me.id) markDelivered();
      const c = S.convs.find((x) => x.id === m.conversation_id);
      if (!c) return scheduleListRefresh();
      bumpConv(c.id, m);
      if (m.sender_id !== S.me.id && m.kind !== 'system' && S.open?.id !== c.id) c.unread = (c.unread || 0) + 1;
      if ($('vList').classList.contains('on') && S.tab !== 'calls') renderList();
      updateBadge();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ha_chat_messages' }, ({ new: m }) => {
      if (S.open?.id === m.conversation_id && S.msgs.has(m.id)) { m._stt = S.msgs.get(m.id)._stt; appendMessage(m); }
      scheduleListRefresh();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ha_chat_members' }, ({ new: r, eventType }) => {
      if (eventType === 'INSERT' && r.user_id === S.me.id) return scheduleListRefresh();
      if (S.open && r && r.conversation_id === S.open.id) {
        const m = S.members.find((x) => x.id === r.user_id);
        if (m) { m.last_read = r.last_read_message_id; m.last_delivered = r.last_delivered_message_id; renderTicks(); }
        if (S.open.kind === 'direct' && r.user_id !== S.me.id) { S.open.peer_read = r.last_read_message_id; S.open.peer_delivered = r.last_delivered_message_id; renderTicks(); }
      }
      const c = r && S.convs.find((x) => x.id === r.conversation_id);
      if (c && c.kind === 'direct' && r.user_id !== S.me.id) { c.peer_read = r.last_read_message_id; c.peer_delivered = r.last_delivered_message_id; if ($('vList').classList.contains('on')) renderList(); }
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ha_chat_conversations' }, () => scheduleListRefresh())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ha_chat_reactions' }, async ({ new: r, old: o }) => {
      const id = (r && r.message_id) || (o && o.message_id); if (!id || !S.msgs.has(id)) return;
      await loadReacts([id]).catch(() => {}); appendMessage(S.msgs.get(id));
    })
    .subscribe();
  // من متصل (يبين "متصل الآن")
  const pres = db.channel('ha-online', { config: { presence: { key: S.me.id } } });
  const sync = () => { S.online = new Set(Object.keys(pres.presenceState())); if ($('vList').classList.contains('on')) renderList(); renderHeader(); };
  pres.on('presence', { event: 'sync' }, sync).on('presence', { event: 'join' }, sync).on('presence', { event: 'leave' }, sync)
    .subscribe((st) => { if (st === 'SUBSCRIBED') pres.track({ at: Date.now() }).catch(() => {}); });
}

// ---------- البداية ----------
async function boot() {
  const { data: { session } } = await db.auth.getSession();
  const user = session?.user;
  if (!user || user.is_anonymous) { location.replace('login.html?next=' + encodeURIComponent('messages.html' + location.search + location.hash)); return; }
  S.me = user;
  const { data: prof } = await db.from('profiles').select('full_name,username,avatar_url').eq('id', user.id).maybeSingle();
  S.myName = prof?.full_name || prof?.username || ''; S.myAvatar = prof?.avatar_url || null;
  window.HAChatCall.init({ db, me: user, myName: S.myName, rpc, toast, avatar, esc, getConv: (id) => S.convs.find((c) => c.id === id), loadList });
  setSendIcon();
  subscribe();
  await loadList();
  syncPrefs();
  loadContacts();
  markDelivered();
  loadStories();
  const seen = () => rpc('ha_touch_seen').catch(() => {}); seen(); setInterval(() => { if (!document.hidden) seen(); }, 60000);
  const sp = new URLSearchParams(location.search);
  if (sp.get('c') && !location.hash) history.replaceState(null, '', location.pathname + '#c=' + sp.get('c'));
  if (/^[0-9a-f-]{36}$/i.test(sp.get('profile') || '')) setTimeout(() => showProfile(sp.get('profile')), 300);
  if (sp.get('privacy') === '1') setTimeout(privacySheet, 300);
  if (sp.get('call')) window.HAChatCall.openIncoming(sp.get('call'), sp.get('answer') === '1');
  // من صفحة صاحب الشغل أو من الطلب: ?to=<user>&start=voice|video&order=<src>:<id>:<title> (2026-12-31)
  const to = sp.get('to');
  if (/^[0-9a-f-]{36}$/i.test(to || '') && to !== S.me.id) {
    try {
      const id = await rpc('ha_chat_open_direct', { other: to }); await loadList();
      history.replaceState(null, '', location.pathname + '#c=' + id);
      const ord = (sp.get('order') || '').split(':');
      if (ord.length >= 2 && /^(shop|service|rental)$/.test(ord[0]) && /^[0-9a-zA-Z-]{1,40}$/.test(ord[1])) {
        const k = 'ha_ord_shared_' + id + '_' + ord[0] + ord[1];
        if (!localStorage.getItem(k)) { localStorage.setItem(k, '1'); await rpc('ha_chat_send', { conv: id, p_kind: 'order', p_body: '', p_meta: { src: ord[0], id: ord[1], title: decodeURIComponent(ord.slice(2).join(':') || 'طلب') }, p_reply_to: null }).catch(() => {}); }
      }
      const st = sp.get('start');
      if (st === 'voice' || st === 'video') setTimeout(() => window.HAChatCall.start(id, st), 500);
    } catch (e) { toast(errMsg(e)); }
  }
  // من صفحة «تواصل معنا»: ?support=chat|voice|video
  const sup = sp.get('support');
  if (sup) {
    try {
      const id = await rpc('ha_chat_open_support'); await loadList();
      history.replaceState(null, '', location.pathname + '#c=' + id);
      if (sup === 'voice' || sup === 'video') setTimeout(() => window.HAChatCall.start(id, sup), 400);
    } catch (e) { toast(errMsg(e)); }
  }
  history.replaceState(null, '', location.pathname + location.hash);
  route();
}
// بطاقة «فعّل الفقاعات» (تطبيق 1.5.8+، أندرويد 11+) إذا الفقاعات مو مفعّلة لكل المحادثات
async function bubbleCard() {
  const A = window.HAAndroid, card = $('bubCard');
  if (!card || !A || !(A.bubbleApiVersion >= 1) || /HABubble/.test(navigator.userAgent)) return;
  try { if (localStorage.getItem('ha_bub_card_off') === '1') return; } catch {}
  // 1.6.1+: فقاعة التطبيق فوق كل التطبيقات (تشتغل حتى على تلفونات بدون فقاعات أندرويد مثل تكنو)
  if (A.chatHeadApiVersion >= 1) {
    let h = null; try { h = await A.chatHeadState(); } catch { return; }
    card.dataset.mode = 'head';
    card.hidden = !(h && h.supported && !(h.granted && h.on));
    return;
  }
  let st = null; try { st = await A.bubbleState(); } catch { return; }
  card.hidden = !(st && st.supported && !st.all);
}
$('bubGo').onclick = async () => {
  const A = window.HAAndroid;
  try {
    if ($('bubCard').dataset.mode === 'head') {
      const h = await A.chatHeadState();
      if (!h.on) await A.setChatHeads(true);
      if (!h.granted) { toast('اختار HA Marketing وفعّل «السماح بالظهور فوق التطبيقات»'); A.openChatHeadSettings(); }
      bubbleCard();
    } else A.openBubbleSettings();
  } catch {}
};
$('bubX').onclick = () => { $('bubCard').hidden = true; try { localStorage.setItem('ha_bub_card_off', '1'); } catch {} };
addEventListener('ha:native-resume', bubbleCard); addEventListener('ha:native-ready', bubbleCard); setTimeout(bubbleCard, 1500);
boot().catch((e) => { $('list').innerHTML = `<div class="hc-empty"><b>ما انفتحت الرسائل</b>${esc(errMsg(e))}</div>`; });

// ===== 2026-12-31: الستوريات تنسحب لتحت (مخفية لحد ما تسحب القائمة لتحت) =====
(() => {
  const sc = document.querySelector('#vList .hc-scroll'), st = $('stories'); if (!sc || !st) return;
  document.documentElement.classList.add('hc-pull');
  let y0 = null, pulled = 0;
  const hint = document.createElement('div'); hint.className = 'hc-pullhint'; hint.textContent = '⬇ اسحب لتحت حتى تشوف الستوريات'; st.after(hint);
  const open = (on) => { document.documentElement.classList.toggle('hc-st-open', on); };
  sc.addEventListener('touchstart', (e) => { y0 = sc.scrollTop <= 0 ? e.touches[0].clientY : null; pulled = 0; }, { passive: true });
  sc.addEventListener('touchmove', (e) => { if (y0 == null) return; pulled = e.touches[0].clientY - y0; if (pulled > 0) { hint.style.transform = `translateY(${Math.min(pulled / 3, 24)}px)`; hint.classList.toggle('go', pulled > 70); } }, { passive: true });
  sc.addEventListener('touchend', () => { hint.style.transform = ''; hint.classList.remove('go'); if (y0 != null && pulled > 70) open(true); y0 = null; }, { passive: true });
  sc.addEventListener('scroll', () => { if (sc.scrollTop > 40 && document.documentElement.classList.contains('hc-st-open')) open(false); }, { passive: true });
  // بالكمبيوتر: عجلة الماوس لفوق وانت بأول القائمة
  sc.addEventListener('wheel', (e) => { if (sc.scrollTop <= 0 && e.deltaY < -30) open(true); }, { passive: true });
  hint.onclick = () => open(true);
})();

// ===== 2026-12-31: تسحب الرسالة لجنب حتى ترد عليها =====
(() => {
  const wall = $('wall'); if (!wall) return;
  let m = null, x0 = 0, y0 = 0, dx = 0, lock = '';
  wall.addEventListener('touchstart', (e) => { const el = e.target.closest('.hc-msg'); if (!el || el.classList.contains('del')) return; m = el; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; lock = ''; }, { passive: true });
  wall.addEventListener('touchmove', (e) => {
    if (!m) return; const ddx = e.touches[0].clientX - x0, ddy = e.touches[0].clientY - y0;
    if (!lock) { if (Math.abs(ddx) > 12 && Math.abs(ddx) > Math.abs(ddy) * 1.4) lock = 'x'; else if (Math.abs(ddy) > 10) lock = 'y'; }
    if (lock !== 'x') return; dx = Math.max(0, Math.min(90, ddx)); // نسحب لليمين مثل الواتساب
    m.style.transform = `translateX(${dx}px)`; m.style.transition = 'none'; m.classList.add('hc-swiping'); m.dataset.go = dx > 60 ? '1' : '';
  }, { passive: true });
  const end = () => {
    if (!m) return; const el = m; m = null; el.style.transition = 'transform .2s'; el.style.transform = ''; setTimeout(() => el.classList.remove('hc-swiping'), 200);
    if (lock === 'x' && el.dataset.go === '1') { const msg = S.msgs.get(+el.dataset.id); if (msg && !(S.open?.kind === 'channel' && !['owner', 'admin'].includes(S.open?.role))) { S.reply = msg; renderReply(); $('text').focus(); navigator.vibrate?.(15); } }
    el.dataset.go = '';
  };
  wall.addEventListener('touchend', end, { passive: true }); wall.addEventListener('touchcancel', end, { passive: true });
})();

// ===== 2026-12-31: لمن يطلع الكيبورد، المحادثة تصعد لآخر رسالة =====
(() => {
  const wall = $('wall'), text = $('text'); if (!wall || !text) return;
  let near = true;
  const toEnd = () => { wall.scrollTop = wall.scrollHeight; };
  wall.addEventListener('scroll', () => { near = wall.scrollHeight - wall.scrollTop - wall.clientHeight < 140; }, { passive: true });
  text.addEventListener('focus', () => { [60, 250, 500].forEach((t) => setTimeout(toEnd, t)); });
  const onResize = () => { if (near || document.activeElement === text) setTimeout(toEnd, 30); };
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
})();

// ===== 2026-12-31: خيارات صغيرة جوّة الرسالة (رد، ترجمة، نسخ، حذف عندي) + الترجمة + الحذف من طرف واحد =====
const HKEY = 'ha_chat_hidden_v1';
function hiddenMap() { try { return JSON.parse(localStorage.getItem(HKEY) || '{}') || {}; } catch { return {}; } }
function isHidden(id) { const h = hiddenMap(); return !!(S.open && (h[S.open.id] || []).includes(id)); }
function hideForMe(m) {
  confirmBox('تحذف الرسالة من عندك بس؟ الطرف الثاني تبقى عنده.', 'حذف عندي', () => {
    const h = hiddenMap(), k = S.open.id; h[k] = [...new Set([...(h[k] || []), m.id])].slice(-2000);
    try { localStorage.setItem(HKEY, JSON.stringify(h)); } catch {}
    prefsDirty();
    $('wall').querySelector(`.hc-msg[data-id="${m.id}"]`)?.remove(); toast('🙈 انحذفت من عندك');
  });
}
new MutationObserver(() => { if (!S.open) return; const h = (hiddenMap()[S.open.id] || []); if (!h.length) return; $('wall').querySelectorAll('.hc-msg[data-id]').forEach((el) => { if (h.includes(+el.dataset.id)) el.remove(); }); }).observe($('wall'), { childList: true, subtree: true });

const TR = new Map();
async function translateMsg(m) {
  const el = $('wall').querySelector(`.hc-msg[data-id="${m.id}"]`); if (!el) return;
  let box = el.querySelector('.hc-tr'); if (box && !box.classList.contains('err')) { box.remove(); return; }
  if (!box) { box = document.createElement('div'); box.className = 'hc-tr'; el.querySelector('.hc-meta')?.before(box) || el.append(box); }
  box.classList.remove('err');
  if (TR.has(m.id)) { box.innerHTML = '<b>🌐 الترجمة</b>' + esc(TR.get(m.id)); return; }
  box.innerHTML = '<b>🌐 جاري الترجمة…</b>';
  const arabic = /[\u0600-\u06FF]/.test(m.body), to = arabic ? 'الإنگليزية' : 'العربية';
  try {
    const { data, error } = await db.functions.invoke('ai-assistant', { body: { message: `ترجم النص التالي إلى ${to}. اكتب الترجمة فقط بدون أي شرح:\n\n${m.body}` } });
    if (error || data?.error) throw new Error(data?.error || error.message);
    const out = String(data?.answer || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (!out) throw new Error('empty'); TR.set(m.id, out); box.innerHTML = '<b>🌐 الترجمة</b>' + esc(out);
  } catch { box.classList.add('err'); box.innerHTML = '<b>🌐 ما تمت الترجمة</b>جرّب مرة ثانية بعد شوية'; }
}
function msgStrip(el) {
  const id = +el.dataset.id, m = S.msgs.get(id); if (!m || m.deleted_at) return;
  const old = $('wall').querySelector('.hc-strip'); const same = old && old.dataset.for === String(id); old?.remove(); if (same) return;
  const canReply = !(S.open.kind === 'channel' && !['owner', 'admin'].includes(S.open.role));
  const st = document.createElement('div'); st.className = 'hc-strip ' + (m.sender_id === S.me.id ? 'me' : 'th'); st.dataset.for = id;
  st.innerHTML = (canReply ? '<button data-a="reply">↩️ رد</button>' : '') + (m.body && m.kind === 'text' ? '<button data-a="tr">🌐 ترجمة</button>' : '') + (m.body ? '<button data-a="copy">📋 نسخ</button>' : '') + '<button data-a="hide">🙈 حذف عندي</button><button data-a="more">⋯</button>';
  st.onclick = (e) => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; e.stopPropagation(); st.remove();
    if (a === 'reply') { S.reply = m; renderReply(); $('text').focus(); }
    else if (a === 'tr') translateMsg(m);
    else if (a === 'copy') navigator.clipboard?.writeText(m.body).then(() => toast('انسخت'));
    else if (a === 'hide') hideForMe(m);
    else msgMenu(id); };
  el.after(st);
  const w = $('wall'); if (st.getBoundingClientRect().bottom > w.getBoundingClientRect().bottom) st.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// ===== 2026-12-31: مزامنة المجلدات و«حذف عندي» ويا السيرفر (تبقى لو غيّر الموبايل) =====
const PAT = 'ha_chat_prefs_at', PUID = 'ha_chat_prefs_uid';
let prefsT = null;
function prefsDirty() { try { localStorage.setItem(PAT, String(Date.now())); } catch {} clearTimeout(prefsT); prefsT = setTimeout(pushPrefs, 1500); }
async function pushPrefs() {
  try { const at = await rpc('ha_chat_prefs_set', { p_folders: folders(), p_hidden: hiddenMap() }); if (at) localStorage.setItem(PAT, String(at)); } catch {}
}
async function syncPrefs() {
  try {
    if (localStorage.getItem(PUID) !== S.me.id) { [FKEY, HKEY, PAT].forEach((k) => localStorage.removeItem(k)); localStorage.setItem(PUID, S.me.id); }
    const srv = await rpc('ha_chat_prefs_get'); const local = +localStorage.getItem(PAT) || 0;
    if (srv && +srv.at > local) {
      localStorage.setItem(FKEY, JSON.stringify(srv.folders || [])); localStorage.setItem(HKEY, JSON.stringify(srv.hidden || {})); localStorage.setItem(PAT, String(Math.round(srv.at)));
      renderList();
    } else if (local && (!srv || local > +srv.at)) pushPrefs();
  } catch {}
}
})();

