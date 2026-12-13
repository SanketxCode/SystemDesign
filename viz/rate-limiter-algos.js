/* Rate limiter algorithms side by side. */
SDH.registerViz('rate-limiter-algos', {
  title: 'Rate limiter algorithms side by side',
  description: 'The same request stream hits five limiters. Burst it, attack the window boundary, change the limit, and compare accepted vs rejected traffic and memory cost.',
  learn: [
    'Fixed window resets its counter at the boundary, so an attacker can send a full quota just before and just after it and get nearly 2x the limit through in one second (watch the "peak in any 1 s" stat turn red).',
    'Sliding window log is exact but stores a timestamp per request (memory grows with the limit); sliding window counter approximates it with two counters.',
    'Token bucket allows a burst up to the bucket size then settles to the refill rate; leaky bucket smooths output to a constant rate and drops overflow.',
    'Token and leaky buckets can pass bucket size + refill in one second by design (a controlled burst); only the fixed window flaw is accidental. Memory and precision are the trade: 1 counter (fixed) vs 2 numbers (token bucket) vs N timestamps (log).'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('rla-css')) document.head.appendChild(h('style', { id: 'rla-css' }, `
.rla .rla-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.rla svg text{fill:var(--text);font-size:11px}.rla svg text.m{fill:var(--muted)}
.rla .wrap{overflow-x:auto}.rla .wrap svg{min-width:600px}
.rla .rla-note{font-size:13px;color:var(--muted);margin:6px 0}
.rla .rla-leg{display:flex;gap:14px;font-size:12px;color:var(--muted);margin:4px 0;flex-wrap:wrap}
.rla .rla-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}`));
    el.classList.add('rla');
    let seed = 11, rnd, now, limit = 5, bucket = 5, rate = 4, speed = 1, running = false, pending, acc = 0;
    const SPAN = 10000, STEP = 50, WIN = 1000;
    const mk = {
      token: { name: 'Token bucket', mem: () => '2 numbers (16 B)', make() { let tk = bucket, last = 0; return { allow(t) { tk = Math.min(bucket, tk + (t - last) * limit / WIN); last = t; if (tk >= 1) { tk--; return true; } return false; }, gauge: t => 'tokens ' + Math.min(bucket, tk + (t - last) * limit / WIN).toFixed(1) + '/' + bucket }; } },
      leaky: { name: 'Leaky bucket', mem: () => 'queue len + ts (16 B)', make() { let lv = 0, last = 0; return { allow(t) { lv = Math.max(0, lv - (t - last) * limit / WIN); last = t; if (lv + 1 <= bucket) { lv++; return true; } return false; }, gauge: t => 'queue ' + Math.max(0, lv - (t - last) * limit / WIN).toFixed(1) + '/' + bucket }; } },
      fixed: { name: 'Fixed window', mem: () => '1 counter (8 B)', make() { let w = -1, c = 0; return { allow(t) { const k = Math.floor(t / WIN); if (k !== w) { w = k; c = 0; } if (c < limit) { c++; return true; } return false; }, gauge: t => 'count ' + (Math.floor(t / WIN) === w ? c : 0) + '/' + limit }; } },
      log: { name: 'Sliding window log', mem: null, make() { const L = []; return { allow(t) { while (L.length && L[0] <= t - WIN) L.shift(); if (L.length < limit) { L.push(t); return true; } return false; }, gauge: t => 'log ' + L.filter(x => x > t - WIN).length + '/' + limit, size: () => L.length }; } },
      slide: { name: 'Sliding window counter', mem: () => '2 counters (16 B)', make() { let w = -1, cur = 0, prev = 0; const roll = t => { const k = Math.floor(t / WIN); if (k !== w) { prev = (k === w + 1) ? cur : 0; cur = 0; w = k; } }; const est = t => prev * (1 - (t % WIN) / WIN) + cur; return { allow(t) { roll(t); if (est(t) + 1 <= limit) { cur++; return true; } return false; }, gauge: t => { roll(t); return 'estimate ' + est(t).toFixed(1) + '/' + limit; } }; } }
    };
    const keys = Object.keys(mk);
    let lims, ev, inc;
    function reset() { rnd = kit.rng(seed); now = 0; pending = []; lims = {}; ev = {}; inc = []; keys.forEach(k => { lims[k] = mk[k].make(); ev[k] = []; }); for (let i = 0; i < 80; i++) tick(); draw(); }
    function rebuild() { // limit/bucket changed: restart limiter state but keep history
      keys.forEach(k => { lims[k] = mk[k].make(); });
    }
    const poisson = L => { const e = Math.exp(-L); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > e); return k - 1; };
    function tick() {
      now += STEP;
      const n = poisson(rate * STEP / 1000); for (let i = 0; i < n; i++) pending.push(now - rnd() * STEP);
      pending.sort((a, b) => a - b);
      while (pending.length && pending[0] <= now) { const t = pending.shift(); inc.push(t); keys.forEach(k => ev[k].push({ t, ok: lims[k].allow(t) })); }
      const cut = now - 30000; if (inc.length && inc[0] < cut) { inc = inc.filter(x => x >= cut); keys.forEach(k => { ev[k] = ev[k].filter(e => e.t >= cut); }); }
    }
    function burst(n, spread, at) { const t0 = at == null ? now + 20 : at; for (let i = 0; i < n; i++) pending.push(t0 + (i / n) * spread); }
    function attack() { const b = (Math.floor(now / WIN) + 1) * WIN + (now % WIN > 700 ? WIN : 0); burst(limit, 300, b - 320); burst(limit, 300, b + 20); }
    function peak(k) { const a = ev[k].filter(e => e.ok && e.t > now - 20000).map(e => e.t); let best = 0, j = 0; for (let i = 0; i < a.length; i++) { while (a[i] - a[j] >= WIN) j++; best = Math.max(best, i - j + 1); } return best; }
    const W = 720, RH = 66, X0 = 150, X1 = 700, H = 60 + keys.length * RH;
    const svg = kit.svg(W, H, { 'aria-label': 'Timeline of allowed and rejected requests for each limiter' });
    const dyn = s('g'); svg.append(dyn);
    const xOf = t => X0 + (t - (now - SPAN)) / SPAN * (X1 - X0);
    function draw() {
      dyn.textContent = '';
      dyn.append(s('text', { x: 8, y: 16, class: 'm' }, 'limiter'), s('text', { x: X0, y: 16, class: 'm' }, 'last 10 s  (tall green = allowed, short red = rejected, dashed = 1 s window edges)'));
      // incoming row
      dyn.append(s('text', { x: 8, y: 40, style: 'font-weight:600' }, 'Incoming'));
      inc.filter(t => t > now - SPAN).forEach(t => dyn.append(s('rect', { x: xOf(t) - 1, y: 28, width: 2, height: 16, fill: 'var(--muted)' })));
      keys.forEach((k, i) => {
        const y = 56 + i * RH, m = mk[k], pk = peak(k), lm = lims[k];
        dyn.append(s('rect', { x: 2, y, width: W - 4, height: RH - 6, rx: 8, fill: 'var(--node-fill)', stroke: pk > limit ? 'var(--bad)' : 'var(--border)' }));
        dyn.append(s('text', { x: 10, y: y + 16, style: 'font-weight:600' }, m.name));
        const mem = k === 'log' ? (lm.size() * 8) + ' B (' + lm.size() + ' timestamps)' : m.mem();
        dyn.append(s('text', { x: 10, y: y + 30, class: 'm' }, mem), s('text', { x: 10, y: y + 43, class: 'm' }, lm.gauge(now)));
        for (let b = Math.ceil((now - SPAN) / WIN); b * WIN <= now; b++) dyn.append(s('line', { x1: xOf(b * WIN), x2: xOf(b * WIN), y1: y + 3, y2: y + RH - 9, stroke: 'var(--border)', 'stroke-dasharray': '3 3' }));
        ev[k].filter(e => e.t > now - SPAN).forEach(e => dyn.append(e.ok ? s('rect', { x: xOf(e.t) - 1.5, y: y + 8, width: 3, height: 34, fill: 'var(--good)' }) : s('rect', { x: xOf(e.t) - 1.5, y: y + 28, width: 3, height: 14, fill: 'var(--bad)' })));
        dyn.append(s('text', { x: 10, y: y + 57, style: 'font-weight:600;fill:' + (pk > limit ? 'var(--bad)' : 'var(--good)') }, 'peak in 1 s: ' + pk + ' (limit ' + limit + ')'));
      });
      tot.textContent = keys.map(k => mk[k].name + ': ' + ev[k].filter(e => e.ok).length + ' ok / ' + ev[k].filter(e => !e.ok).length + ' rejected').join('   |   ');
    }
    const tot = h('div', { class: 'rla-note', style: { fontFamily: 'var(--mono)', fontSize: '11px' } });
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt * speed; while (acc >= STEP) { acc -= STEP; tick(); } draw(); });
    const play = kit.button('Pause', () => { running = !running; play.textContent = running ? 'Pause' : 'Play'; running ? lp.start() : lp.stop(); });
    const sl = (l, o) => kit.slider(l, o);
    el.append(
      h('p', { class: 'rla-ins' }, 'Press "Boundary attack" and compare rows: fixed window lets about 2x the limit through; sliding windows and buckets do not. Click Burst for a sudden spike.'),
      kit.panel(sl('Limit (req/s)', { min: 2, max: 12, value: limit, onInput: v => { limit = v; if (bucket < 1) bucket = v; rebuild(); } }),
        sl('Bucket size', { min: 1, max: 20, value: bucket, onInput: v => { bucket = v; rebuild(); } }),
        sl('Traffic (req/s)', { min: 0, max: 20, value: rate, onInput: v => { rate = v; } }),
        sl('Speed', { min: 0.25, max: 3, step: 0.25, value: speed, fmt: v => v + 'x', onInput: v => { speed = v; } })),
      kit.panel(play, kit.button('Step 250 ms', () => { for (let i = 0; i < 5; i++) tick(); draw(); }), kit.button('Step 1 s', () => { for (let i = 0; i < 20; i++) tick(); draw(); }),
        kit.button('Burst x20', () => { burst(20, 150); if (!running) { for (let i = 0; i < 4; i++) tick(); draw(); } }, { kind: 'primary' }),
        kit.button('Boundary attack', () => { attack(); if (!running) { for (let i = 0; i < 16; i++) tick(); draw(); } }, { kind: 'danger' }),
        kit.button('Reset', () => { seed = 11; reset(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); })),
      h('div', { class: 'rla-leg' }, h('span', {}, h('i', { style: { background: 'var(--good)' } }), 'allowed'), h('span', {}, h('i', { style: { background: 'var(--bad)' } }), 'rejected'), h('span', {}, h('i', { style: { background: 'var(--muted)' } }), 'incoming')),
      h('div',{class:'wrap'},svg), tot);
    reset();
    if (!kit.prefersReducedMotion()) { running = true; lp.start(); } else { play.textContent = 'Play'; el.append(h('p', { class: 'sdh-note' }, 'Reduced motion is on: use the Step buttons to advance time.')); }
    if (!running) play.textContent = 'Play';
  }
});
