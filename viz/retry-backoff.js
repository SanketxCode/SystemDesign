/* Retry storms: compare retry strategies under an outage and recovery. */
SDH.registerViz('retry-backoff', {
  title: 'Retry storms, backoff and jitter',
  description: 'Hundreds of clients retry a server that had an outage. Compare no retry, fixed delay, exponential backoff and jitter variants by the load they create during recovery.',
  learn: [
    'Fixed-delay retries keep every failed client hammering at the same rhythm; right after the outage the whole herd lands together and overloads the recovering server (thundering herd).',
    'Exponential backoff spreads retries over time but, without jitter, clients that failed together keep retrying together in synchronized spikes.',
    'Jitter (full or decorrelated) de-synchronizes the clients, so the retry load is smooth and the server drains its backlog quickly. Compare the peak load and time-to-drain columns.',
    'A retry budget caps retries as a fraction of normal traffic: it limits load amplification but gives up on more requests. Retries are only safe if the operation is idempotent (use idempotency keys).',
    'Raise server capacity and the storm shrinks; shrink it and even good strategies need longer to drain. Capacity headroom is part of retry design.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, rng } = kit;
      if (!document.getElementById('rb-css')) {
        const st = document.createElement('style'); st.id = 'rb-css';
        st.textContent = `.rb-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.rb-svg text{font-family:var(--font)}.rb-tbl{display:block;overflow-x:auto;max-width:100%;border-collapse:collapse;font-size:13px;margin:8px 0}.rb-tbl th,.rb-tbl td{padding:5px 8px;border-bottom:1px solid var(--border);text-align:left}.rb-tbl th{color:var(--muted);font-weight:500;font-size:11px;text-transform:uppercase;letter-spacing:.04em}.rb-tbl tr.rb-row{cursor:pointer}.rb-tbl tr.rb-row:hover,.rb-tbl tr.rb-sel{background:var(--surface-2)}.rb-tbl tr.rb-row:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}.rb-leg{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin:4px 0}.rb-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px}.rb-desc{font-size:13px;color:var(--text);margin:6px 0;padding:8px 10px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px}.rb-bad{color:var(--bad)}.rb-good{color:var(--good)}.rb-warn{color:var(--warn)}`;
        document.head.appendChild(st);
      }
      const STR = [
        ['none', 'No retry', 'Failed requests are dropped; the client just waits for its next scheduled request. Zero amplification, but every outage request is lost.'],
        ['fixed', 'Fixed 1s retry', 'Retry every 1s up to the max retries. All clients that failed in the outage retry in lockstep, so offered load jumps far above capacity the moment the server returns.'],
        ['exp', 'Exponential (no jitter)', 'Delay doubles each attempt (1s, 2s, 4s ...). Spreads load over time, but clients that failed together retry together: look for periodic spikes.'],
        ['full', 'Exponential + full jitter', 'Delay = random(0, base * 2^attempt). The randomness breaks synchronization, giving the smoothest recovery. This is the usual recommendation.'],
        ['decor', 'Decorrelated jitter', 'Delay = random(base, previous delay * 3). Each client follows its own random walk; similar to full jitter with fewer total attempts under heavy load.']
      ];
      let seed = 11, N = 200, capRps = 50, dur = 10, strat = 'fixed', budget = false, collapse = true, maxR = 8;
      const T = 600, OS = 100, BASE = 10, CAP = 300;
      let results = {}, revealed = T;
      const rm = kit.prefersReducedMotion();

      function sim(key, si) {
        const r = rng(seed * 31 + si * 7 + 1), oE = OS + dur * 10, cap = capRps / 10;
        const ev = Array.from({ length: T + 1 }, () => []);
        const att = new Array(N).fill(0), last = new Array(N), prev = new Array(N).fill(BASE);
        for (let i = 0; i < N; i++) { const ph = Math.floor(r() * 100); last[i] = ph; ev[ph].push(i); }
        const newS = new Array(T).fill(0), retS = new Array(T).fill(0), retrying = new Array(T).fill(0);
        let tokens = 5, bud = 0, retr = 0, tot = 0, ok = 0, gave = 0, attempts = 0;
        const nextNew = (i, t) => { let n = last[i] + 100; if (n <= t) n = t + 1; last[i] = n; if (n < T) ev[n].push(i); };
        for (let t = 0; t < T; t++) {
          const list = ev[t]; const capT = cap * (t < oE ? 1 : Math.min(1, 0.4 + 0.6 * (t - oE) / 50)); const eff = collapse && list.length > capT * 1.5 ? capT * 0.4 : capT; bud = Math.min(bud + eff, eff + 1); let up = !(t >= OS && t < oE);
          const off = list.length ? Math.floor(r() * list.length) : 0;
          for (let k = 0; k < list.length; k++) {
            const i = list[(k + off) % list.length], isNew = att[i] === 0;
            attempts++;
            if (isNew) { newS[t]++; tot++; tokens = Math.min(tokens + 0.1, Math.max(10, N * 0.1)); } else retS[t]++;
            let success = false;
            if (up && bud >= 1) { bud -= 1; success = true; }
            if (success) { ok++; if (att[i] > 0) retr--; att[i] = 0; prev[i] = BASE; nextNew(i, t); continue; }
            if (key === 'none' || att[i] >= maxR || (budget && tokens < 1)) { if (att[i] > 0) retr--; att[i] = 0; gave++; prev[i] = BASE; nextNew(i, t); continue; }
            if (budget) tokens -= 1;
            if (att[i] === 0) retr++;
            att[i]++;
            const ceil = Math.min(CAP, BASE * Math.pow(2, att[i] - 1));
            let d;
            if (key === 'fixed') d = BASE;
            else if (key === 'exp') d = ceil;
            else if (key === 'full') d = Math.max(1, Math.round(r() * ceil));
            else { d = Math.min(CAP, Math.round(BASE + r() * (prev[i] * 3 - BASE))); prev[i] = d; d = Math.max(1, d); }
            if (t + d < T) ev[t + d].push(i);
          }
          retrying[t] = retr;
        }
        let over = 0; for (let t = oE; t < T; t += 5) { let a = 0; for (let u = t; u < Math.min(T, t + 5); u++) a += newS[u] + retS[u]; if (a / 0.5 > capRps * 1.05) over += 0.5; }
        let rec = null; for (let t = oE; t < T; t++) if (retrying[t] === 0) { rec = (t - oE) / 10; break; }
        const bk = 5, load = []; for (let b = 0; b < T / bk; b++) { let a = 0, c = 0; for (let t = b * bk; t < (b + 1) * bk; t++) { a += newS[t]; c += retS[t]; } load.push([a / (bk / 10), c / (bk / 10)]); }
        const peak = Math.max(...load.map(x => x[0] + x[1]));
        const resolved = ok + gave;
        return { over, load, peak, attempts, ok, gave, tot, rec, oE, succ: resolved ? ok / resolved : 1 };
      }
      function compute() { STR.forEach((st, i) => { results[st[0]] = sim(st[0], i); }); }

      const hint = h('p', { class: 'rb-hint' }, 'An outage starts at 10s. Pick a strategy (or click a table row) and compare peak load and time to drain; then change clients, capacity or outage length.');
      const sel = select('Strategy', STR.map(x => [x[0], x[1]]), v => { strat = v; render(); }, strat);
      const sN = slider('Clients', { min: 50, max: 500, step: 10, value: N, onInput: v => { N = v; recompute(); } });
      const sCap = slider('Server capacity', { min: 10, max: 150, step: 5, value: capRps, fmt: v => v + ' rps', onInput: v => { capRps = v; recompute(); } });
      const sMR = slider('Max retries', { min: 1, max: 10, value: maxR, onInput: v => { maxR = v; recompute(); } });
      const sDur = slider('Outage length', { min: 2, max: 30, value: dur, fmt: v => v + ' s', onInput: v => { dur = v; recompute(); } });
      const tBud = toggle('Retry budget (retries <= 10% of requests)', v => { budget = v; recompute(); }, false);
      const tCol = toggle('Overload collapse + 5s cold start', v => { collapse = v; recompute(); }, true);
      const bReplay = button('Replay', () => { if (rm) { revealed = T; render(); return; } revealed = 0; lp.start(); });
      const bReset = button('Reset', () => { N = 200; capRps = 50; dur = 10; strat = 'fixed'; budget = false; collapse = true; maxR = 8; sMR.set(8); seed = 11; sN.set(200); sCap.set(50); sDur.set(10); const sl = el.querySelector('select'); if (sl) sl.value = 'fixed'; el.querySelectorAll('.sdh-toggle input').forEach((c, i) => { c.checked = i === 1; }); recompute(); });
      const bRand = button('Randomize', () => { seed = (Math.random() * 1e6) | 0; recompute(); });
      const view = svg(960, 320, { class: 'rb-svg', 'aria-label': 'Offered load over time for the selected retry strategy' });
      const leg = h('div', { class: 'rb-leg' }, h('span', {}, h('i', { style: { background: 'var(--accent)' } }), 'new requests'), h('span', {}, h('i', { style: { background: 'var(--bad)' } }), 'retries'), h('span', {}, h('i', { style: { background: 'var(--good)' } }), 'server capacity'), h('span', {}, h('i', { style: { background: 'var(--warn)', opacity: .4 } }), 'outage'));
      const desc = h('div', { class: 'rb-desc' });
      const tbl = h('table', { class: 'rb-tbl' });
      const idem = h('p', { class: 'sdh-note' }, 'Safety note: retries only make sense for idempotent operations. Use idempotency keys for payments or writes, and retry only on transient errors (5xx, timeouts, 429 with Retry-After), never on 4xx client errors.');
      el.append(hint, h('div', { class: 'sdh-controls' }, sel, sN, sCap, sDur, sMR), h('div', { class: 'sdh-controls' }, tBud, tCol, bReplay, bReset, bRand), leg, view, desc, tbl, idem);

      function spark(res, selected) {
        const w = 140, hh = 26, mx = Math.max(res.peak, 1), pts = res.load.map((l, i) => `${(i / (res.load.length - 1) * w).toFixed(1)},${(hh - (l[0] + l[1]) / mx * hh).toFixed(1)}`).join(' ');
        return s('svg', { viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, 'aria-hidden': 'true' }, s('polyline', { points: pts, fill: 'none', stroke: selected ? 'var(--accent)' : 'var(--muted)', 'stroke-width': 1.5 }));
      }
      function render() {
        const R = results[strat]; if (!R) return;
        const g = [], X0 = 54, X1 = 948, Y0 = 20, Y1 = 280, nB = R.load.length, bw = (X1 - X0) / nB;
        const ymax = Math.max(R.peak, capRps * 1.4, 20) * 1.08;
        const Y = v => Y1 - v / ymax * (Y1 - Y0);
        g.push(s('rect', { x: X0 + OS / 5 * bw, y: Y0, width: dur * 10 / 5 * bw, height: Y1 - Y0, fill: 'var(--warn)', opacity: 0.16 }));
        const ticks = 4; for (let i = 0; i <= ticks; i++) { const v = ymax / ticks * i; g.push(s('line', { x1: X0, x2: X1, y1: Y(v), y2: Y(v), stroke: 'var(--border)', 'stroke-width': 1 })); g.push(s('text', { x: X0 - 6, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, Math.round(v))); }
        for (let sec = 0; sec <= 60; sec += 10) g.push(s('text', { x: X0 + sec * 10 / 5 * bw, y: Y1 + 16, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, sec + 's'));
        g.push(s('text', { x: 8, y: 14, 'font-size': 10, fill: 'var(--muted)' }, 'req/s'));
        const shown = Math.min(nB, Math.floor(revealed / 5));
        R.load.slice(0, shown).forEach((l, i) => {
          const x = X0 + i * bw + 0.5, hn = l[0] / ymax * (Y1 - Y0), hr = l[1] / ymax * (Y1 - Y0);
          if (hn > 0) g.push(s('rect', { x, y: Y1 - hn, width: bw - 1, height: hn, fill: 'var(--accent)' }));
          if (hr > 0) g.push(s('rect', { x, y: Y1 - hn - hr, width: bw - 1, height: hr, fill: 'var(--bad)' }));
        });
        g.push(s('line', { x1: X0, x2: X1, y1: Y(capRps), y2: Y(capRps), stroke: 'var(--good)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
        g.push(s('text', { x: X1, y: Y(capRps) - 5, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--good)' }, 'capacity ' + capRps + ' rps'));
        g.push(s('text', { x: X0 + OS / 5 * bw + 4, y: Y0 + 12, 'font-size': 11, fill: 'var(--warn)' }, 'outage ' + dur + 's'));
        view.replaceChildren(...g);
        desc.textContent = STR.find(x => x[0] === strat)[2] + (budget ? ' Retry budget ON: retries are capped, so some requests are abandoned instead of amplified.' : '');
        const rows = STR.map(([k, name], i) => {
          const r = results[k], over = r.peak / capRps;
          const tr = h('tr', { class: 'rb-row' + (k === strat ? ' rb-sel' : ''), tabindex: 0, role: 'button', 'aria-label': 'Show ' + name }, h('td', {}, name),
            h('td', { class: over > 2 ? 'rb-bad' : over > 1.1 ? 'rb-warn' : 'rb-good' }, Math.round(r.peak) + ' rps (' + over.toFixed(1) + 'x)'),
            h('td', {}, r.attempts),
            h('td', { class: r.succ < 0.9 ? 'rb-bad' : 'rb-good' }, Math.round(r.succ * 100) + '%'),
            h('td', { class: r.over > 3 ? 'rb-bad' : r.over > 0 ? 'rb-warn' : 'rb-good' }, r.over.toFixed(1) + ' s'),
            h('td', {}, r.rec == null ? (k === 'none' ? 'n/a' : '> ' + ((T - r.oE) / 10).toFixed(0) + ' s') : r.rec.toFixed(1) + ' s'),
            h('td', {}, spark(r, k === strat)));
          const pick = () => { strat = k; sel.querySelector('select').value = k; render(); };
          tr.addEventListener('click', pick); tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
          return tr;
        });
        tbl.replaceChildren(h('thead', {}, h('tr', {}, ['Strategy', 'Peak load', 'Total attempts', 'Requests served', 'Overloaded after outage', 'Retry backlog gone', 'Load shape'].map(t => h('th', {}, t)))), h('tbody', {}, rows));
      }
      function recompute() { compute(); revealed = T; render(); }
      const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } revealed += dt * 0.06; if (revealed >= T) { revealed = T; lp.stop(); } render(); });
      recompute();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
