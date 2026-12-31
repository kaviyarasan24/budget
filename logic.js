/* Shared rules. The same file is pasted into Apps Script as Logic.gs. */
var BL = (function () {
  var norm = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var r2 = function (n) { return Math.round((n + Number.EPSILON) * 100) / 100; };
  var rs = function (n) { return (n < 0 ? '-' : '') + '\u20b9' + Math.abs(r2(n)).toLocaleString('en-IN'); };
  function addDays(d, n) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function nextMonth(m) { var y = +m.slice(0, 4), n = +m.slice(5) + 1; if (n > 12) { n = 1; y++; } return y + '-' + (n < 10 ? '0' : '') + n; }
  function daysIn(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate(); }

  var DEFAULTS = [
    // name, icon, limit type, target, cap, weekly guide, rollover, keywords
    ['Rent', '🏠', 'fixed', 8500, 8500, 0, false, ''],
    ['Bills', '🧾', 'fixed', 11770, 11770, 0, false, 'recharge, loan, emi'],
    ['Purchase', '🛍️', 'monthly', 2500, 3500, 0, false, 'shopping'],
    ['Grooming', '💈', 'monthly', 1400, 2050, 0, true, 'haircut, salon'],
    ['Travel', '⛽', 'monthly', 900, 1200, 0, false, 'petrol, fuel'],
    ['Food', '🍛', 'weekly', 850, 1000, 200, false, 'lunch, dinner, breakfast, canteen, rice'],
    ['Health', '💊', 'monthly', 800, 1200, 0, false, 'medicine, doctor, pharmacy'],
    ['Travel (L)', '🚌', 'monthly', 600, 1000, 0, false, 'bus, auto, metro, local travel'],
    ['Snacks', '🍪', 'weekly', 450, 500, 100, false, 'tea, chai, coffee, juice'],
    ['Grocery', '🥛', 'monthly', 200, 500, 0, false, 'milk, banana, vegetables'],
    ['Other', '📦', 'none', 0, 0, 0, false, ''],
    ['Extra loan', '🎓', 'savings', 0, 0, 0, false, 'prepayment'],
    ['Investment', '📈', 'savings', 0, 0, 0, false, 'sip, rd'],
    ['Lend', '🤝', 'savings', 0, 0, 0, false, 'lent']
  ];
  function defaultCategories(month) {
    return DEFAULTS.map(function (d) {
      return { name: d[0], icon: d[1], type: d[2], target: d[3], cap: d[4], weekly: d[5], rollover: d[6], keywords: d[7], from: month, hidden: false };
    });
  }
  var DEFAULT_SETTINGS = { startDate: '2027-01-01', openingCash: 0, openingUPI: 0, salary: 36000, warnPct: 80, extraLoan: 5000, extraLoanOn: true, notifyWarnings: true, notifyDaily: true };

  /* Category versions in force for a month. */
  function catsFor(cats, month) {
    var out = {}, order = [];
    cats.forEach(function (c) {
      var k = norm(c.name), cur = out[k];
      if (!cur) { order.push(k); }
      var better = !cur || (c.from <= month && (cur.from > month || c.from >= cur.from));
      if (better) out[k] = c;
    });
    return order.map(function (k) { return out[k]; });
  }
  function findCat(list, name) {
    var k = norm(name), i;
    for (i = 0; i < list.length; i++) if (norm(list[i].name) === k) return list[i];
    for (i = 0; i < list.length; i++) if (String(list[i].keywords || '').split(',').map(norm).indexOf(k) > -1 && k) return list[i];
    for (i = 0; i < list.length; i++) if (norm(list[i].name) === 'other') return list[i];
    return null;
  }

  /* Everything shown on screen is derived from the entries, so edits and deletes need no bookkeeping. */
  function compute(data, today) {
    var s = data.settings, start = s.startDate, ref = today < start ? start : today;
    var month = ref.slice(0, 7), live = data.entries.filter(function (e) { return e.date >= start; });
    var cash = +s.openingCash || 0, upi = +s.openingUPI || 0;
    live.forEach(function (e) {
      var a = +e.amount || 0;
      if (e.type === 'Transfer') {
        var q = Math.abs(a);
        if (e.mode === 'Cash') { cash -= q; upi += q; } else { upi -= q; cash += q; }
      } else if (e.mode === 'Cash') cash += a; else upi += a;
    });
    var carry = {}, wallets = [], m = start.slice(0, 7);
    var dow = (new Date(ref + 'T00:00:00Z').getUTCDay() + 6) % 7, weekStart = addDays(ref, -dow), weekEnd = addDays(weekStart, 6);
    for (; m <= month; m = nextMonth(m)) {
      var first = data.categories.reduce(function (a, c) { return !a || c.from < a ? c.from : a; }, '');
      var list = catsFor(data.categories, m), used = {}, before = {}, todaySpent = {}, week = {};
      live.forEach(function (e) {
        if (e.type !== 'Expense') return;
        var c = findCat(list, e.category); if (!c) return;
        var k = norm(c.name), v = -e.amount;
        if (m === month && e.date >= weekStart && e.date <= weekEnd) week[k] = (week[k] || 0) + v;
        if (e.date.slice(0, 7) !== m) return;
        used[k] = (used[k] || 0) + v;
        if (m === month && e.date < ref) before[k] = (before[k] || 0) + v;
        if (m === month && e.date === ref) todaySpent[k] = (todaySpent[k] || 0) + v;
      });
      list.forEach(function (c) {
        var k = norm(c.name), target = (c.hidden || c.type === 'savings' || (c.from > m && c.from > first)) ? 0 : +c.target || 0;
        var have = target + (c.rollover ? (carry[k] || 0) : 0), spent = r2(used[k] || 0), bal = r2(have - spent);
        carry[k] = Math.max(0, bal);
        if (m === month && c.type !== 'savings') wallets.push({
          name: c.name, icon: c.icon, type: c.type, target: target, cap: +c.cap || 0, weekly: +c.weekly || 0, hidden: c.hidden,
          have: r2(have), spent: spent, balance: Math.max(0, bal), borrowed: r2(Math.max(0, -bal)),
          startToday: Math.max(0, have - (before[k] || 0)), today: todaySpent[k] || 0, week: r2(week[k] || 0)
        });
      });
    }
    var flex = wallets.filter(function (w) { return w.type === 'monthly' || w.type === 'weekly'; });
    var sum = function (a, f) { return r2(a.reduce(function (t, x) { return t + f(x); }, 0)); };
    var daysLeft = daysIn(month) - (+ref.slice(8)) + 1;
    var safe = r2(sum(flex, function (w) { return w.startToday; }) / daysLeft - sum(flex, function (w) { return w.today; }));
    var warnings = [];
    wallets.forEach(function (w) {
      var extra = w.have - w.target, cap = w.cap + extra, add = function (level, text) { warnings.push({ cat: w.name, level: level, text: text }); };
      if (w.hidden) return;
      w.status = 'On track';
      if (w.type === 'fixed') {
        w.status = w.spent >= w.target && w.target > 0 ? 'Paid' : 'Pending';
        if (w.spent > w.target) { w.status = 'Over'; add('cap', w.name + ' is above its bill amount by ' + rs(w.spent - w.target)); }
        return;
      }
      if (w.type === 'none') { if (w.spent > 0) { w.status = 'From Savings'; add('borrowed', rs(w.borrowed) + ' borrowed from Savings for ' + w.name); } return; }
      if (w.cap && w.spent > cap) { w.status = 'Over cap'; add('cap', w.name + ' is over its cap of ' + rs(cap)); }
      else if (w.spent > w.have) { w.status = 'Borrowed'; }
      if (w.borrowed > 0) add('borrowed', rs(w.borrowed) + ' borrowed from Savings for ' + w.name);
      else if (w.have > 0 && w.spent >= w.have) { w.status = 'Empty'; add('empty', w.name + ' wallet is empty'); }
      else if (w.have > 0 && w.spent >= w.have * s.warnPct / 100) { w.status = 'Nearing'; add('near', w.name + ': only ' + rs(w.balance) + ' left'); }
      if (w.type === 'weekly' && w.weekly && w.week > w.weekly) add('week', w.name + ' this week is ' + rs(w.week) + ' (guide ' + rs(w.weekly) + ')');
    });
    var held = sum(wallets, function (w) { return w.balance; });
    var extraPaid = sum(live.filter(function (e) { return e.type === 'Expense' && norm(e.category) === 'extra loan' && e.date.slice(0, 7) === month; }), function (e) { return -e.amount; });
    return {
      month: month, ref: ref, started: today >= start, daysLeft: daysLeft, day: +ref.slice(8), days: daysIn(month),
      cash: r2(cash), upi: r2(upi), savings: r2(cash + upi - held), safe: safe, wallets: wallets, warnings: warnings,
      borrowed: sum(wallets, function (w) { return w.borrowed; }),
      extraDue: s.extraLoanOn ? Math.max(0, r2(s.extraLoan - extraPaid)) : 0
    };
  }

  /* "120 food cash", "500 cash to upi", "salary 36000", "yesterday 40 tea gpay" */
  function parseQuick(text, cats, today) {
    var t = ' ' + norm(text).replace(/(\d),(\d)/g, '$1$2').replace(/[₹]|\brupees?\b|\brs\.?(?=\s|\d)/g, ' ') + ' ';
    var out = { type: 'Expense', date: today, amount: null, category: '', mode: '', desc: '', to: '' };
    var take = function (re) { var m = t.match(re); if (m) t = t.replace(re, ' '); return m; };
    var upiW = '(?:upi|g ?pay|google pay|phone ?pe|paytm|online|bank)';
    if (take(/\byesterday\b/)) out.date = addDays(today, -1);
    take(/\btoday\b/);
    var n = take(/(\d+(?:\.\d+)?)\s*(k\b)?/);
    if (n) out.amount = r2(+n[1] * (n[2] ? 1000 : 1));
    var conv = take(new RegExp('\\b(cash|' + upiW + ')\\s+(?:to|into|2)\\s+(cash|' + upiW + ')\\b'));
    var atm = !conv && take(/\b(atm|withdraw(n|al|ed)?)\b/);
    if (conv || atm) {
      out.type = 'Transfer'; out.category = 'Conversion';
      out.mode = conv && conv[1] === 'cash' ? 'Cash' : 'UPI'; out.to = out.mode === 'Cash' ? 'UPI' : 'Cash';
      return out;
    }
    if (take(/\bcash\b/)) out.mode = 'Cash'; else if (take(new RegExp('\\b' + upiW + '\\b'))) out.mode = 'UPI';
    if (take(/\b(salary|income|received)\b/)) { out.type = 'Income'; out.category = 'Salary'; }
    var keys = [];
    cats.filter(function (c) { return !c.hidden; }).forEach(function (c) {
      [c.name].concat(String(c.keywords || '').split(',')).forEach(function (k) { if (norm(k)) keys.push([norm(k), c.name]); });
    });
    keys.sort(function (a, b) { return b[0].length - a[0].length; });
    for (var i = 0; i < keys.length; i++) {
      var esc = keys[i][0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp('(^|\\s)' + esc + '(?=\\s|$)');
      if (re.test(t)) {
        if (out.type === 'Expense' || keys[i][1] === 'Lend' || keys[i][1] === 'Investment') out.category = keys[i][1];
        if (keys[i][0] === norm(keys[i][1])) t = t.replace(re, ' ');
        break;
      }
    }
    out.desc = t.replace(/\b(for|on|by|paid|spent|in)\b/g, ' ').replace(/\s+/g, ' ').trim();
    return out;
  }

  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function parseDate(s) {
    var m, pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var make = function (y, mo, d) {
      y = +y; mo = +mo; d = +d; if (y < 100) y += 2000;
      return mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y + '-' + pad(mo)) ? y + '-' + pad(mo) + '-' + pad(d) : '';
    };
    s = String(s || '');
    // Excel stores dates as day numbers.
    if (/^4\d{4}(\.\d+)?$|^5\d{4}(\.\d+)?$/.test(s)) return new Date(Math.floor(+s - 25569) * 86400000).toISOString().slice(0, 10);
    if ((m = s.match(/\b(\d{4})-(\d\d)-(\d\d)\b/))) return make(m[1], m[2], m[3]);
    if ((m = s.match(/\b(\d{1,2})[\/\- ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\/\- ,]*(\d{4}|\d\d)\b/i))) return make(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]);
    if ((m = s.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d\d)\b/))) return make(m[3], m[2], m[1]);
    return '';
  }

  /* Returns null for anything that is not a completed debit or credit. Account numbers are never kept. */
  function parseSms(text, today) {
    var t = String(text || '').replace(/\s+/g, ' ');
    if (/\b(otp|one[- ]time password|declined|failed|unsuccessful|requested|request from|will be|due on|offer)\b/i.test(t)) return null;
    var debit = /\b(debited|spent|withdrawn|sent|paid|purchase)\b/i.test(t), credit = /\b(credited|received|deposited)\b/i.test(t);
    var am = t.match(/(?:\brs\.?|\binr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i) || t.match(/\b(?:debited|credited) (?:by|with|for) ([\d,]+(?:\.\d{1,2})?)/i);
    if (!am || (!debit && !credit)) return null;
    var amount = +am[1].replace(/,/g, ''); if (!(amount > 0)) return null;
    // "debited ...; X credited" is a payment, so the first verb wins.
    var first = t.search(/\b(debited|spent|withdrawn|sent|paid|purchase|credited|received|deposited)\b/i);
    var isDebit = /^(debited|spent|withdrawn|sent|paid|purchase)/i.test(t.slice(first));
    var atm = /\b(atm|cash w(ith)?d(rawa)?l)\b/i.test(t);
    var who = t.match(/\b(?:to|at|from|trf to)\s+(?!a\/c|acct|account|your)([A-Za-z][A-Za-z .&'_-]{2,30}?)(?=\s+(?:on|ref|upi|via|credited|avl|bal)\b|[.,;(]|$)/i);
    var ref = t.match(/\b(?:ref(?:erence)?|rrn|utr|txn)\s*(?:no\.?|id|number)?\s*[:#-]?\s*([A-Za-z]*\d{6,})/i);
    return {
      type: atm && isDebit ? 'Transfer' : (isDebit ? 'Expense' : 'Income'), amount: r2(amount), date: parseDate(t) || today,
      mode: 'UPI', to: atm && isDebit ? 'Cash' : '', desc: atm ? 'ATM withdrawal' : (who ? who[1].trim() : ''), ref: ref ? ref[1] : ''
    };
  }

  function csvRows(text) {
    var rows = [], row = [], f = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  /* Payee name and UPI ID from a narration such as "UPI/DR/4012.../KABAB CENTER/YESB/kabab@ybl". */
  function payee(narration) {
    var t = String(narration || '').replace(/\s+/g, ' ').trim();
    var seg = t.split('/').map(function (x) { return x.trim(); });
    // Indian Bank: CODE+UPI / name / account / UPI ID / UPI / reference / note
    if (/UPI$/.test(seg[0]) && seg.length > 4 && seg[3].indexOf('@') > -1) return { name: seg[1].slice(0, 40), upi: seg[3] };
    var id = (t.match(/[A-Za-z0-9._]+(?:-\d+)?@[A-Za-z]{2,}/) || [''])[0];
    var parts = t.replace(id, ' ').split(/[\/\-|:*]+/).map(function (x) { return x.trim(); });
    var name = parts.filter(function (x) {
      var skip = /^(upi|imps|neft|rtgs|pos|ach|p2a|p2m|p2p|dr|cr|debit|credit|payment|pay|to|from|by|transfer|atm|bank|ybl|ibl|axl|okaxis|oksbi|okicici|okhdfcbank|[A-Z]{4}0?)$/i;
      return /[A-Za-z]{3}/.test(x) && !/\d{4,}/.test(x) && !x.split(' ').every(function (w) { return /^(upi|imps|neft|rtgs|dr|cr|to|from|by|transfer|payment)$/i.test(w) || (x.indexOf(' ') < 0 && skip.test(w)); });
    })[0] || '';
    if (!name && !id) name = t.replace(/\d{6,}/g, '').slice(0, 40).trim();
    return { name: name.slice(0, 40), upi: id };
  }
  /* Every transaction in a CSV statement. */
  function parseStatement(text) {
    var rows = Array.isArray(text) ? text : csvRows(text), h = -1, col = {};
    for (var i = 0; i < rows.length && h < 0; i++) {
      var c = rows[i].map(norm), find = function (re) { for (var j = 0; j < c.length; j++) if (re.test(c[j])) return j; return -1; };
      var d = find(/date/), db = find(/debit|withdraw/), cr = find(/credit|deposit/), a = find(/amount/);
      if (d > -1 && (db > -1 || a > -1)) { h = i; col = { d: d, db: db, cr: cr, a: a, n: find(/narration|description|particular|remark|detail/), k: find(/^(dr ?\/ ?cr|cr ?\/ ?dr|type)$/) }; }
    }
    if (h < 0) throw new Error('No date and amount columns found in this file.');
    var num = function (v) { return +String(v || '').replace(/[^\d.\-]/g, '') || 0; };
    var seen = {}, out = [];
    rows.slice(h + 1).forEach(function (r) {
      var date = parseDate(r[col.d]); if (!date) return;
      var v = 0, type = 'Expense';
      if (col.db > -1) { v = Math.abs(num(r[col.db])); if (!v && col.cr > -1) { v = Math.abs(num(r[col.cr])); type = 'Income'; } }
      else {
        var x = num(r[col.a]), mark = norm(col.k > -1 ? r[col.k] : String(r[col.a]).replace(/[^a-z]/gi, ''));
        v = Math.abs(x); type = /^(cr|credit)/.test(mark) ? 'Income' : /^(dr|debit)/.test(mark) || x < 0 ? 'Expense' : 'Income';
      }
      if (!v) return;
      var n = col.n > -1 ? String(r[col.n]) : '', p = payee(n);
      // A UPI line is a payment even if a name or note mentions ATM.
      var atm = type === 'Expense' && !p.upi && !/upi/i.test(n) && /\b(atm|nwd|cash wdl|cash w(ith)?d(rawa)?l)\b/i.test(n);
      // Identifies the line if the same statement is uploaded again.
      var key = [date, type, v, n.replace(/\s+/g, ' ')].join('|');
      seen[key] = (seen[key] || 0) + 1;
      out.push({ key: key + '#' + seen[key], type: atm ? 'Transfer' : type, date: date, amount: r2(v), mode: 'UPI', to: atm ? 'Cash' : '', desc: atm ? 'ATM withdrawal' : p.name, upi: p.upi });
    });
    return out;
  }
  /* Pairs statement lines with entries already typed in: exact first, then rounded amounts within a day. */
  function matchStatement(lines, entries) {
    var free = entries.filter(function (e) { return e.mode === 'UPI'; });
    var dir = function (t) { return t === 'Income' ? 'in' : 'out'; };
    var pass = function (test, kind) {
      lines.forEach(function (l) {
        if (l.match) return;
        for (var i = 0; i < free.length; i++) {
          var e = free[i];
          if (dir(e.type) === dir(l.type) && test(e, l)) { l.match = { kind: kind, id: e.id }; free.splice(i, 1); return; }
        }
      });
    };
    var near = function (e, l) { return e.date >= addDays(l.date, -1) && e.date <= addDays(l.date, 1); };
    lines.forEach(function (l) { delete l.match; });
    pass(function (e, l) { return e.date === l.date && Math.abs(e.amount) === l.amount; }, 'exact');
    pass(function (e, l) { return near(e, l) && Math.abs(Math.abs(e.amount) - l.amount) <= Math.max(10, l.amount * 0.05); }, 'close');
    return lines;
  }

  /* One queued change. Used on the phone (offline view) and mirrored by the server. */
  function applyOp(data, op) {
    var drop = function (list, id) { return list.filter(function (x) { return x.id !== id; }); };
    if (op.kind === 'entry') data.entries = drop(data.entries, op.entry.id).concat([op.entry]);
    if (op.kind === 'delete') data.entries = drop(data.entries, op.id);
    if (op.kind === 'review') data.review = drop(data.review || [], op.id);
    if (op.kind === 'settings') Object.keys(op.settings).forEach(function (k) { data.settings[k] = op.settings[k]; });
    if (op.kind === 'category') {
      var c = op.category, old = norm(op.oldName || c.name);
      data.categories.forEach(function (x) {
        if (norm(x.name) !== old) return;
        // Past entries still carry the old name, so every earlier version must answer to it.
        if (old !== norm(c.name)) x.keywords = [x.keywords, x.name].filter(Boolean).join(', ');
        x.name = c.name;
      });
      data.categories = data.categories.filter(function (x) { return !(norm(x.name) === norm(c.name) && x.from === c.from); }).concat([c]);
      // A change from this month also replaces any later-dated version.
      data.categories = data.categories.filter(function (x) { return !(norm(x.name) === norm(c.name) && x.from > c.from); });
    }
    return data;
  }

  return { norm: norm, r2: r2, rs: rs, addDays: addDays, defaultCategories: defaultCategories, DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    catsFor: catsFor, findCat: findCat, compute: compute, parseQuick: parseQuick, parseDate: parseDate, parseSms: parseSms, payee: payee, parseStatement: parseStatement, matchStatement: matchStatement, applyOp: applyOp };
})();
if (typeof module !== 'undefined') module.exports = BL;
