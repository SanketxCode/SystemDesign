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
