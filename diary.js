/* «📔 دفتري» (2027-01-02): أموري الشخصية + مجموعات العائلة والأصدقاء.
   كل البيانات بجدول ha_diary (RLS: صاحبها أو المشاركين)، والمجموعات ha_circles / ha_circle_members. */
(function () {
  'use strict';
  var H = window.HABiz, db = H.db, rpc = H.rpc, esc = H.esc, toast = H.toast, sheet = H.sheet;
  var $ = function (id) { return document.getElementById(id); }, app = $('app'), ME = null;
  var f = function (n) { return Number(n || 0).toLocaleString('en-US'); };
  var TZ = 'Asia/Baghdad';
  var dStr = function (d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: TZ }); };
  var tStr = function (d) { return new Date(d).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }); };
  var MN = ['ك2', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'ت1', 'ت2', 'ك1'];
  var DN = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var nice = function (d) { var x = new Date(d); return x.toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric' }) + ' ' + MN[+x.toLocaleDateString('en-GB', { timeZone: TZ, month: 'numeric' }) - 1]; };
  var todayKey = function () { return dStr(Date.now()); };
  var daysTo = function (d) { return Math.round((new Date(dStr(d)) - new Date(todayKey())) / 864e5); };
  var errm = function (e) { return H.err ? H.err(e) : (e && e.message) || 'خطأ'; };

  // ================= بدون نت (2027-01-02) =================
  // نسخة محلية من بيانات دفتري + طابور حركات. من يرجع النت تنرسل بالترتيب (كل إضافة إلها رقم _cid فما تنرسل مرتين)،
  // والتعديل على نفس السطر: الأحدث يبقى، والثاني يطلعله تنبيه.
  var OFF = { rows: {}, queue: [], rpc: {}, notes: [] }, OKEY = '', offline = !navigator.onLine, flushing = false, tmpN = 0;
  function oload() { try { var x = JSON.parse(localStorage.getItem(OKEY) || 'null'); if (x) { OFF.rows = x.rows || {}; OFF.queue = x.queue || []; OFF.rpc = x.rpc || {}; } } catch (_) {} }
  function osave() { if (!OKEY) return; try { localStorage.setItem(OKEY, JSON.stringify({ rows: OFF.rows, queue: OFF.queue, rpc: OFF.rpc })); } catch (_) { var ks = Object.keys(OFF.rows); if (ks.length > 800) { ks.sort(function (a, b) { return String(OFF.rows[a].updated_at).localeCompare(String(OFF.rows[b].updated_at)); }).slice(0, ks.length - 800).forEach(function (k) { if (!OFF.rows[k]._p) delete OFF.rows[k]; }); try { localStorage.setItem(OKEY, JSON.stringify({ rows: OFF.rows, queue: OFF.queue, rpc: OFF.rpc })); } catch (__) {} } } }
  function isNet(e) { var m = String((e && (e.message || e.details)) || e || ''); return !navigator.onLine || (!(e && e.code) && /fetch|network|load failed|timeout|abort/i.test(m)); }
  function uuid() { return (crypto.randomUUID && crypto.randomUUID()) || ('c' + Date.now().toString(36) + Math.random().toString(36).slice(2)); }
  function keep(rows) { (rows || []).forEach(function (r) { if (r && r.id != null && !(OFF.rows[r.id] && OFF.rows[r.id]._p)) OFF.rows[r.id] = r; }); osave(); return rows; }
  function netBar() {
    var b = $('dNet'); if (!b) { b = document.createElement('div'); b.id = 'dNet'; app.parentNode.insertBefore(b, app); }
    var n = OFF.queue.length;
    if (offline) { b.className = 'dnet off'; b.innerHTML = '<span>🔴 بدون نت — كلشي ينحفظ بموبايلك</span>' + (n ? '<b>⏳ ' + n + '</b>' : ''); return; }
    if (n) { b.className = 'dnet w'; b.innerHTML = '<span>⏳ جاري الإرسال…</span><b>' + n + '</b>'; return; }
    if (OFF.notes.length) { b.className = 'dnet on'; b.innerHTML = '<span>' + OFF.notes.map(esc).join('<br>') + '</span><button class="pill" id="dNetX">✖</button>'; $('dNetX').onclick = function () { OFF.notes = []; netBar(); }; return; }
    b.className = ''; b.innerHTML = '';
  }
  function flashSent(n) { if (!n) return; var b = $('dNet'); if (!b || OFF.notes.length) return; b.className = 'dnet on'; b.innerHTML = '<span>🟢 رجع النت — انرسلت ' + n + ' ✅</span>'; setTimeout(netBar, 3500); }
  // استعلام محلي بسيط يقلد supabase: eq, gte, lte, contains, order, limit
  function local(kind) {
    var F = [], O = [], L = 0, B = {
      eq: function (c, v) { F.push(function (r) { return r[c] === v; }); return B; },
      gte: function (c, v) { F.push(function (r) { return r[c] != null && String(r[c]) >= String(v); }); return B; },
      lte: function (c, v) { F.push(function (r) { return r[c] != null && String(r[c]) <= String(v); }); return B; },
      contains: function (c, v) { F.push(function (r) { var x = r[c]; if (Array.isArray(v)) return Array.isArray(x) && v.every(function (i) { return x.indexOf(i) >= 0; }); return x && Object.keys(v).every(function (k) { return x[k] === v[k]; }); }); return B; },
      order: function (c, o) { O.push([c, !(o && o.ascending === false)]); return B; },
      limit: function (n) { L = n; return B; }
    };
    B.run = function () {
      var a = Object.keys(OFF.rows).map(function (k) { return OFF.rows[k]; }).filter(function (r) { return r.kind === kind && F.every(function (fn) { return fn(r); }); });
      a.sort(function (x, y) { for (var i = 0; i < O.length; i++) { var c = O[i][0], u = x[c], v = y[c]; if (u === v) continue; if (u == null) return 1; if (v == null) return -1; var d = String(u) < String(v) ? -1 : 1; if (typeof u === 'boolean') d = (u ? 1 : 0) - (v ? 1 : 0); return O[i][1] ? d : -d; } return 0; });
      return JSON.parse(JSON.stringify(L ? a.slice(0, L) : a));
    };
    return B;
  }
  function goOffline() { if (!offline) { offline = true; netBar(); } }
  function q(kind, extra) {
    var runLocal = function () { var b = local(kind); if (extra) extra(b); return b.run(); };
    if (offline) return Promise.resolve(runLocal());
    var r = db.from('ha_diary').select('*').eq('kind', kind);
    if (extra) r = extra(r);
    return r.then(function (x) {
      if (x.error) { if (isNet(x.error)) { goOffline(); return runLocal(); } throw x.error; }
      keep(x.data || []);
      var pend = runLocal().filter(function (row) { return row._p; });
      return pend.length ? pend.concat(x.data || []) : (x.data || []);
    }, function (e) { if (isNet(e)) { goOffline(); return runLocal(); } throw e; });
  }
  function qpush(op) { op.t = new Date().toISOString(); OFF.queue.push(op); osave(); netBar(); }
  function insLocal(row) {
    var now = new Date().toISOString(), tid = 't' + Date.now() + '_' + (tmpN++);
    var r = Object.assign({ id: tid, owner: ME.id, circles: [], people: [], can_edit: false, remind_all: false, remind_min: null, repeat: 'none', done: false, at: null, title: '', created_at: now, updated_at: now }, row, { _p: true });
    r.data = Object.assign({}, row.data || {}, { _cid: uuid() });
    OFF.rows[tid] = r; qpush({ op: 'ins', tid: tid }); return JSON.parse(JSON.stringify(r));
  }
  function ins(row) {
    if (offline) return Promise.resolve(insLocal(row));
    var body = Object.assign({}, row, { data: Object.assign({}, row.data || {}, { _cid: uuid() }) });
    return db.from('ha_diary').insert(body).select().single().then(function (x) {
      if (x.error) { if (isNet(x.error)) { goOffline(); return insLocal(row); } throw x.error; }
      keep([x.data]); return x.data;
    }, function (e) { if (isNet(e)) { goOffline(); return insLocal(row); } throw e; });
  }
  function updLocal(id, patch) {
    var r = OFF.rows[id]; if (r) { Object.assign(r, patch, { updated_at: new Date().toISOString() }); if (patch.data) r.data = Object.assign({}, patch.data, { _cid: (r.data && r.data._cid) || patch.data._cid }); }
    if (String(id)[0] === 't') { osave(); netBar(); return; }
    var prev = OFF.queue.filter(function (o) { return o.op === 'upd' && o.id === id; })[0];
    if (prev) { Object.assign(prev.patch, patch); osave(); return; }
    qpush({ op: 'upd', id: id, patch: patch, base: r ? r._base || r.updated_at : null, title: r ? r.title : '' });
    if (r) { r._p = true; osave(); }
  }
  function upd(id, patch) {
    if (offline || String(id)[0] === 't') { updLocal(id, patch); return Promise.resolve(); }
    return db.from('ha_diary').update(patch).eq('id', id).select().then(function (x) {
      if (x.error) { if (isNet(x.error)) { goOffline(); return updLocal(id, patch); } throw x.error; }
      keep(x.data || []);
    }, function (e) { if (isNet(e)) { goOffline(); return updLocal(id, patch); } throw e; });
  }
  function delLocal(id) {
    var r = OFF.rows[id]; delete OFF.rows[id];
    if (String(id)[0] === 't') { OFF.queue = OFF.queue.filter(function (o) { return o.tid !== id; }); osave(); netBar(); return; }
    OFF.queue = OFF.queue.filter(function (o) { return !(o.op === 'upd' && o.id === id); });
    qpush({ op: 'del', id: id, title: r ? r.title : '' });
  }
  function del(id) {
    if (offline || String(id)[0] === 't') { delLocal(id); return Promise.resolve(); }
    return db.from('ha_diary').delete().eq('id', id).then(function (x) {
      if (x.error) { if (isNet(x.error)) { goOffline(); return delLocal(id); } throw x.error; }
      delete OFF.rows[id]; osave();
    }, function (e) { if (isNet(e)) { goOffline(); return delLocal(id); } throw e; });
  }
  // RPC: القراءة تنحفظ آخر نتيجة، والكتابة المسموحة بدون نت (قائمة البيت، المهام، التصويت، نشر بالمجموعة) تنضاف للطابور
  var RPC_READ = /^(ha_circles_mine|ha_circle_get|ha_circle_birthdays|ha_my_birthday_get|ha_circle_album|ha_app_state)$/;
  var RPC_QUEUE = /^(ha_circle_post|ha_circle_toggle|ha_circle_vote)$/;
  var rpc0 = rpc;
  function rpcLocal(n, a) {
    var k = n + JSON.stringify(a || {});
    if (RPC_READ.test(n)) { if (OFF.rpc[k] !== undefined) return JSON.parse(JSON.stringify(OFF.rpc[k])); throw new Error('تحتاج نت لأول مرة'); }
    if (RPC_QUEUE.test(n)) {
      if (n === 'ha_circle_post') { var r = insLocal({ kind: a.p_kind, title: a.p_title, at: a.p_at || null, data: a.p_data || {}, circles: [a.p_id], can_edit: a.p_kind === 'shop' || a.p_kind === 'appt' }); OFF.queue = OFF.queue.filter(function (o) { return o.tid !== r.id; }); qpush({ op: 'rpc', n: n, a: a, tid: r.id }); return { id: r.id, offline: true }; }
      if (n === 'ha_circle_toggle' && OFF.rows[a.p_item]) { OFF.rows[a.p_item].done = !OFF.rows[a.p_item].done; }
      qpush({ op: 'rpc', n: n, a: a }); return { ok: true, offline: true };
    }
    throw new Error('هذا يحتاج نت 📶');
  }
  rpc = function (n, a) {
    if (offline) { try { return Promise.resolve(rpcLocal(n, a)); } catch (e) { return Promise.reject(e); } }
    return rpc0(n, a).then(function (d) { if (RPC_READ.test(n)) { OFF.rpc[n + JSON.stringify(a || {})] = d; osave(); } return d; }, function (e) {
      if (isNet(e)) { goOffline(); try { return rpcLocal(n, a); } catch (x) { throw x; } } throw e;
    });
  };
  async function flush() {
    if (flushing || !OFF.queue.length || !navigator.onLine) return; flushing = true;
    var sent = 0, map = {};
    try {
      while (OFF.queue.length) {
        var o = OFF.queue[0], res;
        try {
          if (o.op === 'ins') {
            var row = OFF.rows[o.tid]; if (!row) { OFF.queue.shift(); continue; }
            var cid = row.data && row.data._cid, ex = await db.from('ha_diary').select('*').contains('data', { _cid: cid }).limit(1);
            if (ex.error) throw ex.error;
            if (ex.data && ex.data.length) res = ex.data[0];
            else {
              var body = {}; ['kind', 'title', 'at', 'data', 'circles', 'people', 'can_edit', 'remind_all', 'remind_min', 'repeat', 'done'].forEach(function (k) { body[k] = row[k]; });
              var x = await db.from('ha_diary').insert(body).select().single(); if (x.error) throw x.error; res = x.data;
            }
            delete OFF.rows[o.tid]; OFF.rows[res.id] = res; map[o.tid] = res.id;
            OFF.queue.forEach(function (z) { if (z.id === o.tid) z.id = res.id; });
          } else if (o.op === 'upd') {
            var cur = await db.from('ha_diary').select('*').eq('id', o.id).maybeSingle(); if (cur.error) throw cur.error;
            if (!cur.data) { OFF.notes.push('ℹ️ «' + (o.title || 'سطر') + '» انحذف من غيرك، فتعديلك ما انطبق.'); delete OFF.rows[o.id]; }
            else if (o.base && cur.data.updated_at > o.base && cur.data.updated_at > o.t) { OFF.notes.push('ℹ️ «' + (cur.data.title || o.title || 'سطر') + '» عدّله غيرك بعدك، فبقى تعديله.'); OFF.rows[o.id] = cur.data; }
            else { var u = await db.from('ha_diary').update(o.patch).eq('id', o.id).select(); if (u.error) throw u.error; if (u.data && u.data[0]) OFF.rows[o.id] = u.data[0]; }
          } else if (o.op === 'del') {
            var d = await db.from('ha_diary').delete().eq('id', o.id); if (d.error) throw d.error;
          } else if (o.op === 'rpc') {
            var a = JSON.parse(JSON.stringify(o.a)); if (a.p_item && map[a.p_item]) a.p_item = map[a.p_item];
            if (String(a.p_item || '')[0] === 't') { OFF.queue.shift(); continue; }
            if (o.n === 'ha_circle_post' && o.tid) { var ck = OFF.rows[o.tid] && OFF.rows[o.tid].data._cid; a.p_data = Object.assign({}, a.p_data || {}, { _cid: ck }); var ex2 = await db.from('ha_diary').select('id').contains('data', { _cid: ck }).limit(1); if (!ex2.error && ex2.data && ex2.data.length) { delete OFF.rows[o.tid]; OFF.queue.shift(); sent++; continue; } }
            await rpc0(o.n, a); if (o.tid) delete OFF.rows[o.tid];
          }
          OFF.queue.shift(); sent++; osave();
        } catch (e) {
          if (isNet(e)) { goOffline(); break; }
          OFF.notes.push('⚠️ «' + (o.title || (OFF.rows[o.tid] || {}).title || 'حركة') + '» ما انرسلت: ' + errm(e));
          if (o.tid) delete OFF.rows[o.tid]; OFF.queue.shift(); osave();
        }
      }
    } finally { flushing = false; osave(); netBar(); }
    if (sent) { flashSent(sent); await fullSync(); route(); }
  }
  async function fullSync() {
    if (offline) return;
    try {
      var x = await db.from('ha_diary').select('*').order('updated_at', { ascending: false }).limit(1500);
      if (x.error) return;
      var keepP = {}; Object.keys(OFF.rows).forEach(function (k) { if (OFF.rows[k]._p) keepP[k] = OFF.rows[k]; });
      OFF.rows = {}; (x.data || []).forEach(function (r) { OFF.rows[r.id] = r; });
      Object.keys(keepP).forEach(function (k) { if (String(k)[0] === 't' || OFF.queue.some(function (o) { return o.id == k; })) OFF.rows[k] = keepP[k]; });
      osave();
    } catch (_) {}
  }
  function offlineInit() {
    OKEY = 'ha_dry_off_' + ME.id; oload(); netBar();
    addEventListener('online', function () { offline = false; netBar(); flush().then(function () { if (!OFF.queue.length) fullSync(); }); });
    addEventListener('offline', function () { offline = true; netBar(); });
    setInterval(function () { if (navigator.onLine && offline) { offline = false; netBar(); } if (OFF.queue.length) flush(); }, 20000);
    if (!offline) { if (OFF.queue.length) flush(); else fullSync(); }
  }
  function closeSheets() { document.querySelectorAll('.hb-sheet').forEach(function (s) { s.remove(); }); }
  function fab(fn) { var b = $('fab'); b.hidden = !fn; b.onclick = fn || null; }

  var RID = function (v) { return /^\d+$/.test(String(v)) ? +v : v; };
  var CIRCLES = [];
  function shareChips(sel) {
    sel = sel || [];
    return '<label class="l">👁️ منو يشوفه؟</label><div class="chips" data-share><button type="button" data-c="" class="' + (sel.length ? '' : 'on') + '">🔒 بس آني</button>' +
      CIRCLES.map(function (c) { return '<button type="button" data-c="' + c.id + '" class="' + (sel.indexOf(c.id) >= 0 ? 'on' : '') + '">' + esc(c.icon + ' ' + c.name) + '</button>'; }).join('') + '</div>';
  }
  function wireShare(root) {
    var box = root.querySelector('[data-share]'); if (!box) return;
    box.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (!b.dataset.c) { box.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); }); return; }
      b.classList.toggle('on'); box.querySelector('[data-c=""]').classList.toggle('on', !box.querySelector('button.on[data-c]:not([data-c=""])'));
    };
  }
  function readShare(root) { return Array.prototype.map.call(root.querySelectorAll('[data-share] button.on'), function (b) { return b.dataset.c; }).filter(Boolean); }
  function chipsPick(root, attr) { var box = root.querySelector('[' + attr + ']'); if (!box) return; box.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; box.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); }); }; }
  function chipVal(root, attr) { var b = root.querySelector('[' + attr + '] button.on'); return b ? b.dataset.v : null; }

  // ================= الرئيسية =================
  async function home() {
    $('ttl').textContent = '📔 دفتري'; fab(null);
    var now = new Date(), dayEnd = new Date(todayKey() + 'T23:59:59+03:00'), tomorrowEnd = new Date(dayEnd.getTime() + 864e5);
    var mine = { circles: [], invites: [] }, appts = [], meds = [], bds = [], logs = [];
    try { mine = await rpc('ha_circles_mine'); } catch (_) {}
    CIRCLES = mine.circles || [];
    try { appts = await q('appt', function (r) { return r.gte('at', new Date(now - 36e5).toISOString()).order('at').limit(50); }); } catch (_) {}
    try { meds = await q('med', function (r) { return r.eq('done', false).eq('owner', ME.id); }); } catch (_) {}
    try { logs = await q('med_log', function (r) { return r.eq('owner', ME.id).eq('title', todayKey()); }); } catch (_) {}
    try { bds = await rpc('ha_circle_birthdays'); } catch (_) {}
    var h = '';
    (mine.invites || []).forEach(function (v) {
      h += '<div class="inv"><div style="font-size:34px">' + esc(v.icon) + '</div><b>' + esc(v.from || '') + ' يدعوك لـ«' + esc(v.name) + '»</b>' + (v.message ? '<p>«' + esc(v.message) + '»</p>' : '') +
        '<div style="font-size:12px">👥 ' + v.members + ' أعضاء · صلاحيتك: ' + (v.role === 'edit' ? '✏️ تشوف وتعدّل' : '👁️ تشوف بس') + '</div>' +
        '<div class="two"><button class="btn" data-acc="' + v.id + '">✅ انضم</button><button class="btn l" data-rej="' + v.id + '">✖ لا</button></div></div>';
    });
    var todayItems = [];
    appts.forEach(function (a) { if (new Date(a.at) <= tomorrowEnd) todayItems.push({ t: new Date(a.at), txt: (a.data.icon || (a.data.sub === 'exam' ? '📝' : '⏰')) + ' ' + a.title, s: (new Date(a.at) <= dayEnd ? 'اليوم ' : 'باچر ') + tStr(a.at) }); });
    meds.forEach(function (m) { (m.data.times || []).forEach(function (t) { var done = logs.some(function (l) { return l.data.med === m.id && l.data.time === t; }); todayItems.push({ t: new Date(todayKey() + 'T' + t + ':00+03:00'), txt: (done ? '✅ ' : '💊 ') + m.title, s: t + (m.data.dose ? ' · ' + m.data.dose : '') }); }); });
    bds.forEach(function (b) { var y = new Date().getFullYear(), d = new Date(y + '-' + b.md + 'T09:00:00+03:00'); if (d < new Date(todayKey())) d = new Date((y + 1) + '-' + b.md + 'T09:00:00+03:00'); var k = daysTo(d); if (k <= 1) todayItems.push({ t: d, txt: '🎂 عيد ميلاد ' + b.name, s: k ? 'باچر' : 'اليوم' }); });
    todayItems.sort(function (a, b) { return a.t - b.t; });
    h += '<div class="chips dcat" id="dcat">' + [['', '✨ الكل'], ['time', '📅 مواعيدي'], ['health', '🩺 صحتي'], ['money', '💵 فلوسي'], ['notes', '📝 ملاحظاتي'], ['groups', '👨‍👩‍👧 مجموعاتي']].map(function (c) { return '<button data-v="' + c[0] + '" class="' + (c[0] === (localStorage.getItem('ha_diary_cat') || '') ? 'on' : '') + '">' + c[1] + '</button>'; }).join('') + '</div><div style="height:8px"></div>';
    h += '<div class="today" data-g="time health"><div class="h"><span>اليوم · ' + DN[new Date().getDay()] + ' ' + nice(now) + '</span><a href="#prayer" style="color:#078a63;font-weight:700">🕌 أوقات الصلاة</a></div>' +
      (todayItems.length ? todayItems.slice(0, 6).map(function (x) { return '<div class="row"><span class="t">' + esc(x.txt) + '</span><b style="font-size:13px">' + esc(x.s) + '</b></div>'; }).join('') : '<div class="mu" style="padding:8px 0">ماكو شي اليوم ☀️</div>') + '</div>';
    h += '<div class="tiles">' +
      tile('#health', '⚖️', 'الوزن والصحة', 'وزن، ضغط، سكر، نوم', 'health') + tile('#appts', '📅', 'المواعيد', 'امتحانات، أعياد ميلاد', 'time') +
      tile('#meds', '💊', 'الأدوية', meds.length ? meds.length + ' أدوية' : 'تذكير بالوقت', 'health') + tile('#money', '💵', 'حساباتي', 'دخل، مصاريف، ديون', 'money') +
      tile('#notes', '📝', 'ملاحظات', 'وقوائم', 'notes') + tile('#prayer', '🕌', 'الصلاة والمناسبات', 'أوقات اليوم والمناسبات', 'time') + tile('#goals', '🎯', 'أهداف التوفير', 'تحوّش لشي', 'money') + '</div>';
    h += '<div data-g="groups"><div class="sec">👨‍👩‍👧 مجموعاتي <button id="newC">➕ مجموعة</button></div>';
    h += CIRCLES.map(function (c) {
      return '<a class="card" style="display:flex;gap:10px;align-items:center;text-decoration:none;color:inherit" href="#c=' + c.id + '"><span style="font-size:30px">' + esc(c.icon) + '</span><span style="flex:1"><b style="font-size:15px">' + esc(c.name) + '</b><span class="mu" style="display:block">👥 ' + c.members + ' · ' + esc((c.avatars || []).slice(0, 3).join('، ')) + '</span></span><span style="color:#94a3b8">‹</span></a>';
    }).join('') || '<div class="card mu" style="text-align:center">سوّي «🏠 عائلتي» أو «🤝 أصدقائي»، وادعُ أهلك وأصدقاءك.</div>';
    h += '<button class="sosb" id="sos">🆘 طوارئ: أرسل موقعي للعائلة</button></div>';
    h += '<div class="card" data-g="groups time"><div class="row" style="border:0"><span class="t">🎂 عيد ميلادي<small>يطلع لأعضاء مجموعاتك ويذكّرهم يهنّوك</small></span><input type="date" class="in" id="bd" style="width:auto;margin:0"></div></div>';
    app.innerHTML = h;
    try { var bd = await rpc('ha_my_birthday_get'); if (bd) $('bd').value = bd; } catch (_) {}
    $('bd').onchange = async function () { try { await rpc('ha_my_birthday_set', { p_day: this.value || null }); toast('✅ انحفظ'); } catch (e) { toast(errm(e)); } };
    $('newC').onclick = newCircle; $('sos').onclick = sos;
    var applyCat = function (v) { localStorage.setItem('ha_diary_cat', v); app.querySelectorAll('#dcat button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); }); app.querySelectorAll('[data-g]').forEach(function (e) { e.style.display = !v || e.dataset.g.split(' ').indexOf(v) >= 0 ? '' : 'none'; }); };
    $('dcat').onclick = function (e) { var b = e.target.closest('button'); if (b) applyCat(b.dataset.v); };
    applyCat(localStorage.getItem('ha_diary_cat') || '');
    app.querySelectorAll('[data-acc]').forEach(function (b) { b.onclick = async function () { try { var r = await rpc('ha_circle_answer', { p_id: b.dataset.acc, p_accept: true }); location.hash = 'c=' + r.id; } catch (e) { toast(errm(e)); } }; });
    app.querySelectorAll('[data-rej]').forEach(function (b) { b.onclick = async function () { try { await rpc('ha_circle_answer', { p_id: b.dataset.rej, p_accept: false }); home(); } catch (e) { toast(errm(e)); } }; });
    shareLocTick();
  }
  function tile(href, i, b, s, g) { return '<a class="tl" data-g="' + (g || '') + '" href="' + href + '"><div class="i">' + i + '</div><b>' + b + '</b><small>' + s + '</small></a>'; }

  function newCircle() {
    var w = sheet('<h3 style="margin:0 0 6px">➕ مجموعة جديدة</h3><div class="chips" data-k><button data-v="family" class="on">🏠 عائلة</button><button data-v="friends">🤝 أصدقاء</button><button data-v="other">👥 غيرها</button></div>' +
      '<label class="l">الاسم</label><input class="in" id="cn" value="عائلتي" maxlength="60"><button class="btn" id="cgo">سوّيها</button>');
    chipsPick(w, 'data-k');
    w.querySelector('[data-k]').addEventListener('click', function () { var v = chipVal(w, 'data-k'); w.querySelector('#cn').value = v === 'family' ? 'عائلتي' : v === 'friends' ? 'أصدقائي' : ''; });
    w.querySelector('#cgo').onclick = async function () {
      var k = chipVal(w, 'data-k'); try { var r = await rpc('ha_circle_create', { p_name: w.querySelector('#cn').value, p_icon: k === 'family' ? '🏠' : k === 'friends' ? '🤝' : '👥', p_kind: k }); w.remove(); location.hash = 'c=' + r.id + '&t=members'; } catch (e) { toast(errm(e)); }
    };
  }

  function sos() {
    if (!confirm('🆘 نرسل رسالة طوارئ وموقعك لكل أعضاء عائلتك؟')) return;
    var send = function (lat, lng) { rpc('ha_circle_sos', { p_lat: lat, p_lng: lng, p_note: null }).then(function (r) { toast(r.sent ? '🆘 وصلت لـ' + r.sent + ' من عائلتك' : 'ماكو أحد بمجموعة عائلة. سوّي «🏠 عائلتي» وادعُ أهلك.'); }).catch(function (e) { toast(errm(e)); }); };
    if (!navigator.geolocation) return send(null, null);
    toast('📍 جاري تحديد موقعك…');
    navigator.geolocation.getCurrentPosition(function (p) { send(p.coords.latitude, p.coords.longitude); }, function () { send(null, null); }, { enableHighAccuracy: true, timeout: 8000 });
  }

  var locTimer = 0;
  async function shareLocTick() {
    if (locTimer || !navigator.geolocation) return;
    var on = false; try { for (var i = 0; i < CIRCLES.length; i++) { var g = await rpc('ha_circle_get', { p_id: CIRCLES[i].id }); if ((g.members || []).some(function (m) { return m.user_id === ME.id && m.share_loc; })) { on = true; break; } } } catch (_) {}
    if (!on) return;
    var push = function () { navigator.geolocation.getCurrentPosition(function (p) { rpc('ha_circle_loc_set', { p_lat: p.coords.latitude, p_lng: p.coords.longitude }).catch(function () {}); }, function () {}, { timeout: 8000 }); };
    push(); locTimer = setInterval(push, 120000);
  }

  // ================= الصحة =================
  var MT = { weight: ['⚖️', 'الوزن', 'كغم'], bp: ['🩸', 'الضغط', ''], sugar: ['🍬', 'السكر', 'mg/dL'], sleep: ['😴', 'النوم', 'ساعة'], water: ['💧', 'الماي', 'كوب'] };
  var curMT = 'weight';
  async function health() {
    $('ttl').textContent = '⚖️ الوزن والصحة';
    var rows = [], cfg = null;
    try { rows = await q('measure', function (r) { return r.eq('owner', ME.id).order('at', { ascending: false }).limit(400); }); } catch (_) {}
    try { cfg = (await q('cfg', function (r) { return r.eq('owner', ME.id).eq('title', 'health'); }))[0]; } catch (_) {}
    var c = (cfg && cfg.data) || {};
    var list = rows.filter(function (r) { return r.data.type === curMT; }), last = list[0];
    var h = '<div class="chips" data-mt>' + Object.keys(MT).map(function (k) { return '<button data-v="' + k + '" class="' + (k === curMT ? 'on' : '') + '">' + MT[k][0] + ' ' + MT[k][1] + '</button>'; }).join('') + '</div><div style="height:8px"></div>';
    if (last) {
      var val = curMT === 'bp' ? last.data.v + '/' + last.data.v2 : last.data.v;
      h += '<div class="card" style="text-align:center"><div class="mu">آخر قياس · ' + nice(last.at) + ' ' + tStr(last.at) + '</div><div class="big">' + esc(val) + ' <small style="font-size:14px">' + MT[curMT][2] + '</small></div>' + judge(curMT, last.data, c) + '</div>';
      var pts = list.slice(0, 12).reverse(), vals = pts.map(function (p) { return +p.data.v; }), mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals);
      h += '<div class="card"><b style="font-size:13px">آخر ' + pts.length + ' قياسات</b><div class="chart">' + pts.map(function (p) { var v = +p.data.v; return '<i title="' + v + '" style="height:' + (mx === mn ? 70 : 25 + (v - mn) / (mx - mn) * 75) + '%"></i>'; }).join('') + '</div>' +
        (curMT === 'weight' && list.length > 1 ? '<div class="mu">' + (list[0].data.v < list[list.length - 1].data.v ? 'نزلت ' + (list[list.length - 1].data.v - list[0].data.v).toFixed(1) + ' كغم 👏' : 'صعدت ' + (list[0].data.v - list[list.length - 1].data.v).toFixed(1) + ' كغم') + (c.goal ? ' · الهدف ' + c.goal : '') + '</div>' : '') + '</div>';
    } else h += '<div class="card mu" style="text-align:center">بعد ما سجلت ' + MT[curMT][1] + '.</div>';
    if (curMT === 'weight') h += '<div class="card"><b style="font-size:13px">🎯 طولي وهدفي</b><div class="two"><div><label class="l">الطول (سم)</label><input class="in" id="hh" type="number" value="' + esc(c.height || '') + '"></div><div><label class="l">الهدف (كغم)</label><input class="in" id="hg" type="number" step="0.1" value="' + esc(c.goal || '') + '"></div></div><button class="btn l" id="hs">حفظ</button></div>';
    h += '<div class="card">' + (list.slice(0, 20).map(function (r) { return '<div class="row"><span class="t">' + nice(r.at) + ' · ' + tStr(r.at) + (r.data.note ? '<small>' + esc(r.data.note) + '</small>' : '') + '</span><b>' + esc(curMT === 'bp' ? r.data.v + '/' + r.data.v2 : r.data.v) + '</b><button class="pill l" data-del="' + r.id + '">🗑️</button></div>'; }).join('') || '<div class="mu">—</div>') + '</div>';
    if (curMT === 'bp' || curMT === 'sugar') h += '<button class="btn l" id="rep">📄 تقرير للطبيب (طباعة / PDF)</button>';
    app.innerHTML = h;
    chipsPick(app, 'data-mt'); app.querySelector('[data-mt]').addEventListener('click', function () { curMT = chipVal(app, 'data-mt'); health(); });
    app.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = async function () { if (!confirm('نحذف القياس؟')) return; await del(RID(b.dataset.del)); health(); }; });
    var hs = $('hs'); if (hs) hs.onclick = async function () {
      var d = { height: +$('hh').value || null, goal: +$('hg').value || null };
      try { if (cfg) await upd(cfg.id, { data: d }); else await ins({ kind: 'cfg', title: 'health', data: d }); toast('✅ انحفظ'); health(); } catch (e) { toast(errm(e)); }
    };
    var rp = $('rep'); if (rp) rp.onclick = function () { report(list); };
    fab(function () { addMeasure(); });
  }
  function judge(t, d, c) {
    if (t === 'weight' && c.height) { var bmi = d.v / Math.pow(c.height / 100, 2); return '<div class="mu">الطول ' + c.height + ' سم · مؤشر الجسم ' + bmi.toFixed(1) + ' <span class="tag ' + (bmi < 18.5 || bmi >= 30 ? 'b' : bmi >= 25 ? 'w' : '') + '">' + (bmi < 18.5 ? 'نحيف' : bmi < 25 ? 'طبيعي' : bmi < 30 ? 'وزن زايد شوية' : 'سمنة') + '</span></div>'; }
    if (t === 'bp') { var s = +d.v, di = +d.v2, k = s >= 140 || di >= 90 ? ['b', 'عالي'] : s >= 130 || di >= 85 ? ['w', 'حدّي'] : ['', 'طبيعي']; return '<span class="tag ' + k[0] + '">' + k[1] + '</span>'; }
    if (t === 'sugar') { var v = +d.v, k2 = v >= 200 ? ['b', 'عالي'] : v >= 140 ? ['w', 'مرتفع شوية'] : v < 70 ? ['b', 'واطي'] : ['', 'طبيعي']; return '<span class="tag ' + k2[0] + '">' + k2[1] + '</span>'; }
    return '';
  }
  function addMeasure() {
    var w = sheet('<h3 style="margin:0 0 6px">' + MT[curMT][0] + ' سجّل ' + MT[curMT][1] + '</h3>' +
      (curMT === 'bp' ? '<div class="two"><div><label class="l">الانقباضي</label><input class="in" id="mv" type="number" placeholder="120"></div><div><label class="l">الانبساطي</label><input class="in" id="mv2" type="number" placeholder="80"></div></div>'
        : '<label class="l">' + MT[curMT][1] + ' (' + MT[curMT][2] + ')</label><input class="in" id="mv" type="number" step="0.1">') +
      '<label class="l">ملاحظة</label><input class="in" id="mn" maxlength="100"><button class="btn" id="mgo">حفظ</button>');
    w.querySelector('#mgo').onclick = async function () {
      var v = +w.querySelector('#mv').value; if (!v) return toast('اكتب الرقم');
      var d = { type: curMT, v: v, note: w.querySelector('#mn').value.trim() }; if (curMT === 'bp') d.v2 = +w.querySelector('#mv2').value || 0;
      try { await ins({ kind: 'measure', title: curMT, at: new Date().toISOString(), data: d }); w.remove(); health(); } catch (e) { toast(errm(e)); }
    };
  }
  function report(list) {
    var html = '<html dir="rtl"><head><meta charset="utf-8"><title>تقرير ' + MT[curMT][1] + '</title><style>body{font-family:sans-serif;padding:20px}td,th{border:1px solid #ccc;padding:6px 10px}table{border-collapse:collapse;width:100%}</style></head><body><h2>تقرير ' + MT[curMT][1] + '</h2><p>' + esc(ME.name || '') + ' · ' + todayKey() + '</p><table><tr><th>التاريخ</th><th>القياس</th><th>ملاحظة</th></tr>' +
      list.map(function (r) { return '<tr><td>' + dStr(r.at) + ' ' + tStr(r.at) + '</td><td>' + esc(curMT === 'bp' ? r.data.v + '/' + r.data.v2 : r.data.v) + '</td><td>' + esc(r.data.note || '') + '</td></tr>'; }).join('') + '</table></body></html>';
    if (window.HAAndroid && window.HAAndroid.printHtml) { try { window.HAAndroid.printHtml(html); return; } catch (_) {} }
    var p = window.open('', '_blank'); if (!p) return; p.document.write(html); p.document.close(); setTimeout(function () { p.print(); }, 400);
  }

  // ================= المواعيد =================
  async function appts(circle) {
    if (!circle) $('ttl').textContent = '📅 المواعيد';
    var rows = [], bds = [];
    try { rows = await q('appt', function (r) { r = r.gte('at', new Date(Date.now() - 864e5 * 400).toISOString()).order('at').limit(300); return circle ? r.contains('circles', [circle]) : r; }); } catch (_) {}
    try { bds = await rpc('ha_circle_birthdays'); } catch (_) {}
    var items = [], now = Date.now();
    rows.forEach(function (a) {
      var t = new Date(a.at).getTime();
      if (a.repeat !== 'none') { var step = { daily: 864e5, weekly: 6048e5 }[a.repeat]; var d = new Date(t); while (d.getTime() < now - 36e5) { if (step) d = new Date(d.getTime() + step); else if (a.repeat === 'monthly') d.setMonth(d.getMonth() + 1); else d.setFullYear(d.getFullYear() + 1); } t = d.getTime(); }
      if (t >= now - 36e5) items.push({ t: t, a: a });
    });
    if (!circle) bds.forEach(function (b) { var y = new Date().getFullYear(), d = new Date(y + '-' + b.md + 'T09:00:00+03:00'); if (d.getTime() < now - 864e5) d = new Date((y + 1) + '-' + b.md + 'T09:00:00+03:00'); items.push({ t: d.getTime(), bd: b }); });
    items.sort(function (x, y) { return x.t - y.t; });
    var h = items.slice(0, 60).map(function (x) {
      var dd = new Date(x.t), k = daysTo(dd);
      var badge = k === 0 ? '<span class="tag">اليوم</span>' : k === 1 ? '<span class="tag w">باچر</span>' : k > 1 && k <= 7 ? '<span class="tag w">بعد ' + k + ' أيام</span>' : '';
      if (x.bd) return '<div class="row"><span style="width:46px;text-align:center;background:#fdf2f8;border-radius:10px;padding:4px 0;font-weight:800;color:#9d174d;font-size:12px"><b style="display:block;font-size:17px">' + dd.getDate() + '</b>' + MN[dd.getMonth()] + '</span><span class="t">🎂 عيد ميلاد ' + esc(x.bd.name) + '<small>من مجموعاتك</small></span>' + badge + '<a class="pill" href="messages.html?to=' + x.bd.user_id + '">💬 هنّيه</a></div>';
      var a = x.a, mineA = a.owner === ME.id;
      return '<div class="row"><span style="width:46px;text-align:center;background:#ecfdf5;border-radius:10px;padding:4px 0;font-weight:800;color:#065f46;font-size:12px"><b style="display:block;font-size:17px">' + dd.getDate() + '</b>' + MN[dd.getMonth()] + '</span><span class="t">' + esc((a.data.icon || (a.data.sub === 'exam' ? '📝' : a.data.sub === 'birthday' ? '🎂' : '⏰')) + ' ' + a.title) +
        '<small>' + tStr(x.t) + (a.repeat !== 'none' ? ' · 🔁 ' + { daily: 'يومي', weekly: 'أسبوعي', monthly: 'شهري', yearly: 'سنوي' }[a.repeat] : '') + (a.circles.length ? ' · 👥 ' + esc(a.circles.map(cname).join('، ')) : '') + (!mineA ? ' · من غيرك' : '') + '</small></span>' + badge +
        (mineA ? '<button class="pill l" data-del="' + a.id + '">🗑️</button>' : '') + '</div>';
    }).join('');
    var box = circle ? $('ctab') : app;
    box.innerHTML = '<div class="card">' + (h || '<div class="mu" style="text-align:center">ماكو مواعيد جاية.</div>') + '</div>' + (circle ? '<button class="btn" id="addA">➕ موعد للمجموعة</button>' : '');
    box.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = async function () { if (!confirm('نحذف الموعد؟')) return; await del(RID(b.dataset.del)); appts(circle); }; });
    if (circle) $('addA').onclick = function () { addAppt(circle); }; else fab(function () { addAppt(null); });
  }
  function cname(id) { var c = CIRCLES.filter(function (x) { return x.id === id; })[0]; return c ? c.name : 'مجموعة'; }
  function addAppt(circle) {
    var d0 = new Date(Date.now() + 36e5);
    var w = sheet('<h3 style="margin:0 0 6px">➕ موعد جديد</h3><div class="chips" data-sub><button data-v="appt" class="on">⏰ موعد</button><button data-v="exam">📝 امتحان</button><button data-v="birthday">🎂 عيد ميلاد</button><button data-v="bill">💡 فاتورة</button></div>' +
      '<label class="l">شنو الموعد</label><input class="in" id="at" maxlength="120" placeholder="مثلاً: طبيب الأسنان">' +
      '<div class="two"><div><label class="l">التاريخ</label><input class="in" id="ad" type="date" value="' + dStr(d0) + '"></div><div><label class="l">الساعة</label><input class="in" id="ah" type="time" value="' + tStr(d0) + '"></div></div>' +
      '<div class="two"><div><label class="l">ذكّرني</label><select class="in" id="ar"><option value="15">قبل 15 دقيقة</option><option value="60" selected>قبل ساعة</option><option value="1440">قبل يوم</option><option value="10080">قبل أسبوع</option></select></div>' +
      '<div><label class="l">يتكرر</label><select class="in" id="ap"><option value="none">لا</option><option value="daily">يومياً</option><option value="weekly">أسبوعياً</option><option value="monthly">شهرياً</option><option value="yearly">سنوياً</option></select></div></div>' +
      (circle ? '' : shareChips([])) + '<label class="chk" style="margin-top:6px"><input type="checkbox" id="aa" checked> يوصلهم هم تذكير</label><label class="chk"><input type="checkbox" id="ae"> يكدرون يعدّلون</label><button class="btn" id="ago">حفظ</button>');
    chipsPick(w, 'data-sub'); wireShare(w);
    w.querySelector('[data-sub]').addEventListener('click', function () { var v = chipVal(w, 'data-sub'); if (v === 'birthday') { w.querySelector('#ap').value = 'yearly'; w.querySelector('#ar').value = '1440'; } if (v === 'bill') w.querySelector('#ap').value = 'monthly'; if (v === 'exam') w.querySelector('#ar').value = '1440'; });
    w.querySelector('#ago').onclick = async function () {
      var title = w.querySelector('#at').value.trim(); if (!title) return toast('اكتب الموعد');
      var at = new Date(w.querySelector('#ad').value + 'T' + (w.querySelector('#ah').value || '09:00') + ':00+03:00').toISOString();
      var sub = chipVal(w, 'data-sub'), data = { sub: sub, icon: { appt: '⏰', exam: '📝', birthday: '🎂', bill: '💡' }[sub], remind: +w.querySelector('#ar').value, repeat: w.querySelector('#ap').value };
      try {
        if (circle) await rpc('ha_circle_post', { p_id: circle, p_kind: 'appt', p_title: title, p_data: data, p_at: at });
        else await ins({ kind: 'appt', title: title, at: at, data: data, circles: readShare(w), remind_min: data.remind, repeat: data.repeat, remind_all: w.querySelector('#aa').checked, can_edit: w.querySelector('#ae').checked });
        w.remove(); circle ? appts(circle) : appts();
      } catch (e) { toast(errm(e)); }
    };
  }

  // ================= الأدوية =================
  async function meds() {
    $('ttl').textContent = '💊 أدويتي';
    var ms = [], logs = [];
    try { ms = await q('med', function (r) { return r.eq('owner', ME.id).order('created_at'); }); } catch (_) {}
    try { logs = await q('med_log', function (r) { return r.eq('owner', ME.id).eq('title', todayKey()); }); } catch (_) {}
    var doses = [];
    ms.filter(function (m) { return !m.done && (!m.data.until || m.data.until >= todayKey()); }).forEach(function (m) { (m.data.times || []).forEach(function (t) { doses.push({ m: m, t: t, done: logs.some(function (l) { return l.data.med === m.id && l.data.time === t; }) }); }); });
    doses.sort(function (a, b) { return a.t < b.t ? -1 : 1; });
    var h = '<div class="card"><div class="mu">اليوم</div>' + (doses.map(function (d) { return '<div class="row"><span style="font-size:22px">' + (d.m.data.kind === 'inj' ? '💉' : '💊') + '</span><span class="t">' + esc(d.m.title) + '<small>' + d.t + (d.m.data.dose ? ' · ' + esc(d.m.data.dose) : '') + '</small></span>' + (d.done ? '<span class="pill">✅ أخذته</span>' : '<button class="pill l" data-take="' + d.m.id + '|' + d.t + '">أخذته؟</button>') + '</div>'; }).join('') || '<div class="mu">ماكو أدوية اليوم</div>') + '</div>';
    h += '<div class="sec">كل الأدوية</div><div class="card">' + (ms.map(function (m) { return '<div class="row"><span class="t">' + esc(m.title) + '<small>' + esc((m.data.times || []).join(' · ')) + (m.data.until ? ' · لغاية ' + m.data.until : '') + (m.done ? ' · موقوف' : '') + '</small></span><button class="pill l" data-stop="' + m.id + '">' + (m.done ? '▶️' : '⏸️') + '</button><button class="pill l" data-del="' + m.id + '">🗑️</button></div>'; }).join('') || '<div class="mu">—</div>') + '</div><div class="mu" style="text-align:center">يوصلك إشعار بوقت كل دوا</div>';
    app.innerHTML = h;
    app.querySelectorAll('[data-take]').forEach(function (b) { b.onclick = async function () { var p = b.dataset.take.split('|'); try { await ins({ kind: 'med_log', title: todayKey(), data: { med: +p[0], time: p[1] } }); meds(); } catch (e) { toast(errm(e)); } }; });
    app.querySelectorAll('[data-stop]').forEach(function (b) { b.onclick = async function () { var m = ms.filter(function (x) { return x.id === RID(b.dataset.stop); })[0]; await upd(m.id, { done: !m.done }); meds(); }; });
    app.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = async function () { if (!confirm('نحذف الدوا؟')) return; await del(RID(b.dataset.del)); meds(); }; });
    fab(function () {
      var w = sheet('<h3 style="margin:0 0 6px">➕ دوا جديد</h3><label class="l">الاسم</label><input class="in" id="mn" maxlength="80"><label class="l">الجرعة</label><input class="in" id="md" placeholder="حبة وحدة / 10 وحدات" maxlength="60">' +
        '<div class="chips" data-k style="margin-top:8px"><button data-v="pill" class="on">💊 حبوب</button><button data-v="inj">💉 إبرة</button><button data-v="syr">🧴 شراب</button></div>' +
        '<label class="l">الأوقات (افصل بفاصلة)</label><input class="in" id="mt" value="08:00, 20:00" dir="ltr"><label class="l">لمدة (أيام، فارغ = دائماً)</label><input class="in" id="mu" type="number"><button class="btn" id="mgo">حفظ</button>');
      chipsPick(w, 'data-k');
      w.querySelector('#mgo').onclick = async function () {
        var n = w.querySelector('#mn').value.trim(); if (!n) return toast('اكتب الاسم');
        var times = w.querySelector('#mt').value.split(/[,،\s]+/).map(function (t) { var m = t.match(/^(\d{1,2}):?(\d{2})?$/); return m ? ('0' + m[1]).slice(-2) + ':' + (m[2] || '00') : null; }).filter(Boolean);
        if (!times.length) return toast('اكتب الأوقات مثل 08:00');
        var days = +w.querySelector('#mu').value, until = days ? dStr(Date.now() + days * 864e5) : null;
        try { await ins({ kind: 'med', title: n, data: { dose: w.querySelector('#md').value.trim(), kind: chipVal(w, 'data-k'), times: times, until: until } }); w.remove(); meds(); } catch (e) { toast(errm(e)); }
      };
    });
  }

  // ================= الملاحظات =================
  async function notes() {
    $('ttl').textContent = '📝 ملاحظاتي';
    var ns = []; try { ns = await q('note', function (r) { return r.order('updated_at', { ascending: false }).limit(200); }); } catch (_) {}
    ns.sort(function (a, b) { return (b.data.pinned ? 1 : 0) - (a.data.pinned ? 1 : 0); });
    app.innerHTML = ns.map(function (n) {
      var items = n.data.items || [];
      return '<div class="card" data-n="' + n.id + '" style="' + (n.data.pinned ? 'background:#fffbeb;border-color:#fde68a' : '') + '"><div class="row" style="border:0;padding:0"><b class="t" style="font-size:14.5px">' + (n.data.pinned ? '📌 ' : '') + (n.data.locked ? '🔒 ' : '') + esc(n.title || 'ملاحظة') + '</b>' +
        (n.owner === ME.id ? '<button class="pill l" data-pin>📌</button><button class="pill l" data-del>🗑️</button>' : '<span class="tag w">مشتركة</span>') + '</div><div class="' + (n.data.locked ? 'lock' : '') + '" data-body>' +
        (items.length ? items.map(function (it, i) { return '<div class="chk ' + (it.d ? 'dn' : '') + '" data-i="' + i + '"><i>' + (it.d ? '✓' : '') + '</i><span>' + esc(it.t) + '</span></div>'; }).join('') : '<div class="mu" style="white-space:pre-wrap">' + esc(n.data.text || '') + '</div>') +
        '</div>' + (n.circles.length ? '<div class="mu">👥 ' + esc(n.circles.map(cname).join('، ')) + '</div>' : '') + '</div>';
    }).join('') || '<div class="card mu" style="text-align:center">بعد ماكو ملاحظات. دوس ＋</div>';
    app.querySelectorAll('[data-n]').forEach(function (c) {
      var n = ns.filter(function (x) { return x.id === RID(c.dataset.n); })[0];
      var b = c.querySelector('[data-body]'); if (n.data.locked) b.onclick = function () { b.classList.remove('lock'); };
      c.querySelectorAll('[data-i]').forEach(function (it) { it.onclick = async function (e) { if (b.classList.contains('lock')) return; var items = n.data.items.slice(); items[+it.dataset.i].d = !items[+it.dataset.i].d; try { await upd(n.id, { data: Object.assign({}, n.data, { items: items }) }); notes(); } catch (er) { toast(errm(er)); } }; });
      var pin = c.querySelector('[data-pin]'); if (pin) pin.onclick = async function () { await upd(n.id, { data: Object.assign({}, n.data, { pinned: !n.data.pinned }) }); notes(); };
      var dl = c.querySelector('[data-del]'); if (dl) dl.onclick = async function () { if (!confirm('نحذف الملاحظة؟')) return; await del(n.id); notes(); };
    });
    fab(function () {
      var w = sheet('<h3 style="margin:0 0 6px">➕ ملاحظة</h3><div class="chips" data-k><button data-v="text" class="on">📝 نص</button><button data-v="list">☑️ قائمة</button></div><label class="l">العنوان</label><input class="in" id="nt" maxlength="80">' +
        '<label class="l" id="nbl">الملاحظة (للقائمة: كل سطر عنصر)</label><textarea class="in" id="nb" rows="5"></textarea><label class="chk"><input type="checkbox" id="nl"> 🔒 مخفية (تنكشف بضغطة)</label>' + shareChips([]) + '<button class="btn" id="ngo">حفظ</button>');
      chipsPick(w, 'data-k'); wireShare(w);
      w.querySelector('#ngo').onclick = async function () {
        var t = w.querySelector('#nt').value.trim(), body = w.querySelector('#nb').value, list = chipVal(w, 'data-k') === 'list';
        if (!t && !body.trim()) return toast('اكتب شي');
        var data = { locked: w.querySelector('#nl').checked }; if (list) data.items = body.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).map(function (x) { return { t: x, d: false }; }); else data.text = body;
        var sh = readShare(w);
        try { await ins({ kind: 'note', title: t || 'ملاحظة', data: data, circles: sh, can_edit: sh.length > 0 }); w.remove(); notes(); } catch (e) { toast(errm(e)); }
      };
    });
  }

  // ================= الحسابات =================
  var CATS = { food: ['🍞', 'أكل وسوق'], fuel: ['⛽', 'بانزين'], home: ['🏠', 'بيت'], bills: ['💡', 'فواتير'], clothes: ['👕', 'ملابس'], health: ['💊', 'علاج'], study: ['🎓', 'دراسة'], fun: ['🎉', 'طلعات'], other: ['📦', 'غيرها'] };
  var INC = { salary: ['💼', 'راتب'], work: ['🛠️', 'شغل'], gift: ['🎁', 'هدية'], other: ['💰', 'غيرها'] };
  var RCV = { cust: ['👤', 'من زبون'], debt: ['🤝', 'دين رجعلي'], sale: ['🏷️', 'بيع'], other: ['📥', 'غيرها'] };
  var PAY = { supplier: ['🚚', 'لمورد'], rent: ['🏠', 'إيجار'], loan: ['🏦', 'قسط'], debt: ['🤝', 'سددت دين'], other: ['📤', 'غيرها'] };
  var CAP = { own: ['💼', 'من جيبي'], partner: ['🤝', 'شريك'], loan: ['🏦', 'قرض'], other: ['🏛️', 'غيرها'] };
  var FT = { in: ['💚', 'دخل', INC, '#065f46', '+'], out: ['💸', 'مصاريف', CATS, '#b91c1c', '−'], rcv: ['📥', 'قبض', RCV, '#0369a1', '+'], pay: ['📤', 'دفع', PAY, '#c2410c', '−'], cap: ['🏛️', 'رأس مال', CAP, '#6d28d9', '+'] };
  var MFILT = '';
  var COLORS = ['#f59e0b', '#3b82f6', '#ef4444', '#10b981', '#a855f7', '#ec4899', '#14b8a6', '#64748b', '#84cc16'];
  async function money() {
    $('ttl').textContent = '💵 حساباتي';
    var mk = todayKey().slice(0, 7), start = new Date(mk + '-01T00:00:00+03:00');
    var rows = [], debts = [], cfg = null;
    try { rows = await q('fin', function (r) { return r.eq('owner', ME.id).gte('at', new Date(start.getTime() - 40 * 864e5).toISOString()).order('at', { ascending: false }).limit(500); }); } catch (_) {}
    try { cfg = (await q('cfg', function (r) { return r.eq('owner', ME.id).eq('title', 'money'); }))[0]; } catch (_) {}
    try { debts = await q('debt', function (r) { return r.eq('owner', ME.id).eq('done', false).order('at'); }); } catch (_) {}
    // المصاريف الشهرية المتكررة: نضيف نسخة هذا الشهر إذا ما موجودة
    try {
      var tpls = await q('fin', function (r) { return r.eq('owner', ME.id).eq('repeat', 'monthly'); });
      for (var i = 0; i < tpls.length; i++) { var tp = tpls[i]; if (dStr(tp.at).slice(0, 7) === mk) continue; if (rows.some(function (x) { return x.data.tpl === tp.id && dStr(x.at).slice(0, 7) === mk; })) continue; var row = await ins({ kind: 'fin', title: tp.title, at: start.toISOString(), data: Object.assign({}, tp.data, { tpl: tp.id }) }); rows.unshift(row); }
    } catch (_) {}
    var cur = rows.filter(function (r) { return dStr(r.at).slice(0, 7) === mk; });
    var prevK = dStr(new Date(start.getTime() - 864e5)).slice(0, 7), prev = rows.filter(function (r) { return dStr(r.at).slice(0, 7) === prevK; });
    var sum = function (a, t) { return a.filter(function (r) { return r.data.type === t; }).reduce(function (s, r) { return s + (+r.data.amount || 0); }, 0); };
    var inc = sum(cur, 'in'), out = sum(cur, 'out'), pout = sum(prev, 'out'), budgets = (cfg && cfg.data.budgets) || {};
    var byCat = {}; cur.filter(function (r) { return r.data.type === 'out'; }).forEach(function (r) { byCat[r.data.cat || 'other'] = (byCat[r.data.cat || 'other'] || 0) + (+r.data.amount || 0); });
    var keys = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }), acc = 0;
    var grad = keys.map(function (k, i) { var p0 = acc; acc += byCat[k] / (out || 1) * 100; return COLORS[i % COLORS.length] + ' ' + p0 + '% ' + acc + '%'; }).join(',');
    var rcv = sum(cur, 'rcv'), pay = sum(cur, 'pay'), capAll = 0;
    try { capAll = (await q('fin', function (r) { return r.eq('owner', ME.id).contains('data', { type: 'cap' }); })).reduce(function (a, r) { return a + (+r.data.amount || 0); }, 0); } catch (_) {}
    var dl = function (dir) { return debts.filter(function (d) { return (d.data.dir || 'owed') === dir; }).reduce(function (a, d) { return a + (+d.data.amount || 0) - (+d.data.paid || 0); }, 0); };
    var owed = dl('owed'), owe = dl('owe'), box = inc + rcv + sum(cur, 'cap') - out - pay;
    var h = '<div class="mbox"><small>💰 الباقي بيدك هذا الشهر (' + MN[start.getMonth()] + ')</small><b>' + f(box) + ' <span>د.ع</span></b><small>دخل + قبض + رأس مال − مصاريف − دفع</small></div>';
    var T = [['in', inc, 'هذا الشهر'], ['out', out, pout ? (out > pout ? '↑ ' : '↓ ') + Math.abs(Math.round((out - pout) / pout * 100)) + '% عن الشهر الفات' : 'هذا الشهر'], ['rcv', rcv, 'هذا الشهر'], ['pay', pay, 'هذا الشهر'], ['owed', owed, debts.filter(function (d) { return (d.data.dir || 'owed') === 'owed'; }).length + ' أشخاص'], ['owe', owe, debts.filter(function (d) { return d.data.dir === 'owe'; }).length + ' أشخاص'], ['cap', capAll, 'كل المجموع']];
    var TL = { owed: ['🟢', 'ديون إلي', '#047857'], owe: ['🔴', 'ديون علي', '#b91c1c'] };
    h += '<div class="mtiles">' + T.map(function (t) { var k = t[0], m = FT[k] ? [FT[k][0], FT[k][1], FT[k][3]] : TL[k]; return '<button class="mt' + (MFILT === k ? ' on' : '') + '" data-mt="' + k + '" style="--c:' + m[2] + '"><i>' + m[0] + '</i><span>' + m[1] + '</span><b>' + f(t[1]) + '</b><small>' + t[2] + '</small></button>'; }).join('') + '<button class="mt add" id="mAdd"><i>➕</i><span>أضف حركة</span><small>اختار النوع</small></button></div>';
    if (MFILT) {
      var isD = MFILT === 'owed' || MFILT === 'owe', lab = FT[MFILT] ? FT[MFILT][1] : TL[MFILT][1];
      h += '<div class="sec">' + (FT[MFILT] ? FT[MFILT][0] : TL[MFILT][0]) + ' ' + lab + ' <button id="mAll">✖ كل الحركات</button></div><button class="btn" id="mAddOne">➕ أضف ' + lab.replace('ديون', 'دين') + '</button>';
    }
    if (out && (!MFILT || MFILT === 'out')) h += '<div class="card"><b style="font-size:13px">📊 وين راحت فلوسك (' + MN[start.getMonth()] + ')</b><div class="pie" style="background:conic-gradient(' + grad + ')"></div>' + keys.map(function (k, i) { var b = budgets[k]; return '<div class="row"><span class="t"><span style="color:' + COLORS[i % COLORS.length] + '">●</span> ' + CATS[k][0] + ' ' + CATS[k][1] + (b ? '<div class="bar"><i style="width:' + Math.min(100, byCat[k] / b * 100) + '%;background:' + (byCat[k] > b ? '#dc2626' : byCat[k] > b * .8 ? '#f59e0b' : '#078a63') + '"></i></div>' : '') + '</span><b>' + f(byCat[k]) + (b ? ' / ' + f(b) : '') + '</b></div>'; }).join('') + '<button class="btn l" id="bud">🎯 الميزانية لكل باب</button></div>';
    var showD = !MFILT || MFILT === 'owed' || MFILT === 'owe', dv = debts.filter(function (d) { return !MFILT || !(MFILT === 'owed' || MFILT === 'owe') || (d.data.dir || 'owed') === MFILT; });
    if (showD) h += (MFILT ? '' : '<div class="sec">🤝 الديون <button id="aDebt">➕ دين</button></div>') + '<div class="card">' + (dv.map(function (d) { var left = (+d.data.amount || 0) - (+d.data.paid || 0); return '<div class="row"><span class="t">👤 ' + esc(d.title) + '<small>' + (d.data.dir === 'owe' ? 'علي إله' : 'إلي عنده') + (d.at ? ' · يرجع ' + nice(d.at) : '') + (+d.data.paid ? ' · دفع ' + f(d.data.paid) : '') + '</small></span><b style="color:' + (d.data.dir === 'owe' ? '#b91c1c' : '#065f46') + '">' + f(left) + '</b><button class="pill l" data-pay="' + d.id + '">💵</button>' + (d.data.phone ? '<a class="pill l" target="_blank" href="https://wa.me/' + esc(waNum(d.data.phone)) + '?text=' + encodeURIComponent('هلا ' + d.title + ' 🌹 تذكير بالمبلغ ' + f(left) + ' د.ع') + '">💬</a>' : '') + '</div>'; }).join('') || '<div class="mu">ماكو ديون 👍</div>') + '</div>';
    var mv = cur.filter(function (r) { return !MFILT || r.data.type === MFILT; });
    if (!MFILT || FT[MFILT]) h += '<div class="sec">🧾 ' + (MFILT ? 'حركات ' + FT[MFILT][1] : 'حركات الشهر') + ' <button id="csv">📄 CSV</button></div><div class="card">' + (mv.slice(0, 80).map(function (r) { var ft = FT[r.data.type] || FT.out, c = ft[2][r.data.cat] || ft[2].other || ['•', '']; return '<div class="row"><span class="t">' + c[0] + ' ' + esc(r.title || c[1]) + '<small>' + ft[1] + ' · ' + nice(r.at) + (r.data.tpl || r.repeat === 'monthly' ? ' · 🔁 شهري' : '') + '</small></span><b style="color:' + ft[3] + '">' + ft[4] + ' ' + f(r.data.amount) + '</b><button class="pill l" data-del="' + r.id + '">🗑️</button></div>'; }).join('') || '<div class="mu">—</div>') + '</div>';
    app.innerHTML = h; fab(null);
    app.querySelectorAll('[data-mt]').forEach(function (b) { b.onclick = function () { MFILT = MFILT === b.dataset.mt ? '' : b.dataset.mt; money(); }; });
    var addK = function (k) { if (k === 'owed' || k === 'owe') addDebt(k); else addFin(k); };
    $('mAdd').onclick = function () {
      var w = sheet('<h3 style="margin:0 0 8px">➕ شنو تريد تضيف؟</h3><div class="mtiles">' + ['in', 'out', 'rcv', 'pay', 'owed', 'owe', 'cap'].map(function (k) { var m = FT[k] ? [FT[k][0], FT[k][1], FT[k][3]] : TL[k]; return '<button class="mt" data-k="' + k + '" style="--c:' + m[2] + '"><i>' + m[0] + '</i><span>' + m[1] + '</span></button>'; }).join('') + '</div>');
      w.querySelectorAll('[data-k]').forEach(function (b) { b.onclick = function () { w.remove(); addK(b.dataset.k); }; });
    };
    if ($('mAddOne')) $('mAddOne').onclick = function () { addK(MFILT); };
    if ($('mAll')) $('mAll').onclick = function () { MFILT = ''; money(); };
    if ($('aDebt')) $('aDebt').onclick = function () { addDebt(); };
    var bb = $('bud'); if (bb) bb.onclick = function () {
      var w = sheet('<h3 style="margin:0 0 6px">🎯 الميزانية الشهرية</h3>' + Object.keys(CATS).map(function (k) { return '<label class="l">' + CATS[k][0] + ' ' + CATS[k][1] + '</label><input class="in" type="number" data-b="' + k + '" value="' + (budgets[k] || '') + '">'; }).join('') + '<button class="btn" id="bgo">حفظ</button>');
      w.querySelector('#bgo').onclick = async function () { var b = {}; w.querySelectorAll('[data-b]').forEach(function (i) { if (+i.value) b[i.dataset.b] = +i.value; }); try { if (cfg) await upd(cfg.id, { data: Object.assign({}, cfg.data, { budgets: b }) }); else await ins({ kind: 'cfg', title: 'money', data: { budgets: b } }); w.remove(); money(); } catch (e) { toast(errm(e)); } };
    };
    app.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = async function () { if (!confirm('نحذف الحركة؟')) return; await del(RID(b.dataset.del)); money(); }; });
    app.querySelectorAll('[data-pay]').forEach(function (b) { b.onclick = async function () { var d = debts.filter(function (x) { return x.id === RID(b.dataset.pay); })[0]; var v = +prompt('شكد انرجع / دفعت؟', (+d.data.amount || 0) - (+d.data.paid || 0)); if (!v) return; var paid = (+d.data.paid || 0) + v; await upd(d.id, { data: Object.assign({}, d.data, { paid: paid }), done: paid >= +d.data.amount }); try { await ins({ kind: 'fin', title: d.title, at: new Date().toISOString(), data: { type: d.data.dir === 'owe' ? 'pay' : 'rcv', amount: v, cat: 'debt', debt: d.id } }); } catch (_) {} money(); }; });
    if ($('csv')) $('csv').onclick = function () { var csv = 'التاريخ,النوع,الباب,الوصف,المبلغ\n' + cur.map(function (r) { return [dStr(r.at), (FT[r.data.type] || FT.out)[1], r.data.cat || '', '"' + String(r.title || '').replace(/"/g, '""') + '"', r.data.amount].join(','); }).join('\n'); var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'حساباتي-' + mk + '.csv'; a.click(); };
  }
  function waNum(p) { p = String(p || '').replace(/\D/g, ''); return p.startsWith('0') ? '964' + p.slice(1) : p; }
  function addFin(type) {
    var C = (FT[type] || FT.out)[2], first = Object.keys(C)[0];
    var w = sheet('<h3 style="margin:0 0 6px">' + FT[type][0] + ' ' + FT[type][1] + '</h3><label class="l">المبلغ (د.ع)</label><input class="in" id="fa" type="number" inputmode="numeric" style="font-size:22px">' +
      '<div class="cat" data-c>' + Object.keys(C).map(function (k) { return '<button type="button" data-v="' + k + '" class="' + (k === first ? 'on' : '') + '"><b>' + C[k][0] + '</b>' + C[k][1] + '</button>'; }).join('') + '</div>' +
      '<label class="l">ملاحظة</label><input class="in" id="fn" maxlength="100"><label class="l">التاريخ</label><input class="in" id="fd" type="date" value="' + todayKey() + '"><label class="chk"><input type="checkbox" id="fr"> 🔁 يتكرر كل شهر (إيجار، قسط، راتب)</label><button class="btn" id="fgo">حفظ</button>');
    chipsPick(w, 'data-c');
    w.querySelector('#fgo').onclick = async function () {
      var a = +w.querySelector('#fa').value; if (!a) return toast('اكتب المبلغ');
      var cat = chipVal(w, 'data-c');
      try { await ins({ kind: 'fin', title: w.querySelector('#fn').value.trim() || C[cat][1], at: new Date(w.querySelector('#fd').value + 'T12:00:00+03:00').toISOString(), data: { type: type, amount: a, cat: cat }, repeat: w.querySelector('#fr').checked ? 'monthly' : 'none' }); w.remove(); money(); } catch (e) { toast(errm(e)); }
    };
  }
  function addDebt(dir) {
    dir = dir === 'owe' ? 'owe' : 'owed';
    var w = sheet('<h3 style="margin:0 0 6px">' + (dir === 'owe' ? '🔴 دين علي' : '🟢 دين إلي') + '</h3><div class="chips" data-k><button data-v="owed"' + (dir === 'owed' ? ' class="on"' : '') + '>🟢 إلي عنده</button><button data-v="owe"' + (dir === 'owe' ? ' class="on"' : '') + '>🔴 علي إله</button></div><label class="l">الاسم</label><input class="in" id="dn" maxlength="60"><label class="l">المبلغ</label><input class="in" id="da" type="number">' +
      '<label class="l">يرجع بتاريخ (اختياري)</label><input class="in" id="dd" type="date"><label class="l">رقمه (للتذكير بالواتساب، اختياري)</label><input class="in" id="dp" inputmode="tel"><button class="btn" id="dgo">حفظ</button>');
    chipsPick(w, 'data-k');
    w.querySelector('#dgo').onclick = async function () {
      var n = w.querySelector('#dn').value.trim(), a = +w.querySelector('#da').value; if (!n || !a) return toast('اكتب الاسم والمبلغ');
      var dd = w.querySelector('#dd').value;
      try { await ins({ kind: 'debt', title: n, at: dd ? new Date(dd + 'T10:00:00+03:00').toISOString() : null, data: { dir: chipVal(w, 'data-k'), amount: a, paid: 0, phone: w.querySelector('#dp').value.trim() } }); if (dd) await ins({ kind: 'appt', title: '🤝 موعد إرجاع دين: ' + n, at: new Date(dd + 'T10:00:00+03:00').toISOString(), data: { icon: '🤝' }, remind_min: 1440 }); w.remove(); money(); } catch (e) { toast(errm(e)); }
    };
  }

  // ================= الأهداف =================
  async function goals() {
    $('ttl').textContent = '🎯 أهدافي';
    var gs = []; try { gs = await q('goal', function (r) { return r.eq('owner', ME.id).order('created_at'); }); } catch (_) {}
    app.innerHTML = gs.map(function (g) {
      var p = Math.min(100, (+g.data.saved || 0) / (+g.data.target || 1) * 100), left = (+g.data.target || 0) - (+g.data.saved || 0);
      return '<div class="card"><div class="row" style="border:0;padding:0"><b class="t" style="font-size:15px">' + esc(g.data.icon || '🎯') + ' ' + esc(g.title) + '</b><button class="pill l" data-del="' + g.id + '">🗑️</button></div><div class="mu">' + (p >= 100 ? '✅ تحقق! 🎉' : 'جمعت ' + f(g.data.saved) + ' من ' + f(g.data.target)) + '</div><div class="bar"><i style="width:' + p + '%"></i></div>' +
        (p < 100 && g.data.monthly ? '<div class="mu">إذا توفر ' + f(g.data.monthly) + ' بالشهر تخلص بعد ' + Math.ceil(left / g.data.monthly) + ' شهر</div>' : '') + (p < 100 ? '<button class="btn l" data-add="' + g.id + '">➕ ضيف فلوس</button>' : '') + '</div>';
    }).join('') || '<div class="card mu" style="text-align:center">سوّي هدف مثل «🚗 سيارة» أو «🕋 عمرة» وتابع شكد جمعت.</div>';
    app.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = async function () { if (!confirm('نحذف الهدف؟')) return; await del(RID(b.dataset.del)); goals(); }; });
    app.querySelectorAll('[data-add]').forEach(function (b) { b.onclick = async function () { var g = gs.filter(function (x) { return x.id === RID(b.dataset.add); })[0]; var v = +prompt('شكد تضيف؟'); if (!v) return; await upd(g.id, { data: Object.assign({}, g.data, { saved: (+g.data.saved || 0) + v }) }); goals(); }; });
    fab(function () {
      var w = sheet('<h3 style="margin:0 0 6px">🎯 هدف جديد</h3><label class="l">الهدف</label><input class="in" id="gn" placeholder="سيارة" maxlength="60"><div class="chips" data-k style="margin-top:8px">' + ['🎯', '🚗', '🏠', '🕋', '📱', '💍', '✈️', '🎓'].map(function (i, k) { return '<button data-v="' + i + '" class="' + (k ? '' : 'on') + '">' + i + '</button>'; }).join('') + '</div>' +
        '<div class="two"><div><label class="l">المبلغ المطلوب</label><input class="in" id="gt" type="number"></div><div><label class="l">جمعت لحد هسة</label><input class="in" id="gs" type="number" value="0"></div></div><label class="l">كم توفر بالشهر (اختياري)</label><input class="in" id="gm" type="number"><button class="btn" id="ggo">حفظ</button>');
      chipsPick(w, 'data-k');
      w.querySelector('#ggo').onclick = async function () { var n = w.querySelector('#gn').value.trim(), t = +w.querySelector('#gt').value; if (!n || !t) return toast('اكتب الهدف والمبلغ'); try { await ins({ kind: 'goal', title: n, data: { icon: chipVal(w, 'data-k'), target: t, saved: +w.querySelector('#gs').value || 0, monthly: +w.querySelector('#gm').value || 0 } }); w.remove(); goals(); } catch (e) { toast(errm(e)); } };
    });
  }

  // ================= أوقات الصلاة والمناسبات =================
  function prayerTimes(date, lat, lng, tz) {
    var d2r = Math.PI / 180, r2d = 180 / Math.PI;
    var jd = date / 864e5 + 2440587.5, D = jd - 2451545.0;
    var g = (357.529 + 0.98560028 * D) % 360, q = (280.459 + 0.98564736 * D) % 360;
    var L = (q + 1.915 * Math.sin(g * d2r) + 0.020 * Math.sin(2 * g * d2r)) % 360, e = 23.439 - 0.00000036 * D;
    var RA = Math.atan2(Math.cos(e * d2r) * Math.sin(L * d2r), Math.cos(L * d2r)) * r2d / 15; RA = (RA + 24) % 24;
    var decl = Math.asin(Math.sin(e * d2r) * Math.sin(L * d2r)) * r2d, EqT = q / 15 - RA; EqT = ((EqT + 12) % 24 + 24) % 24 - 12;
    var noon = 12 + tz - lng / 15 - EqT;
    var T = function (a) { return Math.acos((-Math.sin(a * d2r) - Math.sin(lat * d2r) * Math.sin(decl * d2r)) / (Math.cos(lat * d2r) * Math.cos(decl * d2r))) * r2d / 15; };
    var asrA = -Math.atan(1 / (1 + Math.tan(Math.abs(lat - decl) * d2r))) * r2d;
    var fmt = function (h) { h = (h + 24) % 24; var m = Math.round(h * 60); return ('0' + Math.floor(m / 60) % 24).slice(-2) + ':' + ('0' + m % 60).slice(-2); };
    return { fajr: fmt(noon - T(18)), sunrise: fmt(noon - T(0.833)), dhuhr: fmt(noon + 0.03), asr: fmt(noon + T(asrA)), maghrib: fmt(noon + T(4)), isha: fmt(noon + T(14)) };
  }
  var OCC = [[1, 1, 'رأس السنة الهجرية'], [1, 10, 'عاشوراء'], [2, 20, 'الأربعين'], [3, 12, 'المولد النبوي (12)'], [3, 17, 'المولد النبوي (17)'], [7, 13, 'ولادة الإمام علي (ع)'], [7, 27, 'المبعث النبوي'], [8, 15, 'النصف من شعبان'], [9, 1, 'بداية رمضان'], [9, 19, 'ليلة القدر (19)'], [9, 21, 'ليلة القدر (21)'], [9, 23, 'ليلة القدر (23)'], [10, 1, 'عيد الفطر'], [12, 9, 'يوم عرفة'], [12, 10, 'عيد الأضحى'], [12, 18, 'عيد الغدير']];
  async function prayer() {
    $('ttl').textContent = '🕌 الصلاة والمناسبات'; fab(null);
    var loc = null; try { loc = JSON.parse(localStorage.getItem('ha_diary_loc') || 'null'); } catch (_) {}
    var lat = loc ? loc[0] : 33.3152, lng = loc ? loc[1] : 44.3661;
    var t = prayerTimes(Date.now(), lat, lng, 3), N = { fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
    var nowT = tStr(Date.now()), next = Object.keys(t).filter(function (k) { return k !== 'sunrise' && t[k] > nowT; })[0] || 'fajr';
    var hij = ''; try { hij = new Intl.DateTimeFormat('ar-IQ-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()); } catch (_) {}
    var occ = [];
    try {
      var fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric' });
      for (var i = 0; i < 120; i++) { var d = new Date(Date.now() + i * 864e5), p = fmt.formatToParts(d), mm = +p.filter(function (x) { return x.type === 'month'; })[0].value, dd = +p.filter(function (x) { return x.type === 'day'; })[0].value; OCC.forEach(function (o) { if (o[0] === mm && o[1] === dd) occ.push({ d: d, n: o[2] }); }); }
    } catch (_) {}
    app.innerHTML = '<div class="card" style="text-align:center"><div class="mu">' + esc(hij) + ' · ' + (loc ? 'موقعك' : 'بغداد') + '</div><div class="big" style="font-size:22px">الصلاة الجاية: ' + N[next] + ' ' + t[next] + '</div></div><div class="card">' +
      Object.keys(t).map(function (k) { return '<div class="row"><span class="t">' + N[k] + '</span><b style="' + (k === next ? 'color:#078a63' : '') + '">' + t[k] + '</b></div>'; }).join('') + '</div><button class="btn l" id="myloc">📍 احسبها على موقعي</button>' +
      '<div class="sec">📿 المناسبات الجاية</div><div class="card">' + (occ.map(function (o) { var k = daysTo(o.d); return '<div class="row"><span class="t">' + esc(o.n) + '<small>' + nice(o.d) + '</small></span><span class="tag ' + (k <= 7 ? 'w' : '') + '">' + (k ? 'بعد ' + k + ' يوم' : 'اليوم') + '</span></div>'; }).join('') || '<div class="mu">—</div>') + '</div><div class="mu" style="text-align:center">التواريخ الهجرية تقريبية وممكن تختلف يوم حسب رؤية الهلال.</div>';
    $('myloc').onclick = function () { if (!navigator.geolocation) return; navigator.geolocation.getCurrentPosition(function (p) { localStorage.setItem('ha_diary_loc', JSON.stringify([p.coords.latitude, p.coords.longitude])); prayer(); }, function () { toast('ما كدرنا نجيب موقعك'); }); };
  }

  // ================= صفحة المجموعة =================
  var GAMES = [['ludo', '🎲', 'لودو'], ['domino', '🁫', 'دومينو'], ['chess', '♟️', 'شطرنج'], ['dama', '⚫', 'دامة'], ['tic-tac-toe', '❌', 'XO'], ['backgammon', '🎯', 'طاولة']];
  var CTABS = [['chat', '💬 الدردشة'], ['cal', '📅 التقويم'], ['shop', '🛒 القائمة'], ['tasks', '✅ المهام'], ['polls', '📊 تصويت'], ['tt', '📚 الجدول'], ['album', '🖼️ الألبوم'], ['where', '📍 وين صاروا'], ['members', '👥 الأعضاء']];
  var G = null;
  async function circle(id, tab) {
    try { G = await rpc('ha_circle_get', { p_id: id }); } catch (e) { app.innerHTML = '<div class="card">' + esc(errm(e)) + '</div>'; return; }
    if (G.error) { app.innerHTML = '<div class="card">' + esc(G.error) + '</div>'; return; }
    if (!CIRCLES.length) { try { CIRCLES = (await rpc('ha_circles_mine')).circles || []; } catch (_) {} }
    $('ttl').textContent = G.icon + ' ' + G.name; fab(null);
    tab = tab || 'chat';
    var act = G.members.filter(function (m) { return m.status === 'active'; });
    app.innerHTML = '<div class="chm"><div class="avs">' + act.slice(0, 6).map(function (m) { return '<span>' + (m.avatar ? '<img src="' + esc(m.avatar) + '">' : esc((m.name || '?').slice(0, 1))) + '</span>'; }).join('') + '</div><span>👥 ' + act.length + ' · ' + ({ owner: '👑 صاحبها', edit: '✏️ تعدّل', view: '👁️ تشوف' })[G.role] + '</span></div>' +
      '<div class="ctabs">' + CTABS.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div class="shr"><span>➕</span><button data-s="appt">📅 موعد</button><button data-s="game" class="g">🎮 غرفة لعبة</button><button data-s="task">✅ مهمة</button><button data-s="shop">🛒 غرض</button><button data-s="poll">📊 تصويت</button>' +
      '<button data-s="loc">📍 موقعي</button><button data-s="league">🏆 دوري</button><button data-s="sos" class="sos">🆘 طوارئ</button></div><div id="ctab"></div>';
    app.querySelectorAll('[data-t]').forEach(function (b) { b.onclick = function () { location.hash = 'c=' + id + '&t=' + b.dataset.t; }; });
    app.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { shareAct(b.dataset.s); }; });
    ({ chat: cChat, cal: function () { appts(id); }, shop: cShop, tasks: cTasks, polls: cPolls, tt: cTT, album: cAlbum, where: cWhere, members: cMembers })[tab]();
  }
  function cChat() { $('ctab').innerHTML = G.chat_id ? '<iframe class="chat" src="messages.html?c=' + G.chat_id + '&embed=1&bubble=1" allow="microphone;camera"></iframe><a class="btn l" href="messages.html?c=' + G.chat_id + '">فتح بالرسائل (صوت، صور، مكالمة)</a>' : '<div class="card mu">ماكو دردشة</div>'; }
  async function cShop() {
    var it = []; try { it = await q('shop', function (r) { return r.contains('circles', [G.id]).order('done').order('created_at', { ascending: false }).limit(200); }); } catch (_) {}
    $('ctab').innerHTML = '<div class="card"><div class="two" style="align-items:center"><input class="in" id="si" placeholder="ضيف غرض…" style="margin:0"><button class="btn s" id="sa" style="flex:none">➕</button></div>' +
      (it.map(function (x) { return '<div class="chk ' + (x.done ? 'dn' : '') + '" data-x="' + x.id + '"><i>' + (x.done ? '✓' : '') + '</i><span>' + esc(x.title) + '</span><small class="mu" style="margin-inline-start:auto">' + esc(memberName(x.owner)) + '</small></div>'; }).join('') || '<div class="mu" style="margin-top:8px">القائمة فارغة</div>') + '</div>' + (it.some(function (x) { return x.done; }) ? '<button class="btn l" id="sc">🧹 امسح الي انشرت</button>' : '');
    var add = async function () { var v = $('si').value.trim(); if (!v) return; try { await rpc('ha_circle_post', { p_id: G.id, p_kind: 'shop', p_title: v, p_data: {}, p_at: null }); cShop(); } catch (e) { toast(errm(e)); } };
    $('sa').onclick = add; $('si').onkeydown = function (e) { if (e.key === 'Enter') add(); };
    $('ctab').querySelectorAll('[data-x]').forEach(function (c) { c.onclick = async function () { try { await rpc('ha_circle_toggle', { p_item: RID(c.dataset.x) }); cShop(); } catch (e) { toast(errm(e)); } }; });
    var sc = $('sc'); if (sc) sc.onclick = async function () { for (var i = 0; i < it.length; i++) if (it[i].done && it[i].owner === ME.id) await del(it[i].id).catch(function () {}); cShop(); };
  }
  function memberName(uid) { var m = (G.members || []).filter(function (x) { return x.user_id === uid; })[0]; return m ? m.name : ''; }
  async function cTasks() {
    var it = []; try { it = await q('task', function (r) { return r.contains('circles', [G.id]).order('done').order('created_at', { ascending: false }).limit(200); }); } catch (_) {}
    var act = G.members.filter(function (m) { return m.status === 'active'; }).sort(function (a, b) { return b.stars - a.stars; });
    $('ctab').innerHTML = '<div class="card"><b style="font-size:13px">⭐ النجوم</b>' + act.map(function (m, i) { return '<div class="row"><span class="t">' + (i === 0 && m.stars ? '🥇 ' : '') + esc(m.name) + '</span><b>' + m.stars + ' ⭐</b></div>'; }).join('') +
      '<div class="mu" style="margin-top:6px">🎁 المكافأة: ' + esc(G.reward || 'ما محددة') + '</div>' + (G.role !== 'view' ? '<div class="two"><button class="btn l" id="rw">🎁 حدد المكافأة</button><button class="btn l" id="rz">🔄 صفّر النجوم</button></div>' : '') + '</div>' +
      '<div class="card">' + (it.map(function (x) { var a = x.data.assignee ? memberName(x.data.assignee) : ''; return '<div class="chk ' + (x.done ? 'dn' : '') + '" data-x="' + x.id + '"><i>' + (x.done ? '✓' : '') + '</i><span>' + esc(x.title) + (a ? ' — ' + esc(a) : '') + '</span><b style="margin-inline-start:auto;font-size:12px">' + (x.data.stars || 1) + ' ⭐</b></div>'; }).join('') || '<div class="mu">ماكو مهام</div>') + '</div>';
    $('ctab').querySelectorAll('[data-x]').forEach(function (c) { c.onclick = async function () { try { await rpc('ha_circle_toggle', { p_item: RID(c.dataset.x) }); circle(G.id, 'tasks'); } catch (e) { toast(errm(e)); } }; });
    var rw = $('rw'); if (rw) rw.onclick = async function () { var v = prompt('شنو المكافأة؟ (مثلاً: أول واحد يوصل 20 ⭐ ياخذ طلعة)', G.reward || ''); if (v == null) return; await rpc('ha_circle_set_reward', { p_id: G.id, p_reward: v }); circle(G.id, 'tasks'); };
    var rz = $('rz'); if (rz) rz.onclick = async function () { if (!confirm('نصفّر نجوم الكل؟')) return; await rpc('ha_circle_reset_stars', { p_id: G.id }); circle(G.id, 'tasks'); };
  }
  async function cPolls() {
    var it = []; try { it = await q('poll', function (r) { return r.contains('circles', [G.id]).order('created_at', { ascending: false }).limit(30); }); } catch (_) {}
    $('ctab').innerHTML = it.map(function (p) {
      var votes = p.data.votes || {}, n = Object.keys(votes).length, mine = votes[ME.id];
      return '<div class="card"><b style="font-size:14px">📊 ' + esc(p.title) + '</b><div class="mu">' + esc(memberName(p.owner)) + ' · ' + n + ' صوت</div>' + (p.data.options || []).map(function (o, i) { var c = Object.keys(votes).filter(function (k) { return votes[k] === i; }).length; return '<div class="chk ' + (mine === i ? 'dn' : '') + '" data-p="' + p.id + '" data-o="' + i + '"><i>' + (mine === i ? '✓' : '') + '</i><span style="flex:1">' + esc(o) + '<div class="bar"><i style="width:' + (n ? c / n * 100 : 0) + '%"></i></div></span><b>' + c + '</b></div>'; }).join('') + '</div>';
    }).join('') || '<div class="card mu" style="text-align:center">ماكو تصويت. دوس «📊 تصويت» فوك.</div>';
    $('ctab').querySelectorAll('[data-p]').forEach(function (c) { c.onclick = async function () { try { await rpc('ha_circle_vote', { p_item: RID(c.dataset.p), p_option: +c.dataset.o }); cPolls(); } catch (e) { toast(errm(e)); } }; });
  }
  var TD = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
  async function cTT() {
    var it = []; try { it = await q('timetable', function (r) { return r.contains('circles', [G.id]).order('created_at'); }); } catch (_) {}
    var edit = G.role !== 'view';
    var exams = []; try { exams = await q('appt', function (r) { return r.contains('circles', [G.id]).gte('at', new Date().toISOString()).order('at').limit(20); }); } catch (_) {}
    exams = exams.filter(function (a) { return a.data.sub === 'exam'; });
    var h = exams.length ? '<div class="card" style="text-align:center;background:#fffbeb"><div class="mu">📝 ' + esc(exams[0].title) + ' بعد</div><div class="cd">' + Math.max(0, daysTo(exams[0].at)) + ' يوم</div><div class="mu">' + DN[new Date(exams[0].at).getDay()] + ' ' + nice(exams[0].at) + '</div></div>' : '';
    h += it.map(function (t) {
      var g = t.data.grid || {}, P = +t.data.periods || 6;
      var today = TD.indexOf(DN[new Date().getDay()]);
      return '<div class="card" data-tt="' + t.id + '"><div class="row" style="border:0;padding:0"><b class="t" style="font-size:14px">📚 جدول ' + esc(t.title) + '</b>' + (edit ? '<button class="pill" data-save>💾</button><button class="pill l" data-del>🗑️</button>' : '') + '</div>' +
        (today >= 0 ? '<div class="mu">اليوم: ' + esc((g[today] || []).filter(Boolean).join('، ') || '—') + '</div>' : '') +
        '<div class="tt" style="margin-top:6px"><div class="h"></div>' + TD.map(function (d) { return '<div class="h">' + d.replace('ال', '') + '</div>'; }).join('') +
        Array.from({ length: P }, function (_, p) { return '<div class="h">' + (p + 1) + '</div>' + TD.map(function (_, d) { var v = (g[d] || [])[p] || ''; return edit ? '<input data-d="' + d + '" data-p="' + p + '" value="' + esc(v) + '">' : '<div>' + esc(v) + '</div>'; }).join(''); }).join('') + '</div></div>';
    }).join('');
    if (edit) h += '<button class="btn l" id="ntt">➕ جدول جديد (لابن أو بنت)</button><button class="btn l" id="nex">📝 ضيف امتحان</button>';
    if (!it.length && !edit) h += '<div class="card mu" style="text-align:center">ماكو جدول بعد.</div>';
    $('ctab').innerHTML = h;
    $('ctab').querySelectorAll('[data-tt]').forEach(function (c) {
      var t = it.filter(function (x) { return x.id === RID(c.dataset.tt); })[0];
      var sv = c.querySelector('[data-save]'); if (sv) sv.onclick = async function () { var g = {}; c.querySelectorAll('input[data-d]').forEach(function (i) { (g[i.dataset.d] = g[i.dataset.d] || [])[+i.dataset.p] = i.value.trim(); }); try { await upd(t.id, { data: Object.assign({}, t.data, { grid: g }) }); toast('✅ انحفظ الجدول'); } catch (e) { toast(errm(e)); } };
      var dl = c.querySelector('[data-del]'); if (dl) dl.onclick = async function () { if (!confirm('نحذف الجدول؟')) return; await del(t.id).catch(function (e) { toast(errm(e)); }); cTT(); };
    });
    var n = $('ntt'); if (n) n.onclick = async function () { var nm = prompt('جدول منو؟ (مثلاً: علي)'); if (!nm) return; try { await ins({ kind: 'timetable', title: nm, data: { grid: {}, periods: 6 }, circles: [G.id], can_edit: true }); cTT(); } catch (e) { toast(errm(e)); } };
    var ne = $('nex'); if (ne) ne.onclick = function () { addAppt(G.id); setTimeout(function () { var b = document.querySelector('.hb-sheet [data-sub] [data-v="exam"]'); if (b) b.click(); }, 50); };
  }
  async function cAlbum() {
    var ps = []; try { ps = await rpc('ha_circle_album', { p_id: G.id }); } catch (_) {}
    $('ctab').innerHTML = ps.length ? '<div class="card"><div class="alb">' + ps.map(function (p, i) { return '<img data-i="' + i + '" alt="">'; }).join('') + '</div></div>' : '<div class="card mu" style="text-align:center">الصور الي تنرسل بدردشة المجموعة تطلع هنا. 📸</div>';
    ps.forEach(function (p, i) { db.storage.from('ha-chat').createSignedUrl(p.path, 3600).then(function (r) { var im = $('ctab').querySelector('[data-i="' + i + '"]'); if (im && r.data) { im.src = r.data.signedUrl; im.onclick = function () { window.open(r.data.signedUrl, '_blank'); }; } }); });
  }
  function ago(t) { var m = Math.round((Date.now() - new Date(t)) / 6e4); return m < 1 ? 'هسة' : m < 60 ? 'قبل ' + m + ' دقيقة' : m < 1440 ? 'قبل ' + Math.round(m / 60) + ' ساعة' : 'قبل ' + Math.round(m / 1440) + ' يوم'; }
  function cWhere() {
    var me = G.members.filter(function (m) { return m.user_id === ME.id; })[0] || {};
    $('ctab').innerHTML = '<div class="card"><label class="chk"><input type="checkbox" id="sl"' + (me.share_loc ? ' checked' : '') + '> 📍 شارك موقعي ويا هاي المجموعة</label><div class="mu">يتحدث من تفتح التطبيق. تكدر تطفيه بأي وقت.</div></div><div class="card">' +
      G.members.filter(function (m) { return m.status === 'active' && m.user_id !== ME.id; }).map(function (m) { return '<div class="row"><span class="t">' + esc(m.name) + '<small>' + (m.loc ? ago(m.loc.at) : m.share_loc ? 'بعد ما وصل موقع' : 'ما مشارك موقعه') + '</small></span>' + (m.loc ? '<a class="pill" target="_blank" href="https://www.openstreetmap.org/?mlat=' + m.loc.lat + '&mlon=' + m.loc.lng + '#map=17/' + m.loc.lat + '/' + m.loc.lng + '">🗺️ الخريطة</a>' : '') + '</div>'; }).join('') + '</div>';
    $('sl').onchange = async function () { try { await rpc('ha_circle_share_loc', { p_id: G.id, p_on: this.checked }); if (this.checked) { locTimer = 0; CIRCLES = [{ id: G.id }]; shareLocTick(); } toast('✅'); } catch (e) { toast(errm(e)); } };
  }
  function cMembers() {
    var own = G.role === 'owner', inv = G.role !== 'view';
    $('ctab').innerHTML = (inv ? '<button class="btn" id="minv">📨 ادعُ ناس</button>' + (G.code ? '<button class="btn l" id="mcode">🔗 كود المجموعة ' + esc(G.code) + '</button>' : '') : '') +
      '<div class="card">' + G.members.map(function (m) {
        return '<div class="row"><span class="t">' + (m.role === 'owner' ? '👑 ' : '') + esc(m.name) + '<small>@' + esc(m.username || '') + ' · ' + (m.status === 'invited' ? '⏳ مدعو' : m.role === 'edit' ? '✏️ يشوف ويعدّل' : m.role === 'view' ? '👁️ يشوف بس' : 'صاحب المجموعة') + (m.birthday ? ' · 🎂 ' + m.birthday.split('-').reverse().join('/') : '') + '</small></span>' +
          (own && m.role !== 'owner' ? '<button class="pill l" data-role="' + m.user_id + '">' + (m.role === 'edit' ? '👁️' : '✏️') + '</button><button class="pill l" data-rm="' + m.user_id + '">✖</button>' : '') +
          (m.user_id !== ME.id && m.status === 'active' ? '<a class="pill l" href="messages.html?to=' + m.user_id + '">💬</a>' : '') + '</div>';
      }).join('') + '</div>' + (G.role !== 'owner' ? '<button class="btn r" id="leave">🚪 اطلع من المجموعة</button>' : '');
    var mi = $('minv'); if (mi) mi.onclick = inviteSheet;
    var mc = $('mcode'); if (mc) mc.onclick = function () { H.invite({ code: G.code, name: G.name, title: G.icon + ' كود «' + G.name + '»', sub: 'الي ينضم بالكود يصير «يشوف بس»، وتكدر تغيّرها بعدين', msg: 'هلا 👋 انضم لمجموعة ' + G.icon + ' «' + G.name + '» بدفتري على تطبيق HA Marketing:\n{play}\nكود المجموعة: ' + G.code + '\n' + H.SITE + 'j.html?c=' + G.code, noPrint: true }); };
    $('ctab').querySelectorAll('[data-role]').forEach(function (b) { b.onclick = async function () { var m = G.members.filter(function (x) { return x.user_id === b.dataset.role; })[0]; await rpc('ha_circle_member_set', { p_id: G.id, p_user: m.user_id, p_role: m.role === 'edit' ? 'view' : 'edit', p_remove: false }); circle(G.id, 'members'); }; });
    $('ctab').querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = async function () { if (!confirm('نشيله من المجموعة؟')) return; await rpc('ha_circle_member_set', { p_id: G.id, p_user: b.dataset.rm, p_role: null, p_remove: true }); circle(G.id, 'members'); }; });
    var lv = $('leave'); if (lv) lv.onclick = async function () { if (!confirm('تطلع من المجموعة؟')) return; await rpc('ha_circle_member_set', { p_id: G.id, p_user: ME.id, p_role: null, p_remove: true }); location.hash = ''; };
  }
  function inviteSheet() {
    var w = sheet('<h3 style="margin:0 0 6px">📨 دعوة لـ«' + esc(G.name) + '»</h3><label class="l">يوزرات أو أرقام (كل واحد بسطر)</label><textarea class="in" id="iu" rows="3" placeholder="@ali_2012&#10;07701234567" dir="ltr"></textarea>' +
      '<label class="l">الصلاحية</label><div class="chips" data-r><button data-v="view" class="on">👁️ يشوف بس</button><button data-v="edit">✏️ يشوف ويعدّل</button></div>' +
      '<label class="l">رسالة الدعوة</label><textarea class="in" id="im" rows="3">هلا 🌸 سوّيت إلنا دفتر مشترك للمواعيد والقائمة والجدول، انضموا</textarea><button class="btn" id="igo">📨 أرسل الدعوة</button><div class="mu" style="text-align:center">توصلهم إشعار ورسالة بالتطبيق. الي ما عنده التطبيق دزله «🔗 كود المجموعة».</div>');
    chipsPick(w, 'data-r');
    w.querySelector('#igo').onclick = async function () {
      var us = w.querySelector('#iu').value.split(/[\n,،]+/).map(function (x) { return x.trim(); }).filter(Boolean); if (!us.length) return toast('اكتب يوزر أو رقم');
      try { var r = await rpc('ha_circle_invite', { p_id: G.id, p_users: us, p_role: chipVal(w, 'data-r'), p_message: w.querySelector('#im').value }); w.remove(); toast('✅ انبعثت لـ' + r.sent + (r.not_found && r.not_found.length ? ' · ما لكينا: ' + r.not_found.join('، ') : '')); circle(G.id, 'members'); } catch (e) { toast(errm(e)); }
    };
  }
  function shareAct(k) {
    if (k === 'appt') return addAppt(G.id);
    if (k === 'sos') return sos();
    if (k === 'league') { location.href = 'friend-leagues.html'; return; }
    if (k === 'game') {
      var w = sheet('<h3 style="margin:0 0 6px">🎮 غرفة لعبة</h3><div class="mu">تنفتح الغرفة وتطلع بطاقة «ادخل اللعبة» بدردشة المجموعة.</div><div class="share" style="margin-top:8px">' + GAMES.map(function (g) { return '<button data-g="' + g[0] + '" class="g"><b>' + g[1] + '</b>' + g[2] + '</button>'; }).join('') + '</div>');
      w.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { location.href = b.dataset.g + '.html?chat=' + G.chat_id; }; });
      return;
    }
    if (k === 'loc') {
      if (!navigator.geolocation) return toast('الموقع ما متوفر');
      navigator.geolocation.getCurrentPosition(async function (p) {
        var lat = p.coords.latitude, lng = p.coords.longitude;
        try { await rpc('ha_circle_loc_set', { p_lat: lat, p_lng: lng }); await db.rpc('ha_chat_send', { conv: G.chat_id, p_kind: 'location', p_body: null, p_meta: { lat: lat, lng: lng } }); toast('📍 انرسل موقعك للمجموعة'); } catch (e) { toast(errm(e)); }
      }, function () { toast('ما كدرنا نجيب موقعك'); }, { enableHighAccuracy: true, timeout: 8000 });
      return;
    }
    if (G.role === 'view' && k !== 'shop') return toast('صلاحيتك «تشوف بس»');
    var act = G.members.filter(function (m) { return m.status === 'active'; });
    var body = k === 'shop' ? '<label class="l">الغرض</label><input class="in" id="xt" placeholder="حليب">'
      : k === 'task' ? '<label class="l">المهمة</label><input class="in" id="xt" placeholder="رتّب غرفتك"><label class="l">لمنو؟</label><div class="chips" data-a>' + act.map(function (m, i) { return '<button data-v="' + m.user_id + '" class="' + (i ? '' : 'on') + '">' + esc(m.name) + '</button>'; }).join('') + '</div><label class="l">كم نجمة ⭐</label><input class="in" id="xs" type="number" value="1" min="1" max="100">'
      : '<label class="l">السؤال</label><input class="in" id="xt" placeholder="وين نطلع الجمعة؟"><label class="l">الخيارات (كل خيار بسطر)</label><textarea class="in" id="xo" rows="4">مطعم\nمتنزه\nملعب</textarea>';
    var w2 = sheet('<h3 style="margin:0 0 6px">' + { shop: '🛒 غرض للقائمة', task: '✅ مهمة', poll: '📊 تصويت' }[k] + '</h3>' + body + '<button class="btn" id="xgo">حفظ وأرسل للمجموعة</button>');
    chipsPick(w2, 'data-a');
    w2.querySelector('#xgo').onclick = async function () {
      var t = w2.querySelector('#xt').value.trim(); if (!t) return toast('اكتب شي');
      var data = {}; if (k === 'task') { data.assignee = chipVal(w2, 'data-a'); data.stars = +w2.querySelector('#xs').value || 1; }
      if (k === 'poll') { data.options = w2.querySelector('#xo').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 8); if (data.options.length < 2) return toast('خيارين على الأقل'); data.votes = {}; }
      try { await rpc('ha_circle_post', { p_id: G.id, p_kind: k, p_title: t, p_data: data, p_at: null }); w2.remove(); circle(G.id, k === 'shop' ? 'shop' : k === 'task' ? 'tasks' : 'polls'); } catch (e) { toast(errm(e)); }
    };
  }

  // ================= التوجيه =================
  async function route() {
    closeSheets();
    var hsh = location.hash.replace(/^#/, ''), p = new URLSearchParams(hsh.indexOf('=') >= 0 ? hsh : '');
    $('back').setAttribute('href', hsh ? '#' : 'index.html');
    window.scrollTo(0, 0);
    if (p.get('c')) return circle(p.get('c'), p.get('t'));
    var v = hsh.split('&')[0];
    if (!CIRCLES.length && ['appts', 'notes'].indexOf(v) >= 0) { try { CIRCLES = (await rpc('ha_circles_mine')).circles || []; } catch (_) {} }
    ({ health: health, appts: function () { appts(); }, meds: meds, notes: notes, money: money, goals: goals, prayer: prayer, invites: home })[v] ? ({ health: health, appts: function () { appts(); }, meds: meds, notes: notes, money: money, goals: goals, prayer: prayer, invites: home })[v]() : home();
  }
  // اشتراك دفتري (مثل متجري ومولدتي): الكتابة تحتاج اشتراك، أو مجموعة صاحبها مفعّل
  async function plan() {
    var S; try { S = await rpc('ha_app_state', { p_app: 'diary' }); } catch (_) { return; }
    if (!S || S.error || S.free) return;
    var b = $('dPlan'); if (!b) { b = document.createElement('div'); b.id = 'dPlan'; app.parentNode.insertBefore(b, app); }
    var days = S.expires_at ? Math.ceil((new Date(S.expires_at) - Date.now()) / 864e5) : 0, go = '<a class="pill" href="app-activate.html?app=diary">';
    if (S.active) { if (days > 3) { b.remove(); return; } b.className = 'dplan w'; b.innerHTML = '<span>⏰ اشتراك دفتري يخلص بعد ' + Math.max(0, days) + ' يوم</span>' + go + '🔁 جدّد</a>'; return; }
    if (S.trial_available && !S.expires_at) { var cm = []; try { cm = (await rpc('ha_circles_mine')).circles || []; } catch (_) {} if (!cm.length) { location.replace('app-activate.html?app=diary'); return; } }
    if (S.trial_available) { b.className = 'dplan t'; b.innerHTML = '<span>🎁 فعّل دفتري وجرّبه ' + S.trial_days + ' يوم مجاناً</span>' + go + 'شوف</a>'; return; }
    b.className = 'dplan x'; b.innerHTML = '<span>🔒 ' + (S.expires_at ? 'اشتراك دفتري خلص. تكدر تشوف بياناتك بس' : 'دفتري يحتاج تفعيل من رصيدك') + '</span>' + go + '💳 فعّل</a>';
  }
  (async function () {
    var u = await H.me(); if (!u) return;
    ME = { id: u.id, name: (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || '' };
    offlineInit(); plan();
    var jc = new URLSearchParams(location.search).get('join');
    if (jc) { try { var r = await rpc('ha_circle_join', { p_code: jc }); if (r.id) { history.replaceState(null, '', 'diary.html#c=' + r.id); } } catch (_) {} }
    addEventListener('hashchange', route); route();
  })();
})();
