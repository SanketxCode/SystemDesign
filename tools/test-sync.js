#!/usr/bin/env node
// Two simulated devices running the real store/merge/cloud code.
//   node tools/test-sync.js                                  in-memory server
//   node --env-file=.env.local tools/test-sync.js --db       real api/sync.js + database (uses and deletes a test row)
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..'), KEY = 'test-passcode-123456';
const SRC = ['core', 'store', 'engine', 'merge', 'cloud'].map(n => [n, fs.readFileSync(path.join(ROOT, 'js', n + '.js'), 'utf8')]);
const useDb = process.argv.includes('--db');

let serve;
if (useDb) {
  process.env.SYNC_KEY = KEY; process.env.SYNC_ID = 'test-' + Date.now();
  const handler = require('../api/sync');
  serve = async (method, auth, body) => { let status = 200, json; await handler({ method, headers: { authorization: auth }, body }, { setHeader() {}, status(s) { status = s; return this; }, json(j) { json = j; return this; } }); return { status, json }; };
} else {
  const row = { rev: 0, state: null };
  serve = async (method, auth, body) => {
    if (auth !== 'Bearer ' + KEY) return { status: 401, json: { error: 'Wrong passcode.' } };
    if (method === 'GET') return { status: 200, json: { ...row } };
    if (body.rev !== row.rev) return { status: 409, json: {} };
    row.rev++; row.state = body.state; return { status: 200, json: { rev: row.rev } };
  };
}

function device() {
  const ls = new Map();
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, location: { protocol: 'https:' },
    localStorage: { getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) },
    fetch: async (url, o) => { const r = await serve(o.method, o.headers.Authorization, o.body && JSON.parse(o.body)); return { status: r.status, ok: r.status < 300, json: async () => r.json }; } });
  SRC.forEach(([n, code]) => vm.runInContext(code, ctx, { filename: n }));
  const S = ctx.SDH;
  return { S, get state() { return S.store.state; }, edit: fn => S.store.mutate(fn), sync: async () => { await S.cloud.sync(); assert.strictEqual(S.cloud.error, null); } };
}
const done = () => ({ status: 'done', completedAt: '2026-01-01', readPct: 100 });

(async () => {
  const a = device(), b = device();
  await assert.rejects(a.S.cloud.connect('wrong-passcode-000'), /Wrong passcode/);
  assert.strictEqual(a.S.cloud.on, false);

  a.edit(s => { s.progress.topics.dns = done(); s.xp = 50; s.bookmarks.push('dns'); });
  await a.S.cloud.connect(KEY);
  await b.S.cloud.connect(KEY);
  assert.strictEqual(b.state.progress.topics.dns.status, 'done', 'empty device receives saved progress');

  b.edit(s => { s.bookmarks = []; }); await b.sync(); await a.sync();
  assert.strictEqual(a.state.bookmarks.length, 0, 'a removal carries over when only one side changed');

  a.edit(s => { s.progress.topics.tcp = done(); s.notes.dns = 'from A'; });
  b.edit(s => { s.progress.topics.http = done(); s.notes.dns = 'from B'; });
  await a.sync(); await b.sync(); await a.sync();
  for (const d of [a, b]) {
    assert.deepStrictEqual(Object.keys(d.state.progress.topics).sort(), ['dns', 'http', 'tcp'], 'both sides changed: nothing lost');
    assert(d.state.notes.dns.includes('from A') && d.state.notes.dns.includes('from B'), 'both notes kept');
  }

  a.edit(s => { s.xp = 500; }); b.edit(s => { s.progress.topics.tls = done(); });
  await Promise.all([a.sync(), b.sync()]); await a.sync(); await b.sync();
  assert(a.state.xp === 500 && b.state.xp === 500 && a.state.progress.topics.tls && b.state.progress.topics.tls, 'simultaneous writes converge');

  const attempt = (at, text) => s => { s.practice['cs-uber'] = { started: 1, at, done: false, answers: { api: text }, checks: {} }; };
  a.edit(attempt(10, 'older')); b.edit(attempt(20, 'newer'));
  await a.sync(); await b.sync(); await a.sync();
  assert(a.state.practice['cs-uber'].answers.api === 'newer' && b.state.practice['cs-uber'].answers.api === 'newer', 'latest practice attempt wins whole');

  a.S.cloud.disconnect(); a.S.store.reset();
  await b.sync();
  assert.strictEqual(b.state.xp, 500, 'resetting a disconnected device keeps the saved copy');
  console.log('sync tests passed (' + (useDb ? 'real database' : 'in-memory server') + ')');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  if (useDb) { const { neon } = require('@neondatabase/serverless'); await neon(process.env.DATABASE_URL)`DELETE FROM sync_state WHERE id = ${process.env.SYNC_ID}`; }
});
