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
