/* Geohash grid vs quadtree for proximity search: cells scanned vs points checked, boundary problem. */
(function () {
  function genPoints(n, rand) {
    const pts = [], centers = [[.25, .3], [.7, .25], [.62, .72], [.18, .8]];
    for (let i = 0; i < n; i++) {
      if (rand() < .75) { const c = centers[Math.floor(rand() * centers.length)], a = rand() * 6.283, r = Math.pow(rand(), 1.3) * .14; pts.push([Math.min(.999, Math.max(.001, c[0] + Math.cos(a) * r)), Math.min(.999, Math.max(.001, c[1] + Math.sin(a) * r))]); }
      else pts.push([rand() * .998 + .001, rand() * .998 + .001]);
    }
    return pts;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function gridDims(bits) { return [Math.pow(2, Math.ceil(bits / 2)), Math.pow(2, Math.floor(bits / 2))]; }
  function geoBuild(pts, bits) { const [C, R] = gridDims(bits), map = new Map(); pts.forEach((p, i) => { const k = Math.floor(p[0] * C) + ',' + Math.floor(p[1] * R); if (!map.has(k)) map.set(k, []); map.get(k).push(i); }); return { C, R, map }; }
  // strategy: 'cell' | 'ring' (cell + 8 neighbours) | 'cover' (all cells intersecting circle's bbox)
  function geoSearch(g, pts, q, r, strategy) {
    const cx = Math.floor(q[0] * g.C), cy = Math.floor(q[1] * g.R); let x0 = cx, x1 = cx, y0 = cy, y1 = cy;
    if (strategy === 'ring') { x0--; x1++; y0--; y1++; }
    if (strategy === 'cover') { x0 = Math.floor((q[0] - r) * g.C); x1 = Math.floor((q[0] + r) * g.C); y0 = Math.floor((q[1] - r) * g.R); y1 = Math.floor((q[1] + r) * g.R); }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(g.C - 1, x1); y1 = Math.min(g.R - 1, y1);
    const cells = [], checked = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { cells.push([x, y]); const l = g.map.get(x + ',' + y); if (l) checked.push(...l); }
    const found = checked.filter(i => dist(pts[i], q) <= r);
    return { cells, checked, found };
  }
  function qtBuild(pts, cap) {
    const root = { x: 0, y: 0, w: 1, h: 1, pts: [], kids: null, d: 0 };
    const ins = (n, i) => {
      if (n.kids) return ins(n.kids[(pts[i][0] >= n.x + n.w / 2 ? 1 : 0) + (pts[i][1] >= n.y + n.h / 2 ? 2 : 0)], i);
      n.pts.push(i);
      if (n.pts.length > cap && n.d < 12) {
        const hw = n.w / 2, hh = n.h / 2;
        n.kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => ({ x: n.x + a * hw, y: n.y + b * hh, w: hw, h: hh, pts: [], kids: null, d: n.d + 1 }));
        const old = n.pts; n.pts = []; old.forEach(j => ins(n, j));
      }
    };
    pts.forEach((_, i) => ins(root, i)); return root;
  }
  const hitsCircle = (n, q, r) => { const dx = Math.max(n.x - q[0], 0, q[0] - (n.x + n.w)), dy = Math.max(n.y - q[1], 0, q[1] - (n.y + n.h)); return dx * dx + dy * dy <= r * r; };
  function qtSearch(root, pts, q, r) {
    const leaves = [], checked = []; let visited = 0;
    const go = n => { visited++; if (!hitsCircle(n, q, r)) return; if (n.kids) n.kids.forEach(go); else { leaves.push(n); checked.push(...n.pts); } };
    go(root);
    return { leaves, checked, found: checked.filter(i => dist(pts[i], q) <= r), visited };
  }
  function qtLeaves(n, out) { if (n.kids) n.kids.forEach(k => qtLeaves(k, out)); else out.push(n); return out; }

  SDH.registerViz('geohash-quadtree', {
    title: 'Geohash vs quadtree proximity search',
    description: 'Index the same points with a fixed geohash grid and an adaptive quadtree, click to search nearby, and compare cells scanned against points checked.',
    learn: [
      'Geohash cuts the plane into equal cells; a nearby search checks your cell and its neighbours, but a point just across a cell edge is in a different cell, so you must scan neighbours (the boundary problem).',
      'If the search radius is bigger than a cell, even the 8 neighbours miss results; use a coarser precision or cover every cell touching the circle.',
      'A quadtree subdivides only where points are dense, so it scans few cells in empty areas and stays exact; capacity trades tree depth against points checked per leaf.',
    ],
    _test: { genPoints, geoBuild, geoSearch, qtBuild, qtSearch, qtLeaves, gridDims },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-gq-css')) {
        document.head.appendChild(h('style', { id: 'v-gq-css' }, `
        .v-gq .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
        .v-gq .card{border:1px solid var(--border);border-radius:10px;background:var(--surface-2);padding:8px;min-width:0}
        .v-gq .card h3{margin:0 0 4px;font-size:14px}
        .v-gq svg{touch-action:manipulation;cursor:crosshair;background:var(--surface);border-radius:6px}
        .v-gq svg:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
        .v-gq .kv{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--muted);margin-top:6px} .v-gq .kv b{color:var(--text);font-variant-numeric:tabular-nums}
        .v-gq .kv .bad{color:var(--bad)} .v-gq .kv .good{color:var(--good)}`));
      }
      el.classList.add('v-gq');
      let seed = 21, npts = 200, bits = 8, cap = 4, rad = 0.08, strat = 'ring', q = [0.27, 0.32], pts, geo, qt;
      const build = () => { pts = genPoints(npts, kit.rng(seed)); geo = geoBuild(pts, bits); qt = qtBuild(pts, cap); };
      const sBits = kit.slider('Geohash precision (bits)', { min: 2, max: 14, value: bits, fmt: v => { const [c, r] = gridDims(v); return v + ' (' + c + 'x' + r + ')'; }, onInput: v => { bits = v; geo = geoBuild(pts, bits); render(); } });
      const sCap = kit.slider('Quadtree capacity', { min: 1, max: 16, value: cap, onInput: v => { cap = v; qt = qtBuild(pts, cap); render(); } });
      const sRad = kit.slider('Search radius', { min: 0.02, max: 0.3, step: 0.01, value: rad, fmt: v => v.toFixed(2), onInput: v => { rad = v; render(); } });
      const sN = kit.slider('Points', { min: 50, max: 500, step: 10, value: npts, onInput: v => { npts = v; build(); render(); } });
      const stratS = kit.select('Geohash search', [['cell', 'Only my cell'], ['ring', 'My cell + 8 neighbours'], ['cover', 'All cells touching the circle']], v => { strat = v; render(); }, 'ring');
      const bRnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; build(); render(); });
      const bReset = kit.button('Reset', () => { seed = 21; npts = 200; bits = 8; cap = 4; rad = .08; strat = 'ring'; q = [.27, .32]; sN.set(200); sBits.set(8); sCap.set(4); sRad.set(.08); stratS.querySelector('select').value = 'ring'; build(); render(); });
      const svgG = kit.svg(400, 400, { role: 'application', tabindex: 0, 'aria-label': 'Geohash grid. Click or use arrow keys to move the search point.' });
      const svgQ = kit.svg(400, 400, { role: 'application', tabindex: 0, 'aria-label': 'Quadtree. Click or use arrow keys to move the search point.' });
      const kvG = h('div', { class: 'kv' }), kvQ = h('div', { class: 'kv' }), note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const S = 400, X = v => v * S;
      const setQ = (e, svg) => { const r = svg.getBoundingClientRect(); q = [Math.min(.999, Math.max(.001, (e.clientX - r.left) / r.width)), Math.min(.999, Math.max(.001, (e.clientY - r.top) / r.height))]; render(); };
      const keyQ = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); q = [Math.min(.999, Math.max(.001, q[0] + d[0] * .01)), Math.min(.999, Math.max(.001, q[1] + d[1] * .01))]; render(); } };
      [svgG, svgQ].forEach(v => { v.addEventListener('click', e => setQ(e, v)); v.addEventListener('keydown', keyQ); });
      const kv = (a, b, c) => h('span', {}, a + ': ', h('b', { class: c || '' }, b));

      function drawPts(svg, checked, found, truth, missed) {
        const ck = new Set(checked), fd = new Set(found), ms = new Set(missed);
        pts.forEach((p, i) => {
          const hit = fd.has(i), c = ck.has(i);
          svg.append(s('circle', { cx: X(p[0]), cy: X(p[1]), r: ms.has(i) ? 4.5 : hit ? 3.8 : 2.4, fill: hit ? 'var(--good)' : ms.has(i) ? 'var(--bad)' : c ? 'var(--warn)' : 'var(--muted)', stroke: ms.has(i) ? 'var(--bad)' : 'none', 'stroke-width': 1.5, opacity: hit || c || ms.has(i) ? 1 : .7 }));
        });
        svg.append(s('circle', { cx: X(q[0]), cy: X(q[1]), r: rad * S, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.8, 'stroke-dasharray': '5 4' }), s('circle', { cx: X(q[0]), cy: X(q[1]), r: 4, fill: 'var(--accent)' }));
      }
      function render() {
        const truth = pts.map((p, i) => dist(p, q) <= rad ? i : -1).filter(i => i >= 0);
        // geohash
        svgG.textContent = '';
        const g = geoSearch(geo, pts, q, rad, strat), cw = S / geo.C, ch = S / geo.R;
        for (const [x, y] of g.cells) svgG.append(s('rect', { x: x * cw, y: y * ch, width: cw, height: ch, fill: 'var(--warn)', opacity: .18 }));
        const cx = Math.floor(q[0] * geo.C), cy = Math.floor(q[1] * geo.R);
        for (let i = 0; i <= geo.C; i++) svgG.append(s('line', { x1: i * cw, y1: 0, x2: i * cw, y2: S, stroke: 'var(--border)', 'stroke-width': .8 }));
        for (let j = 0; j <= geo.R; j++) svgG.append(s('line', { x1: 0, y1: j * ch, x2: S, y2: j * ch, stroke: 'var(--border)', 'stroke-width': .8 }));
        svgG.append(s('rect', { x: cx * cw, y: cy * ch, width: cw, height: ch, fill: 'none', stroke: 'var(--warn)', 'stroke-width': 2 }));
        const missed = truth.filter(i => !g.found.includes(i));
        drawPts(svgG, g.checked, g.found, truth, missed);
        kvG.textContent = ''; kvG.append(kv('cells scanned', g.cells.length), kv('points checked', g.checked.length), kv('found', g.found.length, 'good'), kv('MISSED', missed.length, missed.length ? 'bad' : 'good'), kv('vs brute force', pts.length));
        // quadtree
        svgQ.textContent = '';
        const leaves = qtLeaves(qt, []), res = qtSearch(qt, pts, q, rad);
        for (const lf of res.leaves) svgQ.append(s('rect', { x: X(lf.x), y: X(lf.y), width: X(lf.w), height: X(lf.h), fill: 'var(--warn)', opacity: .18 }));
        for (const lf of leaves) svgQ.append(s('rect', { x: X(lf.x), y: X(lf.y), width: X(lf.w), height: X(lf.h), fill: 'none', stroke: 'var(--border)', 'stroke-width': .8 }));
        const qMissed = truth.filter(i => !res.found.includes(i));
        drawPts(svgQ, res.checked, res.found, truth, qMissed);
        kvQ.textContent = ''; kvQ.append(kv('leaf cells scanned', res.leaves.length), kv('nodes visited', res.visited), kv('points checked', res.checked.length), kv('found', res.found.length, 'good'), kv('MISSED', qMissed.length, qMissed.length ? 'bad' : 'good'), kv('leaves total', leaves.length));
        const cellSize = 1 / Math.max(geo.C, geo.R);
        note.textContent = missed.length ? `Geohash missed ${missed.length} nearby point(s): ${strat === 'cell' ? 'they sit in neighbouring cells' : 'the radius (' + rad.toFixed(2) + ') is larger than a cell (' + cellSize.toFixed(3) + '), so even the 8 neighbours cannot cover the circle'}. Red dots are the misses.` : `Both indexes found all ${truth.length} point(s) within radius; brute force would have checked all ${pts.length}.`;
      }
      build();
      el.append(h('div', { class: 'sdh-note' }, 'Click either map (or focus it and use arrow keys) to place the search point. Try "Only my cell" near a cell edge, then enlarge the radius.'),
        kit.panel(sBits, sCap, sRad, sN), kit.panel(stratS, bRnd, bReset),
        h('div', { class: 'two' }, h('div', { class: 'card' }, h('h3', {}, 'Geohash grid (fixed cells)'), svgG, kvG), h('div', { class: 'card' }, h('h3', {}, 'Quadtree (adaptive cells)'), svgQ, kvQ)), note);
      render();
    },
  });
})();
