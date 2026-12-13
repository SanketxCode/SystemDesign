/* pages/common.js: shared page components. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, util = SDH.util, st = () => SDH.stats;
  const C = SDH.comp = {};

  C.topicCard = function (e, opts) {
    opts = opts || {}; const s = st().status(e.id), t = e.topic;
    const el = h(e.written ? 'a' : 'div', { class: 'tcard' + (e.written ? '' : ' soon') + (s === 'done' ? ' done' : ''), href: e.written ? ui.topicHref(e.id) : null },
      h('div', { class: 'tcard-top' }, ui.levelBadge(e.level), e.written ? h('span', { class: 'meta' }, ui.icon('clock', 13), e.minutes + ' min') : ui.badge('Coming soon', 'soon-b'), s !== 'todo' ? ui.status(s) : null),
      h('h3', {}, e.title),
      t && t.summary ? h('p', {}, SDH.plain(t.summary)) : null,
      opts.why ? h('div', { class: 'why' }, ui.icon('zap', 13), opts.why) : null);
    return el;
  };
  C.trackCard = function (tr) {
    const p = st().trackProgress(tr);
    return h('a', { class: 'trackcard', href: ui.trackHref(tr.id) },
      h('div', { class: 'tc-head' }, h('h3', {}, tr.title), h('span', { class: 'tc-pct' }, p.written ? Math.round(p.frac * 100) + '%' : '-')),
      h('p', {}, tr.blurb), ui.bar(p.frac, p.frac >= 1 ? 'good' : ''),
      h('div', { class: 'tc-foot' }, h('span', {}, p.done + ' of ' + p.written + ' done'), h('span', {}, p.written === p.total ? p.total + ' topics' : p.written + ' of ' + p.total + ' available')));
  };
  C.stat = (label, value, sub, icon) => h('div', { class: 'stat' }, icon ? h('span', { class: 'stat-ico' }, ui.icon(icon, 18)) : null, h('div', {}, h('div', { class: 'stat-v' }, value), h('div', { class: 'stat-l' }, label), sub ? h('div', { class: 'stat-s' }, sub) : null));
  C.section = (title, kids, right) => h('section', { class: 'sec' }, h('div', { class: 'sec-head' }, h('h2', {}, title), right || null), kids);
  C.noContent = () => h('div', { class: 'notice' }, ui.icon('info', 18), h('div', {}, h('strong', {}, 'No topics are loaded yet. '), 'Run ', h('code', {}, 'node tools/build.js'), ' to bundle the content in ', h('code', {}, 'content/'), ', then reload.'));
  C.greeting = () => { const hr = SDH.now().getHours(); return hr < 5 ? 'Late night session' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'; };
})(window);
