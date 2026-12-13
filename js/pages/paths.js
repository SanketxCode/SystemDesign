/* pages/paths.js: study paths with day-by-day checklists. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, stt = () => SDH.stats, util = SDH.util;

  function list(ctx) {
    const root = ctx.root, paths = SDH.db.paths, active = stt().activePath();
    root.textContent = ''; root.append(ui.pageHead('Study paths', 'Pick a schedule that matches your interview date. The active path drives "Recommended next" on your dashboard.'));
    if (!paths.length) { root.append(ui.empty('No study paths yet', 'Paths appear once content/library is built.')); return; }
    root.append(h('div', { class: 'paths-grid' }, paths.slice().sort((a, b) => (a.days || 0) - (b.days || 0)).map(p => {
      const pp = stt().pathProgress(p), isActive = active && active.id === p.id;
      return h('div', { class: 'card path-card' + (isActive ? ' active' : '') }, h('div', { class: 'row between' }, h('span', { class: 'big-n' }, p.days || (p.plan || []).length, h('small', {}, ' days')), isActive ? ui.badge('Active', 'st st-done') : null),
        h('h3', {}, p.title), p.blurb || p.description || p.audience ? h('p', { class: 'muted' }, SDH.inline(p.blurb || p.description || p.audience)) : null,
        ui.bar(pp.frac), h('div', { class: 'muted small' }, pp.done + ' of ' + pp.total + ' days done'),
        h('div', { class: 'row gap' }, ui.linkBtn('Open', '#/paths/' + p.id, { kind: 'primary' }), isActive ? null : ui.btn('Make active', () => setActive(p, ctx))));
    })));
  }
  function setActive(p, ctx) {
    SDH.store.mutate(s => { s.settings.activePath = p.id; if (!s.paths.started[p.id]) s.paths.started[p.id] = util.dateKey(); });
    ui.toast('"' + p.title + '" is now your active path', { kind: 'good' });
  }

  function detail(ctx, p) {
    const root = ctx.root, active = stt().activePath(), isActive = active && active.id === p.id, pp = stt().pathProgress(p), today = stt().pathToday(p);
    root.textContent = '';
    root.append(h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/paths' }, 'Study paths'), ui.icon('right', 12), h('span', {}, p.title)),
      ui.pageHead(p.title, p.blurb || p.description || '', [isActive ? ui.btn('Stop following', () => { SDH.store.mutate(s => { s.settings.activePath = null; }); }, {}) : ui.btn('Make active', () => setActive(p, ctx), { kind: 'primary' }),
        SDH.store.state.paths.started[p.id] ? ui.btn('Restart schedule', () => { SDH.store.mutate(s => { s.paths.started[p.id] = util.dateKey(); }); ui.toast('Day 1 is today'); }) : null]),
      h('div', { class: 'track-prog' }, ui.bar(pp.frac), h('span', { class: 'muted small' }, pp.done + ' of ' + pp.total + ' days done' + (today ? ' · today is day ' + today : ''))));
    const ol = h('ol', { class: 'days' });
    (p.plan || []).forEach(d => {
      const man = (SDH.store.state.paths.progress[p.id] || {})[d.day], done = stt().dayDone(p, d), isToday = today === d.day;
      const cb = h('input', { type: 'checkbox', checked: !!man, id: 'day-' + d.day, 'aria-label': 'Mark day ' + d.day + ' done' });
      cb.addEventListener('change', () => SDH.store.mutate(s => { const m = s.paths.progress[p.id] || (s.paths.progress[p.id] = {}); if (cb.checked) m[d.day] = true; else delete m[d.day]; }));
      const topics = (d.topics || []).map(id => SDH.topic(id)).filter(Boolean);
      const extra = [].concat(d.tasks || d.activities || []).filter(x => typeof x === 'string');
      ol.append(h('li', { class: 'day' + (done ? ' done' : '') + (isToday ? ' today' : '') },
        h('div', { class: 'day-n' }, h('span', {}, 'Day'), h('b', {}, d.day)),
        h('div', { class: 'day-body' }, h('div', { class: 'row between' }, h('h3', {}, d.title, isToday ? ui.badge('Today', 'kind') : null), h('label', { class: 'check' }, cb, h('span', {}, done && !man ? 'Done (auto)' : 'Done'))),
          d.goal || d.note ? h('p', { class: 'muted' }, SDH.inline(d.goal || d.note)) : null,
          topics.length ? h('ul', { class: 'day-topics' }, topics.map(e => h('li', {}, h(e.written ? 'a' : 'span', { href: e.written ? ui.topicHref(e.id) : null, class: e.written ? '' : 'soon' }, stt().status(e.id) === 'done' ? ui.icon('check', 14, 'ok') : ui.icon('right', 14), h('span', {}, e.title), e.written ? h('small', { class: 'muted' }, e.minutes + ' min') : ui.badge('Coming soon', 'soon-b'))))) : null,
          extra.length ? h('ul', { class: 'day-tasks' }, extra.map(x => h('li', {}, SDH.inline(x)))) : null)));
    });
    root.append(ol);
  }

  SDH.pages.paths = ctx => {
    const p = ctx.params.id && SDH.db.paths.find(x => x.id === ctx.params.id);
    if (ctx.params.id && !p) { ctx.root.append(ui.empty('Unknown path', 'That study path does not exist.', ui.linkBtn('All paths', '#/paths'))); return; }
    ctx.title(p ? p.title : 'Study paths');
    ctx.reactive(() => p ? detail(ctx, p) : list(ctx));
  };
})(window);
