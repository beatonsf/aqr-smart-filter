/* Data plumbing for the AQR Smart Filter data app (Cumulus Bank demo). ALL DATA IS SYNTHETIC.
 *
 *   AqrData.load({ book: { caption, value } | null, onPartial: function (res) {} })
 *     .then(function (res) { res.rows (array), res.mode ('Live' | 'Snapshot'), res.error, res.stats });
 *
 * Live loading is "slim and book-first" so it scales to bank volume (tested at 300K items):
 *   1. LOOKUP: one row per obligation carrying the obligation, obligor, customer and PM / RM / analyst hierarchy fields
 *      (a few thousand rows, however many items there are).
 *   2. ITEMS:  one row per AQR work item with only item-level fields plus the Obligation key; the browser joins it to the
 *      lookup. Repeating the obligor and hierarchy columns on every item was ~75% of the payload.
 *   3. BOOK FIRST: when the viewer has saved "my book" (a node in a hierarchy), that slice is queried first and shown
 *      straight away (onPartial); the rest of the bank loads in the background and replaces it when it lands.
 * All queries run through the Extensions API queryAsync as the signed-in viewer (their permissions + row-level security).
 * If the slim queries fail, it falls back to the original single wide query; if live fails entirely, snapshot.js (built
 * from the same synthetic CSVs at package time) is used.
 *
 * Row shape (one row per AQR work item). Dates are 'YYYY-MM-DD' strings; money is a number.
 *   id rt cat mi mid fq due st pr obl prod out rr cov ob ind seg reg rm pm tl frg iexp dexp lc lct
 *   cust obn asof pda ap dr dc dd pma creg p3..p7 (PM hierarchy) r4..r6 (RM hierarchy) a4 a5 (analyst hierarchy)
 */
(function () {
  'use strict';
  var SOURCE = 'Cumulus Credit Monitoring';
  // [caption, alias, aggregation, type, grain]   grain: 'i' = item, 'o' = obligation / obligor (lookup)
  var FIELDS = [
    ['Item ID', 'id', null, null, 'i'], ['Report Type', 'rt', null, null, 'i'], ['Category', 'cat', null, null, 'i'],
    ['Monitoring Item', 'mi', null, null, 'i'], ['Monitoring ID', 'mid', null, null, 'i'], ['Frequency', 'fq', null, null, 'i'],
    ['Due Date', 'due', null, 'date', 'i'], ['Status', 'st', null, null, 'i'], ['Priority', 'pr', null, null, 'i'],
    ['Obligation', 'obl', null, null, 'i'],
    ['Product', 'prod', null, null, 'o'], ['Outstanding', 'out', 'SUM', 'num', 'o'], ['Risk Rating', 'rr', null, 'num', 'o'],
    ['Covenant Status', 'cov', null, null, 'o'], ['Obligor', 'ob', null, null, 'o'], ['Industry', 'ind', null, null, 'o'],
    ['Segment', 'seg', null, null, 'o'], ['Region', 'reg', null, null, 'o'], ['Relationship Manager', 'rm', null, null, 'o'],
    ['Portfolio Manager', 'pm', null, null, 'o'], ['Team Lead', 'tl', null, null, 'o'], ['FRG Managed?', 'frg', null, null, 'o'],
    ['Indirect Exposure', 'iexp', 'SUM', 'num', 'o'], ['Obligor Total Outstanding', 'dexp', 'SUM', 'num', 'o'],
    ['Latest Comment', 'lc', null, null, 'i'], ['Latest Comment Timestamp', 'lct', null, 'date', 'i'],
    ['Customer', 'cust', null, null, 'o'], ['Obligor Number', 'obn', null, null, 'o'], ['CR As Of Date', 'asof', null, 'date', 'i'],
    ['Past Due Amount', 'pda', 'SUM', 'num', 'i'], ['Action Plan', 'ap', null, null, 'i'], ['Deactivation Reason', 'dr', null, null, 'i'],
    ['Deactivation Comment', 'dc', null, null, 'i'], ['Deactivation Date', 'dd', null, 'date', 'i'],
    ['Portfolio Monitoring Analyst', 'pma', null, null, 'o'], ['Region (Obligor w/ Highest Exposure)', 'creg', null, null, 'o'],
    ['PM - Level03', 'p3', null, null, 'o'], ['PM - Level04', 'p4', null, null, 'o'], ['PM - Level05', 'p5', null, null, 'o'],
    ['PM - Level06', 'p6', null, null, 'o'], ['PM - Level07', 'p7', null, null, 'o'],
    ['RM - Level04', 'r4', null, null, 'o'], ['RM - Level05', 'r5', null, null, 'o'], ['RM - Level06', 'r6', null, null, 'o'],
    ['PM Analyst - Level04', 'a4', null, null, 'o'], ['PM Analyst - Level05', 'a5', null, null, 'o']
  ];
  var ITEM = FIELDS.filter(function (f) { return f[4] === 'i'; });
  var LOOK = [FIELDS[9]].concat(FIELDS.filter(function (f) { return f[4] === 'o'; }));   // keyed by Obligation
  var LOOK_ONLY = LOOK.slice(1);
  var CAPTION = {};
  FIELDS.forEach(function (f) { CAPTION[f[1]] = f[0]; });

  function cell(r, f) {
    var v = r[f[1]] !== undefined ? r[f[1]] : r[f[0]];
    if (v && typeof v === 'object' && 'value' in v) { v = v.value; }
    if (f[3] === 'num') { return Number(v) || 0; }
    v = v === null || v === undefined ? '' : String(v);
    if (f[3] === 'date') { v = v.slice(0, 10); }
    if (f[1] === 'lc' && v === '—') { v = ''; }
    return v;
  }
  // rows -> plain objects for the given fields, one per key (relationship queries can return a key twice when a related
  // value is ambiguous, plus a blank row)
  function shape(rows, defs, key) {
    var seen = {}, out = [];
    for (var i = 0; i < rows.length; i++) {
      var o = {};
      for (var j = 0; j < defs.length; j++) { o[defs[j][1]] = cell(rows[i], defs[j]); }
      if (!o[key] || seen[o[key]]) { continue; }
      seen[o[key]] = 1;
      out.push(o);
    }
    return out;
  }
  function normalize(rows) { return shape(rows, FIELDS, 'id'); }

  function join(items, look) {
    var byObl = {}, blank = {};
    look.forEach(function (o) { byObl[o.obl] = o; });
    LOOK_ONLY.forEach(function (f) { blank[f[1]] = f[3] === 'num' ? 0 : ''; });
    return items.map(function (it) {
      var o = byObl[it.obl] || blank;
      for (var j = 0; j < LOOK_ONLY.length; j++) { var k = LOOK_ONLY[j][1]; it[k] = o[k]; }
      return it;
    });
  }

  function withTimeout(p, ms, what) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(new Error(what + ' timed out after ' + Math.round(ms / 1000) + ' s')); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }
  function query(ds, defs, filters, ms, what) {
    var q = { fields: defs.map(function (f) { var o = { fieldCaption: f[0], fieldAlias: f[1] }; if (f[2]) { o.function = f[2]; } return o; }) };
    if (filters && filters.length) { q.filters = filters; }
    return withTimeout(ds.queryAsync(q), ms, what).then(function (res) { return res && Array.isArray(res.data) ? res.data : []; });
  }
  function now() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

  function findSource() {
    if (typeof tableau === 'undefined' || !tableau.extensions) { return Promise.reject(new Error('not running inside Tableau')); }
    return withTimeout(tableau.extensions.initializeAsync(), 8000, 'Extensions API').then(function () {
      var wb = tableau.extensions.workbook, wc = tableau.extensions.worksheetContent, jobs = [];
      if (wc && wc.worksheet && wc.worksheet.getDataSourcesAsync) { jobs.push(wc.worksheet.getDataSourcesAsync()); }
      if (wb && wb.getAllDataSourcesAsync) { jobs.push(wb.getAllDataSourcesAsync()); }
      return Promise.all(jobs.map(function (p) { return p.catch(function () { return []; }); }));
    }).then(function (lists) {
      var ds = null;
      var any = null;
      lists.forEach(function (l) { (l || []).forEach(function (d) { any = any || d; if (!ds && d.name === SOURCE) { ds = d; } }); });
      ds = ds || any;   // the app sheet carries a single data source
      if (!ds) { throw new Error('data source not connected: ' + SOURCE); }
      return ds;
    });
  }

  // Slim + book-first. Resolves with the whole bank; calls onPartial with the viewer's book as soon as it can.
  function loadSlim(ds, opts) {
    var t0 = now(), stats = { queries: 0 }, book = opts.book && opts.book.caption && opts.book.value ? opts.book : null;
    var ask = function (defs, filters, ms, what) {
      stats.queries += 1;
      var t = now();
      return query(ds, defs, filters, ms, what).then(function (rows) { stats[what] = { rows: rows.length, ms: Math.round(now() - t) }; return rows; });
    };
    var lookP = ask(LOOK, null, 30000, 'lookup').then(function (rows) { return shape(rows, LOOK, 'obl'); });
    var bookP = !book ? Promise.resolve(null) : ask(ITEM, [{ field: { fieldCaption: book.caption }, filterType: 'SET', values: [book.value] }], 30000, 'book')
      .then(function (rows) { return shape(rows, ITEM, 'id'); })
      .catch(function () { return null; });   // book-first is an optimisation: never let it block the full load
    var allP = (book ? Promise.all([lookP, bookP]) : lookP).then(function (v) {
      var look = book ? v[0] : v, bk = book ? v[1] : null;
      if (bk && bk.length && opts.onPartial) {
        stats.bookMs = Math.round(now() - t0);
        try { opts.onPartial({ rows: join(bk, look), mode: 'Live', phase: 'book', ms: stats.bookMs, book: book }); } catch (e) { /* UI error: keep loading */ }
      }
      return ask(ITEM, null, 120000, 'items').then(function (rows) {   // background, so a longer budget than the 30 s default
        stats.ms = Math.round(now() - t0);
        return { rows: join(shape(rows, ITEM, 'id'), look), mode: 'Live', error: null, stats: stats };
      });
    });
    return allP;
  }
  function loadWide(ds) {
    var t0 = now();
    return query(ds, FIELDS, null, 60000, SOURCE).then(function (rows) {
      return { rows: normalize(rows), mode: 'Live', error: null, stats: { queries: 1, ms: Math.round(now() - t0), wide: true } };
    });
  }

  window.AqrData = {
    source: SOURCE,
    fields: FIELDS,
    caption: function (alias) { return CAPTION[alias]; },
    load: function (opts) {
      opts = opts || {};
      return findSource().then(function (ds) {
        return loadSlim(ds, opts).catch(function (e) {
          return loadWide(ds).then(function (res) { res.error = 'slim load failed (' + (e && e.message || e) + '), used the wide query'; return res; });
        });
      }).then(function (res) {
        if (!res.rows.length) { throw new Error('live query returned no rows'); }
        return res;
      }).catch(function (err) {
        var snap = window.AQR_SNAPSHOT;
        if (!snap || !snap.length) { throw err; }
        return { rows: normalize(snap), mode: 'Snapshot', error: String(err && err.message || err), stats: { queries: 0 } };
      });
    },
    _test: { shape: shape, join: join, ITEM: ITEM, LOOK: LOOK }
  };
}());
