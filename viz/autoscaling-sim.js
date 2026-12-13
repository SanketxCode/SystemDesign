/* Autoscaling simulator: reactive vs scheduled vs predictive over a simulated day. */
SDH.registerViz('autoscaling-sim', {
  title: 'Autoscaling: reactive vs scheduled vs predictive',
  description: 'A simulated day of traffic drives a fleet of instances. Tune target CPU, cooldown, warm-up and limits, then compare how each policy over-provisions, drops requests during scale-out lag, and costs.',
  learn: [
    'Reactive scaling always lags: the metric must breach first, then instances take warm-up minutes to boot, so requests are dropped (red) at the start of a spike. A lower target CPU buys headroom for the cost of idle capacity.',
    'Scheduled scaling nails events you know about (the flash sale) but is blind to surprises; predictive scaling follows the daily rhythm smoothly but cannot see a first-time spike. Hybrid (predictive floor + reactive) is the pragmatic answer.',
    'Cooldown is a stability knob: too short and the fleet thrashes on noise (watch "scaling actions"), too long and you pay for idle servers after the peak.',
    'Increase warm-up time and watch the reactive policy get worse. Cost and dropped requests trade off against each other; there is no free setting.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('asc-css')) document.head.appendChild(h('style', { id: 'asc-css' }, `
.asc .asc-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.asc svg text{fill:var(--text);font-size:10px}.asc svg text.m{fill:var(--muted)}
.asc .wrap{overflow-x:auto}.asc .wrap svg{min-width:600px}
.asc .asc-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.asc table{border-collapse:collapse;width:100%;font-size:12px;margin:8px 0}
.asc th,.asc td{border-bottom:1px solid var(--border);padding:5px 8px;text-align:right;font-variant-numeric:tabular-nums}
.asc th:first-child,.asc td:first-child{text-align:left}.asc th{color:var(--muted);font-weight:600}
.asc tr.sel td{background:var(--surface-2);font-weight:600}
.asc .asc-read{font:12px var(--mono);color:var(--muted);margin:4px 0;min-height:2.6em}`));
    el.classList.add('asc');
    const C = 100, PRICE = 0.10, T = 1440;
    const POL = [['reactive', 'Reactive (target tracking)'], ['scheduled', 'Scheduled (hourly plan)'], ['predictive', 'Predictive (forecast)'], ['hybrid', 'Hybrid (predictive + reactive)']];
    const TR = [['steady', 'Steady'], ['diurnal', 'Diurnal (day/night)'], ['spike', 'Surprise spike'], ['flash', 'Flash sale (scheduled event)']];
    let seed = 4, traffic = 'diurnal', pol = 'reactive', target = 60, cool = 5, minN = 2, maxN = 40, warm = 3, mag = 5, cursor = 14 * 60 + 5;
    let D, FC, SCH, res = {};
    const hr = t => t / 60;
    function base(t, kind) { const x = hr(t); const day = 0.55 + 0.45 * Math.cos((x - 14) / 24 * 2 * Math.PI); return kind === 'steady' ? 450 : 750 * day * (kind === 'diurnal' ? 1 : 0.6) + (kind === 'flash' ? 0 : 0) + 0; }
    function build() {
      const rnd = kit.rng(seed); D = []; FC = []; SCH = [];
      for (let t = 0; t < T; t++) {
        let b = traffic === 'steady' ? 450 : traffic === 'flash' ? 200 : 750 * (0.45 + 0.55 * Math.cos((hr(t) - 14) / 24 * 2 * Math.PI)) * (traffic === 'spike' ? 0.6 : 1) + 80;
        let f = b, ex = 0, known = 0;
        if (traffic === 'spike' && t >= 13 * 60 && t < 13 * 60 + 25) { const u = Math.min(1, (t - 13 * 60 + 1) / 3); ex = (mag - 1) * b * u * (t > 13 * 60 + 18 ? 1 - (t - 13 * 60 - 18) / 7 : 1); }
        if (traffic === 'flash' && t >= 12 * 60) { const u = Math.min(1, (t - 12 * 60 + 1) / 8); const dec = t > 12 * 60 + 60 ? Math.exp(-(t - 12 * 60 - 60) / 25) : 1; ex = (mag * 0.6 * 200 + 400) * u * dec * 1.8; known = ex; }
        FC.push(f); SCH.push(f + known);
        D.push(Math.max(10, (b + ex) * (1 + (rnd() - 0.5) * 0.12)));
      }
    }
    function sim(p) {
      const need = d => Math.ceil(d / (C * target / 100)), clamp = n => Math.max(minN, Math.min(maxN, n));
      const blk = []; for (let H = 0; H < 24; H++) blk.push(Math.max(...SCH.slice(H * 60, H * 60 + 60)));
      let active = clamp(need(D[0])), pend = [], last = -1e9, actions = 0, cost = 0, drop = 0, tot = 0, idle = 0, breach = 0;
      const out = { act: [], pen: [], cpu: [], drp: [] }, cpuH = [];
      for (let t = 0; t < T; t++) {
        pend = pend.filter(q => { if (q.r <= t) { active += q.n; return false; } return true; });
        const cap = active * C, served = Math.min(D[t], cap), cpu = served / cap; cpuH.push(cpu); if (cpuH.length > 2) cpuH.shift();
        const m = cpuH.reduce((a, b) => a + b, 0) / cpuH.length, pn = pend.reduce((a, q) => a + q.n, 0), total = active + pn;
        let want = total, reNeed = total;
        if (m > target / 100) reNeed = Math.ceil(total * m / (target / 100)); else if (m < target / 100 * 0.75) reNeed = Math.max(Math.ceil(total * m / (target / 100)), total - Math.max(1, Math.floor(total * 0.15)));
        const la = t + warm + 3, preNeed = need(FC[Math.min(T - 1, la)]), schNeed = need(blk[Math.floor(Math.min(T - 1, t + warm + 2) / 60)]);
        let useCool = false;
        if (p === 'reactive') { want = reNeed; useCool = true; } else if (p === 'scheduled') want = schNeed; else if (p === 'predictive') want = preNeed; else { want = Math.max(preNeed, reNeed); useCool = true; }
        want = clamp(want);
        if (want > total) { pend.push({ r: t + warm + 1, n: want - total }); last = t; actions++; }
        else if (want < total && (!useCool || t - last >= cool)) { let rm = total - want; while (rm > 0 && pend.length) { const q = pend[pend.length - 1]; const d = Math.min(rm, q.n); q.n -= d; rm -= d; if (!q.n) pend.pop(); } active -= rm; last = t; actions++; }
        out.act.push(active); out.pen.push(pend.reduce((a, q) => a + q.n, 0)); out.cpu.push(cpu); out.drp.push(Math.max(0, D[t] - cap));
        cost += (active + out.pen[t]) * PRICE / 60; drop += out.drp[t]; tot += D[t]; idle += Math.max(0, cap - D[t]) / Math.max(cap, 1); if (cpu > 0.9 || out.drp[t] > 0) breach++;
      }
      Object.assign(out, { cost, dropPct: 100 * drop / tot, actions, idle: 100 * idle / T, breach });
      return out;
    }
    function run() { build(); POL.forEach(([k]) => { res[k] = sim(k); }); }
    // ---- drawing ----
    const W = 720, X0 = 44, X1 = 708, H1 = 230, H2 = 100;
    const svg = kit.svg(W, 36 + H1 + 36 + H2 + 30, { 'aria-label': 'Demand versus capacity and CPU utilization over a simulated 24 hour day' });
    const dyn = s('g'); svg.append(dyn);
    const xo = t => X0 + t / (T - 1) * (X1 - X0);
    function draw() {
      dyn.textContent = ''; const r = res[pol];
      const ymax = Math.max(...D, ...r.act.map((a, i) => (a + r.pen[i]) * C)) * 1.08, Y0 = 28, Y1 = Y0 + H1, yo = v => Y1 - v / ymax * (Y1 - Y0);
      dyn.append(s('text', { x: 8, y: 16, class: 'm' }, 'demand (req/s) vs serving capacity (active instances x 100 req/s)'), s('rect', { x: X0, y: Y0, width: X1 - X0, height: H1, fill: 'var(--surface)', stroke: 'var(--border)' }));
      for (let g = 0; g <= 24; g += 3) { dyn.append(s('line', { x1: xo(g * 60 - (g === 24 ? 1 : 0)), x2: xo(g * 60 - (g === 24 ? 1 : 0)), y1: Y0, y2: Y1 + 3, stroke: 'var(--border)', 'stroke-dasharray': '2 4' }), s('text', { x: xo(g * 60 - (g === 24 ? 1 : 0)), y: Y1 + 14, 'text-anchor': 'middle', class: 'm' }, String(g % 24).padStart(2, '0') + ':00')); }
      // waste (capacity above demand) and dropped (demand above capacity)
      let wp = '', dp = '';
      for (let t = 0; t < T; t++) { const cap = r.act[t] * C; const x = xo(t), w = (X1 - X0) / T + .3; if (cap > D[t]) wp += `<r x="${x}" y="${yo(cap)}" w="${w}" h="${yo(D[t]) - yo(cap)}"/>`; }
      const mkRect = (t0, t1, yA, yB, fill, op) => s('rect', { x: xo(t0), y: Math.min(yA, yB), width: Math.max(.6, xo(t1) - xo(t0)), height: Math.abs(yB - yA), fill, opacity: op });
      let t = 0; while (t < T) { const up = r.act[t] * C >= D[t]; let t1 = t; while (t1 < T && (r.act[t1] * C >= D[t1]) === up) t1++;
        const pa = [], pb = []; for (let i = t; i < t1; i++) { pa.push(xo(i).toFixed(1) + ',' + yo(r.act[i] * C).toFixed(1)); pb.push(xo(i).toFixed(1) + ',' + yo(D[i]).toFixed(1)); }
        dyn.append(s('polygon', { points: pa.concat(pb.reverse()).join(' '), fill: up ? 'var(--good)' : 'var(--bad)', opacity: up ? .18 : .75 })); t = t1; }
      const lineD = D.map((v, i) => xo(i).toFixed(1) + ',' + yo(v).toFixed(1)).join(' ');
      const stepCap = r.act.map((a, i) => xo(i).toFixed(1) + ',' + yo(a * C).toFixed(1)).join(' '), stepAll = r.act.map((a, i) => xo(i).toFixed(1) + ',' + yo((a + r.pen[i]) * C).toFixed(1)).join(' ');
      dyn.append(s('polyline', { points: stepAll, fill: 'none', stroke: 'var(--warn)', 'stroke-width': 1.2, 'stroke-dasharray': '3 3' }), s('polyline', { points: stepCap, fill: 'none', stroke: 'var(--good)', 'stroke-width': 2 }), s('polyline', { points: lineD, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.6 }));
      dyn.append(s('text', { x: X1 - 4, y: Y0 + 12, 'text-anchor': 'end', style: 'fill:var(--accent)' }, 'demand'), s('text', { x: X1 - 4, y: Y0 + 24, 'text-anchor': 'end', style: 'fill:var(--good)' }, 'capacity (green shade = idle waste)'), s('text', { x: X1 - 4, y: Y0 + 36, 'text-anchor': 'end', style: 'fill:var(--warn)' }, 'incl. warming instances (dashed)'), s('text', { x: X1 - 4, y: Y0 + 48, 'text-anchor': 'end', style: 'fill:var(--bad)' }, 'red = dropped requests'));
      dyn.append(s('text', { x: X0 - 4, y: Y0 + 8, 'text-anchor': 'end', class: 'm' }, Math.round(ymax)), s('text', { x: X0 - 4, y: Y1, 'text-anchor': 'end', class: 'm' }, '0'));
      // cpu chart
      const Z0 = Y1 + 34, Z1 = Z0 + H2, zo = v => Z1 - Math.min(1, v) * (Z1 - Z0);
      dyn.append(s('text', { x: 8, y: Z0 - 6, class: 'm' }, 'CPU utilization of active instances (dashed = target ' + target + '%)'), s('rect', { x: X0, y: Z0, width: X1 - X0, height: H2, fill: 'var(--surface)', stroke: 'var(--border)' }),
        s('polyline', { points: r.cpu.map((v, i) => xo(i).toFixed(1) + ',' + zo(v).toFixed(1)).join(' '), fill: 'none', stroke: 'var(--accent-2)', 'stroke-width': 1.3 }),
        s('line', { x1: X0, x2: X1, y1: zo(target / 100), y2: zo(target / 100), stroke: 'var(--warn)', 'stroke-dasharray': '5 4', 'stroke-width': 1.5 }), s('text', { x: X0 - 4, y: Z0 + 8, 'text-anchor': 'end', class: 'm' }, '100%'), s('text', { x: X0 - 4, y: Z1, 'text-anchor': 'end', class: 'm' }, '0%'));
      // cursor
      dyn.append(s('line', { x1: xo(cursor), x2: xo(cursor), y1: Y0, y2: Z1, stroke: 'var(--text)', 'stroke-width': 1.2, opacity: .8 }));
      const hh = String(Math.floor(cursor / 60)).padStart(2, '0') + ':' + String(cursor % 60).padStart(2, '0');
      read.textContent = `${hh}  demand ${Math.round(D[cursor])} req/s | active ${r.act[cursor]} (+${r.pen[cursor]} warming) = ${r.act[cursor] * C} req/s capacity | CPU ${Math.round(r.cpu[cursor] * 100)}% | dropping ${Math.round(r.drp[cursor])} req/s`;
      stats.cost.set('$' + r.cost.toFixed(2)); stats.drop.set(r.dropPct.toFixed(2) + '%'); stats.idle.set(Math.round(r.idle) + '%'); stats.act.set(r.actions); stats.br.set(r.breach + ' min');
      const peakN = Math.ceil(Math.max(...D) / (C * target / 100)), fixedCost = Math.min(maxN, peakN) * 24 * PRICE; stats.fix.set('$' + fixedCost.toFixed(2));
      tbody.textContent = '';
      POL.forEach(([k, n]) => { const q = res[k]; tbody.append(h('tr', { class: k === pol ? 'sel' : '' }, h('td', {}, n), h('td', {}, '$' + q.cost.toFixed(2)), h('td', {}, q.dropPct.toFixed(2) + '%'), h('td', {}, Math.round(q.idle) + '%'), h('td', {}, q.actions), h('td', {}, q.breach))); });
    }
    const stats = { cost: kit.stat('Cost / day', '-'), fix: kit.stat('Fixed at peak', '-'), drop: kit.stat('Requests dropped', '-'), idle: kit.stat('Idle capacity', '-'), act: kit.stat('Scaling actions', '-'), br: kit.stat('Minutes overloaded', '-') };
    const read = h('div', { class: 'asc-read', 'aria-live': 'off' }), tbody = h('tbody');
    const upd = () => { run(); draw(); };
    const timeS = kit.slider('Inspect time', { min: 0, max: T - 1, step: 5, value: cursor, fmt: v => String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'), onInput: v => { cursor = v; draw(); } });
    const trafficSel = kit.select('Traffic', TR, v => { traffic = v; if (v === 'spike') cursor = 13 * 60 + 8; else if (v === 'flash') cursor = 12 * 60 + 8; timeS.set(cursor); upd(); }, traffic), polSel = kit.select('Policy', POL, v => { pol = v; draw(); }, pol);
    const magS = kit.slider('Spike size', { min: 2, max: 10, value: mag, fmt: v => v + 'x', onInput: v => { mag = v; upd(); } });
    const tgtS = kit.slider('Target CPU', { min: 30, max: 90, step: 5, value: target, fmt: v => v + '%', onInput: v => { target = v; upd(); } }), coolS = kit.slider('Cooldown', { min: 0, max: 30, value: cool, fmt: v => v + ' min', onInput: v => { cool = v; upd(); } }), warmS = kit.slider('Warm-up', { min: 0, max: 10, value: warm, fmt: v => v + ' min', onInput: v => { warm = v; upd(); } });
    const minS = kit.slider('Min', { min: 1, max: 20, value: minN, onInput: v => { minN = v; if (maxN < v) { maxN = v; maxS.set(v); } upd(); } }), maxS = kit.slider('Max', { min: 5, max: 100, value: maxN, onInput: v => { maxN = v; upd(); } });
    el.append(h('p', { class: 'asc-ins' }, 'Choose "Surprise spike" or "Flash sale", then compare the four policies in the table below. Drag "Inspect time" to read numbers at any minute.'),
      kit.panel(trafficSel, polSel, magS),
      kit.panel(tgtS, coolS, warmS, minS, maxS),
      kit.panel(timeS, kit.button('Reset', () => { seed = 4; traffic = 'diurnal'; pol = 'reactive'; target = 60; cool = 5; minN = 2; maxN = 40; warm = 3; mag = 5; cursor = 845; trafficSel.querySelector('select').value = traffic; polSel.querySelector('select').value = pol; magS.set(mag); tgtS.set(target); coolS.set(cool); warmS.set(warm); minS.set(minN); maxS.set(maxN); timeS.set(cursor); upd(); }), kit.button('Randomize noise', () => { seed = 1 + Math.floor(Math.random() * 99999); upd(); })),
      h('div', { class: 'wrap' }, svg), read, h('div', { class: 'asc-stats' }, Object.values(stats)),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Policy (same traffic, same limits)'), h('th', {}, 'Cost'), h('th', {}, 'Dropped'), h('th', {}, 'Idle'), h('th', {}, 'Actions'), h('th', {}, 'Overloaded'))), tbody));
    run(); draw();
  }
});
