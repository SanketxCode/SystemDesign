/* Sharding strategies: range vs hash vs directory on the same insert stream. */
(function () {
  const KEYS = 10000, BUCKET = 50, NB = KEYS / BUCKET, SLOTS = 64, CELLS = 100;
  const CELEBS = [42, 777, 4096, 123, 9001];
  function mixk(k) { let x = (Math.imul(k + 1, 2654435761) ^ 0x9e3779b9) >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return x >>> 0; }

  // Pure model so it can be tested in node
  function makeModel(S0) {
    const m = {
      S: S0, counts: new Int32Array(KEYS), total: 0, useSlots: false,
      ranges: [], slotMap: [], bucketMap: new Int16Array(NB).fill(-1),
    };
    m.init = () => {
      m.ranges = []; const w = KEYS / m.S;
      for (let i = 0; i < m.S; i++) m.ranges.push({ lo: Math.round(i * w), hi: Math.round((i + 1) * w), shard: i });
      m.slotMap = []; for (let i = 0; i < SLOTS; i++) m.slotMap.push(i % m.S);
      m.bucketMap.fill(-1);
    };
    m.owner = {
      range(k) { for (const r of m.ranges) if (k >= r.lo && k < r.hi) return r.shard; return 0; },
      hash(k) { const hh = mixk(k); return m.useSlots ? m.slotMap[hh % SLOTS] : hh % m.S; },
      dir(k) { return m.bucketMap[Math.floor(k / BUCKET)]; },
    };
    m.loads = (strat) => {
      const L = new Array(m.S).fill(0), f = m.owner[strat];
      for (let k = 0; k < KEYS; k++) if (m.counts[k]) { const o = f(k); if (o >= 0) L[o] += m.counts[k]; }
      return L;
    };
    m.insert = (k) => {
      const b = Math.floor(k / BUCKET);
      if (m.bucketMap[b] < 0) { const L = m.loads('dir'); let best = 0; for (let i = 1; i < m.S; i++) if (L[i] < L[best]) best = i; m.bucketMap[b] = best; }
      m.counts[k]++; m.total++;
    };
    m.bucketRows = () => { const br = new Array(NB).fill(0); for (let k = 0; k < KEYS; k++) br[Math.floor(k / BUCKET)] += m.counts[k]; return br; };
    // returns % of rows moved per strategy when adding a shard
    m.addShard = () => {
      const before = {};
      for (const st of ['range', 'hash', 'dir']) { before[st] = new Int16Array(KEYS); for (let k = 0; k < KEYS; k++) before[st][k] = m.owner[st](k); }
      const nid = m.S;
      // range: split heaviest range in half
      const rl = m.ranges.map(r => { let c = 0; for (let k = r.lo; k < r.hi; k++) c += m.counts[k]; return c; });
      let hi = 0; for (let i = 1; i < rl.length; i++) if (rl[i] > rl[hi]) hi = i;
      const r = m.ranges[hi], mid = Math.floor((r.lo + r.hi) / 2);
      m.ranges.splice(hi, 1, { lo: r.lo, hi: mid, shard: r.shard }, { lo: mid, hi: r.hi, shard: nid });
      // hash slots: steal slots from the shards owning the most slots
      const cnt = new Array(nid + 1).fill(0); m.slotMap.forEach(sh => cnt[sh]++);
      for (let t = 0; t < Math.floor(SLOTS / (nid + 1)); t++) {
        let mx = 0; for (let i = 1; i < nid; i++) if (cnt[i] > cnt[mx]) mx = i;
        const idx = m.slotMap.indexOf(mx); m.slotMap[idx] = nid; cnt[mx]--; cnt[nid]++;
      }
      // directory: greedy move biggest fitting buckets from heaviest shards to new shard
      m.S = nid + 1;
      const br = m.bucketRows(); const L = new Array(m.S).fill(0);
      for (let b = 0; b < NB; b++) if (m.bucketMap[b] >= 0) L[m.bucketMap[b]] += br[b];
      const target = m.total / m.S;
      for (let guard = 0; guard < 400; guard++) {
        let hs = 0; for (let i = 1; i < nid; i++) if (L[i] > L[hs]) hs = i;
        let bb = -1;
        for (let b = 0; b < NB; b++) if (m.bucketMap[b] === hs && br[b] > 0 && L[nid] + br[b] <= target * 1.05 && (bb < 0 || br[b] > br[bb])) bb = b;
        if (bb < 0) break;
        m.bucketMap[bb] = nid; L[hs] -= br[bb]; L[nid] += br[bb];
      }
      const moved = {};
      for (const st of ['range', 'hash', 'dir']) {
        let mv = 0; for (let k = 0; k < KEYS; k++) if (m.counts[k] && m.owner[st](k) !== before[st][k]) mv += m.counts[k];
        moved[st] = m.total ? mv / m.total * 100 : 0;
      }
      return moved;
    };
    m.rebalanceDir = () => {
      const L = m.loads('dir'), br = m.bucketRows();
      let hs = 0, cs = 0; for (let i = 1; i < m.S; i++) { if (L[i] > L[hs]) hs = i; if (L[i] < L[cs]) cs = i; }
      let bb = -1;
      for (let b = 0; b < NB; b++) if (m.bucketMap[b] === hs && br[b] > 0 && br[b] < L[hs] - L[cs] && (bb < 0 || br[b] > br[bb])) bb = b;
      if (bb < 0 || hs === cs) return null;
      m.bucketMap[bb] = cs; return { bucket: bb, from: hs, to: cs, rows: br[bb] };
    };
    m.fanout = (lo, n, strat) => {
      const set = new Set();
      for (let k = lo; k < Math.min(KEYS, lo + n); k++) { const o = m.owner[strat](k); set.add(o < 0 ? 'x' : o); }
      set.delete('x'); return set.size || 1;
    };
    m.init();
    return m;
  }
  function skew(loads) { const t = loads.reduce((a, b) => a + b, 0); if (!t) return 1; return Math.max(...loads) / (t / loads.length); }

  SDH.registerViz('sharding-strategies', {
    title: 'Range vs hash vs directory sharding',
    description: 'Feed the same insert stream to three sharding schemes and see who gets hotspots, who makes range scans cheap, and what resharding costs.',
    learn: [
      'Range sharding keeps range scans on one shard but turns sequential ids, time-series and "newest data" into a single hot shard.',
      'Hash sharding spreads sequential inserts evenly but makes every range query hit all shards, and a single celebrity key is still one hot key.',
      'Hash-mod-N moves most rows when you add a shard; fixed virtual slots (or consistent hashing) move only about 1/N. Directory sharding gives full control at the cost of a lookup service.',
    ],
    _test: { makeModel, skew, mixk },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-sh-css')) {
        document.head.appendChild(h('style', { id: 'v-sh-css' }, `
        .v-sh .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:8px}
        .v-sh .card{border:1px solid var(--border);border-radius:10px;padding:10px;background:var(--surface-2);min-width:0}
        .v-sh .card h3{margin:0;font-size:14px} .v-sh .card p{margin:2px 0 8px;font-size:12px;color:var(--muted);min-height:2.6em}
        .v-sh .bar{display:grid;grid-template-columns:20px 1fr 46px;gap:6px;align-items:center;font:11px var(--mono);color:var(--muted);margin:3px 0}
        .v-sh .track{background:var(--surface);border-radius:3px;height:12px;overflow:hidden}
        .v-sh .track i{display:block;height:100%;transition:width .25s}
        .v-sh .kv{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:4px;gap:8px}
        .v-sh .kv b{color:var(--text);font-variant-numeric:tabular-nums;text-align:right}
        .v-sh .hot{color:var(--bad)!important} .v-sh .ok{color:var(--good)!important}
        .v-sh .msg{min-height:1.5em}`));
      }
      el.classList.add('v-sh');
      const cols = [['range', 'Range', 'Contiguous key ranges per shard.'], ['hash', 'Hash', 'shard = hash(key) mod N.'], ['dir', 'Directory', 'Lookup table maps each 50-key bucket to a shard.']];
      const shardColor = i => kit.palette[i % 8];
      let seed = 5, rand = kit.rng(seed), counter = 0, pattern = 'seq', qStart = 2000, model = makeModel(4), moved = null, msg = '';

      const gen = () => {
        if (pattern === 'seq') return (counter++) % KEYS;
        if (pattern === 'skew') return rand() < 0.5 ? CELEBS[Math.floor(rand() * CELEBS.length)] : Math.floor(rand() * KEYS);
        if (pattern === 'time') return 9500 + Math.floor(rand() * 500);
        return Math.floor(rand() * KEYS);
      };
      const patSel = kit.select('Insert pattern', [['seq', 'Sequential ids'], ['skew', 'Celebrity keys (skew)'], ['time', 'Time-series (newest window)'], ['uni', 'Uniform random']], v => { pattern = v; msg = 'Pattern changed. Insert more rows to see its effect.'; render(); }, 'seq');
      const ins = n => () => { for (let i = 0; i < n; i++) model.insert(gen()); moved = null; msg = 'Inserted ' + n + ' rows (' + model.total + ' total).'; render(); };
      const insBtn = kit.button('Insert 500 rows', ins(500), { kind: 'primary' });
      const insBig = kit.button('Insert 2000', ins(2000));
      const addBtn = kit.button('Add shard (reshard)', () => { if (model.S >= 8) return; moved = model.addShard(); msg = 'Added shard ' + (model.S - 1) + '. The share of rows that had to move is shown on each card.'; render(); });
      const slotT = kit.toggle('Hash with 64 fixed slots (not mod N)', v => { model.useSlots = v; moved = null; msg = v ? 'Hash now maps to 64 slots, slots map to shards, so resharding moves slots not everything.' : 'Plain hash mod N.'; render(); }, false);
      const rebBtn = kit.button('Rebalance directory', () => { const r = model.rebalanceDir(); msg = r ? 'Moved bucket ' + r.bucket + ' (' + r.rows + ' rows) from shard ' + r.from + ' to ' + r.to + ' by editing one directory entry.' : 'Directory already balanced as far as whole buckets allow.'; moved = null; render(); });
      const qs = kit.slider('Range query start', { min: 0, max: 9000, step: 500, value: qStart, fmt: v => v + '-' + (v + 999), onInput: v => { qStart = v; render(); } });
      const rnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; rand = kit.rng(seed); msg = 'Random stream reseeded.'; render(); });
      const reset = kit.button('Reset', () => { rand = kit.rng(5); counter = 0; model = makeModel(4); moved = null; slotT.querySelector('input').checked = false; ins(1000)(); msg = 'Reset with 1000 rows from the current pattern.'; render(); });
      const msgEl = h('div', { class: 'sdh-note msg', 'aria-live': 'polite' });
      const cards = {};
      const grid = h('div', { class: 'cols' }, cols.map(([id, name, desc]) => {
        const c = cards[id] = { bars: h('div'), strip: kit.svg(300, 56, { 'aria-label': name + ' key placement strip' }), skew: h('b'), fan: h('b'), mv: h('b') };
        return h('div', { class: 'card' }, h('h3', {}, name), h('p', {}, desc),
          c.bars, h('div', { class: 'kv' }, h('span', {}, 'Hotspot (max / avg load)'), c.skew),
          h('div', { class: 'kv' }, h('span', {}, 'Range query touches'), c.fan),
          h('div', { class: 'kv' }, h('span', {}, 'Rows moved by last reshard'), c.mv),
          h('div', { class: 'sdh-note', style: { margin: '8px 0 2px' } }, 'Key space 0-9999, colour = owning shard, height = rows:'), c.strip);
      }));

      function render() {
        for (const [id] of cols) {
          const L = model.loads(id), tot = L.reduce((a, b) => a + b, 0) || 1, mx = Math.max(...L, 1), c = cards[id];
          c.bars.textContent = '';
          L.forEach((v, i) => c.bars.append(h('div', { class: 'bar' }, h('b', { style: { color: shardColor(i) } }, 'S' + i),
            h('div', { class: 'track' }, h('i', { style: { width: (v / mx * 100) + '%', background: shardColor(i) } })), (v / tot * 100).toFixed(0) + '%')));
          const sk = skew(L); c.skew.textContent = sk.toFixed(2) + 'x' + (sk > 1.6 ? ' HOT' : ''); c.skew.className = sk > 1.6 ? 'hot' : 'ok';
          const fo = model.fanout(qStart, 1000, id); c.fan.textContent = fo + ' of ' + model.S + ' shards'; c.fan.className = fo === 1 ? 'ok' : (fo >= model.S ? 'hot' : '');
          c.mv.textContent = moved ? moved[id].toFixed(0) + '%' : '-'; c.mv.className = moved ? (moved[id] > 40 ? 'hot' : 'ok') : '';
          const cell = new Array(CELLS).fill(0), per = KEYS / CELLS; for (let k = 0; k < KEYS; k++) cell[Math.floor(k / per)] += model.counts[k];
          const cm = Math.max(...cell, 1); c.strip.textContent = '';
          const f = model.owner[id];
          for (let i = 0; i < CELLS; i++) {
            const o = f(i * per), hh = cell[i] ? Math.max(2, Math.sqrt(cell[i] / cm) * 40) : 0.5;
            c.strip.append(s('rect', { x: i * 3, y: 44 - hh, width: 2.6, height: hh, fill: o >= 0 ? shardColor(o) : 'var(--muted)' }));
          }
          c.strip.append(s('rect', { x: qStart / per * 3, y: 2, width: 1000 / per * 3, height: 44, fill: 'none', stroke: 'var(--text)', 'stroke-dasharray': '3 2', 'stroke-width': 1 }),
            s('text', { x: qStart / per * 3, y: 54, 'font-size': 8, fill: 'var(--muted)' }, 'range query'));
        }
        msgEl.textContent = msg + (model.S >= 8 ? ' (max 8 shards)' : '');
        addBtn.disabled = model.S >= 8;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Pick an insert pattern, insert rows, and compare the three schemes. Then add a shard to see how many rows each one must move.'),
        kit.panel(patSel, insBtn, insBig, addBtn, rebBtn), kit.panel(slotT, qs, rnd, reset), msgEl, grid);
      ins(1000)(); msg = 'Started with 1000 sequential-id inserts: range sharding is already lopsided.'; render();
    },
  });
})();
