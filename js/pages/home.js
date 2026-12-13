/* pages/home.js: dashboard + tracks overview. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, C = SDH.comp, E = SDH.engine, util = SDH.util;

  // Home answers one question: what should I do now? Detailed stats live on the Progress page.
  function dashboard(root) {
    const idx = SDH.index(), S = SDH.store.state, stt = SDH.stats, sv = E.streakView(), goal = E.goal(), due = stt.dueCount();
    const cont = stt.continueTopic(), rec = stt.recommended(1)[0], path = stt.activePath();
    root.textContent = '';
    const first = stt.overall().done === 0 && !cont;
    const next = cont || (rec && rec.e);
    root.append(h('header', { class: 'home-head' }, h('p', { class: 'muted' }, C.greeting()),
      h('h1', { id: 'page-title', tabindex: '-1' }, first ? 'Learn system design, one topic at a time' : 'Welcome back')));
    if (!idx.list.some(t => t.written)) root.append(C.noContent());

    if (next) {
      const pct = (S.progress.topics[next.id] || {}).readPct || 0;
      root.append(h('div', { class: 'card home-next' },
        h('div', {}, h('p', { class: 'home-label' }, cont ? 'Continue' : first ? 'Start here' : 'Up next'), h('h2', {}, next.title),
          h('p', { class: 'muted small' }, next.minutes + ' min' + (cont && pct ? ' · ' + pct + '% read' : ''))),
        ui.linkBtn(cont ? 'Resume' : 'Start', ui.topicHref(next.id), { kind: 'primary', icon: 'arrow' })));
    }

    const item = (href, icon, text) => h('a', { href }, ui.icon(icon, 15), h('span', {}, text));
    let pathItem = item('#/paths', 'map', 'Pick a study path');
    if (path) { const today = stt.pathToday(path); pathItem = item('#/paths/' + path.id, 'map', path.title + (today ? ' · day ' + today : '')); }
    root.append(h('nav', { class: 'home-status', 'aria-label': 'Your progress' },
      item('#/progress', 'flame', util.plural(sv.current, 'day') + ' streak'),
      item('#/progress', 'chart', goal.hit ? 'Daily goal done' : goal.minutes + ' / ' + goal.goalMinutes + ' min today'),
      due ? item('#/flashcards', 'cards', util.plural(due, 'card') + ' due') : null,
      pathItem));

    const list = (title, rows) => h('section', { class: 'home-list' }, h('h2', {}, title), h('ul', {}, rows));
    const row = (href, title, meta, frac) => h('li', {}, h('a', { href }, h('span', {}, title), h('small', {}, meta), frac ? ui.bar(frac) : null));
    root.append(list('Tracks', idx.tracks.map(tr => { const p = stt.trackProgress(tr); return row('#/track/' + tr.id, tr.title, p.done + ' / ' + p.written, p.frac); })));
    const marks = S.bookmarks.map(id => idx.byId[id]).filter(Boolean).slice(0, 5);
    if (marks.length) root.append(list('Bookmarks', marks.map(e => row(ui.topicHref(e.id), e.title, e.minutes + ' min'))));
  }
  SDH.pages.home = ctx => { ctx.title(''); ctx.reactive(() => dashboard(ctx.root)); };

  SDH.pages.tracks = ctx => {
    ctx.title('Tracks'); const idx = SDH.index();
    ctx.reactive(() => { ctx.root.textContent = ''; ctx.root.append(ui.pageHead('Tracks', 'Eleven tracks from fundamentals to full interview case studies. Work through them in order or jump in where you are weakest.'),
      h('div', { class: 'tracks-grid' }, idx.tracks.map(C.trackCard))); });
  };
})(window);
