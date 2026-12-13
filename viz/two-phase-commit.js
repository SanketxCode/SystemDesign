/* Two-phase commit: step through scenarios, failures, locks and recovery. */
SDH.registerViz('two-phase-commit', {
  title: 'Two-phase commit: voting, blocking and recovery',
  description: 'Step through a coordinator and three participants. Inject a NO vote, a participant crash or a coordinator crash and watch locks, in-doubt state and recovery logs.',
  learn: [
    'Phase 1 collects votes; phase 2 distributes the decision. The commit point is the coordinator durably logging COMMIT, not the participants acting on it.',
    'After a participant votes YES it is "in doubt": it must keep its locks and cannot unilaterally commit or abort until it learns the outcome.',
    'If the coordinator crashes after participants voted YES, they are BLOCKED holding locks (minutes of lock time instead of milliseconds) until the coordinator recovers. This is the central weakness of 2PC.',
    'Write-ahead logs make crash recovery deterministic: a participant with PREPARE but no outcome asks the coordinator; a coordinator with no decision record aborts (presumed abort).',
    'Three-phase commit adds a PRE-COMMIT phase so a timeout is safe to act on and the block disappears, at the cost of an extra round trip and the assumption of no network partitions, which is why real systems usually prefer consensus-based commit or sagas.'
  ],
  mount(el, kit) {
    try {
      const { h, s, svg, select, toggle, button, loop } = kit;
      if (!document.getElementById('tp-css')) {
        const st = document.createElement('style'); st.id = 'tp-css';
        st.textContent = `.tp-hint{font-size:13px;color:var(--muted);margin:0 0 6px}.tp-cards,.tp-wal{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:6px 0}.tp-card{border:1px solid var(--border);background:var(--node-fill);border-radius:8px;padding:8px;font-size:12px;min-width:0}.tp-card b{font-size:13px;display:block}.tp-badge{display:inline-block;padding:1px 7px;border-radius:10px;font-size:11px;font-weight:600;margin:3px 3px 0 0;border:1px solid var(--border)}.tp-b-good{color:var(--good);border-color:var(--good)}.tp-b-bad{color:var(--bad);border-color:var(--bad)}.tp-b-warn{color:var(--warn);border-color:var(--warn)}.tp-b-acc{color:var(--accent);border-color:var(--accent)}.tp-b-mut{color:var(--muted)}.tp-wal div{border:1px dashed var(--border);border-radius:6px;padding:6px;font:11px var(--mono);color:var(--muted);min-height:3.2em;min-width:0}.tp-wal div span{display:block;color:var(--text)}.tp-note{margin:8px 0;padding:10px 12px;border-left:3px solid var(--accent);background:var(--surface-2);border-radius:4px;font-size:14px;min-height:3em}.tp-note.tp-warn{border-color:var(--warn)}.tp-note.tp-bad{border-color:var(--bad)}.tp-note.tp-good{border-color:var(--good)}.tp-svg text{font-family:var(--font)}.tp-lock{font-weight:700}@media (max-width:560px){.tp-cards,.tp-wal{grid-template-columns:repeat(2,1fr)}}`;
        document.head.appendChild(st);
      }
      const N = ['C', 'P1', 'P2', 'P3'], NAME = { C: 'Coordinator', P1: 'Participant 1', P2: 'Participant 2', P3: 'Participant 3' };
      const LX = { C: 120, P1: 360, P2: 600, P3: 840 };
      const PS = ['P1', 'P2', 'P3'];
      const all = (from, to, lbl, kind) => PS.map(p => from === 'C' ? [from, p, lbl, kind] : [p, 'C', lbl, kind]);
      const setAll = (o) => { const r = {}; PS.forEach(p => { r[p] = o; }); return r; };
      const T0 = { dt: 0.001, ph: 'Setup', set: Object.assign({ C: { st: 'collecting', log: 'BEGIN tx' } }, setAll({ st: 'active', lock: true })), note: 'The transaction has been executed on every participant (for example debit, credit, stock update). Each one holds row locks on the data it touched. The coordinator logs BEGIN.' };
      const PREP = { dt: 0.005, ph: 'Phase 1: voting', msgs: all('C', 'P', 'PREPARE?'), set: { C: { log: 'sent PREPARE' } }, note: 'Phase 1 (voting). The coordinator asks every participant: can you commit this?' };

      function scripts(sc, p3) {
        const yes = (ps) => ps.map(p => [p, 'C', 'YES']);
        const rdy = (ps) => { const r = {}; ps.forEach(p => { r[p] = { st: 'ready', log: 'PREPARE (forced to disk)' }; }); return r; };
        if (sc === 'happy' && !p3) return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: all('P', 'C', 'VOTE YES'), set: rdy(PS), tone: 'warn', note: 'Each participant force-writes a PREPARE record to its log, then votes YES. From this moment it is IN DOUBT: it promised it can commit, so it keeps its locks and may not abort on its own.' },
          { dt: 0.005, ph: 'Commit point', set: { C: { st: 'committing', log: 'COMMIT (forced) = commit point' } }, note: 'All votes are YES, so the coordinator writes COMMIT to its durable log. This single write is the commit point: the transaction is now committed even if everything crashes.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: all('C', 'P', 'COMMIT'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'committed', lock: false, log: 'COMMIT' } }))), tone: 'good', note: 'Phase 2. Participants log COMMIT, apply it and release their locks. Total lock time: a few milliseconds.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: all('P', 'C', 'ACK'), set: { C: { st: 'done', log: 'END (forget tx)' } }, tone: 'good', note: 'Participants acknowledge; the coordinator writes END and can forget the transaction. Cost: 2 round trips and 4 forced log writes.' }];
        if (sc === 'happy' && p3) return [T0,
          { dt: 0.005, ph: '3PC phase 1', msgs: all('C', 'P', 'CAN-COMMIT?'), set: { C: { log: 'sent CAN-COMMIT' } }, note: '3PC phase 1 is the same voting round as 2PC prepare.' },
          { dt: 0.01, ph: '3PC phase 1', msgs: all('P', 'C', 'YES'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'ready', log: 'voted YES (uncertain)' } }))), tone: 'warn', note: 'Participants vote YES and are still uncertain. Rule: a timeout in this state means ABORT.' },
          { dt: 0.005, ph: '3PC phase 2', msgs: all('C', 'P', 'PRE-COMMIT'), set: Object.assign({ C: { log: 'PRE-COMMIT' } }, ...PS.map(p => ({ [p]: { st: 'precommit', log: 'PRE-COMMIT received' } }))), tone: 'warn', note: 'The extra phase. Every participant now KNOWS that everyone voted YES. Rule: a timeout in this state means COMMIT. Locks are still held.' },
          { dt: 0.005, ph: '3PC phase 2', msgs: all('P', 'C', 'ACK'), set: {}, note: 'Participants acknowledge the pre-commit.' },
          { dt: 0.005, ph: '3PC phase 3', msgs: all('C', 'P', 'DO-COMMIT'), set: Object.assign({ C: { st: 'done', log: 'COMMIT, END' } }, ...PS.map(p => ({ [p]: { st: 'committed', lock: false, log: 'COMMIT' } }))), tone: 'good', note: 'Commit. Cost compared with 2PC: one extra round trip on every transaction.' }];
        if (sc === 'vote-no') return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: [['P1', 'C', 'YES'], ['P2', 'C', 'NO'], ['P3', 'C', 'YES']], set: Object.assign({ P2: { st: 'aborted', lock: false, log: 'ABORT (voted NO)' } }, rdy(['P1', 'P3'])), tone: 'warn', note: 'P2 cannot commit (say, a constraint failed). It aborts locally right away and releases its locks. P1 and P3 vote YES and become in doubt.' },
          { dt: 0.005, ph: 'Decision', set: { C: { st: 'aborting', log: 'ABORT (forced)' } }, note: 'One NO is enough: the coordinator logs ABORT. Decision: abort the whole transaction.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: [['C', 'P1', 'ABORT'], ['C', 'P3', 'ABORT']], set: { P1: { st: 'aborted', lock: false, log: 'ABORT' }, P3: { st: 'aborted', lock: false, log: 'ABORT' } }, tone: 'good', note: 'P1 and P3 roll back and release locks. Atomicity holds: nobody committed.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: [['P1', 'C', 'ACK'], ['P3', 'C', 'ACK']], set: { C: { st: 'done', log: 'END' } }, note: 'Acknowledged; the coordinator forgets the transaction.' }];
        if (sc === 'p2-crash') return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: [['P1', 'C', 'YES'], ['P3', 'C', 'YES']], set: Object.assign({ P2: { up: false, st: 'crashed', lock: false } }, rdy(['P1', 'P3'])), tone: 'bad', note: 'P2 crashes before it voted. P1 and P3 vote YES and are now in doubt. P2 loses its uncommitted work and in-memory locks along with the process.' },
          { dt: 10, ph: 'Timeout', set: { C: { st: 'aborting', log: 'timeout waiting for P2 -> ABORT (forced)' } }, tone: 'warn', note: 'The coordinator never receives a vote from P2. It may abort unilaterally: no vote means abort. P1 and P3 were waiting, locks held, for the whole timeout (10 s here).' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: [['C', 'P1', 'ABORT'], ['C', 'P2', 'ABORT', 'lost'], ['C', 'P3', 'ABORT']], set: { P1: { st: 'aborted', lock: false, log: 'ABORT' }, P3: { st: 'aborted', lock: false, log: 'ABORT' } }, note: 'P1 and P3 roll back. The ABORT to P2 is lost because P2 is down.' },
          { dt: 5, ph: 'Recovery', set: { P2: { up: true, st: 'aborted', lock: false, log: 'recovery: no PREPARE record -> ABORT' }, C: { st: 'done', log: 'END' } }, tone: 'good', note: 'P2 restarts and reads its log: no PREPARE record means it never promised anything, so it aborts on its own. Safe.' }];
        if (sc === 'p3-crash') return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: all('P', 'C', 'VOTE YES'), set: rdy(PS), tone: 'warn', note: 'All three participants force-write PREPARE and vote YES.' },
          { dt: 0.005, ph: 'Commit point', set: { C: { st: 'committing', log: 'COMMIT (forced) = commit point' } }, note: 'The coordinator logs COMMIT. The transaction is committed from now on.' },
          { dt: 0.005, ph: 'Phase 2: decision', msgs: [['C', 'P1', 'COMMIT'], ['C', 'P2', 'COMMIT'], ['C', 'P3', 'COMMIT', 'lost']], set: { P1: { st: 'committed', lock: false, log: 'COMMIT' }, P2: { st: 'committed', lock: false, log: 'COMMIT' }, P3: { up: false, st: 'crashed' } }, tone: 'bad', note: 'P3 crashes before the COMMIT arrives. P1 and P2 commit. P3 is down but its PREPARE record and locks are durable.' },
          { dt: 20, ph: 'Waiting', set: {}, tone: 'warn', note: 'The coordinator keeps retrying COMMIT to P3. Anyone reading P3 data is blocked on its locks while P3 is down (20 s here).' },
          { dt: 0.01, ph: 'Recovery', msgs: [['P3', 'C', 'OUTCOME?'], ['C', 'P3', 'COMMIT']], set: { P3: { up: true, st: 'committed', lock: false, log: 'recovery: PREPARE w/o outcome -> asked C -> COMMIT' }, C: { st: 'done', log: 'END' } }, tone: 'good', note: 'P3 restarts, finds PREPARE without an outcome in its log (in doubt) and asks the coordinator. The coordinator answers COMMIT from its log. Eventual atomicity is preserved.' }];
        if (sc === 'coord-pre' && !p3) return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: all('P', 'C', 'VOTE YES'), set: rdy(PS), tone: 'warn', note: 'All participants voted YES and are in doubt.' },
          { dt: 0.001, ph: 'Coordinator crash', set: { C: { up: false, st: 'crashed' } }, tone: 'bad', note: 'The coordinator crashes BEFORE writing a decision. Nobody knows the outcome.' },
          { dt: 30, ph: 'BLOCKED', msgs: [['P1', 'P2', 'status?'], ['P2', 'P3', 'status?'], ['P3', 'P1', 'status?']], set: {}, tone: 'bad', note: 'Participants time out and ask each other, but every peer is also READY and has seen no decision. They cannot COMMIT (maybe the coordinator decided to abort) and cannot ABORT (maybe it decided to commit). They are BLOCKED, locks held (30 s and counting).' },
          { dt: 300, ph: 'BLOCKED', set: {}, tone: 'bad', note: 'Five minutes later: still blocked. Every other transaction touching these rows queues behind the locks. This is why 2PC reduces availability.' },
          { dt: 1, ph: 'Recovery', msgs: [['C', 'P1', 'ABORT'], ['C', 'P2', 'ABORT'], ['C', 'P3', 'ABORT']], set: Object.assign({ C: { up: true, st: 'done', log: 'recovery: no decision -> presumed ABORT' } }, ...PS.map(p => ({ [p]: { st: 'aborted', lock: false, log: 'ABORT' } }))), tone: 'good', note: 'Only when the coordinator restarts and reads its log can the group finish. No decision record means presumed abort, so it sends ABORT. The lock time was set by the coordinator outage, not by the work.' }];
        if (sc === 'coord-pre' && p3) return [T0,
          { dt: 0.005, ph: '3PC phase 1', msgs: all('C', 'P', 'CAN-COMMIT?'), set: { C: { log: 'sent CAN-COMMIT' } }, note: 'Voting round, as in 2PC.' },
          { dt: 0.01, ph: '3PC phase 1', msgs: all('P', 'C', 'YES'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'ready', log: 'voted YES (uncertain)' } }))), tone: 'warn', note: 'Everyone voted YES. Participants are uncertain.' },
          { dt: 0.001, ph: 'Coordinator crash', set: { C: { up: false, st: 'crashed' } }, tone: 'bad', note: 'The coordinator crashes before sending PRE-COMMIT.' },
          { dt: 10, ph: 'Timeout rule', set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'aborted', lock: false, log: 'timeout while uncertain -> ABORT' } }))), tone: 'good', note: 'No participant received PRE-COMMIT, so none can have committed. The 3PC rule "uncertain + timeout = abort" is safe, so they abort and free their locks after 10 s. No blocking.' },
          { dt: 1, ph: 'Recovery', set: { C: { up: true, st: 'done', log: 'recovery: participants aborted -> ABORT' } }, note: 'Caveat: this relies on bounded delays and no network partitions. With a partition, one side could time out and abort while another side committed, which is why production systems use consensus (Paxos/Raft) based commit instead.' }];
        if (sc === 'coord-post' && !p3) return [T0, PREP,
          { dt: 0.01, ph: 'Phase 1: voting', msgs: all('P', 'C', 'VOTE YES'), set: rdy(PS), tone: 'warn', note: 'All participants voted YES and are in doubt.' },
          { dt: 0.005, ph: 'Commit point', set: { C: { st: 'committing', log: 'COMMIT (forced) = commit point' } }, note: 'The coordinator logs the COMMIT decision. The transaction is now committed.' },
          { dt: 0.001, ph: 'Coordinator crash', set: { C: { up: false, st: 'crashed' } }, tone: 'bad', note: 'The coordinator crashes before sending COMMIT to anyone. The decision exists only in its log.' },
          { dt: 60, ph: 'BLOCKED', msgs: [['P1', 'P2', 'status?'], ['P2', 'P3', 'status?']], set: {}, tone: 'bad', note: 'Participants are in doubt and nobody has heard the decision. They are blocked with locks held, even though the transaction really is committed. 60 s and counting.' },
          { dt: 1, ph: 'Recovery', msgs: all('C', 'P', 'COMMIT'), set: Object.assign({ C: { up: true, st: 'done', log: 'recovery: found COMMIT -> resend' } }, ...PS.map(p => ({ [p]: { st: 'committed', lock: false, log: 'COMMIT' } }))), tone: 'good', note: 'The coordinator restarts, reads COMMIT from its log and resends it. Participants commit and release locks. Correct, but only after the coordinator came back.' }];
        if (sc === 'coord-post' && p3) return [T0,
          { dt: 0.005, ph: '3PC phase 1', msgs: all('C', 'P', 'CAN-COMMIT?'), set: {}, note: 'Voting.' },
          { dt: 0.01, ph: '3PC phase 1', msgs: all('P', 'C', 'YES'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'ready', log: 'voted YES (uncertain)' } }))), tone: 'warn', note: 'All YES.' },
          { dt: 0.005, ph: '3PC phase 2', msgs: all('C', 'P', 'PRE-COMMIT'), set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'precommit', log: 'PRE-COMMIT received' } }))), tone: 'warn', note: 'Everyone now knows the vote was unanimous.' },
          { dt: 0.001, ph: 'Coordinator crash', set: { C: { up: false, st: 'crashed' } }, tone: 'bad', note: 'The coordinator crashes after PRE-COMMIT, before DO-COMMIT.' },
          { dt: 10, ph: 'Timeout rule', set: Object.assign({}, ...PS.map(p => ({ [p]: { st: 'committed', lock: false, log: 'timeout in PRE-COMMIT -> COMMIT' } }))), tone: 'good', note: 'Rule: in PRE-COMMIT a timeout means COMMIT, because everyone voted YES. Participants finish without the coordinator. No blocking.' },
          { dt: 1, ph: 'Recovery', set: { C: { up: true, st: 'done', log: 'recovery: participants committed' } }, note: 'The coordinator rejoins and learns the outcome. Still unsafe under network partitions, and the price is an extra round trip on every transaction.' }];
        return [T0];
      }
      const SCN = [['happy', 'Happy path'], ['vote-no', 'Participant 2 votes NO'], ['p2-crash', 'Participant 2 crashes before voting'], ['p3-crash', 'Participant 3 crashes after voting YES'], ['coord-pre', 'Coordinator crashes after votes, before decision'], ['coord-post', 'Coordinator crashes after logging COMMIT, before sending']];
      let sc = 'happy', p3 = false, idx = 0, steps = scripts(sc, p3);
      const rm = kit.prefersReducedMotion();
      let playing = false, acc = 0;
      const hint = h('p', { class: 'tp-hint' }, 'Choose a scenario and press Next step. Watch the lock badges and the write-ahead logs; try the coordinator-crash cases.');
      const selS = select('Scenario', SCN, v => { sc = v; load(); }, sc);
      const tg = toggle('Show 3PC instead of 2PC', v => { p3 = v; load(); }, false);
      const bPrev = button('Back', () => { if (idx > 0) { idx--; render(); } });
      const bNext = button('Next step', () => { if (idx < steps.length - 1) { idx++; render(); } else { playing = false; } }, { kind: 'primary' });
      const bPlay = button('Auto-play', () => { playing = !playing; bPlay.textContent = playing ? 'Pause' : 'Auto-play'; acc = 0; playing ? lp.start() : lp.stop(); });
      const bReset = button('Reset', () => { idx = 0; playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); render(); });
      const bRand = button('Randomize scenario', () => { const k = SCN[Math.floor(Math.random() * SCN.length)][0]; sc = k; selS.querySelector('select').value = k; load(); });
      const cards = h('div', { class: 'tp-cards' }), wal = h('div', { class: 'tp-wal' }), view = svg(960, 400, { class: 'tp-svg', 'aria-label': 'Sequence diagram of messages between coordinator and participants' });
      const note = h('div', { class: 'tp-note', 'aria-live': 'polite' }), p3note = h('p', { class: 'sdh-note' });
      el.append(hint, h('div', { class: 'sdh-controls' }, selS, tg), h('div', { class: 'sdh-controls' }, bPrev, bNext, rm ? null : bPlay, bReset, bRand), cards, view, note, h('div', { class: 'sdh-note' }, 'Write-ahead log (durable, survives a crash):'), wal, p3note);
      function load() { steps = scripts(sc, p3); idx = 0; playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); render(); }
      const fmtT = t => t < 1 ? Math.max(1, Math.round(t * 1000)) + ' ms' : t < 90 ? t.toFixed(t < 10 ? 1 : 0) + ' s' : (t / 60).toFixed(1) + ' min';
      function fold(k) {
        const st = {}; N.forEach(n => { st[n] = { st: n === 'C' ? 'init' : 'idle', up: true, lock: false, since: 0, wal: [] }; });
        let t = 0;
        for (let i = 0; i <= k; i++) {
          const stp = steps[i]; t += stp.dt || 0;
          Object.entries(stp.set || {}).forEach(([n, v]) => {
            const o = st[n]; if (!o) return;
            if (v.st) o.st = v.st; if ('up' in v) o.up = v.up;
            if ('lock' in v) { if (v.lock && !o.lock) o.since = t - (stp.dt || 0); o.lock = v.lock; }
            if (v.log) o.wal.push(v.log);
          });
        }
        return { st, t };
      }
      const TONE = { init: ['tp-b-mut', 'not started'], idle: ['tp-b-mut', 'idle'], active: ['tp-b-acc', 'working'], ready: ['tp-b-warn', 'READY (in doubt)'], precommit: ['tp-b-warn', 'PRE-COMMITTED'], committed: ['tp-b-good', 'COMMITTED'], aborted: ['tp-b-bad', 'ABORTED'], crashed: ['tp-b-bad', 'CRASHED'], collecting: ['tp-b-acc', 'collecting votes'], committing: ['tp-b-good', 'decided COMMIT'], aborting: ['tp-b-bad', 'decided ABORT'], done: ['tp-b-good', 'finished'] };
      function render() {
        const { st, t } = fold(idx), cur = steps[idx];
        cards.replaceChildren(...N.map(n => {
          const o = st[n], tn = o.up || o.st === 'crashed' ? TONE[o.st] || ['tp-b-mut', o.st] : TONE.crashed;
          const locked = o.lock; const blocked = locked && o.up && (o.st === 'ready') && cur.ph === 'BLOCKED';
          return h('div', { class: 'tp-card' }, h('b', {}, NAME[n]), h('span', { class: 'tp-badge ' + tn[0] }, o.up ? tn[1] : 'CRASHED'),
            n === 'C' ? null : h('span', { class: 'tp-badge ' + (locked ? 'tp-b-bad' : 'tp-b-mut') + ' tp-lock' }, locked ? 'LOCKS HELD ' + fmtT(t - o.since) : 'no locks'),
            blocked ? h('span', { class: 'tp-badge tp-b-bad' }, 'BLOCKED') : null);
        }));
        wal.replaceChildren(...N.map(n => h('div', {}, st[n].wal.length ? st[n].wal.map(x => h('span', {}, x)) : h('span', {}, '(empty)'))));
        const rowH = 50, H = 40 + steps.length * rowH; view.setAttribute('viewBox', `0 0 960 ${H}`);
        const g = [s('defs', {}, s('marker', { id: 'tp-ar', markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: 'auto' }, s('path', { d: 'M0,0 L8,4 L0,8 z', fill: 'context-stroke' })))];
        N.forEach(n => { g.push(s('line', { x1: LX[n], x2: LX[n], y1: 6, y2: H - 6, stroke: st[n].up ? 'var(--border)' : 'var(--bad)', 'stroke-width': 2, 'stroke-dasharray': st[n].up ? null : '5 4' })); g.push(s('text', { x: LX[n], y: 16, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)', 'font-weight': 600 }, n === 'C' ? 'Coordinator' : n)); });
        for (let i = 0; i <= idx; i++) {
          const stp = steps[i], y0 = 32 + i * rowH, isCur = i === idx, op = isCur ? 1 : 0.45;
          g.push(s('text', { x: 4, y: y0 + 14, 'font-size': 10, fill: isCur ? 'var(--accent)' : 'var(--muted)', 'font-weight': 600 }, (i + 1) + '. ' + stp.ph));
          (stp.msgs || []).forEach((m, k) => {
            const x1 = LX[m[0]], x2 = LX[m[1]], y1 = y0 + 8 + k * 11, y2 = y1 + 8, lost = m[3] === 'lost';
            const col = lost ? 'var(--bad)' : (m[2].match(/^(NO|ABORT)$/) ? 'var(--bad)' : m[2].match(/^(YES|VOTE YES|ACK|COMMIT|DO-COMMIT)$/) ? 'var(--good)' : 'var(--accent)');
            const dir = x2 > x1 ? 1 : -1, xe = lost ? x1 + (x2 - x1) * 0.8 : x2 - dir * 5;
            g.push(s('line', { x1: x1 + dir * 4, y1, x2: xe, y2, stroke: col, 'stroke-width': 1.8, 'stroke-dasharray': lost ? '5 3' : null, 'marker-end': lost ? null : 'url(#tp-ar)', opacity: op }));
            if (lost) g.push(s('text', { x: xe + 2, y: y2 + 4, 'font-size': 14, fill: 'var(--bad)', 'font-weight': 700 }, 'X'));
            const lx = x1 + (x2 - x1) * 0.5;
            if (k > 0 && stp.msgs[k - 1][2] === m[2]) return;
            g.push(s('text', { x: lx, y: y1 + (y2 - y1) * 0.5 - 4 - (m[0] === 'C' ? 0 : 0), 'text-anchor': 'middle', 'font-size': 10.5, fill: col, opacity: op, 'font-weight': 600 }, m[2]));
          });
          Object.entries(stp.set || {}).forEach(([n, v]) => {
            if (v.log || 'up' in v) g.push(s('rect', { x: LX[n] - 5, y: y0 + 33, width: 10, height: 10, rx: 2, fill: v.up === false ? 'var(--bad)' : (v.log && v.log.match(/COMMIT/) ? 'var(--good)' : 'var(--accent-2)'), opacity: op }));
          });
          if (!(stp.msgs || []).length) g.push(s('text', { x: 480, y: y0 + 22, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)', opacity: op }, stp.dt >= 1 ? '... ' + fmtT(stp.dt) + ' pass ...' : 'local step'));
        }
        view.replaceChildren(...g);
        note.className = 'tp-note' + (cur.tone ? ' tp-' + cur.tone : ''); note.textContent = 'Step ' + (idx + 1) + ' of ' + steps.length + ' - ' + cur.note;
        bPrev.disabled = idx === 0; bNext.disabled = idx >= steps.length - 1;
        p3note.textContent = p3 ? (['happy', 'coord-pre', 'coord-post'].includes(sc) ? '3PC adds PRE-COMMIT so uncertain participants can time out safely.' : 'This scenario behaves the same in 3PC as in 2PC; 3PC only changes the happy path and coordinator-crash cases.') : '';
        if (p3 && !['happy', 'coord-pre', 'coord-post'].includes(sc)) { /* 2PC script is shown */ }
      }
      const lp = loop(dt => { if (!el.isConnected) { lp.stop(); return; } acc += dt; if (acc > 2200) { acc = 0; if (idx < steps.length - 1) { idx++; render(); } else { playing = false; bPlay.textContent = 'Auto-play'; lp.stop(); } } });
      render();
    } catch (e) { el.textContent = 'Visualization failed to load.'; console.error(e); }
  }
});
