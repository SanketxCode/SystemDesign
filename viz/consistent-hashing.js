/* Consistent hashing simulator: ring, virtual nodes, keys moved vs modulo hashing. */
(function () {
  const NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const NKEYS = 400;

  function mix(x) { x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return x >>> 0; }
  // Pure logic (also exported for tests)
  function buildRing(nodes, vnodes, seed, hash32) {
    const pts = [];
    for (const n of nodes) for (let v = 0; v < vnodes; v++) pts.push({ pos: mix(hash32(n + '#' + v) ^ seed), node: n });
    pts.sort((a, b) => a.pos - b.pos);
    return pts;
  }
  function lookup(ring, pos) {            // first point clockwise at or after pos
    let lo = 0, hi = ring.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ring[m].pos < pos) lo = m + 1; else hi = m; }
    return ring[lo % ring.length].node;
  }
  function stddevPct(loads) {             // coefficient of variation in %
    const n = loads.length; if (!n) return 0;
    const mean = loads.reduce((a, b) => a + b, 0) / n; if (!mean) return 0;
    const v = loads.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n;
    return Math.sqrt(v) / mean * 100;
  }

  SDH.registerViz('consistent-hashing', {
    title: 'Consistent hashing ring',
    description: 'Add and remove nodes, change virtual nodes, and compare how many keys move against plain hash-modulo-N.',
    learn: [
      'Adding a node moves only about 1/N of the keys on the ring, while modulo hashing reshuffles almost everything.',
      'With 1 virtual node per server the ring is lumpy (high load std-dev); raising virtual nodes smooths the load.',
      'A single hot key stays hot on whichever node owns it, so virtual nodes cannot fix a hot key, only replication or key-splitting can.',
    ],
    _test: { buildRing, lookup, stddevPct, mix },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-ch-css')) {
        const st = h('style', { id: 'v-ch-css' }, `
        .v-ch .row{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-start}
        .v-ch .ringbox{flex:1 1 300px;max-width:400px;min-width:260px}
        .v-ch .side{flex:1 1 280px;min-width:260px}
        .v-ch .stats{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
        .v-ch .bars{display:flex;flex-direction:column;gap:4px}
        .v-ch .bar{display:grid;grid-template-columns:22px 1fr 48px;gap:8px;align-items:center;font:12px var(--mono);color:var(--muted)}
        .v-ch .bar i{display:block;height:12px;border-radius:3px;min-width:2px;transition:width .25s}
        .v-ch .track{background:var(--surface-2);border-radius:3px;height:12px}
        .v-ch .cmp{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}
        .v-ch .cmp .sdh-stat{min-width:0}
        .v-ch .good .sdh-stat-v{color:var(--good-t)} .v-ch .badc .sdh-stat-v{color:var(--bad-t)}
        .v-ch h4{margin:8px 0 4px;font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em}`);
        document.head.appendChild(st);
      }
      el.classList.add('v-ch');
      let seed = 7, vnodes = 4, nodes = ['A', 'B', 'C'], hot = false, moved = new Set();
      let keys = [], lastMsg = 'Initial layout: 3 nodes.';
      const initKeys = () => { keys = []; for (let i = 0; i < NKEYS; i++) keys.push({ id: 'k' + i, pos: mix(kit.hash32('key:' + i) ^ seed) }); };
      initKeys();
      let ring = [], own = {}, modOwn = {};
      let movedRing = 0, movedMod = 0;

      const compute = () => {
        ring = buildRing(nodes, vnodes, seed, kit.hash32);
        const o = {}, m = {};
        keys.forEach((k, i) => { o[k.id] = lookup(ring, k.pos); m[k.id] = nodes[k.pos % nodes.length]; });
        return { o, m };
      };
      let cur = compute(); own = cur.o; modOwn = cur.m;

      // ---- controls ----
      const vs = kit.slider('Virtual nodes per server', { min: 1, max: 200, step: 1, value: vnodes, onInput: v => change(() => { vnodes = v; }, 'Virtual nodes set to ' + v + '.') });
      const addBtn = kit.button('Add node', () => {
        if (nodes.length >= 8) return;
        const nm = NAMES.find(n => !nodes.includes(n));
        change(() => { nodes = nodes.concat(nm); }, 'Added node ' + nm + '.');
      }, { kind: 'primary' });
      const rmSel = kit.select('Node', NAMES.map(n => [n, n]), () => { }, 'C');
      const rmBtn = kit.button('Remove node', () => {
        const nm = rmSel.get();
        if (nodes.length <= 2 || !nodes.includes(nm)) { lastMsg = 'Need at least 2 nodes, and the node must exist.'; render(); return; }
        change(() => { nodes = nodes.filter(n => n !== nm); }, 'Removed node ' + nm + '.');
      }, { kind: 'danger' });
      const hotT = kit.toggle('Hot key (key k0 gets 25% of all traffic)', v => { hot = v; render(); }, false);
      const rnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; initKeys(); cur = compute(); own = cur.o; modOwn = cur.m; moved = new Set(); movedRing = movedMod = 0; lastMsg = 'New random hash seed.'; render(); });
      const reset = kit.button('Reset', () => { seed = 7; vnodes = 4; nodes = ['A', 'B', 'C']; hot = false; vs.set(4); initKeys(); cur = compute(); own = cur.o; modOwn = cur.m; moved = new Set(); movedRing = movedMod = 0; lastMsg = 'Reset.'; render(); syncSel(); });
      const hotCb = hotT.querySelector('input');
      const syncSel = () => { hotCb.checked = hot; };

      function change(mutate, msg) {
        const oldO = own, oldM = modOwn;
        mutate();
        cur = compute(); own = cur.o; modOwn = cur.m;
        moved = new Set(); let mr = 0, mm = 0;
        for (const k of keys) { if (oldO[k.id] !== own[k.id]) { moved.add(k.id); mr++; } if (oldM[k.id] !== modOwn[k.id]) mm++; }
        movedRing = mr / NKEYS * 100; movedMod = mm / NKEYS * 100;
        lastMsg = msg;
        render();
      }

      const stMovedRing = kit.stat('Ring: keys moved', '-'), stMovedMod = kit.stat('Modulo: keys moved', '-');
      const stSd = kit.stat('Load std-dev', '-'), stRange = kit.stat('Max / min load', '-');
      const cmp = h('div', { class: 'cmp' }, h('div', { class: 'good' }, stMovedRing), h('div', { class: 'badc' }, stMovedMod));
      const note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const bars = h('div', { class: 'bars' });
      const svg = kit.svg(360, 360, { 'aria-label': 'Consistent hash ring with nodes and keys' });
      const ringGroup = s('g'); const keyGroup = s('g'); const centerTxt = s('g');
      svg.append(ringGroup, keyGroup, centerTxt);

      const C = 180, R = 146, RK = 126;
      const ang = pos => pos / 4294967296 * Math.PI * 2 - Math.PI / 2;
      const pt = (a, r) => [C + r * Math.cos(a), C + r * Math.sin(a)];
      const colorOf = n => kit.palette[NAMES.indexOf(n) % 8];

      function arcPath(a0, a1, r) {
        const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r);
        const large = (a1 - a0) > Math.PI ? 1 : 0;
        return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
      }

      function render() {
        ringGroup.textContent = ''; keyGroup.textContent = ''; centerTxt.textContent = '';
        // owner arcs: arc ending at point i belongs to node of point i
        ringGroup.append(s('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: 'var(--surface-2)', 'stroke-width': 16 }));
        const n = ring.length;
        let segStart = null, segNode = null;
        const segs = [];
        for (let i = 0; i < n; i++) {
          const prev = ring[(i - 1 + n) % n];
          let a0 = ang(prev.pos), a1 = ang(ring[i].pos);
          if (a1 <= a0) a1 += Math.PI * 2;
          if (n === 1) { a0 = ang(0); a1 = a0 + Math.PI * 2 - 0.001; }
          const last = segs[segs.length - 1];
          if (last && last.node === ring[i].node && Math.abs(last.a1 - a0) < 1e-9) last.a1 = a1; else segs.push({ a0, a1, node: ring[i].node });
        }
        for (const sg of segs) {
          const full = sg.a1 - sg.a0 >= Math.PI * 2 - 0.002;
          ringGroup.append(full ? s('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: colorOf(sg.node), 'stroke-width': 14, opacity: .85 })
            : s('path', { d: arcPath(sg.a0, sg.a1, R), fill: 'none', stroke: colorOf(sg.node), 'stroke-width': 14, opacity: .85 }));
        }
        // vnode ticks
        if (n <= 400) for (const p of ring) {
          const a = ang(p.pos), [x0, y0] = pt(a, R - 9), [x1, y1] = pt(a, R + 9);
          ringGroup.append(s('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: 'var(--bg)', 'stroke-width': 1.2 }));
        }
        // keys
        for (const k of keys) {
          const a = ang(k.pos), [x, y] = pt(a, RK), isM = moved.has(k.id), isHot = hot && k.id === 'k0';
          if (isM) keyGroup.append(s('circle', { cx: x, cy: y, r: 5.2, fill: 'none', stroke: 'var(--text)', 'stroke-width': 1.3 }));
          keyGroup.append(s('circle', { cx: x, cy: y, r: isHot ? 6 : 3.2, fill: colorOf(own[k.id]), stroke: isHot ? 'var(--bad)' : 'none', 'stroke-width': 2 }));
        }
        if (hot) { const hk = keys[0], [x, y] = pt(ang(hk.pos), RK - 16); keyGroup.append(s('text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 11, fill: 'var(--bad)', 'font-weight': 700 }, 'hot')); }
        centerTxt.append(
          s('text', { x: C, y: C - 8, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, nodes.length + ' nodes x ' + vnodes + ' vnodes'),
          s('text', { x: C, y: C + 12, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)' }, ring.length + ' points on ring'),
          s('text', { x: C, y: C + 30, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'dot = key, outlined = moved'));

        // loads
        const load = {}; nodes.forEach(nm => load[nm] = 0);
        for (const k of keys) load[own[k.id]] += (hot && k.id === 'k0') ? NKEYS / 3 : 1;   // hot key ~25% of total traffic
        const tot = Object.values(load).reduce((a, b) => a + b, 0), loads = nodes.map(nm => load[nm]), max = Math.max(...loads);
        bars.textContent = '';
        for (const nm of nodes) bars.append(h('div', { class: 'bar' }, h('b', { style: { color: colorOf(nm) } }, nm),
          h('div', { class: 'track' }, h('i', { style: { width: (load[nm] / max * 100) + '%', background: colorOf(nm) } })), (load[nm] / tot * 100).toFixed(1) + '%'));
        const sd = stdDevOf(loads);
        stSd.set(sd.toFixed(1) + '%'); stRange.set(Math.max(...loads) / Math.max(1, Math.min(...loads)) > 99 ? '99x+' : (Math.max(...loads) / Math.max(1, Math.min(...loads))).toFixed(2) + 'x');
        stMovedRing.set(movedRing.toFixed(1) + '%'); stMovedMod.set(movedMod.toFixed(1) + '%');
        const ideal = nodes.length > 1 ? (100 / nodes.length).toFixed(0) : '100';
        note.textContent = lastMsg + ' Ideal share per node: ' + ideal + '%.' + (hot ? ' The hot key makes one node carry about a quarter of traffic regardless of vnodes.' : '');
        rmSel.querySelectorAll('option').forEach(o => { o.disabled = !nodes.includes(o.value); });
        addBtn.disabled = nodes.length >= 8; rmBtn.disabled = nodes.length <= 2;
        const rs = rmSel.querySelector('select'); if (!nodes.includes(rs.value)) rs.value = nodes[nodes.length - 1];
      }
      const stdDevOf = stddevPct;

      el.append(
        h('div', { class: 'sdh-note' }, 'Add or remove a node and watch which keys (outlined dots) change owner; compare with hash % N on the right. Slide virtual nodes to even out the load.'),
        kit.panel(vs, addBtn, rmSel, rmBtn, hotT, rnd, reset),
        h('div', { class: 'row' },
          h('div', { class: 'ringbox' }, svg),
          h('div', { class: 'side' },
            h('h4', {}, 'After the last change'), cmp,
            h('h4', {}, 'Load balance (share of traffic)'),
            h('div', { class: 'stats' }, stSd, stRange),
            bars, note)));
      render();
    },
  });
})();
