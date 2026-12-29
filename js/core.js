/* core.js: SDH namespace, utilities, event bus and the content registry. DOM-free so it can run under node (vm) for tests. */
(function (g) {
  'use strict';
  const SDH = g.SDH = g.SDH || {};
  SDH.now = SDH.now || function () { return new Date(); };     // injectable clock (tests replace this)

  const pad = n => (n < 10 ? '0' : '') + n;
  const util = SDH.util = {
    pad,
    dateKey(d) { d = d || SDH.now(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); },   // LOCAL date, never UTC
    isKey(k) { return typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k); },
    parseKey(k) { const p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); },                      // noon: immune to DST shifts
    addDays(k, n) { const d = util.parseKey(k); d.setDate(d.getDate() + n); return util.dateKey(d); },
    diffDays(a, b) { const x = a.split('-').map(Number), y = b.split('-').map(Number); return Math.round((Date.UTC(x[0], x[1] - 1, x[2]) - Date.UTC(y[0], y[1] - 1, y[2])) / 864e5); },
    esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); },
    clamp(v, a, b) { return Math.max(a, Math.min(b, v)); },
    debounce(fn, ms) { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.flush = () => { clearTimeout(t); }; return f; },
    plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); },
    fmtMinutes(m) { m = Math.round(m); if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + 'h' + (r ? ' ' + r + 'm' : ''); },
    isObj(o) { return o && typeof o === 'object' && !Array.isArray(o); },
  };

  // ---- tiny pub/sub ----
  const subs = {};
  SDH.bus = {
    on(evt, fn) { (subs[evt] = subs[evt] || new Set()).add(fn); return () => subs[evt].delete(fn); },
    emit(evt, a, b) { (subs[evt] ? [...subs[evt]] : []).forEach(fn => { try { fn(a, b); } catch (e) { if (g.console) console.error('[sdh] listener error', evt, e); } }); },
  };

  // ---- registry ----
  const db = SDH.db = { topics: {}, resources: [], glossary: [], paths: [], reports: [], machine: [], errors: [] };
  SDH.addTopic = function (t) { if (!t || !t.id) { db.errors.push('topic without id'); return; } db.topics[t.id] = t; SDH.idx = null; };
  SDH.addResources = function (r) { [].concat(r || []).forEach(x => { if (x && x.title && !db.resources.some(y => (y.id && y.id === x.id) || y.url === x.url)) db.resources.push(x); }); };
  SDH.addGlossary = function (gl) { [].concat(gl || []).forEach(x => { if (x && x.term && !db.glossary.some(y => y.term.toLowerCase() === x.term.toLowerCase())) db.glossary.push(x); }); };
  SDH.addMachine = function (p) { if (p && p.id && !db.machine.some(x => x.id === p.id)) db.machine.push(p); };
  SDH.addReports = function (r) { [].concat(r || []).forEach(x => { if (x && x.url && !db.reports.some(y => y.url === x.url)) db.reports.push(x); }); };
  /* reported questions for a topic, newest first; company tags come only from these */
  SDH.asked = function (topicId) {
    const out = [];
    db.reports.forEach(r => r.questions.forEach(q => { if (!topicId || q.topics.indexOf(topicId) >= 0) out.push({ report: r, q }); }));
    const key = x => x.report.dateLabel ? '' : x.report.date; // entries with only a retrieval date sort after dated posts
    return out.sort((a, b) => key(b).localeCompare(key(a)));
  };
  SDH.companies = topicId => { const n = {}; SDH.asked(topicId).forEach(x => { n[x.report.company] = (n[x.report.company] || 0) + 1; }); return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b)); };
  SDH.addPath = function (p) { if (p && p.id && !db.paths.some(x => x.id === p.id)) db.paths.push(p); };
  SDH.vizRegistry = SDH.vizRegistry || {};
  SDH.pages = SDH.pages || {};
  SDH.registerViz = SDH.registerViz || function (id, def) { SDH.vizRegistry[id] = def; };

  /* Merged index of tracks/topics: meta (curriculum, includes unwritten) + db (written). Cached until a topic is added. */
  SDH.index = function () {
    if (SDH.idx) return SDH.idx;
    const meta = SDH.meta || { tracks: [] };
    const tracks = [], byId = {}, list = [];
    const mk = (m, track, i) => {
      const t = db.topics[m.id];
      const e = { id: m.id, title: (t && t.title) || m.title || m.id, level: (t && t.level) || m.level || 1, importance: (t && t.importance) || m.importance || 1,
        track: track.id, trackIndex: i, written: !!t, topic: t || null, minutes: t ? t.minutes || 10 : 0, kind: t ? t.kind : null };
      byId[m.id] = e; list.push(e); return e;
    };
    meta.tracks.forEach(tm => { const tr = { id: tm.id, title: tm.title, blurb: tm.blurb, topics: [] }; tm.topics.forEach((m, i) => tr.topics.push(mk(m, tr, i))); tracks.push(tr); });
    Object.keys(db.topics).forEach(id => {                // topics not in the manifest (stale manifest)
      if (byId[id]) return; const t = db.topics[id];
      let tr = tracks.find(x => x.id === t.track); if (!tr) { tr = { id: t.track || 'other', title: t.track || 'Other', blurb: '', topics: [] }; tracks.push(tr); }
      tr.topics.push(mk(t, tr, tr.topics.length));
    });
    list.forEach((e, i) => { e.order = i; });
    return (SDH.idx = { tracks, byId, list, trackById: Object.fromEntries(tracks.map(t => [t.id, t])) });
  };
  SDH.topic = id => SDH.index().byId[id] || null;
})(typeof window !== 'undefined' ? window : globalThis);
