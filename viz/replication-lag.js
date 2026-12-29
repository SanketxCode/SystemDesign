/* Replication lag: leader + 2 followers, stale reads, read-your-writes, monotonic reads, sync vs async. */
(function () {
  const CLIENT_LEG = 5;       // ms client <-> leader
  const RYW_WINDOW = 1000;    // ms: after own write, read from leader (when RYW enabled)

  // Pure model (exported for tests)
  function makeSim(cfg) {
    const sim = {
      cfg, t: 0, ver: 0, nodes: [{ name: 'Leader', ver: 0, alive: true }, { name: 'Follower 1', ver: 0, alive: true }, { name: 'Follower 2', ver: 0, alive: true }],
      pending: [], ackedVer: 0, lastWriteVer: 0, lastWriteAt: -1e9, lastSeen: 0, rr: 0,
      stats: { reads: 0, stale: 0, ryw: 0, mono: 0, writes: 0, lastAck: null, copies: null, lost: 0 }, crashed: false, lastRoute: null,
    };
    sim.advance = (dt) => {
      sim.t += dt;
      sim.pending = sim.pending.filter(p => { if (p.arrive <= sim.t) { if (sim.nodes[p.to].alive) sim.nodes[p.to].ver = Math.max(sim.nodes[p.to].ver, p.ver); return false; } return true; });
    };
    sim.write = () => {
      if (sim.crashed) return null;
      const c = sim.cfg, v = ++sim.ver, L = [c.lag1, c.lag2];
      sim.nodes[0].ver = v; sim.stats.writes++;
      sim.pending.push({ to: 1, ver: v, sent: sim.t, arrive: sim.t + L[0] }, { to: 2, ver: v, sent: sim.t, arrive: sim.t + L[1] });
      let wait = 0;
      if (c.mode === 'semi') wait = Math.min(L[0], L[1]); else if (c.mode === 'sync') wait = Math.max(L[0], L[1]);
      const lat = CLIENT_LEG + wait;
      sim.advance(lat);
      sim.ackedVer = v; sim.lastWriteVer = v; sim.lastWriteAt = sim.t; sim.stats.lastAck = lat;
      sim.stats.copies = sim.nodes.filter(n => n.ver >= v).length;
      return { ver: v, latency: lat, copies: sim.stats.copies };
    };
    sim.route = () => {
      const c = sim.cfg;
      if (c.readFrom === 'leader') return 0;
      if (c.ryw && sim.t - sim.lastWriteAt < RYW_WINDOW) return 0;
      let target;
      if (c.readFrom === 'f1') target = 1; else if (c.readFrom === 'f2') target = 2;
      else target = c.mono ? (sim.stickyF || (sim.stickyF = 1)) : (1 + (sim.rr++ % 2));
      return target;
    };
    sim.read = () => {
      let idx = sim.route(); if (!sim.nodes[idx].alive) idx = sim.newLeader; const n = sim.nodes[idx];
      sim.advance(CLIENT_LEG);
      const got = n.ver, st = sim.stats; st.reads++;
      const res = { node: idx, ver: got, stale: got < sim.ver, ryw: false, mono: false };
      if (res.stale) st.stale++;
      if (sim.lastWriteVer && got < sim.lastWriteVer) { res.ryw = true; st.ryw++; }
      if (got < sim.lastSeen) { res.mono = true; st.mono++; }
      sim.lastSeen = Math.max(sim.lastSeen, got);
      return res;
    };
    sim.crash = () => {
      if (sim.crashed) return null;
      sim.crashed = true; sim.nodes[0].alive = false;
      sim.pending = sim.pending.filter(p => false);      // in-flight replication from the dead leader is gone
      const best = sim.nodes[1].ver >= sim.nodes[2].ver ? 1 : 2, nv = sim.nodes[best].ver;
      const lost = Math.max(0, sim.ackedVer - nv);
      sim.stats.lost = lost; sim.newLeader = best; sim.newVer = nv;
      return { best, nv, lost };
    };
    return sim;
  }

  SDH.registerViz('replication-lag', {
    title: 'Replication lag and stale reads',
    description: 'Write to the leader, read from a follower, and watch read-your-writes and monotonic-read violations appear as lag grows. Compare async, semi-sync and sync replication.',
    learn: [
      'In async replication the write is acknowledged before followers have it, so an immediate read from a follower returns old data (a read-your-writes violation).',
      'Alternating reads between followers with different lag can show you a newer value and then an older one: a monotonic-reads violation, fixed by pinning a user to one replica.',
      'Sync replication removes staleness and data loss but your write latency becomes the slowest follower; semi-sync waits for just one, a common compromise. Crash the leader to see async lose acknowledged writes.',
    ],
    _test: { makeSim },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-rl-css')) {
        document.head.appendChild(h('style', { id: 'v-rl-css' }, `
        .v-rl .stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
        .v-rl .stats .sdh-stat{min-width:100px}
        .v-rl .bad .sdh-stat-v{color:var(--bad-t)} .v-rl .okv .sdh-stat-v{color:var(--good-t)}
        .v-rl .cols{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}
        .v-rl .cols>div{flex:1 1 280px;min-width:0}`));
      }
      el.classList.add('v-rl');
      const cfg = { lag1: 400, lag2: 120, mode: 'async', readFrom: 'alt', ryw: false, mono: false };
      let sim = makeSim(cfg), verdict = 'Nothing yet. Click "Write then read now".';
      const lg = kit.log(7);

      const l1 = kit.slider('Follower 1 lag', { min: 0, max: 800, step: 10, value: cfg.lag1, fmt: v => v + 'ms', onInput: v => { cfg.lag1 = v; render(); } });
      const l2 = kit.slider('Follower 2 lag', { min: 0, max: 800, step: 10, value: cfg.lag2, fmt: v => v + 'ms', onInput: v => { cfg.lag2 = v; render(); } });
      const modeSel = kit.select('Replication', [['async', 'Async'], ['semi', 'Semi-sync (1 follower)'], ['sync', 'Sync (all followers)']], v => { cfg.mode = v; render(); }, 'async');
      const readSel = kit.select('Client reads from', [['alt', 'Followers, alternating'], ['f1', 'Follower 1'], ['f2', 'Follower 2'], ['leader', 'Leader']], v => { cfg.readFrom = v; render(); }, 'alt');
      const rywT = kit.toggle('Read-your-writes (read leader for 1s after a write)', v => { cfg.ryw = v; render(); });
      const monoT = kit.toggle('Monotonic reads (pin to one follower)', v => { cfg.mono = v; render(); });

      const log = (t, k) => lg.add(`t=${sim.t}ms  ${t}`, k);
      const doWrite = () => {
        const r = sim.write(); if (!r) { verdict = 'Leader is down. Reset to try again.'; return render(); }
        log(`WRITE x=v${r.ver} acked after ${r.latency}ms, ${r.copies}/3 copies durable`, r.copies === 1 ? 'warn' : 'good');
        verdict = `Write v${r.ver} acknowledged in ${r.latency}ms with ${r.copies} of 3 copies.`;
      };
      const doRead = () => {
        const r = sim.read(), nm = sim.nodes[r.node].name;
        if (r.ryw) { log(`READ ${nm}: x=v${r.ver} but I wrote v${sim.lastWriteVer}. READ-YOUR-WRITES VIOLATION`, 'bad'); verdict = `Stale: you wrote v${sim.lastWriteVer} but ${nm} returned v${r.ver}.`; }
        else if (r.mono) { log(`READ ${nm}: x=v${r.ver} after having seen v${sim.lastSeen}. MONOTONIC VIOLATION (time went backwards)`, 'bad'); verdict = `Time travel: earlier you saw a newer version than v${r.ver}.`; }
        else if (r.stale) { log(`READ ${nm}: x=v${r.ver} (stale, latest is v${sim.ver}) but not your own write`, 'warn'); verdict = `${nm} is behind (v${r.ver} vs v${sim.ver}), though not a violation of your own write.`; }
        else { log(`READ ${nm}: x=v${r.ver} (fresh)`, 'good'); verdict = `${nm} returned the latest value v${r.ver}.`; }
      };
      const step = ms => () => { sim.advance(ms); log(`+${ms}ms: replication catches up`); verdict = 'Time advanced ' + ms + 'ms.'; render(); };
      const bWR = kit.button('Write then read now', () => { doWrite(); if (!sim.crashed) doRead(); render(); }, { kind: 'primary' });
      const bW = kit.button('Write', () => { doWrite(); render(); });
      const bR = kit.button('Read', () => { doRead(); render(); });
      const b50 = kit.button('+50ms', step(50)), b300 = kit.button('+300ms', step(300));
      const bCrash = kit.button('Crash leader', () => {
        const r = sim.crash(); if (!r) return;
        log(`LEADER CRASH. Follower ${r.best} promoted at v${r.nv}. ${r.lost} acknowledged write(s) LOST`, r.lost ? 'bad' : 'good');
        verdict = r.lost ? `Failover lost ${r.lost} acknowledged write(s): the client was told "saved" but no surviving replica had it.` : 'Failover lost nothing: a surviving replica had every acknowledged write.';
        render();
      }, { kind: 'danger' });
      const bReset = kit.button('Reset', () => { sim = makeSim(cfg); lg.clear(); verdict = 'Reset.'; render(); });

      const stReads = kit.stat('Stale reads', '0'), stRyw = kit.stat('Read-your-writes violations', '0'), stMono = kit.stat('Monotonic violations', '0');
      const stLat = kit.stat('Last write latency', '-'), stCopies = kit.stat('Copies when acked', '-'), stLost = kit.stat('Acked writes lost', '0');
      const stats = h('div', { class: 'stats' }, stReads, stRyw, stMono, stLat, stCopies, stLost);
      const note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const svg = kit.svg(640, 270, { 'aria-label': 'Client, leader and two followers with replication messages in flight' });
      const pos = [{ x: 270, y: 135 }, { x: 540, y: 50 }, { x: 540, y: 220 }];

      function render() {
        svg.textContent = '';
        const cl = { x: 70, y: 135 };
        const nodeBox = (x, y, n, i) => {
          const behind = sim.ver - n.ver, color = !n.alive ? 'var(--bad)' : behind > 0 ? 'var(--warn)' : 'var(--good)';
          const g = s('g');
          g.append(s('rect', { x: x - 62, y: y - 30, width: 124, height: 60, rx: 10, fill: 'var(--node-fill)', stroke: color, 'stroke-width': 2, opacity: n.alive ? 1 : .5 }),
            s('text', { x, y: y - 10, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)' }, n.name + (sim.crashed && sim.newLeader === i ? ' (new leader)' : '')),
            s('text', { x, y: y + 11, 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 700, fill: 'var(--text)' }, n.alive ? 'x = v' + n.ver : 'DOWN'));
          if (n.alive && behind > 0) g.append(s('text', { x, y: y + 25, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--warn)' }, behind + ' behind'));
          svg.append(g);
        };
        // links
        const link = (a, b, dash, col) => svg.append(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: col || 'var(--border)', 'stroke-width': 2, 'stroke-dasharray': dash || null }));
        link(cl, { x: pos[0].x - 62, y: pos[0].y }, null, 'var(--accent)');
        [1, 2].forEach(i => link({ x: pos[0].x + 62, y: pos[0].y + (i === 1 ? -12 : 12) }, { x: pos[i].x - 62, y: pos[i].y + (i === 1 ? 12 : -12) }, null, 'var(--accent-2)'));
        // read path hint
        const rt = sim.route ? (cfg.readFrom === 'leader' ? 0 : cfg.readFrom === 'f1' ? 1 : cfg.readFrom === 'f2' ? 2 : -1) : -1;
        if (rt >= 1) svg.append(s('path', { d: `M${cl.x + 30} ${cl.y + (rt === 1 ? -25 : 25)}Q${(cl.x + pos[rt].x) / 2} ${rt === 1 ? -20 : 290} ${pos[rt].x - 62} ${pos[rt].y}`, fill: 'none', stroke: 'var(--muted)', 'stroke-dasharray': '4 4' }));
        // packets
        for (const p of sim.pending) {
          const f = Math.min(1, Math.max(0, (sim.t - p.sent) / Math.max(1, p.arrive - p.sent)));
          const a = { x: pos[0].x + 62, y: pos[0].y + (p.to === 1 ? -12 : 12) }, b = { x: pos[p.to].x - 62, y: pos[p.to].y + (p.to === 1 ? 12 : -12) };
          const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
          svg.append(s('circle', { cx: x, cy: y, r: 8, fill: 'var(--accent-2)' }), s('text', { x, y: y + 3.5, 'text-anchor': 'middle', 'font-size': 9, fill: 'var(--bg)', 'font-weight': 700 }, 'v' + p.ver));
        }
        svg.append(s('rect', { x: cl.x - 44, y: cl.y - 30, width: 88, height: 60, rx: 10, fill: 'var(--node-fill)', stroke: 'var(--accent)', 'stroke-width': 2 }),
          s('text', { x: cl.x, y: cl.y - 8, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)' }, 'Client'),
          s('text', { x: cl.x, y: cl.y + 8, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--text)' }, 'wrote v' + sim.lastWriteVer),
          s('text', { x: cl.x, y: cl.y + 22, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--text)' }, 'saw v' + sim.lastSeen));
        sim.nodes.forEach((n, i) => nodeBox(pos[i].x, pos[i].y, n, i));
        svg.append(s('text', { x: 405, y: 100, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)', transform: 'rotate(-20 405 100)' }, 'lag ' + cfg.lag1 + 'ms'),
          s('text', { x: 405, y: 182, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)', transform: 'rotate(20 405 182)' }, 'lag ' + cfg.lag2 + 'ms'),
          s('text', { x: 6, y: 262, 'font-size': 11, fill: 'var(--muted)' }, 'clock t = ' + sim.t + 'ms   (' + (cfg.mode === 'async' ? 'async: ack after leader only' : cfg.mode === 'semi' ? 'semi-sync: ack after fastest follower' : 'sync: ack after all followers') + ')'));
        const st = sim.stats;
        stReads.set(st.stale + ' / ' + st.reads); stRyw.set(st.ryw); stMono.set(st.mono);
        stLat.set(st.lastAck == null ? '-' : st.lastAck + 'ms'); stCopies.set(st.copies == null ? '-' : st.copies + ' / 3'); stLost.set(st.lost);
        stRyw.className = 'sdh-stat' + (st.ryw ? ' bad' : ''); stMono.className = 'sdh-stat' + (st.mono ? ' bad' : ''); stLost.className = 'sdh-stat' + (st.lost ? ' bad' : '');
        stRyw.style.cssText = st.ryw ? 'border-color:var(--bad)' : ''; stMono.style.cssText = st.mono ? 'border-color:var(--bad)' : ''; stLost.style.cssText = st.lost ? 'border-color:var(--bad)' : '';
        note.textContent = verdict;
        [bWR, bW, bR].forEach(b => { b.disabled = sim.crashed && b !== bR; }); bCrash.disabled = sim.crashed;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Press "Write then read now" with async replication and a lagging follower, then turn on read-your-writes or sync mode and try again.'),
        kit.panel(l1, l2, modeSel, readSel), kit.panel(rywT, monoT),
        kit.panel(bWR, bW, bR, b50, b300, bCrash, bReset), note,
        h('div', { class: 'cols' }, h('div', {}, svg), h('div', {}, stats, lg)));
      render();
    },
  });
})();
