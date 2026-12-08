/* Cumulus Bank Smart Filter - Tableau data app (generic FINS demo, fictitious bank). ALL DATA IS SYNTHETIC.
 * One smart search box + switchable org hierarchies (PM / RM / analyst / org) + facets with live counts replace the
 * legacy panel of ~30 level dropdowns across 15 reports. Plain JS, no libraries, no innerHTML with data.
 * Data comes from loader.js (live published "AQR Model" source, as the viewer; or the built-in snapshot).
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ helpers
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) { return; }
        if (k === 'class') { el.className = v; } else if (k === 'text') { el.textContent = v; } else if (k === 'html') { el.innerHTML = v; }
        else if (k.slice(0, 2) === 'on') { el.addEventListener(k.slice(2), v); } else { el.setAttribute(k, v === true ? '' : v); }
      });
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    if (kids === null || kids === undefined || kids === false) { return el; }
    if (Array.isArray(kids)) { kids.forEach(function (k) { add(el, k); }); return el; }
    el.appendChild(typeof kids === 'string' || typeof kids === 'number' ? document.createTextNode(String(kids)) : kids);
    return el;
  }
  function clear(el) { while (el.firstChild) { el.removeChild(el.firstChild); } return el; }
  function money(v) {
    var a = Math.abs(v);
    if (a >= 1e9) { return '$' + (v / 1e9).toFixed(2) + 'B'; }
    if (a >= 1e6) { return '$' + (v / 1e6).toFixed(1) + 'M'; }
    if (a >= 1e3) { return '$' + Math.round(v / 1e3) + 'K'; }
    return '$' + Math.round(v);
  }
  function fmtInt(n) { return n.toLocaleString('en-US'); }
  function lc(s) { return String(s || '').toLowerCase(); }
  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  var TODAY = (function () { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }());
  function daysTo(iso) { return iso ? Math.round((Date.parse(iso + 'T00:00:00') - TODAY) / 864e5) : null; }
  function shortDate(iso) {
    if (!iso) { return '—'; }
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function dedupe(path) { var out = []; path.forEach(function (p) { if (p && out[out.length - 1] !== p) { out.push(p); } }); return out; }

  // ------------------------------------------------------------------ fields
  var F = {
    cust: 'Customer', ob: 'Obligor', pm: 'Portfolio Manager', rm: 'Relationship Manager', pma: 'Portfolio Monitoring Analyst',
    tl: 'Team Lead', seg: 'Segment', reg: 'Region', cat: 'Category', mi: 'Monitoring Item', rt: 'Report', prod: 'Product',
    ind: 'Industry', fq: 'Frequency', cov: 'Covenant Status', frg: 'FRG Managed?', pr: 'Priority', st: 'Status',
    mid: 'Monitoring ID', obl: 'Obligation', obn: 'Obligor Number', dr: 'Deactivation Reason',
    p4: 'PM - Level04', p5: 'PM - Level05', p6: 'PM - Level06', r4: 'RM - Level04', r5: 'RM - Level05', a4: 'PM Analyst - Level04'
  };
  var REPORTS = ['Past Due & Upcoming Monitoring', 'Failed Covenants', 'Failed Borrowing Base', 'Waived Compliance',
    'Deactivated Monitoring Items', 'Payment Delinquency'];
  var FACETS = ['cat', 'st', 'pr', 'fq', 'frg', 'prod', 'reg', 'dr'];
  var DICT_FIELDS = ['cust', 'ob', 'pm', 'rm', 'pma', 'tl', 'seg', 'reg', 'cat', 'mi', 'rt', 'prod', 'ind', 'fq', 'cov', 'frg', 'pr', 'st',
    'mid', 'obl', 'obn', 'p4', 'p5', 'p6', 'r4', 'a4'];
  var HIER = {
    pm: { label: 'PM hierarchy', hint: 'PM - Level03 → Level07', levels: ['p3', 'p4', 'p5', 'p6', 'p7'] },
    rm: { label: 'RM hierarchy', hint: 'RM - Level04 → Level06', levels: ['r4', 'r5', 'r6'] },
    pma: { label: 'Analyst hierarchy', hint: 'PM Analyst - Level04 → Level05', levels: ['a4', 'a5'] },
    org: { label: 'Segment · Team · PM', hint: 'business view', levels: ['seg', 'tl', 'pm'] }
  };
  var SYN = {
    'cre': ['seg', 'Commercial Real Estate'], 'commercial real estate': ['seg', 'Commercial Real Estate'],
    'middle market': ['seg', 'Middle Market'], 'mm': ['seg', 'Middle Market'], 'business banking': ['seg', 'Business Banking'],
    'bb': ['seg', 'Business Banking'], 'csg': ['seg', 'Corporate Specialty Group'], 'asset finance': ['seg', 'Asset Finance'],
    'past due and upcoming': ['rt', 'Past Due & Upcoming Monitoring'], 'past due & upcoming': ['rt', 'Past Due & Upcoming Monitoring'],
    'upcoming': ['rt', 'Past Due & Upcoming Monitoring'], 'failed covenants': ['rt', 'Failed Covenants'], 'failed covenant': ['rt', 'Failed Covenants'],
    'failed borrowing base': ['rt', 'Failed Borrowing Base'], 'borrowing base': ['rt', 'Failed Borrowing Base'],
    'waived': ['rt', 'Waived Compliance'], 'waivers': ['rt', 'Waived Compliance'], 'deactivated': ['rt', 'Deactivated Monitoring Items'],
    'delinquent': ['rt', 'Payment Delinquency'], 'delinquency': ['rt', 'Payment Delinquency'], 'dpd': ['rt', 'Payment Delinquency'],
    'covenant': ['cat', 'Financial Covenant'], 'covenants': ['cat', 'Financial Covenant'], 'maturing': ['cat', 'Maturity'],
    'maturities': ['cat', 'Maturity'], 'reviews': ['cat', 'Review'], 'financials': ['cat', 'Reporting Requirement'],
    'breach': ['cov', 'Breach'], 'frg': ['frg', 'FRG'], 'non-frg': ['frg', 'Non-FRG'],
    'dscr': ['mi', 'Debt Service Coverage (DSCR)'], 'bbc': ['mi', 'Borrowing Base Certificate'], 'tnw': ['mi', 'Tangible Net Worth (TNW)'],
    'rent roll': ['mi', 'Rent Roll'], 'high priority': ['pr', 'High'], 'in progress': ['st', 'In Progress'], 'resolved': ['st', 'Resolved'],
    'carolina': ['reg', 'Carolinas'], 'carolinas': ['reg', 'Carolinas']
  };
  var DUE_BUCKETS = [['od', 'Overdue', -1e9, -1], ['d30', 'Next 30 days', 0, 30], ['d60', '31–60 days', 31, 60], ['d90', '61–90 days', 61, 90], ['d90p', '90+ days', 91, 1e9]];
  var EXP_STEPS = [[0, 'Any'], [1e6, '≥ $1M'], [5e6, '≥ $5M'], [10e6, '≥ $10M'], [25e6, '≥ $25M']];

  // ------------------------------------------------------------------ state
  var ROWS = [], DICT = [], TREES = {}, MODE = '', ERR = '', LOAD_MS = 0, FILTER_MS = 0, ROWS_GEN = 0;
  var PHASE = 'all', BOOK_MS = 0, STATS = null, BOOK = null;   // PHASE: 'book' while the rest of the bank loads in the background
  var S = freshState();
  var ROW_CAP = 100;   // rows drawn per expanded group before a "show more" link
  var TIER = 'std', WIDTH = 0;   // responsive layout: compact < 1100 px <= std < 1600 px <= wide
  function freshState() {
    return { sel: { st: ['Open', 'In Progress'] }, who: [], whoAll: false, hier: 'pm', due: [], expMin: 0, rrMin: 0, flags: [], text: [],
      groupBy: 'cust', sort: 'due', open: {}, limit: 40, rowCap: {}, view: 'All open items', collapsed: {}, expandAll: undefined, noteFor: null };
  }
  var VIEWS = [
    ['All open items', function () { return {}; }],
    ['Past due & upcoming · 60 days', function () { return { sel: { st: ['Open', 'In Progress'], rt: ['Past Due & Upcoming Monitoring'] }, due: ['od', 'd30', 'd60'] }; }],
    ['Failed covenants & borrowing base', function () { return { sel: { st: ['Open', 'In Progress'], rt: ['Failed Covenants', 'Failed Borrowing Base'] } }; }],
    ['Delinquency · quarter-end watch', function () { return { sel: { st: ['Open', 'In Progress'], rt: ['Payment Delinquency'] }, groupBy: 'cust', sort: 'exp' }; }],
    ['Deactivations to review', function () { return { sel: { st: ['Open'], rt: ['Deactivated Monitoring Items'] } }; }],
    ['FRG watch list', function () { return { sel: { st: ['Open', 'In Progress'], frg: ['FRG'] } }; }],
    ['No comment logged', function () { return { flags: ['nocomment'] }; }]
  ];

  // ------------------------------------------------------------------ prepare data
  function prepare(rows) {
    // per-obligation values (obligor, customer, hierarchy paths) are the same for every item on that obligation, so they are
    // derived once per obligation and shared: at 300K items that is ~2.6K computations instead of 300K
    var per = {};
    rows.forEach(function (r) {
      r.days = daysTo(r.due);
      r.open = r.st !== 'Resolved';
      r.overdue = r.open && r.days !== null && r.days < 0;
      r.bucket = !r.open ? 'done' : r.days < 0 ? 'od' : r.days <= 30 ? 'd30' : r.days <= 60 ? 'd60' : r.days <= 90 ? 'd90' : 'd90p';
      r.lcAge = r.lct ? -daysTo(r.lct) : null;
      r.cust = r.cust || r.ob;
      var o = r.obl ? per[r.obl] : null;
      if (!o) {
        o = { hp: {}, hay: lc([r.cust, r.ob, r.obn, r.pm, r.rm, r.pma, r.tl, r.prod, r.ind].join(' | ')) };
        Object.keys(HIER).forEach(function (k) { o.hp[k] = dedupe(HIER[k].levels.map(function (l) { return r[l]; })); });
        if (r.obl) { per[r.obl] = o; }
      }
      r.hp = o.hp;
      r.hay = lc([r.mi, r.mid, r.obl, r.lc, r.cat, r.rt, r.ap, r.dr, r.dc].join(' | ')) + ' | ' + o.hay;
    });
    DICT = [];
    DICT_FIELDS.forEach(function (f) {
      var seen = new Map();
      rows.forEach(function (r) {
        var v = r[f];
        if (!v) { return; }
        var e = seen.get(v);
        if (e) { e.n += 1; return; }
        e = { f: f, v: v, key: lc(v), n: 1 };
        seen.set(v, e);
        DICT.push(e);
      });
    });
    DICT.sort(function (a, b) { return b.key.length - a.key.length; });
    TREES = {};
    Object.keys(HIER).forEach(function (k) {
      var root = { kids: {} }, done = new Set();
      rows.forEach(function (r) {
        if (done.has(r.hp)) { return; }   // shared per obligation: walk each distinct path once
        done.add(r.hp);
        var n = root; r.hp[k].forEach(function (p) { n = n.kids[p] = n.kids[p] || { kids: {} }; });
      });
      TREES[k] = root;
    });
    ROWS_GEN += 1;
  }

  // ------------------------------------------------------------------ filtering
  function startsWith(a, p) { for (var i = 0; i < p.length; i++) { if (a[i] !== p[i]) { return false; } } return true; }
  // compile the current filter state into one row test. It returns null when the row passes, the name of the ONE skippable
  // criterion it fails (a facet field, 'who', 'due', 'exp' or 'rr'), or '*' when it fails two or more (or a non-skippable one).
  // One pass then yields the results AND every facet's "counts if this facet were cleared", instead of 15 full passes.
  function compile() {
    var keys = Object.keys(S.sel).filter(function (k) { return S.sel[k] && S.sel[k].length; });
    var sets = keys.map(function (k) { var o = Object.create(null); S.sel[k].forEach(function (v) { o[v] = 1; }); return o; });
    var byH = {};
    S.who.forEach(function (w) { (byH[w.h] = byH[w.h] || []).push(w.path); });
    var hs = Object.keys(byH), whoAll = S.whoAll, due = S.due.length ? S.due : null, expMin = S.expMin, rrMin = S.rrMin;
    var flags = S.flags, texts = S.text.map(lc);
    function coveredIn(r, x) { var ps = byH[x]; for (var j = 0; j < ps.length; j++) { if (startsWith(r.hp[x], ps[j])) { return true; } } return false; }
    return function (r) {
      var fail = null, i;
      for (i = 0; i < texts.length; i++) { if (r.hay.indexOf(texts[i]) < 0) { return '*'; } }
      for (i = 0; i < flags.length; i++) {
        var fl = flags[i];
        if (fl === 'nocomment' && (r.lc || noteFor(r.id))) { return '*'; }
        if (fl === 'stale' && r.lcAge !== null && r.lcAge <= 30) { return '*'; }
        if (fl === 'overdue' && !r.overdue) { return '*'; }
      }
      for (i = 0; i < keys.length; i++) { if (!sets[i][r[keys[i]]]) { if (fail) { return '*'; } fail = keys[i]; } }
      if (hs.length) {
        var hit = whoAll ? hs.every(function (x) { return coveredIn(r, x); }) : hs.some(function (x) { return coveredIn(r, x); });
        if (!hit) { if (fail) { return '*'; } fail = 'who'; }
      }
      if (due && due.indexOf(r.bucket) < 0) { if (fail) { return '*'; } fail = 'due'; }
      if (expMin && r.dexp < expMin) { if (fail) { return '*'; } fail = 'exp'; }
      if (rrMin && r.rr < rrMin) { if (fail) { return '*'; } fail = 'rr'; }
      return fail;
    };
  }
  var FCACHE = null;
  function filterSig() {
    var notes = S.flags.indexOf('nocomment') >= 0 ? Object.keys(NOTE_CACHE).length + ':' + Object.keys(SHARED).length : '';
    return ROWS_GEN + '|' + notes + '|' + JSON.stringify([S.sel, S.who, S.whoAll, S.due, S.expMin, S.rrMin, S.flags, S.text]);
  }
  // filtered(null) = the result rows; filtered(k) = rows that would show if criterion k were cleared (for that facet's counts)
  function filtered(skip) {
    var sig = filterSig();
    if (!FCACHE || FCACHE.sig !== sig) {
      var test = compile(), base = [], extra = {};
      for (var i = 0; i < ROWS.length; i++) {
        var x = test(ROWS[i]);
        if (x === null) { base.push(ROWS[i]); } else if (x !== '*') { (extra[x] = extra[x] || []).push(ROWS[i]); }
      }
      FCACHE = { sig: sig, base: base, extra: extra };
    }
    if (!skip) { return FCACHE.base.slice(); }
    var e = FCACHE.extra[skip];
    return e ? FCACHE.base.concat(e) : FCACHE.base;
  }
  function countBy(rows, f) { var c = {}; rows.forEach(function (r) { c[r[f]] = (c[r[f]] || 0) + 1; }); return c; }

  // ------------------------------------------------------------------ smart search parser
  function parse(input) {
    var q = ' ' + lc(input).replace(/[,;]+/g, ' ') + ' ', out = { sel: [], due: null, expMin: null, rrMin: null, flags: [], text: [] }, m;
    function cut(re) { q = q.replace(re, ' '); }
    m = q.match(/(?:over|above|more than|greater than|>=?|at least)\s*\$?\s*([\d.]+)\s*(k|m|mm|b|bn)?\b/);
    if (m) { out.expMin = Number(m[1]) * ({ k: 1e3, m: 1e6, mm: 1e6, b: 1e9, bn: 1e9 }[m[2]] || (Number(m[1]) < 1000 ? 1e6 : 1)); cut(m[0]); }
    m = q.match(/(?:due|maturing|within|in|next)\s+(?:the\s+)?(?:next\s+)?(\d+)\s*(day|days|d|week|weeks|wk)\b/);
    if (m) {
      var n = Number(m[1]) * (/^w/.test(m[2]) ? 7 : 1);
      out.due = DUE_BUCKETS.filter(function (b) { return b[0] !== 'od' && b[2] <= n; }).map(function (b) { return b[0]; });
      cut(m[0]);
    }
    if (/\bthis week\b/.test(q)) { out.due = ['d30']; cut(/\bthis week\b/); }
    m = q.match(/\b(?:rated|rating|risk rating|rr)\s*(\d+)\s*\+?/);
    if (m) { out.rrMin = Number(m[1]); cut(m[0]); }
    if (/\bcriticized\b/.test(q)) { out.rrMin = 8; cut(/\bcriticized\b/); }
    if (/\b(no comments?|uncommented|without comments?)\b/.test(q)) { out.flags.push('nocomment'); cut(/\b(no comments?|uncommented|without comments?)\b/); }
    if (/\b(stale|no update|not updated)\b/.test(q)) { out.flags.push('stale'); cut(/\b(stale|no update|not updated)\b/); }
    if (/\b(overdue|late)\b/.test(q)) { out.flags.push('overdue'); cut(/\b(overdue|late)\b/); }
    DICT.forEach(function (d) {   // longest exact values first (names, hierarchy nodes, monitoring items...)
      if (d.key.length < 4) { return; }
      var i = q.indexOf(' ' + d.key + ' ');
      if (i >= 0) { out.sel.push([d.f, d.v]); q = q.slice(0, i) + ' ' + q.slice(i + d.key.length + 1); }
    });
    Object.keys(SYN).sort(function (a, b) { return b.length - a.length; }).forEach(function (k) {
      var re = new RegExp('(^|\\s)' + esc(k) + '(?=\\s)');
      if (re.test(q)) { out.sel.push(SYN[k]); q = q.replace(re, ' '); }
    });
    q.split(/\s+/).filter(function (w) { return w.length >= 3 && ['and', 'the', 'for', 'with', 'all', 'show', 'items', 'me', 'my', 'due'].indexOf(w) < 0; })
      .forEach(function (w) { out.text.push(w); });
    return out;
  }
  function applyParsed(p) {
    p.sel.forEach(function (fv) { toggleSel(fv[0], fv[1], true); });
    if (p.due) { S.due = p.due; }
    if (p.expMin) { S.expMin = p.expMin; }
    if (p.rrMin) { S.rrMin = p.rrMin; }
    p.flags.forEach(function (f) { if (S.flags.indexOf(f) < 0) { S.flags.push(f); } });
    p.text.forEach(function (t) { if (S.text.indexOf(t) < 0) { S.text.push(t); } });
    S.view = null; S.limit = 40;
  }
  function suggestions(input) {
    var t = lc(input).trim();
    if (t.length < 2) { return []; }
    var base = filtered(null), seen = {}, out = [], live = {};
    base.forEach(function (r) { DICT_FIELDS.forEach(function (f) { var k = f + '|' + r[f]; live[k] = (live[k] || 0) + 1; }); });
    [t, t.split(/\s+/).slice(-3).join(' '), t.split(/\s+/).slice(-2).join(' '), t.split(/\s+/).pop()].forEach(function (frag) {
      if (!frag || frag.length < 2) { return; }
      DICT.forEach(function (d) {
        if (out.length >= 9 || seen[d.f + d.v]) { return; }
        var i = d.key.indexOf(frag);
        if (i === 0 || (i > 0 && /[\s(-]/.test(d.key.charAt(i - 1)))) { seen[d.f + d.v] = 1; out.push({ f: d.f, v: d.v, n: live[d.f + '|' + d.v] || 0, frag: frag }); }
      });
    });
    out.sort(function (a, b) { return (b.n > 0) - (a.n > 0) || b.n - a.n; });
    return out.slice(0, 8);
  }

  // ------------------------------------------------------------------ state mutators
  function toggleSel(f, v, on) {
    var a = S.sel[f] = S.sel[f] || [];
    var i = a.indexOf(v);
    if (on === undefined) { on = i < 0; }
    if (on && i < 0) { a.push(v); }
    if (!on && i >= 0) { a.splice(i, 1); }
    if (!a.length) { delete S.sel[f]; }
    S.view = null; S.limit = 40;
  }
  function whoKey(w) { return w.h + ':' + w.path.join('|'); }
  function toggleWho(hk, path) {
    var key = hk + ':' + path.join('|'), i = -1;
    S.who.forEach(function (w, j) { if (whoKey(w) === key) { i = j; } });
    if (i >= 0) { S.who.splice(i, 1); } else {
      S.who = S.who.filter(function (w) { return whoKey(w).indexOf(key + '|') !== 0; });   // picking a parent replaces its children
      S.who.push({ h: hk, path: path });
    }
    S.view = null; S.limit = 40;
  }
  function setView(name, fn) {
    var keep = { groupBy: S.groupBy, sort: S.sort, hier: S.hier };
    S = freshState(); S.groupBy = keep.groupBy; S.sort = keep.sort; S.hier = keep.hier;
    var v = fn();
    Object.keys(v).forEach(function (k) { S[k] = v[k]; });
    S.view = name;
    render();
  }

  // "My book": one hierarchy node the viewer saves. Next time the app queries that slice first and shows it in ~2 s while the
  // rest of the bank loads in the background. Stored per browser; the server filter is the shallowest level holding the node.
  function bookFrom(w) {
    var levels = HIER[w.h].levels, name = w.path[w.path.length - 1], r = null, i;
    for (i = 0; i < ROWS.length && !r; i++) { if (startsWith(ROWS[i].hp[w.h], w.path)) { r = ROWS[i]; } }
    if (!r) { return null; }
    for (i = 0; i < levels.length; i++) {
      if (r[levels[i]] === name && window.AqrData && AqrData.caption(levels[i])) {
        return { h: w.h, path: w.path.slice(), caption: AqrData.caption(levels[i]), value: name, label: name };
      }
    }
    return null;
  }
  function isBook(w) { return !!BOOK && w.h === BOOK.h && w.path.join('|') === BOOK.path.join('|'); }
  function myBookState() { return { who: [{ h: BOOK.h, path: BOOK.path.slice() }], hier: BOOK.h }; }

  // ------------------------------------------------------------------ per-viewer storage: saved views + demo comments
  var STORE = 'cumulus-smart-filter-views-v1', NOTES = 'cumulus-smart-filter-notes-v1', BOOK_KEY = 'cumulus-smart-filter-book-v1';
  function load(key, dflt) { try { return JSON.parse(localStorage.getItem(key) || dflt); } catch (e) { return JSON.parse(dflt); } }
  function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage unavailable */ } }
  // comments: shared Google Sheet (via the Apps Script web app in config.js) when configured, this browser otherwise
  var CFG = window.AQR_COMMENTS || {}, SHEET_ON = !!CFG.url, SHEET_STATE = SHEET_ON ? 'connecting' : 'off';
  var NOTE_CACHE = load(NOTES, '{}'), SHARED = {}, SHEET_ERR = '';
  function stamp(d) { return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function noteFor(id) {
    var mine = NOTE_CACHE[id], shared = SHARED[id];
    if (mine && (!shared || mine.state !== 'synced')) { return mine; }
    return shared || null;
  }
  // Comment transport. Tried in order until one works, then remembered for the session:
  //   1. fetch() to CFG.publicUrl (works when the web app is deployed with Who has access = Anyone; Google answers with CORS *)
  //   2. JSONP <script> to CFG.url (works for an "Anyone within <domain>" deployment: script tags send the viewer's Google
  //      sign-in and need no CORS)
  var ROUTE = null, JSONP_N = 0;
  function sheetUrl(params, base) {
    var q = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k] || ''); }).join('&');
    base = base || CFG.url;
    return base + (base.indexOf('?') < 0 ? '?' : '&') + q + '&key=' + encodeURIComponent(CFG.key || '');
  }
  function viaFetch(params) {
    if (!CFG.publicUrl) { return Promise.reject(new Error('no public url')); }
    return fetch(sheetUrl(params, CFG.publicUrl), { method: 'GET', redirect: 'follow', credentials: 'omit' })
      .then(function (res) { return res.json(); });
  }
  function viaJsonp(params) {
    return new Promise(function (resolve, reject) {
      var cb = '__aqrCb' + (++JSONP_N), el = document.createElement('script'), done = false;
      var fin = function (err, j) { if (done) { return; } done = true; delete window[cb]; el.remove(); if (err) { reject(err); } else { resolve(j); } };
      window[cb] = function (j) { fin(null, j); };
      el.onerror = function () { fin(new Error('script blocked')); };
      setTimeout(function () { fin(new Error('timed out')); }, 10000);
      el.src = sheetUrl(Object.assign({ callback: cb }, params));
      document.head.appendChild(el);
    });
  }
  function sheetCall(params) {
    var ok = function (j) { if (!j || !j.ok) { throw new Error(j && j.error || 'bad reply'); } return j; };
    if (ROUTE) { return ROUTE(params).then(ok); }
    return viaFetch(params).then(ok).then(function (j) { ROUTE = viaFetch; return j; }, function (e1) {
      return viaJsonp(params).then(ok).then(function (j) { ROUTE = viaJsonp; return j; }, function (e2) {
        throw new Error('fetch: ' + (e1 && e1.message || e1) + ' · script: ' + (e2 && e2.message || e2));
      });
    });
  }
  function loadShared() {
    if (!SHEET_ON) { return; }
    sheetCall({ action: 'list' }).then(function (j) {
      SHARED = {};
      (j.comments || []).forEach(function (c) {
        var prev = SHARED[c.itemId];
        if (!prev || c.ts > prev.iso) { SHARED[c.itemId] = { text: c.comment, author: c.author, iso: c.ts, ts: stamp(new Date(c.ts)), state: 'shared' }; }
      });
      Object.keys(NOTE_CACHE).forEach(function (id) { if (NOTE_CACHE[id].state === 'synced') { delete NOTE_CACHE[id]; } });
      save(NOTES, NOTE_CACHE);
      SHEET_STATE = 'ok'; render();
    }).catch(function (e) { SHEET_ERR = String(e && e.message || e); SHEET_STATE = 'error: ' + SHEET_ERR; render(); });
  }
  function addNote(r, text, author) {
    NOTE_CACHE[r.id] = { text: text, author: author || 'You', ts: stamp(new Date()), state: SHEET_ON ? 'saving' : 'local' };
    save(NOTES, NOTE_CACHE);
    if (!SHEET_ON) { return; }
    var params = { action: 'add', itemId: r.id, monitoringId: r.mid, report: r.rt, customer: r.cust, obligor: r.ob, monitoringItem: r.mi,
      comment: text, author: author || 'Demo user' };
    sheetCall(params).then(function () {
      SHARED[r.id] = { text: text, author: author || 'Demo user', iso: new Date().toISOString(), ts: stamp(new Date()), state: 'shared' };
      delete NOTE_CACHE[r.id]; save(NOTES, NOTE_CACHE); SHEET_STATE = 'ok'; render();
    }).catch(function (e) {
      // Fallback: a top-level pop-up visit carries the viewer's Google sign-in and isn't subject to the frame's network rules.
      SHEET_ERR = String(e && e.message || e);
      var w = null;
      try { w = window.open(sheetUrl(Object.assign({ mode: 'popup' }, params)), 'aqr_comment_save', 'width=460,height=220'); } catch (x) { w = null; }
      if (w) {
        NOTE_CACHE[r.id].state = 'popup'; save(NOTES, NOTE_CACHE); SHEET_STATE = 'popup'; render();
        setTimeout(function () { try { w.close(); } catch (x) { /* already closed */ } }, 4000);
      } else {
        NOTE_CACHE[r.id].state = 'local'; save(NOTES, NOTE_CACHE); SHEET_STATE = 'error: ' + SHEET_ERR + ' · pop-up blocked'; render();
      }
    });
  }
  function savedViews() { return load(STORE, '[]'); }
  function saveView(name) {
    var list = savedViews().filter(function (v) { return v.name !== name; });
    list.push({ name: name, state: { sel: S.sel, who: S.who, whoAll: S.whoAll, due: S.due, expMin: S.expMin, rrMin: S.rrMin, flags: S.flags, text: S.text } });
    save(STORE, list.slice(-8));
  }

  // ------------------------------------------------------------------ chips + sentence
  function chips() {
    var c = [];
    Object.keys(S.sel).forEach(function (f) { c.push({ label: F[f] + ': ' + S.sel[f].join(', '), clear: function () { delete S.sel[f]; } }); });
    S.who.forEach(function (w) {
      c.push({ label: HIER[w.h].label.replace(' hierarchy', '') + ': ' + w.path[w.path.length - 1], clear: function () { toggleWho(w.h, w.path); } });
    });
    if (S.due.length) {
      c.push({ label: 'Due: ' + DUE_BUCKETS.filter(function (b) { return S.due.indexOf(b[0]) >= 0; }).map(function (b) { return b[1]; }).join(', '), clear: function () { S.due = []; } });
    }
    if (S.expMin) { c.push({ label: 'Direct exposure ≥ ' + money(S.expMin), clear: function () { S.expMin = 0; } }); }
    if (S.rrMin) { c.push({ label: 'Risk rating ≥ ' + S.rrMin, clear: function () { S.rrMin = 0; } }); }
    S.flags.forEach(function (fl) {
      c.push({ label: { nocomment: 'No comment logged', stale: 'No comment in 30+ days', overdue: 'Overdue' }[fl], clear: function () { S.flags.splice(S.flags.indexOf(fl), 1); } });
    });
    S.text.forEach(function (t) { c.push({ label: '“' + t + '” anywhere', clear: function () { S.text.splice(S.text.indexOf(t), 1); } }); });
    return c;
  }
  function sentence(rows) {
    var parts = [], st = S.sel.st;
    var what = st && st.length === 2 && st.indexOf('Open') >= 0 && st.indexOf('In Progress') >= 0 ? 'open' : st ? st.join(' / ').toLowerCase() : 'all';
    parts.push('Showing ' + fmtInt(rows.length) + ' ' + what + ' items');
    if (S.sel.rt) { parts.push('from ' + S.sel.rt.join(', ')); }
    if (S.sel.cat || S.sel.mi) { parts.push('for ' + [].concat(S.sel.cat || [], S.sel.mi || []).join(', ')); }
    if (S.who.length) { parts.push('covered by ' + S.who.map(function (w) { return w.path[w.path.length - 1]; }).join(S.whoAll ? ' and ' : ' or ')); }
    if (S.sel.reg) { parts.push('in ' + S.sel.reg.join(', ')); }
    if (S.due.length) { parts.push('due ' + DUE_BUCKETS.filter(function (b) { return S.due.indexOf(b[0]) >= 0; }).map(function (b) { return b[1].toLowerCase(); }).join(' or ')); }
    if (S.expMin) { parts.push('with direct exposure of at least ' + money(S.expMin)); }
    return parts.join(' ') + '.';
  }

  // ------------------------------------------------------------------ render
  var root, refs = {};
  function render() {
    var t0 = now();
    var rows = filtered(null);
    FILTER_MS = now() - t0;
    renderChips(rows);
    renderReports();
    renderSide();
    renderResults(rows);
    var fms = Math.max(1, Math.round(FILTER_MS)) + ' ms';
    refs.perf.classList.toggle('loading', PHASE === 'book');
    refs.perf.textContent = PHASE === 'book' ? 'Your book: ' + fmtInt(ROWS.length) + ' items in ' + (BOOK_MS / 1000).toFixed(1) + ' s · loading the rest of the bank… · filters ' + fms
      : PHASE === 'partial' ? 'Showing your book only (' + fmtInt(ROWS.length) + ') · the rest did not load · filters ' + fms
      : 'Loaded ' + fmtInt(ROWS.length) + ' in ' + (LOAD_MS / 1000).toFixed(1) + ' s' + (BOOK_MS ? ' (your book in ' + (BOOK_MS / 1000).toFixed(1) + ' s)' : '') + ' · filters ' + fms;
    refs.perf.title = (STATS ? 'Live queries: ' + STATS.queries + (STATS.wide ? ' (wide fallback)' : ' (slim: obligation lookup + items' + (STATS.book ? ' + your book first' : '') + ')') : 'Built-in snapshot') + (ERR ? '\n' + ERR : '');
    var st = SHEET_STATE, cls = st === 'ok' || st === 'popup' ? 'ok' : st === 'off' ? 'off' : st === 'connecting' ? 'wait' : 'bad';
    refs.cstat.className = 'cstat ' + cls;
    refs.cstat.textContent = st === 'off' ? 'Comments: this browser only' : st === 'ok' ? 'Comments → Google Sheet ✓'
      : st === 'popup' ? 'Comments → Google Sheet (via pop-up)' : st === 'connecting' ? 'Comments: connecting to Google Sheet…' : 'Comments: sheet unreachable – ' + SHEET_ERR;
    refs.cstat.title = 'Comment target: ' + (CFG.url || 'none') + (SHEET_ERR ? '\nLast error: ' + SHEET_ERR : '');
  }

  function renderShell() {
    root = clear(document.getElementById('app'));
    refs.input = h('input', { class: 'q', type: 'search', autocomplete: 'off', spellcheck: 'false',
      placeholder: 'Search or describe it: “CRE - Ohio failed covenants”, “delinquent over $1m no comment”, “rent roll due next 30 days”, an analyst or PM name',
      'aria-label': 'Smart search', oninput: onType, onkeydown: onKey, onfocus: onType });
    refs.sugg = h('div', { class: 'sugg', hidden: true, role: 'listbox' });
    refs.views = h('div', { class: 'views' });
    refs.chips = h('div', { class: 'chips' });
    refs.sentence = h('div', { class: 'sentence' });
    refs.reports = h('div', { class: 'reports', role: 'group', 'aria-label': 'Reports' });
    refs.side = h('aside', { class: 'side' });
    refs.fit = h('span', { class: 'fit', title: 'The dashboard is set to Automatic size: the app re-lays itself out for any screen' });
    refs.results = h('section', { class: 'results' });
    refs.perf = h('span', { class: 'muted perf' });
    refs.cstat = h('span', { class: 'cstat' });
    refs.printHead = h('div', { class: 'printhead' });
    add(root, [
      h('div', { class: 'bar' }, [
        h('div', { class: 'title' }, [h('span', { class: 'logo', 'aria-label': 'Cumulus', html: '<svg viewBox="0 0 40 26" width="34" height="22" aria-hidden="true"><g fill="#079AE9"><circle cx="11" cy="16" r="7"/><circle cx="20" cy="11" r="9"/><circle cx="29.5" cy="15.5" r="7.5"/><rect x="11" y="15" width="18.5" height="8"/></g></svg><span class="wm">Cumulus</span>' }), h('span', { class: 'divider', 'aria-hidden': 'true' }), h('span', { class: 'eyebrow', text: 'SMART FILTER' }),
          h('span', { class: 'ttl', text: 'Commercial credit monitoring' }), refs.cstat,
          CFG.sheetView ? h('a', { class: 'clink', href: CFG.sheetView, target: '_blank', rel: 'noopener', title: 'Open the Cumulus comments Google Sheet in a new tab' }, ['View comments ', h('span', { 'aria-hidden': 'true', text: '↗' })]) : null]),
        h('div', { class: 'meta' }, [
          h('span', { class: 'badge ' + (MODE === 'Live' ? 'live' : 'snap'), text: MODE, title: MODE === 'Live' ? 'Queried live from the published Cumulus Credit Monitoring source, as you' : 'Built-in snapshot (' + ERR + ')' }),
          refs.perf])
      ]),
      h('div', { class: 'searchwrap' }, [h('div', { class: 'qbox' }, [h('span', { class: 'qicon', 'aria-hidden': 'true', html: '<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="6"/><path d="M13 13l4.5 4.5"/></svg>' }), refs.input,
        h('button', { class: 'btn primary', text: 'Apply', onclick: function () { commitInput(); } })]), refs.sugg]),
      refs.views, refs.chips, refs.sentence, refs.printHead, refs.reports,
      h('div', { class: 'body' }, [refs.side, refs.results])
    ]);
    document.addEventListener('click', function (e) { if (!refs.sugg.contains(e.target) && e.target !== refs.input) { refs.sugg.hidden = true; } });
    window.addEventListener('afterprint', function () { document.body.classList.remove('printing'); render(); });
    var onSize = function () {
      var w = root.clientWidth || window.innerWidth, t = w < 1100 ? 'compact' : w >= 1600 ? 'wide' : 'std';
      WIDTH = w;
      refs.fit.textContent = '↔ Fits your screen · ' + fmtInt(Math.round(w)) + ' px · ' + { compact: 'compact', std: 'standard', wide: 'wide' }[t] + ' layout';
      refs.fit.classList.remove('pulse'); void refs.fit.offsetWidth; refs.fit.classList.add('pulse');
      if (t !== TIER) { TIER = t; root.classList.remove('w-compact', 'w-std', 'w-wide'); root.classList.add('w-' + t); if (ROWS.length) { render(); } }
    };
    root.classList.add('w-' + TIER);
    if (window.ResizeObserver) { new ResizeObserver(onSize).observe(root); } else { window.addEventListener('resize', onSize); }
    onSize();
  }

  function onKey(e) {
    if (e.key === 'Enter') { e.preventDefault(); commitInput(); }
    if (e.key === 'Escape') { refs.sugg.hidden = true; }
  }
  function commitInput() {
    var v = refs.input.value.trim();
    if (!v) { return; }
    applyParsed(parse(v));
    refs.input.value = '';
    refs.sugg.hidden = true;
    render();
  }
  function onType() {
    var v = refs.input.value, list = suggestions(v);
    clear(refs.sugg);
    if (!v.trim()) { refs.sugg.hidden = true; return; }
    var p = parse(v), understood = [];
    p.sel.forEach(function (fv) { understood.push(F[fv[0]] + ': ' + fv[1]); });
    if (p.due) { understood.push('Due: ' + DUE_BUCKETS.filter(function (b) { return p.due.indexOf(b[0]) >= 0; }).map(function (b) { return b[1]; }).join(', ')); }
    if (p.expMin) { understood.push('Exposure ≥ ' + money(p.expMin)); }
    if (p.rrMin) { understood.push('Rating ≥ ' + p.rrMin); }
    p.flags.forEach(function (f) { understood.push({ nocomment: 'No comment', stale: 'Stale comment', overdue: 'Overdue' }[f]); });
    p.text.forEach(function (t) { understood.push('“' + t + '” anywhere'); });
    if (understood.length) {
      add(refs.sugg, h('div', { class: 'understood' }, [h('span', { class: 'lbl', text: 'Enter to apply' }),
        understood.map(function (u) { return h('span', { class: 'chip ghost', text: u }); })]));
    }
    if (list.length) { add(refs.sugg, h('div', { class: 'lbl pad', text: 'Matches (live counts)' })); }
    list.forEach(function (s) {
      add(refs.sugg, h('button', { class: 'opt', role: 'option', onclick: function () {
        toggleSel(s.f, s.v, true);
        refs.input.value = refs.input.value.replace(new RegExp(esc(s.frag) + '\\s*$', 'i'), '').trim();
        refs.sugg.hidden = true; render(); refs.input.focus();
      } }, [h('span', { class: 'ofield', text: F[s.f] }), h('span', { class: 'oval', text: s.v }), h('span', { class: 'ocount', text: fmtInt(s.n) })]));
    });
    refs.sugg.hidden = !refs.sugg.firstChild;
  }

  function renderChips(rows) {
    clear(refs.views);
    if (BOOK) { add(refs.views, h('button', { class: 'view book' + (S.view === 'My book' ? ' on' : ''), text: '★ My book', title: BOOK.label + ' · loads first', onclick: function () { setView('My book', myBookState); } })); }
    VIEWS.forEach(function (v) { add(refs.views, h('button', { class: 'view' + (S.view === v[0] ? ' on' : ''), text: v[0], onclick: function () { setView(v[0], v[1]); } })); });
    savedViews().forEach(function (v) {
      add(refs.views, h('button', { class: 'view saved' + (S.view === v.name ? ' on' : ''), text: '★ ' + v.name, onclick: function () {
        setView(v.name, function () { return JSON.parse(JSON.stringify(v.state)); });
      } }));
    });
    var nameIn = h('input', { class: 'savename', placeholder: 'Name this view', 'aria-label': 'View name', onkeydown: function (e) { if (e.key === 'Enter') { doSave(); } } });
    function doSave() { var n = nameIn.value.trim(); if (!n) { nameIn.focus(); return; } saveView(n); S.view = n; render(); }
    add(refs.views, h('span', { class: 'saveset' }, [nameIn, h('button', { class: 'btn', text: 'Save view', onclick: doSave })]));
    clear(refs.chips);
    var list = chips();
    list.forEach(function (c) {
      add(refs.chips, h('span', { class: 'chip' }, [c.label, h('button', { class: 'x', 'aria-label': 'Remove ' + c.label, text: '×', onclick: function () { c.clear(); S.view = null; render(); } })]));
    });
    if (list.length) { add(refs.chips, h('button', { class: 'link', text: 'Clear all', onclick: function () { var hier = S.hier; S = freshState(); S.sel = {}; S.hier = hier; S.view = null; render(); } })); }
    clear(refs.sentence); add(refs.sentence, sentence(rows));
    clear(refs.printHead);
    add(refs.printHead, [h('strong', { text: 'Cumulus Bank · commercial credit monitoring' }), ' · printed ' + new Date().toLocaleString('en-US') + ' · ' + sentence(rows) + ' · Synthetic demo data']);
  }

  function renderReports() {
    clear(refs.reports);
    var rr = filtered('rt'), c = countBy(rr, 'rt'), od = {};
    rr.forEach(function (r) { if (r.overdue) { od[r.rt] = (od[r.rt] || 0) + 1; } });
    REPORTS.forEach(function (r) {
      var on = (S.sel.rt || []).indexOf(r) >= 0;
      add(refs.reports, h('button', { class: 'rep' + (on ? ' on' : '') + (c[r] ? '' : ' zero'), 'aria-pressed': on ? 'true' : 'false',
        onclick: function () { toggleSel('rt', r); render(); } }, [
        h('span', { class: 'rn', text: r }), h('span', { class: 'rc', text: fmtInt(c[r] || 0) }),
        od[r] ? h('span', { class: 'ro', text: fmtInt(od[r]) + ' overdue' }) : h('span', { class: 'ro ok', text: 'none overdue' })]));
    });
  }

  function renderSide() {
    clear(refs.side);
    // who: four switchable hierarchies; picks in different hierarchies combine as "anyone I'm covering"
    var hk = S.hier, tree = TREES[hk], counts = {}, whoRows = filtered('who');
    whoRows.forEach(function (r) { var p = r.hp[hk]; for (var i = 1; i <= p.length; i++) { var k = p.slice(0, i).join('|'); counts[k] = (counts[k] || 0) + 1; } });
    var isOn = function (p) { var k = hk + ':' + p.join('|'); return S.who.some(function (w) { return whoKey(w) === k; }); };
    var tabs = h('div', { class: 'htabs', role: 'tablist' }, Object.keys(HIER).map(function (k) {
      var n = S.who.filter(function (w) { return w.h === k; }).length;
      return h('button', { class: 'htab' + (k === hk ? ' on' : ''), role: 'tab', 'aria-selected': k === hk ? 'true' : 'false',
        onclick: function () { S.hier = k; renderSide(); } }, [HIER[k].label.replace(' hierarchy', ''), n ? h('span', { class: 'hn', text: String(n) }) : null]);
    }));
    var box = h('div', { class: 'tree' });
    (function walk(node, path, depth) {
      Object.keys(node.kids).sort().forEach(function (name) {
        var p = path.concat([name]), k = p.join('|'), hasKids = Object.keys(node.kids[name].kids).length > 0;
        var opened = S.open['h:' + hk + ':' + k] || (depth === 0 && Object.keys(node.kids).length === 1);
        add(box, h('div', { class: 'node' + (isOn(p) ? ' on' : '') + (counts[k] ? '' : ' zero'), style: 'padding-left:' + (depth * 14) + 'px' }, [
          hasKids ? h('button', { class: 'tw', 'aria-label': (opened ? 'Collapse ' : 'Expand ') + name, text: opened ? '▾' : '▸',
            onclick: function () { S.open['h:' + hk + ':' + k] = !opened; renderSide(); } }) : h('span', { class: 'tw sp' }),
          h('button', { class: 'nlabel', onclick: function () { toggleWho(hk, p); render(); } }, [h('span', { class: 'box', 'aria-hidden': 'true' }), h('span', { class: 'nm', text: name })]),
          h('span', { class: 'n', text: fmtInt(counts[k] || 0) })]));
        if (opened && hasKids) { walk(node.kids[name], p, depth + 1); }
      });
    }(tree, [], 0));
    var combine = S.who.length > 1 && Object.keys(S.who.reduce(function (a, w) { a[w.h] = 1; return a; }, {})).length > 1 ?
      h('div', { class: 'combine' }, [h('span', { class: 'muted', text: 'Across hierarchies:' }),
        h('span', { class: 'seg' }, [
          h('button', { class: S.whoAll ? '' : 'on', text: 'Any (OR)', onclick: function () { S.whoAll = false; render(); } }),
          h('button', { class: S.whoAll ? 'on' : '', text: 'All (AND)', onclick: function () { S.whoAll = true; render(); } })])]) : null;
    add(refs.side, h('div', { class: 'panel' }, [h('div', { class: 'phead' }, [h('span', { text: 'Who' }),
      h('span', { class: 'hint', text: HIER[hk].hint })]), tabs, box, combine,
      bookCtl(), h('div', { class: 'hint foot', text: 'Pick any mix of nodes: my book, a teammate’s, an RM’s or an analyst’s. Ragged levels are collapsed.' })]));

    var dueRows = filtered('due'), dc = countBy(dueRows, 'bucket');
    add(refs.side, panel('Due', DUE_BUCKETS.map(function (b) {
      return pill(b[1], dc[b[0]] || 0, S.due.indexOf(b[0]) >= 0, function () {
        var i = S.due.indexOf(b[0]); if (i >= 0) { S.due.splice(i, 1); } else { S.due.push(b[0]); } S.view = null; render();
      }, b[0] === 'od');
    })));
    var expRows = filtered('exp');
    add(refs.side, panel('Direct exposure (obligor total)', EXP_STEPS.map(function (s) {
      var n = expRows.filter(function (r) { return r.dexp >= s[0]; }).length;
      return pill(s[1], n, S.expMin === s[0] && (s[0] > 0 || !S.expMin), function () { S.expMin = s[0]; S.view = null; render(); });
    })));
    var rrRows = filtered('rr'), rc = countBy(rrRows, 'rr'), max = 1, i;
    for (i = 1; i <= 10; i++) { max = Math.max(max, rc[i] || 0); }
    var bars = h('div', { class: 'hist', role: 'group', 'aria-label': 'Minimum risk rating' });
    for (i = 1; i <= 10; i++) {
      (function (k) {
        var on = S.rrMin && k >= S.rrMin;
        add(bars, h('button', { class: 'hb' + (on ? ' on' : '') + (k >= 8 ? ' crit' : ''), title: 'Rating ' + k + ': ' + (rc[k] || 0) + ' items · click to show ' + k + '+',
          onclick: function () { S.rrMin = S.rrMin === k ? 0 : k; S.view = null; render(); } }, [
          h('span', { class: 'hbar', style: 'height:' + Math.max(2, Math.round(34 * (rc[k] || 0) / max)) + 'px' }), h('span', { class: 'hl', text: String(k) })]));
      }(i));
    }
    add(refs.side, panel('Risk rating ' + (S.rrMin ? '≥ ' + S.rrMin : '(click a bar for “N and worse”)'), [bars]));
    FACETS.forEach(function (f) {
      var fr = filtered(f), c = countBy(fr, f), vals = Object.keys(c).filter(function (v) { return v; });
      if (!vals.length && !(S.sel[f] || []).length) { return; }
      (S.sel[f] || []).forEach(function (v) { if (vals.indexOf(v) < 0) { vals.push(v); } });
      vals.sort(function (a, b) { return (c[b] || 0) - (c[a] || 0); });
      var more = S.open['f:' + f], shown = more ? vals : vals.slice(0, 6);
      var kids = shown.map(function (v) { return pill(v, c[v] || 0, (S.sel[f] || []).indexOf(v) >= 0, function () { toggleSel(f, v); render(); }, f === 'frg' && v === 'FRG'); });
      if (vals.length > 6) { kids.push(h('button', { class: 'link', text: more ? 'Fewer' : '+ ' + (vals.length - 6) + ' more', onclick: function () { S.open['f:' + f] = !more; renderSide(); } })); }
      add(refs.side, panel(F[f], kids));
    });
  }
  function bookCtl() {
    var one = S.who.length === 1 ? S.who[0] : null;
    if (one && !isBook(one)) {
      return h('div', { class: 'bookctl' }, [h('button', { class: 'link', text: '★ Make “' + one.path[one.path.length - 1] + '” my book',
        title: 'Next time, these items load first (about 2 s) while the rest of the bank loads in the background',
        onclick: function () { var b = bookFrom(one); if (b) { BOOK = b; save(BOOK_KEY, b); S.view = 'My book'; render(); } } })]);
    }
    if (BOOK) {
      return h('div', { class: 'bookctl' }, [h('span', { class: 'muted', text: '★ My book: ' + BOOK.label + ' · loads first' }),
        h('button', { class: 'link', text: 'Forget', onclick: function () { BOOK = null; save(BOOK_KEY, null); if (S.view === 'My book') { S.view = null; } render(); } })]);
    }
    return null;
  }
  function panel(title, kids) { return h('div', { class: 'panel' }, [h('div', { class: 'phead' }, [h('span', { text: title })]), h('div', { class: 'pills' }, kids)]); }
  function pill(label, n, on, fn, warn) {
    return h('button', { class: 'pill' + (on ? ' on' : '') + (n ? '' : ' zero') + (warn ? ' warn' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: fn },
      [h('span', { text: label }), h('span', { class: 'pn', text: fmtInt(n) })]);
  }

  // ------------------------------------------------------------------ results
  function groupKey(r) { return S.groupBy === 'none' ? '' : r[S.groupBy]; }
  function renderResults(rows) {
    clear(refs.results);
    var obl = {}, dexp = 0, iexp = 0, od = 0, cust = {};
    rows.forEach(function (r) { cust[r.cust] = 1; if (!obl[r.ob]) { obl[r.ob] = 1; dexp += r.dexp; iexp += r.iexp; } if (r.overdue) { od += 1; } });
    add(refs.results, h('div', { class: 'kpis' }, [
      kpi('Items', fmtInt(rows.length)), kpi('Customers · obligors', fmtInt(Object.keys(cust).length) + ' · ' + fmtInt(Object.keys(obl).length)),
      kpi('Direct exposure', money(dexp)), kpi('Indirect exposure', money(iexp)), kpi('Overdue', fmtInt(od), od ? 'bad' : '')]));
    add(refs.results, h('div', { class: 'ctl' }, [
      h('span', { class: 'muted', text: 'Group by' }),
      seg(['cust', 'Customer'], ['cat', 'Category'], ['pm', 'PM'], ['pma', 'Analyst'], ['none', 'None'], 'groupBy'),
      h('span', { class: 'muted', text: 'Sort' }),
      seg(['due', 'Soonest due'], ['exp', 'Exposure'], ['od', 'Most overdue'], ['az', 'A–Z'], 'sort'),
      TIER === 'compact' ? h('button', { class: 'btn' + (S.sideOpen ? ' on' : ''), text: S.sideOpen ? 'Hide filters' : 'Filters', onclick: function () { S.sideOpen = !S.sideOpen; root.classList.toggle('side-open', S.sideOpen); render(); } }) : null,
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn', text: 'Expand all', onclick: function () { S.expandAll = true; S.collapsed = {}; render(); } }),
      h('button', { class: 'btn', text: 'Collapse all', onclick: function () { S.expandAll = false; S.collapsed = {}; render(); } }),
      h('button', { class: 'btn', text: 'Print view', title: 'Paper layout: every column on the page, filters printed in the header', onclick: function () { printView(); } }),
      h('button', { class: 'btn', text: 'Excel · tab per report', onclick: function () { exportXls(rows); } })]));
    if (!rows.length) {
      add(refs.results, h('div', { class: 'empty' }, [h('strong', { text: 'No items match.' }), ' Remove a chip above, or try a quick view.']));
      return;
    }
    var groups = {}, order = [], stat = {};
    rows.forEach(function (r) { var k = groupKey(r); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(r); });
    order.forEach(function (k) {   // one pass per group for its header stats; rows are sorted only for groups actually drawn
      var g = groups[k], ex = {}, d = 0, i = 0, nob = 0, md = 1e9, od = 0, frg = false;
      for (var j = 0; j < g.length; j++) {
        var r = g[j];
        if (!ex[r.ob]) { ex[r.ob] = 1; nob += 1; d += r.dexp; i += r.iexp; }
        if (r.days !== null && r.days < md) { md = r.days; }
        if (r.overdue) { od += 1; }
        if (r.frg === 'FRG') { frg = true; }
      }
      stat[k] = { minDays: md, dexp: d, iexp: i, od: od, nob: nob, frg: frg };
    });
    order.sort(function (a, b) {
      if (S.sort === 'exp') { return stat[b].dexp - stat[a].dexp; }
      if (S.sort === 'od') { return stat[b].od - stat[a].od || stat[a].minDays - stat[b].minDays; }
      if (S.sort === 'az') { return a < b ? -1 : 1; }
      return stat[a].minDays - stat[b].minDays;
    });
    var printing = document.body.classList.contains('printing');
    var table = h('div', { class: 'tbl', role: 'table' });
    add(table, h('div', { class: 'tr th', role: 'row' }, (TIER === 'wide' ? ['Obligor', 'Portfolio manager', 'Direct exposure', 'Report'] : ['Obligor', 'Report'])
      .concat(['Category', 'Monitoring item', 'Monitoring ID', 'Frequency', 'CR as of', 'Due', 'Days', 'Status', 'Latest comment'])
      .map(function (c) { return h('span', { role: 'columnheader', text: c }); })));
    order.slice(0, printing ? 400 : S.limit).forEach(function (k, gi) {
      var g = groups[k], st = stat[k];
      g.sort(function (a, b) { return (a.ob < b.ob ? -1 : a.ob > b.ob ? 1 : 0) || ((a.days === null) - (b.days === null)) || a.days - b.days; });
      var first = g[0];
      var expanded = printing || S.groupBy === 'none' || (S.collapsed[k] !== undefined ? !S.collapsed[k] : (S.expandAll !== false && (S.expandAll || gi < 8)));
      if (S.groupBy !== 'none') {
        var sub = S.groupBy === 'cust' ? st.nob + ' obligor' + (st.nob === 1 ? '' : 's') + ' · ' + first.pm + ' · ' + (first.creg || first.reg) : g.length + ' items';
        add(table, h('div', { class: 'tr grp', role: 'row' }, [
          h('button', { class: 'gtog', 'aria-expanded': expanded ? 'true' : 'false', onclick: function () { S.collapsed[k] = expanded; render(); } }, [
            h('span', { class: 'chev', text: expanded ? '▾' : '▸' }), h('span', { class: 'gname', text: k || '—' })]),
          h('span', { class: 'gsub', text: sub }),
          h('span', { class: 'gstat' }, [
            h('span', { class: 'gm' }, [h('span', { class: 'gml', text: 'Direct ' }), money(st.dexp)]),
            h('span', { class: 'gm' }, [h('span', { class: 'gml', text: 'Indirect ' }), st.iexp ? money(st.iexp) : '—']),
            st.frg ? h('span', { class: 'tag frg', text: 'FRG' }) : null,
            h('span', { class: 'gm' }, [fmtInt(g.length) + ' item' + (g.length === 1 ? '' : 's')]),
            st.od ? h('span', { class: 'tag od', text: st.od + ' overdue' }) : null])]));
      }
      if (!expanded) { return; }
      // draw at most ROW_CAP rows per group on screen (a 300K-item book can put thousands in one group); print shows all
      var cap = printing ? g.length : ((S.rowCap && S.rowCap[k]) || ROW_CAP);
      for (var j = 0; j < Math.min(cap, g.length); j++) { addRow(table, g[j]); }
      if (g.length > cap) {
        add(table, h('div', { class: 'tr more-rows', role: 'row' }, [h('button', { class: 'link', text: 'Show ' + fmtInt(Math.min(ROW_CAP * 4, g.length - cap)) + ' more of ' + fmtInt(g.length - cap) + ' items in this group',
          onclick: function () { S.rowCap = S.rowCap || {}; S.rowCap[k] = cap + ROW_CAP * 4; render(); } })]));
      }
    });
    add(refs.results, table);
    if (!printing && order.length > S.limit) {
      add(refs.results, h('button', { class: 'btn more', text: 'Show ' + Math.min(40, order.length - S.limit) + ' more of ' + fmtInt(order.length - S.limit) + ' remaining groups',
        onclick: function () { S.limit += 40; render(); } }));
    }
  }
  function addRow(table, r) {
    var dcls = r.days === null ? '' : !r.open ? 'done' : r.days < 0 ? 'od' : r.days <= 30 ? 'soon' : '';
    var mine = noteFor(r.id), extra = [];
    var badge = !mine ? null : mine.state === 'shared' ? h('span', { class: 'sync ok', title: 'Saved in the shared Cumulus comments Google Sheet', text: '✓ sheet' })
      : mine.state === 'saving' ? h('span', { class: 'sync', text: 'saving…' })
      : mine.state === 'popup' ? h('span', { class: 'sync ok', title: 'Sent to the Google Sheet through the pop-up window', text: '✓ sent via pop-up' }) : h('span', { class: 'sync local', title: 'Saved in this browser only', text: 'this browser' });
    if (r.pda) { extra.push('past due ' + money(r.pda)); }
    if (r.ap) { extra.push('action plan: ' + r.ap); }
    if (r.dr) { extra.push('deactivated ' + shortDate(r.dd) + ' · ' + r.dr + ' · ' + r.dc); }
    var tip = [r.cust, r.ob + ' (' + r.obn + ')', r.obl + ' · ' + r.prod + ' · outstanding ' + money(r.out) + ' · rating ' + r.rr,
      'PM ' + r.pm + ' · RM ' + r.rm + ' · analyst ' + r.pma].concat(extra).join('\n');
    var commentCell = h('span', { class: 'cm' + (r.lc || mine ? '' : ' none') }, [
      mine ? h('span', { class: 'mine', text: (mine.author || 'You') + ' · ' + mine.ts + ': ' }) : null,
      mine ? mine.text : (r.lc || (r.ap ? 'Plan: ' + r.ap : (r.dr ? r.dr : 'No comment yet'))), badge,
      h('button', { class: 'note', 'aria-label': 'Add comment', title: 'Add a comment', text: '+ note', onclick: function () { S.noteFor = S.noteFor === r.id ? null : r.id; render(); } })]);
    add(table, h('div', { class: 'tr', role: 'row', title: tip }, [
      h('span', { class: 'strong', text: r.ob }), TIER === 'wide' ? h('span', { text: r.pm }) : null,
      TIER === 'wide' ? h('span', { class: 'num', text: money(r.dexp) }) : null, h('span', { class: 'rtag', text: r.rt.replace('Past Due & Upcoming Monitoring', 'Past Due & Upcoming').replace('Deactivated Monitoring Items', 'Deactivated') }),
      h('span', { text: r.cat }), h('span', { text: r.mi }), h('span', { class: 'mono', text: r.mid }), h('span', { text: r.fq }),
      h('span', { text: r.asof ? shortDate(r.asof) : '—' }), h('span', { text: shortDate(r.due) }),
      h('span', { class: 'days ' + dcls, text: r.days === null ? '—' : (r.days > 0 ? '+' : '') + r.days }),
      h('span', { class: 'st st-' + lc(r.st).replace(/\s/g, ''), text: r.st }), commentCell]));
    if (S.noteFor === r.id) {
      var box = h('input', { class: 'noteinput', placeholder: 'Comment for ' + r.mid + ' (' + r.mi + ')', 'aria-label': 'New comment',
        onkeydown: function (e) { if (e.key === 'Enter') { done(); } if (e.key === 'Escape') { S.noteFor = null; render(); } } });
      var who = h('input', { class: 'whoinput', placeholder: 'Your name', 'aria-label': 'Your name', value: load('aqr-author', '""') });
      var done = function () {
        var t = box.value.trim(); if (!t) { box.focus(); return; }
        save('aqr-author', who.value.trim()); addNote(r, t, who.value.trim()); S.noteFor = null; render();
      };
      add(table, h('div', { class: 'noterow' }, [box, who, h('button', { class: 'btn primary', text: 'Save comment', onclick: done }),
        h('span', { class: 'muted', text: SHEET_ON ? 'Saves to the shared Cumulus comments Google Sheet: everyone sees it on their next load. In production the same call writes to the commentary table or the Elite record in Salesforce.'
          : 'Demo write-back: saved in this browser. In production this writes to the commentary table (or the loan record in Salesforce).' })]));
      setTimeout(function () { box.focus(); }, 0);
    }
  }
  function kpi(label, val, cls) { return h('div', { class: 'kpi ' + (cls || '') }, [h('span', { class: 'kl', text: label }), h('span', { class: 'kv', text: val })]); }
  function seg() {
    var opts = Array.prototype.slice.call(arguments, 0, -1), key = arguments[arguments.length - 1];
    return h('span', { class: 'seg', role: 'group' }, opts.map(function (o) {
      return h('button', { class: S[key] === o[0] ? 'on' : '', 'aria-pressed': S[key] === o[0] ? 'true' : 'false', text: o[1], onclick: function () { S[key] = o[0]; S.collapsed = {}; render(); } });
    }));
  }
  function printView() {
    document.body.classList.add('printing');
    render();
    try { window.print(); } catch (e) { /* printing blocked: the print layout stays on screen */ }
    setTimeout(function () { if (!window.matchMedia || !window.matchMedia('print').matches) { /* afterprint restores the layout */ } }, 0);
  }

  // ------------------------------------------------------------------ Excel: one workbook, one tab per report (SpreadsheetML 2003)
  var XCOLS = [['cust', 'Customer'], ['ob', 'Obligor'], ['obn', 'Obligor Number'], ['dexp', 'Direct Exposure'], ['iexp', 'Indirect Exposure'],
    ['frg', 'FRG Managed?'], ['cat', 'Category'], ['mi', 'Monitoring Item'], ['mid', 'Monitoring ID'], ['fq', 'Frequency'], ['asof', 'CR As Of Date'],
    ['due', 'Due Date'], ['st', 'Status'], ['pr', 'Priority'], ['pda', 'Past Due Amount'], ['ap', 'Action Plan'], ['dr', 'Deactivation Reason'],
    ['dc', 'Deactivation Comment'], ['pm', 'Portfolio Manager'], ['rm', 'Relationship Manager'], ['pma', 'Portfolio Monitoring Analyst'],
    ['p4', 'PM - Level04'], ['p5', 'PM - Level05'], ['p6', 'PM - Level06'], ['lc', 'Latest Comment']];
  function xml(s) { return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sheet(name, rows) {
    var head = '<Row>' + XCOLS.map(function (c) { return '<Cell ss:StyleID="h"><Data ss:Type="String">' + xml(c[1]) + '</Data></Cell>'; }).join('') + '</Row>';
    var body = rows.map(function (r) {
      return '<Row>' + XCOLS.map(function (c) {
        var v = c[0] === 'lc' && noteFor(r.id) ? noteFor(r.id).text : r[c[0]];
        return typeof v === 'number' ? '<Cell ss:StyleID="m"><Data ss:Type="Number">' + v + '</Data></Cell>' : '<Cell><Data ss:Type="String">' + xml(v) + '</Data></Cell>';
      }).join('') + '</Row>';
    }).join('');
    return '<Worksheet ss:Name="' + xml(name.slice(0, 31)) + '"><Table>' + head + body + '</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane></WorksheetOptions></Worksheet>';
  }
  function exportXls(rows) {
    var summary = '<Worksheet ss:Name="Summary"><Table><Row><Cell ss:StyleID="h"><Data ss:Type="String">Report</Data></Cell><Cell ss:StyleID="h"><Data ss:Type="String">Items</Data></Cell><Cell ss:StyleID="h"><Data ss:Type="String">Overdue</Data></Cell></Row>' +
      REPORTS.map(function (r) {
        var g = rows.filter(function (x) { return x.rt === r; });
        return '<Row><Cell><Data ss:Type="String">' + xml(r) + '</Data></Cell><Cell><Data ss:Type="Number">' + g.length + '</Data></Cell><Cell><Data ss:Type="Number">' + g.filter(function (x) { return x.overdue; }).length + '</Data></Cell></Row>';
      }).join('') + '<Row></Row><Row><Cell><Data ss:Type="String">' + xml(sentence(rows) + ' Synthetic demo data.') + '</Data></Cell></Row></Table></Worksheet>';
    var doc = '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Styles><Style ss:ID="h"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#002D61" ss:Pattern="Solid"/></Style><Style ss:ID="m"><NumberFormat ss:Format="#,##0"/></Style></Styles>' +
      summary + REPORTS.map(function (r) { return sheet(r.replace('Past Due & Upcoming Monitoring', 'Past Due & Upcoming'), rows.filter(function (x) { return x.rt === r; })); }).join('') + '</Workbook>';
    try {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([doc], { type: 'application/vnd.ms-excel' }));
      a.download = 'Cumulus Credit Monitoring - ' + new Date().toISOString().slice(0, 10) + '.xls';
      document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { /* download blocked */ }
  }

  // ------------------------------------------------------------------ boot
  function boot() {
    var mount = document.getElementById('app'), t0 = now(), shown = false;
    BOOK = load(BOOK_KEY, 'null');
    if (BOOK && !(BOOK.h in HIER && BOOK.path && BOOK.caption)) { BOOK = null; }
    var startOnBook = function () { if (BOOK) { S = freshState(); var v = myBookState(); S.who = v.who; S.hier = v.hier; S.view = 'My book'; } };
    add(mount, h('div', { class: 'loading', text: BOOK ? 'Loading your book (' + BOOK.label + ') from Cumulus Credit Monitoring…' : 'Loading monitoring items from Cumulus Credit Monitoring…' }));
    var show = function () { startOnBook(); renderShell(); render(); loadShared(); shown = true; };
    AqrData.load({ book: BOOK, onPartial: function (p) {
      ROWS = p.rows; MODE = p.mode; PHASE = 'book'; BOOK_MS = p.ms; LOAD_MS = now() - t0;
      prepare(ROWS);
      show();
    } }).then(function (res) {
      ROWS = res.rows; MODE = res.mode; ERR = res.error || ''; STATS = res.stats || null; PHASE = 'all';
      LOAD_MS = now() - t0;
      prepare(ROWS);   // the whole bank replaces the book slice; the viewer's filters and view are kept
      if (!shown) { show(); } else { render(); }
    }, function (err) {
      if (shown) { PHASE = 'partial'; ERR = String(err && err.message || err); render(); return; }
      clear(mount); add(mount, h('div', { class: 'empty' }, ['Could not load data: ' + (err && err.message || err)]));
    });
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
  } else if (typeof module !== 'undefined') {
    module.exports = { parse: parse, _set: function (r) { ROWS = r; prepare(r); }, filtered: filtered, S: function () { return S; },
      toggleWho: toggleWho, setS: function (k, v) { S[k] = v; } };
  }
}());
