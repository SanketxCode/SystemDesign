/* pages/references.js: every source the content was checked against, gathered from the topics' `sources`, plus
   the reading lists in `resources`. Built from data, so it grows as topics are verified. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui;

  SDH.pages.references = ctx => {
    ctx.title('References');
    const checked = new Map(), reading = new Map();   // url -> { title, uses: [{topic, note}] }
    const add = (map, r, t, note) => { if (!r || !/^https?:/.test(r.url || '')) return; const e = map.get(r.url) || { title: r.title || r.url, uses: [] }; e.uses.push({ t, note }); map.set(r.url, e); };
    Object.keys(SDH.db.topics).forEach(id => { const t = SDH.db.topics[id]; (t.sources || []).forEach(r => add(checked, r, t, r.supports)); (t.resources || []).forEach(r => add(reading, r, t)); });
    SDH.db.machine.forEach(m => (m.sources || []).forEach(r => add(checked, r, SDH.topic(m.topic) || m, r.supports)));
    const rows = map => Array.from(map.entries()).sort((a, b) => a[1].title.localeCompare(b[1].title, 'en', { sensitivity: 'base' }));
    const topicsWithSources = Object.keys(SDH.db.topics).filter(id => (SDH.db.topics[id].sources || []).length).length, total = Object.keys(SDH.db.topics).length;
    const list = map => h('ul', { class: 'ref-list' }, rows(map).map(([url, e]) => h('li', {},
      h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, e.title),
      h('span', { class: 'ref-used muted' }, 'Used in ', e.uses.slice(0, 4).map((u, i) => [i ? ', ' : '', h('a', { href: ui.topicHref(u.t.id) }, u.t.title || u.t.id)]), e.uses.length > 4 ? ' and ' + (e.uses.length - 4) + ' more' : ''))));
    ctx.root.append(ui.pageHead('References', 'Where the facts in this site come from. Made by Sanket and Claude.'),
      h('p', { class: 'muted' }, 'Facts in a topic are checked against official documentation, standards, papers and company engineering blogs, and each topic shows the pages it was checked against and the date. ',
        topicsWithSources + ' of ' + total + ' topics have been through that check so far; the rest are still being verified. Numbers shown as estimates are assumptions, not sourced facts.'),
      h('section', { class: 'ref-group' }, h('h2', {}, 'Checked against (' + checked.size + ')'), checked.size ? list(checked) : h('p', { class: 'muted' }, 'None yet.')),
      h('section', { class: 'ref-group' }, h('h2', {}, 'Further reading (' + reading.size + ')'), h('p', { class: 'muted small' }, 'Articles, talks, books and videos suggested for going deeper. These are recommendations, not evidence for the facts above.'), reading.size ? list(reading) : null));
  };
})(window);
