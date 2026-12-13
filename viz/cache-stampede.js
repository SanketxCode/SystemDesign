/* Cache stampede / avalanche / penetration simulator. */
SDH.registerViz('cache-stampede', {
  title: 'Cache stampede, avalanche and penetration',
  description: 'A hot key expires while traffic keeps arriving. See how the database reacts, then switch mitigations and scenarios (mass expiry, non-existent keys).',
  learn: [
    'With no mitigation, every request that arrives while the key is missing runs its own DB query, so concurrent queries spike with traffic x query time (Little\'s law). When the DB passes capacity it slows down, requests time out and retry the storm.',
    'Single-flight, locks and stale-while-revalidate collapse the herd to one refresh. Probabilistic early refresh avoids the expiry cliff entirely, but a forced flush still misses.',
    'Avalanche (many keys expiring together) is a different problem: coalescing does not fix it, jittering the TTLs spreads the load out in time.',
    'Penetration (keys that do not exist) never fills the cache. Caching nulls works only if the attacker repeats ids; a Bloom filter in front stops unique ids.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('csp-css')) document.head.appendChild(h('style', { id: 'csp-css' }, `
.csp .csp-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.csp svg text{fill:var(--text);font-size:11px}.csp svg text.m{fill:var(--muted)}
.csp .wrap{overflow-x:auto}.csp .wrap svg{min-width:600px}
.csp .csp-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.csp .csp-why{font-size:13px;border-left:3px solid var(--accent);padding:6px 10px;background:var(--surface-2);border-radius:0 8px 8px 0;margin:8px 0;color:var(--muted)}
.csp .csp-why b{color:var(--text)}`));
    el.classList.add('csp');
    const SC = [['hot', 'Hot key expires (stampede)'], ['mass', 'Mass expiry (avalanche)'], ['pen', 'Non-existent keys (penetration)']];
    const MIT = {
      hot: [['none', 'None'], ['sf', 'Request coalescing (single-flight)'], ['lock', 'Distributed lock + retry'], ['xfetch', 'Probabilistic early refresh'], ['swr', 'Stale-while-revalidate']],
      mass: [['none', 'None (same TTL)'], ['jitter', 'Jittered TTL (+/-25%)'], ['sf', 'Single-flight per key'], ['swr', 'Stale-while-revalidate']],
      pen: [['none', 'None'], ['null', 'Cache null results (30 s)'], ['bloom', 'Bloom filter in front']]
    };
    const WHY = {
      none: 'No mitigation: every request that misses runs its own query. Concurrent queries = request rate x query time, so a busy key at expiry can exceed DB capacity in one tick.',
      sf: 'Single-flight: the first miss refreshes, everyone else waits on that one result. One DB query per key per expiry. Works per process; use a shared lock for a whole fleet.',
      lock: 'Lock + retry: one caller takes a lock (SET NX with TTL) and rebuilds, others back off and retry the cache. Same DB load as single-flight but waiters add latency and a crashed holder needs lock expiry.',
      xfetch: 'Probabilistic early refresh (XFetch): each hit may refresh early with a probability rising as expiry nears, so the key is renewed before it expires. Try "Expire now" to see the limit: a forced flush is still a miss.',
      swr: 'Stale-while-revalidate: serve the expired value for up to 60 s while ONE background refresh runs. Users never wait, at the cost of slightly stale data.',
      jitter: 'Jittered TTL: each key gets TTL +/- 25%, so expirations spread over time instead of landing in the same second. This is the avalanche fix; it does nothing for one hot key.',
      null: 'Cache null: remember "does not exist" for 30 s. Helps when the same bad ids repeat. Toggle "unique ids" to see it fail: every fake id is new, so nothing is ever cached.',
      bloom: 'Bloom filter of valid ids: an id that is definitely absent is rejected before touching the cache or DB (1% false positives pass). Works for unique random ids.'
    };
    let seed = 3, rnd, sc = 'hot', mit = 'none', ttl = 10, rate = 200, dbMs = 400, cap = 40, atk = 40, uniq = false, running = false, acc = 0, speed = 1;
    let now, cache, queries, inflight, hist, st, lats, nid;
    const stats = { hit: kit.stat('Cache hit ratio', '-'), dbq: kit.stat('DB queries', 0), peak: kit.stat('Peak DB concurrency', 0), fail: kit.stat('Timeouts (>3 s)', 0), p99: kit.stat('p99 user latency', '-') };
    const K = { hot: 1, mass: 100, pen: 20 };
    const poisson = L => { const e = Math.exp(-L); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > e); return k - 1; };
    const ttlFor = () => ttl * 1000 * (mit === 'jitter' ? 0.75 + rnd() * 0.5 : 1);
    function reset(pre) {
      rnd = kit.rng(seed); now = 0; cache = new Map(); queries = []; inflight = new Map(); hist = []; lats = []; nid = 0;
      st = { hits: 0, miss: 0, dbq: 0, peak: 0, fail: 0, blocked: 0, atkDb: 0 };
      for (let k = 0; k < K[sc]; k++) cache.set(k, { exp: sc === 'pen' ? 1e12 : ttlFor() });
      const steps = pre == null ? (sc === 'pen' ? 100 : ttl * 10 + 30) : pre;
      for (let i = 0; i < steps; i++) step(); draw();
    }
    function startQuery(key, waiter, real) { const q = { key, rem: dbMs, born: now, waiters: waiter ? [waiter] : [], real, lock: mit === 'lock' }; queries.push(q); st.dbq++; if (!st.real0 && !real) st.atkDb++; return q; }
    function handle(key, born, real) {
      const e = cache.get(key);
      if (!real) { // non-existent key
        if (mit === 'bloom' && rnd() > 0.01) { st.blocked++; return; }
        if (mit === 'null' && e && now < e.exp) { st.hits++; return; }
        st.miss++; const q = startQuery(key, { born }, false); q.atk = true; return;
      }
      if (e && now < e.exp) {
        st.hits++; lats.push(2);
        if (mit === 'xfetch' && !inflight.has(key) && now - dbMs * Math.log(rnd()) >= e.exp) inflight.set(key, startQuery(key, null, true));
        return;
      }
      if (mit === 'swr' && e && now < e.exp + 60000) { st.hits++; lats.push(2); if (!inflight.has(key)) inflight.set(key, startQuery(key, null, true)); return; }
      st.miss++;
      if (mit === 'sf' || mit === 'lock') { const q = inflight.get(key); if (q) q.waiters.push({ born }); else inflight.set(key, startQuery(key, { born }, true)); }
      else startQuery(key, { born }, true);
    }
    function step() {
      now += 100;
      const n = poisson(rate / 10);
      for (let i = 0; i < n; i++) {
        if (sc === 'pen' && rnd() < atk / 100) { const id = 'x' + (uniq ? nid++ : Math.floor(rnd() * 50)); handle(id, now, false); }
        else handle(sc === 'hot' ? 0 : Math.floor(rnd() * K[sc]), now, true);
      }
      const spd = queries.length > cap ? cap / queries.length : 1;
      const keep = [];
      for (const q of queries) {
        q.rem -= 100 * spd;
        if (q.rem <= 0) {
          if (q.real) cache.set(q.key, { exp: now + ttlFor() }); else if (mit === 'null') cache.set(q.key, { exp: now + 30000 });
          const extra = q.lock ? 50 + rnd() * 100 : 0;
          for (const w of q.waiters) { const L = now - w.born + extra; if (L > 3000) st.fail++; else lats.push(L); }
          if (inflight.get(q.key) === q) inflight.delete(q.key);
        } else if (now - q.born > 5000) { st.fail += q.waiters.length; if (inflight.get(q.key) === q) inflight.delete(q.key); }
        else keep.push(q);
      }
      queries = keep; st.peak = Math.max(st.peak, queries.length);
      hist.push(queries.length); if (hist.length > 300) hist.shift(); if (lats.length > 600) lats.splice(0, lats.length - 600);
    }
    function expireNow() { cache.forEach((e, k) => { if (sc !== 'pen' || e.exp < 1e11) e.exp = Math.min(e.exp, now); }); if (sc === 'pen') for (let k = 0; k < K.pen; k++) cache.set(k, { exp: now }); }
    // ---- drawing ----
    const W = 720, H = 330, CX0 = 44, CX1 = 708, CY0 = 150, CY1 = 290;
    const svg = kit.svg(W, H, { 'aria-label': 'Cache state and database concurrency over time' });
    const dyn = s('g'); svg.append(dyn);
    function draw() {
      dyn.textContent = '';
      // cache strip
      if (sc === 'hot') {
        const e = cache.get(0), left = e ? e.exp - now : -1, fresh = left > 0;
        dyn.append(s('text', { x: 8, y: 16, class: 'm' }, 'cache entry "product:42"'), s('rect', { x: 8, y: 24, width: 704, height: 26, rx: 6, fill: 'var(--surface-2)', stroke: 'var(--border)' }),
          s('rect', { x: 8, y: 24, width: fresh ? 704 * Math.min(1, left / (ttl * 1000)) : 0, height: 26, rx: 6, fill: 'var(--good)', opacity: .8 }),
          s('text', { x: 16, y: 41, style: 'font-weight:600' }, fresh ? 'FRESH, expires in ' + (left / 1000).toFixed(1) + ' s' : (inflight.has(0) || queries.length ? 'EXPIRED / refreshing (' + queries.length + ' queries in flight)' : 'EXPIRED')));
        dyn.append(s('text', { x: 8, y: 76, class: 'm' }, 'requests at ' + rate + '/s all want this one key; each miss costs a ' + dbMs + ' ms DB query'));
        const w = queries.reduce((a, q) => a + q.waiters.length, 0);
        dyn.append(s('text', { x: 8, y: 96 }, 'Waiting on DB: ' + w + ' requests   |   DB queries running: ' + queries.length + ' / capacity ' + cap));
      } else if (sc === 'mass') {
        dyn.append(s('text', { x: 8, y: 16, class: 'm' }, '100 cache keys (green = fresh, amber = refreshing, red = expired and missing)'));
        for (let k = 0; k < 100; k++) {
          const e = cache.get(k), fresh = e && e.exp > now, busy = queries.some(q => q.key === k), x = 8 + (k % 50) * 14.1, y = 26 + Math.floor(k / 50) * 22;
          dyn.append(s('rect', { x, y, width: 12, height: 18, rx: 3, fill: fresh ? 'var(--good)' : busy ? 'var(--warn)' : 'var(--bad)', opacity: fresh ? .35 + .65 * Math.min(1, (e.exp - now) / (ttl * 1000)) : .95 }));
        }
        dyn.append(s('text', { x: 8, y: 86, class: 'm' }, 'TTL ' + ttl + ' s; all populated at t=0' + (mit === 'jitter' ? ' with +/-25% jitter' : ' with the same TTL, so they expire together')));
        dyn.append(s('text', { x: 8, y: 106 }, 'DB queries running: ' + queries.length + ' / capacity ' + cap));
      } else {
        const tot = st.hits + st.miss + st.blocked;
        dyn.append(s('text', { x: 8, y: 16, class: 'm' }, 'traffic: ' + (100 - atk) + '% valid keys, ' + atk + '% lookups for ids that do not exist (' + (uniq ? 'always new ids' : 'pool of 50 repeated ids') + ')'));
        const segs = [[st.hits, 'var(--good)', 'cache hits'], [st.blocked, 'var(--accent)', 'blocked by Bloom'], [st.miss, 'var(--bad)', 'went to DB']]; let x = 8;
        segs.forEach(([v, c, l], i) => { const w = tot ? 704 * v / tot : 0; dyn.append(s('rect', { x, y: 26, width: w, height: 24, fill: c, opacity: .85 })); x += w; dyn.append(s('rect', { x: 8 + i * 150, y: 60, width: 10, height: 10, fill: c, rx: 2 }), s('text', { x: 22 + i * 150, y: 69 }, l + ' ' + (tot ? Math.round(100 * v / tot) : 0) + '%')); });
        dyn.append(s('text', { x: 8, y: 96 }, 'DB queries running: ' + queries.length + ' / capacity ' + cap + '   |   cached null entries: ' + [...cache.entries()].filter(([k, e]) => typeof k === 'string' && e.exp > now).length));
      }
      // chart
      dyn.append(s('text', { x: 8, y: CY0 - 8, class: 'm' }, 'concurrent DB queries over the last 30 s (red = over capacity)'));
      const ymax = Math.max(cap * 1.6, ...hist, 10);
      dyn.append(s('rect', { x: CX0, y: CY0, width: CX1 - CX0, height: CY1 - CY0, fill: 'var(--surface)', stroke: 'var(--border)' }));
      const bw = (CX1 - CX0) / 300;
      hist.forEach((v, i) => { const hh = v / ymax * (CY1 - CY0); dyn.append(s('rect', { x: CX0 + (300 - hist.length + i) * bw, y: CY1 - hh, width: bw + .3, height: hh, fill: v > cap ? 'var(--bad)' : 'var(--accent)' })); });
      const cy = CY1 - cap / ymax * (CY1 - CY0);
      dyn.append(s('line', { x1: CX0, x2: CX1, y1: cy, y2: cy, stroke: 'var(--warn)', 'stroke-dasharray': '5 4', 'stroke-width': 1.5 }), s('text', { x: CX1 - 4, y: cy - 4, 'text-anchor': 'end', style: 'fill:var(--warn)' }, 'DB capacity ' + cap));
      dyn.append(s('text', { x: CX0 - 4, y: CY1, 'text-anchor': 'end', class: 'm' }, '0'), s('text', { x: CX0 - 4, y: CY0 + 8, 'text-anchor': 'end', class: 'm' }, Math.round(ymax)), s('text', { x: CX0, y: CY1 + 14, class: 'm' }, '-30 s'), s('text', { x: CX1, y: CY1 + 14, 'text-anchor': 'end', class: 'm' }, 'now (t=' + (now / 1000).toFixed(1) + ' s)'));
      const tot = st.hits + st.miss; stats.hit.set(tot ? Math.round(100 * st.hits / tot) + '%' : '-'); stats.dbq.set(st.dbq); stats.peak.set(st.peak); stats.fail.set(st.fail);
      const a = lats.slice().sort((x, y) => x - y); stats.p99.set(a.length ? (a[Math.floor(.99 * (a.length - 1))] >= 1000 ? (a[Math.floor(.99 * (a.length - 1))] / 1000).toFixed(1) + ' s' : Math.round(a[Math.floor(.99 * (a.length - 1))]) + ' ms') : '-');
    }
    const why = h('div', { class: 'csp-why' });
    function showWhy() { why.textContent = ''; why.append(h('b', {}, (MIT[sc].find(m => m[0] === mit) || ['', ''])[1] + '. '), WHY[mit]); }
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt * speed; let n = 0; while (acc >= 100 && n++ < 10) { acc -= 100; step(); } draw(); });
    const play = kit.button('Pause', () => { running = !running; play.textContent = running ? 'Pause' : 'Play'; running ? lp.start() : lp.stop(); });
    const mitSel = { el: null };
    const scSel = kit.select('Scenario', SC, v => { sc = v; mit = 'none'; rebuildMit(); reset(); showWhy(); uniqT.style.display = atkS.style.display = sc === 'pen' ? '' : 'none'; ttlS.style.display = sc === 'pen' ? 'none' : ''; }, sc);
    const mitHolder = h('span', {});
    function rebuildMit() { mitHolder.textContent = ''; mitSel.el = kit.select('Mitigation', MIT[sc], v => { mit = v; reset(); showWhy(); }, mit); mitHolder.append(mitSel.el); }
    const uniqT = kit.toggle('Attacker uses unique ids', v => { uniq = v; reset(); }, false), atkS = kit.slider('Bad lookups', { min: 0, max: 90, value: atk, fmt: v => v + '%', onInput: v => { atk = v; } });
    const ttlS = kit.slider('TTL', { min: 5, max: 30, value: ttl, fmt: v => v + ' s', onInput: v => { ttl = v; } });
    uniqT.style.display = atkS.style.display = 'none';
    rebuildMit();
    el.append(h('p', { class: 'csp-ins' }, 'Press "Expire now" with Mitigation = None and watch concurrent DB queries blow past capacity, then pick a mitigation and press it again.'),
      kit.panel(scSel, mitHolder, ttlS),
      kit.panel(kit.slider('Traffic (req/s)', { min: 20, max: 600, step: 10, value: rate, onInput: v => { rate = v; } }), kit.slider('Query time', { min: 50, max: 1500, step: 50, value: dbMs, fmt: v => v + ' ms', onInput: v => { dbMs = v; } }), kit.slider('DB capacity', { min: 10, max: 150, step: 5, value: cap, onInput: v => { cap = v; } }), atkS, uniqT),
      kit.panel(play, kit.button('Expire now', () => { expireNow(); if (!running) { for (let i = 0; i < 10; i++) step(); } draw(); }, { kind: 'danger' }), kit.button('Step 1 s', () => { for (let i = 0; i < 10; i++) step(); draw(); }), kit.button('Reset', () => { seed = 3; reset(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); })),
      h('div', { class: 'wrap' }, svg), h('div', { class: 'csp-stats' }, Object.values(stats)), why);
    showWhy(); reset();
    if (!kit.prefersReducedMotion()) { running = true; lp.start(); } else { play.textContent = 'Play'; el.append(h('p', { class: 'sdh-note' }, 'Reduced motion is on: use Step 1 s and Expire now.')); }
  }
});
