/* Queue vs pub/sub vs consumer groups. Self-contained simulator. */
SDH.registerViz('pubsub-fanout', {
  title: 'Queue vs pub/sub vs consumer groups',
  description: 'One publisher, several consumers. Switch the delivery model and see who receives which message, what a slow subscriber does, and when ordering or replay survive.',
  learn: [
    'A queue delivers each message to exactly one of the competing consumers (work sharing); pub/sub delivers a copy to every subscription (fan-out); consumer groups do both: copies across groups, competition inside a group.',
    'A slow subscriber in pub/sub only hurts itself (its own backlog grows). In a queue the other consumers absorb the work, but competing consumers break global ordering.',
    'Turning ordering on pins each message type to one consumer so per-type order holds, at the cost of balance: a slow consumer cannot be helped by its peers.',
    'A late subscriber sees history only if the broker retains a log (Kafka-style replay). A classic queue or fire-and-forget topic deletes messages once delivered.',
    'Filtering at the subscription saves the consumer work: its backlog and delivery count drop, but the publisher is unchanged.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, stat, log, loop, rng } = kit;
      if (!document.getElementById('ps-css')) {
        const st = document.createElement('style'); st.id = 'ps-css';
        st.textContent = `.ps-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.ps-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.ps-svg text{font-family:var(--font)}.ps-leg{font-size:12px;color:var(--muted);display:flex;gap:12px;flex-wrap:wrap;margin:4px 0}.ps-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}`;
        document.head.appendChild(st);
      }
      const TYPES = ['order', 'payment', 'email'];
      const TCOL = [kit.palette[0], kit.palette[2], kit.palette[1]];
      let seed = 3, rand = rng(seed);
      let mode = 'pubsub', rate = 1, slow = false, filt = false, order = false, retain = false;
      let subs, cons, log0, seq, tickN, pubd, deliv, ooo, nLate, enq;
      const rm = kit.prefersReducedMotion();
      let playing = !rm, acc = 0;

      function build() {
        cons = [0, 1, 2].map(i => ({ name: 'S' + (i + 1), done: [], last: {}, n: 0 }));
        const mk = (name, ids) => ({ name, cons: ids, q: [], filter: null });
        if (mode === 'queue') subs = [mk('work-queue', [0, 1, 2])];
        else if (mode === 'pubsub') subs = [mk('sub-1', [0]), mk('sub-2', [1]), mk('sub-3', [2])];
        else subs = [mk('group-A', [0, 1]), mk('group-B', [2])];
        applyFilter();
      }
      function applyFilter() { subs.forEach(sb => { sb.filter = null; }); if (filt && mode !== 'queue') { const sb = subs.find(x => x.cons.includes(2)); if (sb) sb.filter = 'payment'; } }
      function reset(ns) {
        if (ns != null) seed = ns; rand = rng(seed);
        seq = 0; tickN = 0; enq = 0; pubd = 0; deliv = 0; ooo = 0; nLate = 0; log0 = [];
        build(); lg.clear();
        lg.add({ queue: 'Queue: consumers S1-S3 compete for one shared backlog.', pubsub: 'Pub/sub: every subscription gets its own copy of every message.', groups: 'Consumer groups: group-A (S1,S2) shares one copy, group-B (S3) gets another copy.' }[mode]);
        render();
      }
      function publish() {
        seq++; const ti = Math.floor(rand() * 3), m = { id: seq, t: ti }; pubd++;
        if (retain) log0.push(m);
        subs.forEach(sb => { if (sb.filter && sb.filter !== TYPES[ti]) return; sb.q.push(m); enq++; });
      }
      function tick() {
        tickN++;
        for (let i = 0; i < rate; i++) publish();
        subs.forEach(sb => {
          sb.cons.forEach((ci, idx) => {
            const c = cons[ci]; if (!c) return;
            if (slow && ci === 0 && tickN % 3 !== 0) return;
            let at = -1;
            if (order && sb.cons.length > 1) at = sb.q.findIndex(m => m.t % sb.cons.length === idx);
            else at = sb.q.length ? 0 : -1;
            if (at < 0) return;
            const m = sb.q.splice(at, 1)[0]; c.n++; deliv++;
            const prev = sb.last ? sb.last[m.t] : 0; sb.last = sb.last || {};
            if (prev && m.id < prev) ooo++; sb.last[m.t] = Math.max(prev || 0, m.id);
            c.done.push({ id: m.id, t: m.t }); if (c.done.length > 6) c.done.shift();
          });
        });
        render();
      }
      function addLate() {
        const ci = cons.length; if (ci >= 5) { lg.add('Max 5 consumers in this demo.', 'warn'); return; }
        cons.push({ name: 'S' + (ci + 1), done: [], last: {}, n: 0 }); nLate++;
        if (mode === 'queue') { subs[0].cons.push(ci); lg.add('S' + (ci + 1) + ' joins the queue: gets only messages still waiting. Past messages were already consumed and deleted.', 'warn'); }
        else {
          const sb = { name: (mode === 'pubsub' ? 'sub-' : 'group-') + (mode === 'pubsub' ? subs.length + 1 : String.fromCharCode(65 + subs.length)), cons: [ci], q: [], filter: null };
          if (retain) { sb.q = log0.slice(); lg.add('S' + (ci + 1) + ' subscribes and REPLAYS ' + log0.length + ' retained messages from offset 0.', 'good'); }
          else lg.add('S' + (ci + 1) + ' subscribes: sees only NEW messages. History is gone (no retention).', 'warn');
          subs.push(sb);
        }
        render();
      }

      const hint = h('p', { class: 'ps-hint' }, 'Pick a delivery model, then turn on slow subscriber, ordering, filtering or retention and watch each backlog and the counters.');
      const sel = select('Model', [['queue', 'Queue (competing consumers)'], ['pubsub', 'Pub/sub (copy per subscriber)'], ['groups', 'Consumer groups']], v => { mode = v; reset(); }, mode);
      const sRate = slider('Publish rate/tick', { min: 0, max: 4, value: rate, onInput: v => { rate = v; } });
      const tSlow = toggle('S1 is slow (1/3 speed)', v => { slow = v; lg.add(v ? 'S1 now processes 1 message per 3 ticks.' : 'S1 back to full speed.', v ? 'warn' : ''); }, false);
      const tOrd = toggle('Preserve per-type order', v => { order = v; lg.add(v ? 'Messages of one type are pinned to one consumer in a group: order holds, balance suffers.' : 'Any consumer may take any message.'); }, false);
      const tFil = toggle('S3 filters: payment only', v => { filt = v; applyFilter(); lg.add(mode === 'queue' ? 'A queue has no per-consumer filter: ignored here.' : v ? 'S3 subscription now only receives "payment" messages.' : 'Filter removed.'); }, false);
      const tRet = toggle('Retain log (replay)', v => { retain = v; if (v) log0 = []; lg.add(v ? 'Broker now retains messages published from now on.' : 'Retention off.'); }, false);
      const bLate = button('Add late subscriber', addLate);
      const bPlay = button(playing ? 'Pause' : 'Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step', tick);
      const bReset = button('Reset', () => { reset(3); });
      const bRand = button('Randomize', () => reset((Math.random() * 1e6) | 0));
      const view = svg(960, 400, { class: 'ps-svg', 'aria-label': 'Publisher, broker and subscriptions' });
      const stP = stat('Published'), stD = stat('Deliveries'), stF = stat('Copies per msg'), stO = stat('Out-of-order'), stB = stat('Total backlog');
      const lg = log(5);
      const legend = h('div', { class: 'ps-leg' }, TYPES.map((t, i) => h('span', {}, h('i', { style: { background: TCOL[i] } }), t)));
      el.append(hint, h('div', { class: 'sdh-controls' }, sel, sRate, bLate), h('div', { class: 'sdh-controls' }, tSlow, tOrd, tFil, tRet),
        h('div', { class: 'sdh-controls' }, bPlay, bStep, bReset, bRand), legend, view, h('div', { class: 'ps-stats' }, stP, stD, stF, stO, stB), lg);

      function render() {
        if (!subs) return;
        const g = [];
        g.push(s('rect', { x: 12, y: 150, width: 110, height: 70, rx: 10, fill: 'var(--node-fill)', stroke: 'var(--accent)' }));
        g.push(s('text', { x: 67, y: 178, 'text-anchor': 'middle', fill: 'var(--text)', 'font-size': 13, 'font-weight': 600 }, 'Publisher'));
        g.push(s('text', { x: 67, y: 198, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 11 }, rate + ' msg/tick'));
        g.push(s('rect', { x: 170, y: 120, width: 110, height: 130, rx: 10, fill: 'var(--surface-2)', stroke: 'var(--border)' }));
        g.push(s('text', { x: 225, y: 160, 'text-anchor': 'middle', fill: 'var(--text)', 'font-size': 13, 'font-weight': 600 }, mode === 'queue' ? 'Queue' : 'Topic'));
        g.push(s('text', { x: 225, y: 180, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 11 }, mode === 'queue' ? 'delete on ack' : retain ? 'log retained: ' + log0.length : 'no retention'));
        g.push(s('text', { x: 225, y: 200, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 11 }, mode === 'queue' ? '1 copy total' : subs.length + ' copies'));
        g.push(s('line', { x1: 122, x2: 170, y1: 185, y2: 185, stroke: 'var(--accent)', 'stroke-width': 2 }));
        let y = 14; const cw = 20;
        subs.forEach((sb, si) => {
          const hh = Math.max(64, sb.cons.length * 34 + 8), cy = y + hh / 2;
          g.push(s('path', { d: `M280,185 C320,185 310,${cy} 340,${cy}`, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.8, opacity: 0.8 }));
          g.push(s('rect', { x: 340, y, width: 610, height: hh, rx: 10, fill: 'var(--surface-2)', stroke: 'var(--border)' }));
          g.push(s('text', { x: 350, y: y + 16, fill: 'var(--text)', 'font-size': 12, 'font-weight': 600 }, sb.name + (sb.filter ? '  (filter: ' + sb.filter + ')' : '')));
          g.push(s('text', { x: 350, y: y + hh - 8, fill: sb.q.length > 12 ? 'var(--warn)' : 'var(--muted)', 'font-size': 11 }, 'backlog ' + sb.q.length));
          const shown = sb.q.slice(0, 15);
          shown.forEach((m, i) => g.push(s('rect', { x: 350 + i * (cw + 3), y: y + 22, width: cw, height: cw, rx: 4, fill: TCOL[m.t] })));
          shown.forEach((m, i) => g.push(s('text', { x: 350 + i * (cw + 3) + cw / 2, y: y + 36, 'text-anchor': 'middle', 'font-size': 9, fill: 'var(--bg)', 'font-weight': 700 }, m.id)));
          if (sb.q.length > 15) g.push(s('text', { x: 350 + 15 * (cw + 3) + 2, y: y + 37, fill: 'var(--warn)', 'font-size': 11 }, '+' + (sb.q.length - 15)));
          sb.cons.forEach((ci, k) => {
            const c = cons[ci], cyy = y + 6 + k * 34, isSlow = slow && ci === 0;
            g.push(s('rect', { x: 750, y: cyy, width: 190, height: 30, rx: 7, fill: 'var(--node-fill)', stroke: isSlow ? 'var(--warn)' : 'var(--accent-2)' }));
            g.push(s('text', { x: 758, y: cyy + 13, fill: 'var(--text)', 'font-size': 11, 'font-weight': 600 }, c.name + (isSlow ? ' (slow)' : '') + '  done ' + c.n));
            c.done.slice(-5).forEach((m, i) => g.push(s('rect', { x: 758 + i * 16, y: cyy + 17, width: 13, height: 9, rx: 2, fill: TCOL[m.t] })));
          });
          y += hh + 10;
        });
        view.replaceChildren(...g);
        const back = subs.reduce((a, sb) => a + sb.q.length, 0);
        stP.set(pubd); stD.set(deliv); stF.set(pubd ? (enq / pubd).toFixed(1) : '-'); stO.set(ooo); stB.set(back);
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc >= 600) { acc -= 600; tick(); } });
      reset(3); if (playing) lp.start();
      if (rm) lg.add('Reduced motion: use Step to advance.');
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
