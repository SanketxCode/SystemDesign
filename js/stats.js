/* stats.js: derived progress numbers shared by the pages (no DOM). */
(function (g) {
  'use strict';
  const SDH = g.SDH, util = SDH.util;
  const S = () => SDH.store.state, P = id => S().progress.topics[id];
  const status = id => (P(id) || {}).status || 'todo';
  const St = SDH.stats = {
    status,
    trackProgress(tr) { const w = tr.topics.filter(t => t.written), done = w.filter(t => status(t.id) === 'done').length; return { done, written: w.length, total: tr.topics.length, frac: w.length ? done / w.length : 0, started: w.some(t => status(t.id) !== 'todo') }; },
    overall() { const idx = SDH.index(), w = idx.list.filter(t => t.written), done = w.filter(t => status(t.id) === 'done').length; return { done, written: w.length, total: idx.list.length, frac: w.length ? done / w.length : 0, fracAll: idx.list.length ? done / idx.list.length : 0 }; },
    byLevel() { const idx = SDH.index(); return [1, 2, 3].map(l => { const w = idx.list.filter(t => t.written && t.level === l), d = w.filter(t => status(t.id) === 'done').length; return { level: l, done: d, written: w.length, frac: w.length ? d / w.length : 0 }; }); },
    weak() { return SDH.index().list.filter(t => t.written && P(t.id) && P(t.id).quizBest != null && P(t.id).quizBest < 70).sort((a, b) => P(a.id).quizBest - P(b.id).quizBest); },
    continueTopic() {
      const idx = SDH.index(), lt = S().lastTopic; let e = lt && idx.byId[lt]; if (e && e.written && status(lt) !== 'done') return e;
      const reading = idx.list.filter(t => t.written && status(t.id) === 'reading' && P(t.id).lastVisit).sort((a, b) => (P(b.id).lastVisit > P(a.id).lastVisit ? 1 : -1)); return reading[0] || null;
    },
    activePath() { const id = S().settings.activePath; return id ? SDH.db.paths.find(p => p.id === id) || null : null; },
    dayDone(path, d) { const man = (S().paths.progress[path.id] || {})[d.day]; const ts = (d.topics || []).filter(id => SDH.topic(id) && SDH.topic(id).written); return !!man || (ts.length > 0 && ts.every(id => status(id) === 'done')); },
    pathProgress(path) { const days = path.plan || [], done = days.filter(d => St.dayDone(path, d)).length; return { done, total: days.length, frac: days.length ? done / days.length : 0 }; },
    pathToday(path) { const st = S().paths.started[path.id]; if (!st) return null; return util.clamp(util.diffDays(util.dateKey(SDH.now()), st) + 1, 1, (path.days || path.plan.length)); },
    recommended(n) {
      const idx = SDH.index(), s = S(), last = s.lastTopic && idx.byId[s.lastTopic], path = St.activePath(), pathNext = new Map();
      if (path) { let rank = 0; (path.plan || []).forEach(d => { if (St.dayDone(path, d)) return; (d.topics || []).forEach(id => { if (!pathNext.has(id)) pathNext.set(id, rank++); }); }); }
      const out = [];
      idx.list.forEach(e => {
        if (!e.written || status(e.id) === 'done') return;
        const pre = ((e.topic.prereqs) || []).filter(id => idx.byId[id] && idx.byId[id].written && status(id) !== 'done');
        let sc = e.importance * 10 - e.level * 3 - e.order / 400, why = e.importance === 3 ? 'Asked constantly in interviews' : 'Ready to start';
        if (status(e.id) === 'reading') { sc += 12; why = 'You already started this'; }
        if (pathNext.has(e.id)) { sc += 80 - Math.min(40, pathNext.get(e.id) * 2); why = 'Next in your study path'; }
        if (last && last.track === e.track) sc += 5;
        if (pre.length) { sc -= 30; why = 'Read first: ' + idx.byId[pre[0]].title; }
        out.push({ e, sc, why, prereqsMissing: pre });
      });
      out.sort((a, b) => b.sc - a.sc); return out.slice(0, n || 3);
    },
    totals() {
      const s = S(); let minutes = 0, days = 0; Object.keys(s.activity).forEach(k => { minutes += s.activity[k].minutes || 0; if (s.activity[k].active) days++; });
      return { minutes, activeDays: days, topicsDone: Object.values(s.progress.topics).filter(t => t.status === 'done').length, quizzes: s.counters.quizzes, cards: s.counters.cards, deck: Object.keys(s.flashcards).length };
    },
    dueCount(topicId) { return SDH.engine.dueCards(topicId).length; },
  };
})(window);
