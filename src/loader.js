/* Data plumbing for the AQR Smart Filter data app (Huntington demo). ALL DATA IS SYNTHETIC.
 *
 *   AqrData.load().then(function (res) { res.rows (array), res.mode ('Live' | 'Snapshot'), res.error });
 *
 * Live: one Extensions API queryAsync against the published "AQR Model" source, as the signed-in viewer
 * (their permissions + row-level security). Snapshot: outside Tableau (preview), or if the live query fails, the same
 * rows come from snapshot.js (built from the same synthetic CSVs at package time).
 *
 * Row shape (one row per AQR work item). Dates are 'YYYY-MM-DD' strings; money is a number.
 *   id rt cat mi mid fq due st pr obl prod out rr cov ob ind seg reg rm pm tl frg iexp dexp lc lct
 *   cust obn asof pda ap dr dc dd pma creg p3..p7 (PM hierarchy) r4..r6 (RM hierarchy) a4 a5 (analyst hierarchy)
 */
(function () {
  'use strict';
  var SOURCE = 'AQR Model';
  var FIELDS = [
    ['Item ID', 'id'], ['Report Type', 'rt'], ['Category', 'cat'], ['Monitoring Item', 'mi'], ['Monitoring ID', 'mid'],
    ['Frequency', 'fq'], ['Due Date', 'due', null, 'date'], ['Status', 'st'], ['Priority', 'pr'], ['Obligation', 'obl'],
    ['Product', 'prod'], ['Outstanding', 'out', 'SUM', 'num'], ['Risk Rating', 'rr', null, 'num'], ['Covenant Status', 'cov'],
    ['Obligor', 'ob'], ['Industry', 'ind'], ['Segment', 'seg'], ['Region', 'reg'], ['Relationship Manager', 'rm'],
    ['Portfolio Manager', 'pm'], ['Team Lead', 'tl'], ['FRG Managed?', 'frg'], ['Indirect Exposure', 'iexp', 'SUM', 'num'],
    ['Obligor Total Outstanding', 'dexp', 'SUM', 'num'], ['Latest Comment', 'lc'], ['Latest Comment Timestamp', 'lct', null, 'date'],
    // v3: Elite report detail, customer (relationship) and the flattened PM / RM / analyst hierarchies
    ['Customer', 'cust'], ['Obligor Number', 'obn'], ['CR As Of Date', 'asof', null, 'date'], ['Past Due Amount', 'pda', 'SUM', 'num'],
    ['Action Plan', 'ap'], ['Deactivation Reason', 'dr'], ['Deactivation Comment', 'dc'], ['Deactivation Date', 'dd', null, 'date'],
    ['Portfolio Monitoring Analyst', 'pma'], ['Region (Obligor w/ Highest Exposure)', 'creg'],
    ['PM - Level03', 'p3'], ['PM - Level04', 'p4'], ['PM - Level05', 'p5'], ['PM - Level06', 'p6'], ['PM - Level07', 'p7'],
    ['RM - Level04', 'r4'], ['RM - Level05', 'r5'], ['RM - Level06', 'r6'],
    ['PM Analyst - Level04', 'a4'], ['PM Analyst - Level05', 'a5']
  ];

  function normalize(rows) {
    var seen = {};
    return rows.map(function (r) {
      var o = {};
      FIELDS.forEach(function (f) {
        var v = r[f[1]] !== undefined ? r[f[1]] : r[f[0]];
        if (v && typeof v === 'object' && 'value' in v) { v = v.value; }
        if (f[3] === 'num') { o[f[1]] = Number(v) || 0; return; }
        v = v === null || v === undefined ? '' : String(v);
        if (f[3] === 'date') { v = v.slice(0, 10); }
        if (f[1] === 'lc' && v === '—') { v = ''; }
        o[f[1]] = v;
      });
      return o;
    }).filter(function (o) {
      // one row per work item: relationship queries can return an item twice when a related value is ambiguous
      if (!o.id || seen[o.id]) { return false; }
      seen[o.id] = 1;
      return true;
    });
  }

  function withTimeout(p, ms, what) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(new Error(what + ' timed out')); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }

  function loadLive() {
    if (!window.tableau || !tableau.extensions) { return Promise.reject(new Error('not running inside Tableau')); }
    return withTimeout(tableau.extensions.initializeAsync(), 8000, 'Extensions API').then(function () {
      var wb = tableau.extensions.workbook, wc = tableau.extensions.worksheetContent, jobs = [];
      if (wc && wc.worksheet && wc.worksheet.getDataSourcesAsync) { jobs.push(wc.worksheet.getDataSourcesAsync()); }
      if (wb && wb.getAllDataSourcesAsync) { jobs.push(wb.getAllDataSourcesAsync()); }
      return Promise.all(jobs.map(function (p) { return p.catch(function () { return []; }); }));
    }).then(function (lists) {
      var ds = null;
      lists.forEach(function (l) { (l || []).forEach(function (d) { if (!ds && d.name === SOURCE) { ds = d; } }); });
      if (!ds) { throw new Error('data source not connected: ' + SOURCE); }
      var q = { fields: FIELDS.map(function (f) { var o = { fieldCaption: f[0], fieldAlias: f[1] }; if (f[2]) { o.function = f[2]; } return o; }) };
      return withTimeout(ds.queryAsync(q), 30000, SOURCE).then(function (res) {
        return normalize(res && Array.isArray(res.data) ? res.data : []);
      });
    });
  }

  window.AqrData = {
    source: SOURCE,
    fields: FIELDS,
    load: function () {
      return loadLive().then(function (rows) {
        if (!rows.length) { throw new Error('live query returned no rows'); }
        return { rows: rows, mode: 'Live', error: null };
      }).catch(function (err) {
        var snap = window.AQR_SNAPSHOT;
        if (!snap) { throw err; }
        return { rows: normalize(snap), mode: 'Snapshot', error: String(err && err.message || err) };
      });
    }
  };
}());
