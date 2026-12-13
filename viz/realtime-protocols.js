/* Short polling vs long polling vs SSE vs WebSocket. */
SDH.registerViz('realtime-protocols', {
  title: 'Polling vs long polling vs SSE vs WebSocket',
  description: 'The same stream of server events delivered four ways. Change the event rate, poll interval, RTT and client count to see latency, wasted requests, header overhead and server connection load.',
  learn: [
    'Short polling trades latency for load: an event waits for the next poll (on average half the interval), and most polls return nothing. Shortening the interval cuts latency but multiplies empty requests.',
    'Long polling holds the request open and answers the moment an event exists, so latency is near one-way delay, but each event costs a full request/response with headers plus a reconnect gap during which events queue.',
    'SSE keeps one HTTP response open and streams events one way with tiny framing; WebSocket upgrades to a persistent two-way channel with 2-14 byte frame headers. Both deliver at about half an RTT after the event.',
    'Push protocols move the cost from requests per second to open connections: with a million clients you need a server tier built for a million idle sockets, and each reconnect needs state (Last-Event-ID, resubscribe).',
    'Pick by need: infrequent updates tolerate polling, one-way feeds fit SSE (auto-reconnect, works over plain HTTP), true bidirectional low-latency interaction (chat, games, collaboration) fits WebSocket.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, stat, rng, fmtNum } = kit;
      if (!document.getElementById('rp-css')) {
        const st = document.createElement('style'); st.id = 'rp-css';
        st.textContent = `.rp-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.rp-svg text{font-family:var(--font)}.rp-tbl{width:100%;border-collapse:collapse;font-size:12px;margin:8px 0}.rp-tbl th,.rp-tbl td{padding:5px 8px;border-bottom:1px solid var(--border);text-align:left}.rp-tbl th{color:var(--muted);font-weight:500;font-size:11px;text-transform:uppercase;letter-spacing:.03em}.rp-wrap{overflow-x:auto}.rp-bad{color:var(--bad)}.rp-warn{color:var(--warn)}.rp-good{color:var(--good)}`;
        document.head.appendChild(st);
      }
      let evPerMin = 12, interval = 3, cExp = 3, RTT = 100, seed = 9;
      const T = 30;
      const clients = () => Math.round(Math.pow(10, cExp));
      function events() {
        const r = rng(seed * 7 + 1), out = []; let t = 0; const mean = 60 / evPerMin;
        while (true) { t += -Math.log(1 - r()) * mean; if (t >= T - 0.5) break; out.push(t); if (out.length > 200) break; }
        return out;
      }
      function sim() {
        const ev = events(), ow = RTT / 2000, rt = RTT / 1000, REQ = 700, RES = 400, PAY = 100;
        const R = {};
        // short
        { const polls = [], del = []; let useful = 0;
          for (let tp = interval; tp <= T; tp += interval) polls.push({ t: tp, n: 0 });
          ev.forEach(te => { const p = polls.find(p => p.t + ow >= te); if (p) { p.n++; del.push({ te, td: p.t + rt }); } });
          polls.forEach(p => { if (p.n) useful++; });
          R.short = { polls, del, msgs: polls.length * 2, wasted: polls.length - useful, bytes: polls.length * (REQ + RES) + ev.length * PAY, conns: 0 }; }
        // long
        { const cycles = [], del = []; let reqArr = ow, i = 0, wasted = 0;
          while (reqArr < T) {
            while (i < ev.length && ev[i] < 0) i++;
            let tr, batch = [];
            if (i < ev.length && ev[i] <= reqArr) { tr = reqArr; } else if (i < ev.length && ev[i] - reqArr < 20) tr = ev[i]; else tr = reqArr + 20;
            while (i < ev.length && ev[i] <= tr) batch.push(ev[i++]);
            if (!batch.length) wasted++;
            cycles.push({ a: reqArr, b: tr, n: batch.length });
            batch.forEach(te => del.push({ te, td: tr + ow }));
            reqArr = tr + rt;
          }
          R.long = { cycles, del, msgs: cycles.length * 2, wasted, bytes: cycles.length * (REQ + RES) + ev.length * PAY, conns: 1 }; }
        // sse
        R.sse = { del: ev.map(te => ({ te, td: te + ow })), msgs: ev.length + 1, wasted: 0, bytes: REQ + 300 + ev.length * (PAY + 20), conns: 1 };
        R.ws = { del: ev.map(te => ({ te, td: te + ow })), msgs: ev.length + 2, wasted: 0, bytes: 500 + 350 + ev.length * (PAY + 6), conns: 1 };
        Object.values(R).forEach(x => { const l = x.del.map(d => d.td - d.te); x.avg = l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0; x.max = l.length ? Math.max(...l) : 0; });
        return { R, ev };
      }
      const hint = h('p', { class: 'rp-hint' }, 'Change the event rate, polling interval, RTT or client count. Top row = events on the server; each lane shows when that protocol delivers them.');
      const sEv = slider('Event rate', { min: 1, max: 120, value: evPerMin, fmt: v => v + '/min', onInput: v => { evPerMin = v; render(); } });
      const sInt = slider('Poll interval', { min: 0.5, max: 10, step: 0.5, value: interval, fmt: v => v + ' s', onInput: v => { interval = v; render(); } });
      const sRTT = slider('RTT', { min: 10, max: 400, step: 10, value: RTT, fmt: v => v + ' ms', onInput: v => { RTT = v; render(); } });
      const sCl = slider('Clients', { min: 0, max: 6, step: 0.5, value: cExp, fmt: v => fmtNum(Math.round(Math.pow(10, v))), onInput: v => { cExp = v; render(); } });
      const bReset = button('Reset', () => { evPerMin = 12; interval = 3; RTT = 100; cExp = 3; seed = 9; sEv.set(12); sInt.set(3); sRTT.set(100); sCl.set(3); render(); });
      const bRand = button('Randomize events', () => { seed = (Math.random() * 1e6) | 0; render(); });
      const view = svg(960, 360, { class: 'rp-svg', 'aria-label': 'Event delivery timeline for four protocols' });
      const tbl = h('div', { class: 'rp-wrap' });
      const note = h('p', { class: 'sdh-note' });
      el.append(hint, h('div', { class: 'sdh-controls' }, sEv, sInt, sRTT, sCl), h('div', { class: 'sdh-controls' }, bReset, bRand), view, tbl, note);
      const NAMES = { short: 'Short polling', long: 'Long polling', sse: 'Server-Sent Events', ws: 'WebSocket' };
      function render() {
        const { R, ev } = sim(), g = [], X0 = 150, X1 = 944, X = t => X0 + t / T * (X1 - X0);
        for (let t = 0; t <= T; t += 5) { g.push(s('line', { x1: X(t), x2: X(t), y1: 28, y2: 350, stroke: 'var(--border)', 'stroke-dasharray': '2 4' })); g.push(s('text', { x: X(t), y: 14, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, t + 's')); }
        g.push(s('text', { x: 8, y: 46, 'font-size': 12, 'font-weight': 700, fill: 'var(--text)' }, 'Server events'));
        ev.forEach(t => g.push(s('path', { d: `M${X(t)},38 l5,7 l-5,7 l-5,-7 z`, fill: 'var(--accent-2)' })));
        const lane = (k, i) => {
          const y = 80 + i * 68, d = R[k].del;
          g.push(s('text', { x: 8, y: y + 4, 'font-size': 12, 'font-weight': 700, fill: 'var(--text)' }, NAMES[k]));
          g.push(s('line', { x1: X0, x2: X1, y1: y, y2: y, stroke: 'var(--border)' }));
          if (k === 'short') R.short.polls.forEach(p => g.push(s('circle', { cx: X(p.t), cy: y, r: p.n ? 5 : 4, fill: p.n ? 'var(--good)' : 'none', stroke: p.n ? 'var(--good)' : 'var(--muted)' })));
          if (k === 'long') R.long.cycles.forEach(c => g.push(s('rect', { x: X(Math.min(c.a, T)), y: y - 5, width: Math.max(2, X(Math.min(c.b, T)) - X(Math.min(c.a, T))), height: 10, rx: 3, fill: c.n ? 'var(--accent)' : 'none', stroke: c.n ? 'var(--accent)' : 'var(--muted)', opacity: 0.55 })));
          if (k === 'sse') g.push(s('rect', { x: X0, y: y - 3, width: X1 - X0, height: 6, rx: 3, fill: 'var(--accent)', opacity: 0.35 }));
          if (k === 'ws') g.push(s('rect', { x: X0, y: y - 3, width: X1 - X0, height: 6, rx: 3, fill: 'var(--good)', opacity: 0.35 }));
          d.forEach(q => {
            const lat = q.td - q.te, col = lat < 0.5 ? 'var(--good)' : lat < 2 ? 'var(--warn)' : 'var(--bad)';
            g.push(s('line', { x1: X(q.te), x2: X(Math.min(q.td, T)), y1: y + 14, y2: y + 14, stroke: col, 'stroke-width': 3 }));
            g.push(s('circle', { cx: X(Math.min(q.td, T)), cy: y + 14, r: 3.5, fill: col }));
          });
          g.push(s('text', { x: X1, y: y + 34, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, k === 'short' ? 'circles = polls (filled = returned data, hollow = wasted)' : k === 'long' ? 'bars = open held requests; gap between bars = reconnect' : k === 'sse' ? 'one long-lived response' : 'one persistent duplex connection'));
        };
        ['short', 'long', 'sse', 'ws'].forEach(lane);
        g.push(s('text', { x: 8, y: 350, 'font-size': 10, fill: 'var(--muted)' }, 'Colored bar from event to dot = delivery latency (green < 0.5 s, orange < 2 s, red slower)'));
        view.replaceChildren(...g);
        const N = clients(), evs = evPerMin / 60;
        const load = {
          short: { rps: N / interval, conns: 0, bw: N / interval * 1100 },
          long: { rps: N * (evs + 0.05), conns: N, bw: N * (evs + 0.05) * 1100 },
          sse: { rps: 0, conns: N, bw: N * evs * 120 },
          ws: { rps: 0, conns: N, bw: N * evs * 106 }
        };
        const rows = ['short', 'long', 'sse', 'ws'].map(k => {
          const r = R[k], l = load[k];
          return h('tr', {}, h('td', {}, NAMES[k]), h('td', { class: r.avg > 1 ? 'rp-bad' : r.avg > 0.3 ? 'rp-warn' : 'rp-good' }, Math.round(r.avg * 1000) + ' ms avg / ' + Math.round(r.max * 1000) + ' max'), h('td', {}, r.msgs), h('td', { class: r.wasted > 3 ? 'rp-bad' : '' }, r.wasted), h('td', {}, fmtNum(r.bytes) + 'B'), h('td', {}, fmtNum(l.rps) + ' req/s'), h('td', {}, fmtNum(l.conns) + ' open'), h('td', {}, fmtNum(l.bw) + ' B/s'));
        });
        tbl.replaceChildren(h('table', { class: 'rp-tbl' }, h('thead', {}, h('tr', {}, ['Protocol', 'Delivery latency', 'Messages (30 s, 1 client)', 'Wasted requests', 'Bytes (1 client)', 'Server load at ' + fmtNum(N) + ' clients', 'Connections held', 'Bandwidth at scale'].map(x => h('th', {}, x)))), h('tbody', {}, rows)));
        note.textContent = ev.length + ' events in 30 s. Short polling wasted ' + R.short.wasted + ' of ' + R.short.polls.length + ' polls and added up to ' + Math.round(R.short.max * 1000) + ' ms of latency; at ' + fmtNum(N) + ' clients it costs ' + fmtNum(load.short.rps) + ' requests per second even when nothing happens, while SSE/WebSocket cost nothing but ' + fmtNum(N) + ' open sockets.';
      }
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
