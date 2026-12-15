/* pages/topic.js: the reading experience. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, E = SDH.engine, R = SDH.render, util = SDH.util;
  const reduced = () => SDH.store.state.settings.reduceMotion || SDH.kit.prefersReducedMotion();

  function neighbors(e) {
    const idx = SDH.index(), flat = idx.list.filter(x => x.written), i = flat.findIndex(x => x.id === e.id);
    if (i < 0) { const tr = idx.trackById[e.track], k = tr.topics.indexOf(e); return { prev: tr.topics.slice(0, k).reverse().find(x => x.written), next: tr.topics.slice(k + 1).find(x => x.written) }; }
    return { prev: flat[i - 1] && flat[i - 1].track === e.track ? flat[i - 1] : null, next: flat[i + 1] || null };
  }

  function comingSoon(ctx, e) {
    const idx = SDH.index(), tr = idx.trackById[e.track], nb = neighbors(e);
    ctx.title(e.title);
    ctx.root.append(h('div', { class: 'soon-page' },
      h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/tracks' }, 'Tracks'), ui.icon('right', 12), h('a', { href: ui.trackHref(tr.id) }, tr.title)),
      h('div', { class: 'badges' }, ui.levelBadge(e.level), ui.importance(e.importance), ui.badge('Coming soon', 'soon-b')),
      h('h1', { id: 'page-title' }, e.title),
      h('div', { class: 'empty soon-card' }, h('div', { class: 'empty-ico' }, ui.icon('leaf', 28)), h('h3', {}, 'This topic is still being written'),
        h('p', {}, 'It is part of the ' + tr.title + ' track and is on the way. Everything else in the track is ready to read.'),
        h('div', { class: 'row gap center' }, nb.prev ? ui.linkBtn(nb.prev.title, ui.topicHref(nb.prev.id), { icon: 'left' }) : null, nb.next ? ui.linkBtn(nb.next.title, ui.topicHref(nb.next.id), { kind: 'primary', icon: 'arrow' }) : null, ui.linkBtn('Back to ' + tr.title, ui.trackHref(tr.id))))));
  }

  SDH.pages.topic = ctx => {
    const idx = SDH.index(), e = idx.byId[ctx.params.id];
    if (!e) { ctx.title('Not found'); ctx.root.append(ui.empty('Unknown topic', 'There is no topic called "' + ctx.params.id + '".', ui.linkBtn('Browse tracks', '#/tracks'))); return; }
    if (!e.written) return comingSoon(ctx, e);
    const t = e.topic, id = e.id, tr = idx.trackById[e.track];
    ctx.title(t.title); paintDeckFn = null; E.visit(id); E.setContext(id);
    ctx.cleanup(() => { E.setContext(null); SDH.topicNav = null; });

    const sections = (t.sections || []).filter(s => s && s.id);
    const extras = [];
    if (t.interviewQuestions && t.interviewQuestions.length) extras.push({ id: 'interview', title: 'Interview questions' });
    if (t.flashcards && t.flashcards.length) extras.push({ id: 'flashcards', title: 'Flashcards' });
    if (t.quiz && t.quiz.length) extras.push({ id: 'quiz', title: 'Quiz' });
    if (t.resources && t.resources.length) extras.push({ id: 'resources', title: 'Resources' });
    if (SDH.asked(id).length) extras.push({ id: 'asked', title: 'Reported in interviews' });
    extras.push({ id: 'notes', title: 'My notes' });
    const sectionIds = sections.map(s => s.id);
    const secRead = () => SDH.store.state.progress.sections[id] || {};

    /* ---------- header ---------- */
    let statusSlot = h('span'); const doneBtn = h('button', { type: 'button', class: 'btn', id: 'btn-done' }), bmBtn = h('button', { type: 'button', class: 'btn', id: 'btn-bm' });
    const paintActions = () => {
      const done = E.isDone(id), bm = E.isBookmarked(id);
      doneBtn.className = 'btn ' + (done ? 'btn-good' : 'btn-primary'); doneBtn.textContent = ''; doneBtn.append(ui.icon('check', 16), h('span', {}, done ? 'Completed' : 'Mark complete')); doneBtn.setAttribute('aria-pressed', String(done));
      bmBtn.textContent = ''; bmBtn.append(ui.icon(bm ? 'bookmark-fill' : 'bookmark', 16), h('span', {}, bm ? 'Bookmarked' : 'Bookmark')); bmBtn.setAttribute('aria-pressed', String(bm));
      statusSlot.replaceWith(statusSlot = ui.status(SDH.stats.status(id)));
    };
    const toggleDone = () => {
      if (E.isDone(id)) { E.uncomplete(id); ui.toast('Marked as not complete'); return; }
      const first = E.complete(id); const n = (t.flashcards || []).length;
      ui.toast(first ? 'Topic complete. +' + E.XP.topic + ' XP' + (SDH.store.state.settings.autoDeck && n ? ' · ' + n + ' flashcards added to your deck' : '') : 'Topic complete', { kind: 'good' });
    };
    doneBtn.addEventListener('click', toggleDone);
    bmBtn.addEventListener('click', () => { const on = E.toggleBookmark(id); ui.toast(on ? 'Bookmarked' : 'Bookmark removed'); });

    const prereqs = (t.prereqs || []).map(p => idx.byId[p]).filter(Boolean);
    const header = h('header', { class: 'topic-head' },
      h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/tracks' }, 'Tracks'), ui.icon('right', 12), h('a', { href: ui.trackHref(tr.id) }, tr.title)),
      h('div', { class: 'badges' }, ui.levelBadge(t.level), h('span', { class: 'meta' }, ui.icon('clock', 14), (t.minutes || 10) + ' min'), statusSlot),
      h('h1', { id: 'page-title' }, t.title), t.subtitle ? h('p', { class: 'subtitle' }, SDH.inline(t.subtitle)) : null,
      SDH.asked(id).length ? h('div', { class: 'topic-companies' }, h('small', { class: 'muted' }, 'Reported at'), SDH.companies(id).map(c => h('a', { class: 'chip', href: '#/asked?company=' + encodeURIComponent(c) }, c))) : null,
      prereqs.length ? h('div', { class: 'prereqs' }, h('span', { class: 'muted small' }, 'Prerequisites'), prereqs.map(p => h(p.written ? 'a' : 'span', { class: 'chip' + (SDH.stats.status(p.id) === 'done' ? ' done' : '') + (p.written ? '' : ' soon'), href: p.written ? ui.topicHref(p.id) : null }, SDH.stats.status(p.id) === 'done' ? ui.icon('check', 12) : null, p.title))) : null,
      h('div', { class: 'actions' }, doneBtn, bmBtn));

    /* ---------- body ---------- */
    const tickBtns = {};
    const body = h('div', { class: 'article-body' });
    sections.forEach(sec => {
      const tick = h('button', { type: 'button', class: 'tick', 'aria-label': 'Mark section "' + sec.title + '" as read', 'aria-pressed': 'false', title: 'Mark section as read' }, ui.icon('check', 14));
      tick.addEventListener('click', () => E.setSection(id, sec.id, !secRead()[sec.id], sections.length));
      tickBtns[sec.id] = tick;
      const wrap = h('section', { class: 'tsec', id: 'sec-' + sec.id, 'data-sec': sec.id, 'aria-labelledby': 'h-' + sec.id },
        h('h2', { id: 'h-' + sec.id }, h('a', { class: 'anchor', href: '#/topic/' + id + '/' + sec.id, 'aria-label': 'Link to section' }, '#'), SDH.inline(sec.title || sec.id), tick));
      (sec.blocks || []).forEach(b => wrap.append(R.block(b, { topicId: id })));
      wrap.append(h('div', { class: 'sec-end', 'data-end': sec.id, 'aria-hidden': 'true' }));
      body.append(wrap);
    });

    // takeaways
    if (t.takeaways && t.takeaways.length) body.prepend(h('section', { class: 'short', id: 'sec-takeaways' }, h('h2', {}, 'The short version'),
      h('p', { class: 'muted small' }, 'Know these first. The full lesson below is for depth.'), h('ul', {}, t.takeaways.map(x => h('li', {}, SDH.inline(x))))));

    // interview questions
    if (t.interviewQuestions && t.interviewQuestions.length) {
      const items = t.interviewQuestions.map((q, i) => {
        const state = { hint: false, ans: false }, ans = Array.isArray(q.answer) ? q.answer : [q.answer].filter(Boolean);
        const hintP = h('div', { class: 'iq-hint', hidden: '' }, ui.icon('bulb', 15), h('span', {}, SDH.inline(q.hint || 'Think about the trade-offs first.')));
        const ansP = h('div', { class: 'iq-ans', hidden: '' }, h('div', { class: 'iq-ans-t' }, 'A strong answer covers'), h('ul', {}, ans.map(a => h('li', {}, SDH.inline(a)))));
        const bHint = h('button', { type: 'button', class: 'btn btn-sm' }, ui.icon('bulb', 14), h('span', {}, 'Show hint')), bAns = h('button', { type: 'button', class: 'btn btn-sm btn-primary' }, ui.icon('eye', 14), h('span', {}, 'Reveal outline'));
        bHint.addEventListener('click', () => { hintP.hidden = !hintP.hidden; bHint.lastChild.textContent = hintP.hidden ? 'Show hint' : 'Hide hint'; });
        bAns.addEventListener('click', () => { ansP.hidden = !ansP.hidden; bAns.lastChild.textContent = ansP.hidden ? 'Reveal outline' : 'Hide outline'; });
        const det = h('details', { class: 'iq' }, h('summary', {}, h('span', { class: 'iq-n' }, String(i + 1)), h('span', { class: 'iq-q' }, SDH.inline(q.q)), q.level ? ui.badge(q.level, 'kind') : null),
          h('div', { class: 'iq-body' }, h('p', { class: 'muted small' }, 'Answer out loud first, then check yourself.'), h('div', { class: 'row gap' }, bHint, bAns), hintP, ansP));
        return det;
      });
      body.append(h('section', { class: 'tsec extra', id: 'sec-interview', 'data-sec': 'interview' }, h('h2', {}, 'Interview questions'), h('div', { class: 'iq-list' }, items)));
    }

    // flashcards
    if (t.flashcards && t.flashcards.length) {
      const grid = h('div', { class: 'fc-grid' }), addAll = h('button', { type: 'button', class: 'btn' });
      const paintDeck = () => { const inDeck = t.flashcards.filter((_, i) => SDH.store.state.flashcards[E.cardKey(id, i)]).length; addAll.textContent = ''; addAll.append(ui.icon('cards', 16), h('span', {}, inDeck === t.flashcards.length ? 'All in your deck' : 'Add all ' + t.flashcards.length + ' to my deck')); addAll.disabled = inDeck === t.flashcards.length; grid.querySelectorAll('.fc-add').forEach((b, i) => { const on = !!SDH.store.state.flashcards[E.cardKey(id, i)]; b.setAttribute('aria-pressed', String(on)); b.title = on ? 'Remove from my deck' : 'Add to my deck'; b.classList.toggle('on', on); b.firstChild.replaceWith(ui.icon(on ? 'bookmark-fill' : 'bookmark', 15)); }); };
      t.flashcards.forEach((c, i) => {
        const front = h('div', { class: 'fc-front' }, h('span', { class: 'fc-tag' }, 'Question'), SDH.inline(c.front)), back = h('div', { class: 'fc-back', hidden: '' }, h('span', { class: 'fc-tag' }, 'Answer'), SDH.inline(c.back));
        const card = h('button', { type: 'button', class: 'fc', 'aria-expanded': 'false', 'aria-label': 'Flip card ' + (i + 1) }, front, back);
        card.addEventListener('click', () => { const on = back.hidden; back.hidden = !on; front.hidden = on; card.setAttribute('aria-expanded', String(on)); card.classList.toggle('flipped', on); });
        const add = h('button', { type: 'button', class: 'fc-add', 'aria-pressed': 'false', 'aria-label': 'Add card ' + (i + 1) + ' to my deck' }, ui.icon('bookmark', 15));
        add.addEventListener('click', () => { SDH.store.state.flashcards[E.cardKey(id, i)] ? E.removeCard(id, i) : E.addCard(id, i); });
        grid.append(h('div', { class: 'fc-wrap' }, card, add));
      });
      addAll.addEventListener('click', () => { const n = E.addTopicCards(id); ui.toast(n + ' cards added to your deck'); });
      paintDeckFn = paintDeck; paintDeck();
      body.append(h('section', { class: 'tsec extra', id: 'sec-flashcards', 'data-sec': 'flashcards' }, h('h2', {}, 'Flashcards'), h('p', { class: 'muted' }, 'Click a card to flip it. Add cards to your deck and the spaced-repetition scheduler will bring them back at the right time.'), grid,
        h('div', { class: 'row gap' }, addAll, ui.linkBtn('Study these now', '#/flashcards/' + id, { icon: 'play' }))));
    }

    // quiz
    if (t.quiz && t.quiz.length) body.append(buildQuiz(t, id, () => maybeAuto()));

    // where candidates reported being asked this
    const asked = SDH.asked(id);
    if (asked.length) body.append(h('section', { class: 'tsec extra', id: 'sec-asked', 'data-sec': 'asked' }, h('h2', {}, 'Reported in interviews'),
      h('p', { class: 'muted small' }, 'From candidates\u2019 write-ups; unverified. ', h('a', { href: '#/asked' }, 'All reported questions')),
      h('ul', { class: 'asked-list' }, asked.map(x => ui.askedItem(x, id)))));
    // sources the claims were checked against
    if (t.sources && t.sources.length) body.append(h('details', { class: 'sources' }, h('summary', {}, 'Facts checked against ' + SDH.util.plural(t.sources.length, 'source') + ' on ' + t.checked),
      h('ul', {}, t.sources.map(r => h('li', {}, h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.title), h('span', { class: 'muted' }, ' — ' + r.supports))))));
    // resources
    if (t.resources && t.resources.length) body.append(h('section', { class: 'tsec extra', id: 'sec-resources', 'data-sec': 'resources' }, h('h2', {}, 'Go deeper'),
      h('ul', { class: 'res-list' }, t.resources.map(r => h('li', { class: 'res' }, h('div', { class: 'res-t' }, ui.badge(r.type || 'link', 'rtype rt-' + r.type), h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer', class: 'ext' }, r.title), r.free ? ui.badge('Free', 'free') : null),
        h('div', { class: 'res-m muted small' }, [r.author, r.level ? ui.LEVELS[r.level] : null].filter(Boolean).join(' · ')), r.why ? h('p', { class: 'res-w' }, SDH.inline(r.why)) : null)))));

    // notes
    const ta = h('textarea', { class: 'notes', id: 'notes-ta', rows: 5, placeholder: 'Your private notes for this topic. Saved automatically in this browser.', 'aria-label': 'Notes for ' + t.title }), saved = h('span', { class: 'muted small', 'aria-live': 'polite' });
    ta.value = SDH.store.state.notes[id] || '';
    const saveNote = util.debounce(() => { E.setNote(id, ta.value); saved.textContent = 'Saved'; setTimeout(() => { if (saved.textContent === 'Saved') saved.textContent = ''; }, 1500); }, 500);
    ta.addEventListener('input', () => { saved.textContent = 'Saving...'; saveNote(); }); ta.addEventListener('blur', () => { if (saved.textContent === 'Saving...') { E.setNote(id, ta.value); saved.textContent = 'Saved'; } });
    ctx.cleanup(() => { if (ta.value !== (SDH.store.state.notes[id] || '')) E.setNote(id, ta.value); });
    body.append(h('section', { class: 'tsec extra', id: 'sec-notes', 'data-sec': 'notes' }, h('h2', {}, 'My notes'), ta, h('div', { class: 'row between' }, saved, h('span', { class: 'muted small' }, 'Stays on this device. Included in backups.'))));

    // fold practice material until asked for
    body.querySelectorAll('.tsec.extra').forEach(sec => {
      const head = sec.querySelector('h2'), inner = h('div', { class: 'fold', hidden: '' });
      while (head.nextSibling) inner.append(head.nextSibling);
      const btn = h('button', { type: 'button', class: 'fold-btn', 'aria-expanded': 'false' }, head.textContent, ui.icon('right', 16));
      btn.addEventListener('click', () => { inner.hidden = !inner.hidden; btn.setAttribute('aria-expanded', String(!inner.hidden)); });
      head.textContent = ''; head.append(btn); sec.append(inner);
    });

    // prev / next + related
    const nb = neighbors(e), related = (t.related || []).map(r => idx.byId[r]).filter(Boolean);
    const pn = h('nav', { class: 'prevnext', 'aria-label': 'Previous and next topic' },
      nb.prev ? h('a', { class: 'pn prev', href: ui.topicHref(nb.prev.id) }, h('span', { class: 'pn-l' }, ui.icon('left', 14), 'Previous'), h('span', { class: 'pn-t' }, nb.prev.title)) : h('span'),
      nb.next ? h('a', { class: 'pn next', href: ui.topicHref(nb.next.id) }, h('span', { class: 'pn-l' }, 'Next', ui.icon('right', 14)), h('span', { class: 'pn-t' }, nb.next.title)) : h('span'));
    const rel = related.length ? h('div', { class: 'related' }, h('span', { class: 'muted small' }, 'Related'), related.map(r => h(r.written ? 'a' : 'span', { class: 'chip' + (r.written ? '' : ' soon'), href: r.written ? ui.topicHref(r.id) : null }, r.title))) : null;

    /* ---------- TOC ---------- */
    const tocItems = sections.map(s => ({ id: s.id, title: SDH.plain(s.title || s.id), read: true })).concat(extras.length ? [{ id: extras[0].id, title: 'Practice and resources' }] : []);
    const tocLists = [];
    const makeToc = () => { const ol = h('ol', { class: 'toc-list' }); tocItems.forEach(it => ol.append(h('li', { 'data-toc': it.id }, h('a', { href: '#/topic/' + id + '/' + it.id }, h('span', { class: 'toc-tick', 'aria-hidden': 'true' }, ui.icon('check', 11)), h('span', {}, it.title))))); tocLists.push(ol); return ol; };
    const tocPct = h('span', { class: 'toc-pct' }), tocBar = ui.bar(0);
    const aside = h('aside', { class: 'toc', 'aria-label': 'On this page' }, h('div', { class: 'toc-in' }, h('div', { class: 'toc-head' }, h('strong', {}, 'On this page'), tocPct), tocBar, makeToc()));
    const mobileToc = h('details', { class: 'toc-m' }, h('summary', {}, ui.icon('tracks', 16), 'On this page'), makeToc());

    const article = h('article', { class: 'article' }, header, mobileToc, body, h('div', { class: 'article-foot' }, rel, pn));
    ctx.root.append(h('div', { class: 'topic-layout' }, article, aside));
    const progress = h('div', { class: 'read-progress', 'aria-hidden': 'true' }, h('i')); document.body.append(progress); ctx.cleanup(() => progress.remove());

    /* ---------- reactive bits ---------- */
    const paintRead = () => {
      const r = secRead(), n = sectionIds.filter(s => r[s]).length, pct = sections.length ? Math.round(100 * n / sections.length) : 0;
      Object.keys(tickBtns).forEach(k => { const on = !!r[k]; tickBtns[k].setAttribute('aria-pressed', String(on)); tickBtns[k].classList.toggle('on', on); tickBtns[k].closest('.tsec').classList.toggle('read', on); });
      tocLists.forEach(ol => ol.querySelectorAll('li').forEach(li => li.classList.toggle('read', !!r[li.dataset.toc])));
      tocPct.textContent = pct + '%'; tocBar.firstChild.style.width = pct + '%'; tocBar.setAttribute('aria-valuenow', pct);
    };
    const paintAll = () => { paintActions(); paintRead(); if (paintDeckFn) paintDeckFn(); };
    paintAll();
    ctx.cleanup(SDH.bus.on('change', paintAll)); ctx.cleanup(SDH.bus.on('sync', () => { ta !== document.activeElement && (ta.value = SDH.store.state.notes[id] || ''); paintAll(); }));

    /* observers: read ticks, scroll spy, progress */
    let maxScroll = 0;
    const maybeAuto = () => { const ts = E.topicState(id); if (ts.status !== 'done' && ts.quizBest != null && ts.quizBest >= 70 && (maxScroll >= 0.8 || (ts.readPct || 0) >= 80)) { E.complete(id); ui.toast('Quiz passed and topic read: marked complete. +' + E.XP.topic + ' XP', { kind: 'good' }); } };
    if ('IntersectionObserver' in g) {
      const endIO = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { const sid = en.target.dataset.end; if (!secRead()[sid]) { E.setSection(id, sid, true, sections.length); maybeAuto(); } endIO.unobserve(en.target); } }), { threshold: 0, rootMargin: '0px 0px -8% 0px' });
      body.querySelectorAll('.sec-end').forEach(el => endIO.observe(el)); ctx.cleanup(() => endIO.disconnect());
      const spy = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) setActive(en.target.dataset.sec); }), { rootMargin: '-72px 0px -68% 0px' });
      body.querySelectorAll('.tsec').forEach(el => spy.observe(el)); ctx.cleanup(() => spy.disconnect());
    }
    function setActive(sid) { if (extras.some(x => x.id === sid)) sid = extras[0].id; tocLists.forEach(ol => ol.querySelectorAll('li').forEach(li => { const on = li.dataset.toc === sid; li.classList.toggle('active', on); if (on) li.firstChild.setAttribute('aria-current', 'true'); else li.firstChild.removeAttribute('aria-current'); })); }
    let ticking = false;
    const onScroll = () => { if (ticking) return; ticking = true; requestAnimationFrame(() => { ticking = false; const d = document.documentElement, f = util.clamp(g.scrollY / Math.max(1, d.scrollHeight - g.innerHeight), 0, 1); progress.firstChild.style.transform = 'scaleX(' + f + ')'; if (f > maxScroll) maxScroll = f; }); };
    g.addEventListener('scroll', onScroll, { passive: true }); ctx.cleanup(() => g.removeEventListener('scroll', onScroll)); onScroll();

    /* navigation helpers (also used by keyboard shortcuts) */
    const allSecEls = () => [...body.querySelectorAll('.tsec')];
    const scrollToSec = sid => { const el = body.querySelector('[data-sec="' + CSS.escape(sid) + '"]'); if (!el) return false; const fold = el.querySelector('.fold'); if (fold && fold.hidden) el.querySelector('.fold-btn').click(); el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); const hd = el.querySelector('h2'); if (hd) { hd.setAttribute('tabindex', '-1'); hd.focus({ preventScroll: true }); } return true; };
    SDH.topicNav = { id, bookmark: () => bmBtn.click(), done: () => doneBtn.click(),
      step(dir) { const els = allSecEls(), y = 90; let cur = els.findIndex(el => el.getBoundingClientRect().top > y + 4); if (dir > 0) cur = cur < 0 ? els.length - 1 : cur; else { const above = els.filter(el => el.getBoundingClientRect().top < y - 4); cur = above.length ? els.indexOf(above[above.length - 1]) : 0; } const el = els[util.clamp(cur, 0, els.length - 1)]; if (el) scrollToSec(el.dataset.sec); } };
    const go = c => { if (c.params.section) { setTimeout(() => scrollToSec(c.params.section), 30); } };
    go(ctx);
    return { update(c) { if (c.params.section) scrollToSec(c.params.section); else g.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); } };
  };
  let paintDeckFn = null;

  /* ---------- quiz ---------- */
  function buildQuiz(t, id, onResult) {
    const qs = t.quiz, answered = new Array(qs.length).fill(-1), box = h('div', { class: 'quiz-list' }), summary = h('div', { class: 'quiz-sum', 'aria-live': 'polite' }), best = h('div', { class: 'muted small' });
    const paintBest = () => { const ts = E.topicState(id); best.textContent = ts.quizBest != null ? 'Best score: ' + ts.quizBest + '% · ' + util.plural(ts.quizAttempts, 'attempt') : 'Not attempted yet'; };
    const cards = [];
    function draw() {
      box.textContent = ''; cards.length = 0;
      qs.forEach((q, qi) => {
        const opts = q.options || [], ex = h('div', { class: 'q-explain', hidden: '' }), res = h('div', { class: 'q-res', 'aria-live': 'polite' });
        const btns = opts.map((o, oi) => h('button', { type: 'button', class: 'opt', 'data-i': oi }, h('span', { class: 'opt-l' }, 'ABCDEFGH'[oi]), h('span', { class: 'opt-t' }, SDH.inline(o))));
        const card = h('fieldset', { class: 'q' }, h('legend', {}, h('span', { class: 'q-n' }, 'Question ' + (qi + 1) + ' of ' + qs.length)), h('div', { class: 'q-text' }, SDH.inline(q.q)), h('div', { class: 'opts', role: 'group', 'aria-label': 'Answer choices' }, btns), res, ex);
        btns.forEach((b, oi) => b.addEventListener('click', () => {
          if (answered[qi] >= 0) return; answered[qi] = oi; const ok = oi === q.answer;
          btns.forEach((x, k) => { x.disabled = true; x.classList.toggle('correct', k === q.answer); x.classList.toggle('wrong', k === oi && !ok); if (k === q.answer) x.append(h('span', { class: 'sr-only' }, ' (correct answer)')); });
          res.textContent = ok ? 'Correct' : 'Not quite. The answer is ' + 'ABCDEFGH'[q.answer] + '.'; res.className = 'q-res ' + (ok ? 'good' : 'bad');
          ex.hidden = false; ex.textContent = ''; ex.append(h('b', {}, 'Why: '), SDH.inline(q.explain || ''));
          card.classList.add('answered'); finishIfDone();
        }));
        cards.push(card); box.append(card);
      });
    }
    function finishIfDone() {
      if (answered.some(a => a < 0)) { summary.textContent = answered.filter(a => a >= 0).length + ' of ' + qs.length + ' answered'; return; }
      const correct = answered.filter((a, i) => a === qs[i].answer).length, r = E.submitQuiz(id, correct, qs.length);
      summary.textContent = ''; summary.append(h('div', { class: 'score ' + (r.pct >= 70 ? 'good' : 'warn') }, h('b', {}, correct + ' / ' + qs.length), h('span', {}, r.pct + '%')),
        h('p', {}, r.pct === 100 ? 'Perfect score.' : r.pct >= 70 ? 'Solid. You pass this quiz.' : 'Review the sections below the questions you missed, then try again.', r.gained ? ' +' + r.gained + ' XP' : ''),
        h('button', { type: 'button', class: 'btn', onClick: () => { answered.fill(-1); draw(); summary.textContent = ''; paintBest(); cards[0] && cards[0].scrollIntoView({ block: 'center' }); } }, ui.icon('reset', 16), h('span', {}, 'Retry')));
      paintBest(); onResult && onResult(r);
    }
    draw(); paintBest();
    return h('section', { class: 'tsec extra', id: 'sec-quiz', 'data-sec': 'quiz' }, h('h2', {}, 'Quiz'), h('p', { class: 'muted' }, 'Pick an answer to see the explanation right away. Scoring 70% or more on a topic you have read marks it complete.'), best, box, summary);
  }
})(window);
