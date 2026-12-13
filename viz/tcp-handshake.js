/* TCP lifecycle, loss recovery, congestion window, flow control; contrast with UDP. */
SDH.registerViz('tcp-handshake', {
  title: 'TCP: handshake, loss, congestion window, close',
  description: 'Step through the TCP three-way handshake, data transfer with retransmission, the four-way close and TIME_WAIT. Switch to the cwnd view to see slow start and congestion control, or to UDP to see what you give up.',
  learn: [
    'Setup costs a full round trip before data can flow (SYN, SYN-ACK, ACK); the client may send data together with its final ACK, so the server sees the first byte at 1.5 RTT. Drag the RTT slider: on a 200 ms link that is 300 ms before anything useful arrives.',
    'Loss is recovered by retransmission: three duplicate ACKs trigger a fast retransmit, otherwise the sender waits for the retransmission timeout (RTO), which is far slower. Raise the loss slider and watch the gap grow.',
    'Slow start doubles the congestion window every RTT until ssthresh, then congestion avoidance adds one segment per RTT; a loss halves (Reno fast recovery) or resets (timeout) the window. The send window is min(cwnd, receiver window): flow control protects the receiver, congestion control protects the network.',
    'Short transfers never leave slow start, so they are bound by RTT, not bandwidth. This is why connection reuse, TLS 1.3 and CDNs close to the user matter.',
    'The side that closes first lingers in TIME_WAIT for 2 x MSL so late duplicate packets cannot corrupt a new connection on the same ports; many short-lived outbound connections can exhaust ports.',
    'UDP has no setup, no ordering, no retransmission: data arrives after 0.5 RTT or never. Reliability becomes the application\'s problem (as in QUIC, DNS, games).'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, stat, loop, rng } = kit;
      if (!document.getElementById('tc-css')) {
        const st = document.createElement('style'); st.id = 'tc-css';
        st.textContent = `.tc-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.tc-svg text{font-family:var(--font)}.tc-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.tc-note{margin:6px 0;padding:8px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:13px}`;
        document.head.appendChild(st);
      }
      let view = 'tcp', RTT = 80, loss = 0, seed = 4, rwnd = 40, algo = 'reno', iw = 10, size = 300;
      let model = null, rev = 1e9;
      const rm = kit.prefersReducedMotion();
      let acc = 0;
      const MSS = 1000, NSEG = 4;

      function lifecycle(proto) {
        const ow = RTT / 2, r = rng(seed * 13 + 5), RTO = Math.max(200, 2 * RTT);
        const arrows = [], marks = []; let retx = 0, tFirst = null, tDone = null;
        const A = (from, t0, label, kind, lost, d) => { const a = { from, t0, t1: t0 + (d == null ? ow : d), label, kind, lost: !!lost }; arrows.push(a); return a; };
        const M = (side, t, text, col) => marks.push({ side, t, text, col });
        if (proto === 'tcp') {
          M('C', 0, 'CLOSED -> SYN_SENT'); M('S', 0, 'LISTEN'); A('C', 0, 'SYN seq=1000', 'ctl');
          M('S', ow, 'SYN_RCVD'); A('S', ow, 'SYN-ACK seq=5000 ack=1001', 'ctl');
          M('C', RTT, 'ESTABLISHED', 'good'); A('C', RTT, 'ACK ack=5001', 'ctl'); M('S', 1.5 * RTT, 'ESTABLISHED', 'good');
          const got = Array(NSEG).fill(false), lastSent = Array(NSEG).fill(-1), q = [];
          let ackedTo = 0, dup = 0, lastRecv = 0;
          const push = (t, fn) => q.push({ t, fn });
          const sendSeg = (i, t, att, how) => {
            const lost = r() < loss / 100; lastSent[i] = t;
            A('C', t, 'DATA seq=' + (1001 + i * MSS) + (att ? (how === 'fast' ? ' (fast retx)' : ' (RTO retx)') : ''), 'data', lost);
            if (att) retx++;
            if (!lost) push(t + ow, () => {
              if (tFirst == null) tFirst = t + ow;
              got[i] = true; let n = 0; while (n < NSEG && got[n]) n++;
              A('S', t + ow, (n === lastRecv ? 'dup ACK ack=' : 'ACK ack=') + (1001 + n * MSS), n === lastRecv ? 'dup' : 'ack'); lastRecv = n;
              push(t + RTT, () => onAck(n, t + RTT));
            });
            push(t + RTO, () => { if (ackedTo <= i && lastSent[i] === t && att < 6) sendSeg(i, t + RTO, att + 1, 'rto'); });
          };
          const onAck = (n, tt) => {
            if (n > ackedTo) { ackedTo = n; dup = 0; if (n === NSEG && tDone == null) tDone = tt; }
            else if (n === ackedTo && n < NSEG) { dup++; if (dup === 3) sendSeg(n, tt, 1, 'fast'); }
          };
          for (let i = 0; i < NSEG; i++) sendSeg(i, RTT, 0);
          let guard = 0;
          while (q.length && guard++ < 400) { q.sort((a, b) => a.t - b.t); q.shift().fn(); }
          const lastT = Math.max(...arrows.map(a => a.t1));
          const tc = tDone != null ? tDone : lastT;
          M('C', tc, 'FIN_WAIT_1'); A('C', tc, 'FIN', 'fin'); M('S', tc + ow, 'CLOSE_WAIT'); A('S', tc + ow, 'ACK', 'ack');
          M('C', tc + RTT, 'FIN_WAIT_2');
          const tf = tc + ow + Math.max(6, ow * 0.5);
          M('S', tf, 'LAST_ACK'); A('S', tf, 'FIN', 'fin'); M('C', tf + ow, 'TIME_WAIT', 'warn'); A('C', tf + ow, 'ACK', 'ack'); M('S', tf + RTT, 'CLOSED');
          return { arrows, marks, retx, tFirst, tDone, tw: tf + ow, proto, delivered: NSEG, setup: 1.5 * RTT };
        }
        let delivered = 0, tF = null;
        for (let i = 0; i < NSEG; i++) {
          const lost = r() < loss / 100, d = ow * (0.9 + r() * 0.6) * (i === 1 ? 1.5 : 1);
          A('C', 0, 'DATAGRAM ' + (i + 1), 'data', lost, d);
          if (!lost) { delivered++; if (tF == null || d < tF) tF = d; }
        }
        return { arrows, marks: [{ side: 'S', t: Math.max(...arrows.map(a => a.t1)), text: 'got ' + delivered + ' of ' + NSEG + ', any order' }], retx: 0, tFirst: tF, tDone: null, proto, delivered, setup: 0 };
      }

      function cwndSim() {
        const r = rng(seed * 17 + 3), rounds = [], p = loss / 100;
        let cwnd = iw, ssth = 32, sentTotal = 0, done = null; const need = Math.ceil(size * 1000 / 1460);
        for (let k = 0; k < 40; k++) {
          const w = Math.min(cwnd, rwnd), ev = null;
          const pl = 1 - Math.pow(1 - p, w);
          const lostRound = w > 0 && r() < pl;
          const row = { k, cwnd, w, ssth, ev: null, phase: cwnd < ssth ? 'ss' : 'ca' };
          sentTotal += w; row.total = sentTotal; if (done == null && sentTotal >= need) done = k + 1;
          if (lostRound) {
            if (algo === 'reno' && w >= 4) { ssth = Math.max(2, Math.floor(w / 2)); cwnd = ssth; row.ev = 'fast'; }
            else { ssth = Math.max(2, Math.floor(w / 2)); cwnd = 1; row.ev = 'timeout'; }
          } else if (cwnd < ssth) cwnd = Math.min(cwnd * 2, Math.max(ssth, cwnd + 1)); else cwnd += 1;
          rounds.push(row);
        }
        return { rounds, need, done };
      }

      const hint = h('p', { class: 'tc-hint' }, 'Move the RTT and loss sliders, then press Replay or Step to walk through the packets; switch the view to compare UDP or to see the congestion window.');
      const selV = select('View', [['tcp', 'TCP connection lifecycle'], ['udp', 'UDP (no connection)'], ['cwnd', 'Congestion + flow control window']], v => { view = v; rebuild(); }, view);
      const sRTT = slider('RTT', { min: 10, max: 400, step: 10, value: RTT, fmt: v => v + ' ms', onInput: v => { RTT = v; rebuild(); } });
      const sLoss = slider('Packet loss', { min: 0, max: 40, value: loss, fmt: v => v + '%', onInput: v => { loss = v; rebuild(); } });
      const sRw = slider('Receiver window', { min: 4, max: 64, value: rwnd, fmt: v => v + ' seg', onInput: v => { rwnd = v; rebuild(); } });
      const sSz = slider('Transfer size', { min: 10, max: 2000, step: 10, value: size, fmt: v => v + ' KB', onInput: v => { size = v; rebuild(); } });
      const selA = select('Loss response', [['reno', 'Reno (fast recovery)'], ['tahoe', 'Tahoe (always reset to 1)']], v => { algo = v; rebuild(); }, algo);
      const selI = select('Initial cwnd', [['1', '1 segment (classic)'], ['10', '10 segments (modern)']], v => { iw = +v; rebuild(); }, String(iw));
      const bReplay = button('Replay', () => { rev = 0; if (rm) { rev = 1; } else lp.start(); render(); }, { kind: 'primary' });
      const bStep = button('Step', () => { rev = Math.min((model.rows || 99), (rev > 1e8 ? 0 : rev) + 1); render(); });
      const bAll = button('Show all', () => { rev = 1e9; render(); });
      const bReset = button('Reset', () => { RTT = 80; loss = 0; seed = 4; rwnd = 40; size = 300; algo = 'reno'; iw = 10; view = 'tcp'; sRTT.set(80); sLoss.set(0); sRw.set(40); sSz.set(300); selV.querySelector('select').value = 'tcp'; selA.querySelector('select').value = 'reno'; selI.querySelector('select').value = '10'; rebuild(); });
      const bRand = button('Randomize loss pattern', () => { seed = (Math.random() * 1e6) | 0; rebuild(); });
      const ctlLife = h('div', { class: 'sdh-controls' }, bReplay, bStep, bAll, bReset, bRand);
      const ctlCw = h('div', { class: 'sdh-controls' });
      const box = svg(960, 440, { class: 'tc-svg', 'aria-label': 'TCP diagram' });
      const stats = [stat('Setup before data'), stat('First byte at server'), stat('All data ACKed'), stat('Retransmissions')];
      const sBox = h('div', { class: 'tc-stats' }, stats);
      const note = h('div', { class: 'tc-note', 'aria-live': 'polite' });
      const ctl1 = h('div', { class: 'sdh-controls' }, selV, sRTT, sLoss);
      const ctl2 = h('div', { class: 'sdh-controls' }, sRw, sSz, selA, selI);
      el.append(hint, ctl1, ctl2, ctlLife, box, sBox, note);

      function rebuild() {
        ctl2.style.display = view === 'cwnd' ? '' : 'none';
        bReplay.style.display = bStep.style.display = bAll.style.display = view === 'cwnd' ? 'none' : '';
        if (view === 'cwnd') { model = cwndSim(); rev = 1e9; } else { model = lifecycle(view); const ts = []; model.arrows.forEach(a => { ts.push(a.t0, a.t1); }); model.marks.forEach(m => ts.push(m.t)); ts.sort((a, b) => a - b); const u = []; ts.forEach(t => { if (!u.length || t - u[u.length - 1] > 0.5) u.push(t); }); model.times = u; model.rows = u.length; if (rev < 1e8) rev = 0; }
        render();
      }
      const rk = (t) => { const u = model.times; let b = 0; for (let i = 0; i < u.length; i++) if (Math.abs(u[i] - t) <= 0.5) { b = i; break; } return b; };
      const ms = v => v == null ? 'n/a' : v >= 1000 ? (v / 1000).toFixed(2) + ' s' : Math.round(v) + ' ms';

      function renderLife() {
        const g = [];
        const nS = Array(model.rows).fill(0), nA = Array(model.rows).fill(0), sIdx = new Map(), aIdx = new Map();
        model.arrows.forEach(a => { const r0 = rk(a.t0), r1 = rk(a.t1); sIdx.set(a, nS[r0]++); aIdx.set(a, nA[r1]++); });
        const top = []; let acc2 = 40; for (let i = 0; i < model.rows; i++) { top.push(acc2); acc2 += 26 + 15 * Math.max(nS[i], nA[i], 1); }
        const H = Math.max(300, acc2 + 40); box.setAttribute('viewBox', `0 0 960 ${H}`);
        const XC = 285, XS = 675, y = t => top[rk(t)] + 14;
        g.push(s('defs', {}, ['ctl', 'data', 'ack', 'fin', 'dup', 'lost'].map(k => s('marker', { id: 'tc-ar-' + k, markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: { ctl: 'var(--accent-2)', data: 'var(--accent)', ack: 'var(--good)', fin: 'var(--warn)', dup: 'var(--warn)', lost: 'var(--bad)' }[k] })))));
        g.push(s('text', { x: XC, y: 18, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Client'));
        g.push(s('text', { x: XS, y: 18, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Server'));
        g.push(s('text', { x: 10, y: 18, 'font-size': 11, fill: 'var(--muted)' }, 'time (ms)'));
        g.push(s('line', { x1: XC, x2: XC, y1: 26, y2: H - 14, stroke: 'var(--border)', 'stroke-width': 2 }));
        g.push(s('line', { x1: XS, x2: XS, y1: 26, y2: H - 14, stroke: 'var(--border)', 'stroke-width': 2 }));
        model.times.forEach((t, i) => { if (i <= rev) g.push(s('text', { x: 10, y: top[i] + 18, 'font-size': 11, fill: 'var(--muted)', 'font-family': 'var(--mono)' }, Math.round(t))); });
        const cnt = {};
        model.arrows.forEach(a => {
          const r0 = rk(a.t0), r1 = rk(a.t1); if (r0 > rev) return;
          const done = r1 <= rev, c2s = a.from === 'C';
          const x1 = c2s ? XC : XS, x2 = c2s ? XS : XC, ya = top[r0] + 14 + sIdx.get(a) * 15, yb = top[r1] + 14 + aIdx.get(a) * 15;
          const frac = done ? (a.lost ? 0.62 : 1) : 0.4, xe = x1 + (x2 - x1) * frac, ye = ya + (yb - ya) * frac;
          const col = a.lost ? 'var(--bad)' : { ctl: 'var(--accent-2)', data: 'var(--accent)', ack: 'var(--good)', fin: 'var(--warn)', dup: 'var(--warn)' }[a.kind];
          g.push(s('line', { x1: x1 + (c2s ? 3 : -3), y1: ya, x2: xe, y2: ye, stroke: col, 'stroke-width': 1.8, 'stroke-dasharray': (!done || a.lost) ? '5 3' : null, 'marker-end': (done && !a.lost) ? `url(#tc-ar-${a.kind})` : null }));
          if (a.lost && done) g.push(s('text', { x: xe + 2, y: ye + 5, 'font-size': 15, 'font-weight': 700, fill: 'var(--bad)' }, 'X'));
          const lf = 0.5 + 0.12 * ((sIdx.get(a) % 4) - 1.5) * (c2s ? 1 : 1), mx = x1 + (xe - x1) * lf, my = ya + (ye - ya) * lf - 4;
          g.push(s('text', { x: mx, y: my, 'text-anchor': 'middle', 'font-size': 10.5, fill: col, 'font-weight': 600 }, a.label + (a.lost && done ? ' LOST' : '')));
        });
        model.marks.forEach(m => {
          if (rk(m.t) > rev) return;
          const left = m.side === 'C';
          g.push(s('text', { x: left ? XC - 10 : XS + 10, y: y(m.t) + 4, 'text-anchor': left ? 'end' : 'start', 'font-size': 11, 'font-weight': 700, fill: m.col ? 'var(--' + m.col + ')' : 'var(--text)' }, m.text));
        });
        if (model.proto === 'tcp' && model.marks.some(m => m.text === 'TIME_WAIT') && rk(model.tw) <= rev) {
          const yw = y(model.tw) + 14;
          g.push(s('rect', { x: XC - 210, y: yw, width: 210, height: H - yw - 14, rx: 6, fill: 'var(--warn)', opacity: 0.18 }));
          g.push(s('text', { x: XC - 202, y: yw + 18, 'font-size': 12, fill: 'var(--warn)', 'font-weight': 700 }, 'TIME_WAIT = 2 x MSL (~60 s)'));
          g.push(s('text', { x: XC - 202, y: yw + 34, 'font-size': 10, fill: 'var(--muted)' }, 'port pair unusable meanwhile'));
        }
        box.replaceChildren(...g);
        stats[0].set(model.proto === 'tcp' ? ms(model.setup) + ' (1.5 RTT)' : 'none'); stats[1].set(ms(model.tFirst)); stats[2].set(model.proto === 'tcp' ? ms(model.tDone) : 'never (no ACKs)'); stats[3].set(model.proto === 'tcp' ? model.retx : 'none: ' + (NSEG - model.delivered) + ' lost');
        note.textContent = model.proto === 'tcp'
          ? (loss === 0 ? 'No loss: the handshake costs ' + ms(RTT) + ' before the client can send, and the server sees the first byte at ' + ms(1.5 * RTT) + '. Raise the loss slider to see retransmissions.' : 'With ' + loss + '% loss TCP still delivers everything, but each recovery costs a fast-retransmit round trip or a full RTO (' + ms(Math.max(200, 2 * RTT)) + ').')
          : 'UDP: ' + model.delivered + ' of ' + NSEG + ' datagrams arrived, possibly reordered, first byte after ' + ms(model.tFirst) + '. Nothing is retransmitted; the application must cope. No setup, no TIME_WAIT.';
      }
      function renderCwnd() {
        const { rounds, need, done } = model, g = [], X0 = 56, X1 = 940, Y0 = 20, Y1 = 380, nR = rounds.length;
        box.setAttribute('viewBox', '0 0 960 440');
        const ymax = Math.max(20, Math.min(70, Math.max(...rounds.map(r => r.cwnd)) + 4, rwnd + 4)), bw = (X1 - X0) / nR;
        const Y = v => Y1 - Math.min(v, ymax) / ymax * (Y1 - Y0), X = k => X0 + (k + 0.5) * bw;
        for (let i = 0; i <= 4; i++) { const v = Math.round(ymax / 4 * i); g.push(s('line', { x1: X0, x2: X1, y1: Y(v), y2: Y(v), stroke: 'var(--border)' })); g.push(s('text', { x: X0 - 6, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, v)); }
        g.push(s('text', { x: 8, y: 14, 'font-size': 10, fill: 'var(--muted)' }, 'segments'));
        rounds.forEach(r => g.push(s('rect', { x: X0 + r.k * bw, y: Y0, width: bw, height: Y1 - Y0, fill: r.phase === 'ss' ? 'var(--accent-2)' : 'var(--accent)', opacity: 0.07 })));
        for (let k = 0; k < nR; k += 5) g.push(s('text', { x: X(k), y: Y1 + 16, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, k + ' RTT' + (k ? ' (' + ms(k * RTT) + ')' : '')));
        g.push(s('line', { x1: X0, x2: X1, y1: Y(rwnd), y2: Y(rwnd), stroke: 'var(--warn)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
        g.push(s('text', { x: X1, y: Y(rwnd) - 5, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--warn)' }, 'receiver window (flow control) = ' + rwnd));
        g.push(s('polyline', { points: rounds.map(r => `${X(r.k)},${Y(r.ssth)}`).join(' '), fill: 'none', stroke: 'var(--muted)', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }));
        g.push(s('polyline', { points: rounds.map(r => `${X(r.k)},${Y(r.cwnd)}`).join(' '), fill: 'none', stroke: 'var(--accent-2)', 'stroke-width': 2 }));
        g.push(s('polyline', { points: rounds.map(r => `${X(r.k)},${Y(r.w)}`).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 3 }));
        rounds.forEach(r => { if (r.ev) { g.push(s('circle', { cx: X(r.k), cy: Y(r.w), r: 6, fill: 'var(--bad)' })); g.push(s('text', { x: X(r.k), y: Y(r.w) - 10, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--bad)', 'font-weight': 700 }, r.ev === 'fast' ? '3 dupACK' : 'timeout')); } });
        if (done) { const xd = X0 + done * bw; g.push(s('line', { x1: xd, x2: xd, y1: Y0, y2: Y1, stroke: 'var(--good)', 'stroke-width': 2 })); g.push(s('text', { x: xd + 4, y: Y0 + 12, 'font-size': 11, fill: 'var(--good)', 'font-weight': 700 }, size + ' KB done')); }
        const ly = 408;
        [['var(--accent)', 'segments sent per RTT = min(cwnd, rwnd)', 24], ['var(--accent-2)', 'cwnd', 330], ['var(--muted)', 'ssthresh (dashed)', 400], ['var(--bad)', 'loss event', 560]].forEach(([c, t, x]) => { g.push(s('rect', { x, y: ly - 8, width: 14, height: 4, fill: c })); g.push(s('text', { x: x + 20, y: ly, 'font-size': 11, fill: 'var(--muted)' }, t)); });
        g.push(s('text', { x: 24, y: ly + 18, 'font-size': 11, fill: 'var(--muted)' }, 'violet band = slow start, blue band = congestion avoidance'));
        box.replaceChildren(...g);
        const tt = done ? (done + 1) * RTT + RTT / 2 : null;
        stats[0].set(ms(RTT) + ' (handshake)'); stats[1].set('cwnd start: ' + iw); stats[2].set(done ? done + ' RTT = ' + ms(tt) : '> 40 RTT'); stats[3].set(rounds.filter(r => r.ev).length + ' loss events');
        note.textContent = size + ' KB needs ~' + need + ' segments. ' + (done ? 'It completes after ' + done + ' RTTs of sending, i.e. about ' + ms(tt) + ' including the handshake. ' : '') + 'Small transfers finish while still in slow start, so latency (RTT), not bandwidth, decides the time. Shrink the receiver window to see flow control cap throughput regardless of cwnd.';
      }
      function render() { if (!model) return; if (view === 'cwnd') renderCwnd(); else renderLife(); }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; if (acc > 600) { acc = 0; rev++; if (rev >= model.rows) { rev = 1e9; lp.stop(); } render(); } });
      rebuild();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
