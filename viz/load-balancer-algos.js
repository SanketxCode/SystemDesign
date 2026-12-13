/* Load balancer algorithms simulator. */
SDH.registerViz('load-balancer-algos', {
  title: 'Load balancing algorithms under pressure',
  description: 'Five servers with different capacity receive a stream of light and heavy requests. Switch algorithm, kill a server, add stickiness, and watch queues and tail latency react.',
  learn: [
    'Round robin ignores capacity and request cost: the weakest server\'s queue grows while others idle, and p99 explodes. Weighted RR fixes capacity but not cost variance.',
    'Least connections and power-of-two-choices react to actual load, so heavy requests stop piling up on one server. P2C gets most of the benefit by sampling just 2 servers.',
    'IP hash and sticky sessions give affinity but make load follow your client distribution: a few hot clients can overload one server.',
    'A slow health check means requests keep going to a dead server and fail. Shorten the delay and the error count drops.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('lba-css')) {
      const st = h('style', { id: 'lba-css' }, `
.lba .wrap{overflow-x:auto}.lba .wrap svg{min-width:600px}
.lba .lba-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.lba .lba-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.lba .lba-kill{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.lba .lba-why{font-size:13px;border-left:3px solid var(--accent);padding:6px 10px;background:var(--surface-2);border-radius:0 8px 8px 0;margin:8px 0}
.lba .lba-why b{color:var(--text)} .lba .lba-why span{color:var(--muted)}
.lba svg text{fill:var(--text);font-size:11px}.lba svg text.m{fill:var(--muted)}`);
      document.head.appendChild(st);
    }
    el.classList.add('lba');
    const CAP = [3, 3, 2, 1, 4], N = CAP.length, NC = 30;
    const ALGOS = [['rr', 'Round robin'], ['wrr', 'Weighted round robin'], ['lc', 'Least connections'], ['lrt', 'Least response time'], ['hash', 'IP hash'], ['p2c', 'Power of two choices'], ['rand', 'Random']];
    const WHY = {
      rr: ['Round robin', 'Shines: identical servers, uniform short requests, zero state. Fails: ignores capacity and request cost, so the 1-unit server drowns.'],
      wrr: ['Weighted round robin', 'Shines: known, static capacity differences. Fails: still blind to request cost, so a run of heavy requests can queue on one box.'],
      lc: ['Least connections', 'Shines: variable request cost and long-lived connections. Fails: ignores capacity unless weighted, so a slow server with 2 connections looks as good as a fast one.'],
      lrt: ['Least response time', 'Shines: heterogeneous or degrading servers, since slowness shows up in measured latency. Fails: stale EWMA can make everyone herd to the "fastest" server.'],
      hash: ['IP hash', 'Shines: affinity without cookies, cache locality. Fails: skewed clients create hot servers, and removing a server remaps clients.'],
      p2c: ['Power of two choices', 'Shines: near least-conn balance while sampling only 2 servers (great with many LBs and stale info). Fails: still needs a load signal.'],
      rand: ['Random', 'Shines: stateless and simple; balances OK at large scale. Fails: short-term clumping creates queues at low volume.']
    };
    let seed = 7, rnd, tick, servers, algo = 'rr', rate = 5, heavy = 10, delay = 15, sticky = false, running = false, acc = 0;
    let rrI, wrrCur, sess, lat, errs, total, clientsHit;
    const w = { rate: 0, heavy: 0 };
    const stats = { p50: kit.stat('p50 latency', '-'), p99: kit.stat('p99 latency', '-'), done: kit.stat('Completed', 0), err: kit.stat('Failed', 0), qmax: kit.stat('Max queue', 0) };
    function reset() {
      rnd = kit.rng(seed); tick = 0; rrI = 0; sess = {}; lat = []; errs = 0; total = 0; wrrCur = CAP.map(() => 0); clientsHit = new Array(NC).fill(0);
      servers = CAP.map((c, i) => ({ i, cap: c, q: [], alive: true, known: true, flipAt: 0, util: 0, served: 0, ewma: 1 }));
      for (let i = 0; i < 40; i++) step(); draw();
    }
    const poisson = L => { const e = Math.exp(-L); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > e); return k - 1; };
    const hashC = c => (c * 2654435761 >>> 0);
    function pick(r) {
      const up = servers.filter(x => x.known); if (!up.length) return null;
      if (sticky && sess[r.client] != null && servers[sess[r.client]].known) return servers[sess[r.client]];
      let ch;
      switch (algo) {
        case 'rr': ch = up[rrI++ % up.length]; break;
        case 'wrr': { let tot = 0, best = null; for (const x of up) { wrrCur[x.i] += x.cap; tot += x.cap; if (!best || wrrCur[x.i] > wrrCur[best.i]) best = x; } wrrCur[best.i] -= tot; ch = best; break; }
        case 'lc': ch = up.reduce((a, b) => b.q.length < a.q.length ? b : a); break;
        case 'lrt': ch = up.reduce((a, b) => b.ewma * (b.q.length + 1) < a.ewma * (a.q.length + 1) ? b : a); break;
        case 'hash': ch = up[hashC(r.client) % up.length]; break;
        case 'p2c': { const a = up[Math.floor(rnd() * up.length)], b = up[Math.floor(rnd() * up.length)]; ch = b.q.length < a.q.length ? b : a; break; }
        default: ch = up[Math.floor(rnd() * up.length)];
      }
      if (sticky) sess[r.client] = ch.i;
      return ch;
    }
    function step() {
      tick++;
      for (const x of servers) if (x.flipAt && tick >= x.flipAt) { x.known = x.alive; x.flipAt = 0; }
      const n = poisson(w.rate);
      for (let k = 0; k < n; k++) {
        const hv = rnd() < w.heavy / 100;
        const r = { cost: hv ? 5 + rnd() * 3 : 0.5 + rnd(), rem: 0, t: tick, heavy: hv, client: Math.floor(NC * Math.pow(rnd(), 2)) };
        r.rem = r.cost; total++; clientsHit[r.client]++;
        const sv = pick(r);
        if (!sv || !sv.alive) { errs++; continue; }
        sv.q.push(r);
      }
      for (const x of servers) {
        let b = x.alive ? x.cap : 0; const b0 = b;
        while (b > 1e-9 && x.q.length) {
          const r = x.q[0], u = Math.min(b, r.rem); r.rem -= u; b -= u;
          if (r.rem <= 1e-9) { x.q.shift(); const L = (tick - r.t + 1) * 100; lat.push(L); if (lat.length > 400) lat.shift(); x.served++; x.ewma = x.ewma * 0.8 + 0.2 * (L / 100); }
        }
        x.util = x.util * 0.9 + 0.1 * (b0 ? (b0 - b) / b0 : 0);
      }
    }
    const pct = p => { if (!lat.length) return null; const a = lat.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
    const fmtMs = v => v == null ? '-' : v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms';
    // ---- view ----
    const W = 720, RH = 46, H = 28 + N * RH + 6;
    const svg = kit.svg(W, H, { 'aria-label': 'Per-server request queues and utilization' });
    const rows = servers0();
    function servers0() { return CAP.map((c, i) => { const g = s('g', { transform: `translate(0,${28 + i * RH})` }); svg.append(g); return g; }); }
    svg.append(s('text', { x: 8, y: 16, class: 'm' }, 'server'), s('text', { x: 130, y: 16, class: 'm' }, 'request queue (width = cost; amber = heavy)'), s('text', { x: 590, y: 16, class: 'm' }, 'utilization'));
    function draw() {
      servers.forEach((x, i) => {
        const g = rows[i]; g.textContent = '';
        const dead = !x.alive, ghost = x.alive && !x.known || (!x.alive && x.known);
        g.append(s('rect', { x: 2, y: 3, width: W - 4, height: RH - 8, rx: 8, fill: 'var(--node-fill)', stroke: dead ? 'var(--bad)' : 'var(--border)' }));
        g.append(s('text', { x: 10, y: 20, style: 'font-weight:600' }, 'S' + (i + 1) + (dead ? ' DOWN' : '')), s('text', { x: 10, y: 34, class: 'm' }, 'cap ' + x.cap + (ghost ? (dead ? ' (LB unaware)' : ' (warming)') : '')));
        let px = 130; const maxw = 440; let shown = 0;
        for (const r of x.q) { const bw = Math.max(5, r.cost * 5); if (px + bw > 130 + maxw) break; g.append(s('rect', { x: px, y: 10, width: bw - 1.5, height: 20, rx: 2, fill: r.heavy ? 'var(--warn)' : 'var(--accent)', opacity: shown === 0 ? 1 : .85 })); px += bw; shown++; }
        if (shown < x.q.length) g.append(s('text', { x: 130 + maxw + 4, y: 24, style: 'font-weight:600;fill:var(--bad)' }, '+' + (x.q.length - shown)));
        else if (!x.q.length) g.append(s('text', { x: 130, y: 24, class: 'm' }, dead ? 'no responses' : 'idle'));
        g.append(s('text', { x: 580, y: 14, class: 'm', 'text-anchor': 'end' }, 'q=' + x.q.length), s('text', { x: 580, y: 30, class: 'm', 'text-anchor': 'end' }, x.served + ' done'));
        g.append(s('rect', { x: 592, y: 12, width: 112, height: 12, rx: 6, fill: 'var(--surface-2)' }), s('rect', { x: 592, y: 12, width: 112 * Math.min(1, x.util), height: 12, rx: 6, fill: x.util > .9 ? 'var(--bad)' : x.util > .6 ? 'var(--warn)' : 'var(--good)' }), s('text', { x: 592, y: 36, class: 'm' }, Math.round(x.util * 100) + '%'));
      });
      stats.p50.set(fmtMs(pct(.5))); const p99 = pct(.99); stats.p99.set(fmtMs(p99)); stats.done.set(lat.length ? servers.reduce((a, x) => a + x.served, 0) : 0); stats.err.set(errs);
      stats.qmax.set(Math.max(...servers.map(x => x.q.length)));
    }
    function sync() { w.rate = rate; w.heavy = heavy; }
    const why = h('div', { class: 'lba-why' });
    function showWhy() { why.textContent = ''; why.append(h('b', {}, WHY[algo][0] + '. '), h('span', {}, WHY[algo][1])); }
    const killBox = h('div', { class: 'lba-kill' });
    CAP.forEach((c, i) => { const b = kit.button('Kill S' + (i + 1), () => { const x = servers[i]; x.alive = !x.alive; if (!x.alive) { errs += x.q.length; x.q = []; } x.flipAt = tick + Math.round(delay * 10); b.textContent = (x.alive ? 'Kill S' : 'Revive S') + (i + 1); b.className = 'sdh-btn ' + (x.alive ? 'sdh-btn-danger' : 'sdh-btn-primary'); draw(); }, { kind: 'danger' }); killBox.append(b); });
    const playBtn = kit.button(running ? 'Pause' : 'Play', () => { running = !running; playBtn.textContent = running ? 'Pause' : 'Play'; if (running) lp.start(); else lp.stop(); });
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc > 100) { acc -= 100; step(); } draw(); });
    const ctl = kit.panel(
      kit.select('Algorithm', ALGOS, v => { algo = v; showWhy(); }, algo),
      kit.slider('Load (req/tick)', { min: 1, max: 10, step: 0.5, value: rate, onInput: v => { rate = v; sync(); } }),
      kit.slider('Heavy requests', { min: 0, max: 40, value: heavy, fmt: v => v + '%', onInput: v => { heavy = v; sync(); } }),
      kit.slider('Health check delay', { min: 0, max: 5, step: 0.5, value: 1.5, fmt: v => v + ' s', onInput: v => { delay = v; } }),
      kit.toggle('Sticky sessions', v => { sticky = v; sess = {}; }, false));
    delay = 1.5;
    const act = kit.panel(playBtn, kit.button('Step (1 tick)', () => { step(); draw(); }), kit.button('Burst +30 requests', () => { const old = w.rate; w.rate = 30; step(); w.rate = old; draw(); }), kit.button('Reset', () => { seed = 7; reset(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); }));
    const ins = h('p', { class: 'lba-ins' }, 'Pick an algorithm and raise the load: the weak S4 (cap 1) is the canary. Kill a server and compare health check delays. 1 tick = 100 ms.');
    el.append(ins, ctl, act, h('div',{class:'wrap'},svg), h('div', { class: 'lba-stats' }, Object.values(stats)), why, h('div', { class: 'sdh-note' }, 'Server controls (health check delay applies to both kill and revive):'), killBox);
    sync(); showWhy(); reset();
    if (!kit.prefersReducedMotion()) { running = true; playBtn.textContent = 'Pause'; lp.start(); }
    else el.append(h('p', { class: 'sdh-note' }, 'Reduced motion is on: use Step to advance the simulation.'));
  }
});
