/* pages/progress.js: overall progress, streaks, heatmap, achievements. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h, s } = SDH.kit, ui = SDH.ui, C = SDH.comp, E = SDH.engine, util = SDH.util;

  function heatmap() {
    const S = SDH.store.state, today = util.dateKey(SDH.now()), td = util.parseKey(today), dow = (td.getDay() + 6) % 7;   // Monday = 0
    const startKey = util.addDays(today, -(dow + 25 * 7)), CELL = 13, GAP = 3, LEFT = 30, TOP = 18, weeks = 26;
    const svg = s('svg', { class: 'heat', viewBox: `0 0 ${LEFT + weeks * (CELL + GAP)} ${TOP + 7 * (CELL + GAP)}`, role: 'img', 'aria-label': 'Activity over the last 26 weeks' });
    ['Mon', 'Wed', 'Fri'].forEach((d, i) => svg.append(s('text', { x: 0, y: TOP + (i * 2) * (CELL + GAP) + CELL - 2, class: 'heat-l' }, d)));
    let lastMonth = -1, total = 0, daysActive = 0;
    for (let w = 0; w < weeks; w++) for (let d = 0; d < 7; d++) {
      const key = util.addDays(startKey, w * 7 + d); if (key > today) continue;
      const a = S.activity[key], xp = a ? a.xp : 0, mins = a ? a.minutes : 0, lvl = !a || (!a.active && !xp && !mins) ? 0 : xp >= 150 ? 4 : xp >= 75 ? 3 : xp >= 25 ? 2 : 1;
      if (lvl) { total += xp; daysActive++; }
      const mo = util.parseKey(key).getMonth(); if (d === 0 && mo !== lastMonth) { lastMonth = mo; svg.append(s('text', { x: LEFT + w * (CELL + GAP), y: 11, class: 'heat-l' }, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][mo])); }
      svg.append(s('rect', { x: LEFT + w * (CELL + GAP), y: TOP + d * (CELL + GAP), width: CELL, height: CELL, rx: 3, class: 'hc l' + lvl + (key === today ? ' today' : '') }, s('title', {}, key + ': ' + (lvl ? xp + ' XP, ' + mins + ' min' : 'no activity'))));
    }
    return { svg, total, daysActive };
  }

  function week() {
    const S = SDH.store.state, today = util.dateKey(SDH.now()); const days = []; for (let i = 6; i >= 0; i--) { const k = util.addDays(today, -i), a = S.activity[k] || {}; days.push({ k, xp: a.xp || 0, min: a.minutes || 0, topics: a.topicsDone || 0, cards: a.cards || 0 }); }
    const mx = Math.max(20, ...days.map(d => d.xp)), sum = f => days.reduce((a, d) => a + d[f], 0);
    return h('div', { class: 'card' }, h('div', { class: 'card-h' }, 'This week'),
      h('div', { class: 'wk' }, days.map(d => h('div', { class: 'wk-d' + (d.k === today ? ' today' : '') }, h('div', { class: 'wk-bar', title: d.k + ': ' + d.xp + ' XP' }, h('i', { style: { height: Math.round(100 * d.xp / mx) + '%' } })), h('span', {}, ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][util.parseKey(d.k).getDay()])))),
      h('div', { class: 'wk-sum' }, h('div', {}, h('b', {}, sum('xp')), h('span', {}, 'XP')), h('div', {}, h('b', {}, sum('min')), h('span', {}, 'minutes')), h('div', {}, h('b', {}, sum('topics')), h('span', {}, 'topics')), h('div', {}, h('b', {}, sum('cards')), h('span', {}, 'cards'))));
  }

  function draw(root) {
    const idx = SDH.index(), S = SDH.store.state, stt = SDH.stats, ov = stt.overall(), sv = E.streakView(), lv = E.levelInfo(S.xp), tot = stt.totals(), hm = heatmap(), weak = stt.weak();
    root.textContent = ''; root.append(ui.pageHead('Progress', 'Everything is stored in this browser. Export a backup in Settings so clearing site data never costs you your streak.'));
    root.append(h('div', { class: 'dash' },
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, 'Overall'), h('div', { class: 'goal-row' }, ui.ring(ov.frac, 104, Math.round(ov.frac * 100) + '%', 'complete'), h('div', { class: 'goal-meta' }, h('div', {}, h('b', {}, ov.done), ' of ' + ov.written + ' available topics'), h('div', { class: 'muted small' }, ov.total + ' planned in total')))),
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, 'Level'), h('div', { class: 'lvl-big' }, h('b', {}, lv.level), h('span', {}, lv.rank)), ui.bar(lv.frac), h('div', { class: 'muted small' }, lv.xp + ' XP · ' + (lv.hi - lv.xp) + ' to level ' + (lv.level + 1) + (lv.nextRank ? ' · ' + lv.toNextRank + ' to ' + lv.nextRank : ''))),
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, 'Streak'), h('div', { class: 'streak-big' + (sv.current ? ' on' : '') }, ui.icon('flame', 34), h('b', {}, sv.current), h('span', {}, sv.current === 1 ? 'day' : 'days')),
        h('div', { class: 'muted small' }, 'Longest ' + sv.longest + ' days · ' + util.plural(sv.freezes, 'freeze') + ' banked'), h('p', { class: 'muted small' }, 'Earn a freeze every 7-day streak (max 2). A freeze covers one missed day automatically.')),
      week()));
    root.append(C.section('Activity', h('div', { class: 'card heat-wrap' }, h('div', { class: 'heat-scroll' }, hm.svg), h('div', { class: 'heat-foot' }, h('span', { class: 'muted small' }, hm.daysActive + ' active days in the last 26 weeks'), h('div', { class: 'heat-legend' }, 'Less', [0, 1, 2, 3, 4].map(l => h('i', { class: 'hc-k l' + l })), 'More')))));
    root.append(h('div', { class: 'stats-row' }, C.stat('Topics done', tot.topicsDone, null, 'check'), C.stat('Time studied', util.fmtMinutes(tot.minutes), tot.activeDays + ' active days', 'clock'), C.stat('Quizzes', tot.quizzes, null, 'target'), C.stat('Cards reviewed', tot.cards, tot.deck + ' in deck', 'cards'), C.stat('Total XP', S.xp, null, 'star')));
    root.append(h('div', { class: 'two-col' },
      C.section('By track', h('ul', { class: 'prog-list' }, idx.tracks.map(tr => { const p = stt.trackProgress(tr); return h('li', {}, h('a', { href: ui.trackHref(tr.id) }, tr.title), h('span', { class: 'muted small' }, p.done + '/' + p.written), ui.bar(p.frac, p.frac >= 1 ? 'good' : '')); }))),
      h('div', {}, C.section('By level', h('ul', { class: 'prog-list' }, stt.byLevel().map(l => h('li', {}, h('span', {}, ui.LEVELS[l.level]), h('span', { class: 'muted small' }, l.done + '/' + l.written), ui.bar(l.frac, l.frac >= 1 ? 'good' : ''))))),
        C.section('Weak topics', weak.length ? h('ul', { class: 'weak' }, weak.slice(0, 6).map(e => h('li', {}, h('a', { href: ui.topicHref(e.id) }, e.title), h('span', { class: 'badge st st-todo' }, 'Quiz ' + S.progress.topics[e.id].quizBest + '%')))) : h('p', { class: 'muted' }, 'No weak spots yet. Topics where your best quiz score is under 70% will show up here.')))));
    const ach = E.achievements;
    root.append(C.section('Achievements (' + Object.keys(S.achievements).filter(k => ach.some(a => a.id === k)).length + ' / ' + ach.length + ')', h('div', { class: 'ach-grid' }, ach.map(a => { const got = S.achievements[a.id]; return h('div', { class: 'ach' + (got ? ' got' : '') }, h('span', { class: 'ach-i' }, ui.icon(got ? a.icon : 'lock', 20)), h('div', {}, h('b', {}, a.title), h('span', {}, a.desc), got ? h('small', {}, 'Unlocked ' + got) : null)); }))));
  }
  SDH.pages.progress = ctx => { ctx.title('Progress'); ctx.reactive(() => draw(ctx.root)); };
})(window);
