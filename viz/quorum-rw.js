/* Quorum reads/writes: N, W, R sliders, node failures, overlap, sloppy quorum + hinted handoff. */
(function () {
  function choose(n, k) { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); }
  // probability that a random R-subset misses all W holders of the newest write (before propagation)
  function staleProb(N, W, R) { return choose(N - W, R) / choose(N, R); }

  function shuffle(a, rand) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // Pure model
  function makeCluster(N, rand) {
    const c = { N, latest: 0, nodes: [], spares: [{ ver: 0, hintFor: -1 }, { ver: 0, hintFor: -1 }], lastW: [], lastR: [], rand };
    for (let i = 0; i < N; i++) c.nodes.push({ ver: 0, state: 'up' });
    c.upCount = () => c.nodes.filter(n => n.state !== 'down').length;
    c.write = (W, sloppy) => {
      // fast nodes first (up), then slow, down never
      const ids = c.nodes.map((n, i) => i);
      const fast = shuffle(ids.filter(i => c.nodes[i].state === 'up'), c.rand), slow = shuffle(ids.filter(i => c.nodes[i].state === 'slow'), c.rand);
      const order = fast.concat(slow);
      const targets = order.slice(0, W), got = targets.length;
      let spareUsed = [];
      const down = ids.filter(i => c.nodes[i].state === 'down');
      if (got < W && sloppy) { const need = W - got; for (let k = 0; k < Math.min(need, c.spares.length); k++) spareUsed.push(k); }
      const total = got + spareUsed.length;
      const ok = total >= W;
      // a failed write still lands on reachable targets (partial write), version only counts as committed on success
      const ver = c.latest + 1;
      for (const i of targets) c.nodes[i].ver = ver;
      spareUsed.forEach((k, idx) => { c.spares[k].ver = ver; c.spares[k].hintFor = down[idx % Math.max(1, down.length)]; });
      if (ok) c.latest = ver; else { /* uncommitted garbage left behind on targets */ }
      c.lastW = targets; c.lastSpare = spareUsed;
      return { ok, ver, targets, spareUsed, acks: total };
    };
    c.read = (R, worst) => {
      const live = c.nodes.map((n, i) => i).filter(i => c.nodes[i].state !== 'down');
      if (live.length < R) return { ok: false, contacted: [] };
      let pick;
      if (worst) pick = live.slice().sort((a, b) => c.nodes[a].ver - c.nodes[b].ver).slice(0, R);
      else { const fast = shuffle(live.filter(i => c.nodes[i].state === 'up'), c.rand), slow = shuffle(live.filter(i => c.nodes[i].state === 'slow'), c.rand); pick = fast.concat(slow).slice(0, R); }
      const ver = Math.max(...pick.map(i => c.nodes[i].ver));
      // read repair: bring contacted replicas up to the version seen
      c.lastR = pick;
      return { ok: true, contacted: pick, ver, stale: ver < c.latest };
    };
    c.readRepair = (res) => { if (res.ok) for (const i of res.contacted) c.nodes[i].ver = Math.max(c.nodes[i].ver, res.ver); };
    c.propagate = () => { for (const n of c.nodes) if (n.state !== 'down') n.ver = Math.max(n.ver, c.latest); };
    c.setState = (i, st) => {
      const was = c.nodes[i].state; c.nodes[i].state = st;
      let handed = 0;
      if (was === 'down' && st !== 'down') for (const sp of c.spares) if (sp.hintFor === i) { c.nodes[i].ver = Math.max(c.nodes[i].ver, sp.ver); sp.hintFor = -1; handed++; }
      return handed;
    };
    return c;
  }

  SDH.registerViz('quorum-rw', {
    title: 'Quorum reads and writes (N, W, R)',
    description: 'Tune N, W and R, fail or slow some replicas, and see when a read is guaranteed to overlap the latest write, when it goes stale, and when it becomes unavailable.',
    learn: [
      'If R + W > N, every read set must share at least one replica with the last write set, so a read sees the latest value; if R + W <= N a stale read is possible.',
      'Raising W or R buys consistency but lowers availability: writes need W live replicas and reads need R, so you tolerate only N-W write failures and N-R read failures.',
      'Sloppy quorum plus hinted handoff keeps writes available during failures but breaks the overlap guarantee: reads can be stale until the hint is delivered.',
    ],
    _test: { staleProb, makeCluster, choose },
    mount(el, kit) {
      const { h } = kit;
      if (!document.getElementById('v-qr-css')) {
        document.head.appendChild(h('style', { id: 'v-qr-css' }, `
        .v-qr .nodes{display:flex;flex-wrap:wrap;gap:10px;margin:10px 0}
        .v-qr .nd{font:inherit;color:var(--text);background:var(--node-fill);border:2px solid var(--good);border-radius:10px;padding:8px 12px;min-width:92px;text-align:center;cursor:pointer;position:relative}
        .v-qr .nd:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
        .v-qr .nd b{display:block;font-size:20px;font-variant-numeric:tabular-nums}
        .v-qr .nd small{color:var(--muted);font-size:11px;display:block}
        .v-qr .nd.slow{border-color:var(--warn)} .v-qr .nd.down{border-color:var(--bad);opacity:.55}
        .v-qr .nd.stale b{color:var(--warn)}
        .v-qr .nd.spare{border-style:dashed}
        .v-qr .tag{position:absolute;top:-9px;right:6px;font-size:10px;padding:0 5px;border-radius:6px;background:var(--accent);color:#fff}
        .v-qr .tag.r{background:var(--accent-2);right:auto;left:6px}
        .v-qr .banner{padding:8px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);font-size:13px;margin:6px 0}
        .v-qr .banner.good{border-color:var(--good)} .v-qr .banner.bad{border-color:var(--bad)}
        .v-qr .badges{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0} .v-qr .pill{font-size:12px;padding:3px 10px;border-radius:20px;border:1px solid var(--border)}
        .v-qr .pill.good{color:var(--good);border-color:var(--good)} .v-qr .pill.bad{color:var(--bad);border-color:var(--bad)}`));
      }
      el.classList.add('v-qr');
      let N = 5, W = 3, R = 3, sloppy = false, repair = false, seed = 11, rand = kit.rng(seed), c = makeCluster(N, rand), verdict = '', staleCount = 0, reads = 0;
      const lg = kit.log(6);

      const sN = kit.slider('N (replicas)', { min: 3, max: 7, value: N, onInput: v => { N = v; W = Math.min(W, N); R = Math.min(R, N); sW.set(W); sR.set(R); sW.querySelector('input').max = N; sR.querySelector('input').max = N; fresh(); } });
      const sW = kit.slider('W (write acks)', { min: 1, max: N, value: W, onInput: v => { W = v; render(); } });
      const sR = kit.slider('R (read replicas)', { min: 1, max: N, value: R, onInput: v => { R = v; render(); } });
      const presets = kit.select('Preset', [['', 'Choose preset...'], ['maj', 'Majority (W=R=floor(N/2)+1)'], ['fastw', 'Fast writes (W=1, R=N)'], ['fastr', 'Fast reads (W=N, R=1)'], ['weak', 'Weak (W=1, R=1)']], v => {
        if (v === 'maj') { W = R = Math.floor(N / 2) + 1; } else if (v === 'fastw') { W = 1; R = N; } else if (v === 'fastr') { W = N; R = 1; } else if (v === 'weak') { W = R = 1; }
        sW.set(W); sR.set(R); render();
      }, '');
      const sloppyT = kit.toggle('Sloppy quorum + hinted handoff (2 stand-in nodes)', v => { sloppy = v; render(); });
      const repairT = kit.toggle('Read repair (readers fix stale replicas they contact)', v => { repair = v; });
      const bW = kit.button('Write', () => {
        const r = c.write(W, sloppy);
        if (r.ok) { lg.add(`WRITE v${r.ver} OK: ${r.acks}/${W} acks` + (r.spareUsed.length ? ` (${r.spareUsed.length} via stand-in, hinted)` : ''), 'good'); verdict = `Write v${r.ver} committed on ${r.acks} node(s). The rest of the replicas are still behind until replication catches up.`; }
        else { lg.add(`WRITE FAILED: only ${r.acks} of ${W} acks (unavailable)`, 'bad'); verdict = `Write rejected: needs ${W} acks but only ${r.acks} reachable. Lower W or bring nodes up. (Partial copies may linger on reachable replicas.)`; }
        render();
      }, { kind: 'primary' });
      const doRead = worst => () => {
        const r = c.read(R, worst);
        if (!r.ok) { lg.add(`READ FAILED: fewer than ${R} live replicas`, 'bad'); verdict = `Read rejected: needs ${R} replicas but too many are down.`; return render(); }
        reads++; if (r.stale) staleCount++;
        lg.add(`READ ${worst ? '(worst-case set) ' : ''}-> v${r.ver} ${r.stale ? 'STALE, latest is v' + c.latest : 'fresh'}`, r.stale ? 'bad' : 'good');
        verdict = r.stale ? `Stale! None of the ${R} replicas you asked had v${c.latest}. ` + (R + W > N && !sloppy ? '' : (R + W <= N ? `R+W=${R + W} <= N=${N}, so disjoint sets were possible.` : 'Sloppy quorum wrote to stand-ins outside the read set.')) : `Fresh: at least one of the ${R} replicas held v${r.ver}.`;
        if (repair) c.readRepair(r); render();
      };
      const bR = kit.button('Read (random set)', doRead(false)), bRW = kit.button('Read (worst-case set)', doRead(true));
      const bProp = kit.button('Let replication catch up', () => { c.propagate(); lg.add('Anti-entropy: all live replicas now have latest'); verdict = 'Live replicas synced. Down nodes are still behind.'; render(); });
      const bRnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; rand = kit.rng(seed); c.rand = rand; verdict = 'New random replica choices.'; render(); });
      const bReset = kit.button('Reset', () => { N = 5; W = 3; R = 3; sN.set(5); sW.set(3); sR.set(3); sW.querySelector('input').max = 5; sR.querySelector('input').max = 5; sloppyT.querySelector('input').checked = false; sloppy = false; rand = kit.rng(11); fresh(); });
      function fresh() { c = makeCluster(N, rand); lg.clear(); staleCount = reads = 0; verdict = 'Fresh cluster.'; render(); }

      const nodesEl = h('div', { class: 'nodes' }), spareEl = h('div', { class: 'nodes' });
      const banner = h('div', { class: 'banner', 'aria-live': 'polite' }), badges = h('div', { class: 'badges' }), note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const stStale = kit.stat('Stale reads', '0'), stP = kit.stat('P(stale) random read right after write', '-');

      const cycle = i => () => {
        const n = c.nodes[i], nx = n.state === 'up' ? 'slow' : n.state === 'slow' ? 'down' : 'up';
        const handed = c.setState(i, nx);
        lg.add(`Node ${i + 1} -> ${nx}` + (handed ? ` (hinted handoff delivered ${handed} hint(s))` : ''), nx === 'up' ? 'good' : nx === 'down' ? 'bad' : 'warn');
        render();
      };
      function render() {
        nodesEl.textContent = ''; spareEl.textContent = '';
        c.nodes.forEach((n, i) => {
          const b = h('button', { type: 'button', class: 'nd ' + n.state + (n.ver < c.latest ? ' stale' : ''), onClick: cycle(i), title: 'Click to cycle up, slow, down', 'aria-label': `Node ${i + 1}, ${n.state}, version ${n.ver}. Activate to change state.` },
            h('small', {}, 'Node ' + (i + 1)), h('b', {}, 'v' + n.ver), h('small', {}, n.state === 'up' ? 'up' : n.state === 'slow' ? 'slow (last to ack)' : 'DOWN'));
          if (c.lastW.includes(i)) b.append(h('span', { class: 'tag' }, 'W'));
          if (c.lastR.includes(i)) b.append(h('span', { class: 'tag r' }, 'R'));
          nodesEl.append(b);
        });
        if (sloppy) c.spares.forEach((sp, k) => spareEl.append(h('div', { class: 'nd spare', 'aria-label': 'Stand-in node ' + (k + 1) }, h('small', {}, 'Stand-in ' + (k + 1)), h('b', {}, 'v' + sp.ver), h('small', {}, sp.hintFor >= 0 ? 'hint for node ' + (sp.hintFor + 1) : 'no hint'))));
        const over = R + W - N;
        banner.className = 'banner ' + (over > 0 && !sloppy ? 'good' : 'bad');
        banner.textContent = over > 0
          ? `R + W = ${R + W} > N = ${N}: any read set and write set share at least ${over} node(s)` + (sloppy ? ', BUT sloppy quorum can place writes on stand-ins outside that overlap.' : ', so reads see the latest committed write.')
          : `R + W = ${R + W} <= N = ${N}: a read set can miss every node that has the latest write. Stale reads are possible.`;
        const up = c.upCount();
        const wOk = up >= W || (sloppy && up + 2 >= W), rOk = up >= R;
        badges.textContent = '';
        badges.append(h('span', { class: 'pill ' + (wOk ? 'good' : 'bad') }, 'writes ' + (wOk ? 'available' : 'UNAVAILABLE') + ` (tolerates ${N - W} down)`),
          h('span', { class: 'pill ' + (rOk ? 'good' : 'bad') }, 'reads ' + (rOk ? 'available' : 'UNAVAILABLE') + ` (tolerates ${N - R} down)`),
          h('span', { class: 'pill' }, `${up}/${N} replicas reachable`));
        stStale.set(staleCount + ' / ' + reads); stP.set((staleProb(N, W, R) * 100).toFixed(0) + '%');
        note.textContent = verdict;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Click a node to cycle up / slow / down, then Write and Read. Use "worst-case set" to prove whether R+W>N really guarantees overlap.'),
        kit.panel(sN, sW, sR, presets), kit.panel(sloppyT, repairT),
        banner, badges, nodesEl, spareEl,
        kit.panel(bW, bR, bRW, bProp, bRnd, bReset), note,
        h('div', { class: 'row' }, stStale, stP), lg);
      fresh();
    },
  });
})();
