#!/usr/bin/env node
// Runs js/core.js + js/store.js + js/engine.js inside a vm with a fake localStorage and a fake clock.
//   node tools/test-streak.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..');
const SRC = ['core.js', 'store.js', 'engine.js'].map(f => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'));

function fakeStorage(opts = {}) {
  const m = new Map();
  return { m, get length() { return m.size; }, key: i => [...m.keys()][i] ?? null,
    getItem: k => { if (opts.blocked) throw new Error('SecurityError'); return m.has(k) ? m.get(k) : null; },
    setItem: (k, v) => { if (opts.blocked) throw new Error('SecurityError'); if (opts.quota) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); },
    removeItem: k => { if (opts.blocked) throw new Error('SecurityError'); m.delete(k); } };
}
// Fresh app instance. `storage` can be shared between instances to emulate reloads / second tabs.
function boot(storage, startLocal) {
  const handlers = {};
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, __t: 0, addEventListener: (e, f) => { (handlers[e] = handlers[e] || []).push(f); } });
  if (storage && !storage.__blocked) ctx.localStorage = storage;
  if (storage && storage.__blocked) Object.defineProperty(ctx, 'localStorage', { get() { throw new Error('SecurityError'); } });
  SRC.forEach((code, i) => vm.runInContext(code, ctx, { filename: ['core', 'store', 'engine'][i] }));
  vm.runInContext('SDH.now = () => new Date(__t)', ctx);
  const app = { ctx, SDH: ctx.SDH, E: ctx.SDH.engine, store: ctx.SDH.store, handlers,
    at(y, mo, d, h = 12, mi = 0, s = 0) { ctx.__t = new Date(y, mo - 1, d, h, mi, s).getTime(); }, flushTimers() { app.store.save(); } };
  if (startLocal) app.at(...startLocal);
  return app;
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const day = (app, y, m, d, h = 12) => { app.at(y, m, d, h); app.E.complete('topic-' + y + m + d + h + Math.random()); };   // one qualifying action

test('consecutive days build a streak', a => {
  for (let d = 1; d <= 5; d++) day(a, 2026, 5, d);
  assert.strictEqual(a.E.streakView().current, 5); assert.strictEqual(a.store.state.streak.longest, 5);
});
test('missed day without freeze resets, longest is kept', a => {
  day(a, 2026, 5, 1); day(a, 2026, 5, 2); day(a, 2026, 5, 4);
  assert.strictEqual(a.store.state.streak.current, 1); assert.strictEqual(a.store.state.streak.longest, 2);
});
test('view shows 0 after a lapse before the user acts again', a => {
  day(a, 2026, 5, 1); day(a, 2026, 5, 2); a.at(2026, 5, 5, 9);
  assert.strictEqual(a.E.streakView().current, 0); a.E.settle(); assert.strictEqual(a.store.state.streak.current, 0);
});
test('freeze is earned every 7 days and bridges exactly one missed day', a => {
  for (let d = 1; d <= 7; d++) day(a, 2026, 5, d);
  assert.strictEqual(a.store.state.streak.freezes, 1);
  a.at(2026, 5, 9, 9); assert.strictEqual(a.E.streakView().current, 7, 'still alive thanks to the freeze');
  day(a, 2026, 5, 9);                                   // missed May 8
  const st = a.store.state.streak;
  assert.strictEqual(st.current, 8); assert.strictEqual(st.freezes, 0); assert.strictEqual(JSON.stringify(st.freezeUsedDates), '["2026-05-08"]');
});
test('freeze cannot bridge two missed days', a => {
  for (let d = 1; d <= 7; d++) day(a, 2026, 5, d);
  a.at(2026, 5, 10, 9); assert.strictEqual(a.E.streakView().current, 0);
  day(a, 2026, 5, 10); assert.strictEqual(a.store.state.streak.current, 1); assert.strictEqual(a.store.state.streak.freezes, 1);
});
test('freezes cap at 2', a => {
  for (let d = 1; d <= 21; d++) day(a, 2026, 6, d);
  assert.strictEqual(a.store.state.streak.freezes, 2); assert.strictEqual(a.store.state.streak.current, 21);
});
test('streak at risk only after 18:00 and only if not yet active', a => {
  day(a, 2026, 5, 1); a.at(2026, 5, 2, 17, 59); assert.strictEqual(a.E.streakView().atRisk, false);
  a.at(2026, 5, 2, 18, 0); assert.strictEqual(a.E.streakView().atRisk, true);
  day(a, 2026, 5, 2, 19); assert.strictEqual(a.E.streakView().atRisk, false);
});
test('local date, not UTC, defines the day', a => {
  a.at(2026, 6, 10, 23, 30); assert.strictEqual(a.SDH.util.dateKey(a.SDH.now()), '2026-06-10');
  a.at(2026, 6, 11, 0, 30); assert.strictEqual(a.SDH.util.dateKey(a.SDH.now()), '2026-06-11');
});
test('midnight rollover: late action then early action next day = 2-day streak', a => {
  a.at(2026, 6, 10, 23, 59, 30); a.E.complete('x1'); a.at(2026, 6, 11, 0, 0, 30); a.E.complete('x2');
  assert.strictEqual(a.store.state.streak.current, 2); assert.ok(a.store.state.activity['2026-06-10'] && a.store.state.activity['2026-06-11']);
});
test('DST spring-forward and fall-back keep the streak intact (US + EU dates)', a => {
  for (const [y, m, d0, n] of [[2026, 3, 6, 5], [2026, 10, 30, 5], [2026, 3, 27, 5], [2026, 10, 23, 5]]) {
    a.store.reset();
    for (let i = 0; i < n; i++) { const dt = new Date(y, m - 1, d0 + i); day(a, dt.getFullYear(), dt.getMonth() + 1, dt.getDate(), i % 2 ? 0 : 23); }
    assert.strictEqual(a.store.state.streak.current, n, `DST window starting ${y}-${m}-${d0}`);
  }
  assert.strictEqual(a.SDH.util.diffDays('2026-03-09', '2026-03-08'), 1); assert.strictEqual(a.SDH.util.addDays('2026-03-08', 1), '2026-03-09'); assert.strictEqual(a.SDH.util.addDays('2026-11-01', 1), '2026-11-02');
});
test('time tracking: only visible + recently touched, 90 s idle timeout, qualifies at goal minutes', a => {
  a.store.state.settings.dailyGoalMinutes = 2; a.E.setContext('t1'); a.E._visible = () => true;
  a.at(2026, 5, 1, 10); a.E.touch(); a.E.tick();
  for (let i = 1; i <= 24; i++) { a.at(2026, 5, 1, 10, 0, i * 5); a.E.tick(); }         // 120 s but touched only at 0 => counts up to 90 s
  const act = a.store.state.activity['2026-05-01'];
  assert.ok(act.secs >= 85 && act.secs <= 95, 'counted ' + act.secs); assert.strictEqual(a.store.state.streak.current, 0);
  a.E.touch(); a.E._visible = () => false; for (let i = 25; i <= 30; i++) { a.at(2026, 5, 1, 10, 0, i * 5); a.E.touch(); a.E.tick(); }
  assert.ok(act.secs < 100, 'hidden tab must not count: ' + act.secs);
  a.E._visible = () => true; for (let i = 31; i <= 45; i++) { a.at(2026, 5, 1, 10, 0, i * 5); a.E.touch(); a.E.tick(); }
  assert.ok(act.minutes >= 2 && a.store.state.streak.current === 1, 'goal minutes made the day active');
  a.E.setContext(null); const before = act.secs; a.at(2026, 5, 1, 10, 5); a.E.touch(); a.E.tick(); assert.strictEqual(act.secs, before, 'no topic open => no time');
});
test('time spanning midnight is credited to the right days', a => {
  a.E.setContext('t'); a.E._visible = () => true; a.at(2026, 5, 1, 23, 59, 50); a.E.touch(); a.E.tick(); a.at(2026, 5, 1, 23, 59, 58); a.E.touch(); a.E.tick(); a.at(2026, 5, 2, 0, 0, 6); a.E.touch(); a.E.tick();
  assert.ok(a.store.state.activity['2026-05-01'].secs >= 8 && a.store.state.activity['2026-05-02'].secs >= 6);
});
test('XP, quiz anti-farming and levels', a => {
  a.at(2026, 5, 1); a.E.complete('p'); const base = a.store.state.xp; assert.ok(base >= 50);
  const r1 = a.E.submitQuiz('p', 3, 5); assert.strictEqual(r1.gained, 15); const r2 = a.E.submitQuiz('p', 3, 5); assert.strictEqual(r2.gained, 0);
  const r3 = a.E.submitQuiz('p', 5, 5); assert.strictEqual(r3.gained, 10 + 20); const r4 = a.E.submitQuiz('p', 5, 5); assert.strictEqual(r4.gained, 0);
  assert.strictEqual(a.E.levelInfo(0).level, 1); assert.strictEqual(a.E.levelInfo(50).level, 2); assert.strictEqual(a.E.levelInfo(0).rank, 'Intern'); assert.strictEqual(a.E.levelInfo(10000).rank, 'Staff-curious');
  a.E.uncomplete('p'); a.E.complete('p'); const xp = a.store.state.xp; a.E.uncomplete('p'); a.E.complete('p'); assert.strictEqual(a.store.state.xp, xp, 'no XP for re-completing');
});
test('flashcards: Leitner scheduling and 5 reviews qualify the day', a => {
  a.at(2026, 5, 1); const c1 = a.E.nextCard(null, 3, '2026-05-01'); assert.deepStrictEqual([c1.box, c1.due], [1, '2026-05-02']);
  const c2 = a.E.nextCard(c1, 3, '2026-05-02'); assert.deepStrictEqual([c2.box, c2.due], [2, '2026-05-04']);
  const c4 = a.E.nextCard({ box: 4, due: 'x', lapses: 0, seen: 3 }, 3, '2026-05-01'); assert.deepStrictEqual([c4.box, c4.due], [5, '2026-05-22']);
  const lapse = a.E.nextCard(c4, 1, '2026-05-01'); assert.deepStrictEqual([lapse.box, lapse.lapses], [1, 1]);
  for (let i = 0; i < 4; i++) a.E.rateCard('t', i, 3); assert.strictEqual(a.store.state.streak.current, 0);
  a.E.rateCard('t', 4, 3); assert.strictEqual(a.store.state.streak.current, 1); assert.ok(a.store.state.xp >= 10);
});
test('achievements unlock once', a => {
  a.at(2026, 5, 1); a.E.complete('z'); assert.ok(a.store.state.achievements['first-topic']); const d = a.store.state.achievements['first-topic']; a.at(2026, 5, 3); a.E.complete('z2'); assert.strictEqual(a.store.state.achievements['first-topic'], d);
});
test('export/import roundtrip preserves state; invalid imports rejected', a => {
  for (let d = 1; d <= 3; d++) day(a, 2026, 5, d); a.E.setNote('n', 'hello'); a.E.toggleBookmark('b'); a.E.rateCard('t', 0, 4);
  const txt = a.store.exportJSON(), snap = JSON.parse(JSON.stringify(a.store.state));
  const b = boot(fakeStorage(), [2026, 5, 4]); const r = b.store.parseImport(txt); assert.ok(r.ok, r.error); b.store.applyImport(r.state);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(b.store.state)), snap); assert.ok(r.summary.topicsDone >= 3);
  for (const bad of ['', 'not json', '[]', '{"hello":1}', '{"app":"system-design-hub","state":5}', '{"progress":{},"v":99}']) assert.strictEqual(b.store.parseImport(bad).ok, false, 'should reject ' + bad);
  const evil = b.store.parseImport(JSON.stringify({ progress: { topics: { a: 5, b: { status: 'hax', readPct: 9999 } } }, streak: { current: 'x', freezes: 50 }, activity: { 'not-a-date': {}, '2026-01-01': { minutes: -4 } }, flashcards: { k: { box: 99 } } }));
  assert.ok(evil.ok); const s = evil.state; assert.strictEqual(s.progress.topics.b.status, 'todo'); assert.strictEqual(s.progress.topics.b.readPct, 100); assert.strictEqual(s.streak.freezes, 2); assert.strictEqual(s.streak.current, 0);
  assert.ok(!s.activity['not-a-date']); assert.strictEqual(s.activity['2026-01-01'].minutes, 0); assert.strictEqual(s.flashcards.k.box, 5);
});
test('persistence across reloads and debounce flush', a => {
  const st = fakeStorage(); const x = boot(st, [2026, 5, 1]); x.E.complete('t'); x.store.save();
  const y = boot(st, [2026, 5, 1]); assert.strictEqual(y.store.state.progress.topics.t.status, 'done'); assert.ok(y.store.state.xp >= 50);
});
test('corrupted storage recovers to defaults and keeps a backup', () => {
  const st = fakeStorage(); st.setItem('sdh:v1:state', '{broken json'); const x = boot(st, [2026, 5, 1]);
  assert.strictEqual(x.store.recovered, true); assert.strictEqual(x.store.state.xp, 0); assert.strictEqual(st.getItem('sdh:v1:corrupt-backup'), '{broken json');
  x.E.complete('a'); x.store.save(); const y = boot(st, [2026, 5, 1]); assert.strictEqual(y.store.recovered, false); assert.strictEqual(y.store.state.progress.topics.a.status, 'done');
  const st2 = fakeStorage(); st2.setItem('sdh:v1:state', JSON.stringify({ progress: 'oops', activity: [], streak: null, flashcards: 7, settings: { theme: 'neon', fontScale: 99 } }));
  const z = boot(st2, [2026, 5, 1]); assert.strictEqual(z.store.state.settings.theme, 'dark'); assert.strictEqual(z.store.state.settings.fontScale, 1.4); z.E.complete('q'); assert.ok(z.E.streakView().current === 1);
  const st3 = fakeStorage(); st3.setItem('sdh:v1:state', 'null'); assert.doesNotThrow(() => boot(st3, [2026, 5, 1]));
});
test('blocked storage falls back to memory without throwing', () => {
  const st = fakeStorage({ blocked: true }); st.__blocked = true; const x = boot(st, [2026, 5, 1]);
  assert.strictEqual(x.store.persistent, false); x.E.complete('a'); assert.doesNotThrow(() => x.store.save()); assert.strictEqual(x.store.state.progress.topics.a.status, 'done');
  const q = fakeStorage({ quota: true }); const y = boot(q, [2026, 5, 1]); y.E.complete('a'); assert.doesNotThrow(() => y.store.save());
});
test('second tab stays in sync via the storage event', () => {
  const st = fakeStorage(); const a = boot(st, [2026, 5, 1]), b = boot(st, [2026, 5, 1]);
  a.E.complete('shared'); a.store.save(); let changes = 0; b.SDH.bus.on('sync', () => changes++);
  b.handlers.storage.forEach(f => f({ key: 'sdh:v1:state' })); assert.strictEqual(b.store.state.progress.topics.shared.status, 'done'); assert.strictEqual(changes, 1);
});

let failed = 0;
for (const tz of ['America/New_York', 'America/Los_Angeles', 'Europe/London', 'Pacific/Auckland', 'UTC']) {
  process.env.TZ = tz;
  for (const [name, fn] of tests) {
    try { const app = boot(fakeStorage(), [2026, 5, 1]); const r = fn(app); if (r && r.then) throw new Error('async not supported'); }
    catch (e) { failed++; console.log(`FAIL [${tz}] ${name}\n   ${e.message.split('\n')[0]}`); }
  }
}
console.log(failed ? `\n${failed} failure(s)` : `streak engine: ${tests.length} tests x 5 time zones passed`);
process.exit(failed ? 1 : 0);
