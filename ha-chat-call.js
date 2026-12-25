/* HA Marketing — مكالمات الرسائل: صوت وفيديو، فردية وجماعية (حتى 8)، عبر WebRTC وخادم TURN. */
(() => {
'use strict';
let X = null; // { db, me, myName, rpc, toast, avatar, esc, getConv, loadList }
const C = { call: null, conv: null, media: 'voice', local: null, peers: new Map(), sub: null, state: 'idle', timer: null, started: 0,
  ice: null, iceExp: 0, ringTimeout: null, muted: false, camOff: false, facing: 'user', ring: null, seen: new Set() };
const ICONS = {
  end: '<svg viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><path d="M1 1l22 22M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V4a3 3 0 0 0-5.9-.6M17 16.9A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.1 1.2M12 19v3"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>',
  flip: '<svg viewBox="0 0 24 24"><path d="M1 4v6h6M23 20v-6h-6"/><path d="M20.5 9A9 9 0 0 0 5.6 5.6L1 10m22 4l-4.6 4.4A9 9 0 0 1 3.5 15"/></svg>',
  spk: '<svg viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5zM19.1 4.9a10 10 0 0 1 0 14.1M15.5 8.5a5 5 0 0 1 0 7"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 20l1.1-4.2A8.4 8.4 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5z"/></svg>',
  camoff: '<svg viewBox="0 0 24 24"><path d="M1 1l22 22M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.7 0H14a2 2 0 0 1 2 2v3.3l1 1L23 7v10"/></svg>',
  lock: '<svg viewBox="0 0 24 24" style="width:13px;height:13px;stroke:#fff;fill:none;stroke-width:2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
};
const $ = (id) => document.getElementById(id);
const esc = (s) => X.esc(s);

// ---------- الواجهة ----------
function ui() {
  let el = $('hcCall');
  if (!el) { el = document.createElement('div'); el.id = 'hcCall'; el.className = 'hc-call'; document.body.appendChild(el); }
  return el;
}
function title() {
  const c = C.conv; if (!c) return 'مكالمة';
  return c.kind === 'support' && c.role === 'member' ? 'دعم HA Marketing' : c.title;
}
function bigAvatar() { const c = C.conv || {}; const html = X.avatar(title(), c.avatar); return html.replace('class="hc-av', 'class="big hc-av'); }
function peopleNames() {
  const names = [...C.peers.values()].filter((p) => p.connected).map((p) => p.name);
  return names.length && C.conv && C.conv.kind !== 'direct' ? `<div class="people">${names.map((n) => `<span>🟢 ${esc(n)}</span>`).join('')}</div>` : '';
}
function statusText() {
  if (C.state === 'outgoing') return 'جاري الاتصال…';
  if (C.state === 'connecting') return 'جاري الربط…';
  if (C.state === 'active') return fmt((Date.now() - C.started) / 1000);
  return '';
}
const fmt = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function renderActive() {
  const el = ui(); el.classList.add('on'); el.classList.toggle('video', C.media === 'video');
  const video = C.media === 'video';
  const sending = !!C.local?.getVideoTracks().length;
  el.innerHTML = (video ? `<div class="hc-vgrid" id="hcGrid"></div><video class="hc-self" id="hcSelf" autoplay muted playsinline ${sending && !C.camOff ? '' : 'hidden'}></video>` : '') +
    `<button class="hc-min" id="hcMinBtn" aria-label="المراسلة أثناء المكالمة"><i>${ICONS.chat}</i>المراسلة</button>` +
    `${bigAvatar()}<h2>${esc(title())}</h2><div class="st" id="hcSt">${statusText()}</div><div class="lock">${ICONS.lock} المكالمة مشفّرة بين الأطراف</div><div id="hcPeople">${peopleNames()}</div>
    <div id="hcAudio" hidden></div><button id="hcPlay" class="hc-btn" style="margin-top:14px" hidden>🔊 تشغيل الصوت</button>
    <div class="hc-ctl">
      ${video
        ? (sending ? `<button class="hc-cb" id="hcFlip"><i>${ICONS.flip}</i>قلب</button>` : '') +
          `<button class="hc-cb ${sending && !C.camOff ? 'on' : ''}" id="hcCam"><i>${sending && !C.camOff ? ICONS.cam : ICONS.camoff}</i>${sending && !C.camOff ? 'الكاميرا' : 'شغّل الكاميرا'}</button>` +
          `<button class="hc-cb" id="hcToVoice"><i>${ICONS.spk}</i>صوت فقط</button>`
        : `<button class="hc-cb" id="hcSpk"><i>${ICONS.spk}</i>السماعة</button><button class="hc-cb" id="hcToVideo"><i>${ICONS.cam}</i>فيديو</button>`}
      <button class="hc-cb ${C.muted ? 'on' : ''}" id="hcMute"><i>${ICONS.mic}</i>كتم</button>
      <button class="hc-cb end" id="hcEnd"><i>${ICONS.end}</i>إنهاء</button>
    </div>`;
  $('hcEnd').onclick = () => hangup();
  $('hcMute').onclick = toggleMute;
  if ($('hcCam')) $('hcCam').onclick = toggleCam;
  if ($('hcFlip')) $('hcFlip').onclick = flipCam;
  if ($('hcSpk')) $('hcSpk').onclick = toggleSpeaker;
  if ($('hcToVideo')) $('hcToVideo').onclick = () => setVideo(true);
  if ($('hcToVoice')) $('hcToVoice').onclick = () => setVideo(false);
  $('hcMinBtn').onclick = minimize;
  $('hcPlay').onclick = () => { for (const a of document.querySelectorAll('#hcAudio audio, #hcGrid video')) a.play().catch(() => {}); $('hcPlay').hidden = true; };
  if (video && C.local && $('hcSelf')) { $('hcSelf').srcObject = C.local; $('hcSelf').style.transform = C.facing === 'user' ? 'scaleX(-1)' : 'none'; }
  for (const p of C.peers.values()) attachMedia(p);
  clearInterval(C.timer);
  C.timer = setInterval(() => { const st = $('hcSt'); if (st) st.textContent = statusText(); const m = $('hcMiniT'); if (m) m.textContent = statusText(); }, 1000);
  if (el.classList.contains('min')) showMini();
}
function renderIncoming(info) {
  const el = ui(); el.classList.add('on'); el.classList.remove('video');
  const from = info.from || {}, group = info.kind !== 'direct';
  const name = group ? (info.title || 'مجموعة') : (from.name || 'مكالمة');
  el.innerHTML = `<div class="st" style="margin-top:6px">${info.media === 'video' ? '📹 مكالمة فيديو واردة' : '📞 مكالمة صوتية واردة'} • HA Marketing</div>
    ${X.avatar(name, group ? null : from.avatar).replace('class="hc-av', 'class="big hc-av')}<h2>${esc(name)}</h2><div class="st">${group ? esc(from.name || '') + ' يتصل بالمجموعة' : 'يرن…'}</div>
    <div class="hc-qr"><button data-q="راح أتصل بيك بعدين">راح أتصل بيك بعدين</button><button data-q="مشغول هسه، ابعثلي رسالة">مشغول هسه</button></div>
    <div class="hc-inc"><button class="hc-cb ok" id="hcAccept"><i>${ICONS.end.replace('<svg', '<svg style="transform:none"')}</i>رد</button><button class="hc-cb end" id="hcDecline"><i>${ICONS.end}</i>رفض</button></div>`;
  $('hcAccept').onclick = () => accept(info);
  $('hcDecline').onclick = () => decline(info);
  el.querySelectorAll('[data-q]').forEach((b) => { b.onclick = async () => { await decline(info); X.rpc('ha_chat_send', { conv: info.conversation_id, p_kind: 'text', p_body: b.dataset.q, p_meta: {}, p_reply_to: null }).catch(() => {}); }; });
  startRing(false);
}
function closeUi() { const el = $('hcCall'); if (el) { el.classList.remove('on', 'video', 'min'); el.innerHTML = ''; } $('hcMini')?.remove(); clearInterval(C.timer); stopRing(); }

// ---------- المراسلة أثناء المكالمة (تصغير) ----------
function minimize() {
  const el = $('hcCall'); if (!el || !C.call) return;
  el.classList.add('min'); showMini();
  const id = C.conv?.id; if (id && !location.hash.includes('c=' + id)) location.hash = '#c=' + id;
}
function showMini() {
  let m = $('hcMini');
  if (!m) { m = document.createElement('div'); m.id = 'hcMini'; m.className = 'hc-mini'; document.body.appendChild(m); m.onclick = restore; }
  const remote = [...C.peers.values()].find((p) => p.stream?.getVideoTracks().length && p.cam !== false);
  m.innerHTML = (C.media === 'video' && remote ? '<video autoplay playsinline muted></video>' : '') +
    `<span class="pill"><b>🟢 ${esc(title())}</b><small id="hcMiniT">${statusText()}</small><em>رجوع للمكالمة</em></span>`;
  const v = m.querySelector('video'); if (v) { v.srcObject = remote.stream; v.play().catch(() => {}); }
}
function restore() { $('hcCall')?.classList.remove('min'); $('hcMini')?.remove(); }

// نغمة الرنين (WebAudio) واهتزاز
function startRing(outgoing) {
  stopRing();
  // تطبيق 1.5.8+ يرن بنفسه بنغمة التلفون (الصوت داخل الموقع ممنوع بدون لمسة)
  if (!outgoing && window.HAAndroid && window.HAAndroid.callRingApiVersion >= 1) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const beep = () => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = outgoing ? 440 : 620; g.gain.value = outgoing ? 0.05 : 0.12; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (outgoing ? 1.2 : 0.45)); };
    beep(); const iv = setInterval(beep, outgoing ? 3000 : 1200);
    C.ring = { ctx, iv };
  } catch {}
  if (!outgoing && navigator.vibrate) { navigator.vibrate([600, 400, 600, 400, 600]); C.vib = setInterval(() => navigator.vibrate([600, 400, 600]), 3000); }
}
function busyTone() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 480; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + i * 0.6); o.stop(ctx.currentTime + i * 0.6 + 0.3); }
    setTimeout(() => ctx.close().catch(() => {}), 2200);
  } catch {}
  if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
}
function stopRing() { try { if (window.HAAndroid && window.HAAndroid.stopCallRing) window.HAAndroid.stopCallRing(); } catch {} if (C.ring) { clearInterval(C.ring.iv); C.ring.ctx.close().catch(() => {}); C.ring = null; } clearInterval(C.vib); if (navigator.vibrate) navigator.vibrate(0); }

// ---------- الوسائط ----------
async function iceServers() {
  if (C.ice && C.iceExp > Date.now() + 3600e3) return C.ice;
  try {
    const { data, error } = await X.db.functions.invoke('turn-credentials', { body: {} });
    if (!error && Array.isArray(data?.iceServers)) { C.ice = data.iceServers; C.iceExp = (data.expires_at || 0) * 1000; return C.ice; }
  } catch {}
  return [{ urls: 'stun:stun.l.google.com:19302' }];
}
async function getMedia(media) {
  const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: media === 'video' ? { facingMode: C.facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } : false });
  } catch (e) {
    if (media === 'video') { X.toast('الكاميرا ما اشتغلت، المكالمة صوتية'); C.media = 'voice'; return navigator.mediaDevices.getUserMedia({ audio, video: false }); }
    throw new Error(e?.name === 'NotAllowedError' ? 'اسمح بالمايك حتى تتصل' : 'ما اشتغل المايك');
  }
}
function attachMedia(p) {
  if (!p.stream) return;
  if (C.media === 'video') {
    const grid = $('hcGrid'); if (!grid) return;
    let tile = grid.querySelector(`[data-peer="${p.id}"]`);
    if (!tile) { tile = document.createElement('div'); tile.className = 'tile'; tile.dataset.peer = p.id; tile.innerHTML = `<video autoplay playsinline></video><span>${esc(p.name)}</span>`; grid.appendChild(tile); }
    tile.classList.toggle('off', p.cam === false || !p.stream.getVideoTracks().length); tile.dataset.init = (p.name || '؟').trim()[0] || '؟';
    const v = tile.querySelector('video'); if (v.srcObject !== p.stream) { v.srcObject = p.stream; v.play().catch(() => { const b = $('hcPlay'); if (b) b.hidden = false; }); }
    const n = grid.children.length; grid.style.gridTemplateColumns = n <= 1 ? '1fr' : n <= 4 ? '1fr 1fr' : '1fr 1fr 1fr';
  } else {
    const box = $('hcAudio'); if (!box) return;
    let a = box.querySelector(`[data-peer="${p.id}"]`);
    if (!a) { a = document.createElement('audio'); a.autoplay = true; a.dataset.peer = p.id; a.setAttribute('playsinline', ''); box.appendChild(a); }
    if (a.srcObject !== p.stream) { a.srcObject = p.stream; a.play().catch(() => { const b = $('hcPlay'); if (b) b.hidden = false; }); }
  }
}
function detachMedia(id) { document.querySelectorAll(`[data-peer="${id}"]`).forEach((e) => e.remove()); }

// ---------- الاتصال بين الأطراف ----------
async function peer(id, name) {
  if (C.peers.has(id)) return C.peers.get(id);
  const pc = new RTCPeerConnection({ iceServers: await iceServers() });
  const p = { id, name: name || 'عضو', pc, stream: null, queue: [], out: [], flush: null, connected: false, cam: null };
  C.peers.set(id, p);
  for (const t of C.local.getTracks()) pc.addTrack(t, C.local);
  pc.ontrack = (e) => {
    if (!p.stream) p.stream = new MediaStream();
    for (const t of p.stream.getTracks()) if (t.kind === e.track.kind && t !== e.track) p.stream.removeTrack(t);
    if (!p.stream.getTracks().includes(e.track)) p.stream.addTrack(e.track);
    if (e.track.kind === 'video' && p.cam !== false) { p.cam = true; if (C.media !== 'video') { C.media = 'video'; renderActive(); return; } }
    attachMedia(p);
  };
  pc.onicecandidate = (e) => {
    if (!e.candidate) return;
    p.out.push(e.candidate.toJSON());
    if (!p.flush) p.flush = setTimeout(() => { p.flush = null; const c = p.out.splice(0); if (c.length) signal(id, 'ice', { c }); }, 350);
  };
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    if (s === 'connected') { p.connected = true; if (C.state !== 'active') { C.state = 'active'; C.started = C.started || Date.now(); stopRing(); } refreshPeople(); sendCam(); }
    if (s === 'failed') { X.toast('انقطع الاتصال مع ' + p.name); try { pc.restartIce(); } catch {} }
    if (s === 'closed') { p.connected = false; refreshPeople(); }
  };
  return p;
}
function refreshPeople() { const el = $('hcPeople'); if (el) el.innerHTML = peopleNames(); const st = $('hcSt'); if (st) st.textContent = statusText(); }
async function signal(to, kind, payload) {
  try { await X.rpc('ha_chat_call_signal', { p_call: C.call, p_to: to, p_kind: kind, p_payload: payload }); } catch (e) { console.warn('signal', e); }
}
async function offerTo(id, name) {
  const p = await peer(id, name);
  const o = await p.pc.createOffer(); await p.pc.setLocalDescription(o);
  await signal(id, 'offer', { sdp: p.pc.localDescription.toJSON() });
}
async function onSignal(s) {
  if (!C.call || s.call_id !== C.call || s.to_user !== X.me.id || C.seen.has(s.id)) return;
  C.seen.add(s.id);
  const name = memberName(s.from_user);
  if (s.kind === 'bye') { closePeer(s.from_user); return; }
  const p = await peer(s.from_user, name);
  try {
    if (s.kind === 'offer') {
      if (p.pc.signalingState === 'have-local-offer') {
        // الطرفين بدوا بنفس اللحظة: صاحب الرقم الأصغر يتنازل
        if (X.me.id > s.from_user) return;
        await p.pc.setLocalDescription({ type: 'rollback' });
      }
      await p.pc.setRemoteDescription(s.payload.sdp);
      const a = await p.pc.createAnswer(); await p.pc.setLocalDescription(a);
      await signal(s.from_user, 'answer', { sdp: p.pc.localDescription.toJSON() });
      for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
    } else if (s.kind === 'answer') {
      if (p.pc.signalingState === 'have-local-offer') await p.pc.setRemoteDescription(s.payload.sdp);
      for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
    } else if (s.kind === 'ice') {
      for (const c of s.payload.c || []) { if (p.pc.remoteDescription) await p.pc.addIceCandidate(c).catch(() => {}); else p.queue.push(c); }
    }
  } catch (e) { console.warn('rtc', e); }
}
function closePeer(id) { const p = C.peers.get(id); if (!p) return; try { p.pc.close(); } catch {} C.peers.delete(id); detachMedia(id); refreshPeople(); }
let members = [];
const memberName = (id) => members.find((m) => m.id === id)?.name || C.peers.get(id)?.name || 'عضو';

function listen() {
  C.sub = X.db.channel('ha-call-' + C.call)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ha_chat_call_signals', filter: 'to_user=eq.' + X.me.id }, ({ new: s }) => onSignal(s))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ha_chat_calls', filter: 'id=eq.' + C.call }, ({ new: c }) => {
      if (['ended', 'missed', 'declined', 'cancelled'].includes(c.status)) finish(c.status === 'declined' ? 'تم رفض المكالمة ❌' : c.status === 'missed' ? 'ما رد 📵' : 'انتهت المكالمة');
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ha_chat_call_participants', filter: 'call_id=eq.' + C.call }, ({ new: r }) => {
      if (!r || r.user_id === X.me.id) return;
      if (r.state === 'left' || r.state === 'declined') { closePeer(r.user_id); if (C.conv?.kind === 'direct' && r.state === 'declined') finish('تم رفض المكالمة ❌'); }
    })
    .subscribe();
  C.bc = X.db.channel('ha-callcam-' + C.call, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'cam' }, ({ payload: m }) => onCam(m))
    .subscribe((st) => { if (st === 'SUBSCRIBED') sendCam(); });
  // احتياط: نقرا الإشارات كل شوية إذا الوقت الحقيقي تأخّر
  C.poll = setInterval(async () => {
    if (!C.call) return;
    // احتياط: إذا الطرف الثاني رفض والوقت الحقيقي تأخّر
    if (C.state === 'outgoing') {
      const id = C.call;
      const { data: cs } = await X.db.from('ha_chat_calls').select('status').eq('id', id).maybeSingle();
      if (C.call !== id) return;
      if (cs && ['ended', 'missed', 'declined', 'cancelled'].includes(cs.status)) return finish(cs.status === 'declined' ? 'تم رفض المكالمة ❌' : cs.status === 'missed' ? 'ما رد 📵' : 'انتهت المكالمة');
      if (C.conv?.kind === 'direct') { const { data: ps } = await X.db.from('ha_chat_call_participants').select('user_id,state').eq('call_id', id).eq('state', 'declined'); if (C.call === id && (ps || []).some((r) => r.user_id !== X.me.id)) return finish('تم رفض المكالمة ❌'); }
    }
    const { data } = await X.db.from('ha_chat_call_signals').select('*').eq('call_id', C.call).eq('to_user', X.me.id).order('id').limit(100);
    for (const s of data || []) await onSignal(s);
  }, 2500);
}

// ---------- بدء / رد / إنهاء ----------
async function start(convId, media) {
  if (C.call) return X.toast('عندك مكالمة شغّالة');
  if (!window.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia) return X.toast('المكالمات غير مدعومة بهذا المتصفح');
  C.conv = X.getConv(convId); C.media = media === 'video' ? 'video' : 'voice'; C.state = 'outgoing';
  try {
    C.local = await getMedia(C.media);
    C.call = await X.rpc('ha_chat_call_start', { conv: convId, p_media: C.media });
  } catch (e) { cleanup(); return X.toast(e.message || 'ما صارت المكالمة'); }
  members = await X.rpc('ha_chat_members_info', { conv: convId }).catch(() => []);
  renderActive(); startRing(true); listen();
  // إذا أحد بالمكالمة من قبل (مكالمة جماعية شغّالة) نتصل بيهم
  await connectToJoined();
  C.ringTimeout = setTimeout(() => { if (C.state === 'outgoing' && ![...C.peers.values()].some((p) => p.connected)) hangup('ما رد 📵'); }, 45000);
}
async function connectToJoined() {
  const { data } = await X.db.from('ha_chat_call_participants').select('user_id,state').eq('call_id', C.call).eq('state', 'joined');
  for (const r of data || []) if (r.user_id !== X.me.id) { C.state = C.state === 'outgoing' ? 'connecting' : C.state; await offerTo(r.user_id, memberName(r.user_id)); }
}
async function accept(info) {
  stopRing();
  C.call = info.id; C.conv = X.getConv(info.conversation_id) || { id: info.conversation_id, kind: info.kind, title: info.title || info.from?.name, avatar: info.from?.avatar };
  C.media = info.media === 'video' ? 'video' : 'voice'; C.state = 'connecting';
  try { C.local = await getMedia(C.media); await X.rpc('ha_chat_call_update', { p_call: C.call, p_state: 'joined' }); }
  catch (e) { cleanup(); closeUi(); return X.toast(e.message || 'ما انربطت المكالمة'); }
  members = await X.rpc('ha_chat_members_info', { conv: info.conversation_id }).catch(() => []);
  renderActive(); listen();
  await connectToJoined();
}
async function decline(info) { stopRing(); closeUi(); await X.rpc('ha_chat_call_update', { p_call: info.id, p_state: 'declined' }).catch(() => {}); }
async function hangup(msg) {
  const id = C.call;
  for (const p of C.peers.values()) signal(p.id, 'bye', {});
  if (id) await X.rpc('ha_chat_call_update', { p_call: id, p_state: 'left' }).catch(() => {});
  finish(msg || 'انتهت المكالمة');
}
function finish(msg) {
  if (!C.call && !C.local) return;
  const d = C.started ? ' • ' + fmt((Date.now() - C.started) / 1000) : '';
  const el = $('hcCall'), hold = msg && /رفض|ما رد/.test(msg) && el && el.classList.contains('on') && !el.classList.contains('min');
  cleanup();
  if (hold) {
    // نخلي الشاشة ثانيتين مكتوب بيها «تم رفض المكالمة» مع نغمة مشغول، بعدين تتسكّر
    clearInterval(C.timer);
    const st = $('hcSt'); if (st) { st.textContent = msg; st.classList.add('hc-rej'); }
    el.querySelector('.hc-ctl')?.classList.add('hc-off');
    busyTone();
    setTimeout(closeUi, 2600);
  } else { closeUi(); if (msg) X.toast(msg + d); }
  X.loadList?.();
}
function cleanup() {
  clearTimeout(C.ringTimeout); clearInterval(C.poll); stopRing();
  for (const p of C.peers.values()) try { p.pc.close(); } catch {}
  C.peers.clear();
  if (C.local) C.local.getTracks().forEach((t) => t.stop());
  if (C.sub) X.db.removeChannel(C.sub);
  if (C.bc) X.db.removeChannel(C.bc);
  $('hcMini')?.remove();
  Object.assign(C, { call: null, local: null, sub: null, bc: null, state: 'idle', started: 0, muted: false, camOff: false, seen: new Set() });
}
function toggleMute() { C.muted = !C.muted; C.local?.getAudioTracks().forEach((t) => { t.enabled = !C.muted; }); $('hcMute').classList.toggle('on', C.muted); }
function toggleCam() {
  if (!C.local?.getVideoTracks().length) return setVideo(true);
  C.camOff = !C.camOff; C.local.getVideoTracks().forEach((t) => { t.enabled = !C.camOff; });
  sendCam(); renderActive();
}

// ---------- التحويل بين صوت وفيديو أثناء المكالمة ----------
function videoTransceiver(p) { return p.pc.getTransceivers().find((t) => t.receiver?.track?.kind === 'video' && !t.stopped); }
async function renegotiate(p) {
  try { const o = await p.pc.createOffer(); await p.pc.setLocalDescription(o); await signal(p.id, 'offer', { sdp: p.pc.localDescription.toJSON() }); } catch (e) { console.warn('renegotiate', e); }
}
async function setVideo(on) {
  if (!C.call) return;
  if (on) {
    let track;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: C.facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } });
      track = s.getVideoTracks()[0];
    } catch { return X.toast('ما اشتغلت الكاميرا'); }
    C.local.getVideoTracks().forEach((t) => { C.local.removeTrack(t); t.stop(); });
    C.local.addTrack(track); C.camOff = false; C.media = 'video';
    for (const p of C.peers.values()) {
      const tr = videoTransceiver(p);
      if (tr) { await tr.sender.replaceTrack(track).catch(() => {}); try { tr.sender.setStreams?.(C.local); } catch {} if (tr.direction !== 'sendrecv') { tr.direction = 'sendrecv'; await renegotiate(p); } }
      else { p.pc.addTrack(track, C.local); await renegotiate(p); }
    }
  } else {
    for (const p of C.peers.values()) { const tr = videoTransceiver(p); if (tr) await tr.sender.replaceTrack(null).catch(() => {}); }
    C.local.getVideoTracks().forEach((t) => { C.local.removeTrack(t); t.stop(); });
    C.camOff = false;
    if (![...C.peers.values()].some((p) => p.cam && p.stream?.getVideoTracks().length)) C.media = 'voice';
  }
  sendCam(); renderActive();
}
function sendCam() {
  if (!C.bc) return;
  const on = !!C.local?.getVideoTracks().length && !C.camOff;
  C.bc.send({ type: 'broadcast', event: 'cam', payload: { from: X.me.id, on, mode: C.media } }).catch(() => {});
}
function onCam(m) {
  if (!m || !C.call || m.from === X.me.id) return;
  const p = C.peers.get(m.from); if (!p) return;
  p.cam = !!m.on;
  if (p.cam && C.media !== 'video' && p.stream?.getVideoTracks().length) { C.media = 'video'; return renderActive(); }
  p.mode = m.mode;
  // الطرف الثاني رجع صوت فقط (مو بس طفّى الكاميرا) وإحنا ما نبث فيديو: نرجع لشاشة الصوت
  if (!p.cam && m.mode === 'voice' && C.media === 'video' && !C.local?.getVideoTracks().length && ![...C.peers.values()].some((x) => x.cam || x.mode === 'video')) { C.media = 'voice'; return renderActive(); }
  attachMedia(p); if ($('hcCall')?.classList.contains('min')) showMini();
}
async function flipCam() {
  C.facing = C.facing === 'user' ? 'environment' : 'user';
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: C.facing } });
    const track = s.getVideoTracks()[0];
    for (const p of C.peers.values()) { const sender = p.pc.getSenders().find((x) => x.track?.kind === 'video'); if (sender) await sender.replaceTrack(track); }
    C.local.getVideoTracks().forEach((t) => { C.local.removeTrack(t); t.stop(); }); C.local.addTrack(track);
    if ($('hcSelf')) { $('hcSelf').srcObject = C.local; $('hcSelf').style.transform = C.facing === 'user' ? 'scaleX(-1)' : 'none'; }
  } catch { X.toast('ما انقلبت الكاميرا'); }
}
function toggleSpeaker() {
  const b = $('hcSpk'); const on = !b.classList.contains('on'); b.classList.toggle('on', on);
  if (window.HAAndroid?.setSpeakerphone) { window.HAAndroid.setSpeakerphone(on); return; }
  for (const a of document.querySelectorAll('#hcAudio audio')) a.volume = on ? 1 : 0.6;
}

// مكالمة واردة من رابط (?call=) أو من الوقت الحقيقي
async function openIncoming(callId, autoAnswer) {
  if (C.call) return;
  const list = await X.rpc('ha_chat_ringing').catch(() => []);
  const info = list.find((c) => c.id === callId);
  if (!info) {
    // يمكن المكالمة صارت شغّالة: ننضم إذا بعدها
    const { data } = await X.db.from('ha_chat_calls').select('id,conversation_id,media,status').eq('id', callId).maybeSingle();
    if (data && data.status === 'active' && autoAnswer) return accept({ id: data.id, conversation_id: data.conversation_id, media: data.media, kind: X.getConv(data.conversation_id)?.kind || 'group' });
    return X.toast('المكالمة انتهت');
  }
  if (autoAnswer) return accept(info);
  renderIncoming(info);
}
function watchRinging() {
  X.db.channel('ha-ring-' + X.me.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ha_chat_call_participants', filter: 'user_id=eq.' + X.me.id }, async ({ new: r }) => {
      if (!r || C.call) return;
      if (r.state === 'ringing') openIncoming(r.call_id, false);
      else if ($('hcCall')?.classList.contains('on') && !C.call) closeUi();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ha_chat_calls' }, ({ new: c }) => {
      if (!C.call && ['ended', 'missed', 'cancelled'].includes(c.status) && $('hcCall')?.classList.contains('on')) { closeUi(); X.toast('فاتتك مكالمة'); }
    })
    .subscribe();
}
window.addEventListener('pagehide', () => { if (C.call) { for (const p of C.peers.values()) signal(p.id, 'bye', {}); X.rpc('ha_chat_call_update', { p_call: C.call, p_state: 'left' }).catch(() => {}); } });

window.HAChatCall = {
  init(x) { X = x; watchRinging(); X.rpc('ha_chat_ringing').then((l) => { if (l[0] && !new URLSearchParams(location.search).get('call')) openIncoming(l[0].id, false); }).catch(() => {}); },
  start: (convId, media) => start(convId, media),
  openIncoming,
};
document.addEventListener('click', (e) => {
  const v = e.target.closest('#btnVoice, #btnVideo');
  if (v && window.HAChatCall && location.hash.includes('c=')) start(new URLSearchParams(location.hash.slice(1)).get('c'), v.id === 'btnVideo' ? 'video' : 'voice');
});
})();
