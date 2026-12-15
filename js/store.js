/* store.js: versioned localStorage layer. One JSON blob (sdh:v1:state) + a tiny theme mirror key.
   - every storage access is wrapped; if storage is blocked we fall back to memory (Store.persistent === false)
   - writes are debounced; flushed on pagehide / hidden
   - 'storage' events keep multiple tabs in sync
   - export / import with validation; migrations keyed by schema version */
(function (g) {
  'use strict';
  const SDH = g.SDH, util = SDH.util;
  const PREFIX = 'sdh:v1:', KEY = PREFIX + 'state', VERSION = 1;
  const mem = {};
  let backend = null;

  function probe() {
    try { const ls = g.localStorage; if (!ls) throw 0; ls.setItem(PREFIX + 'probe', '1'); ls.removeItem(PREFIX + 'probe'); backend = ls; Store.persistent = true; }
    catch (e) { backend = null; Store.persistent = false; }
  }
  const raw = {
    get(k) { try { if (backend) return backend.getItem(k); } catch (e) { Store.persistent = false; } return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    set(k, v) { try { if (backend) { backend.setItem(k, v); return true; } } catch (e) { Store.error = (e && e.name) || 'error'; SDH.bus.emit('storage-error', Store.error); } mem[k] = v; return false; },
    del(k) { try { if (backend) backend.removeItem(k); } catch (e) { /* ignore */ } delete mem[k]; },
  };

  function defaults() {
    return {
      v: VERSION, createdAt: util.dateKey(),
      progress: { topics: {}, sections: {} },
      activity: {},
      streak: { current: 0, longest: 0, lastActiveDate: null, freezes: 0, freezeUsedDates: [] },
      flashcards: {}, bookmarks: [], notes: {}, practice: {},
      settings: { theme: 'dark', fontScale: 1, dailyGoalMinutes: 20, dailyGoalXP: 60, activePath: null, startedAt: util.dateKey(), reduceMotion: false, hideCompleted: false, autoDeck: true },
      xp: 0, achievements: {}, counters: { cards: 0, quizzes: 0, perfect: 0, notes: 0 },
      paths: { started: {}, progress: {} }, lastTopic: null,
    };
  }

  const MIGRATIONS = {          // MIGRATIONS[n] upgrades a state of version n to n+1. Add entries when VERSION is bumped.
    0: s => { s.v = 1; return s; },
  };
  function migrate(s) {
    let guard = 0;
    while ((s.v || 0) < VERSION && guard++ < 50) { const f = MIGRATIONS[s.v || 0]; if (!f) { s.v = VERSION; break; } s = f(s); }
    return s;
  }

  const num = (v, d, lo, hi) => { v = Number(v); if (!isFinite(v)) return d; return Math.min(hi == null ? Infinity : hi, Math.max(lo == null ? -Infinity : lo, v)); };
  const str = (v, d) => typeof v === 'string' ? v : d;

  /* Coerce arbitrary parsed JSON into a valid state. Never throws. Returns {state, problems}. */
  function normalize(input) {
    const problems = [], d = defaults();
    if (!util.isObj(input)) return { state: d, problems: ['not an object'], fatal: true };
    const s = migrate(Object.assign({}, input));
    const out = defaults();
    out.v = VERSION;
    if (util.isKey(s.createdAt)) out.createdAt = s.createdAt;
    const P = util.isObj(s.progress) ? s.progress : {};
    if (util.isObj(P.topics)) for (const id of Object.keys(P.topics)) {
      const t = P.topics[id]; if (!util.isObj(t)) { problems.push('progress.' + id); continue; }
      out.progress.topics[id] = { status: ['todo', 'reading', 'done'].includes(t.status) ? t.status : 'todo', completedAt: str(t.completedAt, null), readPct: num(t.readPct, 0, 0, 100),
        quizBest: t.quizBest == null ? null : num(t.quizBest, 0, 0, 100), quizBestCorrect: num(t.quizBestCorrect, 0, 0, 1000), quizAttempts: num(t.quizAttempts, 0, 0), lastVisit: str(t.lastVisit, null), xpAwarded: !!t.xpAwarded, perfectAwarded: !!t.perfectAwarded };
    }
    if (util.isObj(P.sections)) for (const id of Object.keys(P.sections)) if (util.isObj(P.sections[id])) {
      const o = {}; for (const k of Object.keys(P.sections[id])) if (P.sections[id][k]) o[k] = true; out.progress.sections[id] = o;
    }
    if (util.isObj(s.activity)) for (const k of Object.keys(s.activity)) {
      const a = s.activity[k]; if (!util.isKey(k) || !util.isObj(a)) { problems.push('activity.' + k); continue; }
      out.activity[k] = { minutes: num(a.minutes, 0, 0), secs: num(a.secs, 0, 0), topicsDone: num(a.topicsDone, 0, 0), quizzes: num(a.quizzes, 0, 0), cards: num(a.cards, 0, 0), xp: num(a.xp, 0, 0), active: !!a.active, goalHit: !!a.goalHit };
    }
    const st = util.isObj(s.streak) ? s.streak : {};
    out.streak = { current: Math.floor(num(st.current, 0, 0)), longest: Math.floor(num(st.longest, 0, 0)), lastActiveDate: util.isKey(st.lastActiveDate) ? st.lastActiveDate : null,
      freezes: Math.floor(num(st.freezes, 0, 0, 2)), freezeUsedDates: Array.isArray(st.freezeUsedDates) ? st.freezeUsedDates.filter(util.isKey) : [] };
    if (util.isObj(s.flashcards)) for (const k of Object.keys(s.flashcards)) {
      const c = s.flashcards[k]; if (!util.isObj(c)) continue;
      out.flashcards[k] = { box: Math.floor(num(c.box, 1, 1, 5)), due: util.isKey(c.due) ? c.due : util.dateKey(), lapses: num(c.lapses, 0, 0), seen: num(c.seen, 0, 0) };
    }
    if (util.isObj(s.practice)) for (const k of Object.keys(s.practice)) {
      const p = s.practice[k]; if (!util.isObj(p)) continue;
      const pick = (o, ok) => Object.fromEntries(Object.entries(util.isObj(o) ? o : {}).filter(e => typeof e[1] === ok));
      out.practice[k] = { started: num(p.started, 0, 0), at: num(p.at, 0, 0), done: !!p.done, answers: pick(p.answers, 'string'), checks: pick(p.checks, 'boolean') };
    }
    if (Array.isArray(s.bookmarks)) out.bookmarks = s.bookmarks.filter(x => typeof x === 'string');
    if (util.isObj(s.notes)) for (const k of Object.keys(s.notes)) if (typeof s.notes[k] === 'string' && s.notes[k]) out.notes[k] = s.notes[k];
    const se = util.isObj(s.settings) ? s.settings : {};
    out.settings = Object.assign(out.settings, {
      theme: ['dark', 'light', 'system'].includes(se.theme) ? se.theme : d.settings.theme, fontScale: num(se.fontScale, 1, 0.85, 1.4),
      dailyGoalMinutes: Math.round(num(se.dailyGoalMinutes, 20, 1, 600)), dailyGoalXP: Math.round(num(se.dailyGoalXP, 60, 5, 5000)),
      activePath: typeof se.activePath === 'string' ? se.activePath : null, startedAt: util.isKey(se.startedAt) ? se.startedAt : out.createdAt,
      reduceMotion: !!se.reduceMotion, hideCompleted: !!se.hideCompleted, autoDeck: se.autoDeck !== false });
    out.xp = Math.floor(num(s.xp, 0, 0));
    if (util.isObj(s.achievements)) for (const k of Object.keys(s.achievements)) out.achievements[k] = str(s.achievements[k], '');
    const c = util.isObj(s.counters) ? s.counters : {};
    out.counters = { cards: num(c.cards, 0, 0), quizzes: num(c.quizzes, 0, 0), perfect: num(c.perfect, 0, 0), notes: num(c.notes, 0, 0) };
    const pa = util.isObj(s.paths) ? s.paths : {};
    out.paths = { started: util.isObj(pa.started) ? Object.fromEntries(Object.entries(pa.started).filter(e => util.isKey(e[1]))) : {}, progress: util.isObj(pa.progress) ? pa.progress : {} };
    out.lastTopic = typeof s.lastTopic === 'string' ? s.lastTopic : null;
    return { state: out, problems };
  }

  let state = defaults(), timer = 0, dirty = false;

  const Store = SDH.store = {
    VERSION, PREFIX, KEY, persistent: true, error: null, recovered: false,
    get state() { return state; },
    defaults, normalize,
    load() {
      probe();
      const txt = raw.get(KEY);
      if (txt == null) { state = defaults(); return state; }
      try { const r = normalize(JSON.parse(txt)); if (r.fatal) throw new Error('bad'); state = r.state; }
      catch (e) { raw.set(PREFIX + 'corrupt-backup', txt); Store.recovered = true; state = defaults(); }   // keep the broken blob for manual recovery
      return state;
    },
    /* mutate state, schedule a save, notify subscribers (unless opts.quiet) */
    mutate(fn, opts) { fn(state); dirty = true; schedule(); if (!(opts && opts.quiet)) SDH.bus.emit('change'); },
    subscribe(fn) { return SDH.bus.on('change', fn); },
    save() { clearTimeout(timer); timer = 0; if (!dirty) return; dirty = false; raw.set(KEY, JSON.stringify(state)); raw.set(PREFIX + 'theme', state.settings.theme); },
    exportJSON() { Store.save(); return JSON.stringify({ app: 'system-design-hub', schema: VERSION, exportedAt: SDH.now().toISOString(), state }, null, 2); },
    /* validate an import without applying it. Returns {ok, state, summary, problems, error} */
    parseImport(text) {
      let j; try { j = JSON.parse(text); } catch (e) { return { ok: false, error: 'This is not valid JSON.' }; }
      const body = util.isObj(j) && j.app === 'system-design-hub' && j.state ? j.state : j;
      if (!util.isObj(body) || !(util.isObj(body.progress) || util.isObj(body.streak) || util.isObj(body.settings))) return { ok: false, error: 'This file does not look like a System Design Hub backup.' };
      if (typeof body.v === 'number' && body.v > VERSION) return { ok: false, error: 'This backup was made by a newer version of the app (schema ' + body.v + ').' };
      const r = normalize(body); if (r.fatal) return { ok: false, error: 'Backup could not be read.' };
      const s = r.state;
      return { ok: true, state: s, problems: r.problems, summary: { topicsDone: Object.values(s.progress.topics).filter(t => t.status === 'done').length, xp: s.xp, streak: s.streak.longest, cards: Object.keys(s.flashcards).length, days: Object.keys(s.activity).length, notes: Object.keys(s.notes).length } };
    },
    applyImport(newState) { state = newState; dirty = true; Store.save(); SDH.bus.emit('sync'); SDH.bus.emit('change'); },
    reset() { state = defaults(); dirty = true; Store.save(); SDH.bus.emit('sync'); SDH.bus.emit('change'); },
    usage() {
      let bytes = 0; try { if (backend) for (let i = 0; i < backend.length; i++) { const k = backend.key(i); if (k && k.indexOf(PREFIX) === 0) bytes += k.length + (backend.getItem(k) || '').length; } else bytes = JSON.stringify(state).length; } catch (e) { /* ignore */ }
      return { bytes, quota: 5 * 1024 * 1024, persistent: Store.persistent };
    },
    /* test hook: re-read from storage as if another tab had written it */
    reloadFromStorage() { const txt = raw.get(KEY); if (txt == null) return; try { const r = normalize(JSON.parse(txt)); if (!r.fatal) { state = r.state; dirty = false; SDH.bus.emit('sync'); SDH.bus.emit('change'); } } catch (e) { /* keep ours */ } },
  };
  function schedule() { if (!timer) timer = setTimeout(Store.save, 300); }

  if (g.addEventListener) {
    g.addEventListener('storage', e => { if (e.key === KEY || e.key === null) Store.reloadFromStorage(); });
    g.addEventListener('pagehide', () => Store.save());
    if (g.document) g.document.addEventListener('visibilitychange', () => { if (g.document.visibilityState === 'hidden') Store.save(); });
  }
  Store.load();
})(typeof window !== 'undefined' ? window : globalThis);
