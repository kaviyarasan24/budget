(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var load = function (k, d) { try { return JSON.parse(localStorage.getItem('bm.' + k)) || d; } catch (e) { return d; } };
  var save = function (k, v) { try { localStorage.setItem('bm.' + k, JSON.stringify(v)); return true; } catch (e) { alert('This phone would not store the change. Free some space and try again.'); return false; } };
  var today = function () { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  var uid = function () { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); };
  var rs = BL.rs;

  var cfg = load('cfg', null), base = load('data', null), queue = load('queue', []);
  var tab = 'home', form = null, histMonth = today().slice(0, 7), histQuery = '', syncing = false, lastError = '', cards = load('cards', []), moreCats = false;

  function view() {
    var d = JSON.parse(JSON.stringify(base || { entries: [], categories: BL.defaultCategories(BL.DEFAULT_SETTINGS.startDate.slice(0, 7)), settings: BL.DEFAULT_SETTINGS, review: [] }));
    queue.forEach(function (op) { BL.applyOp(d, op); });
    return d;
  }
  function push(op) {
    op.opId = uid();
    queue.push(op);
    if (!save('queue', queue)) { queue.pop(); return false; }
    sync();
    return true;
  }
  function api(body) {
    body.key = cfg.key;
    // text/plain avoids a CORS preflight, which Apps Script cannot answer.
    return fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) throw new Error(j.error); return j; });
  }
  function sync() {
    if (!cfg || syncing || !navigator.onLine) { header(); return; }
    syncing = true; header();
    var batch = queue.slice(0, 50);
    api({ action: 'sync', ops: batch }).then(function (j) {
      // Re-read the queue: another tab may have added to it while we were waiting.
      queue = load('queue', queue).filter(function (op) { return j.done.indexOf(op.opId) < 0; });
      base = j.data; save('data', base); save('queue', queue); lastError = '';
      if (j.rejected) toast(j.rejected + ' invalid entry was not saved.');
      syncing = false;
      if (queue.length) sync(); else if (tab === 'home' || (tab === 'history' && document.activeElement.id !== 'q')) render(); else header();
    }).catch(function (e) { syncing = false; lastError = e.message === 'Failed to fetch' ? '' : e.message; header(); if (lastError) toast('Sync failed: ' + lastError); });
  }
  function header() {
    var n = queue.length;
    $('#syncBtn').textContent = syncing ? 'Syncing…' : n ? n + ' waiting to sync' : !navigator.onLine ? 'Offline' : lastError ? 'Sync failed' : 'Synced';
  }
  var toastTimer;
  function toast(msg, undo) {
    var t = $('#toast'); t.hidden = false;
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button id="undo">Undo</button>' : '');
    if (undo) $('#undo').onclick = function () { t.hidden = true; undo(); render(); };
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 5000);
  }

  /* ---------- line drawings, one per default category ---------- */
  var ART = {
    'rent': '<path d="M8 30 32 11l24 19M14 27v26h36V27M27 53V39h10v14M20 33h7M37 33h7"/>',
    'bills': '<path d="M16 8h32v48l-5-4-5 4-6-4-6 4-5-4-5 4zM23 20h18M23 29h18M23 38h11"/>',
    'purchase': '<path d="M14 22h36l3 34H11zM23 28v-12a9 9 0 0 1 18 0v12"/>',
    'grooming': '<circle cx="18" cy="46" r="8"/><circle cx="46" cy="46" r="8"/><path d="M23 40 46 8M41 40 18 8"/>',
    'travel': '<path d="M14 56V12a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v44M10 56h36M19 15h18v13H19zM42 30h5a4 4 0 0 1 4 4v10a4 4 0 0 0 7 0V24l-9-9"/>',
    'food': '<path d="M8 32h48a24 22 0 0 1-48 0zM22 54h20M22 24c-5-6 5-8 0-15M32 24c-5-6 5-8 0-15M42 24c-5-6 5-8 0-15"/>',
    'health': '<path d="M32 55C9 40 6 25 13 17c7-7 15-4 19 3 4-7 12-10 19-3 7 8 4 23-19 38zM15 33h10l4-8 6 15 4-7h10"/>',
    'travel (l)': '<rect x="11" y="10" width="42" height="40" rx="8"/><path d="M11 32h42M32 16v16M20 50v6M44 50v6"/><circle cx="21" cy="41" r="3"/><circle cx="43" cy="41" r="3"/>',
    'snacks': '<path d="M13 24h32v18a14 14 0 0 1-14 14h-4a14 14 0 0 1-14-14zM45 28h4a7 7 0 0 1 0 15h-5M22 16V9M31 16V7M39 16V9"/>',
    'grocery': '<path d="M8 25h48l-6 30H14zM20 25l9-16M44 25 35 9M23 34v12M32 34v12M41 34v12"/>',
    'other': '<path d="M10 21 32 10l22 11v24L32 56 10 45zM10 21l22 11 22-11M32 32v24M21 15l22 12"/>',
    'extra loan': '<path d="M4 24 32 12l28 12-28 12zM16 30v14c8 9 24 9 32 0V30M56 27v18"/>',
    'investment': '<path d="M8 56h48M14 56V42M27 56V32M40 56V38M53 56V22M10 30l16-14 12 8 16-16M43 8h11v11"/>',
    'lend': '<circle cx="24" cy="32" r="15"/><circle cx="42" cy="32" r="15"/><path d="M19 27h10M19 32h10M24 27c8 0 7 11-4 11"/>'
  };
  function art(c) {
    var k = BL.norm(c.name), own = BL.defaultCategories('').filter(function (x) { return BL.norm(x.name) === k; })[0];
    // A custom emoji chosen in Settings wins over the drawing.
    if (ART[k] && own && own.icon === c.icon) return '<svg class="art" viewBox="0 0 64 64" aria-hidden="true">' + ART[k] + '</svg>';
    return '<span class="art emo">' + esc(c.icon || '🏷️') + '</span>';
  }
  function tile(act, c, on) { return '<button class="tile' + (on ? ' on' : '') + '" data-act="' + act + '" data-v="' + esc(c.name) + '">' + art(c) + '<span>' + esc(c.name) + '</span></button>'; }
  var WAVES = '<svg class="waves" viewBox="0 0 400 90" preserveAspectRatio="none" aria-hidden="true"><path class="w1" d="M0 45C50 15 100 75 200 45S350 15 400 45 550 75 600 45 750 15 800 45V90H0z"/><path class="w2" d="M0 62C60 40 130 84 200 62S340 40 400 62 530 84 600 62 740 40 800 62V90H0z"/></svg>';

  /* ---------- screens ---------- */
  function home() {
    var d = view(), s = BL.compute(d, today()), h = '';
    if (!s.started) h += '<div class="card warn">Tracking starts on ' + esc(d.settings.startDate) + '. Wallets below show that month.</div>';
    h += '<section class="hero">' + WAVES + '<div class="mute">' + (s.safe < 0 ? 'Over today\'s amount by' : 'Safe to spend today') + '</div><div class="big' + (s.safe < 0 ? ' bad' : '') + '" data-count="' + Math.abs(s.safe) + '">' + rs(Math.abs(s.safe)) + '</div>' +
      '<div class="bar"><i style="width:' + Math.round(s.day / s.days * 100) + '%"></i></div><div class="mute">Day ' + s.day + ' of ' + s.days + '</div></section>';
    h += '<div class="three">' + [['Cash', s.cash], ['UPI', s.upi], ['Savings', s.savings]].map(function (x) {
      return '<div class="card orb"><span class="mute">' + x[0] + '</span><b class="' + (x[1] < 0 ? 'bad' : '') + '">' + rs(x[1]) + '</b></div>';
    }).join('') + '</div>';
    if (cards.length) h += '<button class="primary" data-act="cards">' + cards.length + ' statement card(s) to sort</button>';
    if (d.review.length) h += '<button class="primary" data-act="review">' + d.review.length + ' bank message(s) to review</button>';
    if (s.warnings.length) h += '<div class="card">' + s.warnings.map(function (w) { return '<div class="' + (w.level === 'cap' || w.level === 'borrowed' ? 'bad' : 'warn') + '">⚠️ ' + esc(w.text) + '</div>'; }).join('') + '</div>';
    if (s.extraDue) h += '<div class="card between"><div>🎓 Extra loan payment<div class="mute">' + rs(s.extraDue) + ' pending</div></div><button data-act="extra" data-v="' + s.extraDue + '">Record</button></div>';
    h += '<h2>WALLETS' + (s.borrowed ? ' · ' + rs(s.borrowed) + ' borrowed this month' : '') + '</h2>';
    h += '<div class="wallets">';
    s.wallets.filter(function (w) { return !w.hidden && (w.type !== 'none' || w.spent); }).forEach(function (w) {
      var left = w.have ? Math.max(0, Math.min(100, w.balance / w.have * 100)) : 0;
      var tone = /Over|Borrowed|From/.test(w.status) ? 'bad' : /Nearing|Empty/.test(w.status) ? 'warn' : '';
      h += '<button class="wallet ' + tone + '" data-act="wallet" data-v="' + esc(w.name) + '"><i class="liquid" style="--lvl:' + left + '%"></i>' +
        '<span class="top"><b>' + esc(w.name) + '</b><em>' + w.status + '</em></span>' + art(w) +
        '<span class="num">' + rs(w.borrowed ? -w.borrowed : w.balance) + '</span><span class="mute">' + (w.borrowed ? 'borrowed' : 'left of ' + rs(w.have)) + '</span>' +
        (w.weekly ? '<span class="mute">week ' + rs(w.week) + ' / ' + rs(w.weekly) + '</span>' : '') + '</button>';
    });
    h += '</div>';
    return h;
  }

  function newForm(o) {
    var f = { id: '', type: 'Expense', date: today(), amount: '', category: '', mode: 'UPI', desc: '', person: '', reviewId: '' };
    Object.keys(o || {}).forEach(function (k) { if (o[k] !== '' && o[k] != null) f[k] = o[k]; });
    return f;
  }
  function usage(d) { var u = {}; d.entries.forEach(function (e) { var k = BL.norm(e.category); u[k] = (u[k] || 0) + 1; }); return u; }
  function catList(d) {
    var u = usage(d), m = today() < d.settings.startDate ? d.settings.startDate : today();
    return BL.catsFor(d.categories, m.slice(0, 7)).filter(function (c) { return !c.hidden; })
      .sort(function (a, b) { return (u[BL.norm(b.name)] || 0) - (u[BL.norm(a.name)] || 0); });
  }
  function chip(act, v, label, on) { return '<button data-act="' + act + '" data-v="' + esc(v) + '" class="' + (on ? 'on' : '') + '">' + esc(label) + '</button>'; }
  function add() {
    var d = view(); form = form || newForm();
    var h = '';
    if (!form.id && !form.reviewId) {
      h += '<div class="card"><div class="row"><input id="quick" placeholder="Say or type: 120 food cash" enterkeyhint="done">' +
        ((window.SpeechRecognition || window.webkitSpeechRecognition) ? '<button data-act="mic" style="flex:0 0 52px" aria-label="Speak">🎤</button>' : '') +
        '<button data-act="quick" style="flex:0 0 64px">Fill</button></div><div class="mute">Tip: your keyboard\'s mic works here too.</div></div>';
      var seen = {}, recent = [];
      d.entries.slice().reverse().forEach(function (e) {
        var k = e.category + '|' + e.amount + '|' + e.mode;
        if (e.type === 'Expense' && e.amount < 0 && !seen[k] && recent.length < 4 && BL.norm(e.category) !== 'lend') { seen[k] = 1; recent.push(e); }
      });
      if (recent.length) h += '<div class="chips recent">' + recent.map(function (e) { return chip('repeat', e.id, '↻ ' + e.category + ' ' + rs(-e.amount) + ' ' + e.mode, false); }).join('') + '</div>';
    }
    h += '<div class="seg">' + [['Expense', 'Expense'], ['Transfer', 'Convert'], ['Income', 'Money in']].map(function (x) { return chip('type', x[0], x[1], form.type === x[0]); }).join('') + '</div>';
    h += '<div class="card"><input class="amount" id="amount" inputmode="decimal" placeholder="₹ 0" value="' + esc(form.amount) + '">';
    if (form.type === 'Transfer') {
      h += '<div class="field"><label>Convert</label><div class="seg">' + chip('mode', 'Cash', 'Cash → UPI', form.mode === 'Cash') + chip('mode', 'UPI', 'UPI → Cash', form.mode === 'UPI') + '</div></div>';
    } else {
      var list = form.type === 'Expense' ? catList(d).map(function (c) { return { name: c.name, label: c.icon + ' ' + c.name }; })
        : ['Salary', 'Gift', 'Lend', 'Investment', 'Balance BD'].map(function (n) { return { name: n, label: n }; });
      var top = list.slice(0, form.type === 'Expense' ? 7 : 6);
      if (form.category && !top.some(function (c) { return BL.norm(c.name) === BL.norm(form.category); })) top.push({ name: form.category, label: form.category });
      var all = view().categories;
      var full = function (c) { return form.type === 'Expense' ? BL.findCat(BL.catsFor(all, '9999-99'), c.name) : c; };
      h += '<div class="field"><label>Category</label>' + (form.type === 'Expense'
        ? '<div class="tiles">' + top.map(function (c) { return tile('cat', full(c), BL.norm(c.name) === BL.norm(form.category)); }).join('') + (list.length > 7 ? '<button class="tile" data-act="more"><span class="art emo">⋯</span><span>More</span></button>' : '') + '</div></div>'
        : '<div class="chips">' + top.map(function (c) { return chip('cat', c.name, c.label, BL.norm(c.name) === BL.norm(form.category)); }).join('') + '</div></div>');
      h += '<div class="field"><label>' + (form.type === 'Expense' ? 'Paid with' : 'Received in') + '</label><div class="seg">' + chip('mode', 'UPI', 'UPI', form.mode === 'UPI') + chip('mode', 'Cash', 'Cash', form.mode === 'Cash') + '</div></div>';
      if (BL.norm(form.category) === 'lend') h += '<div class="field"><label>Person (optional)</label><input id="person" value="' + esc(form.person) + '"></div>';
    }
    h += '<div class="field"><label>Date</label><input type="date" id="date" value="' + esc(form.date) + '"></div>';
    h += '<div class="field"><label>Description (optional)</label><input id="desc" value="' + esc(form.desc) + '"></div>';
    h += '<div id="preview" class="warn" style="margin-top:8px"></div><button class="primary go" data-act="save">' + (form.id ? 'Save changes' : 'Save') + '<i>→</i></button>';
    if (form.id || form.reviewId) h += '<button class="primary" data-act="cancel">Cancel</button>';
    return h + '</div>';
  }
  function keep() {
    ['amount', 'date', 'desc', 'person'].forEach(function (k) { var el = $('#' + k); if (el && tab === 'add') form[k] = el.value; });
  }
  function entryFromForm() {
    var a = Math.abs(parseFloat(String(form.amount).replace(/,/g, '')));
    var e = { id: form.id || uid(), date: form.date || today(), type: form.type, category: form.type === 'Transfer' ? 'Conversion' : form.category,
      mode: form.mode, to: form.type === 'Transfer' ? (form.mode === 'Cash' ? 'UPI' : 'Cash') : '', desc: form.desc, person: form.person, amount: BL.r2(a) };
    if (e.type === 'Expense') e.amount = -e.amount;
    // Keep the sign of an edited refund (a positive expense).
    if (form.positive && e.type === 'Expense') e.amount = -e.amount;
    return e;
  }
  function preview() {
    var el = $('#preview'); if (!el) return;
    keep();
    var e = entryFromForm();
    if (!e.amount || !e.category || e.type !== 'Expense') { el.textContent = ''; return; }
    var d = view(), had = BL.compute(d, today()).warnings.map(function (w) { return w.text; });
    BL.applyOp(d, { kind: 'entry', entry: e });
    el.textContent = BL.compute(d, today()).warnings.filter(function (w) { return BL.norm(w.cat) === BL.norm(e.category) && had.indexOf(w.text) < 0; })
      .map(function (w) { return 'After saving: ' + w.text; }).join(' · ');
  }
  function doSave() {
    keep();
    var e = entryFromForm();
    if (!e.amount) return toast('Enter an amount.');
    if (!e.category) return toast('Pick a category.');
    var old = view().entries.filter(function (x) { return x.id === e.id; })[0], rid = form.reviewId;
    if (!push({ kind: 'entry', entry: e })) return;
    if (rid) push({ kind: 'review', id: rid });
    form = null; tab = 'home'; render();
    toast('Saved ' + e.category + ' ' + rs(Math.abs(e.amount)), rid ? null : function () {
      push(old ? { kind: 'entry', entry: old } : { kind: 'delete', id: e.id });
    });
  }

  function historyRows() {
    var d = view(), q = BL.norm(histQuery);
    var rows = d.entries.filter(function (e) {
      return e.date.slice(0, 7) === histMonth && (!q || BL.norm([e.category, e.desc, e.mode, e.type, e.person, Math.abs(e.amount)].join(' ')).indexOf(q) > -1);
    }).sort(function (a, b) { return b.date < a.date ? -1 : b.date > a.date ? 1 : 0; });
    var out = rows.filter(function (e) { return e.type === 'Expense'; }).reduce(function (t, e) { return t - e.amount; }, 0);
    return '<div class="mute">' + rows.length + ' entries · spent ' + rs(out) + '</div>' + rows.map(function (e) {
      var sign = e.type === 'Transfer' ? '⇄ ' : e.amount < 0 ? '−' : '+';
      return '<div class="card between"><div><b>' + esc(e.type === 'Transfer' ? e.mode + ' → ' + e.to : e.category) + '</b><div class="mute">' + esc([e.date.slice(8) + '/' + e.date.slice(5, 7), e.mode, e.person, e.desc].filter(Boolean).join(' · ')) +
        '</div></div><div style="text-align:right">' + sign + rs(Math.abs(e.amount)) + '<div class="row"><button data-act="edit" data-v="' + esc(e.id) + '" aria-label="Edit">✏️</button><button data-act="del" data-v="' + esc(e.id) + '" aria-label="Delete">🗑️</button></div></div></div>';
    }).join('');
  }
  function history() {
    return '<div class="row" style="margin-bottom:8px"><input type="month" id="month" value="' + histMonth + '"><input id="q" placeholder="Search" value="' + esc(histQuery) + '"></div><div id="rows">' + historyRows() + '</div>';
  }

  function field(id, label, val, type) {
    if (type === 'checkbox') return '<div class="field between"><label for="' + id + '">' + label + '</label><input type="checkbox" id="' + id + '"' + (val ? ' checked' : '') + '></div>';
    return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" type="' + (type || 'text') + '"' + (type === 'number' ? ' inputmode="decimal" step="any"' : '') + ' value="' + esc(val) + '"></div>';
  }
  function settings() {
    var d = view(), s = d.settings;
    var h = '<h2>CATEGORIES AND LIMITS</h2><div class="chips">' + BL.catsFor(d.categories, '9999-99').map(function (c) { return chip('editcat', c.name, c.icon + ' ' + c.name + (c.hidden ? ' (hidden)' : ''), false); }).join('') + chip('editcat', '', '+ Add', false) + '</div>';
    h += '<h2>MONEY</h2><div class="card">' + field('startDate', 'Tracking starts on', s.startDate, 'date') + field('openingCash', 'Cash in hand on that date', s.openingCash, 'number') +
      field('openingUPI', 'Bank / UPI balance on that date', s.openingUPI, 'number') + field('salary', 'Monthly salary', s.salary, 'number') +
      field('extraLoanOn', 'Extra loan payment each month', s.extraLoanOn, 'checkbox') + field('extraLoan', 'Extra loan amount', s.extraLoan, 'number') +
      field('warnPct', 'Warn when this % of a wallet is used', s.warnPct, 'number') + field('notifyWarnings', 'Telegram warnings', s.notifyWarnings, 'checkbox') +
      field('notifyDaily', 'Telegram daily message (8 am)', s.notifyDaily, 'checkbox') + '<button class="primary" data-act="savesettings">Save settings</button></div>';
    h += '<h2>IMPORT</h2><div class="card"><textarea id="sms" rows="3" placeholder="Paste a bank SMS"></textarea><button class="primary" data-act="sms">Read SMS</button>' +
      '<div class="field"><label>Bank statement (Excel or CSV)</label><input type="file" id="csv" accept=".xlsx,.csv"></div>' +
      (cards.length ? '<button class="primary" data-act="cards">Continue sorting (' + cards.length + ')</button>' : '') + '</div>';
    h += '<h2>CONNECTION</h2><div class="card">' + field('url', 'Apps Script web app URL', cfg ? cfg.url : '', 'url') + field('key', 'Secret key', cfg ? cfg.key : '', 'password') +
      '<button class="primary" data-act="connect">Connect</button>' + (cfg ? '<button class="primary" data-act="resetkey">Reset secret key</button>' : '') + '</div>';
    return h;
  }

  function sheet(html) { var s = $('#sheet'); s.innerHTML = '<div class="panel">' + html + '<button class="primary" data-act="close">Close</button></div>'; s.hidden = false; }
  function close() { $('#sheet').hidden = true; }
  function moreSheet() {
    var d = view(), list = form.type === 'Income' ? ['Salary', 'Gift', 'Lend', 'Investment', 'Balance BD'].map(function (n) { return { name: n, icon: '💰' }; }) : catList(d);
    sheet('<input id="find" placeholder="Search category"><div class="grid tiles">' + list.map(function (c) { return tile('cat', c, false); }).join('') + '</div>');
    $('#find').oninput = function () { var q = BL.norm(this.value); document.querySelectorAll('.grid button').forEach(function (b) { b.hidden = BL.norm(b.dataset.v).indexOf(q) < 0; }); };
  }
  var editing = '';
  function catSheet(name) {
    var d = view(), c = BL.catsFor(d.categories, '9999-99').filter(function (x) { return x.name === name; })[0] || { name: '', icon: '🏷️', type: 'monthly', target: 0, cap: 0, weekly: 0, rollover: false, keywords: '', hidden: false };
    editing = name;
    sheet(field('cname', 'Name', c.name) + field('cicon', 'Icon (emoji)', c.icon) +
      '<div class="field"><label>Limit type</label><div class="chips" id="types">' + [['fixed', 'Fixed bill'], ['monthly', 'Monthly'], ['weekly', 'Monthly + weekly guide'], ['none', 'No limit'], ['savings', 'From Savings']]
        .map(function (t) { return chip('ctype', t[0], t[1], c.type === t[0]); }).join('') + '</div></div>' +
      field('ctarget', 'Monthly target', c.target, 'number') + field('ccap', 'Cap', c.cap, 'number') + field('cweekly', 'Weekly guide', c.weekly, 'number') +
      field('croll', 'Carry unused money forward', c.rollover, 'checkbox') + field('ckeys', 'Voice words, separated by commas', c.keywords) +
      field('chide', 'Hide this category', c.hidden, 'checkbox') + '<button class="primary" data-act="savecat">Save category</button>');
  }
  function saveCat() {
    var name = $('#cname').value.trim();
    if (!name) return toast('Enter a name.');
    var d = view(), taken = BL.catsFor(d.categories, '9999-99').some(function (x) { return BL.norm(x.name) === BL.norm(name) && x.name !== editing; });
    if (taken) return toast('That name is already used.');
    var on = document.querySelector('#types .on'), month = (today() < d.settings.startDate ? d.settings.startDate : today()).slice(0, 7);
    var keys = $('#ckeys').value;
    if (editing && BL.norm(editing) !== BL.norm(name)) keys = [keys, editing].filter(Boolean).join(', ');
    var num = function (id) { return Math.max(0, parseFloat($(id).value) || 0); };
    push({ kind: 'category', oldName: editing || name, category: { name: name, icon: $('#cicon').value.trim() || '🏷️', type: on ? on.dataset.v : 'monthly', target: num('#ctarget'),
      cap: Math.max(num('#ccap'), num('#ctarget')), weekly: num('#cweekly'), rollover: $('#croll').checked, keywords: keys, from: month, hidden: $('#chide').checked } });
    close(); render();
  }
  function reviewSheet() {
    var items = view().review;
    sheet('<h2>TO REVIEW</h2>' + (items.map(function (r) {
      var dup = view().entries.some(function (e) { return e.date === r.date && Math.abs(e.amount) === r.amount; });
      return '<div class="card"><div class="between"><b>' + rs(r.amount) + '</b><span class="mute">' + esc(r.date) + ' · ' + esc(r.type) + '</span></div><div class="mute">' + esc(r.desc) + '</div>' +
        (dup ? '<div class="warn">Looks like it may already be entered</div>' : '') + '<div class="row"><button data-act="use" data-v="' + esc(r.id) + '">Add</button><button data-act="skip" data-v="' + esc(r.id) + '">Ignore</button></div></div>';
    }).join('') || '<div class="mute">Nothing to review.</div>'));
  }
  function openImport(item) {
    var guess = BL.parseQuick(item.desc || '', catList(view()), today());
    form = newForm({ type: item.type, date: item.date, amount: item.amount, mode: item.mode, desc: item.desc, category: item.type === 'Expense' ? guess.category : '', reviewId: item.reviewId });
    close(); tab = 'add'; render();
  }

  function fill(text) {
    var d = view(), p = BL.parseQuick(text, catList(d), today());
    form = newForm({ type: p.type, date: p.date, amount: p.amount, category: p.category === 'Conversion' ? '' : p.category, mode: p.mode, desc: p.desc });
    render();
    var missing = [!p.amount && 'an amount', p.type === 'Expense' && !p.category && 'a category'].filter(Boolean);
    toast(missing.length ? 'Add ' + missing.join(' and ') + ', then Save.' : 'Check and tap Save.');
  }
  function mic() {
    var R = window.SpeechRecognition || window.webkitSpeechRecognition, r = new R();
    r.lang = 'en-IN';
    r.onresult = function (ev) { fill(ev.results[0][0].transcript); };
    r.onerror = function () { toast('Mic did not work. Use your keyboard\'s mic.'); };
    r.start(); toast('Listening…');
  }

  var actions = {
    sync: function () { lastError = ''; sync(); if (!cfg) { tab = 'settings'; render(); } },
    type: function (v) { keep(); if (form.type !== v) form.category = ''; form.type = v; render(); },
    mode: function (v) { keep(); form.mode = v; render(); },
    cat: function (v) { keep(); form.category = v; close(); render(); },
    more: function () { keep(); moreSheet(); },
    save: doSave,
    cancel: function () { form = null; tab = 'home'; render(); },
    quick: function () { fill($('#quick').value); },
    mic: mic,
    repeat: function (v) {
      var e = view().entries.filter(function (x) { return x.id === v; })[0]; if (!e) return;
      var copy = JSON.parse(JSON.stringify(e)); copy.id = uid(); copy.date = today(); copy.desc = '';
      push({ kind: 'entry', entry: copy }); render();
      toast('Saved ' + e.category + ' ' + rs(-e.amount), function () { push({ kind: 'delete', id: copy.id }); });
    },
    extra: function (v) { form = newForm({ category: 'Extra loan', amount: v }); tab = 'add'; render(); },
    wallet: function (v) { histQuery = v; histMonth = BL.compute(view(), today()).month; tab = 'history'; render(); },
    edit: function (v) {
      var e = view().entries.filter(function (x) { return x.id === v; })[0]; if (!e) return;
      form = newForm(e); form.amount = Math.abs(e.amount); form.positive = e.type === 'Expense' && e.amount > 0; tab = 'add'; render();
    },
    del: function (v) {
      var e = view().entries.filter(function (x) { return x.id === v; })[0];
      if (!e || !confirm('Delete ' + e.category + ' ' + rs(Math.abs(e.amount)) + '?')) return;
      push({ kind: 'delete', id: v }); render();
      toast('Deleted', function () { push({ kind: 'entry', entry: e }); });
    },
    editcat: catSheet,
    ctype: function (v, b) { document.querySelectorAll('#types button').forEach(function (x) { x.classList.toggle('on', x === b); }); },
    savecat: saveCat,
    savesettings: function () {
      var s = {};
      Object.keys(BL.DEFAULT_SETTINGS).forEach(function (k) {
        var el = $('#' + k), d = BL.DEFAULT_SETTINGS[k];
        s[k] = typeof d === 'boolean' ? el.checked : typeof d === 'number' ? parseFloat(el.value) || 0 : el.value || d;
      });
      push({ kind: 'settings', settings: s }); tab = 'home'; render(); toast('Settings saved.');
    },
    connect: function () {
      var url = $('#url').value.trim(), key = $('#key').value.trim();
      if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url) || !key) return toast('Enter the /exec URL and your key.');
      cfg = { url: url, key: key }; save('cfg', cfg); lastError = ''; tab = 'home'; render(); sync();
    },
    resetkey: function () {
      if (!confirm('Reset the key? SMS forwarding will need the new one.')) return;
      api({ action: 'resetKey' }).then(function (j) { cfg.key = j.key; save('cfg', cfg); render(); toast('New key saved on this phone.'); }).catch(function (e) { toast(e.message); });
    },
    sms: function () {
      var p = BL.parseSms($('#sms').value, today());
      if (!p) return toast('No completed payment found in that text.');
      openImport(p);
    },
    review: reviewSheet,
    use: function (v) { var r = view().review.filter(function (x) { return x.id === v; })[0]; r.reviewId = r.id; openImport(r); },
    skip: function (v) { push({ kind: 'review', id: v }); reviewSheet(); render(); },
    cards: function () { moreCats = false; cardSheet(); },
    morecards: function () { moreCats = true; cardSheet(); },
    assign: function (v) {
      var c = cards[0], e = { id: uid(), date: c.date, type: c.type, category: c.type === 'Transfer' ? 'Conversion' : v, mode: 'UPI', to: c.to,
        desc: c.desc || c.upi, person: BL.norm(v) === 'lend' ? c.desc : '', amount: c.type === 'Income' || c.type === 'Transfer' ? c.amount : -c.amount };
      if (!push({ kind: 'entry', entry: e })) return;
      if (c.type !== 'Transfer' && payKey(c)) { var m = load('payees', {}); m[payKey(c)] = v; save('payees', m); }
      nextCard();
    },
    flip: function () {
      var c = cards[0], atm = c.type !== 'Transfer';
      if (atm) { c.payee = c.desc; c.type = 'Transfer'; c.to = 'Cash'; c.desc = 'ATM withdrawal'; }
      else { c.type = 'Expense'; c.to = ''; c.desc = c.payee || ''; }
      save('cards', cards); moreCats = false; cardSheet();
    },
    drop: function () { var d = load('dropped', []); d.push(cards[0].key); save('dropped', d.slice(-2000)); nextCard(); },
    later: function () { cards.push(cards.shift()); save('cards', cards); moreCats = false; cardSheet(); },
    usebank: function () {
      var c = cards[0], old = view().entries.filter(function (x) { return x.id === c.match.id; })[0];
      if (old) { var e = JSON.parse(JSON.stringify(old)); e.amount = e.amount < 0 ? -c.amount : c.amount; if (!push({ kind: 'entry', entry: e })) return; }
      nextCard();
    },
    close: close,
    theme: function () { var t = document.documentElement.dataset.theme === 'slate' ? 'light' : 'slate'; save('theme', t); setTheme(t); }
  };
  /* Minimal .xlsx reader: first sheet as rows of text. Runs on the phone; the file is not uploaded anywhere. */
  function readXlsx(buf) {
    var v = new DataView(buf), bytes = new Uint8Array(buf), dec = new TextDecoder(), files = {}, end = buf.byteLength - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) return Promise.reject(new Error('This Excel file cannot be opened. Is it password protected?'));
    var at = v.getUint32(end + 16, true);
    for (var i = 0; i < v.getUint16(end + 10, true); i++) {
      var len = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
      var start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      files[dec.decode(bytes.subarray(at + 46, at + 46 + len))] = { how: v.getUint16(at + 10, true), data: bytes.subarray(start, start + v.getUint32(at + 20, true)) };
      at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    var xml = function (name) {
      var f = files[name]; if (!f) return Promise.resolve(null);
      var out = f.how === 0 ? new Blob([f.data]) : new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(out).text().then(function (t) { return new DOMParser().parseFromString(t, 'application/xml'); });
    };
    var all = function (node, tag) { return Array.prototype.slice.call(node.getElementsByTagNameNS('*', tag)); };
    var text = function (node) { return all(node, 't').map(function (t) { return t.textContent; }).join(''); };
    var sheet = Object.keys(files).filter(function (n) { return /^xl\/worksheets\/[^\/]+\.xml$/.test(n); }).sort()[0];
    return Promise.all([xml('xl/sharedStrings.xml'), xml(sheet)]).then(function (x) {
      if (!x[1]) throw new Error('No sheet found in this file.');
      var shared = x[0] ? all(x[0], 'si').map(text) : [];
      return all(x[1], 'row').map(function (r) {
        var row = [];
        all(r, 'c').forEach(function (c, i) {
          var ref = (c.getAttribute('r') || '').replace(/\d/g, ''), col = i;
          if (ref) col = ref.split('').reduce(function (n, ch) { return n * 26 + ch.charCodeAt(0) - 64; }, 0) - 1;
          var t = c.getAttribute('t'), val = all(c, 'v')[0];
          row[col] = t === 'inlineStr' ? text(c) : !val ? '' : t === 's' ? shared[+val.textContent] : val.textContent;
        });
        for (var k = 0; k < row.length; k++) if (row[k] === undefined) row[k] = '';
        return row;
      });
    });
  }
  function payKey(c) { return BL.norm(c.upi || c.desc); }
  function nextCard() { cards.shift(); save('cards', cards); moreCats = false; if (cards.length) cardSheet(); else { render(); toast('Statement done.'); } }
  function cardSheet() {
    var c = cards[0]; if (!c) return;
    var d = view(), old = c.match && d.entries.filter(function (x) { return x.id === c.match.id; })[0];
    var h = '<div class="mute">' + cards.length + ' left</div><div class="card txn"><div class="big ' + (c.type === 'Income' ? '' : 'bad') + '">' + (c.type === 'Income' ? '+' : '−') + rs(c.amount) + '</div>' +
      '<b>' + esc(c.desc || 'Unknown') + '</b><div class="mute">' + esc(c.upi) + '</div><div class="mute">' + esc(c.date.split('-').reverse().join('/')) + ' · ' + (c.type === 'Income' ? 'money in' : 'money out') + '</div></div>';
    if (old) {
      h += '<div class="card warn">You may have added this: ' + esc(old.category) + ' ' + rs(Math.abs(old.amount)) + ' on ' + esc(old.date.split('-').reverse().join('/')) + '</div>' +
        '<div class="row"><button data-act="drop">Keep mine</button><button data-act="usebank">Use ' + rs(c.amount) + '</button></div>';
    }
    if (c.type === 'Transfer') h += '<button class="primary" data-act="assign" data-v="Conversion">Record UPI → Cash</button>';
    else {
      var list = c.type === 'Income' ? ['Salary', 'Gift', 'Lend', 'Investment'].map(function (n) { return { name: n, icon: '💰' }; }) : catList(d);
      var usual = load('payees', {})[payKey(c)];
      list = list.slice().sort(function (a, b) { return (b.name === usual) - (a.name === usual); });
      h += '<h2>' + (old ? 'OR ADD AS NEW' : 'WHERE DOES IT GO?') + '</h2><div class="chips">' + (moreCats ? list : list.slice(0, 6)).map(function (x) { return chip('assign', x.name, x.icon + ' ' + x.name, x.name === usual); }).join('') +
        (!moreCats && list.length > 6 ? chip('morecards', '', 'More…', false) : '') + '</div>';
    }
    if (c.type !== 'Income') h += '<button style="width:100%;margin-top:12px" data-act="flip">' + (c.type === 'Transfer' ? 'Not ATM: it was a payment' : 'This was a cash withdrawal') + '</button>';
    h += '<div class="row" style="margin-top:14px"><button data-act="drop">🗑️ Delete</button><button data-act="later">Later</button></div>';
    sheet(h);
  }

  var shown = '';
  function countUp() {
    var el = document.querySelector('[data-count]'); if (!el || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    var to = +el.dataset.count, t0 = performance.now();
    (function step(t) { var p = Math.min(1, (t - t0) / 700); if (p < 1) { el.textContent = rs(Math.round(to * (1 - Math.pow(1 - p, 3)))); requestAnimationFrame(step); } else el.textContent = rs(to); })(t0);
  }
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    $('#themeBtn').textContent = t === 'slate' ? '☀' : '☾';
    document.querySelector('meta[name=theme-color]').content = t === 'slate' ? '#6b7f80' : '#e4ebfa';
  }
  function render() {
    close();
    var fresh = shown !== tab; shown = tab;
    $('#view').classList.remove('enter');
    $('#view').innerHTML = { home: home, add: add, history: history, settings: settings }[tab]();
    $('#title').textContent = { home: 'Budget', add: form && form.id ? 'Edit entry' : 'Add', history: 'History', settings: 'Settings' }[tab];
    document.querySelectorAll('nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    header();
    if (tab === 'add') preview();
    if (fresh) { void $('#view').offsetWidth; $('#view').classList.add('enter'); countUp(); }
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-tab]');
    if (t) { keep(); tab = t.dataset.tab; if (tab === 'history') histQuery = ''; render(); window.scrollTo(0, 0); return; }
    var a = ev.target.closest('[data-act]');
    if (a && actions[a.dataset.act]) actions[a.dataset.act](a.dataset.v, a);
  });
  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'q') { histQuery = ev.target.value; $('#rows').innerHTML = historyRows(); }
    if (ev.target.id === 'amount') preview();
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'month' && ev.target.value) { histMonth = ev.target.value; $('#rows').innerHTML = historyRows(); }
    if (ev.target.id === 'csv' && ev.target.files[0]) {
      var input = ev.target;
      var file = input.files[0];
      (/\.xlsx$/i.test(file.name) ? file.arrayBuffer().then(readXlsx) : file.text()).then(function (content) {
        var dropped = load('dropped', []);
        var lines = BL.matchStatement(BL.parseStatement(content), view().entries);
        // Exact matches are already entered; deleted lines stay deleted.
        cards = lines.filter(function (l) { return dropped.indexOf(l.key) < 0 && !(l.match && l.match.kind === 'exact'); });
        save('cards', cards); input.value = '';
        toast(lines.length + ' transactions read, ' + cards.length + ' to sort.');
        render(); if (cards.length) cardSheet();
      }).catch(function (e) { toast(e.message); });
    }
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && ev.target.id === 'quick') fill(ev.target.value); });
  window.addEventListener('online', sync);
  window.addEventListener('offline', header);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  setTheme(load('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'slate' : 'light'));
  if (!cfg) tab = 'settings';
  render();
  sync();
})();
