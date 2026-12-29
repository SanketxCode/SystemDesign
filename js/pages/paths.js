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

  const openWeeks = {};
  function detail(ctx, p) {
    const root = ctx.root, active = stt().activePath(), isActive = active && active.id === p.id, pp = stt().pathProgress(p), today = stt().pathToday(p);
    root.textContent = '';
    root.append(h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/paths' }, 'Study paths'), ui.icon('right', 12), h('span', {}, p.title)),
      ui.pageHead(p.title, p.blurb || '', [isActive ? ui.btn('Stop following', () => { SDH.store.mutate(s => { s.settings.activePath = null; }); }, {}) : ui.btn('Make active', () => setActive(p, ctx), { kind: 'primary' }),
        SDH.store.state.paths.started[p.id] ? ui.btn('Restart schedule', () => { SDH.store.mutate(s => { s.paths.started[p.id] = util.dateKey(); }); ui.toast('Day 1 is today'); }) : null]),
      h('div', { class: 'track-prog' }, ui.bar(pp.frac), h('span', { class: 'muted small' }, pp.done + ' of ' + pp.total + ' days done' + (today ? ' · today is day ' + today : ''))));
    const plan = p.plan || [], mins = plan.reduce((n, d) => n + (d.minutes || 0), 0), left = plan.filter(d => !stt().dayDone(p, d)).reduce((n, d) => n + (d.minutes || 0), 0);
    const hrs = m => (m / 60).toFixed(m % 60 ? 1 : 0).replace(/\.0$/, '') + ' h';
    root.append(h('div', { class: 'path-sum' },
      h('div', { class: 'path-stats' }, [[plan.length, 'days'], [hrs(mins), 'total study'], [Math.ceil(plan.length / 7), 'weeks'], [(mins / 60 / Math.max(plan.length, 1)).toFixed(1) + ' h', 'per day']].map(x => h('div', {}, h('b', {}, String(x[0])), h('span', {}, x[1])))),
      p.audience ? h('p', {}, h('b', {}, 'Who it is for. '), SDH.inline(p.audience)) : null,
      p.outcome ? h('p', {}, h('b', {}, 'You finish able to. '), SDH.inline(p.outcome)) : null,
      p.description ? h('details', { class: 'day-more' }, h('summary', {}, 'How this path works'), h('p', {}, SDH.inline(p.description))) : null));
    const weeks = [];
    plan.forEach(d => { const w = Math.ceil(d.day / 7) - 1; (weeks[w] || (weeks[w] = [])).push(d); });
    const firstOpen = weeks.findIndex(w => w.some(d => !stt().dayDone(p, d)));
    const curWeek = today ? Math.ceil(today / 7) - 1 : (firstOpen < 0 ? 0 : firstOpen);
    const open = openWeeks[p.id] || (openWeeks[p.id] = new Set([curWeek]));
    const wrap = h('div', { class: 'weeks' }), dets = [];
    const dayEl = d => {
      const man = (SDH.store.state.paths.progress[p.id] || {})[d.day], done = stt().dayDone(p, d), isToday = today === d.day;
      const cb = h('input', { type: 'checkbox', checked: !!man, id: 'day-' + d.day, 'aria-label': 'Mark day ' + d.day + ' done' });
      cb.addEventListener('change', () => SDH.store.mutate(s => { const m = s.paths.progress[p.id] || (s.paths.progress[p.id] = {}); if (cb.checked) m[d.day] = true; else delete m[d.day]; }));
      const topics = (d.topics || []).map(id => SDH.topic(id)).filter(Boolean);
      const extra = [].concat(d.tasks || d.activities || []).filter(x => typeof x === 'string');
      return h('li', { class: 'day' + (done ? ' done' : '') + (isToday ? ' today' : ''), id: 'dayrow-' + d.day },
        h('div', { class: 'day-n' }, h('span', {}, 'Day'), h('b', {}, d.day)),
        h('div', { class: 'day-body' }, h('div', { class: 'row between' }, h('h3', {}, String(d.title).replace(/\s\+ \d+ more$/, ''), isToday ? ui.badge('Today', 'kind') : null), h('label', { class: 'check' }, cb, h('span', {}, done && !man ? 'Done (auto)' : 'Done'))),
          d.minutes ? h('div', { class: 'muted small' }, d.minutes + ' min planned') : null,
          d.goal || d.note ? h('p', { class: 'muted' }, SDH.inline(d.goal || d.note)) : null,
          topics.length ? h('ul', { class: 'day-topics' }, topics.map(e => h('li', {}, h(e.written ? 'a' : 'span', { href: e.written ? ui.topicHref(e.id) : null, class: e.written ? '' : 'soon' }, stt().status(e.id) === 'done' ? ui.icon('check', 14, 'ok') : ui.icon('right', 14), h('span', {}, e.title), e.written ? h('small', { class: 'muted' }, e.minutes + ' min') : ui.badge('Coming soon', 'soon-b'))))) : null,
          extra.length ? h('details', { class: 'day-more' }, h('summary', {}, extra.length + ' task' + (extra.length > 1 ? 's' : '')), h('ul', { class: 'day-tasks' }, extra.map(x => h('li', {}, SDH.inline(x))))) : null));
    };
    weeks.forEach((ds, i) => {
      const dn = ds.filter(d => stt().dayDone(p, d)).length, wm = ds.reduce((n, d) => n + (d.minutes || 0), 0);
      const det = h('details', { class: 'week' + (dn === ds.length ? ' done' : '') + (i === curWeek ? ' current' : '') },
        h('summary', {}, h('span', { class: 'wk-t' }, h('b', {}, 'Week ' + (i + 1)), h('small', { class: 'muted' }, 'Days ' + ds[0].day + (ds.length > 1 ? ' to ' + ds[ds.length - 1].day : ''))),
          h('span', { class: 'wk-p' }, h('span', { class: 'muted small' }, dn + '/' + ds.length + ' done · ' + hrs(wm)), ui.bar(dn / ds.length))),
        h('ol', { class: 'days' }, ds.map(dayEl)));
      det.open = open.has(i);
      det.addEventListener('toggle', () => { if (det.open) open.add(i); else open.delete(i); });
      dets.push(det); wrap.append(det);
    });
    const setAll = v => dets.forEach(d => { d.open = v; });
    const jump = () => { const k = today || (plan.find(d => !stt().dayDone(p, d)) || {}).day; if (!k) return; const w = Math.ceil(k / 7) - 1; dets[w].open = true; const el = document.getElementById('dayrow-' + k); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    const nav = h('ol', { class: 'toc-list wk-nav' }), cw = curWeek;
    weeks.forEach((ds, i) => { const dn = ds.filter(d => stt().dayDone(p, d)).length; nav.append(h('li', { class: (i === cw ? 'active' : '') + (dn === ds.length ? ' read' : '') }, h('a', { href: '#', onClick: e => { e.preventDefault(); dets[i].open = true; dets[i].scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, h('span', { class: 'toc-tick' }, ui.icon('check', 10)), h('span', {}, 'Week ' + (i + 1)), h('small', { class: 'muted' }, dn + '/' + ds.length)))); });
    const aside = h('aside', { class: 'toc path-aside', 'aria-label': 'Weeks' }, h('div', { class: 'toc-head' }, h('strong', {}, 'Weeks'), h('span', { class: 'toc-pct' }, Math.round(pp.frac * 100) + '%')), ui.bar(pp.frac), nav);
    root.append(h('div', { class: 'row gap week-tools' }, ui.btn(today ? 'Jump to today' : 'Jump to next day', jump, { kind: 'primary' }), ui.btn('Expand all', () => setAll(true)), ui.btn('Collapse all', () => setAll(false))), wrap);
    const kids = [].slice.call(root.childNodes); root.textContent = '';
    root.append(h('div', { class: 'path-layout' }, h('div', { class: 'path-main' }, kids), aside));
  }

  SDH.pages.paths = ctx => {
    const p = ctx.params.id && SDH.db.paths.find(x => x.id === ctx.params.id);
    if (ctx.params.id && !p) { ctx.root.append(ui.empty('Unknown path', 'That study path does not exist.', ui.linkBtn('All paths', '#/paths'))); return; }
    ctx.title(p ? p.title : 'Study paths');
    ctx.reactive(() => p ? detail(ctx, p) : list(ctx));
  };
})(window);
