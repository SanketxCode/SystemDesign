/* viz/autoscaling-sim.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] autoscaling-sim.js:', e); } })();

/* viz/availability-calculator.js */
;(function(){ try {
/* Availability calculator: nines table and series/parallel/k-of-n composition. */
(function () {
  const YEAR = 365.25 * 86400, MONTH = YEAR / 12, WEEK = 7 * 86400, DAY = 86400;
  function choose(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }
  // unavailability of a k-of-n group of identical nodes (needs >= k up), computed without cancellation
  function kOfN(a, n, k) { const u = 1 - a; let U = 0; for (let i = 0; i < k; i++) U += choose(n, i) * Math.pow(a, i) * Math.pow(u, n - i); return Math.min(1, U); }
  // active-passive: primary a, standby a, failover success f, failover time (s) per primary failure, failures per year
  function failover(a, f, secs, perYear) { const u = 1 - a; const U0 = u * (1 - a * f); const extra = Math.min(1, (perYear * secs) / YEAR); return Math.min(1, U0 + extra * a); }
  function tierU(t) {
    const a = Math.min(1, Math.max(0, t.avail / 100));
    if (t.mode === 'ha') return kOfN(a, Math.max(1, Math.round(t.n)), Math.min(Math.max(1, Math.round(t.k)), Math.max(1, Math.round(t.n))));
    if (t.mode === 'fo') return failover(a, Math.min(1, Math.max(0, t.f / 100)), t.secs, t.perYear);
    return 1 - a;
  }
  function seriesU(us) { let s = 0; for (const u of us) s += Math.log1p(-Math.min(u, 1 - 1e-15)); return -Math.expm1(s); }
  const nines = U => U <= 0 ? Infinity : -Math.log10(U);
  const pct = U => { if (U <= 0) return '100%'; if (U < 1e-8) return '99.999999+%'; const d = Math.min(9, Math.max(2, Math.ceil(-Math.log10(U)) - 1)); return ((1 - U) * 100).toFixed(d) + '%'; };
  const dur = s => { if (s < 0.001) return '0 s'; if (s < 1) return (s * 1000).toFixed(0) + ' ms'; if (s < 60) return s.toFixed(1) + ' s'; if (s < 3600) return Math.floor(s / 60) + ' min ' + Math.round(s % 60) + ' s'; if (s < 86400) return Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min'; return (s / 86400).toFixed(1) + ' days'; };

  SDH.registerViz('availability-calculator', {
    title: 'Availability and nines calculator',
    description: 'Compose components in series, in parallel (k-of-n) and with failover, and see the resulting availability and downtime per year. Includes the nines table and common cloud SLAs.',
    learn: [
      'Series multiplies: every dependency in the request path lowers availability, so five 99.9% services give about 99.5%. The chain is weaker than its weakest link.',
      'Parallel redundancy multiplies unavailability instead: two independent 99% nodes give 99.99%. But the extra nines only appear if failures are independent and failover actually works (set failover success below 100% to see it erode).',
      'Each extra nine cuts allowed downtime by 10x: 99.9% is about 8.8 hours a year, 99.99% about 53 minutes, 99.999% about 5 minutes.',
      'The least redundant tier dominates the total. Add a replica to the weakest tier first, not the strongest.'
    ],
    calc: { kOfN, failover, tierU, seriesU, nines, pct, dur },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('avc-css')) document.head.appendChild(h('style', { id: 'avc-css' }, `
.avc .avc-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.avc svg text{fill:var(--text);font-size:11px}.avc svg text.m{fill:var(--muted)}
.avc .wrap{overflow-x:auto}.avc .wrap svg{min-width:560px}
.avc .avc-tiers{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin:10px 0}
.avc .avc-card{border:1px solid var(--border);border-radius:10px;background:var(--surface-2);padding:10px;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--muted)}
.avc .avc-card.weak{border-color:var(--bad)}
.avc .avc-card label{display:flex;justify-content:space-between;align-items:center;gap:8px}
.avc .avc-card input,.avc .avc-card select{font:inherit;font-size:13px;padding:4px 6px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);width:96px;font-family:var(--mono)}
.avc .avc-card input.nm{width:100%;font-family:var(--font);font-weight:700}
.avc .avc-card select{width:auto;max-width:100%;font-family:var(--font)}
.avc .avc-card .ha,.avc .avc-card .fo{display:none;flex-direction:column;gap:6px}
.avc .avc-card[data-mode=ha] .ha,.avc .avc-card[data-mode=fo] .fo{display:flex}
.avc .avc-card .res{color:var(--text);font-family:var(--mono);font-size:12px}
.avc .avc-big{display:flex;flex-wrap:wrap;gap:10px;margin:10px 0}
.avc table{border-collapse:collapse;width:100%;font-size:12px;min-width:480px}
.avc th,.avc td{border-bottom:1px solid var(--border);padding:5px 8px;text-align:right;font-variant-numeric:tabular-nums}
.avc th:first-child,.avc td:first-child{text-align:left}.avc th{color:var(--muted);font-weight:600}
.avc tr.hl td{background:var(--surface-2);font-weight:700;color:var(--accent)}
.avc tr.pick{cursor:pointer}.avc tr.pick:hover td{background:var(--surface-2)}.avc tr.pick:focus-visible{outline:2px solid var(--accent)}
.avc .avc-h{margin:14px 0 4px;font-size:14px;font-weight:700}`));
      el.classList.add('avc');
      let tiers, n = 0;
      const mkTier = o => Object.assign({ id: ++n, name: 'Component', avail: 99.9, mode: 'single', n: 2, k: 1, f: 95, secs: 30, perYear: 2 }, o);
      const EX = {
        single: () => [mkTier({ name: 'Load balancer', avail: 99.99 }), mkTier({ name: 'App server', avail: 99.9 }), mkTier({ name: 'Database', avail: 99.95 })],
        ha: () => [mkTier({ name: 'Load balancer', avail: 99.99, mode: 'ha', n: 2, k: 1 }), mkTier({ name: 'App servers (2 of 3)', avail: 99.9, mode: 'ha', n: 3, k: 2 }), mkTier({ name: 'DB primary + standby', avail: 99.95, mode: 'fo', f: 95, secs: 30, perYear: 2 })],
        az: () => [mkTier({ name: 'DNS / edge', avail: 99.99 }), mkTier({ name: 'Load balancer (3 AZ)', avail: 99.9, mode: 'ha', n: 3, k: 1 }), mkTier({ name: 'App (3 AZ, 2 needed)', avail: 99.9, mode: 'ha', n: 3, k: 2 }), mkTier({ name: 'DB cluster (3 nodes, 2 quorum)', avail: 99.9, mode: 'ha', n: 3, k: 2 })],
        micro: () => Array.from({ length: 8 }, (_, i) => mkTier({ name: 'Service ' + (i + 1), avail: 99.9 }))
      };
      const SLAS = [['EC2 (region-level SLA)', 99.99], ['S3 Standard (SLA)', 99.9], ['RDS Multi-AZ (SLA)', 99.95], ['Lambda (SLA)', 99.95], ['DynamoDB (standard tables SLA)', 99.99], ['Cloud load balancer (typical)', 99.99], ['A typical single VM', 99.5], ['Your own single server (no SLA)', 99.0]];
      const cards = h('div', { class: 'avc-tiers' }), big = h('div', { class: 'avc-big' });
      const sTot = kit.stat('System availability', '-'), sNines = kit.stat('Nines', '-'), sYear = kit.stat('Downtime / year', '-'), sMonth = kit.stat('Downtime / month', '-'), sWeak = kit.stat('Weakest tier', '-');
      big.append(sTot, sNines, sYear, sMonth, sWeak);
      const svg = kit.svg(720, 160, { 'aria-label': 'Request path through tiers in series; redundant nodes stacked' }), dia = s('g'); svg.append(dia);
      const tb = h('tbody'), slaBody = h('tbody'), chainOut = h('div', { class: 'sdh-note', style: { color: 'var(--text)' } });
      const NT = [[90], [95], [99], [99.5], [99.9], [99.95], [99.99], [99.999], [99.9999]];
      function field(label, input) { return h('label', {}, label, input); }
      function num(t, key, min, max, step) { const i = h('input', { type: 'number', min, max, step: step || 'any', value: t[key] }); i.addEventListener('input', () => { const v = parseFloat(i.value); if (isFinite(v)) { t[key] = v; recalc(); } }); return i; }
      function buildCards() {
        cards.textContent = '';
        tiers.forEach(t => {
          const nm = h('input', { class: 'nm', type: 'text', value: t.name, 'aria-label': 'Tier name' }); nm.addEventListener('input', () => { t.name = nm.value; recalc(); });
          const md = h('select', { 'aria-label': 'Redundancy mode' }, [['single', 'Single node (series)'], ['ha', 'Active-active: k of n up'], ['fo', 'Active-passive failover']].map(([v, l]) => h('option', { value: v, selected: v === t.mode }, l)));
          const card = h('div', { class: 'avc-card', 'data-mode': t.mode }); t.card = card;
          md.addEventListener('change', () => { t.mode = md.value; card.setAttribute('data-mode', t.mode); recalc(); });
          const rm = kit.button('Remove', () => { tiers = tiers.filter(x => x !== t); buildCards(); recalc(); }, { kind: 'danger' });
          t.res = h('div', { class: 'res' });
          card.append(nm, field('Node availability %', num(t, 'avail', 0, 100, 'any')), md,
            h('div', { class: 'ha' }, field('Nodes (n)', num(t, 'n', 1, 12, 1)), field('Needed up (k)', num(t, 'k', 1, 12, 1))),
            h('div', { class: 'fo' }, field('Failover success %', num(t, 'f', 0, 100)), field('Failover time (s)', num(t, 'secs', 0, 3600)), field('Primary failures / yr', num(t, 'perYear', 0, 365))),
            t.res, rm);
          cards.append(card);
        });
      }
      function recalc() {
        const us = tiers.map(tierU), U = seriesU(us), w = us.reduce((b, u, i) => u > us[b] ? i : b, 0);
        tiers.forEach((t, i) => { t.res.textContent = 'tier: ' + pct(us[i]) + '  (' + dur(us[i] * YEAR) + '/yr down)'; t.card.classList.toggle('weak', tiers.length > 1 && i === w); });
        sTot.set(tiers.length ? pct(U) : '-'); sNines.set(tiers.length ? (nines(U) === Infinity ? 'inf' : nines(U).toFixed(2)) : '-'); sYear.set(dur(U * YEAR)); sMonth.set(dur(U * MONTH)); sWeak.set(tiers.length ? tiers[w].name.slice(0, 18) : '-');
        // diagram
        dia.textContent = ''; const cw = Math.min(150, 700 / Math.max(1, tiers.length)), x0 = 10;
        dia.append(s('text', { x: 8, y: 14, class: 'm' }, 'request path (series) - stacked boxes are redundant nodes'));
        tiers.forEach((t, i) => {
          const cx = x0 + i * cw + cw / 2, cnt = t.mode === 'single' ? 1 : t.mode === 'fo' ? 2 : Math.max(1, Math.min(5, Math.round(t.n))), need = t.mode === 'ha' ? Math.min(Math.round(t.k), cnt) : 1;
          for (let j = 0; j < cnt; j++) dia.append(s('rect', { x: cx - 28, y: 26 + j * 22, width: 56, height: 17, rx: 4, fill: 'var(--node-fill)', stroke: i === w && tiers.length > 1 ? 'var(--bad)' : (t.mode === 'fo' && j === 1 ? 'var(--muted)' : 'var(--accent)'), 'stroke-dasharray': t.mode === 'fo' && j === 1 ? '3 2' : null, 'stroke-width': 1.5 }), s('text', { x: cx, y: 38 + j * 22, 'text-anchor': 'middle', class: 'm' }, t.mode === 'fo' ? (j ? 'standby' : 'primary') : (j < need ? 'needed' : 'spare')));
          const by = 26 + Math.max(1, cnt) * 22 + 8;
          dia.append(s('text', { x: cx, y: by + 6, 'text-anchor': 'middle', style: 'font-weight:600' }, t.name.length > 20 ? t.name.slice(0, 19) + '…' : t.name), s('text', { x: cx, y: by + 20, 'text-anchor': 'middle', class: 'm' }, pct(us[i])));
          if (i < tiers.length - 1) dia.append(s('line', { x1: cx + 30, x2: cx + cw - 30, y1: 34, y2: 34, stroke: 'var(--muted)' }));
        });
        // nines table
        tb.textContent = ''; const near = NT.reduce((b, r, i) => Math.abs(Math.log10(100 - r[0]) - Math.log10(Math.max(1e-9, 100 - (1 - U) * 100))) < Math.abs(Math.log10(100 - NT[b][0]) - Math.log10(Math.max(1e-9, 100 - (1 - U) * 100))) ? i : b, 0);
        NT.forEach(([a], i) => { const u = 1 - a / 100; tb.append(h('tr', { class: i === near && tiers.length ? 'hl' : '' }, h('td', {}, a + '%'), h('td', {}, dur(u * YEAR)), h('td', {}, dur(u * MONTH)), h('td', {}, dur(u * WEEK)), h('td', {}, dur(u * DAY)))); });
      }
      function load(k) { tiers = EX[k](); buildCards(); recalc(); }
      SLAS.forEach(([nme, a]) => { const tr = h('tr', { class: 'pick', tabindex: '0', title: 'Add as a tier', role: 'button' }, h('td', {}, nme), h('td', {}, a + '%'), h('td', {}, dur((1 - a / 100) * YEAR) + ' / yr')); const add = () => { tiers.push(mkTier({ name: nme, avail: a })); buildCards(); recalc(); }; tr.addEventListener('click', add); tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(); } }); slaBody.append(tr); });
      // chain demo
      const cA = kit.slider('Each service', { min: 90, max: 99.99, step: 0.01, value: 99.9, fmt: v => v + '%', onInput: () => chain() }), cN = kit.slider('Count', { min: 1, max: 20, value: 5, onInput: () => chain() });
      function chain() { const a = cA.get() / 100, k = cN.get(); const ser = Math.pow(a, k), par = kOfN(a, k, 1); chainOut.textContent = k + ' x ' + (a * 100).toFixed(2) + '% IN SERIES = ' + pct(1 - ser) + ' (' + dur((1 - ser) * YEAR) + ' down per year)    |    ' + k + ' x ' + (a * 100).toFixed(2) + '% IN PARALLEL (any 1 up) = ' + pct(par) + ' (' + dur(par * YEAR) + ' down per year)'; }
      el.append(h('p', { class: 'avc-ins' }, 'Load an architecture, then lower one tier\'s availability or change its redundancy and watch the system total, the weakest tier (red) and the downtime respond.'),
        kit.panel(kit.button('Single path (no redundancy)', () => load('single')), kit.button('Redundant 3-tier', () => load('ha'), { kind: 'primary' }), kit.button('Multi-AZ', () => load('az')), kit.button('8 microservices in series', () => load('micro')), kit.button('Add tier', () => { tiers.push(mkTier({ name: 'New tier ' + (tiers.length + 1) })); buildCards(); recalc(); }), kit.button('Reset', () => load('ha'))),
        big, h('div', { class: 'wrap' }, svg), cards,
        h('div', { class: 'avc-h' }, 'Chain demo: the microservice tax and the redundancy bonus'), kit.panel(cA, cN), chainOut,
        h('div', { class: 'avc-h' }, 'The nines (the highlighted row is closest to your system)'), h('div', { class: 'wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Availability'), h('th', {}, 'Down / year'), h('th', {}, 'Down / month'), h('th', {}, 'Down / week'), h('th', {}, 'Down / day'))), tb)),
        h('div', { class: 'avc-h' }, 'Common published SLAs (click to add as a tier; check the provider for current terms)'), h('div', { class: 'wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Service'), h('th', {}, 'Availability'), h('th', {}, 'Allowed downtime'))), slaBody)),
        h('p', { class: 'sdh-note' }, 'Assumes independent failures. Real outages are correlated (shared region, bad deploy, common dependency), so measured availability is usually below the computed figure. Year = 365.25 days.'));
      load('ha'); chain();
    }
  });
})();

} catch (e) { console.error('[bundle] availability-calculator.js:', e); } })();

/* viz/bloom-filter.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] bloom-filter.js:', e); } })();

/* viz/cache-eviction.js */
;(function(){ try {
/* Cache eviction policies side by side. */
SDH.registerViz('cache-eviction', {
  title: 'Cache eviction policies side by side',
  description: 'One access stream drives LRU, LFU, FIFO, Random and 2Q caches of the same size. Change the pattern or capacity and watch hit ratios diverge.',
  learn: [
    'Pick "Hot set + scan": a one-time scan flushes LRU and FIFO (scan pollution) while LFU and 2Q keep the hot keys. That is why Redis offers LFU and why databases use scan-resistant buffer pools.',
    'Pick "Shifting hot set": LFU clings to yesterday\'s hot keys (high counts) and misses the new ones. Pure LFU needs aging/decay.',
    'Pick "Loop": with capacity just below the loop length, LRU, FIFO and pure LFU score 0% (every key is evicted just before reuse) while Random does better. Raise capacity past the loop and everything snaps to ~100%.',
    'There is no best policy, only a best policy for an access pattern. Turn on TTL to see expiry cause misses even for perfectly cached keys.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('cev-css')) document.head.appendChild(h('style', { id: 'cev-css' }, `
.cev .cev-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.cev svg text{fill:var(--text);font-size:11px}.cev svg text.m{fill:var(--muted)}
.cev .wrap{overflow-x:auto}.cev .wrap svg{min-width:600px}
.cev .cev-cur{font:13px var(--mono);margin:6px 0;color:var(--text);min-height:1.4em}`));
    el.classList.add('cev');
    const PATS = [['zipf', 'Zipf (popular keys)'], ['scan', 'Hot set + one-time scan'], ['shift', 'Shifting hot set'], ['loop', 'Loop over 12 keys'], ['uniform', 'Uniform random (40 keys)']];
    let seed = 5, rnd, cap = 8, pat = 'scan', ttlOn = false, ttl = 40, speed = 8, running = false, acc = 0;
    let stream, pols, hist, cur;
    // ---- policies ----
    function LRU(c) { const a = []; return { name: 'LRU', a, has: k => a.includes(k), hit(k) { a.splice(a.indexOf(k), 1); a.push(k); }, add(k) { let ev = null; if (a.length >= c) ev = a.shift(); a.push(k); return ev; }, del(k) { const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); }, list: () => a }; }
    function FIFO(c) { const a = []; return { name: 'FIFO', a, has: k => a.includes(k), hit() { }, add(k) { let ev = null; if (a.length >= c) ev = a.shift(); a.push(k); return ev; }, del(k) { const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); }, list: () => a }; }
    function LFU(c) { const a = []; let t = 0; return { name: 'LFU', a, has: k => a.some(e => e.k === k), hit(k) { const e = a.find(e => e.k === k); e.f++; e.t = ++t; }, add(k) { let ev = null; if (a.length >= c) { let bi = 0; a.forEach((e, i) => { if (e.f < a[bi].f || (e.f === a[bi].f && e.t < a[bi].t)) bi = i; }); ev = a.splice(bi, 1)[0].k; } a.push({ k, f: 1, t: ++t }); return ev; }, del(k) { const i = a.findIndex(e => e.k === k); if (i >= 0) a.splice(i, 1); }, list: () => a.map(e => e.k), badge: k => 'f=' + a.find(e => e.k === k).f }; }
    function RND(c, r) { const a = []; return { name: 'Random', a, has: k => a.includes(k), hit() { }, add(k) { let ev = null; if (a.length >= c) ev = a.splice(Math.floor(r() * a.length), 1)[0]; a.push(k); return ev; }, del(k) { const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); }, list: () => a }; }
    function Q2(c) { const c1 = Math.max(1, Math.round(c * .25)), cm = Math.max(1, c - c1), a1 = [], am = [], gh = [];
      return { name: '2Q', has: k => a1.includes(k) || am.includes(k), hit(k) { const i = am.indexOf(k); if (i >= 0) { am.splice(i, 1); am.push(k); } },
        add(k) { let ev = null; const g = gh.indexOf(k); if (g >= 0) { gh.splice(g, 1); if (am.length >= cm) ev = am.shift(); am.push(k); } else { if (a1.length >= c1) { ev = a1.shift(); gh.push(ev); if (gh.length > Math.max(2, c >> 1)) gh.shift(); } a1.push(k); } return ev; },
        del(k) { for (const L of [a1, am]) { const i = L.indexOf(k); if (i >= 0) L.splice(i, 1); } }, list: () => am.concat(a1), badge: k => am.includes(k) ? 'hot' : 'new' }; }
    const MK = [c => LRU(c), c => LFU(c), c => FIFO(c), (c, r) => RND(c, r), c => Q2(c)];
    // ---- stream ----
    let zcdf, scanCtr, hotRnd;
    function gen(i) {
      switch (pat) {
        case 'zipf': { const u = rnd(); return 1 + zcdf.findIndex(x => u <= x); }
        case 'scan': { const ph = i % 42; if (ph < 30) return 1 + Math.floor(rnd() * 5); return 1000 + (scanCtr++); }
        case 'shift': { const base = Math.floor(i / 150) * 100; return rnd() < .85 ? base + 1 + Math.floor(rnd() * 6) : base + 20 + Math.floor(rnd() * 30); }
        case 'loop': return 1 + (i % 12);
        default: return 1 + Math.floor(rnd() * 40);
      }
    }
    function init() {
      rnd = kit.rng(seed); scanCtr = 0; stream = [];
      const w = []; let sum = 0; for (let k = 1; k <= 100; k++) { sum += 1 / k; w.push(sum); } zcdf = w.map(x => x / sum);
      rebuild(true);
    }
    function rebuild(fresh) {
      pols = MK.map((m, i) => ({ p: m(cap, kit.rng(seed + i)), born: {}, hits: 0, n: 0, win: [], last: null, curve: [] }));
      const old = stream.slice(); if (fresh) stream = [];
      for (const k of old) feed(k, false);
      if (fresh) { for (let i = 0; i < 1; i++) advance(); }
      draw();
    }
    function feed(k, record) {
      const t = (record === false ? pols[0].n : pols[0].n);
      pols.forEach(P => {
        const p = P.p; const now = P.n;
        if (ttlOn && p.has(k) && now - P.born[k] >= ttl) { p.del(k); }
        let hit = p.has(k), ev = null;
        if (hit) p.hit(k); else { ev = p.add(k); P.born[k] = now; }
        P.n++; if (hit) P.hits++; P.win.push(hit ? 1 : 0); if (P.win.length > 50) P.win.shift();
        P.last = { k, hit, ev };
        P.curve.push(P.win.reduce((a, b) => a + b, 0) / P.win.length);
      });
      cur = k;
    }
    function advance() { const i = stream.length; const k = gen(i); stream.push(k); feed(k); }
    const W = 720, RH = 44, X0 = 150, CH = 170, H = 44 + MK.length * RH + 30 + CH + 24;
    const svg = kit.svg(W, H, { 'aria-label': 'Cache contents per policy and rolling hit ratio chart' });
    const dyn = s('g'); svg.append(dyn);
    const COL = ['var(--accent)', 'var(--accent-2)', 'var(--good)', 'var(--warn)', 'var(--bad)'];
    function cls(k) { return k >= 1000 ? 'scan' : (pat === 'shift' ? (k % 100 <= 6 ? 'hot' : 'cold') : (pat === 'scan' ? 'hot' : 'x')); }
    function draw() {
      dyn.textContent = '';
      const cw = Math.min(40, Math.floor((W - X0 - 10) / cap) - 3);
      pols.forEach((P, i) => {
        const y = 40 + i * RH, pr = P.n ? Math.round(100 * P.hits / P.n) : 0;
        dyn.append(s('rect', { x: 2, y, width: W - 4, height: RH - 5, rx: 8, fill: 'var(--node-fill)', stroke: 'var(--border)' }),
          s('rect', { x: 2, y: y + 6, width: 4, height: RH - 17, fill: COL[i] }),
          s('text', { x: 14, y: y + 17, style: 'font-weight:700' }, P.p.name), s('text', { x: 14, y: y + 31, class: 'm' }, P.n ? 'hit ratio ' + pr + '%  ' + (P.last.hit ? 'HIT' : 'MISS') : '-'));
        const L = P.p.list();
        for (let j = 0; j < cap; j++) {
          const k = L[j], x = X0 + j * (cw + 3);
          const isLast = k != null && P.last && P.last.k === k;
          const c = k == null ? 'none' : cls(k) === 'scan' ? 'var(--warn)' : cls(k) === 'cold' ? 'var(--muted)' : 'var(--accent)';
          dyn.append(s('rect', { x, y: y + 5, width: cw, height: RH - 15, rx: 4, fill: k == null ? 'var(--surface-2)' : 'var(--surface)', stroke: isLast ? (P.last.hit ? 'var(--good)' : 'var(--bad)') : (k == null ? 'var(--border)' : c), 'stroke-width': isLast ? 2.5 : 1.2 }));
          if (k != null) dyn.append(s('text', { x: x + cw / 2, y: y + 19, 'text-anchor': 'middle', style: 'font-weight:600;font-size:' + (cw < 26 ? 9 : 11) + 'px' }, k), P.p.badge && cw >= 26 ? s('text', { x: x + cw / 2, y: y + 30, 'text-anchor': 'middle', class: 'm', style: 'font-size:8px' }, P.p.badge(k)) : null);
        }
      });
      const cy = 40 + MK.length * RH + 14;
      dyn.append(s('text', { x: 8, y: cy + 8, class: 'm' }, 'rolling hit ratio (last 50 accesses) vs access number'));
      const x0 = 40, x1 = W - 12, y0 = cy + 22, y1 = cy + CH, n = pols[0].n, nmax = Math.max(100, n);
      dyn.append(s('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: 'var(--surface)', stroke: 'var(--border)' }));
      [0, .5, 1].forEach(v => { const yy = y1 - v * (y1 - y0); dyn.append(s('line', { x1: x0, x2: x1, y1: yy, y2: yy, stroke: 'var(--border)', 'stroke-dasharray': '2 4' }), s('text', { x: x0 - 4, y: yy + 3, 'text-anchor': 'end', class: 'm' }, Math.round(v * 100) + '%')); });
      if (pat === 'shift') for (let b = 150; b < nmax; b += 150) { const xx = x0 + b / nmax * (x1 - x0); dyn.append(s('line', { x1: xx, x2: xx, y1: y0, y2: y1, stroke: 'var(--warn)', 'stroke-dasharray': '4 3' }), s('text', { x: xx + 3, y: y0 + 10, class: 'm' }, 'hot set shifts')); }
      pols.forEach((P, i) => {
        if (P.curve.length < 2) return;
        const step = Math.max(1, Math.floor(P.curve.length / 300));
        const pts = P.curve.map((v, j) => [j, v]).filter((_, j) => j % step === 0 || j === P.curve.length - 1).map(([j, v]) => (x0 + (j + 1) / nmax * (x1 - x0)).toFixed(1) + ',' + (y1 - v * (y1 - y0)).toFixed(1));
        dyn.append(s('polyline', { points: pts.join(' '), fill: 'none', stroke: COL[i], 'stroke-width': [5, 4, 3, 2.2, 1.4][i], 'stroke-linejoin': 'round' }));
      });
      pols.forEach((P, i) => { dyn.append(s('rect', { x: x0 + i * 90, y: y1 + 8, width: 10, height: 10, fill: COL[i], rx: 2 }), s('text', { x: x0 + i * 90 + 14, y: y1 + 17 }, P.p.name)); });
      const c = cur;
      dyn.append(s('text', { x: 8, y: 22, style: 'font-weight:600;font-size:12px' }, 'Access #' + n + ': key ' + (c == null ? '-' : c) + (c != null && c >= 1000 ? ' (scan key, never reused)' : '') + '   border: green = hit, red = miss/insert'));
    }
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; const per = 1000 / speed; let k = 0; while (acc >= per && k++ < 20) { acc -= per; advance(); } draw(); });
    const play = kit.button('Play', () => { running = !running; play.textContent = running ? 'Pause' : 'Play'; running ? lp.start() : lp.stop(); });
    const stepN = n => () => { for (let i = 0; i < n; i++) advance(); draw(); };
    const ttlSl = kit.slider('TTL (accesses)', { min: 5, max: 200, value: ttl, onInput: v => { ttl = v; } });
    el.append(h('p', { class: 'cev-ins' }, 'Choose "Hot set + one-time scan" and press Step 80 a few times: watch LRU/FIFO lose their hot keys while LFU and 2Q keep them.'),
      kit.panel(kit.select('Access pattern', PATS, v => { pat = v; init(); advance(); draw(); }, pat),
        kit.slider('Capacity', { min: 2, max: 16, value: cap, onInput: v => { cap = v; rebuild(false); } }),
        kit.slider('Speed (acc/s)', { min: 1, max: 30, value: speed, onInput: v => { speed = v; } }),
        kit.toggle('TTL expiry', v => { ttlOn = v; rebuild(false); }, false), ttlSl),
      kit.panel(play, kit.button('Step 1', stepN(1)), kit.button('Step 10', stepN(10)), kit.button('Step 80', stepN(80), { kind: 'primary' }), kit.button('Reset', () => { seed = 5; init(); advance(); draw(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); init(); advance(); draw(); })),
      h('div', { class: 'wrap' }, svg));
    init(); for (let i = 0; i < 100; i++) advance(); draw();
    if (!kit.prefersReducedMotion()) { running = true; play.textContent = 'Pause'; lp.start(); } else el.append(h('p', { class: 'sdh-note' }, 'Reduced motion is on: use the Step buttons.'));
  }
});

} catch (e) { console.error('[bundle] cache-eviction.js:', e); } })();

/* viz/cache-stampede.js */
;(function(){ try {
/* Cache stampede / avalanche / penetration simulator. */
SDH.registerViz('cache-stampede', {
  title: 'Cache stampede, avalanche and penetration',
  description: 'A hot key expires while traffic keeps arriving. See how the database reacts, then switch mitigations and scenarios (mass expiry, non-existent keys).',
  learn: [
    'With no mitigation, every request that arrives while the key is missing runs its own DB query, so concurrent queries spike with traffic x query time (Little\'s law). When the DB passes capacity it slows down, requests time out and retry the storm.',
    'Single-flight, locks and stale-while-revalidate collapse the herd to one refresh. Probabilistic early refresh avoids the expiry cliff entirely, but a forced flush still misses.',
    'Avalanche (many keys expiring together) is a different problem: coalescing does not fix it, jittering the TTLs spreads the load out in time.',
    'Penetration (keys that do not exist) never fills the cache. Caching nulls works only if the attacker repeats ids; a Bloom filter in front stops unique ids.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('csp-css')) document.head.appendChild(h('style', { id: 'csp-css' }, `
.csp .csp-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.csp svg text{fill:var(--text);font-size:11px}.csp svg text.m{fill:var(--muted)}
.csp .wrap{overflow-x:auto}.csp .wrap svg{min-width:600px}
.csp .csp-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.csp .csp-why{font-size:13px;border-left:3px solid var(--accent);padding:6px 10px;background:var(--surface-2);border-radius:0 8px 8px 0;margin:8px 0;color:var(--muted)}
.csp .csp-why b{color:var(--text)}`));
    el.classList.add('csp');
    const SC = [['hot', 'Hot key expires (stampede)'], ['mass', 'Mass expiry (avalanche)'], ['pen', 'Non-existent keys (penetration)']];
    const MIT = {
      hot: [['none', 'None'], ['sf', 'Request coalescing (single-flight)'], ['lock', 'Distributed lock + retry'], ['xfetch', 'Probabilistic early refresh'], ['swr', 'Stale-while-revalidate']],
      mass: [['none', 'None (same TTL)'], ['jitter', 'Jittered TTL (+/-25%)'], ['sf', 'Single-flight per key'], ['swr', 'Stale-while-revalidate']],
      pen: [['none', 'None'], ['null', 'Cache null results (30 s)'], ['bloom', 'Bloom filter in front']]
    };
    const WHY = {
      none: 'No mitigation: every request that misses runs its own query. Concurrent queries = request rate x query time, so a busy key at expiry can exceed DB capacity in one tick.',
      sf: 'Single-flight: the first miss refreshes, everyone else waits on that one result. One DB query per key per expiry. Works per process; use a shared lock for a whole fleet.',
      lock: 'Lock + retry: one caller takes a lock (SET NX with TTL) and rebuilds, others back off and retry the cache. Same DB load as single-flight but waiters add latency and a crashed holder needs lock expiry.',
      xfetch: 'Probabilistic early refresh (XFetch): each hit may refresh early with a probability rising as expiry nears, so the key is renewed before it expires. Try "Expire now" to see the limit: a forced flush is still a miss.',
      swr: 'Stale-while-revalidate: serve the expired value for up to 60 s while ONE background refresh runs. Users never wait, at the cost of slightly stale data.',
      jitter: 'Jittered TTL: each key gets TTL +/- 25%, so expirations spread over time instead of landing in the same second. This is the avalanche fix; it does nothing for one hot key.',
      null: 'Cache null: remember "does not exist" for 30 s. Helps when the same bad ids repeat. Toggle "unique ids" to see it fail: every fake id is new, so nothing is ever cached.',
      bloom: 'Bloom filter of valid ids: an id that is definitely absent is rejected before touching the cache or DB (1% false positives pass). Works for unique random ids.'
    };
    let seed = 3, rnd, sc = 'hot', mit = 'none', ttl = 10, rate = 200, dbMs = 400, cap = 40, atk = 40, uniq = false, running = false, acc = 0, speed = 1;
    let now, cache, queries, inflight, hist, st, lats, nid;
    const stats = { hit: kit.stat('Cache hit ratio', '-'), dbq: kit.stat('DB queries', 0), peak: kit.stat('Peak DB concurrency', 0), fail: kit.stat('Timeouts (>3 s)', 0), p99: kit.stat('p99 user latency', '-') };
    const K = { hot: 1, mass: 100, pen: 20 };
    const poisson = L => { const e = Math.exp(-L); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > e); return k - 1; };
    const ttlFor = () => ttl * 1000 * (mit === 'jitter' ? 0.75 + rnd() * 0.5 : 1);
    function reset(pre) {
      rnd = kit.rng(seed); now = 0; cache = new Map(); queries = []; inflight = new Map(); hist = []; lats = []; nid = 0;
      st = { hits: 0, miss: 0, dbq: 0, peak: 0, fail: 0, blocked: 0, atkDb: 0 };
      for (let k = 0; k < K[sc]; k++) cache.set(k, { exp: sc === 'pen' ? 1e12 : ttlFor() });
      const steps = pre == null ? (sc === 'pen' ? 100 : ttl * 10 + 30) : pre;
      for (let i = 0; i < steps; i++) step(); draw();
    }
    function startQuery(key, waiter, real) { const q = { key, rem: dbMs, born: now, waiters: waiter ? [waiter] : [], real, lock: mit === 'lock' }; queries.push(q); st.dbq++; if (!st.real0 && !real) st.atkDb++; return q; }
    function handle(key, born, real) {
      const e = cache.get(key);
      if (!real) { // non-existent key
        if (mit === 'bloom' && rnd() > 0.01) { st.blocked++; return; }
        if (mit === 'null' && e && now < e.exp) { st.hits++; return; }
        st.miss++; const q = startQuery(key, { born }, false); q.atk = true; return;
      }
      if (e && now < e.exp) {
        st.hits++; lats.push(2);
        if (mit === 'xfetch' && !inflight.has(key) && now - dbMs * Math.log(rnd()) >= e.exp) inflight.set(key, startQuery(key, null, true));
        return;
      }
      if (mit === 'swr' && e && now < e.exp + 60000) { st.hits++; lats.push(2); if (!inflight.has(key)) inflight.set(key, startQuery(key, null, true)); return; }
      st.miss++;
      if (mit === 'sf' || mit === 'lock') { const q = inflight.get(key); if (q) q.waiters.push({ born }); else inflight.set(key, startQuery(key, { born }, true)); }
      else startQuery(key, { born }, true);
    }
    function step() {
      now += 100;
      const n = poisson(rate / 10);
      for (let i = 0; i < n; i++) {
        if (sc === 'pen' && rnd() < atk / 100) { const id = 'x' + (uniq ? nid++ : Math.floor(rnd() * 50)); handle(id, now, false); }
        else handle(sc === 'hot' ? 0 : Math.floor(rnd() * K[sc]), now, true);
      }
      const spd = queries.length > cap ? cap / queries.length : 1;
      const keep = [];
      for (const q of queries) {
        q.rem -= 100 * spd;
        if (q.rem <= 0) {
          if (q.real) cache.set(q.key, { exp: now + ttlFor() }); else if (mit === 'null') cache.set(q.key, { exp: now + 30000 });
          const extra = q.lock ? 50 + rnd() * 100 : 0;
          for (const w of q.waiters) { const L = now - w.born + extra; if (L > 3000) st.fail++; else lats.push(L); }
          if (inflight.get(q.key) === q) inflight.delete(q.key);
        } else if (now - q.born > 5000) { st.fail += q.waiters.length; if (inflight.get(q.key) === q) inflight.delete(q.key); }
        else keep.push(q);
      }
      queries = keep; st.peak = Math.max(st.peak, queries.length);
      hist.push(queries.length); if (hist.length > 300) hist.shift(); if (lats.length > 600) lats.splice(0, lats.length - 600);
    }
    function expireNow() { cache.forEach((e, k) => { if (sc !== 'pen' || e.exp < 1e11) e.exp = Math.min(e.exp, now); }); if (sc === 'pen') for (let k = 0; k < K.pen; k++) cache.set(k, { exp: now }); }
    // ---- drawing ----
    const W = 720, H = 330, CX0 = 44, CX1 = 708, CY0 = 150, CY1 = 290;
    const svg = kit.svg(W, H, { 'aria-label': 'Cache state and database concurrency over time' });
    const dyn = s('g'); svg.append(dyn);
    function draw() {
      dyn.textContent = '';
      // cache strip
      if (sc === 'hot') {
        const e = cache.get(0), left = e ? e.exp - now : -1, fresh = left > 0;
        dyn.append(s('text', { x: 8, y: 16, class: 'm' }, 'cache entry "product:42"'), s('rect', { x: 8, y: 24, width: 704, height: 26, rx: 6, fill: 'var(--surface-2)', stroke: 'var(--border)' }),
          s('rect', { x: 8, y: 24, width: fresh ? 704 * Math.min(1, left / (ttl * 1000)) : 0, height: 26, rx: 6, fill: 'var(--good)', opacity: .8 }),
          s('text', { x: 16, y: 41, style: 'font-weight:600' }, fresh ? 'FRESH, expires in ' + (left / 1000).toFixed(1) + ' s' : (inflight.has(0) || queries.length ? 'EXPIRED / refreshing (' + queries.length + ' queries in flight)' : 'EXPIRED')));
        dyn.append(s('text', { x: 8, y: 76, class: 'm' }, 'requests at ' + rate + '/s all want this one key; each miss costs a ' + dbMs + ' ms DB query'));
        const w = queries.reduce((a, q) => a + q.waiters.length, 0);
        dyn.append(s('text', { x: 8, y: 96 }, 'Waiting on DB: ' + w + ' requests   |   DB queries running: ' + queries.length + ' / capacity ' + cap));
      } else if (sc === 'mass') {
        dyn.append(s('text', { x: 8, y: 16, class: 'm' }, '100 cache keys (green = fresh, amber = refreshing, red = expired and missing)'));
        for (let k = 0; k < 100; k++) {
          const e = cache.get(k), fresh = e && e.exp > now, busy = queries.some(q => q.key === k), x = 8 + (k % 50) * 14.1, y = 26 + Math.floor(k / 50) * 22;
          dyn.append(s('rect', { x, y, width: 12, height: 18, rx: 3, fill: fresh ? 'var(--good)' : busy ? 'var(--warn)' : 'var(--bad)', opacity: fresh ? .35 + .65 * Math.min(1, (e.exp - now) / (ttl * 1000)) : .95 }));
        }
        dyn.append(s('text', { x: 8, y: 86, class: 'm' }, 'TTL ' + ttl + ' s; all populated at t=0' + (mit === 'jitter' ? ' with +/-25% jitter' : ' with the same TTL, so they expire together')));
        dyn.append(s('text', { x: 8, y: 106 }, 'DB queries running: ' + queries.length + ' / capacity ' + cap));
      } else {
        const tot = st.hits + st.miss + st.blocked;
        dyn.append(s('text', { x: 8, y: 16, class: 'm' }, 'traffic: ' + (100 - atk) + '% valid keys, ' + atk + '% lookups for ids that do not exist (' + (uniq ? 'always new ids' : 'pool of 50 repeated ids') + ')'));
        const segs = [[st.hits, 'var(--good)', 'cache hits'], [st.blocked, 'var(--accent)', 'blocked by Bloom'], [st.miss, 'var(--bad)', 'went to DB']]; let x = 8;
        segs.forEach(([v, c, l], i) => { const w = tot ? 704 * v / tot : 0; dyn.append(s('rect', { x, y: 26, width: w, height: 24, fill: c, opacity: .85 })); x += w; dyn.append(s('rect', { x: 8 + i * 150, y: 60, width: 10, height: 10, fill: c, rx: 2 }), s('text', { x: 22 + i * 150, y: 69 }, l + ' ' + (tot ? Math.round(100 * v / tot) : 0) + '%')); });
        dyn.append(s('text', { x: 8, y: 96 }, 'DB queries running: ' + queries.length + ' / capacity ' + cap + '   |   cached null entries: ' + [...cache.entries()].filter(([k, e]) => typeof k === 'string' && e.exp > now).length));
      }
      // chart
      dyn.append(s('text', { x: 8, y: CY0 - 8, class: 'm' }, 'concurrent DB queries over the last 30 s (red = over capacity)'));
      const ymax = Math.max(cap * 1.6, ...hist, 10);
      dyn.append(s('rect', { x: CX0, y: CY0, width: CX1 - CX0, height: CY1 - CY0, fill: 'var(--surface)', stroke: 'var(--border)' }));
      const bw = (CX1 - CX0) / 300;
      hist.forEach((v, i) => { const hh = v / ymax * (CY1 - CY0); dyn.append(s('rect', { x: CX0 + (300 - hist.length + i) * bw, y: CY1 - hh, width: bw + .3, height: hh, fill: v > cap ? 'var(--bad)' : 'var(--accent)' })); });
      const cy = CY1 - cap / ymax * (CY1 - CY0);
      dyn.append(s('line', { x1: CX0, x2: CX1, y1: cy, y2: cy, stroke: 'var(--warn)', 'stroke-dasharray': '5 4', 'stroke-width': 1.5 }), s('text', { x: CX1 - 4, y: cy - 4, 'text-anchor': 'end', style: 'fill:var(--warn)' }, 'DB capacity ' + cap));
      dyn.append(s('text', { x: CX0 - 4, y: CY1, 'text-anchor': 'end', class: 'm' }, '0'), s('text', { x: CX0 - 4, y: CY0 + 8, 'text-anchor': 'end', class: 'm' }, Math.round(ymax)), s('text', { x: CX0, y: CY1 + 14, class: 'm' }, '-30 s'), s('text', { x: CX1, y: CY1 + 14, 'text-anchor': 'end', class: 'm' }, 'now (t=' + (now / 1000).toFixed(1) + ' s)'));
      const tot = st.hits + st.miss; stats.hit.set(tot ? Math.round(100 * st.hits / tot) + '%' : '-'); stats.dbq.set(st.dbq); stats.peak.set(st.peak); stats.fail.set(st.fail);
      const a = lats.slice().sort((x, y) => x - y); stats.p99.set(a.length ? (a[Math.floor(.99 * (a.length - 1))] >= 1000 ? (a[Math.floor(.99 * (a.length - 1))] / 1000).toFixed(1) + ' s' : Math.round(a[Math.floor(.99 * (a.length - 1))]) + ' ms') : '-');
    }
    const why = h('div', { class: 'csp-why' });
    function showWhy() { why.textContent = ''; why.append(h('b', {}, (MIT[sc].find(m => m[0] === mit) || ['', ''])[1] + '. '), WHY[mit]); }
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt * speed; let n = 0; while (acc >= 100 && n++ < 10) { acc -= 100; step(); } draw(); });
    const play = kit.button('Pause', () => { running = !running; play.textContent = running ? 'Pause' : 'Play'; running ? lp.start() : lp.stop(); });
    const mitSel = { el: null };
    const scSel = kit.select('Scenario', SC, v => { sc = v; mit = 'none'; rebuildMit(); reset(); showWhy(); uniqT.style.display = atkS.style.display = sc === 'pen' ? '' : 'none'; ttlS.style.display = sc === 'pen' ? 'none' : ''; }, sc);
    const mitHolder = h('span', {});
    function rebuildMit() { mitHolder.textContent = ''; mitSel.el = kit.select('Mitigation', MIT[sc], v => { mit = v; reset(); showWhy(); }, mit); mitHolder.append(mitSel.el); }
    const uniqT = kit.toggle('Attacker uses unique ids', v => { uniq = v; reset(); }, false), atkS = kit.slider('Bad lookups', { min: 0, max: 90, value: atk, fmt: v => v + '%', onInput: v => { atk = v; } });
    const ttlS = kit.slider('TTL', { min: 5, max: 30, value: ttl, fmt: v => v + ' s', onInput: v => { ttl = v; } });
    uniqT.style.display = atkS.style.display = 'none';
    rebuildMit();
    el.append(h('p', { class: 'csp-ins' }, 'Press "Expire now" with Mitigation = None and watch concurrent DB queries blow past capacity, then pick a mitigation and press it again.'),
      kit.panel(scSel, mitHolder, ttlS),
      kit.panel(kit.slider('Traffic (req/s)', { min: 20, max: 600, step: 10, value: rate, onInput: v => { rate = v; } }), kit.slider('Query time', { min: 50, max: 1500, step: 50, value: dbMs, fmt: v => v + ' ms', onInput: v => { dbMs = v; } }), kit.slider('DB capacity', { min: 10, max: 150, step: 5, value: cap, onInput: v => { cap = v; } }), atkS, uniqT),
      kit.panel(play, kit.button('Expire now', () => { expireNow(); if (!running) { for (let i = 0; i < 10; i++) step(); } draw(); }, { kind: 'danger' }), kit.button('Step 1 s', () => { for (let i = 0; i < 10; i++) step(); draw(); }), kit.button('Reset', () => { seed = 3; reset(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); })),
      h('div', { class: 'wrap' }, svg), h('div', { class: 'csp-stats' }, Object.values(stats)), why);
    showWhy(); reset();
    if (!kit.prefersReducedMotion()) { running = true; lp.start(); } else { play.textContent = 'Play'; el.append(h('p', { class: 'sdh-note' }, 'Reduced motion is on: use Step 1 s and Expire now.')); }
  }
});

} catch (e) { console.error('[bundle] cache-stampede.js:', e); } })();

/* viz/cache-strategies-flow.js */
;(function(){ try {
/* Cache strategies: step-by-step data flow with failure injection. */
SDH.registerViz('cache-strategies-flow', {
  title: 'Caching strategies: step-by-step data flow',
  description: 'Step through reads and writes for cache-aside, read-through, write-through, write-back, write-around and refresh-ahead between app, cache and database. Inject failures and see staleness and data loss.',
  learn: [
    'Cache-aside keeps the app in charge and tolerates a dead cache (it falls back to the DB); read-through and write-through make the cache a hard dependency but simplify the app.',
    'Write-through pays cache + DB latency on every write for strong consistency; write-back acknowledges after the cache alone (fast) but a cache crash before the flush loses acknowledged writes. Write a value in write-back, crash the cache, and compare.',
    'Write-around and plain read-through leave the cache stale after a write until TTL or invalidation: read after write to see a stale read. Cache-aside invalidates on write; refresh-ahead hides expiry latency for hot keys.',
    'There is no free lunch: the scorecard shows each strategy trades read latency, write latency, consistency, durability and complexity.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('csf-css')) document.head.appendChild(h('style', { id: 'csf-css' }, `
.csf .csf-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.csf svg text{fill:var(--text);font-size:11px}.csf svg text.m{fill:var(--muted)}
.csf .wrap{overflow-x:auto}.csf .wrap svg{min-width:600px}
.csf .csf-cap{border:1px solid var(--border);border-left:4px solid var(--accent);border-radius:8px;background:var(--surface-2);padding:8px 12px;margin:8px 0;font-size:13px;min-height:4.6em}
.csf .csf-cap b{color:var(--text)}.csf .csf-cap.bad{border-left-color:var(--bad)}.csf .csf-cap.good{border-left-color:var(--good)}.csf .csf-cap.warn{border-left-color:var(--warn)}
.csf .csf-cap .sub{color:var(--muted);display:block;margin-top:3px}
.csf table{border-collapse:collapse;width:100%;font-size:12px;min-width:640px}
.csf th,.csf td{border-bottom:1px solid var(--border);padding:6px 8px;text-align:left;vertical-align:top}.csf th{color:var(--muted);font-weight:600;font-size:11px}
.csf tr.me td{background:var(--surface-2)}.csf .wrap2{overflow-x:auto}
.csf .csf-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.csf .csf-h{margin:14px 0 4px;font-size:14px;font-weight:700}`));
    el.classList.add('csf');
    const STRATS = [['aside', 'Cache-aside (lazy loading)'], ['through', 'Read-through'], ['wthrough', 'Write-through'], ['wback', 'Write-back (write-behind)'], ['around', 'Write-around'], ['ahead', 'Refresh-ahead']];
    const SCORE = {
      aside: ['Miss = 3 trips; hit fast', 'DB latency, then invalidate', 'Eventual: race window on invalidate', 'Low', 'Low-medium: app owns logic', 'General purpose default; read-heavy data'],
      through: ['Same as aside, app sees one call', 'Not defined (DB write, cache stale until TTL)', 'Eventual: stale until TTL', 'Low', 'Low app code, cache provider logic', 'Read-heavy with a cache library/proxy'],
      wthrough: ['Fast (cache always warm for written keys)', 'Slowest: cache + DB, synchronous', 'Strong (cache and DB agree)', 'Low', 'Medium: cache is a hard dependency', 'Data read right after writing; consistency matters'],
      wback: ['Fast', 'Fastest: cache only, DB flushed later', 'Weak: DB lags the cache', 'HIGH: unflushed writes lost on crash', 'High: batching, ordering, retry', 'Write-heavy, loss-tolerant (counters, metrics, sessions)'],
      around: ['Cold after writes (miss on first read)', 'DB only, cache not polluted', 'Stale if key already cached', 'Low', 'Low', 'Write once, read rarely (logs, uploads)'],
      ahead: ['Fastest on hot keys (no expiry miss)', 'DB write (+ invalidate)', 'Eventual (refresh interval)', 'Low', 'Medium: prediction of what to refresh', 'Hot, predictable keys (homepage, config)']
    };
    const SC_COLS = ['Read latency', 'Write latency', 'Consistency', 'Data-loss risk', 'Complexity', 'Best for'];
    const NODE = { app: [70, 'App'], cache: [300, 'Cache'], db: [545, 'Database'] }, NW = 105, NY = 78, NH = 52;
    const PATH = {
      'app>cache': 'M175,90 L300,90', 'cache>app': 'M300,118 L175,118', 'cache>db': 'M405,90 L545,90', 'db>cache': 'M545,118 L405,118',
      'app>db': 'M122,130 C122,232 597,232 597,130', 'db>app': 'M575,130 C575,218 150,218 150,130'
    };
    let lostNote = '', strat = 'aside', db, cache, latest, steps = [], idx = 0, running = false, acc = 0, cacheDown = false, dbDown = false, op = null, summary = null, counters, curStep = null, lastResult = null, dotT = 0;
    function reset() { db = { ver: 1 }; lostNote = ''; cache = null; latest = 1; steps = []; idx = 0; op = null; summary = null; counters = { reads: 0, writes: 0, stale: 0, loss: 0, errors: 0 }; curStep = null; lastResult = null; cap('Pick a strategy, then press "Read" or "Write v+1" and step through.', ''); draw(); }
    const S = (f, t, txt, ms, run, o) => Object.assign({ f, t, txt, ms, run }, o || {});
    function failStep(f, t, txt, why) { return S(f, t, txt, 0, () => {}, { fail: why }); }
    function buildRead() {
      const cacheUp = !cacheDown, dbUp = !dbDown, st = [], aside = strat === 'aside' || strat === 'around';
      let hit = cacheUp && cache != null && cache.age < 6;
      if (cache && cache.age >= 6 && cacheUp) { st.push(S('cache', 'cache', 'TTL expired: entry evicted', 0, () => { cache = null; }, { note: 'The entry outlived its TTL, so it is dropped and this read is a miss.' })); hit = false; }
      const ret = v => () => { op.returned = v === 'cache' ? cache.ver : v === 'db' ? db.ver : v; };
      if (!cacheUp) {
        st.push(failStep('app', 'cache', 'GET user:1', 'Cache unreachable'));
        if (aside) { if (!dbUp) st.push(failStep('app', 'db', 'SELECT user:1', 'Database unreachable too: read fails')); else st.push(S('app', 'db', 'SELECT user:1 (fallback)', 20, () => { }, { note: 'The app catches the cache error and reads the source of truth directly. Slower, but the system stays up.' }), S('db', 'app', 'v' + db.ver, 0, () => { op.returned = db.ver; })); }
        else st.push(S('app', 'app', 'Read FAILS: cache is a hard dependency', 0, () => { }, { fail: 'Cache is the only door to the data in this strategy' }));
        return st;
      }
      if (hit) {
        st.push(S('app', 'cache', 'GET user:1', 1, () => { cache.age++; }), S('cache', 'app', 'HIT v' + cache.ver, 0, ret('cache'), { note: 'Served from memory in ~1 ms.' }));
        if (strat === 'ahead' && cache.age >= 3 && dbUp) st.push(S('cache', 'db', 'async refresh (TTL almost up)', 0, () => { }, { async: true, note: 'Refresh-ahead: the cache reloads hot keys in the background before they expire, so no reader ever pays a miss.' }), S('db', 'cache', 'v' + db.ver, 0, () => { cache = { ver: db.ver, age: 0, dirty: false }; }, { async: true }));
        return st;
      }
      if (aside) {
        st.push(S('app', 'cache', 'GET user:1', 1, () => { }), S('cache', 'app', 'MISS', 0, () => { }));
        if (!dbUp) { st.push(failStep('app', 'db', 'SELECT user:1', 'Database unreachable: read fails (cache had nothing)')); return st; }
        st.push(S('app', 'db', 'SELECT user:1', 20, () => { }), S('db', 'app', 'v' + db.ver, 0, () => { op.returned = db.ver; }), S('app', 'cache', 'SET user:1 = v' + db.ver, 1, () => { cache = { ver: db.ver, age: 0, dirty: false }; }, { note: 'The APP populates the cache after reading the DB (lazy loading).' }));
      } else {
        st.push(S('app', 'cache', 'GET user:1', 1, () => { }));
        if (!dbUp) { st.push(S('cache', 'db', 'LOAD user:1', 0, () => { }, { fail: 'Cache miss and database unreachable: read fails' })); return st; }
        st.push(S('cache', 'db', 'MISS: load user:1', 20, () => { }, { note: 'The CACHE itself loads from the DB; the app only ever talks to the cache.' }), S('db', 'cache', 'v' + db.ver, 0, () => { cache = { ver: db.ver, age: 0, dirty: false }; }), S('cache', 'app', 'v' + db.ver, 0, () => { op.returned = db.ver; }));
      }
      return st;
    }
    function buildWrite() {
      const cacheUp = !cacheDown, dbUp = !dbDown, n = latest + 1, st = [];
      const dbWrite = (from, to) => dbUp ? [S(from, 'db', 'UPDATE user:1 = v' + n, 25, () => { }), S('db', from, 'ack', 0, () => { db.ver = n; latest = n; })] : [failStep(from, 'db', 'UPDATE user:1 = v' + n, 'Database unreachable: write rejected (nothing changed)')];
      if (strat === 'aside' || strat === 'ahead') {
        const w = dbWrite('app'); st.push(...w); if (!dbUp) return st;
        if (cacheUp) st.push(S('app', 'cache', 'DEL user:1 (invalidate)', 1, () => { cache = null; }, { note: 'Invalidate rather than update: the next read reloads fresh data. (Updating instead of deleting risks concurrent writers racing.)' }));
        else st.push(failStep('app', 'cache', 'DEL user:1', 'Cache down: invalidation failed. When the cache returns it may still hold the OLD value until TTL.'));
      } else if (strat === 'through' || strat === 'around') {
        st.push(...dbWrite('app')); if (dbUp) st.push(S('app', 'app', 'Cache NOT touched', 0, () => { }, { note: strat === 'around' ? 'Write-around: writes go straight to the DB so rarely-read data does not pollute the cache. If the key is cached, it is now stale.' : 'Read-through defines how reads load; here writes bypass the cache, so a cached copy is stale until TTL.' }));
      } else if (strat === 'wthrough') {
        if (!cacheUp) { st.push(failStep('app', 'cache', 'SET user:1 = v' + n, 'Cache down: write-through cannot proceed')); return st; }
        const prev = cache;
        st.push(S('app', 'cache', 'SET user:1 = v' + n, 1, () => { cache = { ver: n, age: 0, dirty: false }; }));
        if (!dbUp) { st.push(S('cache', 'db', 'WRITE user:1 = v' + n, 0, () => { cache = prev; }, { fail: 'DB write failed: the write is rejected and the cache entry rolled back, so cache and DB stay consistent' })); return st; }
        st.push(S('cache', 'db', 'sync WRITE user:1 = v' + n, 25, () => { }, { note: 'Cache writes to the DB synchronously before acknowledging: strong consistency, but you pay both latencies.' }), S('db', 'cache', 'ack', 0, () => { db.ver = n; }), S('cache', 'app', 'ack (durable)', 0, () => { latest = n; lostNote = ''; }));
      } else if (strat === 'wback') {
        if (!cacheUp) { st.push(failStep('app', 'cache', 'SET user:1 = v' + n, 'Cache down: write-back has nowhere to buffer')); return st; }
        st.push(S('app', 'cache', 'SET user:1 = v' + n + ' (dirty)', 1, () => { cache = { ver: n, age: 0, dirty: true }; latest = n; }, { note: 'The write lands in the cache only and is marked dirty.' }), S('cache', 'app', 'ack in ~1 ms', 0, () => { }, { note: 'The client is told the write succeeded, but the DB does not have it yet. Try "Crash cache node" now.' }),
          S('cache', 'db', 'later: async flush v' + n, 25, () => { }, { async: true, guard: () => cache != null && cache.dirty, skipNote: 'The cache node died before the flush: dirty data is gone.', note: 'A timer or batch fires and flushes dirty entries to the DB in the background.' }), S('db', 'cache', 'ack', 0, () => { if (dbUp) { db.ver = cache.ver; cache.dirty = false; } }, { async: true, guard: () => cache != null && cache.dirty !== undefined }));
        if (dbDown) st[2] = S('cache', 'db', 'later: flush v' + n, 0, () => { }, { async: true, fail: 'DB down: flush fails, entry stays dirty and retries; data is exposed to a cache crash meanwhile', guard: () => cache != null });
      }
      return st;
    }
    function start(kind) {
      if (idx < steps.length) runAll();
      op = { kind, returned: null, ms: 0, failed: null, before: { dbv: db.ver, latest } }; summary = null;
      steps = kind === 'read' ? buildRead() : buildWrite(); idx = 0; curStep = null; lastResult = null;
      cap(kind === 'read' ? '<b>Read user:1</b> using ' + STRATS.find(x => x[0] === strat)[1] + '. Press Step.' : '<b>Write user:1 = v' + (latest + 1) + '</b> using ' + STRATS.find(x => x[0] === strat)[1] + '. Press Step.', ''); draw();
    }
    function step() {
      if (!steps.length || idx >= steps.length) { if (op && !summary) finish(); return; }
      const st = steps[idx++]; curStep = st; dotT = 0;
      if (st.guard && !st.guard()) { st.skipped = true; cap('<b>Skipped:</b> ' + (st.skipNote || 'precondition no longer holds'), 'bad', st.note); }
      else { st.run(); if (!st.async) op.ms += st.ms; if (st.fail) { op.failed = st.fail; steps.length = idx; cap('<b>FAILED:</b> ' + st.fail, 'bad'); } else cap('<b>' + st.f + ' to ' + st.t + ':</b> ' + st.txt + (st.ms ? '  (+' + st.ms + ' ms' + (st.async ? ', async' : '') + ')' : ''), st.async ? 'warn' : '', st.note); }
      if (idx >= steps.length) finish(); draw();
    }
    function finish() {
      if (summary) return; const lines = []; let cls = 'good';
      if (op.failed) { counters.errors++; cls = 'bad'; lines.push('Operation failed: ' + op.failed); }
      else if (op.kind === 'read') { counters.reads++; lines.push('Read returned v' + op.returned + ' in ~' + op.ms + ' ms.'); if (op.returned < latest) { counters.stale++; cls = 'warn'; lines.push('STALE READ: latest acknowledged write is v' + latest + '.'); } }
      else { counters.writes++; lines.push('Write acknowledged in ~' + op.ms + ' ms (critical path).'); }
      checkLoss(lines); if (lines.some(l => /DATA LOSS/.test(l))) cls = 'bad';
      summary = lines.join(' '); lastResult = { cls, text: summary, ms: op.ms }; cap('<b>Done.</b> ' + summary, cls);
    }
    function checkLoss(lines) { if (db.ver < latest) { if (!cache || cache.ver < latest) { counters.loss++; lostNote = 'v' + latest + ' acked then LOST'; lines.push('DATA LOSS: v' + latest + ' was acknowledged to the client but exists nowhere durable (DB has v' + db.ver + ').'); latest = db.ver; } else if (cache && cache.dirty) lines.push('DB is behind: v' + latest + ' lives only in the cache (dirty) until the flush.'); } }
    function runAll() { let g = 0; while (idx < steps.length && g++ < 50) step(); }
    function crash() { const dirty = cache && cache.dirty; cache = null; counters.crashes = (counters.crashes || 0) + 1; if (dirty) { counters.loss++; lostNote = 'v' + latest + ' acked then LOST'; cap('<b>Cache node crashed.</b> It held a dirty value that was never flushed: DB still has v' + db.ver + ' but the client was told v' + latest + ' was saved. DATA LOSS.', 'bad'); latest = db.ver; } else cap('<b>Cache node crashed.</b> Cache is empty (nothing was lost; the DB is the source of truth). The next read will miss.', 'warn'); draw(); }
    const capEl = h('div', { class: 'csf-cap', 'aria-live': 'polite' });
    function cap(html, cls, sub) { capEl.className = 'csf-cap ' + (cls || ''); capEl.innerHTML = html + (sub ? '<span class="sub">' + sub + '</span>' : ''); }
    // ---- drawing ----
    const svg = kit.svg(720, 262, { 'aria-label': 'App, cache and database with the current message highlighted' }), g = s('g'), dot = s('circle', { r: 6, fill: 'var(--accent-2)', stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' });
    svg.append(g, dot);
    const pathEls = {};
    function draw() {
      g.textContent = '';
      Object.entries(PATH).forEach(([k, d]) => { const [f, t] = k.split('>'); const need = (strat === 'aside' || strat === 'around') ? (k.includes('db') ? (f === 'app' || f === 'db') && (k === 'app>db' || k === 'db>app') : (f !== 'cache' || t !== 'db') && k !== 'cache>db' && k !== 'db>cache') : (k !== 'app>db' && k !== 'db>app'); const p = s('path', { d, fill: 'none', stroke: 'var(--border)', 'stroke-width': need ? 1.8 : 0.8, 'stroke-dasharray': need ? null : '2 5', opacity: need ? 1 : .5 }); pathEls[k] = p; g.append(p); });
      let activeKey = null;
      if (curStep && curStep.f !== curStep.t) { activeKey = curStep.f + '>' + curStep.t; const p = pathEls[activeKey]; if (p) { p.setAttribute('stroke', curStep.fail ? 'var(--bad)' : curStep.async ? 'var(--warn)' : 'var(--accent-2)'); p.setAttribute('stroke-width', 3); p.setAttribute('opacity', 1); p.removeAttribute('stroke-dasharray'); } }
      Object.entries(NODE).forEach(([k, [x, nm]]) => {
        const down = (k === 'cache' && cacheDown) || (k === 'db' && dbDown), act = curStep && (curStep.f === k || curStep.t === k);
        g.append(s('rect', { x, y: NY, width: NW, height: NH, rx: 10, fill: 'var(--node-fill)', stroke: down ? 'var(--bad)' : act ? 'var(--accent)' : 'var(--border)', 'stroke-width': act || down ? 3 : 1.5 }), s('text', { x: x + NW / 2, y: NY + 22, 'text-anchor': 'middle', style: 'font-weight:700;font-size:13px' }, nm), s('text', { x: x + NW / 2, y: NY + 40, 'text-anchor': 'middle', class: 'm' }, down ? 'DOWN' : k === 'app' ? 'client of both' : k === 'cache' ? '~1 ms' : '~20 ms'));
      });
      // state boxes
      const stale = cache && cache.ver < db.ver;
      g.append(s('rect', { x: NODE.cache[0], y: 14, width: NW, height: 44, rx: 8, fill: 'var(--surface)', stroke: cache ? (cache.dirty ? 'var(--warn)' : stale ? 'var(--bad)' : 'var(--good)') : 'var(--border)', 'stroke-width': 2, 'stroke-dasharray': cache ? null : '4 3' }), s('text', { x: NODE.cache[0] + NW / 2, y: 33, 'text-anchor': 'middle', style: 'font-weight:700' }, cache ? 'user:1 = v' + cache.ver : 'empty'), s('text', { x: NODE.cache[0] + NW / 2, y: 49, 'text-anchor': 'middle', class: 'm' }, cache ? (cache.dirty ? 'DIRTY (not in DB)' : stale ? 'STALE (DB has v' + db.ver + ')' : 'fresh, age ' + cache.age + '/6') : 'cache miss'));
      g.append(s('rect', { x: NODE.db[0], y: 14, width: NW, height: 44, rx: 8, fill: 'var(--surface)', stroke: db.ver < latest ? 'var(--warn)' : 'var(--border)', 'stroke-width': 2 }), s('text', { x: NODE.db[0] + NW / 2, y: 33, 'text-anchor': 'middle', style: 'font-weight:700' }, 'user:1 = v' + db.ver), s('text', { x: NODE.db[0] + NW / 2, y: 49, 'text-anchor': 'middle', class: 'm' }, 'source of truth'));
      g.append(s('rect', { x: NODE.app[0], y: 14, width: NW, height: 44, rx: 8, fill: 'var(--surface)', stroke: 'var(--border)', 'stroke-width': 2 }), s('text', { x: NODE.app[0] + NW / 2, y: 33, 'text-anchor': 'middle', style: 'font-weight:700' }, 'client believes: v' + latest), s('text', { x: NODE.app[0] + NW / 2, y: 49, 'text-anchor': 'middle', class: 'm' }, lostNote ? lostNote : op && op.returned != null ? 'last read: v' + op.returned : 'latest acked write'));
      if (curStep && curStep.txt) { const p = pathEls[activeKey]; let lx = 240, ly = 72; if (activeKey) { const pt = p.getPointAtLength(p.getTotalLength() / 2); lx = pt.x; ly = pt.y + (activeKey === 'cache>app' || activeKey === 'db>cache' ? 14 : -8); } else { lx = 360; ly = 160; }
        g.append(s('text', { x: lx, y: ly, 'text-anchor': 'middle', style: 'font-weight:700;font-size:11px;fill:' + (curStep.fail ? 'var(--bad)' : curStep.async ? 'var(--warn)' : 'var(--accent-2)') }, (curStep.skipped ? '(skipped) ' : '') + curStep.txt)); }
      g.append(s('text', { x: 8, y: 255, class: 'm' }, 'step ' + idx + ' of ' + steps.length + (steps.length ? '' : ' (press Read or Write)') + '   |   solid lines = this strategy\'s data path'));
      if (activeKey && !kit.prefersReducedMotion() && pathEls[activeKey]) { dot.setAttribute('visibility', 'visible'); placeDot(activeKey, 0); lp.start(); } else dot.setAttribute('visibility', 'hidden');
      stats.r.set(counters.reads); stats.w.set(counters.writes); stats.s.set(counters.stale); stats.l.set(counters.loss); stats.e.set(counters.errors);
      tb.querySelectorAll('tr').forEach(r => r.classList.toggle('me', r.dataset.k === strat));
    }
    function placeDot(k, u) { const p = pathEls[k]; if (!p) return; const pt = p.getPointAtLength(p.getTotalLength() * u); dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y); }
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } dotT += dt / 600; if (curStep && curStep.f !== curStep.t) placeDot(curStep.f + '>' + curStep.t, Math.min(1, dotT)); if (dotT >= 1) { lp.stop(); if (running) setTimeout(() => { if (el.isConnected && running) { if (idx < steps.length) step(); else { running = false; autoBtn.textContent = 'Auto-play'; } } }, 350); } });
    const stats = { r: kit.stat('Reads', 0), w: kit.stat('Writes', 0), s: kit.stat('Stale reads', 0), l: kit.stat('Data-loss events', 0), e: kit.stat('Failed ops', 0) };
    const tb = h('tbody'); STRATS.forEach(([k, n]) => tb.append(h('tr', { 'data-k': k }, h('td', {}, h('b', {}, n)), SCORE[k].map(c => h('td', {}, c)))));
    const autoBtn = kit.button('Auto-play', () => { running = !running; autoBtn.textContent = running ? 'Pause' : 'Auto-play'; if (running) { if (idx >= steps.length) { running = false; autoBtn.textContent = 'Auto-play'; return; } if (kit.prefersReducedMotion()) { runAll(); running = false; autoBtn.textContent = 'Auto-play'; } else step(); } });
    el.append(h('p', { class: 'csf-ins' }, 'Choose "Write-back", press "Write v+1", step once, then press "Crash cache node" to watch an acknowledged write vanish. Then try write-through with "DB down".'),
      kit.panel(kit.select('Strategy', STRATS, v => { strat = v; reset(); }, strat), kit.toggle('Cache down', v => { cacheDown = v; draw(); }, false), kit.toggle('DB down', v => { dbDown = v; draw(); }, false)),
      kit.panel(kit.button('Read user:1', () => start('read'), { kind: 'primary' }), kit.button('Write v+1', () => start('write'), { kind: 'primary' }), kit.button('Step', step), kit.button('Run to end', () => { runAll(); }), autoBtn, kit.button('Crash cache node', () => { crash(); }, { kind: 'danger' }), kit.button('Reset', reset)),
      h('div', { class: 'wrap' }, svg), capEl, h('div', { class: 'csf-stats' }, Object.values(stats)),
      h('div', { class: 'csf-h' }, 'Scorecard (selected strategy highlighted)'), h('div', { class: 'wrap2' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Strategy'), SC_COLS.map(c => h('th', {}, c)))), tb)));
    reset();
  }
});

} catch (e) { console.error('[bundle] cache-strategies-flow.js:', e); } })();

/* viz/cap-partition-sim.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] cap-partition-sim.js:', e); } })();

/* viz/cdn-flow.js */
;(function(){ try {
/* CDN request flow on a simplified world map. */
SDH.registerViz('cdn-flow', {
  title: 'CDN request flow: edge, shield and origin',
  description: 'Pick a user location and request an object. The first request misses at the nearest edge and travels to the origin; later ones are served close to the user. Tune TTL, purge, and the origin shield.',
  learn: [
    'Latency is mostly distance: a hit at a nearby edge costs a few round trips over a short path, a miss pays the long path to the origin as well. Compare each request with the "no CDN" number.',
    'Cache-Control decides everything: private and no-store bypass the edge, max-age sets how long a copy lives. A long TTL means stale content after you update the origin until you purge.',
    'An origin shield adds a middle cache near the origin, so many edges missing at once collapse into one origin fetch (higher origin offload, one extra hop on a miss).',
    'Hit ratio and origin offload are the metrics that matter: send a spread of users and watch both climb as edges warm up.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('cdn-css')) document.head.appendChild(h('style', { id: 'cdn-css' }, `
.cdn .cdn-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.cdn svg text{fill:var(--text);font-size:10px}.cdn svg text.m{fill:var(--muted)}
.cdn .wrap{overflow-x:auto}.cdn .wrap svg{min-width:560px;cursor:crosshair}
.cdn .cdn-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.cdn .cdn-hops{list-style:none;margin:8px 0;padding:8px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2);font:12px var(--mono);min-height:5em}
.cdn .cdn-hops li{padding:2px 0}.cdn .cdn-hops .tot{font-weight:700;border-top:1px dashed var(--border);margin-top:4px;padding-top:4px}
.cdn .good{color:var(--good)}.cdn .bad{color:var(--bad)}.cdn .warn{color:var(--warn)}`));
    el.classList.add('cdn');
    const LAND = [
      [[-168, 66], [-140, 70], [-95, 72], [-80, 63], [-62, 58], [-55, 48], [-70, 42], [-76, 35], [-81, 25], [-97, 26], [-105, 20], [-92, 15], [-83, 9], [-78, 8], [-90, 14], [-105, 23], [-118, 32], [-124, 40], [-124, 48], [-135, 58], [-152, 60], [-165, 60]],
      [[-78, 8], [-60, 10], [-50, 0], [-35, -6], [-40, -22], [-48, -28], [-58, -38], [-66, -46], [-70, -54], [-75, -48], [-72, -30], [-70, -18], [-81, -5]],
      [[-10, 36], [-9, 43], [-2, 48], [4, 52], [8, 56], [12, 56], [20, 60], [28, 70], [60, 70], [100, 76], [140, 72], [170, 68], [180, 65], [160, 58], [142, 50], [130, 42], [122, 32], [120, 22], [108, 20], [106, 10], [100, 3], [98, 15], [90, 22], [80, 8], [72, 20], [58, 25], [50, 30], [43, 13], [35, 28], [35, 36], [26, 38], [22, 37], [16, 40], [8, 44], [3, 42], [-6, 37]],
      [[-17, 21], [-10, 35], [10, 37], [32, 31], [44, 12], [51, 11], [40, -4], [40, -15], [33, -26], [20, -35], [14, -22], [9, -1], [8, 5], [-8, 4], [-17, 14]],
      [[114, -22], [122, -18], [136, -12], [142, -11], [153, -26], [150, -37], [140, -38], [130, -32], [115, -34]]];
    const POPS = [['Los Angeles', -118, 34], ['Sao Paulo', -47, -23], ['London', 0, 51], ['Frankfurt', 9, 50], ['Johannesburg', 28, -26], ['Mumbai', 73, 19], ['Singapore', 104, 1], ['Tokyo', 140, 36], ['Sydney', 151, -34]];
    const ORIGIN = { name: 'Origin (Virginia)', lon: -78, lat: 38 }, SHIELD = { name: 'Shield (Ohio)', lon: -83, lat: 40 };
    const CITIES = [['Paris', 2.3, 48.9], ['Delhi', 77.2, 28.6], ['Lagos', 3.4, 6.5], ['New York', -74, 40.7], ['Seoul', 127, 37.5], ['Buenos Aires', -58.4, -34.6], ['Melbourne', 145, -37.8], ['Mexico City', -99, 19.4], ['Cairo', 31.2, 30], ['Jakarta', 106.8, -6.2]];
    const P = (lon, lat) => [(lon + 180) * 2, (90 - lat) * 2];
    const km = (a, b) => { const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
    const rtt = (a, b) => 4 + km(a, b) / 70;
    const ORIGIN_MS = 80;
    let seed = 9, rnd, user, ttl = 60, cc = 'public', shield = false, now, ver, edge, shCache, st, anim = null, last = null, cityIdx = 0;
    const pops = POPS.map(([name, lon, lat]) => ({ name, lon, lat }));
    const stats = { req: kit.stat('Requests', 0), hit: kit.stat('Edge hit ratio', '-'), off: kit.stat('Origin offload', '-'), avg: kit.stat('Avg latency', '-'), base: kit.stat('Avg without CDN', '-') };
    function reset() { rnd = kit.rng(seed); now = 0; ver = 1; edge = pops.map(() => null); shCache = null; st = { n: 0, hit: 0, origin: 0, lat: 0, base: 0 }; last = null; user = { name: CITIES[cityIdx][0], lon: CITIES[cityIdx][1], lat: CITIES[cityIdx][2] }; anim = null; hops.textContent = ''; hops.append(h('li', {}, 'Press "Send request" to trace a request hop by hop.')); draw(); }
    const nearest = u => pops.reduce((b, p) => km(u, p) < km(u, b) ? p : b);
    function request(u, quiet) {
      now += 1; const pop = nearest(u), pi = pops.indexOf(pop), steps = [], path = [u, pop];
      const cacheable = cc === 'public'; let tot = 3 * rtt(u, pop), result = '';
      steps.push(['User to edge ' + pop.name, '3 x ' + Math.round(rtt(u, pop)) + ' ms (TCP + TLS + request), ' + Math.round(km(u, pop)) + ' km', tot]);
      const e = edge[pi]; let hit = false, ver0 = ver;
      if (cacheable && e && now < e.exp) { hit = true; ver0 = e.ver; tot += 5; steps.push(['Edge HIT', 'copy v' + e.ver + ' has ' + Math.round(e.exp - now) + ' s of TTL left, edge serves in ~5 ms', 5]); result = 'hit'; }
      else {
        steps.push(['Edge MISS', cacheable ? (e ? 'copy expired' : 'nothing cached') : 'Cache-Control: ' + (cc === 'private' ? 'private' : 'no-store') + ' (edge must not store it)', 0]);
        let origin = false;
        if (shield) {
          const r1 = rtt(pop, SHIELD); tot += r1; path.push(SHIELD); steps.push(['Edge to shield', '1 x ' + Math.round(r1) + ' ms, ' + Math.round(km(pop, SHIELD)) + ' km', r1]);
          if (cacheable && shCache && now < shCache.exp) { tot += 5; ver0 = shCache.ver; steps.push(['Shield HIT', 'origin is spared; shield serves v' + shCache.ver, 5]); }
          else { origin = true; const r2 = rtt(SHIELD, ORIGIN) + ORIGIN_MS; tot += r2; path.push(ORIGIN); steps.push(['Shield MISS, to origin', rtt(SHIELD, ORIGIN).toFixed(0) + ' ms RTT + ' + ORIGIN_MS + ' ms origin work', r2]); if (cacheable) shCache = { exp: now + ttl, ver }; }
        } else { origin = true; const r2 = rtt(pop, ORIGIN) + ORIGIN_MS; tot += r2; path.push(ORIGIN); steps.push(['Edge to origin', Math.round(rtt(pop, ORIGIN)) + ' ms RTT (warm connection) + ' + ORIGIN_MS + ' ms origin work, ' + Math.round(km(pop, ORIGIN)) + ' km', r2]); }
        if (origin) st.origin++;
        if (cacheable) edge[pi] = { exp: now + ttl, ver: shield && !origin ? ver0 : ver };
        if (!origin) { /* shield hit */ }
        result = 'miss';
      }
      const base = 3 * rtt(u, ORIGIN) + ORIGIN_MS;
      st.n++; if (hit) st.hit++; st.lat += tot; st.base += base;
      last = { pop, tot, base, hit, ver0, stale: ver0 < ver, steps, path };
      if (!quiet) { renderHops(); startAnim(path); }
      return last;
    }
    function renderHops() {
      hops.textContent = ''; const L = last;
      L.steps.forEach(([a, b, c]) => hops.append(h('li', { class: /HIT/.test(a) ? 'good' : /MISS/.test(a) ? 'warn' : '' }, a + ': ' + b)));
      hops.append(h('li', { class: 'tot ' + (L.stale ? 'bad' : '') }, 'Time to first byte ' + Math.round(L.tot) + ' ms  (no CDN: ' + Math.round(L.base) + ' ms, ' + (L.base / L.tot).toFixed(1) + 'x ' + (L.base >= L.tot ? 'slower' : 'faster') + ')' + (L.stale ? '  STALE: user got v' + L.ver0 + ' but origin has v' + ver + ' (purge or wait for TTL)' : '')));
    }
    // ---- drawing ----
    const W = 720, H = 360, svg = kit.svg(W, H, { 'aria-label': 'World map with CDN edge locations, origin and the current request path', tabindex: '-1' });
    const dyn = s('g'); const dot = s('circle', { r: 5, fill: 'var(--accent-2)', stroke: 'var(--surface)', 'stroke-width': 1.5, visibility: 'hidden' });
    svg.append(dyn, dot);
    svg.addEventListener('click', ev => { const r = svg.getBoundingClientRect(); const x = (ev.clientX - r.left) / r.width * W, y = (ev.clientY - r.top) / r.height * H; user = { name: 'Clicked point', lon: x / 2 - 180, lat: 90 - y / 2 }; custom = true; request(user); draw(); });
    let custom = false;
    function draw() {
      dyn.textContent = '';
      dyn.append(s('rect', { x: 0, y: 0, width: W, height: H, fill: 'var(--surface)' }));
      for (let lon = -150; lon <= 150; lon += 30) { const x = P(lon, 0)[0]; dyn.append(s('line', { x1: x, x2: x, y1: 0, y2: H, stroke: 'var(--border)', 'stroke-width': .5, opacity: .6 })); }
      for (let lat = -60; lat <= 60; lat += 30) { const y = P(0, lat)[1]; dyn.append(s('line', { x1: 0, x2: W, y1: y, y2: y, stroke: 'var(--border)', 'stroke-width': .5, opacity: .6 })); }
      LAND.forEach(poly => dyn.append(s('polygon', { points: poly.map(([a, b]) => P(a, b).join(',')).join(' '), fill: 'var(--surface-2)', stroke: 'var(--border)', 'stroke-width': 1 })));
      if (last) { const pts = last.path.map(p => P(p.lon, p.lat)); dyn.append(s('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: last.hit ? 'var(--good)' : 'var(--warn)', 'stroke-width': 2.5, 'stroke-dasharray': '6 4' })); }
      pops.forEach((p, i) => {
        const [x, y] = P(p.lon, p.lat), e = edge[i], fresh = e && now < e.exp, stale = fresh && e.ver < ver, isCur = last && last.pop === p;
        dyn.append(s('rect', { x: x - 6, y: y - 6, width: 12, height: 12, rx: 3, fill: fresh ? (stale ? 'var(--warn)' : 'var(--good)') : 'var(--node-fill)', stroke: isCur ? 'var(--accent)' : 'var(--muted)', 'stroke-width': isCur ? 3 : 1.2 }));
        dyn.append(s('text', { x, y: p.name === 'London' ? y - 11 : y + 18, 'text-anchor': 'middle', class: 'm' }, p.name + (fresh ? ' v' + e.ver : '')));
      });
      const [ox, oy] = P(ORIGIN.lon, ORIGIN.lat), [sx, sy] = P(SHIELD.lon, SHIELD.lat);
      if (shield) { const f = shCache && now < shCache.exp; dyn.append(s('circle', { cx: sx - 14, cy: sy - 16, r: 7, fill: f ? 'var(--good)' : 'var(--node-fill)', stroke: 'var(--accent-2)', 'stroke-width': 2 }), s('text', { x: sx - 24, y: sy - 24, 'text-anchor': 'end' }, 'Shield' + (f ? ' v' + shCache.ver : ''))); }
      dyn.append(s('polygon', { points: `${ox},${oy - 9} ${ox + 9},${oy + 7} ${ox - 9},${oy + 7}`, fill: 'var(--accent)', stroke: 'var(--surface)' }), s('text', { x: ox + 12, y: oy + 18 }, 'Origin v' + ver));
      const [ux, uy] = P(user.lon, user.lat); dyn.append(s('circle', { cx: ux, cy: uy, r: 6, fill: 'var(--accent-2)', stroke: 'var(--surface)', 'stroke-width': 2 }), s('text', { x: ux, y: uy - 10, 'text-anchor': 'middle', style: 'font-weight:700' }, 'User: ' + user.name));
      dyn.append(s('text', { x: 8, y: H - 8, class: 'm' }, 'square = edge PoP (green fresh, amber stale, empty none)  triangle = origin  click map to place a user'));
      const n = st.n; stats.req.set(n); stats.hit.set(n ? Math.round(100 * st.hit / n) + '%' : '-'); stats.off.set(n ? Math.round(100 * (1 - st.origin / n)) + '%' : '-'); stats.avg.set(n ? Math.round(st.lat / n) + ' ms' : '-'); stats.base.set(n ? Math.round(st.base / n) + ' ms' : '-');
      clock.textContent = 'Clock t=' + now + ' s   TTL ' + (cc === 'public' ? ttl + ' s' : 'n/a') ;
    }
    const lp = kit.loop((dt, t) => { if (!el.isConnected || !anim) { lp.stop(); dot.setAttribute('visibility', 'hidden'); return; } const f = Math.min(1, t / anim.dur); const segs = anim.pts.length - 1, fp = f * segs, i = Math.min(segs - 1, Math.floor(fp)), u = fp - i; const a = anim.pts[i], b = anim.pts[i + 1]; dot.setAttribute('cx', a[0] + (b[0] - a[0]) * u); dot.setAttribute('cy', a[1] + (b[1] - a[1]) * u); dot.setAttribute('visibility', 'visible'); if (f >= 1) { anim = null; lp.stop(); dot.setAttribute('visibility', 'hidden'); } });
    function startAnim(path) { if (kit.prefersReducedMotion()) return; const fwd = path.map(p => P(p.lon, p.lat)); anim = { pts: fwd.concat(fwd.slice(0, -1).reverse()), dur: 1400 }; lp.stop(); lp.start(); }
    const hops = h('ul', { class: 'cdn-hops', 'aria-live': 'polite' }), clock = h('span', { class: 'sdh-ctl' });
    const citySel = kit.select('User in', CITIES.map((c, i) => [String(i), c[0]]), v => { cityIdx = +v; user = { name: CITIES[cityIdx][0], lon: CITIES[cityIdx][1], lat: CITIES[cityIdx][2] }; draw(); }, '0');
    const act = (f) => () => { f(); draw(); };
    el.append(h('p', { class: 'cdn-ins' }, 'Press "Send request" twice for the same user: the first misses and goes to the origin, the second hits the edge. Then try "Update origin" and a long TTL.'),
      kit.panel(citySel, kit.select('Cache-Control', [['public', 'public, max-age=TTL'], ['private', 'private'], ['nostore', 'no-store']], v => { cc = v; draw(); }, cc), kit.slider('max-age', { min: 5, max: 300, step: 5, value: ttl, fmt: v => v + ' s', onInput: v => { ttl = v; draw(); } }), kit.toggle('Origin shield', v => { shield = v; shCache = null; draw(); }, false)),
      kit.panel(kit.button('Send request', () => { request(user); draw(); }, { kind: 'primary' }),
        kit.button('Send 30 from everywhere', () => { for (let i = 0; i < 30; i++) { const c = CITIES[Math.floor(rnd() * CITIES.length)]; request({ name: c[0], lon: c[1], lat: c[2] }, true); } last = null; draw(); }),
        kit.button('Update origin (new version)', () => { ver++; hops.textContent = ''; hops.append(h('li', { class: 'warn' }, 'Origin now serves v' + ver + '. Edges keep v' + (ver - 1) + ' until TTL expires or you purge.')); draw(); }),
        kit.button('Purge CDN', () => { edge = pops.map(() => null); shCache = null; hops.textContent = ''; hops.append(h('li', { class: 'good' }, 'Purged: every edge and the shield dropped their copies. Next requests refetch.')); last = null; draw(); }, { kind: 'danger' }),
        kit.button('Advance 30 s', () => { now += 30; draw(); }), kit.button('Reset', () => { seed = 9; reset(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); }), clock),
      h('div', { class: 'wrap' }, svg), hops, h('div', { class: 'cdn-stats' }, Object.values(stats)));
    reset();
  }
});

} catch (e) { console.error('[bundle] cdn-flow.js:', e); } })();

/* viz/circuit-breaker.js */
;(function(){ try {
/* Circuit breaker: protected vs unprotected caller against the same flaky service. */
SDH.registerViz('circuit-breaker', {
  title: 'Circuit breaker: protecting the caller',
  description: 'Two identical callers hit the same flaky service. The top one has no protection; the bottom one has a circuit breaker you can tune.',
  learn: [
    'Without a breaker, every failing call holds a thread until it times out. When all threads are stuck, even requests that would have succeeded are rejected: one sick dependency takes the caller down.',
    'The breaker trips (CLOSED to OPEN) once the failure rate in its window crosses the threshold. While OPEN, calls fail fast with a fallback and use no threads, giving the service room to recover.',
    'After the open timeout the breaker goes HALF-OPEN and lets a few probe calls through: all probes succeeding closes it, any probe failing re-opens it.',
    'Tuning matters: a low threshold trips on noise, a long open timeout delays recovery, more probes make closing more cautious.',
    'A fallback (cached value, default, degraded feature) is what the user actually sees during OPEN; the breaker alone only fails fast.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, toggle, stat, log, loop, rng } = kit;
      if (!document.getElementById('cb-css')) {
        const st = document.createElement('style'); st.id = 'cb-css';
        st.textContent = `.cb-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.cb-grp{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin:6px 0;background:var(--surface-2)}.cb-grp b{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-right:4px}.cb-svg text{font-family:var(--font)}.cb-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}`;
        document.head.appendChild(st);
      }
      const POOL = 10, TIMEOUT = 3, WIN = 10, HIST = 60;
      let seed = 5, rand = rng(seed);
      let fail = 20, rate = 4, thr = 50, openT = 6, probes = 2;
      let lanes, tickN;
      const rm = kit.prefersReducedMotion();
      let playing = !rm, acc = 0;
      const mkLane = br => ({ br, pool: [], state: 'closed', openUntil: 0, win: [], pSent: 0, pOk: 0, c: { ok: 0, fb: 0, fail: 0, rej: 0 }, hist: [], lat: 0, latN: 0 });
      function reset(ns) {
        if (ns != null) seed = ns; rand = rng(seed); tickN = 0; lanes = [mkLane(false), mkLane(true)]; lg.clear();
        lg.add('Both callers see the same traffic and the same service. Service failure rate: ' + fail + '%.'); render();
      }
      function step(L) {
        const th = { ok: 0, fb: 0, fail: 0, rej: 0 };
        // complete calls
        const keep = [];
        L.pool.forEach(c => {
          c.left--; if (c.left > 0) { keep.push(c); return; }
          if (c.res === 'ok') { th.ok++; L.lat += 1; L.latN++; } else { th.fail++; L.lat += TIMEOUT; L.latN++; }
          if (!L.br) return;
          if (L.state === 'closed') {
            L.win.push(c.res === 'fail' ? 1 : 0); if (L.win.length > WIN) L.win.shift();
            const f = L.win.reduce((a, b) => a + b, 0);
            if (L.win.length >= 5 && (f / L.win.length) * 100 >= thr) { const wl = L.win.length; L.state = 'open'; L.openUntil = tickN + openT; L.win = []; lg.add('t=' + tickN + ' OPEN: ' + f + '/' + wl + ' failures crossed ' + thr + '% threshold. Fast-failing.', 'bad'); }
          } else if (L.state === 'half' && c.probe) {
            if (c.res === 'fail') { L.state = 'open'; L.openUntil = tickN + openT; lg.add('t=' + tickN + ' probe FAILED -> back to OPEN', 'bad'); }
            else { L.pOk++; if (L.pOk >= probes) { L.state = 'closed'; L.win = []; lg.add('t=' + tickN + ' ' + probes + ' probe(s) succeeded -> CLOSED, traffic resumes', 'good'); } }
          }
        });
        L.pool = keep;
        if (L.br && L.state === 'open' && tickN >= L.openUntil) { L.state = 'half'; L.pSent = 0; L.pOk = 0; lg.add('t=' + tickN + ' open timeout elapsed -> HALF-OPEN, sending ' + probes + ' probe(s)', 'warn'); }
        // arrivals
        let n = rate; if (rand() < 0.3) n++;
        for (let i = 0; i < n; i++) {
          if (L.br && L.state === 'open') { th.fb++; continue; }
          let probe = false;
          if (L.br && L.state === 'half') { if (L.pSent >= probes) { th.fb++; continue; } L.pSent++; probe = true; }
          if (L.pool.length >= POOL) { th.rej++; continue; }
          const res = rand() * 100 < fail ? 'fail' : 'ok';
          L.pool.push({ left: res === 'fail' ? TIMEOUT : 1, res, probe });
        }
        Object.keys(th).forEach(k => { L.c[k] += th[k]; });
        L.hist.push(th); if (L.hist.length > HIST) L.hist.shift();
      }
      function tick() { tickN++; lanes.forEach(step); render(); }

      const hint = h('p', { class: 'cb-hint' }, 'Hit "Service outage", then compare the two callers: threads, user-visible results, and how the breaker recovers once you heal the service.');
      const sFail = slider('Service failure rate', { min: 0, max: 100, step: 5, value: fail, fmt: v => v + '%', onInput: v => { fail = v; } });
      const sRate = slider('Requests/tick', { min: 1, max: 8, value: rate, onInput: v => { rate = v; } });
      const sThr = slider('Trip threshold', { min: 10, max: 90, step: 10, value: thr, fmt: v => v + '%', onInput: v => { thr = v; } });
      const sOpen = slider('Open timeout', { min: 2, max: 20, value: openT, fmt: v => v + ' ticks', onInput: v => { openT = v; } });
      const sPr = slider('Half-open probes', { min: 1, max: 5, value: probes, onInput: v => { probes = v; } });
      const bOut = button('Service outage (100%)', () => { fail = 100; sFail.set(100); lg.add('Service is down: every call times out.', 'bad'); }, { kind: 'danger' });
      const bHeal = button('Heal service (0%)', () => { fail = 0; sFail.set(0); lg.add('Service healed: all calls succeed again.', 'good'); });
      const bPlay = button(playing ? 'Pause' : 'Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step', tick);
      const bReset = button('Reset', () => { fail = 20; rate = 4; thr = 50; openT = 6; probes = 2; sFail.set(20); sRate.set(4); sThr.set(50); sOpen.set(6); sPr.set(2); reset(5); });
      const bRand = button('Randomize', () => reset((Math.random() * 1e6) | 0));
      const view = svg(960, 520, { class: 'cb-svg', 'aria-label': 'Unprotected caller versus caller with a circuit breaker' });
      const stats = [stat('No breaker: success'), stat('No breaker: avg latency'), stat('Breaker: success'), stat('Breaker: fallbacks'), stat('Breaker: avg latency')];
      const lg = log(5);
      el.append(hint, h('div', { class: 'cb-grp' }, h('b', {}, 'Service'), sFail, sRate, bOut, bHeal),
        h('div', { class: 'cb-grp' }, h('b', {}, 'Breaker'), sThr, sOpen, sPr),
        h('div', { class: 'sdh-controls' }, bPlay, bStep, bReset, bRand), view, h('div', { class: 'cb-stats' }, stats), lg);

      const SC = { closed: 'var(--good)', open: 'var(--bad)', half: 'var(--warn)' };
      function lane(g, L, y0) {
        const name = L.br ? 'WITH circuit breaker' : 'NO protection';
        g.push(s('rect', { x: 4, y: y0, width: 952, height: 250, rx: 10, fill: 'none', stroke: 'var(--border)' }));
        g.push(s('text', { x: 14, y: y0 + 20, fill: 'var(--text)', 'font-size': 13, 'font-weight': 700 }, name));
        // client + thread pool
        g.push(s('rect', { x: 14, y: y0 + 32, width: 230, height: 96, rx: 8, fill: 'var(--node-fill)', stroke: 'var(--accent)' }));
        g.push(s('text', { x: 24, y: y0 + 50, fill: 'var(--text)', 'font-size': 12, 'font-weight': 600 }, 'Caller thread pool (' + L.pool.length + '/' + POOL + ')'));
        for (let i = 0; i < POOL; i++) {
          const c = L.pool[i];
          g.push(s('rect', { x: 24 + i * 21, y: y0 + 60, width: 17, height: 24, rx: 3, fill: c ? (c.res === 'fail' ? 'var(--bad)' : 'var(--good)') : 'none', stroke: 'var(--border)' }));
        }
        const full = L.pool.length >= POOL;
        g.push(s('text', { x: 24, y: y0 + 104, fill: full ? 'var(--bad)' : 'var(--muted)', 'font-size': 11 }, full ? 'EXHAUSTED: new requests rejected' : 'red = stuck waiting on a failing call'));
        g.push(s('text', { x: 24, y: y0 + 119, fill: 'var(--muted)', 'font-size': 11 }, 'timeout ' + TIMEOUT + ' ticks per failing call'));
        // service
        g.push(s('rect', { x: 760, y: y0 + 32, width: 186, height: 96, rx: 8, fill: 'var(--node-fill)', stroke: fail >= 50 ? 'var(--bad)' : fail > 0 ? 'var(--warn)' : 'var(--good)', 'stroke-width': 1.6 }));
        g.push(s('text', { x: 853, y: y0 + 62, 'text-anchor': 'middle', fill: 'var(--text)', 'font-size': 13, 'font-weight': 600 }, 'Downstream service'));
        g.push(s('text', { x: 853, y: y0 + 84, 'text-anchor': 'middle', fill: fail >= 50 ? 'var(--bad)' : 'var(--muted)', 'font-size': 12 }, fail + '% of calls fail'));
        g.push(s('text', { x: 853, y: y0 + 104, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 11 }, fail ? 'failures hang until timeout' : 'healthy'));
        // middle
        if (!L.br) {
          g.push(s('line', { x1: 244, x2: 760, y1: y0 + 80, y2: y0 + 80, stroke: 'var(--muted)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
          g.push(s('text', { x: 502, y: y0 + 70, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 12 }, 'every request goes to the service'));
        } else {
          const pos = { closed: [330, y0 + 70], open: [640, y0 + 70], half: [485, y0 + 108] };
          const arrow = (a, b, label, lx, ly, col) => { g.push(s('path', { d: `M${a[0]},${a[1]} L${b[0]},${b[1]}`, stroke: col || 'var(--muted)', 'stroke-width': 1.5, fill: 'none', 'marker-end': 'url(#cb-ar)' })); g.push(s('text', { x: lx, y: ly, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, label)); };
          g.push(s('defs', {}, s('marker', { id: 'cb-ar', markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: 'var(--muted)' }))));
          arrow([358, y0 + 58], [610, y0 + 58], 'failure rate >= ' + thr + '%', 485, y0 + 50);
          arrow([618, y0 + 90], [510, y0 + 104], 'after ' + openT + ' ticks', 590, y0 + 112);
          arrow([456, y0 + 104], [345, y0 + 92], probes + ' probes OK', 385, y0 + 112);
          arrow([508, y0 + 118], [628, y0 + 92], '', 0, 0);
          g.push(s('text', { x: 580, y: y0 + 130, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'probe fails'));
          [['closed', 'CLOSED'], ['open', 'OPEN'], ['half', 'HALF-OPEN']].forEach(([k, t]) => {
            const [x, y] = pos[k], on = L.state === k;
            g.push(s('rect', { x: x - 38, y: y - 18, width: 76, height: 36, rx: 18, fill: on ? SC[k] : 'var(--node-fill)', stroke: SC[k], 'stroke-width': on ? 2.5 : 1.2, opacity: on ? 1 : 0.7 }));
            g.push(s('text', { x, y: y + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: on ? 'var(--bg)' : 'var(--text)' }, t));
          });
          if (L.state === 'open') { const left = Math.max(0, L.openUntil - tickN), fr = left / openT; g.push(s('rect', { x: 602, y: y0 + 28, width: 76, height: 5, rx: 2, fill: 'var(--surface-2)' })); g.push(s('rect', { x: 602, y: y0 + 28, width: 76 * fr, height: 5, rx: 2, fill: 'var(--bad)' })); }
          if (L.state === 'closed') { const f = L.win.reduce((a, b) => a + b, 0); g.push(s('text', { x: 330, y: y0 + 40, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'window: ' + f + '/' + L.win.length + ' failed')); }
          if (L.state === 'half') g.push(s('text', { x: 485, y: y0 + 143, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--warn)' }, 'probes ' + L.pOk + '/' + probes + ' ok'));
        }
        // history
        const hy = y0 + 166, bw = 14, hh = 66, maxN = Math.max(8, rate + 3);
        g.push(s('text', { x: 14, y: hy - 4, fill: 'var(--muted)', 'font-size': 11 }, 'Outcome of each tick (user-visible): green = served, blue = fallback, red = failed after timeout, orange = rejected (pool full)'));
        g.push(s('rect', { x: 14, y: hy, width: 932, height: hh + 6, rx: 4, fill: 'var(--surface-2)' }));
        L.hist.forEach((t, i) => {
          let yy = hy + hh + 3; const x = 18 + i * 15.4;
          [['ok', 'var(--good)'], ['fb', 'var(--accent)'], ['fail', 'var(--bad)'], ['rej', 'var(--warn)']].forEach(([k, col]) => {
            const v = t[k]; if (!v) return; const hgt = v / maxN * hh; yy -= hgt; g.push(s('rect', { x, y: yy, width: bw, height: hgt, fill: col }));
          });
        });
      }
      function render() {
        if (!lanes) return;
        const g = []; lane(g, lanes[0], 0); lane(g, lanes[1], 264);
        view.replaceChildren(...g);
        const pct = (L) => { const tot = L.c.ok + L.c.fb + L.c.fail + L.c.rej; return tot ? Math.round(L.c.ok / tot * 100) + '%' : '-'; };
        const lat = L => L.latN ? (L.lat / L.latN).toFixed(1) + ' t' : '-';
        stats[0].set(pct(lanes[0])); stats[1].set(lat(lanes[0])); stats[2].set(pct(lanes[1])); stats[3].set(lanes[1].c.fb); stats[4].set(lat(lanes[1]));
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc >= 500) { acc -= 500; tick(); } });
      reset(5); if (playing) lp.start();
      if (rm) lg.add('Reduced motion: use Step to advance time.');
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] circuit-breaker.js:', e); } })();

/* viz/consistent-hashing.js */
;(function(){ try {
/* Consistent hashing simulator: ring, virtual nodes, keys moved vs modulo hashing. */
(function () {
  const NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const NKEYS = 400;

  function mix(x) { x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return x >>> 0; }
  // Pure logic (also exported for tests)
  function buildRing(nodes, vnodes, seed, hash32) {
    const pts = [];
    for (const n of nodes) for (let v = 0; v < vnodes; v++) pts.push({ pos: mix(hash32(n + '#' + v) ^ seed), node: n });
    pts.sort((a, b) => a.pos - b.pos);
    return pts;
  }
  function lookup(ring, pos) {            // first point clockwise at or after pos
    let lo = 0, hi = ring.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ring[m].pos < pos) lo = m + 1; else hi = m; }
    return ring[lo % ring.length].node;
  }
  function stddevPct(loads) {             // coefficient of variation in %
    const n = loads.length; if (!n) return 0;
    const mean = loads.reduce((a, b) => a + b, 0) / n; if (!mean) return 0;
    const v = loads.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n;
    return Math.sqrt(v) / mean * 100;
  }

  SDH.registerViz('consistent-hashing', {
    title: 'Consistent hashing ring',
    description: 'Add and remove nodes, change virtual nodes, and compare how many keys move against plain hash-modulo-N.',
    learn: [
      'Adding a node moves only about 1/N of the keys on the ring, while modulo hashing reshuffles almost everything.',
      'With 1 virtual node per server the ring is lumpy (high load std-dev); raising virtual nodes smooths the load.',
      'A single hot key stays hot on whichever node owns it, so virtual nodes cannot fix a hot key, only replication or key-splitting can.',
    ],
    _test: { buildRing, lookup, stddevPct, mix },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-ch-css')) {
        const st = h('style', { id: 'v-ch-css' }, `
        .v-ch .row{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-start}
        .v-ch .ringbox{flex:1 1 300px;max-width:400px;min-width:260px}
        .v-ch .side{flex:1 1 280px;min-width:260px}
        .v-ch .stats{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
        .v-ch .bars{display:flex;flex-direction:column;gap:4px}
        .v-ch .bar{display:grid;grid-template-columns:22px 1fr 48px;gap:8px;align-items:center;font:12px var(--mono);color:var(--muted)}
        .v-ch .bar i{display:block;height:12px;border-radius:3px;min-width:2px;transition:width .25s}
        .v-ch .track{background:var(--surface-2);border-radius:3px;height:12px}
        .v-ch .cmp{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}
        .v-ch .cmp .sdh-stat{min-width:0}
        .v-ch .good .sdh-stat-v{color:var(--good-t)} .v-ch .badc .sdh-stat-v{color:var(--bad-t)}
        .v-ch h4{margin:8px 0 4px;font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em}`);
        document.head.appendChild(st);
      }
      el.classList.add('v-ch');
      let seed = 7, vnodes = 4, nodes = ['A', 'B', 'C'], hot = false, moved = new Set();
      let keys = [], lastMsg = 'Initial layout: 3 nodes.';
      const initKeys = () => { keys = []; for (let i = 0; i < NKEYS; i++) keys.push({ id: 'k' + i, pos: mix(kit.hash32('key:' + i) ^ seed) }); };
      initKeys();
      let ring = [], own = {}, modOwn = {};
      let movedRing = 0, movedMod = 0;

      const compute = () => {
        ring = buildRing(nodes, vnodes, seed, kit.hash32);
        const o = {}, m = {};
        keys.forEach((k, i) => { o[k.id] = lookup(ring, k.pos); m[k.id] = nodes[k.pos % nodes.length]; });
        return { o, m };
      };
      let cur = compute(); own = cur.o; modOwn = cur.m;

      // ---- controls ----
      const vs = kit.slider('Virtual nodes per server', { min: 1, max: 200, step: 1, value: vnodes, onInput: v => change(() => { vnodes = v; }, 'Virtual nodes set to ' + v + '.') });
      const addBtn = kit.button('Add node', () => {
        if (nodes.length >= 8) return;
        const nm = NAMES.find(n => !nodes.includes(n));
        change(() => { nodes = nodes.concat(nm); }, 'Added node ' + nm + '.');
      }, { kind: 'primary' });
      const rmSel = kit.select('Node', NAMES.map(n => [n, n]), () => { }, 'C');
      const rmBtn = kit.button('Remove node', () => {
        const nm = rmSel.get();
        if (nodes.length <= 2 || !nodes.includes(nm)) { lastMsg = 'Need at least 2 nodes, and the node must exist.'; render(); return; }
        change(() => { nodes = nodes.filter(n => n !== nm); }, 'Removed node ' + nm + '.');
      }, { kind: 'danger' });
      const hotT = kit.toggle('Hot key (key k0 gets 25% of all traffic)', v => { hot = v; render(); }, false);
      const rnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; initKeys(); cur = compute(); own = cur.o; modOwn = cur.m; moved = new Set(); movedRing = movedMod = 0; lastMsg = 'New random hash seed.'; render(); });
      const reset = kit.button('Reset', () => { seed = 7; vnodes = 4; nodes = ['A', 'B', 'C']; hot = false; vs.set(4); initKeys(); cur = compute(); own = cur.o; modOwn = cur.m; moved = new Set(); movedRing = movedMod = 0; lastMsg = 'Reset.'; render(); syncSel(); });
      const hotCb = hotT.querySelector('input');
      const syncSel = () => { hotCb.checked = hot; };

      function change(mutate, msg) {
        const oldO = own, oldM = modOwn;
        mutate();
        cur = compute(); own = cur.o; modOwn = cur.m;
        moved = new Set(); let mr = 0, mm = 0;
        for (const k of keys) { if (oldO[k.id] !== own[k.id]) { moved.add(k.id); mr++; } if (oldM[k.id] !== modOwn[k.id]) mm++; }
        movedRing = mr / NKEYS * 100; movedMod = mm / NKEYS * 100;
        lastMsg = msg;
        render();
      }

      const stMovedRing = kit.stat('Ring: keys moved', '-'), stMovedMod = kit.stat('Modulo: keys moved', '-');
      const stSd = kit.stat('Load std-dev', '-'), stRange = kit.stat('Max / min load', '-');
      const cmp = h('div', { class: 'cmp' }, h('div', { class: 'good' }, stMovedRing), h('div', { class: 'badc' }, stMovedMod));
      const note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const bars = h('div', { class: 'bars' });
      const svg = kit.svg(360, 360, { 'aria-label': 'Consistent hash ring with nodes and keys' });
      const ringGroup = s('g'); const keyGroup = s('g'); const centerTxt = s('g');
      svg.append(ringGroup, keyGroup, centerTxt);

      const C = 180, R = 146, RK = 126;
      const ang = pos => pos / 4294967296 * Math.PI * 2 - Math.PI / 2;
      const pt = (a, r) => [C + r * Math.cos(a), C + r * Math.sin(a)];
      const colorOf = n => kit.palette[NAMES.indexOf(n) % 8];

      function arcPath(a0, a1, r) {
        const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r);
        const large = (a1 - a0) > Math.PI ? 1 : 0;
        return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
      }

      function render() {
        ringGroup.textContent = ''; keyGroup.textContent = ''; centerTxt.textContent = '';
        // owner arcs: arc ending at point i belongs to node of point i
        ringGroup.append(s('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: 'var(--surface-2)', 'stroke-width': 16 }));
        const n = ring.length;
        let segStart = null, segNode = null;
        const segs = [];
        for (let i = 0; i < n; i++) {
          const prev = ring[(i - 1 + n) % n];
          let a0 = ang(prev.pos), a1 = ang(ring[i].pos);
          if (a1 <= a0) a1 += Math.PI * 2;
          if (n === 1) { a0 = ang(0); a1 = a0 + Math.PI * 2 - 0.001; }
          const last = segs[segs.length - 1];
          if (last && last.node === ring[i].node && Math.abs(last.a1 - a0) < 1e-9) last.a1 = a1; else segs.push({ a0, a1, node: ring[i].node });
        }
        for (const sg of segs) {
          const full = sg.a1 - sg.a0 >= Math.PI * 2 - 0.002;
          ringGroup.append(full ? s('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: colorOf(sg.node), 'stroke-width': 14, opacity: .85 })
            : s('path', { d: arcPath(sg.a0, sg.a1, R), fill: 'none', stroke: colorOf(sg.node), 'stroke-width': 14, opacity: .85 }));
        }
        // vnode ticks
        if (n <= 400) for (const p of ring) {
          const a = ang(p.pos), [x0, y0] = pt(a, R - 9), [x1, y1] = pt(a, R + 9);
          ringGroup.append(s('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: 'var(--bg)', 'stroke-width': 1.2 }));
        }
        // keys
        for (const k of keys) {
          const a = ang(k.pos), [x, y] = pt(a, RK), isM = moved.has(k.id), isHot = hot && k.id === 'k0';
          if (isM) keyGroup.append(s('circle', { cx: x, cy: y, r: 5.2, fill: 'none', stroke: 'var(--text)', 'stroke-width': 1.3 }));
          keyGroup.append(s('circle', { cx: x, cy: y, r: isHot ? 6 : 3.2, fill: colorOf(own[k.id]), stroke: isHot ? 'var(--bad)' : 'none', 'stroke-width': 2 }));
        }
        if (hot) { const hk = keys[0], [x, y] = pt(ang(hk.pos), RK - 16); keyGroup.append(s('text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 11, fill: 'var(--bad)', 'font-weight': 700 }, 'hot')); }
        centerTxt.append(
          s('text', { x: C, y: C - 8, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, nodes.length + ' nodes x ' + vnodes + ' vnodes'),
          s('text', { x: C, y: C + 12, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)' }, ring.length + ' points on ring'),
          s('text', { x: C, y: C + 30, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'dot = key, outlined = moved'));

        // loads
        const load = {}; nodes.forEach(nm => load[nm] = 0);
        for (const k of keys) load[own[k.id]] += (hot && k.id === 'k0') ? NKEYS / 3 : 1;   // hot key ~25% of total traffic
        const tot = Object.values(load).reduce((a, b) => a + b, 0), loads = nodes.map(nm => load[nm]), max = Math.max(...loads);
        bars.textContent = '';
        for (const nm of nodes) bars.append(h('div', { class: 'bar' }, h('b', { style: { color: colorOf(nm) } }, nm),
          h('div', { class: 'track' }, h('i', { style: { width: (load[nm] / max * 100) + '%', background: colorOf(nm) } })), (load[nm] / tot * 100).toFixed(1) + '%'));
        const sd = stdDevOf(loads);
        stSd.set(sd.toFixed(1) + '%'); stRange.set(Math.max(...loads) / Math.max(1, Math.min(...loads)) > 99 ? '99x+' : (Math.max(...loads) / Math.max(1, Math.min(...loads))).toFixed(2) + 'x');
        stMovedRing.set(movedRing.toFixed(1) + '%'); stMovedMod.set(movedMod.toFixed(1) + '%');
        const ideal = nodes.length > 1 ? (100 / nodes.length).toFixed(0) : '100';
        note.textContent = lastMsg + ' Ideal share per node: ' + ideal + '%.' + (hot ? ' The hot key makes one node carry about a quarter of traffic regardless of vnodes.' : '');
        rmSel.querySelectorAll('option').forEach(o => { o.disabled = !nodes.includes(o.value); });
        addBtn.disabled = nodes.length >= 8; rmBtn.disabled = nodes.length <= 2;
        const rs = rmSel.querySelector('select'); if (!nodes.includes(rs.value)) rs.value = nodes[nodes.length - 1];
      }
      const stdDevOf = stddevPct;

      el.append(
        h('div', { class: 'sdh-note' }, 'Add or remove a node and watch which keys (outlined dots) change owner; compare with hash % N on the right. Slide virtual nodes to even out the load.'),
        kit.panel(vs, addBtn, rmSel, rmBtn, hotT, rnd, reset),
        h('div', { class: 'row' },
          h('div', { class: 'ringbox' }, svg),
          h('div', { class: 'side' },
            h('h4', {}, 'After the last change'), cmp,
            h('h4', {}, 'Load balance (share of traffic)'),
            h('div', { class: 'stats' }, stSd, stRange),
            bars, note)));
      render();
    },
  });
})();

} catch (e) { console.error('[bundle] consistent-hashing.js:', e); } })();

/* viz/consumer-lag-backpressure.js */
;(function(){ try {
/* Consumer lag, backpressure, bounded queues, DLQ, autoscaling. */
SDH.registerViz('consumer-lag-backpressure', {
  title: 'Consumer lag, backpressure and queue protection',
  description: 'Producers feed a queue faster than consumers drain it. Watch lag and latency grow, then try mitigations: more consumers, autoscaling, bounded queues with drop policies, backpressure and a dead-letter queue.',
  learn: [
    'When the producer rate exceeds total consumer throughput, the queue depth (lag) grows by the difference every second, and the latency a new message experiences is roughly depth divided by throughput (Little\'s law). Nothing "fails", it just gets slower and slower.',
    'Adding consumers raises throughput only up to the partition count: extra consumers beyond the number of partitions stay idle. Autoscaling on lag reacts, but with a delay, so a spike still builds a backlog first.',
    'An unbounded queue turns overload into delay and finally into an outage when the broker runs out of memory or disk. A bounded queue forces a choice: drop newest, drop oldest, or push back on producers.',
    'Backpressure (blocking or slowing the producer) keeps data and bounds latency but moves the pain upstream; dropping keeps producers fast but loses messages. Pick based on whether data loss or latency hurts more.',
    'One poison message that always fails can block a consumer forever if it is retried in place (head-of-line blocking). A dead-letter queue after a few attempts isolates it so the rest of the stream keeps flowing.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, stat, loop } = kit;
      if (!document.getElementById('cl-css')) {
        const st = document.createElement('style'); st.id = 'cl-css';
        st.textContent = `.cl-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.cl-grp{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin:6px 0;background:var(--surface-2)}.cl-grp b{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-right:4px}.cl-svg text{font-family:var(--font)}.cl-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.cl-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px}`;
        document.head.appendChild(st);
      }
      const LIMIT = 5000, HN = 120;
      let prod = 40, per = 10, nCons = 3, parts = 6, policy = 'none', cap = 500, dlqOn = false, auto = false, targetLat = 5;
      let depth, dropped, dlq, blocked, pendPoison, spike, tickN, hist, crashed, cool, calm, base, rejected, lastEff, say;
      const rm = kit.prefersReducedMotion();
      let playing = !rm, acc = 0;
      function reset() {
        depth = 0; dropped = 0; dlq = 0; blocked = 0; pendPoison = 0; spike = 0; tickN = 0; hist = []; crashed = false; cool = 0; calm = 0; base = nCons; rejected = 0; lastEff = prod;
        say = 'Producers send ' + prod + ' msg/s; ' + nCons + ' consumer(s) can drain ' + Math.min(nCons, parts) * per + ' msg/s.'; render();
      }
      function tick() {
        tickN++;
        const eff = Math.max(0, Math.min(nCons, parts) - blocked);
        let capy = eff * per, used = 0;
        if (pendPoison > 0 && eff > 0) {
          if (dlqOn) { dlq++; pendPoison--; used = 3; say = 'Poison message failed 3 attempts and was moved to the DLQ. Consumers keep going.'; }
          else { blocked++; pendPoison--; say = 'Poison message: the consumer retries it forever and is stuck (head-of-line blocking). Throughput dropped by one consumer.'; }
        }
        capy = Math.max(0, capy - used);
        const processed = Math.min(depth, capy); depth -= processed;
        const offered = prod * (spike > 0 ? 3 : 1); if (spike > 0) spike--;
        let accepted = offered, lost = 0;
        if (policy === 'none') { depth += offered; if (depth > LIMIT) { lost = depth - LIMIT; depth = LIMIT; accepted = offered - lost; if (!crashed) { crashed = true; say = 'BROKER FULL: unbounded queue hit the memory/disk limit. New messages are refused (and in real life the broker may crash).'; } } else if (depth < LIMIT * 0.9) crashed = false; }
        else if (policy === 'newest') { const room = Math.max(0, cap - depth); accepted = Math.min(offered, room); lost = offered - accepted; depth += accepted; }
        else if (policy === 'oldest') { depth += offered; if (depth > cap) { lost = depth - cap; depth = cap; } }
        else { const room = Math.max(0, cap - depth); accepted = Math.min(offered, room); depth += accepted; rejected = offered - accepted; }
        dropped += lost; lastEff = accepted;
        const lat = depth / Math.max(1, capy);
        if (auto) {
          if (cool > 0) cool--;
          if (lat > targetLat && cool === 0 && nCons < Math.min(12, parts)) { nCons++; sCons.set(nCons); cool = 5; calm = 0; say = 'Autoscaler: lag latency ' + lat.toFixed(1) + 's > ' + targetLat + 's, adding a consumer (takes 5 s to become useful).'; }
          else if (depth === 0 && nCons > base) { calm++; if (calm >= 10) { nCons--; sCons.set(nCons); calm = 0; say = 'Autoscaler: queue empty for 10 s, scaling in.'; } } else calm = 0;
        }
        hist.push({ d: depth, off: offered, acc: accepted, cap: capy, proc: processed, lost }); if (hist.length > HN) hist.shift();
        render();
      }
      const hint = h('p', { class: 'cl-hint' }, 'Raise the producer rate above consumer throughput and watch lag build, then turn on mitigations one at a time. Use Inject poison message and Traffic spike to stress it.');
      const sProd = slider('Producer rate', { min: 0, max: 200, step: 5, value: prod, fmt: v => v + '/s', onInput: v => { prod = v; } });
      const sPer = slider('Per-consumer rate', { min: 1, max: 50, value: per, fmt: v => v + '/s', onInput: v => { per = v; } });
      const sCons = slider('Consumers', { min: 1, max: 12, value: nCons, onInput: v => { nCons = v; base = v; } });
      const sPart = slider('Partitions', { min: 1, max: 12, value: parts, onInput: v => { parts = v; } });
      const selP = select('When the queue is full', [['none', 'Unbounded (no limit)'], ['newest', 'Bounded: drop newest'], ['oldest', 'Bounded: drop oldest'], ['block', 'Bounded: backpressure (block producers)']], v => { policy = v; say = { none: 'Unbounded queue: depth grows until the broker limit (' + LIMIT + ') is reached.', newest: 'Bounded queue, drop newest: producers keep going, new messages are rejected once full.', oldest: 'Bounded queue, drop oldest: freshest data is kept, the stalest messages are discarded.', block: 'Backpressure: producers are throttled to what the queue accepts. No loss, producer slows down.' }[v]; render(); }, policy);
      const sCap = slider('Queue capacity', { min: 100, max: 4000, step: 100, value: cap, onInput: v => { cap = v; } });
      const tD = toggle('Dead-letter queue (3 attempts)', v => { dlqOn = v; }, false);
      const tA = toggle('Autoscale consumers on lag', v => { auto = v; base = nCons; }, false);
      const bSp = button('Traffic spike x3 (10 s)', () => { spike = 10; say = 'Traffic spike: producers triple for 10 seconds.'; });
      const bPo = button('Inject poison message', () => { pendPoison++; say = 'A poison message (always fails) is now in the queue.'; });
      const bPlay = button(playing ? 'Pause' : 'Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; acc = 0; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step (1 s)', tick);
      const bReset = button('Reset', () => { prod = 40; per = 10; nCons = 3; parts = 6; policy = 'none'; cap = 500; sProd.set(40); sPer.set(10); sCons.set(3); sPart.set(6); sCap.set(500); selP.querySelector('select').value = 'none'; el.querySelectorAll('.sdh-toggle input').forEach(c => { c.checked = false; }); dlqOn = false; auto = false; reset(); });
      const bRand = button('Randomize load', () => { prod = 10 * (2 + Math.floor(Math.random() * 15)); sProd.set(prod); });
      const view = svg(960, 460, { class: 'cl-svg', 'aria-label': 'Producer, queue, consumers and history charts' });
      const stats = [stat('Lag (queue depth)'), stat('New-message latency'), stat('Throughput'), stat('Dropped / rejected'), stat('DLQ'), stat('Consumers working')];
      const note = h('div', { class: 'cl-note', 'aria-live': 'polite' });
      el.append(hint, h('div', { class: 'cl-grp' }, h('b', {}, 'Load'), sProd, bSp, bPo), h('div', { class: 'cl-grp' }, h('b', {}, 'Consumers'), sPer, sCons, sPart, tA),
        h('div', { class: 'cl-grp' }, h('b', {}, 'Protection'), selP, sCap, tD), h('div', { class: 'sdh-controls' }, bPlay, bStep, bReset, bRand), view, h('div', { class: 'cl-stats' }, stats), note);
      function chart(g, x, y, w, hh, title, series, max, extra) {
        g.push(s('text', { x, y: y - 6, 'font-size': 11, 'font-weight': 700, fill: 'var(--muted)' }, title));
        g.push(s('rect', { x, y, width: w, height: hh, rx: 4, fill: 'var(--surface-2)' }));
        [0, 0.5, 1].forEach(f => { g.push(s('line', { x1: x, x2: x + w, y1: y + hh - f * hh, y2: y + hh - f * hh, stroke: 'var(--border)', 'stroke-dasharray': '2 4' })); g.push(s('text', { x: x - 4, y: y + hh - f * hh + 3, 'text-anchor': 'end', 'font-size': 9, fill: 'var(--muted)' }, Math.round(max * f))); });
        const X = i => x + 2 + i * (w - 4) / (HN - 1), Y = v => y + hh - Math.min(1, v / max) * hh;
        series.forEach(([key, col, area]) => {
          if (!hist.length) return; const pts = hist.map((q, i) => `${X(i)},${Y(q[key])}`);
          if (area) g.push(s('polygon', { points: `${X(0)},${y + hh} ${pts.join(' ')} ${X(hist.length - 1)},${y + hh}`, fill: col, opacity: 0.3 }));
          g.push(s('polyline', { points: pts.join(' '), fill: 'none', stroke: col, 'stroke-width': 2 }));
        });
        if (extra) extra(Y, x, w);
      }
      function render() {
        if (depth == null) return;
        const g = [], eff = Math.max(0, Math.min(nCons, parts) - blocked), capy = eff * per, lat = depth / Math.max(1, capy), bound = policy === 'none' ? LIMIT : cap;
        // producer
        g.push(s('rect', { x: 12, y: 14, width: 130, height: 80, rx: 10, fill: 'var(--node-fill)', stroke: policy === 'block' && rejected > 0 ? 'var(--warn)' : 'var(--accent)', 'stroke-width': 2 }));
        g.push(s('text', { x: 77, y: 38, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, 'Producers'));
        g.push(s('text', { x: 77, y: 58, 'text-anchor': 'middle', 'font-size': 12, fill: spike > 0 ? 'var(--warn)' : 'var(--muted)' }, 'offering ' + prod * (spike > 0 ? 3 : 1) + '/s'));
        g.push(s('text', { x: 77, y: 76, 'text-anchor': 'middle', 'font-size': 11, fill: policy === 'block' && rejected > 0 ? 'var(--warn)' : 'var(--muted)' }, policy === 'block' && rejected > 0 ? 'THROTTLED to ' + Math.round(lastEff) + '/s' : 'sending ' + Math.round(lastEff) + '/s'));
        g.push(s('line', { x1: 142, x2: 200, y1: 54, y2: 54, stroke: 'var(--accent)', 'stroke-width': 3 }));
        // queue pipe
        const qx = 200, qw = 400, fr = Math.min(1, depth / bound), full = fr > 0.9;
        g.push(s('rect', { x: qx, y: 24, width: qw, height: 60, rx: 10, fill: 'var(--surface-2)', stroke: full ? 'var(--bad)' : 'var(--border)', 'stroke-width': full ? 2.5 : 1.5 }));
        g.push(s('rect', { x: qx + 3, y: 27, width: Math.max(0, (qw - 6) * fr), height: 54, rx: 8, fill: fr > 0.7 ? 'var(--bad)' : fr > 0.3 ? 'var(--warn)' : 'var(--good)', opacity: 0.6 }));
        g.push(s('text', { x: qx + qw / 2, y: 52, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Queue: ' + Math.round(depth) + ' / ' + bound + (policy === 'none' ? ' (broker limit)' : '')));
        g.push(s('text', { x: qx + qw / 2, y: 70, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--text)' }, crashed ? 'BROKER FULL - refusing messages' : 'new message waits ~' + (lat < 100 ? lat.toFixed(1) : Math.round(lat)) + ' s'));
        g.push(s('line', { x1: 600, x2: 650, y1: 54, y2: 54, stroke: 'var(--accent)', 'stroke-width': 3 }));
        // consumers
        g.push(s('text', { x: 650, y: 18, 'font-size': 11, fill: 'var(--muted)', 'font-weight': 700 }, 'CONSUMERS (' + Math.min(nCons, parts) + ' effective of ' + nCons + '; ' + parts + ' partitions)'));
        for (let i = 0; i < nCons; i++) {
          const idle = i >= parts, blk = !idle && i >= Math.min(nCons, parts) - blocked, x = 650 + (i % 6) * 48, y = 24 + Math.floor(i / 6) * 40;
          g.push(s('rect', { x, y, width: 42, height: 32, rx: 6, fill: 'var(--node-fill)', stroke: blk ? 'var(--bad)' : idle ? 'var(--warn)' : 'var(--good)', 'stroke-width': 2, 'stroke-dasharray': idle ? '4 3' : null }));
          g.push(s('text', { x: x + 21, y: y + 20, 'text-anchor': 'middle', 'font-size': 10, fill: blk ? 'var(--bad)' : idle ? 'var(--warn)' : 'var(--text)', 'font-weight': 700 }, blk ? 'STUCK' : idle ? 'idle' : per + '/s'));
        }
        g.push(s('rect', { x: 650, y: 106, width: 100, height: 26, rx: 6, fill: 'none', stroke: dlq ? 'var(--warn)' : 'var(--border)', 'stroke-dasharray': '4 3' }));
        g.push(s('text', { x: 700, y: 123, 'text-anchor': 'middle', 'font-size': 11, fill: dlq ? 'var(--warn)' : 'var(--muted)' }, 'DLQ: ' + dlq));
        g.push(s('text', { x: 770, y: 123, 'font-size': 11, fill: 'var(--muted)' }, 'poison pending: ' + pendPoison));
        // charts
        const mxD = Math.max(100, bound * 1.05, ...hist.map(q => q.d));
        chart(g, 40, 170, 900, 110, 'LAG: messages waiting in the queue (' + (policy === 'none' ? 'broker limit ' + LIMIT : 'capacity ' + cap) + ' dashed)', [['d', 'var(--warn)', true]], mxD, (Y, x, w) => { g.push(s('line', { x1: x, x2: x + w, y1: Y(bound), y2: Y(bound), stroke: 'var(--bad)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' })); });
        const mxR = Math.max(50, prod * 3 * 1.05, per * 12 * 1.05);
        chart(g, 40, 330, 900, 100, 'RATES per second: blue = accepted from producers, green = consumer capacity, red = dropped', [['acc', 'var(--accent)'], ['cap', 'var(--good)'], ['lost', 'var(--bad)']], mxR);
        g.push(s('text', { x: 40, y: 450, 'font-size': 10, fill: 'var(--muted)' }, 'time ->  (last ' + HN + ' s)'));
        view.replaceChildren(...g);
        stats[0].set(Math.round(depth)); stats[1].set(depth <= 0 ? '0 s' : lat < 100 ? lat.toFixed(1) + ' s' : Math.round(lat / 60) + ' min'); stats[2].set(Math.round(hist.length ? hist[hist.length - 1].proc : 0) + '/s');
        stats[3].set(Math.round(dropped) + (policy === 'block' ? ' / throttled ' + Math.round(rejected) + '/s' : '')); stats[4].set(dlq); stats[5].set(eff + ' of ' + nCons);
        note.textContent = say;
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc >= 500) { acc -= 500; tick(); } });
      reset(); if (playing) lp.start();
      if (rm) say = 'Reduced motion: use Step (1 s) to advance time. ' + say;
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] consumer-lag-backpressure.js:', e); } })();

/* viz/deployment-strategies-viz.js */
;(function(){ try {
/* Deployment strategies: recreate, rolling, blue-green, canary, shadow. */
SDH.registerViz('deployment-strategies-viz', {
  title: 'Deployment strategies and blast radius',
  description: 'A fleet of 10 instances serving 100 requests per tick. Deploy v2 with a chosen strategy, optionally a bad build, and compare downtime, user-visible errors, rollback speed and cost.',
  learn: [
    'Recreate is simplest but takes the whole service down while old instances stop and new ones start. Rolling replaces a few instances at a time, keeping capacity, but a bad build is exposed to a growing share of traffic and rollback is another rolling pass.',
    'Blue-green runs a full second fleet and flips the router: zero downtime and instant rollback (flip back) at the price of double capacity while both exist.',
    'Canary sends a small traffic percentage to v2 first. With error-rate based auto-rollback a bad build is caught after only a few percent of users saw it: the blast radius is the canary share, not the whole fleet. Without auto-rollback it gets promoted anyway.',
    'Shadow traffic mirrors real requests to v2 and throws the responses away: users see nothing, so a bad build costs zero user errors, but it only tests read-like behavior and needs extra capacity (and care with side effects).',
    'Compare the stats row after each run: user errors (blast radius), downtime ticks, time to rollback and peak instances (cost).'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, stat, loop } = kit;
      if (!document.getElementById('ds-css')) {
        const st = document.createElement('style'); st.id = 'ds-css';
        st.textContent = `.ds-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.ds-svg text{font-family:var(--font)}.ds-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.ds-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px;min-height:3em}`;
        document.head.appendChild(st);
      }
      const STRATS = [['recreate', 'Recreate'], ['rolling', 'Rolling update (2 at a time)'], ['bluegreen', 'Blue-green'], ['canary', 'Canary'], ['shadow', 'Shadow traffic']];
      let strat = 'rolling', bad = true, badRate = 70, canP = 10, autoRB = true, seed = 1;
      let F, phase, tickN, hist, st, say, router, stage, bake, errStreak, keep, wantV2, batch, share, deployed, rbTick, shadowErr, shadowN;
      const rm = kit.prefersReducedMotion();
      let playing = false, acc = 0;
      const REQ = 100;

      function fresh() {
        F = []; for (let i = 0; i < 20; i++) F.push({ v: i < 10 ? 1 : 0, st: i < 10 ? 'up' : 'off', t: 0, role: i < 10 ? 'live' : 'idle', flag: 0, load: 0, err: 0 });
        phase = 'idle'; tickN = 0; hist = []; router = 'blue'; stage = 0; bake = 0; errStreak = 0; keep = 0; wantV2 = 0; batch = 2; share = 0; deployed = false; rbTick = null; shadowErr = 0; shadowN = 0;
        st = { err: 0, total: 0, down: 0, peak: 10, doneAt: null, rbAt: null, caught: null };
        say = 'Fleet of 10 instances running v1. Choose a strategy and press Deploy v2.';
      }
      const main = () => F.slice(0, 10);
      function reconcile() {
        const m = main(); let infl = m.filter(x => x.flag).length;
        const c2 = m.filter(x => x.v === 2 || x.flag === 2).length;
        if (c2 < wantV2) { m.filter(x => x.v === 1 && x.st === 'up' && !x.flag).slice(0, Math.max(0, batch - infl)).forEach(x => { x.st = 'draining'; x.t = 1; x.flag = 2; }); }
        else if (c2 > wantV2) { m.filter(x => x.v === 2 && x.st === 'up' && !x.flag).slice(0, Math.max(0, batch - infl)).forEach(x => { x.st = 'draining'; x.t = 1; x.flag = 1; }); }
      }
      function timers() {
        F.forEach((x, i) => {
          if (x.st === 'draining') { if (--x.t <= 0) { if (x.flag) { x.v = x.flag; x.st = 'starting'; x.t = 2; } else { x.st = 'off'; x.v = 0; } } }
          else if (x.st === 'starting') { if (--x.t <= 0) { x.st = 'up'; x.flag = 0; } }
        });
      }
      const all2up = () => main().every(x => x.v === 2 && x.st === 'up');
      const all1up = () => main().every(x => x.v === 1 && x.st === 'up' && !x.flag);
      function routeLoads() {
        F.forEach(x => { x.load = 0; });
        const live = router === 'blue' ? F.slice(0, 10) : F.slice(10, 20);
        const up = live.filter(x => x.st === 'up' && x.v && (x.role === 'live' || router === 'green'));
        if (strat === 'canary' && (phase === 'rollback' || phase === 'rolledback')) { const u1 = up.filter(x => x.v === 1); if (u1.length) { u1.forEach(x => { x.load = REQ / u1.length; }); return true; } }
        if (!up.length) return false;
        if (strat === 'canary' && phase !== 'idle' && share > 0) {
          const u2 = up.filter(x => x.v === 2), u1 = up.filter(x => x.v === 1);
          if (u2.length && u1.length) { u2.forEach(x => { x.load = REQ * share / 100 / u2.length; }); u1.forEach(x => { x.load = REQ * (100 - share) / 100 / u1.length; }); return true; }
        }
        up.forEach(x => { x.load = REQ / up.length; });
        return true;
      }
      function tick() {
        tickN++;
        timers();
        // strategy controller
        if (phase === 'deploying' || phase === 'rollback') {
          if (strat === 'recreate' || strat === 'rolling') {
            reconcile();
            if (phase === 'deploying' && all2up()) { phase = 'done'; st.doneAt = tickN; say = 'Rollout complete: all 10 instances run v2.' + (bad ? ' It is a BAD build, so every user now sees errors until you roll back.' : ''); }
            if (phase === 'rollback' && all1up()) { phase = 'rolledback'; st.rbAt = tickN - rbTick; say = 'Rollback finished in ' + st.rbAt + ' ticks: all instances back on v1.'; }
          } else if (strat === 'canary') {
            reconcile();
            const m = main(), c = m.filter(x => x.v === 2 && x.st === 'up');
            if (phase === 'deploying') {
              if (c.length >= wantV2 && wantV2 > 0) {
                bake++;
                const e = badLoad(); if (autoRB && e.req > 0 && e.err / e.req > 0.05) errStreak++; else errStreak = 0;
                if (autoRB && errStreak >= 2) { phase = 'rollback'; rbTick = tickN; share = 0; wantV2 = 0; batch = 10; st.caught = tickN - st.startTick; say = 'AUTO-ROLLBACK: canary error rate ' + Math.round(e.err / e.req * 100) + '% exceeded the 5% threshold. Traffic returned to v1 immediately; only ' + st.err.toFixed(0) + ' requests failed in total.'; }
                else if (bake >= 4) { stage++; bake = 0; errStreak = 0; if (stage === 1) { wantV2 = 5; share = 50; batch = 5; say = 'Canary healthy so far: widen to 50% of traffic.'; } else if (stage === 2) { wantV2 = 10; share = 100; batch = 3; say = 'Promote to 100%: roll the remaining instances.'; } }
              }
              if (all2up()) { phase = 'done'; st.doneAt = tickN; say = 'Canary promoted to 100%.' + (bad ? ' The bad build went all the way because auto-rollback was off.' : ''); }
            } else if (all1up()) { phase = 'rolledback'; st.rbAt = tickN - rbTick; say = 'Canary instances replaced back by v1. Rollback took effect on traffic in 0 ticks (weights), fleet restored in ' + st.rbAt + '.'; }
          } else if (strat === 'bluegreen') {
            const gr = F.slice(10, 20);
            if (phase === 'deploying') {
              if (router === 'blue' && gr.every(x => x.st === 'up')) { router = 'green'; keep = 0; say = 'Green fleet healthy: router flips 100% of traffic to green in one step. Blue stays on standby for instant rollback.'; if (!st.doneAt) st.doneAt = tickN; }
              else if (router === 'green') { keep++; if (keep >= 6) { F.slice(0, 10).forEach(x => { x.st = 'off'; x.v = 0; x.role = 'idle'; }); phase = 'done'; say = 'Blue fleet decommissioned. Cost back to 10 instances, but instant rollback is no longer possible.' + (bad ? ' (The bad build is live.)' : ''); } }
            } else if (phase === 'rollback') {
              if (router === 'green') { router = 'blue'; st.rbAt = 0; F.slice(10, 20).forEach(x => { x.st = 'off'; x.v = 0; }); phase = 'rolledback'; say = 'Router flipped back to blue: rollback took 0 ticks (instant).'; }
            }
          } else if (strat === 'shadow') {
            const sh = F.slice(10, 13);
            if (phase === 'deploying' && sh.every(x => x.st === 'up')) {
              bake++; shadowN += REQ; shadowErr += REQ * (bad ? badRate / 100 : 0);
              if (bake >= 6) { phase = 'done'; sh.forEach(x => { x.st = 'off'; x.v = 0; }); st.doneAt = tickN; const rate = shadowErr / shadowN; say = rate > 0.05 ? 'Shadow test caught the problem: v2 failed ' + Math.round(rate * 100) + '% of mirrored requests while users saw ZERO errors. Do not promote.' : 'Shadow v2 matched v1 on mirrored traffic: safe to promote with a rolling or canary rollout.'; }
            }
          }
        }
        // traffic
        const ok = routeLoads(); let err = 0, down = false;
        if (!ok) { err = REQ; down = true; st.down++; }
        else F.forEach(x => { if (x.load && x.v === 2) err += x.load * (bad ? badRate / 100 : 0); });
        st.err += err; st.total += REQ; hist.push({ e: err, d: down }); if (hist.length > 70) hist.shift();
        const run = F.filter(x => x.st !== 'off').length; st.peak = Math.max(st.peak, run);
        if (!ok && phase !== 'idle' && !say.startsWith('DOWNTIME')) { /* keep message */ }
        render();
      }
      function badLoad() { let req = 0, err = 0; F.forEach(x => { if (x.v === 2 && x.load && F.indexOf(x) < 10) { req += x.load; err += x.load * (bad ? badRate / 100 : 0); } }); return { req, err }; }
      function deploy() {
        if (phase !== 'idle') { say = 'Press Reset first to start a fresh run.'; render(); return; }
        st.startTick = tickN; phase = 'deploying'; stage = 0; bake = 0;
        if (strat === 'recreate') { wantV2 = 10; batch = 10; say = 'Recreate: stop ALL v1 instances, then start v2. The service is down in between.'; }
        else if (strat === 'rolling') { wantV2 = 10; batch = 2; say = 'Rolling: replace 2 instances at a time; capacity stays at 80%+.'; }
        else if (strat === 'canary') { wantV2 = Math.max(1, Math.round(canP / 10)); batch = wantV2; share = canP; say = 'Canary: ' + wantV2 + ' instance(s) get v2 and ' + canP + '% of traffic.'; }
        else if (strat === 'bluegreen') { F.slice(10, 20).forEach(x => { x.v = 2; x.st = 'starting'; x.t = 3; x.role = 'live'; }); say = 'Blue-green: start a full green fleet with v2 next to blue (double capacity) while blue keeps serving.'; }
        else { F.slice(10, 13).forEach(x => { x.v = 2; x.st = 'starting'; x.t = 2; x.role = 'shadow'; }); say = 'Shadow: v2 gets a mirrored copy of live traffic; its responses are discarded.'; }
        render();
      }
      function rollback() {
        if (phase !== 'deploying' && phase !== 'done') { say = 'Nothing to roll back right now.'; render(); return; }
        phase = 'rollback'; rbTick = tickN;
        if (strat === 'recreate') { wantV2 = 0; batch = 10; say = 'Rollback of Recreate: stop everything and start v1 again, causing a second outage.'; }
        else if (strat === 'rolling') { wantV2 = 0; batch = 2; say = 'Rollback of Rolling: another rolling pass back to v1, 2 at a time. Meanwhile bad instances keep serving.'; }
        else if (strat === 'canary') { share = 0; wantV2 = 0; batch = 10; say = 'Rollback of Canary: route 100% to v1 right away and replace the canary instances.'; }
        else if (strat === 'bluegreen') {
          if (router === 'blue' && F.slice(0, 10).every(x => x.st === 'off')) { /* blue gone */ }
          if (F.slice(0, 10).every(x => x.st === 'off')) { F.slice(0, 10).forEach(x => { x.v = 1; x.st = 'starting'; x.t = 3; x.role = 'live'; }); router = 'blue'; phase = 'rolledback'; st.rbAt = 3; say = 'Blue fleet was already decommissioned: rollback means rebuilding v1 (3 ticks of outage).'; }
          else say = 'Blue is still on standby: flipping the router back.';
        } else { F.slice(10, 13).forEach(x => { x.st = 'off'; x.v = 0; }); phase = 'rolledback'; say = 'Shadow torn down. Users were never affected.'; }
        render();
      }

      const hint = h('p', { class: 'ds-hint' }, 'Pick a strategy, decide whether v2 is a bad build, press Deploy v2 and watch the fleet. Try Rollback mid-way, then Reset and compare strategies.');
      const selS = select('Strategy', STRATS, v => { strat = v; fresh(); render(); }, strat);
      const tB = toggle('v2 is a bad build', v => { bad = v; render(); }, true);
      const sBr = slider('Bad build error rate', { min: 10, max: 100, step: 10, value: badRate, fmt: v => v + '%', onInput: v => { badRate = v; } });
      const sCan = slider('Canary traffic', { min: 10, max: 50, step: 10, value: canP, fmt: v => v + '%', onInput: v => { canP = v; } });
      const tA = toggle('Auto-rollback on error rate > 5%', v => { autoRB = v; }, true);
      const bDep = button('Deploy v2', deploy, { kind: 'primary' });
      const bRb = button('Rollback', rollback, { kind: 'danger' });
      const bPlay = button('Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; acc = 0; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step', tick);
      const bReset = button('Reset', () => { fresh(); playing = false; bPlay.textContent = 'Play'; lp.stop(); render(); });
      const bRand = button('Randomize error rate', () => { badRate = 20 + 10 * Math.floor(Math.random() * 8); sBr.set(badRate); });
      const view = svg(960, 420, { class: 'ds-svg', 'aria-label': 'Fleet of instances, router and error history' });
      const stats = [stat('User errors'), stat('Requests failed'), stat('Downtime ticks'), stat('Rollback time'), stat('Peak instances'), stat('Tick')];
      const note = h('div', { class: 'ds-note', 'aria-live': 'polite' });
      el.append(hint, h('div', { class: 'sdh-controls' }, selS, tB, sBr), h('div', { class: 'sdh-controls' }, sCan, tA), h('div', { class: 'sdh-controls' }, bDep, bRb, bPlay, bStep, bReset, bRand), view, h('div', { class: 'ds-stats' }, stats), note);
      const SCOL = { up: 'var(--good)', starting: 'var(--warn)', draining: 'var(--muted)', off: 'var(--border)' };
      function tile(g, x, i, y, label) {
        const f = F[i], w = 84, hh = 74, on = f.st !== 'off';
        g.push(s('rect', { x, y, width: w, height: hh, rx: 8, fill: 'var(--node-fill)', stroke: SCOL[f.st], 'stroke-width': f.st === 'up' ? 2 : 1.5, 'stroke-dasharray': on ? null : '4 3', opacity: on ? 1 : 0.5 }));
        if (!on) { g.push(s('text', { x: x + w / 2, y: y + 42, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'off')); return; }
        const isBad = f.v === 2 && bad, col = f.v === 2 ? (isBad ? 'var(--bad)' : 'var(--accent-2)') : 'var(--accent)';
        g.push(s('rect', { x: x + 8, y: y + 8, width: 34, height: 22, rx: 5, fill: col }));
        g.push(s('text', { x: x + 25, y: y + 24, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--bg)' }, 'v' + f.v));
        g.push(s('text', { x: x + 48, y: y + 24, 'font-size': 10, fill: SCOL[f.st] }, f.st === 'draining' ? 'stopping' : f.st));
        g.push(s('rect', { x: x + 8, y: y + 40, width: w - 16, height: 6, rx: 3, fill: 'var(--surface-2)' }));
        if (f.load) g.push(s('rect', { x: x + 8, y: y + 40, width: Math.min(1, f.load / 25) * (w - 16), height: 6, rx: 3, fill: isBad ? 'var(--bad)' : 'var(--good)' }));
        g.push(s('text', { x: x + 8, y: y + 62, 'font-size': 10, fill: 'var(--muted)' }, f.role === 'shadow' ? 'mirror ' + Math.round(REQ / 3) : f.load ? Math.round(f.load) + ' req' : 'no traffic'));
      }
      function render() {
        const g = [];
        g.push(s('rect', { x: 330, y: 8, width: 300, height: 50, rx: 10, fill: 'var(--node-fill)', stroke: 'var(--accent-2)', 'stroke-width': 2 }));
        g.push(s('text', { x: 480, y: 28, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, 'Load balancer / router: ' + REQ + ' req/tick'));
        const routing = strat === 'canary' && phase !== 'idle' && share ? share + '% to v2, ' + (100 - share) + '% to v1' : strat === 'bluegreen' ? 'active: ' + router.toUpperCase() : strat === 'shadow' && phase === 'deploying' ? '100% live + mirrored copy to v2' : phase === 'idle' ? 'all traffic to v1' : 'even split across healthy instances';
        g.push(s('text', { x: 480, y: 46, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, routing));
        g.push(s('text', { x: 12, y: 84, 'font-size': 11, fill: 'var(--muted)', 'font-weight': 700 }, strat === 'bluegreen' ? 'BLUE FLEET (current)' : 'FLEET'));
        for (let i = 0; i < 10; i++) tile(g, 12 + i * 94, i, 92);
        const usesExtra = strat === 'bluegreen' || strat === 'shadow';
        if (usesExtra) {
          g.push(s('text', { x: 12, y: 186, 'font-size': 11, fill: 'var(--muted)', 'font-weight': 700 }, strat === 'bluegreen' ? 'GREEN FLEET (v2)' : 'SHADOW POOL (receives mirrored traffic, responses dropped)'));
          for (let i = 0; i < (strat === 'bluegreen' ? 10 : 3); i++) tile(g, 12 + i * 94, 10 + i, 194);
        }
        // chart
        const cy = 290, ch = 90, cw = 936;
        g.push(s('text', { x: 12, y: cy - 6, 'font-size': 11, fill: 'var(--muted)', 'font-weight': 700 }, 'USER-VISIBLE FAILURES PER TICK (orange = errors from the bad build, red = total outage)'));
        g.push(s('rect', { x: 12, y: cy, width: cw, height: ch, rx: 4, fill: 'var(--surface-2)' }));
        hist.forEach((q, i) => { const hgt = Math.min(1, q.e / REQ) * (ch - 4); g.push(s('rect', { x: 14 + i * 13.2, y: cy + ch - 2 - hgt, width: 11, height: Math.max(q.e > 0 ? 2 : 0, hgt), fill: q.d ? 'var(--bad)' : 'var(--warn)' })); });
        g.push(s('text', { x: 14, y: cy + ch + 14, 'font-size': 10, fill: 'var(--muted)' }, '0%'));
        g.push(s('text', { x: 14, y: cy + 11, 'font-size': 10, fill: 'var(--muted)' }, '100% of requests'));
        g.push(s('text', { x: 480, y: 412, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'phase: ' + phase));
        view.replaceChildren(...g);
        stats[0].set(Math.round(st.err)); stats[1].set(st.total ? (st.err / st.total * 100).toFixed(1) + '%' : '0%'); stats[2].set(st.down); stats[3].set(st.rbAt == null ? '-' : st.rbAt === 0 ? 'instant' : st.rbAt + ' ticks'); stats[4].set(st.peak); stats[5].set(tickN);
        note.textContent = say + (phase === 'idle' ? '' : ''); bRb.disabled = !(phase === 'deploying' || phase === 'done');
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc >= 800) { acc -= 800; tick(); } });
      fresh(); render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] deployment-strategies-viz.js:', e); } })();

/* viz/dns-resolution.js */
;(function(){ try {
/* DNS resolution: caches, TTL, referrals, CNAME chain, propagation, load balancing. */
SDH.registerViz('dns-resolution', {
  title: 'DNS resolution, caching and TTL',
  description: 'Resolve a hostname step by step through browser, OS and recursive resolver caches and the root, TLD and authoritative servers. Advance the clock to expire TTLs and change the record to see why propagation is slow.',
  learn: [
    'A cold lookup walks the hierarchy: the resolver asks a root server (which refers to the TLD servers), then the TLD server (which refers to the domain\'s authoritative servers), then the authoritative server gives the answer.',
    'Caches short-circuit this: browser, OS and resolver each keep answers until the TTL runs out. A second lookup is near-instant, and delegations (NS records for .com) are cached for days so the root is rarely asked.',
    '"DNS propagation" is just caches expiring. After you change a record, every cache keeps serving the old value until its remaining TTL hits zero, so lowering the TTL BEFORE a migration is the standard trick.',
    'A CNAME adds another lookup chain (often into a different TLD), and the answer is only as fresh as the shortest TTL in the chain. CDNs use short TTLs for this reason.',
    'DNS can steer traffic: the authoritative server may rotate several A records (round robin) or answer differently by the resolver\'s location (geo DNS), but clients and resolvers cache the choice for the TTL.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, select, toggle, button, stat } = kit;
      if (!document.getElementById('dn-css')) {
        const st = document.createElement('style'); st.id = 'dn-css';
        st.textContent = `.dn-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.dn-svg text{font-family:var(--font)}.dn-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.dn-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px;min-height:3em}.dn-note b{color:var(--accent)}.dn-tbl{display:block;overflow-x:auto;max-width:100%;border-collapse:collapse;font-size:12px;margin:8px 0}.dn-tbl td,.dn-tbl th{padding:3px 8px;border-bottom:1px solid var(--border);text-align:left}.dn-tbl th{color:var(--muted);font-weight:500;font-size:11px;text-transform:uppercase}.dn-tbl code{font:11px var(--mono)}.dn-warn{color:var(--warn)}`;
        document.head.appendChild(st);
      }
      let ttl = 300, cnameOn = false, rtype = 'A', lb = 'single', region = 'us', clock = 0, ipVer = 1, rr = 0;
      let C, plan = null, idx = -1, lastAns = null, lastLat = 0, staleInfo = '';
      const IP = { v1: { us: '203.0.113.10', eu: '198.51.100.20', as: '192.0.2.30' }, v2: { us: '203.0.113.99', eu: '198.51.100.99', as: '192.0.2.99' } };
      const rrIps = ['203.0.113.10', '203.0.113.11', '203.0.113.12'];
      const fmt = t => t < 120 ? Math.round(t) + 's' : t < 7200 ? Math.round(t / 60) + 'min' : t < 86400 ? (t / 3600).toFixed(1).replace('.0', '') + 'h' : (t / 86400).toFixed(1).replace('.0', '') + 'd';
      const freshC = () => ({ b: {}, o: {}, r: {} });
      C = freshC();

      function qname() { return (rtype === 'A' || rtype === 'AAAA') ? 'www.example.com' : 'example.com'; }
      function ipFor(name) {
        const v = ipVer === 1 ? IP.v1 : IP.v2;
        if (lb === 'rr') { const a = rrIps[rr % 3]; return a; }
        if (lb === 'geo') return v[region];
        return v.us;
      }
      function auth(name, type) {
        if (name === 'www.example.com') {
          if (cnameOn && (type === 'A' || type === 'AAAA')) return { cname: 'edge.cdn-example.net', ttl, text: 'CNAME edge.cdn-example.net' };
          return { ttl, text: type === 'AAAA' ? '2001:db8::' + (ipVer === 1 ? '10' : '99') : ipFor(name) };
        }
        if (name === 'edge.cdn-example.net') return { ttl: 60, text: type === 'AAAA' ? '2001:db8:cd::' + (ipVer === 1 ? '10' : '99') : ipFor(name) };
        if (type === 'MX') return { ttl, text: '10 mail.example.com' };
        if (type === 'TXT') return { ttl, text: '"v=spf1 include:_spf.example.com ~all"' };
        return { ttl, text: 'ns1.dnsprovider.com' };
      }
      const zoneOf = name => name.endsWith('cdn-example.net') ? { zone: 'cdn-example.net', tld: 'net', ns: 'ns1.cdn-example.net', tldNs: 'a.gtld-servers.net (.net)' } : { zone: 'example.com', tld: 'com', ns: 'ns1.dnsprovider.com', tldNs: 'a.gtld-servers.net (.com)' };
      const valid = e => e && e.exp > clock;

      function makePlan() {
        const tmp = { b: Object.assign({}, C.b), o: Object.assign({}, C.o), r: Object.assign({}, C.r) };
        const name = qname(), type = rtype, key = name + '|' + type, steps = [], chain = []; let lat = 0;
        const W = (st, cache, k, entry) => { st.writes = st.writes || []; st.writes.push([cache, k, entry]); };
        const push = st => { steps.push(st); lat += st.lat || 0; return st; };
        const finish = (ans, from) => { // return path
          const minTtl = Math.min(...ans.chain.map(c => c.ttl));
          if (from === 'resolver') {
            const st = push({ from: 'resolver', to: 'os', lat: 6, label: 'answer', msg: 'Resolver returns the answer to the OS stub resolver (' + ans.text + '), which caches it for ' + fmt(minTtl) + '.' });
            W(st, 'o', key, { val: ans.text, exp: clock + minTtl, ttl: minTtl });
            const st2 = push({ from: 'os', to: 'browser', lat: 1, label: 'answer', msg: 'The OS hands it to the browser, which caches it for min(TTL, ~60 s) = ' + fmt(Math.min(minTtl, 60)) + ' (Chrome caps its own DNS cache).' });
            W(st2, 'b', key, { val: ans.text, exp: clock + Math.min(minTtl, 60), ttl: Math.min(minTtl, 60) });
          } else if (from === 'os') {
            const st2 = push({ from: 'os', to: 'browser', lat: 1, label: 'answer', msg: 'OS cache hit. The browser also caches it for min(TTL, ~60 s).' });
            W(st2, 'b', key, { val: ans.text, exp: clock + Math.min(ans.ttl, 60), ttl: Math.min(ans.ttl, 60) });
          }
        };
        const bh = valid(C.b[key]);
        push({ from: 'browser', to: 'browser', lat: 0, label: 'cache?', msg: bh ? 'Browser cache HIT (' + C.b[key].val + ', ' + fmt(C.b[key].exp - clock) + ' left). No network, no OS, no resolver involved.' : 'Browser DNS cache miss (nothing cached or TTL expired).', hit: bh });
        if (bh) return { steps, ans: { text: C.b[key].val }, lat, from: 'browser cache' };
        const oh = valid(C.o[key]);
        push({ from: 'browser', to: 'os', lat: 1, label: key.replace('|', ' ') + '?', msg: oh ? 'OS stub resolver (hosts file, then OS cache) HIT: ' + C.o[key].val + ', ' + fmt(C.o[key].exp - clock) + ' left.' : 'OS stub resolver: not in hosts file or OS cache.', hit: oh });
        if (oh) { finish({ text: C.o[key].val, chain: [{ ttl: C.o[key].ttl }], ttl: C.o[key].ttl }, 'os'); return { steps, ans: { text: C.o[key].val }, lat, from: 'OS cache' }; }
        push({ from: 'os', to: 'resolver', lat: 12, label: 'recursive query', msg: 'OS asks the configured recursive resolver (ISP or 8.8.8.8) with the "recursion desired" flag: please do all the work and give me the final answer.' });
        let from = 'resolver cache', coldWalks = 0;
        const resolveR = (n, t, depth) => {
          const k = n + '|' + t;
          if (valid(tmp.r[k])) { push({ from: 'resolver', to: 'resolver', lat: 0, label: 'cache hit', hit: true, msg: 'Resolver cache HIT for ' + n + ' ' + t + ' (' + tmp.r[k].val + ', ' + fmt(tmp.r[k].exp - clock) + ' left).' }); chain.push({ ttl: tmp.r[k].ttl }); return tmp.r[k].val; }
          const cn = tmp.r[n + '|CNAME'];
          if (valid(cn) && t !== 'CNAME') { push({ from: 'resolver', to: 'resolver', lat: 0, label: 'cached CNAME', hit: true, msg: 'Resolver has ' + n + ' CNAME ' + cn.val + ' cached (' + fmt(cn.exp - clock) + ' left); only the target must be resolved.' }); chain.push({ ttl: cn.ttl }); return resolveR(cn.val, t, depth + 1) + ''; }
          coldWalks++; from = 'authoritative server';
          const z = zoneOf(n);
          const nsZ = tmp.r['NS:' + z.zone], nsT = tmp.r['NS:' + z.tld];
          if (valid(nsZ)) push({ from: 'resolver', to: 'resolver', lat: 0, label: 'NS cached', hit: true, msg: 'Resolver already has the NS records for ' + z.zone + ' cached (' + fmt(nsZ.exp - clock) + ' left): skips the root AND the TLD server.' });
          else {
            if (valid(nsT)) push({ from: 'resolver', to: 'resolver', lat: 0, label: 'TLD NS cached', hit: true, msg: 'Resolver has the .' + z.tld + ' TLD servers cached (' + fmt(nsT.exp - clock) + ' left): skips the root server.' });
            else {
              const st = push({ from: 'resolver', to: 'root', lat: 25, label: n + ' ' + t + '?', msg: 'Resolver asks a ROOT server: "' + n + ' ' + t + '?". The root does not know the answer but knows who runs .' + z.tld + ': it replies with a REFERRAL (NS ' + z.tldNs + ' plus glue IP). TTL 2 days, so this is cached.' });
              tmp.r['NS:' + z.tld] = { val: z.tldNs, exp: clock + 172800, ttl: 172800 }; W(st, 'r', 'NS:' + z.tld, tmp.r['NS:' + z.tld]);
            }
            const st = push({ from: 'resolver', to: 'tld', lat: 30, label: n + ' ' + t + '?', msg: 'Resolver asks the .' + z.tld + ' TLD server. It does not hold the record either, but knows the domain\'s authoritative name servers: REFERRAL to NS ' + z.ns + '. TTL 1 day.' });
            tmp.r['NS:' + z.zone] = { val: z.ns, exp: clock + 86400, ttl: 86400 }; W(st, 'r', 'NS:' + z.zone, tmp.r['NS:' + z.zone]);
          }
          const a = auth(n, t);
          if (lb === 'rr' && !a.cname && (t === 'A')) rr++;
          const st = push({ from: 'resolver', to: 'auth', lat: 40, label: n + ' ' + t + '?', msg: 'Resolver asks the AUTHORITATIVE server ' + z.ns + '. It owns the zone, so it answers with the aa flag: ' + n + ' ' + t + ' ' + a.text + ', TTL ' + fmt(a.ttl) + (lb !== 'single' && !a.cname && t === 'A' ? (lb === 'rr' ? ' (round robin: it rotates the order of 3 A records)' : ' (geo DNS: answer chosen for the resolver in ' + { us: 'North America', eu: 'Europe', as: 'Asia' }[region] + ')') : '') + '.' });
          chain.push({ ttl: a.ttl });
          if (a.cname) { tmp.r[n + '|CNAME'] = { val: a.cname, exp: clock + a.ttl, ttl: a.ttl }; W(st, 'r', n + '|CNAME', tmp.r[n + '|CNAME']); st.msg += ' It is an alias: the resolver must now resolve ' + a.cname + ' from scratch, possibly under a different TLD.'; return resolveR(a.cname, t, depth + 1); }
          tmp.r[k] = { val: a.text, exp: clock + a.ttl, ttl: a.ttl }; W(st, 'r', k, tmp.r[k]);
          return a.text;
        };
        const text = resolveR(name, type, 0);
        const ans = { text, chain, ttl: Math.min(...chain.map(c => c.ttl)) };
        if (coldWalks === 0) from = 'resolver cache';
        finish(ans, 'resolver');
        return { steps, ans, lat, from };
      }

      const hint = h('p', { class: 'dn-hint' }, 'Press Resolve to start a lookup, step through it, then resolve again, advance the clock, or change the IP at the authoritative server.');
      const selT = select('Record type', ['A', 'AAAA', 'MX', 'TXT', 'NS'].map(x => [x, x]), v => { rtype = v; plan = null; idx = -1; render(); }, rtype);
      const tC = toggle('www is a CNAME to a CDN', v => { cnameOn = v; plan = null; idx = -1; render(); }, false);
      const selTtl = select('Record TTL', [['30', '30 s'], ['300', '5 min'], ['3600', '1 hour'], ['86400', '1 day']], v => { ttl = +v; }, String(ttl));
      const selLb = select('DNS load balancing', [['single', 'Single IP'], ['rr', 'Round robin'], ['geo', 'Geo DNS']], v => { lb = v; }, lb);
      const selR = select('Resolver located in', [['us', 'North America'], ['eu', 'Europe'], ['as', 'Asia']], v => { region = v; }, region);
      const bRes = button('Resolve', () => { plan = makePlan(); idx = 0; applyWrites(0); render(); }, { kind: 'primary' });
      const bNext = button('Next step', () => { if (plan && idx < plan.steps.length - 1) { idx++; applyWrites(idx); render(); } });
      const bAll = button('Run to end', () => { if (plan) { while (idx < plan.steps.length - 1) { idx++; applyWrites(idx); } render(); } });
      const clk = [['+30 s', 30], ['+5 min', 300], ['+1 hour', 3600], ['+1 day', 86400]].map(([l, d]) => button(l, () => { clock += d; render(); }));
      const bMig = button('Change IP at authoritative', () => {
        ipVer = ipVer === 1 ? 2 : 1; const k = qname() + '|' + rtype; const parts = [];
        [['browser', C.b], ['OS', C.o], ['resolver', C.r]].forEach(([n, c]) => { if (valid(c[k]) || (cnameOn && valid(c['edge.cdn-example.net|' + rtype]))) { const e = c[k] || c['edge.cdn-example.net|' + rtype]; parts.push(n + ' ' + fmt(e.exp - clock)); } });
        staleInfo = parts.length ? 'Record changed. Caches still serving the OLD value: ' + parts.join(', ') + ' remaining. Everyone behind them keeps the old IP until then.' : 'Record changed. No cache holds the old value, so a fresh lookup sees the new IP immediately.'; render();
      });
      const bFlush = button('Flush all caches', () => { C = freshC(); staleInfo = ''; render(); });
      const bReset = button('Reset', () => { C = freshC(); clock = 0; ipVer = 1; rr = 0; plan = null; idx = -1; staleInfo = ''; lastAns = null; lastLat = 0; render(); });
      const bRand = button('Randomize region', () => { region = ['us', 'eu', 'as'][Math.floor(Math.random() * 3)]; selR.querySelector('select').value = region; });
      const view = svg(960, 270, { class: 'dn-svg', 'aria-label': 'DNS resolution path and caches' });
      const stats = [stat('Lookup time'), stat('Answered by'), stat('Clock'), stat('Answer')];
      const note = h('div', { class: 'dn-note', 'aria-live': 'polite' }), stale = h('div', { class: 'sdh-note dn-warn' });
      const tbl = h('table', { class: 'dn-tbl' }, h('thead', {}, h('tr', {}, ['Type', 'Meaning', 'Example'].map(x => h('th', {}, x)))),
        h('tbody', {}, [['A', 'name to IPv4 address', 'www 203.0.113.10'], ['AAAA', 'name to IPv6 address', 'www 2001:db8::10'], ['CNAME', 'alias to another name (never at the zone apex)', 'www -> edge.cdn-example.net'], ['NS', 'which servers are authoritative / delegation', 'example.com -> ns1.dnsprovider.com'], ['MX', 'mail servers with priority', '10 mail.example.com'], ['TXT', 'free text: SPF, domain verification', '"v=spf1 ..."']].map(r => h('tr', {}, r.map(x => h('td', {}, h('code', {}, x)))))));
      el.append(hint, h('div', { class: 'sdh-controls' }, selT, tC, selTtl), h('div', { class: 'sdh-controls' }, selLb, selR),
        h('div', { class: 'sdh-controls' }, bRes, bNext, bAll, bMig, bFlush, bReset, bRand), h('div', { class: 'sdh-controls' }, h('span', { class: 'sdh-note' }, 'Advance the clock:'), clk),
        view, h('div', { class: 'dn-stats' }, stats), note, stale, tbl);

      function applyWrites(i) { (plan.steps[i].writes || []).forEach(([c, k, e]) => { C[c][k] = e; }); }
      const NODES = { browser: [10, 40, 160, 56, 'Browser'], os: [200, 40, 160, 56, 'OS stub resolver'], resolver: [400, 40, 190, 56, 'Recursive resolver'], root: [740, 14, 210, 44, 'Root server (.)'], tld: [740, 84, 210, 44, 'TLD server (.com / .net)'], auth: [740, 154, 210, 44, 'Authoritative (example.com)'] };
      function cacheBox(g, x, y, w, title, store) {
        const ents = Object.entries(store).filter(([, e]) => e.exp > clock);
        g.push(s('rect', { x, y, width: w, height: 22 + Math.max(1, ents.length) * 16 + 6, rx: 6, fill: 'none', stroke: 'var(--border)', 'stroke-dasharray': '4 3' }));
        g.push(s('text', { x: x + 6, y: y + 14, 'font-size': 10, fill: 'var(--muted)', 'font-weight': 700 }, title));
        if (!ents.length) g.push(s('text', { x: x + 6, y: y + 32, 'font-size': 10, fill: 'var(--muted)' }, '(empty)'));
        ents.slice(0, 9).forEach(([k, e], i) => {
          const nm = k.startsWith('NS:') ? 'NS ' + k.slice(3) : k.replace('|', ' ').replace('.example.com', '').replace('edge.cdn-example.net', 'edge.cdn');
          const v = (e.val || '').toString(), shown = (k.startsWith('NS:') ? '' : ' ' + (v.length > 16 ? v.slice(0, 15) + '..' : v)), stale = ipVer === 2 && /203\.0\.113\.(10|11|12)|198\.51\.100\.20|192\.0\.2\.30/.test(v) ;
          g.push(s('text', { x: x + 6, y: y + 34 + i * 16, 'font-size': 10, 'font-family': 'var(--mono)', fill: stale ? 'var(--warn)' : 'var(--text)' }, (nm + shown + ' ' + fmt(e.exp - clock)).slice(0, Math.floor(w / 5.8))));
        });
      }
      function render() {
        const g = [s('defs', {}, s('marker', { id: 'dn-ar', markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: 'var(--accent)' })))];
        const cur = plan && idx >= 0 ? plan.steps[idx] : null;
        Object.entries(NODES).forEach(([k, [x, y, w, hh, t]]) => {
          const act = cur && (cur.from === k || cur.to === k);
          g.push(s('rect', { x, y, width: w, height: hh, rx: 8, fill: 'var(--node-fill)', stroke: act ? 'var(--accent)' : 'var(--border)', 'stroke-width': act ? 3 : 1.2 }));
          g.push(s('text', { x: x + w / 2, y: y + (hh > 50 ? 25 : 20), 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, t));
          if (k === 'root') g.push(s('text', { x: x + w / 2, y: y + 36, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'knows: who runs .com, .net'));
          if (k === 'tld') g.push(s('text', { x: x + w / 2, y: y + 36, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'knows: NS of each domain'));
          if (k === 'auth') g.push(s('text', { x: x + w / 2, y: y + 36, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, 'knows: the actual records'));
          if (k === 'browser' || k === 'os' || k === 'resolver') g.push(s('text', { x: x + w / 2, y: y + 44, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, k === 'browser' ? 'cache cap ~60 s' : k === 'os' ? 'hosts file + cache' : 'shared cache for many users'));
        });
        cacheBox(g, 10, 112, 170, 'BROWSER CACHE', C.b); cacheBox(g, 200, 112, 180, 'OS CACHE', C.o); cacheBox(g, 400, 112, 300, 'RESOLVER CACHE (answers + delegations)', C.r);
        // links
        const L = (a, b, p) => { const A = NODES[a], B = NODES[b]; g.push(s('line', { x1: A[0] + A[2] + (p ? p[0] : 0), y1: A[1] + A[3] / 2 + (p ? p[1] : 0), x2: B[0], y2: B[1] + B[3] / 2, stroke: 'var(--border)', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' })); };
        L('browser', 'os'); L('os', 'resolver'); L('resolver', 'root', [0, -8]); L('resolver', 'tld'); L('resolver', 'auth', [0, 8]);
        if (cur && cur.from !== cur.to) {
          const m = { auth: 'auth', tld: 'tld', root: 'root' }, F = NODES[cur.from === 'auth' ? 'auth' : cur.from], T = NODES[cur.to === 'auth' ? 'auth' : cur.to];
          const fwd = ['os', 'resolver'].includes(cur.from) && !['browser'].includes(cur.to) || cur.from === 'browser';
          let x1, y1, x2, y2;
          const right = F[0] < T[0];
          x1 = right ? F[0] + F[2] : F[0]; y1 = F[1] + F[3] / 2 + 6; x2 = right ? T[0] : T[0] + T[2]; y2 = T[1] + T[3] / 2 + 6;
          g.push(s('line', { x1, y1, x2, y2, stroke: 'var(--accent)', 'stroke-width': 3, 'marker-end': 'url(#dn-ar)' }));
          g.push(s('text', { x: x1 + (x2 - x1) * 0.8, y: y1 + (y2 - y1) * 0.8 - 8, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 700, fill: 'var(--accent)' }, cur.label));
        }
        view.replaceChildren(...g);
        const done = plan && idx === plan.steps.length - 1;
        if (cur) { note.textContent = ''; note.append(h('b', {}, 'Step ' + (idx + 1) + ' of ' + plan.steps.length + ': '), cur.msg); }
        else note.textContent = 'No lookup running. Press Resolve for ' + qname() + ' ' + rtype + (cnameOn && rtype === 'A' ? ' (follows a CNAME into the CDN zone).' : '.');
        if (done) { lastAns = plan.ans.text; lastLat = plan.lat; }
        let latShown = plan ? plan.steps.slice(0, idx + 1).reduce((a, b) => a + (b.lat || 0), 0) : lastLat;
        stats[0].set(plan ? latShown + ' ms' : '-'); stats[1].set(done ? plan.from : plan ? '...' : '-'); stats[2].set('t = ' + fmt(clock)); stats[3].set(done ? (plan.ans.text.length > 20 ? plan.ans.text.slice(0, 19) + '..' : plan.ans.text) : '-');
        stale.textContent = staleInfo;
        bNext.disabled = !plan || idx >= plan.steps.length - 1; bAll.disabled = bNext.disabled;
      }
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] dns-resolution.js:', e); } })();

/* viz/estimation-calculator.js */
;(function(){ try {
/* Back-of-envelope estimation calculator with visible working. */
(function () {
  const DAY = 86400, YEAR_DAYS = 365;
  const fmt = n => { if (!isFinite(n)) return '-'; const a = Math.abs(n); if (a === 0) return '0'; if (a >= 1e15) return (n / 1e15).toPrecision(3) + 'Q'; if (a >= 1e12) return (n / 1e12).toPrecision(3) + 'T'; if (a >= 1e9) return (n / 1e9).toPrecision(3) + 'B'; if (a >= 1e6) return (n / 1e6).toPrecision(3) + 'M'; if (a >= 1e3) return (n / 1e3).toPrecision(3) + 'K'; return a < 10 ? (+n.toPrecision(3)).toString() : (+n.toPrecision(4)).toString(); };
  const bytes = n => { const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB']; let i = 0, v = n; while (Math.abs(v) >= 1000 && i < u.length - 1) { v /= 1000; i++; } return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + u[i]; };
  const bits = n => { const u = ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps', 'Pbps']; let i = 0, v = n * 8; while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; } return (v >= 100 ? v.toFixed(0) : v.toFixed(1)) + ' ' + u[i]; };
  // pure computation; returns ordered steps
  function calc(i) {
    const pos = v => (isFinite(v) && v > 0 ? v : 0);
    const dau = pos(i.dauM) * 1e6, act = pos(i.actions), R = pos(i.ratio), wKB = pos(i.writeKB), rKB = pos(i.readKB), yrs = pos(i.years), rep = Math.max(1, pos(i.repl) || 1), peak = Math.max(1, pos(i.peak) || 1);
    const hit = Math.min(100, pos(i.hit)) / 100, hot = Math.min(100, pos(i.hot)) / 100, per = pos(i.qpsServer), util = Math.min(100, Math.max(1, pos(i.util) || 70)) / 100;
    const o = {}, S = [];
    const add = (key, label, formula, value, text) => { o[key] = value; S.push({ key, label, formula, value, text }); };
    add('total', 'Total actions per day', 'DAU x actions/user/day', dau * act, fmt(dau * act) + ' /day');
    add('writes', 'Writes per day', 'total / (1 + R)  where R = reads per write', o.total / (1 + R), fmt(o.total / (1 + R)) + ' /day');
    add('reads', 'Reads per day', 'total - writes', o.total - o.writes, fmt(o.total - o.writes) + ' /day');
    add('wqps', 'Write QPS (average)', 'writes per day / 86,400', o.writes / DAY, fmt(o.writes / DAY) + ' QPS');
    add('rqps', 'Read QPS (average)', 'reads per day / 86,400', o.reads / DAY, fmt(o.reads / DAY) + ' QPS');
    add('wpeak', 'Write QPS (peak)', 'avg write QPS x peak factor', o.wqps * peak, fmt(o.wqps * peak) + ' QPS');
    add('rpeak', 'Read QPS (peak)', 'avg read QPS x peak factor', o.rqps * peak, fmt(o.rqps * peak) + ' QPS');
    add('dbread', 'Read QPS reaching the DB (peak)', 'peak read QPS x (1 - cache hit ratio)', o.rpeak * (1 - hit), fmt(o.rpeak * (1 - hit)) + ' QPS');
    add('bwin', 'Bandwidth in (peak)', 'peak write QPS x write payload', o.wpeak * wKB * 1000, bits(o.wpeak * wKB * 1000) + '  (' + bytes(o.wpeak * wKB * 1000) + '/s)');
    add('bwout', 'Bandwidth out (peak)', 'peak read QPS x read payload (before CDN/cache)', o.rpeak * rKB * 1000, bits(o.rpeak * rKB * 1000) + '  (' + bytes(o.rpeak * rKB * 1000) + '/s)');
    add('sday', 'Storage per day (raw)', 'writes per day x write payload', o.writes * wKB * 1000, bytes(o.writes * wKB * 1000) + ' /day');
    add('syear', 'Storage per year (with replication)', 'raw per day x 365 x replication factor', o.sday * YEAR_DAYS * rep, bytes(o.sday * YEAR_DAYS * rep) + ' /year');
    add('stotal', 'Total storage over retention', 'per year x retention years', o.syear * yrs, bytes(o.syear * yrs));
    add('cache', 'Cache size (hot set)', 'hot fraction x reads per day x read payload (upper bound: every read counted as a distinct object)', hot * o.reads * rKB * 1000, bytes(hot * o.reads * rKB * 1000) + '  (' + Math.round(hot * 100) + '% of a day\'s read bytes)');
    add('servers', 'App servers needed', 'ceil( (peak read + peak write QPS) / (QPS per server x target utilization) )', per ? Math.ceil((o.rpeak + o.wpeak) / (per * util)) : 0, per ? fmt(Math.ceil((o.rpeak + o.wpeak) / (per * util))) + ' servers' : 'set QPS per server');
    return { out: o, steps: S };
  }
  const PRESETS = {
    url: { name: 'URL shortener', dauM: 100, actions: 2, ratio: 100, writeKB: 0.5, readKB: 0.5, years: 5, repl: 3, peak: 3, hit: 80, hot: 20, qpsServer: 1000, util: 70 },
    twitter: { name: 'Twitter / X', dauM: 200, actions: 12, ratio: 60, writeKB: 1, readKB: 30, years: 5, repl: 3, peak: 2, hit: 90, hot: 20, qpsServer: 1000, util: 70 },
    whatsapp: { name: 'WhatsApp', dauM: 1000, actions: 100, ratio: 1, writeKB: 0.1, readKB: 0.1, years: 1, repl: 3, peak: 2, hit: 50, hot: 20, qpsServer: 5000, util: 70 },
    youtube: { name: 'YouTube', dauM: 500, actions: 10, ratio: 10000, writeKB: 300000, readKB: 80000, years: 10, repl: 3, peak: 2, hit: 95, hot: 20, qpsServer: 500, util: 70 },
    uber: { name: 'Uber (location pings)', dauM: 6, actions: 5400, ratio: 0.5, writeKB: 0.1, readKB: 0.2, years: 0.5, repl: 3, peak: 3, hit: 0, hot: 20, qpsServer: 5000, util: 70 }
  };
SDH.registerViz('estimation-calculator', {
  title: 'Back-of-envelope estimation calculator',
  description: 'Enter DAU, actions, payload sizes and ratios to get QPS, bandwidth, storage, cache size and server counts, with every intermediate step shown. Load a preset system or copy the working.',
  learn: [
    'Every estimate is a short chain: users x actions -> per day -> divide by 86,400 for QPS -> multiply by payload for bandwidth and storage. The step table shows each link so you can narrate it in an interview.',
    'Peak, not average, sizes the system: change the peak factor and watch servers and bandwidth scale while storage does not. Replication and retention multiply storage, not QPS.',
    'Compare presets: URL shortener is read-heavy with tiny payloads, WhatsApp is balanced, YouTube is dominated by bandwidth and storage of huge objects, Uber is write-heavy location pings.',
    'A cache hit ratio directly cuts the QPS the database sees: 90% hit means the DB handles only 10% of reads.'
  ],
  mount(el, kit) {
    const { h } = kit;
    if (!document.getElementById('est-css')) document.head.appendChild(h('style', { id: 'est-css' }, `
.est .est-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.est .est-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px 12px;margin:8px 0}
.est .est-f{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)}
.est .est-f input{font:inherit;font-size:14px;padding:5px 8px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--text);width:100%;font-family:var(--mono)}
.est .est-f input:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.est .wrap{overflow-x:auto}
.est table{border-collapse:collapse;width:100%;font-size:12.5px;min-width:560px}
.est th,.est td{border-bottom:1px solid var(--border);padding:6px 8px;text-align:left;vertical-align:top}
.est th{color:var(--muted);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.04em}
.est td.f{color:var(--muted);font-family:var(--mono);font-size:11.5px}.est td.v{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.est tr.key td{background:var(--surface-2)}
.est .est-h{margin:14px 0 4px;font-size:14px;font-weight:700}
.est .est-box{border:1px solid var(--border);border-radius:8px;background:var(--surface-2);padding:10px;margin:6px 0;font-size:13px}
.est .est-box input,.est .est-box select{font:inherit;font-size:13px;padding:4px 6px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);width:110px;font-family:var(--mono)}
.est .est-res{font-family:var(--mono);color:var(--accent);font-weight:700}`));
    el.classList.add('est');
    const FIELDS = [['dauM', 'DAU (millions)', 1], ['actions', 'Actions per user per day', 1], ['ratio', 'Read : write ratio (reads per write)', 1], ['writeKB', 'Write payload (KB, stored)', 1], ['readKB', 'Read payload (KB, returned)', 1], ['years', 'Retention (years)', 1], ['repl', 'Replication factor', 1], ['peak', 'Peak factor (peak / avg)', 1], ['hit', 'Cache hit ratio (%)', 1], ['hot', 'Hot data fraction (80/20 rule, %)', 1], ['qpsServer', 'QPS per server', 1], ['util', 'Target server utilization (%)', 1]];
    let cur = 'url', vals = Object.assign({}, PRESETS.url); const inputs = {};
    const grid = h('div', { class: 'est-grid' });
    FIELDS.forEach(([k, label]) => { const inp = h('input', { type: 'number', min: 0, step: 'any', value: vals[k], inputmode: 'decimal', id: 'est-' + k }); inp.addEventListener('input', () => { vals[k] = parseFloat(inp.value); render(); }); inputs[k] = inp; grid.append(h('label', { class: 'est-f', for: 'est-' + k }, label, inp)); });
    const tbody = h('tbody'), copied = h('span', { class: 'sdh-note', role: 'status' });
    let lastText = '';
    function render() {
      const { steps } = calc(vals); tbody.textContent = '';
      const KEYS = new Set(['wpeak', 'rpeak', 'bwout', 'stotal', 'cache', 'servers', 'dbread']);
      steps.forEach((st, i) => tbody.append(h('tr', { class: KEYS.has(st.key) ? 'key' : '' }, h('td', {}, (i + 1) + '. ' + st.label), h('td', { class: 'f' }, st.formula), h('td', { class: 'v' }, st.text))));
      lastText = PRESETS[cur] ? 'Estimate: ' + PRESETS[cur].name + '\n' : 'Estimate\n';
      lastText += 'Inputs: ' + FIELDS.map(([k, l]) => l + ' = ' + vals[k]).join('; ') + '\n\n' + steps.map((st, i) => (i + 1) + '. ' + st.label + ' = ' + st.formula + ' => ' + st.text).join('\n') + '\n\nAssumptions: 86,400 s/day, decimal units (1 KB = 1000 B), 365 days/year.';
      copied.textContent = '';
    }
    function load(k) { cur = k; Object.entries(pbtn).forEach(([q, b]) => { b.className = 'sdh-btn sdh-btn-' + (q === k ? 'primary' : 'default'); }); vals = Object.assign({}, PRESETS[k]); FIELDS.forEach(([f]) => { inputs[f].value = vals[f]; }); render(); }
    async function copy() { try { if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(lastText); else throw 0; copied.textContent = 'Copied the working to the clipboard.'; } catch (e) { try { const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } }); ta.value = lastText; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); copied.textContent = 'Copied the working to the clipboard.'; } catch (e2) { copied.textContent = 'Copy blocked by the browser; select the table text instead.'; } } }
    // power-of-ten helper
    const pa = h('input', { type: 'number', value: 5, step: 'any' }), pu = h('select', {}, ['B', 'KB', 'MB', 'GB', 'TB'].map(u => h('option', { value: u, selected: u === 'KB' }, u))), pc = h('input', { type: 'number', value: 100, step: 'any' }), pm = h('select', {}, [['1e3', 'thousand'], ['1e6', 'million'], ['1e9', 'billion'], ['1e12', 'trillion']].map(([v, t]) => h('option', { value: v, selected: v === '1e6' }, t)));
    const pr = h('span', { class: 'est-res' }), dayIn = h('input', { type: 'number', value: 1000000, step: 'any' }), dayR = h('span', { class: 'est-res' });
    const UN = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 };
    const rec = () => { const v = (+pa.value || 0) * UN[pu.value] * (+pc.value || 0) * (+pm.value); pr.textContent = bytes(v) + '  (10^' + (v > 0 ? Math.round(Math.log10(v) * 10) / 10 : 0) + ' bytes)'; const d = +dayIn.value || 0; dayR.textContent = fmt(d / DAY) + ' per second  (' + fmt(d / DAY * 3600) + '/hour)'; };
    [pa, pu, pc, pm, dayIn].forEach(x => x.addEventListener('input', rec)); pu.addEventListener('change', rec); pm.addEventListener('change', rec);
    const pbtn = {}; Object.entries(PRESETS).forEach(([k, p]) => { pbtn[k] = kit.button(p.name, () => load(k), { kind: k === 'url' ? 'primary' : 'default' }); });
    const presetBtns = h('div', { class: 'sdh-controls' }, Object.values(pbtn), kit.button('Copy working', copy), copied);
    el.append(h('p', { class: 'est-ins' }, 'Load a preset system, then change one input (try the peak factor or cache hit ratio) and watch the downstream steps update.'),
      presetBtns, grid,
      h('div', { class: 'est-h' }, 'Working (every step)'), h('div', { class: 'wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Step'), h('th', {}, 'Formula'), h('th', {}, 'Result'))), tbody)),
      h('div', { class: 'est-h' }, 'Power-of-ten helper'),
      h('div', { class: 'est-box' }, h('div', {}, pa, ' ', pu, ' per item  x  ', pc, ' ', pm, ' items  =  ', pr), h('div', { style: { marginTop: '8px' } }, dayIn, ' events per day  =  ', dayR), h('div', { class: 'sdh-note' }, 'Anchors: 1 day = 86,400 s (about 10^5), 1 year = 31.5M s (about 3 x 10^7), 1M events/day = 12 QPS, 1 KB x 1M = 1 GB, 1 MB x 1M = 1 TB. 2^10 = 1 thousand, 2^20 = 1 million, 2^30 = 1 billion.')),
      kit.panel(kit.button('Reset to URL shortener', () => load('url'))));
    rec(); render();
  },
  calc
});
})();

} catch (e) { console.error('[bundle] estimation-calculator.js:', e); } })();

/* viz/feed-fanout.js */
;(function(){ try {
/* News feed fan-out: push vs pull vs hybrid. */
(function () {
  const WORKERS = 100000, WRITE_B = 16;   // fan-out writes per second for the cluster, bytes per feed entry
  function metrics(mode, f, T, K, notable) {
    const push = mode === 'push' || (mode === 'hybrid' && f < T);
    const writes = mode === 'pull' ? 1 : push ? f : 1;
    const celebsPulled = notable.filter(x => x >= T).length;
    const readOps = mode === 'push' ? 1 : mode === 'pull' ? K : 1 + celebsPulled;
    return { push: mode !== 'pull' && push, writes, fanoutSec: (mode === 'pull' || !push) ? 0 : f / WORKERS, readOps, readMs: 5 + (readOps > 1 ? readOps * 0.4 + 10 : 0), storage: (mode === 'pull' || !push) ? 100 : f * WRITE_B + 100 };
  }
  SDH.registerViz('feed-fanout', {
    title: 'News feed fan-out: on write, on read, or hybrid',
    description: 'Post as accounts with very different follower counts and compare fan-out-on-write, fan-out-on-read and the hybrid used for celebrities: writes performed, delivery delay, read cost and storage.',
    learn: [
      'Fan-out on write makes reads trivial (one precomputed list) but a post costs one write per follower. For a celebrity that is millions of writes per post and minutes of delivery lag.',
      'Fan-out on read makes posting cost one write but every feed load must query and merge everyone you follow, so read latency grows with the number of accounts followed.',
      'Hybrid pushes for ordinary accounts and pulls celebrities at read time. Move the threshold: below it, the celebrity switches from PUSH to PULL and the write storm disappears at the cost of a few extra reads.',
      'The right split depends on the read:write ratio and the follower distribution, which is why the follower slider and threshold are the whole interview answer.'
    ],
    calc: { metrics },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('ffo-css')) document.head.appendChild(h('style', { id: 'ffo-css' }, `
.ffo .ffo-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.ffo svg text{fill:var(--text);font-size:11px}.ffo svg text.m{fill:var(--muted)}
.ffo .wrap{overflow-x:auto}.ffo .wrap svg{min-width:600px}
.ffo .ffo-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px;margin:10px 0}
.ffo .ffo-card{border:1px solid var(--border);border-radius:10px;background:var(--surface-2);padding:10px;font-size:12.5px}
.ffo .ffo-card h4{margin:0 0 6px;font-size:14px}.ffo .ffo-card dl{margin:6px 0;display:grid;grid-template-columns:auto 1fr;gap:3px 10px}
.ffo .ffo-card dt{color:var(--muted)}.ffo .ffo-card dd{margin:0;font-weight:700;font-variant-numeric:tabular-nums;text-align:right}
.ffo .ffo-card .v{font-size:12px;padding:6px 8px;border-radius:6px;border-left:3px solid var(--good);background:var(--surface);margin-top:6px}
.ffo .ffo-card .v.bad{border-left-color:var(--bad)}.ffo .ffo-card .v.warn{border-left-color:var(--warn)}
.ffo table{border-collapse:collapse;width:100%;font-size:12px;min-width:520px}.ffo th,.ffo td{border-bottom:1px solid var(--border);padding:5px 8px;text-align:right}
.ffo th:first-child,.ffo td:first-child{text-align:left}.ffo th{color:var(--muted);font-weight:600}.ffo tr.sel td{background:var(--surface-2);font-weight:700}
.ffo .push{color:var(--accent)}.ffo .pull{color:var(--warn)}`));
      el.classList.add('ffo');
      const NAMES = ['Ana', 'Ben', 'Cleo', 'Dev', 'Celebrity'], BASE = [300, 2000, 50000, 1000000];
      let logC = 7.3, logT = 5, K = 300, who = 4, prog = 0, anim = false, posted = false, runT = 0;
      const F = () => { const arr = BASE.slice(); arr.push(Math.round(Math.pow(10, logC))); return arr; }, T = () => Math.round(Math.pow(10, logT));
      const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'K' : String(Math.round(n));
      const dur = sec => sec < 1 ? '<1 s' : sec < 120 ? sec.toFixed(0) + ' s' : sec < 7200 ? (sec / 60).toFixed(1) + ' min' : (sec / 3600).toFixed(1) + ' h';
      const MODES = [['push', 'Fan-out on write (push)'], ['pull', 'Fan-out on read (pull)'], ['hybrid', 'Hybrid']];
      const cards = h('div', { class: 'ffo-cards' }), tb = h('tbody'), svg = kit.svg(720, 120, { 'aria-label': 'Delivery progress dots for each strategy' }), dyn = s('g'); svg.append(dyn);
      function render() {
        const f = F()[who], t = T(), arr = F(), cur = { push: metrics('push', f, t, K, arr), pull: metrics('pull', f, t, K, arr), hybrid: metrics('hybrid', f, t, K, arr) };
        cards.textContent = ''; dyn.textContent = '';
        MODES.forEach(([m, label], mi) => {
          const x = cur[m], verdict = x.writes > 1e6 ? ['bad', x.writes.toLocaleString() + ' writes for ONE post; the last follower sees it after ' + dur(x.fanoutSec) + '. Celebrity problem.'] : m === 'pull' && K > 500 ? ['warn', 'Every feed load fans out to ' + K + ' queries.'] : m === 'hybrid' ? ['', x.push ? 'This author is below the threshold: pushed like everyone else.' : 'This author is above the threshold: NOT pushed, pulled at read time.'] : ['', 'Cheap for this author.'];
          cards.append(h('div', { class: 'ffo-card' }, h('h4', {}, label), h('dl', {}, h('dt', {}, 'Writes per post'), h('dd', {}, fmt(x.writes)), h('dt', {}, 'Delivery delay'), h('dd', {}, x.fanoutSec ? dur(x.fanoutSec) : 'instant'), h('dt', {}, 'Reads per feed load'), h('dd', {}, x.readOps), h('dt', {}, 'Feed read latency'), h('dd', {}, '~' + Math.round(x.readMs) + ' ms'), h('dt', {}, 'Storage per post'), h('dd', {}, x.storage >= 1e6 ? (x.storage / 1e6).toFixed(0) + ' MB' : x.storage >= 1e3 ? (x.storage / 1e3).toFixed(0) + ' KB' : x.storage + ' B')), h('div', { class: 'v ' + verdict[0] }, verdict[1])));
          const y = 8 + mi * 36, N = 110, delivered = x.push ? Math.floor(Math.min(1, prog) * N) : 0;
          dyn.append(s('text', { x: 6, y: y + 14, style: 'font-weight:700' }, m === 'hybrid' ? 'Hybrid' : m === 'push' ? 'Push' : 'Pull'), s('text', { x: 6, y: y + 27, class: 'm' }, x.push ? 'writes to ' + fmt(f) + ' feeds' : posted ? '1 write, pulled later' : ''));
          for (let i = 0; i < N; i++) dyn.append(s('circle', { cx: 120 + i * 4.5, cy: y + 14, r: 2.8, fill: i < delivered ? 'var(--good)' : 'var(--surface-2)', stroke: i < delivered ? 'none' : 'var(--border)' }));
          dyn.append(s('text', { x: 120 + N * 4.5 + 6, y: y + 18, class: 'm' }, x.push ? (prog >= 1 ? 'delivered' : Math.round(prog * 100) + '%') : posted ? 'readers pull' : ''));
        });
        tb.textContent = '';
        arr.forEach((fc, i) => tb.append(h('tr', { class: i === who ? 'sel' : '' }, h('td', {}, NAMES[i]), h('td', {}, fmt(fc)), h('td', { class: fc >= t ? 'pull' : 'push' }, fc >= t ? 'PULL at read' : 'PUSH on write'), h('td', {}, fmt(fc * 2)), h('td', {}, fmt(fc * 2 / WORKERS * 1000) + ' ms of cluster time per day'))));
      }
      function post() { prog = 0; posted = true; if (kit.prefersReducedMotion()) { prog = 1; render(); return; } anim = true; lp.start(); }
      const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } prog += dt / 1800; if (prog >= 1) { prog = 1; anim = false; lp.stop(); } render(); });
      const cS = kit.slider('Celebrity followers', { min: 3, max: 8, step: 0.1, value: logC, fmt: v => fmt(Math.pow(10, v)), onInput: v => { logC = v; render(); } }), tS = kit.slider('Hybrid threshold', { min: 3, max: 7, step: 0.1, value: logT, fmt: v => fmt(Math.pow(10, v)), onInput: v => { logT = v; render(); } }), kS = kit.slider('Accounts a reader follows', { min: 20, max: 1000, step: 10, value: K, onInput: v => { K = v; render(); } });
      const wS = kit.select('Post as', NAMES.map((n, i) => [String(i), n]), v => { who = +v; prog = 0; posted = false; render(); }, String(who));
      el.append(h('p', { class: 'ffo-ins' }, 'Press "Post" as Celebrity and watch the push row fill slowly while pull and hybrid cost one write. Then lower the threshold and raise followers.'),
        kit.panel(wS, cS, tS, kS), kit.panel(kit.button('Post', post, { kind: 'primary' }), kit.button('Reset', () => { logC = 7.3; logT = 5; K = 300; who = 4; prog = 0; posted = false; cS.set(logC); tS.set(logT); kS.set(K); wS.querySelector('select').value = '4'; render(); })),
        h('div', { class: 'wrap' }, svg), cards,
        h('div', { class: 'wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Account', 'Followers', 'Hybrid mode', 'Fan-out writes/day (2 posts)', 'Cluster time'].map(x => h('th', {}, x)))), tb)),
        h('p', { class: 'sdh-note' }, 'Model: cluster fans out ' + fmt(WORKERS) + ' feed writes/s; one feed entry = 16 B; a pull merge costs about 0.4 ms per extra source.'));
      render();
    }
  });
})();

} catch (e) { console.error('[bundle] feed-fanout.js:', e); } })();

/* viz/geohash-quadtree.js */
;(function(){ try {
/* Geohash grid vs quadtree for proximity search: cells scanned vs points checked, boundary problem. */
(function () {
  function genPoints(n, rand) {
    const pts = [], centers = [[.25, .3], [.7, .25], [.62, .72], [.18, .8]];
    for (let i = 0; i < n; i++) {
      if (rand() < .75) { const c = centers[Math.floor(rand() * centers.length)], a = rand() * 6.283, r = Math.pow(rand(), 1.3) * .14; pts.push([Math.min(.999, Math.max(.001, c[0] + Math.cos(a) * r)), Math.min(.999, Math.max(.001, c[1] + Math.sin(a) * r))]); }
      else pts.push([rand() * .998 + .001, rand() * .998 + .001]);
    }
    return pts;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function gridDims(bits) { return [Math.pow(2, Math.ceil(bits / 2)), Math.pow(2, Math.floor(bits / 2))]; }
  function geoBuild(pts, bits) { const [C, R] = gridDims(bits), map = new Map(); pts.forEach((p, i) => { const k = Math.floor(p[0] * C) + ',' + Math.floor(p[1] * R); if (!map.has(k)) map.set(k, []); map.get(k).push(i); }); return { C, R, map }; }
  // strategy: 'cell' | 'ring' (cell + 8 neighbours) | 'cover' (all cells intersecting circle's bbox)
  function geoSearch(g, pts, q, r, strategy) {
    const cx = Math.floor(q[0] * g.C), cy = Math.floor(q[1] * g.R); let x0 = cx, x1 = cx, y0 = cy, y1 = cy;
    if (strategy === 'ring') { x0--; x1++; y0--; y1++; }
    if (strategy === 'cover') { x0 = Math.floor((q[0] - r) * g.C); x1 = Math.floor((q[0] + r) * g.C); y0 = Math.floor((q[1] - r) * g.R); y1 = Math.floor((q[1] + r) * g.R); }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(g.C - 1, x1); y1 = Math.min(g.R - 1, y1);
    const cells = [], checked = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { cells.push([x, y]); const l = g.map.get(x + ',' + y); if (l) checked.push(...l); }
    const found = checked.filter(i => dist(pts[i], q) <= r);
    return { cells, checked, found };
  }
  function qtBuild(pts, cap) {
    const root = { x: 0, y: 0, w: 1, h: 1, pts: [], kids: null, d: 0 };
    const ins = (n, i) => {
      if (n.kids) return ins(n.kids[(pts[i][0] >= n.x + n.w / 2 ? 1 : 0) + (pts[i][1] >= n.y + n.h / 2 ? 2 : 0)], i);
      n.pts.push(i);
      if (n.pts.length > cap && n.d < 12) {
        const hw = n.w / 2, hh = n.h / 2;
        n.kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => ({ x: n.x + a * hw, y: n.y + b * hh, w: hw, h: hh, pts: [], kids: null, d: n.d + 1 }));
        const old = n.pts; n.pts = []; old.forEach(j => ins(n, j));
      }
    };
    pts.forEach((_, i) => ins(root, i)); return root;
  }
  const hitsCircle = (n, q, r) => { const dx = Math.max(n.x - q[0], 0, q[0] - (n.x + n.w)), dy = Math.max(n.y - q[1], 0, q[1] - (n.y + n.h)); return dx * dx + dy * dy <= r * r; };
  function qtSearch(root, pts, q, r) {
    const leaves = [], checked = []; let visited = 0;
    const go = n => { visited++; if (!hitsCircle(n, q, r)) return; if (n.kids) n.kids.forEach(go); else { leaves.push(n); checked.push(...n.pts); } };
    go(root);
    return { leaves, checked, found: checked.filter(i => dist(pts[i], q) <= r), visited };
  }
  function qtLeaves(n, out) { if (n.kids) n.kids.forEach(k => qtLeaves(k, out)); else out.push(n); return out; }

  SDH.registerViz('geohash-quadtree', {
    title: 'Geohash vs quadtree proximity search',
    description: 'Index the same points with a fixed geohash grid and an adaptive quadtree, click to search nearby, and compare cells scanned against points checked.',
    learn: [
      'Geohash cuts the plane into equal cells; a nearby search checks your cell and its neighbours, but a point just across a cell edge is in a different cell, so you must scan neighbours (the boundary problem).',
      'If the search radius is bigger than a cell, even the 8 neighbours miss results; use a coarser precision or cover every cell touching the circle.',
      'A quadtree subdivides only where points are dense, so it scans few cells in empty areas and stays exact; capacity trades tree depth against points checked per leaf.',
    ],
    _test: { genPoints, geoBuild, geoSearch, qtBuild, qtSearch, qtLeaves, gridDims },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-gq-css')) {
        document.head.appendChild(h('style', { id: 'v-gq-css' }, `
        .v-gq .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
        .v-gq .card{border:1px solid var(--border);border-radius:10px;background:var(--surface-2);padding:8px;min-width:0}
        .v-gq .card h3{margin:0 0 4px;font-size:14px}
        .v-gq svg{touch-action:manipulation;cursor:crosshair;background:var(--surface);border-radius:6px}
        .v-gq svg:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
        .v-gq .kv{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--muted);margin-top:6px} .v-gq .kv b{color:var(--text);font-variant-numeric:tabular-nums}
        .v-gq .kv .bad{color:var(--bad)} .v-gq .kv .good{color:var(--good)}`));
      }
      el.classList.add('v-gq');
      let seed = 21, npts = 200, bits = 8, cap = 4, rad = 0.08, strat = 'ring', q = [0.27, 0.32], pts, geo, qt;
      const build = () => { pts = genPoints(npts, kit.rng(seed)); geo = geoBuild(pts, bits); qt = qtBuild(pts, cap); };
      const sBits = kit.slider('Geohash precision (bits)', { min: 2, max: 14, value: bits, fmt: v => { const [c, r] = gridDims(v); return v + ' (' + c + 'x' + r + ')'; }, onInput: v => { bits = v; geo = geoBuild(pts, bits); render(); } });
      const sCap = kit.slider('Quadtree capacity', { min: 1, max: 16, value: cap, onInput: v => { cap = v; qt = qtBuild(pts, cap); render(); } });
      const sRad = kit.slider('Search radius', { min: 0.02, max: 0.3, step: 0.01, value: rad, fmt: v => v.toFixed(2), onInput: v => { rad = v; render(); } });
      const sN = kit.slider('Points', { min: 50, max: 500, step: 10, value: npts, onInput: v => { npts = v; build(); render(); } });
      const stratS = kit.select('Geohash search', [['cell', 'Only my cell'], ['ring', 'My cell + 8 neighbours'], ['cover', 'All cells touching the circle']], v => { strat = v; render(); }, 'ring');
      const bRnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; build(); render(); });
      const bReset = kit.button('Reset', () => { seed = 21; npts = 200; bits = 8; cap = 4; rad = .08; strat = 'ring'; q = [.27, .32]; sN.set(200); sBits.set(8); sCap.set(4); sRad.set(.08); stratS.querySelector('select').value = 'ring'; build(); render(); });
      const svgG = kit.svg(400, 400, { role: 'application', tabindex: 0, 'aria-label': 'Geohash grid. Click or use arrow keys to move the search point.' });
      const svgQ = kit.svg(400, 400, { role: 'application', tabindex: 0, 'aria-label': 'Quadtree. Click or use arrow keys to move the search point.' });
      const kvG = h('div', { class: 'kv' }), kvQ = h('div', { class: 'kv' }), note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const S = 400, X = v => v * S;
      const setQ = (e, svg) => { const r = svg.getBoundingClientRect(); q = [Math.min(.999, Math.max(.001, (e.clientX - r.left) / r.width)), Math.min(.999, Math.max(.001, (e.clientY - r.top) / r.height))]; render(); };
      const keyQ = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); q = [Math.min(.999, Math.max(.001, q[0] + d[0] * .01)), Math.min(.999, Math.max(.001, q[1] + d[1] * .01))]; render(); } };
      [svgG, svgQ].forEach(v => { v.addEventListener('click', e => setQ(e, v)); v.addEventListener('keydown', keyQ); });
      const kv = (a, b, c) => h('span', {}, a + ': ', h('b', { class: c || '' }, b));

      function drawPts(svg, checked, found, truth, missed) {
        const ck = new Set(checked), fd = new Set(found), ms = new Set(missed);
        pts.forEach((p, i) => {
          const hit = fd.has(i), c = ck.has(i);
          svg.append(s('circle', { cx: X(p[0]), cy: X(p[1]), r: ms.has(i) ? 4.5 : hit ? 3.8 : 2.4, fill: hit ? 'var(--good)' : ms.has(i) ? 'var(--bad)' : c ? 'var(--warn)' : 'var(--muted)', stroke: ms.has(i) ? 'var(--bad)' : 'none', 'stroke-width': 1.5, opacity: hit || c || ms.has(i) ? 1 : .7 }));
        });
        svg.append(s('circle', { cx: X(q[0]), cy: X(q[1]), r: rad * S, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.8, 'stroke-dasharray': '5 4' }), s('circle', { cx: X(q[0]), cy: X(q[1]), r: 4, fill: 'var(--accent)' }));
      }
      function render() {
        const truth = pts.map((p, i) => dist(p, q) <= rad ? i : -1).filter(i => i >= 0);
        // geohash
        svgG.textContent = '';
        const g = geoSearch(geo, pts, q, rad, strat), cw = S / geo.C, ch = S / geo.R;
        for (const [x, y] of g.cells) svgG.append(s('rect', { x: x * cw, y: y * ch, width: cw, height: ch, fill: 'var(--warn)', opacity: .18 }));
        const cx = Math.floor(q[0] * geo.C), cy = Math.floor(q[1] * geo.R);
        for (let i = 0; i <= geo.C; i++) svgG.append(s('line', { x1: i * cw, y1: 0, x2: i * cw, y2: S, stroke: 'var(--border)', 'stroke-width': .8 }));
        for (let j = 0; j <= geo.R; j++) svgG.append(s('line', { x1: 0, y1: j * ch, x2: S, y2: j * ch, stroke: 'var(--border)', 'stroke-width': .8 }));
        svgG.append(s('rect', { x: cx * cw, y: cy * ch, width: cw, height: ch, fill: 'none', stroke: 'var(--warn)', 'stroke-width': 2 }));
        const missed = truth.filter(i => !g.found.includes(i));
        drawPts(svgG, g.checked, g.found, truth, missed);
        kvG.textContent = ''; kvG.append(kv('cells scanned', g.cells.length), kv('points checked', g.checked.length), kv('found', g.found.length, 'good'), kv('MISSED', missed.length, missed.length ? 'bad' : 'good'), kv('vs brute force', pts.length));
        // quadtree
        svgQ.textContent = '';
        const leaves = qtLeaves(qt, []), res = qtSearch(qt, pts, q, rad);
        for (const lf of res.leaves) svgQ.append(s('rect', { x: X(lf.x), y: X(lf.y), width: X(lf.w), height: X(lf.h), fill: 'var(--warn)', opacity: .18 }));
        for (const lf of leaves) svgQ.append(s('rect', { x: X(lf.x), y: X(lf.y), width: X(lf.w), height: X(lf.h), fill: 'none', stroke: 'var(--border)', 'stroke-width': .8 }));
        const qMissed = truth.filter(i => !res.found.includes(i));
        drawPts(svgQ, res.checked, res.found, truth, qMissed);
        kvQ.textContent = ''; kvQ.append(kv('leaf cells scanned', res.leaves.length), kv('nodes visited', res.visited), kv('points checked', res.checked.length), kv('found', res.found.length, 'good'), kv('MISSED', qMissed.length, qMissed.length ? 'bad' : 'good'), kv('leaves total', leaves.length));
        const cellSize = 1 / Math.max(geo.C, geo.R);
        note.textContent = missed.length ? `Geohash missed ${missed.length} nearby point(s): ${strat === 'cell' ? 'they sit in neighbouring cells' : 'the radius (' + rad.toFixed(2) + ') is larger than a cell (' + cellSize.toFixed(3) + '), so even the 8 neighbours cannot cover the circle'}. Red dots are the misses.` : `Both indexes found all ${truth.length} point(s) within radius; brute force would have checked all ${pts.length}.`;
      }
      build();
      el.append(h('div', { class: 'sdh-note' }, 'Click either map (or focus it and use arrow keys) to place the search point. Try "Only my cell" near a cell edge, then enlarge the radius.'),
        kit.panel(sBits, sCap, sRad, sN), kit.panel(stratS, bRnd, bReset),
        h('div', { class: 'two' }, h('div', { class: 'card' }, h('h3', {}, 'Geohash grid (fixed cells)'), svgG, kvG), h('div', { class: 'card' }, h('h3', {}, 'Quadtree (adaptive cells)'), svgQ, kvQ)), note);
      render();
    },
  });
})();

} catch (e) { console.error('[bundle] geohash-quadtree.js:', e); } })();

/* viz/gossip-spread.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] gossip-spread.js:', e); } })();

/* viz/index-scan-cost.js */
;(function(){ try {
/* Index scan cost explorer. */
(function () {
  const PAGE = 8192, ROWB = 100, ROWS_PER_PAGE = Math.floor(PAGE / ROWB), RAND = 4;
  const IDX = {
    pk: { name: 'PRIMARY KEY (id)', key: 8 },
    email: { name: 'idx_email (email)', key: 40 },
    status: { name: 'idx_status (status)', key: 8 },
    name: { name: 'idx_name (last_name, first_name)', key: 40 },
    created: { name: 'idx_created (created_at)', key: 8 },
    emailname: { name: 'idx_email_cover (email) INCLUDE (name)', key: 60 },
    lower: { name: 'idx_lower_email (LOWER(email))', key: 40 }
  };
  function geom(N, keyB) { const fan = Math.max(4, Math.floor(PAGE * 0.7 / (keyB + 8))); const leaf = Math.max(1, Math.ceil(N / fan)); const height = Math.max(1, Math.ceil(Math.log(Math.max(N, 2)) / Math.log(fan))); return { fan, leaf, height }; }
  // plan candidates for a query given enabled indexes and composite order ('ln' = last,first ; 'fn' = first,last)
  function plan(N, q, on, order) {
    const tablePages = Math.ceil(N / ROWS_PER_PAGE), m = Math.max(1, Math.round(q.m(N)));
    const full = { id: 'full', name: 'Full table scan', seq: tablePages, rand: 0, rows: N, usable: true, desc: 'Reads every page of the table and filters each row.' };
    const cands = [full];
    const usable = q.serve.filter(i => on[i] && (i !== 'name' || (q.cols === 'both' || (q.cols === 'last' && order === 'ln') || (q.cols === 'first' && order === 'fn'))));
    usable.forEach(i => {
      const g = geom(N, IDX[i].key), covered = q.cover && q.cover.includes(i), sel = Math.min(1, m / N), leafRead = Math.max(1, Math.ceil(g.leaf * sel));
      const heap = covered ? 0 : Math.min(m, tablePages * 1);
      cands.push({ id: i, name: (covered ? 'Index-only scan on ' : m > 1 ? 'Index range scan on ' : 'Index seek on ') + IDX[i].name, seq: leafRead - 1, rand: g.height + heap, rows: m, usable: true, height: g.height, covered, desc: (covered ? 'Answers from the index alone, no table access.' : 'Walks the B-tree (height ' + g.height + '), then fetches ' + (m > 1 ? 'each matching row\'s' : 'the') + ' table page' + (m > 1 ? ' (random I/O)' : '') + '.') });
    });
    cands.forEach(c => { c.cost = c.seq + RAND * c.rand; c.ms = c.seq * 0.02 + c.rand * 0.1; });
    const best = cands.reduce((a, b) => b.cost < a.cost ? b : a);
    return { cands, best, full, m, tablePages };
  }
  const QUERIES = [
    { id: 'pk', sql: "WHERE id = 42", m: () => 1, serve: ['pk'], hint: 'Primary-key lookup: the textbook O(log n) seek.' },
    { id: 'email', sql: "WHERE email = 'asha@example.com'", m: () => 1, serve: ['email', 'emailname'], hint: 'Selective equality on a secondary index. Without idx_email this is a full scan.' },
    { id: 'cover', sql: "SELECT email, name WHERE email = 'asha@example.com'", m: () => 1, serve: ['email', 'emailname'], cover: ['emailname'], hint: 'A covering index holds every column the query needs, so the table is never touched (index-only scan).' },
    { id: 'status', sql: "WHERE status = 'active'   -- 3 distinct values", m: N => N / 3, serve: ['status'], hint: 'Low cardinality: the index would match a third of the table, and a third of N random heap fetches costs more than one sequential scan, so the planner ignores the index. Indexes help selective predicates.' },
    { id: 'both', sql: "WHERE last_name = 'Kumar' AND first_name = 'Asha'", m: N => N * 1e-5, serve: ['name'], cols: 'both', hint: 'Both columns of the composite index are constrained: a tight seek, in either column order.' },
    { id: 'last', sql: "WHERE last_name = 'Kumar'", m: N => N * 1e-4, serve: ['name'], cols: 'last', hint: 'Leftmost-prefix rule: this works only if last_name is the FIRST column of the composite index. Flip the order below and watch it fall back to a full scan.' },
    { id: 'first', sql: "WHERE first_name = 'Asha'", m: N => N * 1e-3, serve: ['name'], cols: 'first', hint: 'first_name is the second column in the default composite index, so the B-tree cannot be searched by it alone. Flip the column order to fix this (and break the query above).' },
    { id: 'range', sql: "WHERE created_at > now() - interval '1 hour'   -- 0.1% of rows", m: N => N * 1e-3, serve: ['created'], hint: 'A narrow range scans a slice of the leaf level; wide ranges lose to a sequential scan.' },
    { id: 'func', sql: "WHERE LOWER(email) = 'asha@example.com'", m: () => 1, serve: ['lower'], hint: 'A function wrapped around the column defeats idx_email (the index stores email, not LOWER(email)). Fix: query the raw column, or create an expression index (enable idx_lower_email).' }
  ];
  SDH.registerViz('index-scan-cost', {
    title: 'Index scan cost explorer',
    description: 'Run queries against a table of up to 10 million rows. Compare a full scan with B-tree seeks, composite and covering indexes, and see where indexes fail and what extra indexes cost on writes.',
    learn: [
      'Full scan cost grows linearly with rows; a B-tree seek grows with the height of the tree (3 to 4 levels even at 10M rows). Slide N up and watch the full scan explode while the seek stays flat.',
      'An index only helps selective predicates. Low-cardinality columns (status with 3 values), leading wildcards, and functions on the column (LOWER(email)) either cannot use the index or are cheaper as a scan.',
      'Composite index column order matters: (last_name, first_name) serves last_name and last_name+first_name but NOT first_name alone (leftmost-prefix rule). A covering index avoids the table lookup entirely.',
      'Every index you add is a tax on writes and storage: each INSERT updates the table plus every index. Toggle indexes on and off and watch the write amplification.'
    ],
    calc: { plan, geom, QUERIES },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('isc-css')) document.head.appendChild(h('style', { id: 'isc-css' }, `
.isc .isc-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.isc svg text{fill:var(--text);font-size:11px}.isc svg text.m{fill:var(--muted)}
.isc .wrap{overflow-x:auto}.isc .wrap svg{min-width:560px}
.isc .isc-sql{font:12.5px var(--mono);background:var(--surface-2);border:1px solid var(--border);border-radius:8px;padding:8px 12px;margin:8px 0;overflow-x:auto;white-space:pre-wrap}
.isc .isc-sql b{color:var(--accent)}
.isc .isc-plan{border:1px solid var(--border);border-left:4px solid var(--good);border-radius:8px;background:var(--surface-2);padding:8px 12px;margin:8px 0;font-size:13px}
.isc .isc-plan.bad{border-left-color:var(--bad)}.isc .isc-plan.warn{border-left-color:var(--warn)}
.isc .isc-plan .sub{display:block;color:var(--muted);margin-top:3px}
.isc .isc-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.isc .isc-idx{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:6px 12px;margin:6px 0}
.isc .isc-idx label{display:flex;gap:8px;align-items:center;font-size:12.5px;padding:6px 8px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2)}
.isc .isc-idx small{color:var(--muted);margin-left:auto;font-family:var(--mono);font-size:11px}
.isc .isc-h{margin:14px 0 4px;font-size:14px;font-weight:700}`));
      el.classList.add('isc');
      let logN = 6.3, qi = 1, order = 'ln', on = { pk: true, email: true, status: true, name: true, created: false, emailname: false, lower: false };
      const N = () => Math.round(Math.pow(10, logN)), fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K' : String(n);
      const sizeMB = (n, i) => geom(n, IDX[i].key).leaf * PAGE / 1e6, mb = v => v >= 1000 ? (v / 1000).toFixed(1) + ' GB' : v >= 10 ? v.toFixed(0) + ' MB' : v.toFixed(1) + ' MB';
      const svg = kit.svg(720, 300, { 'aria-label': 'Comparison of pages read by each access path on a log scale and a heat map of table pages touched' }), dyn = s('g'); svg.append(dyn);
      const sqlEl = h('div', { class: 'isc-sql' }), planEl = h('div', { class: 'isc-plan', 'aria-live': 'polite' }), wr = h('div', { class: 'isc-plan warn' });
      const stats = { rows: kit.stat('Rows examined', '-'), pages: kit.stat('Page reads', '-'), ms: kit.stat('Est. time', '-'), full: kit.stat('Full scan time', '-'), x: kit.stat('Speedup', '-') };
      const idxBox = h('div', { class: 'isc-idx' }), cbs = {};
      Object.keys(IDX).forEach(k => { const cb = h('input', { type: 'checkbox', checked: on[k], disabled: k === 'pk' }); cb.addEventListener('change', () => { on[k] = cb.checked; render(); }); cbs[k] = cb; const sm = h('small', {}); idxBox.append(h('label', {}, cb, h('span', {}, IDX[k].name), sm)); cbs[k].sm = sm; });
      const fmtMs = v => v >= 1000 ? (v / 1000).toFixed(2) + ' s' : v >= 10 ? v.toFixed(0) + ' ms' : v.toFixed(2) + ' ms';
      function render() {
        const n = N(), q = QUERIES[qi], P = plan(n, q, on, order), b = P.best, f = P.full;
        sqlEl.textContent = ''; sqlEl.append(h('span', {}, 'SELECT ' + (q.cover ? '' : '* ') + 'FROM users '), h('b', {}, q.sql.replace(/^SELECT [^W]*/, '')));
        const usedIdx = b.id !== 'full', cls = usedIdx ? 'good' : (q.serve.some(i => on[i]) ? 'warn' : 'bad');
        planEl.className = 'isc-plan ' + (usedIdx ? '' : cls === 'warn' ? 'warn' : 'bad'); planEl.textContent = '';
        planEl.append(h('b', {}, 'Plan: ' + b.name), h('span', { class: 'sub' }, b.desc), h('span', { class: 'sub' }, q.hint));
        if (!usedIdx) { const why = q.id === 'status' && on.status ? 'An index exists but the planner rejected it (random fetches too costly).' : 'No usable index for this predicate.'; planEl.append(h('span', { class: 'sub', style: { color: 'var(--text)' } }, why)); }
        stats.rows.set(kit.fmtNum(b.rows)); stats.pages.set(kit.fmtNum(b.seq + b.rand) + ' (' + kit.fmtNum(b.rand) + ' random)'); stats.ms.set(fmtMs(b.ms)); stats.full.set(fmtMs(f.ms)); stats.x.set(b.id === 'full' ? '1x' : (f.ms / b.ms >= 10 ? Math.round(f.ms / b.ms) : (f.ms / b.ms).toFixed(1)) + 'x');
        // chart: candidates by page reads (log scale)
        dyn.textContent = '';
        const rows = P.cands, maxP = Math.max(...rows.map(c => c.seq + c.rand), 10), lg = v => Math.log10(Math.max(1, v) + 1) / Math.log10(maxP + 1), X0 = 230, X1 = 700;
        dyn.append(s('text', { x: 8, y: 14, class: 'm' }, 'access paths for this query: page reads on a log scale (shorter is better)'));
        rows.forEach((c, i) => { const y = 26 + i * 34, w = Math.max(3, lg(c.seq + c.rand) * (X1 - X0)), isB = c === b;
          dyn.append(s('text', { x: 8, y: y + 14, style: isB ? 'font-weight:700' : '' }, (c.name.length > 38 ? c.name.slice(0, 37) + '…' : c.name)), s('rect', { x: X0, y, width: X1 - X0, height: 20, rx: 4, fill: 'var(--surface-2)' }), s('rect', { x: X0, y, width: w, height: 20, rx: 4, fill: c.id === 'full' ? 'var(--bad)' : 'var(--good)', opacity: isB ? 1 : .45, stroke: isB ? 'var(--text)' : null, 'stroke-width': 1.5 }),
            s('text', { x: Math.min(X1 - 4, X0 + w + 6), y: y + 14, 'text-anchor': X0 + w > X1 - 160 ? 'end' : 'start', style: X0 + w > X1 - 160 ? 'fill:#fff;font-weight:700' : 'font-weight:600', dx: X0 + w > X1 - 160 ? -8 : 0 }, kit.fmtNum(c.seq + c.rand) + ' pages' + (isB ? '  (chosen)' : ''))); });
        // heat map of table pages
        const hy = 26 + rows.length * 34 + 14, cols = 100, cw = 6.9;
        dyn.append(s('text', { x: 8, y: hy, class: 'm' }, 'table pages touched (each cell = ' + kit.fmtNum(P.tablePages / cols) + ' pages; red = read)'));
        const touched = b.id === 'full' ? 1 : Math.min(1, (b.rand + b.seq) / P.tablePages);
        for (let i = 0; i < cols; i++) { const hit = b.id === 'full' || (i / cols) < touched || (touched * cols < 1 && i === 0); dyn.append(s('rect', { x: 8 + i * cw, y: hy + 8, width: cw - 1, height: 22, rx: 1.5, fill: hit ? (b.id === 'full' ? 'var(--bad)' : 'var(--good)') : 'var(--surface-2)' })); }
        dyn.append(s('text', { x: 8, y: hy + 46, class: 'm' }, 'table: ' + kit.fmtNum(n) + ' rows, ' + kit.fmtNum(P.tablePages) + ' pages (' + mb(P.tablePages * PAGE / 1e6) + '); B-tree height ' + (b.height || geom(n, 8).height) + ' at this size'));
        svg.setAttribute('viewBox', '0 0 720 ' + (hy + 58));
        // write overhead
        const k = Object.keys(on).filter(i => on[i]), extra = k.length - 1, idxMB = k.reduce((a, i) => a + sizeMB(n, i), 0), tabMB = P.tablePages * PAGE / 1e6;
        Object.keys(IDX).forEach(i => cbs[i].sm.textContent = mb(sizeMB(n, i)));
        wr.textContent = ''; wr.append(h('b', {}, 'Write cost: each INSERT touches ' + (1 + k.length) + ' structures'), h('span', { class: 'sub' }, '1 table page + ' + k.length + ' index' + (k.length > 1 ? 'es' : '') + ' (' + (k.length * 4) + '+ page writes incl. tree descent, plus WAL). Insert throughput is roughly ' + Math.round(100 / (1 + 0.5 * k.length)) + '% of a table with no secondary indexes.'), h('span', { class: 'sub' }, 'Storage: table ' + mb(tabMB) + ' + indexes ' + mb(idxMB) + ' (' + Math.round(100 * idxMB / tabMB) + '% of the table). Updates to an indexed column also rewrite its index entry.'));
        nLabel.textContent = 'N = ' + fmtN(n) + ' rows';
      }
      const nLabel = h('span', { class: 'sdh-note', style: { fontFamily: 'var(--mono)' } });
      const nS = kit.slider('Rows (N)', { min: 3, max: 7, step: 0.05, value: logN, fmt: v => fmtN(Math.round(Math.pow(10, v))), onInput: v => { logN = v; render(); } });
      const qS = kit.select('Query', QUERIES.map((q, i) => [String(i), q.sql.split('--')[0].trim()]), v => { qi = +v; render(); }, String(qi));
      qS.querySelector('select').style.maxWidth = '100%';
      el.append(h('p', { class: 'isc-ins' }, 'Pick the query "WHERE status = \'active\'" and raise N: even with an index, the planner picks a full scan. Then try the LOWER(email) query and enable its expression index.'),
        kit.panel(qS), kit.panel(nS, nLabel, kit.select('Composite column order', [['ln', '(last_name, first_name)'], ['fn', '(first_name, last_name)']], v => { order = v; render(); }, order),
          kit.button('Reset', () => { logN = 6.3; qi = 1; order = 'ln'; on = { pk: true, email: true, status: true, name: true, created: false, emailname: false, lower: false }; Object.keys(cbs).forEach(k => { cbs[k].checked = on[k]; }); nS.set(logN); qS.querySelector('select').value = '1'; el.querySelectorAll('select')[1].value = 'ln'; render(); })),
        sqlEl, planEl, h('div', { class: 'isc-stats' }, Object.values(stats)), h('div', { class: 'wrap' }, svg),
        h('div', { class: 'isc-h' }, 'Indexes on the table (toggle them; sizes at this N)'), idxBox, wr,
        h('p', { class: 'sdh-note' }, 'Model: 8 KB pages, 100-byte rows (80 per page), B-tree fan-out from key size, sequential page = 1 cost unit, random page = 4 (about 0.02 ms vs 0.1 ms on SSD, cold cache). Real planners also use caches, statistics and clustering.'));
      render();
    }
  });
})();

} catch (e) { console.error('[bundle] index-scan-cost.js:', e); } })();

/* viz/isolation-anomalies.js */
;(function(){ try {
/* Isolation anomalies: scripted two-transaction interleavings run against a chosen isolation level. */
(function () {
  const LEVELS = [['ru', 'Read uncommitted'], ['rc', 'Read committed'], ['rr', 'Repeatable read / snapshot'], ['ser', 'Serializable']];

  const SCENARIOS = [
    { id: 'dirty', name: 'Dirty read', story: 'T1 changes a balance and then rolls back. Did T2 see the value that never existed?', init: { x: 100 }, rows: null,
      steps: [['T1', 'write', 'x', () => 50], ['T2', 'read', 'x', null, 'a'], ['T1', 'rollback'], ['T2', 'commit']],
      check: (r) => r.vars.T2.a === 50 ? 'T2 read x=50, a value that was rolled back and never committed.' : null,
      okMsg: r => `T2 read x=${r.vars.T2.a}, only committed data.` },
    { id: 'nonrep', name: 'Non-repeatable read', story: 'T1 reads the same row twice while T2 updates it in between.', init: { x: 100 }, rows: null,
      steps: [['T1', 'read', 'x', null, 'a'], ['T2', 'write', 'x', () => 200], ['T2', 'commit'], ['T1', 'read', 'x', null, 'b'], ['T1', 'commit']],
      check: r => r.vars.T1.a !== undefined && r.vars.T1.b !== undefined && r.vars.T1.a !== r.vars.T1.b ? `T1 read x=${r.vars.T1.a} then x=${r.vars.T1.b} inside one transaction.` : null,
      okMsg: r => `T1 read x=${r.vars.T1.a} both times: a repeatable read.` },
    { id: 'phantom', name: 'Phantom read', story: 'T1 counts engineers twice while T2 inserts a new engineer in between.', init: { }, rows: ['Alice', 'Bob'],
      steps: [['T1', 'count', 'eng', null, 'a'], ['T2', 'insert', 'Carol'], ['T2', 'commit'], ['T1', 'count', 'eng', null, 'b'], ['T1', 'commit']],
      check: r => r.vars.T1.a !== undefined && r.vars.T1.b !== undefined && r.vars.T1.a !== r.vars.T1.b ? `T1 counted ${r.vars.T1.a} engineers then ${r.vars.T1.b}: a new row (phantom) appeared.` : null,
      okMsg: r => `T1 counted ${r.vars.T1.a} engineers both times.` },
    { id: 'lost', name: 'Lost update', story: 'Both transactions read a counter, add 10 and write it back. The final value should be 120.', init: { x: 100 }, rows: null,
      steps: [['T1', 'read', 'x', null, 'v'], ['T2', 'read', 'x', null, 'v'], ['T1', 'write', 'x', e => e.v + 10], ['T1', 'commit'], ['T2', 'write', 'x', e => e.v + 10], ['T2', 'commit']],
      check: r => r.committed.T1 && r.committed.T2 && r.db.x !== 120 ? `Both committed but x=${r.db.x}, not 120: one increment was silently lost.` : null,
      okMsg: r => r.committed.T1 && r.committed.T2 ? `Both committed and x=${r.db.x}.` : `One transaction was aborted (it would retry and produce 120); x=${r.db.x} so far.` },
    { id: 'skew', name: 'Write skew (on-call doctors)', story: 'Rule: at least one doctor must stay on call. Alice and Bob each check that the other is on call, then both go off call.', init: { alice: 1, bob: 1 }, rows: null,
      steps: [['T1', 'readmany', ['alice', 'bob'], null, 'n'], ['T2', 'readmany', ['alice', 'bob'], null, 'n'], ['T1', 'write', 'alice', () => 0], ['T2', 'write', 'bob', () => 0], ['T1', 'commit'], ['T2', 'commit']],
      check: r => r.committed.T1 && r.committed.T2 && r.db.alice + r.db.bob === 0 ? 'Both doctors went off call: nobody is on call. Each transaction was valid alone, but together they broke the invariant.' : null,
      okMsg: r => `Invariant holds: ${r.db.alice + r.db.bob} doctor(s) on call.` },
  ];

  // The engine: MVCC-style versions; isolation semantics decide what reads see and what aborts at commit.
  function run(sc, level, upto) {
    const db = {}; Object.keys(sc.init).forEach(k => { db[k] = [{ v: sc.init[k], ts: 0 }]; });
    const rows = (sc.rows || []).map(n => ({ n, ts: 0, by: null }));
    const tx = { T1: mk(), T2: mk() }; let ts = 0;
    function mk() { return { start: null, writes: {}, inserts: [], reads: new Set(), active: true, aborted: false, committed: false, commitTs: null, vars: {}, pred: new Set() }; }
    const committedVal = (k, atTs) => { const vs = db[k]; for (let i = vs.length - 1; i >= 0; i--) if (atTs == null || vs[i].ts <= atTs) return vs[i].v; return undefined; };
    const readKey = (t, k) => {
      if (k in t.writes) return t.writes[k];
      if (level === 'ru') { for (const o of ['T1', 'T2']) if (tx[o] !== t && tx[o].active && k in tx[o].writes) return tx[o].writes[k]; return committedVal(k); }
      if (level === 'rc') return committedVal(k);
      return committedVal(k, t.start);
    };
    const visibleRows = (t, id) => rows.filter(r => {
      if (r.ts === null) return false;                 // rolled back
      if (r.by === null || r.by === id) return true;   // initial data or own insert
      const au = tx[r.by];
      if (level === 'ru') return true;
      if (!au.committed) return false;
      return level === 'rc' ? true : au.commitTs <= t.start;
    });
    const out = [];
    const others = id => id === 'T1' ? tx.T2 : tx.T1;
    const n = upto == null ? sc.steps.length : upto;
    for (let i = 0; i < n; i++) {
      const [id, op, a, f, as] = sc.steps[i], t = tx[id]; ts++;
      const st = { id, op, i, text: '', result: '', status: 'ok' };
      if (t.start === null) t.start = ts - 1;
      if (t.aborted) { st.text = label(op, a); st.result = 'skipped (aborted)'; st.status = 'skip'; out.push(st); continue; }
      if (op === 'read') { const v = readKey(t, a); t.vars[as] = v; t.reads.add(a); st.text = `READ ${a}`; st.result = '= ' + v; }
      else if (op === 'readmany') { let c = 0; for (const k of a) { c += readKey(t, k) === 1 ? 1 : 0; t.reads.add(k); } t.vars[as] = c; st.text = 'COUNT on-call'; st.result = '= ' + c + ' on call'; }
      else if (op === 'count') { const c = visibleRows(t, id).length; t.vars[as] = c; t.pred.add(a); t.reads.add('pred:' + a); st.text = 'COUNT engineers'; st.result = '= ' + c; }
      else if (op === 'write') {
        const val = f(t.vars);
        if ((level === 'rr' || level === 'ser') && db[a].some(v => v.ts > t.start && v.committedBy && v.committedBy !== id)) { t.aborted = true; t.active = false; st.text = `WRITE ${a}=${val}`; st.result = 'ABORT: concurrent update (first committer wins)'; st.status = 'abort'; out.push(st); continue; }
        t.writes[a] = val; st.text = `WRITE ${a}=${val}`; st.result = level === 'ru' ? 'visible to others now' : 'buffered';
      }
      else if (op === 'insert') { const r = { n: a, ts, by: id }; rows.push(r); t.inserts.push(r); t.writes['pred:eng'] = 1; st.text = `INSERT ${a}`; st.result = 'row added'; }
      else if (op === 'rollback') { t.aborted = true; t.rolledBack = true; t.active = false; for (const r of t.inserts) r.ts = null; st.text = 'ROLLBACK'; st.result = 'changes discarded'; st.status = 'rb'; }
      else if (op === 'commit') {
        const o = others(id); let abortMsg = null;
        if (level === 'ser') {
          const keys = Object.keys(t.writes);
          const out_ = o.committed && o.commitTs > t.start && Object.keys(o.writes).some(k => t.reads.has(k));
          const in_ = !o.aborted && (o.start !== null) && (o.committed ? o.commitTs > t.start : true) && keys.some(k => o.reads.has(k));
          if (out_ && in_) abortMsg = 'ABORT: serialization failure (read-write dependency cycle detected)';
        }
        if (!abortMsg && (level === 'rr' || level === 'ser')) { for (const k of Object.keys(t.writes)) if (!k.startsWith('pred:') && db[k].some(v => v.ts > t.start && v.committedBy !== id)) abortMsg = 'ABORT: concurrent update (first committer wins)'; }
        if (abortMsg) { t.aborted = true; t.active = false; for (const r of t.inserts) r.ts = null; st.text = 'COMMIT'; st.result = abortMsg; st.status = 'abort'; }
        else { t.committed = true; t.active = false; t.commitTs = ts; for (const k of Object.keys(t.writes)) if (!k.startsWith('pred:')) db[k].push({ v: t.writes[k], ts, committedBy: id }); st.text = 'COMMIT'; st.result = 'committed'; st.status = 'commit'; }
      }
      out.push(st);
    }
    const finalDb = {}; Object.keys(db).forEach(k => { finalDb[k] = db[k][db[k].length - 1].v; });
    const committedRows = rows.filter(r => r.ts !== null && (r.by === null || tx[r.by].committed)).length;
    return { steps: out, db: finalDb, vars: { T1: tx.T1.vars, T2: tx.T2.vars }, committed: { T1: tx.T1.committed, T2: tx.T2.committed }, aborted: { T1: tx.T1.aborted && !tx.T1.rolledBack, T2: tx.T2.aborted && !tx.T2.rolledBack }, rows: committedRows };
  }
  function label(op, a) { return op === 'write' ? 'WRITE ' + a : op === 'readmany' ? 'COUNT on-call' : op === 'count' ? 'COUNT engineers' : op === 'insert' ? 'INSERT ' + a : op.toUpperCase() + (typeof a === 'string' ? ' ' + a : ''); }
  function outcome(sc, level) {      // 'anomaly' | 'safe' | 'abort'
    const r = run(sc, level);
    if (sc.check(r)) return 'anomaly';
    return r.aborted.T1 || r.aborted.T2 ? 'abort' : 'safe';
  }

  SDH.registerViz('isolation-anomalies', {
    title: 'Isolation levels and anomalies',
    description: 'Run classic two-transaction interleavings (dirty read, non-repeatable read, phantom, lost update, write skew) against each isolation level and see which anomalies it permits.',
    learn: [
      'Each isolation level is defined by which anomalies it still allows: read uncommitted allows dirty reads, read committed adds protection from them but not non-repeatable reads, and so on up to serializable.',
      'Snapshot / repeatable-read stops dirty, non-repeatable and phantom reads and detects lost updates, yet still allows write skew, because the two transactions write different rows.',
      'Only serializable prevents write skew (the on-call doctors example), by aborting one of the transactions: the price of safety is retries.',
    ],
    _test: { run, outcome, SCENARIOS },
    mount(el, kit) {
      const { h } = kit;
      if (!document.getElementById('v-ia-css')) {
        document.head.appendChild(h('style', { id: 'v-ia-css' }, `
        .v-ia .story{font-size:13px;margin:6px 0;color:var(--text)}
        .v-ia .tl{display:grid;gap:6px;overflow-x:auto;padding-bottom:6px;margin:8px 0}
        .v-ia .lane{display:contents}
        .v-ia .ln{font-weight:700;font-size:13px;align-self:center;padding-right:4px}
        .v-ia .cell{min-height:56px;border:1px dashed var(--border);border-radius:8px;padding:4px 6px;font:11px var(--mono);background:var(--surface);color:var(--muted);display:flex;flex-direction:column;justify-content:center;min-width:92px}
        .v-ia .cell.empty{border:none;background:transparent}
        .v-ia .cell.done{border:1px solid var(--accent);color:var(--text);background:var(--surface-2)}
        .v-ia .cell.cur{box-shadow:0 0 0 2px var(--warn)}
        .v-ia .cell.commit{border-color:var(--good)} .v-ia .cell.abort{border-color:var(--bad)} .v-ia .cell.abort .r{color:var(--bad)} .v-ia .cell.rb{border-color:var(--warn)} .v-ia .cell.skip{opacity:.5}
        .v-ia .cell .r{color:var(--accent-2);word-break:break-word} .v-ia .cell.commit .r{color:var(--good)}
        .v-ia .hd{font:11px var(--mono);color:var(--muted);text-align:center}
        .v-ia .dbbox{font:12px var(--mono);padding:6px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2);margin:6px 0}
        .v-ia .verdict{padding:10px 12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);font-size:13px;margin:8px 0;line-height:1.5}
        .v-ia .verdict.bad{border-color:var(--bad)} .v-ia .verdict.good{border-color:var(--good)} .v-ia .verdict.warn{border-color:var(--warn)}
        .v-ia table{border-collapse:collapse;width:100%;font-size:12px;margin-top:8px} .v-ia th,.v-ia td{border:1px solid var(--border);padding:3px;text-align:center}
        .v-ia th{color:var(--muted);font-weight:600} .v-ia td:first-child,.v-ia th:first-child{text-align:left;padding:4px 8px}
        .v-ia td button{font:inherit;width:100%;border:0;background:transparent;cursor:pointer;padding:5px 4px;border-radius:4px;color:inherit}
        .v-ia td button:focus-visible{outline:2px solid var(--accent)}
        .v-ia td.anomaly{color:var(--bad)} .v-ia td.safe{color:var(--good)} .v-ia td.abort{color:var(--warn)}
        .v-ia td.sel button{box-shadow:inset 0 0 0 2px var(--accent)}
        .v-ia .tblwrap{overflow-x:auto}`));
      }
      el.classList.add('v-ia');
      let si = 4, level = 'rc', k = 0;     // start on write skew at read committed
      const sc = () => SCENARIOS[si], N = () => sc().steps.length;
      const scS = kit.select('Scenario', SCENARIOS.map((s, i) => [String(i), s.name]), v => { si = +v; k = 0; render(); }, String(si));
      const lvS = kit.select('Isolation level', LEVELS, v => { level = v; k = 0; render(); }, level);
      const bNext = kit.button('Next step', () => { if (k < N()) k++; render(); }, { kind: 'primary' });
      const bPrev = kit.button('Back', () => { if (k > 0) k--; render(); });
      const bAll = kit.button('Run all', () => { k = N(); render(); });
      const bRnd = kit.button('Randomize', () => { si = Math.floor(Math.random() * SCENARIOS.length); level = LEVELS[Math.floor(Math.random() * 4)][0]; scS.querySelector('select').value = String(si); lvS.querySelector('select').value = level; k = 0; render(); });
      const bReset = kit.button('Reset', () => { si = 4; level = 'rc'; k = 0; scS.querySelector('select').value = '4'; lvS.querySelector('select').value = 'rc'; render(); });
      const story = h('div', { class: 'story' }), tl = h('div', { class: 'tl' }), dbBox = h('div', { class: 'dbbox', 'aria-live': 'polite' }), verdict = h('div', { class: 'verdict', 'aria-live': 'polite' }), tblWrap = h('div', { class: 'tblwrap' });

      function render() {
        const S = sc(), r = run(S, level, k), n = N();
        story.textContent = S.story + ' (initial: ' + (S.rows ? 'engineers = ' + S.rows.join(', ') : Object.entries(S.init).map(([a, b]) => a + '=' + b).join(', ')) + ')';
        tl.style.gridTemplateColumns = `34px repeat(${n}, minmax(92px, 1fr))`;
        tl.textContent = '';
        tl.append(h('div'));
        for (let i = 0; i < n; i++) tl.append(h('div', { class: 'hd' }, 't' + (i + 1)));
        for (const id of ['T1', 'T2']) {
          tl.append(h('div', { class: 'ln', style: { color: id === 'T1' ? 'var(--accent)' : 'var(--accent-2)' } }, id));
          for (let i = 0; i < n; i++) {
            const [sid, op, a] = S.steps[i];
            if (sid !== id) { tl.append(h('div', { class: 'cell empty' })); continue; }
            const st = r.steps[i];
            if (st) tl.append(h('div', { class: `cell done ${st.status} ${i === k - 1 ? 'cur' : ''}`, title: st.text + ' ' + st.result }, h('b', {}, st.text), h('span', { class: 'r' }, st.result)));
            else tl.append(h('div', { class: 'cell' }, label(op, a)));
          }
        }
        const live = Object.entries(r.db).map(([a, b]) => a + '=' + b).join('  ') || '';
        dbBox.textContent = 'Committed database now: ' + (S.rows ? 'engineers = ' + r.rows : live) + (k < n ? '' : '   (final)');
        if (k < n) { verdict.textContent = `Step ${k} of ${n}. Press "Next step" to execute: ${label(S.steps[k][1], S.steps[k][2])} on ${S.steps[k][0]}.`; verdict.className = 'verdict'; }
        else {
          const bad = S.check(r), oc = outcome(S, level);
          if (bad) { verdict.textContent = 'ANOMALY at ' + LEVELS.find(l => l[0] === level)[1] + ': ' + bad; verdict.className = 'verdict bad'; }
          else if (oc === 'abort') { const who = r.aborted.T1 ? 'T1' : 'T2'; verdict.textContent = `PREVENTED by aborting ${who}: ${r.steps.find(s => s.status === 'abort').result}. The application retries ${who}. ` + S.okMsg(r); verdict.className = 'verdict warn'; }
          else { verdict.textContent = 'No anomaly. ' + S.okMsg(r) + (S.id === 'phantom' && level === 'rr' ? ' (Note: the strict ANSI definition of repeatable read still allows phantoms; snapshot-based engines like PostgreSQL prevent them.)' : ''); verdict.className = 'verdict good'; }
        }
        // matrix
        const head = h('tr', {}, h('th', {}, 'Anomaly \\ level'), LEVELS.map(l => h('th', {}, l[1])));
        const body = SCENARIOS.map((s, i) => h('tr', {}, h('td', {}, s.name), LEVELS.map(l => {
          const oc = outcome(s, l[0]), txt = oc === 'anomaly' ? 'allowed' : oc === 'abort' ? 'prevented (abort)' : 'prevented';
          const b = h('button', { type: 'button', 'aria-label': `${s.name} at ${l[1]}: ${txt}. Activate to replay.`, onClick: () => { si = i; level = l[0]; k = N(); scS.querySelector('select').value = String(i); lvS.querySelector('select').value = l[0]; render(); } }, txt);
          return h('td', { class: oc + (i === si && l[0] === level ? ' sel' : '') }, b);
        })));
        tblWrap.textContent = ''; tblWrap.append(h('table', {}, head, body));
        bPrev.disabled = k === 0; bNext.disabled = k >= n;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Pick an anomaly and an isolation level, then step through the interleaving. Click any cell in the table to replay it.'),
        kit.panel(scS, lvS), kit.panel(bNext, bPrev, bAll, bRnd, bReset), story, tl, dbBox, verdict,
        h('div', { class: 'sdh-note' }, 'What each level really does (from running the engine above):'), tblWrap);
      render();
    },
  });
})();

} catch (e) { console.error('[bundle] isolation-anomalies.js:', e); } })();

/* viz/kafka-partitions.js */
;(function(){ try {
/* Kafka partitions, consumer groups, offsets, replication. Self-contained simulator. */
SDH.registerViz('kafka-partitions', {
  title: 'Kafka partitions, consumer groups and replication',
  description: 'Change partitions, consumers and replication factor and watch key routing, partition assignment, rebalances, offsets and broker failover.',
  learn: [
    'Order is guaranteed only inside one partition: same key means same partition means same order. With "partition by key" off, messages for one key spread out and the ordering check turns red.',
    'Parallelism is capped by partitions: with more consumers than partitions, the extra consumers sit idle. Adding or removing a consumer triggers a rebalance that pauses the group.',
    'Offsets are committed periodically, so after a crash the new owner resumes from the last committed offset and re-processes messages (at-least-once).',
    'Replication factor decides what survives a broker failure: RF=1 partitions go offline, RF>=2 elect a new leader from the in-sync replicas.',
    'Increasing the partition count re-maps keys (hash mod P), so a key can jump to a different partition and lose per-key ordering across the change.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, toggle, panel, stat, log, loop, rng, hash32 } = kit;
      if (!document.getElementById('kp-css')) {
        const st = document.createElement('style'); st.id = 'kp-css';
        st.textContent = `.kp-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.kp-grp{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin:6px 0;background:var(--surface-2)}.kp-grp b{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-right:4px}.kp-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.kp-svg text{font-family:var(--font)}.kp-ord{font-size:12px;color:var(--muted);margin:4px 0;font-family:var(--mono)}.kp-ord .bad{color:var(--bad)}.kp-ord .good{color:var(--good)}`;
        document.head.appendChild(st);
      }
      const KEYS = ['A', 'B', 'C', 'D', 'E'];
      const KCOL = [kit.palette[0], kit.palette[1], kit.palette[2], kit.palette[3], kit.palette[6]];
      const NB = 3;
      let seed = 7, rand = rng(seed);
      let P = 4, C = 2, RF = 3, rate = 2, commitEvery = 4, byKey = true;
      let parts, brokers, consumers, msgSeq, tickN, pause, rr, stats, procByKey, lastMax, notes;
      const rm = kit.prefersReducedMotion();
      let playing = !rm;

      function mkPart(p) {
        const replicas = []; for (let k = 0; k < RF; k++) replicas.push((p + k) % NB);
        return { log: [], replicas, leader: replicas[0], pos: 0, committed: 0 };
      }
      function reset(newSeed) {
        if (newSeed != null) seed = newSeed;
        rand = rng(seed);
        brokers = [true, true, true];
        parts = []; for (let p = 0; p < P; p++) parts.push(mkPart(p));
        consumers = []; for (let c = 0; c < C; c++) consumers.push({ id: c, ptr: 0, done: 0 });
        msgSeq = 0; tickN = 0; pause = 0; rr = 0;
        stats = { prod: 0, cons: 0, reproc: 0, failed: 0, ooo: 0, rebal: 0 };
        procByKey = {}; lastMax = {}; KEYS.forEach(k => { procByKey[k] = []; lastMax[k] = 0; });
        lg.clear(); lg.add('Topic created: ' + P + ' partitions, RF=' + RF + ', ' + C + ' consumer(s).');
        render();
      }
      const owner = p => (C > 0 ? p % C : -1);
      function rebalance(why) {
        pause = 2; stats.rebal++;
        parts.forEach(pt => { const lost = pt.pos - pt.committed; if (lost > 0) { stats.reproc += lost; } pt.pos = pt.committed; });
        lg.add('Rebalance (' + why + '): group pauses, partitions reassigned, consumers resume from committed offsets.', 'warn');
        const idle = Math.max(0, C - P); if (idle) lg.add(idle + ' consumer(s) get no partition (consumers > partitions).', 'warn');
      }
      function partOnline(pt) { return pt.leader != null && brokers[pt.leader]; }
      function failBroker(b) {
        brokers[b] = false;
        parts.forEach((pt, i) => {
          if (pt.leader === b) {
            const nl = pt.replicas.find(r => brokers[r]);
            pt.leader = nl != null ? nl : null;
            lg.add('P' + i + ': leader on B' + (b + 1) + ' died -> ' + (nl != null ? 'B' + (nl + 1) + ' elected from ISR' : 'NO replica alive, partition OFFLINE'), nl != null ? 'warn' : 'bad');
          }
        });
        if (!parts.some(pt => pt.replicas.includes(b))) lg.add('B' + (b + 1) + ' down (hosts no replicas).');
      }
      function reviveBroker(b) {
        brokers[b] = true;
        parts.forEach((pt, i) => { if (pt.replicas.includes(b) && pt.leader == null) { pt.leader = b; lg.add('P' + i + ': B' + (b + 1) + ' back, becomes leader again.', 'good'); } });
        lg.add('B' + (b + 1) + ' restarted and caught up; rejoins ISR.', 'good');
      }
      function produce(n) {
        for (let i = 0; i < n; i++) {
          const ki = Math.floor(rand() * KEYS.length), key = KEYS[ki];
          const pi = byKey ? hash32(key) % P : (msgSeq % P);
          const pt = parts[pi]; msgSeq++;
          if (!partOnline(pt)) { stats.failed++; continue; }
          pt.log.push({ id: msgSeq, key, ki }); stats.prod++;
        }
      }
      function tick() {
        tickN++;
        produce(rate);
        if (pause > 0) { pause--; render(); return; }
        for (let c = 0; c < C; c++) {
          const mine = []; for (let p = 0; p < P; p++) if (owner(p) === c) mine.push(p);
          if (!mine.length) continue;
          for (let k = 0; k < mine.length; k++) {
            const p = mine[(consumers[c].ptr + k) % mine.length], pt = parts[p];
            if (partOnline(pt) && pt.pos < pt.log.length) {
              const m = pt.log[pt.pos++]; consumers[c].ptr = (consumers[c].ptr + k + 1) % mine.length;
              stats.cons++; consumers[c].done++;
              const seq = procByKey[m.key]; seq.push(m.id); if (seq.length > 9) seq.shift();
              if (m.id < lastMax[m.key]) stats.ooo++; else lastMax[m.key] = m.id;
              break;
            }
          }
        }
        if (tickN % commitEvery === 0) parts.forEach(pt => { pt.committed = pt.pos; });
        render();
      }

      // ---- controls ----
      const hint = h('p', { class: 'kp-hint' }, 'Drag the sliders, kill a broker or crash a consumer, then watch which partition each key lands on and who consumes it.');
      const sP = slider('Partitions', { min: 1, max: 8, value: P, onInput: v => { if (v !== P) setP(v); } });
      const sC = slider('Consumers', { min: 0, max: 8, value: C, onInput: v => { if (v !== C) { C = v; consumers = []; for (let c = 0; c < C; c++) consumers.push({ id: c, ptr: 0, done: 0 }); rebalance('consumer count -> ' + C); render(); } } });
      const sRF = slider('Replication factor', { min: 1, max: 3, value: RF, onInput: v => { if (v !== RF) { RF = v; reset(); lg.add('Topic recreated with RF=' + RF + ' (changing RF needs reassignment in real Kafka).', 'warn'); } } });
      const sRate = slider('Produce rate/tick', { min: 0, max: 5, value: rate, onInput: v => { rate = v; } });
      const sCom = slider('Commit every N ticks', { min: 1, max: 10, value: commitEvery, onInput: v => { commitEvery = v; } });
      const tKey = toggle('Partition by key', v => { byKey = v; lg.add(v ? 'Producers use key hashing: hash(key) mod P.' : 'Keys ignored: messages spread round-robin. Per-key order is lost.', v ? '' : 'warn'); }, true);
      function setP(v) {
        if (v > P) {
          const moved = KEYS.filter(k => hash32(k) % v !== hash32(k) % P).map(k => k + ':P' + (hash32(k) % P) + '->P' + (hash32(k) % v));
          for (let p = P; p < v; p++) { parts.push(mkPart(p)); }
          P = v; lg.add('Partitions increased to ' + P + '. Key mapping changed: ' + (moved.join(', ') || 'none moved') + ' (hash mod P).', 'warn'); rebalance('partition count');
        } else { P = v; reset(); lg.add('Kafka cannot shrink partitions; topic recreated with ' + P + '.', 'warn'); return; }
        render();
      }
      const bBtns = [0, 1, 2].map(b => button('Kill B' + (b + 1), () => {
        if (brokers[b]) { failBroker(b); bBtns[b].textContent = 'Restart B' + (b + 1); } else { reviveBroker(b); bBtns[b].textContent = 'Kill B' + (b + 1); }
        render();
      }, { kind: 'danger' }));
      const bCrash = button('Crash a consumer', () => {
        if (C > 0) { C--; sC.set(C); consumers.pop(); lg.add('Consumer crashed without committing: its uncommitted work will be re-processed.', 'bad'); rebalance('consumer left'); render(); }
      }, { kind: 'danger' });
      const bBurst = button('Burst x10', () => { produce(10); render(); });
      const bPlay = button(playing ? 'Pause' : 'Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; playing ? lp.start() : lp.stop(); });
      const bStep = button('Step', () => { tick(); });
      const bReset = button('Reset', () => { sP.set(4); sC.set(2); sRF.set(3); sRate.set(2); sCom.set(4); P = 4; C = 2; RF = 3; rate = 2; commitEvery = 4; bBtns.forEach((b, i) => { b.textContent = 'Kill B' + (i + 1); }); reset(7); });
      const bRand = button('Randomize', () => { reset((Math.random() * 1e6) | 0); });
      RF = 3; sRF.set(3);

      const view = svg(960, 440, { class: 'kp-svg', 'aria-label': 'Kafka topic partitions, consumers and brokers' });
      const stP = stat('Produced'), stC = stat('Consumed'), stL = stat('Total lag'), stR = stat('Re-processed'), stF = stat('Rejected'), stB = stat('Rebalances');
      const ord = h('div', { class: 'kp-ord' });
      const lg = log(6);
      el.append(hint,
        h('div', { class: 'kp-grp' }, h('b', {}, 'Topic'), sP, sRF, sRate, tKey),
        h('div', { class: 'kp-grp' }, h('b', {}, 'Consumer group'), sC, sCom, bCrash),
        h('div', { class: 'kp-grp' }, h('b', {}, 'Brokers'), bBtns, bBurst),
        h('div', { class: 'sdh-controls' }, bPlay, bStep, bReset, bRand),
        view, h('div', { class: 'kp-stats' }, stP, stC, stL, stR, stF, stB), ord, lg);

      function render() {
        if (!parts) return;
        const g = [];
        const rowH = Math.min(42, 300 / P), top = 34;
        // producers
        g.push(s('text', { x: 12, y: 20, fill: 'var(--muted)', 'font-size': 12 }, 'PRODUCER KEYS'));
        KEYS.forEach((k, i) => {
          const y = 36 + i * 30;
          g.push(s('rect', { x: 12, y, width: 118, height: 24, rx: 6, fill: 'var(--node-fill)', stroke: KCOL[i] }));
          g.push(s('text', { x: 22, y: y + 16, fill: 'var(--text)', 'font-size': 12 }, 'key ' + k + (byKey ? ' -> P' + (hash32(k) % P) : ' -> any')));
        });
        g.push(s('text', { x: 12, y: 196, fill: 'var(--muted)', 'font-size': 11 }, byKey ? 'hash(key) mod ' + P : 'round-robin'));
        // partitions
        g.push(s('text', { x: 170, y: 20, fill: 'var(--muted)', 'font-size': 12 }, 'PARTITIONS (append-only logs, newest right)'));
        const cs = Math.min(26, rowH - 6), x0 = 250, nCells = 14;
        parts.forEach((pt, p) => {
          const y = top + p * rowH, on = partOnline(pt);
          g.push(s('rect', { x: 150, y: y, width: 520, height: rowH - 4, rx: 6, fill: 'var(--surface-2)', stroke: on ? 'var(--border)' : 'var(--bad)', 'stroke-dasharray': on ? null : '4 3' }));
          g.push(s('text', { x: 158, y: y + rowH / 2 - 1, fill: 'var(--text)', 'font-size': 12, 'font-weight': 600 }, 'P' + p));
          g.push(s('text', { x: 158, y: y + rowH / 2 + 11, fill: on ? 'var(--muted)' : 'var(--bad)', 'font-size': 10 }, on ? 'lead B' + (pt.leader + 1) : 'OFFLINE'));
          const start = Math.max(0, pt.log.length - nCells);
          for (let i = start; i < pt.log.length; i++) {
            const m = pt.log[i], x = x0 + (i - start) * (cs + 2), consumed = i < pt.pos;
            g.push(s('rect', { x, y: y + (rowH - 4 - cs) / 2, width: cs, height: cs, rx: 4, fill: KCOL[m.ki], opacity: consumed ? 0.38 : 1 }));
            if (cs >= 20) g.push(s('text', { x: x + cs / 2, y: y + (rowH - 4) / 2 + 3, 'text-anchor': 'middle', 'font-size': 9, fill: 'var(--bg)', 'font-weight': 700 }, i));
          }
          if (pt.pos >= start && pt.pos <= pt.log.length) {
            const px = x0 + (pt.pos - start) * (cs + 2) - 1;
            g.push(s('path', { d: `M${px - 4},${y + rowH - 4} L${px + 4},${y + rowH - 4} L${px},${y + rowH - 9} Z`, fill: 'var(--accent)' }));
          }
          if (pt.committed >= start && pt.committed <= pt.log.length) {
            const cx = x0 + (pt.committed - start) * (cs + 2) - 1;
            g.push(s('line', { x1: cx, x2: cx, y1: y + 2, y2: y + rowH - 6, stroke: 'var(--good)', 'stroke-width': 2 }));
          }
          g.push(s('text', { x: 664, y: y + rowH / 2 + 3, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 10 }, 'lag ' + (pt.log.length - pt.pos)));
          // links to consumer
          const o = owner(p);
          if (o >= 0 && o < 8) {
            const cy = 46 + o * 46 + 18;
            g.push(s('path', { d: `M670,${y + rowH / 2 - 2} C710,${y + rowH / 2},720,${cy},760,${cy}`, fill: 'none', stroke: pause ? 'var(--warn)' : (on ? 'var(--accent)' : 'var(--bad)'), 'stroke-width': 1.6, opacity: 0.8, 'stroke-dasharray': pause ? '4 3' : null }));
          }
        });
        g.push(s('text', { x: 250, y: top + P * rowH + 8, fill: 'var(--muted)', 'font-size': 10 }, 'blue ^ = consumer position, green | = committed offset, dim = already consumed'));
        // consumers
        g.push(s('text', { x: 760, y: 20, fill: 'var(--muted)', 'font-size': 12 }, 'CONSUMER GROUP' + (pause ? ' - REBALANCING' : '')));
        for (let c = 0; c < C; c++) {
          const y = 46 + c * 46, mine = []; for (let p = 0; p < P; p++) if (owner(p) === c) mine.push('P' + p);
          const idle = !mine.length;
          g.push(s('rect', { x: 760, y, width: 190, height: 36, rx: 8, fill: 'var(--node-fill)', stroke: idle ? 'var(--warn)' : pause ? 'var(--warn)' : 'var(--accent)', 'stroke-dasharray': idle ? '4 3' : null }));
          g.push(s('text', { x: 770, y: y + 15, fill: 'var(--text)', 'font-size': 12, 'font-weight': 600 }, 'consumer ' + (c + 1)));
          g.push(s('text', { x: 770, y: y + 29, fill: idle ? 'var(--warn)' : 'var(--muted)', 'font-size': 11 }, idle ? 'IDLE (no partition)' : mine.join(', ') + ' - ' + consumers[c].done + ' done'));
        }
        if (C === 0) g.push(s('text', { x: 770, y: 70, fill: 'var(--bad)', 'font-size': 12 }, 'no consumers: lag grows'));
        // brokers
        const by = 356;
        g.push(s('text', { x: 12, y: by - 8, fill: 'var(--muted)', 'font-size': 12 }, 'BROKERS (leader = L, follower in ISR = f)'));
        for (let b = 0; b < NB; b++) {
          const x = 12 + b * 316, up = brokers[b];
          g.push(s('rect', { x, y: by, width: 300, height: 78, rx: 8, fill: 'var(--node-fill)', stroke: up ? 'var(--good)' : 'var(--bad)', 'stroke-width': 1.5 }));
          g.push(s('text', { x: x + 10, y: by + 18, fill: up ? 'var(--text)' : 'var(--bad)', 'font-size': 13, 'font-weight': 600 }, 'Broker ' + (b + 1) + (up ? '' : '  (DOWN)')));
          let cx = x + 10, cy = by + 30;
          parts.forEach((pt, p) => {
            if (!pt.replicas.includes(b)) return;
            const isL = pt.leader === b;
            g.push(s('rect', { x: cx, y: cy, width: 34, height: 18, rx: 4, fill: isL ? 'var(--accent)' : 'none', stroke: up ? 'var(--accent)' : 'var(--bad)', opacity: up ? 1 : 0.55 }));
            g.push(s('text', { x: cx + 17, y: cy + 13, 'text-anchor': 'middle', 'font-size': 10, fill: isL ? '#fff' : 'var(--text)' }, 'P' + p + (isL ? 'L' : 'f')));
            cx += 36; if (cx > x + 270) { cx = x + 10; cy += 22; }
          });
        }
        view.replaceChildren(...g);
        const lag = parts.reduce((a, pt) => a + pt.log.length - pt.pos, 0);
        stP.set(stats.prod); stC.set(stats.cons); stL.set(lag); stR.set(stats.reproc); stF.set(stats.failed); stB.set(stats.rebal);
        const rows = KEYS.map((k, i) => {
          const sq = procByKey[k];
          let okO = true; for (let j = 1; j < sq.length; j++) if (sq[j] < sq[j - 1]) okO = false;
          return h('span', {}, 'key ' + k + ': ' + (sq.slice(-6).join(' ') || '-') + ' ', h('span', { class: okO ? 'good' : 'bad' }, okO ? 'in order' : 'OUT OF ORDER'), '   ');
        });
        ord.replaceChildren(h('div', {}, 'Processing order per key (message ids). Out-of-order events: ', h('span', { class: stats.ooo ? 'bad' : 'good' }, String(stats.ooo))), h('div', {}, rows));
      }

      const lp = loop((dt) => {
        if (!el.isConnected) { lp.stop(); return; }
        acc += dt; while (acc >= 700) { acc -= 700; tick(); }
      });
      let acc = 0;
      reset(7);
      if (playing) lp.start();
      if (rm) lg.add('Reduced motion: use Step to advance time.');
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] kafka-partitions.js:', e); } })();

/* viz/load-balancer-algos.js */
;(function(){ try {
/* Load balancer algorithms simulator. */
SDH.registerViz('load-balancer-algos', {
  title: 'Load balancing algorithms under pressure',
  description: 'Five servers with different capacity receive a stream of light and heavy requests. Switch algorithm, kill a server, add stickiness, and watch queues and tail latency react.',
  learn: [
    'Round robin ignores capacity and request cost: the weakest server\'s queue grows while others idle, and p99 explodes. Weighted RR fixes capacity but not cost variance.',
    'Least connections and power-of-two-choices react to actual load, so heavy requests stop piling up on one server. P2C gets most of the benefit by sampling just 2 servers.',
    'IP hash and sticky sessions give affinity but make load follow your client distribution: a few hot clients can overload one server.',
    'A slow health check means requests keep going to a dead server and fail. Shorten the delay and the error count drops.'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('lba-css')) {
      const st = h('style', { id: 'lba-css' }, `
.lba .wrap{overflow-x:auto}.lba .wrap svg{min-width:600px}
.lba .lba-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.lba .lba-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.lba .lba-kill{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.lba .lba-why{font-size:13px;border-left:3px solid var(--accent);padding:6px 10px;background:var(--surface-2);border-radius:0 8px 8px 0;margin:8px 0}
.lba .lba-why b{color:var(--text)} .lba .lba-why span{color:var(--muted)}
.lba svg text{fill:var(--text);font-size:11px}.lba svg text.m{fill:var(--muted)}`);
      document.head.appendChild(st);
    }
    el.classList.add('lba');
    const CAP = [3, 3, 2, 1, 4], N = CAP.length, NC = 30;
    const ALGOS = [['rr', 'Round robin'], ['wrr', 'Weighted round robin'], ['lc', 'Least connections'], ['lrt', 'Least response time'], ['hash', 'IP hash'], ['p2c', 'Power of two choices'], ['rand', 'Random']];
    const WHY = {
      rr: ['Round robin', 'Shines: identical servers, uniform short requests, zero state. Fails: ignores capacity and request cost, so the 1-unit server drowns.'],
      wrr: ['Weighted round robin', 'Shines: known, static capacity differences. Fails: still blind to request cost, so a run of heavy requests can queue on one box.'],
      lc: ['Least connections', 'Shines: variable request cost and long-lived connections. Fails: ignores capacity unless weighted, so a slow server with 2 connections looks as good as a fast one.'],
      lrt: ['Least response time', 'Shines: heterogeneous or degrading servers, since slowness shows up in measured latency. Fails: stale EWMA can make everyone herd to the "fastest" server.'],
      hash: ['IP hash', 'Shines: affinity without cookies, cache locality. Fails: skewed clients create hot servers, and removing a server remaps clients.'],
      p2c: ['Power of two choices', 'Shines: near least-conn balance while sampling only 2 servers (great with many LBs and stale info). Fails: still needs a load signal.'],
      rand: ['Random', 'Shines: stateless and simple; balances OK at large scale. Fails: short-term clumping creates queues at low volume.']
    };
    let seed = 7, rnd, tick, servers, algo = 'rr', rate = 5, heavy = 10, delay = 15, sticky = false, running = false, acc = 0;
    let rrI, wrrCur, sess, lat, errs, total, clientsHit;
    const w = { rate: 0, heavy: 0 };
    const stats = { p50: kit.stat('p50 latency', '-'), p99: kit.stat('p99 latency', '-'), done: kit.stat('Completed', 0), err: kit.stat('Failed', 0), qmax: kit.stat('Max queue', 0) };
    function reset() {
      rnd = kit.rng(seed); tick = 0; rrI = 0; sess = {}; lat = []; errs = 0; total = 0; wrrCur = CAP.map(() => 0); clientsHit = new Array(NC).fill(0);
      servers = CAP.map((c, i) => ({ i, cap: c, q: [], alive: true, known: true, flipAt: 0, util: 0, served: 0, ewma: 1 }));
      for (let i = 0; i < 40; i++) step(); draw();
    }
    const poisson = L => { const e = Math.exp(-L); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > e); return k - 1; };
    const hashC = c => (c * 2654435761 >>> 0);
    function pick(r) {
      const up = servers.filter(x => x.known); if (!up.length) return null;
      if (sticky && sess[r.client] != null && servers[sess[r.client]].known) return servers[sess[r.client]];
      let ch;
      switch (algo) {
        case 'rr': ch = up[rrI++ % up.length]; break;
        case 'wrr': { let tot = 0, best = null; for (const x of up) { wrrCur[x.i] += x.cap; tot += x.cap; if (!best || wrrCur[x.i] > wrrCur[best.i]) best = x; } wrrCur[best.i] -= tot; ch = best; break; }
        case 'lc': ch = up.reduce((a, b) => b.q.length < a.q.length ? b : a); break;
        case 'lrt': ch = up.reduce((a, b) => b.ewma * (b.q.length + 1) < a.ewma * (a.q.length + 1) ? b : a); break;
        case 'hash': ch = up[hashC(r.client) % up.length]; break;
        case 'p2c': { const a = up[Math.floor(rnd() * up.length)], b = up[Math.floor(rnd() * up.length)]; ch = b.q.length < a.q.length ? b : a; break; }
        default: ch = up[Math.floor(rnd() * up.length)];
      }
      if (sticky) sess[r.client] = ch.i;
      return ch;
    }
    function step() {
      tick++;
      for (const x of servers) if (x.flipAt && tick >= x.flipAt) { x.known = x.alive; x.flipAt = 0; }
      const n = poisson(w.rate);
      for (let k = 0; k < n; k++) {
        const hv = rnd() < w.heavy / 100;
        const r = { cost: hv ? 5 + rnd() * 3 : 0.5 + rnd(), rem: 0, t: tick, heavy: hv, client: Math.floor(NC * Math.pow(rnd(), 2)) };
        r.rem = r.cost; total++; clientsHit[r.client]++;
        const sv = pick(r);
        if (!sv || !sv.alive) { errs++; continue; }
        sv.q.push(r);
      }
      for (const x of servers) {
        let b = x.alive ? x.cap : 0; const b0 = b;
        while (b > 1e-9 && x.q.length) {
          const r = x.q[0], u = Math.min(b, r.rem); r.rem -= u; b -= u;
          if (r.rem <= 1e-9) { x.q.shift(); const L = (tick - r.t + 1) * 100; lat.push(L); if (lat.length > 400) lat.shift(); x.served++; x.ewma = x.ewma * 0.8 + 0.2 * (L / 100); }
        }
        x.util = x.util * 0.9 + 0.1 * (b0 ? (b0 - b) / b0 : 0);
      }
    }
    const pct = p => { if (!lat.length) return null; const a = lat.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
    const fmtMs = v => v == null ? '-' : v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms';
    // ---- view ----
    const W = 720, RH = 46, H = 28 + N * RH + 6;
    const svg = kit.svg(W, H, { 'aria-label': 'Per-server request queues and utilization' });
    const rows = servers0();
    function servers0() { return CAP.map((c, i) => { const g = s('g', { transform: `translate(0,${28 + i * RH})` }); svg.append(g); return g; }); }
    svg.append(s('text', { x: 8, y: 16, class: 'm' }, 'server'), s('text', { x: 130, y: 16, class: 'm' }, 'request queue (width = cost; amber = heavy)'), s('text', { x: 590, y: 16, class: 'm' }, 'utilization'));
    function draw() {
      servers.forEach((x, i) => {
        const g = rows[i]; g.textContent = '';
        const dead = !x.alive, ghost = x.alive && !x.known || (!x.alive && x.known);
        g.append(s('rect', { x: 2, y: 3, width: W - 4, height: RH - 8, rx: 8, fill: 'var(--node-fill)', stroke: dead ? 'var(--bad)' : 'var(--border)' }));
        g.append(s('text', { x: 10, y: 20, style: 'font-weight:600' }, 'S' + (i + 1) + (dead ? ' DOWN' : '')), s('text', { x: 10, y: 34, class: 'm' }, 'cap ' + x.cap + (ghost ? (dead ? ' (LB unaware)' : ' (warming)') : '')));
        let px = 130; const maxw = 440; let shown = 0;
        for (const r of x.q) { const bw = Math.max(5, r.cost * 5); if (px + bw > 130 + maxw) break; g.append(s('rect', { x: px, y: 10, width: bw - 1.5, height: 20, rx: 2, fill: r.heavy ? 'var(--warn)' : 'var(--accent)', opacity: shown === 0 ? 1 : .85 })); px += bw; shown++; }
        if (shown < x.q.length) g.append(s('text', { x: 130 + maxw + 4, y: 24, style: 'font-weight:600;fill:var(--bad)' }, '+' + (x.q.length - shown)));
        else if (!x.q.length) g.append(s('text', { x: 130, y: 24, class: 'm' }, dead ? 'no responses' : 'idle'));
        g.append(s('text', { x: 580, y: 14, class: 'm', 'text-anchor': 'end' }, 'q=' + x.q.length), s('text', { x: 580, y: 30, class: 'm', 'text-anchor': 'end' }, x.served + ' done'));
        g.append(s('rect', { x: 592, y: 12, width: 112, height: 12, rx: 6, fill: 'var(--surface-2)' }), s('rect', { x: 592, y: 12, width: 112 * Math.min(1, x.util), height: 12, rx: 6, fill: x.util > .9 ? 'var(--bad)' : x.util > .6 ? 'var(--warn)' : 'var(--good)' }), s('text', { x: 592, y: 36, class: 'm' }, Math.round(x.util * 100) + '%'));
      });
      stats.p50.set(fmtMs(pct(.5))); const p99 = pct(.99); stats.p99.set(fmtMs(p99)); stats.done.set(lat.length ? servers.reduce((a, x) => a + x.served, 0) : 0); stats.err.set(errs);
      stats.qmax.set(Math.max(...servers.map(x => x.q.length)));
    }
    function sync() { w.rate = rate; w.heavy = heavy; }
    const why = h('div', { class: 'lba-why' });
    function showWhy() { why.textContent = ''; why.append(h('b', {}, WHY[algo][0] + '. '), h('span', {}, WHY[algo][1])); }
    const killBox = h('div', { class: 'lba-kill' });
    CAP.forEach((c, i) => { const b = kit.button('Kill S' + (i + 1), () => { const x = servers[i]; x.alive = !x.alive; if (!x.alive) { errs += x.q.length; x.q = []; } x.flipAt = tick + Math.round(delay * 10); b.textContent = (x.alive ? 'Kill S' : 'Revive S') + (i + 1); b.className = 'sdh-btn ' + (x.alive ? 'sdh-btn-danger' : 'sdh-btn-primary'); draw(); }, { kind: 'danger' }); killBox.append(b); });
    const playBtn = kit.button(running ? 'Pause' : 'Play', () => { running = !running; playBtn.textContent = running ? 'Pause' : 'Play'; if (running) lp.start(); else lp.stop(); });
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; while (acc > 100) { acc -= 100; step(); } draw(); });
    const ctl = kit.panel(
      kit.select('Algorithm', ALGOS, v => { algo = v; showWhy(); }, algo),
      kit.slider('Load (req/tick)', { min: 1, max: 10, step: 0.5, value: rate, onInput: v => { rate = v; sync(); } }),
      kit.slider('Heavy requests', { min: 0, max: 40, value: heavy, fmt: v => v + '%', onInput: v => { heavy = v; sync(); } }),
      kit.slider('Health check delay', { min: 0, max: 5, step: 0.5, value: 1.5, fmt: v => v + ' s', onInput: v => { delay = v; } }),
      kit.toggle('Sticky sessions', v => { sticky = v; sess = {}; }, false));
    delay = 1.5;
    const act = kit.panel(playBtn, kit.button('Step (1 tick)', () => { step(); draw(); }), kit.button('Burst +30 requests', () => { const old = w.rate; w.rate = 30; step(); w.rate = old; draw(); }), kit.button('Reset', () => { seed = 7; reset(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); }));
    const ins = h('p', { class: 'lba-ins' }, 'Pick an algorithm and raise the load: the weak S4 (cap 1) is the canary. Kill a server and compare health check delays. 1 tick = 100 ms.');
    el.append(ins, ctl, act, h('div',{class:'wrap'},svg), h('div', { class: 'lba-stats' }, Object.values(stats)), why, h('div', { class: 'sdh-note' }, 'Server controls (health check delay applies to both kill and revive):'), killBox);
    sync(); showWhy(); reset();
    if (!kit.prefersReducedMotion()) { running = true; playBtn.textContent = 'Pause'; lp.start(); }
    else el.append(h('p', { class: 'sdh-note' }, 'Reduced motion is on: use Step to advance the simulation.'));
  }
});

} catch (e) { console.error('[bundle] load-balancer-algos.js:', e); } })();

/* viz/lsm-vs-btree.js */
;(function(){ try {
/* LSM-tree vs B-tree under the same workload: write amplification, read amplification, space, random IO. */
(function () {
  const LEAF = 8, FANOUT = 8, MEMCAP = 16, L0MAX = 4, CAPS = [64, 256, 1024], KEYSPACE = 400, FP = 0.01;

  function merge(a, b) { const out = []; let i = 0, j = 0; while (i < a.length || j < b.length) { const x = i < a.length ? a[i] : Infinity, y = j < b.length ? b[j] : Infinity; if (x === y) { out.push(x); i++; j++; } else if (x < y) { out.push(x); i++; } else { out.push(y); j++; } } return out; }
  function mergeMany(arrs) { return arrs.reduce((acc, a) => merge(acc, a), []); }

  function makeBTree() {
    const t = { leaves: [[]], userWrites: 0, pagesWritten: 0, randWriteIO: 0, seqWrites: 0, splits: 0, hitIO: 0, gets: 0, lastSplit: -1 };
    t.depth = () => t.leaves.length <= 1 ? 1 : 1 + Math.ceil(Math.log(t.leaves.length) / Math.log(FANOUT));
    t.find = k => { let lo = 0, hi = t.leaves.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t.leaves[m].length && t.leaves[m][0] <= k) lo = m; else hi = m - 1; } return lo; };
    t.put = k => {
      t.userWrites++; t.seqWrites += 1;                 // WAL append (sequential)
      const i = t.find(k), leaf = t.leaves[i]; t.randWriteIO += 2;   // read leaf page + write leaf page (random)
      t.pagesWritten += 1; t.lastSplit = -1;
      const p = leaf.indexOf(k); if (p >= 0) return;
      let lo = 0; while (lo < leaf.length && leaf[lo] < k) lo++; leaf.splice(lo, 0, k);
      if (leaf.length > LEAF) {
        const mid = leaf.length >> 1, right = leaf.splice(mid); t.leaves.splice(i + 1, 0, right);
        t.splits++; t.pagesWritten += 2; t.randWriteIO += 2; t.lastSplit = i;      // new page + parent update
      }
    };
    t.get = k => { if (t.leaves[t.find(k)].includes(k)) { t.gets++; t.hitIO += 1; } };   // internal pages assumed cached: 1 leaf IO
    t.entries = () => t.leaves.reduce((a, l) => a + l.length, 0);
    t.writeAmp = () => t.userWrites ? (t.pagesWritten * LEAF + t.userWrites) / t.userWrites : 0;   // pages rewritten whole + WAL
    t.readAmp = () => t.gets ? t.hitIO / t.gets : 0;
    t.spaceAmp = () => t.entries() ? t.leaves.length * LEAF / t.entries() : 1;
    return t;
  }

  function makeLSM(bloom, rand) {
    const l = { mem: [], l0: [], levels: [[], [], []], userWrites: 0, bytes: 0, flushes: 0, compactions: 0, readIO: 0, gets: 0, hitIO: 0, skips: 0, fps: 0, bloom, rand, event: '', lastCompact: -1 };
    l.put = k => {
      l.userWrites++; l.bytes += 1;                       // WAL
      if (!l.mem.includes(k)) { l.mem.push(k); l.mem.sort((a, b) => a - b); }
      if (l.mem.length >= MEMCAP) l.flush();
    };
    l.flush = () => {
      l.l0.unshift(l.mem.slice()); l.bytes += l.mem.length; l.flushes++; l.event = `flush memtable -> L0 file (${l.mem.length} entries)`; l.mem = []; l.lastCompact = -1;
      if (l.l0.length >= L0MAX) {
        const out = mergeMany(l.l0.concat([l.levels[0]]).reverse()); l.bytes += out.length; l.compactions++;
        l.event = `compact L0 (${l.l0.length} files) + L1 -> L1 rewrote ${out.length} entries`; l.l0 = []; l.levels[0] = out; l.lastCompact = 0;
      }
      for (let i = 0; i < 2; i++) if (l.levels[i].length > CAPS[i]) {
        const out = merge(l.levels[i], l.levels[i + 1]); l.bytes += out.length; l.compactions++;
        l.event = `compact L${i + 1} -> L${i + 2} rewrote ${out.length} entries`; l.levels[i + 1] = out; l.levels[i] = []; l.lastCompact = i + 1;
      }
    };
    const probe = (arr, k) => {                           // returns [found, io]
      const has = arr.includes(k);
      if (l.bloom) { if (!has) { if (l.rand() < FP) { l.fps++; return [false, 1]; } l.skips++; return [false, 0]; } return [true, 1]; }
      return [has, 1];
    };
    l.get = k => {
      let io = 0, found = false;
      if (l.mem.includes(k)) found = true;
      else {
        for (const f of l.l0) { const [fd, i] = probe(f, k); io += i; if (fd) { found = true; break; } }
        if (!found) for (const lv of l.levels) { if (!lv.length) continue; const [fd, i] = probe(lv, k); io += i; if (fd) { found = true; break; } }
      }
      if (found) { l.gets++; l.hitIO += io; }
    };
    l.stored = () => l.mem.length + l.l0.reduce((a, f) => a + f.length, 0) + l.levels.reduce((a, v) => a + v.length, 0);
    l.distinct = () => new Set([].concat(l.mem, ...l.l0, ...l.levels)).size;
    l.writeAmp = () => l.userWrites ? l.bytes / l.userWrites : 0;
    l.readAmp = () => l.gets ? l.hitIO / l.gets : 0;
    l.spaceAmp = () => l.distinct() ? l.stored() / l.distinct() : 1;
    return l;
  }

  SDH.registerViz('lsm-vs-btree', {
    title: 'LSM-tree vs B-tree',
    description: 'Run the same read/write mix against a B-tree and an LSM-tree and compare write amplification, read amplification, space and random IO.',
    learn: [
      'The B-tree does in-place updates: every write is a random IO that rewrites a whole page (and sometimes splits it), so write amplification is high on write-heavy loads.',
      'The LSM-tree turns writes into sequential appends (WAL, memtable flush) and pays later through compaction rewrites; reads must check several files, which Bloom filters mostly skip.',
      'Slide toward read-heavy and the B-tree wins on read amplification; slide toward write-heavy and the LSM wins on random IO. Turn Bloom filters off to see LSM read amplification grow.',
    ],
    _test: { makeBTree, makeLSM, merge },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-lb-css')) {
        document.head.appendChild(h('style', { id: 'v-lb-css' }, `
        .v-lb .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px}
        .v-lb .card{border:1px solid var(--border);border-radius:10px;background:var(--surface-2);padding:10px;min-width:0}
        .v-lb .card h3{margin:0 0 6px;font-size:14px}
        .v-lb .lvl{display:grid;grid-template-columns:70px 1fr 56px;gap:6px;align-items:center;font:11px var(--mono);color:var(--muted);margin:4px 0}
        .v-lb .trk{background:var(--surface);height:16px;border-radius:4px;overflow:hidden;display:flex;gap:2px}
        .v-lb .trk i{display:block;height:100%;background:var(--accent);transition:width .2s}
        .v-lb .trk i.f{background:var(--accent-2);flex:1 1 0}
        .v-lb .flash i{background:var(--warn)}
        .v-lb table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}
        .v-lb th,.v-lb td{padding:5px 8px;border-bottom:1px solid var(--border);text-align:right;font-variant-numeric:tabular-nums}
        .v-lb th:first-child,.v-lb td:first-child{text-align:left;color:var(--muted)} .v-lb th{font-size:12px}
        .v-lb td.win{color:var(--good);font-weight:700}
        .v-lb .ev{font:12px var(--mono);color:var(--muted);min-height:1.4em}`));
      }
      el.classList.add('v-lb');
      let seed = 3, rand = kit.rng(seed), wpct = 70, bloom = true, bt, lsm, ops = 0, timer = kit.loop(() => { }), playing = false, acc = 0;
      const reset0 = () => { rand = kit.rng(seed); bt = makeBTree(); lsm = makeLSM(bloom, kit.rng(seed + 99)); ops = 0; };
      reset0();
      const key = () => Math.floor(rand() * KEYSPACE);
      const runOps = n => {
        for (let i = 0; i < n; i++) { const k = key(); if (rand() * 100 < wpct) { bt.put(k); lsm.put(k); } else { bt.get(k); lsm.get(k); } ops++; }
        render();
      };
      const sW = kit.slider('Write share', { min: 0, max: 100, step: 5, value: wpct, fmt: v => v + '% writes', onInput: v => { wpct = v; render(); } });
      const bloomT = kit.toggle('Bloom filters on SSTables', v => { bloom = v; lsm.bloom = v; render(); }, true);
      const b1 = kit.button('Run 50 ops', () => runOps(50), { kind: 'primary' }), b2 = kit.button('Run 500 ops', () => runOps(500));
      const bPlay = kit.button('Play', () => { if (playing) { playing = false; timer.stop(); bPlay.textContent = 'Play'; } else { playing = true; timer.start(); bPlay.textContent = 'Pause'; } });
      const loop = kit.loop(dt => { if (!el.isConnected) { loop.stop(); return; } acc += dt; if (acc > 120) { acc = 0; runOps(10); } });
      timer = loop;
      const bRnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; reset0(); runOps(300); });
      const bReset = kit.button('Reset', () => { seed = 3; wpct = 70; sW.set(70); reset0(); runOps(300); });
      const pnl = [sW, bloomT, b1, b2];
      if (!kit.prefersReducedMotion()) pnl.push(bPlay);
      pnl.push(bRnd, bReset);

      const btSvg = kit.svg(320, 100, { 'aria-label': 'B-tree leaf pages' }), btEv = h('div', { class: 'ev' });
      const lsmBox = h('div'), lsmEv = h('div', { class: 'ev' });
      const tbody = h('tbody');
      const table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Metric'), h('th', {}, 'B-tree'), h('th', {}, 'LSM-tree'))), tbody);
      const note = h('div', { class: 'sdh-note' });

      function render() {
        // B-tree pages
        btSvg.textContent = '';
        const cols = 28, pw = 320 / cols;
        bt.leaves.forEach((lf, i) => {
          const x = (i % cols) * pw, y = 4 + Math.floor(i / cols) * 22, fill = lf.length / LEAF;
          btSvg.append(s('rect', { x: x + 1, y, width: pw - 2, height: 18, rx: 2, fill: 'var(--surface)', stroke: i === bt.lastSplit ? 'var(--warn)' : 'var(--border)' }),
            s('rect', { x: x + 1, y: y + 18 * (1 - fill), width: pw - 2, height: 18 * fill, rx: 2, fill: i === bt.lastSplit || i === bt.lastSplit + 1 ? 'var(--warn)' : 'var(--accent)' }));
        });
        btEv.textContent = `${bt.leaves.length} leaf pages (8 slots each), tree depth ${bt.depth()}, ${bt.splits} page splits. Bar height = page fill.` ;
        // LSM
        lsmBox.textContent = '';
        const bar = (label, frac, text, flash, pieces) => lsmBox.append(h('div', { class: 'lvl' }, h('span', {}, label), h('div', { class: 'trk' + (flash ? ' flash' : '') }, pieces || h('i', { style: { width: Math.min(100, frac * 100) + '%' } })), h('span', {}, text)));
        bar('memtable', lsm.mem.length / MEMCAP, lsm.mem.length + '/' + MEMCAP);
        bar('L0 files', 0, lsm.l0.length + '/' + L0MAX, false, lsm.l0.map(() => h('i', { class: 'f' })));
        lsm.levels.forEach((lv, i) => bar('L' + (i + 1), lv.length / CAPS[i], lv.length + '/' + CAPS[i], lsm.lastCompact === i));
        lsmEv.textContent = (lsm.event || 'no flush yet') + ` | ${lsm.flushes} flushes, ${lsm.compactions} compactions`;
        // table
        const gets = bt.gets, rows = [
          ['Write amplification', bt.writeAmp().toFixed(1) + 'x', lsm.writeAmp().toFixed(1) + 'x', lsm.writeAmp() < bt.writeAmp() ? 1 : 0],
          ['Read amplification (IOs per successful get)', bt.readAmp().toFixed(2), lsm.readAmp().toFixed(2), lsm.readAmp() < bt.readAmp() - 0.005 ? 1 : (bt.readAmp() < lsm.readAmp() - 0.005 ? 0 : -1)],
          ['Random write IOs', bt.randWriteIO, 0, 1],
          ['Sequential writes (entries)', bt.seqWrites, lsm.bytes, -1],
          ['Space amplification', bt.spaceAmp().toFixed(2) + 'x', lsm.spaceAmp().toFixed(2) + 'x', lsm.spaceAmp() < bt.spaceAmp() ? 1 : 0],
          ['Bloom filter skips / false positives', '-', lsm.bloom ? lsm.skips + ' / ' + lsm.fps : 'off', -1],
        ];
        tbody.textContent = '';
        for (const [m, a, b, w] of rows) tbody.append(h('tr', {}, h('td', {}, m), h('td', { class: w === 0 ? 'win' : '' }, a), h('td', { class: w === 1 ? 'win' : '' }, b)));
        note.textContent = `${ops} operations so far (${gets} found-key reads, ${bt.userWrites} writes). Green = better for that metric. Write amplification = bytes written to disk per byte the user wrote.`;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Drag the write share, run operations, and compare the two engines. Green marks the winner per metric.'),
        kit.panel(...pnl),
        h('div', { class: 'two' },
          h('div', { class: 'card' }, h('h3', {}, 'B-tree (in-place pages)'), btSvg, btEv),
          h('div', { class: 'card' }, h('h3', {}, 'LSM-tree (memtable + leveled SSTables)'), lsmBox, lsmEv)),
        table, note);
      runOps(300);
    },
  });
})();

} catch (e) { console.error('[bundle] lsm-vs-btree.js:', e); } })();

/* viz/pubsub-fanout.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] pubsub-fanout.js:', e); } })();

/* viz/quorum-rw.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] quorum-rw.js:', e); } })();

/* viz/raft-election.js */
;(function(){ try {
/* Raft leader election and log replication on 5 nodes, with step-through. */
(function () {
  const TICK = 10, LAT = 30, HB = 50, N = 5, MAJ = 3;

  function makeSim(rand, randomized) {
    const sim = { t: 0, nodes: [], msgs: [], events: [], randomized, rand, cmdN: 0, partitionNote: '' };
    const timeout = () => sim.randomized ? 150 + Math.floor(sim.rand() * 150) : 200;
    sim.resetTimeout = n => { n.elapsed = 0; n.timeout = timeout(); };
    for (let i = 0; i < N; i++) { const n = { id: i, role: 'follower', term: 0, votedFor: -1, log: [], commit: 0, alive: true, group: 0, elapsed: 0, timeout: 0, hb: 0, votes: new Set(), next: [], match: [] }; sim.nodes.push(n); sim.resetTimeout(n); }
    const nm = i => 'N' + (i + 1);
    const ev = (text, kind) => sim.events.push({ t: sim.t, text, kind: kind || '' });
    const can = (a, b) => sim.nodes[a].alive && sim.nodes[b].alive && sim.nodes[a].group === sim.nodes[b].group;
    const send = (from, to, type, p) => { if (can(from, to)) sim.msgs.push({ from, to, type, p, sent: sim.t, arrive: sim.t + LAT }); };
    const last = n => n.log.length;
    const lastTerm = n => n.log.length ? n.log[n.log.length - 1].term : 0;
    const toFollower = (n, term) => { if (term > n.term) { n.term = term; n.votedFor = -1; } if (n.role !== 'follower') ev(`${nm(n.id)} steps down to follower (term ${n.term})`, 'warn'); n.role = 'follower'; };

    function startElection(n) {
      n.term++; n.role = 'candidate'; n.votedFor = n.id; n.votes = new Set([n.id]); sim.resetTimeout(n);
      ev(`${nm(n.id)} election timeout: becomes candidate for term ${n.term}, votes for itself`, 'warn');
      for (let j = 0; j < N; j++) if (j !== n.id) send(n.id, j, 'RV', { term: n.term, cand: n.id, lastIdx: last(n), lastTerm: lastTerm(n) });
    }
    function sendAppend(n, j) {
      const prev = n.next[j] - 1;
      send(n.id, j, 'AE', { term: n.term, leader: n.id, prevIdx: prev, prevTerm: prev > 0 ? n.log[prev - 1].term : 0, entries: n.log.slice(prev), commit: n.commit });
    }
    function becomeLeader(n) {
      n.role = 'leader'; n.hb = 0; n.next = Array(N).fill(last(n) + 1); n.match = Array(N).fill(0); n.match[n.id] = last(n);
      ev(`${nm(n.id)} wins election with ${n.votes.size} votes: LEADER of term ${n.term}`, 'good');
      for (let j = 0; j < N; j++) if (j !== n.id) sendAppend(n, j);
    }
    function advanceCommit(n) {
      for (let k = last(n); k > n.commit; k--) {
        if (n.log[k - 1].term !== n.term) break;
        if (n.match.filter(m => m >= k).length >= MAJ) { n.commit = k; ev(`${nm(n.id)} commits index ${k} (${n.log[k - 1].cmd}): replicated on a majority`, 'good'); break; }
      }
    }
    function handle(m) {
      const n = sim.nodes[m.to], p = m.p;
      if (m.type === 'RV') {
        if (p.term > n.term) toFollower(n, p.term);
        const upToDate = p.lastTerm > lastTerm(n) || (p.lastTerm === lastTerm(n) && p.lastIdx >= last(n));
        const grant = p.term >= n.term && (n.votedFor === -1 || n.votedFor === p.cand) && upToDate;
        if (grant) { n.votedFor = p.cand; sim.resetTimeout(n); ev(`${nm(n.id)} grants vote to ${nm(p.cand)} (term ${p.term})`); }
        else ev(`${nm(n.id)} denies vote to ${nm(p.cand)}: ` + (p.term < n.term ? 'stale term' : !upToDate ? 'candidate log is behind' : `already voted for ${nm(n.votedFor)} this term`), 'bad');
        send(n.id, m.from, 'RVR', { term: n.term, granted: grant });
      } else if (m.type === 'RVR') {
        if (p.term > n.term) return toFollower(n, p.term);
        if (n.role === 'candidate' && p.term === n.term && p.granted) { n.votes.add(m.from); if (n.votes.size >= MAJ) becomeLeader(n); }
      } else if (m.type === 'AE') {
        if (p.term < n.term) return send(n.id, m.from, 'AER', { term: n.term, ok: false, match: 0 });
        if (p.term > n.term || n.role !== 'follower') toFollower(n, p.term);
        sim.resetTimeout(n);
        const okPrev = p.prevIdx === 0 || (n.log[p.prevIdx - 1] && n.log[p.prevIdx - 1].term === p.prevTerm);
        if (!okPrev) return send(n.id, m.from, 'AER', { term: n.term, ok: false, match: 0 });
        let idx = p.prevIdx;
        for (const e of p.entries) { idx++; if (n.log[idx - 1] && n.log[idx - 1].term !== e.term) n.log.length = idx - 1; if (!n.log[idx - 1]) n.log.push({ term: e.term, cmd: e.cmd }); }
        if (p.commit > n.commit) n.commit = Math.min(p.commit, idx);
        send(n.id, m.from, 'AER', { term: n.term, ok: true, match: idx });
      } else if (m.type === 'AER') {
        if (p.term > n.term) return toFollower(n, p.term);
        if (n.role !== 'leader' || p.term !== n.term) return;
        if (p.ok) { n.match[m.from] = Math.max(n.match[m.from], p.match); n.next[m.from] = n.match[m.from] + 1; advanceCommit(n); }
        else n.next[m.from] = Math.max(1, n.next[m.from] - 1);
      }
    }
    sim.tick = () => {
      sim.t += TICK;
      const due = sim.msgs.filter(m => m.arrive <= sim.t); sim.msgs = sim.msgs.filter(m => m.arrive > sim.t);
      for (const m of due) { if (can(m.from, m.to) || (sim.nodes[m.to].alive && sim.nodes[m.from].group === sim.nodes[m.to].group)) handle(m); }
      for (const n of sim.nodes) {
        if (!n.alive) continue;
        if (n.role === 'leader') { n.hb += TICK; if (n.hb >= HB) { n.hb = 0; for (let j = 0; j < N; j++) if (j !== n.id) sendAppend(n, j); } }
        else { n.elapsed += TICK; if (n.elapsed >= n.timeout) startElection(n); }
      }
    };
    sim.leader = () => { const ls = sim.nodes.filter(n => n.alive && n.role === 'leader').sort((a, b) => b.term - a.term); return ls[0] || null; };
    sim.write = (target) => {
      const n = target == null ? sim.leader() : sim.nodes[target];
      if (!n || !n.alive) { ev(target == null ? 'Client write failed: no leader available' : `Client write failed: ${nm(target)} is down`, 'bad'); return false; }
      if (n.role !== 'leader') { const lead = sim.leader(); ev(`${nm(n.id)} is not the leader` + (lead ? `; client is redirected to ${nm(lead.id)}` : '; no leader known'), 'warn'); return false; }
      const cmd = 'x=' + (++sim.cmdN); n.log.push({ term: n.term, cmd }); n.match[n.id] = last(n);
      ev(`Client write ${cmd} appended to ${nm(n.id)}'s log (index ${last(n)}), not yet committed`);
      for (let j = 0; j < N; j++) if (j !== n.id) sendAppend(n, j);
      return true;
    };
    sim.kill = i => { const n = sim.nodes[i]; if (n.alive) { n.alive = false; sim.msgs = sim.msgs.filter(m => m.from !== i && m.to !== i); ev(`${nm(i)} CRASHED`, 'bad'); } };
    sim.revive = i => { const n = sim.nodes[i]; if (!n.alive) { n.alive = true; n.role = 'follower'; sim.resetTimeout(n); ev(`${nm(i)} restarted as follower (keeps its term and log)`, 'good'); } };
    sim.setPartition = mode => {
      const lead = sim.leader();
      sim.nodes.forEach(n => { n.group = 0; });
      if (mode === 'split') { sim.nodes[0].group = 1; sim.nodes[1].group = 1; sim.partitionNote = 'Partition: {N1,N2} | {N3,N4,N5}'; ev('NETWORK PARTITION {N1,N2} | {N3,N4,N5}', 'bad'); }
      else if (mode === 'leader' && lead) { lead.group = 1; sim.partitionNote = `Partition: leader ${nm(lead.id)} isolated`; ev(`NETWORK PARTITION isolates leader ${nm(lead.id)}`, 'bad'); }
      else { sim.partitionNote = ''; ev(mode === 'none' ? 'Partition healed' : 'No leader to isolate', mode === 'none' ? 'good' : 'warn'); }
      sim.msgs = sim.msgs.filter(m => sim.nodes[m.from].group === sim.nodes[m.to].group);
    };
    return sim;
  }

  SDH.registerViz('raft-election', {
    title: 'Raft leader election and log replication',
    description: 'Five Raft nodes with randomized election timeouts. Kill the leader, partition the network, force split votes, and watch a log entry commit once a majority has it.',
    learn: [
      'A follower that hears no heartbeat before its randomized timeout becomes a candidate, increments the term, and needs votes from a majority (3 of 5) to lead.',
      'Turn off randomized timeouts: all nodes time out together, split the vote, and retry forever. Randomness is what breaks the tie.',
      'An entry is committed only when stored on a majority. A leader cut off in a minority partition can accept writes but never commit them; the majority elects a new leader with a higher term.',
    ],
    _test: { makeSim },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-rf-css')) {
        document.head.appendChild(h('style', { id: 'v-rf-css' }, `
        .v-rf .logs{display:grid;gap:4px;margin:8px 0;font:11px var(--mono)}
        .v-rf .lr{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
        .v-rf .lr b{min-width:24px;color:var(--muted)} .v-rf .lr b.dead{color:var(--bad)}
        .v-rf .ce{padding:1px 5px;border:1px dashed var(--muted);border-radius:4px;color:var(--text)}
        .v-rf .ce.c{border:1px solid var(--good);background:var(--surface-2)}
        .v-rf .ce.t1{box-shadow:inset 0 -3px 0 var(--accent)} .v-rf .ce.t2{box-shadow:inset 0 -3px 0 var(--accent-2)} .v-rf .ce.t3{box-shadow:inset 0 -3px 0 var(--warn)}
        .v-rf .ce.t4{box-shadow:inset 0 -3px 0 var(--good)} .v-rf .ce.t5{box-shadow:inset 0 -3px 0 var(--bad)}
        .v-rf .cols{display:flex;flex-direction:column;gap:8px} .v-rf .cols>div:first-child{max-width:760px;margin:0 auto;width:100%}
        .v-rf .sdh-log{max-height:none}`));
      }
      el.classList.add('v-rf');
      let seed = 4, randomized = true, sim, playing = false, acc = 0, partSel = 'none', writeVia = 'leader', nodeSel = '1';
      const lg = kit.log(9);
      const init = (warm) => {
        sim = makeSim(kit.rng(seed), randomized); seen = 0; lg.clear();
        if (warm) { for (let i = 0; i < 200 && !sim.leader(); i++) { sim.tick(); } for (let i = 0; i < 6; i++) sim.tick(); flushEvents(); }
        render();
      };
      let seen = 0;
      function flushEvents() { for (; seen < (sim ? sim.events.length : 0); seen++) { const e = sim.events[seen]; lg.add(`t=${e.t}  ${e.text}`, e.kind); } }
      const tick = n => { for (let i = 0; i < n; i++) sim.tick(); flushEvents(); render(); };
      const nextEvent = () => { const before = sim.events.length; for (let i = 0; i < 300 && sim.events.length === before; i++) sim.tick(); flushEvents(); render(); };

      const bTick = kit.button('Step 10ms', () => tick(1)), bNext = kit.button('Next event', nextEvent, { kind: 'primary' });
      const bPlay = kit.button('Play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Play'; if (playing) loop.start(); else loop.stop(); });
      const loop = kit.loop(dt => { if (!el.isConnected) { loop.stop(); return; } acc += dt; while (acc >= 40) { acc -= 40; sim.tick(); } flushEvents(); render(); });
      const rndT = kit.toggle('Randomized election timeouts (150-300ms)', v => { randomized = v; sim.randomized = v; if (!v) sim.nodes.forEach(n => { n.timeout = 200; }); render(); }, true);
      const partS = kit.select('Network', [['none', 'Healthy'], ['split', 'Split {N1,N2} | {N3,N4,N5}'], ['leader', 'Isolate current leader']], v => { partSel = v; sim.setPartition(v); flushEvents(); render(); }, 'none');
      const nodeS = kit.select('Node', [1, 2, 3, 4, 5].map(i => [String(i), 'N' + i]), v => { nodeSel = v; }, '1');
      const bKillLead = kit.button('Kill leader', () => { const l = sim.leader(); if (l) sim.kill(l.id); else sim.events.push({ t: sim.t, text: 'No leader to kill', kind: 'warn' }); flushEvents(); render(); }, { kind: 'danger' });
      const bToggle = kit.button('Kill / revive node', () => { const i = +nodeSel - 1; if (sim.nodes[i].alive) sim.kill(i); else sim.revive(i); flushEvents(); render(); });
      const viaS = kit.select('Client writes via', [['leader', 'Current leader'], ...[1, 2, 3, 4, 5].map(i => [String(i), 'N' + i])], v => { writeVia = v; }, 'leader');
      const bWrite = kit.button('Client write', () => { sim.write(writeVia === 'leader' ? null : +writeVia - 1); flushEvents(); render(); });
      const bRnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; init(true); }), bReset = kit.button('Reset', () => { seed = 4; partSel = 'none'; partS.querySelector('select').value = 'none'; init(true); });
      const pan1 = [bTick, bNext]; if (!kit.prefersReducedMotion()) pan1.push(bPlay); pan1.push(rndT);

      const svg = kit.svg(640, 340, { 'aria-label': 'Five Raft nodes with messages' }), logsEl = h('div', { class: 'logs' }), note = h('div', { class: 'sdh-note', 'aria-live': 'polite' });
      const pos = Array.from({ length: N }, (_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / N; return { x: 320 + 190 * Math.cos(a), y: 170 + 118 * Math.sin(a) }; });
      const roleColor = n => !n.alive ? 'var(--bad)' : n.role === 'leader' ? 'var(--good)' : n.role === 'candidate' ? 'var(--warn)' : 'var(--accent)';
      function render() {
        svg.textContent = '';
        const msgColor = { RV: 'var(--accent-2)', RVR: 'var(--good)', AE: 'var(--accent)', AER: 'var(--muted)' }, msgLetter = { RV: '?', RVR: 'v', AE: 'A', AER: 'a' };
        for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
          const cut = sim.nodes[i].group !== sim.nodes[j].group;
          svg.append(s('line', { x1: pos[i].x, y1: pos[i].y, x2: pos[j].x, y2: pos[j].y, stroke: cut ? 'var(--bad)' : 'var(--border)', 'stroke-width': 1, 'stroke-dasharray': cut ? '3 5' : null, opacity: cut ? .6 : .6 }));
        }
        sim.nodes.forEach(n => {
          const { x, y } = pos[n.id], c = roleColor(n), r = 36;
          if (n.role !== 'leader' && n.alive) {
            const f = Math.min(1, n.elapsed / n.timeout), a = f * Math.PI * 2 - Math.PI / 2, x1 = x + (r + 5) * Math.cos(a), y1 = y + (r + 5) * Math.sin(a);
            svg.append(s('circle', { cx: x, cy: y, r: r + 5, fill: 'none', stroke: 'var(--surface-2)', 'stroke-width': 4 }));
            if (f > 0.01) svg.append(s('path', { d: `M${x} ${y - r - 5}A${r + 5} ${r + 5} 0 ${f > 0.5 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`, fill: 'none', stroke: f > .8 ? 'var(--warn)' : 'var(--muted)', 'stroke-width': 4 }));
          }
          svg.append(s('circle', { cx: x, cy: y, r, fill: 'var(--node-fill)', stroke: c, 'stroke-width': n.role === 'leader' ? 4 : 2.5, 'stroke-dasharray': n.alive ? null : '4 4' }),
            s('text', { x, y: y - 8, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, 'N' + (n.id + 1) + (n.group ? ' (B)' : '')),
            s('text', { x, y: y + 7, 'text-anchor': 'middle', 'font-size': 11, fill: c }, n.alive ? n.role : 'DOWN'),
            s('text', { x, y: y + 21, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, n.alive ? 'term ' + n.term : ''),
            s('text', { x, y: y + r + 17, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, n.alive && n.votedFor >= 0 ? 'voted N' + (n.votedFor + 1) : ''));
        });
        for (const m of sim.msgs) {
          const f = Math.min(1, (sim.t - m.sent) / (m.arrive - m.sent)), a = pos[m.from], b = pos[m.to], x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
          const col = m.type === 'RVR' && !m.p.granted ? 'var(--bad)' : msgColor[m.type];
          svg.append(s('circle', { cx: x, cy: y, r: 7, fill: col }), s('text', { x, y: y + 3.5, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: 'var(--bg)' }, msgLetter[m.type]));
        }
        svg.append(s('text', { x: 6, y: 14, 'font-size': 11, fill: 'var(--muted)' }, `t = ${sim.t}ms`), s('text', { x: 6, y: 332, 'font-size': 10, fill: 'var(--muted)' }, '? vote request   v vote reply   A append/heartbeat   a ack   ring = election timer'));
        logsEl.textContent = '';
        sim.nodes.forEach(n => logsEl.append(h('div', { class: 'lr' }, h('b', { class: n.alive ? '' : 'dead' }, 'N' + (n.id + 1)),
          n.log.length ? n.log.map((e, i) => h('span', { class: 'ce t' + Math.min(5, e.term) + (i < n.commit ? ' c' : ''), title: `index ${i + 1}, term ${e.term}, ${i < n.commit ? 'committed' : 'uncommitted'}` }, `${e.cmd}@${e.term}`)) : h('span', { style: { color: 'var(--muted)' } }, '(empty log)'),
          n.alive && n.role === 'leader' ? h('span', { style: { color: 'var(--good)' } }, ' commit=' + n.commit) : '')));
        const l = sim.leader();
        note.textContent = (l ? `Leader: N${l.id + 1} (term ${l.term}). ` : 'No leader right now. ') + (sim.partitionNote ? sim.partitionNote + '. ' : '') + (randomized ? '' : 'Timeouts are identical, expect split votes. ') + 'Solid-border log cells are committed, dashed are not; underline colour = term.';
        bKillLead.disabled = !l;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Press Next event to step through Raft, then kill the leader, partition the network, or switch off randomized timeouts.'),
        kit.panel(...pan1), kit.panel(partS, bKillLead, nodeS, bToggle), kit.panel(viaS, bWrite, bRnd, bReset), note,
        h('div', { class: 'cols' }, h('div', {}, svg), h('div', {}, logsEl, lg)));
      init(true);
    },
  });
})();

} catch (e) { console.error('[bundle] raft-election.js:', e); } })();

/* viz/rate-limiter-algos.js */
;(function(){ try {
/* Rate limiter algorithms side by side. */
SDH.registerViz('rate-limiter-algos', {
  title: 'Rate limiter algorithms side by side',
  description: 'The same request stream hits five limiters. Burst it, attack the window boundary, change the limit, and compare accepted vs rejected traffic and memory cost.',
  learn: [
    'Fixed window resets its counter at the boundary, so an attacker can send a full quota just before and just after it and get nearly 2x the limit through in one second (watch the "peak in any 1 s" stat turn red).',
    'Sliding window log is exact but stores a timestamp per request (memory grows with the limit); sliding window counter approximates it with two counters.',
    'Token bucket allows a burst up to the bucket size then settles to the refill rate; leaky bucket smooths output to a constant rate and drops overflow.',
    'Token and leaky buckets can pass bucket size + refill in one second by design (a controlled burst); only the fixed window flaw is accidental. Memory and precision are the trade: 1 counter (fixed) vs 2 numbers (token bucket) vs N timestamps (log).'
  ],
  mount(el, kit) {
    const { h, s } = kit;
    if (!document.getElementById('rla-css')) document.head.appendChild(h('style', { id: 'rla-css' }, `
.rla .rla-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.rla svg text{fill:var(--text);font-size:11px}.rla svg text.m{fill:var(--muted)}
.rla .wrap{overflow-x:auto}.rla .wrap svg{min-width:600px}
.rla .rla-note{font-size:13px;color:var(--muted);margin:6px 0}
.rla .rla-leg{display:flex;gap:14px;font-size:12px;color:var(--muted);margin:4px 0;flex-wrap:wrap}
.rla .rla-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}`));
    el.classList.add('rla');
    let seed = 11, rnd, now, limit = 5, bucket = 5, rate = 4, speed = 1, running = false, pending, acc = 0;
    const SPAN = 10000, STEP = 50, WIN = 1000;
    const mk = {
      token: { name: 'Token bucket', mem: () => '2 numbers (16 B)', make() { let tk = bucket, last = 0; return { allow(t) { tk = Math.min(bucket, tk + (t - last) * limit / WIN); last = t; if (tk >= 1) { tk--; return true; } return false; }, gauge: t => 'tokens ' + Math.min(bucket, tk + (t - last) * limit / WIN).toFixed(1) + '/' + bucket }; } },
      leaky: { name: 'Leaky bucket', mem: () => 'queue len + ts (16 B)', make() { let lv = 0, last = 0; return { allow(t) { lv = Math.max(0, lv - (t - last) * limit / WIN); last = t; if (lv + 1 <= bucket) { lv++; return true; } return false; }, gauge: t => 'queue ' + Math.max(0, lv - (t - last) * limit / WIN).toFixed(1) + '/' + bucket }; } },
      fixed: { name: 'Fixed window', mem: () => '1 counter (8 B)', make() { let w = -1, c = 0; return { allow(t) { const k = Math.floor(t / WIN); if (k !== w) { w = k; c = 0; } if (c < limit) { c++; return true; } return false; }, gauge: t => 'count ' + (Math.floor(t / WIN) === w ? c : 0) + '/' + limit }; } },
      log: { name: 'Sliding window log', mem: null, make() { const L = []; return { allow(t) { while (L.length && L[0] <= t - WIN) L.shift(); if (L.length < limit) { L.push(t); return true; } return false; }, gauge: t => 'log ' + L.filter(x => x > t - WIN).length + '/' + limit, size: () => L.length }; } },
      slide: { name: 'Sliding window counter', mem: () => '2 counters (16 B)', make() { let w = -1, cur = 0, prev = 0; const roll = t => { const k = Math.floor(t / WIN); if (k !== w) { prev = (k === w + 1) ? cur : 0; cur = 0; w = k; } }; const est = t => prev * (1 - (t % WIN) / WIN) + cur; return { allow(t) { roll(t); if (est(t) + 1 <= limit) { cur++; return true; } return false; }, gauge: t => { roll(t); return 'estimate ' + est(t).toFixed(1) + '/' + limit; } }; } }
    };
    const keys = Object.keys(mk);
    let lims, ev, inc;
    function reset() { rnd = kit.rng(seed); now = 0; pending = []; lims = {}; ev = {}; inc = []; keys.forEach(k => { lims[k] = mk[k].make(); ev[k] = []; }); for (let i = 0; i < 80; i++) tick(); draw(); }
    function rebuild() { // limit/bucket changed: restart limiter state but keep history
      keys.forEach(k => { lims[k] = mk[k].make(); });
    }
    const poisson = L => { const e = Math.exp(-L); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > e); return k - 1; };
    function tick() {
      now += STEP;
      const n = poisson(rate * STEP / 1000); for (let i = 0; i < n; i++) pending.push(now - rnd() * STEP);
      pending.sort((a, b) => a - b);
      while (pending.length && pending[0] <= now) { const t = pending.shift(); inc.push(t); keys.forEach(k => ev[k].push({ t, ok: lims[k].allow(t) })); }
      const cut = now - 30000; if (inc.length && inc[0] < cut) { inc = inc.filter(x => x >= cut); keys.forEach(k => { ev[k] = ev[k].filter(e => e.t >= cut); }); }
    }
    function burst(n, spread, at) { const t0 = at == null ? now + 20 : at; for (let i = 0; i < n; i++) pending.push(t0 + (i / n) * spread); }
    function attack() { const b = (Math.floor(now / WIN) + 1) * WIN + (now % WIN > 700 ? WIN : 0); burst(limit, 300, b - 320); burst(limit, 300, b + 20); }
    function peak(k) { const a = ev[k].filter(e => e.ok && e.t > now - 20000).map(e => e.t); let best = 0, j = 0; for (let i = 0; i < a.length; i++) { while (a[i] - a[j] >= WIN) j++; best = Math.max(best, i - j + 1); } return best; }
    const W = 720, RH = 66, X0 = 150, X1 = 700, H = 60 + keys.length * RH;
    const svg = kit.svg(W, H, { 'aria-label': 'Timeline of allowed and rejected requests for each limiter' });
    const dyn = s('g'); svg.append(dyn);
    const xOf = t => X0 + (t - (now - SPAN)) / SPAN * (X1 - X0);
    function draw() {
      dyn.textContent = '';
      dyn.append(s('text', { x: 8, y: 16, class: 'm' }, 'limiter'), s('text', { x: X0, y: 16, class: 'm' }, 'last 10 s  (tall green = allowed, short red = rejected, dashed = 1 s window edges)'));
      // incoming row
      dyn.append(s('text', { x: 8, y: 40, style: 'font-weight:600' }, 'Incoming'));
      inc.filter(t => t > now - SPAN).forEach(t => dyn.append(s('rect', { x: xOf(t) - 1, y: 28, width: 2, height: 16, fill: 'var(--muted)' })));
      keys.forEach((k, i) => {
        const y = 56 + i * RH, m = mk[k], pk = peak(k), lm = lims[k];
        dyn.append(s('rect', { x: 2, y, width: W - 4, height: RH - 6, rx: 8, fill: 'var(--node-fill)', stroke: pk > limit ? 'var(--bad)' : 'var(--border)' }));
        dyn.append(s('text', { x: 10, y: y + 16, style: 'font-weight:600' }, m.name));
        const mem = k === 'log' ? (lm.size() * 8) + ' B (' + lm.size() + ' timestamps)' : m.mem();
        dyn.append(s('text', { x: 10, y: y + 30, class: 'm' }, mem), s('text', { x: 10, y: y + 43, class: 'm' }, lm.gauge(now)));
        for (let b = Math.ceil((now - SPAN) / WIN); b * WIN <= now; b++) dyn.append(s('line', { x1: xOf(b * WIN), x2: xOf(b * WIN), y1: y + 3, y2: y + RH - 9, stroke: 'var(--border)', 'stroke-dasharray': '3 3' }));
        ev[k].filter(e => e.t > now - SPAN).forEach(e => dyn.append(e.ok ? s('rect', { x: xOf(e.t) - 1.5, y: y + 8, width: 3, height: 34, fill: 'var(--good)' }) : s('rect', { x: xOf(e.t) - 1.5, y: y + 28, width: 3, height: 14, fill: 'var(--bad)' })));
        dyn.append(s('text', { x: 10, y: y + 57, style: 'font-weight:600;fill:' + (pk > limit ? 'var(--bad)' : 'var(--good)') }, 'peak in 1 s: ' + pk + ' (limit ' + limit + ')'));
      });
      tot.textContent = keys.map(k => mk[k].name + ': ' + ev[k].filter(e => e.ok).length + ' ok / ' + ev[k].filter(e => !e.ok).length + ' rejected').join('   |   ');
    }
    const tot = h('div', { class: 'rla-note', style: { fontFamily: 'var(--mono)', fontSize: '11px' } });
    const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt * speed; while (acc >= STEP) { acc -= STEP; tick(); } draw(); });
    const play = kit.button('Pause', () => { running = !running; play.textContent = running ? 'Pause' : 'Play'; running ? lp.start() : lp.stop(); });
    const sl = (l, o) => kit.slider(l, o);
    el.append(
      h('p', { class: 'rla-ins' }, 'Press "Boundary attack" and compare rows: fixed window lets about 2x the limit through; sliding windows and buckets do not. Click Burst for a sudden spike.'),
      kit.panel(sl('Limit (req/s)', { min: 2, max: 12, value: limit, onInput: v => { limit = v; if (bucket < 1) bucket = v; rebuild(); } }),
        sl('Bucket size', { min: 1, max: 20, value: bucket, onInput: v => { bucket = v; rebuild(); } }),
        sl('Traffic (req/s)', { min: 0, max: 20, value: rate, onInput: v => { rate = v; } }),
        sl('Speed', { min: 0.25, max: 3, step: 0.25, value: speed, fmt: v => v + 'x', onInput: v => { speed = v; } })),
      kit.panel(play, kit.button('Step 250 ms', () => { for (let i = 0; i < 5; i++) tick(); draw(); }), kit.button('Step 1 s', () => { for (let i = 0; i < 20; i++) tick(); draw(); }),
        kit.button('Burst x20', () => { burst(20, 150); if (!running) { for (let i = 0; i < 4; i++) tick(); draw(); } }, { kind: 'primary' }),
        kit.button('Boundary attack', () => { attack(); if (!running) { for (let i = 0; i < 16; i++) tick(); draw(); } }, { kind: 'danger' }),
        kit.button('Reset', () => { seed = 11; reset(); }), kit.button('Randomize', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); })),
      h('div', { class: 'rla-leg' }, h('span', {}, h('i', { style: { background: 'var(--good)' } }), 'allowed'), h('span', {}, h('i', { style: { background: 'var(--bad)' } }), 'rejected'), h('span', {}, h('i', { style: { background: 'var(--muted)' } }), 'incoming')),
      h('div',{class:'wrap'},svg), tot);
    reset();
    if (!kit.prefersReducedMotion()) { running = true; lp.start(); } else { play.textContent = 'Play'; el.append(h('p', { class: 'sdh-note' }, 'Reduced motion is on: use the Step buttons to advance time.')); }
    if (!running) play.textContent = 'Play';
  }
});

} catch (e) { console.error('[bundle] rate-limiter-algos.js:', e); } })();

/* viz/realtime-protocols.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] realtime-protocols.js:', e); } })();

/* viz/replication-lag.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] replication-lag.js:', e); } })();

/* viz/retry-backoff.js */
;(function(){ try {
/* Retry storms: compare retry strategies under an outage and recovery. */
SDH.registerViz('retry-backoff', {
  title: 'Retry storms, backoff and jitter',
  description: 'Hundreds of clients retry a server that had an outage. Compare no retry, fixed delay, exponential backoff and jitter variants by the load they create during recovery.',
  learn: [
    'Fixed-delay retries keep every failed client hammering at the same rhythm; right after the outage the whole herd lands together and overloads the recovering server (thundering herd).',
    'Exponential backoff spreads retries over time but, without jitter, clients that failed together keep retrying together in synchronized spikes.',
    'Jitter (full or decorrelated) de-synchronizes the clients, so the retry load is smooth and the server drains its backlog quickly. Compare the peak load and time-to-drain columns.',
    'A retry budget caps retries as a fraction of normal traffic: it limits load amplification but gives up on more requests. Retries are only safe if the operation is idempotent (use idempotency keys).',
    'Raise server capacity and the storm shrinks; shrink it and even good strategies need longer to drain. Capacity headroom is part of retry design.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, rng } = kit;
      if (!document.getElementById('rb-css')) {
        const st = document.createElement('style'); st.id = 'rb-css';
        st.textContent = `.rb-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.rb-svg text{font-family:var(--font)}.rb-tbl{display:block;overflow-x:auto;max-width:100%;border-collapse:collapse;font-size:13px;margin:8px 0}.rb-tbl th,.rb-tbl td{padding:5px 8px;border-bottom:1px solid var(--border);text-align:left}.rb-tbl th{color:var(--muted);font-weight:500;font-size:11px;text-transform:uppercase;letter-spacing:.04em}.rb-tbl tr.rb-row{cursor:pointer}.rb-tbl tr.rb-row:hover,.rb-tbl tr.rb-sel{background:var(--surface-2)}.rb-tbl tr.rb-row:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}.rb-leg{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin:4px 0}.rb-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px}.rb-desc{font-size:13px;color:var(--text);margin:6px 0;padding:8px 10px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px}.rb-bad{color:var(--bad)}.rb-good{color:var(--good)}.rb-warn{color:var(--warn)}`;
        document.head.appendChild(st);
      }
      const STR = [
        ['none', 'No retry', 'Failed requests are dropped; the client just waits for its next scheduled request. Zero amplification, but every outage request is lost.'],
        ['fixed', 'Fixed 1s retry', 'Retry every 1s up to the max retries. All clients that failed in the outage retry in lockstep, so offered load jumps far above capacity the moment the server returns.'],
        ['exp', 'Exponential (no jitter)', 'Delay doubles each attempt (1s, 2s, 4s ...). Spreads load over time, but clients that failed together retry together: look for periodic spikes.'],
        ['full', 'Exponential + full jitter', 'Delay = random(0, base * 2^attempt). The randomness breaks synchronization, giving the smoothest recovery. This is the usual recommendation.'],
        ['decor', 'Decorrelated jitter', 'Delay = random(base, previous delay * 3). Each client follows its own random walk; similar to full jitter with fewer total attempts under heavy load.']
      ];
      let seed = 11, N = 200, capRps = 50, dur = 10, strat = 'fixed', budget = false, collapse = true, maxR = 8;
      const T = 600, OS = 100, BASE = 10, CAP = 300;
      let results = {}, revealed = T;
      const rm = kit.prefersReducedMotion();

      function sim(key, si) {
        const r = rng(seed * 31 + si * 7 + 1), oE = OS + dur * 10, cap = capRps / 10;
        const ev = Array.from({ length: T + 1 }, () => []);
        const att = new Array(N).fill(0), last = new Array(N), prev = new Array(N).fill(BASE);
        for (let i = 0; i < N; i++) { const ph = Math.floor(r() * 100); last[i] = ph; ev[ph].push(i); }
        const newS = new Array(T).fill(0), retS = new Array(T).fill(0), retrying = new Array(T).fill(0);
        let tokens = 5, bud = 0, retr = 0, tot = 0, ok = 0, gave = 0, attempts = 0;
        const nextNew = (i, t) => { let n = last[i] + 100; if (n <= t) n = t + 1; last[i] = n; if (n < T) ev[n].push(i); };
        for (let t = 0; t < T; t++) {
          const list = ev[t]; const capT = cap * (t < oE ? 1 : Math.min(1, 0.4 + 0.6 * (t - oE) / 50)); const eff = collapse && list.length > capT * 1.5 ? capT * 0.4 : capT; bud = Math.min(bud + eff, eff + 1); let up = !(t >= OS && t < oE);
          const off = list.length ? Math.floor(r() * list.length) : 0;
          for (let k = 0; k < list.length; k++) {
            const i = list[(k + off) % list.length], isNew = att[i] === 0;
            attempts++;
            if (isNew) { newS[t]++; tot++; tokens = Math.min(tokens + 0.1, Math.max(10, N * 0.1)); } else retS[t]++;
            let success = false;
            if (up && bud >= 1) { bud -= 1; success = true; }
            if (success) { ok++; if (att[i] > 0) retr--; att[i] = 0; prev[i] = BASE; nextNew(i, t); continue; }
            if (key === 'none' || att[i] >= maxR || (budget && tokens < 1)) { if (att[i] > 0) retr--; att[i] = 0; gave++; prev[i] = BASE; nextNew(i, t); continue; }
            if (budget) tokens -= 1;
            if (att[i] === 0) retr++;
            att[i]++;
            const ceil = Math.min(CAP, BASE * Math.pow(2, att[i] - 1));
            let d;
            if (key === 'fixed') d = BASE;
            else if (key === 'exp') d = ceil;
            else if (key === 'full') d = Math.max(1, Math.round(r() * ceil));
            else { d = Math.min(CAP, Math.round(BASE + r() * (prev[i] * 3 - BASE))); prev[i] = d; d = Math.max(1, d); }
            if (t + d < T) ev[t + d].push(i);
          }
          retrying[t] = retr;
        }
        let over = 0; for (let t = oE; t < T; t += 5) { let a = 0; for (let u = t; u < Math.min(T, t + 5); u++) a += newS[u] + retS[u]; if (a / 0.5 > capRps * 1.05) over += 0.5; }
        let rec = null; for (let t = oE; t < T; t++) if (retrying[t] === 0) { rec = (t - oE) / 10; break; }
        const bk = 5, load = []; for (let b = 0; b < T / bk; b++) { let a = 0, c = 0; for (let t = b * bk; t < (b + 1) * bk; t++) { a += newS[t]; c += retS[t]; } load.push([a / (bk / 10), c / (bk / 10)]); }
        const peak = Math.max(...load.map(x => x[0] + x[1]));
        const resolved = ok + gave;
        return { over, load, peak, attempts, ok, gave, tot, rec, oE, succ: resolved ? ok / resolved : 1 };
      }
      function compute() { STR.forEach((st, i) => { results[st[0]] = sim(st[0], i); }); }

      const hint = h('p', { class: 'rb-hint' }, 'An outage starts at 10s. Pick a strategy (or click a table row) and compare peak load and time to drain; then change clients, capacity or outage length.');
      const sel = select('Strategy', STR.map(x => [x[0], x[1]]), v => { strat = v; render(); }, strat);
      const sN = slider('Clients', { min: 50, max: 500, step: 10, value: N, onInput: v => { N = v; recompute(); } });
      const sCap = slider('Server capacity', { min: 10, max: 150, step: 5, value: capRps, fmt: v => v + ' rps', onInput: v => { capRps = v; recompute(); } });
      const sMR = slider('Max retries', { min: 1, max: 10, value: maxR, onInput: v => { maxR = v; recompute(); } });
      const sDur = slider('Outage length', { min: 2, max: 30, value: dur, fmt: v => v + ' s', onInput: v => { dur = v; recompute(); } });
      const tBud = toggle('Retry budget (retries <= 10% of requests)', v => { budget = v; recompute(); }, false);
      const tCol = toggle('Overload collapse + 5s cold start', v => { collapse = v; recompute(); }, true);
      const bReplay = button('Replay', () => { if (rm) { revealed = T; render(); return; } revealed = 0; lp.start(); });
      const bReset = button('Reset', () => { N = 200; capRps = 50; dur = 10; strat = 'fixed'; budget = false; collapse = true; maxR = 8; sMR.set(8); seed = 11; sN.set(200); sCap.set(50); sDur.set(10); const sl = el.querySelector('select'); if (sl) sl.value = 'fixed'; el.querySelectorAll('.sdh-toggle input').forEach((c, i) => { c.checked = i === 1; }); recompute(); });
      const bRand = button('Randomize', () => { seed = (Math.random() * 1e6) | 0; recompute(); });
      const view = svg(960, 320, { class: 'rb-svg', 'aria-label': 'Offered load over time for the selected retry strategy' });
      const leg = h('div', { class: 'rb-leg' }, h('span', {}, h('i', { style: { background: 'var(--accent)' } }), 'new requests'), h('span', {}, h('i', { style: { background: 'var(--bad)' } }), 'retries'), h('span', {}, h('i', { style: { background: 'var(--good)' } }), 'server capacity'), h('span', {}, h('i', { style: { background: 'var(--warn)', opacity: .4 } }), 'outage'));
      const desc = h('div', { class: 'rb-desc' });
      const tbl = h('table', { class: 'rb-tbl' });
      const idem = h('p', { class: 'sdh-note' }, 'Safety note: retries only make sense for idempotent operations. Use idempotency keys for payments or writes, and retry only on transient errors (5xx, timeouts, 429 with Retry-After), never on 4xx client errors.');
      el.append(hint, h('div', { class: 'sdh-controls' }, sel, sN, sCap, sDur, sMR), h('div', { class: 'sdh-controls' }, tBud, tCol, bReplay, bReset, bRand), leg, view, desc, tbl, idem);

      function spark(res, selected) {
        const w = 140, hh = 26, mx = Math.max(res.peak, 1), pts = res.load.map((l, i) => `${(i / (res.load.length - 1) * w).toFixed(1)},${(hh - (l[0] + l[1]) / mx * hh).toFixed(1)}`).join(' ');
        return s('svg', { viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, 'aria-hidden': 'true' }, s('polyline', { points: pts, fill: 'none', stroke: selected ? 'var(--accent)' : 'var(--muted)', 'stroke-width': 1.5 }));
      }
      function render() {
        const R = results[strat]; if (!R) return;
        const g = [], X0 = 54, X1 = 948, Y0 = 20, Y1 = 280, nB = R.load.length, bw = (X1 - X0) / nB;
        const ymax = Math.max(R.peak, capRps * 1.4, 20) * 1.08;
        const Y = v => Y1 - v / ymax * (Y1 - Y0);
        g.push(s('rect', { x: X0 + OS / 5 * bw, y: Y0, width: dur * 10 / 5 * bw, height: Y1 - Y0, fill: 'var(--warn)', opacity: 0.16 }));
        const ticks = 4; for (let i = 0; i <= ticks; i++) { const v = ymax / ticks * i; g.push(s('line', { x1: X0, x2: X1, y1: Y(v), y2: Y(v), stroke: 'var(--border)', 'stroke-width': 1 })); g.push(s('text', { x: X0 - 6, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--muted)' }, Math.round(v))); }
        for (let sec = 0; sec <= 60; sec += 10) g.push(s('text', { x: X0 + sec * 10 / 5 * bw, y: Y1 + 16, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, sec + 's'));
        g.push(s('text', { x: 8, y: 14, 'font-size': 10, fill: 'var(--muted)' }, 'req/s'));
        const shown = Math.min(nB, Math.floor(revealed / 5));
        R.load.slice(0, shown).forEach((l, i) => {
          const x = X0 + i * bw + 0.5, hn = l[0] / ymax * (Y1 - Y0), hr = l[1] / ymax * (Y1 - Y0);
          if (hn > 0) g.push(s('rect', { x, y: Y1 - hn, width: bw - 1, height: hn, fill: 'var(--accent)' }));
          if (hr > 0) g.push(s('rect', { x, y: Y1 - hn - hr, width: bw - 1, height: hr, fill: 'var(--bad)' }));
        });
        g.push(s('line', { x1: X0, x2: X1, y1: Y(capRps), y2: Y(capRps), stroke: 'var(--good)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
        g.push(s('text', { x: X1, y: Y(capRps) - 5, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--good)' }, 'capacity ' + capRps + ' rps'));
        g.push(s('text', { x: X0 + OS / 5 * bw + 4, y: Y0 + 12, 'font-size': 11, fill: 'var(--warn)' }, 'outage ' + dur + 's'));
        view.replaceChildren(...g);
        desc.textContent = STR.find(x => x[0] === strat)[2] + (budget ? ' Retry budget ON: retries are capped, so some requests are abandoned instead of amplified.' : '');
        const rows = STR.map(([k, name], i) => {
          const r = results[k], over = r.peak / capRps;
          const tr = h('tr', { class: 'rb-row' + (k === strat ? ' rb-sel' : ''), tabindex: 0, role: 'button', 'aria-label': 'Show ' + name }, h('td', {}, name),
            h('td', { class: over > 2 ? 'rb-bad' : over > 1.1 ? 'rb-warn' : 'rb-good' }, Math.round(r.peak) + ' rps (' + over.toFixed(1) + 'x)'),
            h('td', {}, r.attempts),
            h('td', { class: r.succ < 0.9 ? 'rb-bad' : 'rb-good' }, Math.round(r.succ * 100) + '%'),
            h('td', { class: r.over > 3 ? 'rb-bad' : r.over > 0 ? 'rb-warn' : 'rb-good' }, r.over.toFixed(1) + ' s'),
            h('td', {}, r.rec == null ? (k === 'none' ? 'n/a' : '> ' + ((T - r.oE) / 10).toFixed(0) + ' s') : r.rec.toFixed(1) + ' s'),
            h('td', {}, spark(r, k === strat)));
          const pick = () => { strat = k; sel.querySelector('select').value = k; render(); };
          tr.addEventListener('click', pick); tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
          return tr;
        });
        tbl.replaceChildren(h('thead', {}, h('tr', {}, ['Strategy', 'Peak load', 'Total attempts', 'Requests served', 'Overloaded after outage', 'Retry backlog gone', 'Load shape'].map(t => h('th', {}, t)))), h('tbody', {}, rows));
      }
      function recompute() { compute(); revealed = T; render(); }
      const lp = kit.loop(dt => { if (!el.isConnected) { lp.stop(); return; } revealed += dt * 0.06; if (revealed >= T) { revealed = T; lp.stop(); } render(); });
      recompute();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] retry-backoff.js:', e); } })();

/* viz/saga-flow.js */
;(function(){ try {
/* Saga: orchestrated vs choreographed, failure injection, compensations, reader-visible inconsistency. */
SDH.registerViz('saga-flow', {
  title: 'Saga: orchestration, choreography and compensation',
  description: 'Order, payment, inventory, shipping. Inject a failure at any step and watch compensating transactions run in reverse while readers see intermediate states.',
  learn: [
    'A saga replaces one distributed ACID transaction with a sequence of local transactions. If step N fails, there is no rollback: each earlier step is undone by a compensating transaction, in reverse order.',
    'Orchestration has a central coordinator that issues commands and tracks state (easy to follow and monitor); choreography has services react to each other\'s events (loose coupling, but the flow is scattered and hard to trace).',
    'Sagas are not isolated: readers can observe intermediate states (an order that looks confirmed but will be cancelled, money charged then refunded). A semantic lock such as an explicit PENDING status tells readers the data is in flux.',
    'Messaging is at-least-once, so a compensation can be delivered twice. Without idempotency the customer is refunded twice and stock is over-counted; with an idempotency key the duplicate is ignored.',
    'Compensations are business-level undo, not database rollback: a refund is a new transaction, and some steps (sending an email) cannot truly be undone.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, select, toggle, button, loop } = kit;
      if (!document.getElementById('sg-css')) {
        const st = document.createElement('style'); st.id = 'sg-css';
        st.textContent = `.sg-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.sg-svg text{font-family:var(--font)}.sg-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.sg-chip{font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--border);color:var(--muted)}.sg-chip.sg-cur{background:var(--surface-2);color:var(--text);font-weight:700}.sg-chip.sg-f{border-color:var(--good)}.sg-chip.sg-x{border-color:var(--bad);color:var(--bad)}.sg-chip.sg-c{border-color:var(--warn)}.sg-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px;min-height:3em}.sg-read{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0}.sg-card{border:1px solid var(--border);border-radius:8px;padding:8px 10px;background:var(--node-fill);font-size:12px;min-width:0}.sg-card h4{margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}.sg-card code{font:12px var(--mono);color:var(--text);word-break:break-word}.sg-ok{color:var(--good)}.sg-bad{color:var(--bad)}.sg-warn{color:var(--warn)}.sg-banner{padding:8px 12px;border-radius:8px;font-size:13px;margin:6px 0;border:1px solid var(--border)}@media (max-width:640px){.sg-read{grid-template-columns:1fr}}`;
        document.head.appendChild(st);
      }
      const SV = ['Order', 'Payment', 'Inventory', 'Shipping'];
      const UNDO = ['CancelOrder', 'RefundPayment', 'ReleaseStock', '(last step)'];
      const SX = [120, 360, 600, 840];
      let mode = 'orch', failAt = 4, lock = false, idem = false, dup = false, idx = 0;
      const rm = kit.prefersReducedMotion();
      let playing = false, acc = 0;

      function script() {
        const FWD = [['CreateOrder', 'OrderCreated'], ['ChargePayment', 'PaymentCharged'], ['ReserveStock', 'StockReserved'], ['CreateShipment', 'ShipmentCreated']];
        const FAIL = ['OrderRejected', 'PaymentDeclined', 'OutOfStock', 'ShippingUnavailable'];
        const COMP = [['CancelOrder', 'OrderCancelled'], ['RefundPayment', 'PaymentRefunded'], ['ReleaseStock', 'StockReleased']];
        const out = [];
        const orch = mode === 'orch';
        const fwdApply = [
          st => { st.ord = lock ? 'PENDING' : 'CONFIRMED'; },
          st => { st.pay = 'CHARGED'; st.money = 50; },
          st => { st.inv = 'RESERVED'; st.stock = 9; },
          st => { st.shp = 'SCHEDULED'; }
        ];
        const N = failAt || 5;
        let prevEv = 'POST /orders';
        for (let i = 1; i <= Math.min(N, 4); i++) {
          const failing = i === failAt, svc = i - 1;
          const msgs = orch ? [{ f: 'ORCH', t: svc, l: FWD[svc][0], k: 'cmd' }, { f: svc, t: 'ORCH', l: failing ? FAIL[svc] : 'OK', k: failing ? 'bad' : 'ok' }]
            : [{ f: i === 1 ? 'CLIENT' : 'BUS', t: svc, l: prevEv, k: 'cmd' }, { f: svc, t: 'BUS', l: failing ? FAIL[svc] : FWD[svc][1], k: failing ? 'bad' : 'ok' }];
          out.push({ tag: failing ? 'x' : 'f', title: failing ? SV[svc] + ' FAILS' : 'T' + i + ' ' + SV[svc], msgs, apply: failing ? (st => { st.failed = SV[svc]; }) : fwdApply[svc],
            note: failing ? SV[svc] + ' cannot complete (' + FAIL[svc] + '). The saga cannot roll back with a database ROLLBACK: the earlier local transactions are already committed and visible. It must run compensations in reverse order' + (i > 1 ? ', starting with ' + UNDO[svc - 1] + '.' : '. Nothing to compensate yet.')
              : 'Local transaction T' + i + ' (' + FWD[svc][0] + ') commits in the ' + SV[svc] + ' service.' + (svc === 0 ? (lock ? ' The order is saved as PENDING: a semantic lock telling readers it is not final.' : ' The order is saved as CONFIRMED immediately: readers will treat it as final.') : '') });
          prevEv = failing ? FAIL[svc] : FWD[svc][1];
        }
        if (!failAt) {
          out.push({ tag: 'f', title: 'Approve order', msgs: orch ? [{ f: 'ORCH', t: 0, l: 'ApproveOrder', k: 'cmd' }, { f: 0, t: 'ORCH', l: 'OK', k: 'ok' }] : [{ f: 'BUS', t: 0, l: 'ShipmentCreated', k: 'cmd' }, { f: 0, t: 'BUS', l: 'OrderApproved', k: 'ok' }],
            apply: st => { st.ord = 'CONFIRMED'; st.done = true; }, note: 'All four local transactions committed. The order moves from ' + (lock ? 'PENDING' : 'CONFIRMED') + ' to its final CONFIRMED state. The saga is complete.' });
        } else {
          for (let j = failAt - 2; j >= 0; j--) {
            const cmp = COMP[j];
            out.push({ tag: 'c', title: 'Undo ' + SV[j], msgs: orch ? [{ f: 'ORCH', t: j, l: cmp[0], k: 'comp' }, { f: j, t: 'ORCH', l: 'OK', k: 'ok' }] : [{ f: 'BUS', t: j, l: prevEv, k: 'comp' }, { f: j, t: 'BUS', l: cmp[1], k: 'ok' }],
              apply: j === 0 ? (st => { st.ord = 'CANCELLED'; st.done = true; }) : j === 1 ? (st => { st.pay = 'REFUNDED'; st.money -= 50; }) : (st => { st.inv = 'RELEASED'; st.stock += 1; }),
              note: 'Compensating transaction ' + cmp[0] + ' in the ' + SV[j] + ' service' + (j === 0 ? ': the order becomes CANCELLED (a status change is naturally idempotent). Saga ends in a consistent "nothing happened" state.' : j === 1 ? ': a NEW refund transaction (not a rollback): the customer statement shows a charge and then a refund.' : ': the reserved unit goes back to stock.') });
            prevEv = cmp[1];
            if (dup && j > 0) {
              out.push({ tag: 'c', title: 'Duplicate ' + cmp[0], msgs: orch ? [{ f: 'ORCH', t: j, l: cmp[0] + ' (dup)', k: 'bad' }] : [{ f: 'BUS', t: j, l: cmp[0] + ' (dup)', k: 'bad' }],
                apply: idem ? (st => { st.ignored = (st.ignored || 0) + 1; }) : (j === 1 ? (st => { st.money -= 50; st.bad = true; }) : (st => { st.stock += 1; st.bad = true; })),
                note: idem ? 'The broker redelivers the message (at-least-once). The service finds the idempotency key already processed and ignores the duplicate. State unchanged.' : 'The broker redelivers the message (at-least-once) and the service applies it AGAIN: ' + (j === 1 ? 'the customer is refunded twice (-$50 extra).' : 'stock is released twice, so the shop now thinks it has a unit it does not have.') });
            }
          }
        }
        return out;
      }
      let steps = script();
      function fold(k) {
        const st = { ord: '-', pay: '-', inv: '-', shp: '-', money: 0, stock: 10 };
        for (let i = 0; i <= k; i++) steps[i].apply(st);
        return st;
      }
      const hint = h('p', { class: 'sg-hint' }, 'Pick where the saga fails, then press Next step. Compare what each service holds and what readers see at every step.');
      const selM = select('Style', [['orch', 'Orchestrated'], ['choreo', 'Choreographed']], v => { mode = v; load(); }, mode);
      const selF = select('Inject failure at', [['0', 'No failure'], ['1', 'Step 1: Order'], ['2', 'Step 2: Payment'], ['3', 'Step 3: Inventory'], ['4', 'Step 4: Shipping']], v => { failAt = +v; load(); }, String(failAt));
      const tL = toggle('Semantic lock (PENDING status)', v => { lock = v; load(true); }, false);
      const tI = toggle('Idempotent compensations', v => { idem = v; load(true); }, false);
      const tD = toggle('Duplicate message delivery', v => { dup = v; load(true); }, false);
      const bPrev = button('Back', () => { if (idx > 0) { idx--; render(); } });
      const bNext = button('Next step', () => { if (idx < steps.length - 1) { idx++; render(); } }, { kind: 'primary' });
      const bPlay = button('Auto-play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Auto-play'; acc = 0; playing ? lp.start() : lp.stop(); });
      const bReset = button('Reset', () => { idx = 0; playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); render(); });
      const bRand = button('Randomize failure', () => { failAt = 1 + Math.floor(Math.random() * 4); selF.querySelector('select').value = String(failAt); load(); });
      const view = svg(960, 330, { class: 'sg-svg', 'aria-label': 'Saga participants and messages' });
      const chips = h('div', { class: 'sg-chips' }), note = h('div', { class: 'sg-note', 'aria-live': 'polite' });
      const read = h('div', { class: 'sg-read' }), banner = h('div', { class: 'sg-banner' });
      el.append(hint, h('div', { class: 'sdh-controls' }, selM, selF), h('div', { class: 'sdh-controls' }, tL, tI, tD),
        h('div', { class: 'sdh-controls' }, bPrev, bNext, rm ? null : bPlay, bReset, bRand), view, chips, note, banner, read);
      function load(keep) { const old = idx; steps = script(); idx = keep ? Math.min(old, steps.length - 1) : 0; playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); render(); }

      function render() {
        const st = fold(idx), cur = steps[idx], orch = mode === 'orch';
        const g = [s('defs', {}, ['ok', 'cmd', 'bad', 'comp'].map(k => s('marker', { id: 'sg-ar-' + k, markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: k === 'ok' ? 'var(--good)' : k === 'cmd' ? 'var(--accent)' : k === 'bad' ? 'var(--bad)' : 'var(--warn)' }))))];
        const COL = { ok: 'var(--good)', cmd: 'var(--accent)', bad: 'var(--bad)', comp: 'var(--warn)' };
        // hub
        if (orch) {
          g.push(s('rect', { x: 370, y: 14, width: 220, height: 56, rx: 10, fill: 'var(--node-fill)', stroke: 'var(--accent-2)', 'stroke-width': 2 }));
          g.push(s('text', { x: 480, y: 38, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Saga orchestrator'));
          g.push(s('text', { x: 480, y: 56, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'knows the whole flow + state'));
        } else {
          g.push(s('rect', { x: 150, y: 80, width: 790, height: 34, rx: 8, fill: 'var(--surface-2)', stroke: 'var(--accent-2)', 'stroke-width': 2 }));
          g.push(s('text', { x: 545, y: 102, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--text)' }, 'Event bus (no central owner of the flow)'));
          g.push(s('rect', { x: 12, y: 24, width: 100, height: 32, rx: 8, fill: 'var(--node-fill)', stroke: 'var(--border)' }));
          g.push(s('text', { x: 62, y: 45, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--text)' }, 'Client'));
        }
        // services
        SV.forEach((n, i) => {
          const x = SX[i] - 95, y = 190, key = ['ord', 'pay', 'inv', 'shp'][i], v = st[key];
          const bad = v === 'CANCELLED' || v === 'REFUNDED' || v === 'RELEASED';
          const active = cur.msgs.some(m => m.t === i || m.f === i);
          g.push(s('rect', { x, y, width: 190, height: 112, rx: 10, fill: 'var(--node-fill)', stroke: active ? 'var(--accent)' : 'var(--border)', 'stroke-width': active ? 2.5 : 1.2 }));
          g.push(s('text', { x: SX[i], y: y + 22, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, n));
          g.push(s('text', { x: SX[i], y: y + 50, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: v === '-' ? 'var(--muted)' : bad ? 'var(--warn)' : v === 'PENDING' ? 'var(--accent-2)' : 'var(--good)' }, v === '-' ? 'no data' : v));
          g.push(s('text', { x: SX[i], y: y + 72, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'T' + (i + 1) + ': ' + ['CreateOrder', 'ChargePayment', 'ReserveStock', 'CreateShipment'][i]));
          g.push(s('text', { x: SX[i], y: y + 90, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'undo: ' + UNDO[i]));
          if (st.failed === n) g.push(s('text', { x: SX[i], y: y + 106, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: 'var(--bad)' }, 'FAILED'));
        });
        // arrows
        const hubPt = (side) => orch ? [480 + side * 14, 70] : null;
        cur.msgs.forEach((m, k) => {
          const col = COL[m.k], to = m.t, fr = m.f, off = k === 0 ? -14 : 14;
          let x1, y1, x2, y2;
          const svcTop = i => [SX[i] + (orch ? off : (m.k === 'cmd' || m.k === 'comp' ? -18 : 18)) + (orch && k === 1 ? 0 : 0), 190];
          if (orch) {
            if (fr === 'ORCH') { const p = svcTop(to); x1 = 480 + (p[0] - 480) * 0.12; y1 = 70; x2 = p[0]; y2 = 188; }
            else { const p = svcTop(fr); x1 = p[0]; y1 = 190; x2 = 480 + (p[0] - 480) * 0.12; y2 = 72; }
          } else {
            if (fr === 'CLIENT') { x1 = 62; y1 = 56; x2 = SX[0] - 60; y2 = 188; }
            else if (fr === 'BUS') { const p = svcTop(to); x1 = p[0]; y1 = 114; x2 = p[0]; y2 = 188; }
            else { const p = svcTop(fr); x1 = p[0]; y1 = 190; x2 = p[0]; y2 = 116; }
          }
          const mk = m.k === 'comp' ? 'comp' : m.k;
          g.push(s('line', { x1, y1, x2, y2, stroke: col, 'stroke-width': 2.2, 'marker-end': `url(#sg-ar-${mk})` }));
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          const lbl = m.l, tw = lbl.length * 6.2 + 8;
          g.push(s('rect', { x: (orch ? mx + (k === 0 ? -tw - 4 : 4) : mx + (k === 0 ? -tw - 6 : 6)), y: my - 9, width: tw, height: 16, rx: 3, fill: 'var(--surface)', opacity: 0.9 }));
          g.push(s('text', { x: (orch ? mx + (k === 0 ? -tw / 2 - 4 : tw / 2 + 4) : mx + (k === 0 ? -tw / 2 - 6 : tw / 2 + 6)), y: my + 3, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: col }, lbl));
        });
        view.replaceChildren(...g);
        chips.replaceChildren(...steps.map((stp, i) => h('span', { class: 'sg-chip sg-' + stp.tag + (i === idx ? ' sg-cur' : ''), style: i > idx ? { opacity: 0.45 } : {} }, (i + 1) + '. ' + stp.title)));
        note.textContent = 'Step ' + (idx + 1) + ' of ' + steps.length + ' - ' + cur.note;
        note.style.borderColor = cur.tag === 'x' ? 'var(--bad)' : cur.tag === 'c' ? 'var(--warn)' : 'var(--good)';
        // reader view
        const finished = !!st.done, ordShown = st.ord === '-' ? 'no such order (404)' : st.ord;
        const mixed = !finished && st.ord !== '-';
        const stmt = st.money > 0 ? '-$' + st.money + '.00 (charged)' : st.money === 0 ? (st.pay === 'REFUNDED' ? '-$50.00 then +$50.00 (refunded)' : 'no charge') : '+$' + (-st.money) + '.00 NET (double refund!)';
        read.replaceChildren(
          h('div', { class: 'sg-card' }, h('h4', {}, 'Reader 1: GET /orders/42'), h('code', { class: st.ord === 'CONFIRMED' && !finished ? 'sg-warn' : '' }, '{ status: "' + ordShown + '" }'), st.ord === 'CONFIRMED' && !finished ? h('div', { class: 'sg-warn' }, 'Looks final, but the saga is still running and may cancel it.') : st.ord === 'PENDING' ? h('div', { class: 'sg-ok' }, 'PENDING tells the reader: do not rely on this yet.') : null),
          h('div', { class: 'sg-card' }, h('h4', {}, 'Reader 2: customer bank statement'), h('code', { class: st.bad ? 'sg-bad' : st.pay === 'CHARGED' && !finished ? 'sg-warn' : '' }, stmt), st.pay === 'CHARGED' && failAt && !finished ? h('div', { class: 'sg-warn' }, 'Customer is charged for an order that is about to be cancelled.') : null),
          h('div', { class: 'sg-card' }, h('h4', {}, 'Reader 3: storefront stock'), h('code', { class: st.stock > 10 || (finished && st.stock !== (failAt ? 10 : 9)) ? 'sg-bad' : '' }, 'units available: ' + st.stock), st.stock > 10 ? h('div', { class: 'sg-bad' }, 'Over-counted: the shop can oversell.') : null));
        let msg, cls;
        if (st.bad) { msg = 'ANOMALY: a duplicate compensation was applied twice. Idempotency keys would have prevented this.'; cls = 'var(--bad)'; }
        else if (finished) { msg = failAt ? 'Saga finished: consistent end state (order cancelled, money and stock restored). Eventual consistency reached.' : 'Saga finished: all four steps committed.'; cls = 'var(--good)'; }
        else if (mixed) { msg = 'Inconsistent window: some services have committed, others have not, and readers can see it. A saga trades isolation for availability.'; cls = 'var(--warn)'; }
        else { msg = 'Saga not started.'; cls = 'var(--border)'; }
        banner.textContent = msg; banner.style.borderColor = cls; banner.style.color = st.bad ? 'var(--bad)' : 'var(--text)';
        if (st.ignored) banner.textContent += ' (' + st.ignored + ' duplicate(s) ignored by idempotency key.)';
        bPrev.disabled = idx === 0; bNext.disabled = idx >= steps.length - 1;
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; if (acc > 1800) { acc = 0; if (idx < steps.length - 1) { idx++; render(); } else { playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); } } });
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] saga-flow.js:', e); } })();

/* viz/sharding-strategies.js */
;(function(){ try {
/* Sharding strategies: range vs hash vs directory on the same insert stream. */
(function () {
  const KEYS = 10000, BUCKET = 50, NB = KEYS / BUCKET, SLOTS = 64, CELLS = 100;
  const CELEBS = [42, 777, 4096, 123, 9001];
  function mixk(k) { let x = (Math.imul(k + 1, 2654435761) ^ 0x9e3779b9) >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return x >>> 0; }

  // Pure model so it can be tested in node
  function makeModel(S0) {
    const m = {
      S: S0, counts: new Int32Array(KEYS), total: 0, useSlots: false,
      ranges: [], slotMap: [], bucketMap: new Int16Array(NB).fill(-1),
    };
    m.init = () => {
      m.ranges = []; const w = KEYS / m.S;
      for (let i = 0; i < m.S; i++) m.ranges.push({ lo: Math.round(i * w), hi: Math.round((i + 1) * w), shard: i });
      m.slotMap = []; for (let i = 0; i < SLOTS; i++) m.slotMap.push(i % m.S);
      m.bucketMap.fill(-1);
    };
    m.owner = {
      range(k) { for (const r of m.ranges) if (k >= r.lo && k < r.hi) return r.shard; return 0; },
      hash(k) { const hh = mixk(k); return m.useSlots ? m.slotMap[hh % SLOTS] : hh % m.S; },
      dir(k) { return m.bucketMap[Math.floor(k / BUCKET)]; },
    };
    m.loads = (strat) => {
      const L = new Array(m.S).fill(0), f = m.owner[strat];
      for (let k = 0; k < KEYS; k++) if (m.counts[k]) { const o = f(k); if (o >= 0) L[o] += m.counts[k]; }
      return L;
    };
    m.insert = (k) => {
      const b = Math.floor(k / BUCKET);
      if (m.bucketMap[b] < 0) { const L = m.loads('dir'); let best = 0; for (let i = 1; i < m.S; i++) if (L[i] < L[best]) best = i; m.bucketMap[b] = best; }
      m.counts[k]++; m.total++;
    };
    m.bucketRows = () => { const br = new Array(NB).fill(0); for (let k = 0; k < KEYS; k++) br[Math.floor(k / BUCKET)] += m.counts[k]; return br; };
    // returns % of rows moved per strategy when adding a shard
    m.addShard = () => {
      const before = {};
      for (const st of ['range', 'hash', 'dir']) { before[st] = new Int16Array(KEYS); for (let k = 0; k < KEYS; k++) before[st][k] = m.owner[st](k); }
      const nid = m.S;
      // range: split heaviest range in half
      const rl = m.ranges.map(r => { let c = 0; for (let k = r.lo; k < r.hi; k++) c += m.counts[k]; return c; });
      let hi = 0; for (let i = 1; i < rl.length; i++) if (rl[i] > rl[hi]) hi = i;
      const r = m.ranges[hi], mid = Math.floor((r.lo + r.hi) / 2);
      m.ranges.splice(hi, 1, { lo: r.lo, hi: mid, shard: r.shard }, { lo: mid, hi: r.hi, shard: nid });
      // hash slots: steal slots from the shards owning the most slots
      const cnt = new Array(nid + 1).fill(0); m.slotMap.forEach(sh => cnt[sh]++);
      for (let t = 0; t < Math.floor(SLOTS / (nid + 1)); t++) {
        let mx = 0; for (let i = 1; i < nid; i++) if (cnt[i] > cnt[mx]) mx = i;
        const idx = m.slotMap.indexOf(mx); m.slotMap[idx] = nid; cnt[mx]--; cnt[nid]++;
      }
      // directory: greedy move biggest fitting buckets from heaviest shards to new shard
      m.S = nid + 1;
      const br = m.bucketRows(); const L = new Array(m.S).fill(0);
      for (let b = 0; b < NB; b++) if (m.bucketMap[b] >= 0) L[m.bucketMap[b]] += br[b];
      const target = m.total / m.S;
      for (let guard = 0; guard < 400; guard++) {
        let hs = 0; for (let i = 1; i < nid; i++) if (L[i] > L[hs]) hs = i;
        let bb = -1;
        for (let b = 0; b < NB; b++) if (m.bucketMap[b] === hs && br[b] > 0 && L[nid] + br[b] <= target * 1.05 && (bb < 0 || br[b] > br[bb])) bb = b;
        if (bb < 0) break;
        m.bucketMap[bb] = nid; L[hs] -= br[bb]; L[nid] += br[bb];
      }
      const moved = {};
      for (const st of ['range', 'hash', 'dir']) {
        let mv = 0; for (let k = 0; k < KEYS; k++) if (m.counts[k] && m.owner[st](k) !== before[st][k]) mv += m.counts[k];
        moved[st] = m.total ? mv / m.total * 100 : 0;
      }
      return moved;
    };
    m.rebalanceDir = () => {
      const L = m.loads('dir'), br = m.bucketRows();
      let hs = 0, cs = 0; for (let i = 1; i < m.S; i++) { if (L[i] > L[hs]) hs = i; if (L[i] < L[cs]) cs = i; }
      let bb = -1;
      for (let b = 0; b < NB; b++) if (m.bucketMap[b] === hs && br[b] > 0 && br[b] < L[hs] - L[cs] && (bb < 0 || br[b] > br[bb])) bb = b;
      if (bb < 0 || hs === cs) return null;
      m.bucketMap[bb] = cs; return { bucket: bb, from: hs, to: cs, rows: br[bb] };
    };
    m.fanout = (lo, n, strat) => {
      const set = new Set();
      for (let k = lo; k < Math.min(KEYS, lo + n); k++) { const o = m.owner[strat](k); set.add(o < 0 ? 'x' : o); }
      set.delete('x'); return set.size || 1;
    };
    m.init();
    return m;
  }
  function skew(loads) { const t = loads.reduce((a, b) => a + b, 0); if (!t) return 1; return Math.max(...loads) / (t / loads.length); }

  SDH.registerViz('sharding-strategies', {
    title: 'Range vs hash vs directory sharding',
    description: 'Feed the same insert stream to three sharding schemes and see who gets hotspots, who makes range scans cheap, and what resharding costs.',
    learn: [
      'Range sharding keeps range scans on one shard but turns sequential ids, time-series and "newest data" into a single hot shard.',
      'Hash sharding spreads sequential inserts evenly but makes every range query hit all shards, and a single celebrity key is still one hot key.',
      'Hash-mod-N moves most rows when you add a shard; fixed virtual slots (or consistent hashing) move only about 1/N. Directory sharding gives full control at the cost of a lookup service.',
    ],
    _test: { makeModel, skew, mixk },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('v-sh-css')) {
        document.head.appendChild(h('style', { id: 'v-sh-css' }, `
        .v-sh .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:8px}
        .v-sh .card{border:1px solid var(--border);border-radius:10px;padding:10px;background:var(--surface-2);min-width:0}
        .v-sh .card h3{margin:0;font-size:14px} .v-sh .card p{margin:2px 0 8px;font-size:12px;color:var(--muted);min-height:2.6em}
        .v-sh .bar{display:grid;grid-template-columns:20px 1fr 46px;gap:6px;align-items:center;font:11px var(--mono);color:var(--muted);margin:3px 0}
        .v-sh .track{background:var(--surface);border-radius:3px;height:12px;overflow:hidden}
        .v-sh .track i{display:block;height:100%;transition:width .25s}
        .v-sh .kv{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:4px;gap:8px}
        .v-sh .kv b{color:var(--text);font-variant-numeric:tabular-nums;text-align:right}
        .v-sh .hot{color:var(--bad)!important} .v-sh .ok{color:var(--good)!important}
        .v-sh .msg{min-height:1.5em}`));
      }
      el.classList.add('v-sh');
      const cols = [['range', 'Range', 'Contiguous key ranges per shard.'], ['hash', 'Hash', 'shard = hash(key) mod N.'], ['dir', 'Directory', 'Lookup table maps each 50-key bucket to a shard.']];
      const shardColor = i => kit.palette[i % 8];
      let seed = 5, rand = kit.rng(seed), counter = 0, pattern = 'seq', qStart = 2000, model = makeModel(4), moved = null, msg = '';

      const gen = () => {
        if (pattern === 'seq') return (counter++) % KEYS;
        if (pattern === 'skew') return rand() < 0.5 ? CELEBS[Math.floor(rand() * CELEBS.length)] : Math.floor(rand() * KEYS);
        if (pattern === 'time') return 9500 + Math.floor(rand() * 500);
        return Math.floor(rand() * KEYS);
      };
      const patSel = kit.select('Insert pattern', [['seq', 'Sequential ids'], ['skew', 'Celebrity keys (skew)'], ['time', 'Time-series (newest window)'], ['uni', 'Uniform random']], v => { pattern = v; msg = 'Pattern changed. Insert more rows to see its effect.'; render(); }, 'seq');
      const ins = n => () => { for (let i = 0; i < n; i++) model.insert(gen()); moved = null; msg = 'Inserted ' + n + ' rows (' + model.total + ' total).'; render(); };
      const insBtn = kit.button('Insert 500 rows', ins(500), { kind: 'primary' });
      const insBig = kit.button('Insert 2000', ins(2000));
      const addBtn = kit.button('Add shard (reshard)', () => { if (model.S >= 8) return; moved = model.addShard(); msg = 'Added shard ' + (model.S - 1) + '. The share of rows that had to move is shown on each card.'; render(); });
      const slotT = kit.toggle('Hash with 64 fixed slots (not mod N)', v => { model.useSlots = v; moved = null; msg = v ? 'Hash now maps to 64 slots, slots map to shards, so resharding moves slots not everything.' : 'Plain hash mod N.'; render(); }, false);
      const rebBtn = kit.button('Rebalance directory', () => { const r = model.rebalanceDir(); msg = r ? 'Moved bucket ' + r.bucket + ' (' + r.rows + ' rows) from shard ' + r.from + ' to ' + r.to + ' by editing one directory entry.' : 'Directory already balanced as far as whole buckets allow.'; moved = null; render(); });
      const qs = kit.slider('Range query start', { min: 0, max: 9000, step: 500, value: qStart, fmt: v => v + '-' + (v + 999), onInput: v => { qStart = v; render(); } });
      const rnd = kit.button('Randomize', () => { seed = (Math.random() * 1e9) >>> 0; rand = kit.rng(seed); msg = 'Random stream reseeded.'; render(); });
      const reset = kit.button('Reset', () => { rand = kit.rng(5); counter = 0; model = makeModel(4); moved = null; slotT.querySelector('input').checked = false; ins(1000)(); msg = 'Reset with 1000 rows from the current pattern.'; render(); });
      const msgEl = h('div', { class: 'sdh-note msg', 'aria-live': 'polite' });
      const cards = {};
      const grid = h('div', { class: 'cols' }, cols.map(([id, name, desc]) => {
        const c = cards[id] = { bars: h('div'), strip: kit.svg(300, 56, { 'aria-label': name + ' key placement strip' }), skew: h('b'), fan: h('b'), mv: h('b') };
        return h('div', { class: 'card' }, h('h3', {}, name), h('p', {}, desc),
          c.bars, h('div', { class: 'kv' }, h('span', {}, 'Hotspot (max / avg load)'), c.skew),
          h('div', { class: 'kv' }, h('span', {}, 'Range query touches'), c.fan),
          h('div', { class: 'kv' }, h('span', {}, 'Rows moved by last reshard'), c.mv),
          h('div', { class: 'sdh-note', style: { margin: '8px 0 2px' } }, 'Key space 0-9999, colour = owning shard, height = rows:'), c.strip);
      }));

      function render() {
        for (const [id] of cols) {
          const L = model.loads(id), tot = L.reduce((a, b) => a + b, 0) || 1, mx = Math.max(...L, 1), c = cards[id];
          c.bars.textContent = '';
          L.forEach((v, i) => c.bars.append(h('div', { class: 'bar' }, h('b', { style: { color: shardColor(i) } }, 'S' + i),
            h('div', { class: 'track' }, h('i', { style: { width: (v / mx * 100) + '%', background: shardColor(i) } })), (v / tot * 100).toFixed(0) + '%')));
          const sk = skew(L); c.skew.textContent = sk.toFixed(2) + 'x' + (sk > 1.6 ? ' HOT' : ''); c.skew.className = sk > 1.6 ? 'hot' : 'ok';
          const fo = model.fanout(qStart, 1000, id); c.fan.textContent = fo + ' of ' + model.S + ' shards'; c.fan.className = fo === 1 ? 'ok' : (fo >= model.S ? 'hot' : '');
          c.mv.textContent = moved ? moved[id].toFixed(0) + '%' : '-'; c.mv.className = moved ? (moved[id] > 40 ? 'hot' : 'ok') : '';
          const cell = new Array(CELLS).fill(0), per = KEYS / CELLS; for (let k = 0; k < KEYS; k++) cell[Math.floor(k / per)] += model.counts[k];
          const cm = Math.max(...cell, 1); c.strip.textContent = '';
          const f = model.owner[id];
          for (let i = 0; i < CELLS; i++) {
            const o = f(i * per), hh = cell[i] ? Math.max(2, Math.sqrt(cell[i] / cm) * 40) : 0.5;
            c.strip.append(s('rect', { x: i * 3, y: 44 - hh, width: 2.6, height: hh, fill: o >= 0 ? shardColor(o) : 'var(--muted)' }));
          }
          c.strip.append(s('rect', { x: qStart / per * 3, y: 2, width: 1000 / per * 3, height: 44, fill: 'none', stroke: 'var(--text)', 'stroke-dasharray': '3 2', 'stroke-width': 1 }),
            s('text', { x: qStart / per * 3, y: 54, 'font-size': 8, fill: 'var(--muted)' }, 'range query'));
        }
        msgEl.textContent = msg + (model.S >= 8 ? ' (max 8 shards)' : '');
        addBtn.disabled = model.S >= 8;
      }
      el.append(h('div', { class: 'sdh-note' }, 'Pick an insert pattern, insert rows, and compare the three schemes. Then add a shard to see how many rows each one must move.'),
        kit.panel(patSel, insBtn, insBig, addBtn, rebBtn), kit.panel(slotT, qs, rnd, reset), msgEl, grid);
      ins(1000)(); msg = 'Started with 1000 sequential-id inserts: range sharding is already lopsided.'; render();
    },
  });
})();

} catch (e) { console.error('[bundle] sharding-strategies.js:', e); } })();

/* viz/snowflake-id.js */
;(function(){ try {
/* Snowflake ID layout, generation, clock hazards and comparison with other ID schemes. */
(function () {
  const EPOCH = 1288834974657n;                      // Twitter snowflake epoch (2010-11-04T01:42:54.657Z)
  function layout(dcB, mB, sB) { return { dcB, mB, sB, tsB: 63 - dcB - mB - sB }; }
  function pack(L, ts, dc, m, seq) { return (BigInt(ts) << BigInt(L.dcB + L.mB + L.sB)) | (BigInt(dc) << BigInt(L.mB + L.sB)) | (BigInt(m) << BigInt(L.sB)) | BigInt(seq); }
  function unpack(L, id) {
    const mask = b => (1n << BigInt(b)) - 1n;
    return { seq: Number(id & mask(L.sB)), m: Number((id >> BigInt(L.sB)) & mask(L.mB)), dc: Number((id >> BigInt(L.mB + L.sB)) & mask(L.dcB)), ts: Number(id >> BigInt(L.dcB + L.mB + L.sB)) };
  }
  const SAMPLE_START = Date.UTC(2024, 0, 1);
  SDH.registerViz('snowflake-id', {
    title: 'Snowflake IDs: bit layout, generation and hazards',
    description: 'A 64-bit ID built from timestamp, datacenter, machine and sequence. Resize the fields, generate IDs, decode them, overflow the sequence, roll the clock back, and compare with UUIDs, ULID and auto-increment.',
    learn: [
      'The timestamp occupies the high bits, so numeric order is time order (k-sorted across machines) and B-tree inserts stay append-friendly. Every bit you give to datacenter, machine or sequence is taken from the timestamp lifespan.',
      'Capacity is 2^sequence IDs per millisecond per machine. Shrink the sequence to 2 bits and burst: the generator must wait for the next millisecond, which is the throughput ceiling.',
      'Snowflake needs no coordination at runtime but trusts the clock: roll a machine\'s clock back with the naive generator and it re-issues IDs it already handed out (a DUPLICATE). Production generators refuse or wait.',
      'Compare the table: UUIDv4 needs no coordination but is random (bad index locality) and 128-bit; UUIDv7/ULID are time-sortable with no machine ids; auto-increment and ticket servers need a central point.'
    ],
    calc: { layout, pack, unpack, EPOCH },
    mount(el, kit) {
      const { h, s } = kit;
      if (!document.getElementById('sfk-css')) document.head.appendChild(h('style', { id: 'sfk-css' }, `
.sfk .sfk-ins{margin:0 0 6px;font-size:13px;color:var(--muted)}
.sfk svg text{fill:var(--text);font-size:10px}.sfk svg text.m{fill:var(--muted)}
.sfk .wrap{overflow-x:auto}.sfk .wrap svg{min-width:640px}
.sfk .sfk-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.sfk .sfk-dec{font:12px var(--mono);border:1px solid var(--border);border-radius:8px;background:var(--surface-2);padding:8px 12px;margin:8px 0;line-height:1.6;overflow-x:auto;white-space:pre}
.sfk .sfk-log{list-style:none;margin:6px 0;padding:0;font:11.5px var(--mono);color:var(--muted)}
.sfk .sfk-log li{padding:3px 0;border-bottom:1px dashed var(--border);overflow-wrap:anywhere}.sfk .sfk-log li.bad{color:var(--bad);font-weight:700}.sfk .sfk-log li.warn{color:var(--warn)}
.sfk table{border-collapse:collapse;width:100%;font-size:12px;min-width:640px}
.sfk th,.sfk td{border-bottom:1px solid var(--border);padding:6px 8px;text-align:left;vertical-align:top}.sfk th{color:var(--muted);font-weight:600;font-size:11px}
.sfk td.mono{font-family:var(--mono);font-size:11px;overflow-wrap:anywhere}
.sfk tr.me td{background:var(--surface-2)}
.sfk .sfk-h{margin:14px 0 4px;font-size:14px;font-weight:700}`));
      el.classList.add('sfk');
      const COL = ['var(--muted)', 'var(--accent)', 'var(--accent-2)', 'var(--good)', 'var(--warn)'];
      let dcB = 5, mB = 5, sB = 12, mode = 'naive', now = 0, dcId = 0, mId = 1, seed = 21, rnd, total = 0, dups = 0, waits = 0, seen, mach, offs, lastId = null, lastErr = '';
      const key = () => dcId + ':' + mId;
      function reset() { rnd = kit.rng(seed); now = 18000123; seen = new Set(); mach = {}; offs = {}; total = 0; dups = 0; waits = 0; lastId = null; lastErr = ''; logEl.textContent = ''; samples(); draw(); }
      const L = () => layout(dcB, mB, sB);
      function gen(logIt) {
        const l = L(), k = key(), st = mach[k] || (mach[k] = { last: -1, seq: 0 }), off = offs[k] || 0, maxSeq = (1 << sB) - 1;
        let ts = now + off;
        if (ts < st.last && mode === 'refuse') { lastErr = 'Clock moved backwards by ' + (st.last - ts) + ' ms: generator refuses to issue IDs until the clock catches up.'; if (logIt) log('REFUSED: ' + lastErr, 'warn'); return null; }
        if (ts === st.last) { st.seq++; if (st.seq > maxSeq) { waits++; now++; ts = now + off; st.seq = 0; if (logIt) log('sequence exhausted (' + (maxSeq + 1) + '/ms): waited 1 ms for the next millisecond', 'warn'); } }
        else st.seq = 0;
        st.last = ts;
        const id = pack(l, ts, dcId, mId, st.seq), dup = seen.has(id.toString()); seen.add(id.toString()); total++; if (dup) dups++;
        lastId = { id, ts, dcId, mId, seq: st.seq, dup }; lastErr = '';
        if (logIt) log(id.toString() + '  (t+' + ts + ' ms, dc ' + dcId + ', m ' + mId + ', seq ' + st.seq + ')' + (dup ? '  DUPLICATE ID ISSUED' : ''), dup ? 'bad' : '');
        return lastId;
      }
      function log(t, c) { logEl.prepend(h('li', { class: c || '' }, t)); while (logEl.children.length > 9) logEl.lastChild.remove(); }
      const logEl = h('ul', { class: 'sfk-log', 'aria-live': 'polite' });
      // ---- drawing ----
      const svg = kit.svg(720, 120, { 'aria-label': '64-bit ID layout: sign bit, timestamp, datacenter, machine, sequence' }), dyn = s('g'); svg.append(dyn);
      const dec = h('div', { class: 'sfk-dec', 'aria-live': 'polite' }), stats = { cap: kit.stat('IDs / ms / machine', '-'), fleet: kit.stat('Max fleet IDs / s', '-'), life: kit.stat('Timestamp lifespan', '-'), gen: kit.stat('Generated', 0), dup: kit.stat('Duplicates', 0), wait: kit.stat('Sequence waits', 0) };
      function draw() {
        const l = L(); dyn.textContent = '';
        const fields = [['sign', 1], ['timestamp', l.tsB], ['datacenter', l.dcB], ['machine', l.mB], ['sequence', l.sB]];
        const bits = lastId ? lastId.id.toString(2).padStart(64, '0') : ''.padStart(64, '0'), cw = 704 / 64; let pos = 0;
        dyn.append(s('text', { x: 8, y: 12, class: 'm' }, 'bit 63 (most significant)'), s('text', { x: 712, y: 12, 'text-anchor': 'end', class: 'm' }, 'bit 0'));
        fields.forEach(([nm, w], fi) => {
          if (!w) return;
          dyn.append(s('rect', { x: 8 + pos * cw, y: 20, width: w * cw - 1, height: 34, rx: 3, fill: COL[fi], opacity: .22, stroke: COL[fi], 'stroke-width': 1.5 }));
          for (let b = 0; b < w; b++) dyn.append(s('text', { x: 8 + (pos + b) * cw + cw / 2, y: 42, 'text-anchor': 'middle', style: 'font-family:var(--mono);font-size:9px' }, lastId ? bits[pos + b] : '.'));
          dyn.append(s('text', { x: 8 + pos * cw + (w * cw) / 2, y: 70, 'text-anchor': 'middle', style: 'font-weight:700;fill:' + COL[fi] }, nm), s('text', { x: 8 + pos * cw + (w * cw) / 2, y: 83, 'text-anchor': 'middle', class: 'm' }, w + ' bit' + (w > 1 ? 's' : '')));
          pos += w;
        });
        dyn.append(s('text', { x: 8, y: 108, class: 'm' }, 'ID = timestamp << ' + (l.dcB + l.mB + l.sB) + '  |  datacenter << ' + (l.mB + l.sB) + '  |  machine << ' + l.sB + '  |  sequence'));
        const msYr = 365.25 * 86400000, lifeMs = Math.pow(2, l.tsB), yrs = lifeMs / msYr;
        stats.cap.set(Math.pow(2, l.sB).toLocaleString()); stats.fleet.set(kit.fmtNum(Math.pow(2, l.dcB + l.mB) * Math.pow(2, l.sB) * 1000)); stats.life.set(yrs >= 1000 ? '>1000 yrs' : yrs.toFixed(1) + ' yrs'); stats.gen.set(total); stats.dup.set(dups); stats.wait.set(waits);
        const exp = new Date(SAMPLE_START + lifeMs); stats.life.title = 'IDs overflow around ' + (isFinite(exp.getTime()) ? exp.toISOString().slice(0, 10) : 'never');
        if (lastId) { const u = unpack(l, lastId.id);
          dec.textContent = 'ID (decimal)  ' + lastId.id.toString() + '\nID (hex)      0x' + lastId.id.toString(16) + '\ndecoded       timestamp ' + u.ts + ' ms since custom epoch  (' + new Date(SAMPLE_START + u.ts).toISOString() + ')\n              datacenter ' + u.dc + '   machine ' + u.m + '   sequence ' + u.seq + (lastId.dup ? '\nDUPLICATE: this exact ID was issued before' : '');
        } else dec.textContent = lastErr || 'Press "Generate ID" to create and decode one.';
        if (lastErr) dec.textContent += '\n' + lastErr;
        dcS.set(Math.min(dcId, Math.pow(2, l.dcB) - 1)); mS.set(Math.min(mId, Math.pow(2, l.mB) - 1));
        clk.textContent = 'virtual time t=' + now + ' ms (clock skew of selected machine: ' + (offs[key()] || 0) + ' ms)';
      }
      // sample comparison
      const b32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
      function ulid(t, r) { let s2 = ''; let x = t; for (let i = 0; i < 10; i++) { s2 = b32[x % 32] + s2; x = Math.floor(x / 32); } for (let i = 0; i < 16; i++) s2 += b32[Math.floor(r() * 32)]; return s2; }
      const hex = (r, n) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('');
      const tbody = h('tbody');
      function samples() {
        const r = kit.rng(seed + 1), t = SAMPLE_START + 1000 * 3600 * 5 + now; tbody.textContent = '';
        const rows = [
          ['Snowflake (this)', '64-bit', 'yes (k-sorted)', 'machine ids assigned once; clock must not go back', 'Great: append-friendly', pack(layout(5, 5, 12), t - SAMPLE_START, 1, 3, 7 + (now % 5)).toString()],
          ['UUIDv4', '128-bit', 'no', 'none', 'Poor: random inserts split pages', '3f2b8e1a-' + hex(r, 4) + '-4' + hex(r, 3) + '-9' + hex(r, 3) + '-' + hex(r, 12)],
          ['UUIDv7', '128-bit', 'yes (ms)', 'none', 'Good: time-ordered prefix', (t).toString(16).padStart(12, '0').replace(/^(.{8})(.{4})$/, '$1-$2') + '-7' + hex(r, 3) + '-9' + hex(r, 3) + '-' + hex(r, 12)],
          ['ULID', '128-bit (26 chars)', 'yes (ms)', 'none', 'Good; compact text', ulid(t, r)],
          ['DB auto-increment', '32/64-bit', 'yes (strict)', 'single writer or per-shard ranges; leaks volume', 'Best locality, hotspot at tail', String(184233 + total)],
          ['Ticket server (Flickr)', '64-bit', 'roughly', '1-2 central DBs (odd/even); extra hop, SPOF risk', 'Good', String(10000500 + total * 2) + ' (odd/even servers)']
        ];
        rows.forEach(r2 => tbody.append(h('tr', { class: r2[0].startsWith('Snow') ? 'me' : '' }, r2.slice(0, 5).map((c, i) => h('td', { class: i === 0 ? '' : '' }, i === 0 ? h('b', {}, c) : c)), h('td', { class: 'mono' }, r2[5]))));
      }
      // ---- controls ----
      const dcS = kit.slider('Datacenter id', { min: 0, max: 31, value: dcId, onInput: v => { dcId = Math.min(v, Math.pow(2, dcB) - 1); draw(); } }), mS = kit.slider('Machine id', { min: 0, max: 31, value: mId, onInput: v => { mId = Math.min(v, Math.pow(2, mB) - 1); draw(); } });
      const clk = h('span', { class: 'sdh-note' });
      const bitS = (label, get, set, max) => kit.slider(label, { min: 0, max, value: get(), fmt: v => v + ' bits', onInput: v => { const old = get(); set(v); const l = L(); if (l.tsB < 20) { set(old); sl[label].set(old); } dcId = Math.min(dcId, Math.pow(2, dcB) - 1); mId = Math.min(mId, Math.pow(2, mB) - 1); dcS.set(dcId); mS.set(mId); draw(); } });
      const sl = {}; sl.Datacenter = bitS('Datacenter', () => dcB, v => dcB = v, 8); sl.Machine = bitS('Machine', () => mB, v => mB = v, 12); sl.Sequence = bitS('Sequence', () => sB, v => sB = v, 16);
      const burstS = kit.slider('Burst size', { min: 2, max: 5000, value: 10, step: 1, onInput: () => { } });
      const set = f => () => { f(); draw(); samples(); };
      el.append(h('p', { class: 'sfk-ins' }, 'Set Sequence to 2 bits and click "Burst in one ms" to hit the throughput ceiling. Then press "Run rollback demo" with the naive generator, then again with "Refuse".'),
        kit.panel(sl.Datacenter, sl.Machine, sl.Sequence, kit.select('On clock rollback', [['naive', 'Naive generator'], ['refuse', 'Refuse until clock catches up']], v => { mode = v; draw(); }, mode)),
        kit.panel(dcS, mS, burstS),
        kit.panel(kit.button('Generate ID', set(() => gen(true)), { kind: 'primary' }), kit.button('Burst in one ms', set(() => { const n = burstS.get(); for (let i = 0; i < n; i++) gen(i < 6 || i > n - 3); if (n > 8) log('... ' + (n - 8) + ' more IDs generated', ''); }), { kind: 'primary' }),
          kit.button('+1 ms', set(() => { now += 1; })), kit.button('+1 s', set(() => { now += 1000; })),
          kit.button('Clock goes back 5 ms', set(() => { offs[key()] = (offs[key()] || 0) - 5; log('NTP stepped machine ' + dcId + ':' + mId + ' clock back 5 ms', 'warn'); }), { kind: 'danger' }), kit.button('Run rollback demo', set(() => { offs[key()] = 0; delete mach[key()]; for (let i = 0; i < 5; i++) { gen(true); now += 1; } offs[key()] = -5; log('NTP stepped the clock back 5 ms', 'warn'); gen(true); }), { kind: 'danger' }), kit.button('Fix clock', set(() => { offs[key()] = 0; })),
          kit.button('Reset', () => { seed = 21; reset(); }), kit.button('Randomize samples', () => { seed = 1 + Math.floor(Math.random() * 99999); reset(); })),
        clk, h('div', { class: 'wrap' }, svg), dec, h('div', { class: 'sfk-stats' }, Object.values(stats)), logEl,
        h('div', { class: 'sfk-h' }, 'Comparison with other ID schemes (sample values update as you generate)'), h('div', { class: 'wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Scheme', 'Size', 'Time-sortable', 'Coordination / caveat', 'DB index locality', 'Sample'].map(t => h('th', {}, t)))), tbody)));
      reset();
      gen(true); gen(true); draw();
    }
  });
})();

} catch (e) { console.error('[bundle] snowflake-id.js:', e); } })();

/* viz/tcp-handshake.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] tcp-handshake.js:', e); } })();

/* viz/tls-handshake.js */
;(function(){ try {
/* TLS 1.2 vs 1.3 vs resumption vs 0-RTT vs QUIC: round trips, certificate validation, time to first byte. */
SDH.registerViz('tls-handshake', {
  title: 'TLS handshake: round trips and time to first byte',
  description: 'Compare TLS 1.2, TLS 1.3, resumption, 0-RTT and QUIC on top of TCP. Drag the RTT slider to see what each extra round trip costs, inject certificate problems and toggle mutual TLS.',
  learn: [
    'TCP costs 1 RTT, then TLS 1.2 costs 2 more before the first HTTP byte can be requested, so time to first byte is 4 RTT. TLS 1.3 needs only 1 RTT of handshake (3 RTT total); resumption and 0-RTT trim further.',
    'TLS 1.3 sends the key share in the very first message, so the server can finish the key exchange in its first reply. The shared secret itself is never transmitted (ephemeral Diffie-Hellman), which also gives forward secrecy.',
    '0-RTT early data lets a resuming client send its request with the first flight (TTFB 2 RTT) but the data can be replayed by an attacker, so it is only safe for idempotent requests.',
    'The server certificate chain (leaf, intermediate, root in the trust store) must verify: signature, validity dates, hostname match (SAN) and revocation status. Any failure aborts the handshake with an alert before any application data.',
    'Mutual TLS adds a client certificate and signature in the same flights: more messages and CPU but no extra round trip. QUIC merges transport and crypto setup, saving the separate TCP round trip.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, slider, button, select, toggle, stat, loop } = kit;
      if (!document.getElementById('tl-css')) {
        const st = document.createElement('style'); st.id = 'tl-css';
        st.textContent = `.tl-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.tl-svg text{font-family:var(--font)}.tl-stats{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.tl-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:8px 0}.tl-box{border:1px solid var(--border);border-radius:8px;padding:10px;background:var(--node-fill);font-size:13px;min-width:0}.tl-box h4{margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}.tl-chk{display:flex;gap:6px;margin:3px 0;font-size:12px}.tl-chk.ok b{color:var(--good)}.tl-chk.no b{color:var(--bad)}.tl-chk.sk{color:var(--muted)}.tl-chain{display:flex;flex-direction:column;gap:4px;margin-bottom:8px}.tl-cert{border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:12px}.tl-cert.bad{border-color:var(--bad);color:var(--bad)}.tl-note{margin:6px 0;padding:8px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:13px}@media (max-width:700px){.tl-grid{grid-template-columns:1fr}}`;
        document.head.appendChild(st);
      }
      const VERS = [['tls12', 'TLS 1.2 (full handshake)'], ['tls12r', 'TLS 1.2 session resumption'], ['tls13', 'TLS 1.3 (full handshake)'], ['tls13r', 'TLS 1.3 resumption (PSK)'], ['tls13z', 'TLS 1.3 0-RTT early data'], ['quic', 'QUIC + TLS 1.3 (HTTP/3)'], ['quicz', 'QUIC 0-RTT resumption']];
      let ver = 'tls13', RTT = 80, mtls = false, bad = 'none', rev = 1e9, acc = 0;
      const rm = kit.prefersReducedMotion();

      function build(v) {
        const m = [], P = (t, d, l, ph, extra) => m.push(Object.assign({ t, d, l, ph }, extra));
        const quic = v.startsWith('quic'), t12 = v.startsWith('tls12'), res = v.endsWith('r') && v !== 'tls12r' || v === 'tls12r' || v === 'quicz';
        let b = 0; // base time where TLS starts
        if (!quic) { P(0, 'c', 'SYN', 'tcp'); P(0.5, 's', 'SYN-ACK', 'tcp'); P(1, 'c', 'ACK', 'tcp'); b = 1; }
        const GET = 'HTTP GET /', RESP = 'HTTP response (first byte)';
        let segs;
        if (v === 'tls12') {
          P(b, 'c', 'ClientHello (versions, ciphers, random, key_share offered later)', 'tls');
          P(b + 0.5, 's', 'ServerHello, Certificate chain, ServerKeyExchange (ECDHE share + signature), ServerHelloDone' + (mtls ? ', CertificateRequest' : ''), 'tls', { cert: true });
          P(b + 1, 'c', (mtls ? 'Certificate, ' : '') + 'ClientKeyExchange (ECDHE share), ' + (mtls ? 'CertificateVerify, ' : '') + 'ChangeCipherSpec, Finished', 'tls');
          P(b + 1.5, 's', 'ChangeCipherSpec, Finished', 'tls');
          P(b + 2, 'c', GET, 'http'); P(b + 2.5, 's', RESP, 'http'); segs = [1, 2, 1];
        } else if (v === 'tls12r') {
          P(b, 'c', 'ClientHello + session ID / ticket', 'tls');
          P(b + 0.5, 's', 'ServerHello, ChangeCipherSpec, Finished (no certificate, no key exchange)', 'tls');
          P(b + 1, 'c', 'ChangeCipherSpec, Finished + ' + GET, 'http'); P(b + 1.5, 's', RESP, 'http'); segs = [1, 1, 1];
        } else if (v === 'tls13' || v === 'tls13r') {
          const r = v === 'tls13r';
          P(b, 'c', 'ClientHello + key_share (ECDHE)' + (r ? ' + PSK ticket' : ''), 'tls');
          P(b + 0.5, 's', 'ServerHello + key_share, then ENCRYPTED: EncryptedExtensions, ' + (r ? 'Finished' : (mtls ? 'CertificateRequest, ' : '') + 'Certificate chain, CertificateVerify, Finished'), 'tls', { cert: !r });
          P(b + 1, 'c', (mtls && !r ? 'Certificate, CertificateVerify, ' : '') + 'Finished + ' + GET, 'http'); P(b + 1.5, 's', RESP, 'http'); segs = [1, 1, 1];
        } else if (v === 'tls13z') {
          P(b, 'c', 'ClientHello + key_share + PSK + early_data: ' + GET + ' (0-RTT, replayable!)', 'http');
          P(b + 0.5, 's', 'ServerHello, EncryptedExtensions, Finished + ' + RESP, 'http'); segs = [1, 0, 1];
        } else if (v === 'quic') {
          P(0, 'c', 'QUIC Initial: ClientHello + key_share (transport + crypto in one)', 'tls');
          P(0.5, 's', 'Initial/Handshake: ServerHello, ' + (mtls ? 'CertificateRequest, ' : '') + 'Certificate chain, CertificateVerify, Finished', 'tls', { cert: true });
          P(1, 'c', (mtls ? 'Certificate, CertificateVerify, ' : '') + 'Finished + HTTP/3 GET', 'http'); P(1.5, 's', RESP, 'http'); segs = [0, 1, 1];
        } else {
          P(0, 'c', 'QUIC Initial + 0-RTT: HTTP/3 GET (replayable)', 'http'); P(0.5, 's', 'Handshake done + ' + RESP, 'http'); segs = [0, 0, 1];
        }
        const last = m[m.length - 1]; const ttfb = last.t + 0.5;
        return { m, segs, ttfb, tlsStart: b, quic, t12 };
      }
      const CHAIN = [['Leaf: www.example.com', 'SAN: www.example.com, example.com; signed by Intermediate'], ['Intermediate CA: Example Issuing CA 1', 'signed by Root'], ['Root CA: Example Root (in browser/OS trust store)', 'self-signed; trusted a priori']];
      function checks() {
        const out = [
          ['Signature chain: leaf signed by intermediate, intermediate by root', bad === 'untrusted' ? 'Chain ends in a root NOT in the trust store (or self-signed)' : null, 'untrusted_root: unknown_ca'],
          ['Root is in the client trust store', bad === 'untrusted' ? 'Unknown certificate authority' : null, 'unknown_ca'],
          ['Validity dates (notBefore <= now <= notAfter)', bad === 'expired' ? 'Certificate expired yesterday' : null, 'certificate_expired'],
          ['Hostname matches a SAN entry', bad === 'hostname' ? 'Requested www.example.com but certificate is for other.example.org' : null, 'bad_certificate (hostname mismatch)'],
          ['Not revoked (OCSP stapling / CRL)', bad === 'revoked' ? 'Certificate status: REVOKED' : null, 'certificate_revoked']
        ];
        return out;
      }
      const hint = h('p', { class: 'tl-hint' }, 'Pick a protocol variant and drag RTT. Compare the bars, then replay the messages, add mutual TLS or break the certificate.');
      const selV = select('Protocol', VERS, v => { ver = v; rev = 1e9; render(); }, ver);
      const sRTT = slider('RTT', { min: 10, max: 400, step: 10, value: RTT, fmt: v => v + ' ms', onInput: v => { RTT = v; render(); } });
      const tM = toggle('Mutual TLS (client certificate)', v => { mtls = v; render(); }, false);
      const selB = select('Server certificate', [['none', 'Valid'], ['expired', 'Expired'], ['hostname', 'Hostname mismatch'], ['untrusted', 'Untrusted root'], ['revoked', 'Revoked']], v => { bad = v; render(); }, bad);
      const bRe = button('Replay', () => { rev = rm ? 99 : 0; if (!rm) lp.start(); render(); }, { kind: 'primary' });
      const bStep = button('Step', () => { rev = Math.min(99, (rev > 1e8 ? 0 : rev) + 1); render(); });
      const bAll = button('Show all', () => { rev = 1e9; render(); });
      const bReset = button('Reset', () => { ver = 'tls13'; RTT = 80; mtls = false; bad = 'none'; rev = 1e9; sRTT.set(80); selV.querySelector('select').value = 'tls13'; selB.querySelector('select').value = 'none'; el.querySelector('.sdh-toggle input').checked = false; render(); });
      const bRand = button('Randomize RTT', () => { RTT = 10 + 10 * Math.floor(Math.random() * 40); sRTT.set(RTT); render(); });
      const view = svg(960, 400, { class: 'tl-svg', 'aria-label': 'TLS handshake message sequence' });
      const bars = svg(960, 250, { class: 'tl-svg', 'aria-label': 'Time to first byte comparison' });
      const stats = [stat('Time to first byte'), stat('Round trips'), stat('Before app data'), stat('vs TLS 1.2 full')];
      const chainBox = h('div', { class: 'tl-box' }), keyBox = h('div', { class: 'tl-box' });
      const note = h('div', { class: 'tl-note', 'aria-live': 'polite' });
      el.append(hint, h('div', { class: 'sdh-controls' }, selV, sRTT), h('div', { class: 'sdh-controls' }, tM, selB), h('div', { class: 'sdh-controls' }, bRe, bStep, bAll, bReset, bRand),
        view, h('div', { class: 'tl-stats' }, stats), note, h('div', { class: 'sdh-note' }, 'Time to first byte for every variant at this RTT (TCP + TLS + HTTP):'), bars, h('div', { class: 'tl-grid' }, chainBox, keyBox));
      const failIdx = () => checks().findIndex(c => c[1]);
      const ms = r => Math.round(r * RTT) + ' ms';
      function render() {
        const B = build(ver), ck = checks(), fi = failIdx(), usesCert = B.m.some(x => x.cert);
        let msgs = B.m.slice(), aborted = false;
        if (fi >= 0 && usesCert) { const ci = msgs.findIndex(x => x.cert); msgs = msgs.slice(0, ci + 1); msgs.push({ t: msgs[ci].t + 0.5, d: 'c', l: 'ALERT: ' + ck[fi][2] + ' - handshake aborted', ph: 'bad' }); aborted = true; }
        const g = [s('defs', {}, ['tcp', 'tls', 'http', 'bad'].map(k => s('marker', { id: 'tl-ar-' + k, markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: { tcp: 'var(--accent-2)', tls: 'var(--accent)', http: 'var(--good)', bad: 'var(--bad)' }[k] }))))];
        const XC = 250, XS = 710, RH = 58, H = 40 + msgs.length * RH + 10; view.setAttribute('viewBox', `0 0 960 ${H}`);
        g.push(s('text', { x: XC, y: 16, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Client'), s('text', { x: XS, y: 16, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--text)' }, 'Server'));
        g.push(s('line', { x1: XC, x2: XC, y1: 24, y2: H - 6, stroke: 'var(--border)', 'stroke-width': 2 }), s('line', { x1: XS, x2: XS, y1: 24, y2: H - 6, stroke: 'var(--border)', 'stroke-width': 2 }));
        msgs.forEach((m, i) => {
          if (i > rev) return; const y0 = 34 + i * RH, y1 = y0 + 52, ya = y0 + 34, c2s = m.d === 'c', col = { tcp: 'var(--accent-2)', tls: 'var(--accent)', http: 'var(--good)', bad: 'var(--bad)' }[m.ph];
          g.push(s('text', { x: 8, y: y0 + 40, 'font-size': 11, 'font-family': 'var(--mono)', fill: 'var(--muted)' }, m.t.toFixed(1) + ' RTT'), s('text', { x: 8, y: y0 + 52, 'font-size': 10, fill: 'var(--muted)' }, ms(m.t)));
          g.push(s('line', { x1: c2s ? XC + 3 : XS - 3, y1: ya, x2: c2s ? XS - 6 : XC + 6, y2: y1, stroke: col, 'stroke-width': 2.2, 'marker-end': `url(#tl-ar-${m.ph})` }));
          const words = m.l, maxc = 78; const lines = []; let cur = ''; words.split(' ').forEach(w => { if ((cur + ' ' + w).length > maxc) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }); if (cur) lines.push(cur);
          lines.slice(0, 3).forEach((ln, k) => g.push(s('text', { x: (XC + XS) / 2, y: ya - 5 - (Math.min(lines.length, 3) - 1 - k) * 11 - (c2s ? 0 : 0), 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 600, fill: col }, ln)));
        });
        view.replaceChildren(...g);
        // stats
        const base = build('tls12').ttfb;
        const tt = aborted ? null : B.ttfb;
        stats[0].set(aborted ? 'never (aborted)' : ms(tt)); stats[1].set(aborted ? '-' : tt + ' RTT'); stats[2].set(aborted ? '-' : ms(B.m.findIndex(x => x.ph === 'http') >= 0 ? B.m.find(x => x.ph === 'http').t : 0));
        stats[3].set(aborted ? '-' : tt === base ? 'baseline' : ms(base - tt) + ' faster');
        const phaseTxt = { tls12: 'TLS 1.2: ClientHello; server flight with certificate and ECDHE share; client key exchange + Finished; server Finished. Two full round trips before the client may send the request.', tls12r: 'Resumption skips certificates and key exchange: the abbreviated handshake costs 1 RTT.', tls13: 'TLS 1.3: the key share rides in the ClientHello, so the server answers with everything (including encrypted certificate and Finished) in one flight. The client sends its request with its own Finished: 1 RTT of handshake.', tls13r: 'PSK resumption in 1.3 is still 1 RTT but skips the certificate chain and signature (smaller, cheaper).', tls13z: '0-RTT: the request travels with the ClientHello using keys from the previous session. Fastest, but an attacker can replay the early data, so only idempotent requests are safe.', quic: 'QUIC runs over UDP and integrates TLS 1.3 in its handshake, so there is no separate TCP round trip: 1 RTT to first request.', quicz: 'QUIC with a resumed session can send the request in the very first packet.' };
        note.textContent = aborted ? 'Handshake aborted: the client rejected the certificate and sent the ' + ck[fi][2] + ' alert. No application data is ever sent, which is the point of certificate validation.' : phaseTxt[ver] + (mtls && B.m.some(x => x.cert) ? ' With mTLS the server also sends CertificateRequest and the client adds Certificate + CertificateVerify to its flight: more bytes and CPU, same round trips.' : '');
        // bars
        const bg = [], X0 = 230, W = 540;
        const maxR = 4.2; VERS.forEach(([k, name], i) => {
          const b = build(k), y = 20 + i * 32, sc = W / maxR, segs = b.segs, cols = ['var(--accent-2)', 'var(--accent)', 'var(--good)'];
          let x = X0; segs.forEach((r, j) => { if (r > 0) { bg.push(s('rect', { x, y, width: r * sc, height: 22, rx: 3, fill: cols[j], opacity: k === ver ? 1 : 0.55 })); if (r * sc > 40) bg.push(s('text', { x: x + 5, y: y + 15, 'font-size': 10, fill: 'var(--bg)', 'font-weight': 700 }, ['TCP', 'TLS', 'HTTP'][j] + ' ' + r)); x += r * sc; } });
          bg.push(s('text', { x: X0 - 8, y: y + 15, 'text-anchor': 'end', 'font-size': 11, 'font-weight': k === ver ? 700 : 400, fill: 'var(--text)' }, name.replace(' (full handshake)', '').replace(' (HTTP/3)', '')));
          bg.push(s('text', { x: x + 6, y: y + 15, 'font-size': 11, fill: 'var(--text)', 'font-family': 'var(--mono)' }, ms(b.ttfb) + ' (' + b.ttfb + ' RTT)'));
        });
        bars.replaceChildren(...bg);
        // chain
        chainBox.replaceChildren(h('h4', {}, 'Certificate chain validation (client side)'), h('div', { class: 'tl-chain' }, CHAIN.map((c, i) => h('div', { class: 'tl-cert' + ((fi === 2 && i === 0 && bad === 'expired') || (bad === 'hostname' && i === 0) || (bad === 'untrusted' && i === 2) || (bad === 'revoked' && i === 0) ? ' bad' : '') }, h('b', {}, c[0]), h('div', { style: { color: 'var(--muted)', fontSize: '11px' } }, c[1])))),
          ...ck.slice(1).map((c, i) => { const failed = !!c[1], skipped = fi >= 0 && !failed && ck.slice(1).findIndex(x => x[1]) < i; return h('div', { class: 'tl-chk ' + (failed ? 'no' : skipped ? 'sk' : 'ok') }, h('b', {}, failed ? 'FAIL' : skipped ? 'skip' : 'OK'), h('span', {}, c[0] + (failed ? ' - ' + c[1] : ''))); }));
        keyBox.replaceChildren(h('h4', {}, 'Key exchange (conceptual)'), h('div', {}, 'Client picks secret a and sends A = g^a. Server picks secret b and sends B = g^b (signed with its certificate key so nobody can swap it). Both compute g^(ab). That shared secret derives the session keys and is never sent on the wire.'), h('div', { style: { marginTop: '6px', color: 'var(--muted)' } }, 'Ephemeral keys mean a later server key leak cannot decrypt recorded traffic (forward secrecy). TLS 1.2 allowed static RSA key exchange without that property; TLS 1.3 removed it. Authentication comes from the certificate signature, confidentiality from the derived keys.'));
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; if (acc > 700) { acc = 0; rev++; if (rev > 20) { rev = 1e9; lp.stop(); } render(); } });
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] tls-handshake.js:', e); } })();

/* viz/two-phase-commit.js */
;(function(){ try {
/* Two-phase commit: step through scenarios, failures, locks and recovery. */
SDH.registerViz('two-phase-commit', {
  title: 'Two-phase commit: voting, blocking and recovery',
  description: 'Step through a coordinator and three participants. Inject a NO vote, a participant crash or a coordinator crash and watch locks, in-doubt state and recovery logs.',
  learn: [
    'Phase 1 collects votes; phase 2 distributes the decision. The commit point is the coordinator durably logging COMMIT, not the participants acting on it.',
    'After a participant votes YES it is "in doubt": it must keep its locks and cannot unilaterally commit or abort until it learns the outcome.',
    'If the coordinator crashes after participants voted YES, they are BLOCKED holding locks (minutes of lock time instead of milliseconds) until the coordinator recovers. This is the central weakness of 2PC.',
    'Write-ahead logs make crash recovery deterministic: a participant with PREPARE but no outcome asks the coordinator; a coordinator with no decision record aborts (presumed abort).',
    'Three-phase commit adds a PRE-COMMIT phase so a timeout is safe to act on and the block disappears, at the cost of an extra round trip and the assumption of no network partitions, which is why real systems usually prefer consensus-based commit or sagas.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, select, toggle, button, loop } = kit;
      if (!document.getElementById('tp-css')) {
        const st = document.createElement('style'); st.id = 'tp-css';
        st.textContent = `.tp-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.tp-cards,.tp-wal{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:6px 0}.tp-card{border:1px solid var(--border);background:var(--node-fill);border-radius:8px;padding:8px;font-size:12px;min-width:0}.tp-card b{font-size:13px;display:block}.tp-badge{display:inline-block;padding:1px 7px;border-radius:10px;font-size:11px;font-weight:600;margin:3px 3px 0 0;border:1px solid var(--border)}.tp-b-good{color:var(--good);border-color:var(--good)}.tp-b-bad{color:var(--bad);border-color:var(--bad)}.tp-b-warn{color:var(--warn);border-color:var(--warn)}.tp-b-acc{color:var(--accent);border-color:var(--accent)}.tp-b-mut{color:var(--muted)}.tp-wal div{border:1px dashed var(--border);border-radius:6px;padding:6px;font:11px var(--mono);color:var(--muted);min-height:3.2em;min-width:0}.tp-wal div span{display:block;color:var(--text)}.tp-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px;min-height:3em}.tp-note.tp-warn{border-color:var(--warn)}.tp-note.tp-bad{border-color:var(--bad)}.tp-note.tp-good{border-color:var(--good)}.tp-svg text{font-family:var(--font)}.tp-lock{font-weight:700}@media (max-width:560px){.tp-cards,.tp-wal{grid-template-columns:repeat(2,1fr)}}`;
        document.head.appendChild(st);
      }
      const N = ['C', 'P1', 'P2', 'P3'], NAME = { C: 'Coordinator', P1: 'Participant 1', P2: 'Participant 2', P3: 'Participant 3' };
      const LX = { C: 120, P1: 360, P2: 600, P3: 840 };
      const PS = ['P1', 'P2', 'P3'];
      const all = (from, to, lbl, kind) => PS.map(p => from === 'C' ? [from, p, lbl, kind] : [p, 'C', lbl, kind]);
      const setAll = (o) => { const r = {}; PS.forEach(p => { r[p] = o; }); return r; };
      const T0 = { dt: 0.001, ph: 'Setup', set: Object.assign({ C: { st: 'collecting', log: 'BEGIN tx' } }, setAll({ st: 'active', lock: true })), note: 'The transaction has been executed on every participant (for example debit, credit, stock update). Each one holds row locks on the data it touched. The coordinator logs BEGIN.' };
      const PREP = { dt: 0.005, ph: 'Phase 1: voting', msgs: all('C', 'P', 'PREPARE?'), set: { C: { log: 'sent PREPARE' } }, note: 'Phase 1 (voting). The coordinator asks every participant: can you commit this?' };

      function scripts(sc, p3) {
        const yes = (ps) => ps.map(p => [p, 'C', 'YES']);
        const rdy = (ps) => { const r = {}; ps.forEach(p => { r[p] = { st: 'ready', log: 'PREPARE (forced to disk)' }; }); return r; };
        if (sc === 'happy' && !p3) return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: all('P', 'C', 'VOTE YES'), set: rdy(PS), tone: 'warn', note: 'Each participant force-writes a PREPARE record to its log, then votes YES. From this moment it is IN DOUBT: it promised it can commit, so it keeps its locks and may not abort on its own.' },
          { dt: 0.005, ph: 'Commit point', set: { C: { st: 'committing', log: 'COMMIT (forced) = commit point' } }, note: 'All votes are YES, so the coordinator writes COMMIT to its durable log. This single write is the commit point: the transaction is now committed even if everything crashes.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: all('C', 'P', 'COMMIT'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'committed', lock: false, log: 'COMMIT' } }))), tone: 'good', note: 'Phase 2. Participants log COMMIT, apply it and release their locks. Total lock time: a few milliseconds.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: all('P', 'C', 'ACK'), set: { C: { st: 'done', log: 'END (forget tx)' } }, tone: 'good', note: 'Participants acknowledge; the coordinator writes END and can forget the transaction. Cost: 2 round trips and 4 forced log writes.' }];
        if (sc === 'happy' && p3) return [T0,
          { dt: 0.005, ph: '3PC phase 1', msgs: all('C', 'P', 'CAN-COMMIT?'), set: { C: { log: 'sent CAN-COMMIT' } }, note: '3PC phase 1 is the same voting round as 2PC prepare.' },
          { dt: 0.01, ph: '3PC phase 1', msgs: all('P', 'C', 'YES'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'ready', log: 'voted YES (uncertain)' } }))), tone: 'warn', note: 'Participants vote YES and are still uncertain. Rule: a timeout in this state means ABORT.' },
          { dt: 0.005, ph: '3PC phase 2', msgs: all('C', 'P', 'PRE-COMMIT'), set: Object.assign({ C: { log: 'PRE-COMMIT' } }, ...PS.map(p => ({ [p]: { st: 'precommit', log: 'PRE-COMMIT received' } }))), tone: 'warn', note: 'The extra phase. Every participant now KNOWS that everyone voted YES. Rule: a timeout in this state means COMMIT. Locks are still held.' },
          { dt: 0.005, ph: '3PC phase 2', msgs: all('P', 'C', 'ACK'), set: {}, note: 'Participants acknowledge the pre-commit.' },
          { dt: 0.005, ph: '3PC phase 3', msgs: all('C', 'P', 'DO-COMMIT'), set: Object.assign({ C: { st: 'done', log: 'COMMIT, END' } }, ...PS.map(p => ({ [p]: { st: 'committed', lock: false, log: 'COMMIT' } }))), tone: 'good', note: 'Commit. Cost compared with 2PC: one extra round trip on every transaction.' }];
        if (sc === 'vote-no') return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: [['P1', 'C', 'YES'], ['P2', 'C', 'NO'], ['P3', 'C', 'YES']], set: Object.assign({ P2: { st: 'aborted', lock: false, log: 'ABORT (voted NO)' } }, rdy(['P1', 'P3'])), tone: 'warn', note: 'P2 cannot commit (say, a constraint failed). It aborts locally right away and releases its locks. P1 and P3 vote YES and become in doubt.' },
          { dt: 0.005, ph: 'Decision', set: { C: { st: 'aborting', log: 'ABORT (forced)' } }, note: 'One NO is enough: the coordinator logs ABORT. Decision: abort the whole transaction.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: [['C', 'P1', 'ABORT'], ['C', 'P3', 'ABORT']], set: { P1: { st: 'aborted', lock: false, log: 'ABORT' }, P3: { st: 'aborted', lock: false, log: 'ABORT' } }, tone: 'good', note: 'P1 and P3 roll back and release locks. Atomicity holds: nobody committed.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: [['P1', 'C', 'ACK'], ['P3', 'C', 'ACK']], set: { C: { st: 'done', log: 'END' } }, note: 'Acknowledged; the coordinator forgets the transaction.' }];
        if (sc === 'p2-crash') return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: [['P1', 'C', 'YES'], ['P3', 'C', 'YES']], set: Object.assign({ P2: { up: false, st: 'crashed', lock: false } }, rdy(['P1', 'P3'])), tone: 'bad', note: 'P2 crashes before it voted. P1 and P3 vote YES and are now in doubt. P2 loses its uncommitted work and in-memory locks along with the process.' },
          { dt: 10, ph: 'Timeout', set: { C: { st: 'aborting', log: 'timeout waiting for P2 -> ABORT (forced)' } }, tone: 'warn', note: 'The coordinator never receives a vote from P2. It may abort unilaterally: no vote means abort. P1 and P3 were waiting, locks held, for the whole timeout (10 s here).' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: [['C', 'P1', 'ABORT'], ['C', 'P2', 'ABORT', 'lost'], ['C', 'P3', 'ABORT']], set: { P1: { st: 'aborted', lock: false, log: 'ABORT' }, P3: { st: 'aborted', lock: false, log: 'ABORT' } }, note: 'P1 and P3 roll back. The ABORT to P2 is lost because P2 is down.' },
          { dt: 5, ph: 'Recovery', set: { P2: { up: true, st: 'aborted', lock: false, log: 'recovery: no PREPARE record -> ABORT' }, C: { st: 'done', log: 'END' } }, tone: 'good', note: 'P2 restarts and reads its log: no PREPARE record means it never promised anything, so it aborts on its own. Safe.' }];
        if (sc === 'p3-crash') return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: all('P', 'C', 'VOTE YES'), set: rdy(PS), tone: 'warn', note: 'All three participants force-write PREPARE and vote YES.' },
          { dt: 0.005, ph: 'Commit point', set: { C: { st: 'committing', log: 'COMMIT (forced) = commit point' } }, note: 'The coordinator logs COMMIT. The transaction is committed from now on.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: [['C', 'P1', 'COMMIT'], ['C', 'P2', 'COMMIT'], ['C', 'P3', 'COMMIT', 'lost']], set: { P1: { st: 'committed', lock: false, log: 'COMMIT' }, P2: { st: 'committed', lock: false, log: 'COMMIT' }, P3: { up: false, st: 'crashed' } }, tone: 'bad', note: 'P3 crashes before the COMMIT arrives. P1 and P2 commit. P3 is down but its PREPARE record and locks are durable.' },
          { dt: 20, ph: 'Waiting', set: {}, tone: 'warn', note: 'The coordinator keeps retrying COMMIT to P3. Anyone reading P3 data is blocked on its locks while P3 is down (20 s here).' },
          { dt: 0.01, ph: 'Recovery', msgs: [['P3', 'C', 'OUTCOME?'], ['C', 'P3', 'COMMIT']], set: { P3: { up: true, st: 'committed', lock: false, log: 'recovery: PREPARE w/o outcome -> asked C -> COMMIT' }, C: { st: 'done', log: 'END' } }, tone: 'good', note: 'P3 restarts, finds PREPARE without an outcome in its log (in doubt) and asks the coordinator. The coordinator answers COMMIT from its log. Eventual atomicity is preserved.' }];
        if (sc === 'coord-pre' && !p3) return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: all('P', 'C', 'VOTE YES'), set: rdy(PS), tone: 'warn', note: 'All participants voted YES and are in doubt.' },
          { dt: 0.001, ph: 'Coordinator crash', set: { C: { up: false, st: 'crashed' } }, tone: 'bad', note: 'The coordinator crashes BEFORE writing a decision. Nobody knows the outcome.' },
          { dt: 30, ph: 'BLOCKED', msgs: [['P1', 'P2', 'status?'], ['P2', 'P3', 'status?'], ['P3', 'P1', 'status?']], set: {}, tone: 'bad', note: 'Participants time out and ask each other, but every peer is also READY and has seen no decision. They cannot COMMIT (maybe the coordinator decided to abort) and cannot ABORT (maybe it decided to commit). They are BLOCKED, locks held (30 s and counting).' },
          { dt: 300, ph: 'BLOCKED', set: {}, tone: 'bad', note: 'Five minutes later: still blocked. Every other transaction touching these rows queues behind the locks. This is why 2PC reduces availability.' },
          { dt: 1, ph: 'Recovery', msgs: [['C', 'P1', 'ABORT'], ['C', 'P2', 'ABORT'], ['C', 'P3', 'ABORT']], set: Object.assign({ C: { up: true, st: 'done', log: 'recovery: no decision -> presumed ABORT' } }, ...PS.map(p => ({ [p]: { st: 'aborted', lock: false, log: 'ABORT' } }))), tone: 'good', note: 'Only when the coordinator restarts and reads its log can the group finish. No decision record means presumed abort, so it sends ABORT. The lock time was set by the coordinator outage, not by the work.' }];
        if (sc === 'coord-pre' && p3) return [T0,
          { dt: 0.005, ph: '3PC phase 1', msgs: all('C', 'P', 'CAN-COMMIT?'), set: { C: { log: 'sent CAN-COMMIT' } }, note: 'Voting round, as in 2PC.' },
          { dt: 0.01, ph: '3PC phase 1', msgs: all('P', 'C', 'YES'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'ready', log: 'voted YES (uncertain)' } }))), tone: 'warn', note: 'Everyone voted YES. Participants are uncertain.' },
          { dt: 0.001, ph: 'Coordinator crash', set: { C: { up: false, st: 'crashed' } }, tone: 'bad', note: 'The coordinator crashes before sending PRE-COMMIT.' },
          { dt: 10, ph: 'Timeout rule', set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'aborted', lock: false, log: 'timeout while uncertain -> ABORT' } }))), tone: 'good', note: 'No participant received PRE-COMMIT, so none can have committed. The 3PC rule "uncertain + timeout = abort" is safe, so they abort and free their locks after 10 s. No blocking.' },
          { dt: 1, ph: 'Recovery', set: { C: { up: true, st: 'done', log: 'recovery: participants aborted -> ABORT' } }, note: 'Caveat: this relies on bounded delays and no network partitions. With a partition, one side could time out and abort while another side committed, which is why production systems use consensus (Paxos/Raft) based commit instead.' }];
        if (sc === 'coord-post' && !p3) return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: all('P', 'C', 'VOTE YES'), set: rdy(PS), tone: 'warn', note: 'All participants voted YES and are in doubt.' },
          { dt: 0.005, ph: 'Commit point', set: { C: { st: 'committing', log: 'COMMIT (forced) = commit point' } }, note: 'The coordinator logs the COMMIT decision. The transaction is now committed.' },
          { dt: 0.001, ph: 'Coordinator crash', set: { C: { up: false, st: 'crashed' } }, tone: 'bad', note: 'The coordinator crashes before sending COMMIT to anyone. The decision exists only in its log.' },
          { dt: 60, ph: 'BLOCKED', msgs: [['P1', 'P2', 'status?'], ['P2', 'P3', 'status?']], set: {}, tone: 'bad', note: 'Participants are in doubt and nobody has heard the decision. They are blocked with locks held, even though the transaction really is committed. 60 s and counting.' },
          { dt: 1, ph: 'Recovery', msgs: all('C', 'P', 'COMMIT'), set: Object.assign({ C: { up: true, st: 'done', log: 'recovery: found COMMIT -> resend' } }, ...PS.map(p => ({ [p]: { st: 'committed', lock: false, log: 'COMMIT' } }))), tone: 'good', note: 'The coordinator restarts, reads COMMIT from its log and resends it. Participants commit and release locks. Correct, but only after the coordinator came back.' }];
        if (sc === 'coord-post' && p3) return [T0,
          { dt: 0.005, ph: '3PC phase 1', msgs: all('C', 'P', 'CAN-COMMIT?'), set: {}, note: 'Voting.' },
          { dt: 0.01, ph: '3PC phase 1', msgs: all('P', 'C', 'YES'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'ready', log: 'voted YES (uncertain)' } }))), tone: 'warn', note: 'All YES.' },
          { dt: 0.005, ph: '3PC phase 2', msgs: all('C', 'P', 'PRE-COMMIT'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'precommit', log: 'PRE-COMMIT received' } }))), tone: 'warn', note: 'Everyone now knows the vote was unanimous.' },
          { dt: 0.001, ph: 'Coordinator crash', set: { C: { up: false, st: 'crashed' } }, tone: 'bad', note: 'The coordinator crashes after PRE-COMMIT, before DO-COMMIT.' },
          { dt: 10, ph: 'Timeout rule', set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'committed', lock: false, log: 'timeout in PRE-COMMIT -> COMMIT' } }))), tone: 'good', note: 'Rule: in PRE-COMMIT a timeout means COMMIT, because everyone voted YES. Participants finish without the coordinator. No blocking.' },
          { dt: 1, ph: 'Recovery', set: { C: { up: true, st: 'done', log: 'recovery: participants committed' } }, note: 'The coordinator rejoins and learns the outcome. Still unsafe under network partitions, and the price is an extra round trip on every transaction.' }];
        return [T0];
      }
      const SCN = [['happy', 'Happy path'], ['vote-no', 'Participant 2 votes NO'], ['p2-crash', 'Participant 2 crashes before voting'], ['p3-crash', 'Participant 3 crashes after voting YES'], ['coord-pre', 'Coordinator crashes after votes, before decision'], ['coord-post', 'Coordinator crashes after logging COMMIT, before sending']];
      let sc = 'happy', p3 = false, idx = 0, steps = scripts(sc, p3);
      const rm = kit.prefersReducedMotion();
      let playing = false, acc = 0;
      const hint = h('p', { class: 'tp-hint' }, 'Choose a scenario and press Next step. Watch the lock badges and the write-ahead logs; try the coordinator-crash cases.');
      const selS = select('Scenario', SCN, v => { sc = v; load(); }, sc);
      const tg = toggle('Show 3PC instead of 2PC', v => { p3 = v; load(); }, false);
      const bPrev = button('Back', () => { if (idx > 0) { idx--; render(); } });
      const bNext = button('Next step', () => { if (idx < steps.length - 1) { idx++; render(); } else { playing = false; } }, { kind: 'primary' });
      const bPlay = button('Auto-play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Auto-play'; acc = 0; playing ? lp.start() : lp.stop(); });
      const bReset = button('Reset', () => { idx = 0; playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); render(); });
      const bRand = button('Randomize scenario', () => { const k = SCN[Math.floor(Math.random() * SCN.length)][0]; sc = k; selS.querySelector('select').value = k; load(); });
      const cards = h('div', { class: 'tp-cards' }), wal = h('div', { class: 'tp-wal' }), view = svg(960, 400, { class: 'tp-svg', 'aria-label': 'Sequence diagram of messages between coordinator and participants' });
      const note = h('div', { class: 'tp-note', 'aria-live': 'polite' }), p3note = h('p', { class: 'sdh-note' });
      el.append(hint, h('div', { class: 'sdh-controls' }, selS, tg), h('div', { class: 'sdh-controls' }, bPrev, bNext, rm ? null : bPlay, bReset, bRand), cards, view, note, h('div', { class: 'sdh-note' }, 'Write-ahead log (durable, survives a crash):'), wal, p3note);
      function load() { steps = scripts(sc, p3); idx = 0; playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); render(); }
      const fmtT = t => t < 1 ? Math.max(1, Math.round(t * 1000)) + ' ms' : t < 90 ? t.toFixed(t < 10 ? 1 : 0) + ' s' : (t / 60).toFixed(1) + ' min';
      function fold(k) {
        const st = {}; N.forEach(n => { st[n] = { st: n === 'C' ? 'init' : 'idle', up: true, lock: false, since: 0, wal: [] }; });
        let t = 0;
        for (let i = 0; i <= k; i++) {
          const stp = steps[i]; t += stp.dt || 0;
          Object.entries(stp.set || {}).forEach(([n, v]) => {
            const o = st[n]; if (!o) return;
            if (v.st) o.st = v.st; if ('up' in v) o.up = v.up;
            if ('lock' in v) { if (v.lock && !o.lock) o.since = t - (stp.dt || 0); o.lock = v.lock; }
            if (v.log) o.wal.push(v.log);
          });
        }
        return { st, t };
      }
      const TONE = { init: ['tp-b-mut', 'not started'], idle: ['tp-b-mut', 'idle'], active: ['tp-b-acc', 'working'], ready: ['tp-b-warn', 'READY (in doubt)'], precommit: ['tp-b-warn', 'PRE-COMMITTED'], committed: ['tp-b-good', 'COMMITTED'], aborted: ['tp-b-bad', 'ABORTED'], crashed: ['tp-b-bad', 'CRASHED'], collecting: ['tp-b-acc', 'collecting votes'], committing: ['tp-b-good', 'decided COMMIT'], aborting: ['tp-b-bad', 'decided ABORT'], done: ['tp-b-good', 'finished'] };
      function render() {
        const { st, t } = fold(idx), cur = steps[idx];
        cards.replaceChildren(...N.map(n => {
          const o = st[n], tn = o.up || o.st === 'crashed' ? TONE[o.st] || ['tp-b-mut', o.st] : TONE.crashed;
          const locked = o.lock; const blocked = locked && o.up && (o.st === 'ready') && cur.ph === 'BLOCKED';
          return h('div', { class: 'tp-card' }, h('b', {}, NAME[n]), h('span', { class: 'tp-badge ' + tn[0] }, o.up ? tn[1] : 'CRASHED'),
            n === 'C' ? null : h('span', { class: 'tp-badge ' + (locked ? 'tp-b-bad' : 'tp-b-mut') + ' tp-lock' }, locked ? 'LOCKS HELD ' + fmtT(t - o.since) : 'no locks'),
            blocked ? h('span', { class: 'tp-badge tp-b-bad' }, 'BLOCKED') : null);
        }));
        wal.replaceChildren(...N.map(n => h('div', {}, st[n].wal.length ? st[n].wal.map(x => h('span', {}, x)) : h('span', {}, '(empty)'))));
        const rowH = 50, H = 40 + steps.length * rowH; view.setAttribute('viewBox', `0 0 960 ${H}`);
        const g = [s('defs', {}, s('marker', { id: 'tp-ar', markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: 'context-stroke' })))];
        N.forEach(n => { g.push(s('line', { x1: LX[n], x2: LX[n], y1: 6, y2: H - 6, stroke: st[n].up ? 'var(--border)' : 'var(--bad)', 'stroke-width': 2, 'stroke-dasharray': st[n].up ? null : '5 4' })); g.push(s('text', { x: LX[n], y: 16, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)', 'font-weight': 600 }, n === 'C' ? 'Coordinator' : n)); });
        for (let i = 0; i <= idx; i++) {
          const stp = steps[i], y0 = 32 + i * rowH, isCur = i === idx, op = isCur ? 1 : 0.45;
          g.push(s('text', { x: 4, y: y0 + 14, 'font-size': 10, fill: isCur ? 'var(--accent)' : 'var(--muted)', 'font-weight': 600 }, (i + 1) + '. ' + stp.ph));
          (stp.msgs || []).forEach((m, k) => {
            const x1 = LX[m[0]], x2 = LX[m[1]], y1 = y0 + 8 + k * 11, y2 = y1 + 8, lost = m[3] === 'lost';
            const col = lost ? 'var(--bad)' : (m[2].match(/^(NO|ABORT)$/) ? 'var(--bad)' : m[2].match(/^(YES|VOTE YES|ACK|COMMIT|DO-COMMIT)$/) ? 'var(--good)' : 'var(--accent)');
            const dir = x2 > x1 ? 1 : -1, xe = lost ? x1 + (x2 - x1) * 0.8 : x2 - dir * 5;
            g.push(s('line', { x1: x1 + dir * 4, y1, x2: xe, y2, stroke: col, 'stroke-width': 1.8, 'stroke-dasharray': lost ? '5 3' : null, 'marker-end': lost ? null : 'url(#tp-ar)', opacity: op }));
            if (lost) g.push(s('text', { x: xe + 2, y: y2 + 4, 'font-size': 14, fill: 'var(--bad)', 'font-weight': 700 }, 'X'));
            const lx = x1 + (x2 - x1) * 0.5;
            if (k > 0 && stp.msgs[k - 1][2] === m[2]) return;
            g.push(s('text', { x: lx, y: y1 + (y2 - y1) * 0.5 - 4 - (m[0] === 'C' ? 0 : 0), 'text-anchor': 'middle', 'font-size': 10.5, fill: col, opacity: op, 'font-weight': 600 }, m[2]));
          });
          Object.entries(stp.set || {}).forEach(([n, v]) => {
            if (v.log || 'up' in v) g.push(s('rect', { x: LX[n] - 5, y: y0 + 33, width: 10, height: 10, rx: 2, fill: v.up === false ? 'var(--bad)' : (v.log && v.log.match(/COMMIT/) ? 'var(--good)' : 'var(--accent-2)'), opacity: op }));
          });
          if (!(stp.msgs || []).length) g.push(s('text', { x: 480, y: y0 + 22, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)', opacity: op }, stp.dt >= 1 ? '... ' + fmtT(stp.dt) + ' pass ...' : 'local step'));
        }
        view.replaceChildren(...g);
        note.className = 'tp-note' + (cur.tone ? ' tp-' + cur.tone : ''); note.textContent = 'Step ' + (idx + 1) + ' of ' + steps.length + ' - ' + cur.note;
        bPrev.disabled = idx === 0; bNext.disabled = idx >= steps.length - 1;
        p3note.textContent = p3 ? (['happy', 'coord-pre', 'coord-post'].includes(sc) ? '3PC adds PRE-COMMIT so uncertain participants can time out safely.' : 'This scenario behaves the same in 3PC as in 2PC; 3PC only changes the happy path and coordinator-crash cases.') : '';
        if (p3 && !['happy', 'coord-pre', 'coord-post'].includes(sc)) { /* 2PC script is shown */ }
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; if (acc > 2200) { acc = 0; if (idx < steps.length - 1) { idx++; render(); } else { playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); } } });
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});

} catch (e) { console.error('[bundle] two-phase-commit.js:', e); } })();

/* viz/vector-clocks.js */
;(function(){ try {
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

} catch (e) { console.error('[bundle] vector-clocks.js:', e); } })();
