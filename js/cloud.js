/* cloud.js: optional sync of progress to /api/sync. localStorage stays the working copy; file:// never touches the network.
   Passcode and sync position live in sdh:v1:sync, outside the state, so backups never contain the passcode. */
(function (g) {
  'use strict';
  const SDH = g.SDH, Store = SDH.store, META = Store.PREFIX + 'sync';
  const available = !!(g.location && /^https?:$/.test(g.location.protocol));
  let busy = null;

  const read = () => { try { return JSON.parse(g.localStorage.getItem(META)) || null; } catch (e) { return null; } };
  const write = m => { try { if (m) g.localStorage.setItem(META, JSON.stringify(m)); else g.localStorage.removeItem(META); } catch (e) { /* storage blocked */ } };
  const digest = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h + ':' + s.length; };
  const pristine = s => !s.xp && !Object.keys(s.progress.topics).length && !Object.keys(s.notes).length && !s.bookmarks.length && !Object.keys(s.activity).length;

  const Cloud = SDH.cloud = { available, status: '', error: null, get on() { return !!read(); } };
  const report = (status, error) => { Cloud.status = status; Cloud.error = error || null; SDH.bus.emit('cloud'); };

  async function call(key, body) {
    const r = await g.fetch('/api/sync', { method: body ? 'PUT' : 'GET', cache: 'no-store',
      headers: Object.assign({ Authorization: 'Bearer ' + key }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    if (r.status === 409) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Sync failed (' + r.status + ').');
    return j;
  }

  async function run() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const meta = read(); if (!meta) return;
      const server = await call(meta.key); if (!read()) return;            // disconnected while waiting
      Store.save();
      const mine = JSON.stringify(Store.state), changed = digest(mine) !== meta.hash;
      let push = changed || server.rev === 0;
      if (server.state && server.rev !== meta.rev) {                       // another device wrote since we last synced
        const theirs = Store.normalize(server.state).state;
        const takeTheirs = meta.hash ? !changed : pristine(Store.state);
        const next = takeTheirs ? theirs : SDH.mergeState(Store.state, theirs);
        Store.applyImport(next); if (SDH.applySettings) SDH.applySettings();
        push = !takeTheirs;
      }
      const sent = JSON.stringify(Store.state);
      let rev = server.rev;
      if (push) { const res = await call(meta.key, { rev, state: JSON.parse(sent) }); if (!res) continue; rev = res.rev; }
      if (read()) write({ key: meta.key, rev, hash: digest(sent) });
      return;
    }
    throw new Error('Another device keeps changing the data. Will retry.');
  }

  Cloud.sync = function () {
    if (!available || !read()) return Promise.resolve();
    if (!busy) busy = run().then(() => report('Synced'), e => report('Not synced', e.message)).finally(() => { busy = null; });
    return busy;
  };
  Cloud.connect = async function (key) {
    await call(key);                                                       // throws on a wrong passcode before anything is saved
    write({ key, rev: -1, hash: null });
    await Cloud.sync();
  };
  Cloud.disconnect = function () { write(null); report(''); };

  if (available && g.document) {
    const dirty = () => { const m = read(); return !!m && digest(JSON.stringify(Store.state)) !== m.hash; };
    g.document.addEventListener('visibilitychange', () => { if (g.document.visibilityState === 'visible' || dirty()) Cloud.sync(); });
    g.addEventListener('online', () => Cloud.sync());
    g.setInterval(() => { if (g.document.visibilityState === 'visible' && dirty()) Cloud.sync(); }, 10000);
    g.setTimeout(() => Cloud.sync(), 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
