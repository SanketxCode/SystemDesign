/* News feed fan-out: push vs pull vs hybrid. */
(function () {
  const WORKERS = 100000, WRITE_B = 16;   // fan-out writes per second for the cluster, bytes per feed entry
  function metrics(mode, f, T, K, notable) {
    const push = mode === 'push' || (mode === 'hybrid' && f < T);
    const writes = mode === 'pull' ? 1 : push ? f : 1;
    const celebsPulled = notable.filter(x => x >= T).length;
    const readOps = mode === 'push' ? 1 : mode === 'pull' ? K : 1 + celebsPulled;
    return { push: mode !== 'pull' && push, writes, fanoutSec: (mode === 'pull' || !push) ? 0 : f / WORKERS, readOps, readMs: 5 + (readOps > 1 ? readOps * 0.4 + 10 : 0), storage: (mode === 'pull' || !push) ? 100 : f * WRITE_B + 100 };
  }
  SDH.registerViz('feed-fanout', {
    title: 'News feed fan-out: on write, on read, or hybrid',
    description: 'Post as accounts with very different follower counts and compare fan-out-on-write, fan-out-on-read and the hybrid used for celebrities: writes performed, delivery delay, read cost and storage.',
    learn: [
      'Fan-out on write makes reads trivial (one precomputed list) but a post costs one write per follower. For a celebrity that is millions of writes per post and minutes of delivery lag.',
      'Fan-out on read makes posting cost one write but every feed load must query and merge everyone you follow, so read latency grows with the number of accounts followed.',
      'Hybrid pushes for ordinary accounts and pulls celebrities at read time. Move the threshold: below it, the celebrity switches from PUSH to PULL and the write storm disappears at the cost of a few extra reads.',
      'The right split depends on the read:write ratio and the follower distribution, which is why the follower slider and threshold are the whole interview answer.'
    ],
    calc: { metrics },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('ffo-css')) document.head.appendChild(h('style', { id: 'ffo-css' }, `
.ffo .ffo-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.ffo svg text{fill:var(--text);font-size:11px}.ffo svg text.m{fill:var(--muted)}
.ffo .wrap{overflow-x:auto}.ffo .wrap svg{min-width:600px}
.ffo .ffo-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px;margin:10px 0}
.ffo .ffo-card{border:1px solid var(--border);border-radius:10px;background:var(--surface-2);padding:10px;font-size:12.5px}
.ffo .ffo-card h4{margin:0 0 6px;font-size:14px}.ffo .ffo-card dl{margin:6px 0;display:grid;grid-template-columns:auto 1fr;gap:3px 10px}
.ffo .ffo-card dt{color:var(--muted)}.ffo .ffo-card dd{margin:0;font-weight:700;font-variant-numeric:tabular-nums;text-align:right}
.ffo .ffo-card .v{font-size:12px;padding:6px 8px;border-radius:6px;border-left:3px solid var(--good);background:var(--surface);margin-top:6px}
.ffo .ffo-card .v.bad{border-left-color:var(--bad)}.ffo .ffo-card .v.warn{border-left-color:var(--warn)}
.ffo table{border-collapse:collapse;width:100%;font-size:12px;min-width:520px}.ffo th,.ffo td{border-bottom:1px solid var(--border);padding:5px 8px;text-align:right}
.ffo th:first-child,.ffo td:first-child{text-align:left}.ffo th{color:var(--muted);font-weight:600}.ffo tr.sel td{background:var(--surface-2);font-weight:700}
.ffo .push{color:var(--accent)}.ffo .pull{color:var(--warn)}`));
      el.classList.add('ffo');
      const NAMES = ['Ana', 'Ben', 'Cleo', 'Dev', 'Celebrity'], BASE = [300, 2000, 50000, 1000000];
      let logC = 7.3, logT = 5, K = 300, who = 4, prog = 0, anim = false, posted = false, runT = 0;
      const F = () => { const arr = BASE.slice(); arr.push(Math.round(Math.pow(10, logC))); return arr; }, T = () => Math.round(Math.pow(10, logT));
      const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'K' : String(Math.round(n));
      const dur = sec => sec < 1 ? '<1 s' : sec < 120 ? sec.toFixed(0) + ' s' : sec < 7200 ? (sec / 60).toFixed(1) + ' min' : (sec / 3600).toFixed(1) + ' h';
      const MODES = [['push', 'Fan-out on write (push)'], ['pull', 'Fan-out on read (pull)'], ['hybrid', 'Hybrid']];
      const cards = h('div', { class: 'ffo-cards' }), tb = h('tbody'), svg = kit.svg(720, 120, { 'aria-label': 'Delivery progress dots for each strategy' }), dyn = s('g'); svg.append(dyn);
      function render() {
        const f = F()[who], t = T(), arr = F(), cur = { push: metrics('push', f, t, K, arr), pull: metrics('pull', f, t, K, arr), hybrid: metrics('hybrid', f, t, K, arr) };
        cards.textContent = ''; dyn.textContent = '';
        MODES.forEach(([m, label], mi) => {
          const x = cur[m], verdict = x.writes > 1e6 ? ['bad', x.writes.toLocaleString() + ' writes for ONE post; the last follower sees it after ' + dur(x.fanoutSec) + '. Celebrity problem.'] : m === 'pull' && K > 500 ? ['warn', 'Every feed load fans out to ' + K + ' queries.'] : m === 'hybrid' ? ['', x.push ? 'This author is below the threshold: pushed like everyone else.' : 'This author is above the threshold: NOT pushed, pulled at read time.'] : ['', 'Cheap for this author.'];
          cards.append(h('div', { class: 'ffo-card' }, h('h4', {}, label), h('dl', {}, h('dt', {}, 'Writes per post'), h('dd', {}, fmt(x.writes)), h('dt', {}, 'Delivery delay'), h('dd', {}, x.fanoutSec ? dur(x.fanoutSec) : 'instant'), h('dt', {}, 'Reads per feed load'), h('dd', {}, x.readOps), h('dt', {}, 'Feed read latency'), h('dd', {}, '~' + Math.round(x.readMs) + ' ms'), h('dt', {}, 'Storage per post'), h('dd', {}, x.storage >= 1e6 ? (x.storage / 1e6).toFixed(0) + ' MB' : x.storage >= 1e3 ? (x.storage / 1e3).toFixed(0) + ' KB' : x.storage + ' B')), h('div', { class: 'v ' + verdict[0] }, verdict[1])));
          const y = 8 + mi * 36, N = 110, delivered = x.push ? Math.floor(Math.min(1, prog) * N) : 0;
          dyn.append(s('text', { x: 6, y: y + 14, style: 'font-weight:700' }, m === 'hybrid' ? 'Hybrid' : m === 'push' ? 'Push' : 'Pull'), s('text', { x: 6, y: y + 27, class: 'm' }, x.push ? 'writes to ' + fmt(f) + ' feeds' : posted ? '1 write, pulled later' : ''));
          for (let i = 0; i < N; i++) dyn.append(s('circle', { cx: 120 + i * 4.5, cy: y + 14, r: 2.8, fill: i < delivered ? 'var(--good)' : 'var(--surface-2)', stroke: i < delivered ? 'none' : 'var(--border)' }));
          dyn.append(s('text', { x: 120 + N * 4.5 + 6, y: y + 18, class: 'm' }, x.push ? (prog >= 1 ? 'delivered' : Math.round(prog * 100) + '%') : posted ? 'readers pull' : ''));
        });
        tb.textContent = '';
        arr.forEach((fc, i) => tb.append(h('tr', { class: i === who ? 'sel' : '' }, h('td', {}, NAMES[i]), h('td', {}, fmt(fc)), h('td', { class: fc >= t ? 'pull' : 'push' }, fc >= t ? 'PULL at read' : 'PUSH on write'), h('td', {}, fmt(fc * 2)), h('td', {}, fmt(fc * 2 / WORKERS * 1000) + ' ms of cluster time per day'))));
      }
      function post() { prog = 0; posted = true; if (kit.prefersReducedMotion()) { prog = 1; render(); return; } anim = true; lp.start(); }
      const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } prog += dt / 1800; if (prog >= 1) { prog = 1; anim = false; lp.stop(); } render(); });
      const cS = kit.slider('Celebrity followers', { min: 3, max: 8, step: 0.1, value: logC, fmt: v => fmt(Math.pow(10, v)), onInput: v => { logC = v; render(); } }), tS = kit.slider('Hybrid threshold', { min: 3, max: 7, step: 0.1, value: logT, fmt: v => fmt(Math.pow(10, v)), onInput: v => { logT = v; render(); } }), kS = kit.slider('Accounts a reader follows', { min: 20, max: 1000, step: 10, value: K, onInput: v => { K = v; render(); } });
      const wS = kit.select('Post as', NAMES.map((n, i) => [String(i), n]), v => { who = +v; prog = 0; posted = false; render(); }, String(who));
      el.append(h('p', { class: 'ffo-ins' }, 'Press "Post" as Celebrity and watch the push row fill slowly while pull and hybrid cost one write. Then lower the threshold and raise followers.'),
        kit.panel(wS, cS, tS, kS), kit.panel(kit.button('Post', post, { kind: 'primary' }), kit.button('Reset', () => { logC = 7.3; logT = 5; K = 300; who = 4; prog = 0; posted = false; cS.set(logC); tS.set(logT); kS.set(K); wS.querySelector('select').value = '4'; render(); })),
        h('div', { class: 'wrap' }, svg), cards,
        h('div', { class: 'wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Account', 'Followers', 'Hybrid mode', 'Fan-out writes/day (2 posts)', 'Cluster time'].map(x => h('th', {}, x)))), tb)),
        h('p', { class: 'sdh-note' }, 'Model: cluster fans out ' + fmt(WORKERS) + ' feed writes/s; one feed entry = 16 B; a pull merge costs about 0.4 ms per extra source.'));
      render();
    }
  });
})();
