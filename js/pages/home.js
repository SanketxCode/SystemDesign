/* pages/home.js: dashboard + tracks overview. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, C = SDH.comp, E = SDH.engine, util = SDH.util;

  function dashboard(root) {
    const idx = SDH.index(), S = SDH.store.state, stt = SDH.stats, ov = stt.overall(), sv = E.streakView(), goal = E.goal(), lv = E.levelInfo(S.xp), due = stt.dueCount();
    const cont = stt.continueTopic(), recs = stt.recommended(3), path = stt.activePath();
    root.textContent = '';
    const first = ov.done === 0 && !cont;
    root.append(h('header', { class: 'hero' },
      h('div', {}, h('p', { class: 'eyebrow' }, C.greeting()), h('h1', { id: 'page-title', tabindex: '-1' }, first ? 'Learn system design, one topic at a time' : 'Welcome back'),
        h('p', { class: 'lede' }, first ? 'From networking basics to SDE-2 case studies, with interactive simulations, flashcards and study paths. Everything runs offline in your browser.' : ov.done + ' of ' + ov.written + ' available topics done. Keep the streak going.')),
      h('div', { class: 'hero-cta' }, recs[0] ? ui.linkBtn(first ? 'Start learning' : 'Next: ' + recs[0].e.title, ui.topicHref(recs[0].e.id), { kind: 'primary', icon: 'arrow' }) : null, ui.linkBtn('Browse tracks', '#/tracks'))));
    if (!idx.list.some(t => t.written)) root.append(C.noContent());

    // dashboard cards
    const goalCard = h('div', { class: 'card dash-goal' }, h('div', { class: 'card-h' }, 'Today'),
      h('div', { class: 'goal-row' }, ui.ring(goal.frac, 104, goal.hit ? 'Done' : Math.round(goal.frac * 100) + '%', 'daily goal'),
        h('div', { class: 'goal-meta' }, h('div', {}, h('b', {}, goal.minutes), ' / ' + goal.goalMinutes + ' min'), h('div', {}, h('b', {}, goal.xp), ' / ' + goal.goalXP + ' XP'),
          h('p', { class: 'muted small' }, sv.activeToday ? 'Streak secured for today.' : 'Finish a topic, a quiz or 5 flashcards to keep your streak.'))));
    const streakCard = h('div', { class: 'card dash-streak' }, h('div', { class: 'card-h' }, 'Streak'),
      h('div', { class: 'streak-big' + (sv.current ? ' on' : '') }, ui.icon('flame', 34), h('b', {}, sv.current), h('span', {}, sv.current === 1 ? 'day' : 'days')),
      h('div', { class: 'muted small' }, 'Longest ' + sv.longest + ' · ' + util.plural(sv.freezes, 'freeze')),
      h('div', { class: 'lvl' }, h('div', { class: 'lvl-t' }, h('span', {}, 'Level ' + lv.level + ' · ' + lv.rank), h('span', { class: 'muted' }, lv.xp + ' XP')), ui.bar(lv.frac)));
    const contCard = h('div', { class: 'card dash-continue' }, h('div', { class: 'card-h' }, 'Continue where you left off'),
      cont ? [h('h3', {}, h('a', { href: ui.topicHref(cont.id) }, cont.title)), h('div', { class: 'row gap' }, ui.levelBadge(cont.level), h('span', { class: 'meta' }, ui.icon('clock', 13), cont.minutes + ' min'), ui.status(stt.status(cont.id))),
        ui.bar((SDH.store.state.progress.topics[cont.id] || {}).readPct / 100 || 0), h('div', { class: 'muted small' }, ((SDH.store.state.progress.topics[cont.id] || {}).readPct || 0) + '% read'), ui.linkBtn('Resume', ui.topicHref(cont.id), { kind: 'primary', icon: 'arrow' })]
        : [h('p', { class: 'muted' }, 'Nothing in progress yet. Open any topic and it will show up here.'), recs[0] ? ui.linkBtn('Start: ' + recs[0].e.title, ui.topicHref(recs[0].e.id), { icon: 'arrow' }) : null]);
    const dueCard = h('div', { class: 'card dash-due' }, h('div', { class: 'card-h' }, 'Flashcards'),
      h('div', { class: 'due-big' }, h('b', {}, due), h('span', {}, due === 1 ? 'card due' : 'cards due')),
      h('p', { class: 'muted small' }, stt.totals().deck ? stt.totals().deck + ' cards in your deck' : 'Finish a topic to add its cards to your deck.'), ui.linkBtn(due ? 'Review now' : 'Open flashcards', '#/flashcards', { kind: due ? 'primary' : '', icon: 'cards' }));
    let pathCard = null;
    if (path) {
      const pp = stt.pathProgress(path), today = stt.pathToday(path), day = (path.plan || []).find(d => !stt.dayDone(path, d));
      pathCard = h('div', { class: 'card dash-path' }, h('div', { class: 'card-h' }, 'Study path'), h('h3', {}, h('a', { href: '#/paths/' + path.id }, path.title)),
        ui.bar(pp.frac), h('div', { class: 'muted small' }, pp.done + ' of ' + pp.total + ' days done' + (today ? ' · today is day ' + today : '')),
        day ? h('p', { class: 'small' }, h('b', {}, 'Day ' + day.day + ': '), day.title) : h('p', { class: 'small' }, 'Path complete. Nice work.'), ui.linkBtn('Open path', '#/paths/' + path.id));
    }
    root.append(h('div', { class: 'dash' }, goalCard, streakCard, contCard, dueCard, pathCard));

    if (recs.length) root.append(C.section('Recommended next', h('div', { class: 'cards-grid' }, recs.map(r => C.topicCard(r.e, { why: r.why })))));
    root.append(C.section('Tracks', h('div', { class: 'tracks-grid' }, idx.tracks.map(C.trackCard)), h('a', { class: 'link-more', href: '#/progress' }, 'Full progress ', ui.icon('right', 14))));
    if (S.bookmarks.length) root.append(C.section('Bookmarks', h('div', { class: 'cards-grid' }, S.bookmarks.map(id => idx.byId[id]).filter(Boolean).slice(0, 6).map(e => C.topicCard(e)))));
  }
  SDH.pages.home = ctx => { ctx.title(''); ctx.reactive(() => dashboard(ctx.root)); };

  SDH.pages.tracks = ctx => {
    ctx.title('Tracks'); const idx = SDH.index();
    ctx.reactive(() => { ctx.root.textContent = ''; ctx.root.append(ui.pageHead('Tracks', 'Eleven tracks from fundamentals to full interview case studies. Work through them in order or jump in where you are weakest.'),
      h('div', { class: 'tracks-grid' }, idx.tracks.map(C.trackCard))); });
  };
})(window);
