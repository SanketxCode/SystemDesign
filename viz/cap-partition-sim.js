/* CAP partition simulator: CP vs AP behaviour during a network partition, then heal and reconcile. */
(function () {
  // Pure model: nodes N1,N2 (left side) and N3 (right side). Each node holds a list of siblings [{v, ts}] (usually one).
  function makeModel() {
    const m = { mode: 'cp', policy: 'lww', partitioned: false, clock: 0, nodes: [[{ v: 'x0', ts: 0 }], [{ v: 'x0', ts: 0 }], [{ v: 'x0', ts: 0 }]], pending: { L: [], R: [] }, lost: [], accepted: 0, rejected: 0, counter: { L: 0, R: 0 }, log: [] };
    const side = s => s === 'L' ? [0, 1] : [2];
    m.majority = s => side(s).length >= 2;
    m.partition = () => { m.partitioned = true; m.pending = { L: [], R: [] }; };
    m.write = s => {
      const ids = m.partitioned ? side(s) : [0, 1, 2];
      if (m.partitioned && m.mode === 'cp' && !m.majority(s)) { m.rejected++; return { ok: false, why: 'cannot reach a majority (2 of 3), so a CP system refuses the write' }; }
      const v = s + (++m.counter[s]), ts = ++m.clock;
      for (const i of ids) m.nodes[i] = [{ v, ts }];
      if (m.partitioned) m.pending[s].push({ v, ts });
      m.accepted++;
      return { ok: true, v, ts };
    };
    m.read = s => {
      if (m.partitioned && m.mode === 'cp' && !m.majority(s)) { m.rejected++; return { ok: false, why: 'cannot confirm the latest value without a majority, so a CP system returns an error' }; }
      const nd = m.nodes[s === 'L' ? 0 : 2];
      const latest = Math.max(...m.nodes.flat().map(x => x.ts));
      return { ok: true, vals: nd.map(x => x.v), stale: Math.max(...nd.map(x => x.ts)) < latest };
    };
    m.heal = () => {
      const L = m.pending.L, R = m.pending.R; m.partitioned = false; let msg;
      if (!L.length && !R.length) msg = 'Healed. No writes during the partition, nothing to reconcile.';
      else if (!R.length || !L.length) {
        const w = (L.length ? L : R).slice(-1)[0]; for (let i = 0; i < 3; i++) m.nodes[i] = [{ v: w.v, ts: w.ts }];
        msg = `Healed. Only one side wrote, so the other side fast-forwards to ${w.v}. No conflict.`;
      } else if (m.policy === 'lww') {
        const a = L[L.length - 1], b = R[R.length - 1], win = a.ts > b.ts ? a : b, lose = win === a ? b : a;
        const lostAll = (win === a ? R : L).map(x => x.v);
        m.lost.push(...lostAll); for (let i = 0; i < 3; i++) m.nodes[i] = [{ v: win.v, ts: win.ts }];
        msg = `Healed with last-write-wins: ${win.v} (newest timestamp) wins and ${lostAll.join(', ')} is silently discarded even though the client was told it succeeded.`;
      } else {
        const a = L[L.length - 1], b = R[R.length - 1]; for (let i = 0; i < 3; i++) m.nodes[i] = [a, b].map(x => ({ v: x.v, ts: x.ts }));
        msg = `Healed with conflict detection: both ${a.v} and ${b.v} are kept as siblings. A read returns both and the app/user must merge.`;
      }
      m.pending = { L: [], R: [] };
      return msg;
    };
    m.merge = () => { const sib = m.nodes[0]; if (sib.length < 2) return false; const v = sib.map(x => x.v).join('+'), ts = ++m.clock; for (let i = 0; i < 3; i++) m.nodes[i] = [{ v, ts }]; return v; };
    return m;
  }

  SDH.registerViz('cap-partition-sim', {
    title: 'CAP theorem: partition behaviour',
    description: 'Partition a 3-node cluster, then write and read on each side under CP and AP policies, heal, and see how divergence is reconciled.',
    learn: [
      'During a partition you must choose: CP refuses requests on the minority side (consistent but unavailable); AP answers on both sides (available but divergent).',
      'Partitions are not optional in a real network, so CAP is really a choice between consistency and availability only while a partition lasts.',
      'AP systems need a reconciliation story: last-write-wins silently loses acknowledged writes, while keeping siblings preserves them but pushes the merge to the application.',
    ],
    _test: { makeModel },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-cap-css')) {
        document.head.appendChild(h('style', { id: 'v-cap-css' }, `
        .v-cap .banner{padding:8px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);font-size:13px;margin:6px 0}
        .v-cap .sides{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:8px 0}
        .v-cap .side{border:1px solid var(--border);border-radius:10px;padding:8px;background:var(--surface-2);min-width:0}
        .v-cap .side h4{margin:0 0 6px;font-size:13px}
        .v-cap .out{font:12px var(--mono);padding:6px 8px;border-radius:6px;background:var(--surface);min-height:3.4em;color:var(--muted);margin-top:6px}
        .v-cap .out.good{color:var(--good)} .v-cap .out.bad{color:var(--bad)} .v-cap .out.warn{color:var(--warn)}
        .v-cap .stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
        @media (max-width:520px){.v-cap .sides{grid-template-columns:1fr}}`));
      }
      el.classList.add('v-cap');
      let m = makeModel(); const lg = kit.log(7); let outs = { L: { t: 'No operation yet.', k: '' }, R: { t: 'No operation yet.', k: '' } }, note = '';
      const modeS = kit.select('Policy during partition', [['cp', 'CP: consistency over availability'], ['ap', 'AP: availability over consistency']], v => { m.mode = v; note = v === 'cp' ? 'CP: only the side with a majority may serve requests.' : 'AP: every side keeps serving requests, even if they diverge.'; render(); }, 'cp');
      const polS = kit.select('On heal (AP)', [['lww', 'Last-write-wins'], ['sib', 'Keep conflicting siblings']], v => { m.policy = v; render(); }, 'lww');
      const bPart = kit.button('Partition network', () => {
        if (!m.partitioned) { m.partition(); lg.add('NETWORK PARTITION: {N1,N2} | {N3}', 'bad'); note = 'Partitioned. Try writing and reading from both sides.'; }
        else { const msg = m.heal(); lg.add('HEALED: ' + msg, m.nodes[0].length > 1 || m.lost.length ? 'warn' : 'good'); note = msg; }
        render();
      }, { kind: 'primary' });
      const op = (sd, kind) => () => {
        const nm = sd === 'L' ? 'Left client (N1,N2)' : 'Right client (N3)';
        if (kind === 'w') { const r = m.write(sd); outs[sd] = r.ok ? { t: `WRITE ${r.v} acknowledged`, k: 'good' } : { t: 'WRITE REJECTED: ' + r.why, k: 'bad' }; lg.add(`${nm}: ` + outs[sd].t, r.ok ? 'good' : 'bad'); }
        else { const r = m.read(sd); outs[sd] = r.ok ? { t: `READ -> ${r.vals.length > 1 ? '[' + r.vals.join(', ') + '] CONFLICT' : r.vals[0]}${r.stale ? ' (STALE: a newer value exists on the other side)' : ''}`, k: r.vals.length > 1 || r.stale ? 'warn' : 'good' } : { t: 'READ REJECTED: ' + r.why, k: 'bad' }; lg.add(`${nm}: ` + outs[sd].t, outs[sd].k); }
        render();
      };
      const bMerge = kit.button('App merges siblings', () => { const v = m.merge(); if (v) { lg.add('Application merged siblings into ' + v, 'good'); note = 'Merged into ' + v + '.'; } render(); });
      const bRst = kit.button('Reset', () => { const mode = m.mode, pol = m.policy; m = makeModel(); m.mode = mode; m.policy = pol; lg.clear(); outs = { L: { t: 'No operation yet.', k: '' }, R: { t: 'No operation yet.', k: '' } }; note = 'Reset.'; render(); });
      const bRnd = kit.button('Randomize', () => { modeS.querySelector('select').value = Math.random() < .5 ? 'cp' : 'ap'; m.mode = modeS.get(); polS.querySelector('select').value = Math.random() < .5 ? 'lww' : 'sib'; m.policy = polS.get(); note = 'Random policy: ' + m.mode.toUpperCase() + ', ' + m.policy + '.'; render(); });

      const svg = kit.svg(640, 170, { 'aria-label': 'Three nodes with a network partition between them' });
      const banner = h('div', { class: 'banner', 'aria-live': 'polite' }), noteEl = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const outEl = { L: h('div', { class: 'out', 'aria-live': 'polite' }), R: h('div', { class: 'out', 'aria-live': 'polite' }) };
      const stAcc = kit.stat('Writes accepted', '0'), stRej = kit.stat('Requests rejected', '0'), stLost = kit.stat('Acknowledged writes lost', '0');
      const mk = sd => h('div', { class: 'side' }, h('h4', {}, sd === 'L' ? 'Left client (talks to N1, N2)' : 'Right client (talks to N3)'),
        h('div', { class: 'sdh-row', style: { margin: 0 } }, kit.button('Write', op(sd, 'w')), kit.button('Read', op(sd, 'r'))), outEl[sd]);
      function render() {
        svg.textContent = '';
        const xs = [120, 260, 520];
        const pos = [[xs[0], 85], [xs[1], 85], [xs[2], 85]];
        svg.append(s('line', { x1: xs[0] + 40, y1: 85, x2: xs[1] - 40, y2: 85, stroke: 'var(--good)', 'stroke-width': 3 }),
          s('line', { x1: xs[1] + 40, y1: 85, x2: xs[2] - 40, y2: 85, stroke: m.partitioned ? 'var(--bad)' : 'var(--good)', 'stroke-width': 3, 'stroke-dasharray': m.partitioned ? '6 6' : null }));
        if (m.partitioned) svg.append(s('path', { d: 'M390 20 L400 60 L382 90 L398 120 L390 160', fill: 'none', stroke: 'var(--bad)', 'stroke-width': 3, 'stroke-linejoin': 'round' }), s('text', { x: 390, y: 14, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--bad)', 'font-weight': 700 }, 'PARTITION'));
        m.nodes.forEach((nd, i) => {
          const conflict = nd.length > 1, minority = m.partitioned && m.mode === 'cp' && i === 2;
          svg.append(s('rect', { x: pos[i][0] - 42, y: 45, width: 84, height: 80, rx: 12, fill: 'var(--node-fill)', stroke: conflict ? 'var(--warn)' : minority ? 'var(--bad)' : 'var(--accent)', 'stroke-width': 2.5, 'stroke-dasharray': minority ? '5 4' : null }),
            s('text', { x: pos[i][0], y: 66, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)' }, 'N' + (i + 1)),
            s('text', { x: pos[i][0], y: 94, 'text-anchor': 'middle', 'font-size': conflict ? 14 : 20, 'font-weight': 700, fill: 'var(--text)' }, 'x=' + nd.map(x => x.v).join('|')),
            s('text', { x: pos[i][0], y: 113, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'ts ' + nd.map(x => x.ts).join(',')));
        });
        if (m.partitioned && m.mode === 'cp') svg.append(s('text', { x: xs[2], y: 145, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--bad)' }, 'minority: refuses requests'));
        const ap = m.mode === 'ap';
        banner.textContent = m.partitioned ? (ap ? 'AP mode: both sides stay available, but they can accept different writes and diverge. Consistency is sacrificed.' : 'CP mode: only {N1,N2} (majority) may serve. N3 refuses requests, so it is unavailable but never wrong. Availability is sacrificed.')
          : 'Network healthy: all three nodes replicate to each other, so you get both consistency and availability. The trade-off only appears during a partition.';
        banner.style.borderColor = m.partitioned ? (ap ? 'var(--warn)' : 'var(--accent)') : 'var(--good)';
        for (const sd of ['L', 'R']) { outEl[sd].textContent = outs[sd].t; outEl[sd].className = 'out ' + outs[sd].k; }
        stAcc.set(m.accepted); stRej.set(m.rejected); stLost.set(m.lost.length); stLost.style.borderColor = m.lost.length ? 'var(--bad)' : '';
        bPart.textContent = m.partitioned ? 'Heal network' : 'Partition network';
        bMerge.disabled = m.nodes[0].length < 2; polS.querySelector('select').disabled = false;
        noteEl.textContent = note + (m.lost.length ? ' Lost writes so far: ' + m.lost.join(', ') + '.' : '');
      }
      el.append(h('div', { class: 'sdh-note' }, 'Partition the network, write and read from each side under CP, then switch to AP and repeat. Heal to see how the sides reconcile.'),
        kit.panel(modeS, polS, bPart, bMerge, bRnd, bRst), banner, svg, h('div', { class: 'sides' }, mk('L'), mk('R')), noteEl,
        h('div', { class: 'stats' }, stAcc, stRej, stLost), lg);
      render();
    },
  });
})();
