/* pages/asked.js: design questions candidates reported, filterable by company and round. Data: content/library/interview-reports.js */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui;

  // one reported question with its tags; topicId hides the link back to the page we are on
  ui.askedItem = ({ report, q }, topicId) => h('li', { class: 'asked' },
    h('div', { class: 'asked-tags' }, ui.badge(report.company, 'company'), ui.badge(q.round), h('small', { class: 'muted' }, report.level + ' · ' + (report.dateLabel || 'posted ' + report.date))),
    h('p', {}, q.q),
    q.followups ? h('p', { class: 'muted small' }, 'Follow-ups and focus: ' + q.followups) : null,
    h('div', { class: 'asked-links small' },
      q.topics.filter(id => id !== topicId && SDH.topic(id)).map(id => h('a', { href: ui.topicHref(id) }, SDH.topic(id).title)),
      h('a', { href: report.url, target: '_blank', rel: 'noopener noreferrer', class: 'ext muted' }, 'Read the report')));

  SDH.pages.asked = ctx => {
    ctx.title('Asked in interviews');
    const all = SDH.asked(), pick = { company: ctx.query.company || '', round: ctx.query.round || '' };
    const bar = h('div', {}), list = h('ul', { class: 'asked-list' }), count = h('p', { class: 'muted small', role: 'status' });
    let showAll = false; const TOP = 12;
    const filters = (key, label, values) => { const cut = key === 'company' && !showAll && values.length > TOP; if (cut) { const keep = values.slice(0, TOP); if (pick.company && keep.indexOf(pick.company) < 0) keep.push(pick.company); values = keep; } return h('div', { class: 'chips', role: 'group', 'aria-label': label }, [''].concat(values).map(v => {
      const n = all.filter(x => !v || (key === 'company' ? x.report.company : x.q.round) === v).length;
      return h('button', { type: 'button', class: 'chip-btn' + (pick[key] === v ? ' on' : ''), 'aria-pressed': String(pick[key] === v), onClick: () => { pick[key] = v; draw(); } }, v || 'All ' + label, h('small', {}, n));
    }), cut ? h('button', { type: 'button', class: 'chip-btn', onClick: () => { showAll = true; draw(); } }, 'More companies') : (key === 'company' && showAll ? h('button', { type: 'button', class: 'chip-btn', onClick: () => { showAll = false; draw(); } }, 'Fewer') : null)); };
    function draw() {
      const shown = all.filter(x => (!pick.company || x.report.company === pick.company) && (!pick.round || x.q.round === pick.round));
      bar.textContent = ''; list.textContent = '';
      bar.append(filters('company', 'companies', SDH.companies()), filters('round', 'rounds', ['HLD', 'LLD', 'Machine coding']));
      count.textContent = SDH.util.plural(shown.length, 'question') + ', newest posts first';
      list.append(...shown.map(x => ui.askedItem(x)));
    }
    ctx.root.append(ui.pageHead('Asked in interviews', 'Design questions from candidates\u2019 own write-ups of SDE-2 level loops, paraphrased and linked. The reports are anonymous and unverified, and cover only a few companies, so treat them as examples, not a question bank.'), bar, count, list);
    draw();
  };
})(window);
