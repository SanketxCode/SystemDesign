/* pages/practice.js: timed "design it yourself first" mode. The reference answer is the topic's own sections,
   shown only after you finish. Scoring is self-assessment against a checklist: nothing here judges your design. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, util = SDH.util, Store = SDH.store;

  // [key, title, minutes, reference section ids, prompt, checklist]
  const HLD = [
    ['requirements', 'Requirements', 5, ['requirements'], 'What must it do, how well, and what is out of scope?', ['Listed the core features and cut the rest', 'Gave numbers for latency, availability or consistency', 'Said what is out of scope']],
    ['estimation', 'Estimation', 5, ['estimation'], 'Traffic, peak, storage, bandwidth. State assumptions.', ['Stated assumptions before calculating', 'Worked out read and write rates, including peak', 'Used a number to drive a design choice']],
    ['api', 'API', 5, ['api'], 'The main endpoints, with request and response.', ['Covered every core feature', 'Handled retries (idempotency) where it matters', 'Considered auth and pagination']],
    ['data', 'Data model', 5, ['data-model'], 'Tables or keys, indexes, database choice and sharding key.', ['Justified the database from the access patterns', 'Chose a sharding key and named its weakness', 'Indexes match the main queries']],
    ['design', 'High-level design', 10, ['high-level-design'], 'Components, and the path of the main requests through them.', ['Walked a write and a read end to end', 'Every component has a reason to exist', 'Separated synchronous work from asynchronous']],
    ['deep', 'Deep dive', 10, ['deep-dive-1', 'deep-dive-2', 'deep-dive-3'], 'Pick the two hardest problems and solve them.', ['Picked problems that are actually hard here', 'Compared at least two options', 'Said what the chosen option costs']],
    ['scale', 'Failures and trade-offs', 5, ['scaling-bottlenecks', 'tradeoffs-alternatives'], 'What breaks at 10x? What happens when a component dies?', ['Named the first bottleneck', 'Covered a component failure without losing data', 'Handled hot keys or uneven load']],
  ];
  const LLD = [
    ['requirements', 'Requirements', 5, ['requirements'], 'Clarifying questions, then what you will build.', ['Asked clarifying questions', 'Fixed a clear scope', 'Named the edge cases']],
    ['entities', 'Classes and relationships', 10, ['entities', 'class-diagram'], 'Main classes, their responsibilities and how they relate.', ['Each class has one responsibility', 'Used interfaces where behaviour varies', 'Relationships are clear']],
    ['patterns', 'Patterns', 5, ['design-patterns-used'], 'Which patterns, and why each one is needed.', ['Every pattern solves a stated problem', 'No pattern added for show', 'Can say what would be simpler without it']],
    ['code', 'Core code', 15, ['code'], 'Write the key classes and methods.', ['The main use case works', 'Invalid input and states are rejected', 'Names read clearly']],
    ['concurrency', 'Flows and concurrency', 5, ['flows', 'concurrency'], 'Walk the key flow. Where can two threads collide?', ['Found the race condition', 'Fixed it with a specific mechanism', 'Kept the locked section small']],
    ['extend', 'Extensibility', 5, ['extensibility'], 'How would you add a new feature?', ['Added a feature without editing core classes', 'Named what would still need to change', 'Kept it simple']],
  ];

  const problems = () => SDH.index().list.filter(e => e.written && /^(cs|lld)-/.test(e.id) && e.id !== 'lld-interview-framework');
  const stepsFor = id => (id.indexOf('cs-') === 0 ? HLD : LLD);
  const total = id => stepsFor(id).reduce((n, s) => n + s[5].length, 0);
  const score = r => Object.keys(r.checks).filter(k => r.checks[k]).length;
  const record = id => Store.state.practice[id];
  const save = (id, fn) => Store.mutate(s => { const r = s.practice[id]; if (r) { fn(r); r.at = Date.now(); } }, { quiet: true });
  const start = id => Store.mutate(s => { s.practice[id] = { started: Date.now(), at: Date.now(), done: false, answers: {}, checks: {} }; }, { quiet: true });

  function list(root) {
    const all = problems();
    const fresh = all.filter(e => !record(e.id));
    const pick = () => { const from = fresh.length ? fresh : all; location.hash = '#/practice/' + from[Math.floor(Math.random() * from.length)].id; };
    root.append(ui.pageHead('Practice', 'Design it yourself against a timer, then compare with the reference and score yourself. For feedback on how you explain it, also practise with another person.',
      ui.btn('Pick one for me', pick, { kind: 'primary' })));
    const group = (title, prefix) => h('section', { class: 'home-list' }, h('h2', {}, title), h('ul', {}, all.filter(e => e.id.indexOf(prefix) === 0).map(e => {
      const r = record(e.id);
      return h('li', {}, h('a', { href: '#/practice/' + e.id }, h('span', {}, e.title, SDH.companies(e.id).map(c => ui.badge(c, 'company'))), h('small', {}, !r ? '' : r.done ? score(r) + ' / ' + total(e.id) : 'In progress')));
    })));
    root.append(group('High-level design', 'cs-'), group('Low-level design', 'lld-'));
  }

  function detail(ctx, id) {
    const root = ctx.root, t = SDH.db.topics[id], steps = stepsFor(id);
    const section = sid => (t.sections || []).find(s => s.id === sid);
    const blocks = ids => ids.map(section).filter(Boolean).map(s => h('div', {}, h('h3', {}, s.title || s.id), (s.blocks || []).map(b => SDH.render.block(b, { topicId: id }))));
    let timer = 0; ctx.cleanup(() => clearInterval(timer));

    function draw() {
      clearInterval(timer); root.textContent = '';
      const r = record(id), minutes = steps.reduce((n, s) => n + s[2], 0);
      root.append(ui.pageHead(t.title, t.subtitle || '', ui.linkBtn('All problems', '#/practice')));
      if (!r) {
        root.append(h('div', { class: 'card practice-intro' }, blocks(['problem']),
          h('p', { class: 'muted' }, 'About ' + minutes + ' minutes. Draw on paper if it helps. The reference answer stays hidden until you finish.'),
          ui.btn('Start', () => { start(id); draw(); }, { kind: 'primary' })));
        return;
      }
      if (!r.done) {
        const clock = h('div', { class: 'practice-clock', role: 'timer' });
        const tick = () => { const s = Math.floor((Date.now() - r.started) / 1000); clock.textContent = Math.floor(s / 60) + ':' + util.pad(s % 60) + ' of ' + minutes + ':00'; clock.classList.toggle('over', s > minutes * 60); SDH.engine.touch(); };
        tick(); timer = setInterval(tick, 1000);
        root.append(clock, h('details', { class: 'practice-problem' }, h('summary', {}, 'Problem statement'), blocks(['problem'])));
      } else {
        root.append(h('p', { class: 'practice-score' }, h('b', {}, score(r) + ' / ' + total(id)), ' Tick only what your answer actually contained.'));
      }
      steps.forEach(([key, title, mins, refs, prompt, checks]) => {
        const box = h('section', { class: 'practice-step' }, h('h2', {}, title, h('small', { class: 'muted' }, ' ' + mins + ' min')), h('p', { class: 'muted small' }, prompt));
        if (!r.done) {
          const ta = h('textarea', { class: 'notes', rows: 5, id: 'p-' + key, 'aria-label': title }); ta.value = r.answers[key] || '';
          ta.addEventListener('input', () => save(id, x => { x.answers[key] = ta.value; }));
          box.append(ta);
        } else {
          box.append(h('div', { class: 'practice-mine' }, r.answers[key] || 'Nothing written.'));
          const ref = h('details', {}, h('summary', {}, 'Reference answer'));
          ref.addEventListener('toggle', () => { if (ref.open && ref.children.length === 1) ref.append(...blocks(refs)); });
          box.append(ref, ...checks.map((c, i) => { const k = key + i, cb = h('input', { type: 'checkbox', checked: !!r.checks[k] });
            cb.addEventListener('change', () => { save(id, x => { x.checks[k] = cb.checked; }); root.querySelector('.practice-score b').textContent = score(record(id)) + ' / ' + total(id); });
            return h('label', { class: 'check block' }, cb, h('span', {}, c)); }));
        }
        root.append(box);
      });
      if (!r.done) root.append(ui.btn('Finish and compare', () => { SDH.engine.finishPractice(id); draw(); g.scrollTo(0, 0); }, { kind: 'primary' }));
      else {
        const more = h('details', {}, h('summary', {}, 'Likely follow-up questions and what a strong answer includes'));
        more.addEventListener('toggle', () => { if (more.open && more.children.length === 1) more.append(...blocks(['followups', 'sde2-bar'])); });
        root.append(more, h('div', { class: 'row gap wrap' }, ui.linkBtn('Read the full case', ui.topicHref(id)),
          ui.btn('Try again', () => ui.confirm('Start over?', 'This replaces your saved answers and score for this problem.', 'Start over').then(ok => { if (ok) { start(id); draw(); } }))));
      }
    }
    draw(); ctx.cleanup(SDH.bus.on('sync', draw));
  }

  SDH.pages.practice = ctx => {
    const id = ctx.params.id;
    ctx.title('Practice');
    if (!id) return list(ctx.root);
    if (!SDH.topic(id) || !/^(cs|lld)-/.test(id)) return SDH.pages.notfound(ctx);
    detail(ctx, id);
  };
})(window);
