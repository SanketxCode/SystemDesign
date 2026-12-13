/* pages/search.js: search results page + the topbar quick search. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui;
  const hl = segs => segs.map(([t, hit]) => hit ? h('mark', {}, t) : t);

  SDH.pages.search = ctx => {
    const input = document.getElementById('global-search'); let q = ctx.query.q || '';
    ctx.title(q ? 'Search: ' + q : 'Search');
    const box = h('div', { class: 'results', 'aria-live': 'polite' }), head = h('div');
    ctx.root.append(ui.pageHead('Search', 'Full-text across every topic, section, glossary term and library resource.'), head, box);
    const big = h('input', { type: 'search', class: 'input input-lg', id: 'search-big', placeholder: 'Try "consistent hashing", "kafka" or "idempotency"', 'aria-label': 'Search', value: q, autocomplete: 'off' });
    head.append(big);
    let timer; big.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { q = big.value; run(); history.replaceState(null, '', '#/search?q=' + encodeURIComponent(q)); if (input) input.value = q; }, 80); });
    if (input) input.value = q;
    ctx.cleanup(SDH.bus.on('search-ready', run));
    function run() {
      box.textContent = ''; const Sx = SDH.search; if (!Sx.ready) { Sx.start(); box.append(h('p', { class: 'muted' }, 'Building the search index... ' + Math.round(Sx.progress * 100) + '%')); return; }
      if (!q.trim()) { box.append(h('p', { class: 'muted' }, 'Start typing to search. Press ', h('kbd', {}, '/'), ' anywhere to jump here.'), h('div', { class: 'chips' }, ['load balancer', 'consistent hashing', 'kafka', 'cap theorem', 'rate limiter', 'caching', 'idempotency', 'sharding'].map(x => h('a', { class: 'chip', href: '#/search?q=' + encodeURIComponent(x) }, x)))); return; }
      const t0 = performance.now(), r = Sx.query(q, 40);
      if (!r.results.length) { box.append(ui.empty('No results for "' + q + '"', 'Check the spelling or try a broader term.')); return; }
      box.append(h('p', { class: 'muted small' }, r.total + ' results in ' + Math.max(1, Math.round(performance.now() - t0)) + ' ms'));
      const ul = h('ul', { class: 'result-list' });
      r.results.forEach(({ doc, section }) => {
        const kind = doc.type === 'topic' ? (doc.soon ? 'Coming soon' : SDH.ui.kindLabel(doc.kind)) : doc.type === 'glossary' ? 'Glossary' : (doc.rtype || 'Resource');
        const href = doc.type === 'topic' ? '#/topic/' + doc.id + (section ? '/' + section.id : '') : doc.type === 'glossary' ? '#/glossary/' + doc.id : doc.url;
        const textSrc = doc.type === 'topic' ? (section && section.low.includes(r.tokens[0] || '') ? section.text : (doc.summary || '')) : (doc.summary || '');
        const a = h('a', { href, class: doc.type === 'resource' ? 'ext' : '', target: doc.type === 'resource' ? '_blank' : null, rel: doc.type === 'resource' ? 'noopener noreferrer' : null }, hl(Sx.snippet(doc.title, r.tokens, 200)));
        ul.append(h('li', { class: 'result' }, h('div', { class: 'res-top' }, ui.badge(kind, 'kind'), doc.level ? ui.levelBadge(doc.level) : null, section && section.title ? h('span', { class: 'muted small' }, 'in ' + section.title) : null),
          h('h3', {}, a), textSrc ? h('p', {}, hl(Sx.snippet(SDH.plain(textSrc), r.tokens, 190))) : null));
      });
      box.append(ul);
    }
    run(); setTimeout(() => big.focus(), 0);
  };
})(window);
