/* pages/track.js: topic list for one track with filters. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, C = SDH.comp;
  const filt = { level: 0, status: 'all', imp: 0, q: '', avail: false };

  SDH.pages.track = ctx => {
    const idx = SDH.index(), tr = idx.trackById[ctx.params.id];
    if (!tr) { ctx.root.append(ui.empty('Unknown track', 'That track does not exist.', ui.linkBtn('All tracks', '#/tracks'))); return; }
    ctx.title(tr.title);
    const head = h('div'), controls = h('div', { class: 'filters' }), list = h('ol', { class: 'trow-list' }), count = h('p', { class: 'muted small', 'aria-live': 'polite' });
    ctx.root.append(h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/tracks' }, 'Tracks'), ui.icon('right', 12), h('span', {}, tr.title)), head, controls, count, list);

    const drawHead = () => { const p = SDH.stats.trackProgress(tr); head.textContent = ''; head.append(ui.pageHead(tr.title, tr.blurb), h('div', { class: 'track-prog' }, ui.bar(p.frac, p.frac >= 1 ? 'good' : ''), h('span', { class: 'muted small' }, p.done + ' of ' + p.written + ' available topics done · ' + p.total + ' in track'))); };
    const input = h('input', { type: 'search', id: 'track-q', class: 'input', placeholder: 'Filter topics', 'aria-label': 'Filter topics in this track', value: filt.q });
    input.addEventListener('input', () => { filt.q = input.value; drawList(); });
    const mkSel = (label, key, opts) => { const sel = h('select', { class: 'input', 'aria-label': label }, opts.map(([v, t]) => h('option', { value: v, selected: String(filt[key]) === String(v) }, t))); sel.addEventListener('change', () => { filt[key] = sel.value === 'all' ? 'all' : (isNaN(sel.value) ? sel.value : +sel.value); drawList(); }); return sel; };
    const avail = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: filt.avail }), h('span', {}, 'Available only')); avail.firstChild.addEventListener('change', e => { filt.avail = e.target.checked; drawList(); });
    controls.append(input, mkSel('Level', 'level', [[0, 'All levels'], [1, 'Beginner'], [2, 'Intermediate'], [3, 'Advanced']]), mkSel('Status', 'status', [['all', 'Any status'], ['todo', 'Not started'], ['reading', 'In progress'], ['done', 'Done']]), mkSel('Importance', 'imp', [[0, 'Any importance'], [2, 'Common +'], [3, 'Asked constantly']]), avail);

    function drawList() {
      list.textContent = ''; let n = 0; const q = filt.q.trim().toLowerCase();
      tr.topics.forEach((e, i) => {
        const s = SDH.stats.status(e.id);
        if (filt.level && e.level !== +filt.level) return; if (filt.status !== 'all' && s !== filt.status) return; if (filt.imp && e.importance < +filt.imp) return; if (filt.avail && !e.written) return;
        if (q && !(e.title.toLowerCase().includes(q) || (e.topic && ((e.topic.tags || []).join(' ') + ' ' + (e.topic.summary || '')).toLowerCase().includes(q)))) return;
        n++; const t = e.topic;
        const main = h(e.written ? 'a' : 'div', { class: 'trow-main', href: e.written ? ui.topicHref(e.id) : null }, h('span', { class: 'trow-n' }, String(i + 1).padStart(2, '0')),
          h('span', { class: 'trow-body' }, h('span', { class: 'trow-title' }, e.title), t && t.summary ? h('span', { class: 'trow-sum' }, SDH.plain(t.summary)) : null));
        const bm = SDH.engine.isBookmarked(e.id);
        list.append(h('li', { class: 'trow' + (e.written ? '' : ' soon') + (s === 'done' ? ' done' : '') }, main,
          h('span', { class: 'trow-meta' }, ui.levelBadge(e.level), ui.importance(e.importance), SDH.companies(e.id).map(c => ui.badge(c, 'company', 'Reported in interviews at ' + c)), e.written ? h('span', { class: 'meta' }, ui.icon('clock', 13), e.minutes + ' min') : ui.badge('Coming soon', 'soon-b'), e.written ? (bm ? h('span', { class: 'bm-on', title: 'Bookmarked' }, ui.icon('bookmark-fill', 15)) : null) : null, s !== 'todo' ? ui.status(s) : null)));
      });
      count.textContent = n + ' of ' + tr.topics.length + ' topics';
      if (!n) list.append(h('li', {}, ui.empty('No topics match', 'Try clearing a filter.')));
    }
    ctx.reactive(() => { drawHead(); drawList(); }, { keepScroll: true });
  };
})(window);
