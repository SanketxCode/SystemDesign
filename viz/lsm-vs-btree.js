/* LSM-tree vs B-tree under the same workload: write amplification, read amplification, space, random IO. */
(function () {
  const LEAF = 8, FANOUT = 8, MEMCAP = 16, L0MAX = 4, CAPS = [64, 256, 1024], KEYSPACE = 400, FP = 0.01;

  function merge(a, b) { const out = []; let i = 0, j = 0; while (i < a.length || j < b.length) { const x = i < a.length ? a[i] : Infinity, y = j < b.length ? b[j] : Infinity; if (x === y) { out.push(x); i++; j++; } else if (x < y) { out.push(x); i++; } else { out.push(y); j++; } } return out; }
  function mergeMany(arrs) { return arrs.reduce((acc, a) => merge(acc, a), []); }

  function makeBTree() {
    const t = { leaves: [[]], userWrites: 0, pagesWritten: 0, randWriteIO: 0, seqWrites: 0, splits: 0, hitIO: 0, gets: 0, lastSplit: -1 };
    t.depth = () => t.leaves.length <= 1 ? 1 : 1 + Math.ceil(Math.log(t.leaves.length) / Math.log(FANOUT));
    t.find = k => { let lo = 0, hi = t.leaves.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t.leaves[m].length && t.leaves[m][0] <= k) lo = m; else hi = m - 1; } return lo; };
    t.put = k => {
      t.userWrites++; t.seqWrites += 1;                 // WAL append (sequential)
      const i = t.find(k), leaf = t.leaves[i]; t.randWriteIO += 2;   // read leaf page + write leaf page (random)
      t.pagesWritten += 1; t.lastSplit = -1;
      const p = leaf.indexOf(k); if (p >= 0) return;
      let lo = 0; while (lo < leaf.length && leaf[lo] < k) lo++; leaf.splice(lo, 0, k);
      if (leaf.length > LEAF) {
        const mid = leaf.length >> 1, right = leaf.splice(mid); t.leaves.splice(i + 1, 0, right);
        t.splits++; t.pagesWritten += 2; t.randWriteIO += 2; t.lastSplit = i;      // new page + parent update
      }
    };
    t.get = k => { if (t.leaves[t.find(k)].includes(k)) { t.gets++; t.hitIO += 1; } };   // internal pages assumed cached: 1 leaf IO
    t.entries = () => t.leaves.reduce((a, l) => a + l.length, 0);
    t.writeAmp = () => t.userWrites ? (t.pagesWritten * LEAF + t.userWrites) / t.userWrites : 0;   // pages rewritten whole + WAL
    t.readAmp = () => t.gets ? t.hitIO / t.gets : 0;
    t.spaceAmp = () => t.entries() ? t.leaves.length * LEAF / t.entries() : 1;
    return t;
  }

  function makeLSM(bloom, rand) {
    const l = { mem: [], l0: [], levels: [[], [], []], userWrites: 0, bytes: 0, flushes: 0, compactions: 0, readIO: 0, gets: 0, hitIO: 0, skips: 0, fps: 0, bloom, rand, event: '', lastCompact: -1 };
    l.put = k => {
      l.userWrites++; l.bytes += 1;                       // WAL
      if (!l.mem.includes(k)) { l.mem.push(k); l.mem.sort((a, b) => a - b); }
      if (l.mem.length >= MEMCAP) l.flush();
    };
    l.flush = () => {
      l.l0.unshift(l.mem.slice()); l.bytes += l.mem.length; l.flushes++; l.event = `flush memtable -> L0 file (${l.mem.length} entries)`; l.mem = []; l.lastCompact = -1;
      if (l.l0.length >= L0MAX) {
        const out = mergeMany(l.l0.concat([l.levels[0]]).reverse()); l.bytes += out.length; l.compactions++;
        l.event = `compact L0 (${l.l0.length} files) + L1 -> L1 rewrote ${out.length} entries`; l.l0 = []; l.levels[0] = out; l.lastCompact = 0;
      }
      for (let i = 0; i < 2; i++) if (l.levels[i].length > CAPS[i]) {
        const out = merge(l.levels[i], l.levels[i + 1]); l.bytes += out.length; l.compactions++;
        l.event = `compact L${i + 1} -> L${i + 2} rewrote ${out.length} entries`; l.levels[i + 1] = out; l.levels[i] = []; l.lastCompact = i + 1;
      }
    };
    const probe = (arr, k) => {                           // returns [found, io]
      const has = arr.includes(k);
      if (l.bloom) { if (!has) { if (l.rand() < FP) { l.fps++; return [false, 1]; } l.skips++; return [false, 0]; } return [true, 1]; }
      return [has, 1];
    };
    l.get = k => {
      let io = 0, found = false;
      if (l.mem.includes(k)) found = true;
      else {
        for (const f of l.l0) { const [fd, i] = probe(f, k); io += i; if (fd) { found = true; break; } }
        if (!found) for (const lv of l.levels) { if (!lv.length) continue; const [fd, i] = probe(lv, k); io += i; if (fd) { found = true; break; } }
      }
      if (found) { l.gets++; l.hitIO += io; }
    };
    l.stored = () => l.mem.length + l.l0.reduce((a, f) => a + f.length, 0) + l.levels.reduce((a, v) => a + v.length, 0);
    l.distinct = () => new Set([].concat(l.mem, ...l.l0, ...l.levels)).size;
    l.writeAmp = () => l.userWrites ? l.bytes / l.userWrites : 0;
    l.readAmp = () => l.gets ? l.hitIO / l.gets : 0;
    l.spaceAmp = () => l.distinct() ? l.stored() / l.distinct() : 1;
    return l;
  }

  SDH.registerViz('lsm-vs-btree', {
    title: 'LSM-tree vs B-tree',
    description: 'Run the same read/write mix against a B-tree and an LSM-tree and compare write amplification, read amplification, space and random IO.',
    learn: [
      'The B-tree does in-place updates: every write is a random IO that rewrites a whole page (and sometimes splits it), so write amplification is high on write-heavy loads.',
      'The LSM-tree turns writes into sequential appends (WAL, memtable flush) and pays later through compaction rewrites; reads must check several files, which Bloom filters mostly skip.',
      'Slide toward read-heavy and the B-tree wins on read amplification; slide toward write-heavy and the LSM wins on random IO. Turn Bloom filters off to see LSM read amplification grow.',
    ],
    _test: { makeBTree, makeLSM, merge },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-lb-css')) {
        document.head.appendChild(h('style', { id: 'v-lb-css' }, `
        .v-lb .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px}
        .v-lb .card{border:1px solid var(--border);border-radius:10px;background:var(--surface-2);padding:10px;min-width:0}
        .v-lb .card h3{margin:0 0 6px;font-size:14px}
        .v-lb .lvl{display:grid;grid-template-columns:70px 1fr 56px;gap:6px;align-items:center;font:11px var(--mono);color:var(--muted);margin:4px 0}
        .v-lb .trk{background:var(--surface);height:16px;border-radius:4px;overflow:hidden;display:flex;gap:2px}
        .v-lb .trk i{display:block;height:100%;background:var(--accent);transition:width .2s}
        .v-lb .trk i.f{background:var(--accent-2);flex:1 1 0}
        .v-lb .flash i{background:var(--warn)}
        .v-lb table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}
        .v-lb th,.v-lb td{padding:5px 8px;border-bottom:1px solid var(--border);text-align:right;font-variant-numeric:tabular-nums}
        .v-lb th:first-child,.v-lb td:first-child{text-align:left;color:var(--muted)} .v-lb th{font-size:12px}
        .v-lb td.win{color:var(--good);font-weight:700}
        .v-lb .ev{font:12px var(--mono);color:var(--muted);min-height:1.4em}`));
      }
      el.classList.add('v-lb');
      let seed = 3, rand = kit.rng(seed), wpct = 70, bloom = true, bt, lsm, ops = 0, timer = kit.loop(() => { }), playing = false, acc = 0;
      const reset0 = () => { rand = kit.rng(seed); bt = makeBTree(); lsm = makeLSM(bloom, kit.rng(seed + 99)); ops = 0; };
      reset0();
      const key = () => Math.floor(rand() * KEYSPACE);
      const runOps = n => {
        for (let i = 0; i < n; i++) { const k = key(); if (rand() * 100 < wpct) { bt.put(k); lsm.put(k); } else { bt.get(k); lsm.get(k); } ops++; }
        render();
      };
      const sW = kit.slider('Write share', { min: 0, max: 100, step: 5, value: wpct, fmt: v => v + '% writes', onInput: v => { wpct = v; render(); } });
      const bloomT = kit.toggle('Bloom filters on SSTables', v => { bloom = v; lsm.bloom = v; render(); }, true);
      const b1 = kit.button('Run 50 ops', () => runOps(50), { kind: 'primary' }), b2 = kit.button('Run 500 ops', () => runOps(500));
      const bPlay = kit.button('Play', () => { if (playing) { playing = false; timer.stop(); bPlay.textContent = 'Play'; } else { playing = true; timer.start(); bPlay.textContent = 'Pause'; } });
      const loop = kit.loop(dt => { if (!el.isConnected) { loop.stop(); return; } acc += dt; if (acc > 120) { acc = 0; runOps(10); } });
      timer = loop;
      const bRnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; reset0(); runOps(300); });
      const bReset = kit.button('Reset', () => { seed = 3; wpct = 70; sW.set(70); reset0(); runOps(300); });
      const pnl = [sW, bloomT, b1, b2];
      if (!kit.prefersReducedMotion()) pnl.push(bPlay);
      pnl.push(bRnd, bReset);

      const btSvg = kit.svg(320, 100, { 'aria-label': 'B-tree leaf pages' }), btEv = h('div', { class: 'ev' });
      const lsmBox = h('div'), lsmEv = h('div', { class: 'ev' });
      const tbody = h('tbody');
      const table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Metric'), h('th', {}, 'B-tree'), h('th', {}, 'LSM-tree'))), tbody);
      const note = h('div', { class: 'sdh-note' });

      function render() {
        // B-tree pages
        btSvg.textContent = '';
        const cols = 28, pw = 320 / cols;
        bt.leaves.forEach((lf, i) => {
          const x = (i % cols) * pw, y = 4 + Math.floor(i / cols) * 22, fill = lf.length / LEAF;
          btSvg.append(s('rect', { x: x + 1, y, width: pw - 2, height: 18, rx: 2, fill: 'var(--surface)', stroke: i === bt.lastSplit ? 'var(--warn)' : 'var(--border)' }),
            s('rect', { x: x + 1, y: y + 18 * (1 - fill), width: pw - 2, height: 18 * fill, rx: 2, fill: i === bt.lastSplit || i === bt.lastSplit + 1 ? 'var(--warn)' : 'var(--accent)' }));
        });
        btEv.textContent = `${bt.leaves.length} leaf pages (8 slots each), tree depth ${bt.depth()}, ${bt.splits} page splits. Bar height = page fill.` ;
        // LSM
        lsmBox.textContent = '';
        const bar = (label, frac, text, flash, pieces) => lsmBox.append(h('div', { class: 'lvl' }, h('span', {}, label), h('div', { class: 'trk' + (flash ? ' flash' : '') }, pieces || h('i', { style: { width: Math.min(100, frac * 100) + '%' } })), h('span', {}, text)));
        bar('memtable', lsm.mem.length / MEMCAP, lsm.mem.length + '/' + MEMCAP);
        bar('L0 files', 0, lsm.l0.length + '/' + L0MAX, false, lsm.l0.map(() => h('i', { class: 'f' })));
        lsm.levels.forEach((lv, i) => bar('L' + (i + 1), lv.length / CAPS[i], lv.length + '/' + CAPS[i], lsm.lastCompact === i));
        lsmEv.textContent = (lsm.event || 'no flush yet') + ` | ${lsm.flushes} flushes, ${lsm.compactions} compactions`;
        // table
        const gets = bt.gets, rows = [
          ['Write amplification', bt.writeAmp().toFixed(1) + 'x', lsm.writeAmp().toFixed(1) + 'x', lsm.writeAmp() < bt.writeAmp() ? 1 : 0],
          ['Read amplification (IOs per successful get)', bt.readAmp().toFixed(2), lsm.readAmp().toFixed(2), lsm.readAmp() < bt.readAmp() - 0.005 ? 1 : (bt.readAmp() < lsm.readAmp() - 0.005 ? 0 : -1)],
          ['Random write IOs', bt.randWriteIO, 0, 1],
          ['Sequential writes (entries)', bt.seqWrites, lsm.bytes, -1],
          ['Space amplification', bt.spaceAmp().toFixed(2) + 'x', lsm.spaceAmp().toFixed(2) + 'x', lsm.spaceAmp() < bt.spaceAmp() ? 1 : 0],
          ['Bloom filter skips / false positives', '-', lsm.bloom ? lsm.skips + ' / ' + lsm.fps : 'off', -1],
        ];
        tbody.textContent = '';
        for (const [m, a, b, w] of rows) tbody.append(h('tr', {}, h('td', {}, m), h('td', { class: w === 0 ? 'win' : '' }, a), h('td', { class: w === 1 ? 'win' : '' }, b)));
        note.textContent = `${ops} operations so far (${gets} found-key reads, ${bt.userWrites} writes). Green = better for that metric. Write amplification = bytes written to disk per byte the user wrote.`;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Drag the write share, run operations, and compare the two engines. Green marks the winner per metric.'),
        kit.panel(...pnl),
        h('div', { class: 'two' },
          h('div', { class: 'card' }, h('h3', {}, 'B-tree (in-place pages)'), btSvg, btEv),
          h('div', { class: 'card' }, h('h3', {}, 'LSM-tree (memtable + leveled SSTables)'), lsmBox, lsmEv)),
        table, note);
      runOps(300);
    },
  });
})();
