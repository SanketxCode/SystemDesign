/* search.js: client-side full-text index (built once, in idle chunks) over topics, sections, glossary and library.
   Inverted index token -> Map(doc -> weight); prefix matching via a sorted vocabulary; ranked by weight * idf. */
(function (g) {
  'use strict';
  const SDH = g.SDH, R = () => SDH.render;
  const W = { title: 9, subtitle: 3, tags: 5, summary: 3, sectionTitle: 4, body: 1, extra: 0.8 };
  const tok = s => String(s || '').toLowerCase().split(/[^a-z0-9+#]+/).filter(t => t.length > 1 || /^\d$/.test(t));
  const Srch = SDH.search = { ready: false, building: false, docs: [], vocab: null, sorted: [], progress: 0 };
  let queue = [], N = 0;

  function addDoc(doc, fields) {
    const id = Srch.docs.length; Srch.docs.push(doc);
    for (const [text, w] of fields) {
      if (!text) continue; const counts = new Map();
      tok(text).forEach(t => counts.set(t, (counts.get(t) || 0) + 1));
      counts.forEach((c, t) => { let m = Srch.vocab.get(t); if (!m) Srch.vocab.set(t, m = new Map()); m.set(id, (m.get(id) || 0) + w * (1 + Math.log(c))); });
    }
  }
  function indexTopic(e) {
    const t = e.topic;
    if (!t) { addDoc({ type: 'topic', id: e.id, title: e.title, soon: true, track: e.track }, [[e.title, W.title]]); return; }
    const secs = (t.sections || []).map(sec => ({ id: sec.id, title: sec.title || sec.id, text: (sec.blocks || []).map(b => R().blockText(b)).join(' ') }));
    const extra = [(t.takeaways || []).join(' '), (t.interviewQuestions || []).map(q => q.q).join(' '), (t.quiz || []).map(q => q.q).join(' '), (t.flashcards || []).map(c => c.front + ' ' + c.back).join(' ')].map(x => SDH.plain(x)).join(' ');
    addDoc({ type: 'topic', id: e.id, title: t.title, subtitle: t.subtitle, summary: t.summary, track: t.track, kind: t.kind, level: t.level, secs: secs.map(x => ({ id: x.id, title: x.title, low: (x.title + ' ' + x.text).toLowerCase(), text: x.text })) },
      [[t.title, W.title], [t.subtitle, W.subtitle], [(t.tags || []).join(' '), W.tags], [SDH.plain(t.summary), W.summary], [secs.map(x => x.title).join(' '), W.sectionTitle], [secs.map(x => x.text).join(' '), W.body], [extra, W.extra]]);
  }
  function build() {
    if (Srch.building || Srch.ready) return; Srch.building = true;
    Srch.vocab = new Map(); Srch.docs = [];
    const idx = SDH.index();
    queue = idx.list.map(e => () => indexTopic(e));
    SDH.db.glossary.forEach(gl => queue.push(() => addDoc({ type: 'glossary', id: SDH.util.slug(gl.term), title: gl.term, summary: gl.def }, [[gl.term, W.title], [SDH.plain(gl.def), 1.5]])));
    SDH.db.resources.forEach(r => queue.push(() => addDoc({ type: 'resource', id: r.id || r.url, title: r.title, summary: r.why, url: r.url, author: r.author, rtype: r.type }, [[r.title, 6], [r.author, 2], [r.why, 1.5], [(r.topics || []).join(' '), 1]])));
    N = queue.length; let i = 0;
    const step = () => {
      const t0 = performance.now();
      while (i < queue.length && performance.now() - t0 < 12) queue[i++]();
      Srch.progress = i / Math.max(1, N);
      if (i < queue.length) schedule(step); else { Srch.sorted = [...Srch.vocab.keys()].sort(); Srch.ready = true; Srch.building = false; queue = []; SDH.bus.emit('search-ready'); }
    };
    schedule(step);
  }
  function schedule(fn) { if (g.requestIdleCallback) g.requestIdleCallback(fn, { timeout: 200 }); else setTimeout(fn, 4); }
  Srch.start = build;
  Srch.reset = () => { Srch.ready = false; Srch.building = false; Srch.docs = []; Srch.vocab = null; };

  function prefixRange(p) {   // binary search into sorted vocab
    const a = Srch.sorted; let lo = 0, hi = a.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < p) lo = m + 1; else hi = m; }
    const out = []; for (let i = lo; i < a.length && a[i].startsWith(p) && out.length < 400; i++) out.push(a[i]); return out;
  }
  /* query -> [{doc, score, section?}] */
  Srch.query = function (q, limit) {
    if (!Srch.ready) return { indexing: true, results: [] };
    const toks = tok(q); if (!toks.length) return { results: [], tokens: [] };
    const nDocs = Srch.docs.length || 1, per = toks.map(t => {
      const m = new Map(); const add = (term, mult) => { const d = Srch.vocab.get(term); if (!d) return; const idf = Math.log(1 + nDocs / d.size); d.forEach((w, id) => { const v = w * idf * mult; if (v > (m.get(id) || 0)) m.set(id, v); }); };
      add(t, 1); if (t.length >= 2) prefixRange(t).forEach(term => { if (term !== t) add(term, 0.55); });
      return m;
    });
    let ids = null; per.forEach(m => { const s = new Set(m.keys()); ids = ids ? new Set([...ids].filter(x => s.has(x))) : s; });
    if (!ids.size && per.length > 1) { ids = new Set(); per.forEach(m => m.forEach((_, id) => ids.add(id))); }   // fall back to OR
    const phrase = q.trim().toLowerCase(), res = [];
    ids.forEach(id => {
      const doc = Srch.docs[id]; let score = 0; per.forEach(m => { score += m.get(id) || 0; });
      const tl = (doc.title || '').toLowerCase(); if (tl === phrase) score += 60; else if (tl.startsWith(phrase)) score += 25; else if (tl.includes(phrase)) score += 12;
      if (doc.type === 'glossary') score *= 0.9; if (doc.soon) score *= 0.4;
      res.push({ doc, score });
    });
    res.sort((a, b) => b.score - a.score);
    const top = res.slice(0, limit || 40);
    top.forEach(r => { if (r.doc.secs) { let best = null, bs = 0; r.doc.secs.forEach(sec => { let sc = 0; toks.forEach(t => { const i = sec.low.indexOf(t); if (i >= 0) sc += 1 + (sec.title.toLowerCase().includes(t) ? 2 : 0); }); if (sc > bs) { bs = sc; best = sec; } }); if (best) r.section = best; } });
    return { results: top, tokens: toks, total: res.length };
  };
  /* snippet with highlight segments: [[text, isHit], ...] */
  Srch.snippet = function (text, toks, len) {
    text = String(text || ''); len = len || 170; const low = text.toLowerCase(); let at = -1;
    for (const t of toks) { const i = low.indexOf(t); if (i >= 0 && (at < 0 || i < at)) at = i; }
    let start = Math.max(0, at < 0 ? 0 : at - 50), piece = text.slice(start, start + len); if (start > 0) piece = '…' + piece; if (start + len < text.length) piece += '…';
    const segs = [], re = new RegExp('(' + toks.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi'); let last = 0, m;
    if (!toks.length) return [[piece, false]];
    while ((m = re.exec(piece))) { if (m.index > last) segs.push([piece.slice(last, m.index), false]); segs.push([m[0], true]); last = m.index + m[0].length; if (m[0].length === 0) re.lastIndex++; }
    if (last < piece.length) segs.push([piece.slice(last), false]); return segs;
  };
})(window);
