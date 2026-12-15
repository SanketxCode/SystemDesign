/* render/blocks.js: renderers for p, h, list, callout, table, steps, compare, calc, viz + the dispatcher. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, util = SDH.util;
  const R = SDH.render = SDH.render || { blocks: {} };
  const B = R.blocks;
  const inl = (el, t) => SDH.inlineTo(el, t);

  const balanced = s => [/"/g, /`/g, /\*\*/g].every(re => (s.match(re) || []).length % 2 === 0) && (s.match(/[([]/g) || []).length === (s.match(/[)\]]/g) || []).length;
  R.paragraphs = function (text) {
    const out = []; let cur = '';
    String(text).split(/(?<=[.?!]["')]?)\s+(?=[A-Z"`*[])/).forEach(part => { cur += (cur ? ' ' : '') + part; if (cur.length > 260 && balanced(cur)) { out.push(cur); cur = ''; } });
    if (cur) { if (out.length && cur.length < 90) out[out.length - 1] += ' ' + cur; else out.push(cur); }
    return out;
  };
  B.p = b => { const parts = R.paragraphs(b.text || ''); if (parts.length < 2) return inl(h('p', { class: 'block' }), b.text); return h('div', { class: 'block para' }, parts.map(x => inl(h('p'), x))); };
  B.h = b => inl(h('h3', { class: 'block sub-h' }), b.text);
  B.list = b => { const el = h(b.ordered ? 'ol' : 'ul', { class: 'block list' }); (b.items || []).forEach(it => el.append(inl(h('li'), typeof it === 'string' ? it : (it && (it.text || it.title)) || ''))); return el; };

  const CALLOUT = { tip: ['Tip', 'bulb'], warn: ['Watch out', 'warn'], note: ['Note', 'info'], interview: ['In the interview', 'mic'], sde2: ['SDE-2 bar', 'crown'], analogy: ['Analogy', 'leaf'] };
  B.callout = b => {
    const k = CALLOUT[b.kind] ? b.kind : 'note', def = CALLOUT[k];
    return h('aside', { class: 'block callout callout-' + k, role: 'note' },
      h('div', { class: 'callout-head' }, ui.icon(def[1], 16), h('strong', {}, b.title || def[0])), inl(h('div', { class: 'callout-body' }), b.text));
  };

  B.table = b => {
    const head = b.head || [], rows = b.rows || [];
    const tbl = h('table', {}, b.caption ? h('caption', {}, SDH.inline(b.caption)) : null,
      head.length ? h('thead', {}, h('tr', {}, head.map(c => inl(h('th', { scope: 'col' }), c)))) : null,
      h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => inl(i === 0 && head.length ? h('th', { scope: 'row' }) : h('td'), c))))));
    return h('div', { class: 'block wide table-wrap', tabindex: '0', role: 'region', 'aria-label': b.caption ? SDH.plain(b.caption) : 'Table' }, tbl);
  };

  B.steps = b => h('div', { class: 'block steps' }, b.title ? h('div', { class: 'block-title' }, SDH.inline(b.title)) : null,
    h('ol', {}, (b.items || []).map(it => h('li', {}, h('div', { class: 'step-body' }, it.title ? inl(h('strong', { class: 'step-title' }), it.title) : null, it.text ? inl(h('p'), it.text) : null)))));

  B.compare = b => h('div', { class: 'block wide compare' }, b.title ? h('div', { class: 'block-title' }, SDH.inline(b.title)) : null,
    h('div', { class: 'compare-grid', style: '--n:' + Math.min((b.items || []).length, 4) }, (b.items || []).map(it => h('div', { class: 'cmp-card' },
      h('h4', {}, SDH.inline(it.name || '')),
      (it.pros && it.pros.length) ? h('ul', { class: 'pros', 'aria-label': 'Pros' }, it.pros.map(x => inl(h('li'), x))) : null,
      (it.cons && it.cons.length) ? h('ul', { class: 'cons', 'aria-label': 'Cons' }, it.cons.map(x => inl(h('li'), x))) : null,
      it.useWhen ? h('div', { class: 'use-when' }, h('b', {}, 'Use when '), SDH.inline(it.useWhen)) : null))));

  function prettyNum(r) {
    const t = String(r == null ? '' : r).trim();
    if (!/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(t)) return { text: t };
    const n = Number(t); if (!isFinite(n)) return { text: t };
    const full = Math.abs(n) < 1e15 ? n.toLocaleString('en-US', { maximumFractionDigits: 4 }) : t;
    const compact = Math.abs(n) >= 1e4 ? SDH.kit.fmtNum(n) : null;
    return { text: full, hint: compact && compact !== full ? compact : null };
  }
  B.calc = b => {
    const rows = (b.lines || []).map(l => { const p = prettyNum(l.result); return h('tr', {}, h('th', { scope: 'row' }, SDH.inline(l.label || '')), h('td', { class: 'expr' }, l.expr != null ? '= ' + l.expr : ''), h('td', { class: 'res' }, h('b', {}, p.text), p.hint ? h('small', {}, ' ~' + p.hint) : null)); });
    return h('figure', { class: 'block wide calc' }, b.title ? h('div', { class: 'block-title' }, ui.icon('target', 16), SDH.inline(b.title)) : null,
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': b.title ? SDH.plain(b.title) : 'Calculation' }, h('table', { class: 'calc-table' }, h('tbody', {}, rows))),
      b.note ? inl(h('figcaption', { class: 'calc-note' }), b.note) : null);
  };

  /* ---- viz: lazy mount ---- */
  let vizIO = null;
  function mountViz(host, id, body) {
    const def = SDH.vizRegistry[id];
    if (host.dataset.mounted) return; host.dataset.mounted = '1'; body.textContent = '';
    if (!def) { body.append(h('div', { class: 'viz-missing' }, ui.icon('viz', 22), h('div', {}, h('strong', {}, 'Interactive simulation coming soon'), h('p', {}, 'The "' + id + '" visualization has not been built yet.')))); return; }
    const box = h('div', { class: 'sdh-viz' }); body.append(box);
    try { def.mount(box, SDH.kit); } catch (e) { console.error('[viz:' + id + ']', e); box.textContent = ''; box.append(h('div', { class: 'viz-missing' }, ui.icon('warn', 22), h('div', {}, h('strong', {}, 'This simulation hit an error.'), h('p', {}, String(e && e.message || e))))); }
  }
  R.mountViz = mountViz;
  R.lazy = function (host, fn) {
    if (!('IntersectionObserver' in g)) return fn();
    vizIO = vizIO || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { vizIO.unobserve(e.target); const f = e.target.__lazy; e.target.__lazy = null; if (f) f(); } }), { rootMargin: '400px 0px' });
    host.__lazy = fn; vizIO.observe(host);
  };
  B.viz = b => {
    const def = SDH.vizRegistry[b.id];
    const body = h('div', { class: 'viz-body' }, h('div', { class: 'viz-loading' }, 'Loading simulation...'));
    const fig = h('figure', { class: 'block wide viz-block', 'data-viz': b.id },
      h('div', { class: 'viz-title' }, ui.icon('viz', 16), h('strong', {}, def ? def.title : b.id), h('span', { class: 'pill' }, 'Interactive')),
      def && def.description ? h('p', { class: 'viz-desc' }, def.description) : null, body,
      b.caption ? h('figcaption', {}, SDH.inline(b.caption)) : null,
      def && def.learn && def.learn.length ? h('details', { class: 'viz-learn', open: '' }, h('summary', {}, 'What to notice'), h('ul', {}, def.learn.map(l => h('li', {}, l)))) : null);
    R.lazy(fig, () => mountViz(fig, b.id, body));
    return fig;
  };

  // SVG text cannot render inline markdown, so labels are flattened first (the caption keeps its markup).
  const flat = (v, k) => (typeof v === 'string' ? (k === 'caption' || k === 'id' || k === 'from' || k === 'to' ? v : SDH.plain(v))
    : Array.isArray(v) ? v.map(x => flat(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([key, x]) => [key, flat(x, key)])) : v);
  B.diagram = b => (R.diagram ? R.diagram(flat(b)) : unsupported(b));
  B.sequence = b => (R.sequence ? R.sequence(flat(b)) : unsupported(b));
  function unsupported(b) { return h('div', { class: 'block unsupported' }, 'Unsupported block: ' + (b && b.t)); }

  R.block = function (b, ctx) {
    try { const f = B[b && b.t]; return f ? f(b, ctx || {}) : unsupported(b); }
    catch (e) { console.error('[render] block failed', b && b.t, e); return h('div', { class: 'block unsupported' }, 'This block could not be rendered (' + (b && b.t) + ').'); }
  };
  R.blocks_ = (arr, ctx) => { const f = document.createDocumentFragment(); (arr || []).forEach(b => f.append(R.block(b, ctx))); return f; };

  /* plain text of a block, for search and word counts */
  R.blockText = function (b) {
    if (!b) return ''; const P = SDH.plain, j = a => (a || []).map(x => typeof x === 'string' ? P(x) : '').join(' ');
    switch (b.t) {
      case 'p': case 'h': return P(b.text);
      case 'list': return j(b.items);
      case 'callout': return P((b.title || '') + ' ' + b.text);
      case 'table': return j(b.head) + ' ' + (b.rows || []).map(r => j(r)).join(' ');
      case 'steps': return (b.items || []).map(i => P((i.title || '') + ' ' + (i.text || ''))).join(' ');
      case 'compare': return (b.items || []).map(i => P(i.name + ' ' + (i.useWhen || '')) + ' ' + j(i.pros) + ' ' + j(i.cons)).join(' ');
      case 'calc': return (b.lines || []).map(l => P(l.label)).join(' ') + ' ' + P(b.note || '');
      case 'code': return b.code || '';
      case 'diagram': return (b.nodes || []).map(n => n.label + ' ' + (n.sub || '')).join(' ') + ' ' + P(b.caption || '');
      case 'sequence': return (b.steps || []).map(s => s.text).join(' ') + ' ' + P(b.caption || '');
      case 'viz': return (SDH.vizRegistry[b.id] ? SDH.vizRegistry[b.id].title : b.id) + ' ' + P(b.caption || '');
      default: return '';
    }
  };
})(window);
