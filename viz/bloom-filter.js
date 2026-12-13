/* Bloom filter explorer: m, n, k, false-positive rate (theory vs measured), deletion impossibility. */
(function () {
  function fmix(x) { x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return x >>> 0; }
  function fnv(str) { let hsh = 2166136261; for (let i = 0; i < str.length; i++) { hsh ^= str.charCodeAt(i); hsh = Math.imul(hsh, 16777619); } return hsh >>> 0; }
  function positions(item, m, k) {                // double hashing
    const h1 = fmix(fnv(item)), h2 = (fmix(h1 ^ 0x9e3779b9) | 1) >>> 0, out = [];
    for (let i = 0; i < k; i++) out.push(((h1 + Math.imul(i, h2)) >>> 0) % m);
    return out;
  }
  function theoryFP(m, n, k) { return n ? Math.pow(1 - Math.exp(-k * n / m), k) : 0; }
  function optK(m, n) { return n ? Math.max(1, Math.round(m / n * Math.LN2)) : 1; }
  function build(items, m, k) { const bits = new Uint8Array(m); for (const it of items) for (const p of positions(it, m, k)) bits[p] = 1; return bits; }
  function has(bits, item, k) { return positions(item, bits.length, k).every(p => bits[p]); }
  function measureFP(bits, k, trials) { let fp = 0; for (let i = 0; i < trials; i++) if (has(bits, 'probe-' + i + '-x', k)) fp++; return fp / trials; }

  SDH.registerViz('bloom-filter', {
    title: 'Bloom filter',
    description: 'Insert and check strings in a bit array, tune m, n and k, and compare the theoretical false-positive rate with a measured one.',
    learn: [
      'A Bloom filter never gives a false negative, but when many bits are set a never-inserted item can hit k set bits by chance: a false positive.',
      'The false-positive rate (1 - e^(-kn/m))^k has a minimum at k = (m/n) ln 2; too few hash functions waste bits, too many fill the array.',
      'Clearing bits to delete an item also clears bits other items rely on, creating false negatives, so plain Bloom filters cannot delete (counting Bloom filters can).',
    ],
    _test: { positions, theoryFP, optK, build, has, measureFP },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-bf-css')) {
        document.head.appendChild(h('style', { id: 'v-bf-css' }, `
        .v-bf .in{font:inherit;font-size:13px;background:var(--surface-2);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:6px 10px;width:150px}
        .v-bf .in:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
        .v-bf .stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
        .v-bf .res{padding:8px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);font-size:13px;min-height:2.4em}
        .v-bf .res.good{border-color:var(--good)} .v-bf .res.bad{border-color:var(--bad)} .v-bf .res.warn{border-color:var(--warn)}
        .v-bf .gap{height:8px}`));
      }
      el.classList.add('v-bf');
      let m = 128, k = 3, n = 12, manual = [], bits, hl = [], hlKind = '', verdict = { text: 'Insert a word, then check a different word. Raise n until a false positive appears.', kind: '' }, lastItem = null;
      const synth = () => Array.from({ length: n }, (_, i) => 'item-' + i);
      const items = () => synth().concat(manual);
      const rebuild = () => { bits = build(items(), m, k); };
      rebuild();

      const sM = kit.slider('m (bits)', { min: 16, max: 512, step: 8, value: m, onInput: v => { m = v; hl = []; rebuild(); render(); } });
      const sK = kit.slider('k (hash functions)', { min: 1, max: 12, value: k, onInput: v => { k = v; hl = []; rebuild(); render(); } });
      const sN = kit.slider('n (items inserted)', { min: 0, max: 150, value: n, onInput: v => { n = v; hl = []; rebuild(); render(); } });
      const inp = h('input', { class: 'in', type: 'text', value: 'apple', 'aria-label': 'Word to insert or check', maxlength: 24 });
      const val = () => (inp.value || '').trim() || 'apple';
      const bIns = kit.button('Insert', () => {
        const w = val(); manual.push(w); rebuild(); hl = positions(w, m, k); hlKind = 'ins'; lastItem = w;
        verdict = { text: `Inserted "${w}": set bits ${[...new Set(hl)].sort((a, b) => a - b).join(', ')}.`, kind: 'good' }; render();
      }, { kind: 'primary' });
      const bChk = kit.button('Check', () => {
        const w = val(); hl = positions(w, m, k); hlKind = 'chk';
        const present = has(bits, w, k), real = items().includes(w);
        if (!present) verdict = { text: `"${w}": at least one of its ${k} bits is 0, so it is DEFINITELY NOT in the set.`, kind: 'good' };
        else if (real) verdict = { text: `"${w}": all ${k} bits are 1, so it is POSSIBLY in the set (and it really was inserted).`, kind: 'good' };
        else verdict = { text: `"${w}": all ${k} bits are 1 but it was never inserted. FALSE POSITIVE: other items set those bits.`, kind: 'bad' };
        render();
      });
      const bDel = kit.button('Try to delete last inserted', () => {
        const all = items(); if (!all.length) { verdict = { text: 'Nothing to delete.', kind: 'warn' }; return render(); }
        const w = manual.length ? manual[manual.length - 1] : all[all.length - 1], ps = positions(w, m, k);
        for (const p of ps) bits[p] = 0;
        hl = ps; hlKind = 'del';
        const others = all.filter((x, i) => !(manual.length ? x === w && i === all.length - 1 : i === all.length - 1));
        const broken = others.filter(x => !has(bits, x, k)).length;
        verdict = { text: `Cleared the ${k} bits of "${w}". Now ${broken} other inserted item(s) report "definitely not present": FALSE NEGATIVES. A plain Bloom filter cannot delete; use a counting Bloom filter or rebuild.`, kind: broken ? 'bad' : 'warn' };
        render();
      }, { kind: 'danger' });
      const bRnd = kit.button('Randomize', () => { m = 64 + 8 * Math.floor(Math.random() * 40); n = 5 + Math.floor(Math.random() * 60); k = 1 + Math.floor(Math.random() * 8); sM.set(m); sN.set(n); sK.set(k); manual = []; hl = []; rebuild(); verdict = { text: 'Random m, n, k.', kind: '' }; render(); });
      const bReset = kit.button('Reset', () => { m = 128; k = 3; n = 12; manual = []; hl = []; sM.set(m); sK.set(k); sN.set(n); rebuild(); verdict = { text: 'Reset.', kind: '' }; render(); });

      const stFill = kit.stat('Bits set', '-'), stTh = kit.stat('Theory FP rate', '-'), stMe = kit.stat('Measured FP rate', '-'), stOpt = kit.stat('Optimal k', '-'), stBpe = kit.stat('Bits per item', '-');
      const res = h('div', { class: 'res', 'aria-live': 'polite' });
      const arr = kit.svg(640, 120, { 'aria-label': 'Bloom filter bit array' }), chart = kit.svg(640, 150, { 'aria-label': 'False positive rate versus k' });

      function render() {
        const total = n + manual.length;
        // bit array
        arr.textContent = '';
        const cols = m <= 64 ? 16 : m <= 256 ? 32 : 64, rows = Math.ceil(m / cols), cs = Math.min(640 / cols, 22), W = cols * cs, hgt = rows * cs;
        arr.setAttribute('viewBox', `0 0 640 ${hgt + 4}`);
        for (let i = 0; i < m; i++) {
          const x = (i % cols) * cs, y = Math.floor(i / cols) * cs, on = bits[i], hot = hl.includes(i);
          const stroke = hot ? (hlKind === 'chk' ? (on ? 'var(--good)' : 'var(--bad)') : hlKind === 'del' ? 'var(--bad)' : 'var(--warn)') : 'var(--bg)';
          arr.append(s('rect', { x: x + .5, y: y + .5, width: cs - 1, height: cs - 1, rx: 2, fill: on ? 'var(--accent)' : 'var(--surface-2)', stroke, 'stroke-width': hot ? 2.2 : 0.5 }));
          if (cs >= 12 && (hot || m <= 64)) arr.append(s('text', { x: x + cs / 2, y: y + cs / 2 + 3.5, 'text-anchor': 'middle', 'font-size': 9, fill: on ? 'var(--bg)' : 'var(--muted)' }, on ? '1' : '0'));
        }
        const setCount = bits.reduce((a, b) => a + b, 0), th = theoryFP(m, total, k), me = measureFP(bits, k, 3000);
        stFill.set((setCount / m * 100).toFixed(0) + '%'); stTh.set((th * 100).toFixed(2) + '%'); stMe.set((me * 100).toFixed(2) + '%');
        stOpt.set(optK(m, total)); stBpe.set(total ? (m / total).toFixed(1) : '-');
        // chart FP vs k
        chart.textContent = '';
        const L = 40, T = 10, CW = 586, CH = 100, maxK = 15; let ymax = 0.001; for (let kk = 1; kk <= maxK; kk++) ymax = Math.max(ymax, theoryFP(m, total, kk)); ymax = Math.min(1, ymax * 1.1); const ys = v => T + CH * (1 - Math.min(1, v / ymax));
        const pts = []; for (let kk = 1; kk <= maxK; kk++) pts.push([L + (kk - 0.5) / maxK * CW, ys(theoryFP(m, total, kk))]);
        chart.append(s('line', { x1: L, y1: T + CH, x2: L + CW, y2: T + CH, stroke: 'var(--border)' }), s('line', { x1: L, y1: T, x2: L, y2: T + CH, stroke: 'var(--border)' }),
          s('text', { x: 2, y: T + 8, 'font-size': 10, fill: 'var(--muted)' }, (ymax * 100).toFixed(ymax < 0.1 ? 1 : 0) + '%'), s('text', { x: 2, y: T + CH, 'font-size': 10, fill: 'var(--muted)' }, '0%'),
          s('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: 'var(--accent-2)', 'stroke-width': 2 }));
        for (let kk = 1; kk <= maxK; kk++) chart.append(s('text', { x: L + (kk - 0.5) / maxK * CW, y: T + CH + 14, 'text-anchor': 'middle', 'font-size': 10, fill: kk === k ? 'var(--text)' : 'var(--muted)', 'font-weight': kk === k ? 700 : 400 }, kk));
        const ok = optK(m, total);
        if (k <= maxK) chart.append(s('circle', { cx: pts[k - 1][0], cy: pts[k - 1][1], r: 5, fill: 'var(--warn)' }));
        if (ok <= maxK) chart.append(s('circle', { cx: pts[ok - 1][0], cy: pts[ok - 1][1], r: 4, fill: 'none', stroke: 'var(--good)', 'stroke-width': 2 }));
        chart.append(s('text', { x: L + CW, y: T + 12, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, 'FP rate vs k (yellow = your k, green ring = optimal k)'));
        res.textContent = verdict.text; res.className = 'res ' + verdict.kind;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Insert and check words, then slide m, n and k. Compare the theory FP rate with what a 3000-probe measurement actually finds.'),
        kit.panel(sM, sK, sN), kit.panel(inp, bIns, bChk, bDel, bRnd, bReset), res, h('div', { class: 'gap' }), arr,
        h('div', { class: 'stats' }, stFill, stTh, stMe, stOpt, stBpe), chart,
        h('div', { class: 'sdh-note' }, 'FP rate = (1 - e^(-kn/m))^k. Deletion is impossible because a bit may belong to many items.'));
      render();
    },
  });
})();
