/* pages/credits.js: who made the site, where the content comes from, what it is built with. Counts come from data. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui;

  SDH.pages.credits = ctx => {
    ctx.title('Credits');
    const reports = SDH.db.reports, qs = reports.reduce((n, r) => n + (r.questions || []).length, 0);
    const hosts = Array.from(new Set(reports.map(r => { try { return new URL(r.url).hostname; } catch (e) { return ''; } }).filter(Boolean)));
    const topics = Object.keys(SDH.db.topics).length, sourced = Object.keys(SDH.db.topics).filter(id => (SDH.db.topics[id].sources || []).length).length;
    const sec = (title, ...kids) => h('section', { class: 'ref-group' }, h('h2', {}, title), ...kids);
    ctx.root.append(ui.pageHead('Credits', 'Made by Sanket and Claude.'),
      sec('Who made it',
        h('p', {}, 'Sanket made this site as a personal study guide for SDE-2 system design interviews, and decided what it should cover and how it should feel. Claude, an AI model made by Anthropic, wrote and checked the topics, the code and the practice problems with Sanket.'),
        h('p', { class: 'muted' }, 'Because an AI wrote much of the text, facts are checked against primary sources and every topic shows the pages it was checked against once that check is done. ' + sourced + ' of ' + topics + ' topics are through it so far.')),
      sec('Where the content comes from',
        h('ul', {}, h('li', {}, h('b', {}, 'Topics, diagrams, quizzes and code. '), 'Written for this site. Code in the topics and in the machine coding problems is compiled and run before it is added.'),
          h('li', {}, h('b', {}, 'Facts. '), 'Checked against official documentation, standards, papers and company engineering blogs. See ', h('a', { href: '#/references' }, 'References'), ' for every page used.'),
          h('li', {}, h('b', {}, 'Reported interview questions. '), reports.length + ' experience posts and ' + qs + ' questions' + (hosts.length ? ' from ' + hosts.join(', ') : '') + '. Each is paraphrased, tagged with the company and level the poster gave, and linked to the original post with the date it was read. Open ', h('a', { href: '#/asked' }, 'Asked in interviews'), ' to see them. Credit for those questions belongs to the people who wrote the posts. Company tags show what was reported, not what a company asks today.'),
          h('li', {}, h('b', {}, 'Further reading. '), 'Books, talks and articles recommended at the end of topics belong to their authors and are linked, not copied.'))),
      sec('How it is built',
        h('p', {}, 'Plain HTML, CSS and JavaScript with no libraries, so it runs offline from a downloaded copy. Progress lives in your browser. Optional sync between devices uses a small server function and a Postgres database, and is off when you open the site as a local file.')));
  };
})(window);
