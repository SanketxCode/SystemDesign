/* pages/machine.js: machine-coding rounds. A timed problem with starter code and a self-checking test file you run
   locally, then a rubric you score yourself against. Data: content/machine-coding/*.js. Attempts reuse the
   `practice` store under the key of the problem id (answers.notes, checks[rubricId]). */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, util = SDH.util, Store = SDH.store;

  const record = id => Store.state.practice[id];
  const save = (id, fn) => Store.mutate(s => { const r = s.practice[id]; if (r) { fn(r); r.at = Date.now(); } }, { quiet: true });
  const start = id => Store.mutate(s => { s.practice[id] = { started: Date.now(), at: Date.now(), done: false, answers: {}, checks: {} }; }, { quiet: true });
  const score = (m, r) => m.rubric.reduce((n, x) => n + (r.checks[x.id] ? x.points : 0), 0);
  const download = (name, text) => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name }); document.body.append(a); a.click(); a.remove(); };

  function list(root) {
    const all = SDH.db.machine.slice().sort((a, b) => a.level - b.level || a.title.localeCompare(b.title));
    root.append(ui.pageHead('Machine coding', 'Timed rounds in the style of a 90 minute coding round: a spec, starter code, and a test file you run on your own machine. Then score yourself against a rubric. Write it in your own editor, in Java, with no frameworks.'));
    if (!all.length) return root.append(ui.empty('No problems yet', 'Machine coding problems have not been added.'));
    root.append(h('ul', { class: 'mc-list' }, all.map(m => {
      const r = record(m.id), cos = SDH.companies(m.topic);
      return h('li', {}, h('a', { href: '#/machine/' + m.id },
        h('span', { class: 'mc-t' }, h('b', {}, m.title), h('small', { class: 'muted' }, m.subtitle)),
        h('span', { class: 'mc-meta' }, cos.map(c => ui.badge(c, 'company')), ui.levelBadge(m.level), h('span', { class: 'meta' }, ui.icon('clock', 13), m.minutes + ' min'),
          h('small', { class: 'muted' }, !r ? '' : r.done ? score(m, r) + ' / 100' : 'In progress'))));
    })));
  }

  function detail(ctx, m) {
    const root = ctx.root; let timer = 0; ctx.cleanup(() => clearInterval(timer));
    const bullets = a => h('ul', {}, a.map(x => h('li', {}, SDH.inline(x))));
    const files = () => h('div', { class: 'mc-files' }, h('p', { class: 'muted small' }, 'Copy these into one folder. Edit only the starter files. Do not edit the tests file, it is how the problem is checked.'),
      m.files.map(f => h('details', { class: 'mc-file', open: f.role === 'starter' && m.files.filter(x => x.role === 'starter')[0] === f },
        h('summary', {}, h('b', {}, f.name), ui.badge(f.role === 'tests' ? 'tests' : f.role), f.note ? h('span', { class: 'muted small' }, ' ' + f.note) : null),
        h('div', { class: 'row gap' }, ui.btn('Download ' + f.name, () => download(f.name, f.code), { icon: 'download' })),
        SDH.render.block({ t: 'code', lang: 'java', code: f.code }, { topicId: m.topic }))),
      h('p', {}, h('b', {}, 'Run: '), h('code', {}, m.run)),
      h('p', { class: 'muted small' }, 'The test file prints PASS or FAIL for each case and ends with a line RESULT passed=N total=M. All starter code compiles as given, every test fails until you implement it. Passing the concurrency cases does not prove thread safety: a race can slip through by luck. When you score yourself, check your locking by reading the code, not only by the result.'));
    const brief = () => [h('section', { class: 'mc-sec' }, h('h2', {}, 'The brief'), m.brief.map(b => SDH.render.block(b, { topicId: m.topic }))),
      h('section', { class: 'mc-sec' }, h('h2', {}, 'Requirements'), bullets(m.requirements), h('h3', {}, 'Bonus, only after the core works'), bullets(m.bonus)),
      h('section', { class: 'mc-sec' }, h('h2', {}, 'Rules of the round'), bullets(m.rules))];

    function draw() {
      clearInterval(timer); root.textContent = '';
      const r = record(m.id), cos = SDH.companies(m.topic);
      root.append(ui.pageHead(m.title, m.subtitle, ui.linkBtn('All problems', '#/machine')),
        h('div', { class: 'badges' }, cos.length ? h('small', { class: 'muted' }, 'Reported at') : null, cos.map(c => h('a', { class: 'chip', href: '#/asked?company=' + encodeURIComponent(c) }, c)), ui.levelBadge(m.level), h('span', { class: 'meta' }, ui.icon('clock', 14), m.minutes + ' min')));
      if (!r) {
        root.append(...brief(), h('div', { class: 'card practice-intro' }, h('p', { class: 'muted' }, 'Start the clock when you begin typing. The starter code, the tests and the scoring rubric come next; the reference solution stays hidden until you finish.'), ui.btn('Start', () => { start(m.id); draw(); }, { kind: 'primary' })));
        return;
      }
      if (!r.done) {
        const clock = h('div', { class: 'practice-clock', role: 'timer' });
        const tick = () => { const s = Math.floor((Date.now() - r.started) / 1000); clock.textContent = Math.floor(s / 60) + ':' + util.pad(s % 60) + ' of ' + m.minutes + ':00'; clock.classList.toggle('over', s > m.minutes * 60); SDH.engine.touch(); };
        tick(); timer = setInterval(tick, 1000);
        const ta = h('textarea', { class: 'notes', rows: 5, id: 'mc-notes', 'aria-label': 'Notes' }); ta.value = r.answers.notes || '';
        ta.addEventListener('input', () => save(m.id, x => { x.answers.notes = ta.value; }));
        root.append(clock, ...brief(), h('section', { class: 'mc-sec' }, h('h2', {}, 'Starter code and tests'), files()),
          h('section', { class: 'mc-sec' }, h('h2', {}, 'Notes'), h('p', { class: 'muted small' }, 'Assumptions you made, what you cut, what you would do with more time. Writing a few lines here counts the attempt toward your streak.'), ta),
          ui.btn('Finish and score', () => { SDH.engine.finishPractice(m.id); draw(); g.scrollTo(0, 0); }, { kind: 'primary' }));
        return;
      }
      const total = h('b', {}, score(m, r) + ' / 100');
      root.append(h('p', { class: 'practice-score' }, total, ' Tick only what your code actually did. Be strict: the rubric is what an interviewer scores.'),
        h('section', { class: 'mc-sec' }, h('h2', {}, 'Score yourself'), m.rubric.map(x => {
          const cb = h('input', { type: 'checkbox', checked: !!r.checks[x.id] });
          cb.addEventListener('change', () => { save(m.id, y => { y.checks[x.id] = cb.checked; }); total.textContent = score(m, record(m.id)) + ' / 100'; });
          return h('label', { class: 'check block mc-rub' }, cb, h('span', {}, h('b', {}, x.label + ' '), h('small', { class: 'muted' }, '(' + x.points + ')'), h('br'), h('span', { class: 'muted small' }, x.full)));
        })),
        h('section', { class: 'mc-sec' }, h('h2', {}, 'What graders mark down'), bullets(m.pitfalls)),
        h('section', { class: 'mc-sec' }, h('h2', {}, 'Your notes'), h('div', { class: 'practice-mine' }, r.answers.notes || 'Nothing written.')),
        h('section', { class: 'mc-sec' }, h('h2', {}, 'Compare with the reference'), h('p', {}, 'The topic has a complete reference design, the reasoning behind it, the concurrency analysis and the follow-up questions. Diff your class design against it.'),
          h('div', { class: 'row gap wrap' }, ui.linkBtn('Open the reference walkthrough', ui.topicHref(m.topic), { kind: 'primary' }),
            ui.btn('Try again', () => ui.confirm('Start over?', 'This replaces your saved notes and score for this problem.', 'Start over').then(ok => { if (ok) { start(m.id); draw(); } })))));
    }
    draw(); ctx.cleanup(SDH.bus.on('sync', draw));
  }

  SDH.pages.machine = ctx => {
    ctx.title('Machine coding');
    if (!ctx.params.id) return list(ctx.root);
    const m = SDH.db.machine.find(x => x.id === ctx.params.id);
    if (!m) return SDH.pages.notfound(ctx);
    ctx.title(m.title); detail(ctx, m);
  };
})(window);
