/* pages/library.js: curated resource library with filters. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui;
  const TYPES = { article: 'Articles', video: 'Videos', book: 'Books', paper: 'Papers', docs: 'Docs', course: 'Courses', repo: 'Repos', tool: 'Tools' };
  const f = { type: 'all', level: 0, topic: 'all', free: false, q: '' };

  SDH.pages.library = ctx => {
    ctx.title('Library'); const all = SDH.db.resources; if (ctx.query.type) f.type = ctx.query.type; if (ctx.query.topic) f.topic = ctx.query.topic;
    ctx.root.append(ui.pageHead('Library', 'Hand-picked books, papers, talks and engineering blogs, tagged by level and topic.'));
    if (!all.length) { ctx.root.append(ui.empty('The library is empty', 'Resources appear here once content/library is built. Run node tools/build.js.')); return; }
    const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Resource type' }), list = h('ul', { class: 'res-grid' }), count = h('p', { class: 'muted small', 'aria-live': 'polite' });
    const q = h('input', { type: 'search', class: 'input', placeholder: 'Search resources', 'aria-label': 'Search resources', value: f.q }); q.addEventListener('input', () => { f.q = q.value; draw(); });
    const lvl = h('select', { class: 'input', 'aria-label': 'Level' }, [[0, 'All levels'], [1, 'Beginner'], [2, 'Intermediate'], [3, 'Advanced']].map(([v, t]) => h('option', { value: v, selected: f.level === v }, t))); lvl.addEventListener('change', () => { f.level = +lvl.value; draw(); });
    const topicIds = [...new Set(all.flatMap(r => r.topics || []))].filter(id => SDH.topic(id)).sort((a, b) => SDH.topic(a).title.localeCompare(SDH.topic(b).title));
    const tp = h('select', { class: 'input', 'aria-label': 'Topic' }, h('option', { value: 'all' }, 'All topics'), topicIds.map(id => h('option', { value: id, selected: f.topic === id }, SDH.topic(id).title))); tp.addEventListener('change', () => { f.topic = tp.value; draw(); });
    const fr = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.free }), h('span', {}, 'Free only')); fr.firstChild.addEventListener('change', e => { f.free = e.target.checked; draw(); });
    ctx.root.append(h('div', { class: 'filters' }, q, lvl, tp, fr), chips, count, list);
    const present = Object.keys(TYPES).filter(k => all.some(r => r.type === k));
    const drawChips = () => { chips.textContent = ''; [['all', 'All']].concat(present.map(k => [k, TYPES[k]])).forEach(([k, t]) => chips.append(h('button', { type: 'button', class: 'chip-btn' + (f.type === k ? ' on' : ''), 'aria-pressed': String(f.type === k), onClick: () => { f.type = k; drawChips(); draw(); } }, t, k !== 'all' ? h('small', {}, String(all.filter(r => r.type === k).length)) : null))); };
    function draw() {
      const qq = f.q.trim().toLowerCase(), toks = qq.split(/\s+/).filter(Boolean);
      const rows = all.filter(r => (f.type === 'all' || r.type === f.type) && (!f.level || r.level === f.level) && (f.topic === 'all' || (r.topics || []).includes(f.topic)) && (!f.free || r.free !== false) && toks.every(t => (r.title + ' ' + (r.author || '') + ' ' + (r.why || '') + ' ' + (r.topics || []).join(' ')).toLowerCase().includes(t)))
        .sort((a, b) => (a.level || 0) - (b.level || 0) || a.title.localeCompare(b.title));
      list.textContent = ''; count.textContent = rows.length + ' of ' + all.length + ' resources';
      rows.forEach(r => list.append(h('li', { class: 'rcard' },
        h('div', { class: 'rc-top' }, ui.badge(TYPES[r.type] ? TYPES[r.type].replace(/s$/, '') : r.type, 'rtype rt-' + r.type), r.level ? ui.levelBadge(r.level) : null, r.free !== false ? ui.badge('Free', 'free') : ui.badge('Paid', 'paid')),
        h('h3', {}, h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer', class: 'ext' }, r.title)), r.author ? h('div', { class: 'muted small' }, r.author) : null,
        r.why ? h('p', {}, SDH.inline(r.why)) : null,
        (r.topics || []).length ? h('div', { class: 'rc-tags' }, r.topics.slice(0, 5).map(id => SDH.topic(id) ? h('a', { class: 'chip', href: ui.topicHref(id) }, SDH.topic(id).title) : null)) : null)));
      if (!rows.length) list.append(h('li', { class: 'full' }, ui.empty('Nothing matches', 'Loosen a filter or clear the search.')));
    }
    drawChips(); draw();
  };
})(window);
