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
