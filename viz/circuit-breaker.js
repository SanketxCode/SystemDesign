/* Circuit breaker: protected vs unprotected caller against the same flaky service. */
SDH.registerViz('circuit-breaker', {
  title: 'Circuit breaker: protecting the caller',
  description: 'Two identical callers hit the same flaky service. The top one has no protection; the bottom one has a circuit breaker you can tune.',
  learn: [
    'Without a breaker, every failing call holds a thread until it times out. When all threads are stuck, even requests that would have succeeded are rejected: one sick dependency takes the caller down.',
    'The breaker trips (CLOSED to OPEN) once the failure rate in its window crosses the threshold. While OPEN, calls fail fast with a fallback and use no threads, giving the service room to recover.',
    'After the open timeout the breaker goes HALF-OPEN and lets a few probe calls through: all probes succeeding closes it, any probe failing re-opens it.',
    'Tuning matters: a low threshold trips on noise, a long open timeout delays recovery, more probes make closing more cautious.',
    'A fallback (cached value, default, degraded feature) is what the user actually sees during OPEN; the breaker alone only fails fast.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, toggle, stat, log, loop, rng } = kit;
      if (!document.getElementById('cb-css')) {
        const st = document.createElement('style'); st.id = 'cb-css';
        st.textContent = `.cb-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.cb-grp{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin:6px 0;background:var(--surface-2)}.cb-grp b{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-right:4px}.cb-svg text{font-family:var(--font)}.cb-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}`;
        document.head.appendChild(st);
      }
      const POOL = 10, TIMEOUT = 3, WIN = 10, HIST = 60;
      let seed = 5, rand = rng(seed);
      let fail = 20, rate = 4, thr = 50, openT = 6, probes = 2;
      let lanes, tickN;
      const rm = kit.prefersReducedMotion();
      let playing = !rm, acc = 0;
      const mkLane = br => ({ br, pool: [], state: 'closed', openUntil: 0, win: [], pSent: 0, pOk: 0, c: { ok: 0, fb: 0, fail: 0, rej: 0 }, hist: [], lat: 0, latN: 0 });
      function reset(ns) {
        if (ns != null) seed = ns; rand = rng(seed); tickN = 0; lanes = [mkLane(false), mkLane(true)]; lg.clear();
        lg.add('Both callers see the same traffic and the same service. Service failure rate: ' + fail + '%.'); render();
      }
      function step(L) {
        const th = { ok: 0, fb: 0, fail: 0, rej: 0 };
        // complete calls
        const keep = [];
        L.pool.forEach(c => {
          c.left--; if (c.left > 0) { keep.push(c); return; }
          if (c.res === 'ok') { th.ok++; L.lat += 1; L.latN++; } else { th.fail++; L.lat += TIMEOUT; L.latN++; }
          if (!L.br) return;
          if (L.state === 'closed') {
            L.win.push(c.res === 'fail' ? 1 : 0); if (L.win.length > WIN) L.win.shift();
            const f = L.win.reduce((a, b) => a + b, 0);
            if (L.win.length >= 5 && (f / L.win.length) * 100 >= thr) { const wl = L.win.length; L.state = 'open'; L.openUntil = tickN + openT; L.win = []; lg.add('t=' + tickN + ' OPEN: ' + f + '/' + wl + ' failures crossed ' + thr + '% threshold. Fast-failing.', 'bad'); }
          } else if (L.state === 'half' && c.probe) {
            if (c.res === 'fail') { L.state = 'open'; L.openUntil = tickN + openT; lg.add('t=' + tickN + ' probe FAILED -> back to OPEN', 'bad'); }
            else { L.pOk++; if (L.pOk >= probes) { L.state = 'closed'; L.win = []; lg.add('t=' + tickN + ' ' + probes + ' probe(s) succeeded -> CLOSED, traffic resumes', 'good'); } }
          }
        });
        L.pool = keep;
        if (L.br && L.state === 'open' && tickN >= L.openUntil) { L.state = 'half'; L.pSent = 0; L.pOk = 0; lg.add('t=' + tickN + ' open timeout elapsed -> HALF-OPEN, sending ' + probes + ' probe(s)', 'warn'); }
        // arrivals
        let n = rate; if (rand() < 0.3) n++;
        for (let i = 0; i < n; i++) {
          if (L.br && L.state === 'open') { th.fb++; continue; }
          let probe = false;
          if (L.br && L.state === 'half') { if (L.pSent >= probes) { th.fb++; continue; } L.pSent++; probe = true; }
          if (L.pool.length >= POOL) { th.rej++; continue; }
          const res = rand() * 100 < fail ? 'fail' : 'ok';
          L.pool.push({ left: res === 'fail' ? TIMEOUT : 1, res, probe });
        }
        Object.keys(th).forEach(k => { L.c[k] += th[k]; });
        L.hist.push(th); if (L.hist.length > HIST) L.hist.shift();
      }
      function tick() { tickN++; lanes.forEach(step); render(); }

      const hint = h('p', { class: 'cb-hint' }, 'Hit "Service outage", then compare the two callers: threads, user-visible results, and how the breaker recovers once you heal the service.');
      const sFail = slider('Service failure rate', { min: 0, max: 100, step: 5, value: fail, fmt: v => v + '%', onInput: v => { fail = v; } });
      const sRate = slider('Requests/tick', { min: 1, max: 8, value: rate, onInput: v => { rate = v; } });
      const sThr = slider('Trip threshold', { min: 10, max: 90, step: 10, value: thr, fmt: v => v + '%', onInput: v => { thr = v; } });
      const sOpen = slider('Open timeout', { min: 2, max: 20, value: openT, fmt: v => v + ' ticks', onInput: v => { openT = v; } });
      const sPr = slider('Half-open probes', { min: 1, max: 5, value: probes, onInput: v => { probes = v; } });
      const bOut = button('Service outage (100%)', () => { fail = 100; sFail.set(100); lg.add('Service is down: every call times out.', 'bad'); }, { kind: 'danger' });
      const bHeal = button('Heal service (0%)', () => { fail = 0; sFail.set(0); lg.add('Service healed: all calls succeed again.', 'good'); });
      const bPlay = button(playing ? 'Pause' : 'Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step', tick);
      const bReset = button('Reset', () => { fail = 20; rate = 4; thr = 50; openT = 6; probes = 2; sFail.set(20); sRate.set(4); sThr.set(50); sOpen.set(6); sPr.set(2); reset(5); });
      const bRand = button('Randomize', () => reset((Math.random() * 1e6) | 0));
      const view = svg(960, 520, { class: 'cb-svg', 'aria-label': 'Unprotected caller versus caller with a circuit breaker' });
      const stats = [stat('No breaker: success'), stat('No breaker: avg latency'), stat('Breaker: success'), stat('Breaker: fallbacks'), stat('Breaker: avg latency')];
      const lg = log(5);
      el.append(hint, h('div', { class: 'cb-grp' }, h('b', {}, 'Service'), sFail, sRate, bOut, bHeal),
        h('div', { class: 'cb-grp' }, h('b', {}, 'Breaker'), sThr, sOpen, sPr),
        h('div', { class: 'sdh-controls' }, bPlay, bStep, bReset, bRand), view, h('div', { class: 'cb-stats' }, stats), lg);

      const SC = { closed: 'var(--good)', open: 'var(--bad)', half: 'var(--warn)' };
      function lane(g, L, y0) {
        const name = L.br ? 'WITH circuit breaker' : 'NO protection';
        g.push(s('rect', { x: 4, y: y0, width: 952, height: 250, rx: 10, fill: 'none', stroke: 'var(--border)' }));
        g.push(s('text', { x: 14, y: y0 + 20, fill: 'var(--text)', 'font-size': 13, 'font-weight': 700 }, name));
        // client + thread pool
        g.push(s('rect', { x: 14, y: y0 + 32, width: 230, height: 96, rx: 8, fill: 'var(--node-fill)', stroke: 'var(--accent)' }));
        g.push(s('text', { x: 24, y: y0 + 50, fill: 'var(--text)', 'font-size': 12, 'font-weight': 600 }, 'Caller thread pool (' + L.pool.length + '/' + POOL + ')'));
        for (let i = 0; i < POOL; i++) {
          const c = L.pool[i];
          g.push(s('rect', { x: 24 + i * 21, y: y0 + 60, width: 17, height: 24, rx: 3, fill: c ? (c.res === 'fail' ? 'var(--bad)' : 'var(--good)') : 'none', stroke: 'var(--border)' }));
        }
        const full = L.pool.length >= POOL;
        g.push(s('text', { x: 24, y: y0 + 104, fill: full ? 'var(--bad)' : 'var(--muted)', 'font-size': 11 }, full ? 'EXHAUSTED: new requests rejected' : 'red = stuck waiting on a failing call'));
        g.push(s('text', { x: 24, y: y0 + 119, fill: 'var(--muted)', 'font-size': 11 }, 'timeout ' + TIMEOUT + ' ticks per failing call'));
        // service
        g.push(s('rect', { x: 760, y: y0 + 32, width: 186, height: 96, rx: 8, fill: 'var(--node-fill)', stroke: fail >= 50 ? 'var(--bad)' : fail > 0 ? 'var(--warn)' : 'var(--good)', 'stroke-width': 1.6 }));
        g.push(s('text', { x: 853, y: y0 + 62, 'text-anchor': 'middle', fill: 'var(--text)', 'font-size': 13, 'font-weight': 600 }, 'Downstream service'));
        g.push(s('text', { x: 853, y: y0 + 84, 'text-anchor': 'middle', fill: fail >= 50 ? 'var(--bad)' : 'var(--muted)', 'font-size': 12 }, fail + '% of calls fail'));
        g.push(s('text', { x: 853, y: y0 + 104, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 11 }, fail ? 'failures hang until timeout' : 'healthy'));
        // middle
        if (!L.br) {
          g.push(s('line', { x1: 244, x2: 760, y1: y0 + 80, y2: y0 + 80, stroke: 'var(--muted)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
          g.push(s('text', { x: 502, y: y0 + 70, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 12 }, 'every request goes to the service'));
        } else {
          const pos = { closed: [330, y0 + 70], open: [640, y0 + 70], half: [485, y0 + 108] };
          const arrow = (a, b, label, lx, ly, col) => { g.push(s('path', { d: `M${a[0]},${a[1]} L${b[0]},${b[1]}`, stroke: col || 'var(--muted)', 'stroke-width': 1.5, fill: 'none', 'marker-end': 'url(#cb-ar)' })); g.push(s('text', { x: lx, y: ly, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, label)); };
          g.push(s('defs', {}, s('marker', { id: 'cb-ar', markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: 'var(--muted)' }))));
          arrow([358, y0 + 58], [610, y0 + 58], 'failure rate >= ' + thr + '%', 485, y0 + 50);
          arrow([618, y0 + 90], [510, y0 + 104], 'after ' + openT + ' ticks', 590, y0 + 112);
          arrow([456, y0 + 104], [345, y0 + 92], probes + ' probes OK', 385, y0 + 112);
          arrow([508, y0 + 118], [628, y0 + 92], '', 0, 0);
          g.push(s('text', { x: 580, y: y0 + 130, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'probe fails'));
          [['closed', 'CLOSED'], ['open', 'OPEN'], ['half', 'HALF-OPEN']].forEach(([k, t]) => {
            const [x, y] = pos[k], on = L.state === k;
            g.push(s('rect', { x: x - 38, y: y - 18, width: 76, height: 36, rx: 18, fill: on ? SC[k] : 'var(--node-fill)', stroke: SC[k], 'stroke-width': on ? 2.5 : 1.2, opacity: on ? 1 : 0.7 }));
            g.push(s('text', { x, y: y + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: on ? 'var(--bg)' : 'var(--text)' }, t));
          });
          if (L.state === 'open') { const left = Math.max(0, L.openUntil - tickN), fr = left / openT; g.push(s('rect', { x: 602, y: y0 + 28, width: 76, height: 5, rx: 2, fill: 'var(--surface-2)' })); g.push(s('rect', { x: 602, y: y0 + 28, width: 76 * fr, height: 5, rx: 2, fill: 'var(--bad)' })); }
          if (L.state === 'closed') { const f = L.win.reduce((a, b) => a + b, 0); g.push(s('text', { x: 330, y: y0 + 40, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'window: ' + f + '/' + L.win.length + ' failed')); }
          if (L.state === 'half') g.push(s('text', { x: 485, y: y0 + 143, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--warn)' }, 'probes ' + L.pOk + '/' + probes + ' ok'));
        }
        // history
        const hy = y0 + 166, bw = 14, hh = 66, maxN = Math.max(8, rate + 3);
        g.push(s('text', { x: 14, y: hy - 4, fill: 'var(--muted)', 'font-size': 11 }, 'Outcome of each tick (user-visible): green = served, blue = fallback, red = failed after timeout, orange = rejected (pool full)'));
        g.push(s('rect', { x: 14, y: hy, width: 932, height: hh + 6, rx: 4, fill: 'var(--surface-2)' }));
        L.hist.forEach((t, i) => {
          let yy = hy + hh + 3; const x = 18 + i * 15.4;
          [['ok', 'var(--good)'], ['fb', 'var(--accent)'], ['fail', 'var(--bad)'], ['rej', 'var(--warn)']].forEach(([k, col]) => {
            const v = t[k]; if (!v) return; const hgt = v / maxN * hh; yy -= hgt; g.push(s('rect', { x, y: yy, width: bw, height: hgt, fill: col }));
          });
        });
      }
      function render() {
        if (!lanes) return;
        const g = []; lane(g, lanes[0], 0); lane(g, lanes[1], 264);
        view.replaceChildren(...g);
        const pct = (L) => { const tot = L.c.ok + L.c.fb + L.c.fail + L.c.rej; return tot ? Math.round(L.c.ok / tot * 100) + '%' : '-'; };
        const lat = L => L.latN ? (L.lat / L.latN).toFixed(1) + ' t' : '-';
        stats[0].set(pct(lanes[0])); stats[1].set(lat(lanes[0])); stats[2].set(pct(lanes[1])); stats[3].set(lanes[1].c.fb); stats[4].set(lat(lanes[1]));
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc >= 500) { acc -= 500; tick(); } });
      reset(5); if (playing) lp.start();
      if (rm) lg.add('Reduced motion: use Step to advance time.');
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
