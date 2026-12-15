/* merge.js: combine two progress states when both changed since the last sync. DOM-free. Never drops progress. */
(function (g) {
  'use strict';
  const SDH = g.SDH, util = SDH.util;
  const max = (a, b) => (a == null ? b : b == null ? a : a > b ? a : b);
  const min = (a, b) => (a == null ? b : b == null ? a : a < b ? a : b);

  // objects merge key by key, lists union, numbers/strings take the larger, booleans OR
  function union(a, b) {
    if (a == null) return b;
    if (b == null) return a;
    if (Array.isArray(a) && Array.isArray(b)) return [...new Set([...a, ...b])];
    if (util.isObj(a) && util.isObj(b)) { const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) o[k] = union(a[k], b[k]); return o; }
    return typeof a === 'boolean' ? a || b : max(a, b);
  }

  const RANK = { todo: 0, reading: 1, done: 2 };
  SDH.mergeState = function (local, remote) {
    const out = union(local, remote);
    out.createdAt = min(local.createdAt, remote.createdAt);
    for (const id of Object.keys(out.progress.topics)) {
      const a = local.progress.topics[id], b = remote.progress.topics[id];
      if (a && b) Object.assign(out.progress.topics[id], { status: RANK[a.status] >= RANK[b.status] ? a.status : b.status, completedAt: min(a.completedAt, b.completedAt) });
    }
    const x = local.streak, y = remote.streak;
    const newer = (x.lastActiveDate || '') > (y.lastActiveDate || '') || (x.lastActiveDate === y.lastActiveDate && x.current >= y.current) ? x : y;
    out.streak = { current: newer.current, lastActiveDate: newer.lastActiveDate, freezes: newer.freezes, longest: max(x.longest, y.longest), freezeUsedDates: union(x.freezeUsedDates, y.freezeUsedDates).sort() };
    for (const k of Object.keys(out.flashcards)) {          // a card's box and due date belong together: keep the more reviewed copy whole
      const a = local.flashcards[k], b = remote.flashcards[k];
      if (a && b) out.flashcards[k] = b.seen > a.seen || (b.seen === a.seen && b.due > a.due) ? b : a;
    }
    for (const k of Object.keys(out.notes)) {
      const a = local.notes[k], b = remote.notes[k];
      if (a && b && a !== b) out.notes[k] = a.includes(b) ? a : b.includes(a) ? b : a + '\n\n--- from another device ---\n' + b;
    }
    for (const k of Object.keys(out.practice)) {          // one attempt is one unit: keep the latest edit whole
      const a = local.practice[k], b = remote.practice[k];
      if (a && b) out.practice[k] = b.at > a.at ? b : a;
    }
    out.settings = Object.assign({}, local.settings, { startedAt: min(local.settings.startedAt, remote.settings.startedAt) });
    for (const k of Object.keys(out.paths.started)) out.paths.started[k] = min(local.paths.started[k], remote.paths.started[k]);
    out.lastTopic = local.lastTopic || remote.lastTopic;
    return SDH.store.normalize(out).state;
  };
})(typeof window !== 'undefined' ? window : globalThis);
