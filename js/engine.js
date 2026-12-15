/* engine.js: streaks, XP, levels, daily goal, idle-aware time tracking, spaced repetition, achievements.
   Pure logic over SDH.store.state; DOM-free; clock comes from SDH.now() so tests can inject time. */
(function (g) {
  'use strict';
  const SDH = g.SDH, util = SDH.util, Store = SDH.store;
  const XP = { topic: 50, quizCorrect: 5, quizPerfect: 20, card: 2, goal: 25 };
  const INTERVALS = [1, 2, 4, 9, 21];           // Leitner boxes 1..5 in days
  const IDLE_MS = 90 * 1000;
  const RANKS = [{ name: 'Intern', min: 0 }, { name: 'SDE-1', min: 800 }, { name: 'SDE-2 ready', min: 3500 }, { name: 'Staff-curious', min: 9000 }];

  const S = () => Store.state;
  const today = () => util.dateKey(SDH.now());
  const nowMs = () => SDH.now().getTime();

  function ensureDay(s, day) { return s.activity[day] || (s.activity[day] = { minutes: 0, secs: 0, topicsDone: 0, quizzes: 0, cards: 0, xp: 0, active: false, goalHit: false }); }
  function levelInfo(xp) {
    const level = Math.floor(Math.sqrt(xp / 50)) + 1, lo = 50 * (level - 1) * (level - 1), hi = 50 * level * level;
    let rank = RANKS[0]; RANKS.forEach(r => { if (xp >= r.min) rank = r; });
    const nextRank = RANKS.find(r => r.min > xp) || null;
    return { level, xp, lo, hi, frac: (xp - lo) / (hi - lo), rank: rank.name, nextRank: nextRank && nextRank.name, toNextRank: nextRank ? nextRank.min - xp : 0 };
  }
  function addXP(s, n, day) { const before = levelInfo(s.xp).level; s.xp += n; ensureDay(s, day || today()).xp += n; const after = levelInfo(s.xp).level; if (after > before) setTimeout(() => SDH.bus.emit('levelup', levelInfo(s.xp)), 0); }

  /* ---- streak ---- */
  function markActive(s, day) {
    const st = s.streak, a = ensureDay(s, day);
    if (st.lastActiveDate === day) { a.active = true; return; }
    if (st.lastActiveDate && util.diffDays(day, st.lastActiveDate) < 0) { a.active = true; return; }   // clock moved backwards: record the day, leave streak alone
    if (!st.lastActiveDate) st.current = 1;
    else {
      const gap = util.diffDays(day, st.lastActiveDate);
      if (gap === 1) st.current += 1;
      else if (gap === 2 && st.freezes > 0) { st.freezes -= 1; st.freezeUsedDates.push(util.addDays(day, -1)); st.current += 1; }   // a freeze bridges exactly one missed day
      else st.current = 1;
    }
    st.lastActiveDate = day; a.active = true;
    if (st.current > st.longest) st.longest = st.current;
    if (st.current > 0 && st.current % 7 === 0 && st.freezes < 2) st.freezes += 1;       // 1 freeze per 7-day streak, max 2 banked
    setTimeout(() => SDH.bus.emit('streak', st.current), 0);
  }
  function qualifies(s, a) { return a.topicsDone >= 1 || a.quizzes >= 1 || a.cards >= 5 || a.minutes >= s.settings.dailyGoalMinutes; }
  function goalFrac(s, a) { return util.clamp(Math.max(a.minutes / s.settings.dailyGoalMinutes, a.xp / s.settings.dailyGoalXP), 0, 1); }
  function afterActivity(s, day) {
    const a = ensureDay(s, day);
    if (qualifies(s, a)) markActive(s, day);
    if (!a.goalHit && goalFrac(s, a) >= 1) { a.goalHit = true; addXP(s, XP.goal, day); setTimeout(() => SDH.bus.emit('toast', { msg: 'Daily goal reached. +' + XP.goal + ' XP', kind: 'good' }), 0); }
  }

  const E = SDH.engine = {
    XP, INTERVALS, IDLE_MS, RANKS, today, levelInfo,
    dayActivity(day) { return S().activity[day] || null; },

    /* effective streak as of "now" (a lapse shows as 0 before the user acts again) */
    streakView() {
      const s = S(), st = s.streak, t = today(), a = s.activity[t];
      const activeToday = !!(a && a.active) || st.lastActiveDate === t;
      let current = st.current;
      if (st.lastActiveDate) { const gap = util.diffDays(t, st.lastActiveDate); if (gap > 2 || (gap === 2 && st.freezes < 1)) current = 0; } else current = 0;
      const hour = SDH.now().getHours();
      return { current, longest: Math.max(st.longest, current), freezes: st.freezes, activeToday, atRisk: !activeToday && current > 0 && hour >= 18,
        usesFreezeIfMissedToday: !activeToday && current > 0 && st.freezes > 0 && st.lastActiveDate && util.diffDays(t, st.lastActiveDate) === 1, lastActiveDate: st.lastActiveDate };
    },
    settle() { const v = E.streakView(); if (S().streak.current !== v.current) Store.mutate(s => { s.streak.current = v.current; }, { quiet: true }); },

    goal() {
      const s = S(), a = s.activity[today()] || { minutes: 0, xp: 0 };
      return { minutes: Math.floor(a.minutes), xp: a.xp, goalMinutes: s.settings.dailyGoalMinutes, goalXP: s.settings.dailyGoalXP, frac: goalFrac(s, a), hit: !!a.goalHit };
    },

    /* ---- time tracking: only while visible, a topic is open, and the user touched the page in the last 90 s ---- */
    _ctx: null, _lastTick: null, _lastTouch: 0, _visible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
    setContext(id) { E._ctx = id || null; },
    touch() { E._lastTouch = nowMs(); },
    tick() {
      const t = nowMs(); if (E._lastTick == null) E._lastTick = t;
      const dt = Math.min(Math.max((t - E._lastTick) / 1000, 0), 15); E._lastTick = t;
      if (!E._ctx || !E._visible() || t - E._lastTouch > IDLE_MS || dt <= 0) return 0;
      E.addSeconds(dt); return dt;
    },
    addSeconds(sec) {
      const day = today(); let rolled = false;
      Store.mutate(s => {
        const a = ensureDay(s, day), before = Math.floor(a.secs / 60); a.secs += sec; a.minutes = Math.floor(a.secs / 60);
        if (a.minutes > before) { rolled = true; afterActivity(s, day); }
      }, { quiet: true });
      if (rolled) { SDH.bus.emit('change'); E.checkAchievements(); }
    },

    /* ---- topics ---- */
    topicState(id) { return S().progress.topics[id] || { status: 'todo', readPct: 0, quizBest: null, quizAttempts: 0, lastVisit: null }; },
    visit(id) {
      Store.mutate(s => { const t = s.progress.topics[id] || (s.progress.topics[id] = { status: 'todo', completedAt: null, readPct: 0, quizBest: null, quizBestCorrect: 0, quizAttempts: 0, lastVisit: null, xpAwarded: false, perfectAwarded: false });
        if (t.status === 'todo') t.status = 'reading'; t.lastVisit = today(); s.lastTopic = id; }, { quiet: true });
    },
    setSection(id, secId, on, total) {
      Store.mutate(s => {
        const m = s.progress.sections[id] || (s.progress.sections[id] = {}); if (on) m[secId] = true; else delete m[secId];
        const t = s.progress.topics[id]; if (t && total) t.readPct = Math.round(100 * Object.keys(m).length / total);
      }, { quiet: true });
      SDH.bus.emit('section', id);
    },
    complete(id, opts) {
      let first = false;
      Store.mutate(s => {
        const t = s.progress.topics[id] || (s.progress.topics[id] = { status: 'todo', completedAt: null, readPct: 0, quizBest: null, quizBestCorrect: 0, quizAttempts: 0, lastVisit: null, xpAwarded: false, perfectAwarded: false });
        if (t.status !== 'done') {
          t.status = 'done'; t.completedAt = today(); t.readPct = 100;
          const day = today(); ensureDay(s, day).topicsDone += 1;
          if (!t.xpAwarded) { t.xpAwarded = true; first = true; addXP(s, XP.topic, day); }
          afterActivity(s, day);
          if (s.settings.autoDeck && !(opts && opts.noDeck)) E.addTopicCards(id, s);
        }
      });
      E.checkAchievements(); return first;
    },
    uncomplete(id) { Store.mutate(s => { const t = s.progress.topics[id]; if (t && t.status === 'done') { t.status = 'reading'; t.completedAt = null; } }); },
    isDone: id => E.topicState(id).status === 'done',
    toggleBookmark(id) { let on; Store.mutate(s => { const i = s.bookmarks.indexOf(id); if (i >= 0) s.bookmarks.splice(i, 1); else s.bookmarks.push(id); on = i < 0; }); E.checkAchievements(); return on; },
    isBookmarked: id => S().bookmarks.includes(id),
    setNote(id, text) { Store.mutate(s => { if (text) { if (!s.notes[id]) s.counters.notes++; s.notes[id] = text; } else delete s.notes[id]; }, { quiet: true }); E.checkAchievements(); },

    /* ---- quiz ---- */
    finishPractice(id) {          // counts for the streak only if something was really written
      Store.mutate(s => {
        const r = s.practice[id]; if (!r || r.done) return;
        r.done = true; r.at = SDH.now().getTime();
        if (Object.values(r.answers).join('').trim().length < 200) return;
        const day = today(); markActive(s, day); addXP(s, 40, day); afterActivity(s, day);
      });
      E.checkAchievements();
    },
    submitQuiz(id, correct, total) {
      const pct = total ? Math.round(100 * correct / total) : 0; let gained = 0, best = false;
      Store.mutate(s => {
        const t = s.progress.topics[id] || (s.progress.topics[id] = { status: 'reading', completedAt: null, readPct: 0, quizBest: null, quizBestCorrect: 0, quizAttempts: 0, lastVisit: today(), xpAwarded: false, perfectAwarded: false });
        t.quizAttempts += 1; const day = today();
        if (t.quizBest == null || pct > t.quizBest) { best = true; t.quizBest = pct; }
        const delta = correct - (t.quizBestCorrect || 0);                       // XP only for improvement, so retries cannot be farmed
        if (delta > 0) { gained += delta * XP.quizCorrect; t.quizBestCorrect = correct; }
        if (correct === total && total > 0 && !t.perfectAwarded) { t.perfectAwarded = true; gained += XP.quizPerfect; s.counters.perfect++; }
        if (gained) addXP(s, gained, day);
        s.counters.quizzes++; ensureDay(s, day).quizzes += 1; afterActivity(s, day);
      });
      E.checkAchievements(); return { pct, gained, best };
    },

    /* ---- spaced repetition (Leitner) ---- */
    cardKey: (id, i) => id + ':' + i,
    nextCard(card, rating, day) {      // pure: card may be null/undefined for a brand-new card
      const c = Object.assign({ box: 0, due: day, lapses: 0, seen: 0 }, card || {});
      if (rating === 1) { c.box = 1; c.lapses += 1; c.due = day; }
      else if (rating === 2) { c.box = Math.max(1, c.box); c.due = util.addDays(day, Math.max(1, Math.round(INTERVALS[c.box - 1] / 2))); }
      else { c.box = Math.min(5, c.box + (rating === 4 ? 2 : 1)); c.due = util.addDays(day, INTERVALS[c.box - 1]); }
      c.seen += 1; return c;
    },
    addTopicCards(id, s) {
      const t = SDH.db.topics[id]; if (!t || !t.flashcards) return 0; let n = 0; const run = st => t.flashcards.forEach((_, i) => { const k = E.cardKey(id, i); if (!st.flashcards[k]) { st.flashcards[k] = { box: 1, due: today(), lapses: 0, seen: 0 }; n++; } });
      if (s) run(s); else Store.mutate(run); return n;
    },
    addCard(id, i) { Store.mutate(s => { const k = E.cardKey(id, i); if (!s.flashcards[k]) s.flashcards[k] = { box: 1, due: today(), lapses: 0, seen: 0 }; }); },
    removeCard(id, i) { Store.mutate(s => { delete s.flashcards[E.cardKey(id, i)]; }); },
    rateCard(id, i, rating) {
      const k = E.cardKey(id, i), day = today();
      Store.mutate(s => {
        s.flashcards[k] = E.nextCard(s.flashcards[k], rating, day); s.counters.cards++;
        addXP(s, XP.card, day); ensureDay(s, day).cards += 1; afterActivity(s, day);
      });
      E.checkAchievements();
    },
    dueCards(topicId) {
      const t = today(), out = [];
      Object.keys(S().flashcards).forEach(k => { const c = S().flashcards[k]; if (c.due <= t) { const p = k.lastIndexOf(':'), id = k.slice(0, p), i = +k.slice(p + 1); if ((!topicId || id === topicId) && SDH.db.topics[id] && SDH.db.topics[id].flashcards && SDH.db.topics[id].flashcards[i]) out.push({ id, i, key: k, card: c }); } });
      return out;
    },

    /* ---- achievements ---- */
    achievements: [
      { id: 'first-topic', title: 'First step', desc: 'Complete your first topic', icon: 'check', test: c => c.done >= 1 },
      { id: 'five-topics', title: 'Warming up', desc: 'Complete 5 topics', icon: 'check', test: c => c.done >= 5 },
      { id: 'twentyfive-topics', title: 'Getting serious', desc: 'Complete 25 topics', icon: 'book', test: c => c.done >= 25 },
      { id: 'hundred-topics', title: 'Century', desc: 'Complete 100 topics', icon: 'trophy', test: c => c.done >= 100 },
      { id: 'streak-7', title: 'One week', desc: '7-day streak', icon: 'flame', test: c => c.longest >= 7 },
      { id: 'streak-30', title: 'One month', desc: '30-day streak', icon: 'flame', test: c => c.longest >= 30 },
      { id: 'streak-100', title: 'Unstoppable', desc: '100-day streak', icon: 'flame', test: c => c.longest >= 100 },
      { id: 'track-complete', title: 'Track master', desc: 'Finish every available topic in a track', icon: 'trophy', test: c => c.trackComplete },
      { id: 'perfect-quiz', title: 'Flawless', desc: 'Score 100% on a quiz', icon: 'star', test: c => c.perfect >= 1 },
      { id: 'quiz-10', title: 'Quiz regular', desc: 'Complete 10 quizzes', icon: 'target', test: c => c.quizzes >= 10 },
      { id: 'cards-100', title: '100 cards', desc: 'Review 100 flashcards', icon: 'cards', test: c => c.cards >= 100 },
      { id: 'cards-500', title: '500 cards', desc: 'Review 500 flashcards', icon: 'cards', test: c => c.cards >= 500 },
      { id: 'first-note', title: 'Note taker', desc: 'Write a note on a topic', icon: 'note', test: c => c.notes >= 1 },
      { id: 'bookmarks-5', title: 'Curator', desc: 'Bookmark 5 topics', icon: 'bookmark', test: c => c.bookmarks >= 5 },
      { id: 'level-5', title: 'Level 5', desc: 'Reach level 5', icon: 'star', test: c => c.level >= 5 },
      { id: 'sde2-ready', title: 'SDE-2 ready', desc: 'Reach the SDE-2 ready rank', icon: 'trophy', test: c => c.xp >= RANKS[2].min },
    ],
    checkAchievements() {
      const s = S(), idx = SDH.idx || (SDH.index && SDH.index());
      const done = Object.values(s.progress.topics).filter(t => t.status === 'done').length;
      let trackComplete = false;
      if (idx) trackComplete = idx.tracks.some(tr => { const w = tr.topics.filter(t => t.written); return w.length >= 3 && w.every(t => (s.progress.topics[t.id] || {}).status === 'done'); });
      const ctx = { done, longest: s.streak.longest, trackComplete, perfect: s.counters.perfect, quizzes: s.counters.quizzes, cards: s.counters.cards, notes: s.counters.notes, bookmarks: s.bookmarks.length, level: levelInfo(s.xp).level, xp: s.xp };
      const fresh = E.achievements.filter(a => !s.achievements[a.id] && a.test(ctx));
      if (!fresh.length) return [];
      Store.mutate(st => { fresh.forEach(a => { st.achievements[a.id] = today(); }); }, { quiet: true });
      fresh.forEach(a => setTimeout(() => SDH.bus.emit('achievement', a), 0));
      return fresh;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
