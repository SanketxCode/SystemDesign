/* Lamport vs vector clocks: build an execution, click two events, get happened-before / concurrent verdict. */
(function () {
  const P = 3, MAXEV = 22;

  function compare(a, b) {          // vector clocks: 'before' (a->b), 'after' (b->a), 'equal', 'concurrent'
    let le = true, ge = true;
    for (let i = 0; i < a.length; i++) { if (a[i] > b[i]) le = false; if (a[i] < b[i]) ge = false; }
    if (le && ge) return 'equal'; if (le) return 'before'; if (ge) return 'after'; return 'concurrent';
  }
  function makeSystem() {
    const sys = { events: [], lamport: Array(P).fill(0), vc: Array.from({ length: P }, () => Array(P).fill(0)), pending: [] };
    sys.local = p => {
      if (sys.events.length >= MAXEV) return null;
      sys.lamport[p]++; sys.vc[p][p]++;
      const e = { id: sys.events.length + 1, p, kind: 'local', L: sys.lamport[p], vc: sys.vc[p].slice() }; sys.events.push(e); return e;
    };
    sys.send = (p, to) => {
      if (sys.events.length >= MAXEV || p === to) return null;
      sys.lamport[p]++; sys.vc[p][p]++;
      const e = { id: sys.events.length + 1, p, kind: 'send', to, L: sys.lamport[p], vc: sys.vc[p].slice() }; sys.events.push(e);
      sys.pending.push({ from: p, to, ev: e }); return e;
    };
    sys.deliver = idx => {
      if (sys.events.length >= MAXEV) return null;
      const m = sys.pending[idx]; if (!m) return null; sys.pending.splice(idx, 1);
      const p = m.to; sys.lamport[p] = Math.max(sys.lamport[p], m.ev.L) + 1;
      for (let i = 0; i < P; i++) sys.vc[p][i] = Math.max(sys.vc[p][i], m.ev.vc[i]);
      sys.vc[p][p]++;
      const e = { id: sys.events.length + 1, p, kind: 'recv', from: m.from, src: m.ev.id, L: sys.lamport[p], vc: sys.vc[p].slice() }; sys.events.push(e); return e;
    };
    return sys;
  }

  SDH.registerViz('vector-clocks', {
    title: 'Lamport and vector clocks',
    description: 'Build an execution of three processes with local events and messages, then click any two events to learn whether one happened before the other or they are concurrent.',
    learn: [
      'A Lamport clock gives a consistent ordering (if A happened before B then L(A) < L(B)) but the reverse fails: L(A) < L(B) does not prove A caused B.',
      'A vector clock records how many events of every process a node has seen, so comparing two vectors distinguishes before, after and concurrent exactly.',
      'Deliver messages in a different order or skip a message and watch independent events become concurrent: the same idea Dynamo-style stores use to detect conflicting writes.',
    ],
    _test: { compare, makeSystem },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-vc-css')) {
        document.head.appendChild(h('style', { id: 'v-vc-css' }, `
        .v-vc .verdict{padding:10px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);font-size:13px;margin:8px 0;line-height:1.5}
        .v-vc .verdict.good{border-color:var(--good)} .v-vc .verdict.bad{border-color:var(--bad)} .v-vc .verdict.warn{border-color:var(--warn)}
        .v-vc .pend{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0;align-items:center;font-size:13px;color:var(--muted)}
        .v-vc .ev{cursor:pointer;outline:none} .v-vc .ev:focus-visible circle.hit{stroke:var(--accent);stroke-width:3}
        .v-vc .wrap{overflow-x:auto}`));
      }
      el.classList.add('v-vc');
      let sys = makeSystem(), proc = 0, dest = 1, sel = [], rngSeed = 2;
      const pcol = ['var(--accent)', 'var(--accent-2)', 'var(--good)'];
      const preset = () => { sys = makeSystem(); sel = []; sys.local(0); sys.send(0, 1); sys.local(2); sys.deliver(0); sys.send(1, 2); sys.local(0); sys.deliver(0); sys.send(2, 0); sys.deliver(0); };
      const pS = kit.select('Process', [['0', 'P1'], ['1', 'P2'], ['2', 'P3']], v => { proc = +v; if (dest === proc) { dest = (proc + 1) % P; dS.querySelector('select').value = String(dest); } }, '0');
      const dS = kit.select('Send to', [['0', 'P1'], ['1', 'P2'], ['2', 'P3']], v => { dest = +v; }, '1');
      const bLoc = kit.button('Local event', () => { sys.local(proc); sel = []; render(); }, { kind: 'primary' });
      const bSend = kit.button('Send message', () => { if (proc === dest) { verdictSet('A process cannot send to itself; pick a different destination.', 'warn'); return render(); } sys.send(proc, dest); sel = []; render(); });
      const bClear = kit.button('Clear', () => { sys = makeSystem(); sel = []; render(); });
      const bEx = kit.button('Load example', () => { preset(); render(); });
      const bRnd = kit.button('Randomize', () => {
        const r = kit.rng((Math.random() * 1e9) >>> 0); sys = makeSystem(); sel = [];
        for (let i = 0; i < 14; i++) { const p = Math.floor(r() * P), x = r(); if (x < .35) sys.local(p); else if (x < .7 || !sys.pending.length) { let d = Math.floor(r() * P); if (d === p) d = (d + 1) % P; sys.send(p, d); } else sys.deliver(Math.floor(r() * sys.pending.length)); }
        render();
      });
      const bRes = kit.button('Reset', () => { preset(); render(); });
      let vtxt = '', vkind = '';
      const verdictSet = (t, k) => { vtxt = t; vkind = k || ''; };
      const svg = kit.svg(640, 230, { 'aria-label': 'Process timelines with events and messages' });
      const wrap = h('div', { class: 'wrap' }, svg), verdict = h('div', { class: 'verdict', 'aria-live': 'polite' }), pend = h('div', { class: 'pend' });
      const fmt = v => '[' + v.join(',') + ']';

      const pick = id => {
        if (sel.length >= 2) sel = [];
        if (!sel.includes(id)) sel.push(id);
        if (sel.length === 2) analyse(); else { const e = sys.events[id - 1]; verdictSet(`Selected e${e.id} on P${e.p + 1}: Lamport ${e.L}, vector ${fmt(e.vc)}. Highlighted events are its causal past (everything that could have influenced it). Click a second event to compare.`, ''); }
        render();
      };
      function analyse() {
        const a = sys.events[sel[0] - 1], b = sys.events[sel[1] - 1], c = compare(a.vc, b.vc);
        const comps = a.vc.map((x, i) => `P${i + 1}: ${x} vs ${b.vc[i]}`).join(', ');
        const lamportClaim = a.L < b.L ? `Lamport says e${a.id} (${a.L}) < e${b.id} (${b.L})` : a.L > b.L ? `Lamport says e${b.id} (${b.L}) < e${a.id} (${a.L})` : `Lamport values tie (${a.L}), broken arbitrarily`;
        if (c === 'equal') return verdictSet(`Same event.`, '');
        if (c === 'concurrent') verdictSet(`e${a.id} and e${b.id} are CONCURRENT. ${fmt(a.vc)} vs ${fmt(b.vc)}: ${comps}. Each has seen something the other has not, so neither could have caused the other. ${lamportClaim}, but that ordering is arbitrary: Lamport clocks cannot reveal concurrency.`, 'warn');
        else { const [x, y] = c === 'before' ? [a, b] : [b, a]; verdictSet(`e${x.id} HAPPENED BEFORE e${y.id}. Every component of ${fmt(x.vc)} is <= ${fmt(y.vc)} (${comps}), so a chain of messages and local steps connects them. ${lamportClaim}, which agrees here, but Lamport alone could not prove causality.`, 'good'); }
      }
      function render() {
        const n = sys.events.length, step = 54, W = Math.max(640, 90 + n * step), laneY = [50, 115, 180];
        svg.setAttribute('viewBox', `0 0 ${W} 230`); svg.style.minWidth = Math.min(W, 900) + 'px';
        svg.textContent = '';
        const x = e => 80 + (e.id - 1) * step;
        for (let p = 0; p < P; p++) svg.append(s('line', { x1: 50, y1: laneY[p], x2: W - 10, y2: laneY[p], stroke: 'var(--border)', 'stroke-width': 2 }), s('text', { x: 6, y: laneY[p] + 5, 'font-size': 14, 'font-weight': 700, fill: pcol[p] }, 'P' + (p + 1)));
        for (const e of sys.events) if (e.kind === 'recv') { const sd = sys.events[e.src - 1]; svg.append(s('line', { x1: x(sd), y1: laneY[sd.p], x2: x(e), y2: laneY[e.p], stroke: 'var(--muted)', 'stroke-width': 1.5 })); }
        for (const m of sys.pending) { const e = m.ev; svg.append(s('line', { x1: x(e), y1: laneY[e.p], x2: x(e) + 24, y2: laneY[e.p] + (laneY[m.to] - laneY[e.p]) * .35, stroke: 'var(--warn)', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }), s('text', { x: x(e) + 27, y: laneY[e.p] + (laneY[m.to] - laneY[e.p]) * .35 + 4, 'font-size': 10, fill: 'var(--warn)' }, 'in flight')); }
        const past = new Set(); if (sel.length) { const t = sys.events[sel[sel.length - 1] - 1]; sys.events.forEach(e => { if (e.id !== t.id && compare(e.vc, t.vc) === 'before') past.add(e.id); }); }
        for (const e of sys.events) {
          const cx = x(e), cy = laneY[e.p], isSel = sel.includes(e.id), inPast = past.has(e.id);
          const g = s('g', { class: 'ev', tabindex: 0, role: 'button', 'aria-label': `Event e${e.id} on P${e.p + 1}, ${e.kind}, Lamport ${e.L}, vector ${fmt(e.vc)}${isSel ? ', selected' : ''}` });
          g.append(s('circle', { class: 'hit', cx, cy, r: 13, fill: isSel ? 'var(--warn)' : inPast ? pcol[e.p] : 'var(--node-fill)', stroke: isSel ? 'var(--warn)' : pcol[e.p], 'stroke-width': 2.5, opacity: inPast ? .75 : 1 }),
            s('text', { x: cx, y: cy + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: isSel || inPast ? 'var(--bg)' : 'var(--text)' }, e.kind === 'send' ? 'S' + e.id : e.kind === 'recv' ? 'R' + e.id : 'e' + e.id),
            s('text', { x: cx, y: cy - 20, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'L=' + e.L),
            s('text', { x: cx, y: cy + 28, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--text)' }, fmt(e.vc)));
          const act = () => pick(e.id);
          g.addEventListener('click', act); g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); act(); } });
          svg.append(g);
        }
        svg.append(s('text', { x: 6, y: 222, 'font-size': 10, fill: 'var(--muted)' }, 'S# = send, R# = receive, e# = local (number = event id). L = Lamport clock, [a,b,c] = vector clock. Left to right is creation order.'));
        pend.textContent = '';
        if (sys.pending.length) { pend.append('Messages in flight (deliver in any order):'); sys.pending.forEach((m, i) => pend.append(kit.button(`Deliver e${m.ev.id}: P${m.from + 1} to P${m.to + 1}`, () => { sys.deliver(i); sel = []; render(); }))); }
        else pend.append('No messages in flight. Send one, then deliver it.');
        if (!vtxt) verdictSet('Click any two events to see whether one happened before the other or they are concurrent.', '');
        verdict.textContent = vtxt; verdict.className = 'verdict ' + vkind;
        bLoc.disabled = bSend.disabled = n >= MAXEV;
      }
      preset();
      el.append(h('div', { class: 'sdh-note' }, 'Add events and messages, deliver them in different orders, then click (or Tab + Enter) two events to compare them.'),
        kit.panel(pS, bLoc, dS, bSend, bClear, bEx, bRnd, bRes), pend, wrap, verdict);
      render();
    },
  });
})();
