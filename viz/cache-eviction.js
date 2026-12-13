/* Cache eviction policies side by side. */
SDH.registerViz('cache-eviction', {
  title: 'Cache eviction policies side by side',
  description: 'One access stream drives LRU, LFU, FIFO, Random and 2Q caches of the same size. Change the pattern or capacity and watch hit ratios diverge.',
  learn: [
    'Pick "Hot set + scan": a one-time scan flushes LRU and FIFO (scan pollution) while LFU and 2Q keep the hot keys. That is why Redis offers LFU and why databases use scan-resistant buffer pools.',
    'Pick "Shifting hot set": LFU clings to yesterday\'s hot keys (high counts) and misses the new ones. Pure LFU needs aging/decay.',
    'Pick "Loop": with capacity just below the loop length, LRU, FIFO and pure LFU score 0% (every key is evicted just before reuse) while Random does better. Raise capacity past the loop and everything snaps to ~100%.',
    'There is no best policy, only a best policy for an access pattern. Turn on TTL to see expiry cause misses even for perfectly cached keys.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('cev-css')) document.head.appendChild(h('style', { id: 'cev-css' }, `
.cev .cev-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.cev svg text{fill:var(--text);font-size:11px}.cev svg text.m{fill:var(--muted)}
.cev .wrap{overflow-x:auto}.cev .wrap svg{min-width:600px}
.cev .cev-cur{font:13px var(--mono);margin:6px 0;color:var(--text);min-height:1.4em}`));
    el.classList.add('cev');
    const PATS = [['zipf', 'Zipf (popular keys)'], ['scan', 'Hot set + one-time scan'], ['shift', 'Shifting hot set'], ['loop', 'Loop over 12 keys'], ['uniform', 'Uniform random (40 keys)']];
    let seed = 5, rnd, cap = 8, pat = 'scan', ttlOn = false, ttl = 40, speed = 8, running = false, acc = 0;
    let stream, pols, hist, cur;
    // ---- policies ----
    function LRU(c) { const a = []; return { name: 'LRU', a, has: k => a.includes(k), hit(k) { a.splice(a.indexOf(k), 1); a.push(k); }, add(k) { let ev = null; if (a.length >= c) ev = a.shift(); a.push(k); return ev; }, del(k) { const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); }, list: () => a }; }
    function FIFO(c) { const a = []; return { name: 'FIFO', a, has: k => a.includes(k), hit() { }, add(k) { let ev = null; if (a.length >= c) ev = a.shift(); a.push(k); return ev; }, del(k) { const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); }, list: () => a }; }
    function LFU(c) { const a = []; let t = 0; return { name: 'LFU', a, has: k => a.some(e => e.k === k), hit(k) { const e = a.find(e => e.k === k); e.f++; e.t = ++t; }, add(k) { let ev = null; if (a.length >= c) { let bi = 0; a.forEach((e, i) => { if (e.f < a[bi].f || (e.f === a[bi].f && e.t < a[bi].t)) bi = i; }); ev = a.splice(bi, 1)[0].k; } a.push({ k, f: 1, t: ++t }); return ev; }, del(k) { const i = a.findIndex(e => e.k === k); if (i >= 0) a.splice(i, 1); }, list: () => a.map(e => e.k), badge: k => 'f=' + a.find(e => e.k === k).f }; }
    function RND(c, r) { const a = []; return { name: 'Random', a, has: k => a.includes(k), hit() { }, add(k) { let ev = null; if (a.length >= c) ev = a.splice(Math.floor(r() * a.length), 1)[0]; a.push(k); return ev; }, del(k) { const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); }, list: () => a }; }
    function Q2(c) { const c1 = Math.max(1, Math.round(c * .25)), cm = Math.max(1, c - c1), a1 = [], am = [], gh = [];
      return { name: '2Q', has: k => a1.includes(k) || am.includes(k), hit(k) { const i = am.indexOf(k); if (i >= 0) { am.splice(i, 1); am.push(k); } },
        add(k) { let ev = null; const g = gh.indexOf(k); if (g >= 0) { gh.splice(g, 1); if (am.length >= cm) ev = am.shift(); am.push(k); } else { if (a1.length >= c1) { ev = a1.shift(); gh.push(ev); if (gh.length > Math.max(2, c >> 1)) gh.shift(); } a1.push(k); } return ev; },
        del(k) { for (const L of [a1, am]) { const i = L.indexOf(k); if (i >= 0) L.splice(i, 1); } }, list: () => am.concat(a1), badge: k => am.includes(k) ? 'hot' : 'new' }; }
    const MK = [c => LRU(c), c => LFU(c), c => FIFO(c), (c, r) => RND(c, r), c => Q2(c)];
    // ---- stream ----
    let zcdf, scanCtr, hotRnd;
    function gen(i) {
      switch (pat) {
        case 'zipf': { const u = rnd(); return 1 + zcdf.findIndex(x => u <= x); }
        case 'scan': { const ph = i % 42; if (ph < 30) return 1 + Math.floor(rnd() * 5); return 1000 + (scanCtr++); }
        case 'shift': { const base = Math.floor(i / 150) * 100; return rnd() < .85 ? base + 1 + Math.floor(rnd() * 6) : base + 20 + Math.floor(rnd() * 30); }
        case 'loop': return 1 + (i % 12);
        default: return 1 + Math.floor(rnd() * 40);
      }
    }
    function init() {
      rnd = kit.rng(seed); scanCtr = 0; stream = [];
      const w = []; let sum = 0; for (let k = 1; k <= 100; k++) { sum += 1 / k; w.push(sum); } zcdf = w.map(x => x / sum);
      rebuild(true);
    }
    function rebuild(fresh) {
      pols = MK.map((m, i) => ({ p: m(cap, kit.rng(seed + i)), born: {}, hits: 0, n: 0, win: [], last: null, curve: [] }));
      const old = stream.slice(); if (fresh) stream = [];
      for (const k of old) feed(k, false);
      if (fresh) { for (let i = 0; i < 1; i++) advance(); }
      draw();
    }
    function feed(k, record) {
      const t = (record === false ? pols[0].n : pols[0].n);
      pols.forEach(P => {
        const p = P.p; const now = P.n;
        if (ttlOn && p.has(k) && now - P.born[k] >= ttl) { p.del(k); }
        let hit = p.has(k), ev = null;
        if (hit) p.hit(k); else { ev = p.add(k); P.born[k] = now; }
        P.n++; if (hit) P.hits++; P.win.push(hit ? 1 : 0); if (P.win.length > 50) P.win.shift();
        P.last = { k, hit, ev };
        P.curve.push(P.win.reduce((a, b) => a + b, 0) / P.win.length);
      });
      cur = k;
    }
    function advance() { const i = stream.length; const k = gen(i); stream.push(k); feed(k); }
    const W = 720, RH = 44, X0 = 150, CH = 170, H = 44 + MK.length * RH + 30 + CH + 24;
    const svg = kit.svg(W, H, { 'aria-label': 'Cache contents per policy and rolling hit ratio chart' });
    const dyn = s('g'); svg.append(dyn);
    const COL = ['var(--accent)', 'var(--accent-2)', 'var(--good)', 'var(--warn)', 'var(--bad)'];
    function cls(k) { return k >= 1000 ? 'scan' : (pat === 'shift' ? (k % 100 <= 6 ? 'hot' : 'cold') : (pat === 'scan' ? 'hot' : 'x')); }
    function draw() {
      dyn.textContent = '';
      const cw = Math.min(40, Math.floor((W - X0 - 10) / cap) - 3);
      pols.forEach((P, i) => {
        const y = 40 + i * RH, pr = P.n ? Math.round(100 * P.hits / P.n) : 0;
        dyn.append(s('rect', { x: 2, y, width: W - 4, height: RH - 5, rx: 8, fill: 'var(--node-fill)', stroke: 'var(--border)' }),
          s('rect', { x: 2, y: y + 6, width: 4, height: RH - 17, fill: COL[i] }),
          s('text', { x: 14, y: y + 17, style: 'font-weight:700' }, P.p.name), s('text', { x: 14, y: y + 31, class: 'm' }, P.n ? 'hit ratio ' + pr + '%  ' + (P.last.hit ? 'HIT' : 'MISS') : '-'));
        const L = P.p.list();
        for (let j = 0; j < cap; j++) {
          const k = L[j], x = X0 + j * (cw + 3);
          const isLast = k != null && P.last && P.last.k === k;
          const c = k == null ? 'none' : cls(k) === 'scan' ? 'var(--warn)' : cls(k) === 'cold' ? 'var(--muted)' : 'var(--accent)';
          dyn.append(s('rect', { x, y: y + 5, width: cw, height: RH - 15, rx: 4, fill: k == null ? 'var(--surface-2)' : 'var(--surface)', stroke: isLast ? (P.last.hit ? 'var(--good)' : 'var(--bad)') : (k == null ? 'var(--border)' : c), 'stroke-width': isLast ? 2.5 : 1.2 }));
          if (k != null) dyn.append(s('text', { x: x + cw / 2, y: y + 19, 'text-anchor': 'middle', style: 'font-weight:600;font-size:' + (cw < 26 ? 9 : 11) + 'px' }, k), P.p.badge && cw >= 26 ? s('text', { x: x + cw / 2, y: y + 30, 'text-anchor': 'middle', class: 'm', style: 'font-size:8px' }, P.p.badge(k)) : null);
        }
      });
      const cy = 40 + MK.length * RH + 14;
      dyn.append(s('text', { x: 8, y: cy + 8, class: 'm' }, 'rolling hit ratio (last 50 accesses) vs access number'));
      const x0 = 40, x1 = W - 12, y0 = cy + 22, y1 = cy + CH, n = pols[0].n, nmax = Math.max(100, n);
      dyn.append(s('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: 'var(--surface)', stroke: 'var(--border)' }));
      [0, .5, 1].forEach(v => { const yy = y1 - v * (y1 - y0); dyn.append(s('line', { x1: x0, x2: x1, y1: yy, y2: yy, stroke: 'var(--border)', 'stroke-dasharray': '2 4' }), s('text', { x: x0 - 4, y: yy + 3, 'text-anchor': 'end', class: 'm' }, Math.round(v * 100) + '%')); });
      if (pat === 'shift') for (let b = 150; b < nmax; b += 150) { const xx = x0 + b / nmax * (x1 - x0); dyn.append(s('line', { x1: xx, x2: xx, y1: y0, y2: y1, stroke: 'var(--warn)', 'stroke-dasharray': '4 3' }), s('text', { x: xx + 3, y: y0 + 10, class: 'm' }, 'hot set shifts')); }
      pols.forEach((P, i) => {
        if (P.curve.length < 2) return;
        const step = Math.max(1, Math.floor(P.curve.length / 300));
        const pts = P.curve.map((v, j) => [j, v]).filter((_, j) => j % step === 0 || j === P.curve.length - 1).map(([j, v]) => (x0 + (j + 1) / nmax * (x1 - x0)).toFixed(1) + ',' + (y1 - v * (y1 - y0)).toFixed(1));
        dyn.append(s('polyline', { points: pts.join(' '), fill: 'none', stroke: COL[i], 'stroke-width': [5, 4, 3, 2.2, 1.4][i], 'stroke-linejoin': 'round' }));
      });
      pols.forEach((P, i) => { dyn.append(s('rect', { x: x0 + i * 90, y: y1 + 8, width: 10, height: 10, fill: COL[i], rx: 2 }), s('text', { x: x0 + i * 90 + 14, y: y1 + 17 }, P.p.name)); });
      const c = cur;
      dyn.append(s('text', { x: 8, y: 22, style: 'font-weight:600;font-size:12px' }, 'Access #' + n + ': key ' + (c == null ? '-' : c) + (c != null && c >= 1000 ? ' (scan key, never reused)' : '') + '   border: green = hit, red = miss/insert'));
    }
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; const per = 1000 / speed; let k = 0; while (acc >= per && k++ < 20) { acc -= per; advance(); } draw(); });
    const play = kit.button('Play', () => { running = !running; play.textContent = running ? 'Pause' : 'Play'; running ? lp.start() : lp.stop(); });
    const stepN = n => () => { for (let i = 0; i < n; i++) advance(); draw(); };
    const ttlSl = kit.slider('TTL (accesses)', { min: 5, max: 200, value: ttl, onInput: v => { ttl = v; } });
    el.append(h('p', { class: 'cev-ins' }, 'Choose "Hot set + one-time scan" and press Step 80 a few times: watch LRU/FIFO lose their hot keys while LFU and 2Q keep them.'),
      kit.panel(kit.select('Access pattern', PATS, v => { pat = v; init(); advance(); draw(); }, pat),
        kit.slider('Capacity', { min: 2, max: 16, value: cap, onInput: v => { cap = v; rebuild(false); } }),
        kit.slider('Speed (acc/s)', { min: 1, max: 30, value: speed, onInput: v => { speed = v; } }),
        kit.toggle('TTL expiry', v => { ttlOn = v; rebuild(false); }, false), ttlSl),
      kit.panel(play, kit.button('Step 1', stepN(1)), kit.button('Step 10', stepN(10)), kit.button('Step 80', stepN(80), { kind: 'primary' }), kit.button('Reset', () => { seed = 5; init(); advance(); draw(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); init(); advance(); draw(); })),
      h('div', { class: 'wrap' }, svg));
    init(); for (let i = 0; i < 100; i++) advance(); draw();
    if (!kit.prefersReducedMotion()) { running = true; play.textContent = 'Pause'; lp.start(); } else el.append(h('p', { class: 'sdh-note' }, 'Reduced motion is on: use the Step buttons.'));
  }
});
