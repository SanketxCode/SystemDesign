/* pages/flashcards.js: Leitner spaced-repetition review. */
(function (g) {
  'use strict';
  const SDH = g.SDH, { h } = SDH.kit, ui = SDH.ui, E = SDH.engine, util = SDH.util;

  SDH.pages.flashcards = ctx => {
    ctx.title('Flashcards'); const root = ctx.root; let scope = ctx.params.topic || 'all'; let session = null, offKey = null;
    ctx.cleanup(() => { if (offKey) document.removeEventListener('keydown', offKey); });

    const deckCards = () => Object.keys(SDH.store.state.flashcards).filter(k => { const p = k.lastIndexOf(':'); const t = SDH.db.topics[k.slice(0, p)]; return t && t.flashcards && t.flashcards[+k.slice(p + 1)]; });
    const topicsWithCards = () => SDH.index().list.filter(e => e.written && e.topic.flashcards && e.topic.flashcards.length);

    function buildQueue(includeNew) {
      const q = E.dueCards(scope === 'all' ? null : scope).map(x => ({ id: x.id, i: x.i, isNew: false }));
      if (scope !== 'all' || includeNew) {
        const pool = scope !== 'all' ? [SDH.topic(scope)] : topicsWithCards().filter(e => SDH.stats.status(e.id) !== 'todo');
        let added = 0; pool.forEach(e => { if (!e || !e.written) return; (e.topic.flashcards || []).forEach((_, i) => { if (!SDH.store.state.flashcards[E.cardKey(e.id, i)] && added < 25) { q.push({ id: e.id, i, isNew: true }); added++; } }); });
      }
      for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }   // shuffle review order
      return q;
    }

    function overview() {
      session = null; if (offKey) { document.removeEventListener('keydown', offKey); offKey = null; }
      root.textContent = '';
      const S = SDH.store.state, due = E.dueCards(), deck = deckCards(), tws = topicsWithCards();
      root.append(ui.pageHead('Flashcards', 'Spaced repetition: cards you know come back less often, cards you miss come back tomorrow.'));
      if (!tws.length) { root.append(ui.empty('No flashcards yet', 'Flashcards come with each topic. Once content is built they will appear here.')); return; }
      const t = util.dateKey(SDH.now()), boxes = [0, 0, 0, 0, 0], fc = {}; deck.forEach(k => { const c = S.flashcards[k]; boxes[c.box - 1]++; const d = Math.max(0, util.diffDays(c.due, t)); if (d <= 7) fc[d] = (fc[d] || 0) + 1; });
      const sel = h('select', { class: 'input', 'aria-label': 'Choose what to review' }, h('option', { value: 'all' }, 'All topics (' + due.length + ' due)'),
        tws.map(e => { const n = E.dueCards(e.id).length; return h('option', { value: e.id, selected: scope === e.id }, e.title + (n ? ' (' + n + ' due)' : '')); }));
      sel.addEventListener('change', () => { scope = sel.value; overview(); });
      const dueN = scope === 'all' ? due.length : E.dueCards(scope).length, newAvail = buildQueue(scope === 'all').filter(x => x.isNew).length;
      root.append(h('div', { class: 'fc-over' },
        h('div', { class: 'card fc-start' }, h('div', { class: 'due-big' }, h('b', {}, dueN), h('span', {}, dueN === 1 ? 'card due' : 'cards due')), h('label', { class: 'field' }, h('span', {}, 'Scope'), sel),
          h('div', { class: 'row gap' }, ui.btn(dueN ? 'Start review' : 'Nothing due', () => start(false), { kind: 'primary', icon: 'play' }),
            newAvail ? ui.btn(scope === 'all' ? 'Study ' + newAvail + ' new cards' : 'Study new + due', () => start(true), { icon: 'cards' }) : null),
          h('p', { class: 'muted small' }, 'Shortcuts during review: ', h('kbd', {}, 'Space'), ' flip, ', h('kbd', {}, '1'), ' again, ', h('kbd', {}, '2'), ' hard, ', h('kbd', {}, '3'), ' good, ', h('kbd', {}, '4'), ' easy.')),
        h('div', { class: 'card' }, h('div', { class: 'card-h' }, 'Your deck: ' + deck.length + ' cards'), h('div', { class: 'boxes' }, boxes.map((n, i) => h('div', { class: 'box' }, h('div', { class: 'box-bar' }, h('i', { style: { height: Math.round(100 * n / Math.max(1, ...boxes)) + '%' } })), h('b', {}, n), h('span', {}, 'Box ' + (i + 1)), h('small', {}, E.INTERVALS[i] + 'd')))),
          h('div', { class: 'card-h mt' }, 'Next 7 days'), h('div', { class: 'forecast' }, [0, 1, 2, 3, 4, 5, 6].map(d => h('div', {}, h('b', {}, fc[d] || 0), h('span', {}, d === 0 ? 'now' : '+' + d + 'd')))))));
      if (!deck.length) root.append(h('div', { class: 'notice' }, ui.icon('info', 18), h('div', {}, 'Your deck is empty. Complete a topic and its flashcards are added automatically, or add cards from the Flashcards section of any topic.')));
    }

    function start(includeNew) {
      const q = buildQueue(includeNew); if (!q.length) { ui.toast('Nothing to review right now'); return; }
      session = { q, total: q.length, done: 0, again: 0, xp: 0, revealed: false, retries: {} };
      offKey = ev => {
        if (!session || ev.metaKey || ev.ctrlKey || ev.altKey) return; const tag = ev.target.tagName;
        if (ev.key === ' ' && tag !== 'BUTTON' && tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') { ev.preventDefault(); if (!session.revealed) reveal(); }
        else if (['1', '2', '3', '4'].includes(ev.key) && session.revealed && tag !== 'INPUT' && tag !== 'TEXTAREA') { ev.preventDefault(); rate(+ev.key); }
        else if (ev.key === 'Enter' && !session.revealed && tag !== 'BUTTON' && tag !== 'A' && tag !== 'SELECT' && tag !== 'INPUT') { reveal(); }
      };
      document.addEventListener('keydown', offKey); drawCard(); 
    }
    const cur = () => session.q[0];
    function reveal() { session.revealed = true; drawCard(); }
    function rate(r) {
      const c = cur(); const before = SDH.store.state.xp; E.rateCard(c.id, c.i, r); session.xp += SDH.store.state.xp - before;
      session.q.shift(); session.done++;
      if (r === 1) { session.again++; session.retries[c.id + ':' + c.i] = (session.retries[c.id + ':' + c.i] || 0) + 1; if (session.retries[c.id + ':' + c.i] <= 2) session.q.splice(Math.min(session.q.length, 3), 0, c); }
      session.revealed = false; session.q.length ? drawCard() : summary();
    }
    function drawCard() {
      root.textContent = ''; const c = cur(), topic = SDH.db.topics[c.id], card = topic.flashcards[c.i], rec = SDH.store.state.flashcards[E.cardKey(c.id, c.i)];
      const remaining = session.q.length, pct = session.done / (session.done + remaining);
      const hint = r => { const n = E.nextCard(rec, r, util.dateKey(SDH.now())), d = util.diffDays(n.due, util.dateKey(SDH.now())); return d <= 0 ? 'again today' : d === 1 ? '1 day' : d + ' days'; };
      const back = h('div', { class: 'rev-back' }, h('span', { class: 'fc-tag' }, 'Answer'), h('div', {}, SDH.inline(card.back)));
      const front = h('div', { class: 'rev-front' }, h('span', { class: 'fc-tag' }, 'Question'), h('div', { class: 'rev-q' }, SDH.inline(card.front)));
      const showBtn = h('button', { type: 'button', class: 'btn btn-primary btn-lg', onClick: reveal, id: 'show-ans' }, 'Show answer ', h('kbd', {}, 'Space'));
      root.append(h('div', { class: 'review' },
        h('div', { class: 'review-top' }, ui.btn('End session', () => session.done ? summary() : overview(), { icon: 'close' }), h('span', { class: 'muted small' }, session.done + ' reviewed · ' + remaining + ' left'), c.isNew ? ui.badge('New', 'kind') : (rec ? h('span', { class: 'muted small' }, 'Box ' + rec.box) : null)),
        ui.bar(pct), h('div', { class: 'rev-card' }, h('div', { class: 'rev-topic' }, h('a', { href: ui.topicHref(c.id) }, topic.title)), front, session.revealed ? back : null),
        session.revealed ? h('div', { class: 'rate' }, [[1, 'Again', 'bad'], [2, 'Hard', 'warn'], [3, 'Good', 'good'], [4, 'Easy', 'acc']].map(([r, l, k]) => h('button', { type: 'button', class: 'rate-btn ' + k, onClick: () => rate(r) }, h('span', { class: 'rate-l' }, h('kbd', {}, r), ' ' + l), h('small', {}, hint(r))))) : h('div', { class: 'row center' }, showBtn)));
      const f = root.querySelector(session.revealed ? '.rate-btn.good' : '#show-ans'); if (f) f.focus({ preventScroll: true });
    }
    function summary() {
      const s = session; if (offKey) { document.removeEventListener('keydown', offKey); offKey = null; } session = null; root.textContent = '';
      root.append(ui.pageHead('Session complete', null), h('div', { class: 'card sum' }, h('div', { class: 'sum-grid' }, C('Reviewed', s.done), C('Got right first time', s.done - s.again), C('XP earned', '+' + s.xp), C('Left in deck', E.dueCards().length)),
        h('p', {}, s.again ? 'Cards you missed will return tomorrow.' : 'Clean sweep.'), h('div', { class: 'row gap' }, ui.btn('Back to flashcards', overview, { kind: 'primary' }), ui.linkBtn('Dashboard', '#/'))));
      function C(l, v) { return h('div', {}, h('b', {}, v), h('span', {}, l)); }
    }
    overview();
  };
})(window);
