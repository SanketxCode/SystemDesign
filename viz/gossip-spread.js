/* Gossip / epidemic spread: fanout, push vs pull vs push-pull, failed nodes, O(log N) rounds. */
(function () {
  function makeState(n, failed, rand) {
    const alive = Array(n).fill(true);
    const ids = Array.from({ length: n - 1 }, (_, i) => i + 1);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    for (let i = 0; i < Math.min(failed, n - 1); i++) alive[ids[i]] = false;
    const inf = Array(n).fill(false); inf[0] = true;
    return { n, alive, inf, rounds: 0, msgs: 0, hist: [], edges: [], rand };
  }
  const countInf = st => st.inf.reduce((a, v, i) => a + (v && st.alive[i] ? 1 : 0), 0);
  const countAlive = st => st.alive.filter(Boolean).length;
  const done = st => countInf(st) >= countAlive(st);
  function round(st, mode, fanout) {
    const n = st.n, next = st.inf.slice(), edges = [];
    const peer = i => { let j = Math.floor(st.rand() * (n - 1)); if (j >= i) j++; return j; };
    for (let i = 0; i < n; i++) {
      if (!st.alive[i]) continue;
      const pushes = (mode === 'push' || mode === 'pushpull') && st.inf[i], pulls = mode === 'pull' || mode === 'pushpull';
      if (!pushes && !pulls) continue;
      for (let f = 0; f < fanout; f++) {
        const j = peer(i); st.msgs++;
        const ok = st.alive[j];
        if (ok && pushes) next[j] = true;
        if (ok && pulls && st.inf[j]) next[i] = true;
        edges.push([i, j, ok]);
      }
    }
    st.inf = next; st.rounds++; st.edges = edges; st.hist.push(countInf(st) / countAlive(st));
  }
  function runToEnd(n, failed, mode, fanout, rand) { const st = makeState(n, failed, rand); st.hist.push(countInf(st) / countAlive(st)); while (!done(st) && st.rounds < 60) round(st, mode, fanout); return st; }

  SDH.registerViz('gossip-spread', {
    title: 'Gossip (epidemic) spread',
    description: 'Spread a rumor through up to 100 nodes. Change fanout, failures and push / pull / push-pull, and watch the infected curve and rounds-to-converge.',
    learn: [
      'Information doubles each round at first, so the whole cluster learns in about log N rounds: 10x more nodes adds only a few rounds.',
      'Push is fast early but wastes messages once most nodes know; pull is slow early but finishes the tail quickly; push-pull gets both and converges fastest.',
      'Failed nodes barely slow the spread because every node picks random peers, which is why gossip is robust with no coordinator.',
    ],
    _test: { makeState, round, runToEnd, done, countInf },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-gs-css')) {
        document.head.appendChild(h('style', { id: 'v-gs-css' }, `
        .v-gs .cols{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start} .v-gs .cols>div{flex:1 1 300px;min-width:0}
        .v-gs .stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
        .v-gs table{width:100%;border-collapse:collapse;font-size:13px;margin-top:6px} .v-gs th,.v-gs td{padding:4px 8px;border-bottom:1px solid var(--border);text-align:right}
        .v-gs th:first-child,.v-gs td:first-child{text-align:left}`));
      }
      el.classList.add('v-gs');
      let failed = 0, n = 40, fanout = 2, failedPct = 0, mode = 'push', seed = 9, st, cmp = null, playing = false, acc = 0;
      const modes = { push: ['Push', 'var(--accent)'], pull: ['Pull', 'var(--accent-2)'], pushpull: ['Push-pull', 'var(--good)'] };
      const fresh = () => { failed = Math.round(n * failedPct / 100); st = makeState(n, failed, kit.rng(seed)); st.rand = kit.rng(seed + 1); st.hist.push(1 / countAlive(st)); cmp = null; };
      const sN = kit.slider('Nodes (N)', { min: 10, max: 100, step: 5, value: n, onInput: v => { n = v; fresh(); render(); } });
      const sF = kit.slider('Fanout', { min: 1, max: 5, value: fanout, onInput: v => { fanout = v; fresh(); render(); } });
      const sX = kit.slider('Failed nodes', { min: 0, max: 40, value: failed, fmt: v => v + '%', onInput: v => { failedPct = v; fresh(); render(); } });
      const modeS = kit.select('Mode', [['push', 'Push (infected tell others)'], ['pull', 'Pull (ask others)'], ['pushpull', 'Push-pull (exchange)']], v => { mode = v; fresh(); render(); }, 'push');
      const step = () => { cmp = null; if (!done(st) && st.rounds < 60) round(st, mode, fanout); render(); };
      const bStep = kit.button('Step one round', step, { kind: 'primary' });
      const bRun = kit.button('Run to the end', () => { cmp = null; while (!done(st) && st.rounds < 60) round(st, mode, fanout); render(); });
      const loop = kit.loop(dt => { if (!el.isConnected) { loop.stop(); return; } acc += dt; if (acc > 700) { acc = 0; if (done(st)) { stopPlay(); } else step(); } });
      const stopPlay = () => { playing = false; loop.stop(); bPlay.textContent = 'Play'; };
      const bPlay = kit.button('Play', () => { if (playing) stopPlay(); else { playing = true; loop.start(); bPlay.textContent = 'Pause'; } });
      const bCmp = kit.button('Compare all three modes', () => {
        cmp = {}; for (const k of Object.keys(modes)) { const r = runToEnd(n, failed, k, fanout, kit.rng(seed + 7)); cmp[k] = { hist: r.hist, rounds: r.rounds, msgs: r.msgs, ok: done(r) }; }
        render();
      });
      const bRnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; fresh(); render(); });
      const bReset = kit.button('Reset', () => { n = 40; fanout = 2; failedPct = 0; mode = 'push'; seed = 9; sN.set(40); sF.set(2); sX.set(0); modeS.querySelector('select').value = 'push'; stopPlay(); fresh(); render(); });
      const pan = [sN, sF, sX, modeS, bStep, bRun]; if (!kit.prefersReducedMotion()) pan.push(bPlay); pan.push(bCmp, bRnd, bReset);

      const svg = kit.svg(400, 400, { 'aria-label': 'Nodes on a ring, coloured when they know the rumor' }), chart = kit.svg(420, 260, { 'aria-label': 'Fraction of nodes infected per round' });
      const stR = kit.stat('Rounds', '0'), stI = kit.stat('Informed', '-'), stM = kit.stat('Messages sent', '0'), stT = kit.stat('log2 N', '-');
      const tbl = h('div'), note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      function render() {
        svg.textContent = '';
        const R = 165, C = 200, pts = Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [C + R * Math.cos(a), C + R * Math.sin(a)]; });
        for (const [i, j, ok] of st.edges) svg.append(s('line', { x1: pts[i][0], y1: pts[i][1], x2: pts[j][0], y2: pts[j][1], stroke: ok ? 'var(--accent)' : 'var(--bad)', 'stroke-width': 0.8, opacity: ok ? .35 : .5 }));
        const r = n <= 30 ? 9 : n <= 60 ? 7 : 5;
        for (let i = 0; i < n; i++) {
          const inf = st.inf[i] && st.alive[i], dead = !st.alive[i];
          svg.append(s('circle', { cx: pts[i][0], cy: pts[i][1], r, fill: dead ? 'var(--surface)' : inf ? 'var(--accent-2)' : 'var(--node-fill)', stroke: dead ? 'var(--bad)' : inf ? 'var(--accent-2)' : 'var(--muted)', 'stroke-width': 1.5, 'stroke-dasharray': dead ? '2 2' : null }));
        }
        svg.append(s('text', { x: C, y: C - 4, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 700, fill: 'var(--text)' }, countInf(st) + ' / ' + countAlive(st)),
          s('text', { x: C, y: C + 16, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)' }, 'live nodes informed'),
          s('text', { x: C, y: C + 34, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'purple = knows, grey = not yet, dashed red = failed'));
        // chart
        chart.textContent = '';
        const L = 34, T = 10, W = 370, H = 190, maxR = Math.max(12, st.rounds + 2, ...(cmp ? Object.values(cmp).map(c => c.rounds + 2) : [0]));
        const X = i => L + i / maxR * W, Y = v => T + H * (1 - v);
        chart.append(s('line', { x1: L, y1: T + H, x2: L + W, y2: T + H, stroke: 'var(--border)' }), s('line', { x1: L, y1: T, x2: L, y2: T + H, stroke: 'var(--border)' }),
          s('text', { x: 2, y: T + 8, 'font-size': 10, fill: 'var(--muted)' }, '100%'), s('text', { x: 2, y: T + H, 'font-size': 10, fill: 'var(--muted)' }, '0%'),
          s('text', { x: L + W / 2, y: T + H + 30, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'rounds'));
        for (let i = 0; i <= maxR; i += maxR > 20 ? 5 : 2) chart.append(s('text', { x: X(i), y: T + H + 14, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, i));
        const lg2 = Math.log2(n); chart.append(s('line', { x1: X(lg2), y1: T, x2: X(lg2), y2: T + H, stroke: 'var(--warn)', 'stroke-dasharray': '4 4' }), s('text', { x: X(lg2) + 3, y: T + 12, 'font-size': 10, fill: 'var(--warn)' }, 'log2 N = ' + lg2.toFixed(1)));
        const curve = (hist, col, w) => chart.append(s('polyline', { points: hist.map((v, i) => X(i) + ',' + Y(v)).join(' '), fill: 'none', stroke: col, 'stroke-width': w, 'stroke-linejoin': 'round' }));
        if (cmp) { for (const k of Object.keys(cmp)) curve(cmp[k].hist, modes[k][1], 2.5); }
        else curve(st.hist, modes[mode][1], 3);
        if (!cmp) st.hist.forEach((v, i) => chart.append(s('circle', { cx: X(i), cy: Y(v), r: 3, fill: modes[mode][1] })));
        stR.set(st.rounds); stI.set(Math.round(countInf(st) / countAlive(st) * 100) + '%'); stM.set(st.msgs); stT.set(lg2.toFixed(1));
        tbl.textContent = '';
        if (cmp) {
          const rows = Object.keys(cmp).map(k => h('tr', {}, h('td', { style: { color: modes[k][1] } }, modes[k][0]), h('td', {}, cmp[k].ok ? cmp[k].rounds : '60+'), h('td', {}, cmp[k].msgs)));
          tbl.append(h('table', {}, h('tr', {}, h('th', {}, 'Mode (same seed)'), h('th', {}, 'Rounds to inform all'), h('th', {}, 'Messages')), rows));
        }
        const done_ = done(st);
        note.textContent = done_ ? `All ${countAlive(st)} live nodes know the rumor after ${st.rounds} rounds (log2 N = ${lg2.toFixed(1)}).` : `Round ${st.rounds}: each ${mode === 'pull' ? 'node asks' : 'informed node tells'} ${fanout} random peer(s) per round${failed ? '; contacts to failed nodes (red lines) are wasted' : ''}.`;
        bStep.disabled = done_;
      }
      fresh();
      el.append(h('div', { class: 'sdh-note' }, 'Step through rounds and watch the rumor spread; then change fanout, N, failures or mode and compare the curves.'),
        kit.panel(...pan), note, h('div', { class: 'cols' }, h('div', {}, svg), h('div', {}, h('div', { class: 'stats' }, stR, stI, stM, stT), chart, tbl)));
      render();
    },
  });
})();
