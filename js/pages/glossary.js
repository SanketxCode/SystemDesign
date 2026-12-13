/* pages/glossary.js: A-Z glossary with linkable terms. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, util = SDH.util;

  SDH.pages.glossary = ctx => {
    ctx.title('Glossary'); const terms = SDH.db.glossary.slice().sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }));
    ctx.root.append(ui.pageHead('Glossary', 'Plain-English definitions for the vocabulary of system design.'));
    if (!terms.length) { ctx.root.append(ui.empty('The glossary is empty', 'Terms appear once content/library is built.')); return; }
    const q = h('input', { type: 'search', class: 'input', placeholder: 'Filter terms', 'aria-label': 'Filter glossary terms' }), nav = h('nav', { class: 'az', 'aria-label': 'Jump to letter' }), list = h('div', { class: 'gloss' });
    ctx.root.append(q, nav, list);
    const letter = t => { const c = t.trim()[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
    function draw() {
      const f = q.value.trim().toLowerCase(), rows = terms.filter(t => !f || t.term.toLowerCase().includes(f) || t.def.toLowerCase().includes(f));
      list.textContent = ''; nav.textContent = ''; const groups = {}; rows.forEach(t => (groups[letter(t.term)] = groups[letter(t.term)] || []).push(t));
      Object.keys(groups).sort().forEach(L => {
        nav.append(h('a', { href: '#/glossary', onClick: ev => { ev.preventDefault(); const el = document.getElementById('gl-' + L); el && el.scrollIntoView({ block: 'start' }); } }, L));
        list.append(h('section', { class: 'gl-group', id: 'gl-' + L }, h('h2', {}, L), h('dl', {}, groups[L].map(t => {
          const id = util.slug(t.term), rel = (t.topics || t.related || []).map(x => SDH.topic(x)).filter(Boolean);
          return h('div', { class: 'gl-item', id: 'term-' + id }, h('dt', {}, h('a', { href: '#/glossary/' + id, class: 'anchor-l', 'aria-label': 'Link to ' + t.term }, t.term), t.aka ? h('span', { class: 'muted small' }, ' (' + [].concat(t.aka).join(', ') + ')') : null),
            h('dd', {}, h('p', {}, SDH.inline(t.def)), rel.length ? h('div', { class: 'rc-tags' }, rel.slice(0, 4).map(e => h(e.written ? 'a' : 'span', { class: 'chip' + (e.written ? '' : ' soon'), href: e.written ? ui.topicHref(e.id) : null }, e.title))) : null));
        }))));
      });
      if (!rows.length) list.append(ui.empty('No terms match', 'Try a different word.'));
    }
    q.addEventListener('input', draw); draw();
    if (ctx.params.term) setTimeout(() => { const el = document.getElementById('term-' + ctx.params.term); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2400); } }, 40);
  };
})(window);
