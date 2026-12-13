/* pages/viz.js: gallery of every registered interactive visualization. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, R = () => SDH.render;
  const GROUPS = { A: 'Storage and distributed systems', B: 'Scaling, caching and IDs', C: 'Messaging, reliability and networking' };
  const pretty = id => id.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
  let usage = null;
  function usedIn(id) {
    if (!usage) { usage = {}; Object.values(SDH.db.topics).forEach(t => { const ids = new Set(t.viz || []); (t.sections || []).forEach(s => (s.blocks || []).forEach(b => { if (b.t === 'viz') ids.add(b.id); })); ids.forEach(v => (usage[v] = usage[v] || []).push(t.id)); }); }
    return usage[id] || [];
  }

  function card(id, big) {
    const def = SDH.vizRegistry[id], body = h('div', { class: 'viz-body' }, h('div', { class: 'viz-loading' }, def ? 'Loading...' : ''));
    const used = usedIn(id).map(t => SDH.topic(t)).filter(Boolean);
    const el = h('article', { class: 'viz-card' + (def ? '' : ' soon'), id: 'viz-' + id, 'data-viz': id },
      h('div', { class: 'viz-title' }, h('h3', {}, def ? def.title : pretty(id)), def ? h('a', { class: 'btn btn-sm', href: '#/viz/' + id, title: 'Open on its own page' }, ui.icon('external', 13)) : ui.badge('Coming soon', 'soon-b')),
      def && def.description ? h('p', { class: 'viz-desc' }, def.description) : null, def ? body : h('p', { class: 'muted' }, 'This simulation has not been built yet.'),
      def && def.learn && def.learn.length ? h('details', { class: 'viz-learn', open: big ? '' : null }, h('summary', {}, 'What to notice'), h('ul', {}, def.learn.map(l => h('li', {}, l)))) : null,
      used.length ? h('div', { class: 'rc-tags' }, h('span', { class: 'muted small' }, 'Used in'), used.slice(0, 4).map(e => h('a', { class: 'chip', href: ui.topicHref(e.id) }, e.title))) : null);
    if (def) R().lazy(el, () => R().mountViz(el, id, body));
    return el;
  }

  SDH.pages.viz = ctx => {
    usage = null;
    if (ctx.params.id) {
      ctx.title(pretty(ctx.params.id)); ctx.root.append(h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/viz' }, 'Visualizations'), ui.icon('right', 12), h('span', {}, pretty(ctx.params.id))));
      const c = card(ctx.params.id, true); c.querySelector('h3').id = 'page-title'; ctx.root.append(c); return;
    }
    ctx.title('Visualizations'); const meta = SDH.meta || {}, groups = meta.vizIds || {}, all = new Set(Object.values(groups).flat().concat(Object.keys(SDH.vizRegistry)));
    ctx.root.append(ui.pageHead('Visualizations', 'Interactive simulations. Change an input, watch what moves, and learn why the system behaves that way.'));
    const q = h('input', { type: 'search', class: 'input', placeholder: 'Filter simulations', 'aria-label': 'Filter simulations' }), host = h('div'); ctx.root.append(q, host);
    function draw() {
      const f = q.value.trim().toLowerCase(); host.textContent = ''; let n = 0;
      const sections = Object.keys(groups).map(k => [GROUPS[k] || k, groups[k]]); const grouped = new Set(Object.values(groups).flat()); const rest = [...all].filter(id => !grouped.has(id)); if (rest.length) sections.push(['More', rest]);
      sections.forEach(([title, ids]) => {
        const shown = ids.filter(id => !f || id.includes(f) || ((SDH.vizRegistry[id] || {}).title || '').toLowerCase().includes(f)); if (!shown.length) return; n += shown.length;
        shown.sort((a, b) => (SDH.vizRegistry[b] ? 1 : 0) - (SDH.vizRegistry[a] ? 1 : 0));
        host.append(h('section', { class: 'sec' }, h('div', { class: 'sec-head' }, h('h2', {}, title), h('span', { class: 'muted small' }, shown.filter(id => SDH.vizRegistry[id]).length + ' of ' + shown.length + ' built')), h('div', { class: 'viz-grid' }, shown.map(id => card(id)))));
      });
      if (!n) host.append(ui.empty('No simulations found', all.size ? 'Try another word.' : 'Visualizations appear once viz/ is built.'));
    }
    q.addEventListener('input', util_debounce(draw, 120)); draw();
  };
  function util_debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }
})(window);
